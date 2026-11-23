begin;

alter table public.vip_memberships
  add column revoked_at timestamptz,
  add column version integer not null default 1 check (version > 0);
alter table public.vip_plans add column version integer not null default 1 check (version > 0);

alter table public.admin_audit_logs
  alter column target_user_id drop not null,
  drop constraint admin_audit_logs_action_check,
  add check(action in ('record.update','user.enable','user.disable','user.password_reset',
    'vip.grant','vip.adjust','vip.revoke','vip.plan_price')),
  add check(case when action='vip.plan_price' then
    target_user_id is null and target_key is not null and target_key in ('monthly','yearly','lifetime')
    else target_user_id is not null end);

create function ledger_private.vip_status(member public.vip_memberships) returns text
language sql stable set search_path='' as $$
  select case
    when (member).user_id is null or (member).starts_at>statement_timestamp() then 'ordinary'
    when (member).revoked_at is not null then 'revoked'
    when (member).expires_at<=statement_timestamp() then 'expired'
    else 'active' end;
$$;

create function ledger_private.vip_details(member public.vip_memberships) returns jsonb
language sql stable set search_path='' as $$
  select case when (member).user_id is not null then jsonb_build_object(
    'status',ledger_private.vip_status(member),'planCode',(member).plan_code,
    'startsAt',(member).starts_at,'expiresAt',(member).expires_at,
    'expiresOn',(((member).expires_at at time zone 'Asia/Shanghai')-interval '1 microsecond')::date,
    'revokedAt',(member).revoked_at,'version',(member).version) end;
$$;

create function ledger_private.vip_plan_details(plan public.vip_plans) returns jsonb
language sql immutable set search_path='' as $$
  select jsonb_build_object('code',(plan).code,'priceCents',(plan).price_cents,
    'renewalPriceCents',(plan).renewal_price_cents,'version',(plan).version);
$$;

create or replace function public.ledger_vip_overview() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  owner_id uuid := auth.uid();
  member public.vip_memberships;
  account_status text := 'guest';
begin
  if owner_id is not null then
    if not public.ledger_user_enabled() then
      raise exception '账号已停用或登录已失效' using errcode='42501';
    end if;
    select * into member from public.vip_memberships where user_id=owner_id;
    account_status:=ledger_private.vip_status(member);
  end if;
  return jsonb_build_object('userId',owner_id,'status',account_status,
    'membership',ledger_private.vip_details(member),
    'plans',(select jsonb_agg(ledger_private.vip_plan_details(p)-'version'
      order by array_position(array['monthly','yearly','lifetime'],p.code)) from public.vip_plans p));
end $$;

create or replace function public.ledger_admin_users(p_actor uuid,p_query text default '') returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  perform ledger_private.require_admin(p_actor);
  return coalesce((select jsonb_agg(to_jsonb(t)) from (
    select u.id,split_part(u.email,'@',1) as username,u.created_at,u.last_sign_in_at,
      (u.banned_until is null or u.banned_until<=now()) as enabled,
      coalesce((u.raw_app_meta_data->>'ledger_admin')::boolean,false) as administrator,
      (select count(*) from ledger_private.bills b where b.user_id=u.id) as bill_count,
      ledger_private.vip_details(m) as vip
    from auth.users u left join public.vip_memberships m on m.user_id=u.id
    where u.deleted_at is null and split_part(u.email,'@',1) ilike '%'||p_query||'%'
    order by u.created_at desc
  ) t),'[]'::jsonb);
end $$;

create or replace function public.ledger_admin_audit(p_actor uuid,p_page integer default 1,p_size integer default 20) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  perform ledger_private.require_admin(p_actor);
  if p_page<1 or p_size not between 1 and 100 then raise exception '分页参数无效' using errcode='22023'; end if;
  with page as (
    select a.*,split_part(actor.email,'@',1) as actor_name,coalesce(split_part(target.email,'@',1),'会员套餐') as target_name
    from public.admin_audit_logs a join auth.users actor on actor.id=a.actor_id left join auth.users target on target.id=a.target_user_id
    order by a.created_at desc,a.id desc limit p_size offset(p_page-1)*p_size
  ) select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),
    'total',(select count(*) from public.admin_audit_logs)) into result;
  return result;
end $$;

create function public.ledger_admin_save_vip(p_actor uuid,p_user uuid,p_operation text,p_version integer,p_plan_code text,p_expires_on date)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  current_member public.vip_memberships;
  next_member public.vip_memberships;
  current_status text;
  event_name text;
  end_at timestamptz;
