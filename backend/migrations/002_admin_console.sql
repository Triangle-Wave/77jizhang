begin;

create schema ledger_private;
revoke all on schema ledger_private from public,anon,authenticated;

create table public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users(id),
  target_user_id uuid not null references auth.users(id),
  target_key text,
  action text not null check(action in ('record.update','user.enable','user.disable','user.password_reset')),
  before_values jsonb not null,
  after_values jsonb not null,
  status text not null check(status in ('pending','succeeded','failed')),
  error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index admin_audit_recent on public.admin_audit_logs(created_at desc,id desc);
alter table public.admin_audit_logs enable row level security;
revoke all on public.admin_audit_logs from public,anon,authenticated;

create function public.ledger_user_enabled() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from auth.users where id=auth.uid() and deleted_at is null and (banned_until is null or banned_until<=now()));
$$;
revoke all on function public.ledger_user_enabled() from public,anon;
grant execute on function public.ledger_user_enabled() to authenticated;

alter policy own_sync_state on public.ledger_sync_state using(user_id=(select auth.uid()) and (select public.ledger_user_enabled()));
alter policy own_items on public.ledger_items using(user_id=(select auth.uid()) and (select public.ledger_user_enabled()));
alter policy own_identities on public.ledger_identity_keys using(user_id=(select auth.uid()) and (select public.ledger_user_enabled()));
alter policy own_ledger_media on storage.objects
using(bucket_id='ledger-media' and (storage.foldername(name))[1]=(select auth.uid())::text and (select public.ledger_user_enabled()))
with check(bucket_id='ledger-media' and (storage.foldername(name))[1]=(select auth.uid())::text and (select public.ledger_user_enabled()));

-- Keep the App RPC unchanged; the existing transactional writer becomes private.
alter function public.ledger_push(uuid,jsonb) set schema ledger_private;
revoke all on function ledger_private.ledger_push(uuid,jsonb) from public,anon,authenticated;
create function public.ledger_push(p_request_id uuid,p_changes jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if not public.ledger_user_enabled() then raise exception '账号已停用或登录已失效' using errcode='42501'; end if;
  return ledger_private.ledger_push(p_request_id,p_changes);
end $$;
revoke all on function public.ledger_push(uuid,jsonb) from public,anon;
grant execute on function public.ledger_push(uuid,jsonb) to authenticated;

create or replace function public.ledger_pull(p_after bigint,p_limit integer default 200) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare result jsonb;
begin
  if not public.ledger_user_enabled() then raise exception '账号已停用或登录已失效' using errcode='42501'; end if;
  with batch as (select kind,key,version,deleted,data from public.ledger_items
    where user_id=auth.uid() and version>p_after order by version limit least(greatest(p_limit,1),200))
  select jsonb_build_object('items',coalesce(jsonb_agg(to_jsonb(batch) order by version),'[]'::jsonb),
    'cursor',coalesce(max(version),p_after),'hasMore',count(*)=least(greatest(p_limit,1),200)) into result from batch;
  return result;
end $$;

create function ledger_private.require_admin(p_actor uuid) returns void
language plpgsql stable security definer set search_path='' as $$
begin
  if not exists(select 1 from auth.users where id=p_actor and deleted_at is null
    and raw_app_meta_data->>'ledger_admin'='true' and (banned_until is null or banned_until<=now())) then
    raise exception '没有后台访问权限' using errcode='42501';
  end if;
end $$;

create view ledger_private.bills as
select i.user_id,split_part(u.email,'@',1) as username,i.key as uid,i.version,
  i.data->'record'->>'merchant' as merchant,i.data->'record'->>'category' as category,
  (i.data->'record'->>'amount')::bigint as amount_cents,i.data->'record'->>'direction' as direction,
  i.data->'record'->>'state' as state,i.data->'record'->>'source' as source,
  i.data->'record'->>'origin' as origin,(i.data->'record'->>'occurredAt')::bigint as occurred_at,
  i.data->'record'->>'note' as note,i.data->'record'->>'reason' as reason,
  i.data->'record'->>'transactionId' as transaction_id,i.data->'record'->'refund' as refund,
  (select count(*)::int from jsonb_array_elements(i.data->'history') h where h->>'asset' is not null) as image_count
from public.ledger_items i join auth.users u on u.id=i.user_id
where i.kind='record' and not i.deleted;
revoke all on ledger_private.bills from public,anon,authenticated;

create function public.ledger_admin_records(p_actor uuid,p_filters jsonb default '{}',p_page integer default 1,p_size integer default 20) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  perform ledger_private.require_admin(p_actor);
  if p_page<1 or p_size not between 1 and 100 then raise exception '分页参数无效' using errcode='22023'; end if;
  with filtered as materialized (
    select * from ledger_private.bills b
    where (p_filters->>'userId' is null or b.user_id=(p_filters->>'userId')::uuid)
      and (p_filters->>'direction' is null or b.direction=p_filters->>'direction')
      and (p_filters->>'state' is null or b.state=p_filters->>'state')
      and (p_filters->>'start' is null or b.occurred_at>=(p_filters->>'start')::bigint)
      and (p_filters->>'end' is null or b.occurred_at<(p_filters->>'end')::bigint)
      and (coalesce(p_filters->>'query','')='' or concat_ws(' ',b.username,b.merchant,b.note,b.transaction_id) ilike '%'||(p_filters->>'query')||'%')
  ), page as (select * from filtered order by occurred_at desc,uid desc limit p_size offset (p_page-1)*p_size)
  select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),'total',(select count(*) from filtered)) into result;
  return result;
