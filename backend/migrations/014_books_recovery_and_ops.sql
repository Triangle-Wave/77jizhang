begin;

-- 1. 多账本同步支持（ledger_book + record.bookUid）
alter table public.ledger_items drop constraint ledger_items_kind_check,
  add constraint ledger_items_kind_check check (
    kind in (
      'record','account','category',
      'savings_goal','savings_movement','payment_plan','payment_paid',
      'account_snapshot','ledger_book'
    )
  );

create function ledger_private.validate_ledger_book(item_key text, d jsonb) returns void
language plpgsql immutable set search_path='' as $$
declare
  uuid_pattern constant text := '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
  fields constant text[] := array['uid','name','icon','sortOrder','createdAt','updatedAt'];
  field text;
begin
  if jsonb_typeof(d) is distinct from 'object' or not (d ?& fields) or (d - fields) <> '{}'::jsonb then
    raise exception '账本字段无效' using errcode='22023';
  end if;
  foreach field in array array['uid','name','icon'] loop
    if jsonb_typeof(d->field) is distinct from 'string' then
      raise exception '账本文本字段无效' using errcode='22023';
    end if;
  end loop;
  if d->>'uid' <> item_key or (d->>'uid') !~ uuid_pattern then
    raise exception '账本标识无效' using errcode='22023';
  end if;
  if length(btrim(d->>'name')) not between 1 and 24 or d->>'name' <> btrim(d->>'name') or btrim(d->>'name') = '日常账本' then
    raise exception '账本名称需为 1 至 24 个字符，且不能与默认账本重名' using errcode='22023';
  end if;
  if coalesce(d->>'icon','') not in ('daily','travel','home','work','study','baby','car','pet','wedding','gift') then
    raise exception '账本图标无效' using errcode='22023';
  end if;
  foreach field in array array['sortOrder','createdAt','updatedAt'] loop
    if jsonb_typeof(d->field) is distinct from 'number' or (d->>field) !~ '^[0-9]+$' then
      raise exception '账本数值字段无效' using errcode='22023';
    end if;
  end loop;
  if (d->>'sortOrder')::bigint not between 0 and 999
    or (d->>'createdAt')::bigint not between 1 and 4102444800000
    or (d->>'updatedAt')::bigint not between 1 and 4102444800000 then
    raise exception '账本参数超出范围' using errcode='22023';
  end if;
end $$;

revoke all on function ledger_private.validate_ledger_book(text, jsonb) from public, anon, authenticated;

create or replace function public.ledger_validate_record(d jsonb) returns void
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
  if r ? 'bookUid' and r->'bookUid' is not null and r->'bookUid'<>'null'::jsonb then
    if jsonb_typeof(r->'bookUid') is distinct from 'string'
      or (r->>'bookUid')!~'^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
      raise exception '所属账本标识无效' using errcode='22023';
    end if;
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

create or replace function ledger_private.ledger_push_changes(p_request_id uuid,p_changes jsonb,p_plan_action boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); c jsonb; d jsonb; k text; item_key text; actual bigint; existing_data jsonb; rev bigint; field text;
  result jsonb:='[]'; replay public.ledger_pushes; identity jsonb; hash text; owner_kind text; owner_key text;
  new_plans jsonb:='{}';
