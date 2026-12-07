begin;

-- ============================================================================
-- 1. 公开运营静态资源桶（仅 service_role / 管理后台可写，App 与官网公开只读）
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'ops-public',
  'ops-public',
  true,
  2097152,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
set
  public = true,
  file_size_limit = 2097152,
  allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

-- ============================================================================
-- 2. app_ops_config 新增微信群二维码热更新字段（vip_channel_qr_url）
-- ============================================================================

alter table public.app_ops_config
  add column if not exists vip_channel_qr_url text not null default '';

alter table public.app_ops_config
  drop constraint if exists app_ops_config_vip_channel_qr_url_check,
  add constraint app_ops_config_vip_channel_qr_url_check
    check (
      vip_channel_qr_url = ''
      or (
        char_length(vip_channel_qr_url) <= 300
        and (
          vip_channel_qr_url ~ '^https://[^\s]+$'
          or vip_channel_qr_url ~ '^/storage/v1/object/public/ops-public/[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*\.(png|jpg|jpeg|webp)$'
        )
      )
    );

create or replace function ledger_private.vip_channel_details(cfg public.app_ops_config) returns jsonb
language sql immutable set search_path='' as $$
  select jsonb_build_object(
    'enabled', coalesce((cfg).vip_channel_enabled, false),
    'title', coalesce((cfg).vip_channel_title, '加入 77记账内测交流群'),
    'body', coalesce((cfg).vip_channel_body, ''),
    'copyLabel', coalesce((cfg).vip_channel_copy_label, ''),
    'copyValue', coalesce((cfg).vip_channel_copy_value, ''),
    'qrUrl', coalesce((cfg).vip_channel_qr_url, '')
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
    'vipChannelQrUrl', coalesce((cfg).vip_channel_qr_url, ''),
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

revoke all on function
  ledger_private.vip_channel_details(public.app_ops_config),
  ledger_private.ops_config_snapshot(public.app_ops_config)
  from public, anon, authenticated;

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
    'vipChannelEnabled','vipChannelTitle','vipChannelBody','vipChannelCopyLabel','vipChannelCopyValue','vipChannelQrUrl',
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
  next_vip_qr_url text;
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

  if p_patch ? 'vipChannelQrUrl' then
    if jsonb_typeof(p_patch->'vipChannelQrUrl') is distinct from 'string' then
      raise exception '群二维码图片地址格式无效' using errcode='22023';
    end if;
    next_vip_qr_url := btrim(p_patch->>'vipChannelQrUrl');
  else
    next_vip_qr_url := coalesce(current_cfg.vip_channel_qr_url, '');
  end if;
  if next_vip_qr_url <> '' and (
    char_length(next_vip_qr_url) > 300
    or (
      next_vip_qr_url !~ '^https://[^\s]+$'
      and next_vip_qr_url !~ '^/storage/v1/object/public/ops-public/[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*\.(png|jpg|jpeg|webp)$'
    )
  ) then
    raise exception '群二维码地址须为空、后台上传地址或 https:// 链接（不超过 300 字符）' using errcode='22023';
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
        vip_channel_qr_url = next_vip_qr_url,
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
-- 3. 切换默认内测微信群与微信号 gzs-47（清理旧占位微信号 huiming77_vip）
-- ============================================================================

update public.app_ops_config
set
  vip_channel_enabled = true,
  vip_channel_title = '加入 77记账内测交流群',
  vip_channel_body = E'1. 扫码加入「77记账」内测交流群，反馈使用建议、排查问题或获取内测 VIP 兑换码；\n2. 若群二维码过期（7 天有效）或满 200 人，请复制下方微信号添加开发者（备注：77记账）拉你进群；\n3. 获取 77VIP 兑换码后，返回本页点击「去填兑换码」即可秒级激活全部会员特权。',
  vip_channel_copy_label = '复制微信号',
  vip_channel_copy_value = 'gzs-47',
  version = version + 1,
  updated_at = statement_timestamp()
where id = 1;

notify pgrst, 'reload schema';
commit;
