begin;

-- ============================================================================
-- 1. 单行全局运营与版本发布配置表（不修改 vip_plans 固定 3 行枚举）
-- ============================================================================

create table public.app_ops_config (
  id integer primary key default 1 check (id = 1),
  vip_channel_enabled boolean not null default true,
  vip_channel_title text not null default '获取兑换码指引'
    check (char_length(btrim(vip_channel_title)) between 2 and 40),
  vip_channel_body text not null default ''
    check (char_length(vip_channel_body) <= 600),
  vip_channel_copy_label text not null default ''
    check (char_length(vip_channel_copy_label) <= 32),
  vip_channel_copy_value text not null default ''
    check (char_length(vip_channel_copy_value) <= 200),
  notice_enabled boolean not null default false,
  notice_id text not null default ''
    check (char_length(notice_id) <= 40),
  notice_title text not null default ''
    check (char_length(notice_title) <= 60),
  notice_body text not null default ''
    check (char_length(notice_body) <= 400),
  latest_version_name text not null default '1.0.0'
    check (char_length(btrim(latest_version_name)) between 1 and 32),
  latest_version_code integer not null default 1
    check (latest_version_code >= 1),
  release_notes text not null default ''
    check (char_length(release_notes) <= 1000),
  download_url text not null default ''
    check (download_url = '' or (char_length(download_url) <= 300 and download_url ~ '^https://[^\s]+$')),
  version integer not null default 1 check (version >= 1),
  updated_at timestamptz not null default statement_timestamp()
);

insert into public.app_ops_config(id) values (1);

alter table public.app_ops_config enable row level security;
revoke all on public.app_ops_config from public, anon, authenticated;

create or replace function ledger_private.vip_channel_details(cfg public.app_ops_config) returns jsonb
language sql immutable set search_path='' as $$
  select jsonb_build_object(
    'enabled', coalesce((cfg).vip_channel_enabled, false),
    'title', coalesce((cfg).vip_channel_title, '获取兑换码指引'),
    'body', coalesce((cfg).vip_channel_body, ''),
    'copyLabel', coalesce((cfg).vip_channel_copy_label, ''),
    'copyValue', coalesce((cfg).vip_channel_copy_value, '')
  );
$$;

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
    'latestVersionName', (cfg).latest_version_name,
    'latestVersionCode', (cfg).latest_version_code,
    'releaseNotes', (cfg).release_notes,
    'downloadUrl', (cfg).download_url
  );
$$;

revoke all on function
  ledger_private.vip_channel_details(public.app_ops_config),
  ledger_private.ops_config_snapshot(public.app_ops_config)
  from public, anon, authenticated;

-- ============================================================================
-- 2. 公开只读运营配置 RPC 与 VIP 概览联动增强（anon, authenticated）
-- ============================================================================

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
      'body', coalesce(cfg.notice_body, '')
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

create or replace function public.ledger_vip_overview() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  owner_id uuid := auth.uid();
  member public.vip_memberships;
  ops_cfg public.app_ops_config;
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
  select * into ops_cfg from public.app_ops_config where id = 1;
  return jsonb_build_object(
    'userId', owner_id,
    'status', account_status,
    'trialEligible', trial_eligible,
    'trialClaimed', trial_claimed,
    'membership', ledger_private.vip_details(member),
    'channelGuide', ledger_private.vip_channel_details(ops_cfg),
    'plans', (
      select jsonb_agg(ledger_private.vip_plan_details(p) - 'version'
        order by array_position(array['monthly','yearly','lifetime'], p.code))
      from public.vip_plans p
    )
  );
end $$;

-- ============================================================================
-- 3. 管理端审计约束与运营配置读写 RPC（service_role）
-- ============================================================================

alter table public.admin_audit_logs
  drop constraint admin_audit_logs_action_check,
  drop constraint admin_audit_logs_check,
  add constraint admin_audit_logs_action_check check (action in (
    'record.update','user.enable','user.disable','user.password_reset',
    'vip.grant','vip.adjust','vip.revoke','vip.plan_price',
    'vip.code_create','vip.code_void',
    'ticket.reply','ticket.close',
    'ops.config_update'
  )),
  add constraint admin_audit_logs_check check (
    case
      when action in ('vip.plan_price','vip.code_create') then
        target_user_id is null and target_key is not null and target_key in ('monthly','yearly','lifetime')
      when action = 'vip.code_void' then
        target_user_id is null and target_key is not null
      when action in ('ticket.reply','ticket.close') then
        target_user_id is not null and target_key is not null
      when action = 'ops.config_update' then
        target_user_id is null and target_key = 'global'
      else target_user_id is not null
    end
  );

create or replace function public.ledger_admin_get_ops_config(p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  cfg public.app_ops_config;
begin
  perform ledger_private.require_admin(p_actor);
  select * into cfg from public.app_ops_config where id = 1;
  if not found then
    raise exception '运营配置未初始化' using errcode='PT404';
  end if;
  return ledger_private.ops_config_snapshot(cfg) || jsonb_build_object(
    'version', cfg.version,
    'updatedAt', cfg.updated_at,
    'updated_at', cfg.updated_at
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
-- 4. 函数权限授予与 PostgREST schema 重载
-- ============================================================================

revoke all on function
  public.ledger_app_ops_config(),
  public.ledger_vip_overview()
  from public;

grant execute on function
  public.ledger_app_ops_config(),
  public.ledger_vip_overview()
  to anon, authenticated;

revoke all on function
  public.ledger_admin_get_ops_config(uuid),
  public.ledger_admin_save_ops_config(uuid, integer, jsonb)
  from public, anon, authenticated;

grant execute on function
  public.ledger_admin_get_ops_config(uuid),
  public.ledger_admin_save_ops_config(uuid, integer, jsonb)
  to service_role;

notify pgrst, 'reload schema';
commit;
