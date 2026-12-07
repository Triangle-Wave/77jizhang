'use strict';
// Synthetic browser verification for 弹性两级分类树 (Screens 01, 02, 03) at 320px and 393px.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const REPO_ROOT = path.resolve(__dirname, '..');
const WEB_ROOT = path.resolve(REPO_ROOT, 'app/src/main/assets/web');
const SHOT_DIR = process.env.UI_REVIEW_OUT_DIR || '';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

function startWebServer() {
  const server = http.createServer((req, res) => {
    const cleanUrl = decodeURIComponent((req.url || '/').split('?')[0]);
    const rel = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
    const file = path.resolve(WEB_ROOT, rel);
    if (!file.startsWith(WEB_ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404);
      res.end();
      return;
    }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(fs.readFileSync(file));
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function buildFixture() {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const pad = n => String(n).padStart(2, '0');
  const curMonth = `${y}-${pad(m)}`;
  const atDay = (day, h = 12, min = 0) => new Date(y, m - 1, Math.min(20, day), h, min, 0, 0).getTime();

  const rows = [
    { id: 1, uid: 'u-1', bookUid: null, merchant: '食堂午餐', category: '餐饮', subCategory: '三餐', amountCents: 70000, direction: 'EXPENSE', occurredAt: atDay(10, 12, 10), note: '#工作日', state: 'POSTED', source: 'MANUAL' },
    { id: 2, uid: 'u-2', bookUid: null, merchant: '瑞幸咖啡', category: '餐饮', subCategory: '咖啡茶饮', amountCents: 35000, direction: 'EXPENSE', occurredAt: atDay(11, 9, 30), note: '生椰拿铁 #下午茶', state: 'POSTED', source: 'OCR' },
    { id: 3, uid: 'u-3', bookUid: null, merchant: '聚餐火锅', category: '餐饮', subCategory: '聚餐', amountCents: 23800, direction: 'EXPENSE', occurredAt: atDay(12, 19, 20), note: '#聚餐', state: 'POSTED', source: 'MANUAL' },
    { id: 4, uid: 'u-4', bookUid: null, merchant: '水果捞', category: '餐饮', subCategory: '外卖水果', amountCents: 11200, direction: 'EXPENSE', occurredAt: atDay(13, 15, 0), note: '', state: 'POSTED', source: 'OCR' },
    { id: 5, uid: 'u-5', bookUid: null, merchant: '链家房租', category: '居住', subCategory: '房租房贷', amountCents: 110000, direction: 'EXPENSE', occurredAt: atDay(1, 10, 0), note: '', state: 'POSTED', source: 'MANUAL' },
    { id: 6, uid: 'u-6', bookUid: null, merchant: '杭州地铁', category: '交通', subCategory: '公共交通', amountCents: 54000, direction: 'EXPENSE', occurredAt: atDay(6, 8, 40), note: '', state: 'POSTED', source: 'OCR' },
    { id: 7, uid: 'u-7', bookUid: null, merchant: '山姆超市', category: '购物', subCategory: '', amountCents: 44000, direction: 'EXPENSE', occurredAt: atDay(7, 17, 15), note: '', state: 'POSTED', source: 'OCR' },
    { id: 8, uid: 'u-8', bookUid: null, merchant: '腾讯视频', category: '娱乐', subCategory: '影音会员', amountCents: 26000, direction: 'EXPENSE', occurredAt: atDay(8, 20, 0), note: '', state: 'POSTED', source: 'MANUAL' },
    { id: 9, uid: 'u-9', bookUid: null, merchant: '科技公司', category: '工资', subCategory: '基本薪资', amountCents: 1200000, direction: 'INCOME', occurredAt: atDay(5, 18, 0), note: '', state: 'POSTED', source: 'MANUAL' },
  ];

  const presets = {
    expense: {
      '餐饮': ['三餐', '咖啡茶饮', '外卖水果', '聚餐'],
      '交通': ['公共交通', '打车', '高铁机票', '养车加油'],
      '购物': ['日用百货', '数码电器', '美妆护肤'],
      '居住': ['房租房贷', '水电燃气', '物业宽带'],
      '娱乐': ['影音会员', '游戏周边', '运动演出'],
      '服饰': ['日常穿搭', '鞋靴箱包'],
      '医疗': ['门诊挂号', '常备药品', '体检齿科'],
      '日用': ['居家清洁', '个护纸品'],
    },
    income: {
      '工资': ['基本薪资', '奖金绩效', '兼职副业'],
      '投资': ['理财收益', '股息分红'],
    },
  };

  return { curMonth, rows, presets };
}

async function runForViewport(browser, viewportWidth, viewportHeight) {
  const context = await browser.newContext({
    viewport: { width: viewportWidth, height: viewportHeight },
    deviceScaleFactor: 2,
  });
  const fixture = buildFixture();

  await context.addInitScript(data => {
    localStorage.setItem('ledger.theme', 'theme-2');
    const clone = v => JSON.parse(JSON.stringify(v));
    const rows = clone(data.rows);
    const subcategories = clone(data.presets);
    const customCategories = { expense: [], income: [] };
    const choices = {};
    const order = { expense: [], income: [] };
    const rules = [
      { merchantKey: 'k1', merchantName: '瑞幸咖啡', category: '餐饮', subCategory: '咖啡茶饮', matchMode: 'EXACT', updatedAt: Date.now(), matchingBillCount: 1 },
    ];
    let nextId = 100;
    let rev = 1;
    let remembered = '';
    const toYm = ms => {
      const d = new Date(ms);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    };

    const statsCategories = (dir, period) => {
      const map = new Map();
      for (const r of rows) {
        if (r.state !== 'POSTED' || r.direction !== dir) continue;
        if (period.length === 4 ? !toYm(r.occurredAt).startsWith(period + '-') : toYm(r.occurredAt) !== period) continue;
        const c = map.get(r.category) || { name: r.category, amountCents: 0, count: 0, subMap: new Map() };
        c.amountCents += r.amountCents;
        c.count += 1;
        const rawSub = String(r.subCategory || '').trim();
        const s = c.subMap.get(rawSub) || { rawName: rawSub, amountCents: 0, count: 0 };
        s.amountCents += r.amountCents;
        s.count += 1;
        c.subMap.set(rawSub, s);
        map.set(r.category, c);
      }
      const total = [...map.values()].reduce((acc, x) => acc + x.amountCents, 0);
      return [...map.values()].map(c => {
        const hasSub = [...c.subMap.keys()].some(Boolean);
        const subs = hasSub ? [...c.subMap.values()].map(s => ({
          name: s.rawName || '未细分',
          rawName: s.rawName,
          isDirectParent: !s.rawName,
          amountCents: s.amountCents,
          count: s.count,
          sharePct: c.amountCents > 0 ? Math.round((s.amountCents * 1000) / c.amountCents) / 10 : 0,
        })).sort((a, b) => b.amountCents - a.amountCents) : [];
        return {
          name: c.name,
          amountCents: c.amountCents,
          count: c.count,
          sharePct: total > 0 ? Math.round((c.amountCents * 1000) / total) / 10 : 0,
          prevAmountCents: 0,
          deltaCents: c.amountCents,
          deltaPct: null,
          attribution: null,
          subcategories: subs,
        };
      }).sort((a, b) => b.amountCents - a.amountCents);
    };

    window.LedgerNative = {
      appearanceTheme: () => 'theme-2',
      setAppearanceTheme: () => JSON.stringify({ ok: true, current: 'theme-2' }),
      cloudState: () => JSON.stringify({ loggedIn: false, vipActive: true }),
      setHomeChrome: () => {},
      holdEntryViewport: () => {},
      performHaptic: () => {},
      hapticStep: () => {},
      remember: s => { remembered = s; },
      savedState: () => remembered || '',
      snapshotFirst: (month, query, dir) => {
        const expSum = rows.filter(r => toYm(r.occurredAt) === month && r.direction === 'EXPENSE').reduce((s, r) => s + r.amountCents, 0);
        const incSum = rows.filter(r => toYm(r.occurredAt) === month && r.direction === 'INCOME').reduce((s, r) => s + r.amountCents, 0);
        const filtered = rows.filter(r => r.direction === dir && (!query || (r.merchant + r.category + r.subCategory + r.note).includes(query)));
        return JSON.stringify({
          ok: true,
          version: '0.6.0-test',
          dataRevision: String(rev),
          viewKey: `${month}:${dir}:${rev}`,
          records: filtered,
          recognitionTasks: [],
          channels: { ocr: { enabled: false, permitted: false } },
          accounts: [],
          bankOptions: [],
          customCategories,
          subcategories,
          categoryIcons: { book: 'default', choices, order },
          ledgerView: {
            hasMore: false,
            summary: {
              month,
              activeBookUid: null,
              postedCount: rows.length,
              totals: { expense: expSum, income: incSum, expenseCount: 8, incomeCount: 1 },
              categories: [],
              plans: { book: 'default', budget: { month, amount: 500000 }, fixed: [], goals: [] },
              days: [],
            },
          },
        });
      },
      recordDetails: id => {
        const r = rows.find(x => x.id === Number(id));
        return JSON.stringify(r ? { ok: true, record: r, rawText: '', history: [] } : { ok: false, error: '不存在' });
      },
      save: json => {
        const req = JSON.parse(json);
        const rec = {
          id: req.id || ++nextId,
          uid: `u-${nextId}`,
          bookUid: req.bookUid || null,
          merchant: req.merchant || req.category,
          category: req.category,
          subCategory: String(req.subCategory || ''),
          amountCents: Math.round(Number(req.amount) * 100),
          direction: req.direction || 'EXPENSE',
          occurredAt: req.occurredAt || Date.now(),
          note: req.note || '',
          state: 'POSTED',
          source: 'MANUAL',
        };
        if (req.id) {
          const idx = rows.findIndex(x => x.id === req.id);
          if (idx >= 0) rows[idx] = { ...rows[idx], ...rec };
        } else {
          rows.unshift(rec);
        }
        rev++;
        return JSON.stringify({ ok: true, id: rec.id });
      },
      manageSubcategory: json => {
        const req = JSON.parse(json);
        const type = req.type === 'income' ? 'income' : 'expense';
        const parent = String(req.parentCategory || '').trim();
        if (req.action === 'add') {
          subcategories[type][parent] = subcategories[type][parent] || [];
          if (!subcategories[type][parent].includes(req.name)) subcategories[type][parent].push(req.name);
        } else if (req.action === 'rename') {
          const list = subcategories[type][parent] || [];
          const idx = list.indexOf(req.oldName);
          if (idx >= 0) list[idx] = req.newName;
          for (const r of rows) {
            if (r.category === parent && r.subCategory === req.oldName) r.subCategory = req.newName;
          }
        } else if (req.action === 'delete') {
          subcategories[type][parent] = (subcategories[type][parent] || []).filter(x => x !== req.name);
        } else if (req.action === 'reset') {
          subcategories[type] = clone(data.presets[type]);
        } else if (req.action === 'reorder_parents' && Array.isArray(req.orderedNames)) {
          order[type] = [...req.orderedNames];
        }
        rev++;
        return JSON.stringify({ ok: true, subcategories, categoryIcons: { book: 'default', choices, order } });
      },
      saveThemeTwoCategory: json => {
        const req = JSON.parse(json);
        if (req.create && req.name && !customCategories[req.type].includes(req.name)) {
          customCategories[req.type].push(req.name);
        }
        if (req.id) choices[`${req.type}:${req.name}`] = req.id;
        rev++;
        return JSON.stringify({ ok: true, state: { book: 'default', choices, order } });
      },
      merchantCategoryRules: () => JSON.stringify({ ok: true, rules }),
      saveMerchantCategoryRule: json => {
        const req = JSON.parse(json);
        rules.push({
          merchantKey: `k-${rules.length + 1}`,
          merchantName: req.merchantName,
          category: req.category,
          subCategory: req.subCategory || '',
          matchMode: req.matchMode || 'EXACT',
          updatedAt: Date.now(),
          matchingBillCount: 1,
        });
        return JSON.stringify({ ok: true, updatedCount: 0 });
      },
      sameMerchantBillCount: () => JSON.stringify({ ok: true, count: 0 }),
      ledgerBooks: () => JSON.stringify({ ok: true, books: [{ uid: null, name: '日常账本', active: true }] }),
      quickEntryTemplates: () => JSON.stringify({
        ok: true,
        templates: [
          { id: 1, title: '地铁通勤', merchant: '地铁', amountCents: 400, direction: 'EXPENSE', category: '交通', subCategory: '公共交通' },
          { id: 2, title: '手冲拿铁', merchant: '瑞幸咖啡', amountCents: 1400, direction: 'EXPENSE', category: '餐饮', subCategory: '咖啡茶饮' },
        ],
        suggestions: [],
      }),
      statsInsights: json => {
        const req = JSON.parse(json);
        const period = req.period;
        const [py, pm] = period.split('-').map(Number);
        const monthsList = Array.from({ length: 6 }, (_, i) => {
          const d = new Date(py, (pm || 1) - 6 + i, 1);
          const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
          const expC = rows.filter(r => r.direction === 'EXPENSE' && toYm(r.occurredAt) === ym).reduce((s, r) => s + r.amountCents, 0);
          const incC = rows.filter(r => r.direction === 'INCOME' && toYm(r.occurredAt) === ym).reduce((s, r) => s + r.amountCents, 0);
          return { month: ym, expenseCents: expC, incomeCents: incC, expenseCount: 1, incomeCount: 0 };
        });
        const expCats = statsCategories('EXPENSE', period);
        const incCats = statsCategories('INCOME', period);
        const expSum = expCats.reduce((s, c) => s + c.amountCents, 0);
        const incSum = incCats.reduce((s, c) => s + c.amountCents, 0);
        return JSON.stringify({
          ok: true,
          dataRevision: String(rev),
          book: 'default',
          period,
          isAnnual: period.length === 4,
          denoise: { mode: 'OFF', hiddenExpenseCount: 0, hiddenExpenseCents: 0 },
          months: monthsList,
          totals: { expense: expSum, income: incSum, expenseCount: rows.length - 1, incomeCount: 1 },
          previousTotals: { expense: 0, income: 0, expenseCount: 0, incomeCount: 0 },
          categories: { expense: expCats, income: incCats },
          tags: { expense: [], income: [], all: [] },
          merchants: { expense: [], income: [] },
        });
      },
      statsDimensionRecords: json => {
        const req = JSON.parse(json);
        const list = rows.filter(r => {
          if (req.direction !== 'ALL' && r.direction !== req.direction) return false;
          if (req.dimension === 'category') return r.category === req.key;
          if (req.dimension === 'subcategory') {
            const idx = req.key.indexOf('/');
            const p = idx >= 0 ? req.key.slice(0, idx) : req.key;
            const s = idx >= 0 ? req.key.slice(idx + 1) : '';
            return r.category === p && String(r.subCategory || '') === s;
          }
          return true;
        });
        return JSON.stringify({ ok: true, period: req.period, totalCount: list.length, totalAmountCents: list.reduce((s, r) => s + r.amountCents, 0), hasMore: false, records: list });
      },
    };
  }, fixture);

  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', err => errors.push(err.stack || err.message));
  const server = global.__catServer;
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html`, { waitUntil: 'load' });
  await page.evaluate(() => { refresh(true); });

  // Screen 01: #manual inline subcategory ribbon + 0-extra-tap parent save + hero update + no overflow
  await page.evaluate(() => beginManual(true));
  await page.waitForSelector('#manual-sub-ribbon .manual-sub-pill');
  const overflowManual = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  assert.equal(overflowManual, false, `Manual should not overflow at ${viewportWidth}px`);

  const pillHeight = await page.locator('#manual-sub-ribbon .manual-sub-pill').first().evaluate(el => el.getBoundingClientRect().height);
  assert(pillHeight >= 28 && pillHeight <= 33, `Expected 28..32px sub pill height, got ${pillHeight}`);
  const submitHeight = await page.locator('#manual .manual-kp-submit').evaluate(el => el.getBoundingClientRect().height);
  assert(submitHeight <= 44.5, `Expected keypad submit button <= 44px, got ${submitHeight}`);

  await page.locator('#manual-sub-ribbon [data-manual-sub="咖啡茶饮"]').click();
  const heroCat = await page.locator('#manual-hero-cat-name').textContent();
  assert(heroCat.includes('餐饮') && heroCat.includes('咖啡茶饮'), `Expected 餐饮 · 咖啡茶饮 in hero, got ${heroCat}`);
  await page.evaluate(() => {
    document.getElementById('manual-amount').value = '38.50';
    sizeManualAmount();
    const d = document.querySelector('#manual .manual-deck');
    if (d) d.scrollTop = 0;
  });
  const amtClipped = await page.evaluate(() => {
    const val = document.querySelector('#manual .manual-amount-value');
    const stage = document.querySelector('#manual .manual-stage');
    if (!val || !stage) return false;
    return val.getBoundingClientRect().right > stage.getBoundingClientRect().right - 2 || val.scrollWidth > val.clientWidth + 1;
  });
  assert.equal(amtClipped, false, `Amount display clipped at ${viewportWidth}px`);
  if (SHOT_DIR) {
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    await page.screenshot({ path: path.join(SHOT_DIR, `check-${viewportWidth}-manual.png`) });
  }

  // Save directly -> verifies subCategory persists to ledger row!
  await page.evaluate(() => { document.getElementById('manual-amount').value = '38.50'; sizeManualAmount(); });
  await page.locator('#manual-form').evaluate(f => f.requestSubmit());
  await page.evaluate(() => go('ledger'));
  await page.waitForSelector('.record-category');
  const ledgerCats = await page.locator('.record-category').allTextContents();
  assert(ledgerCats.some(t => t.includes('餐饮 · 咖啡茶饮')), `Expected ledger row category '餐饮 · 咖啡茶饮', got ${JSON.stringify(ledgerCats)}`);

  // Screen 03: Category manager accordion, tag cloud CRUD & DOM contract
  await page.evaluate(() => beginManual(true));
  await page.locator('#manual-manage-entry').click();
  await page.waitForSelector('#category-manager-list .catmgr-item');
  const overflowMgr = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  assert.equal(overflowMgr, false, `Category manager should not overflow at ${viewportWidth}px`);
  assert.equal(await page.locator('#new-category-name').count(), 1);
  assert.equal(await page.locator('#save-category').count(), 1);
  const footerBtnH = await page.locator('.catmgr-btn-primary').evaluate(el => el.getBoundingClientRect().height);
  assert(footerBtnH >= 40 && footerBtnH <= 44, `Expected footer primary button height <=44px, got ${footerBtnH}`);

  // Add subcategory '夜宵' under 餐饮
  await page.locator('[data-add-sub-trigger="餐饮"]').click();
  await page.locator('[data-add-sub-form="餐饮"] input').fill('夜宵');
  await page.locator('[data-add-sub-form="餐饮"] button[type="submit"]').click();
  await page.waitForFunction(() => document.body.innerText.includes('夜宵'));

  if (SHOT_DIR) {
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    await page.screenshot({ path: path.join(SHOT_DIR, `check-${viewportWidth}-catmgr.png`) });
  }
  await page.locator('#manual-catalog-back').click();
  await page.evaluate(() => closeManual(false));

  // Screen 02: #stats in-place expansion & drill-down
  await page.evaluate(() => go('stats'));
  await page.waitForSelector('#stats-data:not([hidden])');
  await page.locator('#ranking [data-ranking-category="餐饮"]').click();
  await page.waitForSelector('.stats-sub-breakdown .stats-sub-row');
  const overflowStats = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  assert.equal(overflowStats, false, `Stats expanded should not overflow at ${viewportWidth}px`);
  const subBreakdownBg = await page.locator('.stats-sub-breakdown').evaluate(el => getComputedStyle(el).backgroundColor);
  assert(subBreakdownBg === 'rgba(0, 0, 0, 0)' || subBreakdownBg === 'transparent', `Expanded breakdown must be frameless transparent, got ${subBreakdownBg}`);
  const statsAllPillH = await page.locator('.stats-sub-all-pill').evaluate(el => el.getBoundingClientRect().height);
  assert(statsAllPillH >= 28 && statsAllPillH <= 32, `Stats footer pill height ${statsAllPillH}`);
  await page.evaluate(() => { const s = document.getElementById('stats'); if (s) s.scrollTop = 0; });

  if (SHOT_DIR) {
    await page.screenshot({ path: path.join(SHOT_DIR, `check-${viewportWidth}-stats.png`) });
  }

  await page.locator('.stats-sub-row[data-ranking-subcat="咖啡茶饮"]').click();
  await page.waitForFunction(() => document.querySelector('#sheet')?.open && document.querySelector('#sheet-title')?.textContent.includes('咖啡茶饮'));

  assert.deepEqual(errors, [], `Uncaught page errors at ${viewportWidth}: ${errors.join('\n')}`);
  await context.close();
  console.log(`PASS check-category-tree (${viewportWidth}x${viewportHeight})`);
}

(async () => {
  const server = await startWebServer();
  global.__catServer = server;
  const browser = await chromium.launch({ headless: true });
  try {
    await runForViewport(browser, 320, 680);
    await runForViewport(browser, 393, 852);
  } finally {
    await browser.close();
    server.close();
  }
})();
