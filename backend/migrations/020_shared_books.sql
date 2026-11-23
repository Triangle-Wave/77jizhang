begin;

-- ============================================================================
-- 1. 共享项目账本（5 人上限 + 邀请码加入 + 隐私隔离）
-- ============================================================================

create table if not exists public.shared_books (
  book_uid text primary key check (book_uid ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 24 and btrim(name) <> '日常账本'),
  icon text not null default 'travel' check (icon in ('daily','travel','home','work','study','baby','car','pet','wedding','gift')),
  total_budget_cents bigint check (total_budget_cents is null or total_budget_cents between 1 and 99999999999),
  invite_code text not null unique check (invite_code ~ '^77BOOK-[A-HJ-NP-Z2-9]{6}$'),
  revision bigint not null default 0,
  status text not null default 'active' check (status in ('active','closed')),
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp()
);

create table if not exists public.shared_book_members (
  book_uid text not null references public.shared_books(book_uid) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  username text not null,
  role text not null check (role in ('owner','member')),
  joined_at timestamptz not null default statement_timestamp(),
  removed_at timestamptz,
  primary key (book_uid, user_id)
);

create index if not exists shared_book_members_user_idx on public.shared_book_members(user_id, book_uid) where removed_at is null;

create table if not exists public.shared_book_items (
  book_uid text not null references public.shared_books(book_uid) on delete cascade,
  kind text not null check (kind in ('bill','budget')),
  key text not null check (length(key) between 1 and 80),
  revision bigint not null,
  deleted boolean not null default false,
  author_user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null,
  data jsonb,
  updated_at timestamptz not null default statement_timestamp(),
  primary key (book_uid, kind, key)
);

create index if not exists shared_book_items_rev_idx on public.shared_book_items(book_uid, revision);

create or replace function ledger_private.is_shared_book_member(p_book_uid text, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists(
    select 1
    from public.shared_books b
    join public.shared_book_members m on m.book_uid = b.book_uid
    where b.book_uid = p_book_uid
      and b.status = 'active'
      and m.user_id = p_user
      and m.removed_at is null
  );
$$;

revoke all on function ledger_private.is_shared_book_member(text, uuid) from public, anon, authenticated;

alter table public.shared_books enable row level security;
alter table public.shared_book_members enable row level security;
alter table public.shared_book_items enable row level security;

revoke all on public.shared_books, public.shared_book_members, public.shared_book_items from public, anon, authenticated;
grant select on public.shared_books, public.shared_book_members, public.shared_book_items to authenticated;

drop policy if exists shared_books_member_read on public.shared_books;
create policy shared_books_member_read on public.shared_books
  for select to authenticated
  using (ledger_private.is_shared_book_member(book_uid, (select auth.uid())) and (select public.ledger_user_enabled()));

drop policy if exists shared_book_members_member_read on public.shared_book_members;
create policy shared_book_members_member_read on public.shared_book_members
  for select to authenticated
  using (ledger_private.is_shared_book_member(book_uid, (select auth.uid())) and (select public.ledger_user_enabled()));

drop policy if exists shared_book_items_member_read on public.shared_book_items;
create policy shared_book_items_member_read on public.shared_book_items
  for select to authenticated
  using (ledger_private.is_shared_book_member(book_uid, (select auth.uid())) and (select public.ledger_user_enabled()));

create or replace function ledger_private.generate_book_invite_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  raw bytea;
  code6 text;
  idx int;
  candidate text;
begin
  loop
    raw := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    code6 := '';
    for idx in 0..5 loop
      code6 := code6 || substr(alphabet, (get_byte(raw, idx) % 32) + 1, 1);
    end loop;
    candidate := '77BOOK-' || code6;
    exit when not exists(select 1 from public.shared_books b where b.invite_code = candidate);
  end loop;
  return candidate;
end $$;

revoke all on function ledger_private.generate_book_invite_code() from public, anon, authenticated;

create or replace function ledger_private.shared_book_summary_json(p_book_uid text, p_viewer uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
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
        jsonb_build_object('username', m.username, 'role', m.role)
        order by case when m.role = 'owner' then 0 else 1 end, m.joined_at asc, m.user_id asc
      )
      from public.shared_book_members m
      where m.book_uid = b.book_uid and m.removed_at is null
    ), '[]'::jsonb)
  )
  from public.shared_books b
  where b.book_uid = p_book_uid;
