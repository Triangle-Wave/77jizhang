begin;

-- ============================================================================
-- 1. 统一账号展示与真实邮箱提取辅助函数
--    历史内网后缀 (@users.huiming.app) 展示原用户名；真实注册邮箱完整保留以防撞名
-- ============================================================================

create or replace function ledger_private.account_display_name(p_email text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_email is null or btrim(p_email) = '' then ''
    when lower(btrim(p_email)) like '%@users.huiming.app' then split_part(lower(btrim(p_email)), '@', 1)
    else lower(btrim(p_email))
  end
$$;

create or replace function ledger_private.account_real_email(p_email text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_email is null or btrim(p_email) = '' then null
    when lower(btrim(p_email)) like '%@users.huiming.app' then null
    else lower(btrim(p_email))
  end
$$;

revoke all on function ledger_private.account_display_name(text), ledger_private.account_real_email(text)
  from public, anon, authenticated;

-- 更新账单透视视图，使真实邮箱注册用户在账单列表/检索中完整区分域名
create or replace view ledger_private.bills as
select
  i.user_id,
  ledger_private.account_display_name(u.email::text) as username,
  i.key as uid,
  i.version,
  (i.data -> 'record'::text) ->> 'merchant'::text as merchant,
  (i.data -> 'record'::text) ->> 'category'::text as category,
  ((i.data -> 'record'::text) ->> 'amount'::text)::bigint as amount_cents,
  (i.data -> 'record'::text) ->> 'direction'::text as direction,
  (i.data -> 'record'::text) ->> 'state'::text as state,
  (i.data -> 'record'::text) ->> 'source'::text as source,
  (i.data -> 'record'::text) ->> 'origin'::text as origin,
  ((i.data -> 'record'::text) ->> 'occurredAt'::text)::bigint as occurred_at,
  (i.data -> 'record'::text) ->> 'note'::text as note,
  (i.data -> 'record'::text) ->> 'reason'::text as reason,
  (i.data -> 'record'::text) ->> 'transactionId'::text as transaction_id,
  (i.data -> 'record'::text) -> 'refund'::text as refund,
  (
    select count(*)::integer
    from jsonb_array_elements(i.data -> 'history'::text) h(value)
    where (h.value ->> 'asset'::text) is not null
  ) as image_count,
  coalesce(nullif((i.data -> 'record'::text) ->> 'bookUid'::text, ''::text), ''::text) as book_uid,
  coalesce(bk.data ->> 'name'::text, '日常账本'::text) as book_name
from public.ledger_items i
join auth.users u on u.id = i.user_id
left join public.ledger_items bk
  on bk.user_id = i.user_id
 and bk.kind = 'ledger_book'::text
 and bk.key = nullif((i.data -> 'record'::text) ->> 'bookUid'::text, ''::text)
 and not bk.deleted
where i.kind = 'record'::text and not i.deleted;

-- ============================================================================
-- 2. VIP 发卡直充 Webhook 兼容真实注册邮箱与历史用户名
-- ============================================================================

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
  clean_ident text := lower(btrim(coalesce(p_username, '')));
  clean_plan text := lower(btrim(coalesce(p_plan_code, '')));
  clean_provider text := coalesce(nullif(btrim(coalesce(p_provider, '')), ''), 'webhook');
  lookup_email text;
  display_ident text;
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
  if position('@' in clean_ident) > 0 then
    lookup_email := ledger_private.normalize_real_email(clean_ident);
  elsif clean_ident ~ '^[a-z0-9_]{3,32}$' then
    lookup_email := clean_ident || '@users.huiming.app';
  else
    raise exception '账号格式无效，请填写注册邮箱或用户名' using errcode = '22023';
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
  where lower(u.email) = lookup_email
    and u.deleted_at is null
  for no key update;
  if not found then
    raise exception '用户不存在' using errcode = 'PT404';
  end if;
  if target_user.banned_until is not null and target_user.banned_until > now_ts then
    raise exception '目标账号已停用' using errcode = '42501';
  end if;

  display_ident := ledger_private.account_display_name(target_user.email);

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
    'username', display_ident,
    'email', ledger_private.account_real_email(target_user.email),
    'userId', target_user.id,
    'planCode', next_plan,
    'provider', clean_provider,
    'membership', ledger_private.vip_details(saved_member),
    'replayed', false
  );

  insert into public.vip_webhook_grants(order_id, username, user_id, plan_code, provider, result)
  values (clean_order_id, display_ident, target_user.id, clean_plan, clean_provider, out_result);

  return out_result;
end $$;

revoke all on function public.ledger_webhook_grant_vip(text, text, text, text) from public, anon, authenticated;
grant execute on function public.ledger_webhook_grant_vip(text, text, text, text) to service_role;

-- ============================================================================
-- 3. Vben 管理后台用户展示、完整邮箱透视与无碰撞检索
-- ============================================================================

create or replace function public.ledger_admin_users(p_actor uuid, p_query text default '') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  cleaned_query text := btrim(coalesce(p_query, ''));
begin
  perform ledger_private.require_admin(p_actor);
  return coalesce((select jsonb_agg(to_jsonb(t)) from (
    select
      u.id,
      ledger_private.account_display_name(u.email) as username,
      ledger_private.account_real_email(u.email) as email,
      u.created_at,
      u.last_sign_in_at,
      (u.banned_until is null or u.banned_until <= now()) as enabled,
      coalesce((u.raw_app_meta_data->>'ledger_admin')::boolean, false) as administrator,
      (select count(*) from ledger_private.bills b where b.user_id = u.id) as bill_count,
      (select count(*)::int from public.ledger_items lb where lb.user_id = u.id and lb.kind = 'ledger_book' and not lb.deleted) as custom_book_count,
      (select count(*)::int from public.shared_books sb where sb.owner_id = u.id and sb.status = 'active') as shared_book_count,
      ledger_private.user_media_count(u.id) as cloud_media_count,
      case when ledger_private.vip_status(m) = 'active' then 5000 else 50 end as cloud_media_limit,
      ledger_private.vip_details(m) as vip
    from auth.users u
    left join public.vip_memberships m on m.user_id = u.id
    where u.deleted_at is null
      and (
        cleaned_query = ''
        or ledger_private.account_display_name(u.email) ilike '%' || cleaned_query || '%'
        or coalesce(ledger_private.account_real_email(u.email), '') ilike '%' || cleaned_query || '%'
      )
    order by u.created_at desc
  ) t), '[]'::jsonb);
end $$;

create or replace function public.ledger_admin_user_sync(p_actor uuid, p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  perform ledger_private.require_admin(p_actor);
  select jsonb_build_object(
    'username', ledger_private.account_display_name(u.email),
    'email', ledger_private.account_real_email(u.email),
    'revision', s.revision,
    'posted_count', (select count(*) from ledger_private.bills b where b.user_id = u.id and b.state = 'POSTED'),
    'last_app_push', (select max(p.created_at) from public.ledger_pushes p where p.user_id = u.id),
    'vip', ledger_private.vip_details(m),
    'cloud_media_used', ledger_private.user_media_count(u.id),
    'cloud_media_limit', case when ledger_private.vip_status(m) = 'active' then 5000 else 50 end,
    'custom_book_count', (select count(*)::int from public.ledger_items lb where lb.user_id = u.id and lb.kind = 'ledger_book' and not lb.deleted),
    'shared_book_count', (select count(*)::int from public.shared_books sb where sb.owner_id = u.id and sb.status = 'active')
  )
  into result
  from auth.users u
  left join public.ledger_sync_state s on s.user_id = u.id
  left join public.vip_memberships m on m.user_id = u.id
  where u.id = p_user and u.deleted_at is null;
  if not found then
    raise exception '账号不存在' using errcode = 'PT404';
  end if;
  return result;
end $$;

create or replace function public.ledger_admin_assets(p_actor uuid, p_kind text, p_user uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform ledger_private.require_admin(p_actor);
  if p_kind not in ('account','category','ledger_book') then
    raise exception '查询类型无效' using errcode = '22023';
  end if;

  if p_kind = 'account' then
    return coalesce((select jsonb_agg(to_jsonb(t)) from (
      select
        i.user_id,
        ledger_private.account_display_name(u.email) as username,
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
        ledger_private.account_display_name(u.email) as username,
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
        ledger_private.account_display_name(u.email) as username,
        i.key,
        i.data,
        i.version,
        exists(
          select 1 from public.shared_books sb
          where sb.book_uid = i.key and sb.status = 'active'
        ) as is_shared,
        coalesce((
          select count(*)::int
          from public.shared_book_members sm
          join public.shared_books sb on sb.book_uid = sm.book_uid
          where sb.book_uid = i.key and sb.status = 'active' and sm.removed_at is null
        ), 1) as member_count,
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

create or replace function public.ledger_admin_audit(p_actor uuid, p_page integer default 1, p_size integer default 20) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  perform ledger_private.require_admin(p_actor);
  if p_page < 1 or p_size not between 1 and 100 then raise exception '分页参数无效' using errcode = '22023'; end if;
  with page as (
    select
      a.*,
      ledger_private.account_display_name(actor.email) as actor_name,
      coalesce(
        nullif(ledger_private.account_display_name(target.email), ''),
        nullif(a.before_values->>'username', ''),
        a.target_key,
        '会员套餐'
      ) as target_name
    from public.admin_audit_logs a
    join auth.users actor on actor.id = a.actor_id
    left join auth.users target on target.id = a.target_user_id
    order by a.created_at desc, a.id desc
    limit p_size offset (p_page - 1) * p_size
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(to_jsonb(page) order by created_at desc, id desc) from page), '[]'::jsonb),
    'total', (select count(*) from public.admin_audit_logs)
  ) into result;
  return result;
end $$;

create or replace function public.ledger_admin_plans(p_actor uuid, p_user uuid, p_kind text, p_page integer, p_size integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare owner_name text; result jsonb;
begin
  perform ledger_private.require_admin(p_actor);
  if p_kind not in ('savings_goal','payment_plan') or p_page < 1 or p_size not between 1 and 100 then
    raise exception '计划查询参数无效' using errcode = '22023';
  end if;
  select ledger_private.account_display_name(u.email) into owner_name from auth.users u where u.id = p_user and u.deleted_at is null;
  if not found then raise exception '账号不存在' using errcode = 'PT404'; end if;

  with matched as materialized (
    select i.key, i.data from public.ledger_items i
    where i.user_id = p_user and i.kind = p_kind and not i.deleted
  ), page as (
    select * from matched order by data->>'name', key
    limit p_size offset (p_page::bigint - 1) * p_size
  ), entries as (
    select p_user as user_id, owner_name as username, p.key as uid, p_kind as kind, p.data->>'name' as name,
      (p.data->>'target')::bigint as target_cents, (p.data->>'amount')::bigint as amount_cents,
      (p.data->>'repeat')::boolean as repeats, p.data->>'starts' as starts, (p.data->>'day')::integer as day,
      case when p_kind = 'savings_goal' then (p.data->>'savedCents')::bigint end as saved_cents
    from page p
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(to_jsonb(e) order by e.name, e.uid) from entries e), '[]'::jsonb),
    'total', (select count(*) from matched)
  ) into result;
  return result;
end $$;

create or replace function public.ledger_admin_record(p_actor uuid, p_user uuid, p_key text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  perform ledger_private.require_admin(p_actor);
  select jsonb_build_object(
    'user_id', i.user_id,
    'username', ledger_private.account_display_name(u.email),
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
    raise exception '账单已不存在' using errcode = 'PT404';
  end if;
  return result;
end $$;

create or replace function public.ledger_admin_ticket(p_actor uuid, p_ticket uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  perform ledger_private.require_admin(p_actor);
  if p_ticket is null then
    raise exception '工单标识无效' using errcode = '22023';
  end if;

  select jsonb_build_object(
    'id', t.id,
    'user_id', t.user_id,
    'username', ledger_private.account_display_name(u.email),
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
            when msg.sender_role = 'admin' then coalesce(nullif(ledger_private.account_display_name(su.email), ''), '管理员')
            else ledger_private.account_display_name(u.email)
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
    raise exception '工单不存在' using errcode = 'PT404';
  end if;
  return result;
end $$;

create or replace function public.ledger_admin_tickets(p_actor uuid, p_filters jsonb default '{}'::jsonb, p_page integer default 1, p_size integer default 20) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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
    raise exception '分页参数无效' using errcode = '22023';
  end if;
  if f_status is not null and f_status not in ('open','replied','closed') then
    raise exception '工单状态筛选无效' using errcode = '22023';
  end if;
  if f_category is not null and f_category not in ('recognition','sync_vip','suggestion','other') then
    raise exception '工单分类筛选无效' using errcode = '22023';
  end if;

  with rows as materialized (
    select
      t.id,
      t.user_id,
      ledger_private.account_display_name(u.email) as username,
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
      and (cleaned_query = '' or concat_ws(' ', ledger_private.account_display_name(u.email), t.subject) ilike '%' || cleaned_query || '%')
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

create or replace function public.ledger_admin_user_action_start(p_actor uuid, p_user uuid, p_action text, p_after jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare target auth.users; audit_id uuid;
begin
  perform ledger_private.require_admin(p_actor);
  select * into target from auth.users where id = p_user and deleted_at is null;
  if not found then raise exception '账号已不存在' using errcode = 'PT404'; end if;
  if p_action not in ('user.enable','user.disable','user.password_reset') then raise exception '账号操作无效' using errcode = '22023'; end if;
  if p_action = 'user.disable' and target.raw_app_meta_data->>'ledger_admin' = 'true' then raise exception '不能停用管理员账号' using errcode = '22023'; end if;
  insert into public.admin_audit_logs(actor_id, target_user_id, action, before_values, after_values, status)
  values(
    p_actor,
    p_user,
    p_action,
    jsonb_build_object(
      'username', ledger_private.account_display_name(target.email),
      'enabled', target.banned_until is null or target.banned_until <= now()
    ),
    p_after,
    'pending'
  ) returning id into audit_id;
  return audit_id;
end $$;

create or replace function public.ledger_admin_vip_codes(p_actor uuid, p_query text default '', p_plan_code text default null, p_status text default null, p_page integer default 1, p_size integer default 20) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today_cn date := (statement_timestamp() at time zone 'Asia/Shanghai')::date;
  cleaned_query text := btrim(coalesce(p_query, ''));
  result jsonb;
begin
  perform ledger_private.require_admin(p_actor);
  if p_page < 1 or p_size not between 1 and 100 then
    raise exception '分页参数无效' using errcode = '22023';
  end if;
  if p_plan_code is not null and p_plan_code not in ('monthly','yearly','lifetime') then
    raise exception '套餐无效' using errcode = '22023';
  end if;
  if p_status is not null and p_status not in ('unused','redeemed','expired','voided') then
    raise exception '兑换码状态无效' using errcode = '22023';
  end if;

  with rows as materialized (
    select
      c.id,
      c.code,
      c.plan_code,
      c.status,
      case
        when c.status = 'unused' and c.redeem_until is not null and c.redeem_until < today_cn then 'expired'
        else c.status
      end as effective_status,
      c.note,
      c.redeem_until,
      c.created_at,
      ledger_private.account_display_name(creator.email) as created_by_name,
      c.redeemed_at,
      c.redeemed_by,
      nullif(ledger_private.account_display_name(redeemer.email), '') as redeemed_username,
      c.voided_at
    from public.vip_redemption_codes c
    join auth.users creator on creator.id = c.created_by
    left join auth.users redeemer on redeemer.id = c.redeemed_by
  ), filtered as materialized (
    select * from rows r
    where (p_plan_code is null or r.plan_code = p_plan_code)
      and (p_status is null or r.effective_status = p_status)
      and (cleaned_query = '' or concat_ws(' ', r.code, r.note, r.redeemed_username) ilike '%' || cleaned_query || '%')
  ), page as (
    select * from filtered order by created_at desc, id desc limit p_size offset (p_page - 1) * p_size
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(to_jsonb(page) order by created_at desc, id desc) from page), '[]'::jsonb),
    'total', (select count(*) from filtered)
  ) into result;
  return result;
end $$;

create or replace function public.ledger_admin_export_vip_codes(p_actor uuid, p_query text default '', p_plan_code text default null, p_status text default 'unused') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today_cn date := (statement_timestamp() at time zone 'Asia/Shanghai')::date;
  cleaned_query text := btrim(coalesce(p_query, ''));
begin
  perform ledger_private.require_admin(p_actor);
  if p_plan_code is not null and p_plan_code not in ('monthly','yearly','lifetime') then
    raise exception '套餐无效' using errcode = '22023';
  end if;
  if p_status is not null and p_status not in ('unused','redeemed','expired','voided') then
    raise exception '兑换码状态无效' using errcode = '22023';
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
        nullif(ledger_private.account_display_name(redeemer.email), '') as redeemed_username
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

create or replace function public.ledger_admin_void_vip_code(p_actor uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  current_code public.vip_redemption_codes;
  updated_code public.vip_redemption_codes;
  result jsonb;
begin
  perform ledger_private.require_admin(p_actor);
  select * into current_code from public.vip_redemption_codes where id = p_id for update;
  if not found then
    raise exception '兑换码不存在' using errcode = 'PT404';
  end if;
  if current_code.status = 'redeemed' then
    raise exception '已核销的兑换码不能作废' using errcode = '22023';
  end if;
  if current_code.status = 'voided' then
    raise exception '该兑换码已作废' using errcode = '22023';
  end if;

  update public.vip_redemption_codes
    set status = 'voided', voided_by = p_actor, voided_at = statement_timestamp()
    where id = p_id
    returning * into updated_code;

  insert into public.admin_audit_logs(actor_id, target_key, action, before_values, after_values, status, finished_at)
    values(
      p_actor,
      updated_code.code,
      'vip.code_void',
      jsonb_build_object('code', updated_code.code, 'planCode', updated_code.plan_code, 'codeStatus', 'unused'),
      jsonb_build_object('code', updated_code.code, 'planCode', updated_code.plan_code, 'codeStatus', 'voided'),
      'succeeded',
      now()
    );

  select jsonb_build_object(
    'id', c.id,
    'code', c.code,
    'plan_code', c.plan_code,
    'status', c.status,
    'effective_status', 'voided',
    'note', c.note,
    'redeem_until', c.redeem_until,
    'created_at', c.created_at,
    'created_by_name', ledger_private.account_display_name(creator.email),
    'redeemed_at', c.redeemed_at,
    'redeemed_by', c.redeemed_by,
    'redeemed_username', nullif(ledger_private.account_display_name(redeemer.email), ''),
    'voided_at', c.voided_at
  ) into result
  from public.vip_redemption_codes c
  join auth.users creator on creator.id = c.created_by
  left join auth.users redeemer on redeemer.id = c.redeemed_by
  where c.id = updated_code.id;

  return result;
end $$;

create or replace function public.ledger_admin_vip_batch_stats(p_actor uuid, p_query text default '') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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
      ledger_private.account_display_name(u.email) as username,
      coalesce(uc.code, '') as invite_code,
      count(*)::integer as invited_count,
      coalesce(sum(r.inviter_reward_days), 0)::integer as reward_days,
      max(r.created_at) as latest_invited_at
    from public.vip_referrals r
    join auth.users u on u.id = r.inviter_id
    left join public.user_referral_codes uc on uc.user_id = r.inviter_id
    where cleaned_query = ''
      or ledger_private.account_display_name(u.email) ilike '%' || cleaned_query || '%'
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

-- ============================================================================
-- 4. 用户自助注销云端账号（校验当前登录密码 + 保留历史审计记录外键解耦）
-- ============================================================================

alter table public.admin_audit_logs
  drop constraint if exists admin_audit_logs_target_user_id_fkey;

alter table public.admin_audit_logs
  add constraint admin_audit_logs_target_user_id_fkey
  foreign key (target_user_id) references auth.users(id) on delete set null;

create or replace function public.ledger_auth_prepare_account_delete(
  p_user uuid,
  p_password text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_user auth.users;
  media_objects jsonb;
begin
  if p_user is null then
    return jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', '请先登录账号');
  end if;
  if p_password is null or char_length(p_password) not between 1 and 128 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_PASSWORD', 'error', '请输入当前登录密码以确认注销');
  end if;

  select * into target_user
  from auth.users u
  where u.id = p_user and u.deleted_at is null
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'error', '账号不存在或已注销');
  end if;

  if coalesce((target_user.raw_app_meta_data->>'ledger_admin')::boolean, false) then
    return jsonb_build_object('ok', false, 'code', 'ADMIN_FORBIDDEN', 'error', '管理员账号不支持在客户端自助注销');
  end if;

  if target_user.encrypted_password is null
     or target_user.encrypted_password <> extensions.crypt(p_password, target_user.encrypted_password) then
    return jsonb_build_object('ok', false, 'code', 'WRONG_PASSWORD', 'error', '当前登录密码错误，无法注销账号');
  end if;

  select coalesce(
    jsonb_agg(jsonb_build_object('bucket', o.bucket_id, 'name', o.name)),
    '[]'::jsonb
  ) into media_objects
  from storage.objects o
  where o.bucket_id in ('ledger-media', 'wish-photos')
    and o.name like p_user::text || '/%';

  return jsonb_build_object(
    'ok', true,
    'userId', target_user.id,
    'email', lower(coalesce(target_user.email, '')),
    'mediaObjects', media_objects
  );
end $$;

create or replace function public.ledger_auth_finalize_account_delete(
  p_user uuid,
  p_email text default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_email is not null and btrim(p_email) <> '' then
    delete from public.email_verification_codes
     where email = lower(btrim(p_email));
  end if;
  if p_user is not null then
    delete from storage.objects
     where bucket_id in ('ledger-media', 'wish-photos')
       and name like p_user::text || '/%';
  end if;
end $$;

revoke all on function public.ledger_auth_prepare_account_delete(uuid, text), public.ledger_auth_finalize_account_delete(uuid, text)
  from public, anon, authenticated;
grant execute on function public.ledger_auth_prepare_account_delete(uuid, text), public.ledger_auth_finalize_account_delete(uuid, text)
  to service_role;

notify pgrst, 'reload schema';
commit;