begin
  perform ledger_private.require_admin(p_actor);
  perform 1 from auth.users where id=p_user and deleted_at is null for no key update;
  if not found then raise exception '用户不存在' using errcode='PT404'; end if;
  select * into current_member from public.vip_memberships where user_id=p_user for update;
  if p_version is distinct from coalesce(current_member.version,0) then
    raise exception '会员已更新，请重新打开后修改' using errcode='PT409';
  end if;
  current_status:=ledger_private.vip_status(current_member);
  if p_operation='revoke' then
    if current_status<>'active' then raise exception '仅可撤销有效会员' using errcode='22023'; end if;
    event_name:='vip.revoke';
    update public.vip_memberships set revoked_at=statement_timestamp(),version=version+1
      where user_id=p_user returning * into next_member;
  elsif p_operation='save' then
    if p_plan_code is null or p_plan_code not in ('monthly','yearly','lifetime') then
      raise exception '套餐无效' using errcode='22023';
    end if;
    if p_plan_code='lifetime' then
      if p_expires_on is not null then raise exception '终身会员无需到期日' using errcode='22023'; end if;
    else
      if p_expires_on is null or p_expires_on<(statement_timestamp() at time zone 'Asia/Shanghai')::date then
        raise exception '到期日不能早于今天' using errcode='22023';
      end if;
      end_at:=((p_expires_on+1)::timestamp at time zone 'Asia/Shanghai');
    end if;
    if current_status='active' and current_member.plan_code=p_plan_code and current_member.expires_at is not distinct from end_at then
      return ledger_private.vip_details(current_member);
    end if;
    event_name:=case when current_status='active' then 'vip.adjust' else 'vip.grant' end;
    insert into public.vip_memberships as existing(user_id,plan_code,starts_at,expires_at)
      values(p_user,p_plan_code,statement_timestamp(),end_at)
      on conflict(user_id) do update set
        plan_code=excluded.plan_code,
        starts_at=case when current_status='active' then existing.starts_at else excluded.starts_at end,
        expires_at=excluded.expires_at,revoked_at=null,version=existing.version+1
      returning * into next_member;
  else
    raise exception '会员操作无效' using errcode='22023';
  end if;
  insert into public.admin_audit_logs(actor_id,target_user_id,action,before_values,after_values,status,finished_at)
    values(p_actor,p_user,event_name,coalesce(ledger_private.vip_details(current_member)-'version','{"status":"ordinary"}'::jsonb),
      ledger_private.vip_details(next_member)-'version','succeeded',now());
  return ledger_private.vip_details(next_member);
end $$;

create function public.ledger_admin_vip_plans(p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  perform ledger_private.require_admin(p_actor);
  return (select jsonb_agg(ledger_private.vip_plan_details(p)
    order by array_position(array['monthly','yearly','lifetime'],p.code)) from public.vip_plans p);
end $$;

create function public.ledger_admin_save_vip_plans(p_actor uuid,p_plans jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare
  item record;
  current_plan public.vip_plans;
  next_plan public.vip_plans;
begin
  perform ledger_private.require_admin(p_actor);
  if jsonb_typeof(p_plans) is distinct from 'array' or jsonb_array_length(p_plans)<>3
    or (select count(distinct entry->>'code') from jsonb_array_elements(p_plans) entry)<>3 then
    raise exception '请选择三种套餐' using errcode='22023';
  end if;
  for item in select * from jsonb_to_recordset(p_plans)
    as p(code text,"priceCents" integer,"renewalPriceCents" integer,version integer) order by code loop
    select * into current_plan from public.vip_plans where code=item.code for update;
    if not found then raise exception '套餐无效' using errcode='22023'; end if;
    if item.version is distinct from current_plan.version then
      raise exception '套餐已更新，请重新打开后修改' using errcode='PT409';
    end if;
    if item."priceCents" is null or item."priceCents"<1 or
      (item."renewalPriceCents" is not null and (item.code<>'monthly' or item."renewalPriceCents"<1)) then
      raise exception '套餐价格无效' using errcode='22023';
    end if;
    if current_plan.price_cents=item."priceCents" and current_plan.renewal_price_cents is not distinct from item."renewalPriceCents" then
      continue;
    end if;
    update public.vip_plans set price_cents=item."priceCents",renewal_price_cents=item."renewalPriceCents",version=version+1
      where code=item.code returning * into next_plan;
    insert into public.admin_audit_logs(actor_id,target_key,action,before_values,after_values,status,finished_at)
      values(p_actor,item.code,'vip.plan_price',ledger_private.vip_plan_details(current_plan)-'version',
        ledger_private.vip_plan_details(next_plan)-'version','succeeded',now());
  end loop;
end $$;

revoke all on function public.ledger_admin_save_vip(uuid,uuid,text,integer,text,date),
  public.ledger_admin_vip_plans(uuid),public.ledger_admin_save_vip_plans(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.ledger_admin_save_vip(uuid,uuid,text,integer,text,date),
  public.ledger_admin_vip_plans(uuid),public.ledger_admin_save_vip_plans(uuid,jsonb) to service_role;

commit;
