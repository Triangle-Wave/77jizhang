'use strict';
// Local browser verification with synthetic fixtures only. No real user data or external services.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const REPO_ROOT = path.resolve(__dirname, '..');
const WEB_ROOT = process.env.LEDGER_WEB_ROOT || path.resolve(REPO_ROOT, 'app/src/main/assets/web');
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

async function scrubHorizontal(page, locator, steps = 5) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  assert(box && box.width > 20 && box.height > 10, 'Chart bounding box must be visible for scrubbing');
  const y = box.y + box.height * 0.55;
  const startX = box.x + Math.max(8, box.width * 0.14);
  const endX = box.x + Math.min(box.width - 8, box.width * 0.86);
  await page.mouse.move(startX, y);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    const x = startX + ((endX - startX) * i) / steps;
    await page.mouse.move(x, y, { steps: 3 });
    await page.waitForTimeout(55);
  }
  await page.mouse.up();
  await page.waitForTimeout(80);
}

async function snap(page, width, name) {
  if (!SHOT_DIR) return;
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SHOT_DIR, `${width}-${name}.png`) });
}

function buildFixture() {
  const pad = n => String(n).padStart(2, '0');
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const curMonth = `${y}-${pad(m)}`;
  const monthAt = (delta, day, h = 12, min = 0) => {
    const dt = new Date(y, m - 1 + delta, day, h, min, 0, 0);
    return { ms: dt.getTime(), ym: `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}` };
  };
  const maxDay = Math.min(20, Math.max(8, now.getDate()));
  const curDay = d => Math.min(maxDay, d);

  const rawRows = [
    // Current month: 瑞幸咖啡 (variants + partial refund + full refund excluded)
    { id: 101, uid: 'u-101', bookUid: null, merchant: '美团外卖-瑞幸咖啡(科技园店)', category: '餐饮', amountCents: 1800, direction: 'EXPENSE', occurredAt: monthAt(0, curDay(6), 9, 15).ms, note: '生椰拿铁 #咖啡', state: 'POSTED', source: 'OCR' },
    { id: 102, uid: 'u-102', bookUid: null, merchant: '支付宝 - 瑞幸咖啡(万象城店)', category: '餐饮', amountCents: 1900, direction: 'EXPENSE', occurredAt: monthAt(0, curDay(5), 14, 10).ms, note: '瑞纳冰 #咖啡 #下午茶', state: 'POSTED', source: 'OCR', refundOriginalCents: 3100, refundedCents: 1200 },
    { id: 103, uid: 'u-103', bookUid: null, merchant: 'luckin coffee 瑞幸咖啡(高新园店)', category: '餐饮', amountCents: 1600, direction: 'EXPENSE', occurredAt: monthAt(0, curDay(4), 10, 5).ms, note: '早C #咖啡', state: 'POSTED', source: 'MANUAL' },
    // Full refund (0 cents net): must NOT count in visit count or sums
    { id: 104, uid: 'u-104', bookUid: null, merchant: '瑞幸咖啡(科兴店)', category: '餐饮', amountCents: 0, direction: 'EXPENSE', occurredAt: monthAt(0, curDay(3), 11, 20).ms, note: '取消订单全额退款', state: 'POSTED', source: 'OCR', refundOriginalCents: 2400, refundedCents: 2400 },
    // Shopping spike vs previous month (attr: 山姆、美团)
    { id: 105, uid: 'u-105', bookUid: null, merchant: '山姆会员商店(福田店)', category: '购物', amountCents: 72000, direction: 'EXPENSE', occurredAt: monthAt(0, curDay(5), 18, 20).ms, note: '日用囤货 #居家', state: 'POSTED', source: 'OCR' },
    { id: 106, uid: 'u-106', bookUid: null, merchant: '美团外卖-生鲜超市', category: '购物', amountCents: 46000, direction: 'EXPENSE', occurredAt: monthAt(0, curDay(4), 19, 30).ms, note: '朋友火锅局食材 #居家 #聚餐', state: 'POSTED', source: 'OCR' },
    // Large/occasional items for denoise
    { id: 107, uid: 'u-107', bookUid: null, merchant: '果粉数码体验店', category: '数码', amountCents: 129900, direction: 'EXPENSE', occurredAt: monthAt(0, curDay(2), 16, 40).ms, note: '降噪耳机 #聚餐', state: 'POSTED', source: 'MANUAL' },
    { id: 108, uid: 'u-108', bookUid: null, merchant: '城央寓所公寓', category: '住房', amountCents: 280000, direction: 'EXPENSE', occurredAt: monthAt(0, 1, 10, 0).ms, note: '季度物业分摊', state: 'POSTED', source: 'MANUAL' },
    { id: 109, uid: 'u-109', bookUid: null, merchant: '向日葵花艺坊', category: '人情', amountCents: 62000, direction: 'EXPENSE', occurredAt: monthAt(0, curDay(3), 15, 0).ms, note: '长辈寿宴花篮', state: 'POSTED', source: 'MANUAL', excludeFromBudget: true },
    { id: 110, uid: 'u-110', bookUid: null, merchant: '滴滴出行', category: '交通', amountCents: 5800, direction: 'EXPENSE', occurredAt: monthAt(0, curDay(5), 22, 10).ms, note: '夜归打车 #聚餐', state: 'POSTED', source: 'NOTIFICATION' },
    { id: 111, uid: 'u-111', bookUid: null, merchant: '公司月度发薪', category: '工资', amountCents: 1280000, direction: 'INCOME', occurredAt: monthAt(0, curDay(2), 9, 30).ms, note: '税后薪资', state: 'POSTED', source: 'SMS' },
    // Previous month (-1) baseline for 6M chart & attribution
    { id: 201, uid: 'u-201', bookUid: null, merchant: '山姆会员商店', category: '购物', amountCents: 50000, direction: 'EXPENSE', occurredAt: monthAt(-1, 12, 17, 0).ms, note: '上月采购', state: 'POSTED', source: 'OCR' },
    { id: 202, uid: 'u-202', bookUid: null, merchant: '美团优选', category: '购物', amountCents: 30000, direction: 'EXPENSE', occurredAt: monthAt(-1, 18, 12, 0).ms, note: '上月买菜', state: 'POSTED', source: 'OCR' },
    { id: 203, uid: 'u-203', bookUid: null, merchant: '瑞幸咖啡(南山店)', category: '餐饮', amountCents: 2100, direction: 'EXPENSE', occurredAt: monthAt(-1, 10, 9, 0).ms, note: '美式 #咖啡', state: 'POSTED', source: 'OCR' },
    { id: 204, uid: 'u-204', bookUid: null, merchant: '公司月度发薪', category: '工资', amountCents: 1250000, direction: 'INCOME', occurredAt: monthAt(-1, 10, 9, 30).ms, note: '上月工资', state: 'POSTED', source: 'SMS' },
    // Earlier months (-2 .. -5) + travel book row
    { id: 301, uid: 'u-301', bookUid: null, merchant: '瑞幸咖啡(科技园店)', category: '餐饮', amountCents: 1700, direction: 'EXPENSE', occurredAt: monthAt(-2, 14, 11, 0).ms, note: '拿铁', state: 'POSTED', source: 'OCR' },
    { id: 302, uid: 'u-302', bookUid: null, merchant: '有机生鲜市集', category: '日用', amountCents: 42000, direction: 'EXPENSE', occurredAt: monthAt(-3, 8, 15, 0).ms, note: '厨房用品', state: 'POSTED', source: 'MANUAL' },
    { id: 303, uid: 'u-303', bookUid: null, merchant: '城际铁路', category: '交通', amountCents: 35000, direction: 'EXPENSE', occurredAt: monthAt(-4, 20, 8, 0).ms, note: '短途差旅', state: 'POSTED', source: 'OCR' },
    { id: 304, uid: 'u-304', bookUid: null, merchant: '城市食堂', category: '餐饮', amountCents: 28000, direction: 'EXPENSE', occurredAt: monthAt(-5, 9, 12, 0).ms, note: '月餐费', state: 'POSTED', source: 'MANUAL' },
    { id: 401, uid: 'u-401', bookUid: 'book-trip', merchant: '瑞幸咖啡(机场店)', category: '餐饮', amountCents: 2600, direction: 'EXPENSE', occurredAt: monthAt(0, curDay(1), 7, 45).ms, note: '登机前咖啡', state: 'POSTED', source: 'OCR' },
  ];

  return { curMonth, rows: rawRows };
}