begin
  if u is null then raise exception '请先登录' using errcode='28000'; end if;
  if jsonb_typeof(p_changes) is distinct from 'array' or p_request_id is null or jsonb_array_length(p_changes)<1 or pg_column_size(p_changes)>16777216
    or (jsonb_array_length(p_changes)>200 and not exists(
      select 1 from jsonb_array_elements(p_changes) e where e->>'kind' in ('savings_movement','payment_paid','account_snapshot','ledger_book'))) then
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
  for c in select value from jsonb_array_elements(p_changes)
    order by case
      when value->>'kind'='ledger_book' then -1
      when value->>'kind' in ('savings_movement','payment_paid') then 1
      else 0 end,
      value->>'kind',value->>'key' loop
    k:=c->>'kind'; item_key:=c->>'key'; d:=c->'data';
    if k is null or k not in ('record','account','category','savings_goal','savings_movement','payment_plan','payment_paid','account_snapshot','ledger_book')
      or item_key is null or length(item_key) not between 1 and 80
      or not (c ?& array['expectedVersion','deleted','data']) or jsonb_typeof(c->'deleted')<>'boolean'
      or jsonb_typeof(c->'expectedVersion') is distinct from 'number' or (c->>'expectedVersion')!~'^[0-9]+$' then
      raise exception '同步字段无效' using errcode='22023';
    end if;
    select version,data into actual,existing_data from public.ledger_items where user_id=u and kind=k and key=item_key;
    if k in ('savings_goal','savings_movement','payment_plan','payment_paid','account_snapshot') and (c->>'deleted')::boolean then
      raise exception '不能删除计划或已确认明细' using errcode='22023';
    end if;
    if k='account_snapshot' then
      perform ledger_private.validate_account_snapshot(item_key,d);
      if actual is not null then
        if existing_data=d then
          result:=result||jsonb_build_array(jsonb_build_object('kind',k,'key',item_key,'version',actual));
          continue;
        end if;
        raise exception '资产快照不可修改' using errcode='PT409';
      end if;
    end if;
    if (k='payment_paid' or (k='savings_movement' and not p_plan_action)) and actual is not null then
      if k='payment_paid' then raise exception '本期已缴，请勿重复确认' using errcode='PT409'; end if;
      raise exception '存取明细已存在' using errcode='PT409';
    end if;
    if coalesce(actual,0)<>(c->>'expectedVersion')::bigint then
      raise exception '账本已在其他设备更新，请处理同步冲突' using errcode='PT409';
    end if;
    if not (c->>'deleted')::boolean then
      if jsonb_typeof(d)<>'object' then raise exception '同步数据无效' using errcode='22023'; end if;
      if k='record' then
        perform public.ledger_validate_record(d);
        if d->'record'->>'sourceType' is not null then
          if d->'record'->>'sourceType'<>'WISH_FULFILL' or d->'record'->>'sourceRefId' is null
            or d->'record'->>'idempotencyKey' is null or d->'record'->>'direction'<>'EXPENSE' then
            raise exception '账单来源无效' using errcode='22023';
          end if;
          perform (d->'record'->>'sourceRefId')::uuid,(d->'record'->>'idempotencyKey')::uuid;
        elsif d->'record'->>'sourceRefId' is not null or d->'record'->>'idempotencyKey' is not null then
          raise exception '账单来源无效' using errcode='22023';
        end if;
        if actual is not null and exists(select 1 from public.ledger_items i where i.user_id=u and i.kind=k and i.key=item_key and not i.deleted and
          (i.data->'record'->>'sourceType',i.data->'record'->>'sourceRefId',i.data->'record'->>'idempotencyKey')
          is distinct from (d->'record'->>'sourceType',d->'record'->>'sourceRefId',d->'record'->>'idempotencyKey')) then
          raise exception '不能修改账单来源' using errcode='22023';
        end if;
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
        if not(d ?& array['uid','name','description','amountCents','kind','type'])
          or d - array['uid','name','description','amountCents','kind','type','bucket'] <> '{}'::jsonb
          or d->>'uid'<>item_key
          or length(btrim(d->>'name')) not between 1 and 40 or d->>'name'<>btrim(d->>'name') or length(d->>'description')>80
          or d->>'type' not in ('ASSET','LIABILITY') or not ledger_private.valid_account_kind(d->>'kind')
          or jsonb_typeof(d->'amountCents') is distinct from 'number' or (d->>'amountCents')!~'^[0-9]+$' or (d->>'amountCents')::bigint not between 0 and 99999999999 then
          raise exception '资产账户无效' using errcode='22023';
        end if;
        if d ? 'bucket' then
          if jsonb_typeof(d->'bucket') is distinct from 'string'
            or not ledger_private.valid_account_bucket(d->>'bucket', d->>'type') then
            raise exception '账户资金分层无效' using errcode='22023';
          end if;
        else
          d := d || jsonb_build_object('bucket', ledger_private.default_account_bucket(d->>'kind', d->>'type'));
        end if;
        perform (d->>'uid')::uuid;
      elsif k='category' then
        if jsonb_typeof(d->'name') is distinct from 'string' or jsonb_typeof(d->'direction') is distinct from 'string' then
          raise exception '分类字段无效' using errcode='22023';
        end if;
        if not(d ?& array['name','direction']) or d->>'direction' not in ('EXPENSE','INCOME')
          or length(btrim(d->>'name')) not between 1 and 40 or d->>'name'<>btrim(d->>'name') or item_key<>((d->>'direction')||':'||(d->>'name')) then
          raise exception '分类无效' using errcode='22023';
        end if;
      elsif k='ledger_book' then
        perform ledger_private.validate_ledger_book(item_key, d);
        if actual is null and not p_plan_action then
          if (select count(*) from public.ledger_items i where i.user_id=u and i.kind='ledger_book' and not i.deleted and i.key<>item_key) >= 20 then
            raise exception '自定义账本最多创建 20 个' using errcode='22023';
          end if;
        end if;
      elsif k='account_snapshot' then
        null;
      else
        perform ledger_private.validate_plan_v2(k,item_key,d);
        if k='savings_goal' and not p_plan_action and actual is not null and exists(
          select 1 from public.ledger_items i where i.user_id=u and i.kind=k and i.key=item_key and
            (i.data->>'status'<>'ACTIVE' or
             (i.data-array['name','target','icon','mode','installmentDay','installmentAmount','targetDate','remind','updatedAt'])<>
             (d-array['name','target','icon','mode','installmentDay','installmentAmount','targetDate','remind','updatedAt']))
        ) then raise exception '心愿状态已变更，请重新打开' using errcode='PT409'; end if;
        if k in ('savings_movement','payment_paid') then
          owner_kind:=case k when 'savings_movement' then 'savings_goal' else 'payment_plan' end;
          owner_key:=case k when 'savings_movement' then d->>'goalUid' else split_part(item_key,':',1) end;
          if not exists(select 1 from public.ledger_items
                         where user_id=u and kind=owner_kind and key=owner_key and not deleted) then
            raise exception '对应的计划不存在' using errcode='22023';
          end if;
          if not p_plan_action and not (new_plans ? (owner_kind||':'||owner_key)) then
            raise exception '请在线提交存取或缴费' using errcode='22023';
          end if;
        elsif actual is null then
          new_plans:=new_plans||jsonb_build_object(k||':'||item_key,true);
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

