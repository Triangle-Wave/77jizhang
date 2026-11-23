import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envText = fs.readFileSync(path.join(__dirname, '.env'), 'utf8');
const env = Object.fromEntries(
  envText
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => {
      const idx = l.indexOf('=');
      return [l.slice(0, idx).trim(), l.slice(idx + 1).trim()];
    }),
);

const SUPABASE_URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const ANON_KEY = env.ANON_KEY || env.SUPABASE_PUBLISHABLE_KEY;
const SERVICE_KEY = env.SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY;
assert(ANON_KEY && SERVICE_KEY, 'backend/.env must define ANON_KEY and SERVICE_ROLE_KEY');

async function sb(urlPath, body, token = null, method = 'POST') {
  const res = await fetch(`${SUPABASE_URL}${urlPath}`, {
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

async function serviceRpc(fn, args) {
  return sb(`/rest/v1/rpc/${fn}`, args, SERVICE_KEY, 'POST');
}

async function createTempUser(prefix = 'verify018') {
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
  return { id: created.data.id, email, password, token: login.data.access_token };
}

async function deleteTempUser(userId) {
  if (!userId) return;
  await sb(`/auth/v1/admin/users/${userId}`, undefined, SERVICE_KEY, 'DELETE');
}

function getAdminActorId() {
  const out = execFileSync(
    'docker',
    [
      'exec',
      'huiming-ledger-db-1',
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-t',
      '-A',
      '-c',
      "SELECT id FROM auth.users WHERE deleted_at IS NULL AND raw_app_meta_data->>'ledger_admin'='true' LIMIT 1;",
    ],
    { encoding: 'utf8' },
  ).trim();
  assert(out, 'expected at least one ledger_admin user in auth.users');
  return out;
}

const adminId = getAdminActorId();
const userA = await createTempUser('v018_a');
const extraUsers = [];

try {
  // Batch 1.1: Push merchant_rule & monthly_budget (default + custom book), verify pull & validation & delete
  const ruleKey = crypto.createHash('sha256').update('starbucks_hash').digest('hex').slice(0, 32);
  const bookUid = crypto.randomUUID();

  // Reject invalid category leading space
  const badRule = await sb(
    '/rest/v1/rpc/ledger_push',
    {
      p_request_id: crypto.randomUUID(),
      p_changes: [
        {
          kind: 'merchant_rule',
          key: ruleKey,
          expectedVersion: 0,
          deleted: false,
          data: { merchantKey: 'starbucks_hash', merchantName: '星巴克', category: ' 餐饮', updatedAt: Date.now() },
        },
      ],
    },
    userA.token,
  );
  assert.equal(badRule.status, 400, JSON.stringify(badRule.data));

  // Reject zero monthly_budget amount
  const badBudget = await sb(
    '/rest/v1/rpc/ledger_push',
    {
      p_request_id: crypto.randomUUID(),
      p_changes: [
        {
          kind: 'monthly_budget',
          key: 'default:2026-11',
          expectedVersion: 0,
          deleted: false,
          data: { bookUid: '', month: '2026-11', amountCents: 0, carryForward: true, warnAt80: true, limits: {} },
        },
      ],
    },
    userA.token,
  );
  assert.equal(badBudget.status, 400, JSON.stringify(badBudget.data));

  const pushValid = await sb(
    '/rest/v1/rpc/ledger_push',
    {
      p_request_id: crypto.randomUUID(),
      p_changes: [
        {
          kind: 'ledger_book',
          key: bookUid,
          expectedVersion: 0,
          deleted: false,
          data: {
            uid: bookUid,
            name: '装修专项',
            icon: 'home',
            sortOrder: 1,
            createdAt: 1760000000000,
            updatedAt: 1760000000000,
            totalBudgetCents: 5000000,
          },
        },
        {
          kind: 'merchant_rule',
          key: ruleKey,
          expectedVersion: 0,
          deleted: false,
          data: { merchantKey: 'starbucks_hash', merchantName: '星巴克', category: '餐饮', updatedAt: 1760000001000 },
        },
        {
          kind: 'monthly_budget',
          key: 'default:2026-11',
          expectedVersion: 0,
          deleted: false,
          data: {
            bookUid: '',
            month: '2026-11',
            amountCents: 350000,
            carryForward: true,
            warnAt80: true,
            limits: { 餐饮: 120000, 交通: 30000 },
          },
        },
        {
          kind: 'monthly_budget',
          key: `${bookUid}:2026-11`,
          expectedVersion: 0,
          deleted: false,
          data: {
            bookUid,
            month: '2026-11',
            amountCents: 800000,
            carryForward: false,
            warnAt80: true,
            limits: { 日用: 200000 },
          },
        },
      ],
    },
    userA.token,
  );
  assert.equal(pushValid.status, 200, JSON.stringify(pushValid.data));
  assert.equal(pushValid.data.length, 4);

  const pulled = await sb('/rest/v1/rpc/ledger_pull', { p_after: 0, p_limit: 50 }, userA.token);
  assert.equal(pulled.status, 200, JSON.stringify(pulled.data));
  const pulledRule = pulled.data.items.find((i) => i.kind === 'merchant_rule' && i.key === ruleKey);
  const pulledBudget = pulled.data.items.find((i) => i.kind === 'monthly_budget' && i.key === 'default:2026-11');
  assert(pulledRule && pulledRule.data.category === '餐饮');
  assert(pulledBudget && pulledBudget.data.amountCents === 350000 && pulledBudget.data.limits['餐饮'] === 120000);

  // Stale conflict returns 409
  const staleConflict = await sb(
    '/rest/v1/rpc/ledger_push',
    {
      p_request_id: crypto.randomUUID(),
      p_changes: [
        {
          kind: 'merchant_rule',
          key: ruleKey,
          expectedVersion: 0,
          deleted: false,
          data: { merchantKey: 'starbucks_hash', merchantName: '星巴克', category: '购物', updatedAt: 1760000002000 },
        },
      ],
    },
    userA.token,
  );
  assert.equal(staleConflict.status, 409, JSON.stringify(staleConflict.data));

  // Delete merchant_rule and monthly_budget must succeed
  const delPush = await sb(
    '/rest/v1/rpc/ledger_push',
    {
      p_request_id: crypto.randomUUID(),
      p_changes: [
        { kind: 'merchant_rule', key: ruleKey, expectedVersion: pulledRule.version, deleted: true, data: null },
        { kind: 'monthly_budget', key: 'default:2026-11', expectedVersion: pulledBudget.version, deleted: true, data: null },
      ],
    },
    userA.token,
  );
  assert.equal(delPush.status, 200, JSON.stringify(delPush.data));

  // Backup merge import of merchant_rule and monthly_budget
  const mergeRuleKey = crypto.createHash('sha256').update('luckin_hash').digest('hex').slice(0, 32);
  const merged = await sb(
    '/rest/v1/rpc/ledger_backup_merge',
    {
      p_items: [
        {
          kind: 'merchant_rule',
          key: mergeRuleKey,
          data: { merchantKey: 'luckin_hash', merchantName: '瑞幸咖啡', category: '餐饮', updatedAt: 1760000003000 },
        },
        {
          kind: 'monthly_budget',
          key: 'default:2026-12',
          data: {
            bookUid: '',
            month: '2026-12',
            amountCents: 420000,
            carryForward: false,
            warnAt80: true,
            limits: { 餐饮: 150000 },
          },
        },
      ],
    },
    userA.token,
  );
  assert.equal(merged.status, 200, JSON.stringify(merged.data));
  assert.equal(merged.data.imported, 2);

  // Batch 1.2: Admin summary returns reviewRatePct, pending7d, ticketCategories
  const summary = await serviceRpc('ledger_admin_summary', { p_actor: adminId });
  assert.equal(summary.status, 200, JSON.stringify(summary.data));
  assert.equal(typeof summary.data.reviewRatePct, 'number');
  assert.equal(typeof summary.data.pending7d, 'number');
  assert(summary.data.ticketCategories && typeof summary.data.ticketCategories === 'object');
  for (const cat of ['recognition', 'sync_vip', 'suggestion', 'other']) {
    assert.equal(typeof summary.data.ticketCategories[cat], 'number', `missing ticketCategories.${cat}`);
  }
  console.log('PASS: Batch 1 (018) merchant_rule, monthly_budget sync/delete/backup_merge, and ledger_admin_summary verified');

  // Batch 3 (019): Multi-cycle plans (WEEKLY / QUARTERLY / INCOME salary) + record reimbursement fields
  const assetUid = crypto.randomUUID();
  const weeklyPlanUid = crypto.randomUUID();
  const quarterlyPlanUid = crypto.randomUUID();
  const salaryPlanUid = crypto.randomUUID();
  const reimburseRecUid = crypto.randomUUID();
  const badReimburseRecUid = crypto.randomUUID();

  const b3Push = await sb(
    '/rest/v1/rpc/ledger_push',
    {
      p_request_id: crypto.randomUUID(),
      p_changes: [
        {
          kind: 'account',
          key: assetUid,
          expectedVersion: 0,
          deleted: false,
          data: {
            uid: assetUid,
            name: '工资卡',
            description: '招商银行',
            amountCents: 100000,
            kind: 'bank',
            type: 'ASSET',
            bucket: 'LIQUID',
          },
        },
        {
          kind: 'payment_plan',
          key: weeklyPlanUid,
          expectedVersion: 0,
          deleted: false,
          data: {
            name: '每周健身订阅',
            amount: 3500,
            kind: 'subscription',
            repeat: true,
            cycle: 'WEEKLY',
            planDirection: 'EXPENSE',
            starts: '2026-11-05',
            day: 5,
            remindDays: 1,
            remindAt: '09:00',
            autoRecord: true,
            accountUid: assetUid,
            updatedAt: 1763000000000,
            deletedAt: null,
          },
        },
        {
          kind: 'payment_plan',
          key: quarterlyPlanUid,
          expectedVersion: 0,
          deleted: false,
          data: {
            name: '季度会员',
            amount: 9000,
            kind: 'membership',
            repeat: true,
            cycle: 'QUARTERLY',
            planDirection: 'EXPENSE',
            starts: '2026-11-10',
            day: 10,
            remindDays: null,
            remindAt: '09:00',
            autoRecord: false,
            accountUid: null,
            updatedAt: 1763000000000,
            deletedAt: null,
          },
        },
        {
          kind: 'payment_plan',
          key: salaryPlanUid,
          expectedVersion: 0,
          deleted: false,
          data: {
            name: '每月薪资',
            amount: 1200000,
            kind: 'salary',
            repeat: true,
            cycle: 'MONTHLY',
            planDirection: 'INCOME',
            starts: '2026-11-15',
            day: 15,
            remindDays: 0,
            remindAt: '09:30',
            autoRecord: true,
            accountUid: assetUid,
            updatedAt: 1763000000000,
            deletedAt: null,
          },
        },
        {
          kind: 'record',
          key: reimburseRecUid,
          expectedVersion: 0,
          deleted: false,
          data: {
            record: {
              uid: reimburseRecUid,
              bookUid: null,
              source: 'MANUAL',
              origin: 'manual',
              text: '',
              receivedAt: 1763000000000,
              amount: 45800,
              direction: 'EXPENSE',
              merchant: '差旅高铁票',
              category: '交通',
              occurredAt: 1763000000000,
              transactionId: null,
              reliable: true,
              timeExplicit: true,
              state: 'POSTED',
              reason: '',
              note: '上海出差',
              identities: [],
              reimburseStatus: 'PENDING',
              excludeFromBudget: true,
              reimbursedAt: null,
              reimbursedNote: '11月报销',
              authorName: 'alice',
            },
            history: [],
            duplicateUid: null,
            icon: null,
          },
        },
      ],
    },
    userA.token,
  );
  assert.equal(b3Push.status, 200, JSON.stringify(b3Push.data));
  const versionOf = (kind, key) => b3Push.data.find((x) => x.kind === kind && x.key === key)?.version;

  // Reject invalid reimburseStatus
  const badReimburse = await sb(
    '/rest/v1/rpc/ledger_push',
    {
      p_request_id: crypto.randomUUID(),
      p_changes: [
        {
          kind: 'record',
          key: badReimburseRecUid,
          expectedVersion: 0,
          deleted: false,
          data: {
            record: {
              uid: badReimburseRecUid,
              source: 'MANUAL',
              origin: 'manual',
              text: '',
              receivedAt: 1763000000000,
              amount: 1000,
              direction: 'EXPENSE',
              merchant: '异常报销',
              category: '其他',
              occurredAt: 1763000000000,
              transactionId: null,
              reliable: true,
              timeExplicit: true,
              state: 'POSTED',
              reason: '',
              note: '',
              identities: [],
              reimburseStatus: 'INVALID_STATUS',
            },
            history: [],
            duplicateUid: null,
            icon: null,
          },
        },
      ],
    },
    userA.token,
  );
  assert.equal(badReimburse.status, 400, JSON.stringify(badReimburse.data));

  // Reject wrong weekly occurrence date (2026-11-06 is not +7*k from 2026-11-05)
  const badWeeklyDate = await sb(
    '/rest/v1/rpc/ledger_plan_action',
    {
      p_request_id: crypto.randomUUID(),
      p_intent: {
        action: 'paid',
        planUid: weeklyPlanUid,
        accountUid: assetUid,
        amount: 3500,
        period: '2026-11-06',
        record: true,
      },
      p_plan_version: versionOf('payment_plan', weeklyPlanUid),
      p_account_version: versionOf('account', assetUid),
    },
    userA.token,
  );
  assert.equal(badWeeklyDate.status, 409, JSON.stringify(badWeeklyDate.data));

  // Confirm valid WEEKLY expense occurrence (2026-11-12): deducts 3500 from assetUid (100000 -> 96500)
  const payWeekly = await sb(
    '/rest/v1/rpc/ledger_plan_action',
    {
      p_request_id: crypto.randomUUID(),
      p_intent: {
        action: 'paid',
        planUid: weeklyPlanUid,
        accountUid: assetUid,
        amount: 3500,
        period: '2026-11-12',
        record: true,
      },
      p_plan_version: versionOf('payment_plan', weeklyPlanUid),
      p_account_version: versionOf('account', assetUid),
    },
    userA.token,
  );
  assert.equal(payWeekly.status, 200, JSON.stringify(payWeekly.data));

  // Pull updated asset version before confirming INCOME salary
  const pullMid = await sb('/rest/v1/rpc/ledger_pull', { p_after: 0, p_limit: 100 }, userA.token);
  assert.equal(pullMid.status, 200);
  const assetAfterWeekly = pullMid.data.items.find((i) => i.kind === 'account' && i.key === assetUid);
  assert.equal(assetAfterWeekly.data.amountCents, 96500);

  // Confirm INCOME salary (2026-11): credits asset (96500 -> 1296500) & generates INCOME + 工资 bill
  const paySalary = await sb(
    '/rest/v1/rpc/ledger_plan_action',
    {
      p_request_id: crypto.randomUUID(),
      p_intent: {
        action: 'paid',
        planUid: salaryPlanUid,
        accountUid: assetUid,
        amount: 1200000,
        period: '2026-11',
        record: true,
      },
      p_plan_version: versionOf('payment_plan', salaryPlanUid),
      p_account_version: assetAfterWeekly.version,
    },
    userA.token,
  );
  assert.equal(paySalary.status, 200, JSON.stringify(paySalary.data));

  const pullFinalB3 = await sb('/rest/v1/rpc/ledger_pull', { p_after: 0, p_limit: 100 }, userA.token);
  assert.equal(pullFinalB3.status, 200);
  const assetAfterSalary = pullFinalB3.data.items.find((i) => i.kind === 'account' && i.key === assetUid);
  assert.equal(assetAfterSalary.data.amountCents, 1296500);
  const salaryBill = pullFinalB3.data.items.find(
    (i) => i.kind === 'record' && i.data?.record?.merchant === '每月薪资',
  );
  assert(salaryBill && salaryBill.data.record.direction === 'INCOME' && salaryBill.data.record.category === '工资');
  const pulledReimburse = pullFinalB3.data.items.find((i) => i.kind === 'record' && i.key === reimburseRecUid);
  assert(
    pulledReimburse &&
      pulledReimburse.data.record.reimburseStatus === 'PENDING' &&
      pulledReimburse.data.record.excludeFromBudget === true &&
      pulledReimburse.data.record.authorName === 'alice',
  );
  console.log('PASS: Batch 3 (019) multi-cycle plans, income asset credit, and reimbursement record sync verified');

  // Batch 4 (020): Shared Project Books (VIP owner enable, free member join, 5-member cap, privacy isolation, admin stats)
  const freeEnableAttempt = await sb(
    '/rest/v1/rpc/ledger_shared_book_enable',
    { p_book_uid: bookUid, p_name: '装修专项', p_icon: 'home', p_total_budget_cents: 5000000 },
    userA.token,
  );
  assert.equal(freeEnableAttempt.status, 400, 'non-VIP user must be rejected when enabling shared book');

  // Owner User A claims 7-day free VIP trial -> now eligible to enable shared book
  const claimTrial = await sb('/rest/v1/rpc/ledger_claim_vip_trial', {}, userA.token);
  assert.equal(claimTrial.status, 200, JSON.stringify(claimTrial.data));

  // Push one bill in bookUid for User A so seeding is exercised too
  const seededBillUid = crypto.randomUUID();
  const pushSeed = await sb(
    '/rest/v1/rpc/ledger_push',
    {
      p_request_id: crypto.randomUUID(),
      p_changes: [
        {
          kind: 'record',
          key: seededBillUid,
          expectedVersion: 0,
          deleted: false,
          data: {
            record: {
              uid: seededBillUid,
              bookUid,
              source: 'MANUAL',
              origin: 'manual',
              text: '',
              receivedAt: 1763100000000,
              amount: 128000,
              direction: 'EXPENSE',
              merchant: '地板定制订金',
              category: '居住',
              occurredAt: 1763100000000,
              transactionId: null,
              reliable: true,
              timeExplicit: true,
              state: 'POSTED',
              reason: '',
              note: '客厅实木地板',
              identities: [],
            },
            history: [],
            duplicateUid: null,
            icon: null,
          },
        },
      ],
    },
    userA.token,
  );
  assert.equal(pushSeed.status, 200, JSON.stringify(pushSeed.data));

  const enabledShare = await sb(
    '/rest/v1/rpc/ledger_shared_book_enable',
    { p_book_uid: bookUid, p_name: '装修专项', p_icon: 'home', p_total_budget_cents: 5000000 },
    userA.token,
  );
  assert.equal(enabledShare.status, 200, JSON.stringify(enabledShare.data));
  assert.match(enabledShare.data.inviteCode, /^77BOOK-[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(enabledShare.data.isOwner, true);
  assert.equal(enabledShare.data.memberCount, 1);

  // Rotate invite code: old invite code becomes invalid
  const rotated = await sb('/rest/v1/rpc/ledger_shared_book_rotate_invite', { p_book_uid: bookUid }, userA.token);
  assert.equal(rotated.status, 200, JSON.stringify(rotated.data));
  assert.notEqual(rotated.data.inviteCode, enabledShare.data.inviteCode);

  const userB = await createTempUser('v020_b');
  extraUsers.push(userB);
  const oldCodeJoin = await sb('/rest/v1/rpc/ledger_shared_book_join', { p_invite_code: enabledShare.data.inviteCode }, userB.token);
  assert.equal(oldCodeJoin.status, 400, 'rotated old invite code must be rejected');

  // Free User B joins with rotated invite code (NO VIP needed!)
  const joinB = await sb('/rest/v1/rpc/ledger_shared_book_join', { p_invite_code: rotated.data.inviteCode }, userB.token);
  assert.equal(joinB.status, 200, JSON.stringify(joinB.data));
  assert.equal(joinB.data.isOwner, false);
  assert.equal(joinB.data.memberCount, 2);

  // User B syncs from sinceRevision 0: receives seeded bill & seeded book monthly budget
  const syncB1 = await sb('/rest/v1/rpc/ledger_shared_books_sync', { p_books: [] }, userB.token);
  assert.equal(syncB1.status, 200, JSON.stringify(syncB1.data));
  const sharedViewB = syncB1.data.books.find((b) => b.bookUid === bookUid);
  assert(sharedViewB && sharedViewB.items.some((it) => it.kind === 'bill' && it.key === seededBillUid));
  assert(sharedViewB.items.some((it) => it.kind === 'budget' && it.key === `${bookUid}:2026-11`));
  const seededSharedItem = sharedViewB.items.find((it) => it.kind === 'bill' && it.key === seededBillUid);
  assert(seededSharedItem.authorName && seededSharedItem.data.record.authorName === seededSharedItem.authorName);

  // User B privacy check: personal ledger_pull returns ZERO items from User A
  const pullBPersonal = await sb('/rest/v1/rpc/ledger_pull', { p_after: 0, p_limit: 50 }, userB.token);
  assert.equal(pullBPersonal.status, 200, JSON.stringify(pullBPersonal.data));
  assert.equal(pullBPersonal.data.items.length, 0, 'guest must never pull owner personal ledger_items');

  // User B pushes a new bill into the shared book
  const billBUid = crypto.randomUUID();
  const syncB2 = await sb(
    '/rest/v1/rpc/ledger_shared_books_sync',
    {
      p_books: [
        {
          bookUid,
          sinceRevision: sharedViewB.revision,
          changes: [
            {
              kind: 'bill',
              key: billBUid,
              deleted: false,
              data: {
                record: {
                  uid: billBUid,
                  bookUid,
                  source: 'MANUAL',
                  origin: 'manual',
                  text: '',
                  receivedAt: 1763150000000,
                  amount: 32000,
                  direction: 'EXPENSE',
                  merchant: '立邦乳胶漆',
                  category: '居住',
                  occurredAt: 1763150000000,
                  transactionId: null,
                  reliable: true,
                  timeExplicit: true,
                  state: 'POSTED',
                  reason: '',
                  note: '次卧墙漆',
                  identities: [],
                },
              },
            },
          ],
        },
      ],
    },
    userB.token,
  );
  assert.equal(syncB2.status, 200, JSON.stringify(syncB2.data));

  // Owner User A pulls incrementally and sees User B's bill with authorName = User B's username
  const syncA = await sb(
    '/rest/v1/rpc/ledger_shared_books_sync',
    { p_books: [{ bookUid, sinceRevision: 0, changes: [] }] },
    userA.token,
  );
  assert.equal(syncA.status, 200, JSON.stringify(syncA.data));
  const pulledByA = syncA.data.books.find((b) => b.bookUid === bookUid)?.items?.find((i) => i.key === billBUid);
  assert(pulledByA && pulledByA.authorName.startsWith('v020_b_'));

  // 5-member limit check: C, D, E join (total 5) -> 6th User F rejected
  for (const tag of ['v020_c', 'v020_d', 'v020_e']) {
    const member = await createTempUser(tag);
    extraUsers.push(member);
    const joined = await sb('/rest/v1/rpc/ledger_shared_book_join', { p_invite_code: rotated.data.inviteCode }, member.token);
    assert.equal(joined.status, 200, JSON.stringify(joined.data));
  }
  const userF = await createTempUser('v020_f');
  extraUsers.push(userF);
  const fullRejected = await sb('/rest/v1/rpc/ledger_shared_book_join', { p_invite_code: rotated.data.inviteCode }, userF.token);
  assert.equal(fullRejected.status, 400, JSON.stringify(fullRejected.data));
  assert(JSON.stringify(fullRejected.data).includes('最多 5 人'), JSON.stringify(fullRejected.data));

  // Admin summary & assets check
  const adminSum4 = await serviceRpc('ledger_admin_summary', { p_actor: adminId });
  assert.equal(adminSum4.status, 200, JSON.stringify(adminSum4.data));
  assert(adminSum4.data.sharedBooksCount >= 1, JSON.stringify(adminSum4.data));
  assert(adminSum4.data.sharedBookMembersCount >= 5, JSON.stringify(adminSum4.data));

  const adminBooks = await serviceRpc('ledger_admin_assets', {
    p_actor: adminId,
    p_kind: 'ledger_book',
    p_user: userA.id,
  });
  assert.equal(adminBooks.status, 200, JSON.stringify(adminBooks.data));
  const sharedAdminRow = adminBooks.data.find((r) => r.key === bookUid);
  assert(sharedAdminRow && sharedAdminRow.is_shared === true && sharedAdminRow.member_count === 5, JSON.stringify(sharedAdminRow));

  console.log('PASS: Batch 4 (020) shared book enable/rotate/join, privacy isolation, 5-member cap, and admin stats verified');
} finally {
  for (const u of extraUsers) {
    await deleteTempUser(u.id);
  }
  await deleteTempUser(userA.id);
}
