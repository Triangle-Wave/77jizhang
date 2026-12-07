'use strict';
// Automated functional, responsive, and visual contract check for Theme-2 Bill Search module (#bill-search).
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
      const t = (m, d, hh, mm) => new Date(2026, m - 1, d, hh, mm, 0, 0).getTime();
      const allRows = [
        { id: 1, uid: 'u1', merchant: '地铁', category: '交通', subCategory: '公共交通', note: '', amountCents: 400, direction: 'EXPENSE', occurredAt: t(11, 25, 8, 52), timeExplicit: true, state: 'POSTED', source: 'NOTIFICATION', hasScreenshot: false, reimburseStatus: 'NONE', bookUid: null, bookName: '日常账本' },
        { id: 2, uid: 'u2', merchant: '瑞幸咖啡', category: '餐饮', subCategory: '咖啡茶饮', note: '生椰拿铁 #早八提神', amountCents: 1850, direction: 'EXPENSE', occurredAt: t(11, 24, 9, 15), timeExplicit: true, state: 'POSTED', source: 'OCR', hasScreenshot: true, reimburseStatus: 'NONE', bookUid: null, bookName: '日常账本' },
        { id: 3, uid: 'u3', merchant: '纪念旅行', category: '娱乐', subCategory: '', note: '折后实付 #报销', amountCents: 485000, direction: 'EXPENSE', occurredAt: t(11, 18, 0, 0), timeExplicit: false, state: 'POSTED', source: 'IMAGE', hasScreenshot: true, reimburseStatus: 'PENDING', bookUid: 'book-trip', bookName: '差旅账本' },
        { id: 4, uid: 'u4', merchant: '差旅补贴', category: '补贴', subCategory: '补贴津贴', note: '补贴冲抵', amountCents: 100000, direction: 'INCOME', occurredAt: t(11, 10, 15, 0), timeExplicit: true, state: 'POSTED', source: 'SMS', hasScreenshot: false, reimburseStatus: 'NONE', bookUid: 'book-trip', bookName: '差旅账本' },
      ];
      let rev = 1;

      window.LedgerNative = {
        appearanceTheme: () => 'theme-2',
        snapshotFirst() {
          const cur = allRows.filter(r => !r.bookUid);
          return JSON.stringify({
            ok: true,
            dataRevision: String(rev),
            viewKey: 'v' + rev,
            records: cur,
            ledgerView: {
              hasMore: false,
              summary: {
                totals: { expense: 2250, expenseCount: cur.length, income: 0, incomeCount: 0 },
                plans: { month: '2026-11', book: 'default', budget: 800000, budgetSpent: 2250 },
              },
            },
            channels: { ocr: { enabled: true } },
            accounts: [],
            automatic: { enabled: true, applications: [] },
          });
        },
        advancedSearchBills(raw) {
          const req = JSON.parse(raw);
          let list = allRows.filter(r => req.allBooks ? true : !r.bookUid);
          if (req.direction && req.direction !== 'ALL') list = list.filter(r => r.direction === req.direction);
          if (req.onlyWithScreenshot) list = list.filter(r => r.hasScreenshot);
          if (req.onlyReimbursePending) list = list.filter(r => r.reimburseStatus === 'PENDING');
          if (req.startTimeMs != null) list = list.filter(r => r.occurredAt >= req.startTimeMs);
          if (req.endTimeMs != null) list = list.filter(r => r.occurredAt <= req.endTimeMs);
          if (req.minAmountCents != null) list = list.filter(r => r.amountCents >= req.minAmountCents);
          if (req.maxAmountCents != null) list = list.filter(r => r.amountCents <= req.maxAmountCents);
          if (req.query) {
            const q = req.query.toLowerCase();
            list = list.filter(r => `${r.merchant} ${r.category} ${r.subCategory} ${r.note}`.toLowerCase().includes(q));
          }
          let exp = 0, inc = 0, expCnt = 0, incCnt = 0;
          for (const r of list) {
            if (r.direction === 'INCOME') { inc += r.amountCents; incCnt++; }
            else { exp += r.amountCents; expCnt++; }
          }
          return JSON.stringify({
            ok: true,
            summary: { matchedCount: list.length, expenseCount: expCnt, incomeCount: incCnt, totalExpenseCents: exp, totalIncomeCents: inc, totalRefundedCents: 0, netOutflowCents: exp - inc },
            hasMore: false,
            items: list.slice(0, req.limit || 80),
          });
        },
        askLedgerBills(raw) {
          const req = JSON.parse(raw);
          if (req.includePopularTags) {
            return JSON.stringify({ ok: true, popularTags: ['#报销', '#早八提神'], summary: { matchedCount: 0 }, items: [] });
          }
          return null;
        },
        recordDetails(id) {
          const r = allRows.find(x => x.id === Number(id));
          return JSON.stringify(r ? { ok: true, record: r, rawText: '', history: [] } : { ok: false, error: 'not found' });
        },
        delete(id) {
          rev++;
          const idx = allRows.findIndex(x => x.id === Number(id));
          if (idx >= 0) allRows.splice(idx, 1);
          return JSON.stringify({ ok: true });
        },
        cloudState: () => JSON.stringify({ loggedIn: false }),
        remember() {},
        setHomeChrome() {},
      };
    });

    const indexPath = path.resolve(__dirname, '../app/src/main/assets/web/index.html');
    await page.goto(pathToFileURL(indexPath).href);
    await page.evaluate(() => document.fonts.ready);

    // 1. Entry from #ledger #search-toggle opens #bill-search in Hub mode
    await page.evaluate(() => go('ledger'));
    await page.locator('#search-toggle').click();
    assert.equal(await page.evaluate(() => page), 'bill-search');
    assert.equal(await page.locator('#bill-search').getAttribute('data-bs-mode'), 'hub');

    // 2. Quick feature filter (有原图凭证) enters Results mode with exact count
    await page.locator('[data-bs-quick-feat="screenshot"]').click();
    assert.equal(await page.locator('#bill-search').getAttribute('data-bs-mode'), 'results');
    assert.equal(await page.locator('#bill-search [data-bs-open-record]').count(), 2);

    // 3. Toggle book scope lens (跨全部账本 -> 日常账本)
    await page.locator('[data-bs-lens="books"]').click();
    assert.equal(await page.locator('#bill-search [data-bs-open-record]').count(), 1);
    await page.locator('[data-bs-lens="books"]').click();
    assert.equal(await page.locator('#bill-search [data-bs-open-record]').count(), 2);

    // 4. Filter sheet validation & apply
    await page.locator('[data-bs-lens="amount"]').click();
    assert.equal(await page.locator('#bs-sheet-backdrop').isVisible(), true);
    await page.locator('#bs-d-min').fill('500');
    await page.locator('#bs-d-max').fill('100');
    assert.equal(await page.locator('#bs-sheet-apply').isDisabled(), true, 'Invalid min>max must disable apply');
    await page.locator('#bs-d-max').fill('6000');
    assert.equal(await page.locator('#bs-sheet-apply').isDisabled(), false);
    await page.locator('#bs-sheet-apply').click();
    assert.equal(await page.locator('#bill-search [data-bs-open-record]').count(), 1);
    const travelMeta = await page.locator('[data-bs-open-record="3"] .bs-bill-meta').textContent();
    assert.equal(travelMeta.includes('00:00'), false, 'timeExplicit=false must omit 00:00');
    assert.equal(await page.locator('[data-bs-open-record="3"] .bs-inline-tag').textContent(), '#报销');

    // 5. State persistence & restore
    const saved = await page.evaluate(() => LedgerUI.getState());
    assert.equal(saved.page, 'bill-search');
    await page.evaluate(s => restoreState(s), saved);
    assert.equal(await page.evaluate(() => page), 'bill-search');
    assert.equal(await page.locator('#bill-search [data-bs-open-record]').count(), 1);

    // 6. Open record detail over #bill-search and delete updates results live
    await page.locator('[data-bs-open-record="2"]').count(); // currently filtered to >=500 (id=3)
    await page.locator('#bs-reset-top').click();
    assert.equal(await page.locator('#bill-search').getAttribute('data-bs-mode'), 'hub');
    await page.locator('[data-bs-view-all]').click();
    assert.equal(await page.locator('#bill-search [data-bs-open-record]').count(), 4);
    await page.locator('[data-bs-sort="AMOUNT_DESC"]').click();
    const firstRecordId = await page.locator('#bill-search [data-bs-open-record]').first().getAttribute('data-bs-open-record');
    assert.equal(firstRecordId, '3', 'AMOUNT_DESC sort puts 4850.00 first');

    await page.locator('[data-bs-open-record="2"]').click();
    await page.evaluate(() => deleteEntry(2, false));
    assert.equal(await page.evaluate(() => page), 'bill-search');
    assert.equal(await page.locator('#bill-search [data-bs-open-record]').count(), 3);

    // 7. Hardware back returns Hub -> #ledger, and openAdvancedSearchDialog routes to #bill-search
    await page.evaluate(() => LedgerUI.back());
    assert.equal(await page.evaluate(() => page), 'ledger');
    await page.evaluate(() => window.NextGenGrowth.openAdvancedSearchDialog());
    assert.equal(await page.evaluate(() => page), 'bill-search');
    assert.equal(await page.locator('#bill-search').getAttribute('data-bs-mode'), 'results');

    // 8. Narrow 320px & Large-text zero horizontal overflow
    await page.setViewportSize({ width: 320, height: 740 });
    const overflow320 = await page.evaluate(() => document.getElementById('bill-search').scrollWidth - document.getElementById('bill-search').clientWidth);
    assert.equal(overflow320, 0, 'Zero horizontal overflow at 320px');

    await page.setViewportSize({ width: 393, height: 852 });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '150%';
      LedgerUI.event('fontScale', 1.5);
    });
    const overflowLarge = await page.evaluate(() => document.getElementById('bill-search').scrollWidth - document.getElementById('bill-search').clientWidth);
    assert.equal(overflowLarge, 0, 'Zero horizontal overflow at true 150% textZoom + fontScale 1.5');

    assert.deepEqual(errors, []);
    console.log('PASS: bill-search dedicated module functional, state, sort, drill-down & responsive verification');
  } finally {
    await browser.close();
  }
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
