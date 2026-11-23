begin;

-- ============================================================================
-- 1. VIP 专属客服 / 问题反馈工单表与辅助校验函数
-- ============================================================================

create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (category in ('recognition','sync_vip','suggestion','other')),
  subject text not null check (char_length(btrim(subject)) between 2 and 80),
  status text not null default 'open' check (status in ('open','replied','closed')),
  vip_priority boolean not null default false,
  diagnostics jsonb check (
    diagnostics is null or (
      jsonb_typeof(diagnostics) = 'object' and pg_column_size(diagnostics) <= 1024
    )
  ),
  unread_by_user boolean not null default false,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp()
);

create index support_tickets_user_updated_idx
  on public.support_tickets(user_id, updated_at desc, id desc);
create index support_tickets_admin_queue_idx
  on public.support_tickets(status, vip_priority desc, updated_at desc, id desc);

create table public.support_ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  sender_role text not null check (sender_role in ('user','admin')),
  sender_id uuid references auth.users(id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default statement_timestamp()
);

create index support_ticket_messages_ticket_idx
  on public.support_ticket_messages(ticket_id, created_at asc, id asc);

alter table public.support_tickets enable row level security;
alter table public.support_ticket_messages enable row level security;
revoke all on public.support_tickets, public.support_ticket_messages from public, anon, authenticated;

create function ledger_private.validate_ticket_diagnostics(p_diagnostics jsonb) returns jsonb
language plpgsql immutable set search_path='' as $$
declare
  entry record;
  key_count integer := 0;
  val_type text;
  blocked_keys constant text[] := array[
    'text','rawtext','merchant','note','image','screenshot','photo','body','password','token','secret'
  ];
