import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { handleAdminApi } from './admin-api.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envText = fs.readFileSync(path.join(__dirname, '.env'), 'utf8');
const env = Object.fromEntries(
  envText
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith('#') && line.includes('='))
    .map((line) => {
      const idx = line.indexOf('=');
      return [line.slice(0, idx).trim(), line.slice(idx + 1).trim()];
    }),
);
const account = JSON.parse(fs.readFileSync(path.join(__dirname, 'acceptance.private.json'), 'utf8'));

const SUPABASE_URL = process.env.SUPABASE_URL || env.SUPABASE_PUBLIC_URL || 'http://127.0.0.1:54321';
const ANON_KEY = env.ANON_KEY || env.SUPABASE_PUBLISHABLE_KEY;
const SERVICE_KEY = env.SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY;
assert(ANON_KEY && SERVICE_KEY, 'backend/.env must define ANON_KEY and SERVICE_ROLE_KEY');

async function sb(urlPath, body, token = null, method = 'POST') {
  const res = await fetch(`${SUPABASE_URL}${urlPath}`, {
    signal: AbortSignal.timeout(30000),
    method,
    headers: {
      apikey: token === SERVICE_KEY ? SERVICE_KEY : ANON_KEY,
      Authorization: `Bearer ${token || ANON_KEY}`,
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

async function createTempUser(prefix) {
  const suffix = crypto.randomBytes(4).toString('hex');
  const email = `${prefix}_${suffix}@users.huiming.app`;
  const password = `Pw_${crypto.randomBytes(8).toString('hex')}!`;
  const created = await sb(
    '/auth/v1/admin/users',
    { email, password, email_confirm: true, user_metadata: { username: `${prefix}_${suffix}` } },
    SERVICE_KEY,
    'POST',
  );
  assert.equal(created.status, 200, JSON.stringify(created.data));
  const login = await sb('/auth/v1/token?grant_type=password', { email, password }, null, 'POST');
  assert.equal(login.status, 200, JSON.stringify(login.data));
  return {
    id: created.data.id,
    email,
    token: login.data.access_token,
  };
}

async function deleteTempUser(userId) {
  if (!userId) return;
  await sb(`/auth/v1/admin/users/${userId}`, undefined, SERVICE_KEY, 'DELETE');
}

const tempUsers = [];
let tempPollCode = null;
let tempPollId = null;
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'v027-'));

try {
  // 1. Seed polls public read + authenticated voting + RLS checks
  const anonList = await sb('/rest/v1/rpc/ledger_feature_polls_list', {}, null, 'POST');
  assert.equal(anonList.status, 200, JSON.stringify(anonList.data));
  const seedItems = anonList.data.items || [];
  assert(seedItems.length >= 5, `expected >= 5 seed polls, got ${seedItems.length}`);
  for (const requiredCode of [
    'bank-sms-local-parse',
    'widget-soft-clay-skin',
    'shared-book-budget-sync',
    'annual-clay-poster-theme',
    'milestone-vault-companion',
  ]) {
    assert(seedItems.some((p) => p.code === requiredCode), `missing seed poll ${requiredCode}`);
  }
  assert(seedItems.every((p) => p.votedByMe === false), 'anon polls must all report votedByMe=false');

  const userA = await createTempUser('v027_a');
  const userB = await createTempUser('v027_b');
  tempUsers.push(userA.id, userB.id);

  const activePoll = seedItems.find((p) => p.status !== 'shipped' && p.code === 'bank-sms-local-parse');
  const shippedPoll = seedItems.find((p) => p.status === 'shipped');
  assert(activePoll && shippedPoll, 'seed must contain both active and shipped polls');

  const voteOn = await sb(
    '/rest/v1/rpc/ledger_feature_poll_toggle_vote',
    { p_poll_id: activePoll.id, p_vote: true },
    userA.token,
  );
  assert.equal(voteOn.status, 200, JSON.stringify(voteOn.data));
  assert.equal(voteOn.data.voted, true);
  assert.equal(voteOn.data.votesCount, activePoll.votesCount + 1);

  // Idempotent repeat vote with p_vote=true must NOT double count
  const voteRepeat = await sb(
    '/rest/v1/rpc/ledger_feature_poll_toggle_vote',
    { p_poll_id: activePoll.id, p_vote: true },
    userA.token,
  );
  assert.equal(voteRepeat.status, 200, JSON.stringify(voteRepeat.data));
  assert.equal(voteRepeat.data.voted, true);
  assert.equal(voteRepeat.data.votesCount, activePoll.votesCount + 1);

  // Toggle off via null p_vote decrements cleanly
  const voteOff = await sb(
    '/rest/v1/rpc/ledger_feature_poll_toggle_vote',
    { p_poll_id: activePoll.id },
    userA.token,
  );
  assert.equal(voteOff.status, 200, JSON.stringify(voteOff.data));
  assert.equal(voteOff.data.voted, false);
  assert.equal(voteOff.data.votesCount, activePoll.votesCount);

  // Vote on again so RLS check tests a real vote row
  await sb('/rest/v1/rpc/ledger_feature_poll_toggle_vote', { p_poll_id: activePoll.id, p_vote: true }, userA.token);

  // Shipped poll cannot be voted
  const shippedVote = await sb(
    '/rest/v1/rpc/ledger_feature_poll_toggle_vote',
    { p_poll_id: shippedPoll.id },
    userA.token,
  );
  assert(shippedVote.status >= 400, 'shipped poll must reject new votes');

  // Strict RLS on feature_poll_votes
  const crossUserRead = await sb(
    `/rest/v1/feature_poll_votes?user_id=eq.${userA.id}`,
    undefined,
    userB.token,
    'GET',
  );
  assert.equal(crossUserRead.status, 200);
  assert.deepEqual(crossUserRead.data, [], 'userB must never read userA feature_poll_votes');

  const spoofVoteInsert = await sb(
    '/rest/v1/feature_poll_votes',
    { poll_id: activePoll.id, user_id: userA.id },
    userB.token,
    'POST',
  );
  assert(spoofVoteInsert.status >= 400, 'RLS must block spoofing another user_id vote insert');

  // Disabled user cannot toggle vote
  await sb(`/auth/v1/admin/users/${userB.id}`, { ban_duration: '876000h' }, SERVICE_KEY, 'PUT');
  const bannedVote = await sb(
    '/rest/v1/rpc/ledger_feature_poll_toggle_vote',
    { p_poll_id: activePoll.id, p_vote: true },
    userB.token,
  );
  assert(bannedVote.status >= 400, 'banned user must not vote');
  await sb(`/auth/v1/admin/users/${userB.id}`, { ban_duration: 'none' }, SERVICE_KEY, 'PUT');

  // Clean up userA's vote so seed count stays pristine
  await sb('/rest/v1/rpc/ledger_feature_poll_toggle_vote', { p_poll_id: activePoll.id, p_vote: false }, userA.token);
  console.log('PASS: Feature poll RPCs, vote idempotency, shipped guard & strict RLS');

  // 2. Milestone cloud sync monotonicity & ZIP export/restore roundtrip
  const msUidLater = crypto.randomUUID();
  const msUidEarlier = crypto.randomUUID();
  const laterTs = 1_763_000_005_000;
  const muchLaterTs = 1_763_000_099_000;
  const earlierTs = 1_763_000_001_000;

  const pushFirst = await sb(
    '/rest/v1/rpc/ledger_push',
    {
      p_request_id: crypto.randomUUID(),
      p_changes: [
        {
          kind: 'user_milestone',
          key: 'FIRST_RECORD',
          expectedVersion: 0,
          deleted: false,
          data: {
            code: 'FIRST_RECORD',
            uid: msUidLater,
            unlockedAt: laterTs,
            snapshotSummary: '记下第 1 笔真实日常账单',
          },
        },
      ],
    },
    userA.token,
  );
  assert.equal(pushFirst.status, 200, JSON.stringify(pushFirst.data));

  // Deleting a milestone must fail (only monotonic)
  const pull1 = await sb('/rest/v1/rpc/ledger_pull', { p_after: 0, p_limit: 50 }, userA.token);
  assert.equal(pull1.status, 200);
  const pulled1 = pull1.data.items.find((i) => i.kind === 'user_milestone' && i.key === 'FIRST_RECORD');
  assert(pulled1 && pulled1.data.unlockedAt === laterTs);

  const deleteAttempt = await sb(
    '/rest/v1/rpc/ledger_push',
    {
      p_request_id: crypto.randomUUID(),
      p_changes: [
        { kind: 'user_milestone', key: 'FIRST_RECORD', expectedVersion: pulled1.version, deleted: true, data: null },
      ],
    },
    userA.token,
  );
  assert(deleteAttempt.status >= 400, 'user_milestone deletion must be rejected');

  // Later timestamp backup merge must NOT overwrite earlier unlockedAt
  const mergeLater = await sb(
    '/rest/v1/rpc/ledger_backup_merge',
    {
      p_items: [
        {
          kind: 'user_milestone',
          key: 'FIRST_RECORD',
          data: { code: 'FIRST_RECORD', uid: crypto.randomUUID(), unlockedAt: muchLaterTs, snapshotSummary: '不应覆盖更早时间' },
        },
      ],
    },
    userA.token,
  );
  assert.equal(mergeLater.status, 200, JSON.stringify(mergeLater.data));
  const pullAfterLater = await sb('/rest/v1/rpc/ledger_pull', { p_after: 0, p_limit: 50 }, userA.token);
  const recAfterLater = pullAfterLater.data.items.find((i) => i.kind === 'user_milestone' && i.key === 'FIRST_RECORD');
  assert.equal(recAfterLater.data.unlockedAt, laterTs, 'later unlockedAt must not overwrite earliest');

  // Earlier timestamp backup merge MUST pull earliest unlockedAt backward
  const mergeEarlier = await sb(
    '/rest/v1/rpc/ledger_backup_merge',
    {
      p_items: [
        {
          kind: 'user_milestone',
          key: 'FIRST_RECORD',
          data: { code: 'FIRST_RECORD', uid: msUidEarlier, unlockedAt: earlierTs, snapshotSummary: '更早时间点亮' },
        },
      ],
    },
    userA.token,
  );
  assert.equal(mergeEarlier.status, 200, JSON.stringify(mergeEarlier.data));
  const pullAfterEarlier = await sb('/rest/v1/rpc/ledger_pull', { p_after: 0, p_limit: 50 }, userA.token);
  const recAfterEarlier = pullAfterEarlier.data.items.find((i) => i.kind === 'user_milestone' && i.key === 'FIRST_RECORD');
  assert.equal(recAfterEarlier.data.unlockedAt, earlierTs, 'earlier unlockedAt must overwrite later timestamp');

  // app-api.py ZIP export & restore roundtrip preserving user_milestones.json
  const exportRes = await fetch(`${SUPABASE_URL}/api/v1/backups/export`, {
    headers: { apikey: ANON_KEY, Authorization: `Bearer ${userA.token}` },
  });
  assert.equal(exportRes.status, 200, `backups/export failed with ${exportRes.status}`);
  const zipBuf = Buffer.from(await exportRes.arrayBuffer());
  const zipPath = path.join(tmpDir, 'export.zip');
  fs.writeFileSync(zipPath, zipBuf);
  const extractedJson = execFileSync(
    'python',
    [
      '-c',
      'import sys,zipfile,json; z=zipfile.ZipFile(sys.argv[1]); names=z.namelist(); print(json.dumps({"names": names, "ms": json.loads(z.read("user_milestones.json")) if "user_milestones.json" in names else None}))',
      zipPath,
    ],
    { encoding: 'utf8' },
  );
  const parsedZip = JSON.parse(extractedJson);
  assert(parsedZip.names.includes('user_milestones.json'), 'exported ZIP must include user_milestones.json');
  assert(
    Array.isArray(parsedZip.ms) &&
      parsedZip.ms.some((m) => m.key === 'FIRST_RECORD' && m.data?.unlockedAt === earlierTs),
    'exported user_milestones.json must retain FIRST_RECORD earliest unlockedAt',
  );

  // Restore userA's ZIP into fresh userB
  const restoreRes = await fetch(`${SUPABASE_URL}/api/v1/backups/restore`, {
    method: 'POST',
    headers: {
      apikey: ANON_KEY,
      Authorization: `Bearer ${userB.token}`,
      'Content-Type': 'application/zip',
    },
    body: zipBuf,
  });
  assert.equal(restoreRes.status, 200, `backups/restore failed with ${restoreRes.status}`);
  const pullB = await sb('/rest/v1/rpc/ledger_pull', { p_after: 0, p_limit: 50 }, userB.token);
  assert.equal(pullB.status, 200);
  const restoredMs = pullB.data.items.find((i) => i.kind === 'user_milestone' && i.key === 'FIRST_RECORD');
  assert(restoredMs && restoredMs.data.unlockedAt === earlierTs, 'restored ZIP userB must have earliest unlockedAt');
  console.log('PASS: user_milestone monotonicity & app-api.py ZIP export/restore roundtrip');

  // 3. Admin HTTP routes + optimistic lock + audit logs
  const adminSign = await sb(
    '/auth/v1/token?grant_type=password',
    { email: account.email, password: account.password },
    null,
    'POST',
  );
  assert.equal(adminSign.status, 200, JSON.stringify(adminSign.data));

  const httpServer = createServer(async (request, response) => {
    const handled = await handleAdminApi(request, response);
    if (!handled) {
      response.statusCode = 404;
      response.end();
    }
  });
  await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));

  try {
    const base = `http://127.0.0.1:${httpServer.address().port}`;
    const originHeader = new URL(SUPABASE_URL).origin;
    const loginRes = await fetch(`${base}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: originHeader },
      body: JSON.stringify({
        username: account.email.split('@')[0],
        password: account.password,
      }),
    });
    assert.equal(loginRes.status, 200, 'admin HTTP login failed');
    const cookie = loginRes.headers.get('set-cookie').split(';')[0];
    const loginJson = await loginRes.json();
    const csrf = loginJson.data.csrfToken;

    const listAdminRes = await fetch(`${base}/api/admin/feature-polls?page=1&size=20`, {
      headers: { Cookie: cookie },
    });
    assert.equal(listAdminRes.status, 200);
    const listAdminData = await listAdminRes.json();
    assert(listAdminData.data.items.length >= 5);

    tempPollCode = `verify027_${crypto.randomBytes(4).toString('hex')}`;
    const createRes = await fetch(`${base}/api/admin/feature-polls`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf, Origin: originHeader },
      body: JSON.stringify({
        code: tempPollCode,
        title: '临时测试共创议题',
        summary: '用于验证管理员新建、编辑与乐观锁冲突防护。',
        status: 'planned',
        isActive: true,
        sortOrder: 99,
      }),
    });
    assert.equal(createRes.status, 200);
    const createdPoll = (await createRes.json()).data;
    tempPollId = createdPoll.id;
    assert.equal(createdPoll.version, 1);

    // Appears in public poll list immediately
    const userPollList = await sb('/rest/v1/rpc/ledger_feature_polls_list', {}, userA.token, 'POST');
    assert(userPollList.data.items.some((p) => p.code === tempPollCode), 'new poll must appear for users');

    // Update Poll (v1 -> v2)
    const patchRes = await fetch(`${base}/api/admin/feature-polls/${tempPollId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf, Origin: originHeader },
      body: JSON.stringify({
        version: 1,
        code: tempPollCode,
        title: '临时测试共创议题（已打磨）',
        summary: '验证更新后乐观锁版本自增与隐藏开关。',
        status: 'in_progress',
        isActive: false,
        sortOrder: 88,
      }),
    });
    assert.equal(patchRes.status, 200);
    const updatedPoll = (await patchRes.json()).data;
    assert.equal(updatedPoll.version, 2);

    // Stale version=1 PATCH must fail with 409
    const stalePatchRes = await fetch(`${base}/api/admin/feature-polls/${tempPollId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf, Origin: originHeader },
      body: JSON.stringify({
        version: 1,
        code: tempPollCode,
        title: '过期版本写入',
        summary: '应该被乐观锁 409 拦截。',
        status: 'planned',
        isActive: true,
        sortOrder: 1,
      }),
    });
    assert.equal(stalePatchRes.status, 409, `expected 409 conflict on stale version, got ${stalePatchRes.status}`);

    // Hidden poll no longer appears for end users
    const userPollListAfterHide = await sb('/rest/v1/rpc/ledger_feature_polls_list', {}, userA.token, 'POST');
    assert(!userPollListAfterHide.data.items.some((p) => p.code === tempPollCode), 'hidden poll must not appear for users');

    // Audit log recorded poll.create and poll.update
    const auditRes = await fetch(`${base}/api/admin/audit?page=1&size=20`, {
      headers: { Cookie: cookie },
    });
    assert.equal(auditRes.status, 200);
    const auditItems = (await auditRes.json()).data.items;
    assert(auditItems.some((a) => a.action === 'poll.create' && a.target_key === tempPollCode), 'audit must log poll.create');
    assert(auditItems.some((a) => a.action === 'poll.update' && a.target_key === tempPollCode), 'audit must log poll.update');

    await fetch(`${base}/api/admin/auth/logout`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-CSRF-Token': csrf, Origin: originHeader },
    });
    console.log('PASS: Admin feature-polls HTTP CRUD, 409 optimistic lock & audit log verified');
  } finally {
    httpServer.close();
  }
} finally {
  if (tempPollCode) {
    await sb(`/rest/v1/feature_polls?code=eq.${encodeURIComponent(tempPollCode)}`, undefined, SERVICE_KEY, 'DELETE');
  }
  for (const uid of tempUsers) {
    await deleteTempUser(uid);
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
