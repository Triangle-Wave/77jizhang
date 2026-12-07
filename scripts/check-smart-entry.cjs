'use strict';
// Regression check for Theme-2 Smart Quick Entry & Quick Capsules (#smart-entry)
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
    page.on('pageerror', e => {
      console.error('PAGEERROR:', e.stack || e.message);
      errors.push(e.stack || e.message);
    });
    await page.route('https://**', r => r.abort());

    await page.addInitScript(() => {
      try {
        localStorage.setItem('ledger.theme', 'theme-2');
        localStorage.setItem('ledger.firstUse.completed', '1');
      } catch (_) {}
      const now = Date.now();
      const templates = [
        { id: 1, title: '地铁通勤', merchant: '地铁', amountCents: 400, direction: 'EXPENSE', category: '交通', subCategory: '公共交通', note: '', reimbursePending: false, useCount: 18 },
        { id: 2, title: '工作简餐', merchant: '工作简餐', amountCents: 1800, direction: 'EXPENSE', category: '餐饮', subCategory: '三餐', note: '', reimbursePending: false, useCount: 12 },
      ];
      const submittedSingle = [];
      const submittedBatches = [];
      window.__testState = { templates, submittedSingle, submittedBatches };

      const mockNative = {
        appearanceTheme: () => 'theme-2',
        firstUseState: () => JSON.stringify({ completed: true }),
        cloudState: () => JSON.stringify({ loggedIn: false }),
        snapshotFirst: () => JSON.stringify({
          ok: true,
          dataRevision: '1',
          viewKey: 'v1',
          records: [],
          accounts: [],
          automatic: { enabled: true, applications: [] },
          channels: { ocr: { enabled: false, permitted: false } },
          captureHealth: { enabled: true, permitted: true, ready: true },
          customCategories: { expense: [], income: [] },
          subcategories: {
            expense: {
              '餐饮': ['三餐', '咖啡茶饮', '外卖零食', '聚餐请客', '烧烤夜宵'],
              '交通': ['公共交通', '打车', '高铁机票'],
              '娱乐': ['数码电器', '影音会员', '游戏周边'],
            },
            income: {
              '工资': ['底薪绩效', '年终奖金'],
            },
          },
          ledgerView: {
            hasMore: false,
            summary: {
              month: '2026-11',
              totals: { expense: 97100, income: 800000, expenseCount: 5, incomeCount: 1 },
              categories: [],
              days: [],
              plans: { month: '2026-11', book: 'default', budget: 800000, budgetSpent: 97100, reviewCount: 0, goals: [], payments: [] },
            },
          },
          activeBookUid: null,
          activeBookName: '日常账本',
          activeBookIcon: 'daily',
          booksCount: 2,
        }),
        snapshot: () => JSON.stringify({
          records: [],
          accounts: [],
          automatic: { enabled: true, applications: [] },
          channels: { ocr: { enabled: false, permitted: false } },
          captureHealth: { enabled: true, permitted: true, ready: true },
          customCategories: { expense: [], income: [] },
          subcategories: {
            expense: {
              '餐饮': ['三餐', '咖啡茶饮', '外卖零食', '聚餐请客', '烧烤夜宵'],
              '交通': ['公共交通', '打车', '高铁机票'],
              '娱乐': ['数码电器', '影音会员', '游戏周边'],
            },
            income: {
              '工资': ['底薪绩效', '年终奖金'],
            },
          },
          summary: {
            month: '2026-11',
            totals: { expense: 97100, income: 800000, expenseCount: 5, incomeCount: 1 },
            categories: [],
            days: [],
            plans: { budget: { amount: 800000 }, goals: [], payments: [] },
          },
          activeBookUid: null,
          activeBookName: '日常账本',
          activeBookIcon: 'daily',
          booksCount: 2,
        }),
        ledgerBooks: () => JSON.stringify({
          ok: true,
          activeBookUid: null,
          books: [
            { uid: null, name: '日常账本', icon: 'daily', recordCount: 5 },
            { uid: 'b-travel', name: '差旅账本', icon: 'travel', recordCount: 2 },
          ],
        }),
        safeToSpendOverview: () => JSON.stringify({
          ok: true,
          todayRemainingCents: 81566,
          dailyAllowanceCents: 26666,
        }),
        quickEntryTemplates: () => JSON.stringify({
          ok: true,
          templates: [...templates],
          suggestions: [],
        }),
        saveQuickEntryTemplate: json => {
          const obj = JSON.parse(json);
          const id = templates.length + 10;
          templates.unshift({
            id,
            title: obj.title,
            merchant: obj.merchant,
            amountCents: obj.amountCents,
            direction: obj.direction,
            category: obj.category,
            subCategory: obj.subCategory || '',
            note: obj.note || '',
            reimbursePending: Boolean(obj.reimbursePending),
            useCount: 0,
          });
          return JSON.stringify({ ok: true, id });
        },
        deleteQuickEntryTemplate: id => {
          const idx = templates.findIndex(t => t.id === Number(id));
          if (idx >= 0) templates.splice(idx, 1);
          return JSON.stringify({ ok: true });
        },
        parseQuickEntry: json => {
          const { text, rates } = JSON.parse(json);
          const s = String(text || '').trim();
          if (!s) return JSON.stringify({ ok: false, error: '请输入内容' });
          if (s.includes('包子') && s.includes('地铁')) {
            const entries = [
              { merchant: '早饭包子', amountCents: 850, direction: 'EXPENSE', category: '餐饮', subCategory: '三餐', originalCurrency: null, originalAmountText: null, appliedRate: null, tags: ['通勤'], reimbursePending: false, composedNote: '#通勤', occurredAt: now, timeLabel: '今天 08:00' },
              { merchant: '地铁', amountCents: 400, direction: 'EXPENSE', category: '交通', subCategory: '公共交通', originalCurrency: null, originalAmountText: null, appliedRate: null, tags: ['通勤'], reimbursePending: false, composedNote: '#通勤', occurredAt: now, timeLabel: '今天' },
            ];
            return JSON.stringify({ ok: true, ...entries[0], isBatch: true, entryCount: 2, entries });
          }
          const fxM = s.match(/(\d+(?:\.\d+)?)\s*(USD|HKD|USDT)/i);
          if (fxM) {
            const code = fxM[2].toUpperCase();
            const rate = Number((rates && rates[code]) || (code === 'HKD' ? 0.93 : 7.24));
            const cents = Math.round(Number(fxM[1]) * rate * 100);
            const item = {
              merchant: 'ChatGPT Plus',
              amountCents: cents,
              direction: 'EXPENSE',
              category: '娱乐',
              subCategory: '数码电器',
              originalCurrency: code,
              originalAmountText: fxM[1],
              appliedRate: rate,
              tags: ['AI'],
              reimbursePending: /待报销/.test(s),
              composedNote: `原币 ${fxM[1]} ${code} · #AI`,
              occurredAt: now - 86400000,
              timeLabel: /昨天/.test(s) ? '昨天' : '今天',
            };
            return JSON.stringify({ ok: true, ...item, isBatch: false, entryCount: 1, entries: [item] });
          }
          if (/火锅|238|二百三十八/.test(s)) {
            const item = {
              merchant: '晚饭火锅',
              amountCents: 23850,
              direction: 'EXPENSE',
              category: '餐饮',
              subCategory: '三餐',
              originalCurrency: null,
              originalAmountText: null,
              appliedRate: null,
              tags: s.includes('#聚餐') ? ['聚餐'] : [],
              reimbursePending: /待报销/.test(s),
              composedNote: '',
              occurredAt: now - 86400000,
              timeLabel: '昨天 19:00',
            };
            return JSON.stringify({ ok: true, ...item, isBatch: false, entryCount: 1, entries: [item] });
          }
          return JSON.stringify({ ok: false, error: '尚未识别到金额' });
        },
        submitQuickEntry: json => {
          submittedSingle.push(JSON.parse(json));
          return JSON.stringify({ ok: true, recordId: 901, recordUid: 'u-901' });
        },
        submitQuickEntryBatch: json => {
          const parsed = JSON.parse(json);
          submittedBatches.push(parsed.entries);
          return JSON.stringify({ ok: true, count: parsed.entries.length, recordIds: [902, 903] });
        },
        remember: () => {},
        setHomeChrome: () => {},
        holdEntryViewport: () => {},
        performHaptic: () => {},
      };
      window.native = mockNative;
      window.LedgerNative = mockNative;
    });

    const indexUrl = pathToFileURL(path.resolve(__dirname, '../app/src/main/assets/web/index.html')).href;
    await page.goto(indexUrl, { waitUntil: 'load' });
    await page.waitForSelector('#home.mobile-active');

    // 1. Open Manual Panel -> Click "一句话/外币" -> Enters standalone #smart-entry section (NO legacy dialog!)
    await page.click('#manual-add');
    await page.waitForSelector('#manual-panel:not([hidden])', { timeout: 4000 });
    await page.click('#manual-smart-trigger');
    const diag = await page.evaluate(() => {
      const se = document.getElementById('smart-entry');
      const cs = se ? getComputedStyle(se) : null;
      return {
        theme: window.LedgerThemes?.current?.(),
        hasSe: Boolean(se),
        cls: se?.className,
        inert: se?.hasAttribute('inert'),
        display: cs?.display,
        visibility: cs?.visibility,
        w: se?.offsetWidth,
        h: se?.offsetHeight,
        parentCls: se?.parentElement?.className,
        parentDisplay: se?.parentElement ? getComputedStyle(se.parentElement).display : null,
      };
    });
    if (!diag.w || !diag.h) console.error('DIAG:', JSON.stringify(diag));
    await page.waitForSelector('#smart-entry.mobile-active', { timeout: 4000 });
    const legacyDlg = await page.$('#smart-entry-dialog[open]');
    assert.equal(legacyDlg, null, 'Theme 2 must not open legacy centered dialog');

    // 2. Back button returns to Manual Panel when opened from Manual Panel
    await page.click('#se-back');
    await page.waitForSelector('#manual-panel:not([hidden])');

    // 3. Click "管理模板" from Manual Panel -> Enters #smart-entry on capsules tab
    await page.click('#manual-quick-manage');
    await page.waitForSelector('#smart-entry.mobile-active');
    assert.equal(await page.getAttribute('#se-tab-capsules', 'aria-selected'), 'true');

    // Add a new capsule via Q-sticker maker
    await page.click('[data-maker-cat="餐饮"]');
    await page.fill('#se-maker-name', '下午茶拿铁');
    await page.fill('#se-maker-amt', '16.50');
    await page.click('#se-maker-form .se-maker-submit');
    await page.waitForFunction(() => document.getElementById('se-cap-count')?.textContent === '3');

    // Switch to smart tab -> Idle 2x2 inspiration grid visible
    await page.click('#se-tab-smart');
    const sampleCount = await page.locator('#smart-entry .se-ch-cell').count();
    assert.equal(sampleCount, 4, 'Idle ticket should display 2x2 inspiration cells');

    // 4. Click FX sample -> Renders live single receipt + FX ribbon + bare currency strip
    await page.click('[data-se-sample="2"]');
    await page.waitForSelector('#smart-entry .se-fx-ribbon');
    const priceText = await page.textContent('#smart-entry .se-price-split');
    assert.equal(priceText.trim(), '-¥144.80');

    // Switch currency via bare FX pill (USD -> HKD)
    await page.click('[data-se-fx-code="HKD"]');
    await page.waitForFunction(() => document.querySelector('#smart-entry .se-price-split')?.textContent?.includes('18.60'));

    // Inline category & subcategory drawer toggle + selection
    await page.click('[data-se-toggle-cat="0"]');
    await page.waitForSelector('#smart-entry .se-inline-drawer');
    await page.click('[data-se-pick-cat="餐饮"]');
    await page.click('[data-se-pick-sub="聚餐请客"]');
    const catPillText = await page.textContent('#smart-entry .se-cat-pill');
    assert.ok(catPillText.includes('餐饮 · 聚餐请客'), 'Inline drawer must update category and subcategory');

    // Commit single bill
    await page.click('#smart-submit');
    const singleCommitted = await page.evaluate(() => window.__testState.submittedSingle);
    assert.equal(singleCommitted.length, 1);
    assert.equal(singleCommitted[0].category, '餐饮');
    assert.equal(singleCommitted[0].subCategory, '聚餐请客');

    // 5. Voice multi-bill result -> Renders unified hairline batch table & commits batch
    await page.evaluate(() => {
      window.PersonalFinanceSuite.onVoiceResult({
        ok: true,
        transcript: '早饭包子八块五，地铁四块 #通勤',
        parsed: { entryCount: 2 },
      });
    });
    await page.waitForSelector('#smart-entry.mobile-active .se-batch-list');
    assert.equal(await page.locator('#smart-entry .se-b-item').count(), 2);
    await page.click('#smart-submit');
    const batchCommitted = await page.evaluate(() => window.__testState.submittedBatches);
    assert.equal(batchCommitted.length, 1);
    assert.equal(batchCommitted[0].length, 2);

    // 6. Narrow 320px, Landscape 780x360, and Large-Text overflow verification
    await page.evaluate(() => window.ThemeTwoSmartEntry.open({ tab: 'smart', clear: true }));
    for (const vp of [{ width: 320, height: 680 }, { width: 780, height: 360 }]) {
      await page.setViewportSize(vp);
      const overflow = await page.evaluate(() => {
        const sc = document.getElementById('se-scroll');
        return sc.scrollWidth > sc.clientWidth + 1 || document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
      });
      assert.equal(overflow, false, `Horizontal overflow detected at ${vp.width}x${vp.height}`);
    }
    await page.setViewportSize({ width: 393, height: 852 });
    await page.evaluate(() => document.body.classList.add('large-text'));
    const largeOverflow = await page.evaluate(() => {
      const sc = document.getElementById('se-scroll');
      return sc.scrollWidth > sc.clientWidth + 1;
    });
    assert.equal(largeOverflow, false, 'Horizontal overflow detected in large-text mode');

    assert.deepEqual(errors, [], `Unexpected page errors: ${errors.join('\n')}`);
    console.log('PASS: check-smart-entry.cjs');
  } finally {
    await browser.close();
  }
})();
