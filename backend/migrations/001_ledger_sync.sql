begin;

create table public.ledger_sync_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 0 check (revision >= 0)
);

-- A bill and its refund/capture evidence share one revision and one transaction.
create table public.ledger_items (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('record','account','category')),
  key text not null check (length(key) between 1 and 80),
  version bigint not null check (version > 0),
  deleted boolean not null,
  data jsonb,
  primary key (user_id,kind,key),
  check ((deleted and data is null) or (not deleted and jsonb_typeof(data) = 'object'))
);
create index ledger_items_changes on public.ledger_items(user_id,version);

create table public.ledger_identity_keys (
  user_id uuid not null references auth.users(id) on delete cascade,
  scope text not null,
  value text not null,
  record_key text not null,
  primary key (user_id,scope,value)
);
create index ledger_identity_record on public.ledger_identity_keys(user_id,record_key);

-- Replaying a request after a lost response must not create a second financial write.
create table public.ledger_pushes (
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  changes jsonb not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key(user_id,request_id)
);

alter table public.ledger_sync_state enable row level security;
alter table public.ledger_items enable row level security;
alter table public.ledger_identity_keys enable row level security;
alter table public.ledger_pushes enable row level security;
create policy own_sync_state on public.ledger_sync_state for select to authenticated using (user_id=(select auth.uid()));
create policy own_items on public.ledger_items for select to authenticated using (user_id=(select auth.uid()));
create policy own_identities on public.ledger_identity_keys for select to authenticated using (user_id=(select auth.uid()));
revoke all on public.ledger_sync_state,public.ledger_items,public.ledger_identity_keys,public.ledger_pushes from anon,authenticated;
grant select on public.ledger_sync_state,public.ledger_items,public.ledger_identity_keys to authenticated;

