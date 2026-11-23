begin;

-- ============================================================================
-- 1. 运营公告受众分层与版本区间精准投放（app_ops_config 增量扩展）
-- ============================================================================

alter table public.app_ops_config
  add column if not exists notice_audience text not null default 'all'
    check (notice_audience in ('all', 'non_vip_or_trial', 'expired_vip', 'active_vip')),
  add column if not exists notice_min_version_code integer
    check (notice_min_version_code is null or notice_min_version_code >= 1),
  add column if not exists notice_max_version_code integer
    check (notice_max_version_code is null or notice_max_version_code >= 1);

alter table public.app_ops_config
  drop constraint if exists app_ops_config_notice_version_range_check,
  add constraint app_ops_config_notice_version_range_check
    check (
      notice_min_version_code is null
      or notice_max_version_code is null
      or notice_min_version_code <= notice_max_version_code
    );

create or replace function ledger_private.ops_config_snapshot(cfg public.app_ops_config) returns jsonb
language sql immutable set search_path='' as $$
  select jsonb_build_object(
    'vipChannelEnabled', (cfg).vip_channel_enabled,
    'vipChannelTitle', (cfg).vip_channel_title,
    'vipChannelBody', (cfg).vip_channel_body,
    'vipChannelCopyLabel', (cfg).vip_channel_copy_label,
    'vipChannelCopyValue', (cfg).vip_channel_copy_value,
    'noticeEnabled', (cfg).notice_enabled,
    'noticeId', (cfg).notice_id,
    'noticeTitle', (cfg).notice_title,
    'noticeBody', (cfg).notice_body,
    'noticeAudience', coalesce((cfg).notice_audience, 'all'),
    'noticeMinVersionCode', (cfg).notice_min_version_code,
    'noticeMaxVersionCode', (cfg).notice_max_version_code,
    'latestVersionName', (cfg).latest_version_name,
    'latestVersionCode', (cfg).latest_version_code,
    'releaseNotes', (cfg).release_notes,
    'downloadUrl', (cfg).download_url
  );
$$;

revoke all on function ledger_private.ops_config_snapshot(public.app_ops_config) from public, anon, authenticated;

create or replace function public.ledger_app_ops_config() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  cfg public.app_ops_config;
begin
  select * into cfg from public.app_ops_config where id = 1;
  return jsonb_build_object(
    'vipChannel', ledger_private.vip_channel_details(cfg),
    'notice', jsonb_build_object(
      'enabled', coalesce(cfg.notice_enabled, false),
      'noticeId', coalesce(cfg.notice_id, ''),
      'title', coalesce(cfg.notice_title, ''),
      'body', coalesce(cfg.notice_body, ''),
      'audience', coalesce(cfg.notice_audience, 'all'),
      'minVersionCode', cfg.notice_min_version_code,
      'maxVersionCode', cfg.notice_max_version_code
    ),
    'release', jsonb_build_object(
      'latestVersionName', coalesce(cfg.latest_version_name, '1.0.0'),
      'latestVersionCode', coalesce(cfg.latest_version_code, 1),
      'releaseNotes', coalesce(cfg.release_notes, ''),
      'downloadUrl', coalesce(cfg.download_url, '')
    ),
    'updatedAt', cfg.updated_at
  );
end $$;

