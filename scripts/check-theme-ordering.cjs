'use strict';
/**
 * End-to-end verification:
 * - Legacy Theme 1 (`classic`) is re-indexed as Theme 0, hidden, and never appears in the app.
 * - Default and legacy-classic boots resolve automatically to `theme-2` (new #1).
 * - All visible core themes (`theme-2` onward) are automatically ordered and numbered 1..N.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || path.resolve(__dirname, '../tools/ui-checks/node_modules/playwright'));

const WEB_ROOT = path.resolve(__dirname, '../app/src/main/assets/web');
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

function startServer() {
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
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function runScenario(browser, port, { label, nativeTheme, width }) {
  const context = await browser.newContext({ viewport: { width, height: 852 }, reducedMotion: 'reduce' });
  await context.addInitScript(themeArg => {
    try { localStorage.setItem('ledger.firstUse.completed', '1'); } catch (_) {}
    if (themeArg !== '__NONE__') {
      window.LedgerNative = {
        appearanceTheme: () => themeArg,
        applyAppearanceTheme: id => JSON.stringify(id === 'classic' || id === 'theme-0' ? { ok: false, error: '主题不可用' } : { ok: true }),
        useAppearanceTheme: id => id !== 'classic' && id !== 'theme-0',
        cloudState: () => JSON.stringify({ loggedIn: true, vipActive: true, username: '测试用户', syncStatus: '已同步' }),
        snapshot: () => JSON.stringify({
          ok: true,
          records: [],
          ledgerView: { hasMore: false, summary: { month: '2026-11', postedCount: 0, totals: { expense: 0, income: 0, expenseCount: 0, incomeCount: 0 }, days: [], categories: [], plans: { book: 'default', month: '2026-11', budget: 500000, budgetSpent: 0, goals: [], payments: [] } } },
          categoryIcons: { book: 'default', choices: {} },
          recognitionTasks: [],
          channels: { ocr: { enabled: true, permitted: true } },
          accounts: [],
          vipActive: true,
        }),
        remember: () => {},
        setHomeChrome: () => {},
        holdEntryViewport: () => {},
      };
    }
  }, nativeTheme);

  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));

  await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load' });
  await page.evaluate(() => { go('themes', null, false); });

  const report = await page.evaluate(() => {
    const list = window.LedgerThemes.list();
    const flagshipCards = [...document.querySelectorAll('#t2-flagship-track .t2-flagship-card')].map(el => ({
      id: el.dataset.theme,
      order: Number(el.dataset.themeOrder),
      num: el.querySelector('[data-theme-num]')?.textContent?.trim() || '',
      title: el.querySelector('[data-theme-title]')?.textContent?.trim() || '',
    }));
    const posterCards = [...document.querySelectorAll('#t2-poster-grid .t2-poster-card')].map(el => ({
      id: el.dataset.theme,
      order: Number(el.dataset.themeOrder),
      num: el.querySelector('[data-theme-num]')?.textContent?.trim() || '',
      title: el.querySelector('[data-theme-title]')?.textContent?.trim() || '',
    }));
    return {
      current: window.LedgerThemes.current(),
      datasetTheme: document.documentElement.dataset.ledgerTheme,
      datasetOrder: Number(document.documentElement.dataset.ledgerThemeOrder),
      classicHidden: window.LedgerThemes.isHidden('classic'),
      themeZeroHidden: window.LedgerThemes.isHidden('theme-0'),
      classicOrder: window.LedgerThemes.orderOf('classic'),
      themeZeroOrder: window.LedgerThemes.orderOf('theme-0'),
      listLength: list.length,
      listHasClassic: list.some(item => item.id === 'classic' || item.id === 'theme-0'),
      firstTwo: list.slice(0, 2).map(x => [x.id, x.order]),
      tabCount: document.getElementById('t2-tab-theme-count')?.textContent?.trim(),
      hasClassicDom: Boolean(document.querySelector('[data-theme="classic"], [data-theme="theme-0"]')),
      flagshipDots: document.querySelectorAll('#t2-flagship-dots i').length,
      flagshipCards,
      posterCount: posterCards.length,
      posterOrdersStrictlyContiguous: posterCards.every((c, idx) => c.order === idx + 3 && c.num === `#${idx + 3}`),
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
    };
  });

  assert.equal(report.current, 'theme-2', `${label}: expected theme-2 active`);
  assert.equal(report.datasetTheme, 'theme-2', `${label}: dataset theme`);
  assert.equal(report.datasetOrder, 1, `${label}: dataset order`);
  assert.equal(report.classicHidden, true);
  assert.equal(report.themeZeroHidden, true);
  assert.equal(report.classicOrder, 0);
  assert.equal(report.themeZeroOrder, 0);
  assert.equal(report.listLength, 2);
  assert.equal(report.listHasClassic, false);
  assert.deepEqual(report.firstTwo, [
    ['theme-2', 1],
    ['theme-3', 2],
  ]);
  assert.equal(report.tabCount, '2');
  assert.equal(report.hasClassicDom, false);
  assert.equal(report.flagshipDots, 2);
  assert.deepEqual(report.flagshipCards.map(c => [c.id, c.order, c.num]), [
    ['theme-2', 1, '#1'],
    ['theme-3', 2, '#2'],
  ]);
  assert.equal(report.posterCount, 0);
  assert.equal(report.posterOrdersStrictlyContiguous, true);
  assert.equal(report.overflow, false, `${label}: horizontal overflow at ${width}px`);

  // Verify preview filmstrip has zero classic and search for "classic" / "77记账经典" yields 0 results
  await page.evaluate(() => window.LedgerThemeSettings.openPreview('theme-2', 'home'));
  const filmIds = await page.evaluate(() =>
    [...document.querySelectorAll('#t2-preview-filmstrip [data-film-theme]')].map(el => el.dataset.filmTheme)
  );
  assert(!filmIds.includes('classic') && !filmIds.includes('theme-0'), `Filmstrip leaked classic: ${filmIds}`);
  assert.deepEqual(filmIds, ['theme-2', 'theme-3']);

  await page.evaluate(() => { go('themes', null, false); });
  await page.fill('#t2-theme-search', '77记账经典');
  const classicSearchVisible = await page.evaluate(() =>
    [...document.querySelectorAll('#theme-list .theme-card')].filter(el => !el.hidden).length
  );
  assert.equal(classicSearchVisible, 0, 'Searching for hidden classic theme must return 0 results');

  await page.fill('#t2-theme-search', '主题1');
  const theme1SearchIds = await page.evaluate(() =>
    [...document.querySelectorAll('#theme-list .theme-card')].filter(el => !el.hidden).map(el => el.dataset.theme)
  );
  assert(theme1SearchIds.includes('theme-2'), `Searching 主题1 should match theme-2, got ${theme1SearchIds}`);

  assert.deepEqual(errors, [], `${label}: unexpected page errors ${JSON.stringify(errors)}`);
  await context.close();
  console.log(`PASS ${label} (${width}px): classic=theme-0 hidden, 2 visible core themes ordered #1..#2`);
}

(async () => {
  const server = await startServer();
  const port = server.address().port;
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  });
  try {
    await runScenario(browser, port, { label: 'default-no-native', nativeTheme: '__NONE__', width: 393 });
    await runScenario(browser, port, { label: 'legacy-classic-fallback', nativeTheme: 'classic', width: 320 });
    await runScenario(browser, port, { label: 'legacy-theme0-fallback', nativeTheme: 'theme-0', width: 393 });
  } finally {
    await browser.close();
    server.close();
  }
})();