async function runViewportSuite(browser, viewportWidth, viewportHeight) {
  const fixture = buildFixture();
  const context = await browser.newContext({
    viewport: { width: viewportWidth, height: viewportHeight },
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
  });

  await context.addInitScript(data => {
    try { localStorage.setItem('ledger.firstUse.completed', '1'); } catch (_) {}
    const clone = obj => JSON.parse(JSON.stringify(obj));
    const rows = clone(data.rows);
    let rev = 1;
    let hapticCount = 0;

    const toYm = ms => {
      const d = new Date(ms);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    };
    const normBrand = raw => {
      let s = String(raw || '').trim().replace(/\s+/g, ' ');
      for (const prefix of ['美团外卖-', '美团外卖', '支付宝 - ', '支付宝-', 'luckin coffee ']) {
        if (s.toLowerCase().startsWith(prefix.toLowerCase())) {
          s = s.slice(prefix.length).replace(/^[-—–·•:：\s]+/, '').trim();
        }
      }
      s = s.replace(/\s*\([^)]*店\)$/, '').trim();
      if (s.includes('瑞幸')) return { key: 'brand:luckin', name: '瑞幸咖啡' };
      if (s.includes('山姆')) return { key: 'brand:sams', name: '山姆' };
      if (s.includes('生鲜超市') && String(raw).includes('美团')) return { key: 'brand:meituan', name: '美团' };
      if (s.includes('美团')) return { key: 'brand:meituan', name: '美团' };
      return { key: `raw:${s.toLowerCase()}`, name: s || '未命名商户' };
    };
    const isNetPositive = r => r.state === 'POSTED' && Number(r.amountCents || 0) > 0;
    const isDenoised = (r, mode) => {
      if (r.direction !== 'EXPENSE' || mode === 'OFF') return false;
      if (r.excludeFromBudget) return true;
      if (mode === 'THRESHOLD_500') return r.amountCents >= 50000;
      if (mode === 'THRESHOLD_1000') return r.amountCents >= 100000;
      if (mode === 'THRESHOLD_2000') return r.amountCents >= 200000;
      return false;
    };
    const extractTags = note => {
      const out = [];
      const seen = new Set();
      const re = /(?:^|\s)#([^\s#]{1,24})/g;
      let m;
      while ((m = re.exec(String(note || ''))) !== null) {
        if (!seen.has(m[1])) { seen.add(m[1]); out.push(m[1]); }
      }
      return out;
    };
    const buildSummary = targetMonth => {
      const posted = rows.filter(r => !r.bookUid && toYm(r.occurredAt) === targetMonth && isNetPositive(r));
      const exp = posted.filter(r => r.direction === 'EXPENSE');
      const inc = posted.filter(r => r.direction === 'INCOME');
      const daysMap = new Map();
      const catsMap = new Map();
      for (const r of posted) {
        const day = new Date(r.occurredAt).getDate();
        const cur = daysMap.get(day) || { day, expense: 0, income: 0, expenseCount: 0, incomeCount: 0 };
        if (r.direction === 'EXPENSE') { cur.expense += r.amountCents; cur.expenseCount += 1; }
        else { cur.income += r.amountCents; cur.incomeCount += 1; }
        daysMap.set(day, cur);
        const ck = `${r.direction}:${r.category}`;
        const c = catsMap.get(ck) || { direction: r.direction, name: r.category, amount: 0, count: 0 };
        c.amount += r.amountCents;
        c.count += 1;
        catsMap.set(ck, c);
      }
      return {
        month: targetMonth,
        activeBookUid: null,
        postedCount: posted.length,
        totals: {
          expense: exp.reduce((s, r) => s + r.amountCents, 0),
          income: inc.reduce((s, r) => s + r.amountCents, 0),
          expenseCount: exp.length,
          incomeCount: inc.length,
        },
        days: [...daysMap.values()].sort((a, b) => a.day - b.day),
        categories: [...catsMap.values()],
        plans: { book: 'daily-book', budget: { month: targetMonth, amount: 500000 }, fixed: [], goals: [] },
      };
    };

    window.__testMetrics = { getHaptics: () => hapticCount, resetHaptics: () => { hapticCount = 0; } };

    window.LedgerNative = {
      appearanceTheme: () => 'theme-2',
      setAppearanceTheme: () => JSON.stringify({ ok: true, current: 'theme-2' }),
      cloudState: () => JSON.stringify({ loggedIn: false, vipActive: true }),
      ledgerBooks: () => JSON.stringify({ ok: true, activeBookUid: null, books: [{ uid: null, name: '日常账本', isDefault: true }, { uid: 'book-trip', name: '旅行账本', isDefault: false }] }),
      remember: () => {},
      setHomeChrome: () => {},
      holdEntryViewport: () => {},
      performHaptic: kind => { if (kind === 'step') hapticCount += 1; },
      hapticStep: () => { hapticCount += 1; },
      snapshotFirst: (m, query, direction) => {
        const list = rows
          .filter(r => !r.bookUid && toYm(r.occurredAt) === m && (!direction || r.direction === direction) && isNetPositive(r) && (!query || r.merchant.includes(query)))
          .sort((a, b) => b.occurredAt - a.occurredAt || b.id - a.id);
        return JSON.stringify({
          ok: true,
          dataRevision: String(rev),
          viewKey: `${m}-${rev}`,
          records: list,
          allRecords: rows.filter(r => !r.bookUid),
          ledgerView: { hasMore: false, nextCursor: null, summary: buildSummary(m) },
          accounts: [],
          bankOptions: [],
          recognitionTasks: [],
          customCategories: { expense: ['餐饮', '购物', '数码', '住房', '人情', '交通', '日用', '咖啡饮品'], income: ['工资'] },
          categoryIcons: { book: 'daily-book', choices: {} },
          activeBookName: '日常账本',
          booksCount: 2,
          channels: { ocr: { enabled: true, permitted: true } },
          automatic: { enabled: false, applications: [] },
        });
      },
      recordDetails: id => {
        const r = rows.find(x => x.id === Number(id));
        return JSON.stringify({ ok: Boolean(r), record: r || null, rawText: '', history: [] });
      },
      save: json => {
        const input = JSON.parse(json);
        const r = rows.find(x => x.id === Number(input.id));
        if (r) Object.assign(r, input, { amountCents: Math.round(Number(input.amount) * 100) });
        rev += 1;
        return JSON.stringify({ ok: true, id: r?.id });
      },
      trendDayPage: (_book, targetMonth, day, direction) => {
        const list = rows.filter(r => !r.bookUid && toYm(r.occurredAt) === targetMonth && new Date(r.occurredAt).getDate() === Number(day) && r.direction === direction && isNetPositive(r));
        return JSON.stringify({ ok: true, records: list, hasMore: false, nextCursor: null });
      },
      expenseCategoryPage: (targetMonth, category, group) => {
        const catRows = rows.filter(r => !r.bookUid && toYm(r.occurredAt) === targetMonth && r.direction === 'EXPENSE' && r.category === category && isNetPositive(r)).sort((a, b) => a.occurredAt - b.occurredAt || a.id - b.id);
        let run = 0;
        const steps = [];
        const dayMap = new Map();
        for (const r of catRows) {
          run += r.amountCents;
          steps.push(run);
          const day = new Date(r.occurredAt).getDate();
          const cur = dayMap.get(day) || { day, total: 0, coffee: 0, count: 0, coffeeCount: 0 };
          cur.total += r.amountCents;
          cur.count += 1;
          if (/咖啡|拿铁|瑞幸/.test(r.merchant + r.note)) {
            cur.coffee += r.amountCents;
            cur.coffeeCount += 1;
          }
          dayMap.set(day, cur);
        }
        return JSON.stringify({
          ok: true,
          revision: String(rev),
          group: group || 'all',
          summary: {
            total: run,
            count: catRows.length,
            coffeeTotal: [...dayMap.values()].reduce((s, d) => s + d.coffee, 0),
            coffeeCount: [...dayMap.values()].reduce((s, d) => s + d.coffeeCount, 0),
            days: [...dayMap.values()],
            steps,
          },
          records: [...catRows].reverse(),
          nextCursor: null,
        });
      },
      merchantProfile: json => {
        const req = JSON.parse(json);
        const target = normBrand(req.merchant || '');
        const dir = req.direction || 'EXPENSE';
        const scope = req.scope === 'all' ? 'all' : 'current';
        const eligible = rows.filter(r => isNetPositive(r) && r.direction === dir && (scope === 'all' || !r.bookUid));
        const catAll = new Map();
        for (const r of eligible) catAll.set(r.category, (catAll.get(r.category) || 0) + r.amountCents);
        const matched = eligible.filter(r => {
          const b = normBrand(r.merchant);
          return req.brandKey ? b.key === req.brandKey || b.name === target.name : b.key === target.key;
        }).sort((a, b) => b.occurredAt - a.occurredAt || b.id - a.id);
        const totalNet = matched.reduce((s, r) => s + r.amountCents, 0);
        const catCounts = new Map();
        const variantMap = new Map();
        for (const r of matched) {
          catCounts.set(r.category, (catCounts.get(r.category) || 0) + r.amountCents);
          const v = variantMap.get(r.merchant) || { rawMerchant: r.merchant, count: 0, amountCents: 0 };
          v.count += 1; v.amountCents += r.amountCents; variantMap.set(r.merchant, v);
        }
        const primaryCategory = [...catCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '餐饮';
        const priMerchant = catCounts.get(primaryCategory) || 0;
        const priTotal = catAll.get(primaryCategory) || 0;
        const sharePct = priTotal > 0 ? Math.round((priMerchant * 1000) / priTotal) / 10 : 0;
        const [ay, am] = data.curMonth.split('-').map(Number);
        const trend = Array.from({ length: 12 }, (_, i) => {
          const d = new Date(ay, am - 12 + i, 1);
          const mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
          const mRows = matched.filter(r => toYm(r.occurredAt) === mk);
          return { month: mk, label: `${d.getMonth() + 1}月`, count: mRows.length, amountCents: mRows.reduce((s, r) => s + r.amountCents, 0) };
        });
        const fmtD = ms => `${toYm(ms)}-${String(new Date(ms).getDate()).padStart(2, '0')}`;
        const offset = Number(req.offset || 0), limit = Number(req.limit || 30);
        return JSON.stringify({
          ok: true,
          merchantName: target.name,
          brandKey: req.brandKey || target.key,
          primaryCategory,
          direction: dir,
          scope,
          activeBookName: '日常账本',
          booksCount: 2,
          canSwitchScope: true,
          canRememberRule: true,
          visitCount: matched.length,
          totalNetCents: totalNet,
          avgNetCents: matched.length ? Math.round(totalNet / matched.length) : 0,
          categorySharePct: sharePct,
          primaryCategoryMerchantCents: priMerchant,
          primaryCategoryTotalCents: priTotal,
          firstVisitDate: matched.length ? fmtD(matched.at(-1).occurredAt) : null,
          lastVisitDate: matched.length ? fmtD(matched[0].occurredAt) : null,
          monthlyTrend: trend,
          variants: [...variantMap.values()],
          availableCategories: ['餐饮', '咖啡饮品', '日用', '购物', '交通'],
          timeline: { totalCount: matched.length, offset, hasMore: offset + limit < matched.length, records: matched.slice(offset, offset + limit) },
          dataRevision: String(rev),
        });
      },
      recategorizeMerchantBills: json => {
        const req = JSON.parse(json);
        const target = normBrand(req.merchant || '');
        const scope = req.scope === 'all' ? 'all' : 'current';
        let updatedCount = 0;
        for (const r of rows) {
          if (r.direction !== (req.direction || 'EXPENSE')) continue;
          if (scope !== 'all' && r.bookUid) continue;
          const b = normBrand(r.merchant);
          if ((req.brandKey && b.key === req.brandKey) || b.name === target.name) {
            if (r.category !== req.targetCategory) { r.category = req.targetCategory; updatedCount += 1; }
          }
        }
        if (updatedCount > 0) rev += 1;
        return JSON.stringify({ ok: true, merchantName: target.name, category: req.targetCategory, matchedCount: updatedCount, updatedCount });
      },
      statsInsights: json => {
        const req = JSON.parse(json);
        const period = req.period;
        const denoiseMode = req.denoiseMode || 'OFF';
        const isAnnual = period.length === 4;
        const [py, pm] = (isAnnual ? `${period}-01` : period).split('-').map(Number);
        const monthsList = isAnnual
          ? Array.from({ length: 12 }, (_, i) => `${period}-${String(i + 1).padStart(2, '0')}`)
          : Array.from({ length: 6 }, (_, i) => {
              const d = new Date(py, pm - 6 + i, 1);
              return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            });
        const prevP = isAnnual ? String(Number(period) - 1) : (() => {
          const d = new Date(py, pm - 2, 1);
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        })();
        let hiddenCount = 0, hiddenCents = 0;
        const bookRows = rows.filter(r => !r.bookUid && isNetPositive(r));
        const inCur = r => isAnnual ? toYm(r.occurredAt).startsWith(period + '-') : toYm(r.occurredAt) === period;
        const inPrev = r => isAnnual ? toYm(r.occurredAt).startsWith(prevP + '-') : toYm(r.occurredAt) === prevP;
        const months = monthsList.map(m => {
          const mr = bookRows.filter(r => toYm(r.occurredAt) === m && !isDenoised(r, denoiseMode));
          return {
            month: m,
            expenseCents: mr.filter(r => r.direction === 'EXPENSE').reduce((s, r) => s + r.amountCents, 0),
            incomeCents: mr.filter(r => r.direction === 'INCOME').reduce((s, r) => s + r.amountCents, 0),
            expenseCount: mr.filter(r => r.direction === 'EXPENSE').length,
            incomeCount: mr.filter(r => r.direction === 'INCOME').length,
          };
        });
        const curFiltered = [];
        for (const r of bookRows) {
          if (inCur(r) && isDenoised(r, denoiseMode)) { hiddenCount += 1; hiddenCents += r.amountCents; continue; }
          if (inCur(r) && !isDenoised(r, denoiseMode)) curFiltered.push(r);
        }
        const prevFiltered = bookRows.filter(r => inPrev(r) && !isDenoised(r, denoiseMode));
        const totals = {
          expense: curFiltered.filter(r => r.direction === 'EXPENSE').reduce((s, r) => s + r.amountCents, 0),
          income: curFiltered.filter(r => r.direction === 'INCOME').reduce((s, r) => s + r.amountCents, 0),
          expenseCount: curFiltered.filter(r => r.direction === 'EXPENSE').length,
          incomeCount: curFiltered.filter(r => r.direction === 'INCOME').length,
        };
        const buildCats = dir => {
          const curCat = new Map(), prevCat = new Map(), merDelta = new Map();
          for (const r of curFiltered.filter(x => x.direction === dir)) {
            const c = curCat.get(r.category) || { name: r.category, amountCents: 0, count: 0 };
            c.amountCents += r.amountCents; c.count += 1; curCat.set(r.category, c);
            const bm = merDelta.get(r.category) || new Map();
            const bn = normBrand(r.merchant).name;
            bm.set(bn, (bm.get(bn) || 0) + r.amountCents);
            merDelta.set(r.category, bm);
          }
          for (const r of prevFiltered.filter(x => x.direction === dir)) {
            prevCat.set(r.category, (prevCat.get(r.category) || 0) + r.amountCents);
            const bm = merDelta.get(r.category) || new Map();
            const bn = normBrand(r.merchant).name;
            bm.set(bn, (bm.get(bn) || 0) - r.amountCents);
            merDelta.set(r.category, bm);
          }
          const denom = dir === 'EXPENSE' ? totals.expense : totals.income;
          return [...curCat.values()].map(c => {
            const prevA = prevCat.get(c.name) || 0;
            const deltaCents = c.amountCents - prevA;
            const deltaPct = prevA > 0 ? Math.round((deltaCents * 100) / prevA) : null;
            let attribution = null;
            if (dir === 'EXPENSE' && deltaCents >= 10000 && deltaPct !== null && deltaPct >= 20) {
              const tops = [...(merDelta.get(c.name)?.entries() || [])].filter(([, d]) => d > 0).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([n]) => n);
              attribution = { deltaCents, deltaPct, topMerchants: tops, summaryText: `较上月 +¥${Math.round(deltaCents / 100)} (+${deltaPct}%)${tops.length ? ` · 主要来自${tops.join('、')}` : ''}` };
            }
            return { direction: dir, ...c, sharePct: denom > 0 ? Math.round((c.amountCents * 1000) / denom) / 10 : 0, prevAmountCents: prevA, deltaCents, deltaPct, attribution };
          }).sort((a, b) => b.amountCents - a.amountCents);
        };
        const buildTags = dir => {
          const src = dir === 'ALL' ? curFiltered : curFiltered.filter(r => r.direction === dir);
          const denom = src.reduce((s, r) => s + r.amountCents, 0);
          const tMap = new Map();
          for (const r of src) {
            for (const tag of extractTags(r.note)) {
              const cur = tMap.get(tag) || { tag, amountCents: 0, count: 0, cats: new Set() };
              cur.amountCents += r.amountCents; cur.count += 1; cur.cats.add(r.category); tMap.set(tag, cur);
            }
          }
          return [...tMap.values()].map(t => ({ tag: t.tag, amountCents: t.amountCents, count: t.count, categoryCount: t.cats.size, sharePct: denom > 0 ? Math.round((t.amountCents * 1000) / denom) / 10 : 0 })).sort((a, b) => b.amountCents - a.amountCents);
        };
        const buildMerchants = dir => {
          const src = curFiltered.filter(r => r.direction === dir);
          const denom = src.reduce((s, r) => s + r.amountCents, 0);
          const mMap = new Map();
          for (const r of src) {
            const b = normBrand(r.merchant);
            const cur = mMap.get(b.key) || { brandKey: b.key, merchantName: b.name, category: r.category, amountCents: 0, count: 0, raws: new Set() };
            cur.amountCents += r.amountCents; cur.count += 1; cur.raws.add(r.merchant); mMap.set(b.key, cur);
          }
          return [...mMap.values()].map(m => ({ ...m, avgCents: Math.round(m.amountCents / m.count), sharePct: denom > 0 ? Math.round((m.amountCents * 1000) / denom) / 10 : 0, isLatteFactor: dir === 'EXPENSE' && m.count >= 3 && Math.round(m.amountCents / m.count) <= 4500, variantCount: m.raws.size })).sort((a, b) => b.amountCents - a.amountCents);
        };
        return JSON.stringify({
          ok: true, period, isAnnual, book: 'daily-book', activeBookUid: null,
          denoise: { mode: denoiseMode, hiddenExpenseCount: hiddenCount, hiddenExpenseCents: hiddenCents },
          months, totals,
          previousTotals: { expense: prevFiltered.filter(r => r.direction === 'EXPENSE').reduce((s, r) => s + r.amountCents, 0), income: prevFiltered.filter(r => r.direction === 'INCOME').reduce((s, r) => s + r.amountCents, 0), expenseCount: 0, incomeCount: 0 },
          categories: { expense: buildCats('EXPENSE'), income: buildCats('INCOME') },
          tags: { expense: buildTags('EXPENSE'), income: buildTags('INCOME'), all: buildTags('ALL') },
          merchants: { expense: buildMerchants('EXPENSE'), income: buildMerchants('INCOME') },
          dataRevision: String(rev),
        });
      },
      statsDimensionRecords: json => {
        const req = JSON.parse(json);
        const list = rows.filter(r => {
          if (r.bookUid || !isNetPositive(r) || toYm(r.occurredAt) !== req.period) return false;
          if (req.direction && req.direction !== 'ALL' && r.direction !== req.direction) return false;
          if (isDenoised(r, req.denoiseMode || 'OFF')) return false;
          return req.dimension === 'category' ? r.category === req.key : extractTags(r.note).includes(req.key);
        }).sort((a, b) => b.occurredAt - a.occurredAt || b.id - a.id);
        return JSON.stringify({ ok: true, period: req.period, dimension: req.dimension, key: req.key, totalCount: list.length, totalAmountCents: list.reduce((s, r) => s + r.amountCents, 0), categoryCount: new Set(list.map(r => r.category)).size, hasMore: false, records: list, dataRevision: String(rev) });
      },
    };
  }, fixture);

  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', err => errors.push(err.stack || err.message));

  const server = global.__checkServer;
  const port = server.address().port;
  await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load' });
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--home-status-inset', '8px');
    refresh(true);
  });

  // 1. Go to Ledger & open Record Detail -> 本店档案 › -> Merchant Profile Sheet
  await page.evaluate(() => go('ledger'));
  await page.waitForSelector('[data-record="101"]');
  await page.locator('[data-record="101"]').click();
  await page.waitForFunction(() => !document.querySelector('#record-panel')._morph);
  const pill = page.locator('[data-open-merchant-profile]');
  await pill.waitFor({ state: 'visible' });
  await snap(page, viewportWidth, 'record-detail-pill');

  await pill.click();
  await page.waitForSelector('.mp-sheet-body');
  // Verify current book aggregates 5 visits across variants & months (101, 102, 103, 203, 301), excluding 0-cent full refund (104) & travel book (401)!
  const currentKpis = await page.locator('.mp-kpi-card strong').allTextContents();
  assert.equal(currentKpis[0], '5次', `Expected 5 visits for Luckin in current book, got ${JSON.stringify(currentKpis)}`);
  assert.equal(currentKpis[1], '¥91.00', `Expected ¥91.00 cumulative net (18+19+16+21+17), got ${currentKpis[1]}`);
  assert.equal(currentKpis[2], '¥18.20', `Expected ¥18.20 average net, got ${currentKpis[2]}`);
  assert.match(currentKpis[3], /\d+(\.\d+)?%/, 'Expected category share percentage');

  // Switch 12M metric to count and scrub across bars
  await page.evaluate(() => window.__testMetrics.resetHaptics());
  await page.locator('[data-mp-metric="count"]').click();
  await scrubHorizontal(page, page.locator('#mp-trend-cols'), 5);
  assert(await page.evaluate(() => window.__testMetrics.getHaptics() > 0), 'Merchant 12M chart scrubbing should trigger hapticStep');
  assert.equal(await page.locator('#mp-trend-guide').evaluate(el => !el.hidden), true, 'Merchant 12M guide should show during scrub');
  await snap(page, viewportWidth, 'merchant-profile');
  await page.locator('#mp-trend-readout').click();
  await page.waitForFunction(() => document.querySelector('#mp-trend-guide')?.hidden === true);
  assert.equal(await page.locator('#mp-trend-readout').textContent(), '左右滑动查看各月冷热趋势');

  // Switch scope to ALL books -> should become 6 visits (adds u-401 ¥26.00)
  await page.locator('[data-mp-scope="all"]').click();
  await page.waitForFunction(() => document.querySelectorAll('.mp-kpi-card strong')[0]?.textContent === '6次');
  assert.equal(await page.locator('.mp-kpi-card strong').nth(1).textContent(), '¥117.00');
  await page.locator('[data-mp-scope="current"]').click();
  await page.waitForFunction(() => document.querySelectorAll('.mp-kpi-card strong')[0]?.textContent === '5次');

  // Tap timeline bill -> opens Record Detail -> Back restores Merchant Profile Sheet
  await page.locator('.mp-timeline-list [data-mp-record]').first().click();
  await page.waitForFunction(() => !document.querySelector('#record-panel').hidden && !document.querySelector('#record-panel')._morph);
  await page.locator('#record-page-back').click();
  await page.waitForSelector('.mp-sheet-body');

  // Test bulk recategorize flow
  await page.locator('#mp-open-recat').click();
  await page.waitForSelector('#mp-recat-confirm');
  await page.locator('[data-mp-target-cat="日用"]').click();
  await page.locator('#mp-recat-confirm').click();
  await page.waitForFunction(() => document.querySelector('.mp-sheet-body')?.textContent.includes('主分类 · 日用'));
  await page.evaluate(() => closeSheet(false));
  await page.evaluate(() => closeRecordPanel(true));

  // 2. Stats screen: Denoise toggle + 4 modes + Scrubbing + 3D Rankings
  await page.evaluate(() => go('stats'));
  await page.waitForSelector('#stats-data:not([hidden])');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${viewportWidth}px stats must not overflow horizontally`);

  // Attribution visible on 购物 (+¥380 (+48%))
  const attrText = await page.locator('.stats-rank-attribution').first().textContent();
  assert.match(attrText, /较上月 \+¥380 \(\+48%\).*主要来自山姆、美团/, `Unexpected attribution text: ${attrText}`);
  await snap(page, viewportWidth, 'stats-category-attr');

  // Interactive scrub on Stats 6M trend bars (capture mid-scrub on previous month to verify historical bar readout + alignment guide + callout)
  await page.evaluate(() => window.__testMetrics.resetHaptics());
  const origTotalText = await page.locator('#stats-total').textContent();
  await scrubHorizontal(page, page.locator('#stats-trend .stats-trend-grid'), 4);
  const octColBox = await page.locator('#stats-trend .stats-trend-point').nth(4).boundingBox();
  await page.mouse.move(octColBox.x + octColBox.width / 2, octColBox.y + octColBox.height * 0.55);
  await page.mouse.down();
  await page.mouse.move(octColBox.x + octColBox.width / 2 - 10, octColBox.y + octColBox.height * 0.55);
  await page.waitForTimeout(60);
  await page.mouse.move(octColBox.x + octColBox.width / 2, octColBox.y + octColBox.height * 0.55);
  await page.mouse.up();
  await page.waitForTimeout(80);
  assert(await page.evaluate(() => window.__testMetrics.getHaptics() > 0), 'Stats trend scrub should trigger haptic ticks');
  assert.equal(await page.locator('#stats-trend .stats-trend-guide').evaluate(el => !el.hidden), true, 'Stats alignment guide should show on scrub');
  assert.equal(await page.locator('#stats-trend .stats-trend-callout').evaluate(el => !el.hidden), true, 'Stats callout pill should show on scrub');
  const prevMonthLabel = await page.evaluate(() => {
    const d = new Date();
    const p = new Date(d.getFullYear(), d.getMonth() - 1, 1);
    return `${p.getMonth() + 1}月`;
  });
  const scrubLabelText = await page.locator('#stats-label').textContent();
  assert(scrubLabelText.includes(prevMonthLabel), `Scrubbing prev month bar must update top readout to ${prevMonthLabel}, got ${scrubLabelText}`);
  assert.match(scrubLabelText, /较上月/, `Top readout must include MoM percentage during scrub, got ${scrubLabelText}`);
  await snap(page, viewportWidth, 'stats-trend-scrub');
  // Reset by clicking blank area of overview card
  await page.locator('#stats-total').click();
  await page.waitForFunction(() => document.querySelector('#stats-trend .stats-trend-guide')?.hidden === true);
  assert.equal(await page.locator('#stats-trend .stats-trend-callout').evaluate(el => el.hidden), true);
  assert.equal(await page.locator('#stats-total').textContent(), origTotalText);

  // Switch to Annual view -> verify all 12 bars sit on one horizontal row & scrubbing reaches second half of year
  await page.locator('[data-stats-period="year"]').click();
  await page.waitForFunction(() => document.querySelectorAll('#stats-trend .stats-trend-point').length === 12);
  const annualRowTops = await page.evaluate(() => {
    const tops = [...document.querySelectorAll('#stats-trend .stats-trend-point')].map(el => Math.round(el.getBoundingClientRect().top));
    return Math.max(...tops) - Math.min(...tops);
  });
  assert(annualRowTops <= 2, `Annual 12-month bars must stay on a single row at ${viewportWidth}px, got spread ${annualRowTops}px`);
  await page.evaluate(() => window.__testMetrics.resetHaptics());
  await scrubHorizontal(page, page.locator('#stats-trend .stats-trend-grid'), 11);
  assert(await page.evaluate(() => window.__testMetrics.getHaptics() > 0), 'Annual 12M bar scrub should trigger haptic ticks');
  assert.equal(await page.locator('#stats-trend .stats-trend-callout').evaluate(el => !el.hidden), true);
  await snap(page, viewportWidth, 'stats-annual-scrub');
  await page.locator('#stats-total').click();
  await page.waitForFunction(() => document.querySelector('#stats-trend .stats-trend-guide')?.hidden === true);
  await page.locator('[data-stats-period="month"]').click();
  await page.waitForFunction(() => document.querySelectorAll('#stats-trend .stats-trend-point').length === 6);

  // Denoise toggle -> default THRESHOLD_1000 (hides u-107 129900, u-108 280000, u-109 62000 => 3 bills, ¥4,719.00)
  await page.locator('#stats-denoise-toggle').click();
  await page.waitForFunction(() => !document.querySelector('#stats-denoise-hint')?.hidden);
  assert.equal(await page.locator('#stats-denoise-hint').textContent(), '已临时隐藏 3 笔大额/偶发支出（共 ¥4,719.00）');
  await snap(page, viewportWidth, 'stats-denoised-1000');

  // Gear sheet -> test THRESHOLD_500 (also hides u-105 72000 => 4 bills, ¥5,439.00) & BUDGET_EXCLUDED_ONLY (only u-109 ¥620.00)
  await page.locator('#stats-denoise-gear').click();
  await page.waitForSelector('.stats-denoise-sheet');
  await snap(page, viewportWidth, 'denoise-threshold-sheet');
  await page.locator('[data-denoise-mode="THRESHOLD_500"]').click();
  await page.waitForFunction(() => document.querySelector('#stats-denoise-hint')?.textContent.includes('4 笔'));
  assert.equal(await page.locator('#stats-denoise-hint').textContent(), '已临时隐藏 4 笔大额/偶发支出（共 ¥5,439.00）');

  await page.locator('#stats-denoise-gear').click();
  await page.locator('[data-denoise-mode="BUDGET_EXCLUDED_ONLY"]').click();
  await page.waitForFunction(() => document.querySelector('#stats-denoise-hint')?.textContent.includes('1 笔'));
  assert.equal(await page.locator('#stats-denoise-hint').textContent(), '已临时隐藏 1 笔大额/偶发支出（共 ¥620.00）');
  const storedDenoise = await page.evaluate(() => JSON.parse(localStorage.getItem('ledger.stats.denoise.v1')));
  assert.equal(storedDenoise.enabled, true);
  assert.equal(storedDenoise.mode, 'BUDGET_EXCLUDED_ONLY');

  // Switch to income -> hides denoise bar; back to expense & turn off denoise
  await page.locator('#stats [data-filter="income"]').click();
  await page.waitForFunction(() => document.querySelector('#stats-denoise-bar')?.hidden === true);
  await page.locator('#stats [data-filter="expense"]').click();
  await page.waitForFunction(() => document.querySelector('#stats-denoise-bar')?.hidden === false);
  await page.locator('#stats-denoise-toggle').click();
  await page.waitForFunction(() => document.querySelector('#stats-denoise-hint')?.hidden === true);

  // Switch 3D tabs: 按 #标签 -> open tag drawer -> verify category subtitle -> open bill -> Back restores drawer
  await page.locator('[data-rank-dim="tag"]').click();
  await page.waitForSelector('[data-ranking-tag="聚餐"]');
  await snap(page, viewportWidth, 'stats-tags');
  await page.locator('[data-ranking-tag="聚餐"]').click();
  await page.waitForSelector('#sheet[open] [data-category-record]');
  const tagSubtext = await page.locator('#sheet[open] .stats-detail-copy small').first().textContent();
  assert.match(tagSubtext, /(购物|数码|交通|餐饮|日用) · \d{4}-\d{2}-\d{2}/, `Expected category prefix in tag drawer row, got ${tagSubtext}`);
  await snap(page, viewportWidth, 'tag-drawer');
  await page.locator('#sheet[open] [data-category-record]').first().click();
  await page.waitForFunction(() => !document.querySelector('#record-panel').hidden && !document.querySelector('#record-panel')._morph);
  await page.locator('#record-page-back').click();
  await page.waitForSelector('#sheet[open] .stats-detail-panel');
  await page.evaluate(() => closeSheet(false));

  // Switch 3D tabs: 按商户 -> toggle 按频次 -> click merchant opens Merchant Profile Sheet
  await page.locator('[data-rank-dim="merchant"]').click();
  await page.waitForSelector('[data-merchant-sort="count"]');
  await page.locator('[data-merchant-sort="count"]').click();
  const topFreqMerchant = await page.locator('[data-ranking-merchant]').first().getAttribute('data-ranking-merchant');
  assert.equal(topFreqMerchant, '瑞幸咖啡', `Expected 瑞幸咖啡 #1 by frequency, got ${topFreqMerchant}`);
  await snap(page, viewportWidth, 'stats-merchants');
  await page.locator('[data-ranking-merchant="山姆"]').click();
  await page.waitForSelector('.mp-sheet-body');
  await page.evaluate(() => closeSheet(false));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${viewportWidth}px stats 3D must not overflow`);

  // 3. Trend page interactive scrubbing
  await page.evaluate(() => go('trend'));
  await page.waitForSelector('#trend-month-bars [data-month-day]');
  await page.evaluate(() => window.__testMetrics.resetHaptics());
  await scrubHorizontal(page, page.locator('#trend-month-bars'), 5);
  assert(await page.evaluate(() => window.__testMetrics.getHaptics() > 0), 'Trend bar scrub should trigger haptic ticks');
  assert.equal(await page.locator('#trend-scrub-line').evaluate(el => !el.hidden), true, 'Trend scrub alignment line must show');
  assert.match(await page.locator('#trend-month-metrics').textContent(), /较前一日/, 'Trend metrics should display day-over-day comparison during scrub');
  await snap(page, viewportWidth, 'trend-scrub');
  // Blank tap restores overview metrics
  await page.locator('#trend-month-metrics').click();
  await page.waitForFunction(() => document.querySelector('#trend-scrub-line')?.hidden === true);
  assert.match(await page.locator('#trend-month-metrics').textContent(), /单日峰值/, 'Tapping blank card resets trend metrics to overview');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${viewportWidth}px trend must not overflow`);

  // 4. Expense-Category page interactive scrubbing (on 日用 which now holds 瑞幸's 3 recategorized days!)
  await page.evaluate(() => openExpenseCategory('日用'));
  await page.waitForSelector('#expense-category-chart');
  await page.evaluate(() => window.__testMetrics.resetHaptics());
  await scrubHorizontal(page, page.locator('#expense-category-chart'), 4);
  assert(await page.evaluate(() => window.__testMetrics.getHaptics() > 0), 'Category chart scrub should trigger haptic ticks');
  assert.equal(await page.locator('#expense-category-callout').evaluate(el => !el.hidden), true, 'Category callout pill must show during scrub');
  const catCountScrub = await page.locator('#expense-category-count').textContent();
  assert.match(catCountScrub, /当日 \d+ 笔/, `Expected scrubbed day count text, got ${catCountScrub}`);
  await snap(page, viewportWidth, 'expense-category-scrub');
  await page.locator('#expense-category-total').click();
  await page.waitForFunction(() => document.querySelector('#expense-category-count')?.textContent.includes('已入账支出'));
  assert.equal(await page.locator('#expense-category-callout').evaluate(el => el.hidden), true);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${viewportWidth}px expense-category must not overflow`);

  // Verify 0-hit denoise gentle hint on previous month (max bill 500.00 under THRESHOLD_1000)
  await page.evaluate(() => {
    const d = new Date();
    const prev = new Date(d.getFullYear(), d.getMonth() - 1, 1);
    month = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
    refresh(true);
    go('stats');
  });
  await page.waitForSelector('#stats-data:not([hidden])');
  await page.locator('#stats-denoise-gear').click();
  await page.locator('[data-denoise-mode="THRESHOLD_1000"]').click();
  await page.waitForFunction(() => document.querySelector('#stats-denoise-hint')?.textContent.includes('当期无触发阈值的偶发支出'));
  await page.locator('#stats-denoise-toggle').click();

  const filteredErrors = errors.filter(msg => !String(msg).includes('themes/theme-2/pages/milestones.js'));
  assert.deepEqual(filteredErrors, [], `Page errors on ${viewportWidth}px: ${JSON.stringify(filteredErrors)}`);
  await context.close();
  console.log(`PASS check-spending-insights (${viewportWidth}x${viewportHeight})`);
}

async function runClassicCompatSuite(browser, viewportWidth, viewportHeight) {
  const fixture = buildFixture();
  const context = await browser.newContext({
    viewport: { width: viewportWidth, height: viewportHeight },
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
  });
  await context.addInitScript(data => {
    try { localStorage.setItem('ledger.firstUse.completed', '1'); } catch (_) {}
    const rows = data.rows;
    const toYm = ms => {
      const d = new Date(ms);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    };
    window.LedgerNative = {
      appearanceTheme: () => 'classic',
      cloudState: () => JSON.stringify({ loggedIn: false }),
      ledgerBooks: () => JSON.stringify({ ok: true, activeBookUid: null, books: [{ uid: null, name: '日常账本', isDefault: true }] }),
      remember: () => {},
      setHomeChrome: () => {},
      holdEntryViewport: () => {},
      snapshotFirst: (m, _q, direction) => {
        const posted = rows.filter(r => !r.bookUid && toYm(r.occurredAt) === m && r.state === 'POSTED' && r.amountCents > 0);
        const list = posted.filter(r => !direction || r.direction === direction);
        return JSON.stringify({
          ok: true,
          dataRevision: '1',
          viewKey: `${m}-1`,
          records: list,
          ledgerView: {
            hasMore: false,
            nextCursor: null,
            summary: {
              month: m,
              activeBookUid: null,
              postedCount: posted.length,
              totals: {
                expense: posted.filter(r => r.direction === 'EXPENSE').reduce((s, r) => s + r.amountCents, 0),
                income: posted.filter(r => r.direction === 'INCOME').reduce((s, r) => s + r.amountCents, 0),
                expenseCount: posted.filter(r => r.direction === 'EXPENSE').length,
                incomeCount: posted.filter(r => r.direction === 'INCOME').length,
              },
              days: [],
              categories: [{ direction: 'EXPENSE', name: '餐饮', amount: 5300, count: 3 }],
              plans: { book: 'daily-book', budget: { month: m, amount: 500000 }, fixed: [], goals: [] },
            },
          },
          accounts: [],
          bankOptions: [],
          recognitionTasks: [],
          customCategories: { expense: ['餐饮', '购物'], income: ['工资'] },
          channels: { ocr: { enabled: true, permitted: true } },
          automatic: { enabled: false, applications: [] },
        });
      },
      categoryRecords: (m, cat, dir) => {
        const list = rows.filter(r => !r.bookUid && toYm(r.occurredAt) === m && r.state === 'POSTED' && r.amountCents > 0 && (!cat || r.category === cat) && (!dir || r.direction === dir));
        return JSON.stringify({ ok: true, records: list, hasMore: false });
      },
      recordDetails: id => JSON.stringify({ ok: true, record: rows.find(x => x.id === Number(id)), rawText: '', history: [] }),
      expenseCategoryPage: (m, cat) => {
        const list = rows.filter(r => !r.bookUid && toYm(r.occurredAt) === m && r.category === cat && r.state === 'POSTED' && r.amountCents > 0);
        const total = list.reduce((s, r) => s + r.amountCents, 0);
        return JSON.stringify({
          ok: true, revision: '1', group: 'all',
          summary: { total, count: list.length, coffeeTotal: 0, coffeeCount: 0, days: [{ day: 1, total, coffee: 0, count: list.length, coffeeCount: 0 }], steps: total ? [total] : [] },
          records: list, nextCursor: null,
        });
      },
    };
  }, fixture);

  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', err => errors.push(err.stack || err.message));
  const server = global.__checkServer;
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html`, { waitUntil: 'load' });
  await page.evaluate(() => { refresh(true); });
  for (const target of ['ledger', 'stats', 'trend', 'home']) {
    await page.evaluate(p => go(p), target);
    await page.waitForTimeout(80);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `Classic ${viewportWidth}px ${target} overflow`);
  }
  await page.evaluate(() => openExpenseCategory('餐饮'));
  await page.waitForSelector('#expense-category-chart');
  await page.evaluate(() => go('ledger'));
  await page.locator('[data-record]').first().click();
  await page.waitForFunction(() => !document.querySelector('#record-panel').hidden && !document.querySelector('#record-panel')._morph);
  const filteredErrors = errors.filter(msg => !String(msg).includes('themes/theme-2/pages/milestones.js'));
  assert.deepEqual(filteredErrors, [], `Classic compat errors on ${viewportWidth}px: ${JSON.stringify(filteredErrors)}`);
  await context.close();
  console.log(`PASS classic-compat (${viewportWidth}x${viewportHeight})`);
}

(async () => {
  const server = await startWebServer();
  global.__checkServer = server;
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  });
  try {
    await runViewportSuite(browser, 320, 740);
    await runViewportSuite(browser, 393, 852);
    await runClassicCompatSuite(browser, 320, 740);
    await runClassicCompatSuite(browser, 393, 852);
  } finally {
    await browser.close();
    server.close();
  }
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