$$;

revoke all on function ledger_private.shared_book_summary_json(text, uuid) from public, anon, authenticated;

-- ============================================================================
-- 2. 共享项目账本客户端 RPC（开通 / 轮换 / 加入 / 离开 / 协作增量同步）
-- ============================================================================

create or replace function public.ledger_shared_book_enable(
  p_book_uid text,
  p_name text,
  p_icon text default 'travel',
  p_total_budget_cents bigint default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid := auth.uid();
  v_uid text := lower(btrim(coalesce(p_book_uid, '')));
  v_name text := btrim(coalesce(p_name, ''));
  v_icon text := coalesce(nullif(btrim(p_icon), ''), 'travel');
  v_username text;
  v_book public.shared_books;
  v_rev bigint;
  seed_rec record;
  v_clean_record jsonb;
begin
  if not public.ledger_user_enabled() then
    raise exception '账号已停用或登录已失效' using errcode = '42501';
  end if;
  if not ledger_private.is_user_vip_active(u) then
    raise exception '开通 VIP 解锁共享项目账本' using errcode = '22023';
  end if;
  if v_uid !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception '项目账本标识无效' using errcode = '22023';
  end if;
  if length(v_name) not between 1 and 24 or v_name = '日常账本' then
    raise exception '账本名称需为 1 至 24 个字符，且不能与日常账本重名' using errcode = '22023';
  end if;
  if v_icon not in ('daily','travel','home','work','study','baby','car','pet','wedding','gift') then
    raise exception '账本图标无效' using errcode = '22023';
  end if;
  if p_total_budget_cents is not null and p_total_budget_cents not between 1 and 99999999999 then
    raise exception '项目总预算无效' using errcode = '22023';
  end if;

  select split_part(email, '@', 1) into v_username from auth.users where id = u and deleted_at is null;
  if coalesce(v_username, '') = '' then
    raise exception '用户信息无效' using errcode = '42501';
  end if;

  select * into v_book from public.shared_books where book_uid = v_uid for update;
  if found then
    if v_book.owner_id <> u then
      raise exception '只有账本创建者可管理共享设置' using errcode = '42501';
    end if;
    v_rev := v_book.revision + 1;
    update public.shared_books
    set name = v_name,
        icon = v_icon,
        total_budget_cents = p_total_budget_cents,
        status = 'active',
        revision = v_rev,
        updated_at = statement_timestamp()
    where book_uid = v_uid;
  else
    v_rev := 1;
    insert into public.shared_books(book_uid, owner_id, name, icon, total_budget_cents, invite_code, revision, status)
    values (v_uid, u, v_name, v_icon, p_total_budget_cents, ledger_private.generate_book_invite_code(), v_rev, 'active');
  end if;

  insert into public.shared_book_members(book_uid, user_id, username, role, removed_at)
  values (v_uid, u, v_username, 'owner', null)
  on conflict (book_uid, user_id) do update
    set username = excluded.username,
        role = 'owner',
        removed_at = null;

  -- 首次开启时，把所有者云端已有的该账本已入账账单与月预算迁入共享空间（剥离私人截图/历史）
  for seed_rec in
    select i.key, i.data
    from public.ledger_items i
    where i.user_id = u
      and i.kind = 'record'
      and not i.deleted
      and i.data->'record'->>'state' = 'POSTED'
      and i.data->'record'->>'bookUid' = v_uid
    order by i.key asc
  loop
    v_clean_record := (seed_rec.data->'record') || jsonb_build_object(
      'authorName', coalesce(nullif(seed_rec.data->'record'->>'authorName', ''), v_username)
    );
    if not exists(select 1 from public.shared_book_items s where s.book_uid = v_uid and s.kind = 'bill' and s.key = seed_rec.key) then
      v_rev := v_rev + 1;
      insert into public.shared_book_items(book_uid, kind, key, revision, deleted, author_user_id, author_name, data)
      values (v_uid, 'bill', seed_rec.key, v_rev, false, u, v_username, jsonb_build_object('record', v_clean_record));
    end if;
  end loop;

  for seed_rec in
    select i.key, i.data
    from public.ledger_items i
    where i.user_id = u
      and i.kind = 'monthly_budget'
      and not i.deleted
      and i.data->>'bookUid' = v_uid
    order by i.key asc
  loop
    if not exists(select 1 from public.shared_book_items s where s.book_uid = v_uid and s.kind = 'budget' and s.key = seed_rec.key) then
      v_rev := v_rev + 1;
      insert into public.shared_book_items(book_uid, kind, key, revision, deleted, author_user_id, author_name, data)
      values (v_uid, 'budget', seed_rec.key, v_rev, false, u, v_username, seed_rec.data);
    end if;
  end loop;

  update public.shared_books set revision = v_rev, updated_at = statement_timestamp() where book_uid = v_uid;
  return ledger_private.shared_book_summary_json(v_uid, u);
end $$;

create or replace function public.ledger_shared_book_rotate_invite(p_book_uid text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid := auth.uid();
  v_uid text := lower(btrim(coalesce(p_book_uid, '')));
  v_book public.shared_books;
begin
  if not public.ledger_user_enabled() then
    raise exception '账号已停用或登录已失效' using errcode = '42501';
  end if;
  select * into v_book from public.shared_books where book_uid = v_uid and status = 'active' for update;
  if not found then
    raise exception '共享账本不存在或已关闭' using errcode = 'PT404';
  end if;
  if v_book.owner_id <> u then
    raise exception '只有账本创建者可重置邀请码' using errcode = '42501';
  end if;
  update public.shared_books
  set invite_code = ledger_private.generate_book_invite_code(),
      revision = revision + 1,
      updated_at = statement_timestamp()
  where book_uid = v_uid;
  return ledger_private.shared_book_summary_json(v_uid, u);
end $$;

create or replace function public.ledger_shared_book_join(p_invite_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid := auth.uid();
  clean_code text := upper(regexp_replace(btrim(coalesce(p_invite_code, '')), '\s+', '', 'g'));
  v_book public.shared_books;
  v_username text;
  v_already_active boolean;
  v_active_count integer;
begin
  if not public.ledger_user_enabled() then
    raise exception '账号已停用或登录已失效' using errcode = '42501';
  end if;
  if clean_code !~ '^77BOOK-[A-HJ-NP-Z2-9]{6}$' then
    raise exception '邀请码格式无效（应为 77BOOK-XXXXXX）' using errcode = '22023';
  end if;

  select split_part(email, '@', 1) into v_username from auth.users where id = u and deleted_at is null;
  if coalesce(v_username, '') = '' then
    raise exception '用户信息无效' using errcode = '42501';
  end if;

  select * into v_book from public.shared_books where invite_code = clean_code and status = 'active' for update;
  if not found then
    raise exception '邀请码无效或共享已关闭' using errcode = '22023';
  end if;

  v_already_active := exists(
    select 1 from public.shared_book_members
    where book_uid = v_book.book_uid and user_id = u and removed_at is null
  );
  select count(*) into v_active_count from public.shared_book_members where book_uid = v_book.book_uid and removed_at is null;

  if not v_already_active and v_active_count >= 5 then
    raise exception '该共享账本成员已满（最多 5 人）' using errcode = '22023';
  end if;

  insert into public.shared_book_members(book_uid, user_id, username, role, joined_at, removed_at)
  values (
    v_book.book_uid,
    u,
    v_username,
    case when v_book.owner_id = u then 'owner' else 'member' end,
    statement_timestamp(),
    null
  )
  on conflict (book_uid, user_id) do update
    set username = excluded.username,
        removed_at = null,
        joined_at = case when public.shared_book_members.removed_at is not null then statement_timestamp() else public.shared_book_members.joined_at end;

  update public.shared_books
  set revision = revision + 1,
      updated_at = statement_timestamp()
  where book_uid = v_book.book_uid;

  return ledger_private.shared_book_summary_json(v_book.book_uid, u);
end $$;

create or replace function public.ledger_shared_book_leave(p_book_uid text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid := auth.uid();
  v_uid text := lower(btrim(coalesce(p_book_uid, '')));
  v_book public.shared_books;
begin
  if not public.ledger_user_enabled() then
    raise exception '账号已停用或登录已失效' using errcode = '42501';
  end if;
  select * into v_book from public.shared_books where book_uid = v_uid for update;
  if not found then
    return jsonb_build_object('left', true, 'bookUid', v_uid);
  end if;
  if v_book.owner_id = u then
    update public.shared_books
    set status = 'closed',
        revision = revision + 1,
        updated_at = statement_timestamp()
    where book_uid = v_uid;
    return jsonb_build_object('closed', true, 'bookUid', v_uid);
  else
    update public.shared_book_members
    set removed_at = statement_timestamp()
    where book_uid = v_uid and user_id = u and removed_at is null;
    update public.shared_books
    set revision = revision + 1,
        updated_at = statement_timestamp()
    where book_uid = v_uid;
    return jsonb_build_object('left', true, 'bookUid', v_uid);
  end if;
end $$;

create or replace function public.ledger_shared_books_sync(p_books jsonb default '[]'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid := auth.uid();
  v_username text;
  since_map jsonb := '{}'::jsonb;
  book_entry jsonb;
  b_uid text;
  v_since bigint;
  v_book public.shared_books;
  v_rev bigint;
  v_meta jsonb;
  v_next_name text;
  v_next_icon text;
  v_next_budget bigint;
  c jsonb;
  k text;
  item_key text;
  v_deleted boolean;
  d jsonb;
  existing_author text;
  v_author_name text;
  v_clean_record jsonb;
  books_out jsonb := '[]'::jsonb;
  b_row record;
  items_out jsonb;
begin
  if not public.ledger_user_enabled() then
    raise exception '账号已停用或登录已失效' using errcode = '42501';
  end if;
  if p_books is null then
    p_books := '[]'::jsonb;
  end if;
  if jsonb_typeof(p_books) is distinct from 'array' or pg_column_size(p_books) > 8388608 then
    raise exception '共享同步请求无效' using errcode = '22023';
  end if;

  select split_part(email, '@', 1) into v_username from auth.users where id = u and deleted_at is null;
  if coalesce(v_username, '') = '' then
    raise exception '用户信息无效' using errcode = '42501';
  end if;

  for book_entry in
    select value from jsonb_array_elements(p_books)
    order by coalesce(value->>'bookUid', '') asc
  loop
    if jsonb_typeof(book_entry) is distinct from 'object' then
      raise exception '共享账本参数无效' using errcode = '22023';
    end if;
    b_uid := lower(btrim(coalesce(book_entry->>'bookUid', '')));
    if b_uid !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception '共享账本标识无效' using errcode = '22023';
    end if;
    if book_entry ? 'sinceRevision' and jsonb_typeof(book_entry->'sinceRevision') = 'number'
      and (book_entry->>'sinceRevision') ~ '^[0-9]+$' then
      v_since := (book_entry->>'sinceRevision')::bigint;
    else
      v_since := 0;
    end if;
    since_map := since_map || jsonb_build_object(b_uid, v_since);

    select * into v_book from public.shared_books where book_uid = b_uid and status = 'active' for update;
    if not found or not ledger_private.is_shared_book_member(b_uid, u) then
      continue;
    end if;
    v_rev := v_book.revision;

    if book_entry ? 'bookMeta' and jsonb_typeof(book_entry->'bookMeta') = 'object' then
      v_meta := book_entry->'bookMeta';
      v_next_name := btrim(coalesce(v_meta->>'name', v_book.name));
      v_next_icon := coalesce(nullif(btrim(v_meta->>'icon'), ''), v_book.icon);
      if v_meta ? 'totalBudgetCents' then
        if v_meta->'totalBudgetCents' = 'null'::jsonb or v_meta->'totalBudgetCents' is null then
          v_next_budget := null;
        elsif jsonb_typeof(v_meta->'totalBudgetCents') = 'number' and (v_meta->>'totalBudgetCents') ~ '^[0-9]+$' then
          v_next_budget := (v_meta->>'totalBudgetCents')::bigint;
          if v_next_budget not between 1 and 99999999999 then
            raise exception '项目总预算无效' using errcode = '22023';
          end if;
        else
          raise exception '项目总预算格式无效' using errcode = '22023';
        end if;
      else
        v_next_budget := v_book.total_budget_cents;
      end if;
      if length(v_next_name) not between 1 and 24 or v_next_name = '日常账本' then
        raise exception '账本名称需为 1 至 24 个字符' using errcode = '22023';
      end if;
      if v_next_icon not in ('daily','travel','home','work','study','baby','car','pet','wedding','gift') then
        raise exception '账本图标无效' using errcode = '22023';
      end if;
      if v_next_name <> v_book.name or v_next_icon <> v_book.icon or v_next_budget is distinct from v_book.total_budget_cents then
        v_rev := v_rev + 1;
        update public.shared_books
        set name = v_next_name,
            icon = v_next_icon,
            total_budget_cents = v_next_budget,
            revision = v_rev,
            updated_at = statement_timestamp()
        where book_uid = b_uid;
      end if;
    end if;

    if book_entry ? 'changes' then
      if jsonb_typeof(book_entry->'changes') is distinct from 'array' or jsonb_array_length(book_entry->'changes') > 500 then
        raise exception '共享同步明细过多或无效' using errcode = '22023';
      end if;
      for c in select value from jsonb_array_elements(book_entry->'changes') loop
        k := c->>'kind';
        item_key := c->>'key';
        v_deleted := coalesce((c->>'deleted')::boolean, false);
        d := c->'data';
        if k is null or k not in ('bill','budget') or item_key is null or length(item_key) not between 1 and 80
          or jsonb_typeof(c->'deleted') is distinct from 'boolean' then
          raise exception '共享条目字段无效' using errcode = '22023';
        end if;

        if v_deleted then
          v_rev := v_rev + 1;
          insert into public.shared_book_items(book_uid, kind, key, revision, deleted, author_user_id, author_name, data, updated_at)
          values (b_uid, k, item_key, v_rev, true, u, v_username, null, statement_timestamp())
          on conflict (book_uid, kind, key) do update
            set revision = excluded.revision,
                deleted = true,
                data = null,
                updated_at = excluded.updated_at;
          continue;
        end if;

        if jsonb_typeof(d) is distinct from 'object' then
          raise exception '共享条目内容无效' using errcode = '22023';
        end if;

        if k = 'bill' then
          if jsonb_typeof(d->'record') is distinct from 'object' then
            raise exception '共享账单内容无效' using errcode = '22023';
          end if;
          select s.author_name into existing_author
          from public.shared_book_items s
          where s.book_uid = b_uid and s.kind = 'bill' and s.key = item_key and not s.deleted;
          v_author_name := coalesce(nullif(existing_author, ''), nullif(d->'record'->>'authorName', ''), v_username);
          v_clean_record := (d->'record') || jsonb_build_object(
            'bookUid', b_uid,
            'authorName', v_author_name
          );
          if v_clean_record->>'uid' <> item_key or v_clean_record->>'state' <> 'POSTED' then
            raise exception '仅可同步该共享账本内的已入账账单' using errcode = '22023';
          end if;
          perform public.ledger_validate_record(jsonb_build_object(
            'record', v_clean_record,
            'history', '[]'::jsonb,
            'duplicateUid', null,
            'icon', null
          ));
          v_rev := v_rev + 1;
          insert into public.shared_book_items(book_uid, kind, key, revision, deleted, author_user_id, author_name, data, updated_at)
          values (b_uid, 'bill', item_key, v_rev, false, u, v_author_name, jsonb_build_object('record', v_clean_record), statement_timestamp())
          on conflict (book_uid, kind, key) do update
            set revision = excluded.revision,
                deleted = false,
                author_name = excluded.author_name,
                data = excluded.data,
                updated_at = excluded.updated_at;
        else
          perform ledger_private.validate_monthly_budget(item_key, d);
          if d->>'bookUid' <> b_uid then
            raise exception '共享预算必须属于当前共享账本' using errcode = '22023';
          end if;
          v_rev := v_rev + 1;
          insert into public.shared_book_items(book_uid, kind, key, revision, deleted, author_user_id, author_name, data, updated_at)
          values (b_uid, 'budget', item_key, v_rev, false, u, v_username, d, statement_timestamp())
          on conflict (book_uid, kind, key) do update
            set revision = excluded.revision,
                deleted = false,
                author_name = excluded.author_name,
                data = excluded.data,
                updated_at = excluded.updated_at;
        end if;
      end loop;
    end if;

    if v_rev <> v_book.revision then
      update public.shared_books set revision = v_rev, updated_at = statement_timestamp() where book_uid = b_uid;
    end if;
  end loop;

  for b_row in
    select b.book_uid
    from public.shared_books b
    join public.shared_book_members m on m.book_uid = b.book_uid
    where b.status = 'active'
      and m.user_id = u
      and m.removed_at is null
    order by b.created_at asc, b.book_uid asc
  loop
    v_since := coalesce((since_map ->> b_row.book_uid)::bigint, 0);
    select coalesce(jsonb_agg(
      jsonb_build_object(
        'kind', s.kind,
        'key', s.key,
        'revision', s.revision,
        'deleted', s.deleted,
        'authorName', s.author_name,
        'data', s.data
      ) order by s.revision asc, s.kind asc, s.key asc
    ), '[]'::jsonb)
    into items_out
    from public.shared_book_items s
    where s.book_uid = b_row.book_uid
      and s.revision > v_since;

    books_out := books_out || jsonb_build_array(
      ledger_private.shared_book_summary_json(b_row.book_uid, u) || jsonb_build_object('items', items_out)
    );
  end loop;

  return jsonb_build_object('books', books_out);
end $$;

revoke all on function
  public.ledger_shared_book_enable(text, text, text, bigint),
  public.ledger_shared_book_rotate_invite(text),
  public.ledger_shared_book_join(text),
  public.ledger_shared_book_leave(text),
  public.ledger_shared_books_sync(jsonb)
  from public, anon;

grant execute on function
  public.ledger_shared_book_enable(text, text, text, bigint),
  public.ledger_shared_book_rotate_invite(text),
  public.ledger_shared_book_join(text),
  public.ledger_shared_book_leave(text),
  public.ledger_shared_books_sync(jsonb)
  to authenticated;

-- ============================================================================
-- 3. 管理端视图与概览同步新增共享协作统计
-- ============================================================================

create or replace function public.ledger_admin_assets(
  p_actor uuid,
  p_kind text,
  p_user uuid default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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
    'sharedBooksCount', (
      select count(*)
      from public.shared_books b
      join auth.users u on u.id = b.owner_id
      where u.deleted_at is null and b.status = 'active'
    ),
    'sharedBookMembersCount', (
      select count(*)
      from public.shared_book_members m
      join public.shared_books b on b.book_uid = m.book_uid
      join auth.users u on u.id = m.user_id
      where u.deleted_at is null and b.status = 'active' and m.removed_at is null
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
