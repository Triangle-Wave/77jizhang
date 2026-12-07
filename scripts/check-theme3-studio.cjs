'use strict';
/**
 * End-to-end functional, responsive, and visual redline verification for
 * Theme 3 ("浅海琉璃 · 浅海浮光琉璃风" / themes/theme-3).
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || path.resolve(__dirname, '../tools/ui-checks/node_modules/playwright'));

const REPO_ROOT = path.resolve(__dirname, '..');
const WEB_ROOT = path.resolve(REPO_ROOT, 'app/src/main/assets/web');
const T3_ROOT = path.resolve(WEB_ROOT, 'themes/theme-3');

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

function checkStaticRedlines() {
  const walk = (dir, out = []) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full, out);
      else if (ent.isFile() && ent.name.endsWith('.css')) out.push(full);
    }
    return out;
  };
  const cssFiles = walk(T3_ROOT);
  assert(cssFiles.length >= 65, `Expected full Theme-3 CSS suite, found ${cssFiles.length}`);
  for (const file of cssFiles) {
    const rel = path.relative(T3_ROOT, file).replace(/\\/g, '/');
    const txt = fs.readFileSync(file, 'utf8');
    assert(!txt.includes('[data-ledger-theme="theme-2"]'), `${rel} still contains [data-ledger-theme="theme-2"]`);
    if (rel !== 'pages/theme-settings.css') {
      const peachHits = txt.match(/#(ea5e44|fa6552|ffa062|fffbf7|ffe7e6|fff5e6)\b/gi) || [];
      assert.equal(peachHits.length, 0, `${rel} leaked Theme-2 peach hexes: ${peachHits.join(', ')}`);
    }
  }
  const icons = fs.readdirSync(path.join(T3_ROOT, 'assets/category-icons')).filter(n => n.endsWith('.png'));
  assert(icons.length >= 124, `Expected >=124 Theme-3 geometric icons, found ${icons.length}`);
}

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
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

(async () => {
  checkStaticRedlines();
  const server = await startStaticWebServer();
  const port = server.address().port;
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  });

  try {
    for (const width of [320, 393]) {
      const context = await browser.newContext({ viewport: { width, height: 852 }, reducedMotion: 'reduce' });
      await context.addInitScript(() => {
        try { localStorage.setItem('ledger.firstUse.completed', '1'); } catch (_) {}
        window.LedgerNative = {
          appearanceTheme: () => 'theme-3',
          applyAppearanceTheme: () => JSON.stringify({ ok: true }),
          useAppearanceTheme: () => true,
          cloudState: () => JSON.stringify({ loggedIn: true, vipActive: true, username: '测试用户', syncStatus: '已同步' }),
          snapshot: () => JSON.stringify({
            ok: true,
            records: [],
            ledgerView: { hasMore: false, summary: { month: '2026-11', postedCount: 0, totals: { expense: 0, income: 0, expenseCount: 0, incomeCount: 0 }, days: [], categories: [], plans: { book: 'default', month: '2026-11', budget: 500000, budgetSpent: 120000, goals: [], payments: [] } } },
            categoryIcons: { book: 'default', choices: {} },
            recognitionTasks: [],
            channels: { ocr: { enabled: true, permitted: true } },
            accounts: [{ id: 1, uid: 'a1', name: '招商银行', kind: 'bank_cmb', type: 'ASSET', bucket: 'LIQUID', amountCents: 500000 }],
            vipActive: true,
          }),
          remember: () => {},
          setHomeChrome: () => {},
          holdEntryViewport: () => {},
        };
      });

      const page = await context.newPage();
      const errors = [];
      const badResponses = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('response', r => { if (r.status() >= 400) badResponses.push(`${r.status()} ${r.url()}`); });

      await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load' });
      await page.evaluate(() => { refresh(true); });

      const rootState = await page.evaluate(() => ({
        theme: document.documentElement.dataset.ledgerTheme,
        extended: document.documentElement.dataset.extendedTheme,
        bg: getComputedStyle(document.body).backgroundColor,
      }));
      assert.equal(rootState.theme, 'theme-3');
      assert.equal(rootState.extended, 'true');
      assert.equal(rootState.bg, 'rgb(238, 248, 250)');

      // Navigate key screens & verify zero horizontal overflow
      for (const screenId of ['home', 'ledger', 'plans', 'assets', 'settings', 'themes']) {
        await page.evaluate(s => go(s, null, false), screenId);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
        assert.equal(overflow, false, `Horizontal overflow on #${screenId} at ${width}px`);
      }

      // Verify core flagship theme cards are visible in #themes and hidden classic (theme-0) is absent
      const cardsInfo = await page.evaluate(() => ({
        visible: ['theme-2', 'theme-3'].map(id => {
          const el = document.querySelector(`#theme-list .theme-card[data-theme="${id}"]`);
          const r = el ? el.getBoundingClientRect() : null;
          return { id, exists: !!el, h: r ? r.height : 0, order: Number(el?.dataset?.themeOrder || 0) };
        }),
        classicExists: Boolean(document.querySelector('#theme-list .theme-card[data-theme="classic"]')),
      }));
      assert.equal(cardsInfo.classicExists, false, 'Hidden classic (theme-0) must not appear in #theme-list');
      for (const c of cardsInfo.visible) {
        assert(c.exists && c.h > 90, `Expected visible card for ${c.id}, got ${JSON.stringify(c)}`);
      }
      assert.deepEqual(cardsInfo.visible.map(c => [c.id, c.order]), [['theme-2', 1], ['theme-3', 2]]);

      // Verify 4 Sea-Glass Moods switch live
      const finishAccents = {};
      for (const finish of ['pearl', 'kelp', 'coral', 'aqua']) {
        await page.locator(`#themes .t3-finish-pill[data-finish="${finish}"]`).click();
        finishAccents[finish] = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--t3-accent').trim().toLowerCase());
      }
      assert.equal(finishAccents.pearl, '#5e63b6');
      assert.equal(finishAccents.kelp, '#14967f');
      assert.equal(finishAccents.coral, '#d95b72');
      assert.equal(finishAccents.aqua, '#1593a8');

      // Verify all 6 preview scenes load real WebP images for theme-3
      await page.evaluate(() => window.LedgerThemeSettings.openPreview('theme-3', 'home'));
      for (const scene of ['home', 'ledger', 'manual', 'plans', 'settings', 'picker']) {
        await page.evaluate(s => window.LedgerThemeSettings.selectScene(s), scene);
        await page.waitForFunction(() => {
          const img = document.getElementById('theme-preview-image');
          return img && img.complete && img.naturalWidth > 0;
        });
      }

      // Verify platform sheet invariants
      await page.evaluate(() => { go('settings', null, false); settingsHelp(); });
      const sheetStyle = await page.evaluate(() => {
        const s = document.getElementById('sheet');
        return {
          boxShadow: getComputedStyle(s).boxShadow,
          backdropFilter: getComputedStyle(s, '::backdrop').backdropFilter,
          opacity: Number(getComputedStyle(s).opacity),
        };
      });
      assert.equal(sheetStyle.boxShadow, 'none');
      assert(sheetStyle.backdropFilter === 'none' || !sheetStyle.backdropFilter);
      assert.equal(sheetStyle.opacity, 1);

      assert.deepEqual(errors, [], `Page errors at ${width}px: ${errors.join('; ')}`);
      assert.deepEqual(badResponses, [], `404/error assets at ${width}px: ${badResponses.join('; ')}`);
      console.log(`PASS check-theme3-studio width=${width}: static redlines, 3-theme cards, 4 finishes, 6-scene previews & sheet invariants`);
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
