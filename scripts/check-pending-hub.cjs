'use strict';
// End-to-end contract & responsive check for Theme-2 Pending Hub (#pending-hub) & Home Pending Radar Dock.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || path.resolve(__dirname, '../tools/ui-checks/node_modules/playwright'));

(async () => {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  });
  try {
    const page = await browser.newPage({ viewport: { width: 393, height: 852 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.stack || e.message));
    await page.route('https://**', r => r.abort());

    await page.addInitScript(() => {
      const now = new Date();
      const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const overdueDate = (() => {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 4);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      })();

      window.__testScenario = {
        rev: 1,
        payments: [
          {
            id: 11,
            name: '摄影宽带费',
            kind: 'internet',
            cycle: 'ONCE',
            planDirection: 'EXPENSE',
            due: overdueDate,
            periodKey: ym,
            amount: 6000,
            paid: false,
            autoRecord: true,
            accountId: 1,
          },
          {
            id: 12,
            name: '民用电费',
            kind: 'utilities',
            cycle: 'MONTHLY',
            planDirection: 'EXPENSE',
            due: `${ym}-05`,
            periodKey: ym,
            amount: 12800,
            paid: true,
            paidAmount: 12800,
          },
        ],
        reimbPending: [
          { id: 301, merchant: '纪念旅行', category: '娱乐', amountCents: 485000, reimburseStatus: 'PENDING' },
        ],
        goals: [
          { id: 1, name: '旅行基金', saved: 500000, target: 500000, icon: 'travel', mode: 'FREE', buckets: [] },
          { id: 2, name: '镜头升级', saved: 32000, target: 10000, icon: 'camera', mode: 'FREE', buckets: [] },
        ],
        ious: [],
        coolings: [],
      };

      window.LedgerNative = {
        appearanceTheme() { return 'theme-2'; },
        snapshotFirst(m) {
          const s = window.__testScenario;
          const activeMonth = m || ym;
          const reimbSum = s.reimbPending.reduce((acc, x) => acc + x.amountCents, 0);
          return JSON.stringify({
            ok: true,
            dataRevision: String(s.rev),
            viewKey: 'v' + s.rev,
            records: [
              { id: 1, uid: 'u-1', merchant: '瑞幸咖啡', category: '餐饮', subCategory: '咖啡茶饮', note: '', amountCents: 2600, direction: 'EXPENSE', occurredAt: Date.now() - 3600000, timeExplicit: true, state: 'POSTED', source: 'MANUAL', reimburseStatus: 'NONE', bookUid: null, bookName: '日常账本' },
            ],
            ledgerView: {
              hasMore: false,
              summary: {
                totals: { expense: 487600, expenseCount: 4, income: 0, incomeCount: 0 },
                plans: {
                  month: activeMonth,
                  book: 'default',
                  budget: 500000,
                  budgetSpent: 2600,
                  reviewCount: 0,
                  reimbursement: { pendingCount: s.reimbPending.length, pendingAmountCents: reimbSum },
                  goals: s.goals,
                  payments: s.payments,
                },
              },
            },
            channels: { ocr: { enabled: true, permitted: true } },
            accounts: [{ id: 1, uid: 'acc-wx', name: '微信零钱', type: 'ASSET', kind: 'DIGITAL_WALLET', amountCents: 300000, balanceCents: 300000 }],
            automatic: { enabled: true, applications: [] },
            captureHealth: { enabled: true, ready: true },
          });
        },
        monthlyBudget() {
          const s = window.__testScenario;
          const reimbSum = s.reimbPending.reduce((acc, x) => acc + x.amountCents, 0);
          return JSON.stringify({
            ok: true,
            amount: 500000,
            spent: 2600,
            excludedCents: reimbSum,
            excludedCount: s.reimbPending.length,
            limits: [],
            expenses: [],
          });
        },
        safeToSpendOverview() {
          return JSON.stringify({
            ok: true,
            todayRemainingCents: 81566,
            unpaidFixedExpenseCents: 6000,
            remainingDaysIncludingToday: 6,
          });
        },
        reimbursementPoolScoped() {
          return JSON.stringify({ ok: true, items: window.__testScenario.reimbPending, settledItems: [] });
        },
        planPaymentMonth(_book, m) {
          return JSON.stringify({ ok: true, month: m, payments: m === ym ? window.__testScenario.payments : [] });
        },
        coolingPoolOverview() {
          return JSON.stringify({ ok: true, activeItems: window.__testScenario.coolings });
        },
        socialLedgerOverview() {
          return JSON.stringify({ ok: true, iou: { openItems: window.__testScenario.ious, settledItems: [] } });
        },
        repaySocialIou(raw) {
          const req = JSON.parse(raw);
          const idx = window.__testScenario.ious.findIndex(i => i.uid === req.uid);
          if (idx < 0) return JSON.stringify({ ok: false, error: 'not found' });
          window.__testScenario.ious.splice(idx, 1);
          window.__testScenario.rev++;
          return JSON.stringify({ ok: true, isSettled: true, remainingCents: 0 });
        },
        ledgerBooks() {
          return JSON.stringify({ ok: true, books: [{ uid: null, name: '日常账本', recordCount: 4, allTimeRecordCount: 4 }] });
        },
        cloudState() { return JSON.stringify({ loggedIn: false }); },
        remember() {},
        setHomeChrome() {},
      };
    });

    const indexPath = path.resolve(__dirname, '../app/src/main/assets/web/index.html');
    await page.goto(pathToFileURL(indexPath).href);
    await page.evaluate(() => document.fonts.ready);
    assert.deepEqual(errors, []);

    // 1. Verify Home Pending Radar Dock (Top 2 + Mint Wish Ribbon)
    const homeStats = await page.evaluate(() => {
      const dock = document.getElementById('hub-tasks-dock');
      const rows = [...dock.querySelectorAll('.hub-dock-row')];
      const ribbon = dock.querySelector('.hub-dock-wish-ribbon');
      return {
        hubErr: document.getElementById('hub-data-error')?.textContent || '',
        plansErr: document.getElementById('plans-error')?.textContent || '',
        hidden: dock.hidden,
        countText: dock.querySelector('.hub-dock-count')?.textContent.trim(),
        summaryText: dock.querySelector('.hub-dock-summary')?.textContent.trim(),
        rowCount: rows.length,
        firstTitle: rows[0]?.querySelector('.hub-dock-line1 strong')?.textContent.trim(),
        firstAmt: rows[0]?.querySelector('.hub-task-amt')?.textContent.trim(),
        secondTitle: rows[1]?.querySelector('.hub-dock-line1 strong')?.textContent.trim(),
        secondAmt: rows[1]?.querySelector('.hub-task-amt')?.textContent.trim(),
        hasRibbon: Boolean(ribbon),
        ribbonText: ribbon?.textContent.replace(/\s+/g, ' ').trim(),
      };
    });
    assert.equal(homeStats.hidden, false);
    assert.equal(homeStats.countText, '4');
    assert.equal(homeStats.summaryText, '1 逾期 · 1 回款 · 2 圆梦');
    assert.equal(homeStats.rowCount, 2);
    assert.equal(homeStats.firstTitle, '摄影宽带费');
    assert.equal(homeStats.firstAmt, '-¥60.00');
    assert.equal(homeStats.secondTitle, '报销垫付');
    assert.equal(homeStats.secondAmt, '+¥4,850');
    assert.equal(homeStats.hasRibbon, true);

    // 2. Enter Standalone #pending-hub via Home Entry Button
    await page.click('#hub-tasks-dock .hub-dock-enter');
    const hubStats = await page.evaluate(() => {
      const hub = document.getElementById('pending-hub');
      const pills = [...hub.querySelectorAll('.ph-micro-pill')];
      const maxPillHeight = Math.max(...pills.map(p => p.getBoundingClientRect().height));
      return {
        currentPage: page,
        active: hub.classList.contains('mobile-active'),
        netText: hub.querySelector('.ph-net-figure')?.textContent.trim(),
        ledgerRows: hub.querySelectorAll('.ph-sheet-card .ph-ledger-row').length,
        wishStamps: hub.querySelectorAll('.ph-wish-twins .ph-wish-stamp').length,
        resolvedStrip: Boolean(hub.querySelector('.ph-resolved-strip')),
        maxPillHeight,
        overflow: hub.scrollWidth - hub.clientWidth,
      };
    });
    assert.equal(hubStats.currentPage, 'pending-hub');
    assert.equal(hubStats.active, true);
    assert.equal(hubStats.netText, '+¥4,790.00');
    assert.equal(hubStats.ledgerRows, 2);
    assert.equal(hubStats.wishStamps, 2);
    assert.equal(hubStats.resolvedStrip, true);
    assert.ok(hubStats.maxPillHeight <= 28, `Micro-pill height must stay compact <=28px, got ${hubStats.maxPillHeight}`);
    assert.equal(hubStats.overflow, 0);

    // 3. Filter Switching & State Restore
    await page.click('#pending-hub [data-ph-filter="milestone"]');
    await page.evaluate(() => {
      const saved = window.LedgerUI.getState();
      if (saved.page !== 'pending-hub' || saved.pendingHubView?.filter !== 'milestone') {
        throw new Error('getState failed to capture pending-hub filter');
      }
      restoreState(saved);
      if (page !== 'pending-hub') throw new Error('restoreState failed to restore pending-hub');
    });
    await page.click('#pending-hub [data-ph-filter="all"]');

    // 4. Narrow 320px & Large-Text (1.5x) Overflow Verification
    await page.setViewportSize({ width: 320, height: 740 });
    const narrowOverflow = await page.evaluate(() => {
      const hub = document.getElementById('pending-hub');
      return hub.scrollWidth - hub.clientWidth;
    });
    assert.equal(narrowOverflow, 0, 'Zero horizontal overflow at 320px');

    await page.setViewportSize({ width: 393, height: 852 });
    const largeTextStats = await page.evaluate(() => {
      document.documentElement.style.fontSize = '150%';
      document.body.classList.add('large-text');
      const hub = document.getElementById('pending-hub');
      const stageRect = hub.querySelector('.ph-stage').getBoundingClientRect();
      const filterPills = [...hub.querySelectorAll('.ph-f-pill')];
      const clippedFilter = filterPills.some(p => {
        const r = p.getBoundingClientRect();
        return r.left < stageRect.left - 1 || r.right > stageRect.right + 1;
      });
      const diff = hub.scrollWidth - hub.clientWidth;
      document.body.classList.remove('large-text');
      document.documentElement.style.fontSize = '';
      return { diff, clippedFilter };
    });
    assert.equal(largeTextStats.diff, 0, 'Zero horizontal overflow in true 1.5x large-text mode');
    assert.equal(largeTextStats.clippedFilter, false, 'Zero filter pill clipping in true 1.5x large-text mode');

    // 5. In-Place IOU Settle & All-Clear Celebration Stage
    await page.evaluate(() => {
      window.__testScenario.ious = [{
        uid: 'iou-dep-1',
        kind: 'LENT',
        counterparty: '自如',
        scene: '押金待退',
        note: '自如租房押金',
        principalCents: 200000,
        repaidCents: 0,
        remainingCents: 200000,
      }];
      window.__testScenario.payments = [];
      window.__testScenario.reimbPending = [];
      window.__testScenario.goals = [];
      window.__testScenario.rev++;
      window.refresh(true);
    });
    await page.click('#pending-hub [data-ph-act="0"]');
    await page.waitForSelector('#ph-iou-settle-form');
    await page.click('#ph-iou-settle-form [type="submit"]');

    const zeroState = await page.evaluate(() => {
      const hub = document.getElementById('pending-hub');
      const retBtn = hub.querySelector('.ph-zero-ret-btn');
      return {
        hasZeroStage: Boolean(hub.querySelector('.ph-zero-stage')),
        retBtnHeight: retBtn?.getBoundingClientRect().height || 0,
        retBtnWidth: retBtn?.getBoundingClientRect().width || 0,
      };
    });
    assert.equal(zeroState.hasZeroStage, true, 'All-clear celebration stage rendered');
    assert.ok(zeroState.retBtnHeight <= 40 && zeroState.retBtnWidth <= 200, 'Return button remains compact pill');

    // 6. Back Navigation Returns Cleanly to Home
    await page.evaluate(() => window.LedgerUI.back());
    const finalPage = await page.evaluate(() => page);
    assert.equal(finalPage, 'home');
    assert.deepEqual(errors, []);
    console.log('PASS: pending-hub contract, micro-pill proportions, in-place settle, 320px & large-text verification');
  } finally {
    await browser.close();
  }
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
