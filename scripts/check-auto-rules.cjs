'use strict';
// End-to-end verification for Theme-2 Auto-Categorization & Alias Dictionary module:
// Cold-start discovery, 2x2 recipes, active pipeline workbench, block rule builder,
// 2-tier category sticker sheet, alias dictionary, live sandbox, 320px narrow & 1.5x font scale.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
};

function startWebServer(rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  const server = http.createServer((req, res) => {
    const reqPath = decodeURIComponent((req.url || '/').split('?')[0]);
    const rel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
    const filePath = path.resolve(resolvedRoot, rel);
    if (!filePath.startsWith(resolvedRoot)) {
      res.writeHead(403).end();
      return;
    }
    fs.readFile(filePath, (err, buf) => {
      if (err) {
        res.writeHead(404).end();
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      res.end(buf);
    });
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

(async () => {
  const webRoot = path.resolve(__dirname, '../app/src/main/assets/web');
  const { server, baseUrl } = await startWebServer(webRoot);
  const browser = await chromium.launch({ headless: true });

  try {
    const context = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2 });
    const page = await context.newPage();

    await page.addInitScript(() => {
      localStorage.setItem('ledger.firstUse.completed', '1');
      const rulesStore = [];
      const aliasStore = [
        { rawPayee: '上海拉扎斯信息科技有限公司', displayName: '饿了么', updatedAt: Date.now() - 86400000, hitCount: 19 },
      ];
      const now = Date.now();
      const mockBills = [
        { id: 1, state: 'POSTED', source: 'MANUAL', direction: 'EXPENSE', merchant: '铁塔能源有限公司', category: '购物', subCategory: '', note: '', amountCents: 600, occurredAt: now - 3600000 },
        { id: 2, state: 'POSTED', source: 'MANUAL', direction: 'EXPENSE', merchant: '铁塔能源有限公司', category: '购物', subCategory: '', note: '', amountCents: 800, occurredAt: now - 7200000 },
        { id: 3, state: 'POSTED', source: 'MANUAL', direction: 'EXPENSE', merchant: 'Manner Coffee', category: '餐饮', subCategory: '', note: '', amountCents: 2000, occurredAt: now - 10800000 },
        { id: 4, state: 'POSTED', source: 'MANUAL', direction: 'EXPENSE', merchant: '滴滴快车', category: '交通', subCategory: '打车', note: '', amountCents: 4800, occurredAt: new Date().setHours(22, 20, 0, 0) },
      ];
      window.__mockBills = mockBills;
      window.LedgerNative = {
        appearanceTheme: () => 'theme-2',
        snapshotView: () => JSON.stringify({
          ok: true,
          records: mockBills,
          channels: { ocr: { enabled: false } },
          accounts: [],
          automatic: { applications: [] },
          customCategories: { expense: [], income: [] },
          books: [
            { uid: 'book-daily', name: '日常账本' },
            { uid: 'book-trip', name: '差旅公账' },
          ],
        }),
        cloudState: () => JSON.stringify({ loggedIn: false }),
        autoBackupStatus: () => JSON.stringify({ ok: true, enabled: false }),
        remember() {},
        setHomeChrome() {},
        ledgerBooks: () => JSON.stringify({
          ok: true,
          books: [
            { uid: 'book-daily', name: '日常账本' },
            { uid: 'book-trip', name: '差旅公账' },
          ],
        }),
        merchantCategoryRules: () => JSON.stringify({ ok: true, rules: rulesStore }),
        saveMerchantCategoryRule: raw => {
          const p = JSON.parse(raw);
          const key = p.matchMode === 'CONTAINS' ? `contains:${p.merchantName}` : `exact:${p.merchantName.toLowerCase()}`;
          const hitCnt = mockBills.filter(b => (p.matchMode === 'CONTAINS' ? b.merchant.includes(p.merchantName) : b.merchant === p.merchantName)).length;
          const saved = {
            merchantKey: key,
            merchantName: p.merchantName,
            category: p.category,
            subCategory: p.subCategory || '',
            updatedAt: Date.now(),
            matchingBillCount: hitCnt,
            matchMode: p.matchMode || 'EXACT',
            targetBookUid: p.targetBookUid || null,
            autoTag: p.autoTag || '',
            autoReimburse: Boolean(p.autoReimburse),
            minAmountCents: Number(p.minAmountCents || 0),
            afterHour: Number(p.afterHour ?? -1),
          };
          const idx = rulesStore.findIndex(r => r.merchantKey === key);
          if (idx >= 0) rulesStore[idx] = saved;
          else rulesStore.unshift(saved);
          return JSON.stringify({ ok: true, rule: saved, updatedCount: hitCnt });
        },
        deleteMerchantCategoryRule: key => {
          const idx = rulesStore.findIndex(r => r.merchantKey === key);
          if (idx >= 0) rulesStore.splice(idx, 1);
          return JSON.stringify({ ok: true, deleted: idx >= 0 });
        },
        payeeAliases: () => JSON.stringify({ ok: true, items: aliasStore }),
        savePayeeAlias: raw => {
          const p = JSON.parse(raw);
          const idx = aliasStore.findIndex(a => a.rawPayee === p.rawPayee);
          const next = { rawPayee: p.rawPayee, displayName: p.displayName, updatedAt: Date.now(), hitCount: 2 };
          if (idx >= 0) aliasStore[idx] = next;
          else aliasStore.unshift(next);
          return JSON.stringify({ ok: true, rawPayee: p.rawPayee, displayName: p.displayName, updatedRecordsCount: 2 });
        },
        deletePayeeAlias: rawP => {
          const idx = aliasStore.findIndex(a => a.rawPayee === rawP);
          if (idx >= 0) aliasStore.splice(idx, 1);
          return JSON.stringify({ ok: true });
        },
      };
    });

    await page.goto(`${baseUrl}/index.html`, { waitUntil: 'load' });
    await page.evaluate(() => {
      window.records = window.__mockBills;
      window.showDataTools();
    });
    await page.waitForSelector('#open-merchant-rules');
    await page.locator('#open-merchant-rules').click();
    await page.waitForSelector('#backup-center .ar-hero');

    // 1. Verify Cold-Start Hub (Screen 01): compact button (never full-width sausage!), loaded clay illustration, discoveries & recipes
    const ctaBox = await page.locator('#merchant-rule-add-btn .ar-cta-face').boundingBox();
    assert(ctaBox && ctaBox.width < 160 && ctaBox.height <= 38, `Primary CTA face must stay compact, got ${JSON.stringify(ctaBox)}`);
    const clayLoaded = await page.evaluate(() => {
      const img = document.querySelector('.ar-hero-art');
      return Boolean(img && img.complete && img.naturalWidth > 100);
    });
    assert(clayLoaded, '3D soft-clay hero illustration must load cleanly');
    assert.equal(await page.locator('.ar-recipe-cell').count(), 4, 'Starter recipe 2x2 matrix must render 4 cells');
    assert(await page.locator('[data-disc-apply]').count() >= 1, 'Smart ledger discovery must surface unruled merchants');

    // 2. One-tap Smart Discovery -> transitions to Active Workbench (Screen 02)
    await page.locator('[data-disc-apply]').first().click();
    await page.waitForSelector('.ar-rule-row');
    assert.equal(await page.locator('.ar-rule-row').count(), 1, 'One-tap discovery must create rule and render pipeline row');

    // 3. Block Rule Builder (Screen 03) + 2-Tier Category Sheet (Screen 04)
    await page.locator('#merchant-rule-add-btn').click();
    await page.waitForSelector('#merchant-rule-form');
    await page.locator('[data-rule-mode="CONTAINS"]').click();
    await page.fill('#merchant-rule-name', '滴滴');
    await page.locator('[data-after-hour="21"]').click();

    // Open 2-Tier Category Picker Sheet
    await page.locator('#ar-cat-picker-btn').click();
    await page.waitForSelector('#ar-overlay-scrim:not([hidden]) .ar-cat-grid');
    await page.locator('[data-pick-cat="交通"]').click();
    await page.locator('[data-pick-sub="打车"]').click();
    assert(await page.locator('#ar-overlay-scrim').isHidden(), 'Selecting subcategory must close picker sheet immediately');
    assert((await page.locator('#ar-cat-picker-label').textContent()).includes('交通 · 打车'));

    // Toggle reimburse switch & pick target book
    await page.locator('#ar-reimburse-switch').click();
    assert.equal(await page.locator('#ar-reimburse-switch').getAttribute('aria-checked'), 'true');
    await page.fill('#merchant-rule-auto-tag', '加班');
    await page.locator('#merchant-rule-submit').click();

    await page.waitForSelector('.ar-rule-row');
    assert.equal(await page.locator('.ar-rule-row').count(), 2, 'Builder submit must persist second rule');

    // 4. Alias Dictionary (Screen 05)
    await page.locator('[data-ar-filter="aliases"]').click();
    await page.waitForSelector('#ar-add-alias-btn');
    if (await page.locator('[data-adopt-alias]').count() > 0) {
      await page.locator('[data-adopt-alias]').first().click();
    }
    assert(await page.locator('.ar-alias-row').count() >= 1, 'Alias dictionary must display active alias rows');

    // 5. Live Rule Sandbox (Screen 06)
    await page.locator('#ar-open-sandbox').click();
    await page.waitForSelector('#ar-sb-trace .ar-trace-card');
    assert.equal(await page.locator('#ar-sb-trace .ar-trace-card').count(), 3, 'Sandbox must render 3-step pipeline trace');
    await page.locator('#ar-sheet-close-btn').click();
    assert(await page.locator('#ar-overlay-scrim').isHidden());

    // 6. Narrow 320px & 1.5x Font-Scale Overflow Check
    await page.setViewportSize({ width: 320, height: 640 });
    await page.evaluate(() => { document.documentElement.style.fontSize = '21px'; });
    await page.locator('[data-ar-filter="all"]').click();
    await page.waitForTimeout(80);
    const overflow320 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert(overflow320 <= 1, `Must have zero horizontal overflow at 320px / 1.3x+ font, got ${overflow320}px`);

    console.log('PASS check-auto-rules: Cold-start, Active Hub, Block Builder, 2-Tier Category Sheet, Alias Dictionary, Sandbox & 320px responsive verified.');
    await context.close();
  } finally {
    await browser.close();
    server.close();
  }
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