begin
  if p_diagnostics is null or jsonb_typeof(p_diagnostics) = 'null' then
    return null;
  end if;
  if jsonb_typeof(p_diagnostics) is distinct from 'object' or pg_column_size(p_diagnostics) > 1024 then
    raise exception '诊断摘要格式无效或超出长度限制' using errcode='22023';
  end if;
  for entry in select key, value from jsonb_each(p_diagnostics) loop
    key_count := key_count + 1;
    if key_count > 12 then
      raise exception '诊断摘要字段过多' using errcode='22023';
    end if;
    if entry.key !~ '^[a-zA-Z][a-zA-Z0-9_]{0,31}$' or lower(entry.key) = any(blocked_keys) then
      raise exception '诊断摘要包含不允许的字段' using errcode='22023';
    end if;
    val_type := jsonb_typeof(entry.value);
    if val_type not in ('boolean','number','string') then
      raise exception '诊断摘要仅允许扁平基础类型' using errcode='22023';
    end if;
    if val_type = 'string' and char_length(entry.value #>> '{}') > 64 then
      raise exception '诊断摘要文本字段过长' using errcode='22023';
    end if;
  end loop;
  return p_diagnostics;
end $$;

revoke all on function ledger_private.validate_ticket_diagnostics(jsonb) from public, anon, authenticated;

create function ledger_private.is_user_vip_active(p_user uuid) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare
  member public.vip_memberships;
begin
  if p_user is null then
    return false;
  end if;
  select * into member from public.vip_memberships where user_id = p_user;
  if not found then
    return false;
  end if;
  return ledger_private.vip_status(member) = 'active';
end $$;

revoke all on function ledger_private.is_user_vip_active(uuid) from public, anon, authenticated;

-- ============================================================================
-- 2. 新客 7 天 VIP 免费体验表与会员结构扩展（不修改 vip_plans 三档枚举）
-- ============================================================================

create table public.vip_trials (
  user_id uuid primary key references auth.users(id) on delete cascade,
  claimed_at timestamptz not null default statement_timestamp(),
  expires_at timestamptz not null check (expires_at > claimed_at)
);

alter table public.vip_trials enable row level security;
revoke all on public.vip_trials from public, anon, authenticated;

alter table public.vip_memberships
  add column is_trial boolean not null default false;

create or replace function ledger_private.vip_details(member public.vip_memberships) returns jsonb
language sql stable set search_path='' as $$
  select case when (member).user_id is not null then jsonb_build_object(
    'status', ledger_private.vip_status(member),
    'planCode', (member).plan_code,
    'startsAt', (member).starts_at,
    'expiresAt', (member).expires_at,
    'expiresOn', (((member).expires_at at time zone 'Asia/Shanghai') - interval '1 microsecond')::date,
    'revokedAt', (member).revoked_at,
    'isTrial', coalesce((member).is_trial, false),
    'version', (member).version
  ) end;
$$;

revoke all on function ledger_private.vip_details(public.vip_memberships) from public, anon, authenticated;

create or replace function public.ledger_vip_overview() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  owner_id uuid := auth.uid();
  member public.vip_memberships;
  has_member boolean := false;
  trial_claimed boolean := false;
  trial_eligible boolean := false;
  account_status text := 'guest';
begin
  if owner_id is not null then
    if not public.ledger_user_enabled() then
      raise exception '账号已停用或登录已失效' using errcode='42501';
    end if;
    select * into member from public.vip_memberships where user_id = owner_id;
    has_member := found;
    account_status := ledger_private.vip_status(member);
    trial_claimed := exists(select 1 from public.vip_trials where user_id = owner_id);
    trial_eligible := (not trial_claimed) and (not has_member);
  end if;
  return jsonb_build_object(
    'userId', owner_id,
    'status', account_status,
    'trialEligible', trial_eligible,
    'trialClaimed', trial_claimed,
    'membership', ledger_private.vip_details(member),
    'plans', (
      select jsonb_agg(ledger_private.vip_plan_details(p) - 'version'
        order by array_position(array['monthly','yearly','lifetime'], p.code))
      from public.vip_plans p
    )
  );
end $$;

create function public.ledger_claim_vip_trial() returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  owner_id uuid := auth.uid();
  now_ts timestamptz := statement_timestamp();
  today_cn date := (now_ts at time zone 'Asia/Shanghai')::date;
  next_end_date date;
  next_end_at timestamptz;
begin
  if owner_id is null then
    raise exception '请先登录' using errcode='28000';
  end if;
  if not public.ledger_user_enabled() then
    raise exception '账号已停用或登录已失效' using errcode='42501';
  end if;

  perform 1 from auth.users where id = owner_id and deleted_at is null for no key update;
  if not found then
    raise exception '账号已停用或登录已失效' using errcode='42501';
  end if;
  if exists(select 1 from public.vip_trials where user_id = owner_id) then
    raise exception '每个账号仅限领取一次 7 天免费体验' using errcode='PT409';
  end if;
  if exists(select 1 from public.vip_memberships where user_id = owner_id) then
    raise exception '当前账号已有会员记录，不适用新客免费体验' using errcode='PT409';
  end if;

  next_end_date := today_cn + 7;
  next_end_at := ((next_end_date + 1)::timestamp at time zone 'Asia/Shanghai');

  insert into public.vip_trials(user_id, claimed_at, expires_at)
    values(owner_id, now_ts, next_end_at);

  insert into public.vip_memberships(user_id, plan_code, starts_at, expires_at, is_trial)
    values(owner_id, 'monthly', now_ts, next_end_at, true);

  return public.ledger_vip_overview();
end $$;

create or replace function public.ledger_redeem_vip_code(p_code text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  owner_id uuid := auth.uid();
  cleaned text;
  formatted text;
  today_cn date := (statement_timestamp() at time zone 'Asia/Shanghai')::date;
  current_member public.vip_memberships;
  current_status text;
  code_row public.vip_redemption_codes;
  next_plan text;
  base_date date;
  next_end_date date;
  next_end_at timestamptz;
begin
  if owner_id is null then
    raise exception '请先登录' using errcode='28000';
  end if;
  if not public.ledger_user_enabled() then
    raise exception '账号已停用或登录已失效' using errcode='42501';
  end if;

  cleaned := regexp_replace(upper(btrim(coalesce(p_code, ''))), '[\s-]+', '', 'g');
  if cleaned !~ '^77VIP[A-HJ-NP-Z2-9]{12}$' then
    raise exception '兑换码格式无效，请核对后重试' using errcode='22023';
  end if;
  formatted := '77VIP-' || substr(cleaned, 6, 4) || '-' || substr(cleaned, 10, 4) || '-' || substr(cleaned, 14, 4);

  perform 1 from auth.users where id = owner_id and deleted_at is null for no key update;
  if not found then
    raise exception '账号已停用或登录已失效' using errcode='42501';
  end if;
  select * into current_member from public.vip_memberships where user_id = owner_id for update;
  select * into code_row from public.vip_redemption_codes where code = formatted for update;

  if not found then
    raise exception '兑换码不存在，请核对后重试' using errcode='PT404';
  end if;
  if code_row.status = 'redeemed' then
    raise exception '该兑换码已被使用' using errcode='PT409';
  end if;
  if code_row.status = 'voided' then
    raise exception '该兑换码已失效' using errcode='22023';
  end if;
  if code_row.redeem_until is not null and today_cn > code_row.redeem_until then
    raise exception '该兑换码已过兑换有效期' using errcode='22023';
  end if;

  current_status := ledger_private.vip_status(current_member);
  if current_status = 'active' and current_member.plan_code = 'lifetime' then
    raise exception '当前已是终身 VIP，无需兑换' using errcode='22023';
  end if;

  if code_row.plan_code = 'lifetime' then
    next_plan := 'lifetime';
    next_end_at := null;
  else
    if current_status = 'active' then
      base_date := ((current_member.expires_at at time zone 'Asia/Shanghai') - interval '1 microsecond')::date;
      next_end_date := (base_date + case when code_row.plan_code = 'yearly' then interval '1 year' else interval '1 month' end)::date;
      next_plan := case when current_member.plan_code = 'yearly' or code_row.plan_code = 'yearly' then 'yearly' else 'monthly' end;
    else
      next_end_date := (today_cn + case when code_row.plan_code = 'yearly' then interval '1 year' else interval '1 month' end)::date;
      next_plan := code_row.plan_code;
    end if;
    next_end_at := ((next_end_date + 1)::timestamp at time zone 'Asia/Shanghai');
  end if;

  update public.vip_redemption_codes
    set status = 'redeemed', redeemed_by = owner_id, redeemed_at = statement_timestamp()
    where id = code_row.id;

  insert into public.vip_memberships as existing(user_id, plan_code, starts_at, expires_at, is_trial)
    values(owner_id, next_plan, statement_timestamp(), next_end_at, false)
    on conflict(user_id) do update set
      plan_code = excluded.plan_code,
      starts_at = case when current_status = 'active' then existing.starts_at else excluded.starts_at end,
      expires_at = excluded.expires_at,
      revoked_at = null,
      is_trial = false,
      version = existing.version + 1;

  return public.ledger_vip_overview();
end $$;

create or replace function public.ledger_admin_save_vip(
  p_actor uuid,
  p_user uuid,
  p_operation text,
  p_version integer,
  p_plan_code text,
  p_expires_on date
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  current_member public.vip_memberships;
  next_member public.vip_memberships;
  current_status text;
  event_name text;
  end_at timestamptz;
begin
  perform ledger_private.require_admin(p_actor);
  perform 1 from auth.users where id = p_user and deleted_at is null for no key update;
  if not found then
    raise exception '用户不存在' using errcode='PT404';
  end if;
  select * into current_member from public.vip_memberships where user_id = p_user for update;
  if p_version is distinct from coalesce(current_member.version, 0) then
    raise exception '会员已更新，请重新打开后修改' using errcode='PT409';
  end if;
  current_status := ledger_private.vip_status(current_member);
  if p_operation = 'revoke' then
    if current_status <> 'active' then
      raise exception '仅可撤销有效会员' using errcode='22023';
    end if;
    event_name := 'vip.revoke';
    update public.vip_memberships
      set revoked_at = statement_timestamp(), version = version + 1
      where user_id = p_user
      returning * into next_member;
  elsif p_operation = 'save' then
    if p_plan_code is null or p_plan_code not in ('monthly','yearly','lifetime') then
      raise exception '套餐无效' using errcode='22023';
    end if;
    if p_plan_code = 'lifetime' then
      if p_expires_on is not null then
        raise exception '终身会员无需到期日' using errcode='22023';
      end if;
    else
      if p_expires_on is null or p_expires_on < (statement_timestamp() at time zone 'Asia/Shanghai')::date then
        raise exception '到期日不能早于今天' using errcode='22023';
      end if;
      end_at := ((p_expires_on + 1)::timestamp at time zone 'Asia/Shanghai');
    end if;
    if current_status = 'active'
      and not coalesce(current_member.is_trial, false)
      and current_member.plan_code = p_plan_code
      and current_member.expires_at is not distinct from end_at then
      return ledger_private.vip_details(current_member);
    end if;
    event_name := case when current_status = 'active' then 'vip.adjust' else 'vip.grant' end;
    insert into public.vip_memberships as existing(user_id, plan_code, starts_at, expires_at, is_trial)
      values(p_user, p_plan_code, statement_timestamp(), end_at, false)
      on conflict(user_id) do update set
        plan_code = excluded.plan_code,
        starts_at = case when current_status = 'active' then existing.starts_at else excluded.starts_at end,
        expires_at = excluded.expires_at,
        revoked_at = null,
        is_trial = false,
        version = existing.version + 1
      returning * into next_member;
  else
    raise exception '会员操作无效' using errcode='22023';
  end if;
  insert into public.admin_audit_logs(actor_id, target_user_id, action, before_values, after_values, status, finished_at)
    values(
      p_actor,
      p_user,
      event_name,
      coalesce(ledger_private.vip_details(current_member) - 'version', '{"status":"ordinary"}'::jsonb),
      ledger_private.vip_details(next_member) - 'version',
      'succeeded',
      now()
    );
  return ledger_private.vip_details(next_member);
end $$;

-- ============================================================================
-- 3. 用户端客服反馈工单 RPC（authenticated）
-- ============================================================================

create function public.ledger_support_list_tickets() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  owner_id uuid := auth.uid();
begin
  if owner_id is null then
    raise exception '请先登录' using errcode='28000';
  end if;
  if not public.ledger_user_enabled() then
    raise exception '账号已停用或登录已失效' using errcode='42501';
  end if;

  return jsonb_build_object(
    'unreadCount', (
      select count(*)::int
      from public.support_tickets t
      where t.user_id = owner_id and t.unread_by_user
    ),
    'items', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', t.id,
          'category', t.category,
          'subject', t.subject,
          'status', t.status,
          'vipPriority', t.vip_priority,
          'unreadByUser', t.unread_by_user,
          'createdAt', t.created_at,
          'updatedAt', t.updated_at,
          'messageCount', (
            select count(*)::int from public.support_ticket_messages m where m.ticket_id = t.id
          ),
          'lastPreview', (
            select left(m.body, 80)
            from public.support_ticket_messages m
            where m.ticket_id = t.id
            order by m.created_at desc, m.id desc
            limit 1
          )
        ) order by t.updated_at desc, t.id desc
      )
      from public.support_tickets t
      where t.user_id = owner_id
    ), '[]'::jsonb)
  );
