begin;

-- ============================================================================
-- 1. 好友邀请互赠 7 天 VIP：邀请码与互赠记录表
-- ============================================================================

create table public.user_referral_codes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code text not null unique check (code ~ '^77INV-[A-HJ-NP-Z2-9]{6}$'),
  created_at timestamptz not null default statement_timestamp()
);

create table public.vip_referrals (
  id uuid primary key default gen_random_uuid(),
  inviter_id uuid not null references auth.users(id) on delete cascade,
  invitee_id uuid not null unique references auth.users(id) on delete cascade,
  invite_code text not null check (invite_code ~ '^77INV-[A-HJ-NP-Z2-9]{6}$'),
  inviter_reward_days integer not null default 7 check (inviter_reward_days >= 0),
  invitee_reward_days integer not null default 7 check (invitee_reward_days >= 0),
  created_at timestamptz not null default statement_timestamp(),
  check (inviter_id <> invitee_id)
);

create index vip_referrals_inviter_created_idx
  on public.vip_referrals(inviter_id, created_at desc, id desc);

alter table public.user_referral_codes enable row level security;
alter table public.vip_referrals enable row level security;
revoke all on public.user_referral_codes, public.vip_referrals from public, anon, authenticated;

-- ============================================================================
-- 2. 私有辅助函数：生成唯一 77INV 邀请码、原子顺延 VIP 天数
-- ============================================================================