create or replace function public.ledger_admin_save_ops_config(
  p_actor uuid,
  p_version integer,
  p_patch jsonb
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  current_cfg public.app_ops_config;
  next_cfg public.app_ops_config;
  allowed_keys constant text[] := array[
    'vipChannelEnabled','vipChannelTitle','vipChannelBody','vipChannelCopyLabel','vipChannelCopyValue',
    'noticeEnabled','noticeId','noticeTitle','noticeBody',
    'noticeAudience','noticeMinVersionCode','noticeMaxVersionCode',
    'latestVersionName','latestVersionCode','releaseNotes','downloadUrl'
  ];
  k text;
  next_vip_enabled boolean;
  next_vip_title text;
  next_vip_body text;
  next_vip_copy_label text;
  next_vip_copy_value text;
  next_notice_enabled boolean;
  next_notice_id text;
  next_notice_title text;
  next_notice_body text;
  next_notice_audience text;
  next_notice_min_ver bigint;
  next_notice_max_ver bigint;
  next_version_name text;
  next_version_code bigint;
  next_release_notes text;
  next_download_url text;
begin
  perform ledger_private.require_admin(p_actor);
  if p_version is null or p_version < 1 then
    raise exception '配置版本无效' using errcode='22023';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) is distinct from 'object' then
    raise exception '配置参数无效' using errcode='22023';
  end if;
  for k in select jsonb_object_keys(p_patch) loop
    if not (k = any(allowed_keys)) then
      raise exception '包含不允许的配置字段：%', k using errcode='22023';
    end if;
  end loop;

  select * into current_cfg from public.app_ops_config where id = 1 for update;
  if not found then
    raise exception '运营配置未初始化' using errcode='PT404';
  end if;
  if current_cfg.version is distinct from p_version then
    if coalesce(current_setting('request.method', true), '') <> '' then
      raise exception '配置已被其他管理员更新，请刷新后重试' using errcode='PT409', detail='40001';
    else
      raise exception '配置已被其他管理员更新，请刷新后重试' using errcode='40001';
    end if;
  end if;

  if p_patch ? 'vipChannelEnabled' then
    if jsonb_typeof(p_patch->'vipChannelEnabled') is distinct from 'boolean' then
      raise exception '购卡指引开关格式无效' using errcode='22023';
    end if;
    next_vip_enabled := (p_patch->>'vipChannelEnabled')::boolean;
  else
    next_vip_enabled := current_cfg.vip_channel_enabled;
  end if;

  if p_patch ? 'vipChannelTitle' then
    if jsonb_typeof(p_patch->'vipChannelTitle') is distinct from 'string' then
      raise exception '指引标题格式无效' using errcode='22023';
    end if;
    next_vip_title := btrim(p_patch->>'vipChannelTitle');
  else
    next_vip_title := current_cfg.vip_channel_title;
  end if;
  if char_length(next_vip_title) not between 2 and 40 then
    raise exception '指引标题需为 2 至 40 个字符' using errcode='22023';
  end if;

  if p_patch ? 'vipChannelBody' then
    if jsonb_typeof(p_patch->'vipChannelBody') is distinct from 'string' then
      raise exception '指引说明格式无效' using errcode='22023';
    end if;
    next_vip_body := btrim(p_patch->>'vipChannelBody');
  else
    next_vip_body := current_cfg.vip_channel_body;
  end if;
  if char_length(next_vip_body) > 600 then
    raise exception '指引说明不能超过 600 个字符' using errcode='22023';
  end if;

  if p_patch ? 'vipChannelCopyLabel' then
    if jsonb_typeof(p_patch->'vipChannelCopyLabel') is distinct from 'string' then
      raise exception '复制按钮文案格式无效' using errcode='22023';
    end if;
    next_vip_copy_label := btrim(p_patch->>'vipChannelCopyLabel');
  else
    next_vip_copy_label := current_cfg.vip_channel_copy_label;
  end if;
  if char_length(next_vip_copy_label) > 32 then
    raise exception '复制按钮文案不能超过 32 个字符' using errcode='22023';
  end if;

  if p_patch ? 'vipChannelCopyValue' then
    if jsonb_typeof(p_patch->'vipChannelCopyValue') is distinct from 'string' then
      raise exception '复制内容格式无效' using errcode='22023';
    end if;
    next_vip_copy_value := btrim(p_patch->>'vipChannelCopyValue');
  else
    next_vip_copy_value := current_cfg.vip_channel_copy_value;
  end if;
  if char_length(next_vip_copy_value) > 200 then
    raise exception '复制内容不能超过 200 个字符' using errcode='22023';
  end if;

  if p_patch ? 'noticeEnabled' then
    if jsonb_typeof(p_patch->'noticeEnabled') is distinct from 'boolean' then
      raise exception '公告开关格式无效' using errcode='22023';
    end if;
    next_notice_enabled := (p_patch->>'noticeEnabled')::boolean;
  else
    next_notice_enabled := current_cfg.notice_enabled;
  end if;

  if p_patch ? 'noticeId' then
    if jsonb_typeof(p_patch->'noticeId') is distinct from 'string' then
      raise exception '公告标识格式无效' using errcode='22023';
    end if;
    next_notice_id := btrim(p_patch->>'noticeId');
  else
    next_notice_id := current_cfg.notice_id;
  end if;
  if char_length(next_notice_id) > 40 or (next_notice_id <> '' and next_notice_id !~ '^[A-Za-z0-9._-]+$') then
    raise exception '公告标识需为不超过 40 位的字母、数字、点、下划线或连字符' using errcode='22023';
  end if;

  if p_patch ? 'noticeTitle' then
    if jsonb_typeof(p_patch->'noticeTitle') is distinct from 'string' then
      raise exception '公告标题格式无效' using errcode='22023';
    end if;
    next_notice_title := btrim(p_patch->>'noticeTitle');
  else
    next_notice_title := current_cfg.notice_title;
  end if;
  if char_length(next_notice_title) > 60 then
    raise exception '公告标题不能超过 60 个字符' using errcode='22023';
  end if;

  if p_patch ? 'noticeBody' then
    if jsonb_typeof(p_patch->'noticeBody') is distinct from 'string' then
      raise exception '公告内容格式无效' using errcode='22023';
    end if;
    next_notice_body := btrim(p_patch->>'noticeBody');
  else
    next_notice_body := current_cfg.notice_body;
  end if;
  if char_length(next_notice_body) > 400 then
    raise exception '公告内容不能超过 400 个字符' using errcode='22023';
  end if;

  if next_notice_enabled and (next_notice_id = '' or next_notice_title = '') then
    raise exception '启用应用内公告时，请填写公告标识与公告标题' using errcode='22023';
  end if;

  if p_patch ? 'noticeAudience' then
    if jsonb_typeof(p_patch->'noticeAudience') is distinct from 'string' then
      raise exception '公告投放人群格式无效' using errcode='22023';
    end if;
    next_notice_audience := btrim(p_patch->>'noticeAudience');
  else
    next_notice_audience := coalesce(current_cfg.notice_audience, 'all');
  end if;
  if next_notice_audience not in ('all', 'non_vip_or_trial', 'expired_vip', 'active_vip') then
    raise exception '不支持的公告投放人群' using errcode='22023';
  end if;

  if p_patch ? 'noticeMinVersionCode' then
    if p_patch->'noticeMinVersionCode' is null or jsonb_typeof(p_patch->'noticeMinVersionCode') = 'null' then
      next_notice_min_ver := null;
    elsif jsonb_typeof(p_patch->'noticeMinVersionCode') = 'number' and (p_patch->>'noticeMinVersionCode') ~ '^[0-9]+$' then
      next_notice_min_ver := (p_patch->>'noticeMinVersionCode')::bigint;
      if next_notice_min_ver not between 1 and 2147483647 then
        raise exception '最低版本构建号超出有效范围' using errcode='22023';
      end if;
    else
      raise exception '最低版本构建号必须为空或正整数' using errcode='22023';
    end if;
  else
    next_notice_min_ver := current_cfg.notice_min_version_code;
  end if;

  if p_patch ? 'noticeMaxVersionCode' then
    if p_patch->'noticeMaxVersionCode' is null or jsonb_typeof(p_patch->'noticeMaxVersionCode') = 'null' then
      next_notice_max_ver := null;
    elsif jsonb_typeof(p_patch->'noticeMaxVersionCode') = 'number' and (p_patch->>'noticeMaxVersionCode') ~ '^[0-9]+$' then
      next_notice_max_ver := (p_patch->>'noticeMaxVersionCode')::bigint;
      if next_notice_max_ver not between 1 and 2147483647 then
        raise exception '最高版本构建号超出有效范围' using errcode='22023';
      end if;
    else
      raise exception '最高版本构建号必须为空或正整数' using errcode='22023';
    end if;
  else
    next_notice_max_ver := current_cfg.notice_max_version_code;
  end if;

  if next_notice_min_ver is not null and next_notice_max_ver is not null and next_notice_min_ver > next_notice_max_ver then
    raise exception '最低版本构建号不能大于最高版本构建号' using errcode='22023';
  end if;

  if p_patch ? 'latestVersionName' then
    if jsonb_typeof(p_patch->'latestVersionName') is distinct from 'string' then
      raise exception '最新版本号格式无效' using errcode='22023';
    end if;
    next_version_name := btrim(p_patch->>'latestVersionName');
  else
    next_version_name := current_cfg.latest_version_name;
  end if;
  if char_length(next_version_name) not between 1 and 32 then
    raise exception '最新版本号需为 1 至 32 个字符' using errcode='22023';
  end if;

  if p_patch ? 'latestVersionCode' then
    if jsonb_typeof(p_patch->'latestVersionCode') is distinct from 'number'
      or (p_patch->>'latestVersionCode') !~ '^[0-9]+$' then
      raise exception '版本构建号必须为正整数' using errcode='22023';
    end if;
    next_version_code := (p_patch->>'latestVersionCode')::bigint;
  else
    next_version_code := current_cfg.latest_version_code;
  end if;
  if next_version_code not between 1 and 2147483647 then
    raise exception '版本构建号超出有效范围' using errcode='22023';
  end if;

  if p_patch ? 'releaseNotes' then
    if jsonb_typeof(p_patch->'releaseNotes') is distinct from 'string' then
      raise exception '更新说明格式无效' using errcode='22023';
    end if;
    next_release_notes := btrim(p_patch->>'releaseNotes');
  else
    next_release_notes := current_cfg.release_notes;
  end if;
  if char_length(next_release_notes) > 1000 then
    raise exception '更新说明不能超过 1000 个字符' using errcode='22023';
  end if;

  if p_patch ? 'downloadUrl' then
    if jsonb_typeof(p_patch->'downloadUrl') is distinct from 'string' then
      raise exception '下载链接格式无效' using errcode='22023';
    end if;
    next_download_url := btrim(p_patch->>'downloadUrl');
  else
    next_download_url := current_cfg.download_url;
  end if;
  if next_download_url <> '' and (char_length(next_download_url) > 300 or next_download_url !~ '^https://[^\s]+$') then
    raise exception '下载链接必须为空或以 https:// 开头且不超过 300 个字符' using errcode='22023';
  end if;

  update public.app_ops_config
    set vip_channel_enabled = next_vip_enabled,
        vip_channel_title = next_vip_title,
        vip_channel_body = next_vip_body,
        vip_channel_copy_label = next_vip_copy_label,
        vip_channel_copy_value = next_vip_copy_value,
        notice_enabled = next_notice_enabled,
        notice_id = next_notice_id,
        notice_title = next_notice_title,
        notice_body = next_notice_body,
        notice_audience = next_notice_audience,
        notice_min_version_code = next_notice_min_ver::integer,
        notice_max_version_code = next_notice_max_ver::integer,
        latest_version_name = next_version_name,
        latest_version_code = next_version_code::integer,
        release_notes = next_release_notes,
        download_url = next_download_url,
        version = current_cfg.version + 1,
        updated_at = statement_timestamp()
    where id = 1
    returning * into next_cfg;

  insert into public.admin_audit_logs(
    actor_id, target_user_id, target_key, action, before_values, after_values, status, finished_at
  ) values (
    p_actor,
    null,
    'global',
    'ops.config_update',
    ledger_private.ops_config_snapshot(current_cfg),
    ledger_private.ops_config_snapshot(next_cfg),
    'succeeded',
    now()
  );

  return public.ledger_admin_get_ops_config(p_actor);