end $$;

create function public.ledger_admin_record(p_actor uuid,p_user uuid,p_key text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  perform ledger_private.require_admin(p_actor);
  select jsonb_build_object('user_id',i.user_id,'username',split_part(u.email,'@',1),'uid',i.key,'version',i.version,'data',i.data)
    into result from public.ledger_items i join auth.users u on u.id=i.user_id where i.user_id=p_user and i.kind='record' and i.key=p_key and not i.deleted;
  if result is null then raise exception '账单已不存在' using errcode='PT404'; end if;
  return result;
end $$;

create function public.ledger_admin_update_record(p_actor uuid,p_user uuid,p_key text,p_version bigint,p_patch jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare current public.ledger_items; rev bigint; next_data jsonb; before_data jsonb; after_data jsonb; field text;
begin
  perform ledger_private.require_admin(p_actor);
  if jsonb_typeof(p_patch) is distinct from 'object' or not(p_patch ?& array['merchant','category','note'])
    or (select count(*) from jsonb_object_keys(p_patch))<>3 then raise exception '只允许修改商户、分类和备注' using errcode='22023'; end if;
  foreach field in array array['merchant','category','note'] loop
    if jsonb_typeof(p_patch->field) is distinct from 'string' then raise exception '账单文本字段无效' using errcode='22023'; end if;
  end loop;
  if length(btrim(p_patch->>'merchant')) not between 1 and 1024 or length(btrim(p_patch->>'category')) not between 1 and 40 or length(p_patch->>'note')>500 then
    raise exception '商户、分类或备注长度无效' using errcode='22023';
  end if;
  select revision into rev from public.ledger_sync_state where user_id=p_user for update;
  select * into current from public.ledger_items where user_id=p_user and kind='record' and key=p_key and not deleted for update;
  if not found then raise exception '账单已不存在' using errcode='PT404'; end if;
  if current.version<>p_version then raise exception '账单已更新，请重新打开详情后修改' using errcode='PT409'; end if;
  if current.data->'record'->'refund' is not null and current.data->'record'->'refund'<>'null'::jsonb
    and current.data->'record'->>'merchant'<>p_patch->>'merchant' then raise exception '退款账单不能修改原商户' using errcode='22023'; end if;
  before_data=jsonb_build_object('merchant',current.data->'record'->'merchant','category',current.data->'record'->'category','note',current.data->'record'->'note');
  after_data=jsonb_build_object('merchant',btrim(p_patch->>'merchant'),'category',btrim(p_patch->>'category'),'note',p_patch->>'note');
  next_data=jsonb_set(current.data,'{record}',(current.data->'record')||after_data);
  if current.data->'record'->>'merchant'<>after_data->>'merchant' then
    next_data=jsonb_set(next_data,'{icon}','null'::jsonb);
  end if;
  perform public.ledger_validate_record(next_data);
  rev=rev+1;
  update public.ledger_items set data=next_data,version=rev where user_id=p_user and kind='record' and key=p_key;
  update public.ledger_sync_state set revision=rev where user_id=p_user;
  insert into public.admin_audit_logs(actor_id,target_user_id,target_key,action,before_values,after_values,status,finished_at)
    values(p_actor,p_user,p_key,'record.update',before_data,after_data,'succeeded',now());
  return public.ledger_admin_record(p_actor,p_user,p_key);
end $$;

create function public.ledger_admin_users(p_actor uuid,p_query text default '') returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  perform ledger_private.require_admin(p_actor);
  return coalesce((select jsonb_agg(to_jsonb(t)) from (
    select u.id,split_part(u.email,'@',1) as username,u.created_at,u.last_sign_in_at,
      (u.banned_until is null or u.banned_until<=now()) as enabled,
      coalesce((u.raw_app_meta_data->>'ledger_admin')::boolean,false) as administrator,
      (select count(*) from ledger_private.bills b where b.user_id=u.id) as bill_count
    from auth.users u where u.deleted_at is null and split_part(u.email,'@',1) ilike '%'||p_query||'%'
    order by u.created_at desc
  ) t),'[]'::jsonb);
end $$;

create function public.ledger_admin_assets(p_actor uuid,p_kind text,p_user uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  perform ledger_private.require_admin(p_actor);
  if p_kind not in ('account','category') then raise exception '查询类型无效' using errcode='22023'; end if;
  return coalesce((select jsonb_agg(to_jsonb(t)) from (
    select i.user_id,split_part(u.email,'@',1) as username,i.key,i.data,i.version
    from public.ledger_items i join auth.users u on u.id=i.user_id where i.kind=p_kind and not i.deleted and (p_user is null or i.user_id=p_user)
    order by username,i.key
  ) t),'[]'::jsonb);
end $$;

create function public.ledger_admin_audit(p_actor uuid,p_page integer default 1,p_size integer default 20) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  perform ledger_private.require_admin(p_actor);
  if p_page<1 or p_size not between 1 and 100 then raise exception '分页参数无效' using errcode='22023'; end if;
  with page as (
    select a.*,split_part(actor.email,'@',1) as actor_name,split_part(target.email,'@',1) as target_name
    from public.admin_audit_logs a join auth.users actor on actor.id=a.actor_id join auth.users target on target.id=a.target_user_id
    order by a.created_at desc,a.id desc limit p_size offset(p_page-1)*p_size
  ) select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),
    'total',(select count(*) from public.admin_audit_logs)) into result;
  return result;
end $$;

create function public.ledger_admin_summary(p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  perform ledger_private.require_admin(p_actor);
  return jsonb_build_object('users',(select count(*) from auth.users where deleted_at is null),
    'records',(select count(*) from ledger_private.bills),'pending',(select count(*) from ledger_private.bills where state='REVIEW'),
    'pendingRecords',public.ledger_admin_records(p_actor,'{"state":"REVIEW"}',1,5)->'items',
    'recentActions',public.ledger_admin_audit(p_actor,1,5)->'items');
end $$;

create function public.ledger_admin_user_action_start(p_actor uuid,p_user uuid,p_action text,p_after jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare target auth.users; audit_id uuid;
begin
  perform ledger_private.require_admin(p_actor);
  select * into target from auth.users where id=p_user and deleted_at is null;
  if not found then raise exception '账号已不存在' using errcode='PT404'; end if;
  if p_action not in ('user.enable','user.disable','user.password_reset') then raise exception '账号操作无效' using errcode='22023'; end if;
  if p_action='user.disable' and target.raw_app_meta_data->>'ledger_admin'='true' then raise exception '不能停用管理员账号' using errcode='22023'; end if;
  insert into public.admin_audit_logs(actor_id,target_user_id,action,before_values,after_values,status)
  values(p_actor,p_user,p_action,jsonb_build_object('username',split_part(target.email,'@',1),'enabled',target.banned_until is null or target.banned_until<=now()),p_after,'pending') returning id into audit_id;
  return audit_id;
end $$;

create function public.ledger_admin_user_action_finish(p_actor uuid,p_id uuid,p_success boolean,p_error text default null) returns void
language plpgsql security definer set search_path='' as $$
begin
  perform ledger_private.require_admin(p_actor);
  update public.admin_audit_logs set status=case when p_success then 'succeeded' else 'failed' end,error=left(p_error,1000),finished_at=now()
    where id=p_id and actor_id=p_actor and status='pending';
  if not found then raise exception '操作记录已更新' using errcode='PT409'; end if;
end $$;

revoke all on function public.ledger_admin_records(uuid,jsonb,integer,integer),public.ledger_admin_record(uuid,uuid,text),
public.ledger_admin_update_record(uuid,uuid,text,bigint,jsonb),public.ledger_admin_users(uuid,text),
public.ledger_admin_assets(uuid,text,uuid),public.ledger_admin_audit(uuid,integer,integer),public.ledger_admin_summary(uuid),
public.ledger_admin_user_action_start(uuid,uuid,text,jsonb),public.ledger_admin_user_action_finish(uuid,uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.ledger_admin_records(uuid,jsonb,integer,integer),public.ledger_admin_record(uuid,uuid,text),
public.ledger_admin_update_record(uuid,uuid,text,bigint,jsonb),public.ledger_admin_users(uuid,text),
public.ledger_admin_assets(uuid,text,uuid),public.ledger_admin_audit(uuid,integer,integer),public.ledger_admin_summary(uuid),
public.ledger_admin_user_action_start(uuid,uuid,text,jsonb),public.ledger_admin_user_action_finish(uuid,uuid,boolean,text) to service_role;

notify pgrst,'reload schema';
commit;
