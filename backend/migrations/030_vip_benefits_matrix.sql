begin;

-- ============================================================================
-- 1. 云端原图与附件（ledger-media）分层配额守卫
--    - 免费版：最多上传 50 张云端原图/商户图标，超额不删存量、账单文本照常同步
--    - VIP 会员（含 7 天体验期）：扩容至 5,000 张云端原图
--    - 会员到期后：已上传云端的所有历史原图 100% 允许读取、下载与本人清理，绝不挟持数据
-- ============================================================================

create or replace function ledger_private.user_media_count(p_user uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select count(*)::integer
    from storage.objects o
    where o.bucket_id = 'ledger-media'
      and (storage.foldername(o.name))[1] = p_user::text
  ), 0);
$$;

revoke all on function ledger_private.user_media_count(uuid) from public, anon, authenticated;

create or replace function ledger_private.can_upload_ledger_media(p_user uuid, p_object_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  quota_limit integer;
begin
  if p_user is null or p_object_name is null then
    return false;
  end if;

  if not exists (
    select 1
    from auth.users u
    where u.id = p_user
      and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= now())
  ) then
    return false;
  end if;

  if coalesce((storage.foldername(p_object_name))[1], '') <> p_user::text then
    return false;
  end if;

  -- Idempotent re-upload or metadata update on an existing object is always permitted.
  if exists (
    select 1
    from storage.objects o
    where o.bucket_id = 'ledger-media'
      and o.name = p_object_name
  ) then
    return true;
  end if;

  quota_limit := case
    when ledger_private.is_user_vip_active(p_user) then 5000
    else 50
  end;

  return ledger_private.user_media_count(p_user) < quota_limit;
end $$;

revoke all on function ledger_private.can_upload_ledger_media(uuid, text) from public, anon;
grant execute on function ledger_private.can_upload_ledger_media(uuid, text) to authenticated;

drop policy if exists own_ledger_media on storage.objects;
drop policy if exists own_ledger_media_select on storage.objects;
drop policy if exists own_ledger_media_insert on storage.objects;
drop policy if exists own_ledger_media_update on storage.objects;
drop policy if exists own_ledger_media_delete on storage.objects;

create policy own_ledger_media_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'ledger-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.ledger_user_enabled())
  );

create policy own_ledger_media_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'ledger-media'
    and ledger_private.can_upload_ledger_media((select auth.uid()), name)
  );

create policy own_ledger_media_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'ledger-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.ledger_user_enabled())
  )
  with check (
    bucket_id = 'ledger-media'
    and ledger_private.can_upload_ledger_media((select auth.uid()), name)
  );

create policy own_ledger_media_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'ledger-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.ledger_user_enabled())
  );

-- ============================================================================
-- 2. 权威 VIP 8 大权益矩阵目录与实时会员概览 RPC 升级
-- ============================================================================

create or replace function ledger_private.vip_benefit_matrix_catalog()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_array(
    jsonb_build_object(
      'code', 'multi_books',
      'title', '独立多账本',
      'freeValue', '日常+3个AA',
      'vipValue', '20 个专项本',
      'summary', '旅行、装修、副业独立核算，含项目预算与结项单'
    ),
    jsonb_build_object(
      'code', 'cross_book_overview',
      'title', '跨账本总览',
      'freeValue', '单账本统计',
      'vipValue', '全本穿透汇总',
      'summary', '一键合并个人与家庭全部账本收支、占比与排行'
    ),
    jsonb_build_object(
      'code', 'shared_books',
      'title', '多人共享账本',
      'freeValue', '免费受邀加入',
      'vipValue', '5 人云端共记',
      'summary', '生成口令或免安装链接，伴侣与旅伴免费加入共记'
    ),
    jsonb_build_object(
      'code', 'cloud_media_quota',
      'title', '云端原图存储',
      'freeValue', '50 张云端图',
      'vipValue', '5,000 张原图',
      'summary', '本机原图无限存；超额账单照常同步，开通自动补传'
    ),
    jsonb_build_object(
      'code', 'reimburse_pack',
      'title', '报销交差包',
      'freeValue', '记垫付传发票',
      'vipValue', 'ZIP+CSV 打包',
      'summary', '付款截图与电子发票按序配对命名，一键生成交差压缩包'
    ),
    jsonb_build_object(
      'code', 'poster_stationery',
      'title', '限定画报信笺',
      'freeValue', '标准小票日历',
      'vipValue', '典藏杂志画报',
      'summary', '专享月刊画报与年度节律封面，支持先预览后导出'
    ),
    jsonb_build_object(
      'code', 'widget_skins',
      'title', '微件软陶皮肤',
      'freeValue', '经典蜜桃微件',
      'vipValue', '3 款限定色系',
      'summary', '奶油蜜桃主界面免费；专享薄荷、香芋、流金微件'
    ),
    jsonb_build_object(
      'code', 'priority_support',
      'title', '铭牌优先工单',
      'freeValue', '标准社区反馈',
      'vipValue', '工单置顶响应',
      'summary', '点亮流金蜜桃会员铭牌，识别与同步工单优先处理'
    )
  );