create or replace function public.ledger_backup_merge(p_items jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); batch jsonb; imported integer:=0; ms bigint:=(extract(epoch from clock_timestamp())*1000)::bigint;
begin
  if not public.ledger_user_enabled() then raise exception '账号已停用或登录已失效' using errcode='42501'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or pg_column_size(p_items)>134217728
    or exists(select 1 from jsonb_array_elements(p_items) e group by e->>'kind',e->>'key' having count(*)>1) then
    raise exception '备份内容无效或重复' using errcode='22023';
  end if;
  insert into public.ledger_sync_state(user_id) values(u) on conflict do nothing;
  perform 1 from public.ledger_sync_state where user_id=u for update;
  for batch in
    with incoming as (
      select e->>'kind' as kind, e->>'key' as key,
        case
          when e->>'kind' = 'account' and jsonb_typeof(e->'data') = 'object' and not ((e->'data') ? 'bucket') then
            (e->'data') || jsonb_build_object('bucket', ledger_private.default_account_bucket(e->'data'->>'kind', e->'data'->>'type'))
          else e->'data'
        end as data
      from jsonb_array_elements(p_items) e
    ), new_rows as (
      select kind,key,data from incoming e
      where not exists(select 1 from public.ledger_items i where i.user_id=u and i.kind=e.kind and i.key=e.key)
        and not exists(select 1 from public.ledger_items i where i.user_id=u and
          ((e.kind='savings_movement' and i.kind='savings_goal' and i.key=e.data->>'goalUid') or
           (e.kind='payment_paid' and i.kind='payment_plan' and i.key=split_part(e.key,':',1))))
    ), baseline_snapshots as (
      select 'account_snapshot'::text as kind,s.uid as key,
        jsonb_build_object(
          'uid',s.uid,'accountUid',a.key,'accountName',a.data->>'name',
          'accountKind',a.data->>'kind','accountType',a.data->>'type',
          'previousCents',null,'amountCents',a.data->'amountCents',
          'description',a.data->>'description','eventType','CREATED',
          'batchUid',null,'recordedAt',ms
        ) as data
      from new_rows a
      cross join lateral (select gen_random_uuid()::text as uid) s
      where a.kind='account'
        and not exists(select 1 from incoming x where x.kind='account_snapshot' and x.data->>'accountUid'=a.key)
        and not exists(select 1 from public.ledger_items i where i.user_id=u and i.kind='account_snapshot' and not i.deleted and i.data->>'accountUid'=a.key)
    ), combined as (
      select * from new_rows
      union all
      select * from baseline_snapshots
    ), numbered as (
      select *,row_number() over(
        order by case
          when kind='ledger_book' then -1
          when kind in ('savings_movement','payment_paid') then 1
          else 0 end,
          kind,key
      ) as n
      from combined
    )
    select jsonb_agg(ledger_private.wish_change(kind,key,0,data) order by n) from numbered group by (n-1)/50 order by (n-1)/50
  loop
    perform ledger_private.ledger_push_changes(gen_random_uuid(),batch,true);
    imported:=imported+jsonb_array_length(batch);
  end loop;
  return jsonb_build_object('imported',imported);
