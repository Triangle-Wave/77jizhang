begin;

-- ============================================================================
-- 1. 订阅 / 固定收入多周期计划与单据报销状态服务端校验与触发器更新
-- ============================================================================

create or replace function ledger_private.validate_plan_item(k text, item_key text, d jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  uuid_pattern constant text := '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
  fields text[];
  extra_optional text[] := array[]::text[];
begin
  fields := case k
    when 'savings_goal' then array['name','target','icon','mode','installmentDay','installmentAmount','targetDate','remind']
    when 'savings_movement' then array['goalUid','amount','at','note','accountUid','accountName','withdrawal']
    when 'payment_plan' then array['name','amount','kind','repeat','starts','day','remindDays','remindAt','autoRecord','accountUid']
    when 'payment_paid' then array['due','name','amount','kind','paidAt','paidAmount','recordUid','accountUid','accountName']
  end;
  extra_optional := case k
    when 'payment_plan' then array['cycle','planDirection']
    when 'payment_paid' then array['planDirection']
    else array[]::text[]
  end;
  if jsonb_typeof(d) is distinct from 'object' or not (d ?& fields) or (d - fields - extra_optional) <> '{}'::jsonb
    or (case k when 'payment_paid' then split_part(item_key, ':', 1) else item_key end) !~ uuid_pattern
    or (d->>'accountUid' is not null and (d->>'accountUid') !~ uuid_pattern)
    or (d->>'accountName' is not null and (jsonb_typeof(d->'accountName') <> 'string' or length(d->>'accountName') not between 1 and 40))
    or (k <> 'savings_movement' and (jsonb_typeof(d->'name') is distinct from 'string'
        or length(btrim(d->>'name')) not between 1 and 40)) then
    raise exception '计划字段无效' using errcode='22023';
  end if;
  if k = 'savings_goal' then
    perform ledger_private.plan_integer(d, 'target', 1, 99999999999);
    if jsonb_typeof(d->'remind') is distinct from 'boolean'
      or coalesce(d->>'icon', '') not in ('pig','travel','camera','gift','laptop')
      or coalesce(d->>'mode', '') not in ('FREE','FIXED')
      or ((d->>'remind')::boolean and d->>'targetDate' is null) then
      raise exception '心愿设置无效' using errcode='22023';
    end if;
    if d->>'targetDate' is not null then perform ledger_private.plan_date(d->>'targetDate'); end if;
    if d->>'mode' = 'FIXED' then
      perform ledger_private.plan_integer(d, 'installmentDay', 1, 31);
      perform ledger_private.plan_integer(d, 'installmentAmount', 1, 99999999999);
    elsif d->>'installmentDay' is not null or d->>'installmentAmount' is not null then
      raise exception '自由存不需要固定存入金额或日期' using errcode='22023';
    end if;
  else
    perform ledger_private.plan_integer(d, 'amount', 1, 99999999999);
    if k = 'savings_movement' then
      perform ledger_private.plan_integer(d, 'at', 1, 4102444800000);
      if coalesce(d->>'goalUid', '') !~ uuid_pattern or jsonb_typeof(d->'withdrawal') is distinct from 'boolean'
        or jsonb_typeof(d->'note') is distinct from 'string' or length(d->>'note') > 120
        or ((d->>'accountUid' is null) <> (d->>'accountName' is null)) then
        raise exception '存取明细无效' using errcode='22023';
      end if;
      return;
    end if;
    if coalesce(d->>'kind', '') not in ('other','rent','utilities','phone','internet','mortgage','subscription','membership','salary') then
      raise exception '缴费分类无效' using errcode='22023';
    end if;
    if d ? 'planDirection' then
      if jsonb_typeof(d->'planDirection') is distinct from 'string'
        or (d->>'planDirection') not in ('EXPENSE','INCOME') then
        raise exception '计划收支方向无效' using errcode='22023';
      end if;
    end if;
    if k = 'payment_plan' then
      perform ledger_private.plan_date(d->>'starts');
      perform ledger_private.plan_integer(d, 'day', 1, 31);
      if d->>'remindDays' is not null then perform ledger_private.plan_integer(d, 'remindDays', 0, 30); end if;
      if jsonb_typeof(d->'repeat') is distinct from 'boolean' or jsonb_typeof(d->'autoRecord') is distinct from 'boolean'
        or coalesce(d->>'remindAt', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or (not (d->>'autoRecord')::boolean and d->>'accountUid' is not null) then
        raise exception '缴费计划设置无效' using errcode='22023';
      end if;
      if d ? 'cycle' then
        if jsonb_typeof(d->'cycle') is distinct from 'string'
          or (d->>'cycle') not in ('ONCE','WEEKLY','MONTHLY','QUARTERLY','YEARLY')
          or ((d->>'cycle') = 'ONCE') <> (not (d->>'repeat')::boolean) then
          raise exception '缴费周期设置无效' using errcode='22023';
        end if;
      end if;
    else
      perform ledger_private.plan_date(d->>'due');
      perform ledger_private.plan_integer(d, 'paidAt', 1, 4102444800000);
      perform ledger_private.plan_integer(d, 'paidAmount', 1, 99999999999);
      if (item_key <> split_part(item_key, ':', 1) || ':' || left(d->>'due', 7)
          and item_key <> split_part(item_key, ':', 1) || ':' || (d->>'due'))
        or (d->>'recordUid' is not null and (d->>'recordUid') !~ uuid_pattern)
        or (d->>'accountUid' is not null and (d->>'accountName' is null or d->>'recordUid' is null)) then
        raise exception '缴费结果无效' using errcode='22023';
      end if;
    end if;
  end if;
end $$;

create or replace function public.ledger_plan_action(
  p_request_id uuid,
  p_intent jsonb,
  p_plan_version bigint,
  p_account_version bigint
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid := auth.uid();
  action text := p_intent->>'action';
  plan_key text := p_intent->>'planUid';
  account_key text := p_intent->>'accountUid';
  active_plan public.ledger_items;
  account public.ledger_items;
  replay public.ledger_pushes;
  period date;
  starts date;
  due date;
  receipt_key text;
  record_key text;
  should_record boolean;
  amount bigint;
  balance bigint;
  at_ms bigint;
  changes jsonb := '[]';
  entry jsonb;
  bill jsonb;
  intent jsonb := jsonb_build_object('planAction', p_intent);
  v_cycle text;
  v_dir text;
  raw_period text;
  months_diff integer;
  bill_category text;
  bill_note text;
begin
  if not public.ledger_user_enabled() then
    raise exception '账号已停用或登录已失效' using errcode='42501';
  end if;
  if p_request_id is null or jsonb_typeof(p_intent) is distinct from 'object'
    or pg_column_size(p_intent) > 4096 or action is null or action <> 'paid'
    or plan_key is null or not (p_intent ? 'accountUid') then
    raise exception '提交字段无效' using errcode='22023';
  end if;
  amount := ledger_private.plan_integer(p_intent, 'amount', 1, 99999999999);

  insert into public.ledger_sync_state(user_id) values(u) on conflict do nothing;
  perform 1 from public.ledger_sync_state where user_id = u for update;
  select * into replay from public.ledger_pushes where user_id = u and request_id = p_request_id;
  if found then
    if replay.changes <> intent then
      raise exception '此表单已提交过，请刷新后重新打开' using errcode='PT409';
    end if;
    return replay.result;
  end if;

  select * into active_plan from public.ledger_items where user_id = u and
    kind = 'payment_plan' and key = plan_key and not deleted and data->>'deletedAt' is null;
  if not found then
    raise exception '对应的计划不存在' using errcode='PT404';
  end if;

  v_cycle := coalesce(
    active_plan.data->>'cycle',
    case when (active_plan.data->>'repeat')::boolean then 'MONTHLY' else 'ONCE' end
  );
  v_dir := coalesce(active_plan.data->>'planDirection', 'EXPENSE');
  starts := (active_plan.data->>'starts')::date;
  raw_period := coalesce(p_intent->>'period', '');

  if v_cycle = 'WEEKLY' then
    due := ledger_private.plan_date(raw_period);
    if due < starts or ((due - starts) % 7) <> 0 then
      raise exception '此期已变更，请刷新后重试' using errcode='PT409';
    end if;
    receipt_key := plan_key || ':' || to_char(due, 'YYYY-MM-DD');
  else
    period := ledger_private.plan_date(raw_period || '-01');
    months_diff := (extract(year from period)::int - extract(year from starts)::int) * 12
      + (extract(month from period)::int - extract(month from starts)::int);
    if period < date_trunc('month', starts)::date
      or (v_cycle = 'ONCE' and period <> date_trunc('month', starts)::date)
      or (v_cycle = 'QUARTERLY' and (months_diff % 3) <> 0)
      or (v_cycle = 'YEARLY' and (months_diff % 12) <> 0) then
      raise exception '此期已变更，请刷新后重试' using errcode='PT409';
    end if;
    due := case
      when v_cycle = 'ONCE' then starts
      else period + least((active_plan.data->>'day')::integer - 1, ((period + interval '1 month')::date - period) - 1)
    end;
    receipt_key := plan_key || ':' || to_char(period, 'YYYY-MM');
  end if;

  if exists(select 1 from public.ledger_items where user_id = u and kind = 'payment_paid' and key = receipt_key) then
    raise exception '本期已缴，请勿重复确认' using errcode='PT409';
  end if;
  if jsonb_typeof(p_intent->'record') is distinct from 'boolean' then
    raise exception '入账选项无效' using errcode='22023';
  end if;
  should_record := (p_intent->>'record')::boolean;
  if not should_record and account_key is not null then
    raise exception '不记入账单时不能扣减资产' using errcode='22023';
  end if;

  if active_plan.version is distinct from p_plan_version then
    raise exception '计划已在其他设备更新，请重新打开' using errcode='PT409';
  end if;
  if account_key is not null then
    select * into account from public.ledger_items
      where user_id = u and kind = 'account' and key = account_key and not deleted and data->>'type' = 'ASSET';
    if not found then
      raise exception '所选资产已不存在，请重新选择' using errcode='PT404';
    end if;
    if account.version is distinct from p_account_version then
      raise exception '资产已在其他设备更新，请重试' using errcode='PT409';
    end if;
    if v_dir = 'INCOME' then
      balance := (account.data->>'amountCents')::bigint + amount;
      if balance > 99999999999 then
        raise exception '资产余额超出上限' using errcode='22023';
      end if;
    else
      balance := (account.data->>'amountCents')::bigint - amount;
      if balance < 0 then
        raise exception '资产余额不足' using errcode='22023';
      end if;
    end if;
    changes := changes || jsonb_build_array(jsonb_build_object(
      'kind', 'account',
      'key', account_key,
      'expectedVersion', account.version,
      'deleted', false,
      'data', jsonb_set(account.data, '{amountCents}', to_jsonb(balance))
    ));
  end if;

  at_ms := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
  if should_record then
    record_key := gen_random_uuid()::text;
    bill_category := case
      when v_dir = 'INCOME' then
        case active_plan.data->>'kind' when 'salary' then '工资' else '其他收入' end
      else
        case active_plan.data->>'kind'
          when 'rent' then '居住'
          when 'utilities' then '居住'
          when 'mortgage' then '居住'
          when 'phone' then '通讯'
          when 'internet' then '通讯'
          when 'subscription' then '娱乐'
          when 'membership' then '娱乐'
          else '其他'
        end
    end;
    bill_note := (case when v_dir = 'INCOME' then '固定入账 · ' else '缴费计划 · ' end) || to_char(due, 'YYYY-MM-DD');
    bill := jsonb_build_object(
      'uid', record_key,
      'source', 'MANUAL',
      'origin', 'payment-plan',
      'text', '',
      'receivedAt', at_ms,
      'amount', amount,
      'direction', v_dir,
      'merchant', active_plan.data->>'name',
      'category', bill_category,
      'occurredAt', at_ms,
      'transactionId', null,
      'reliable', true,
      'timeExplicit', true,
      'state', 'POSTED',
      'reason', '',
      'note', bill_note,
      'identities', '[]'::jsonb
    );
    entry := jsonb_build_object(
      'sequence', 1, 'at', at_ms, 'kind', 'payment', 'amountCents', amount, 'refundedCents', 0,
      'rawText', '', 'refundMode', 'cumulative', 'refundId', null, 'refundAmountCents', null, 'asset', null
    );
    changes := changes || jsonb_build_array(jsonb_build_object(
      'kind', 'record',
      'key', record_key,
      'expectedVersion', 0,
      'deleted', false,
      'data', jsonb_build_object('record', bill, 'history', jsonb_build_array(entry), 'duplicateUid', null, 'icon', null)
    ));
  end if;

  entry := jsonb_build_object(
    'due', to_char(due, 'YYYY-MM-DD'),
    'name', active_plan.data->>'name',
    'amount', active_plan.data->'amount',
    'kind', active_plan.data->>'kind',
    'planDirection', v_dir,
    'paidAt', at_ms,
    'paidAmount', amount,
    'recordUid', record_key,
    'accountUid', account_key,
    'accountName', account.data->>'name'
  );
  changes := changes || jsonb_build_array(jsonb_build_object(
    'kind', 'payment_paid',
    'key', receipt_key,
    'expectedVersion', 0,
    'deleted', false,
    'data', entry
  ));

  perform ledger_private.ledger_push_changes(p_request_id, changes, true);
  update public.ledger_pushes set changes = intent, result = '{"ok":true}'::jsonb
  where user_id = u and request_id = p_request_id;
  return '{"ok":true}'::jsonb;
end $$;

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

commit;
