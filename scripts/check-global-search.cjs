'use strict';
// Regression check for Theme-2 Global Search (#global-search) across 12 key functional & UI contracts.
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
      const now = Date.now();
      const octMs = new Date(2026, 9, 15, 12, 30).getTime();
      const midnightMs = new Date(2026, 10, 18, 0, 0).getTime();

      const curMonthRows = Array.from({ length: 22 }, (_, i) => ({
        id: i + 1,
        uid: `u-${i + 1}`,
        merchant: i === 0 ? '瑞幸咖啡' : i === 1 ? "McDonald's" : i === 2 ? '纪念旅行' : `日常商户${i}`,
        category: i < 4 ? '餐饮' : i === 5 ? '居住' : '购物',
        subCategory: i === 0 ? '咖啡茶饮' : i === 6 ? '数码电器' : '',
        note: i === 0 ? '生椰拿铁 #早八提神' : i === 1 ? "McDonald's 早餐" : i === 2 ? '机票垫付 #秋日旅行' : '',
        amountCents: i === 0 ? 1850 : i === 2 ? 485000 : i === 5 ? 320000 : 2500,
        direction: 'EXPENSE',
        occurredAt: i === 2 ? midnightMs : (now - i * 3600000),
        timeExplicit: i !== 2,
        state: 'POSTED',
        source: i === 0 ? 'OCR' : 'MANUAL',
        origin: i === 3 ? 'payment_auto:wechat' : '',
        captureMode: i === 3 ? 'page' : '',
        hasScreenshot: i === 0 || i === 2,
        reimburseStatus: i === 2 ? 'PENDING' : 'NONE',
        bookUid: null,
        bookName: '日常账本',
      }));

      const manyRows = Array.from({ length: 235 }, (_, k) => ({
        id: 200 + k,
        uid: `u-hist-${k}`,
        merchant: `历史餐饮${k}`,
        category: '餐饮',
        subCategory: '三餐',
        note: k === 0 ? '#年度常客' : '',
        amountCents: 2000,
        direction: 'EXPENSE',
        occurredAt: octMs - k * 60000,
        timeExplicit: true,
        state: 'POSTED',
        source: 'MANUAL',
        origin: '',
        captureMode: '',
        hasScreenshot: false,
        reimburseStatus: 'NONE',
        bookUid: null,
        bookName: '日常账本',
      }));

      const allDbRows = [
        ...curMonthRows,
        {
          id: 101,
          uid: 'u-101',
          merchant: '上月携程酒店',
          category: '交通',
          subCategory: '高铁机票',
          note: '出差住宿 #差旅',
          amountCents: 68850,
          direction: 'EXPENSE',
          occurredAt: octMs,
          timeExplicit: true,
          state: 'POSTED',
          source: 'IMAGE',
          origin: '',
          captureMode: '',
          hasScreenshot: true,
          reimburseStatus: 'PENDING',
          bookUid: 'book-travel',
          bookName: '差旅账本',
        },
        ...manyRows,
      ];

      let rev = 1;
      window.LedgerNative = {
        appearanceTheme() { return 'theme-2'; },
        snapshotFirst() {
          return JSON.stringify({
            ok: true,
            dataRevision: String(rev),
            viewKey: 'v' + rev,
            records: curMonthRows,
            ledgerView: {
              hasMore: false,
              summary: {
                totals: { expense: 850000, expenseCount: curMonthRows.length, income: 0, incomeCount: 0 },
                plans: {
                  month: '2026-11',
                  book: 'default',
                  budget: 800000,
                  budgetSpent: 365000,
                  reviewCount: 0,
                  reimbursement: { pendingCount: 1, pendingAmountCents: 485000 },
                  goals: [{ id: 1, name: '旅行基金', saved: 500000, target: 500000, icon: 'travel' }],
                  payments: [],
                },
              },
            },
            channels: { ocr: { enabled: true } },
            accounts: [{ id: 1, uid: 'acc-1', name: '招行储蓄卡', type: 'ASSET', kind: 'BANK_CARD', amountCents: 1200000, balanceCents: 1200000 }],
            automatic: { enabled: true, applications: [{ selected: true, installed: true }] },
            captureHealth: { enabled: true, ready: true },
          });
        },
        ledgerBooks() {
          return JSON.stringify({
            ok: true,
            books: [
              { uid: null, name: '日常账本', recordCount: 22, allTimeRecordCount: 257 },
              { uid: 'book-travel', name: '差旅账本', recordCount: 0, allTimeRecordCount: 15 },
            ],
          });
        },
        reimbursementPoolScoped(scope) {
          const items = allDbRows.filter(r => r.reimburseStatus === 'PENDING' && (scope === 'all' || !r.bookUid));
          return JSON.stringify({ ok: true, items });
        },
        askLedgerBills(raw) {
          const req = JSON.parse(raw);
          const q = (req.query || '').trim().toLowerCase();
          let pool = allDbRows.filter(r => req.allBooks ? true : !r.bookUid);
          if (req.includePopularTags) {
            return JSON.stringify({
              ok: true,
              offset: 0,
              nextOffset: 0,
              hasMore: false,
              popularTags: ['#早八提神', '#秋日旅行', '#年度常客'],
              summary: { matchedCount: 0, totalExpenseCents: 0, totalIncomeCents: 0 },
              items: [],
            });
          }
          if (req.lensMinAmountCents != null) pool = pool.filter(r => r.amountCents >= req.lensMinAmountCents);
          if (req.lensMaxAmountCents != null) pool = pool.filter(r => r.amountCents <= req.lensMaxAmountCents);
          if (req.lensOnlyWithScreenshot) pool = pool.filter(r => r.hasScreenshot);
          if (req.lensOnlyReimbursePending) pool = pool.filter(r => r.reimburseStatus === 'PENDING');
          if (req.lensCategory) pool = pool.filter(r => `${r.category} ${r.subCategory}`.includes(req.lensCategory));
          if (req.lensTag) pool = pool.filter(r => r.note.includes(req.lensTag));
          if (q) {
            const cleanKw = q.replace(/花了多少|汇总/g, '').trim();
            if (cleanKw) {
              pool = pool.filter(r => {
                const hay = `${r.merchant} ${r.category} ${r.subCategory} ${r.note}`.toLowerCase();
                if (hay.includes(cleanKw)) return true;
                if (/^\d{1,7}(?:\.\d{1,2})?$/.test(cleanKw)) {
                  const fixed = (r.amountCents / 100).toFixed(2);
                  return cleanKw.includes('.') ? fixed.startsWith(cleanKw) : fixed.split('.')[0] === cleanKw;
                }
                return false;
              });
            }
          }
          if (req.sortOrder === 'AMOUNT_DESC') pool.sort((a, b) => b.amountCents - a.amountCents);
          else pool.sort((a, b) => b.occurredAt - a.occurredAt || b.id - a.id);

          const offset = req.offset || 0;
          const limit = req.limit || 200;
          const slice = pool.slice(offset, offset + limit);
          const expSum = pool.filter(r => r.direction !== 'INCOME').reduce((s, r) => s + r.amountCents, 0);
          const isAsk = q.includes('多少') || q.includes('汇总');
          return JSON.stringify({
            ok: true,
            query: req.query,
            intent: isAsk ? 'ASK_STATS' : 'KEYWORD_SEARCH',
            isAskStats: isAsk,
            allBooks: !!req.allBooks,
            activeBookName: '日常账本',
            direction: 'EXPENSE',
            chips: [],
            summary: {
              matchedCount: pool.length,
              expenseCount: pool.length,
              incomeCount: 0,
              totalExpenseCents: expSum,
              totalIncomeCents: 0,
              totalRefundedCents: 0,
              primaryTotalCents: expSum,
              avgAmountCents: pool.length ? Math.round(expSum / pool.length) : 0,
              maxSingle: pool[0] ? { id: pool[0].id, merchant: pool[0].merchant, category: pool[0].category, amountCents: pool[0].amountCents, occurredAt: pool[0].occurredAt } : null,
            },
            distribution: { mode: 'NONE', buckets: [] },
            offset,
            nextOffset: offset + slice.length,
            hasMore: offset + slice.length < pool.length,
            items: slice,
          });
        },
        recordDetails(id) {
          const r = allDbRows.find(x => x.id === Number(id));
          if (!r) return JSON.stringify({ ok: false, error: 'not found' });
          return JSON.stringify({ ok: true, record: r, rawText: '', history: [] });
        },
        delete(id) {
          rev++;
          const i1 = curMonthRows.findIndex(x => x.id === Number(id));
          if (i1 >= 0) curMonthRows.splice(i1, 1);
          const i2 = allDbRows.findIndex(x => x.id === Number(id));
          if (i2 >= 0) allDbRows.splice(i2, 1);
          return JSON.stringify({ ok: true });
        },
        cloudState() { return JSON.stringify({ loggedIn: false }); },
        remember() {},
        setHomeChrome() {},
      };
    });

    const indexPath = path.resolve(__dirname, '../app/src/main/assets/web/index.html');
    await page.goto(pathToFileURL(indexPath).href);
    await page.evaluate(() => document.fonts.ready);

    await page.evaluate(() => {
      const assertEq = (actual, expected, msg) => {
        if (actual !== expected) throw new Error(`${msg}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
      };
      ThemeTwoGlobalSearch.open({ returnPage: 'home' });

      document.querySelector('[data-gs-lens="feat"]').click();
      document.querySelector('[data-gs-feat="PHOTO"]').click();
      assertEq(document.querySelectorAll('.gs-sheet [data-gs-open-rec]').length, 2, 'PHOTO filter in current book');

      document.querySelector('[data-gs-lens="books"]').click();
      assertEq(document.querySelectorAll('.gs-sheet [data-gs-open-rec]').length, 3, 'Cross-book PHOTO filter');

      document.querySelector('[data-gs-lens-reset]').click();
      document.querySelector('[data-gs-cat="居住"]').click();
      assertEq(document.querySelectorAll('.gs-sheet [data-gs-open-rec]').length, 1, '居住 category filter');
      document.querySelector('[data-gs-lens-reset]').click();

      const input = document.getElementById('gs-input');
      input.value = '高铁机票';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      assertEq(document.querySelectorAll('.gs-sheet [data-gs-open-rec]').length, 1, 'subcategory search');
      if (!document.querySelector('[data-gs-open-rec="101"] .gs-hit-sub').textContent.includes('交通 · 高铁机票')) {
        throw new Error('subCategory label missing');
      }

      input.value = '688.5';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      assertEq(document.querySelectorAll('.gs-sheet [data-gs-open-rec]').length, 1, 'numeric amount search');

      input.value = '早餐';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const mcdText = document.querySelector('[data-gs-open-rec="2"] .gs-hit-sub').textContent;
      if (!mcdText.includes("McDonald's 早餐") || mcdText.includes('#39')) {
        throw new Error('apostrophe entity corrupted: ' + mcdText);
      }

      input.value = '旅行';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      assertEq(document.querySelector('[data-gs-open-rec="3"] .gs-tag-inline')?.textContent, '#秋日旅行', 'intact hashtag');
      if (document.querySelector('.gs-obj-stage').textContent.includes('缺原图')) {
        throw new Error('reimbursement with screenshot falsely marked 缺原图');
      }

      input.value = '差旅';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      if (!document.getElementById('gs-body').textContent.includes('15 笔')) {
        throw new Error('multi-book allTimeRecordCount missing');
      }

      document.querySelector('[data-gs-lens="books"]').click();
      input.value = '瑞幸';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const luckinRow = document.querySelector('[data-gs-open-rec="1"]');
      assertEq(luckinRow.querySelector('.gs-amt-sub').textContent, '摇一摇', 'OCR source label');
      if (!luckinRow.textContent.includes('小票')) throw new Error('小票 badge missing');

      input.value = '纪念旅行';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      if (document.querySelector('[data-gs-open-rec="3"] .gs-hit-sub').textContent.includes('00:00')) {
        throw new Error('timeExplicit=false should omit 00:00');
      }

      input.value = '餐饮花了多少';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      assertEq(document.querySelector('[data-gs-tab="bill"]').textContent.trim(), '账单 239', 'segmented bar full count');
      assertEq(document.querySelector('.gs-sheet .gs-micro-tag.is-peach').textContent.trim(), '239 笔', 'sheet full count');
      for (let step = 0; step < 6; step++) document.querySelector('[data-gs-more-bills]')?.click();
      assertEq(document.querySelectorAll('.gs-sheet [data-gs-open-rec]').length, 239, 'pagination past 200');

      input.value = '瑞幸';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('[data-gs-open-rec="1"]').click();
      deleteEntry(1, false);
      assertEq(Boolean(document.querySelector('[data-gs-open-rec="1"]')), false, 'deleted bill removed');

      document.getElementById('gs-clear').click();
      [...document.querySelectorAll('.gs-dir-cell')].find(b => b.textContent.includes('灵动胶囊')).click();
      restoreState(LedgerUI.getState());
      LedgerUI.back();
      assertEq(page, 'global-search', 'recognition-settings back');

      const histBefore = JSON.parse(localStorage.getItem('ledger.t2.globalSearchHistory.v1'))[0];
      document.querySelector('[data-gs-history-idx="0"]').click();
      const histAfter = JSON.parse(localStorage.getItem('ledger.t2.globalSearchHistory.v1'))[0];
      assertEq(histAfter.icon, histBefore.icon, 'history icon preserved');
      assertEq(histAfter.kind, '功能', 'history kind preserved');

      input.value = '隐私锁';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('.gs-cmd-main .gs-cmd-title').click();
      assertEq(page, 'privacy-lock', 'spotlight title click');
      LedgerUI.back();
      assertEq(page, 'global-search', 'privacy-lock back');

      [...document.querySelectorAll('.gs-cmd-sub-btn')].find(b => b.textContent.includes('数据与本机隐私')).click();
      assertEq(page, 'data-privacy', 'data-privacy open');
      LedgerUI.back();
      assertEq(page, 'global-search', 'data-privacy back');
    });

    await page.setViewportSize({ width: 320, height: 740 });
    const narrow = await page.evaluate(() => {
      document.getElementById('gs-clear').click();
      const grid = document.querySelector('.gs-dir-grid');
      return {
        cols: getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length,
        overflow: document.getElementById('global-search').scrollWidth - document.getElementById('global-search').clientWidth,
      };
    });
    assert.equal(narrow.cols, 1);
    assert.equal(narrow.overflow, 0);
    assert.deepEqual(errors, []);
    console.log('PASS: global-search 12-point contract & narrow viewport verification');
  } finally {
    await browser.close();
  }
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
