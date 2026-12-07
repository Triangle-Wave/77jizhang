'use strict';
// Local browser fixtures only. Verifies live FX/crypto conversion & wallet/exchange valuation sync UI.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async () => {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  });
  try {
    const page = await browser.newPage({ viewport: { width: 393, height: 852 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('https://**', r => r.abort());

    await page.addInitScript(() => {
      localStorage.setItem('ledger.theme', 'theme-2');
      localStorage.setItem('ledger.firstUse.completed', '1');
      const now = Date.now();
      window.savedAccounts = [];
      window.savedBindings = {};
      window.liveRatesState = {
        USDT: 6.6595,
        USDC: 6.668,
        BTC: 394389.15,
        ETH: 11048.84,
        BNB: 3612.37,
        SOL: 458.04,
        USD: 6.6687,
        HKD: 0.8506,
        EUR: 7.3062,
        JPY: 0.04192,
        GBP: 8.7345,
        SGD: 5.1699,
        AU: 632.45,
      };
      window.overrideState = {};

      const makeFxSnap = () => ({
        ok: true,
        rates: { ...window.liveRatesState, ...window.overrideState },
        liveRates: { ...window.liveRatesState },
        overrides: { ...window.overrideState },
        updatedAt: now,
        source: '实时行情 · Coinbase+OKX',
        hasLive: true,
        stale: false,
      });

      const base = () => ({
        ok: true,
        channels: { ocr: { enabled: true, permitted: true } },
        accounts: window.savedAccounts,
        bankOptions: [],
        recognitionTasks: [],
        automatic: { enabled: false, applications: [] },
        captureHealth: { ready: true, lastSuccessfulAt: now },
        automationRunning: true,
      });

      window.LedgerNative = {
        appearanceTheme() { return 'theme-2'; },
        snapshotFirst() {
          return JSON.stringify({
            ...base(),
            records: [],
            viewKey: 'v1',
            dataRevision: String(window.savedAccounts.length + 1),
            ledgerView: {
              hasMore: false,
              summary: {
                plans: { book: 'ledger.db' },
                totals: { expense: 0, income: 0, expenseCount: 0, incomeCount: 0 },
                previous: {},
                categories: [],
                days: [],
              },
              nextCursor: null,
            },
          });
        },
        cloudState() { return JSON.stringify({ loggedIn: false }); },
        remember() {},
        setHomeChrome() {},
        performHaptic() {},
        liveFxSnapshot() { return JSON.stringify(makeFxSnap()); },
        requestLiveFxRates(requestId) {
          setTimeout(() => {
            window.LedgerLiveFx?.onRates({ ...makeFxSnap(), requestId });
          }, 15);
        },
        setLiveFxOverride(json) {
          const input = JSON.parse(json);
          if (input.clear || input.rate == null) delete window.overrideState[input.code];
          else window.overrideState[input.code] = Number(input.rate);
          return JSON.stringify(makeFxSnap());
        },
        requestCryptoValuation(requestId, json) {
          const input = JSON.parse(json);
          if (input.remember && input.bindAccountUid) {
            window.savedBindings[input.bindAccountUid] = input;
          }
          setTimeout(() => {
            window.LedgerLiveFx?.onPortfolio({
              ok: true,
              requestId,
              totalCnyCents: 5731595,
              totalAmount: '57315.95',
              totalFormatted: '57,315.95',
              approxUsdt: '8606.64',
              holdings: [
                { symbol: 'BTC', qty: '0.12', cnyCents: 4732670, cnyFormatted: '47,326.70', chain: '币安账户' },
                { symbol: 'USDT', qty: '1500', cnyCents: 998925, cnyFormatted: '9,989.25', chain: '币安账户' },
              ],
              holdingCount: 2,
              summaryNote: '实时同步: 0.12 BTC + 1500 USDT',
              singleFx: null,
              sourceLabel: input.mode === 'wallet' ? 'EVM 多链 · TRON 波场' : '币安 Binance 只读接口',
              updatedAt: Date.now(),
            });
          }, 20);
        },
        cryptoBindingMeta(uid) {
          const b = window.savedBindings[uid];
          if (!b) return JSON.stringify({ ok: true, bound: false });
          return JSON.stringify({
            ok: true,
            bound: true,
            mode: b.mode,
            exchange: b.exchange || 'binance',
            label: b.mode === 'wallet' ? '0x71C7…976F' : '币安 Binance 只读 API (ak_1…89z)',
          });
        },
        saveCryptoBinding(uid, json) {
          window.savedBindings[uid] = JSON.parse(json);
          return this.cryptoBindingMeta(uid);
        },
        clearCryptoBinding(uid) {
          delete window.savedBindings[uid];
          return JSON.stringify({ ok: true, bound: false });
        },
        saveAccount(json) {
          const values = JSON.parse(json);
          const uid = '11111111-2222-3333-4444-555555555555';
          const row = {
            id: 1,
            uid,
            name: values.name || '币安 Binance',
            description: values.description || '',
            amountCents: Math.round(Number(values.amount) * 100),
            kind: values.kind,
            type: values.type,
            bucket: values.bucket,
          };
          window.savedAccounts = [row];
          return JSON.stringify({ ok: true, id: 1, uid });
        },
      };
    });

    const webRoot = process.env.LEDGER_WEB_ROOT || path.resolve(__dirname, '../app/src/main/assets/web');
    await page.goto(pathToFileURL(path.join(webRoot, 'index.html')).href);

    // Open Add Account and select Crypto Assets (加密资产 -> 币安 Binance)
    await page.evaluate(() => openAccountAdd('assets'));
    await page.locator('#account-add-kinds label:has-text("加密资产")').click();

    // 1. Verify live FX panel is open, manual rate box is hidden, and live quote badge shows real-time rate
    assert.equal(await page.locator('#account-fx-panel').isVisible(), true, 'FX panel auto-opens for crypto');
    assert.equal(await page.locator('#account-fx-override-row').isHidden(), true, 'Manual rate input row is hidden by default');
    assert.match(await page.locator('#account-fx-quote').textContent(), /实时 1 USDT = ¥6\.6595/);
    assert.equal(await page.locator('#account-crypto-sync-bar').isVisible(), true, 'Crypto address/API sync bar is visible');

    // 2. Enter only quantity (1500 USDT) -> auto-computes RMB without touching rate!
    await page.locator('#account-fx-qty').fill('1500');
    assert.equal(await page.locator('#account-add-amount').inputValue(), '9,989.25');
    assert.match(await page.locator('#account-add-dock-amt').textContent(), /¥9,989\.25/);

    if (process.env.FX_SCREENSHOT_DIR) {
      fs.mkdirSync(process.env.FX_SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({ path: path.join(process.env.FX_SCREENSHOT_DIR, '00-live-fx-usdt.png') });
    }

    // 3. Switch currency to BTC via picker -> live BTC rate applied immediately!
    await page.locator('#account-fx-panel .account-fx-currency-wrap .t2-picker-trigger').click();
    await page.locator('.t2-choice-row[data-choice-value="BTC"]').click();
    await page.waitForFunction(() => !window.ThemeTwoFieldPicker?.isOpen?.() && !document.querySelector('dialog[open]'));
    assert.match(await page.locator('#account-fx-quote').textContent(), /实时 1 BTC = ¥394,389\.15/);
    await page.locator('#account-fx-qty').fill('0.25');
    const debugBtc = await page.evaluate(() => ({
      qty: document.getElementById('account-fx-qty').value,
      amt: document.getElementById('account-add-amount').value,
      hint: document.getElementById('account-fx-hint').textContent,
    }));
    assert.equal(debugBtc.amt, '98,597.29', JSON.stringify(debugBtc));

    if (process.env.FX_SCREENSHOT_DIR) {
      fs.mkdirSync(process.env.FX_SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({ path: path.join(process.env.FX_SCREENSHOT_DIR, '01-live-fx-btc.png') });
    }

    // 4. Test Micro-Adjust override and restore to live rate
    await page.locator('#account-fx-adjust-btn').click();
    assert.equal(await page.locator('#account-fx-override-row').isVisible(), true);
    await page.locator('#account-fx-rate').fill('400000');
    assert.equal(await page.locator('#account-add-amount').inputValue(), '100,000.00');
    assert.match(await page.locator('#account-fx-quote').textContent(), /自定义 1 BTC = ¥400,000\.00/);
    await page.locator('#account-fx-reset-live').click();
    assert.equal(await page.locator('#account-fx-override-row').isHidden(), true);
    assert.equal(await page.locator('#account-add-amount').inputValue(), '98,597.29');

    // 5. Test Crypto Sync Dialog (Exchange Read-Only API & Wallet Address)
    await page.locator('#account-crypto-sync-bar [data-cs-act="config"]').click();
    assert.equal(await page.locator('#crypto-sync-dialog').isVisible(), true);

    // Check Theme-2 dialog redlines: pure white surface, no backdrop-filter, >=44px close button
    const dlgStyle = await page.evaluate(() => {
      const dlg = document.getElementById('crypto-sync-dialog');
      const closeBtn = document.getElementById('crypto-sync-close').getBoundingClientRect();
      const backdropFilter = getComputedStyle(dlg, '::backdrop').backdropFilter;
      return {
        closeW: closeBtn.width,
        closeH: closeBtn.height,
        backdropFilter,
        preselectedEx: document.querySelector('[data-cs-ex][aria-pressed="true"]')?.dataset.csEx,
      };
    });
    assert(dlgStyle.closeW >= 44 && dlgStyle.closeH >= 44, 'Close button must maintain >=44px touch target');
    assert(dlgStyle.backdropFilter === 'none' || !dlgStyle.backdropFilter, 'Dialog backdrop must not use backdrop-filter');
    assert.equal(dlgStyle.preselectedEx, 'binance', 'Preselects Binance when 币安 Binance platform is active');

    if (process.env.FX_SCREENSHOT_DIR) {
      await page.screenshot({ path: path.join(process.env.FX_SCREENSHOT_DIR, '02-crypto-sync-dialog.png') });
    }

    await page.locator('#cs-api-key').fill('demo_readonly_key_123456');
    await page.locator('#cs-secret-key').fill('demo_readonly_secret_123456');
    await page.locator('#cs-submit-btn').click();
    await page.waitForFunction(() => !document.getElementById('crypto-sync-dialog')?.open);

    assert.equal(await page.locator('#account-add-amount').inputValue(), '57,315.95');
    assert.equal(await page.locator('.crypto-holding-chip').count(), 2);

    if (process.env.FX_SCREENSHOT_DIR) {
      await page.screenshot({ path: path.join(process.env.FX_SCREENSHOT_DIR, '03-crypto-synced-holdings.png') });
    }

    // 6. Narrow screen 320px overflow check
    await page.setViewportSize({ width: 320, height: 740 });
    const overflow320 = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(overflow320, false, '320px narrow screen must not overflow horizontally');

    // 7. Save account and verify encrypted binding saved for new account UID
    await page.locator('#account-add-form button[type="submit"]').click();
    const saved = await page.evaluate(() => ({
      accounts: window.savedAccounts,
      bound: Boolean(window.savedBindings['11111111-2222-3333-4444-555555555555']),
    }));
    assert.equal(saved.accounts.length, 1);
    assert.equal(saved.accounts[0].amountCents, 5731595);
    assert.equal(saved.bound, true, 'Saving newly created crypto account attaches saved read-only binding');
    assert.equal(errors.length, 0, `Unexpected page errors: ${JSON.stringify(errors)}`);

    console.log('PASS: check-live-fx-and-crypto');
  } finally {
    await browser.close();
  }
})();
