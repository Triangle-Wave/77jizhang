begin;

-- ============================================================================
-- 1. 扩展 ledger_items 支持分期摊销计划与信用卡账单日同步，升级规则 2.0 与 AA 分摊校验
-- ============================================================================

alter table public.ledger_items drop constraint ledger_items_kind_check,
  add constraint ledger_items_kind_check check (
    kind in (
      'record','account','category',
      'savings_goal','savings_movement','payment_plan','payment_paid',
      'account_snapshot','ledger_book','merchant_rule','monthly_budget',
      'installment_plan','credit_card_cycle'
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
  allowed_fields text[] := array[
    'merchantKey','merchantName','category','updatedAt',
    'matchMode','targetBookUid','autoTag','autoReimburse','minAmountCents','afterHour'
  ];
begin
  if item_key !~ '^[0-9a-f]{32,64}$' then
    raise exception '商户分类规则标识无效' using errcode='22023';
  end if;
  if jsonb_typeof(d) is distinct from 'object'
    or not (d ?& req_fields)
    or (d - allowed_fields) <> '{}'::jsonb then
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
  if d ? 'matchMode' then
    if jsonb_typeof(d->'matchMode') is distinct from 'string'
      or (d->>'matchMode') not in ('EXACT','CONTAINS') then
      raise exception '规则匹配模式无效' using errcode='22023';
    end if;
  end if;
  if d ? 'targetBookUid' then
    if jsonb_typeof(d->'targetBookUid') is distinct from 'string'
      or ((d->>'targetBookUid') <> ''
          and (d->>'targetBookUid') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
      raise exception '规则目标账本无效' using errcode='22023';
    end if;
  end if;
  if d ? 'autoTag' then
    if jsonb_typeof(d->'autoTag') is distinct from 'string'
      or char_length(d->>'autoTag') > 24
      or (d->>'autoTag') ~ '[\s#]' then
      raise exception '规则自动标签无效' using errcode='22023';
    end if;
  end if;
  if d ? 'autoReimburse' then
    if jsonb_typeof(d->'autoReimburse') is distinct from 'boolean' then
      raise exception '规则自动待报销设置无效' using errcode='22023';
    end if;
  end if;
  if d ? 'minAmountCents' then
    if jsonb_typeof(d->'minAmountCents') is distinct from 'number'
      or (d->>'minAmountCents') !~ '^[0-9]+$'
      or (d->>'minAmountCents')::bigint not between 0 and 99999999999 then
      raise exception '规则最低金额无效' using errcode='22023';
    end if;
  end if;
  if d ? 'afterHour' then
    if jsonb_typeof(d->'afterHour') is distinct from 'number'
      or (d->>'afterHour') !~ '^-?[0-9]+$'
      or (d->>'afterHour')::integer not between -1 and 23 then
      raise exception '规则触发时段无效' using errcode='22023';
    end if;
  end if;
end $$;

create or replace function ledger_private.validate_installment_plan(item_key text, d jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  uuid_pattern constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  req_fields text[] := array[
    'recordUid','bookUid','totalCents','periods','feePerPeriodCents','startMonth','budgetAmortized','updatedAt'
  ];
begin
  if item_key !~ uuid_pattern then
    raise exception '分期计划标识无效' using errcode='22023';
  end if;
  if jsonb_typeof(d) is distinct from 'object'
    or not (d ?& req_fields)
    or (d - req_fields) <> '{}'::jsonb then
    raise exception '分期计划字段无效' using errcode='22023';
  end if;
  if jsonb_typeof(d->'recordUid') is distinct from 'string'
    or (d->>'recordUid') <> item_key then
    raise exception '分期关联账单标识无效' using errcode='22023';
  end if;
  if jsonb_typeof(d->'bookUid') is distinct from 'string'
    or ((d->>'bookUid') <> '' and (d->>'bookUid') !~ uuid_pattern) then
    raise exception '分期所属账本无效' using errcode='22023';
  end if;
  if jsonb_typeof(d->'totalCents') is distinct from 'number'
    or (d->>'totalCents') !~ '^[0-9]+$'
    or (d->>'totalCents')::bigint not between 1 and 99999999999 then
    raise exception '分期总金额无效' using errcode='22023';
  end if;
  if jsonb_typeof(d->'periods') is distinct from 'number'
    or (d->>'periods') !~ '^[0-9]+$'
    or (d->>'periods')::integer not between 2 and 60 then
    raise exception '分期期数须在 2 至 60 期之间' using errcode='22023';
  end if;
  if jsonb_typeof(d->'feePerPeriodCents') is distinct from 'number'
    or (d->>'feePerPeriodCents') !~ '^[0-9]+$'
    or (d->>'feePerPeriodCents')::bigint not between 0 and 99999999999 then
    raise exception '分期手续费无效' using errcode='22023';
  end if;
  if jsonb_typeof(d->'startMonth') is distinct from 'string'
    or (d->>'startMonth') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    raise exception '分期起始月份无效' using errcode='22023';
  end if;
  if jsonb_typeof(d->'budgetAmortized') is distinct from 'boolean' then
    raise exception '分期预算摊销设置无效' using errcode='22023';
  end if;
  if jsonb_typeof(d->'updatedAt') is distinct from 'number'
    or (d->>'updatedAt') !~ '^[0-9]+$'
    or (d->>'updatedAt')::bigint not between 0 and 4102444800000 then
    raise exception '分期更新时间无效' using errcode='22023';
  end if;
end $$;

create or replace function ledger_private.validate_credit_card_cycle(item_key text, d jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  uuid_pattern constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  req_fields text[] := array[
    'accountUid','statementDay','dueMode','dueDay','remindDaysBefore','updatedAt'
  ];
begin
  if item_key !~ uuid_pattern then
    raise exception '信用卡周期标识无效' using errcode='22023';
  end if;
  if jsonb_typeof(d) is distinct from 'object'
    or not (d ?& req_fields)
    or (d - req_fields) <> '{}'::jsonb then
    raise exception '信用卡账单日字段无效' using errcode='22023';
  end if;
  if jsonb_typeof(d->'accountUid') is distinct from 'string'
    or (d->>'accountUid') <> item_key then
    raise exception '信用卡账户标识无效' using errcode='22023';
  end if;
  if jsonb_typeof(d->'statementDay') is distinct from 'number'
    or (d->>'statementDay') !~ '^[0-9]+$'
    or (d->>'statementDay')::integer not between 1 and 28 then
    raise exception '信用卡账单日须在 1 至 28 日之间' using errcode='22023';
  end if;
  if jsonb_typeof(d->'dueMode') is distinct from 'string'
    or (d->>'dueMode') not in ('FIXED_DAY','DAYS_AFTER') then
    raise exception '信用卡还款规则无效' using errcode='22023';
  end if;
  if jsonb_typeof(d->'dueDay') is distinct from 'number'
    or (d->>'dueDay') !~ '^[0-9]+$'
    or (d->>'dueDay')::integer not between 1 and 30 then
    raise exception '信用卡还款日期数值无效' using errcode='22023';
  end if;
  if jsonb_typeof(d->'remindDaysBefore') is distinct from 'number'
    or (d->>'remindDaysBefore') !~ '^[0-9]+$'
    or (d->>'remindDaysBefore')::integer not in (0,1,3,5) then
    raise exception '信用卡提醒提前天数无效' using errcode='22023';
  end if;
  if jsonb_typeof(d->'updatedAt') is distinct from 'number'
    or (d->>'updatedAt') !~ '^[0-9]+$'
    or (d->>'updatedAt')::bigint not between 0 and 4102444800000 then
    raise exception '信用卡周期更新时间无效' using errcode='22023';
  end if;
end $$;

revoke all on function
  ledger_private.validate_installment_plan(text, jsonb),
  ledger_private.validate_credit_card_cycle(text, jsonb)
  from public, anon, authenticated;

create or replace function public.ledger_validate_record(d jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  r jsonb := d->'record';
  f jsonb;
  h jsonb;
  previous bigint := 0;
  n integer := 0;
  amount bigint;
  refunded bigint;
  field text;
  identity jsonb;
  scope text;
  split_item jsonb;
begin
  if jsonb_typeof(r) is distinct from 'object' then raise exception '账单字段无效' using errcode='22023'; end if;
  foreach field in array array['uid','source','origin','text','merchant','category','state','reason','note'] loop
    if jsonb_typeof(r->field) is distinct from 'string' then raise exception '账单文本字段无效' using errcode='22023'; end if;
  end loop;
  if not (r ?& array['uid','source','origin','text','receivedAt','amount','direction','merchant','category','occurredAt','transactionId','reliable','timeExplicit','state','reason','note','identities'])
    or jsonb_typeof(r->'reliable') <> 'boolean' or jsonb_typeof(r->'timeExplicit') <> 'boolean'
    or r->>'state' not in ('POSTED','REVIEW') or r->>'source' not in ('OCR','IMAGE','MANUAL','SMS','NOTIFICATION')
    or jsonb_typeof(r->'identities') <> 'array' or jsonb_array_length(r->'identities') > 16
    or length(r->>'merchant') > 1024 or length(r->>'category') > 1024 or length(r->>'text') > 32768
    or length(r->>'note') > 500 or length(r->>'reason') > 1024 or length(r->>'origin') > 1024
    or (r->>'transactionId' is not null and (jsonb_typeof(r->'transactionId') <> 'string' or length(r->>'transactionId') > 1024))
    or (r->>'receivedAt')::bigint not between 1 and 4102444800000
    or (r->>'occurredAt')::bigint not between 1 and 4102444800000
    or jsonb_typeof(r->'receivedAt') is distinct from 'number' or jsonb_typeof(r->'occurredAt') is distinct from 'number'
    or jsonb_typeof(d->'history') is distinct from 'array' or jsonb_array_length(d->'history') > 1000 then
    raise exception '账单字段无效' using errcode='22023';
  end if;
  if r ? 'bookUid' and r->'bookUid' is not null and r->'bookUid' <> 'null'::jsonb then
    if jsonb_typeof(r->'bookUid') is distinct from 'string'
      or (r->>'bookUid') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
      raise exception '所属账本标识无效' using errcode='22023';
    end if;
  end if;
  if r ? 'reimburseStatus' and r->'reimburseStatus' is not null and r->'reimburseStatus' <> 'null'::jsonb then
    if jsonb_typeof(r->'reimburseStatus') is distinct from 'string'
      or (r->>'reimburseStatus') not in ('NONE','PENDING','REIMBURSED') then
      raise exception '报销状态无效' using errcode='22023';
    end if;
  end if;
  if r ? 'excludeFromBudget' and r->'excludeFromBudget' is not null and r->'excludeFromBudget' <> 'null'::jsonb then
    if jsonb_typeof(r->'excludeFromBudget') is distinct from 'boolean' then
      raise exception '预算隔离设置无效' using errcode='22023';
    end if;
  end if;
  if r ? 'reimbursedAt' and r->'reimbursedAt' is not null and r->'reimbursedAt' <> 'null'::jsonb then
    if jsonb_typeof(r->'reimbursedAt') is distinct from 'number'
      or (r->>'reimbursedAt') !~ '^[0-9]+$'
      or (r->>'reimbursedAt')::bigint not between 0 and 4102444800000 then
      raise exception '核销时间无效' using errcode='22023';
    end if;
  end if;
  if r ? 'reimbursedNote' and r->'reimbursedNote' is not null and r->'reimbursedNote' <> 'null'::jsonb then
    if jsonb_typeof(r->'reimbursedNote') is distinct from 'string'
      or length(r->>'reimbursedNote') > 120 then
      raise exception '报销备注无效' using errcode='22023';
    end if;
  end if;
  if r ? 'authorName' and r->'authorName' is not null and r->'authorName' <> 'null'::jsonb then
    if jsonb_typeof(r->'authorName') is distinct from 'string'
      or length(r->>'authorName') > 40 then
      raise exception '记录成员名称无效' using errcode='22023';
    end if;
  end if;
  if r ? 'splitMembers' and r->'splitMembers' is not null and r->'splitMembers' <> 'null'::jsonb then
    if jsonb_typeof(r->'splitMembers') is distinct from 'array'
      or jsonb_array_length(r->'splitMembers') not between 1 and 10 then
      raise exception '分摊成员数量无效' using errcode='22023';
    end if;
    for split_item in select value from jsonb_array_elements(r->'splitMembers') loop
      if jsonb_typeof(split_item) is distinct from 'string'
        or (split_item #>> '{}') !~ '^[A-Za-z0-9_]{1,32}$' then
        raise exception '分摊成员名称无效' using errcode='22023';
      end if;
    end loop;
  end if;
  perform (r->>'uid')::uuid;
  for identity in select value from jsonb_array_elements(r->'identities') loop
    scope := identity->>'scope';
    if jsonb_typeof(identity->'scope') is distinct from 'string' or jsonb_typeof(identity->'value') is distinct from 'string'
      or length(identity->>'value') not between 4 and 160 or (identity->>'value') !~ '^[[:alnum:]_-]+$'
      or (scope not in ('wechat','alipay') and (scope !~ '^app:[A-Za-z0-9_.]+$' or length(scope) > 200 or substring(scope from 5) not like '%.%'
        or substring(scope from 5) in ('net.ankio.ledger','com.android.systemui','com.android.settings','android')
        or substring(scope from 5) ~* '(^|[.])(inputmethod|keyboard|launcher|permissioncontroller)([.]|$)')) then
      raise exception '交易标识无效' using errcode='22023';
    end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(r->'identities') e group by e->>'scope' having count(*) > 1) then
    raise exception '交易标识来源重复' using errcode='22023';
  end if;
  amount := (r->>'amount')::bigint;
  if r->>'direction' is not null and r->>'direction' not in ('EXPENSE','INCOME')
    or amount is not null and (amount < 0 or amount > 99999999999 or jsonb_typeof(r->'amount') <> 'number' or (r->>'amount') !~ '^[0-9]+$')
    or r->>'state' = 'POSTED' and (amount is null or r->>'direction' is null) then
    raise exception '账单金额或收支类型无效' using errcode='22023';
  end if;
  f := r->'refund';
  if f is not null and f <> 'null'::jsonb then
    if jsonb_typeof(f) is distinct from 'object' or not (f ?& array['provider','originalAmountCents','refundedCents','mode','refundId'])
      or jsonb_typeof(f->'provider') is distinct from 'string' or jsonb_typeof(f->'mode') is distinct from 'string'
      or jsonb_typeof(f->'originalAmountCents') is distinct from 'number' or jsonb_typeof(f->'refundedCents') is distinct from 'number'
      or f->>'provider' not in ('wechat','alipay') or f->>'mode' not in ('single','cumulative')
      or (f->>'originalAmountCents') !~ '^[0-9]+$' or (f->>'refundedCents') !~ '^[0-9]+$'
      or (f->>'originalAmountCents')::bigint not between 1 and 99999999999
      or (f->>'refundedCents')::bigint not between 1 and (f->>'originalAmountCents')::bigint
      or r->>'direction' <> 'EXPENSE'
      or f->>'mode' = 'single' and coalesce(length(f->>'refundId'), 0) = 0
      or r->>'state' = 'POSTED' and amount <> (f->>'originalAmountCents')::bigint - (f->>'refundedCents')::bigint then
      raise exception '退款净额或退款凭证无效' using errcode='22023';
    end if;
  elsif amount = 0 then
    raise exception '零金额需要完整退款凭证' using errcode='22023';
  end if;
  for h in select value from jsonb_array_elements(d->'history') loop
    n := n + 1; refunded := (h->>'refundedCents')::bigint;
    if jsonb_typeof(h) is distinct from 'object' then raise exception '识别历史字段无效' using errcode='22023'; end if;
    foreach field in array array['sequence','at','refundedCents'] loop
      if jsonb_typeof(h->field) is distinct from 'number' or (h->>field) !~ '^[0-9]+$' then raise exception '识别历史数值无效' using errcode='22023'; end if;
    end loop;
    foreach field in array array['kind','rawText','refundMode'] loop
      if jsonb_typeof(h->field) is distinct from 'string' then raise exception '识别历史文本无效' using errcode='22023'; end if;
    end loop;
    foreach field in array array['amountCents','refundAmountCents'] loop
      if h->>field is not null and (jsonb_typeof(h->field) <> 'number' or (h->>field) !~ '^[0-9]+$' or (h->>field)::bigint not between 0 and 99999999999) then
        raise exception '识别历史金额无效' using errcode='22023';
      end if;
    end loop;
    if not (h ?& array['sequence','at','kind','amountCents','refundedCents','rawText','refundMode','refundId','refundAmountCents','asset'])
      or (h->>'sequence')::integer <> n or refunded < previous or refunded > 99999999999
      or (h->>'at')::bigint not between 1 and 4102444800000 or length(h->>'rawText') > 32768
      or h->>'refundMode' not in ('single','cumulative')
      or (h->>'refundId' is not null and (jsonb_typeof(h->'refundId') <> 'string' or length(h->>'refundId') not between 1 and 160))
      or (n = 1 and h->>'kind' not in ('payment','refund_pending','partial_refund','full_refund'))
      or h->>'kind' not in ('payment','payment_supplement','refund_pending','refund_supplement','partial_refund','full_refund') then
      raise exception '账单识别历史无效' using errcode='22023';
    end if;
    if h->>'kind' in ('partial_refund','full_refund') then
      if f is null or f = 'null'::jsonb or refunded > (f->>'refundedCents')::bigint
        or (h->>'amountCents')::bigint <> (f->>'originalAmountCents')::bigint - refunded
        or h->>'refundMode' not in ('single','cumulative')
        or h->>'refundMode' = 'single' and (coalesce(length(h->>'refundId'), 0) = 0 or (h->>'refundAmountCents')::bigint <> refunded - previous)
        or n = 1 and h->>'refundMode' <> 'cumulative' then
        raise exception '退款历史与账单不一致' using errcode='22023';
      end if;
    elsif n > 1 and (refunded <> previous or h->>'refundId' is not null or h->>'refundAmountCents' is not null
      or (previous > 0 and (h->>'amountCents')::bigint <> (f->>'originalAmountCents')::bigint - previous)) then
      raise exception '补充截图不能改变退款金额' using errcode='22023';
    end if;
    previous := refunded;
  end loop;
  if (n > 1 or d->'history'->0->>'kind' in ('partial_refund','full_refund')) and previous <> coalesce((f->>'refundedCents')::bigint, 0) then
    raise exception '退款历史与汇总不一致' using errcode='22023';
  end if;
  if exists(select 1 from jsonb_array_elements(d->'history') e where e->>'refundMode' = 'single' and e->>'refundId' is not null group by e->>'refundId' having count(*) > 1) then
    raise exception '重复退款单号' using errcode='22023';
  end if;
  if (select count(distinct e->>'refundMode') from jsonb_array_elements(d->'history') e where e->>'kind' in ('partial_refund','full_refund')) > 1 then
    raise exception '退款口径冲突' using errcode='22023';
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
      where e->>'kind' in (
        'savings_movement','payment_paid','account_snapshot','ledger_book',
        'merchant_rule','monthly_budget','installment_plan','credit_card_cycle'
      ))) then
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
    if k is null or k not in (
        'record','account','category','savings_goal','savings_movement',
        'payment_plan','payment_paid','account_snapshot','ledger_book',
        'merchant_rule','monthly_budget','installment_plan','credit_card_cycle'
      )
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
      elsif k='installment_plan' then
        perform ledger_private.validate_installment_plan(item_key, d);
      elsif k='credit_card_cycle' then
        perform ledger_private.validate_credit_card_cycle(item_key, d);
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

-- ============================================================================
-- 2. 一人客服提效：工单内直接奖励 / 补偿 VIP 天数（带审计约束）
-- ============================================================================

alter table public.admin_audit_logs
  drop constraint admin_audit_logs_action_check,
  drop constraint admin_audit_logs_check,
  add constraint admin_audit_logs_action_check check (action in (
    'record.update','user.enable','user.disable','user.password_reset',
    'vip.grant','vip.adjust','vip.revoke','vip.plan_price',
    'vip.code_create','vip.code_void',
    'ticket.reply','ticket.close','ticket.reward_vip',
    'ops.config_update'
  )),
  add constraint admin_audit_logs_check check (
    case
      when action in ('vip.plan_price','vip.code_create') then
        target_user_id is null and target_key is not null and target_key in ('monthly','yearly','lifetime')
      when action = 'vip.code_void' then
        target_user_id is null and target_key is not null
      when action in ('ticket.reply','ticket.close','ticket.reward_vip') then
        target_user_id is not null and target_key is not null
      when action = 'ops.config_update' then
        target_user_id is null and target_key = 'global'
      else target_user_id is not null
    end
  );

create or replace function public.ledger_admin_ticket_reward_vip(
  p_actor uuid,
  p_ticket uuid,
  p_days integer,
  p_body text default null,
  p_close boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  now_ts timestamptz := statement_timestamp();
  today_cn date := (now_ts at time zone 'Asia/Shanghai')::date;
  cleaned_body text := btrim(coalesce(p_body, ''));
  current_ticket public.support_tickets;
  updated_ticket public.support_tickets;
  current_member public.vip_memberships;
  next_member public.vip_memberships;
  current_status text := 'ordinary';
  next_plan text := 'monthly';
  base_date date;
  next_end_date date;
  next_end_at timestamptz;
  next_status text;
  msg_id uuid;
begin
  perform ledger_private.require_admin(p_actor);
  if p_ticket is null then
    raise exception '工单标识无效' using errcode='22023';
  end if;
  if p_days is null or p_days not between 1 and 365 then
    raise exception '赠送 VIP 天数须在 1 至 365 天之间' using errcode='22023';
  end if;

  select * into current_ticket
  from public.support_tickets
  where id = p_ticket
  for update;
  if not found then
    raise exception '工单不存在' using errcode='PT404';
  end if;

  perform 1 from auth.users u where u.id = current_ticket.user_id and u.deleted_at is null for no key update;
  if not found then
    raise exception '用户不存在或已注销' using errcode='PT404';
  end if;

  if cleaned_body <> '' then
    if char_length(cleaned_body) > 1000 then
      raise exception '回复内容不能超过 1000 个字符' using errcode='22023';
    end if;
    if current_ticket.status = 'closed' then
      raise exception '该工单已结单，不能继续回复' using errcode='22023';
    end if;
  elsif coalesce(p_close, false) and current_ticket.status = 'closed' then
    raise exception '该工单已结单' using errcode='22023';
  end if;

  select * into current_member
  from public.vip_memberships
  where user_id = current_ticket.user_id
  for update;
  if found then
    current_status := ledger_private.vip_status(current_member);
  end if;

  if current_status = 'active' and current_member.plan_code = 'lifetime' then
    raise exception '该用户已是终身 VIP，无需赠送天数' using errcode='22023';
  end if;

  if current_status = 'active' and current_member.expires_at is not null then
    base_date := ((current_member.expires_at at time zone 'Asia/Shanghai') - interval '1 microsecond')::date;
    next_end_date := base_date + p_days;
    next_plan := case
      when current_member.plan_code in ('monthly','yearly') then current_member.plan_code
      else 'monthly'
    end;
  else
    next_end_date := today_cn + p_days;
    next_plan := case
      when current_member.user_id is not null and current_member.plan_code in ('monthly','yearly') then current_member.plan_code
      else 'monthly'
    end;
  end if;
  next_end_at := ((next_end_date + 1)::timestamp at time zone 'Asia/Shanghai');

  insert into public.vip_memberships as existing(user_id, plan_code, starts_at, expires_at, is_trial)
    values (current_ticket.user_id, next_plan, now_ts, next_end_at, false)
    on conflict (user_id) do update set
      plan_code = excluded.plan_code,
      starts_at = case
        when current_status = 'active' and existing.starts_at < excluded.expires_at then existing.starts_at
        else excluded.starts_at
      end,
      expires_at = excluded.expires_at,
      revoked_at = null,
      is_trial = false,
      version = existing.version + 1
    returning * into next_member;

  if cleaned_body <> '' then
    insert into public.support_ticket_messages(ticket_id, sender_role, sender_id, body, created_at)
      values (current_ticket.id, 'admin', p_actor, cleaned_body, now_ts)
      returning id into msg_id;
    next_status := case when coalesce(p_close, false) then 'closed' else 'replied' end;
    update public.support_tickets
      set status = next_status,
          unread_by_user = true,
          updated_at = now_ts
      where id = current_ticket.id
      returning * into updated_ticket;
  elsif coalesce(p_close, false) then
    update public.support_tickets
      set status = 'closed',
          unread_by_user = true,
          updated_at = now_ts
      where id = current_ticket.id
      returning * into updated_ticket;
  end if;

  insert into public.admin_audit_logs(
    actor_id, target_user_id, target_key, action, before_values, after_values, status, finished_at
  ) values (
    p_actor,
    current_ticket.user_id,
    current_ticket.id::text,
    'ticket.reward_vip',
    jsonb_build_object(
      'status', current_status,
      'planCode', current_member.plan_code,
      'expiresOn', (((current_member.expires_at at time zone 'Asia/Shanghai') - interval '1 microsecond')::date),
      'isTrial', coalesce(current_member.is_trial, false),
      'ticketStatus', current_ticket.status
    ),
    jsonb_build_object(
      'status', ledger_private.vip_status(next_member),
      'planCode', next_member.plan_code,
      'expiresOn', (((next_member.expires_at at time zone 'Asia/Shanghai') - interval '1 microsecond')::date),
      'isTrial', coalesce(next_member.is_trial, false),
      'grantedDays', p_days,
      'ticketStatus', coalesce(updated_ticket.status, current_ticket.status),
      'closedWithReward', coalesce(p_close, false),
      'messageId', msg_id
    ),
    'succeeded',
    now()
  );

  return public.ledger_admin_ticket(p_actor, current_ticket.id);
end $$;

revoke all on function
  public.ledger_admin_ticket_reward_vip(uuid, uuid, integer, text, boolean)
  from public, anon, authenticated;

grant execute on function
  public.ledger_admin_ticket_reward_vip(uuid, uuid, integer, text, boolean)
  to service_role;

notify pgrst, 'reload schema';
commit;
