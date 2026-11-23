begin;

-- ============================================================================
-- 1. 专项账本全周期总预算字段校验（向后兼容不含 totalBudgetCents 的旧客户端）
-- ============================================================================

create or replace function ledger_private.validate_ledger_book(item_key text, d jsonb) returns void
language plpgsql immutable set search_path='' as $$
declare
  uuid_pattern constant text := '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
  req_fields constant text[] := array['uid','name','icon','sortOrder','createdAt','updatedAt'];
  allowed_fields constant text[] := array['uid','name','icon','sortOrder','createdAt','updatedAt','totalBudgetCents'];
  field text;
begin
  if jsonb_typeof(d) is distinct from 'object' or not (d ?& req_fields) or (d - allowed_fields) <> '{}'::jsonb then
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
  if d ? 'totalBudgetCents' and d->'totalBudgetCents' is not null and d->'totalBudgetCents' <> 'null'::jsonb then
    if jsonb_typeof(d->'totalBudgetCents') is distinct from 'number' or (d->>'totalBudgetCents') !~ '^[0-9]+$' then
      raise exception '专项账本总预算无效' using errcode='22023';
    end if;
    if (d->>'totalBudgetCents')::bigint not between 1 and 99999999999 then
      raise exception '专项账本总预算超出范围' using errcode='22023';
    end if;
  end if;
end $$;

revoke all on function ledger_private.validate_ledger_book(text, jsonb) from public, anon, authenticated;

-- ============================================================================
-- 2. 只读管理端：资产账户（补齐 bucket）、自定义分类、自定义账本（含预算与累计支出）
-- ============================================================================

create or replace function public.ledger_admin_assets(
  p_actor uuid,
  p_kind text,
  p_user uuid default null
) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  perform ledger_private.require_admin(p_actor);
  if p_kind not in ('account','category','ledger_book') then
    raise exception '查询类型无效' using errcode='22023';
  end if;

  if p_kind = 'account' then
    return coalesce((select jsonb_agg(to_jsonb(t)) from (
      select
        i.user_id,
        split_part(u.email, '@', 1) as username,
        i.key,
        case
          when i.data is not null and not (i.data ? 'bucket') then
            i.data || jsonb_build_object(
              'bucket',
              ledger_private.default_account_bucket(
                coalesce(i.data->>'kind', 'custom'),
                coalesce(i.data->>'type', 'ASSET')
              )
            )
          else i.data
        end as data,
        i.version
      from public.ledger_items i
      join auth.users u on u.id = i.user_id
      where i.kind = 'account'
        and not i.deleted
        and u.deleted_at is null
        and (p_user is null or i.user_id = p_user)
      order by username, i.key
    ) t), '[]'::jsonb);
  elsif p_kind = 'category' then
    return coalesce((select jsonb_agg(to_jsonb(t)) from (
      select
        i.user_id,
        split_part(u.email, '@', 1) as username,
        i.key,
        i.data,
        i.version
      from public.ledger_items i
      join auth.users u on u.id = i.user_id
      where i.kind = 'category'
        and not i.deleted
        and u.deleted_at is null
        and (p_user is null or i.user_id = p_user)
      order by username, i.key
    ) t), '[]'::jsonb);
  else
    return coalesce((select jsonb_agg(to_jsonb(t)) from (
      select
        i.user_id,
        split_part(u.email, '@', 1) as username,
        i.key,
        i.data,
        i.version,
        (
          select count(*)::int
          from ledger_private.bills b
          where b.user_id = i.user_id
            and b.book_uid = i.key
        ) as bill_count,
        (
          select coalesce(sum(b.amount_cents), 0)::bigint
          from ledger_private.bills b
          where b.user_id = i.user_id
            and b.book_uid = i.key
            and b.state = 'POSTED'
            and b.direction = 'EXPENSE'
            and b.amount_cents > 0
        ) as total_expense_cents
      from public.ledger_items i
      join auth.users u on u.id = i.user_id
      where i.kind = 'ledger_book'
        and not i.deleted
        and u.deleted_at is null
        and (p_user is null or i.user_id = p_user)
      order by username asc, coalesce((i.data->>'sortOrder')::int, 0) asc, i.key asc
    ) t), '[]'::jsonb);
  end if;
end $$;

-- ============================================================================
-- 3. 管理端工作台统计扩展：补充待处理工单队列（VIP 优先）
-- ============================================================================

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
    'openTickets', public.ledger_admin_tickets(p_actor, '{"status":"open"}'::jsonb, 1, 5)->'items',
    'recentActions', public.ledger_admin_audit(p_actor, 1, 5)->'items'
  );
end $$;

-- ============================================================================
-- 4. 权限控制与 schema 刷新
-- ============================================================================

revoke all on function
  public.ledger_admin_assets(uuid, text, uuid),
  public.ledger_admin_summary(uuid)
  from public, anon, authenticated;

grant execute on function
  public.ledger_admin_assets(uuid, text, uuid),
  public.ledger_admin_summary(uuid)
  to service_role;

notify pgrst, 'reload schema';
commit;
