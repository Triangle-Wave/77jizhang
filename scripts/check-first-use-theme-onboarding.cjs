'use strict';
/**
 * End-to-end verification for the 3-step first-use onboarding & theme entry flow:
 * - Step 1 (welcome) -> Step 2 (curated 8-theme studio + All-107 browser) -> Step 3 (guide with chosen theme).
 * - Guest VIP theme preview, 3-day newcomer trial handoff (`applyFirstUseTheme` targets `page: "home"`),
 *   logged-in 7-day VIP CTA, and trial-exhausted locked state.
 * - Regression guards for register-sheet dismissal restoration and VIP page Back restoration.
 * - Narrow 320px viewport & large-text accessibility zero horizontal overflow.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || path.resolve(__dirname, '../tools/ui-checks/node_modules/playwright'));

const WEB_ROOT = path.resolve(__dirname, '../app/src/main/assets/web');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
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
    res.writeHead(200, { 'Content-Type': MIME[path.extname(target).toLowerCase()] || 'application/octet-stream' });
    res.end(fs.readFileSync(target));
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function createMockContext(browser, { width = 390, height = 844, loggedIn = false, vipActive = false, trialUsed = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  await context.addInitScript(cfg => {
    window.__appliedFirstUseCalls = [];
    window.__emailCodeCalls = [];
    window.__cloudActions = [];
    window.__emailResetCalls = [];
    window.LedgerNative = {
      appearanceTheme: () => 'theme-2',
      applyAppearanceTheme: id => JSON.stringify({ ok: true, id }),
      useAppearanceTheme: () => true,
      firstUseThemeTrialState: () => JSON.stringify({
        ok: true,
        vipActive: cfg.vipActive,
        used: cfg.trialUsed,
        active: false,
        eligible: !cfg.vipActive && !cfg.trialUsed,
        themeId: '',
        expiresAt: 0,
        remainingHours: 0,
        trialDays: 3,
      }),
      applyFirstUseTheme: (id, stateJson, startTrial) => {
        window.__appliedFirstUseCalls.push({ id, state: JSON.parse(stateJson), startTrial });
        return JSON.stringify({
          ok: true,
          reloading: false,
          mode: startTrial ? 'trial' : (id === 'theme-2' ? 'free' : 'vip'),
          themeId: id,
        });
      },
      cloudState: () => JSON.stringify({
        loggedIn: cfg.loggedIn,
        username: cfg.loggedIn ? 'test_user@example.com' : (cfg.legacyPrefill || ''),
        email: cfg.loggedIn ? 'test_user@example.com' : '',
        vipActive: cfg.vipActive,
        vipIsTrial: false,
        needsLink: false,
        busy: false,
        error: '',
        conflicts: [],
      }),
      cloudAction: (action, json) => {
        window.__cloudActions.push({ action, data: JSON.parse(json) });
        return JSON.stringify({ ok: true });
      },
      sendEmailAuthCode: (reqId, json) => {
        const data = JSON.parse(json);
        window.__emailCodeCalls.push({ reqId, ...data });
        setTimeout(() => {
          window.LedgerEmailAuth?.onCodeResult?.({
            ok: true,
            requestId: reqId,
            purpose: data.purpose,
            countdown: 60,
            expiresMinutes: 15,
          });
        }, 10);
        return JSON.stringify({ ok: true });
      },
      resetPasswordWithEmailCode: (reqId, json) => {
        const data = JSON.parse(json);
        window.__emailResetCalls.push({ reqId, ...data });
        setTimeout(() => {
          window.LedgerRecovery?.onResult?.({
            ok: true,
            action: 'reset',
            requestId: reqId,
          });
        }, 10);
        return JSON.stringify({ ok: true });
      },
      snapshot: () => JSON.stringify({
        ok: true,
        records: [],
        ledgerView: {
          hasMore: false,
          summary: {
            month: '2026-11',
            postedCount: 0,
            totals: { expense: 0, income: 0, expenseCount: 0, incomeCount: 0 },
            days: [],
            categories: [],
            plans: { book: 'default', month: '2026-11', budget: 0, budgetSpent: 0, goals: [], payments: [] },
          },
        },
        categoryIcons: { book: 'default', choices: {} },
        recognitionTasks: [],
        channels: { ocr: { enabled: false, permitted: false } },
        accounts: [],
        vipActive: cfg.vipActive,
      }),
      remember: () => {},
      setHomeChrome: () => {},
      holdEntryViewport: () => {},
      resetPasswordWithRecovery: () => JSON.stringify({ ok: true }),
    };
  }, { loggedIn, vipActive, trialUsed, legacyPrefill: loggedIn ? '' : 'u_016_56881c56' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  return { context, page, errors };
}

async function auditViewport(page, label) {
  const info = await page.evaluate(() => {
    const dlg = document.getElementById('first-use');
    const imgs = dlg
      ? [...dlg.querySelectorAll('img')].filter(i => i.offsetParent !== null && (i.loading !== 'lazy' || i.getBoundingClientRect().top < window.innerHeight + 120))
      : [];
    const broken = imgs.filter(i => !i.complete || i.naturalWidth === 0).map(i => i.getAttribute('src'));
    return {
      open: Boolean(dlg?.open),
      screen: dlg?.dataset?.screen || '',
      scrollW: dlg?.scrollWidth || 0,
      clientW: dlg?.clientWidth || 0,
      broken,
    };
  });
  assert.equal(info.open, true, `${label}: #first-use must be open`);
  assert.equal(info.broken.length, 0, `${label}: broken images: ${info.broken.join(', ')}`);
  assert.ok(info.scrollW <= info.clientW + 1, `${label}: horizontal overflow ${info.scrollW} > ${info.clientW}`);
}

async function main() {
  const server = await startServer();
  const port = server.address().port;
  const browser = await chromium.launch();

  try {
    // 1. Guest end-to-end onboarding + register-sheet restore + VIP back restore + All-107 search
    {
      const { context, page, errors } = await createMockContext(browser);
      await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load' });
      await auditViewport(page, 'welcome');

      // Register and Forgot Password must be standalone full-screen pages inside #first-use (never #sheet modal)
      await page.click('#first-use [data-action="login"]');
      await page.waitForTimeout(100);
      await auditViewport(page, 'login');
      // Legacy non-email username must never be prefilled into email login input
      assert.equal(await page.inputValue('#entry-email'), '', 'Legacy username must not prefill email field');
      await page.fill('#entry-email', 'alice@users.huiming.app');
      await page.fill('#entry-password', '1234567');
      await page.click('#entry-login-form [type="submit"]');
      assert.ok((await page.textContent('#entry-error')).includes('真实邮箱'));

      await page.click('#entry-auth-switch');
      await page.waitForTimeout(100);
      assert.equal(await page.evaluate(() => document.getElementById('sheet')?.open), false, 'Register must NOT use #sheet popup');
      assert.equal(await page.evaluate(() => document.getElementById('first-use')?.dataset?.screen), 'register');
      await auditViewport(page, 'register');
      await page.fill('#entry-reg-email', 'hello@qq.com');
      await page.click('#entry-reg-send-code');
      await page.waitForTimeout(100);
      assert.equal((await page.evaluate(() => window.__emailCodeCalls)).length, 1);
      assert.equal((await page.evaluate(() => window.__emailCodeCalls[0].purpose)), 'register');
      assert.ok((await page.textContent('#entry-reg-send-code')).includes('后重发'));
      assert.ok((await page.textContent('#entry-reg-hint')).includes('15 分钟'));
      await page.fill('#entry-reg-code', '12a34b56');
      assert.equal(await page.inputValue('#entry-reg-code'), '123456', 'Code input strips non-digits');
      await page.fill('#entry-reg-password', 'pass1234');
      await page.click('#entry-register-form [type="submit"]');
      assert.ok(
        (await page.textContent('#entry-reg-error')).includes('《用户协议》'),
        'Register must require legal consent checkbox',
      );
      await page.click('#entry-register-form [data-open-legal="privacy"]');
      await page.waitForTimeout(120);
      assert.equal(await page.evaluate(() => document.getElementById('legal-viewer-dialog')?.open), true, 'Legal dialog opens');
      assert.ok((await page.textContent('#legal-viewer-dialog')).includes('100% 端侧离线识别'), 'Privacy policy states offline local OCR');
      await auditViewport(page, 'legal-privacy');
      await page.click('#legal-viewer-dialog [data-lv-agree]');
      await page.waitForTimeout(80);
      assert.equal(await page.isChecked('#entry-reg-agree'), true, 'Agree button auto-checks register consent');

      await page.click('#first-use [data-action="back"]');
      await page.waitForTimeout(100);
      assert.equal(await page.evaluate(() => document.getElementById('first-use')?.dataset?.screen), 'login');
      await page.fill('#entry-email', 'hello@qq.com');
      await page.click('#entry-forgot-password');
      await page.waitForTimeout(100);
      assert.equal(await page.evaluate(() => document.getElementById('sheet')?.open), false, 'Forgot password must NOT use #sheet popup');
      assert.equal(await page.evaluate(() => document.getElementById('first-use')?.dataset?.screen), 'forgot');
      assert.equal(await page.inputValue('#recovery-email'), 'hello@qq.com');
      await auditViewport(page, 'forgot');
      await page.click('#recovery-send-code');
      await page.waitForTimeout(100);
      assert.equal((await page.evaluate(() => window.__emailCodeCalls)).length, 2);
      assert.equal((await page.evaluate(() => window.__emailCodeCalls[1].purpose)), 'reset_password');
      assert.ok((await page.textContent('#recovery-send-code')).includes('后重发'));
      await page.click('#recovery-reset-back');
      await page.waitForTimeout(100);
      assert.equal(await page.evaluate(() => document.getElementById('first-use')?.dataset?.screen), 'login');
      await page.click('#first-use [data-action="back"]');
      await page.waitForTimeout(100);
      assert.equal(await page.evaluate(() => document.getElementById('first-use')?.dataset?.screen), 'welcome');

      // Step 2: Theme Picker
      await page.click('#first-use [data-action="theme-picker"]');
      await page.waitForTimeout(200);
      await auditViewport(page, 'theme-peach');

      // Pick VIP theme-3 & cycle scenes
      await page.click('#first-use [data-pick-theme="theme-3"]');
      await page.click('#first-use [data-preview-scene="ledger"]');
      await page.waitForTimeout(150);
      await auditViewport(page, 'theme-seaglass');

      // Enter VIP plans and Back returns cleanly to Step 2
      await page.click('#first-use [data-action="open-vip"]');
      await page.waitForTimeout(150);
      assert.equal(await page.evaluate(() => page), 'vip-plans');
      await page.evaluate(() => window.LedgerUI.back());
      await page.waitForTimeout(150);
      assert.equal(await page.evaluate(() => document.getElementById('first-use')?.dataset?.screen), 'theme');

      // All Themes Browser search & selection
      await page.click('#first-use [data-action="open-all-themes"]');
      await page.waitForTimeout(200);
      assert.equal(await page.locator('#fu-all-grid .fu-all-card').count(), 2);
      await auditViewport(page, 'theme-all');
      await page.fill('#fu-all-search-input', '浅海');
      assert.equal(await page.locator('#fu-all-grid .fu-all-card').count(), 1);
      await page.click('#fu-all-grid .fu-all-card');
      await page.waitForTimeout(150);
      assert.equal(
        await page.evaluate(() => document.querySelector('#fu-theme-rail .fu-rail-card.is-selected')?.dataset?.pickTheme),
        'theme-3',
      );

      // Proceed to Step 3 with theme-3 (3-day newcomer trial) & verify applyFirstUseTheme handoff
      await page.click('#first-use [data-pick-theme="theme-3"]');
      await page.click('#first-use [data-action="confirm-theme-trial"]');
      await page.waitForTimeout(150);
      await auditViewport(page, 'guide');
      await page.click('#first-use [data-choice="enter"]');
      const submitLabel = await page.textContent('#fu-guide-submit');
      assert.ok(submitLabel.includes('浅海琉璃'));
      await page.click('#fu-guide-submit');
      await page.waitForTimeout(150);

      const calls = await page.evaluate(() => window.__appliedFirstUseCalls);
      assert.equal(calls.length, 1);
      assert.equal(calls[0].id, 'theme-3');
      assert.equal(calls[0].startTrial, true);
      assert.equal(calls[0].state.page, 'home');
      assert.equal(calls[0].state.firstUseResult.action, 'enter');
      assert.equal(calls[0].state.firstUseResult.mode, 'trial');
      assert.equal(errors.length, 0, 'JS errors: ' + errors.join('; '));
      await context.close();
    }

    // 2. Trial exhausted + narrow 320px viewport
    {
      const { context, page, errors } = await createMockContext(browser, { width: 320, height: 660, trialUsed: true });
      await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load' });
      await page.click('#first-use [data-action="theme-picker"]');
      await page.click('#first-use [data-pick-theme="theme-3"]');
      await page.waitForTimeout(150);
      await auditViewport(page, 'narrow-320-locked');
      const cta = await page.textContent('#fu-theme-dock .fu-primary-cta');
      assert.ok(cta.includes('开通 VIP'));
      assert.equal(errors.length, 0, 'JS errors on 320px: ' + errors.join('; '));
      await context.close();
    }

    // 3. Logged-in non-VIP user sees 7-day full VIP trial CTA + large-text
    {
      const { context, page, errors } = await createMockContext(browser, { loggedIn: true, vipActive: false });
      await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load' });
      await page.evaluate(() => {
        document.body.classList.add('large-text');
        window.LedgerFirstUse.open('theme');
      });
      await page.click('#first-use [data-pick-theme="theme-3"]');
      await page.waitForTimeout(150);
      await auditViewport(page, 'large-text-7d');
      const cta = await page.textContent('#fu-theme-dock .fu-primary-cta');
      assert.ok(cta.includes('7 天 VIP'));
      assert.equal(errors.length, 0, 'JS errors on large-text: ' + errors.join('; '));
      await context.close();
    }

    console.log('PASS check-first-use-theme-onboarding: all onboarding, theme picker, VIP/trial, and responsive checks verified.');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
