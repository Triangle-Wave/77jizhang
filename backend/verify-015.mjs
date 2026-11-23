import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';
import { handleAdminApi } from './admin-api.mjs';

const env = Object.fromEntries(
  readFileSync(new URL('.env', import.meta.url), 'utf8')
    .split(/\r?\n/)
    .filter((line) => /^[A-Z_]+=/.test(line))
    .map((line) => {
      const n = line.indexOf('=');
      return [line.slice(0, n), line.slice(n + 1)];
    }),
);
const privatePath = new URL('acceptance.private.json', import.meta.url);
const account = JSON.parse(readFileSync(privatePath, 'utf8'));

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
  const password = `Hm015_${randomBytes(8).toString('hex')}!`;
  const res = await sb('/auth/v1/signup', { email, password }, undefined, 'POST');
  assert.equal(res.status, 200, JSON.stringify(res.data));
  return {
    id: res.data.user.id,
    username,
    email,
    password,
    token: res.data.access_token,
  };
}

async function deleteTempUser(userId) {
  await sb(`/auth/v1/admin/users/${userId}`, undefined, env.SERVICE_ROLE_KEY, 'DELETE');
}

function addMonthsIsoDate(isoDate, months) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + months, d));
  return dt.toISOString().slice(0, 10);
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

const guestOverview = await sb('/rest/v1/rpc/ledger_vip_overview', {}, undefined, 'POST');
assert.equal(guestOverview.status, 200, JSON.stringify(guestOverview.data));
assert.deepEqual(
  guestOverview.data.plans.map((p) => p.code),
  ['monthly', 'yearly', 'lifetime'],
  'vip_plans must remain fixed 3 paid plans',
);
assert.equal(guestOverview.data.trialEligible, false);
assert.equal(guestOverview.data.trialClaimed, false);
console.log('PASS: vip_plans keeps exact 3 paid plans and guest overview exposes trial flags');