end $$;

create function public.ledger_support_get_ticket(p_ticket_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  owner_id uuid := auth.uid();
  ticket_row public.support_tickets;
begin
  if owner_id is null then
    raise exception '请先登录' using errcode='28000';
  end if;
  if not public.ledger_user_enabled() then
    raise exception '账号已停用或登录已失效' using errcode='42501';
  end if;
  if p_ticket_id is null then
    raise exception '工单标识无效' using errcode='22023';
  end if;

  select * into ticket_row
    from public.support_tickets
    where id = p_ticket_id and user_id = owner_id
    for update;
  if not found then
    raise exception '工单不存在' using errcode='PT404';
  end if;

  if ticket_row.unread_by_user then
    update public.support_tickets
      set unread_by_user = false
      where id = ticket_row.id
      returning * into ticket_row;
  end if;

  return jsonb_build_object(
    'ticket', jsonb_build_object(
      'id', ticket_row.id,
      'category', ticket_row.category,
      'subject', ticket_row.subject,
      'status', ticket_row.status,
      'vipPriority', ticket_row.vip_priority,
      'diagnostics', ticket_row.diagnostics,
      'unreadByUser', ticket_row.unread_by_user,
      'createdAt', ticket_row.created_at,
      'updatedAt', ticket_row.updated_at
    ),
    'messages', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', m.id,
          'senderRole', m.sender_role,
          'body', m.body,
          'createdAt', m.created_at
        ) order by m.created_at asc, m.id asc
      )
      from public.support_ticket_messages m
      where m.ticket_id = ticket_row.id
    ), '[]'::jsonb)
  );
