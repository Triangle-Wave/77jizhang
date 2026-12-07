begin;

-- ============================================================================
-- 1. AA 元数据强校验函数（与 Android AaModels.fromJson 规则严格对齐）
-- ============================================================================

create or replace function ledger_private.clean_aa_member_name(p_raw text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_raw is null then null
    else (
      select case
        when length(c) between 1 and 20 and c !~ '[[:cntrl:],"\\]' then c
        else null
      end
      from (select btrim(regexp_replace(btrim(p_raw), '^@+', '')) as c) s
    )
  end;
$$;

create or replace function ledger_private.validate_aa_meta(p_meta jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_kind text := 'EXPENSE';
  v_mode text := 'EQUAL';
  v_payer text;
  v_settle_to text;
  v_item jsonb;
  v_kv record;
  v_key_count integer := 0;
  v_clean_key text;
begin
  if p_meta is null or p_meta = 'null'::jsonb then
    return;
  end if;
  if jsonb_typeof(p_meta) is distinct from 'object' then
    raise exception 'AA 元数据格式无效' using errcode = '22023';
  end if;

  if p_meta ? 'v' and p_meta->'v' <> 'null'::jsonb then
    if jsonb_typeof(p_meta->'v') is distinct from 'number' or (p_meta->>'v') <> '1' then
      raise exception 'AA 元数据版本无效' using errcode = '22023';
    end if;
  end if;

  if p_meta ? 'kind' and p_meta->'kind' <> 'null'::jsonb then
    if jsonb_typeof(p_meta->'kind') is distinct from 'string' then
      raise exception 'AA 记录类型无效' using errcode = '22023';
    end if;
    v_kind := upper(btrim(p_meta->>'kind'));
    if v_kind not in ('EXPENSE', 'REFUND', 'SETTLEMENT', 'EXCLUDED') then
      raise exception 'AA 记录类型无效' using errcode = '22023';
    end if;
  end if;

  if p_meta ? 'mode' and p_meta->'mode' <> 'null'::jsonb then
    if jsonb_typeof(p_meta->'mode') is distinct from 'string' then
      raise exception 'AA 分摊模式无效' using errcode = '22023';
    end if;
    v_mode := upper(btrim(p_meta->>'mode'));
    if v_mode not in ('EQUAL', 'SHARES', 'AMOUNTS') then
      raise exception 'AA 分摊模式无效' using errcode = '22023';
    end if;
  end if;

  if p_meta ? 'payer' and p_meta->'payer' <> 'null'::jsonb then
    if jsonb_typeof(p_meta->'payer') is distinct from 'string' then
      raise exception '垫付人名称无效' using errcode = '22023';
    end if;
    if btrim(p_meta->>'payer') <> '' then
      v_payer := ledger_private.clean_aa_member_name(p_meta->>'payer');
      if v_payer is null then
        raise exception '垫付人名称无效' using errcode = '22023';
      end if;
    end if;
  end if;

  if p_meta ? 'settleTo' and p_meta->'settleTo' <> 'null'::jsonb then
    if jsonb_typeof(p_meta->'settleTo') is distinct from 'string' then
      raise exception '收款成员名称无效' using errcode = '22023';
    end if;
    if btrim(p_meta->>'settleTo') <> '' then
      v_settle_to := ledger_private.clean_aa_member_name(p_meta->>'settleTo');
      if v_settle_to is null then
        raise exception '收款成员名称无效' using errcode = '22023';
      end if;
    end if;
  end if;

  if v_kind = 'SETTLEMENT' then
    if v_payer is null or v_settle_to is null or v_payer = v_settle_to then
      raise exception '平账记录须指定不同的付款与收款成员' using errcode = '22023';
    end if;
  end if;

  if p_meta ? 'members' and p_meta->'members' <> 'null'::jsonb then
    if jsonb_typeof(p_meta->'members') is distinct from 'array'
       or jsonb_array_length(p_meta->'members') > 15 then
      raise exception '分摊成员列表无效或超过 15 人' using errcode = '22023';
    end if;
    for v_item in select value from jsonb_array_elements(p_meta->'members') loop
      if jsonb_typeof(v_item) is distinct from 'string'
         or ledger_private.clean_aa_member_name(v_item #>> '{}') is null then
        raise exception '分摊成员名称无效' using errcode = '22023';
      end if;
    end loop;
  end if;

  if p_meta ? 'shares' and p_meta->'shares' <> 'null'::jsonb then
    if jsonb_typeof(p_meta->'shares') is distinct from 'object' then
      raise exception '分摊份数格式无效' using errcode = '22023';
    end if;
    v_key_count := 0;
    for v_kv in select key, value from jsonb_each(p_meta->'shares') loop
      v_key_count := v_key_count + 1;
      if v_key_count > 15 then
        raise exception '分摊份数成员过多' using errcode = '22023';
      end if;
      v_clean_key := ledger_private.clean_aa_member_name(v_kv.key);
      if v_clean_key is null then
        raise exception '分摊成员名称无效' using errcode = '22023';
      end if;
      if jsonb_typeof(v_kv.value) is distinct from 'number'
         or (v_kv.value::text) !~ '^[0-9]+$'
         or (v_kv.value::text)::bigint not between 1 and 10000 then
        raise exception '分摊份数须为十分位整数（1 至 10000，例如 1 份传 10、1.5 份传 15）' using errcode = '22023';
      end if;
    end loop;
  end if;

  if p_meta ? 'amounts' and p_meta->'amounts' <> 'null'::jsonb then
    if jsonb_typeof(p_meta->'amounts') is distinct from 'object' then
      raise exception '分摊金额格式无效' using errcode = '22023';
    end if;
    v_key_count := 0;
    for v_kv in select key, value from jsonb_each(p_meta->'amounts') loop
      v_key_count := v_key_count + 1;
      if v_key_count > 15 then
        raise exception '分摊金额成员过多' using errcode = '22023';
      end if;
      v_clean_key := ledger_private.clean_aa_member_name(v_kv.key);
      if v_clean_key is null then
        raise exception '分摊成员名称无效' using errcode = '22023';
      end if;
      if jsonb_typeof(v_kv.value) is distinct from 'number'
         or (v_kv.value::text) !~ '^[0-9]+$'
         or (v_kv.value::text)::bigint not between 1 and 99999999999 then
        raise exception '分摊金额须为正整数分' using errcode = '22023';
      end if;
    end loop;
  end if;
end $$;

revoke all on function
  ledger_private.clean_aa_member_name(text),
  ledger_private.validate_aa_meta(jsonb)
  from public, anon, authenticated;

-- ============================================================================
-- 2. 协作扩展表（锁单状态 / 成员配置与合并 / 拆分配方 / 结清闭环 / 操作动态）
-- ============================================================================

create table if not exists public.shared_book_aa_state (
  book_uid text primary key references public.shared_books(book_uid) on delete cascade,
  is_locked boolean not null default false,
  locked_by text,
  locked_at timestamptz,
  updated_at timestamptz not null default statement_timestamp()
);

create table if not exists public.shared_book_aa_profiles (
  book_uid text not null references public.shared_books(book_uid) on delete cascade,
  member_name text not null check (length(btrim(member_name)) between 1 and 20 and member_name !~ '[[:cntrl:],"\\]'),
  merged_into text check (merged_into is null or (length(btrim(merged_into)) between 1 and 20 and merged_into !~ '[[:cntrl:],"\\]' and merged_into <> member_name)),
  default_participate boolean not null default true,
  pay_note text not null default '' check (length(pay_note) <= 120),
  qr_data_url text check (
    qr_data_url is null
    or (length(qr_data_url) <= 65536 and qr_data_url ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$')
  ),
  updated_at timestamptz not null default statement_timestamp(),
  primary key (book_uid, member_name)
);

create table if not exists public.shared_book_aa_recipes (
  book_uid text not null references public.shared_books(book_uid) on delete cascade,
  bill_key text not null check (length(bill_key) between 1 and 80),
  amount_cents bigint not null check (amount_cents > 0),
  recipe_json jsonb not null,
  updated_at timestamptz not null default statement_timestamp(),
  primary key (book_uid, bill_key)
);

create table if not exists public.shared_book_aa_settlements (
  id uuid primary key default gen_random_uuid(),
  book_uid text not null references public.shared_books(book_uid) on delete cascade,
  from_member text not null check (length(btrim(from_member)) between 1 and 20),
  to_member text not null check (length(btrim(to_member)) between 1 and 20 and to_member <> from_member),
  debt_cents bigint not null check (debt_cents between 1 and 99999999999),
  actual_cents bigint not null check (actual_cents between 1 and 99999999999),
  rounding_cents bigint not null default 0,
  settle_mode text not null default 'full' check (settle_mode in ('full', 'partial')),
  status text not null check (status in ('pending_confirm', 'confirmed', 'cancelled')),
  note text not null default '' check (length(note) <= 120),
  bill_keys text[] not null default '{}',
  breakdown_json jsonb not null default '[]'::jsonb,
  created_by text not null,
  confirmed_by text,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp()
);

create index if not exists shared_book_aa_settlements_book_idx
  on public.shared_book_aa_settlements(book_uid, status, created_at desc);

create table if not exists public.shared_book_aa_logs (
  id bigserial primary key,
  book_uid text not null references public.shared_books(book_uid) on delete cascade,
  actor_name text not null,
  action_type text not null,
  summary text not null,
  detail_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default statement_timestamp()
);

create index if not exists shared_book_aa_logs_book_idx
  on public.shared_book_aa_logs(book_uid, id desc);

alter table public.shared_book_aa_state enable row level security;
alter table public.shared_book_aa_profiles enable row level security;
alter table public.shared_book_aa_recipes enable row level security;
alter table public.shared_book_aa_settlements enable row level security;
alter table public.shared_book_aa_logs enable row level security;

revoke all on
  public.shared_book_aa_state,
  public.shared_book_aa_profiles,
  public.shared_book_aa_recipes,
  public.shared_book_aa_settlements,
  public.shared_book_aa_logs
  from public, anon, authenticated;

-- ============================================================================
-- 3. 清洗历史浮点份数脏数据 & 补齐样板账本 77BOOK-USMSJG 显式分摊成员
-- ============================================================================

do $$
declare
  v_row record;
  v_fixed_shares jsonb;
  v_next_rev bigint;
  v_demo_book_uid text;
begin
  -- 3.1 修正所有存在小数 shares 的历史账单为十分位整数（例如 1, 1, 1.5 -> 10, 10, 15）
  for v_row in
    select s.book_uid, s.key, s.data
    from public.shared_book_items s
    where s.kind = 'bill'
      and not s.deleted
      and jsonb_typeof(s.data->'record'->'aaMeta'->'shares') = 'object'
      and exists (
        select 1
        from jsonb_each(s.data->'record'->'aaMeta'->'shares') e
        where (e.value::text) !~ '^[0-9]+$'
      )
  loop
    select jsonb_object_agg(
      e.key,
      greatest(1, least(10000, round((e.value::text)::numeric * 10)::integer))
    )
    into v_fixed_shares
    from jsonb_each(v_row.data->'record'->'aaMeta'->'shares') e;

    update public.shared_books
    set revision = revision + 1,
        updated_at = statement_timestamp()
    where book_uid = v_row.book_uid
    returning revision into v_next_rev;

    update public.shared_book_items
    set revision = v_next_rev,
        data = jsonb_set(v_row.data, '{record,aaMeta,shares}', v_fixed_shares, true),
        updated_at = statement_timestamp()
    where book_uid = v_row.book_uid and kind = 'bill' and key = v_row.key;
  end loop;

  -- 3.2 清洗样板账本 77BOOK-USMSJG（补齐三人显式分摊快照，标记壳账号 h5demo 默认不参与分摊）
  select b.book_uid into v_demo_book_uid
  from public.shared_books b
  where b.invite_code = '77BOOK-USMSJG' and b.status = 'active';

  if v_demo_book_uid is not null then
    for v_row in
      select s.key, s.data
      from public.shared_book_items s
      where s.book_uid = v_demo_book_uid
        and s.kind = 'bill'
        and not s.deleted
        and coalesce(s.data->'record'->'aaMeta'->>'mode', 'EQUAL') = 'EQUAL'
        and coalesce(jsonb_array_length(s.data->'record'->'aaMeta'->'members'), 0) = 0
        and coalesce(s.data->'record'->'aaMeta'->>'payer', '') in ('阿奇', '林夕', '小铭')
    loop
      update public.shared_books
      set revision = revision + 1,
          updated_at = statement_timestamp()
      where book_uid = v_demo_book_uid
      returning revision into v_next_rev;

      update public.shared_book_items
      set revision = v_next_rev,
          data = jsonb_set(v_row.data, '{record,aaMeta,members}', '["阿奇","林夕","小铭"]'::jsonb, true),
          updated_at = statement_timestamp()
      where book_uid = v_demo_book_uid and kind = 'bill' and key = v_row.key;
    end loop;

    insert into public.shared_book_aa_profiles(book_uid, member_name, default_participate, pay_note)
    select v_demo_book_uid, m.username, false, ''
    from public.shared_book_members m
    where m.book_uid = v_demo_book_uid
      and m.removed_at is null
      and m.role = 'owner'
      and m.username = 'h5demo'
    on conflict (book_uid, member_name) do update
      set default_participate = false;

    insert into public.shared_book_aa_state(book_uid, is_locked)
    values (v_demo_book_uid, false)
    on conflict (book_uid) do nothing;
  end if;
end $$;

-- ============================================================================
-- 4. 升级 shared_book_summary_json（向 Android 暴露锁单状态与待确认收款提示）
-- ============================================================================

create or replace function ledger_private.shared_book_summary_json(p_book_uid text, p_viewer uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with ordered_participants as (
    select m.username, m.role, 0 as src_rank,
      case when m.role = 'owner' then 0 else 1 end as role_rank,
      m.joined_at,
      m.user_id::text as tie_key
    from public.shared_book_members m
    where m.book_uid = p_book_uid and m.removed_at is null
    union all
    select g.nickname as username, 'guest'::text as role, 1 as src_rank,
      2 as role_rank,
      g.joined_at,
      g.nickname as tie_key
    from public.shared_book_guests g
    where g.book_uid = p_book_uid
      and not exists (
        select 1
        from public.shared_book_members m2
        where m2.book_uid = p_book_uid
          and m2.removed_at is null
          and m2.username = g.nickname
      )
  )
  select jsonb_build_object(
    'bookUid', b.book_uid,
    'name', b.name,
    'icon', b.icon,
    'totalBudgetCents', b.total_budget_cents,
    'inviteCode', b.invite_code,
    'isOwner', b.owner_id = p_viewer,
    'revision', b.revision,
    'memberCount', (
      select count(*)::int
      from public.shared_book_members m
      where m.book_uid = b.book_uid and m.removed_at is null
    ),
    'members', coalesce((
      select jsonb_agg(
        jsonb_build_object('username', p.username, 'role', p.role)
        order by p.src_rank asc, p.role_rank asc, p.joined_at asc, p.tie_key asc
      )
      from ordered_participants p
    ), '[]'::jsonb),
    'aaLocked', coalesce((
      select st.is_locked
      from public.shared_book_aa_state st
      where st.book_uid = b.book_uid
    ), false),
    'aaPendingSettlements', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', s.id,
          'fromMember', s.from_member,
          'toMember', s.to_member,
          'debtCents', s.debt_cents,
          'actualCents', s.actual_cents,
          'roundingCents', s.rounding_cents,
          'settleMode', s.settle_mode,
          'note', s.note,
          'breakdown', s.breakdown_json,
          'createdAt', (extract(epoch from s.created_at) * 1000)::bigint
        )
        order by s.created_at desc, s.id asc
      )
      from public.shared_book_aa_settlements s
      where s.book_uid = b.book_uid and s.status = 'pending_confirm'
    ), '[]'::jsonb)
  )
  from public.shared_books b
  where b.book_uid = p_book_uid;
$$;

revoke all on function ledger_private.shared_book_summary_json(text, uuid) from public, anon, authenticated;

-- ============================================================================
-- 5. 发起人专属锁单切换 RPC（仅限 Android 登录且为 owner）
-- ============================================================================

create or replace function public.ledger_shared_book_set_aa_lock(
  p_book_uid text,
  p_locked boolean
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid := auth.uid();
  v_uid text := lower(btrim(coalesce(p_book_uid, '')));
  v_locked boolean := coalesce(p_locked, false);
  v_book public.shared_books;
  v_username text;
  v_prev_locked boolean := false;
begin
  if not public.ledger_user_enabled() then
    raise exception '账号已停用或登录已失效' using errcode = '42501';
  end if;
  if v_uid !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception '项目账本标识无效' using errcode = '22023';
  end if;

  select * into v_book from public.shared_books where book_uid = v_uid and status = 'active' for update;
  if not found then
    raise exception '共享账本不存在或已关闭' using errcode = 'PT404';
  end if;
  if v_book.owner_id <> u then
    raise exception '仅共享账本发起人可切换锁单状态' using errcode = '42501';
  end if;

  select split_part(email, '@', 1) into v_username from auth.users where id = u and deleted_at is null;
  v_username := coalesce(nullif(btrim(v_username), ''), '发起人');

  select coalesce(is_locked, false) into v_prev_locked
  from public.shared_book_aa_state
  where book_uid = v_uid;

  insert into public.shared_book_aa_state(book_uid, is_locked, locked_by, locked_at, updated_at)
  values (
    v_uid,
    v_locked,
    case when v_locked then v_username else null end,
    case when v_locked then statement_timestamp() else null end,
    statement_timestamp()
  )
  on conflict (book_uid) do update
    set is_locked = excluded.is_locked,
        locked_by = excluded.locked_by,
        locked_at = excluded.locked_at,
        updated_at = excluded.updated_at;

  if v_prev_locked is distinct from v_locked then
    update public.shared_books
    set revision = revision + 1,
        updated_at = statement_timestamp()
    where book_uid = v_uid;

    insert into public.shared_book_aa_logs(book_uid, actor_name, action_type, summary, detail_json)
    values (
      v_uid,
      v_username,
      case when v_locked then 'lock_book' else 'unlock_book' end,
      case when v_locked then v_username || ' 已锁单进入结算阶段（群友改账已冻结）'
           else v_username || ' 已解锁账本，恢复自由记账' end,
      jsonb_build_object('locked', v_locked)
    );
  end if;

  return ledger_private.shared_book_summary_json(v_uid, u);
end $$;

revoke all on function public.ledger_shared_book_set_aa_lock(text, boolean) from public, anon;
grant execute on function public.ledger_shared_book_set_aa_lock(text, boolean) to authenticated;

-- ============================================================================
-- 6. App 端平账同步自动核销与原子撤回触发器（严禁阻断 ledger_shared_books_sync）
-- ============================================================================

create or replace function ledger_private.trg_reconcile_aa_settlement_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_internal text := current_setting('ledger.aa_internal_op', true);
  v_rec jsonb;
  v_aa jsonb;
  v_kind text;
  v_payer text;
  v_settle_to text;
  v_pending record;
  v_confirmed record;
  v_next_keys text[];
  v_need_count integer;
  v_is_locked boolean := false;
begin
  if v_internal = '1' or NEW.kind <> 'bill' then
    return NEW;
  end if;

  -- 6.1 App 端撤销了某个 SETTLEMENT 账单 -> 自动回滚关联的结清状态与合并配对记录
  if NEW.deleted and TG_OP = 'UPDATE' and not OLD.deleted then
    delete from public.shared_book_aa_recipes
    where book_uid = NEW.book_uid and bill_key = NEW.key;

    for v_confirmed in
      select * from public.shared_book_aa_settlements s
      where s.book_uid = NEW.book_uid
        and s.status = 'confirmed'
        and NEW.key = any(s.bill_keys)
      for update
    loop
      update public.shared_book_aa_settlements
      set status = 'cancelled',
          updated_at = statement_timestamp()
      where id = v_confirmed.id;

      if array_length(v_confirmed.bill_keys, 1) > 1 then
        perform set_config('ledger.aa_internal_op', '1', true);
        update public.shared_book_items
        set deleted = true,
            data = null,
            revision = NEW.revision,
            updated_at = statement_timestamp()
        where book_uid = NEW.book_uid
          and kind = 'bill'
          and key = any(v_confirmed.bill_keys)
          and key <> NEW.key
          and not deleted;
        perform set_config('ledger.aa_internal_op', '0', true);
      end if;

      insert into public.shared_book_aa_logs(book_uid, actor_name, action_type, summary, detail_json)
      values (
        NEW.book_uid,
        coalesce(nullif(NEW.author_name, ''), 'App端'),
        'cancel_settlement',
        coalesce(nullif(NEW.author_name, ''), 'App端') || ' 撤销了 ' || v_confirmed.from_member || ' 向 ' || v_confirmed.to_member || ' 的结清平账',
        jsonb_build_object('settlementId', v_confirmed.id, 'source', 'app')
      );
    end loop;
    return NEW;
  end if;

  if NEW.deleted or NEW.data is null then
    return NEW;
  end if;

  v_rec := NEW.data->'record';
  v_aa := v_rec->'aaMeta';
  v_kind := upper(coalesce(v_aa->>'kind', 'EXPENSE'));

  if v_kind = 'SETTLEMENT' then
    v_payer := ledger_private.clean_aa_member_name(coalesce(v_aa->>'payer', NEW.author_name));
    v_settle_to := ledger_private.clean_aa_member_name(v_aa->>'settleTo');
    if v_payer is not null and v_settle_to is not null and v_payer <> v_settle_to then
      for v_pending in
        select * from public.shared_book_aa_settlements s
        where s.book_uid = NEW.book_uid
          and s.status = 'pending_confirm'
          and not (NEW.key = any(s.bill_keys))
          and (
            (s.from_member = v_payer and s.to_member = v_settle_to)
            or exists (
              select 1
              from jsonb_array_elements(s.breakdown_json) b
              where ledger_private.clean_aa_member_name(b->>'fromMember') = v_payer
                and ledger_private.clean_aa_member_name(b->>'toMember') = v_settle_to
            )
          )
        order by s.created_at desc
        limit 1
        for update
      loop
        v_next_keys := array_append(coalesce(v_pending.bill_keys, '{}'), NEW.key);
        v_need_count := greatest(1, coalesce(jsonb_array_length(v_pending.breakdown_json), 0));
        if coalesce(array_length(v_next_keys, 1), 0) >= v_need_count then
          update public.shared_book_aa_settlements
          set bill_keys = v_next_keys,
              status = 'confirmed',
              confirmed_by = coalesce(nullif(NEW.author_name, ''), v_pending.to_member),
              updated_at = statement_timestamp()
          where id = v_pending.id;

          insert into public.shared_book_aa_logs(book_uid, actor_name, action_type, summary, detail_json)
          values (
            NEW.book_uid,
            coalesce(nullif(NEW.author_name, ''), v_pending.to_member),
            'confirm_settlement',
            coalesce(nullif(NEW.author_name, ''), v_pending.to_member) || ' 在 App 确认收到 ' || v_pending.from_member || ' 的结清款',
            jsonb_build_object('settlementId', v_pending.id, 'actualCents', v_pending.actual_cents, 'source', 'app')
          );
        else
          update public.shared_book_aa_settlements
          set bill_keys = v_next_keys,
              updated_at = statement_timestamp()
          where id = v_pending.id;
        end if;
        exit;
      end loop;
    end if;
    return NEW;
  end if;

  -- 若锁单期间 App 端同步了非平账消费改动，不阻断同步，仅追加透明动态提醒群友
  select coalesce(st.is_locked, false) into v_is_locked
  from public.shared_book_aa_state st
  where st.book_uid = NEW.book_uid;

  if v_is_locked then
    insert into public.shared_book_aa_logs(book_uid, actor_name, action_type, summary, detail_json)
    values (
      NEW.book_uid,
      coalesce(nullif(NEW.author_name, ''), 'App端'),
      'app_sync_update',
      'App端同步更新了账单「' || coalesce(nullif(v_rec->>'merchant', ''), '消费记录') || '」',
      jsonb_build_object('billKey', NEW.key)
    );
  end if;

  return NEW;
end $$;

revoke all on function ledger_private.trg_reconcile_aa_settlement_item() from public, anon, authenticated;

drop trigger if exists trg_shared_book_items_aa_reconcile on public.shared_book_items;
create trigger trg_shared_book_items_aa_reconcile
  after insert or update on public.shared_book_items
  for each row
  execute function ledger_private.trg_reconcile_aa_settlement_item();

-- ============================================================================
-- 7. 升级免登录访客查询与协作提交 RPC
-- ============================================================================

create or replace function public.ledger_aa_guest_view(p_invite_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  clean_code text := upper(regexp_replace(btrim(coalesce(p_invite_code, '')), '\s+', '', 'g'));
  v_book public.shared_books;
  v_members jsonb := '[]'::jsonb;
  v_items jsonb := '[]'::jsonb;
  v_state jsonb;
  v_profiles jsonb := '[]'::jsonb;
  v_recipes jsonb := '{}'::jsonb;
  v_settlements jsonb := '[]'::jsonb;
  v_logs jsonb := '[]'::jsonb;
begin
  if clean_code !~ '^77BOOK-[A-HJ-NP-Z2-9]{6}$' then
    raise exception '邀请码格式无效（应为 77BOOK-XXXXXX）' using errcode = '22023';
  end if;

  select * into v_book
  from public.shared_books b
  where b.invite_code = clean_code and b.status = 'active';

  if not found then
    raise exception '邀请码无效或该 AA 账本已结束共享' using errcode = 'PT404';
  end if;

  with base_members as (
    select m.username, m.role, 0 as grp,
      case when m.role = 'owner' then 0 else 1 end as sub_ord,
      m.joined_at as ts, m.user_id::text as tie
    from public.shared_book_members m
    where m.book_uid = v_book.book_uid and m.removed_at is null
    union all
    select g.nickname as username, 'guest'::text as role, 1 as grp,
      0 as sub_ord, g.joined_at as ts, g.nickname as tie
    from public.shared_book_guests g
    where g.book_uid = v_book.book_uid
      and not exists (
        select 1 from public.shared_book_members m2
        where m2.book_uid = v_book.book_uid and m2.removed_at is null and m2.username = g.nickname
      )
  ),
  bill_names as (
    select btrim(regexp_replace(btrim(nm), '^@+', '')) as username
    from public.shared_book_items s,
    lateral (
      select s.author_name as nm
      union all
      select s.data->'record'->>'authorName'
      union all
      select s.data->'record'->'aaMeta'->>'payer'
      union all
      select s.data->'record'->'aaMeta'->>'settleTo'
      union all
      select jsonb_array_elements_text(
        case when jsonb_typeof(s.data->'record'->'aaMeta'->'members') = 'array'
             then s.data->'record'->'aaMeta'->'members' else '[]'::jsonb end
      )
      union all
      select jsonb_object_keys(
        case when jsonb_typeof(s.data->'record'->'aaMeta'->'shares') = 'object'
             then s.data->'record'->'aaMeta'->'shares' else '{}'::jsonb end
      )
      union all
      select jsonb_object_keys(
        case when jsonb_typeof(s.data->'record'->'aaMeta'->'amounts') = 'object'
             then s.data->'record'->'aaMeta'->'amounts' else '{}'::jsonb end
      )
    ) raw_names
    where s.book_uid = v_book.book_uid
      and s.kind = 'bill'
      and not s.deleted
      and coalesce(s.data->'record'->'aaMeta'->>'kind', 'EXPENSE') <> 'EXCLUDED'
      and nm is not null
  ),
  extra_members as (
    select distinct on (bn.username) bn.username, 'companion'::text as role, 2 as grp, 0 as sub_ord,
      statement_timestamp() as ts, bn.username as tie
    from bill_names bn
    where length(bn.username) between 1 and 20
      and bn.username !~ '[[:cntrl:],"\\]'
      and not exists (select 1 from base_members bm where bm.username = bn.username)
  ),
  all_members as (
    select * from base_members
    union all
    select * from extra_members
  )
  select coalesce(jsonb_agg(
    jsonb_build_object('username', am.username, 'role', am.role)
    order by am.grp asc, am.sub_ord asc, am.ts asc, am.tie asc
  ), '[]'::jsonb)
  into v_members
  from all_members am;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'kind', s.kind,
      'key', s.key,
      'revision', s.revision,
      'deleted', s.deleted,
      'authorName', s.author_name,
      'data', s.data
    ) order by s.revision asc, s.key asc
  ), '[]'::jsonb)
  into v_items
  from public.shared_book_items s
  where s.book_uid = v_book.book_uid
    and s.kind = 'bill'
    and not s.deleted
    and s.data is not null;

  select jsonb_build_object(
    'isLocked', coalesce(st.is_locked, false),
    'lockedBy', st.locked_by,
    'lockedAt', case when st.locked_at is not null then (extract(epoch from st.locked_at) * 1000)::bigint else null end
  )
  into v_state
  from (select 1) d
  left join public.shared_book_aa_state st on st.book_uid = v_book.book_uid;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'memberName', p.member_name,
      'mergedInto', p.merged_into,
      'defaultParticipate', p.default_participate,
      'payNote', p.pay_note,
      'hasQr', p.qr_data_url is not null,
      'qrDataUrl', p.qr_data_url
    ) order by p.member_name asc
  ), '[]'::jsonb)
  into v_profiles
  from public.shared_book_aa_profiles p
  where p.book_uid = v_book.book_uid;

  select coalesce(jsonb_object_agg(
    r.bill_key,
    jsonb_build_object(
      'amountCents', r.amount_cents,
      'recipe', r.recipe_json
    )
  ), '{}'::jsonb)
  into v_recipes
  from public.shared_book_aa_recipes r
  join public.shared_book_items s
    on s.book_uid = r.book_uid and s.kind = 'bill' and s.key = r.bill_key and not s.deleted
  where r.book_uid = v_book.book_uid;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', sub.id,
      'fromMember', sub.from_member,
      'toMember', sub.to_member,
      'debtCents', sub.debt_cents,
      'actualCents', sub.actual_cents,
      'roundingCents', sub.rounding_cents,
      'settleMode', sub.settle_mode,
      'status', sub.status,
      'note', sub.note,
      'billKeys', to_jsonb(sub.bill_keys),
      'breakdown', sub.breakdown_json,
      'createdBy', sub.created_by,
      'confirmedBy', sub.confirmed_by,
      'createdAt', (extract(epoch from sub.created_at) * 1000)::bigint,
      'updatedAt', (extract(epoch from sub.updated_at) * 1000)::bigint
    ) order by sub.created_at desc, sub.id asc
  ), '[]'::jsonb)
  into v_settlements
  from (
    select s.*
    from public.shared_book_aa_settlements s
    where s.book_uid = v_book.book_uid
      and (s.status in ('pending_confirm', 'confirmed') or s.updated_at >= statement_timestamp() - interval '7 days')
    order by s.created_at desc
    limit 80
  ) sub;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', l.id,
      'actorName', l.actor_name,
      'actionType', l.action_type,
      'summary', l.summary,
      'detail', l.detail_json,
      'createdAt', (extract(epoch from l.created_at) * 1000)::bigint
    ) order by l.id desc
  ), '[]'::jsonb)
  into v_logs
  from (
    select *
    from public.shared_book_aa_logs
    where book_uid = v_book.book_uid
    order by id desc
    limit 100
  ) l;

  return jsonb_build_object(
    'bookUid', v_book.book_uid,
    'name', v_book.name,
    'icon', v_book.icon,
    'totalBudgetCents', v_book.total_budget_cents,
    'inviteCode', v_book.invite_code,
    'revision', v_book.revision,
    'members', v_members,
    'items', v_items,
    'aaState', coalesce(v_state, jsonb_build_object('isLocked', false, 'lockedBy', null, 'lockedAt', null)),
    'profiles', v_profiles,
    'recipes', v_recipes,
    'settlements', v_settlements,
    'logs', v_logs
  );