create or replace function ledger_private.ensure_referral_code(p_user uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  existing_code text;
  raw bytea;
  code6 text;
  candidate text;
  i int;
begin
  select c.code into existing_code
  from public.user_referral_codes c
  where c.user_id = p_user;
  if found then
    return existing_code;
  end if;

  loop
    raw := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    code6 := '';
    for i in 0..5 loop
      code6 := code6 || substr(alphabet, (get_byte(raw, i) % 32) + 1, 1);
    end loop;
    candidate := '77INV-' || code6;
    insert into public.user_referral_codes(user_id, code)
      values (p_user, candidate)
      on conflict do nothing;
    select c.code into existing_code
    from public.user_referral_codes c
    where c.user_id = p_user;
    exit when found;
  end loop;
  return existing_code;
end $$;

create or replace function ledger_private.grant_referral_vip_days(
  p_user uuid,
  p_days integer,
  p_now timestamptz
) returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_member public.vip_memberships;
  current_status text;
  today_cn date := (p_now at time zone 'Asia/Shanghai')::date;
  base_date date;
  next_end_date date;
  next_end_at timestamptz;
begin
  if p_days <= 0 then
    return 0;
  end if;

  select * into current_member
  from public.vip_memberships
  where user_id = p_user
  for update;

  if found then
    current_status := ledger_private.vip_status(current_member);
  else
    current_status := 'none';
  end if;

  if current_status = 'active' and current_member.plan_code = 'lifetime' then
    return 0;
  end if;

  if current_status = 'active' and current_member.expires_at is not null then
    base_date := ((current_member.expires_at at time zone 'Asia/Shanghai') - interval '1 microsecond')::date;
    next_end_date := base_date + p_days;
    next_end_at := ((next_end_date + 1)::timestamp at time zone 'Asia/Shanghai');
    update public.vip_memberships
      set expires_at = next_end_at,
          revoked_at = null,
          version = version + 1
      where user_id = p_user;
    return p_days;
  end if;

  next_end_date := today_cn + p_days;
  next_end_at := ((next_end_date + 1)::timestamp at time zone 'Asia/Shanghai');
  insert into public.vip_memberships as existing(user_id, plan_code, starts_at, expires_at, is_trial)
    values (p_user, 'monthly', p_now, next_end_at, true)
    on conflict (user_id) do update set
      plan_code = 'monthly',
      starts_at = excluded.starts_at,
      expires_at = excluded.expires_at,
      revoked_at = null,
      is_trial = true,
      version = existing.version + 1;
  return p_days;
end $$;

create or replace function ledger_private.mask_username(p_email text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when char_length(split_part(coalesce(p_email, ''), '@', 1)) <= 1 then '*'
    when char_length(split_part(p_email, '@', 1)) = 2 then left(split_part(p_email, '@', 1), 1) || '*'
    else left(split_part(p_email, '@', 1), 1) || '***' || right(split_part(p_email, '@', 1), 1)
  end;
$$;

revoke all on function
  ledger_private.ensure_referral_code(uuid),
  ledger_private.grant_referral_vip_days(uuid, integer, timestamptz),
  ledger_private.mask_username(text)
  from public, anon, authenticated;

-- ============================================================================
-- 3. 客户端裂变互赠 RPC（authenticated）
-- ============================================================================

create or replace function public.ledger_referral_overview()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  my_code text;
  user_created_at timestamptz;
  my_redeemed public.vip_referrals;
  has_redeemed boolean := false;
  has_synced_bill boolean := false;
  invited_count integer := 0;
  total_reward_days integer := 0;
  history_json jsonb := '[]'::jsonb;
begin
  if owner_id is null then
    raise exception '请先登录' using errcode = '28000';
  end if;
  if not public.ledger_user_enabled() then
    raise exception '账号已停用或登录已失效' using errcode = '42501';
  end if;

  select u.created_at into user_created_at
  from auth.users u
  where u.id = owner_id and u.deleted_at is null;
  if not found then
    raise exception '账号已停用或登录已失效' using errcode = '42501';
  end if;

  my_code := ledger_private.ensure_referral_code(owner_id);

  select * into my_redeemed
  from public.vip_referrals
  where invitee_id = owner_id;
  has_redeemed := found;

  has_synced_bill := exists(
    select 1 from public.ledger_items li
    where li.user_id = owner_id and li.kind = 'record' and li.deleted = false
  ) or exists(
    select 1 from public.shared_book_items sbi
    where sbi.author_user_id = owner_id and sbi.kind = 'bill' and sbi.deleted = false
  );

  select count(*)::integer, coalesce(sum(r.inviter_reward_days), 0)::integer
    into invited_count, total_reward_days
  from public.vip_referrals r
  where r.inviter_id = owner_id;

  select coalesce(jsonb_agg(item order by created_at desc, id desc), '[]'::jsonb)
    into history_json
  from (
    select
      r.id,
      ledger_private.mask_username(u.email) as invitee_name,
      r.inviter_reward_days as reward_days,
      r.created_at
    from public.vip_referrals r
    join auth.users u on u.id = r.invitee_id
    where r.inviter_id = owner_id
    order by r.created_at desc, r.id desc
    limit 20
  ) item;

  return jsonb_build_object(
    'inviteCode', my_code,
    'invitedCount', invited_count,
    'totalRewardDays', total_reward_days,
    'hasSyncedBill', has_synced_bill,
    'withinNewUserWindow', user_created_at >= statement_timestamp() - interval '30 days',
    'canRedeem', (not has_redeemed) and (user_created_at >= statement_timestamp() - interval '30 days'),
    'redeemedByMe', case when has_redeemed then jsonb_build_object(
      'inviteCode', my_redeemed.invite_code,
      'rewardDays', my_redeemed.invitee_reward_days,
      'redeemedAt', my_redeemed.created_at
    ) else null end,
    'history', history_json
  );
end $$;

create or replace function public.ledger_redeem_referral_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  now_ts timestamptz := statement_timestamp();
  cleaned text;
  formatted text;
  inviter uuid;
  invitee_created timestamptz;
  inviter_deleted timestamptz;
  has_synced_bill boolean := false;
  first_id uuid;
  second_id uuid;
  first_granted integer := 0;
  second_granted integer := 0;
  inviter_days integer := 0;
  invitee_days integer := 0;
begin
  if owner_id is null then
    raise exception '请先登录' using errcode = '28000';
  end if;
  if not public.ledger_user_enabled() then
    raise exception '账号已停用或登录已失效' using errcode = '42501';
  end if;

  cleaned := regexp_replace(upper(btrim(coalesce(p_code, ''))), '[\s-]+', '', 'g');
  if cleaned !~ '^77INV[A-HJ-NP-Z2-9]{6}$' then
    raise exception '好友邀请码格式应为 77INV-XXXXXX' using errcode = '22023';
  end if;
  formatted := '77INV-' || substr(cleaned, 6, 6);

  select c.user_id into inviter
  from public.user_referral_codes c
  where c.code = formatted;
  if not found then
    raise exception '邀请码不存在，请核对后重试' using errcode = 'PT404';
  end if;
  if inviter = owner_id then
    raise exception '不能填写自己的邀请码' using errcode = '22023';
  end if;

  -- 按 UUID 确定性加锁顺序防止并发互填死锁
  first_id := least(inviter, owner_id);
  second_id := greatest(inviter, owner_id);
  perform 1 from auth.users u where u.id = first_id for no key update;
  perform 1 from auth.users u where u.id = second_id for no key update;

  select u.deleted_at into inviter_deleted from auth.users u where u.id = inviter;
  if not found or inviter_deleted is not null then
    raise exception '邀请人账号已停用，无法使用该邀请码' using errcode = 'PT404';
  end if;

  select u.created_at into invitee_created
  from auth.users u
  where u.id = owner_id and u.deleted_at is null;
  if not found then
    raise exception '账号已停用或登录已失效' using errcode = '42501';
  end if;

  if exists(select 1 from public.vip_referrals r where r.invitee_id = owner_id) then
    raise exception '每个账号仅可填写一次好友邀请码' using errcode = 'PT409';
  end if;

  if invitee_created < now_ts - interval '30 days' then
    raise exception '仅注册 30 天内的新账号可填写好友邀请码' using errcode = '22023';
  end if;

  has_synced_bill := exists(
    select 1 from public.ledger_items li
    where li.user_id = owner_id and li.kind = 'record' and li.deleted = false
  ) or exists(
    select 1 from public.shared_book_items sbi
    where sbi.author_user_id = owner_id and sbi.kind = 'bill' and sbi.deleted = false
  );
  if not has_synced_bill then
    raise exception '请先记一笔账并完成云同步后再领取互赠奖励' using errcode = '22023';
  end if;

  first_granted := ledger_private.grant_referral_vip_days(first_id, 7, now_ts);
  second_granted := ledger_private.grant_referral_vip_days(second_id, 7, now_ts);
  if first_id = inviter then
    inviter_days := first_granted;
    invitee_days := second_granted;
  else
    invitee_days := first_granted;
    inviter_days := second_granted;
  end if;

  insert into public.vip_referrals(inviter_id, invitee_id, invite_code, inviter_reward_days, invitee_reward_days, created_at)
    values (inviter, owner_id, formatted, inviter_days, invitee_days, now_ts);

  return jsonb_build_object(
    'ok', true,
    'rewardDays', invitee_days,
    'inviterRewardDays', inviter_days,
    'vip', public.ledger_vip_overview(),
    'referral', public.ledger_referral_overview()
  );
end $$;

revoke all on function
  public.ledger_referral_overview(),
  public.ledger_redeem_referral_code(text)
  from public, anon;
grant execute on function
  public.ledger_referral_overview(),
  public.ledger_redeem_referral_code(text)
  to authenticated;

-- ============================================================================
-- 4. 运营后台：VIP 兑换码批次统计与裂变归因分析 RPC（service_role）
-- ============================================================================

create or replace function public.ledger_admin_vip_batch_stats(
  p_actor uuid,
  p_query text default ''
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  today_cn date := (statement_timestamp() at time zone 'Asia/Shanghai')::date;
  now_ts timestamptz := statement_timestamp();
  cleaned_query text := btrim(coalesce(p_query, ''));
  batches_json jsonb := '[]'::jsonb;
  top_inviters_json jsonb := '[]'::jsonb;
  total_referrals bigint := 0;
  referrals_7d bigint := 0;
  referrals_30d bigint := 0;
  unique_inviters bigint := 0;
  total_reward_days bigint := 0;
begin
  perform ledger_private.require_admin(p_actor);

  with grouped as (
    select
      coalesce(btrim(c.note), '') as batch_note,
      coalesce(nullif(btrim(c.note), ''), '未命名批次') as batch_label,
      c.plan_code,
      count(*)::integer as total_count,
      count(*) filter (where c.status = 'redeemed')::integer as redeemed_count,
      count(*) filter (
        where c.status = 'unused' and (c.redeem_until is null or c.redeem_until >= today_cn)
      )::integer as unused_count,
      count(*) filter (
        where c.status = 'unused' and c.redeem_until is not null and c.redeem_until < today_cn
      )::integer as expired_count,
      count(*) filter (where c.status = 'voided')::integer as voided_count,
      coalesce(round((count(*) filter (where c.status = 'redeemed') * 100.0 / nullif(count(*), 0))::numeric, 1), 0) as redemption_rate_pct,
      count(distinct c.redeemed_by) filter (
        where c.status = 'redeemed' and exists(
          select 1 from public.ledger_items li
          where li.user_id = c.redeemed_by and li.kind = 'record' and li.deleted = false
        )
      )::integer as active_sync_users,
      max(c.created_at) as latest_created_at,
      max(c.redeemed_at) as latest_redeemed_at
    from public.vip_redemption_codes c
    group by coalesce(btrim(c.note), ''), coalesce(nullif(btrim(c.note), ''), '未命名批次'), c.plan_code
  ), filtered as (
    select *
    from grouped g
    where cleaned_query = ''
      or g.batch_label ilike '%' || cleaned_query || '%'
      or g.plan_code ilike '%' || cleaned_query || '%'
    order by g.latest_created_at desc, g.batch_label asc
  )
  select coalesce(jsonb_agg(to_jsonb(filtered)), '[]'::jsonb)
    into batches_json
  from filtered;

  select
    count(*),
    count(*) filter (where r.created_at >= now_ts - interval '7 days'),
    count(*) filter (where r.created_at >= now_ts - interval '30 days'),
    count(distinct r.inviter_id),
    coalesce(sum(r.inviter_reward_days + r.invitee_reward_days), 0)
  into total_referrals, referrals_7d, referrals_30d, unique_inviters, total_reward_days
  from public.vip_referrals r;

  select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
    into top_inviters_json
  from (
    select
      r.inviter_id as user_id,
      split_part(u.email, '@', 1) as username,
      coalesce(uc.code, '') as invite_code,
      count(*)::integer as invited_count,
      coalesce(sum(r.inviter_reward_days), 0)::integer as reward_days,
      max(r.created_at) as latest_invited_at
    from public.vip_referrals r
    join auth.users u on u.id = r.inviter_id
    left join public.user_referral_codes uc on uc.user_id = r.inviter_id
    where cleaned_query = ''
      or split_part(u.email, '@', 1) ilike '%' || cleaned_query || '%'
      or coalesce(uc.code, '') ilike '%' || cleaned_query || '%'
    group by r.inviter_id, u.email, uc.code
    order by invited_count desc, latest_invited_at desc
    limit 10
  ) t;

  return jsonb_build_object(
    'batches', batches_json,
    'referrals', jsonb_build_object(
      'total_referrals', total_referrals,
      'referrals_7d', referrals_7d,
      'referrals_30d', referrals_30d,
      'unique_inviters', unique_inviters,
      'total_reward_days', total_reward_days,
      'top_inviters', top_inviters_json
    )
  );
end $$;

revoke all on function public.ledger_admin_vip_batch_stats(uuid, text) from public, anon, authenticated;
grant execute on function public.ledger_admin_vip_batch_stats(uuid, text) to service_role;

notify pgrst, 'reload schema';
commit;