create function public.ledger_validate_record(d jsonb) returns void
language plpgsql immutable set search_path='' as $$
declare r jsonb:=d->'record'; f jsonb; h jsonb; previous bigint:=0; n integer:=0; amount bigint; refunded bigint; field text; identity jsonb; scope text;
begin
  if jsonb_typeof(r) is distinct from 'object' then raise exception '账单字段无效' using errcode='22023'; end if;
  foreach field in array array['uid','source','origin','text','merchant','category','state','reason','note'] loop
    if jsonb_typeof(r->field) is distinct from 'string' then raise exception '账单文本字段无效' using errcode='22023'; end if;
  end loop;
  if not (r ?& array['uid','source','origin','text','receivedAt','amount','direction','merchant','category','occurredAt','transactionId','reliable','timeExplicit','state','reason','note','identities'])
    or jsonb_typeof(r->'reliable')<>'boolean' or jsonb_typeof(r->'timeExplicit')<>'boolean'
    or r->>'state' not in ('POSTED','REVIEW') or r->>'source' not in ('OCR','IMAGE','MANUAL','SMS','NOTIFICATION')
    or jsonb_typeof(r->'identities')<>'array' or jsonb_array_length(r->'identities')>16
    or length(r->>'merchant')>1024 or length(r->>'category')>1024 or length(r->>'text')>32768
    or length(r->>'note')>500 or length(r->>'reason')>1024 or length(r->>'origin')>1024
    or (r->>'transactionId' is not null and (jsonb_typeof(r->'transactionId')<>'string' or length(r->>'transactionId')>1024))
    or (r->>'receivedAt')::bigint not between 1 and 4102444800000
    or (r->>'occurredAt')::bigint not between 1 and 4102444800000
    or jsonb_typeof(r->'receivedAt') is distinct from 'number' or jsonb_typeof(r->'occurredAt') is distinct from 'number'
    or jsonb_typeof(d->'history') is distinct from 'array' or jsonb_array_length(d->'history')>1000 then
    raise exception '账单字段无效' using errcode='22023';
  end if;
  perform (r->>'uid')::uuid;
  for identity in select value from jsonb_array_elements(r->'identities') loop
    scope:=identity->>'scope';
    if jsonb_typeof(identity->'scope') is distinct from 'string' or jsonb_typeof(identity->'value') is distinct from 'string'
      or length(identity->>'value') not between 4 and 160 or (identity->>'value')!~'^[[:alnum:]_-]+$'
      or (scope not in ('wechat','alipay') and (scope!~'^app:[A-Za-z0-9_.]+$' or length(scope)>200 or substring(scope from 5) not like '%.%'
        or substring(scope from 5) in ('net.ankio.ledger','com.android.systemui','com.android.settings','android')
        or substring(scope from 5)~*'(^|[.])(inputmethod|keyboard|launcher|permissioncontroller)([.]|$)')) then
      raise exception '交易标识无效' using errcode='22023';
    end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(r->'identities') e group by e->>'scope' having count(*)>1) then
    raise exception '交易标识来源重复' using errcode='22023';
  end if;
  amount:=(r->>'amount')::bigint;
  if r->>'direction' is not null and r->>'direction' not in ('EXPENSE','INCOME')
    or amount is not null and (amount<0 or amount>99999999999 or jsonb_typeof(r->'amount')<>'number' or (r->>'amount')!~'^[0-9]+$')
    or r->>'state'='POSTED' and (amount is null or r->>'direction' is null) then
    raise exception '账单金额或收支类型无效' using errcode='22023';
  end if;
  f:=r->'refund';
  if f is not null and f<>'null'::jsonb then
    if jsonb_typeof(f) is distinct from 'object' or not (f ?& array['provider','originalAmountCents','refundedCents','mode','refundId'])
      or jsonb_typeof(f->'provider') is distinct from 'string' or jsonb_typeof(f->'mode') is distinct from 'string'
      or jsonb_typeof(f->'originalAmountCents') is distinct from 'number' or jsonb_typeof(f->'refundedCents') is distinct from 'number'
      or f->>'provider' not in ('wechat','alipay') or f->>'mode' not in ('single','cumulative')
      or (f->>'originalAmountCents')!~'^[0-9]+$' or (f->>'refundedCents')!~'^[0-9]+$'
      or (f->>'originalAmountCents')::bigint not between 1 and 99999999999
      or (f->>'refundedCents')::bigint not between 1 and (f->>'originalAmountCents')::bigint
      or r->>'direction'<>'EXPENSE'
      or f->>'mode'='single' and coalesce(length(f->>'refundId'),0)=0
      or r->>'state'='POSTED' and amount<>(f->>'originalAmountCents')::bigint-(f->>'refundedCents')::bigint then
      raise exception '退款净额或退款凭证无效' using errcode='22023';
    end if;
  elsif amount=0 then
    raise exception '零金额需要完整退款凭证' using errcode='22023';
  end if;
  for h in select value from jsonb_array_elements(d->'history') loop
    n:=n+1; refunded:=(h->>'refundedCents')::bigint;
    if jsonb_typeof(h) is distinct from 'object' then raise exception '识别历史字段无效' using errcode='22023'; end if;
    foreach field in array array['sequence','at','refundedCents'] loop
      if jsonb_typeof(h->field) is distinct from 'number' or (h->>field)!~'^[0-9]+$' then raise exception '识别历史数值无效' using errcode='22023'; end if;
    end loop;
    foreach field in array array['kind','rawText','refundMode'] loop
      if jsonb_typeof(h->field) is distinct from 'string' then raise exception '识别历史文本无效' using errcode='22023'; end if;
    end loop;
    foreach field in array array['amountCents','refundAmountCents'] loop
      if h->>field is not null and (jsonb_typeof(h->field)<>'number' or (h->>field)!~'^[0-9]+$' or (h->>field)::bigint not between 0 and 99999999999) then
        raise exception '识别历史金额无效' using errcode='22023';
      end if;
    end loop;
    if not(h ?& array['sequence','at','kind','amountCents','refundedCents','rawText','refundMode','refundId','refundAmountCents','asset'])
      or (h->>'sequence')::integer<>n or refunded<previous or refunded>99999999999
      or (h->>'at')::bigint not between 1 and 4102444800000 or length(h->>'rawText')>32768
      or h->>'refundMode' not in ('single','cumulative')
      or (h->>'refundId' is not null and (jsonb_typeof(h->'refundId')<>'string' or length(h->>'refundId') not between 1 and 160))
      or (n=1 and h->>'kind' not in ('payment','refund_pending','partial_refund','full_refund'))
      or h->>'kind' not in ('payment','payment_supplement','refund_pending','refund_supplement','partial_refund','full_refund') then
      raise exception '账单识别历史无效' using errcode='22023';
    end if;
    if h->>'kind' in ('partial_refund','full_refund') then
      if f is null or f='null'::jsonb or refunded>(f->>'refundedCents')::bigint
        or (h->>'amountCents')::bigint<>(f->>'originalAmountCents')::bigint-refunded
        or h->>'refundMode' not in ('single','cumulative')
        or h->>'refundMode'='single' and (coalesce(length(h->>'refundId'),0)=0 or (h->>'refundAmountCents')::bigint<>refunded-previous)
        or n=1 and h->>'refundMode'<>'cumulative' then
        raise exception '退款历史与账单不一致' using errcode='22023';
      end if;
    elsif n>1 and (refunded<>previous or h->>'refundId' is not null or h->>'refundAmountCents' is not null
      or (previous>0 and (h->>'amountCents')::bigint<>(f->>'originalAmountCents')::bigint-previous)) then
      raise exception '补充截图不能改变退款金额' using errcode='22023';
    end if;
    previous:=refunded;
  end loop;
  if (n>1 or d->'history'->0->>'kind' in ('partial_refund','full_refund')) and previous<>coalesce((f->>'refundedCents')::bigint,0) then
    raise exception '退款历史与汇总不一致' using errcode='22023';
  end if;
  if exists(select 1 from jsonb_array_elements(d->'history') e where e->>'refundMode'='single' and e->>'refundId' is not null group by e->>'refundId' having count(*)>1) then
    raise exception '重复退款单号' using errcode='22023';
  end if;
  if (select count(distinct e->>'refundMode') from jsonb_array_elements(d->'history') e where e->>'kind' in ('partial_refund','full_refund'))>1 then
    raise exception '退款口径冲突' using errcode='22023';
  end if;