// 2. 7-day trial claim, anti-abuse duplicate rejection, and redemption conversion
const tempTrialUser = await createTempUser('v015_convert');
const tempOrdinaryUser = await createTempUser('v015_plain');
let batchNote = '';
try {
  const initialOverview = await sb('/rest/v1/rpc/ledger_vip_overview', {}, tempTrialUser.token);
  assert.equal(initialOverview.status, 200);
  assert.equal(initialOverview.data.trialEligible, true);
  assert.equal(initialOverview.data.trialClaimed, false);

  const claimed = await sb('/rest/v1/rpc/ledger_claim_vip_trial', {}, tempTrialUser.token);
  assert.equal(claimed.status, 200, JSON.stringify(claimed.data));
  assert.equal(claimed.data.status, 'active');
  assert.equal(claimed.data.trialEligible, false);
  assert.equal(claimed.data.trialClaimed, true);
  assert.equal(claimed.data.membership?.isTrial, true);
  assert.equal(claimed.data.membership?.planCode, 'monthly');
  const trialExpiresOn = claimed.data.membership.expiresOn;
  assert.match(trialExpiresOn, /^\d{4}-\d{2}-\d{2}$/);

  const duplicateClaim = await sb('/rest/v1/rpc/ledger_claim_vip_trial', {}, tempTrialUser.token);
  assert.equal(duplicateClaim.status, 409, JSON.stringify(duplicateClaim.data));
  assert.equal(duplicateClaim.data.code, 'PT409');

  batchNote = `v015_${randomBytes(4).toString('hex')}`;
  const createdCodes = await serviceRpc('ledger_admin_create_vip_codes', {
    p_actor: adminId,
    p_plan_code: 'monthly',
    p_count: 2,
    p_redeem_until: null,
    p_note: batchNote,
  });
  assert.equal(createdCodes.status, 200, JSON.stringify(createdCodes.data));
  const [redeemCode, unusedExportCode] = createdCodes.data.codes;

  const exportedUnused = await serviceRpc('ledger_admin_export_vip_codes', {
    p_actor: adminId,
    p_query: batchNote,
    p_plan_code: 'monthly',
    p_status: 'unused',
  });
  assert.equal(exportedUnused.status, 200);
  assert.equal(exportedUnused.data.length, 2);
  assert(exportedUnused.data.some((r) => r.code === unusedExportCode && r.effective_status === 'unused'));

  const converted = await sb(
    '/rest/v1/rpc/ledger_redeem_vip_code',
    { p_code: redeemCode },
    tempTrialUser.token,
  );
  assert.equal(converted.status, 200, JSON.stringify(converted.data));
  assert.equal(converted.data.status, 'active');
  assert.equal(converted.data.membership?.isTrial, false, 'Redeeming paid code must clear isTrial');
  assert.equal(converted.data.trialClaimed, true);
  assert.equal(converted.data.trialEligible, false);
  assert.equal(
    converted.data.membership.expiresOn,
    addMonthsIsoDate(trialExpiresOn, 1),
    'Redeeming during trial must extend remaining trial days by 1 month',
  );
  console.log('PASS: 7-day trial claim, duplicate claim rejection, and paid code extension + conversion');

  // Void leftover test code so we don't pollute unused pool unnecessarily
  const codeList = await serviceRpc('ledger_admin_vip_codes', {
    p_actor: adminId,
    p_query: unusedExportCode,
    p_page: 1,
    p_size: 5,
  });
  if (codeList.data?.items?.[0]?.id) {
    await serviceRpc('ledger_admin_void_vip_code', {
      p_actor: adminId,
      p_id: codeList.data.items[0].id,
    });
  }

  // 3. Support ticket privacy validation, 5-open-ticket limit, VIP priority queue, unread & audit flow
  const badDiag = await sb(
    '/rest/v1/rpc/ledger_support_create_ticket',
    {
      p_category: 'recognition',
      p_subject: '测试敏感诊断拦截',
      p_body: '不应允许上传商户原始文本',
      p_diagnostics: { merchant: '不应出现的商户名' },
    },
    tempOrdinaryUser.token,
  );
  assert.equal(badDiag.status, 400, 'Diagnostics containing merchant/rawText must be rejected');

  // Create VIP ticket first, then ordinary ticket later -> VIP open ticket must still sort BEFORE ordinary open ticket!
  const vipTicketRes = await sb(
    '/rest/v1/rpc/ledger_support_create_ticket',
    {
      p_category: 'sync_vip',
      p_subject: `VIP咨询_${batchNote}`,
      p_body: '请问多账本同步到新手机需要手动点同步吗？',
      p_diagnostics: {
        appVersion: '1.0.0',
        themeId: 'theme-2',
        sdkInt: 34,
        accessibilityEnabled: true,
        batteryOptimizationIgnored: true,
        shakeEnabled: false,
        bookScope: 'custom',
      },
    },
    tempTrialUser.token,
  );
  assert.equal(vipTicketRes.status, 200, JSON.stringify(vipTicketRes.data));
  const vipTicketId = vipTicketRes.data.ticket.id;
  assert.equal(vipTicketRes.data.ticket.vipPriority, true);

  const plainTicketRes = await sb(
    '/rest/v1/rpc/ledger_support_create_ticket',
    {
      p_category: 'recognition',
      p_subject: `普通反馈_${batchNote}`,
      p_body: '希望支持更多自定义分类图标',
      p_diagnostics: null,
    },
    tempOrdinaryUser.token,
  );
  assert.equal(plainTicketRes.status, 200, JSON.stringify(plainTicketRes.data));
  const plainTicketId = plainTicketRes.data.ticket.id;
  assert.equal(plainTicketRes.data.ticket.vipPriority, false);

  const adminQueue = await serviceRpc('ledger_admin_tickets', {
    p_actor: adminId,
    p_filters: { query: batchNote },
    p_page: 1,
    p_size: 10,
  });
  assert.equal(adminQueue.status, 200, JSON.stringify(adminQueue.data));
  assert.equal(adminQueue.data.items.length, 2);
  assert.equal(
    adminQueue.data.items[0].id,
    vipTicketId,
    'Open VIP ticket must automatically sort above newer non-VIP ticket',
  );
  assert.equal(adminQueue.data.items[1].id, plainTicketId);

  // Enforce max 5 open tickets per user
  for (let i = 2; i <= 5; i++) {
    const extra = await sb(
      '/rest/v1/rpc/ledger_support_create_ticket',
      {
        p_category: 'other',
        p_subject: `并发上限测试_${i}`,
        p_body: `第 ${i} 条未关闭工单`,
      },
      tempOrdinaryUser.token,
    );
    assert.equal(extra.status, 200);
  }
  const sixth = await sb(
    '/rest/v1/rpc/ledger_support_create_ticket',
    {
      p_category: 'other',
      p_subject: '并发上限第6条',
      p_body: '应当被服务端拦截',
    },
    tempOrdinaryUser.token,
  );
  assert.equal(sixth.status, 400, '6th open ticket must be rejected');

  // Admin replies -> user sees unreadCount = 1 -> user reads -> unreadCount = 0 -> user replies -> status = open -> admin closes
  const adminReplied = await serviceRpc('ledger_admin_reply_ticket', {
    p_actor: adminId,
    p_ticket: vipTicketId,
    p_body: '您好，登录同一账号连接账本后会自动增量同步全部自定义账本。',
    p_close: false,
  });
  assert.equal(adminReplied.status, 200, JSON.stringify(adminReplied.data));
  assert.equal(adminReplied.data.status, 'replied');
  assert.equal(adminReplied.data.unread_by_user, true);

  const userListBeforeRead = await sb('/rest/v1/rpc/ledger_support_list_tickets', {}, tempTrialUser.token);
  assert.equal(userListBeforeRead.status, 200);
  assert.equal(userListBeforeRead.data.unreadCount, 1);

  const userRead = await sb(
    '/rest/v1/rpc/ledger_support_get_ticket',
    { p_ticket_id: vipTicketId },
    tempTrialUser.token,
  );
  assert.equal(userRead.status, 200);
  assert.equal(userRead.data.ticket.unreadByUser, false);
  assert.equal(userRead.data.messages.length, 2);

  const userListAfterRead = await sb('/rest/v1/rpc/ledger_support_list_tickets', {}, tempTrialUser.token);
  assert.equal(userListAfterRead.data.unreadCount, 0);

  const userFollowUp = await sb(
    '/rest/v1/rpc/ledger_support_reply_ticket',
    { p_ticket_id: vipTicketId, p_body: '收到，已经同步成功，非常感谢！' },
    tempTrialUser.token,
  );
  assert.equal(userFollowUp.status, 200);
  assert.equal(userFollowUp.data.ticket.status, 'open');
  assert.equal(userFollowUp.data.messages.length, 3);

  const adminClosed = await serviceRpc('ledger_admin_close_ticket', {
    p_actor: adminId,
    p_ticket: vipTicketId,
  });
  assert.equal(adminClosed.status, 200);
  assert.equal(adminClosed.data.status, 'closed');

  const auditLogs = await serviceRpc('ledger_admin_audit', {
    p_actor: adminId,
    p_page: 1,
    p_size: 10,
  });
  assert(auditLogs.data.items.some((a) => a.action === 'ticket.reply' && a.target_key === vipTicketId));
  assert(auditLogs.data.items.some((a) => a.action === 'ticket.close' && a.target_key === vipTicketId));
  console.log('PASS: ticket diagnostics privacy guard, VIP priority queue, unread lifecycle, 5-ticket cap, and audit logs');

  // 4. Multi-book perspective & HTTP admin-api verification
  const bookUid = randomUUID();
  const now = Date.now();
  const pushRes = await sb(
    '/rest/v1/rpc/ledger_push',
    {
      p_request_id: randomUUID(),
      p_changes: [
        {
          kind: 'ledger_book',
          key: bookUid,
          expectedVersion: 0,
          deleted: false,
          data: {
            uid: bookUid,
            name: '装修账本',
            icon: 'home',
            sortOrder: 1,
            createdAt: now,
            updatedAt: now,
          },
        },
        {
          kind: 'record',
          key: randomUUID(),
          expectedVersion: 0,
          deleted: false,
          data: {
            record: {
              uid: '',
              source: 'MANUAL',
              origin: 'manual',
              text: '',
              receivedAt: now,
              amount: 26800,
              direction: 'EXPENSE',
              merchant: '五金建材店',
              category: '居家',
              occurredAt: now,
              transactionId: null,
              reliable: true,
              timeExplicit: true,
              state: 'POSTED',
              reason: '',
              note: '水电辅材',
              identities: [],
              bookUid,
            },
            history: [],
            duplicateUid: null,
            icon: null,
          },
        },
        {
          kind: 'record',
          key: randomUUID(),
          expectedVersion: 0,
          deleted: false,
          data: {
            record: {
              uid: '',
              source: 'MANUAL',
              origin: 'manual',
              text: '',
              receivedAt: now,
              amount: 1800,
              direction: 'EXPENSE',
              merchant: '社区早餐铺',
              category: '餐饮',
              occurredAt: now,
              transactionId: null,
              reliable: true,
              timeExplicit: true,
              state: 'POSTED',
              reason: '',
              note: '',
              identities: [],
            },
            history: [],
            duplicateUid: null,
            icon: null,
          },
        },
      ].map((item) => {
        if (item.kind === 'record') item.data.record.uid = item.key;
        return item;
      }),
    },
    tempTrialUser.token,
  );
  assert.equal(pushRes.status, 200, JSON.stringify(pushRes.data));

  // Verify HTTP routes on handleAdminApi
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

    const booksHttp = await fetch(`${base}/api/admin/users/${tempTrialUser.id}/books`, {
      headers: { Cookie: cookie },
    });
    assert.equal(booksHttp.status, 200);
    const booksData = (await booksHttp.json()).data;
    assert.equal(booksData.length, 2);
    assert.equal(booksData[0].name, '日常账本');
    assert.equal(booksData[0].bill_count, 1);
    assert.equal(booksData[1].name, '装修账本');
    assert.equal(booksData[1].bill_count, 1);

    const customRecs = await (
      await fetch(
        `${base}/api/admin/records?userId=${tempTrialUser.id}&bookUid=${bookUid}`,
        { headers: { Cookie: cookie } },
      )
    ).json();
    assert.equal(customRecs.data.total, 1);
    assert.equal(customRecs.data.items[0].book_name, '装修账本');

    const defaultRecs = await (
      await fetch(
        `${base}/api/admin/records?userId=${tempTrialUser.id}&bookUid=__default__`,
        { headers: { Cookie: cookie } },
      )
    ).json();
    assert.equal(defaultRecs.data.total, 1);
    assert.equal(defaultRecs.data.items[0].book_name, '日常账本');

    const searchByBookName = await (
      await fetch(
        `${base}/api/admin/records?userId=${tempTrialUser.id}&query=${encodeURIComponent('装修账本')}`,
        { headers: { Cookie: cookie } },
      )
    ).json();
    assert.equal(searchByBookName.data.total, 1);

    const csvRes = await fetch(`${base}/api/admin/vip-codes/export?format=csv&status=all`, {
      headers: { Cookie: cookie },
    });
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers.get('content-type') || '', /text\/csv/);
    const csvText = await csvRes.text();
    assert(csvText.includes('兑换码,套餐档位,状态'));

    const txtRes = await fetch(`${base}/api/admin/vip-codes/export?format=txt&status=all`, {
      headers: { Cookie: cookie },
    });
    assert.equal(txtRes.status, 200);
    assert.match(txtRes.headers.get('content-type') || '', /text\/plain/);

    const summaryHttp = await (
      await fetch(`${base}/api/admin/summary`, { headers: { Cookie: cookie } })
    ).json();
    assert(summaryHttp.data.trialClaimedCount >= 1);
    assert(summaryHttp.data.trialConvertedCount >= 1);
    assert(typeof summaryHttp.data.openTicketsCount === 'number');
    assert(typeof summaryHttp.data.openVipTicketsCount === 'number');

    await fetch(`${base}/api/admin/auth/logout`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-CSRF-Token': csrf, Origin: originHeader },
    });
  } finally {
    await new Promise((resolve) => httpServer.close(resolve));
  }
  console.log('PASS: multi-book perspective, admin HTTP routes, CSV/TXT export, and summary funnel metrics');
} finally {
  await deleteTempUser(tempTrialUser.id);
  await deleteTempUser(tempOrdinaryUser.id);
}

