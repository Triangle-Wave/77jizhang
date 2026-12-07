begin;

-- 1. 邮箱验证码表（仅允许 service_role 通过安全函数访问，不向匿名/普通用户暴露）
create table if not exists public.email_verification_codes (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  purpose text not null check (purpose in ('register', 'reset_password')),
  code_hash text not null,
  attempts integer not null default 0 check (attempts >= 0),
  sent_at timestamptz not null default statement_timestamp(),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  request_ip text
);

create index if not exists email_verification_codes_lookup_idx
  on public.email_verification_codes (email, purpose, sent_at desc);

create index if not exists email_verification_codes_ip_idx
  on public.email_verification_codes (request_ip, sent_at desc)
  where request_ip is not null;

alter table public.email_verification_codes enable row level security;
revoke all on public.email_verification_codes from public, anon, authenticated;

-- 2. 邮箱格式归一化与校验辅助函数
create or replace function ledger_private.normalize_real_email(p_email text) returns text
language plpgsql immutable set search_path='' as $$
declare
  clean text := lower(btrim(coalesce(p_email, '')));
  local_part text;
  domain_part text;
begin
  if clean = '' or char_length(clean) > 254 or clean ~ '[\r\n\t\s]' then
    raise exception '请输入有效的邮箱地址' using errcode='22023';
  end if;
  if clean !~ '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$' then
    raise exception '请输入有效的邮箱地址' using errcode='22023';
  end if;
  local_part := split_part(clean, '@', 1);
  domain_part := split_part(clean, '@', 2);
  if char_length(local_part) not between 1 and 64 or local_part like '.%' or local_part like '%.' or position('..' in local_part) > 0 then
    raise exception '请输入有效的邮箱地址' using errcode='22023';
  end if;
  if domain_part = 'users.huiming.app' or domain_part like '%.users.huiming.app' then
    raise exception '请使用真实邮箱地址' using errcode='22023';
  end if;
  return clean;
end $$;

revoke all on function ledger_private.normalize_real_email(text) from public, anon, authenticated;

-- 3. 准备并签发邮箱验证码（含 60s 冷却、每小时频控、注册查重 / 找回查存在）
create or replace function public.ledger_auth_prepare_email_code(
  p_email text,
  p_purpose text,
  p_code_hash text,
  p_ip text default null
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  clean_email text;
  clean_ip text := nullif(left(btrim(coalesce(p_ip, '')), 64), '');
  now_ts timestamptz := statement_timestamp();
  cooldown_sec constant integer := 60;
  ttl_minutes constant integer := 15;
  last_sent timestamptz;
  wait_sec integer;
  email_hour_count integer;
  ip_hour_count integer;
  target_user auth.users;
  new_id uuid;
begin
  clean_email := ledger_private.normalize_real_email(p_email);
  if p_purpose not in ('register', 'reset_password') then
    return jsonb_build_object('ok', false, 'code', 'INVALID_PURPOSE', 'error', '验证码用途无效');
  end if;
  if p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'code', 'INVALID_HASH', 'error', '验证码参数无效');
  end if;

  -- 按邮箱+用途串行化，避免并发双击穿透冷却期
  perform pg_advisory_xact_lock(hashtext('email_code:' || p_purpose || ':' || clean_email));

  -- 清理超过 24 小时的历史记录
  delete from public.email_verification_codes
   where sent_at < now_ts - interval '24 hours';

  select * into target_user
    from auth.users
   where lower(email) = clean_email and deleted_at is null
   limit 1;

  if p_purpose = 'register' then
    if found then
      return jsonb_build_object('ok', false, 'code', 'EMAIL_EXISTS', 'error', '该邮箱已注册，请直接登录');
    end if;
  elsif p_purpose = 'reset_password' then
    if not found then
      return jsonb_build_object('ok', false, 'code', 'EMAIL_NOT_FOUND', 'error', '该邮箱尚未注册');
    end if;
    if target_user.banned_until is not null and target_user.banned_until > now_ts then
      return jsonb_build_object('ok', false, 'code', 'USER_DISABLED', 'error', '账号已停用，无法重设密码');
    end if;
  end if;

  select sent_at into last_sent
    from public.email_verification_codes
   where email = clean_email and purpose = p_purpose
   order by sent_at desc
   limit 1;

  if last_sent is not null and last_sent > now_ts - make_interval(secs => cooldown_sec) then
    wait_sec := greatest(1, ceil(extract(epoch from (last_sent + make_interval(secs => cooldown_sec) - now_ts)))::integer);
    return jsonb_build_object(
      'ok', false,
      'code', 'COOLDOWN',
      'retryAfter', wait_sec,
      'error', '发送过于频繁，请 ' || wait_sec || ' 秒后再试'
    );
  end if;

  select count(*) into email_hour_count
    from public.email_verification_codes
   where email = clean_email and sent_at >= now_ts - interval '1 hour';
  if email_hour_count >= 10 then
    return jsonb_build_object('ok', false, 'code', 'RATE_LIMITED', 'retryAfter', 300, 'error', '该邮箱请求验证码过于频繁，请稍后再试');
  end if;

  if clean_ip is not null then
    select count(*) into ip_hour_count
      from public.email_verification_codes
     where request_ip = clean_ip and sent_at >= now_ts - interval '1 hour';
    if ip_hour_count >= 25 then
      return jsonb_build_object('ok', false, 'code', 'RATE_LIMITED', 'retryAfter', 300, 'error', '当前网络请求验证码过于频繁，请稍后再试');
    end if;
  end if;

  -- 作废同一邮箱同用途的旧未消费验证码
  update public.email_verification_codes
     set consumed_at = now_ts
   where email = clean_email and purpose = p_purpose and consumed_at is null;

  insert into public.email_verification_codes(email, purpose, code_hash, attempts, sent_at, expires_at, request_ip)
  values (clean_email, p_purpose, p_code_hash, 0, now_ts, now_ts + make_interval(mins => ttl_minutes), clean_ip)
  returning id into new_id;

  return jsonb_build_object(
    'ok', true,
    'codeId', new_id,
    'email', clean_email,
    'countdown', cooldown_sec,
    'expiresMinutes', ttl_minutes
  );
