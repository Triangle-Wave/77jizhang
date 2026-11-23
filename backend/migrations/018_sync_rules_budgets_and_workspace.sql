begin;

alter table public.ledger_items drop constraint ledger_items_kind_check,
  add constraint ledger_items_kind_check check (
    kind in (
      'record','account','category',
      'savings_goal','savings_movement','payment_plan','payment_paid',
      'account_snapshot','ledger_book','merchant_rule','monthly_budget'
    )
  );

create or replace function ledger_private.validate_merchant_rule(item_key text, d jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  req_fields text[] := array['merchantKey','merchantName','category','updatedAt'];
begin
  if item_key !~ '^[0-9a-f]{32,64}$' then
    raise exception '商户分类规则标识无效' using errcode='22023';
  end if;
  if jsonb_typeof(d) is distinct from 'object'
    or not (d ?& req_fields)
    or (d - req_fields) <> '{}'::jsonb then
    raise exception '商户分类规则字段无效' using errcode='22023';
  end if;
  if jsonb_typeof(d->'merchantKey') is distinct from 'string'
    or length(d->>'merchantKey') not between 1 and 128 then
    raise exception '商户规则键无效' using errcode='22023';
  end if;
  if jsonb_typeof(d->'merchantName') is distinct from 'string'
    or length(d->>'merchantName') > 80 then
    raise exception '商户名称无效' using errcode='22023';
  end if;
  if jsonb_typeof(d->'category') is distinct from 'string'
    or length(btrim(d->>'category')) not between 1 and 40
    or (d->>'category') <> btrim(d->>'category') then
    raise exception '商户默认分类无效' using errcode='22023';
  end if;
  if jsonb_typeof(d->'updatedAt') is distinct from 'number'
    or (d->>'updatedAt') !~ '^[0-9]+$'
    or (d->>'updatedAt')::bigint not between 0 and 4102444800000 then
    raise exception '商户规则更新时间无效' using errcode='22023';
  end if;
end $$;

create or replace function ledger_private.validate_monthly_budget(item_key text, d jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  req_fields text[] := array['bookUid','month','amountCents','carryForward','warnAt80','limits'];
  allowed_fields text[] := array['bookUid','month','amountCents','carryForward','warnAt80','limits','updatedAt'];
  key_book text := split_part(item_key, ':', 1);
  key_month text := split_part(item_key, ':', 2);
  lim_entry record;
  lim_count integer := 0;
begin
  if item_key !~ '^(default|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):[0-9]{4}-(0[1-9]|1[0-2])$' then
    raise exception '月预算标识无效' using errcode='22023';
  end if;
  if jsonb_typeof(d) is distinct from 'object'
    or not (d ?& req_fields)
    or (d - allowed_fields) <> '{}'::jsonb then
    raise exception '月预算字段无效' using errcode='22023';
  end if;
  if jsonb_typeof(d->'bookUid') is distinct from 'string'
    or jsonb_typeof(d->'month') is distinct from 'string' then
    raise exception '月预算文本字段无效' using errcode='22023';
  end if;
  if key_book = 'default' then
    if (d->>'bookUid') <> '' then
      raise exception '默认账本预算标识无效' using errcode='22023';
    end if;
  elsif (d->>'bookUid') <> key_book then
    raise exception '账本预算归属无效' using errcode='22023';
  end if;
  if (d->>'month') <> key_month then
    raise exception '月预算月份不一致' using errcode='22023';
  end if;
  if jsonb_typeof(d->'amountCents') is distinct from 'number'
    or (d->>'amountCents') !~ '^[0-9]+$'
    or (d->>'amountCents')::bigint not between 1 and 99999999999 then
    raise exception '月预算金额无效' using errcode='22023';
  end if;
  if jsonb_typeof(d->'carryForward') is distinct from 'boolean'
    or jsonb_typeof(d->'warnAt80') is distinct from 'boolean' then
    raise exception '月预算开关字段无效' using errcode='22023';
  end if;
  if jsonb_typeof(d->'limits') is distinct from 'object' then
    raise exception '分类限额格式无效' using errcode='22023';
  end if;
  for lim_entry in select key, value from jsonb_each(d->'limits') loop
    lim_count := lim_count + 1;
    if lim_count > 50 then
      raise exception '分类限额数量过多' using errcode='22023';
    end if;
    if length(btrim(lim_entry.key)) not between 1 and 40
      or lim_entry.key <> btrim(lim_entry.key)
      or jsonb_typeof(lim_entry.value) is distinct from 'number'
      or (lim_entry.value #>> '{}') !~ '^[0-9]+$'
      or (lim_entry.value #>> '{}')::bigint not between 1 and 99999999999 then
      raise exception '分类限额数值无效' using errcode='22023';
    end if;
  end loop;
  if d ? 'updatedAt' then
    if jsonb_typeof(d->'updatedAt') is distinct from 'number'
      or (d->>'updatedAt') !~ '^[0-9]+$'
      or (d->>'updatedAt')::bigint not between 0 and 4102444800000 then
      raise exception '月预算更新时间无效' using errcode='22023';
    end if;
  end if;
end $$;

create or replace function ledger_private.ledger_push_changes(p_request_id uuid, p_changes jsonb, p_plan_action boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid := auth.uid();
  c jsonb;
  d jsonb;
  k text;
  item_key text;
  actual bigint;
  existing_data jsonb;
  rev bigint;
  field text;
  result jsonb := '[]';
  replay public.ledger_pushes;
  identity jsonb;
  hash text;
  owner_kind text;
  owner_key text;
  new_plans jsonb := '{}';
begin
  if u is null then
    raise exception '请先登录' using errcode='28000';
  end if;
  if jsonb_typeof(p_changes) is distinct from 'array' or p_request_id is null or jsonb_array_length(p_changes)<1 or pg_column_size(p_changes)>16777216
    or (jsonb_array_length(p_changes)>200 and not exists(
      select 1 from jsonb_array_elements(p_changes) e
      where e->>'kind' in ('savings_movement','payment_paid','account_snapshot','ledger_book','merchant_rule','monthly_budget'))) then
    raise exception '同步请求无效或过大' using errcode='22023';
  end if;

  insert into public.ledger_sync_state(user_id) values(u) on conflict do nothing;
  select revision into rev from public.ledger_sync_state where user_id=u for update;
  select * into replay from public.ledger_pushes where user_id=u and request_id=p_request_id;
  if found then
    if replay.changes<>p_changes then
      raise exception '同步请求标识重复' using errcode='22023';
    end if;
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
    k := c->>'kind';
    item_key := c->>'key';
    d := c->'data';
    if k is null or k not in ('record','account','category','savings_goal','savings_movement','payment_plan','payment_paid','account_snapshot','ledger_book','merchant_rule','monthly_budget')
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
          result := result || jsonb_build_array(jsonb_build_object('kind',k,'key',item_key,'version',actual));
          continue;
        end if;
        raise exception '资产快照不可修改' using errcode='PT409';
      end if;
    end if;
    if (k='payment_paid' or (k='savings_movement' and not p_plan_action)) and actual is not null then
      if k='payment_paid' then
        raise exception '本期已缴，请勿重复确认' using errcode='PT409';
      end if;
      raise exception '存取明细已存在' using errcode='PT409';
    end if;
    if coalesce(actual,0)<>(c->>'expectedVersion')::bigint then
      raise exception '账本已在其他设备更新，请处理同步冲突' using errcode='PT409';
    end if;

    if not (c->>'deleted')::boolean then
      if jsonb_typeof(d)<>'object' then
        raise exception '同步数据无效' using errcode='22023';
      end if;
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
        if d->'record'->>'uid'<>item_key then
          raise exception '账单标识不一致' using errcode='22023';
        end if;
        for hash in select e->>'asset' from jsonb_array_elements(d->'history') e where e->>'asset' is not null
          union select d->>'icon' where d->>'icon' is not null loop
          if hash!~'^[0-9a-f]{64}$' or not exists(select 1 from storage.objects where bucket_id='ledger-media' and name=u::text||'/'||hash) then
            raise exception '账单图片尚未上传' using errcode='22023';
          end if;
        end loop;
      elsif k='account' then
        foreach field in array array['uid','name','description','kind','type'] loop
          if jsonb_typeof(d->field) is distinct from 'string' then
            raise exception '账户字段无效' using errcode='22023';
          end if;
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
      elsif k='merchant_rule' then
        perform ledger_private.validate_merchant_rule(item_key, d);
      elsif k='monthly_budget' then
        perform ledger_private.validate_monthly_budget(item_key, d);
      elsif k='account_snapshot' then
        null;
      else
        perform ledger_private.validate_plan_v2(k,item_key,d);
        if k='savings_goal' and not p_plan_action and actual is not null and exists(
          select 1 from public.ledger_items i where i.user_id=u and i.kind=k and i.key=item_key and
            (i.data->>'status'<>'ACTIVE' or
             (i.data-array['name','target','icon','mode','installmentDay','installmentAmount','targetDate','remind','updatedAt'])<>
             (d-array['name','target','icon','mode','installmentDay','installmentAmount','targetDate','remind','updatedAt']))
        ) then
          raise exception '心愿状态已变更，请重新打开' using errcode='PT409';
        end if;
        if k in ('savings_movement','payment_paid') then
          owner_kind := case k when 'savings_movement' then 'savings_goal' else 'payment_plan' end;
          owner_key := case k when 'savings_movement' then d->>'goalUid' else split_part(item_key,':',1) end;
          if not exists(select 1 from public.ledger_items
                         where user_id=u and kind=owner_kind and key=owner_key and not deleted) then
            raise exception '对应的计划不存在' using errcode='22023';
          end if;
          if not p_plan_action and not (new_plans ? (owner_kind||':'||owner_key)) then
            raise exception '请在线提交存取或缴费' using errcode='22023';
          end if;
        elsif actual is null then
          new_plans := new_plans || jsonb_build_object(k||':'||item_key,true);
        end if;
      end if;
    end if;

    if k='record' then
      delete from public.ledger_identity_keys where user_id=u and record_key=item_key;
      if not(c->>'deleted')::boolean and d->'record'->>'state'='POSTED' then
        for identity in select value from jsonb_array_elements(d->'record'->'identities') loop
          begin
            insert into public.ledger_identity_keys values(u,identity->>'scope',identity->>'value',item_key);
          exception when unique_violation then
            raise exception '同一交易已有账单，请核对后删除重复记录' using errcode='23505';
          end;
        end loop;
      end if;
    end if;

    rev := rev + 1;
    insert into public.ledger_items(user_id,kind,key,version,deleted,data)
      values(u,k,item_key,rev,(c->>'deleted')::boolean,case when (c->>'deleted')::boolean then null else d end)
      on conflict(user_id,kind,key) do update set version=excluded.version,deleted=excluded.deleted,data=excluded.data;
    result := result || jsonb_build_array(jsonb_build_object('kind',k,'key',item_key,'version',rev));
  end loop;

  update public.ledger_sync_state set revision=rev where user_id=u;
  insert into public.ledger_pushes(user_id,request_id,changes,result) values(u,p_request_id,p_changes,result);
  return result;
end $$;

create or replace function public.ledger_admin_summary(p_actor uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  now_ts timestamptz := statement_timestamp();
  today_cn date := (now_ts at time zone 'Asia/Shanghai')::date;
  cutoff_7d_ms bigint := (extract(epoch from (now_ts - interval '7 days')) * 1000)::bigint;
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
    'trialClaimedCount', (
      select count(*)
      from public.vip_trials tr
      join auth.users u on u.id = tr.user_id
      where u.deleted_at is null
    ),
    'trialConvertedCount', (
      select count(*)
      from public.vip_trials tr
      join public.vip_memberships m on m.user_id = tr.user_id
      join auth.users u on u.id = tr.user_id
      where u.deleted_at is null and m.is_trial = false and m.revoked_at is null
    ),
    'vipCodesTotal', (select count(*) from public.vip_redemption_codes),
    'vipCodesRedeemed', (select count(*) from public.vip_redemption_codes where status = 'redeemed'),
    'vipCodesUnused', (
      select count(*)
      from public.vip_redemption_codes
      where status = 'unused' and (redeem_until is null or redeem_until >= today_cn)
    ),
    'openTicketsCount', (
      select count(*)
      from public.support_tickets t
      join auth.users u on u.id = t.user_id
      where u.deleted_at is null and t.status = 'open'
    ),
    'openVipTicketsCount', (
      select count(*)
      from public.support_tickets t
      join auth.users u on u.id = t.user_id
      where u.deleted_at is null and t.status = 'open' and t.vip_priority = true
    ),
    'ticketCategories', (
      select jsonb_build_object(
        'recognition', count(*) filter (where t.category = 'recognition'),
        'sync_vip', count(*) filter (where t.category = 'sync_vip'),
        'suggestion', count(*) filter (where t.category = 'suggestion'),
        'other', count(*) filter (where t.category = 'other')
      )
      from public.support_tickets t
      join auth.users u on u.id = t.user_id
      where u.deleted_at is null and t.status = 'open'
    ),
    'records', (select count(*) from ledger_private.bills),
    'pending', (select count(*) from ledger_private.bills where state = 'REVIEW'),
    'reviewRatePct', (
      select coalesce(round((count(*) filter (where state = 'REVIEW') * 100.0 / nullif(count(*), 0))::numeric, 1), 0)
      from ledger_private.bills
    ),
    'pending7d', (
      select count(*)
      from ledger_private.bills
      where state = 'REVIEW' and occurred_at < cutoff_7d_ms
    ),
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
    'openTickets', public.ledger_admin_tickets(p_actor, '{"status":"open"}'::jsonb, 1, 5)->'items',
    'recentActions', public.ledger_admin_audit(p_actor, 1, 5)->'items'
  );
end $$;

notify pgrst, 'reload schema';
commit;