// 5. Ensure persistent actionable 015 sample user exists in local DB for Admin UI inspection
if (!account.trial015Email || !account.trial015Password) {
  account.trial015Username = 'trial_member_015';
  account.trial015Email = 'trial_member_015@users.huiming.app';
  account.trial015Password = `HmTrial015_${randomBytes(6).toString('hex')}!`;
}
let sampleSign = await sb(
  '/auth/v1/token?grant_type=password',
  { email: account.trial015Email, password: account.trial015Password },
  undefined,
  'POST',
);
if (sampleSign.status !== 200) {
  sampleSign = await sb(
    '/auth/v1/signup',
    { email: account.trial015Email, password: account.trial015Password },
    undefined,
    'POST',
  );
  assert.equal(sampleSign.status, 200, JSON.stringify(sampleSign.data));
}
account.trial015UserId = sampleSign.data.user.id;
const sampleToken = sampleSign.data.access_token;

const sampleOverview = await sb('/rest/v1/rpc/ledger_vip_overview', {}, sampleToken);
if (sampleOverview.data.trialEligible) {
  const claimedSample = await sb('/rest/v1/rpc/ledger_claim_vip_trial', {}, sampleToken);
  assert.equal(claimedSample.status, 200);
}

const existingBooks = await serviceRpc('ledger_admin_user_books', {
  p_actor: adminId,
  p_user: account.trial015UserId,
});
if ((existingBooks.data || []).length < 2) {
  const sampleBookUid = randomUUID();
  const ts = Date.now();
  const sampleBill1 = randomUUID();
  const sampleBill2 = randomUUID();
  const pushedSample = await sb(
    '/rest/v1/rpc/ledger_push',
    {
      p_request_id: randomUUID(),
      p_changes: [
        {
          kind: 'ledger_book',
          key: sampleBookUid,
          expectedVersion: 0,
          deleted: false,
          data: {
            uid: sampleBookUid,
            name: '旅行账本',
            icon: 'travel',
            sortOrder: 1,
            createdAt: ts,
            updatedAt: ts,
          },
        },
        {
          kind: 'record',
          key: sampleBill1,
          expectedVersion: 0,
          deleted: false,
          data: {
            record: {
              uid: sampleBill1,
              source: 'MANUAL',
              origin: 'manual',
              text: '',
              receivedAt: ts,
              amount: 45800,
              direction: 'EXPENSE',
              merchant: '城际高铁票',
              category: '交通',
              occurredAt: ts,
              transactionId: null,
              reliable: true,
              timeExplicit: true,
              state: 'POSTED',
              reason: '',
              note: '周末出行',
              identities: [],
              bookUid: sampleBookUid,
            },
            history: [],
            duplicateUid: null,
            icon: null,
          },
        },
        {
          kind: 'record',
          key: sampleBill2,
          expectedVersion: 0,
          deleted: false,
          data: {
            record: {
              uid: sampleBill2,
              source: 'MANUAL',
              origin: 'manual',
              text: '',
              receivedAt: ts,
              amount: 2450,
              direction: 'EXPENSE',
              merchant: '街角咖啡馆',
              category: '餐饮',
              occurredAt: ts,
              transactionId: null,
              reliable: true,
              timeExplicit: true,
              state: 'POSTED',
              reason: '',
              note: '',
              identities: [],
            },
            history: [],
            duplicateUid: null,
            icon: null,
          },
        },
      ],
    },
    sampleToken,
  );
  assert.equal(pushedSample.status, 200);
}

const sampleTickets = await sb('/rest/v1/rpc/ledger_support_list_tickets', {}, sampleToken);
if (!(sampleTickets.data?.items || []).some((t) => t.status === 'open')) {
  const createdSampleTicket = await sb(
    '/rest/v1/rpc/ledger_support_create_ticket',
    {
      p_category: 'sync_vip',
      p_subject: '7 天体验期结束后旅行账本还能查看历史账单吗？',
      p_body: '刚开通了 7 天 VIP 体验并建了旅行账本，想确认体验期满后历史账单是否会保留。',
      p_diagnostics: {
        appVersion: '1.0.0',
        themeId: 'theme-2',
        sdkInt: 34,
        accessibilityEnabled: true,
        batteryOptimizationIgnored: true,
        shakeEnabled: false,
        bookScope: 'custom',
      },
    },
    sampleToken,
  );
  assert.equal(createdSampleTicket.status, 200);
}

writeFileSync(privatePath, JSON.stringify(account, null, 2));
console.log('PASS: verify-015 completed and actionable 015 samples retained in local DB');