end $$;

-- 4. 若 SMTP 发送失败则回滚刚写入的验证码记录，避免用户被无故锁在冷却期内
create or replace function public.ledger_auth_rollback_email_code(p_code_id uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if p_code_id is not null then
    delete from public.email_verification_codes
     where id = p_code_id and consumed_at is null;
  end if;
end $$;

-- 5. 校验并消费邮箱验证码（最多 5 次尝试，15 分钟有效）
create or replace function public.ledger_auth_verify_email_code(
  p_email text,
  p_purpose text,
  p_code_hash text
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  clean_email text;
  now_ts timestamptz := statement_timestamp();
  row_rec public.email_verification_codes;
  next_attempts integer;
begin
  clean_email := ledger_private.normalize_real_email(p_email);
  if p_purpose not in ('register', 'reset_password') then
    return jsonb_build_object('ok', false, 'code', 'INVALID_PURPOSE', 'error', '验证码用途无效');
  end if;
  if p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'code', 'INVALID_CODE', 'error', '验证码无效或已过期');
  end if;

  perform pg_advisory_xact_lock(hashtext('email_code:' || p_purpose || ':' || clean_email));

  if p_purpose = 'register' and exists(
    select 1 from auth.users where lower(email) = clean_email and deleted_at is null
  ) then
    return jsonb_build_object('ok', false, 'code', 'EMAIL_EXISTS', 'error', '该邮箱已注册，请直接登录');
  end if;

  select * into row_rec
    from public.email_verification_codes
   where email = clean_email
     and purpose = p_purpose
     and consumed_at is null
     and expires_at > now_ts
   order by sent_at desc
   limit 1
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'INVALID_CODE', 'error', '验证码无效或已过期，请重新获取');
  end if;

  if row_rec.attempts >= 5 then
    return jsonb_build_object('ok', false, 'code', 'MAX_ATTEMPTS', 'error', '验证码错误次数过多，请重新获取');
  end if;

  if row_rec.code_hash <> p_code_hash then
    next_attempts := row_rec.attempts + 1;
    update public.email_verification_codes
       set attempts = next_attempts,
           consumed_at = case when next_attempts >= 5 then now_ts else null end
     where id = row_rec.id;
    if next_attempts >= 5 then
      return jsonb_build_object('ok', false, 'code', 'MAX_ATTEMPTS', 'error', '验证码错误次数过多，请重新获取');
    end if;
    return jsonb_build_object('ok', false, 'code', 'INVALID_CODE', 'error', '验证码错误，请核对后重试');
  end if;

  update public.email_verification_codes
     set consumed_at = now_ts
   where id = row_rec.id;

  return jsonb_build_object('ok', true, 'email', clean_email);
end $$;

-- 6. 凭邮箱验证码原子重设密码并撤销旧会话
create or replace function public.ledger_auth_reset_password_by_email(
  p_email text,
  p_code_hash text,
  p_new_password text
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  clean_email text;
  now_ts timestamptz := statement_timestamp();
  target_user auth.users;
  verify_res jsonb;
begin
  clean_email := ledger_private.normalize_real_email(p_email);
  if p_new_password is null or char_length(p_new_password) not between 7 and 128 then
    return jsonb_build_object('ok', false, 'code', 'WEAK_PASSWORD', 'error', '新密码需为 7 至 128 位');
  end if;

  select * into target_user
    from auth.users
   where lower(email) = clean_email and deleted_at is null
   for no key update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'EMAIL_NOT_FOUND', 'error', '该邮箱尚未注册');
  end if;
  if target_user.banned_until is not null and target_user.banned_until > now_ts then
    return jsonb_build_object('ok', false, 'code', 'USER_DISABLED', 'error', '账号已停用，无法重设密码');
  end if;

  verify_res := public.ledger_auth_verify_email_code(clean_email, 'reset_password', p_code_hash);
  if not coalesce((verify_res->>'ok')::boolean, false) then
    return verify_res;
  end if;

  update auth.users
     set encrypted_password = extensions.crypt(p_new_password, extensions.gen_salt('bf', 10)),
         email_confirmed_at = coalesce(email_confirmed_at, now()),
         updated_at = now()
   where id = target_user.id;

  delete from auth.sessions where user_id = target_user.id;

  return jsonb_build_object('ok', true, 'email', clean_email);
