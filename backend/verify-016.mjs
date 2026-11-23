import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { handleAdminApi } from './admin-api.mjs';

const backendDir = path.dirname(fileURLToPath(import.meta.url));

const env = Object.fromEntries(
  readFileSync(new URL('.env', import.meta.url), 'utf8')
    .split(/\r?\n/)
    .filter((line) => /^[A-Z_]+=/.test(line))
    .map((line) => {
      const n = line.indexOf('=');
      return [line.slice(0, n), line.slice(n + 1)];
    }),
);
const account = JSON.parse(
  readFileSync(new URL('acceptance.private.json', import.meta.url), 'utf8'),
);

async function sb(path, body, token, method = 'POST') {
  const response = await fetch(env.SUPABASE_PUBLIC_URL + path, {
    signal: AbortSignal.timeout(30000),
    method,
    headers: {
      apikey: env.ANON_KEY,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: response.status, data };
}

const serviceRpc = (name, body) =>
  sb(`/rest/v1/rpc/${name}`, body, env.SERVICE_ROLE_KEY, 'POST');

async function createTempUser(prefix) {
  const username = `${prefix}_${randomBytes(4).toString('hex')}`;
  const email = `${username}@users.huiming.app`;
  const password = `Hm016_${randomBytes(8).toString('hex')}!`;
  const res = await sb('/auth/v1/signup', { email, password }, undefined, 'POST');
  assert.equal(res.status, 200, JSON.stringify(res.data));
  return {
    id: res.data.user.id,
    username,
    token: res.data.access_token,
  };
}

async function deleteTempUser(userId) {
  await sb(`/auth/v1/admin/users/${userId}`, undefined, env.SERVICE_ROLE_KEY, 'DELETE');
}

// 1. Admin login & 3-tier vip_plans redline check
const adminSign = await sb(
  '/auth/v1/token?grant_type=password',
  { email: account.email, password: account.password },
  undefined,
  'POST',
);
assert.equal(adminSign.status, 200, JSON.stringify(adminSign.data));
const adminId = adminSign.data.user.id;

const tempUser = await createTempUser('v016_reader');
try {
  // 2. Direct table access & admin RPC access denied to anon & non-admin authenticated users
  const anonDirect = await sb('/rest/v1/app_ops_config?select=*', undefined, undefined, 'GET');
  assert(anonDirect.status >= 400, 'anon must not read public.app_ops_config table directly');

  const userDirect = await sb('/rest/v1/app_ops_config?select=*', undefined, tempUser.token, 'GET');
  assert(userDirect.status >= 400, 'authenticated must not read public.app_ops_config table directly');

  const userAdminRpc = await sb(
    '/rest/v1/rpc/ledger_admin_get_ops_config',
    { p_actor: tempUser.id },
    tempUser.token,
  );
  assert(userAdminRpc.status >= 400, 'non-service_role must not execute ledger_admin_get_ops_config');

  const nonAdminActor = await serviceRpc('ledger_admin_get_ops_config', { p_actor: tempUser.id });
  assert.equal(nonAdminActor.status, 403, JSON.stringify(nonAdminActor.data));

  // 3. Initial / current admin ops config & public anon/authenticated reads
  const initialAdminCfg = await serviceRpc('ledger_admin_get_ops_config', { p_actor: adminId });
  assert.equal(initialAdminCfg.status, 200, JSON.stringify(initialAdminCfg.data));
  const startVersion = initialAdminCfg.data.version;
  assert(Number.isInteger(startVersion) && startVersion >= 1);
  assert(typeof initialAdminCfg.data.updated_at === 'string');

  if (startVersion === 1) {
    assert.equal(initialAdminCfg.data.vipChannelEnabled, true);
    assert.equal(initialAdminCfg.data.vipChannelTitle, '获取兑换码指引');
    assert.equal(initialAdminCfg.data.vipChannelBody, '');
    assert.equal(initialAdminCfg.data.noticeEnabled, false);
    assert.equal(initialAdminCfg.data.latestVersionName, '1.0.0');
    assert.equal(initialAdminCfg.data.latestVersionCode, 1);
    assert.equal(initialAdminCfg.data.downloadUrl, '');
  }

  const anonOps = await sb('/rest/v1/rpc/ledger_app_ops_config', {}, undefined, 'POST');
  assert.equal(anonOps.status, 200, JSON.stringify(anonOps.data));
  assert.equal(typeof anonOps.data.vipChannel?.enabled, 'boolean');
  assert.equal(typeof anonOps.data.notice?.enabled, 'boolean');
  assert.equal(typeof anonOps.data.release?.latestVersionCode, 'number');

  const authOps = await sb('/rest/v1/rpc/ledger_app_ops_config', {}, tempUser.token, 'POST');
  assert.equal(authOps.status, 200, JSON.stringify(authOps.data));
  assert.deepEqual(authOps.data, anonOps.data);
  console.log('PASS: app_ops_config RLS isolation and ledger_app_ops_config anon/authenticated reads');

  // 4. RPC validation guards (https:// URL check, blank noticeId when noticeEnabled, optimistic lock 40001)
  const badHttpUrl = await serviceRpc('ledger_admin_save_ops_config', {
    p_actor: adminId,
    p_version: startVersion,
    p_patch: { downloadUrl: 'http://insecure.example.com/app.apk' },
  });
  assert.equal(badHttpUrl.status, 400, JSON.stringify(badHttpUrl.data));
  assert.equal(badHttpUrl.data.code, '22023');

  const badJsUrl = await serviceRpc('ledger_admin_save_ops_config', {
    p_actor: adminId,
    p_version: startVersion,
    p_patch: { downloadUrl: 'javascript:alert(1)' },
  });
  assert.equal(badJsUrl.status, 400, JSON.stringify(badJsUrl.data));

  const blankNoticeEnable = await serviceRpc('ledger_admin_save_ops_config', {
    p_actor: adminId,
    p_version: startVersion,
    p_patch: { noticeEnabled: true, noticeId: '', noticeTitle: '测试公告' },
  });
  assert.equal(blankNoticeEnable.status, 400, JSON.stringify(blankNoticeEnable.data));

  // Save valid patch via RPC -> version increments by 1
  const rpcSaved = await serviceRpc('ledger_admin_save_ops_config', {
    p_actor: adminId,
    p_version: startVersion,
    p_patch: {
      vipChannelEnabled: true,
      vipChannelTitle: '如何获取 VIP 兑换码',
      vipChannelBody: '可通过官方授权发卡页自助选购月度、年度或终身兑换码，付款后立即展示兑换码，回到本页输入即可激活。',
      vipChannelCopyLabel: '复制官方微信号',
      vipChannelCopyValue: 'huiming_ledger_vip',
      noticeEnabled: false,
      noticeId: '',
      noticeTitle: '',
      noticeBody: '',
      latestVersionName: '0.5.85-v6',
      latestVersionCode: 91,
      releaseNotes: '',
      downloadUrl: '',
    },
  });
  assert.equal(rpcSaved.status, 200, JSON.stringify(rpcSaved.data));
  assert.equal(rpcSaved.data.version, startVersion + 1);

  // Stale version over PostgREST must immediately return 409 Conflict (detail 40001) without hanging
  const staleSave = await serviceRpc('ledger_admin_save_ops_config', {
    p_actor: adminId,
    p_version: startVersion,
    p_patch: { vipChannelTitle: '过期版本更新' },
  });
  assert.equal(staleSave.status, 409, JSON.stringify(staleSave.data));
  assert(staleSave.data.code === 'PT409' || staleSave.data.code === '40001');
  assert.equal(staleSave.data.details, '40001');
  assert.match(staleSave.data.message, /配置已被其他管理员更新/);

  // Direct PostgreSQL call must raise exact SQLSTATE 40001
  const directSqlCheck = spawnSync(
    'docker',
    ['compose', 'exec', '-T', 'db', 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-At'],
    {
      cwd: backendDir,
      encoding: 'utf8',
      input: `
        do $$
        begin
          perform public.ledger_admin_save_ops_config('${adminId}'::uuid, ${startVersion}, '{"vipChannelTitle":"SQL冲突"}'::jsonb);
          raise exception 'expected_40001_not_raised';
        exception when sqlstate '40001' then
          raise notice 'SQLSTATE_40001_VERIFIED';
        end $$;
      `,
    },
  );
  assert.equal(directSqlCheck.status, 0, directSqlCheck.stderr);
  assert.match(directSqlCheck.stderr, /SQLSTATE_40001_VERIFIED/);
  console.log('PASS: RPC https:// validation, notice validation, and 40001 / HTTP 409 optimistic lock conflict guard');

  // 5. Verify ledger_vip_overview().channelGuide linkage & fixed 3-tier vip_plans redline
  const guestVipOverview = await sb('/rest/v1/rpc/ledger_vip_overview', {}, undefined, 'POST');
  assert.equal(guestVipOverview.status, 200, JSON.stringify(guestVipOverview.data));
  assert.deepEqual(
    guestVipOverview.data.plans.map((p) => p.code),
    ['monthly', 'yearly', 'lifetime'],
    'vip_plans must remain fixed 3 paid plans',
  );
  assert.deepEqual(guestVipOverview.data.channelGuide, {
    enabled: true,
    title: '如何获取 VIP 兑换码',
    body: '可通过官方授权发卡页自助选购月度、年度或终身兑换码，付款后立即展示兑换码，回到本页输入即可激活。',
    copyLabel: '复制官方微信号',
    copyValue: 'huiming_ledger_vip',
  });

  const userVipOverview = await sb('/rest/v1/rpc/ledger_vip_overview', {}, tempUser.token, 'POST');
  assert.equal(userVipOverview.status, 200);
  assert.deepEqual(userVipOverview.data.channelGuide, guestVipOverview.data.channelGuide);
  console.log('PASS: ledger_vip_overview().channelGuide linkage for guest and authenticated users');

  // 6. Verify HTTP /api/admin/ops-config (GET, CSRF guard, optimistic lock 409, PATCH save) & retain realistic 016 samples
  const httpServer = createServer((req, res) => {
    handleAdminApi(req, res).then((handled) => {
      if (!handled) {
        res.writeHead(404);
        res.end();
      }
    });
  });
  await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  try {
    const port = httpServer.address().port;
    const base = `http://127.0.0.1:${port}`;
    const originHeader = new URL(env.SUPABASE_PUBLIC_URL).origin;

    const loginRes = await fetch(`${base}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: originHeader },
      body: JSON.stringify({
        username: account.email.split('@')[0],
        password: account.password,
      }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = loginRes.headers.get('set-cookie').split(';')[0];
    const loginJson = await loginRes.json();
    const csrf = loginJson.data.csrfToken;

    const getRes = await fetch(`${base}/api/admin/ops-config`, {
      headers: { Cookie: cookie },
    });
    assert.equal(getRes.status, 200);
    const getBody = await getRes.json();
    assert.equal(getBody.code, 0);
    assert.equal(getBody.data.version, startVersion + 1);

    // Missing CSRF token must be rejected with 403
    const noCsrfRes = await fetch(`${base}/api/admin/ops-config`, {
      method: 'PATCH',
      headers: {
        Cookie: cookie,
        Origin: originHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        version: getBody.data.version,
        patch: { vipChannelTitle: '缺少CSRF应拒绝' },
      }),
    });
    assert.equal(noCsrfRes.status, 403);

    // Invalid non-https downloadUrl must be rejected with 400
    const badUrlHttp = await fetch(`${base}/api/admin/ops-config`, {
      method: 'PATCH',
      headers: {
        Cookie: cookie,
        Origin: originHeader,
        'X-CSRF-Token': csrf,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        version: getBody.data.version,
        patch: { downloadUrl: 'ftp://files.huiming.app/app.apk' },
      }),
    });
    assert.equal(badUrlHttp.status, 400);

    // Stale version over HTTP must return 409 Conflict
    const conflictHttp = await fetch(`${base}/api/admin/ops-config`, {
      method: 'PATCH',
      headers: {
        Cookie: cookie,
        Origin: originHeader,
        'X-CSRF-Token': csrf,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        version: startVersion,
        patch: { vipChannelTitle: '并发冲突测试' },
      }),
    });
    assert.equal(conflictHttp.status, 409);

    // Valid HTTP PATCH saving realistic, displayable 016 sample configuration in local DB
    const samplePatch = {
      vipChannelEnabled: true,
      vipChannelTitle: '如何获取 77记账 VIP 兑换码',
      vipChannelBody:
        '1. 访问官方发卡小店或添加专属客服微信选购月度 / 年度 / 终身卡；\n2. 获取 77VIP 开头的 16 位兑换码后，点击本页「使用兑换码开通」即可秒级激活全部多账本与主题二权益。',
      vipChannelCopyLabel: '复制客服微信号',
      vipChannelCopyValue: 'huiming77_vip',
      noticeEnabled: true,
      noticeId: 'ops_2026_11_v016',
      noticeTitle: '多账本批量归类与 2×2 速记小组件已上线',
      noticeBody:
        '现已支持在账单页多选账单批量移入指定账本、按单账本独立导出 CSV，并新增 2×2 今日速记桌面小组件与月度预算温和提醒。',
      latestVersionName: '0.6.0-v6',
      latestVersionCode: 92,
      releaseNotes:
        '1. 新增多账本账单批量归类与分账本 CSV 独立导出；\n2. 新增 2×2「今日速记」紧凑桌面小组件；\n3. 新增月度预算 80% 预警与超支本机温和提醒。',
      downloadUrl: 'https://releases.huiming.app/android/77ledger-0.6.0-v6.apk',
    };

    const patchHttp = await fetch(`${base}/api/admin/ops-config`, {
      method: 'PATCH',
      headers: {
        Cookie: cookie,
        Origin: originHeader,
        'X-CSRF-Token': csrf,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        version: getBody.data.version,
        patch: samplePatch,
      }),
    });
    assert.equal(patchHttp.status, 200);
    const patchBody = await patchHttp.json();
    assert.equal(patchBody.code, 0);
    assert.equal(patchBody.data.version, startVersion + 2);
    assert.equal(patchBody.data.latestVersionCode, 92);
    assert.equal(patchBody.data.noticeId, 'ops_2026_11_v016');

    const auditHttp = await (
      await fetch(`${base}/api/admin/audit?page=1&size=10`, { headers: { Cookie: cookie } })
    ).json();
    const opsAudit = auditHttp.data.items.find((row) => row.action === 'ops.config_update');
    assert(opsAudit, 'audit log must contain ops.config_update entry');
    assert.equal(opsAudit.target_key, 'global');
    assert.equal(opsAudit.after_values.latestVersionName, '0.6.0-v6');
    assert.equal(opsAudit.after_values.vipChannelCopyValue, 'huiming77_vip');

    await fetch(`${base}/api/admin/auth/logout`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-CSRF-Token': csrf, Origin: originHeader },
    });
  } finally {
    await new Promise((resolve) => httpServer.close(resolve));
  }
  console.log('PASS: HTTP /api/admin/ops-config GET/PATCH, CSRF guard, 409 lock conflict, and ops.config_update audit log');
} finally {
  await deleteTempUser(tempUser.id);
}

console.log('PASS: verify-016 completed and realistic 016 ops & release config retained in local DB');