end $$;

create function public.ledger_support_create_ticket(
  p_category text,
  p_subject text,
  p_body text,
  p_diagnostics jsonb default null
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  owner_id uuid := auth.uid();
  cleaned_subject text := btrim(coalesce(p_subject, ''));
  cleaned_body text := btrim(coalesce(p_body, ''));
  cleaned_diag jsonb;
  is_vip boolean;
  now_ts timestamptz := statement_timestamp();
  new_ticket public.support_tickets;
begin
  if owner_id is null then
    raise exception '请先登录' using errcode='28000';
  end if;
  if not public.ledger_user_enabled() then
    raise exception '账号已停用或登录已失效' using errcode='42501';
  end if;
  if p_category is null or p_category not in ('recognition','sync_vip','suggestion','other') then
    raise exception '问题分类无效' using errcode='22023';
  end if;
  if char_length(cleaned_subject) not between 2 and 80 then
    raise exception '标题需为 2 至 80 个字符' using errcode='22023';
  end if;
  if char_length(cleaned_body) not between 1 and 1000 then
    raise exception '问题描述需为 1 至 1000 个字符' using errcode='22023';
  end if;

  cleaned_diag := ledger_private.validate_ticket_diagnostics(p_diagnostics);

  perform 1 from auth.users where id = owner_id and deleted_at is null for no key update;
  if not found then
    raise exception '账号已停用或登录已失效' using errcode='42501';
  end if;

  if (select count(*) from public.support_tickets where user_id = owner_id and status <> 'closed') >= 5 then
    raise exception '未结单反馈最多同时保留 5 条，请先在已有工单追问或结单' using errcode='22023';
  end if;

  is_vip := ledger_private.is_user_vip_active(owner_id);

  insert into public.support_tickets(
    user_id, category, subject, status, vip_priority, diagnostics, unread_by_user, created_at, updated_at
  ) values(
    owner_id, p_category, cleaned_subject, 'open', is_vip, cleaned_diag, false, now_ts, now_ts
  ) returning * into new_ticket;

  insert into public.support_ticket_messages(ticket_id, sender_role, sender_id, body, created_at)
    values(new_ticket.id, 'user', owner_id, cleaned_body, now_ts);

  return public.ledger_support_get_ticket(new_ticket.id);
end $$;

create function public.ledger_support_reply_ticket(p_ticket_id uuid, p_body text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  owner_id uuid := auth.uid();
  cleaned_body text := btrim(coalesce(p_body, ''));
  ticket_row public.support_tickets;
  is_vip boolean;
  now_ts timestamptz := statement_timestamp();
begin
  if owner_id is null then
    raise exception '请先登录' using errcode='28000';
  end if;
  if not public.ledger_user_enabled() then
    raise exception '账号已停用或登录已失效' using errcode='42501';
  end if;
  if p_ticket_id is null then
    raise exception '工单标识无效' using errcode='22023';
  end if;
  if char_length(cleaned_body) not between 1 and 1000 then
    raise exception '补充说明需为 1 至 1000 个字符' using errcode='22023';
  end if;

  select * into ticket_row
    from public.support_tickets
    where id = p_ticket_id and user_id = owner_id
    for update;
  if not found then
    raise exception '工单不存在' using errcode='PT404';
  end if;
  if ticket_row.status = 'closed' then
    raise exception '该工单已结单，如需继续反馈请新建工单' using errcode='22023';
  end if;

  is_vip := ledger_private.is_user_vip_active(owner_id);

  insert into public.support_ticket_messages(ticket_id, sender_role, sender_id, body, created_at)
    values(ticket_row.id, 'user', owner_id, cleaned_body, now_ts);

  update public.support_tickets
    set status = 'open',
        vip_priority = is_vip,
        unread_by_user = false,
        updated_at = now_ts
    where id = ticket_row.id;

  return public.ledger_support_get_ticket(ticket_row.id);
end $$;

create function public.ledger_support_close_ticket(p_ticket_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  owner_id uuid := auth.uid();
  ticket_row public.support_tickets;
begin
  if owner_id is null then
    raise exception '请先登录' using errcode='28000';
  end if;
  if not public.ledger_user_enabled() then
    raise exception '账号已停用或登录已失效' using errcode='42501';
  end if;
  if p_ticket_id is null then
    raise exception '工单标识无效' using errcode='22023';
  end if;

  select * into ticket_row
    from public.support_tickets
    where id = p_ticket_id and user_id = owner_id
    for update;
  if not found then
    raise exception '工单不存在' using errcode='PT404';
  end if;

  if ticket_row.status <> 'closed' or ticket_row.unread_by_user then
    update public.support_tickets
      set status = 'closed',
          unread_by_user = false,
          updated_at = case when status = 'closed' then updated_at else statement_timestamp() end
      where id = ticket_row.id;
  end if;

  return public.ledger_support_get_ticket(ticket_row.id);
end $$;

-- ============================================================================
-- 4. 管理端审计约束、工单治理、发卡导出与多账本透视（service_role）
-- ============================================================================

alter table public.admin_audit_logs
  drop constraint admin_audit_logs_action_check,
  drop constraint admin_audit_logs_check,
  add constraint admin_audit_logs_action_check check (action in (
    'record.update','user.enable','user.disable','user.password_reset',
    'vip.grant','vip.adjust','vip.revoke','vip.plan_price',
    'vip.code_create','vip.code_void',
    'ticket.reply','ticket.close'
  )),
  add constraint admin_audit_logs_check check (
    case
      when action in ('vip.plan_price','vip.code_create') then
        target_user_id is null and target_key is not null and target_key in ('monthly','yearly','lifetime')
      when action = 'vip.code_void' then
        target_user_id is null and target_key is not null
      when action in ('ticket.reply','ticket.close') then
        target_user_id is not null and target_key is not null
      else target_user_id is not null
    end
  );

create function public.ledger_admin_tickets(
  p_actor uuid,
  p_filters jsonb default '{}',
  p_page integer default 1,
  p_size integer default 20
) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  cleaned_query text := btrim(coalesce(p_filters->>'query', ''));
  f_status text := nullif(btrim(coalesce(p_filters->>'status', '')), '');
  f_category text := nullif(btrim(coalesce(p_filters->>'category', '')), '');
  f_vip_only boolean := coalesce((p_filters->>'vipOnly')::boolean, false);
  f_user uuid := case when nullif(p_filters->>'userId', '') is not null then (p_filters->>'userId')::uuid end;
  result jsonb;
begin
  perform ledger_private.require_admin(p_actor);
  if p_page < 1 or p_size not between 1 and 100 then
    raise exception '分页参数无效' using errcode='22023';
  end if;
  if f_status is not null and f_status not in ('open','replied','closed') then
    raise exception '工单状态筛选无效' using errcode='22023';
  end if;
  if f_category is not null and f_category not in ('recognition','sync_vip','suggestion','other') then
    raise exception '工单分类筛选无效' using errcode='22023';
  end if;

  with rows as materialized (
    select
      t.id,
      t.user_id,
      split_part(u.email, '@', 1) as username,
      t.category,
      t.subject,
      t.status,
      t.vip_priority,
      t.unread_by_user,
      t.created_at,
      t.updated_at,
      ledger_private.vip_details(m) as vip,
      (select count(*)::int from public.support_ticket_messages msg where msg.ticket_id = t.id) as message_count,
      (
        select msg.sender_role
        from public.support_ticket_messages msg
        where msg.ticket_id = t.id
        order by msg.created_at desc, msg.id desc
        limit 1
      ) as last_sender_role,
      (
        select left(msg.body, 80)
        from public.support_ticket_messages msg
        where msg.ticket_id = t.id
        order by msg.created_at desc, msg.id desc
        limit 1
      ) as last_preview
    from public.support_tickets t
    join auth.users u on u.id = t.user_id and u.deleted_at is null
    left join public.vip_memberships m on m.user_id = t.user_id
    where (f_status is null or t.status = f_status)
      and (f_category is null or t.category = f_category)
      and (not f_vip_only or t.vip_priority = true)
      and (f_user is null or t.user_id = f_user)
      and (cleaned_query = '' or concat_ws(' ', split_part(u.email, '@', 1), t.subject) ilike '%' || cleaned_query || '%')
  ), page as (
    select *
    from rows r
    order by (r.status = 'open' and r.vip_priority) desc, (r.status = 'open') desc, r.updated_at desc, r.id desc
    limit p_size offset (p_page - 1) * p_size
  )
  select jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(
        to_jsonb(page)
        order by (page.status = 'open' and page.vip_priority) desc, (page.status = 'open') desc, page.updated_at desc, page.id desc
      )
      from page
    ), '[]'::jsonb),
    'total', (select count(*) from rows)
  ) into result;

  return result;