end $$;

-- ============================================================================
-- 2. 运营增长漏斗、日度趋势、周队列留存与版本分布 RPC（service_role）
-- ============================================================================

create or replace function public.ledger_admin_growth_overview(
  p_actor uuid,
  p_days integer default 30
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  now_ts timestamptz := statement_timestamp();
  today_cn date := (now_ts at time zone 'Asia/Shanghai')::date;
  safe_days integer := coalesce(p_days, 30);
  reg_users bigint := 0;
  synced_users bigint := 0;
  trial_claimed bigint := 0;
  trial_converted bigint := 0;
  paid_active_vip bigint := 0;
  referred_users bigint := 0;
  daily_json jsonb := '[]'::jsonb;
  cohorts_json jsonb := '[]'::jsonb;
  versions_json jsonb := '[]'::jsonb;
begin
  perform ledger_private.require_admin(p_actor);
  if safe_days not in (7, 14, 30, 90) then
    raise exception '统计周期须为 7 / 14 / 30 / 90 天' using errcode='22023';
  end if;

  with biz_users as (
    select u.id, u.created_at, u.last_sign_in_at
    from auth.users u
    where u.deleted_at is null
      and coalesce(u.raw_app_meta_data->>'ledger_admin', '') <> 'true'
  ), synced as (
    select distinct li.user_id
    from public.ledger_items li
    join biz_users bu on bu.id = li.user_id
    where not li.deleted
  ), redeemed_users as (
    select distinct c.redeemed_by as user_id
    from public.vip_redemption_codes c
    where c.status = 'redeemed' and c.redeemed_by is not null
  )
  select
    (select count(*) from biz_users),
    (select count(*) from synced),
    (select count(*) from public.vip_trials tr join biz_users bu on bu.id = tr.user_id),
    (
      select count(*)
      from public.vip_trials tr
      join biz_users bu on bu.id = tr.user_id
      left join public.vip_memberships m on m.user_id = tr.user_id
      where (m.user_id is not null and m.is_trial = false and m.revoked_at is null)
         or exists(select 1 from redeemed_users ru where ru.user_id = tr.user_id)
    ),
    (
      select count(*)
      from public.vip_memberships m
      join biz_users bu on bu.id = m.user_id
      where m.is_trial = false and ledger_private.vip_status(m) = 'active'
    ),
    (
      select count(*)
      from public.vip_referrals rf
      join biz_users bu on bu.id = rf.invitee_id
    )
  into reg_users, synced_users, trial_claimed, trial_converted, paid_active_vip, referred_users;

  with biz_users as (
    select u.id, (u.created_at at time zone 'Asia/Shanghai')::date as reg_day
    from auth.users u
    where u.deleted_at is null
      and coalesce(u.raw_app_meta_data->>'ledger_admin', '') <> 'true'
  ), synced as (
    select distinct li.user_id
    from public.ledger_items li
    where not li.deleted
  ), days_series as (
    select gs::date as day
    from generate_series(today_cn - (safe_days - 1), today_cn, interval '1 day') as gs
  ), daily_rows as (
    select
      to_char(ds.day, 'YYYY-MM-DD') as day,
      (select count(*)::integer from biz_users bu where bu.reg_day = ds.day) as "newUsers",
      (
        select count(*)::integer
        from biz_users bu
        join synced s on s.user_id = bu.id
        where bu.reg_day = ds.day
      ) as "activatedUsers",
      (
        select count(distinct lp.user_id)::integer
        from public.ledger_pushes lp
        join biz_users bu on bu.id = lp.user_id
        where (lp.created_at at time zone 'Asia/Shanghai')::date = ds.day
      ) as "pushActiveUsers",
      (
        select count(*)::integer
        from public.vip_trials tr
        join biz_users bu on bu.id = tr.user_id
        where (tr.claimed_at at time zone 'Asia/Shanghai')::date = ds.day
      ) as "trialClaims",
      (
        select count(*)::integer
        from public.vip_redemption_codes c
        where c.status = 'redeemed'
          and c.redeemed_at is not null
          and (c.redeemed_at at time zone 'Asia/Shanghai')::date = ds.day
      ) as "codesRedeemed",
      (
        select count(*)::integer
        from public.vip_referrals rf
        join biz_users bu on bu.id = rf.invitee_id
        where (rf.created_at at time zone 'Asia/Shanghai')::date = ds.day
      ) as "referralsCount"
    from days_series ds
    order by ds.day desc
  )
  select coalesce(jsonb_agg(to_jsonb(daily_rows)), '[]'::jsonb)
    into daily_json
  from daily_rows;

  with biz_users as (
    select
      u.id,
      u.created_at,
      u.last_sign_in_at,
      date_trunc('week', (u.created_at at time zone 'Asia/Shanghai'))::date as cohort_week
    from auth.users u
    where u.deleted_at is null
      and coalesce(u.raw_app_meta_data->>'ledger_admin', '') <> 'true'
  ), weeks as (
    select gs::date as cohort_week
    from generate_series(
      date_trunc('week', today_cn::timestamp)::date - interval '7 weeks',
      date_trunc('week', today_cn::timestamp)::date,
      interval '1 week'
    ) as gs
  ), user_flags as (
    select
      bu.id,
      bu.cohort_week,
      (now_ts - bu.created_at >= interval '1 day') as eligible_d1,
      (now_ts - bu.created_at >= interval '7 days') as eligible_d7,
      (now_ts - bu.created_at >= interval '30 days') as eligible_d30,
      exists(select 1 from public.ledger_items li where li.user_id = bu.id and not li.deleted) as has_synced,
      (
        (bu.last_sign_in_at is not null and bu.last_sign_in_at >= bu.created_at + interval '1 day')
        or exists(select 1 from public.ledger_pushes lp where lp.user_id = bu.id and lp.created_at >= bu.created_at + interval '1 day')
        or exists(select 1 from public.support_tickets st where st.user_id = bu.id and st.created_at >= bu.created_at + interval '1 day')
      ) as retained_d1,
      (
        (bu.last_sign_in_at is not null and bu.last_sign_in_at >= bu.created_at + interval '7 days')
        or exists(select 1 from public.ledger_pushes lp where lp.user_id = bu.id and lp.created_at >= bu.created_at + interval '7 days')
        or exists(select 1 from public.support_tickets st where st.user_id = bu.id and st.created_at >= bu.created_at + interval '7 days')
      ) as retained_d7,
      (
        (bu.last_sign_in_at is not null and bu.last_sign_in_at >= bu.created_at + interval '30 days')
        or exists(select 1 from public.ledger_pushes lp where lp.user_id = bu.id and lp.created_at >= bu.created_at + interval '30 days')
        or exists(select 1 from public.support_tickets st where st.user_id = bu.id and st.created_at >= bu.created_at + interval '30 days')
      ) as retained_d30,
      exists(
        select 1 from public.vip_memberships m
        where m.user_id = bu.id and m.is_trial = false and m.revoked_at is null
      ) as converted_vip
    from biz_users bu
  ), cohort_rows as (
    select
      to_char(w.cohort_week, 'YYYY-MM-DD') as "cohortWeek",
      count(uf.id)::integer as "cohortSize",
      count(uf.id) filter (where uf.has_synced)::integer as "syncedCount",
      (case when count(uf.id) filter (where uf.eligible_d1) > 0
        then (count(uf.id) filter (where uf.eligible_d1 and uf.retained_d1))::integer else null end) as "d1Retained",
      (case when count(uf.id) filter (where uf.eligible_d1) > 0
        then round(((count(uf.id) filter (where uf.eligible_d1 and uf.retained_d1)) * 100.0 / count(uf.id) filter (where uf.eligible_d1))::numeric, 1)
        else null end) as "d1RatePct",
      (case when count(uf.id) filter (where uf.eligible_d7) > 0
        then (count(uf.id) filter (where uf.eligible_d7 and uf.retained_d7))::integer else null end) as "d7Retained",
      (case when count(uf.id) filter (where uf.eligible_d7) > 0
        then round(((count(uf.id) filter (where uf.eligible_d7 and uf.retained_d7)) * 100.0 / count(uf.id) filter (where uf.eligible_d7))::numeric, 1)
        else null end) as "d7RatePct",
      (case when count(uf.id) filter (where uf.eligible_d30) > 0
        then (count(uf.id) filter (where uf.eligible_d30 and uf.retained_d30))::integer else null end) as "d30Retained",
      (case when count(uf.id) filter (where uf.eligible_d30) > 0
        then round(((count(uf.id) filter (where uf.eligible_d30 and uf.retained_d30)) * 100.0 / count(uf.id) filter (where uf.eligible_d30))::numeric, 1)
        else null end) as "d30RatePct",
      count(uf.id) filter (where uf.converted_vip)::integer as "vipConvertedCount",
      coalesce(round((count(uf.id) filter (where uf.converted_vip) * 100.0 / nullif(count(uf.id), 0))::numeric, 1), 0) as "vipConvertedPct"
    from weeks w
    left join user_flags uf on uf.cohort_week = w.cohort_week
    group by w.cohort_week
    order by w.cohort_week desc
  )
  select coalesce(jsonb_agg(to_jsonb(cohort_rows)), '[]'::jsonb)
    into cohorts_json
  from cohort_rows;

  with ver_rows as (
    select
      coalesce(nullif(btrim(t.diagnostics->>'appVersion'), ''), '未知版本') as version,
      count(distinct t.user_id)::integer as "userCount",
      count(*)::integer as "ticketCount",
      max(t.updated_at) as "lastSeenAt"
    from public.support_tickets t
    join auth.users u on u.id = t.user_id
    where u.deleted_at is null
      and t.diagnostics is not null
      and coalesce(btrim(t.diagnostics->>'appVersion'), '') <> ''
    group by coalesce(nullif(btrim(t.diagnostics->>'appVersion'), ''), '未知版本')
    order by count(distinct t.user_id) desc, max(t.updated_at) desc
  )
  select coalesce(jsonb_agg(to_jsonb(ver_rows)), '[]'::jsonb)
    into versions_json
  from ver_rows;

  return jsonb_build_object(
    'days', safe_days,
    'funnel', jsonb_build_object(
      'registeredUsers', reg_users,
      'syncedUsers', synced_users,
      'syncActivationRatePct', coalesce(round((synced_users * 100.0 / nullif(reg_users, 0))::numeric, 1), 0),
      'trialClaimedUsers', trial_claimed,
      'trialClaimRatePct', coalesce(round((trial_claimed * 100.0 / nullif(reg_users, 0))::numeric, 1), 0),
      'trialConvertedUsers', trial_converted,
      'trialConversionRatePct', coalesce(round((trial_converted * 100.0 / nullif(trial_claimed, 0))::numeric, 1), 0),
      'paidActiveVipUsers', paid_active_vip,
      'referredUsers', referred_users
    ),
    'dailyTrend', daily_json,
    'cohorts', cohorts_json,
    'versions', versions_json
  );
end $$;

revoke all on function
  public.ledger_admin_growth_overview(uuid, integer)
  from public, anon, authenticated;

grant execute on function
  public.ledger_admin_growth_overview(uuid, integer)
  to service_role;

notify pgrst, 'reload schema';
commit;