end $$;

create function public.ledger_push(p_request_id uuid,p_changes jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); c jsonb; d jsonb; k text; item_key text; actual bigint; rev bigint; field text;
  result jsonb:='[]'; replay public.ledger_pushes; identity jsonb; hash text;
begin
  if u is null then raise exception '请先登录' using errcode='28000'; end if;
  if jsonb_typeof(p_changes) is distinct from 'array' or p_request_id is null or jsonb_array_length(p_changes) not between 1 and 200 or pg_column_size(p_changes)>16777216 then
    raise exception '同步请求无效或过大' using errcode='22023';
  end if;
  insert into public.ledger_sync_state(user_id) values(u) on conflict do nothing;
  select revision into rev from public.ledger_sync_state where user_id=u for update;
  select * into replay from public.ledger_pushes where user_id=u and request_id=p_request_id;
  if found then
    if replay.changes<>p_changes then raise exception '同步请求标识重复' using errcode='22023'; end if;
    return replay.result;
  end if;
  if exists(select 1 from jsonb_array_elements(p_changes) e group by e->>'kind',e->>'key' having count(*)>1) then
    raise exception '同步记录重复' using errcode='22023';
  end if;
  for c in select value from jsonb_array_elements(p_changes) order by value->>'kind',value->>'key' loop
    k:=c->>'kind'; item_key:=c->>'key'; d:=c->'data';
    if k is null or k not in ('record','account','category') or item_key is null or length(item_key) not between 1 and 80
      or not (c ?& array['expectedVersion','deleted','data']) or jsonb_typeof(c->'deleted')<>'boolean'
      or jsonb_typeof(c->'expectedVersion') is distinct from 'number' or (c->>'expectedVersion')!~'^[0-9]+$' then
      raise exception '同步字段无效' using errcode='22023';
    end if;
    select version into actual from public.ledger_items where user_id=u and kind=k and key=item_key;
    if coalesce(actual,0)<>(c->>'expectedVersion')::bigint then
      raise exception '账本已在其他设备更新，请处理同步冲突' using errcode='PT409';
    end if;
    if not (c->>'deleted')::boolean then
      if jsonb_typeof(d)<>'object' then raise exception '同步数据无效' using errcode='22023'; end if;
      if k='record' then
        perform public.ledger_validate_record(d);
        if d->'record'->>'uid'<>item_key then raise exception '账单标识不一致' using errcode='22023'; end if;
        for hash in select e->>'asset' from jsonb_array_elements(d->'history') e where e->>'asset' is not null
          union select d->>'icon' where d->>'icon' is not null loop
          if hash!~'^[0-9a-f]{64}$' or not exists(select 1 from storage.objects where bucket_id='ledger-media' and name=u::text||'/'||hash) then
            raise exception '账单图片尚未上传' using errcode='22023';
          end if;
        end loop;
      elsif k='account' then
        foreach field in array array['uid','name','description','kind','type'] loop
          if jsonb_typeof(d->field) is distinct from 'string' then raise exception '账户字段无效' using errcode='22023'; end if;
        end loop;
        if not(d ?& array['uid','name','description','amountCents','kind','type']) or d->>'uid'<>item_key
          or length(btrim(d->>'name')) not between 1 and 40 or d->>'name'<>btrim(d->>'name') or length(d->>'description')>80
          or d->>'type' not in ('ASSET','LIABILITY') or d->>'kind' not in ('bank','alipay','wechat','cash','custom','bank_icbc','bank_abc','bank_boc','bank_ccb','bank_bocom')
          or jsonb_typeof(d->'amountCents') is distinct from 'number' or (d->>'amountCents')!~'^[0-9]+$' or (d->>'amountCents')::bigint not between 0 and 99999999999 then
          raise exception '资产账户无效' using errcode='22023';
        end if;
        perform (d->>'uid')::uuid;
      else
        if jsonb_typeof(d->'name') is distinct from 'string' or jsonb_typeof(d->'direction') is distinct from 'string' then
          raise exception '分类字段无效' using errcode='22023';
        end if;
        if not(d ?& array['name','direction']) or d->>'direction' not in ('EXPENSE','INCOME')
          or length(btrim(d->>'name')) not between 1 and 40 or d->>'name'<>btrim(d->>'name') or item_key<>((d->>'direction')||':'||(d->>'name')) then
          raise exception '分类无效' using errcode='22023';
        end if;
      end if;
    end if;
    if k='record' then
      delete from public.ledger_identity_keys where user_id=u and record_key=item_key;
      if not(c->>'deleted')::boolean and d->'record'->>'state'='POSTED' then
        for identity in select value from jsonb_array_elements(d->'record'->'identities') loop
          begin
            insert into public.ledger_identity_keys values(u,identity->>'scope',identity->>'value',item_key);
          exception when unique_violation then raise exception '同一交易已有账单，请核对后删除重复记录' using errcode='23505';
          end;
        end loop;
      end if;
    end if;
    rev:=rev+1;
    insert into public.ledger_items(user_id,kind,key,version,deleted,data)
      values(u,k,item_key,rev,(c->>'deleted')::boolean,case when (c->>'deleted')::boolean then null else d end)
      on conflict(user_id,kind,key) do update set version=excluded.version,deleted=excluded.deleted,data=excluded.data;
    result:=result||jsonb_build_array(jsonb_build_object('kind',k,'key',item_key,'version',rev));
  end loop;
  update public.ledger_sync_state set revision=rev where user_id=u;
  insert into public.ledger_pushes(user_id,request_id,changes,result) values(u,p_request_id,p_changes,result);
  return result;