end $$;

create function public.ledger_admin_ticket(p_actor uuid, p_ticket uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  result jsonb;
begin
  perform ledger_private.require_admin(p_actor);
  if p_ticket is null then
    raise exception '工单标识无效' using errcode='22023';
  end if;

  select jsonb_build_object(
    'id', t.id,
    'user_id', t.user_id,
    'username', split_part(u.email, '@', 1),
    'user_enabled', (u.banned_until is null or u.banned_until <= now()),
    'vip', ledger_private.vip_details(m),
    'category', t.category,
    'subject', t.subject,
    'status', t.status,
    'vip_priority', t.vip_priority,
    'diagnostics', t.diagnostics,
    'unread_by_user', t.unread_by_user,
    'created_at', t.created_at,
    'updated_at', t.updated_at,
    'messages', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', msg.id,
          'sender_role', msg.sender_role,
          'sender_name', case
            when msg.sender_role = 'admin' then coalesce(split_part(su.email, '@', 1), '管理员')
            else split_part(u.email, '@', 1)
          end,
          'body', msg.body,
          'created_at', msg.created_at
        ) order by msg.created_at asc, msg.id asc
      )
      from public.support_ticket_messages msg
      left join auth.users su on su.id = msg.sender_id
      where msg.ticket_id = t.id
    ), '[]'::jsonb)
  ) into result
  from public.support_tickets t
  join auth.users u on u.id = t.user_id and u.deleted_at is null
  left join public.vip_memberships m on m.user_id = t.user_id
  where t.id = p_ticket;

  if result is null then
    raise exception '工单不存在' using errcode='PT404';
  end if;
  return result;