end $$;

-- 删除旧 5 参重载签名，避免 PostgREST RPC 解析歧义
drop function if exists public.ledger_aa_guest_submit(text, text, text, text, jsonb);

create or replace function public.ledger_aa_guest_submit(
  p_invite_code text,
  p_actor_name text,
  p_action text,
  p_item_key text default null,
  p_record jsonb default null,
  p_payload jsonb default null,
  p_expected_revision bigint default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_code text := upper(regexp_replace(btrim(coalesce(p_invite_code, '')), '\s+', '', 'g'));
  v_actor text := ledger_private.clean_aa_member_name(p_actor_name);
  v_action text := lower(btrim(coalesce(p_action, '')));
  v_book public.shared_books;
  v_rev bigint;
  v_is_locked boolean := false;
  v_actor_known boolean := false;
  v_guest_count integer;
  v_guest_inserted boolean := false;
  v_item public.shared_book_items;
  v_item_found boolean := false;
  v_author_name text;
  v_clean_record jsonb;
  v_old_rec jsonb;
  v_old_amount bigint;
  v_old_dir text;
  v_old_payer text;
  v_new_payer text;
  v_merchant text;
  v_summary text;
  v_payload jsonb := coalesce(p_payload, '{}'::jsonb);
  -- pay info & merge vars
  v_target_member text;
  v_merged_into text;
  v_pay_note text;
  v_qr_data text;
  v_default_part boolean;
  -- settlement vars
  v_from_member text;
  v_to_member text;
  v_debt_cents bigint;
  v_actual_cents bigint;
  v_rounding_cents bigint;
  v_max_round bigint;
  v_settle_mode text;
  v_settle_note text;
  v_breakdown jsonb;
  v_leg jsonb;
  v_leg_from text;
  v_leg_to text;
  v_leg_cents bigint;
  v_leg_note text;
  v_leg_idx integer := 0;
  v_now_ms bigint := (extract(epoch from statement_timestamp()) * 1000)::bigint;
  v_settle_id uuid;
  v_settle_row public.shared_book_aa_settlements;
  v_existing_key text;
  v_new_keys text[] := '{}';
  v_leg_key text;
  v_leg_rec jsonb;
  v_can_confirm boolean := false;
  v_can_act_from boolean := false;
begin
  if clean_code !~ '^77BOOK-[A-HJ-NP-Z2-9]{6}$' then
    raise exception '邀请码格式无效（应为 77BOOK-XXXXXX）' using errcode = '22023';
  end if;
  if v_actor is null then
    raise exception '成员昵称需为 1 至 20 位有效字符' using errcode = '22023';
  end if;
  if v_action not in (
    'join', 'upsert_bill', 'delete_bill',
    'update_pay_info', 'set_merge', 'set_member_pref',
    'mark_transfer_sent', 'confirm_settlement', 'cancel_settlement'
  ) then
    raise exception '不支持的协作操作' using errcode = '22023';
  end if;

  select * into v_book
  from public.shared_books b
  where b.invite_code = clean_code and b.status = 'active'
  for update;

  if not found then
    raise exception '邀请码无效或该 AA 账本已结束共享' using errcode = 'PT404';
  end if;

  v_rev := v_book.revision;

  select coalesce(st.is_locked, false) into v_is_locked
  from public.shared_book_aa_state st
  where st.book_uid = v_book.book_uid;

  v_actor_known := exists (
    select 1 from public.shared_book_members m
    where m.book_uid = v_book.book_uid and m.removed_at is null and m.username = v_actor
  ) or exists (
    select 1 from public.shared_book_guests g
    where g.book_uid = v_book.book_uid and g.nickname = v_actor
  ) or exists (
    select 1 from public.shared_book_items s
    where s.book_uid = v_book.book_uid and s.kind = 'bill' and not s.deleted
      and (
        s.author_name = v_actor
        or ledger_private.clean_aa_member_name(s.data->'record'->'aaMeta'->>'payer') = v_actor
        or ledger_private.clean_aa_member_name(s.data->'record'->'aaMeta'->>'settleTo') = v_actor
        or (jsonb_typeof(s.data->'record'->'aaMeta'->'members') = 'array' and s.data->'record'->'aaMeta'->'members' ? v_actor)
        or (jsonb_typeof(s.data->'record'->'aaMeta'->'shares') = 'object' and s.data->'record'->'aaMeta'->'shares' ? v_actor)
        or (jsonb_typeof(s.data->'record'->'aaMeta'->'amounts') = 'object' and s.data->'record'->'aaMeta'->'amounts' ? v_actor)
      )
  );

  if v_is_locked then
    if not v_actor_known then
      raise exception '该账本已锁单进入结算阶段，暂不支持新成员加入' using errcode = '42501';
    end if;
    if v_action in ('join', 'upsert_bill', 'delete_bill', 'set_merge', 'set_member_pref') then
      raise exception '该账本已由发起人锁单进入结算中，暂时无法新增或修改账单' using errcode = '42501';
    end if;
  end if;

  -- 确保匿名访客记入 guests 列表
  if not exists (
    select 1 from public.shared_book_members m
    where m.book_uid = v_book.book_uid and m.removed_at is null and m.username = v_actor
  ) then
    if not exists (
      select 1 from public.shared_book_guests g
      where g.book_uid = v_book.book_uid and g.nickname = v_actor
    ) then
      select count(*)::int into v_guest_count
      from public.shared_book_guests g
      where g.book_uid = v_book.book_uid;
      if v_guest_count >= 15 then
        raise exception '该 AA 账本免登录同伴已达上限（15 人）' using errcode = '22023';
      end if;
      insert into public.shared_book_guests(book_uid, nickname, joined_at)
      values (v_book.book_uid, v_actor, statement_timestamp())
      on conflict (book_uid, nickname) do nothing;
      v_guest_inserted := true;
    end if;
  end if;

  if v_action = 'join' then
    if v_guest_inserted then
      v_rev := v_rev + 1;
      update public.shared_books
      set revision = v_rev, updated_at = statement_timestamp()
      where book_uid = v_book.book_uid;

      insert into public.shared_book_aa_logs(book_uid, actor_name, action_type, summary, detail_json)
      values (v_book.book_uid, v_actor, 'join', v_actor || ' 加入了协作账本', '{}'::jsonb);
    end if;

  elsif v_action = 'upsert_bill' then
    if p_item_key is null or length(p_item_key) not between 1 and 80 then
      raise exception '账单标识无效' using errcode = '22023';
    end if;
    if jsonb_typeof(p_record) is distinct from 'object' then
      raise exception '账单内容无效' using errcode = '22023';
    end if;

    select * into v_item
    from public.shared_book_items s
    where s.book_uid = v_book.book_uid and s.kind = 'bill' and s.key = p_item_key and not s.deleted
    for update;
    v_item_found := found;

    if v_item_found then
      if p_expected_revision is not null and v_item.revision <> p_expected_revision then
        raise exception '该笔账单已被其他人更新，请刷新后重试' using errcode = 'PT409';
      end if;
    end if;

    v_author_name := case when v_item_found then coalesce(nullif(v_item.author_name, ''), nullif(btrim(p_record->>'authorName'), ''), v_actor)
                          else coalesce(nullif(btrim(p_record->>'authorName'), ''), v_actor) end;
    v_clean_record := p_record || jsonb_build_object(
      'bookUid', v_book.book_uid,
      'authorName', v_author_name
    );
    if v_clean_record->>'uid' <> p_item_key or v_clean_record->>'state' <> 'POSTED' then
      raise exception '仅可提交当前 AA 账本的已入账流水' using errcode = '22023';
    end if;

    perform ledger_private.validate_aa_meta(v_clean_record->'aaMeta');
    perform public.ledger_validate_record(jsonb_build_object(
      'record', v_clean_record,
      'history', '[]'::jsonb,
      'duplicateUid', null,
      'icon', null
    ));

    if upper(coalesce(v_clean_record->'aaMeta'->>'kind', 'EXPENSE')) = 'SETTLEMENT' then
      raise exception '平账操作请使用专门的结清确认流程' using errcode = '22023';
    end if;

    if v_item_found then
      v_old_rec := v_item.data->'record';
      v_old_amount := (v_old_rec->>'amount')::bigint;
      v_old_dir := v_old_rec->>'direction';
      v_old_payer := ledger_private.clean_aa_member_name(coalesce(v_old_rec->'aaMeta'->>'payer', v_item.author_name));
      v_new_payer := ledger_private.clean_aa_member_name(coalesce(v_clean_record->'aaMeta'->>'payer', v_item.author_name));

      if (v_clean_record->>'amount')::bigint <> v_old_amount
         or v_clean_record->>'direction' <> v_old_dir
         or v_new_payer is distinct from v_old_payer then
        if v_actor <> v_item.author_name and (v_old_payer is null or v_actor <> v_old_payer) then
          raise exception '仅原记录人或垫付人可修改总金额、收支类型与垫付人；同伴可协助调整分摊参与人' using errcode = '42501';
        end if;
      end if;
    end if;

    v_rev := v_rev + 1;
    insert into public.shared_book_items(book_uid, kind, key, revision, deleted, author_user_id, author_name, data, updated_at)
    values (v_book.book_uid, 'bill', p_item_key, v_rev, false, v_book.owner_id, v_author_name, jsonb_build_object('record', v_clean_record), statement_timestamp())
    on conflict (book_uid, kind, key) do update
      set revision = excluded.revision,
          deleted = false,
          author_name = excluded.author_name,
          data = excluded.data,
          updated_at = excluded.updated_at;

    if v_payload ? 'recipe' and jsonb_typeof(v_payload->'recipe') = 'object' then
      insert into public.shared_book_aa_recipes(book_uid, bill_key, amount_cents, recipe_json, updated_at)
      values (v_book.book_uid, p_item_key, (v_clean_record->>'amount')::bigint, v_payload->'recipe', statement_timestamp())
      on conflict (book_uid, bill_key) do update
        set amount_cents = excluded.amount_cents,
            recipe_json = excluded.recipe_json,
            updated_at = excluded.updated_at;
    else
      delete from public.shared_book_aa_recipes
      where book_uid = v_book.book_uid and bill_key = p_item_key;
    end if;

    update public.shared_books
    set revision = v_rev, updated_at = statement_timestamp()
    where book_uid = v_book.book_uid;

    v_merchant := coalesce(nullif(btrim(v_clean_record->>'merchant'), ''), nullif(btrim(v_clean_record->>'category'), ''), '消费记录');
    if not v_item_found then
      v_summary := v_actor || ' 记了一笔「' || v_merchant || '」¥' || to_char(((v_clean_record->>'amount')::numeric / 100.0), 'FM999999990.00');
    elsif (v_clean_record->>'amount')::bigint <> v_old_amount then
      v_summary := v_actor || ' 修改了「' || v_merchant || '」金额（¥'
        || to_char((v_old_amount::numeric / 100.0), 'FM999999990.00')
        || ' → ¥' || to_char(((v_clean_record->>'amount')::numeric / 100.0), 'FM999999990.00') || '）';
    else
      v_summary := v_actor || ' 调整了「' || v_merchant || '」的分摊方案';
    end if;

    insert into public.shared_book_aa_logs(book_uid, actor_name, action_type, summary, detail_json)
    values (
      v_book.book_uid,
      v_actor,
      case when not v_item_found then 'add_bill' else 'edit_bill' end,
      v_summary,
      jsonb_build_object(
        'billKey', p_item_key,
        'merchant', v_merchant,
        'amountCents', (v_clean_record->>'amount')::bigint,
        'prevAmountCents', v_old_amount
      )
    );

  elsif v_action = 'delete_bill' then
    if p_item_key is null or length(p_item_key) not between 1 and 80 then
      raise exception '账单标识无效' using errcode = '22023';
    end if;
    select * into v_item
    from public.shared_book_items s
    where s.book_uid = v_book.book_uid and s.kind = 'bill' and s.key = p_item_key and not s.deleted
    for update;

    if not found then
      raise exception '账单不存在或已撤销' using errcode = 'PT404';
    end if;
    if coalesce(v_item.data->'record'->'aaMeta'->>'kind', '') = 'SETTLEMENT' then
      raise exception '平账记录请使用「撤销结清」操作' using errcode = '22023';
    end if;
    if v_item.author_name <> v_actor
       and coalesce(ledger_private.clean_aa_member_name(v_item.data->'record'->'aaMeta'->>'payer'), '') <> v_actor then
      raise exception '仅原记录人或垫付成员可删除该账单' using errcode = '42501';
    end if;

    v_merchant := coalesce(nullif(btrim(v_item.data->'record'->>'merchant'), ''), '消费记录');
    v_old_amount := coalesce((v_item.data->'record'->>'amount')::bigint, 0);

    v_rev := v_rev + 1;
    update public.shared_book_items
    set revision = v_rev, deleted = true, data = null, updated_at = statement_timestamp()
    where book_uid = v_book.book_uid and kind = 'bill' and key = p_item_key;

    delete from public.shared_book_aa_recipes
    where book_uid = v_book.book_uid and bill_key = p_item_key;

    update public.shared_books
    set revision = v_rev, updated_at = statement_timestamp()
    where book_uid = v_book.book_uid;

    insert into public.shared_book_aa_logs(book_uid, actor_name, action_type, summary, detail_json)
    values (
      v_book.book_uid,
      v_actor,
      'delete_bill',
      v_actor || ' 删除了「' || v_merchant || '」（¥' || to_char((v_old_amount::numeric / 100.0), 'FM999999990.00') || '）',
      jsonb_build_object('billKey', p_item_key, 'amountCents', v_old_amount)
    );

  elsif v_action = 'update_pay_info' then
    v_target_member := coalesce(ledger_private.clean_aa_member_name(v_payload->>'memberName'), v_actor);
    if v_target_member <> v_actor and not exists (
      select 1 from public.shared_book_aa_profiles p
      where p.book_uid = v_book.book_uid and p.member_name = v_target_member and p.merged_into = v_actor
    ) then
      raise exception '仅可修改本人或由你合并结算成员的收款方式' using errcode = '42501';
    end if;

    v_pay_note := btrim(coalesce(v_payload->>'payNote', ''));
    if length(v_pay_note) > 120 then
      raise exception '收款说明请控制在 120 字以内' using errcode = '22023';
    end if;
    v_qr_data := nullif(btrim(coalesce(v_payload->>'qrDataUrl', '')), '');
    if v_qr_data is not null then
      if length(v_qr_data) > 65536 or v_qr_data !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$' then
        raise exception '收款码图片格式无效或体积过大（请重新选择图片）' using errcode = '22023';
      end if;
    end if;

    insert into public.shared_book_aa_profiles(book_uid, member_name, pay_note, qr_data_url, updated_at)
    values (v_book.book_uid, v_target_member, v_pay_note, v_qr_data, statement_timestamp())
    on conflict (book_uid, member_name) do update
      set pay_note = excluded.pay_note,
          qr_data_url = case when (v_payload ? 'qrDataUrl') then excluded.qr_data_url else public.shared_book_aa_profiles.qr_data_url end,
          updated_at = excluded.updated_at;

    v_rev := v_rev + 1;
    update public.shared_books set revision = v_rev, updated_at = statement_timestamp() where book_uid = v_book.book_uid;

    insert into public.shared_book_aa_logs(book_uid, actor_name, action_type, summary, detail_json)
    values (
      v_book.book_uid,
      v_actor,
      'update_pay_info',
      v_actor || ' 更新了收款说明与收款码',
      jsonb_build_object('targetMember', v_target_member, 'hasQr', v_qr_data is not null)
    );

  elsif v_action = 'set_merge' then
    v_target_member := ledger_private.clean_aa_member_name(v_payload->>'memberName');
    if v_target_member is null then
      raise exception '请选择需要设置合并结算的成员' using errcode = '22023';
    end if;
    v_merged_into := ledger_private.clean_aa_member_name(v_payload->>'mergedInto');

    if v_merged_into is not null then
      if v_merged_into = v_target_member then
        raise exception '不能将成员合并给自己' using errcode = '22023';
      end if;
      if exists (
        select 1 from public.shared_book_aa_profiles c
        where c.book_uid = v_book.book_uid and c.merged_into = v_target_member
      ) then
        raise exception '已有其他同伴合并到「%」，请先解除后再变更', v_target_member using errcode = '22023';
      end if;
      if exists (
        select 1 from public.shared_book_aa_profiles p
        where p.book_uid = v_book.book_uid and p.member_name = v_merged_into and p.merged_into is not null
      ) then
        raise exception '「%」已归入他人合并结算，暂不支持多级嵌套', v_merged_into using errcode = '22023';
      end if;
    end if;

    insert into public.shared_book_aa_profiles(book_uid, member_name, merged_into, updated_at)
    values (v_book.book_uid, v_target_member, v_merged_into, statement_timestamp())
    on conflict (book_uid, member_name) do update
      set merged_into = excluded.merged_into,
          updated_at = excluded.updated_at;

    v_rev := v_rev + 1;
    update public.shared_books set revision = v_rev, updated_at = statement_timestamp() where book_uid = v_book.book_uid;

    insert into public.shared_book_aa_logs(book_uid, actor_name, action_type, summary, detail_json)
    values (
      v_book.book_uid,
      v_actor,
      'set_merge',
      case when v_merged_into is null then v_actor || ' 解除了 ' || v_target_member || ' 的合并结算绑定'
           else v_actor || ' 将 ' || v_target_member || ' 设为由 ' || v_merged_into || ' 合并结算' end,
      jsonb_build_object('memberName', v_target_member, 'mergedInto', v_merged_into)
    );

  elsif v_action = 'set_member_pref' then
    v_target_member := ledger_private.clean_aa_member_name(v_payload->>'memberName');
    if v_target_member is null then
      raise exception '成员名称无效' using errcode = '22023';
    end if;
    v_default_part := coalesce((v_payload->>'defaultParticipate')::boolean, true);

    insert into public.shared_book_aa_profiles(book_uid, member_name, default_participate, updated_at)
    values (v_book.book_uid, v_target_member, v_default_part, statement_timestamp())
    on conflict (book_uid, member_name) do update
      set default_participate = excluded.default_participate,
          updated_at = excluded.updated_at;

    v_rev := v_rev + 1;
    update public.shared_books set revision = v_rev, updated_at = statement_timestamp() where book_uid = v_book.book_uid;

    insert into public.shared_book_aa_logs(book_uid, actor_name, action_type, summary, detail_json)
    values (
      v_book.book_uid,
      v_actor,
      'set_member_pref',
      v_actor || ' 将 ' || v_target_member || case when v_default_part then ' 设为默认参与新账单' else ' 设为默认不参与新账单' end,
      jsonb_build_object('memberName', v_target_member, 'defaultParticipate', v_default_part)
    );

  elsif v_action = 'mark_transfer_sent' then
    v_from_member := ledger_private.clean_aa_member_name(v_payload->>'fromMember');
    v_to_member := ledger_private.clean_aa_member_name(v_payload->>'toMember');
    if v_from_member is null or v_to_member is null or v_from_member = v_to_member then
      raise exception '结清双方成员无效' using errcode = '22023';
    end if;

    v_can_act_from := (v_actor = v_from_member) or exists (
      select 1 from public.shared_book_aa_profiles p
      where p.book_uid = v_book.book_uid and p.member_name = v_actor and p.merged_into = v_from_member
    );
    if not v_can_act_from then
      raise exception '仅付款本人或其合并成员可标记「我已转出」' using errcode = '42501';
    end if;

    if jsonb_typeof(v_payload->'debtCents') is distinct from 'number'
       or (v_payload->>'debtCents') !~ '^[0-9]+$'
       or jsonb_typeof(v_payload->'actualCents') is distinct from 'number'
       or (v_payload->>'actualCents') !~ '^[0-9]+$' then
      raise exception '转账金额须为整数分' using errcode = '22023';
    end if;
    v_debt_cents := (v_payload->>'debtCents')::bigint;
    v_actual_cents := (v_payload->>'actualCents')::bigint;
    v_settle_mode := lower(btrim(coalesce(v_payload->>'settleMode', 'full')));
    v_settle_note := left(btrim(coalesce(v_payload->>'note', '')), 120);
    v_breakdown := case when jsonb_typeof(v_payload->'breakdown') = 'array' then v_payload->'breakdown' else '[]'::jsonb end;

    if v_debt_cents not between 1 and 99999999999
       or v_actual_cents not between 1 and 99999999999 then
      raise exception '转账金额无效' using errcode = '22023';
    end if;
    if v_settle_mode not in ('full', 'partial') then
      raise exception '结清模式无效' using errcode = '22023';
    end if;

    if v_settle_mode = 'full' then
      v_rounding_cents := v_actual_cents - v_debt_cents;
      v_max_round := greatest(1000::bigint, v_debt_cents / 10);
      if abs(v_rounding_cents) > v_max_round then
        raise exception '抹零/凑整幅度过大，如需分批先转请切换「先转一部分」' using errcode = '22023';
      end if;
    else
      if v_actual_cents >= v_debt_cents then
        raise exception '部分还款金额需小于应结总额；全额结清请选择「结清本笔」' using errcode = '22023';
      end if;
      v_rounding_cents := 0;
    end if;

    if jsonb_array_length(v_breakdown) > 30 then
      raise exception '结清拆分子项过多' using errcode = '22023';
    end if;
    for v_leg in select value from jsonb_array_elements(v_breakdown) loop
      if jsonb_typeof(v_leg) is distinct from 'object'
         or jsonb_typeof(v_leg->'amountCents') is distinct from 'number'
         or (v_leg->>'amountCents') !~ '^[0-9]+$' then
        raise exception '结清拆分子项无效' using errcode = '22023';
      end if;
      v_leg_from := ledger_private.clean_aa_member_name(v_leg->>'fromMember');
      v_leg_to := ledger_private.clean_aa_member_name(v_leg->>'toMember');
      v_leg_cents := (v_leg->>'amountCents')::bigint;
      if v_leg_from is null or v_leg_to is null or v_leg_from = v_leg_to
         or v_leg_cents not between 1 and 99999999999 then
        raise exception '结清拆分子项无效' using errcode = '22023';
      end if;
    end loop;

    select * into v_settle_row
    from public.shared_book_aa_settlements s
    where s.book_uid = v_book.book_uid
      and s.from_member = v_from_member
      and s.to_member = v_to_member
      and s.status = 'pending_confirm'
    order by s.created_at desc
    limit 1
    for update;

    if found then
      update public.shared_book_aa_settlements
      set debt_cents = v_debt_cents,
          actual_cents = v_actual_cents,
          rounding_cents = v_rounding_cents,
          settle_mode = v_settle_mode,
          note = v_settle_note,
          breakdown_json = v_breakdown,
          created_by = v_actor,
          updated_at = statement_timestamp()
      where id = v_settle_row.id
      returning id into v_settle_id;
    else
      insert into public.shared_book_aa_settlements(
        book_uid, from_member, to_member, debt_cents, actual_cents, rounding_cents,
        settle_mode, status, note, breakdown_json, created_by
      )
      values (
        v_book.book_uid, v_from_member, v_to_member, v_debt_cents, v_actual_cents, v_rounding_cents,
        v_settle_mode, 'pending_confirm', v_settle_note, v_breakdown, v_actor
      )
      returning id into v_settle_id;
    end if;

    v_rev := v_rev + 1;
    update public.shared_books set revision = v_rev, updated_at = statement_timestamp() where book_uid = v_book.book_uid;

    insert into public.shared_book_aa_logs(book_uid, actor_name, action_type, summary, detail_json)
    values (
      v_book.book_uid,
      v_actor,
      'mark_transfer_sent',
      v_from_member || ' 标记已向 ' || v_to_member || ' 转出 ¥' || to_char((v_actual_cents::numeric / 100.0), 'FM999999990.00')
        || case when v_rounding_cents <> 0 then '（含抹零/凑整 ¥' || to_char((abs(v_rounding_cents)::numeric / 100.0), 'FM999999990.00') || '）'
                when v_settle_mode = 'partial' then '（部分还款）'
                else '' end
        || ' · 待收款确认',
      jsonb_build_object('settlementId', v_settle_id, 'debtCents', v_debt_cents, 'actualCents', v_actual_cents, 'roundingCents', v_rounding_cents, 'settleMode', v_settle_mode)
    );

  elsif v_action = 'confirm_settlement' then
    if nullif(btrim(coalesce(v_payload->>'settlementId', '')), '') is not null then
      if btrim(v_payload->>'settlementId') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
        raise exception '结清记录标识无效' using errcode = '22023';
      end if;
      v_settle_id := btrim(v_payload->>'settlementId')::uuid;
      select * into v_settle_row
      from public.shared_book_aa_settlements s
      where s.id = v_settle_id and s.book_uid = v_book.book_uid
      for update;
      if not found then
        raise exception '该笔待确认记录不存在' using errcode = 'PT404';
      end if;
      if v_settle_row.status = 'confirmed' then
        return public.ledger_aa_guest_view(clean_code);
      end if;
      if v_settle_row.status <> 'pending_confirm' then
        raise exception '该笔转出记录已撤回或失效' using errcode = '22023';
      end if;
      v_from_member := v_settle_row.from_member;
      v_to_member := v_settle_row.to_member;
      v_debt_cents := v_settle_row.debt_cents;
      v_actual_cents := v_settle_row.actual_cents;
      v_rounding_cents := v_settle_row.rounding_cents;
      v_settle_mode := v_settle_row.settle_mode;
      v_settle_note := v_settle_row.note;
      v_breakdown := v_settle_row.breakdown_json;
    else
      v_from_member := ledger_private.clean_aa_member_name(v_payload->>'fromMember');
      v_to_member := ledger_private.clean_aa_member_name(v_payload->>'toMember');
      if v_from_member is null or v_to_member is null or v_from_member = v_to_member then
        raise exception '结清双方成员无效' using errcode = '22023';
      end if;
      if jsonb_typeof(v_payload->'debtCents') is distinct from 'number'
         or (v_payload->>'debtCents') !~ '^[0-9]+$'
         or jsonb_typeof(v_payload->'actualCents') is distinct from 'number'
         or (v_payload->>'actualCents') !~ '^[0-9]+$' then
        raise exception '结清金额须为整数分' using errcode = '22023';
      end if;
      v_debt_cents := (v_payload->>'debtCents')::bigint;
      v_actual_cents := (v_payload->>'actualCents')::bigint;
      v_settle_mode := lower(btrim(coalesce(v_payload->>'settleMode', 'full')));
      v_settle_note := left(btrim(coalesce(v_payload->>'note', '')), 120);
      v_breakdown := case when jsonb_typeof(v_payload->'breakdown') = 'array' then v_payload->'breakdown' else '[]'::jsonb end;
      if v_debt_cents not between 1 and 99999999999
         or v_actual_cents not between 1 and 99999999999 then
        raise exception '结清金额无效' using errcode = '22023';
      end if;
      if v_settle_mode not in ('full', 'partial') then
        raise exception '结清模式无效' using errcode = '22023';
      end if;
      if v_settle_mode = 'full' then
        v_rounding_cents := v_actual_cents - v_debt_cents;
        v_max_round := greatest(1000::bigint, v_debt_cents / 10);
        if abs(v_rounding_cents) > v_max_round then
          raise exception '抹零/凑整幅度过大' using errcode = '22023';
        end if;
      else
        if v_actual_cents >= v_debt_cents then
          raise exception '部分还款金额需小于应结总额' using errcode = '22023';
        end if;
        v_rounding_cents := 0;
      end if;
    end if;

    v_can_confirm := (v_actor = v_to_member) or exists (
      select 1 from public.shared_book_aa_profiles p
      where p.book_uid = v_book.book_uid and p.member_name = v_actor and p.merged_into = v_to_member
    );
    if not v_can_confirm then
      raise exception '仅收款人本人可确认收款并完成平账' using errcode = '42501';
    end if;

    -- 并发防重：若待确认期间 App 端已同步了未绑定的同向平账单，则直接归档绑定不重复插单
    if v_settle_row.id is not null then
      select s.key into v_existing_key
      from public.shared_book_items s
      where s.book_uid = v_book.book_uid
        and s.kind = 'bill'
        and not s.deleted
        and upper(coalesce(s.data->'record'->'aaMeta'->>'kind', '')) = 'SETTLEMENT'
        and ledger_private.clean_aa_member_name(s.data->'record'->'aaMeta'->>'payer') = v_from_member
        and ledger_private.clean_aa_member_name(s.data->'record'->'aaMeta'->>'settleTo') = v_to_member
        and s.updated_at >= v_settle_row.created_at - interval '2 seconds'
        and not exists (
          select 1 from public.shared_book_aa_settlements st
          where st.book_uid = v_book.book_uid and st.status = 'confirmed' and s.key = any(st.bill_keys)
        )
      order by s.revision desc
      limit 1;
    end if;

    if v_existing_key is not null then
      v_new_keys := array[v_existing_key];
    else
      if jsonb_array_length(v_breakdown) = 0 then
        v_breakdown := jsonb_build_array(jsonb_build_object(
          'fromMember', v_from_member,
          'toMember', v_to_member,
          'amountCents', case when v_settle_mode = 'full' then v_debt_cents else v_actual_cents end,
          'note', ''
        ));
      end if;

      if jsonb_array_length(v_breakdown) > 30 then
        raise exception '结清拆分子项过多' using errcode = '22023';
      end if;
      perform set_config('ledger.aa_internal_op', '1', true);
      v_leg_idx := 0;
      for v_leg in select value from jsonb_array_elements(v_breakdown) loop
        if jsonb_typeof(v_leg) is distinct from 'object'
           or jsonb_typeof(v_leg->'amountCents') is distinct from 'number'
           or (v_leg->>'amountCents') !~ '^[0-9]+$' then
          raise exception '结清拆分子项无效' using errcode = '22023';
        end if;
        v_leg_from := ledger_private.clean_aa_member_name(v_leg->>'fromMember');
        v_leg_to := ledger_private.clean_aa_member_name(v_leg->>'toMember');
        v_leg_cents := (v_leg->>'amountCents')::bigint;
        if v_leg_from is null or v_leg_to is null or v_leg_from = v_leg_to
           or v_leg_cents not between 1 and 99999999999 then
          raise exception '结清拆分子项无效' using errcode = '22023';
        end if;
        v_leg_note := btrim(coalesce(v_leg->>'note', ''));
        if v_leg_note = '' then
          if v_rounding_cents <> 0 then
            v_leg_note := '实收 ¥' || to_char((v_actual_cents::numeric / 100.0), 'FM999999990.00')
              || '，抹零差额 ¥' || to_char((abs(v_rounding_cents)::numeric / 100.0), 'FM999999990.00');
          elsif v_settle_mode = 'partial' then
            v_leg_note := '部分先转平账';
          elsif v_settle_note <> '' then
            v_leg_note := v_settle_note;
          else
            v_leg_note := 'AA 结清转账';
          end if;
        end if;

        v_leg_key := gen_random_uuid()::text;
        v_rev := v_rev + 1;
        v_leg_rec := jsonb_build_object(
          'uid', v_leg_key,
          'bookUid', v_book.book_uid,
          'source', 'MANUAL',
          'origin', '77记账 H5',
          'text', v_leg_from || ' 结清给 ' || v_leg_to || ' ' || to_char((v_leg_cents::numeric / 100.0), 'FM999999990.00'),
          'receivedAt', v_now_ms + v_leg_idx,
          'amount', v_leg_cents,
          'direction', 'EXPENSE',
          'merchant', 'AA平账：' || v_leg_from || ' → ' || v_leg_to,
          'category', '转账',
          'occurredAt', v_now_ms + v_leg_idx,
          'transactionId', null,
          'reliable', true,
          'timeExplicit', true,
          'state', 'POSTED',
          'reason', 'AA 结清',
          'note', left(v_leg_note, 120),
          'identities', '[]'::jsonb,
          'excludeFromBudget', true,
          'authorName', v_leg_from,
          'aaMeta', jsonb_build_object(
            'kind', 'SETTLEMENT',
            'payer', v_leg_from,
            'settleTo', v_leg_to
          )
        );
        perform ledger_private.validate_aa_meta(v_leg_rec->'aaMeta');
        perform public.ledger_validate_record(jsonb_build_object(
          'record', v_leg_rec,
          'history', '[]'::jsonb,
          'duplicateUid', null,
          'icon', null
        ));

        insert into public.shared_book_items(book_uid, kind, key, revision, deleted, author_user_id, author_name, data, updated_at)
        values (v_book.book_uid, 'bill', v_leg_key, v_rev, false, v_book.owner_id, v_actor, jsonb_build_object('record', v_leg_rec), statement_timestamp());

        v_new_keys := array_append(v_new_keys, v_leg_key);
        v_leg_idx := v_leg_idx + 1;
      end loop;
      perform set_config('ledger.aa_internal_op', '0', true);
    end if;

    if v_settle_row.id is not null then
      update public.shared_book_aa_settlements
      set status = 'confirmed',
          confirmed_by = v_actor,
          bill_keys = v_new_keys,
          updated_at = statement_timestamp()
      where id = v_settle_row.id;
    else
      insert into public.shared_book_aa_settlements(
        book_uid, from_member, to_member, debt_cents, actual_cents, rounding_cents,
        settle_mode, status, note, bill_keys, breakdown_json, created_by, confirmed_by
      )
      values (
        v_book.book_uid, v_from_member, v_to_member, v_debt_cents, v_actual_cents, v_rounding_cents,
        v_settle_mode, 'confirmed', v_settle_note, v_new_keys, v_breakdown, v_actor, v_actor
      )
      returning id into v_settle_id;
    end if;

    v_rev := v_rev + 1;
    update public.shared_books set revision = v_rev, updated_at = statement_timestamp() where book_uid = v_book.book_uid;

    insert into public.shared_book_aa_logs(book_uid, actor_name, action_type, summary, detail_json)
    values (
      v_book.book_uid,
      v_actor,
      'confirm_settlement',
      v_actor || ' 确认收到 ' || v_from_member || ' 的转账 ¥' || to_char((v_actual_cents::numeric / 100.0), 'FM999999990.00')
        || case when v_rounding_cents <> 0 then '（抹零差额 ¥' || to_char((abs(v_rounding_cents)::numeric / 100.0), 'FM999999990.00') || '，本笔已清）'
                when v_settle_mode = 'partial' then '（部分先转）'
                else '，已完成平账' end,
      jsonb_build_object('settlementId', coalesce(v_settle_row.id, v_settle_id), 'actualCents', v_actual_cents, 'roundingCents', v_rounding_cents)
    );

  elsif v_action = 'cancel_settlement' then
    if nullif(btrim(coalesce(v_payload->>'settlementId', '')), '') is not null then
      if btrim(v_payload->>'settlementId') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
        raise exception '结清记录标识无效' using errcode = '22023';
      end if;
      v_settle_id := btrim(v_payload->>'settlementId')::uuid;
      select * into v_settle_row
      from public.shared_book_aa_settlements s
      where s.id = v_settle_id and s.book_uid = v_book.book_uid
      for update;
      if not found then
        raise exception '结清记录不存在' using errcode = 'PT404';
      end if;
      if v_settle_row.status = 'cancelled' then
        return public.ledger_aa_guest_view(clean_code);
      end if;
      if v_actor <> v_settle_row.from_member and v_actor <> v_settle_row.to_member
         and not exists (
           select 1 from public.shared_book_aa_profiles p
           where p.book_uid = v_book.book_uid and p.member_name = v_actor and p.merged_into in (v_settle_row.from_member, v_settle_row.to_member)
         ) then
        raise exception '仅交易双方成员可撤回或取消该笔结清记录' using errcode = '42501';
      end if;

      if v_settle_row.status = 'confirmed' and coalesce(array_length(v_settle_row.bill_keys, 1), 0) > 0 then
        perform set_config('ledger.aa_internal_op', '1', true);
        v_rev := v_rev + 1;
        update public.shared_book_items
        set revision = v_rev,
            deleted = true,
            data = null,
            updated_at = statement_timestamp()
        where book_uid = v_book.book_uid
          and kind = 'bill'
          and key = any(v_settle_row.bill_keys)
          and not deleted;
        perform set_config('ledger.aa_internal_op', '0', true);
      end if;

      update public.shared_book_aa_settlements
      set status = 'cancelled',
          updated_at = statement_timestamp()
      where id = v_settle_row.id;

      v_rev := v_rev + 1;
      update public.shared_books set revision = v_rev, updated_at = statement_timestamp() where book_uid = v_book.book_uid;

      insert into public.shared_book_aa_logs(book_uid, actor_name, action_type, summary, detail_json)
      values (
        v_book.book_uid,
        v_actor,
        'cancel_settlement',
        v_actor || ' 撤回了 ' || v_settle_row.from_member || ' → ' || v_settle_row.to_member || ' 的'
          || case when v_settle_row.status = 'confirmed' then '已确认平账' else '待确认转出标记' end,
        jsonb_build_object('settlementId', v_settle_row.id)
      );
    elsif p_item_key is not null and length(p_item_key) between 1 and 80 then
      -- 兜底：若撤销的是早期 App 端直接产生的旧平账单（无 settlementId）
      select * into v_item
      from public.shared_book_items s
      where s.book_uid = v_book.book_uid and s.kind = 'bill' and s.key = p_item_key and not s.deleted
      for update;
      if not found then
        raise exception '平账记录不存在或已撤销' using errcode = 'PT404';
      end if;
      if upper(coalesce(v_item.data->'record'->'aaMeta'->>'kind', '')) <> 'SETTLEMENT' then
        raise exception '仅可撤销 AA 平账记录' using errcode = '22023';
      end if;

      perform set_config('ledger.aa_internal_op', '1', true);
      v_rev := v_rev + 1;
      update public.shared_book_items
      set revision = v_rev, deleted = true, data = null, updated_at = statement_timestamp()
      where book_uid = v_book.book_uid and kind = 'bill' and key = p_item_key;
      perform set_config('ledger.aa_internal_op', '0', true);

      update public.shared_book_aa_settlements
      set status = 'cancelled', updated_at = statement_timestamp()
      where book_uid = v_book.book_uid and p_item_key = any(bill_keys) and status = 'confirmed';

      update public.shared_books set revision = v_rev, updated_at = statement_timestamp() where book_uid = v_book.book_uid;

      insert into public.shared_book_aa_logs(book_uid, actor_name, action_type, summary, detail_json)
      values (
        v_book.book_uid,
        v_actor,
        'cancel_settlement',
        v_actor || ' 撤销了一笔历史平账记录',
        jsonb_build_object('billKey', p_item_key)
      );
    else
      raise exception '请指定要撤回的结清记录' using errcode = '22023';
    end if;
  end if;

  return public.ledger_aa_guest_view(clean_code);
end $$;

revoke all on function
  public.ledger_aa_guest_view(text),
  public.ledger_aa_guest_submit(text, text, text, text, jsonb, jsonb, bigint)
  from public;

grant execute on function
  public.ledger_aa_guest_view(text),
  public.ledger_aa_guest_submit(text, text, text, text, jsonb, jsonb, bigint)
  to anon, authenticated;

notify pgrst, 'reload schema';

commit;