$$;

revoke all on function ledger_private.vip_benefit_matrix_catalog() from public, anon, authenticated;

create or replace function public.ledger_vip_overview() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  v_uid uuid := auth.uid();
  member public.vip_memberships;
  ops_cfg public.app_ops_config;
  has_member boolean := false;
  trial_claimed boolean := false;
  trial_eligible boolean := false;
  account_status text := 'guest';
  media_used integer := 0;
  media_limit integer := 50;
  books_used integer := 0;
  shared_owned integer := 0;
begin
  if v_uid is not null then
    if not public.ledger_user_enabled() then
      raise exception '账号已停用或登录已失效' using errcode='42501';
    end if;
    select * into member from public.vip_memberships m where m.user_id = v_uid;
    has_member := found;
    account_status := ledger_private.vip_status(member);
    trial_claimed := exists(select 1 from public.vip_trials vt where vt.user_id = v_uid);
    trial_eligible := (not trial_claimed) and (not has_member);
    media_used := ledger_private.user_media_count(v_uid);
    media_limit := case when account_status = 'active' then 5000 else 50 end;
    select count(*)::int into books_used
      from public.ledger_items lb
      where lb.user_id = v_uid and lb.kind = 'ledger_book' and not lb.deleted;
    select count(*)::int into shared_owned
      from public.shared_books sb
      where sb.owner_id = v_uid and sb.status = 'active';
  end if;
  select * into ops_cfg from public.app_ops_config where id = 1;
  return jsonb_build_object(
    'userId', v_uid,
    'status', account_status,
    'trialEligible', trial_eligible,
    'trialClaimed', trial_claimed,
    'membership', ledger_private.vip_details(member),
    'channelGuide', ledger_private.vip_channel_details(ops_cfg),
    'entitlements', jsonb_build_object(
      'freeCloudMediaLimit', 50,
      'vipCloudMediaLimit', 5000,
      'cloudMediaUsed', media_used,
      'cloudMediaLimit', media_limit,
      'maxCustomBooks', 20,
      'freeLocalAaBooks', 3,
      'customBooksUsed', books_used,
      'sharedBooksOwned', shared_owned,
      'themeTwoFree', true
    ),
    'matrix', ledger_private.vip_benefit_matrix_catalog(),
    'plans', (
      select jsonb_agg(ledger_private.vip_plan_details(p) - 'version'
        order by array_position(array['monthly','yearly','lifetime'], p.code))
      from public.vip_plans p
    )
  );
end $$;

revoke all on function public.ledger_vip_overview() from public;
grant execute on function public.ledger_vip_overview() to anon, authenticated;

-- ============================================================================
-- 3. Vben 业务后台用户列表、同步抽屉与工作台汇总增加 VIP 权益与原图配额透视
-- ============================================================================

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
      (select count(*)::int from public.shared_books sb where sb.owner_id = u.id and sb.status = 'active') as shared_book_count,
      ledger_private.user_media_count(u.id) as cloud_media_count,
      case when ledger_private.vip_status(m) = 'active' then 5000 else 50 end as cloud_media_limit,
      ledger_private.vip_details(m) as vip
    from auth.users u
    left join public.vip_memberships m on m.user_id = u.id
    where u.deleted_at is null and split_part(u.email, '@', 1) ilike '%' || p_query || '%'
    order by u.created_at desc
  ) t), '[]'::jsonb);
end $$;

create or replace function public.ledger_admin_user_sync(p_actor uuid, p_user uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  perform ledger_private.require_admin(p_actor);
  select jsonb_build_object(
    'username', split_part(u.email, '@', 1),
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
    raise exception '账号不存在' using errcode='PT404';
  end if;
  return result;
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
    'cloudMediaObjectsTotal', (
      select count(*)::int
      from storage.objects o
      join auth.users u on u.id::text = (storage.foldername(o.name))[1]
      where o.bucket_id = 'ledger-media' and u.deleted_at is null
    ),
    'freeQuotaReachedUsersCount', (
      select count(*)::int
      from (
        select (storage.foldername(o.name))[1] as uid_txt, count(*) as cnt
        from storage.objects o
        where o.bucket_id = 'ledger-media'
        group by (storage.foldername(o.name))[1]
        having count(*) >= 50
      ) q
      join auth.users u on u.id::text = q.uid_txt and u.deleted_at is null
      left join public.vip_memberships m on m.user_id = u.id
      where ledger_private.vip_status(m) <> 'active'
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
  public.ledger_admin_users(uuid, text),
  public.ledger_admin_user_sync(uuid, uuid),
  public.ledger_admin_summary(uuid)
  from public, anon, authenticated;

grant execute on function
  public.ledger_admin_users(uuid, text),
  public.ledger_admin_user_sync(uuid, uuid),
  public.ledger_admin_summary(uuid)
  to service_role;

notify pgrst, 'reload schema';
commit;