end $$;

create function public.ledger_admin_reply_ticket(
  p_actor uuid,
  p_ticket uuid,
  p_body text,
  p_close boolean default false
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  cleaned_body text := btrim(coalesce(p_body, ''));
  current_ticket public.support_tickets;
  updated_ticket public.support_tickets;
  next_status text := case when coalesce(p_close, false) then 'closed' else 'replied' end;
  now_ts timestamptz := statement_timestamp();
  msg_id uuid;
begin
  perform ledger_private.require_admin(p_actor);
  if p_ticket is null then
    raise exception '工单标识无效' using errcode='22023';
  end if;
  if char_length(cleaned_body) not between 1 and 1000 then
    raise exception '回复内容需为 1 至 1000 个字符' using errcode='22023';
  end if;

  select * into current_ticket from public.support_tickets where id = p_ticket for update;
  if not found then
    raise exception '工单不存在' using errcode='PT404';
  end if;
  if current_ticket.status = 'closed' then
    raise exception '该工单已结单，不能继续回复' using errcode='22023';
  end if;

  insert into public.support_ticket_messages(ticket_id, sender_role, sender_id, body, created_at)
    values(current_ticket.id, 'admin', p_actor, cleaned_body, now_ts)
    returning id into msg_id;

  update public.support_tickets
    set status = next_status,
        unread_by_user = true,
        updated_at = now_ts
    where id = current_ticket.id
    returning * into updated_ticket;

  insert into public.admin_audit_logs(
    actor_id, target_user_id, target_key, action, before_values, after_values, status, finished_at
  ) values(
    p_actor,
    current_ticket.user_id,
    current_ticket.id::text,
    'ticket.reply',
    jsonb_build_object('status', current_ticket.status, 'subject', current_ticket.subject),
    jsonb_build_object('status', updated_ticket.status, 'closedWithReply', coalesce(p_close, false), 'messageId', msg_id),
    'succeeded',
    now()
  );

  return public.ledger_admin_ticket(p_actor, current_ticket.id);
end $$;

create function public.ledger_admin_close_ticket(p_actor uuid, p_ticket uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  current_ticket public.support_tickets;
  updated_ticket public.support_tickets;
begin
  perform ledger_private.require_admin(p_actor);
  if p_ticket is null then
    raise exception '工单标识无效' using errcode='22023';
  end if;

  select * into current_ticket from public.support_tickets where id = p_ticket for update;
  if not found then
    raise exception '工单不存在' using errcode='PT404';
  end if;
  if current_ticket.status = 'closed' then
    raise exception '该工单已结单' using errcode='22023';
  end if;

  update public.support_tickets
    set status = 'closed',
        updated_at = statement_timestamp()
    where id = current_ticket.id
    returning * into updated_ticket;

  insert into public.admin_audit_logs(
    actor_id, target_user_id, target_key, action, before_values, after_values, status, finished_at
  ) values(
    p_actor,
    current_ticket.user_id,
    current_ticket.id::text,
    'ticket.close',
    jsonb_build_object('status', current_ticket.status, 'subject', current_ticket.subject),
    jsonb_build_object('status', updated_ticket.status),
    'succeeded',
    now()
  );

  return public.ledger_admin_ticket(p_actor, current_ticket.id);
end $$;

-- 后台兑换码发卡导出（最多 2000 条）
create function public.ledger_admin_export_vip_codes(
  p_actor uuid,
  p_query text default '',
  p_plan_code text default null,
  p_status text default 'unused'
) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  today_cn date := (statement_timestamp() at time zone 'Asia/Shanghai')::date;
  cleaned_query text := btrim(coalesce(p_query, ''));
begin
  perform ledger_private.require_admin(p_actor);
  if p_plan_code is not null and p_plan_code not in ('monthly','yearly','lifetime') then
    raise exception '套餐无效' using errcode='22023';
  end if;
  if p_status is not null and p_status not in ('unused','redeemed','expired','voided') then
    raise exception '兑换码状态无效' using errcode='22023';
  end if;

  return coalesce((
    with rows as materialized (
      select
        c.id,
        c.code,
        c.plan_code,
        case
          when c.status = 'unused' and c.redeem_until is not null and c.redeem_until < today_cn then 'expired'
          else c.status
        end as effective_status,
        c.note,
        c.redeem_until,
        c.created_at,
        split_part(redeemer.email, '@', 1) as redeemed_username
      from public.vip_redemption_codes c
      left join auth.users redeemer on redeemer.id = c.redeemed_by
    ), filtered as (
      select
        r.id,
        r.code,
        r.plan_code,
        r.effective_status,
        r.note,
        r.redeem_until,
        r.created_at
      from rows r
      where (p_plan_code is null or r.plan_code = p_plan_code)
        and (p_status is null or r.effective_status = p_status)
        and (cleaned_query = '' or concat_ws(' ', r.code, r.note, r.redeemed_username) ilike '%' || cleaned_query || '%')
      order by r.created_at desc, r.id desc
      limit 2000
    )
    select jsonb_agg(
      jsonb_build_object(
        'code', f.code,
        'plan_code', f.plan_code,
        'effective_status', f.effective_status,
        'note', f.note,
        'redeem_until', f.redeem_until,
        'created_at', f.created_at
      ) order by f.created_at desc, f.id desc
    )
    from filtered f
  ), '[]'::jsonb);
end $$;

-- 多账本透视视图与后台查询升级
create or replace view ledger_private.bills as
select
  i.user_id,
  split_part(u.email, '@', 1) as username,
  i.key as uid,
  i.version,
  i.data->'record'->>'merchant' as merchant,
  i.data->'record'->>'category' as category,
  (i.data->'record'->>'amount')::bigint as amount_cents,
  i.data->'record'->>'direction' as direction,
  i.data->'record'->>'state' as state,
  i.data->'record'->>'source' as source,
  i.data->'record'->>'origin' as origin,
  (i.data->'record'->>'occurredAt')::bigint as occurred_at,
  i.data->'record'->>'note' as note,
  i.data->'record'->>'reason' as reason,
  i.data->'record'->>'transactionId' as transaction_id,
  i.data->'record'->'refund' as refund,
  (select count(*)::int from jsonb_array_elements(i.data->'history') h where h->>'asset' is not null) as image_count,
  coalesce(nullif(i.data->'record'->>'bookUid', ''), '') as book_uid,
  coalesce(bk.data->>'name', '日常账本') as book_name
from public.ledger_items i
join auth.users u on u.id = i.user_id
left join public.ledger_items bk
  on bk.user_id = i.user_id
 and bk.kind = 'ledger_book'
 and bk.key = nullif(i.data->'record'->>'bookUid', '')
 and not bk.deleted
where i.kind = 'record' and not i.deleted;

revoke all on ledger_private.bills from public, anon, authenticated;

create or replace function public.ledger_admin_records(
  p_actor uuid,
  p_filters jsonb default '{}',
  p_page integer default 1,
  p_size integer default 20
) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  f_book_uid text := nullif(btrim(coalesce(p_filters->>'bookUid', '')), '');
  result jsonb;
begin
  perform ledger_private.require_admin(p_actor);
  if p_page < 1 or p_size not between 1 and 100 then
    raise exception '分页参数无效' using errcode='22023';
  end if;
  if f_book_uid is not null and f_book_uid <> '__default__'
    and f_book_uid !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    raise exception '账本筛选无效' using errcode='22023';
  end if;

  with filtered as materialized (
    select *
    from ledger_private.bills b
    where (p_filters->>'userId' is null or b.user_id = (p_filters->>'userId')::uuid)
      and (p_filters->>'direction' is null or b.direction = p_filters->>'direction')
      and (p_filters->>'state' is null or b.state = p_filters->>'state')
      and (p_filters->>'category' is null or b.category = p_filters->>'category')
      and (
        f_book_uid is null
        or (f_book_uid = '__default__' and b.book_uid = '')
        or (f_book_uid <> '__default__' and b.book_uid = f_book_uid)
      )
      and (p_filters->>'start' is null or b.occurred_at >= (p_filters->>'start')::bigint)
      and (p_filters->>'end' is null or b.occurred_at < (p_filters->>'end')::bigint)
      and (
        coalesce(p_filters->>'query', '') = ''
        or concat_ws(' ', b.username, b.merchant, b.note, b.transaction_id, b.book_name) ilike '%' || (p_filters->>'query') || '%'
      )
  ), page as (
    select * from filtered order by occurred_at desc, uid desc limit p_size offset (p_page - 1) * p_size
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(to_jsonb(page) order by occurred_at desc, uid desc) from page), '[]'::jsonb),
    'total', (select count(*) from filtered)
  ) into result;

  return result;