end $$;

-- 2. 一次性离线恢复码表与自助重设密码 RPC
create table public.user_recovery_codes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code_hash text not null,
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  locked_until timestamptz,
  updated_at timestamptz not null default statement_timestamp()
);

alter table public.user_recovery_codes enable row level security;
revoke all on public.user_recovery_codes from public, anon, authenticated;

create function ledger_private.generate_recovery_code_plain() returns text
language plpgsql volatile security definer set search_path='' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  byte_indices constant integer[] := array[0,1,2,3,4,5,7,9,10,11,12,13];
  raw bytea;
  plain text := '77REC-';
  i integer;
begin
  raw := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
  for i in 1..12 loop
    if i in (5, 9) then
      plain := plain || '-';
    end if;
    plain := plain || substr(alphabet, (get_byte(raw, byte_indices[i]) & 31) + 1, 1);
  end loop;
  return plain;
end $$;

revoke all on function ledger_private.generate_recovery_code_plain() from public, anon, authenticated;

create function public.ledger_recovery_code_status() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  owner_id uuid := auth.uid();
  rec_row public.user_recovery_codes;
begin
  if owner_id is null then
    raise exception '请先登录' using errcode='28000';
  end if;
  if not public.ledger_user_enabled() then
    raise exception '账号已停用或登录已失效' using errcode='42501';
  end if;
  select * into rec_row from public.user_recovery_codes where user_id = owner_id;
  if not found then
    return jsonb_build_object('hasCode', false, 'updatedAt', null);
  end if;
  return jsonb_build_object('hasCode', true, 'updatedAt', rec_row.updated_at);
end $$;

create function public.ledger_generate_recovery_code() returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  owner_id uuid := auth.uid();
  plain text;
  saved_row public.user_recovery_codes;
begin
  if owner_id is null then
    raise exception '请先登录' using errcode='28000';
  end if;
  if not public.ledger_user_enabled() then
    raise exception '账号已停用或登录已失效' using errcode='42501';
  end if;
  plain := ledger_private.generate_recovery_code_plain();
  insert into public.user_recovery_codes(user_id, code_hash, failed_attempts, locked_until, updated_at)
    values(owner_id, extensions.crypt(plain, extensions.gen_salt('bf', 10)), 0, null, statement_timestamp())
    on conflict(user_id) do update set
      code_hash = excluded.code_hash,
      failed_attempts = 0,
      locked_until = null,
      updated_at = excluded.updated_at
    returning * into saved_row;
  return jsonb_build_object('code', plain, 'updatedAt', saved_row.updated_at);
end $$;

