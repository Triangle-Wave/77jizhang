'use strict';

/**
 * Generates authentic Theme-3 ("浅海琉璃 · 浅海浮光琉璃风") WebP preview screenshots
 * from the real WebView bundle using synthetic demo data (zero personal/private data),
 * plus live review PNGs in huiming-ui-review for Chief Designer visual inspection.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || path.resolve(__dirname, '../tools/ui-checks/node_modules/playwright'));

const REPO_ROOT = path.resolve(__dirname, '..');
const WEB_ROOT = path.resolve(REPO_ROOT, 'app/src/main/assets/web');
const OUTPUT_DIR = path.resolve(REPO_ROOT, 'app/src/main/assets/web/themes/theme-3/previews');
const CLASSIC_DIR = path.resolve(REPO_ROOT, 'app/src/main/assets/web/themes/classic/previews');
const REVIEW_DIR = path.resolve(REPO_ROOT, '../huiming-ui-review');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

function startStaticWebServer() {
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
    const target = path.resolve(WEB_ROOT, rel);
    if (!target.startsWith(WEB_ROOT) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
      res.writeHead(404);
      res.end();
      return;
    }
    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(fs.readFileSync(target));
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function buildSyntheticPayload() {
  const now = new Date();
  const year = now.getFullYear();
  const monthNum = now.getMonth() + 1;
  const pad = (n) => String(n).padStart(2, '0');
  const monthKey = `${year}-${pad(monthNum)}`;
  const daysInMonth = new Date(year, monthNum, 0).getDate();
  const todayDay = Math.min(Math.max(now.getDate(), 3), daysInMonth - 2);
  const yesterDay = Math.max(1, todayDay - 1);
  const earlierDay = Math.max(1, todayDay - 2);

  const at = (d, h, m) => new Date(year, monthNum - 1, d, h, m, 0, 0).getTime();
  const dueSoonDay = Math.min(daysInMonth, todayDay + 4);
  const paidDay = Math.max(1, todayDay - 3);

  const records = [
    {
      id: 101,
      amountCents: 3850,
      direction: 'EXPENSE',
      merchant: '精品手冲咖啡',
      category: '餐饮',
      occurredAt: at(todayDay, 14, 20),
      note: '冰美式 SOE',
      state: 'POSTED',
      source: 'OCR',
      captureMode: 'page',
      origin: 'wechat_auto',
      paymentProvider: 'wechat',
      bookUid: null,
      bookName: '日常账本',
    },
    {
      id: 102,
      amountCents: 4200,
      direction: 'EXPENSE',
      merchant: '城市地铁通勤',
      category: '交通',
      occurredAt: at(todayDay, 8, 35),
      note: '乘车码核销',
      state: 'POSTED',
      source: 'NOTIFICATION',
      bookUid: null,
      bookName: '日常账本',
    },
    {
      id: 103,
      amountCents: 26800,
      direction: 'EXPENSE',
      merchant: '云端书店选书',
      category: '教育',
      occurredAt: at(yesterDay, 19, 40),
      note: '量化与工业设计',
      state: 'POSTED',
      source: 'MANUAL',
      bookUid: null,
      bookName: '日常账本',
    },
    {
      id: 104,
      amountCents: 18600,
      direction: 'EXPENSE',
      merchant: '有机生鲜市集',
      category: '日用',
      occurredAt: at(yesterDay, 10, 15),
      note: '周末采购',
      state: 'POSTED',
      source: 'IMAGE',
      paymentProvider: 'alipay',
      bookUid: null,
      bookName: '日常账本',
    },
    {
      id: 105,
      amountCents: 120550,
      direction: 'EXPENSE',
      merchant: '桌面工学支架',
      category: '购物',
      occurredAt: at(earlierDay, 16, 10),
      note: '铝合金显示器臂',
      state: 'POSTED',
      source: 'OCR',
      captureMode: 'page',
      origin: 'payment_auto',
      bookUid: null,
      bookName: '日常账本',
    },
    {
      id: 106,
      amountCents: 1850000,
      direction: 'INCOME',
      merchant: '月度薪资入账',
      category: '工资',
      occurredAt: at(earlierDay, 9, 30),
      note: '税后薪资',
      state: 'POSTED',
      source: 'SMS',
      bookUid: null,
      bookName: '日常账本',
    },
  ];

  const expenseRecords = records.filter((r) => r.direction === 'EXPENSE');
  const incomeRecords = records.filter((r) => r.direction === 'INCOME');
  const totalExpense = expenseRecords.reduce((s, r) => s + r.amountCents, 0);
  const totalIncome = incomeRecords.reduce((s, r) => s + r.amountCents, 0);

  const dayMap = new Map();
  for (const r of records) {
    const d = new Date(r.occurredAt).getDate();
    const k = `${d}:${r.direction}`;
    const prev = dayMap.get(k) || { day: d, direction: r.direction, amount: 0, count: 0 };
    prev.amount += r.amountCents;
    prev.count += 1;
    dayMap.set(k, prev);
  }

  const catMap = new Map();
  for (const r of records) {
    const k = `${r.direction}:${r.category}`;
    const prev = catMap.get(k) || { name: r.category, direction: r.direction, amount: 0, count: 0 };
    prev.amount += r.amountCents;
    prev.count += 1;
    catMap.set(k, prev);
  }

  const accounts = [
    { id: 1, uid: 'demo-bank-cmb', name: '招商银行储蓄卡', kind: 'bank_cmb', type: 'ASSET', bucket: 'LIQUID', amountCents: 6860000, earmarkedCents: 1850000 },
    { id: 2, uid: 'demo-wechat', name: '微信零钱通', kind: 'wechat', type: 'ASSET', bucket: 'STEADY', amountCents: 2420000, earmarkedCents: 0 },
    { id: 3, uid: 'demo-fund', name: '全球指数基金', kind: 'inv_fund', type: 'ASSET', bucket: 'GROWTH', amountCents: 6088000, earmarkedCents: 0 },
  ];

  const plans = {
    book: 'demo-book-default',
    month: monthKey,
    budget: 800000,
    budgetSpent: totalExpense,
    reviewCount: 1,
    archivedCount: 2,
    totalActiveSavedCents: 1850000,
    reimbursement: {
      pendingCount: 2,
      pendingAmountCents: 86000,
      settledMonthCount: 1,
      settledMonthAmountCents: 32000,
    },
    goals: [
      {
        id: 1,
        name: '冲绳离岛浮潜行',
        icon: 'travel',
        mode: 'FIXED',
        saved: 1200000,
        target: 1800000,
        installmentDay: 10,
        installmentAmount: 200000,
        targetDate: `${year}-12-15`,
        remind: true,
        activeDays: 86,
        buckets: [{ accountUid: 'demo-bank-cmb', accountName: '招商银行储蓄卡', amountCents: 1200000 }],
      },
      {
        id: 2,
        name: '微单水下壳基金',
        icon: 'camera',
        mode: 'FREE',
        saved: 650000,
        target: 980000,
        installmentDay: 15,
        installmentAmount: 0,
        targetDate: `${year}-12-28`,
        remind: false,
        activeDays: 42,
        buckets: [],
      },
    ],
    payments: [
      {
        id: 11,
        kind: 'internet',
        name: '家庭千兆宽带',
        amount: 12900,
        paidAmount: 0,
        due: `${monthKey}-${pad(dueSoonDay)}`,
        starts: `${year}-01-01`,
        day: dueSoonDay,
        repeat: true,
        paid: false,
        autoRecord: true,
        remindDays: 3,
        remindAt: '09:00',
        accountId: 1,
        accountName: '招商银行储蓄卡',
      },
      {
        id: 12,
        kind: 'utilities',
        name: '水电燃气费',
        amount: 21600,
        paidAmount: 21600,
        due: `${monthKey}-${pad(paidDay)}`,
        starts: `${year}-01-01`,
        day: paidDay,
        repeat: true,
        paid: true,
        paidAt: at(paidDay, 11, 20),
        recorded: true,
        autoRecord: true,
        remindDays: 1,
        remindAt: '09:00',
        accountId: 2,
        accountName: '微信零钱通',
      },
    ],
  };

  const snapshot = {
    ok: true,
    dataRevision: 'demo-rev-t3-01',
    viewKey: `demo-view-${monthKey}`,
    records: expenseRecords,
    allRecords: records,
    ledgerView: {
      hasMore: false,
      nextCursor: null,
      summary: {
        month: monthKey,
        activeBookUid: null,
        postedCount: records.length,
        totals: {
          expense: totalExpense,
          income: totalIncome,
          expenseCount: expenseRecords.length,
          incomeCount: incomeRecords.length,
        },
        days: [...dayMap.values()],
        categories: [...catMap.values()],
        plans,
      },
    },
    categoryIcons: {
      book: 'demo-book-default',
      choices: {},
    },
    recognitionTasks: [],
    channels: {
      ocr: { enabled: true, permitted: true },
      sms: { enabled: false, permitted: false },
      notification: { enabled: true, permitted: true },
    },
    accounts,
    assetPulse: {
      monthDeltaCents: 685000,
      lastCheckupAt: at(yesterDay, 20, 0),
      daysSinceCheckup: 1,
    },
    bankOptions: [],
    customCategories: { expense: [], income: [] },
    automationRunning: true,
    automatic: {
      enabled: true,
      applications: [
        { packageName: 'com.tencent.mm', label: '微信', installed: true, selected: true },
        { packageName: 'com.eg.android.AlipayGphone', label: '支付宝', installed: true, selected: true },
      ],
    },
    screenshotStorage: { count: 12, bytes: 2457600 },
    captureHealth: { enabled: true, ready: true },
    activeBookUid: null,
    activeBookName: '日常账本',
    activeBookIcon: 'daily',
    booksCount: 2,
    vipActive: true,
    vipIsTrial: false,
    unreadSupportCount: 0,
  };

  const cloudState = {
    loggedIn: true,
    busy: false,
    username: '海盐小海獭',
    activeUser: 'demo-user-t3',
    needsLink: false,
    vipActive: true,
    vipIsTrial: false,
    unreadSupportCount: 0,
    syncStatus: '已同步 · 刚刚',
    conflicts: [],
    error: '',
  };

  return { monthKey, snapshot, cloudState, totalExpense };
}

async function waitImagesLoaded(page) {
  await page.evaluate(async () => {
    await document.fonts?.ready;
    const imgs = [...document.querySelectorAll('img')].filter((img) => {
      const rect = img.getBoundingClientRect();
      return !img.hidden && rect.width > 0 && rect.height > 0 && img.src;
    });
    await Promise.allSettled(
      imgs.map((img) => (img.complete && img.naturalWidth > 0 ? Promise.resolve() : img.decode().catch(() => {})))
    );
  });
  await page.waitForTimeout(140);
}

async function pngBufferToWebp(converterPage, pngBuffer, quality = 0.9) {
  const base64Png = pngBuffer.toString('base64');
  const base64Webp = await converterPage.evaluate(
    async ({ b64, q }) => {
      const res = await fetch(`data:image/png;base64,${b64}`);
      const blob = await res.blob();
      const bmp = await createImageBitmap(blob);
      const canvas = new OffscreenCanvas(bmp.width, bmp.height);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bmp, 0, 0);
      bmp.close();
      const webpBlob = await canvas.convertToBlob({ type: 'image/webp', quality: q });
      const buf = await webpBlob.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
      }
      return btoa(binary);
    },
    { b64: base64Png, q: quality }
  );
  return Buffer.from(base64Webp, 'base64');
}

function installNativeMock(context, payload, activeThemeId) {
  return context.addInitScript(({ data, themeId }) => {
    try { localStorage.setItem('ledger.firstUse.completed', '1'); } catch (_) {}
    const allRecords = data.snapshot.allRecords;
    window.LedgerNative = {
      appearanceTheme: () => themeId,
      setAppearanceTheme: () => JSON.stringify({ ok: true, current: themeId }),
      applyAppearanceTheme: () => JSON.stringify({ ok: true }),
      useAppearanceTheme: () => true,
      cloudState: () => JSON.stringify(data.cloudState),
      snapshot: () => JSON.stringify(data.snapshot),
      snapshotView: (_month, _query, _limit, direction) => {
        const filtered = allRecords.filter((r) => (direction === 'INCOME' ? r.direction === 'INCOME' : r.direction !== 'INCOME'));
        return JSON.stringify({ ...data.snapshot, records: filtered });
      },
      snapshotFirst: (_month, _query, direction) => {
        const filtered = allRecords.filter((r) => (direction === 'INCOME' ? r.direction === 'INCOME' : r.direction !== 'INCOME'));
        return JSON.stringify({ ...data.snapshot, records: filtered });
      },
      categoryRecords: (_month, category, direction, offset = 0) => {
        const filtered = allRecords
          .filter((r) => (!category || r.category === category) && (!direction || r.direction === direction))
          .sort((a, b) => b.occurredAt - a.occurredAt || b.id - a.id);
        return JSON.stringify({
          ok: true,
          records: filtered.slice(offset, offset + 20),
          hasMore: offset + 20 < filtered.length,
        });
      },
      monthlyBudget: () =>
        JSON.stringify({
          ok: true,
          amount: 800000,
          spent: data.totalExpense,
          categories: [],
        }),
      monthlyBudgetSummary: () =>
        JSON.stringify({
          ok: true,
          totalBudgetCents: 800000,
          budgetCents: 800000,
        }),
      monthlyFinancialReview: () =>
        JSON.stringify({
          ok: true,
          expenseCents: data.totalExpense,
          expenseCount: 5,
          incomeCents: 1850000,
          incomeCount: 1,
        }),
      safeToSpendOverview: () =>
        JSON.stringify({
          ok: true,
          budgetCents: 800000,
          todayRemainingCents: 98500,
          unpaidFixedExpenseCents: 12900,
          remainingDaysIncludingToday: 6,
        }),
      reimbursementPoolScoped: () =>
        JSON.stringify({
          ok: true,
          pendingCount: 2,
          pendingAmountCents: 86000,
          items: [
            { id: 501, merchant: '高铁差旅票', amountCents: 54000, occurredAt: Date.now() - 86400000, status: 'PENDING' },
            { id: 502, merchant: '客户商务咖啡', amountCents: 32000, occurredAt: Date.now() - 172800000, status: 'PENDING' },
          ],
        }),
      reimbursementPool: () =>
        JSON.stringify({
          ok: true,
          pendingCount: 2,
          pendingAmountCents: 86000,
          items: [],
        }),
      planPaymentMonth: () =>
        JSON.stringify({
          ok: true,
          payments: data.snapshot.ledgerView.summary.plans.payments,
        }),
      coolingPoolOverview: () =>
        JSON.stringify({
          ok: true,
          activeItems: [],
          abandonedSavedCents: 42000,
          downgradeSavedCents: 0,
        }),
      socialLedgerOverview: () =>
        JSON.stringify({
          ok: true,
          iou: { openItems: [] },
        }),
      gearOverview: () =>
        JSON.stringify({
          ok: true,
          activeDailyCostCents: 1280,
          activeItems: [
            { id: 1, name: 'MacBook Pro M4', icon: 'laptop', priceCents: 1499900, purchasedAt: Date.now() - 120 * 86400000, daysOwned: 120, dailyCostCents: 12500 },
          ],
        }),
      ledgerBooks: () =>
        JSON.stringify({
          ok: true,
          vipActive: true,
          activeBookUid: null,
          maxCustomBooks: 20,
          books: [
            { uid: null, name: '日常账本', icon: 'daily', isDefault: true, expenseCents: data.totalExpense, incomeCents: 1850000, count: 6 },
            { uid: 'demo-book-travel', name: '瑞士雪山账本', icon: 'travel', isDefault: false, expenseCents: 320000, incomeCents: 0, count: 8 },
          ],
        }),
      assetNetWorthSeries: () =>
        JSON.stringify({
          ok: true,
          points: [
            { at: Date.now() - 30 * 86400000, assetsCents: 14680000, debtCents: 0, netWorthCents: 14680000 },
            { at: Date.now(), assetsCents: 15368000, debtCents: 0, netWorthCents: 15368000 },
          ],
        }),
      checkupPreferences: () => JSON.stringify({ ok: true, enabled: false, dayOfMonth: 1, hour: 20, minute: 0 }),
      quickEntryTemplates: () =>
        JSON.stringify({
          ok: true,
          templates: [],
          suggestions: [
            { title: '地铁通勤', merchant: '地铁', amountCents: 400, direction: 'EXPENSE', category: '交通', note: '', reimbursePending: false },
            { title: '工作简餐', merchant: '轻食简餐', amountCents: 2800, direction: 'EXPENSE', category: '餐饮', note: '', reimbursePending: false },
            { title: '冰美式', merchant: '精品手冲咖啡', amountCents: 1850, direction: 'EXPENSE', category: '餐饮', note: '', reimbursePending: false },
          ],
        }),
      supportDiagnostics: () => JSON.stringify({ appVersion: '0.6.0-v6', theme: themeId }),
      remember: () => {},
      setHomeChrome: () => {},
      holdEntryViewport: () => {},
      savingsNotificationAllowed: () => true,
      requestVipOverview: () => {},
    };
  }, { data: payload, themeId: activeThemeId });
}

(async () => {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const payload = buildSyntheticPayload();
  const webServer = await startStaticWebServer();
  const serverPort = webServer.address().port;

  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  });

  try {
    const converterPage = await browser.newPage();
    await converterPage.setContent('<!doctype html><meta charset="utf-8"><title>webp-converter</title>');

    const context = await browser.newContext({
      viewport: { width: 390, height: 780 },
      deviceScaleFactor: 2,
      reducedMotion: 'reduce',
      locale: 'zh-CN',
      timezoneId: 'Asia/Shanghai',
    });
    await installNativeMock(context, payload, 'theme-3');

    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(`http://127.0.0.1:${serverPort}/index.html`, { waitUntil: 'load' });
    await page.evaluate(() => {
      document.documentElement.style.setProperty('--home-status-inset', '10px');
      refresh(true);
      window.ThemeTwoHome?.refresh?.();
    });
    await waitImagesLoaded(page);

    const captures = [
      {
        file: 'home.webp',
        review: '77-theme3-live-01-home.png',
        prepare: async () => {
          await page.evaluate(() => {
            closeSheet(false);
            if (manualOpen) closeManual(false);
            go('home', null, false);
            window.ThemeTwoHome?.refresh?.();
            document.getElementById('home').scrollTop = 0;
          });
        },
      },
      {
        file: 'ledger.webp',
        review: '77-theme3-live-02-ledger.png',
        prepare: async () => {
          await page.evaluate(() => {
            closeSheet(false);
            if (manualOpen) closeManual(false);
            go('ledger', null, false);
            document.querySelector('#ledger .ledger-scroll').scrollTop = 0;
          });
        },
      },
      {
        file: 'picker.webp',
        review: '77-theme3-live-03-picker.png',
        prepare: async () => {
          await page.evaluate(() => {
            closeSheet(false);
            if (manualOpen) closeManual(false);
            go('ledger', null, false);
            chooseMonth();
          });
        },
      },
      {
        file: 'manual.webp',
        review: '77-theme3-live-04-manual-keypad.png',
        prepare: async () => {
          await page.evaluate(() => {
            closeSheet(false);
            if (manualOpen) closeManual(false);
            go('home', null, false);
            beginManual(true);
            const amt = document.getElementById('manual-amount');
            const note = document.getElementById('manual-note');
            amt.value = '38.50';
            note.value = '冰美式 SOE';
            amt.dispatchEvent(new Event('input', { bubbles: true }));
            amt.blur();
          });
        },
      },
      {
        file: 'manual-category-icons.webp',
        review: '77-theme3-live-05-manual-icons.png',
        prepare: async () => {
          await page.evaluate(() => {
            closeSheet(false);
            if (!manualOpen) beginManual(true);
            const amt = document.getElementById('manual-amount');
            const note = document.getElementById('manual-note');
            amt.value = '38.50';
            note.value = '精品手冲咖啡';
            amt.dispatchEvent(new Event('input', { bubbles: true }));
            amt.blur();
            document.getElementById('manual-bill-picker').click();
          });
        },
      },
      {
        file: 'plans.webp',
        review: '77-theme3-live-06-plans.png',
        prepare: async () => {
          await page.evaluate(() => {
            closeSheet(false);
            if (manualOpen) closeManual(false);
            go('plans', null, false);
            document.activeElement?.blur?.();
            document.getElementById('plans').scrollTop = 0;
          });
        },
      },
      {
        file: 'settings.webp',
        review: '77-theme3-live-07-settings.png',
        prepare: async () => {
          await page.evaluate(() => {
            closeSheet(false);
            if (manualOpen) closeManual(false);
            go('settings', null, false);
            document.activeElement?.blur?.();
            document.getElementById('settings').scrollTop = 0;
          });
        },
      },
    ];

    for (const item of captures) {
      await item.prepare();
      await waitImagesLoaded(page);
      const png = await page.screenshot({ type: 'png' });
      const webp = await pngBufferToWebp(converterPage, png, 0.9);

      assert.equal(webp.subarray(0, 4).toString('ascii'), 'RIFF', `${item.file} must start with RIFF`);
      assert.equal(webp.subarray(8, 12).toString('ascii'), 'WEBP', `${item.file} must contain WEBP header`);
      assert(webp.length > 6000, `${item.file} unexpectedly small (${webp.length} bytes)`);

      fs.writeFileSync(path.join(OUTPUT_DIR, item.file), webp);
      if (fs.existsSync(REVIEW_DIR) && item.review) {
        fs.writeFileSync(path.join(REVIEW_DIR, item.review), png);
      }

      const classicPath = path.join(CLASSIC_DIR, item.file);
      if (fs.existsSync(classicPath)) {
        const classicBytes = fs.readFileSync(classicPath);
        assert(!webp.equals(classicBytes), `${item.file} must not match classic placeholder`);
      }
      console.log(`Generated ${item.file} (${(webp.length / 1024).toFixed(1)} KB)`);
    }

    // Now capture Assets CFO, Theme Studio (Theme 3 active), and Preview Stage (after previews exist!)
    if (fs.existsSync(REVIEW_DIR)) {
      await page.setViewportSize({ width: 393, height: 852 });
      await page.evaluate(() => {
        closeSheet(false);
        if (manualOpen) closeManual(false);
        go('assets', null, false);
      });
      await waitImagesLoaded(page);
      fs.writeFileSync(path.join(REVIEW_DIR, '77-theme3-live-08-assets.png'), await page.screenshot({ type: 'png' }));

      await page.evaluate(() => { go('themes', null, false); });
      await waitImagesLoaded(page);
      fs.writeFileSync(path.join(REVIEW_DIR, '77-theme3-live-09-studio-top.png'), await page.screenshot({ type: 'png' }));

      await page.evaluate(() => { document.getElementById('t2-widget-gallery')?.scrollIntoView({ block: 'start' }); });
      await waitImagesLoaded(page);
      fs.writeFileSync(path.join(REVIEW_DIR, '77-theme3-live-10-studio-widgets.png'), await page.screenshot({ type: 'png' }));

      await page.evaluate(() => { window.LedgerThemeSettings.openPreview('theme-3', 'manual'); });
      await waitImagesLoaded(page);
      fs.writeFileSync(path.join(REVIEW_DIR, '77-theme3-live-11-preview-stage.png'), await page.screenshot({ type: 'png' }));

      await page.evaluate(() => {
        go('home', null, false);
        beginManual(true);
        const amt = document.getElementById('manual-amount');
        amt.value = '128.00';
        amt.dispatchEvent(new Event('input', { bubbles: true }));
        window.ThemeTwoManualKeypad?.open?.();
        amt.focus();
      });
      await waitImagesLoaded(page);
      fs.writeFileSync(path.join(REVIEW_DIR, '77-theme3-live-04b-keypad-open.png'), await page.screenshot({ type: 'png' }));
    }

    assert.deepEqual(errors, [], `Unexpected page errors in theme-3: ${errors.join('; ')}`);
    await context.close();

    // Also verify Theme Studio from theme-2 showing the new Theme-3 Lookbook card!
    if (fs.existsSync(REVIEW_DIR)) {
      const ctx2 = await browser.newContext({
        viewport: { width: 393, height: 852 },
        deviceScaleFactor: 2,
        reducedMotion: 'reduce',
        locale: 'zh-CN',
        timezoneId: 'Asia/Shanghai',
      });
      await installNativeMock(ctx2, payload, 'theme-2');
      const page2 = await ctx2.newPage();
      const errs2 = [];
      page2.on('pageerror', (err) => errs2.push(err.message));
      await page2.goto(`http://127.0.0.1:${serverPort}/index.html`, { waitUntil: 'load' });
      await page2.evaluate(() => {
        document.documentElement.style.setProperty('--home-status-inset', '10px');
        refresh(true);
        go('themes', null, false);
      });
      await waitImagesLoaded(page2);
      fs.writeFileSync(path.join(REVIEW_DIR, '77-theme2-studio-with-t3.png'), await page2.screenshot({ type: 'png' }));
      assert.deepEqual(errs2, [], `Unexpected page errors in theme-2 studio: ${errs2.join('; ')}`);
      await ctx2.close();
    }
  } finally {
    await browser.close();
    webServer.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