end $$;

create or replace function public.ledger_admin_record(p_actor uuid, p_user uuid, p_key text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  result jsonb;
begin
  perform ledger_private.require_admin(p_actor);
  select jsonb_build_object(
    'user_id', i.user_id,
    'username', split_part(u.email, '@', 1),
    'uid', i.key,
    'version', i.version,
    'book_uid', coalesce(nullif(i.data->'record'->>'bookUid', ''), ''),
    'book_name', coalesce(bk.data->>'name', '日常账本'),
    'data', i.data
  ) into result
  from public.ledger_items i
  join auth.users u on u.id = i.user_id
  left join public.ledger_items bk
    on bk.user_id = i.user_id
   and bk.kind = 'ledger_book'
   and bk.key = nullif(i.data->'record'->>'bookUid', '')
   and not bk.deleted
  where i.user_id = p_user and i.kind = 'record' and i.key = p_key and not i.deleted;

  if result is null then
    raise exception '账单已不存在' using errcode='PT404';
  end if;
  return result;
end $$;

create function public.ledger_admin_user_books(p_actor uuid, p_user uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  perform ledger_private.require_admin(p_actor);
  if not exists(select 1 from auth.users u where u.id = p_user and u.deleted_at is null) then
    raise exception '账号不存在' using errcode='PT404';
  end if;

  return coalesce((
    with custom_books as (
      select
        i.key as book_uid,
        i.key as filter_value,
        i.data->>'name' as name,
        coalesce(i.data->>'icon', 'daily') as icon,
        false as is_default,
        coalesce((i.data->>'sortOrder')::int, 0) as sort_order,
        coalesce((i.data->>'createdAt')::bigint, 0) as created_at,
        (select count(*)::int from ledger_private.bills b where b.user_id = p_user and b.book_uid = i.key) as bill_count,
        (select count(*)::int from ledger_private.bills b where b.user_id = p_user and b.book_uid = i.key and b.state = 'POSTED') as posted_count
      from public.ledger_items i
      where i.user_id = p_user and i.kind = 'ledger_book' and not i.deleted
    ), all_books as (
      select
        ''::text as book_uid,
        '__default__'::text as filter_value,
        '日常账本'::text as name,
        'daily'::text as icon,
        true as is_default,
        -1 as sort_order,
        0::bigint as created_at,
        (select count(*)::int from ledger_private.bills b where b.user_id = p_user and b.book_uid = '') as bill_count,
        (select count(*)::int from ledger_private.bills b where b.user_id = p_user and b.book_uid = '' and b.state = 'POSTED') as posted_count
      union all
      select * from custom_books
    )
    select jsonb_agg(
      jsonb_build_object(
        'book_uid', ab.book_uid,
        'filter_value', ab.filter_value,
        'name', ab.name,
        'icon', ab.icon,
        'is_default', ab.is_default,
        'bill_count', ab.bill_count,
        'posted_count', ab.posted_count
      ) order by ab.is_default desc, ab.sort_order asc, ab.created_at asc, ab.book_uid asc
    )
    from all_books ab
  ), '[]'::jsonb);
end $$;

create or replace function public.ledger_admin_users(p_actor uuid, p_query text default '') returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  perform ledger_private.require_admin(p_actor);
  return coalesce((select jsonb_agg(to_jsonb(t)) from (
    select
      u.id,
      split_part(u.email, '@', 1) as username,
      u.created_at,
      u.last_sign_in_at,
      (u.banned_until is null or u.banned_until <= now()) as enabled,
      coalesce((u.raw_app_meta_data->>'ledger_admin')::boolean, false) as administrator,
      (select count(*) from ledger_private.bills b where b.user_id = u.id) as bill_count,
      (select count(*)::int from public.ledger_items lb where lb.user_id = u.id and lb.kind = 'ledger_book' and not lb.deleted) as custom_book_count,
      ledger_private.vip_details(m) as vip
    from auth.users u
    left join public.vip_memberships m on m.user_id = u.id
    where u.deleted_at is null and split_part(u.email, '@', 1) ilike '%' || p_query || '%'
    order by u.created_at desc
  ) t), '[]'::jsonb);
end $$;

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
    'recentActions', public.ledger_admin_audit(p_actor, 1, 5)->'items'
  );
end $$;

-- ============================================================================
-- 5. 函数执行权限控制与 PostgREST schema 刷新
-- ============================================================================

revoke all on function public.ledger_vip_overview() from public;
grant execute on function public.ledger_vip_overview() to anon, authenticated;

revoke all on function
  public.ledger_claim_vip_trial(),
  public.ledger_redeem_vip_code(text),
  public.ledger_support_list_tickets(),
  public.ledger_support_get_ticket(uuid),
  public.ledger_support_create_ticket(text, text, text, jsonb),
  public.ledger_support_reply_ticket(uuid, text),
  public.ledger_support_close_ticket(uuid)
  from public, anon;

grant execute on function
  public.ledger_claim_vip_trial(),
  public.ledger_redeem_vip_code(text),
  public.ledger_support_list_tickets(),
  public.ledger_support_get_ticket(uuid),
  public.ledger_support_create_ticket(text, text, text, jsonb),
  public.ledger_support_reply_ticket(uuid, text),
  public.ledger_support_close_ticket(uuid)
  to authenticated;

revoke all on function
  public.ledger_admin_tickets(uuid, jsonb, integer, integer),
  public.ledger_admin_ticket(uuid, uuid),
  public.ledger_admin_reply_ticket(uuid, uuid, text, boolean),
  public.ledger_admin_close_ticket(uuid, uuid),
  public.ledger_admin_export_vip_codes(uuid, text, text, text),
  public.ledger_admin_user_books(uuid, uuid),
  public.ledger_admin_records(uuid, jsonb, integer, integer),
  public.ledger_admin_record(uuid, uuid, text),
  public.ledger_admin_users(uuid, text),
  public.ledger_admin_save_vip(uuid, uuid, text, integer, text, date),
  public.ledger_admin_summary(uuid)
  from public, anon, authenticated;

grant execute on function
  public.ledger_admin_tickets(uuid, jsonb, integer, integer),
  public.ledger_admin_ticket(uuid, uuid),
  public.ledger_admin_reply_ticket(uuid, uuid, text, boolean),
  public.ledger_admin_close_ticket(uuid, uuid),
  public.ledger_admin_export_vip_codes(uuid, text, text, text),
  public.ledger_admin_user_books(uuid, uuid),
  public.ledger_admin_records(uuid, jsonb, integer, integer),
  public.ledger_admin_record(uuid, uuid, text),
  public.ledger_admin_users(uuid, text),
  public.ledger_admin_save_vip(uuid, uuid, text, integer, text, date),
  public.ledger_admin_summary(uuid)
  to service_role;

notify pgrst, 'reload schema';
commit;