create function public.ledger_reset_password_with_recovery_code(
  p_username text,
  p_recovery_code text,
  p_new_password text
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  name text := lower(btrim(coalesce(p_username, '')));
  cleaned text;
  formatted text;
  target_user auth.users;
  rec_row public.user_recovery_codes;
  next_attempts integer;
  next_code text;
  now_ts timestamptz := statement_timestamp();
begin
  if name !~ '^[a-z0-9_]{3,32}$' then
    return jsonb_build_object('ok', false, 'error', '用户名需为 3 至 32 位字母、数字或下划线');
  end if;
  if p_new_password is null or char_length(p_new_password) not between 7 and 128 then
    return jsonb_build_object('ok', false, 'error', '新密码需为 7 至 128 位');
  end if;
  cleaned := regexp_replace(upper(btrim(coalesce(p_recovery_code, ''))), '[\s-]+', '', 'g');
  if cleaned !~ '^77REC[A-HJ-NP-Z2-9]{12}$' then
    return jsonb_build_object('ok', false, 'error', '恢复码格式无效，请核对后重试');
  end if;
  formatted := '77REC-' || substr(cleaned, 6, 4) || '-' || substr(cleaned, 10, 4) || '-' || substr(cleaned, 14, 4);

  select * into target_user
    from auth.users
    where email = name || '@users.huiming.app' and deleted_at is null
    for no key update;
  if not found then
    return jsonb_build_object('ok', false, 'error', '用户名或恢复码不正确');
  end if;
  if target_user.banned_until is not null and target_user.banned_until > now_ts then
    return jsonb_build_object('ok', false, 'error', '账号已停用，无法重设密码');
  end if;

  select * into rec_row
    from public.user_recovery_codes
    where user_id = target_user.id
    for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', '该账号尚未生成恢复码，请联系管理员');
  end if;
  if rec_row.locked_until is not null and rec_row.locked_until > now_ts then
    return jsonb_build_object('ok', false, 'error', '尝试次数过多，请 15 分钟后再试');
  end if;

  if extensions.crypt(formatted, rec_row.code_hash) is distinct from rec_row.code_hash then
    next_attempts := (case when rec_row.locked_until is not null and rec_row.locked_until <= now_ts then 0 else rec_row.failed_attempts end) + 1;
    update public.user_recovery_codes
      set failed_attempts = next_attempts,
          locked_until = case when next_attempts >= 5 then now_ts + interval '15 minutes' else null end
      where user_id = target_user.id;
    if next_attempts >= 5 then
      return jsonb_build_object('ok', false, 'error', '尝试次数过多，请 15 分钟后再试');
    end if;
    return jsonb_build_object('ok', false, 'error', '用户名或恢复码不正确');
  end if;

  update auth.users
    set encrypted_password = extensions.crypt(p_new_password, extensions.gen_salt('bf', 10)),
        updated_at = now()
    where id = target_user.id;

  delete from auth.sessions where user_id = target_user.id;

  next_code := ledger_private.generate_recovery_code_plain();
  update public.user_recovery_codes
    set code_hash = extensions.crypt(next_code, extensions.gen_salt('bf', 10)),
        failed_attempts = 0,
        locked_until = null,
        updated_at = now_ts
    where user_id = target_user.id;

  return jsonb_build_object('ok', true, 'newRecoveryCode', next_code, 'updatedAt', now_ts);
end $$;

revoke all on function public.ledger_recovery_code_status(), public.ledger_generate_recovery_code() from public, anon;
grant execute on function public.ledger_recovery_code_status(), public.ledger_generate_recovery_code() to authenticated;

revoke all on function public.ledger_reset_password_with_recovery_code(text, text, text) from public;
grant execute on function public.ledger_reset_password_with_recovery_code(text, text, text) to anon, authenticated;

-- 3. 升级工作台运营漏斗摘要
create or replace function public.ledger_admin_summary(p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  now_ts timestamptz := statement_timestamp();
  today_cn date := (now_ts at time zone 'Asia/Shanghai')::date;
begin
  perform ledger_private.require_admin(p_actor);
  return jsonb_build_object(
    'users', (select count(*) from auth.users where deleted_at is null),
    'newUsers7d', (select count(*) from auth.users where deleted_at is null and created_at >= now_ts - interval '7 days'),
    'activeSyncUsers7d', (select count(distinct user_id) from public.ledger_pushes where created_at >= now_ts - interval '7 days'),
    'activeSyncUsers30d', (select count(distinct user_id) from public.ledger_pushes where created_at >= now_ts - interval '30 days'),
    'activeVipCount', (
      select count(*)
      from public.vip_memberships m
      join auth.users u on u.id = m.user_id
      where u.deleted_at is null and ledger_private.vip_status(m) = 'active'
    ),
    'vipCodesTotal', (select count(*) from public.vip_redemption_codes),
    'vipCodesRedeemed', (select count(*) from public.vip_redemption_codes where status = 'redeemed'),
    'vipCodesUnused', (
      select count(*)
      from public.vip_redemption_codes
      where status = 'unused' and (redeem_until is null or redeem_until >= today_cn)
    ),
    'records', (select count(*) from ledger_private.bills),
    'pending', (select count(*) from ledger_private.bills where state = 'REVIEW'),
    'channels', (
      select jsonb_build_object(
        'autoCapture', count(*) filter (where (source = 'OCR' and coalesce(origin,'') like 'payment_auto:%') or source in ('SMS','NOTIFICATION')),
        'shake', count(*) filter (where source = 'OCR' and coalesce(origin,'') not like 'payment_auto:%'),
        'imageImport', count(*) filter (where source = 'IMAGE'),
        'statementImport', count(*) filter (where source = 'MANUAL' and coalesce(origin,'') in ('微信支付','支付宝')),
        'manual', count(*) filter (where source = 'MANUAL' and coalesce(origin,'') not in ('微信支付','支付宝'))
      )
      from ledger_private.bills
      where state = 'POSTED'
    ),
    'pendingRecords', public.ledger_admin_records(p_actor, '{"state":"REVIEW"}', 1, 5)->'items',
    'recentActions', public.ledger_admin_audit(p_actor, 1, 5)->'items'
  );
end $$;

revoke all on function public.ledger_validate_record(jsonb), public.ledger_admin_summary(uuid) from public, anon, authenticated;
grant execute on function public.ledger_admin_summary(uuid) to service_role;

notify pgrst, 'reload schema';
commit;