end $$;

-- 7. 兼容现有离线恢复码重设密码：同时支持真实邮箱与历史用户名
create or replace function public.ledger_reset_password_with_recovery_code(
  p_username text,
  p_recovery_code text,
  p_new_password text
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  ident text := lower(btrim(coalesce(p_username, '')));
  target_email text;
  cleaned text;
  formatted text;
  target_user auth.users;
  rec_row public.user_recovery_codes;
  next_attempts integer;
  next_code text;
  now_ts timestamptz := statement_timestamp();
begin
  if position('@' in ident) > 0 then
    begin
      target_email := ledger_private.normalize_real_email(ident);
    exception when others then
      return jsonb_build_object('ok', false, 'error', '请输入有效的邮箱地址');
    end;
  elsif ident ~ '^[a-z0-9_]{3,32}$' then
    target_email := ident || '@users.huiming.app';
  else
    return jsonb_build_object('ok', false, 'error', '请输入有效的邮箱地址');
  end if;

  if p_new_password is null or char_length(p_new_password) not between 7 and 128 then
    return jsonb_build_object('ok', false, 'error', '新密码需为 7 至 128 位');
  end if;
  cleaned := regexp_replace(upper(btrim(coalesce(p_recovery_code, ''))), '[\s-]+', '', 'g');
  if cleaned !~ '^77REC[A-HJ-NP-Z2-9]{12}$' then
    return jsonb_build_object('ok', false, 'error', '恢复码格式无效，请核对后重试');
  end if;
  formatted := '77REC-' || substr(cleaned, 6, 4) || '-' || substr(cleaned, 10, 4) || '-' || substr(cleaned, 14, 4);

  select * into target_user
    from auth.users
    where lower(email) = target_email and deleted_at is null
    for no key update;
  if not found then
    return jsonb_build_object('ok', false, 'error', '账号或恢复码不正确');
  end if;
  if target_user.banned_until is not null and target_user.banned_until > now_ts then
    return jsonb_build_object('ok', false, 'error', '账号已停用，无法重设密码');
  end if;

  select * into rec_row
    from public.user_recovery_codes
    where user_id = target_user.id
    for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', '该账号尚未生成恢复码，请使用邮箱验证码重设');
  end if;
  if rec_row.locked_until is not null and rec_row.locked_until > now_ts then
    return jsonb_build_object('ok', false, 'error', '尝试次数过多，请 15 分钟后再试');
  end if;

  if extensions.crypt(formatted, rec_row.code_hash) is distinct from rec_row.code_hash then
    next_attempts := (case when rec_row.locked_until is not null and rec_row.locked_until <= now_ts then 0 else rec_row.failed_attempts end) + 1;
    update public.user_recovery_codes
      set failed_attempts = next_attempts,
          locked_until = case when next_attempts >= 5 then now_ts + interval '15 minutes' else null end
      where user_id = target_user.id;
    if next_attempts >= 5 then
      return jsonb_build_object('ok', false, 'error', '尝试次数过多，请 15 分钟后再试');
    end if;
    return jsonb_build_object('ok', false, 'error', '账号或恢复码不正确');
  end if;

  update auth.users
    set encrypted_password = extensions.crypt(p_new_password, extensions.gen_salt('bf', 10)),
        updated_at = now()
    where id = target_user.id;

  delete from auth.sessions where user_id = target_user.id;

  next_code := ledger_private.generate_recovery_code_plain();
  update public.user_recovery_codes
    set code_hash = extensions.crypt(next_code, extensions.gen_salt('bf', 10)),
        failed_attempts = 0,
        locked_until = null,
        updated_at = now_ts
    where user_id = target_user.id;

  return jsonb_build_object('ok', true, 'newRecoveryCode', next_code, 'updatedAt', now_ts);
end $$;

revoke all on function
  public.ledger_auth_prepare_email_code(text, text, text, text),
  public.ledger_auth_rollback_email_code(uuid),
  public.ledger_auth_verify_email_code(text, text, text),
  public.ledger_auth_reset_password_by_email(text, text, text)
from public, anon, authenticated;

grant execute on function
  public.ledger_auth_prepare_email_code(text, text, text, text),
  public.ledger_auth_rollback_email_code(uuid),
  public.ledger_auth_verify_email_code(text, text, text),
  public.ledger_auth_reset_password_by_email(text, text, text)
to service_role;

revoke all on function public.ledger_reset_password_with_recovery_code(text, text, text) from public;
grant execute on function public.ledger_reset_password_with_recovery_code(text, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
commit;