end $$;

create function public.ledger_pull(p_after bigint,p_limit integer default 200) returns jsonb
language sql stable security invoker set search_path='' as $$
  with batch as (select kind,key,version,deleted,data from public.ledger_items
    where user_id=auth.uid() and version>p_after order by version limit least(greatest(p_limit,1),200))
  select jsonb_build_object('items',coalesce(jsonb_agg(to_jsonb(batch) order by version),'[]'::jsonb),
    'cursor',coalesce(max(version),p_after),'hasMore',count(*)=least(greatest(p_limit,1),200)) from batch;
$$;

revoke execute on function public.ledger_validate_record(jsonb),public.ledger_push(uuid,jsonb),public.ledger_pull(bigint,integer) from public,anon;
grant execute on function public.ledger_push(uuid,jsonb),public.ledger_pull(bigint,integer) to authenticated;

create view public.ledger_records with(security_invoker=true) as
select user_id,key as uid,version,data->'record' as bill from public.ledger_items where kind='record' and not deleted;
create view public.ledger_accounts with(security_invoker=true) as
select user_id,key as uid,version,data as account from public.ledger_items where kind='account' and not deleted;
create view public.ledger_categories with(security_invoker=true) as
select user_id,key,version,data->>'direction' as direction,data->>'name' as name from public.ledger_items where kind='category' and not deleted;
create view public.ledger_capture_history with(security_invoker=true) as
select user_id,key as record_uid,h.value as capture from public.ledger_items cross join lateral jsonb_array_elements(data->'history') h
where kind='record' and not deleted;
grant select on public.ledger_records,public.ledger_accounts,public.ledger_categories,public.ledger_capture_history to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('ledger-media','ledger-media',false,5242880,array['image/png','image/jpeg','image/webp']);
create policy own_ledger_media on storage.objects for all to authenticated
using (bucket_id='ledger-media' and (storage.foldername(name))[1]=(select auth.uid())::text)
with check(bucket_id='ledger-media' and (storage.foldername(name))[1]=(select auth.uid())::text);

notify pgrst,'reload schema';
commit;
