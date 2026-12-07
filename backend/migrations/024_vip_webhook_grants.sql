begin;

-- ============================================================================
-- 1. 外部发卡平台 / Webhook 幂等直充 VIP 记录表与服务函数
-- ============================================================================

create table if not exists public.vip_webhook_grants (
  order_id text primary key check (length(btrim(order_id)) between 4 and 120),
  username text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_code text not null check (plan_code in ('monthly', 'yearly', 'lifetime')),
  provider text not null default 'webhook' check (length(btrim(provider)) between 1 and 40),
  result jsonb not null,
  created_at timestamptz not null default statement_timestamp()
);

alter table public.vip_webhook_grants enable row level security;
revoke all on public.vip_webhook_grants from public, anon, authenticated;

create or replace function public.ledger_webhook_grant_vip(
  p_order_id text,
  p_username text,
  p_plan_code text,
  p_provider text default 'webhook'
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_order_id text := btrim(coalesce(p_order_id, ''));
  clean_username text := lower(btrim(coalesce(p_username, '')));
  clean_plan text := lower(btrim(coalesce(p_plan_code, '')));
  clean_provider text := coalesce(nullif(btrim(coalesce(p_provider, '')), ''), 'webhook');
  now_ts timestamptz := statement_timestamp();
  today_cn date := (now_ts at time zone 'Asia/Shanghai')::date;
  existing_result jsonb;
  target_user auth.users;
  current_member public.vip_memberships;
  saved_member public.vip_memberships;
  current_status text;
  next_plan text;
  base_date date;
  next_end_date date;
  next_end_at timestamptz;
  out_result jsonb;
begin
  if length(clean_order_id) not between 4 and 120 then
    raise exception '订单号长度需为 4 至 120 个字符' using errcode = '22023';
  end if;
  if clean_username !~ '^[a-z0-9_]{3,32}$' then
    raise exception '用户名格式无效' using errcode = '22023';
  end if;
  if clean_plan not in ('monthly', 'yearly', 'lifetime') then
    raise exception '套餐类型无效' using errcode = '22023';
  end if;
  if length(clean_provider) > 40 then
    raise exception '回调来源标识过长' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('vip_webhook:' || clean_order_id));

  select g.result into existing_result
  from public.vip_webhook_grants g
  where g.order_id = clean_order_id;
  if found then
    return existing_result || jsonb_build_object('replayed', true);
  end if;

  select * into target_user
  from auth.users u
  where u.email = clean_username || '@users.huiming.app'
    and u.deleted_at is null
  for no key update;
  if not found then
    raise exception '用户不存在' using errcode = 'PT404';
  end if;
  if target_user.banned_until is not null and target_user.banned_until > now_ts then
    raise exception '目标账号已停用' using errcode = '42501';
  end if;

  select * into current_member
  from public.vip_memberships m
  where m.user_id = target_user.id
  for update;

  current_status := ledger_private.vip_status(current_member);
  if current_status = 'active' and current_member.plan_code = 'lifetime' then
    raise exception '用户已是终身 VIP，无需重复开通' using errcode = '22023';
  end if;

  if clean_plan = 'lifetime' then
    next_plan := 'lifetime';
    next_end_at := null;
  else
    if current_status = 'active' and current_member.expires_at is not null then
      base_date := ((current_member.expires_at at time zone 'Asia/Shanghai') - interval '1 microsecond')::date;
      next_end_date := (base_date + case when clean_plan = 'yearly' then interval '1 year' else interval '1 month' end)::date;
      next_plan := case when current_member.plan_code = 'yearly' or clean_plan = 'yearly' then 'yearly' else 'monthly' end;
    else
      next_end_date := (today_cn + case when clean_plan = 'yearly' then interval '1 year' else interval '1 month' end)::date;
      next_plan := clean_plan;
    end if;
    next_end_at := ((next_end_date + 1)::timestamp at time zone 'Asia/Shanghai');
  end if;

  insert into public.vip_memberships as existing(user_id, plan_code, starts_at, expires_at, is_trial)
    values (target_user.id, next_plan, now_ts, next_end_at, false)
    on conflict (user_id) do update set
      plan_code = excluded.plan_code,
      starts_at = case when current_status = 'active' then existing.starts_at else excluded.starts_at end,
      expires_at = excluded.expires_at,
      revoked_at = null,
      is_trial = false,
      version = existing.version + 1
    returning * into saved_member;

  out_result := jsonb_build_object(
    'ok', true,
    'orderId', clean_order_id,
    'username', clean_username,
    'userId', target_user.id,
    'planCode', next_plan,
    'provider', clean_provider,
    'membership', ledger_private.vip_details(saved_member),
    'replayed', false
  );

  insert into public.vip_webhook_grants(order_id, username, user_id, plan_code, provider, result)
  values (clean_order_id, clean_username, target_user.id, clean_plan, clean_provider, out_result);

  return out_result;
end $$;

revoke all on function public.ledger_webhook_grant_vip(text, text, text, text) from public, anon, authenticated;
grant execute on function public.ledger_webhook_grant_vip(text, text, text, text) to service_role;

notify pgrst, 'reload schema';
commit;
