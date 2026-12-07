begin;

-- ============================================================================
-- 1. 免登录 H5 同伴（按 77BOOK-XXXXXX 邀请码作用域访问与平账）
-- ============================================================================

create table if not exists public.shared_book_guests (
  book_uid text not null references public.shared_books(book_uid) on delete cascade,
  nickname text not null check (length(btrim(nickname)) between 1 and 20 and nickname !~ '[,"\\[:cntrl:]]'),
  joined_at timestamptz not null default statement_timestamp(),
  primary key (book_uid, nickname)
);

alter table public.shared_book_guests enable row level security;
revoke all on public.shared_book_guests from public, anon, authenticated;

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
    ), '[]'::jsonb)
  )
  from public.shared_books b
  where b.book_uid = p_book_uid;
$$;

revoke all on function ledger_private.shared_book_summary_json(text, uuid) from public, anon, authenticated;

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
      and bn.username !~ '[,"\\[:cntrl:]]'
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

  return jsonb_build_object(
    'bookUid', v_book.book_uid,
    'name', v_book.name,
    'icon', v_book.icon,
    'totalBudgetCents', v_book.total_budget_cents,
    'inviteCode', v_book.invite_code,
    'revision', v_book.revision,
    'members', v_members,
    'items', v_items
  );
end $$;

create or replace function public.ledger_aa_guest_submit(
  p_invite_code text,
  p_actor_name text,
  p_action text,
  p_item_key text default null,
  p_record jsonb default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_code text := upper(regexp_replace(btrim(coalesce(p_invite_code, '')), '\s+', '', 'g'));
  v_actor text := btrim(regexp_replace(btrim(coalesce(p_actor_name, '')), '^@+', ''));
  v_action text := lower(btrim(coalesce(p_action, '')));
  v_book public.shared_books;
  v_rev bigint;
  v_guest_count integer;
  v_guest_inserted boolean := false;
  v_item public.shared_book_items;
  v_author_name text;
  v_clean_record jsonb;
begin
  if clean_code !~ '^77BOOK-[A-HJ-NP-Z2-9]{6}$' then
    raise exception '邀请码格式无效（应为 77BOOK-XXXXXX）' using errcode = '22023';
  end if;
  if length(v_actor) not between 1 and 20 or v_actor ~ '[,"\\[:cntrl:]]' then
    raise exception '成员昵称需为 1 至 20 位有效字符' using errcode = '22023';
  end if;
  if v_action not in ('join', 'upsert_bill', 'delete_bill') then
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
    where s.book_uid = v_book.book_uid and s.kind = 'bill' and s.key = p_item_key and not s.deleted;

    v_author_name := coalesce(nullif(v_item.author_name, ''), nullif(btrim(p_record->>'authorName'), ''), v_actor);
    v_clean_record := p_record || jsonb_build_object(
      'bookUid', v_book.book_uid,
      'authorName', v_author_name
    );
    if v_clean_record->>'uid' <> p_item_key or v_clean_record->>'state' <> 'POSTED' then
      raise exception '仅可提交当前 AA 账本的已入账流水' using errcode = '22023';
    end if;

    perform public.ledger_validate_record(jsonb_build_object(
      'record', v_clean_record,
      'history', '[]'::jsonb,
      'duplicateUid', null,
      'icon', null
    ));

    v_rev := v_rev + 1;
    insert into public.shared_book_items(book_uid, kind, key, revision, deleted, author_user_id, author_name, data, updated_at)
    values (v_book.book_uid, 'bill', p_item_key, v_rev, false, v_book.owner_id, v_author_name, jsonb_build_object('record', v_clean_record), statement_timestamp())
    on conflict (book_uid, kind, key) do update
      set revision = excluded.revision,
          deleted = false,
          author_name = excluded.author_name,
          data = excluded.data,
          updated_at = excluded.updated_at;

    update public.shared_books
    set revision = v_rev, updated_at = statement_timestamp()
    where book_uid = v_book.book_uid;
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

    if coalesce(v_item.data->'record'->'aaMeta'->>'kind', '') <> 'SETTLEMENT'
       and v_item.author_name <> v_actor
       and coalesce(v_item.data->'record'->'aaMeta'->>'payer', '') <> v_actor then
      raise exception '仅记录人或垫付成员可删除该账单，已A记录所有人均可撤销' using errcode = '42501';
    end if;

    v_rev := v_rev + 1;
    update public.shared_book_items
    set revision = v_rev, deleted = true, data = null, updated_at = statement_timestamp()
    where book_uid = v_book.book_uid and kind = 'bill' and key = p_item_key;

    update public.shared_books
    set revision = v_rev, updated_at = statement_timestamp()
    where book_uid = v_book.book_uid;
  end if;

  return public.ledger_aa_guest_view(clean_code);
end $$;

revoke all on function
  public.ledger_aa_guest_view(text),
  public.ledger_aa_guest_submit(text, text, text, text, jsonb)
  from public;

grant execute on function
  public.ledger_aa_guest_view(text),
  public.ledger_aa_guest_submit(text, text, text, text, jsonb)
  to anon, authenticated;

notify pgrst, 'reload schema';

commit;
