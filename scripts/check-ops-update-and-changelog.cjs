'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || path.resolve(__dirname, '../tools/ui-checks/node_modules/playwright'));

const aboutCssPath = path.resolve(__dirname, '../app/src/main/assets/web/themes/theme-2/pages/about-suite.css');
const aboutCssText = fs.readFileSync(aboutCssPath, 'utf8');
const mudHits = (aboutCssText.match(/#(fcf8ef|f7f2e9|f6f2e9|f6f0eb|f8f3eb|f4ede2|f6eee3|f6efe4|f3eadc|f0e8d8|efdec5|f3dfc0|e2d2bc|f7eedb|c8a786|efe6da|efe5d6|f4e3cc|ead9c4|dfc9b0|e8dccb|e2d3be|dccab7|d8c6b0|e6d8c5|eadfce|f5e8d6|f2e8d9|f6ecde|fbf5ec|faf6ef|fcf5ea|fffaf0)\b/gi) || []).length;
const brickHits = (aboutCssText.match(/#(a63f26|b94d33|8e331d|b54f34|a74128)\b/gi) || []).length;
const serifHits = (aboutCssText.match(/Noto Serif|Georgia|Cambria|Times New Roman/gi) || []).length;
assert.equal(mudHits, 0, 'about-suite.css must have 0 forbidden parchment hex values');
assert.equal(brickHits, 0, 'about-suite.css must have 0 forbidden brick hex values');
assert.equal(serifHits, 0, 'about-suite.css must have 0 serif font families');
assert.equal(/backdrop-filter/i.test(aboutCssText), false, 'about-suite.css must not use backdrop-filter');

const webRoot = path.resolve(__dirname, '../app/src/main/assets/web');
const mimeTypes = {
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
function startStaticServer() {
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
    const target = path.resolve(webRoot, rel);
    if (!target.startsWith(webRoot) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
      res.writeHead(404);
      res.end();
      return;
    }
    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
    res.end(fs.readFileSync(target));
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const shotDir = process.env.UPDATE_MODAL_SHOT_DIR || '';
if (shotDir) fs.mkdirSync(shotDir, { recursive: true });

(async () => {
  const webServer = await startStaticServer();
  const webEntryUrl = `http://127.0.0.1:${webServer.address().port}/index.html`;
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  });

  try {
    // 1. Upgrade What's New auto-popup + New Version Update Reminder Banner & Modal across 390px, 320px, and 1.5x large-text
    for (const spec of [
      { label: '390', width: 390, height: 844, largeText: false },
      { label: '320', width: 320, height: 780, largeText: false },
      { label: '390-large', width: 390, height: 844, largeText: true },
    ]) {
      const context = await browser.newContext({
        viewport: { width: spec.width, height: spec.height },
        deviceScaleFactor: 2,
        reducedMotion: 'reduce',
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', err => errors.push(err.message));

      await page.addInitScript(() => {
        try { localStorage.setItem('ledger.firstUse.completed', '1'); } catch (_) {}
        const mock = {
          ackedChangelogCodes: [],
          seenUpdateCodes: [],
          dismissedBannerCodes: [],
          openedUrls: [],
          copiedUrls: [],
          appUpdate: null,
          releaseChangelog: {
            versionCode: 93,
            versionName: '0.6.0-v6',
            releaseNotes: '1. 奶油蜜桃主题二全套重绘，纯白棉花糖浮卡与果冻发光胶囊；\n2. 桌面微件家族 V2（预算看板、今日速记、一键秒记）；\n3. 24 枚人生里程碑软陶勋章墙与全场景二级分类树。',
            downloadUrl: 'https://github.com/ssq123123/77jizhang/releases/latest',
            source: 'ops_config',
            shouldAutoPopup: true,
          },
        };
        window.__updMock = mock;
        const nowTs = new Date(2026, 10, 25, 10, 30, 0).getTime();
        const sampleRecords = [
          {
            id: 101,
            uid: 'upd-rec-1',
            amountCents: 1850,
            direction: 'EXPENSE',
            merchant: '瑞幸咖啡',
            category: '餐饮',
            subCategory: '咖啡茶饮',
            occurredAt: nowTs,
            note: '生椰拿铁 #早八提神',
            state: 'POSTED',
            source: 'OCR',
            captureMode: 'page',
            paymentProvider: 'wechat',
            bookUid: null,
            bookName: '日常账本',
          },
          {
            id: 102,
            uid: 'upd-rec-2',
            amountCents: 6800,
            direction: 'EXPENSE',
            merchant: '鲜果市集',
            category: '日用',
            subCategory: '生鲜果蔬',
            occurredAt: nowTs - 7200000,
            note: '时令水果',
            state: 'POSTED',
            source: 'MANUAL',
            bookUid: null,
            bookName: '日常账本',
          },
        ];
        const sampleAccounts = [
          { id: 1, uid: 'upd-acc-1', name: '招商银行储蓄卡', kind: 'bank_cmb', type: 'ASSET', bucket: 'STEADY', amountCents: 5200000, earmarkedCents: 1200000, disposableCents: 4000000 },
          { id: 2, uid: 'upd-acc-2', name: '微信零钱通', kind: 'wechat', type: 'ASSET', bucket: 'LIQUID', amountCents: 860000, earmarkedCents: 0, disposableCents: 860000 },
        ];
        const buildSnap = () => ({
          ok: true,
          version: '0.6.0-v6',
          dataRevision: 'upd-check-rev',
          viewKey: `upd-view-${Boolean(mock.appUpdate)}-${Boolean(mock.appUpdate?.unread)}-${Boolean(mock.appUpdate?.bannerDismissed)}-${Boolean(mock.releaseChangelog?.shouldAutoPopup)}`,
          records: sampleRecords,
          accounts: sampleAccounts,
          ledgerView: {
            hasMore: false,
            nextCursor: null,
            summary: {
              month: '2026-11',
              activeBookUid: null,
              postedCount: sampleRecords.length,
              totals: { expense: 8650, income: 0, expenseCount: 2, incomeCount: 0 },
              days: [{ day: 25, direction: 'EXPENSE', amount: 8650, count: 2 }],
              categories: [
                { name: '餐饮', direction: 'EXPENSE', amount: 1850, count: 1 },
                { name: '日用', direction: 'EXPENSE', amount: 6800, count: 1 },
              ],
              plans: {
                book: 'default',
                month: '2026-11',
                budget: 450000,
                budgetSpent: 8650,
                reviewCount: 0,
                archivedCount: 0,
                totalActiveSavedCents: 1200000,
                goals: [],
                payments: [],
              },
            },
          },
          categoryIcons: { book: 'default', choices: {} },
          recognitionTasks: [],
          channels: {
            ocr: { enabled: true, permitted: true },
            sms: { enabled: false, permitted: false },
            notification: { enabled: true, permitted: true },
          },
          automatic: {
            enabled: true,
            applications: [
              { packageName: 'com.tencent.mm', label: '微信', installed: true, selected: true },
              { packageName: 'com.eg.android.AlipayGphone', label: '支付宝', installed: true, selected: true },
            ],
          },
          captureHealth: { enabled: true, ready: true },
          bankOptions: [],
          customCategories: { expense: [], income: [] },
          subcategories: { expense: { 餐饮: ['咖啡茶饮'], 日用: ['生鲜果蔬'] }, income: {} },
          activeBookUid: null,
          activeBookName: '日常账本',
          activeBookIcon: 'daily',
          booksCount: 2,
          vipActive: true,
          opsNotice: null,
          vipTrialExpiring: null,
          appUpdate: mock.appUpdate,
          releaseChangelog: mock.releaseChangelog,
        });
        window.LedgerNative = {
          appearanceTheme: () => 'theme-2',
          setAppearanceTheme: () => JSON.stringify({ ok: true, current: 'theme-2' }),
          snapshot: () => JSON.stringify(buildSnap()),
          snapshotFirst: () => JSON.stringify(buildSnap()),
          snapshotView: () => JSON.stringify(buildSnap()),
          cloudState: () => JSON.stringify({ loggedIn: true, username: '小铭记账', vipActive: true, syncStatus: '已同步', unreadSupportCount: 0 }),
          ledgerBooks: () => JSON.stringify({
            ok: true,
            vipActive: true,
            activeBookUid: null,
            books: [{ uid: null, name: '日常账本', icon: 'daily', isDefault: true, expenseCents: 8650, incomeCents: 0, count: 2, recordCount: 2, allTimeRecordCount: 128 }],
          }),
          safeToSpendOverview: () => JSON.stringify({ ok: true, budgetCents: 450000, todayRemainingCents: 72000, unpaidFixedExpenseCents: 0, remainingDaysIncludingToday: 6 }),
          monthlyBudget: () => JSON.stringify({ ok: true, amount: 450000, spent: 8650 }),
          planPaymentMonth: () => JSON.stringify({ ok: true, payments: [] }),
          aboutOverview: () => JSON.stringify({
            ok: true,
            version: '0.6.0-v6',
            versionCode: 93,
            companionDays: 42,
            totalRecords: 128,
            booksCount: 3,
          }),
          ackCurrentChangelog: code => {
            mock.ackedChangelogCodes.push(Number(code));
            mock.releaseChangelog.shouldAutoPopup = false;
            return JSON.stringify({ ok: true });
          },
          markUpdateSeen: code => {
            mock.seenUpdateCodes.push(Number(code));
            if (mock.appUpdate) {
              mock.appUpdate.unread = false;
              mock.appUpdate.hasNewBadge = false;
            }
            return JSON.stringify({ ok: true });
          },
          dismissUpdateBanner: code => {
            mock.dismissedBannerCodes.push(Number(code));
            if (mock.appUpdate) {
              mock.appUpdate.bannerDismissed = true;
              mock.appUpdate.unread = false;
              mock.appUpdate.hasNewBadge = false;
            }
            return JSON.stringify({ ok: true });
          },
          openUpdateDownloadUrl: url => {
            mock.openedUrls.push(String(url));
          },
          copyUpdateDownloadUrl: url => {
            mock.copiedUrls.push(String(url));
          },
          checkUpdateInline: reqId => {
            setTimeout(() => {
              window.ThemeTwoAbout?.onCheckUpdateDone({
                requestId: reqId,
                ok: true,
                hasUpdate: Boolean(mock.appUpdate),
                currentVersion: '0.6.0-v6',
                appUpdate: mock.appUpdate,
                releaseChangelog: mock.releaseChangelog,
              });
            }, 10);
          },
          remember: () => {},
          setHomeChrome: () => {},
        };
      });

      await page.goto(webEntryUrl, { waitUntil: 'load' });
      if (spec.largeText) {
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '24px';
          document.body.classList.add('large-text');
        });
      }
      await page.evaluate(() => {
        month = '2026-11';
        refresh(true);
      });
      await page.waitForTimeout(160);

      // Verify upgrade What's New changelog modal auto-opened once and buttons are never clipped
      const whatsNewState = await page.evaluate(() => {
        const sheet = document.getElementById('sheet');
        const modal = document.getElementById('ab-changelog-modal');
        const sRect = sheet?.getBoundingClientRect();
        const btns = [...(modal?.querySelectorAll('.ab-modal-actions button') || [])];
        const buttonsInBounds = Boolean(sRect && btns.length > 0 && btns.every(b => {
          const r = b.getBoundingClientRect();
          return r.width > 0 && r.height >= 40 && r.top >= sRect.top - 1 && r.bottom <= sRect.bottom + 1 && r.bottom <= window.innerHeight + 1;
        }));
        return {
          open: Boolean(sheet?.open),
          variant: sheet?.dataset.sheetVariant || '',
          title: (document.getElementById('sheet-title')?.textContent?.trim() || '').replace(/\u2011/g, '-'),
          itemCount: modal?.querySelectorAll('.ab-modal-item').length || 0,
          acked: window.__updMock.ackedChangelogCodes.slice(),
          buttonsInBounds,
          hubErrorHidden: Boolean(document.getElementById('hub-data-error')?.hidden ?? true),
          planErrorHidden: Boolean(document.getElementById('plan-payment-error')?.hidden ?? true),
          plansErrorHidden: Boolean(document.getElementById('plans-error')?.hidden ?? true),
          overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        };
      });
      assert.equal(whatsNewState.open, true, `[${spec.label}] What's New modal should auto-open after upgrade`);
      assert.equal(whatsNewState.variant, 'about-changelog-modal');
      assert.ok(whatsNewState.title.includes('0.6.0-v6'));
      assert.equal(whatsNewState.itemCount, 3, `[${spec.label}] ops-config 3 changelog items should be parsed`);
      assert.deepEqual(whatsNewState.acked, [93]);
      assert.equal(whatsNewState.buttonsInBounds, true, `[${spec.label}] What's New modal bottom CTA buttons must be fully inside sheet bounds`);
      assert.equal(whatsNewState.hubErrorHidden, true, `[${spec.label}] Home #hub-data-error must stay hidden`);
      assert.equal(whatsNewState.planErrorHidden, true, `[${spec.label}] Home #plan-payment-error must stay hidden`);
      assert.equal(whatsNewState.plansErrorHidden, true, `[${spec.label}] Home #plans-error must stay hidden`);
      assert.equal(whatsNewState.overflowX, false, `[${spec.label}] no horizontal overflow with changelog modal open`);

      if (shotDir) {
        await page.screenshot({ path: path.join(shotDir, `whats-new-modal-${spec.label}.png`) });
      }

      // Close What's New modal and verify refreshing does NOT re-pop it
      await page.click('#ab-changelog-ack');
      await page.waitForTimeout(120);
      await page.evaluate(() => refresh(true));
      assert.equal(await page.evaluate(() => Boolean(document.getElementById('sheet')?.open)), false);

      // Simulate new version pushed via ops-config (v0.6.1-v6, versionCode=94)
      await page.evaluate(() => {
        window.__updMock.appUpdate = {
          latestVersionCode: 94,
          latestVersionName: '0.6.1-v6',
          releaseNotes: '1. 优化微信与支付宝深层支付页秒记稳定性；\n2. 新增运营后台更新日志一键弹窗直达；\n3. 修复极端小屏下账单标签折行细节。',
          downloadUrl: 'https://github.com/ssq123123/77jizhang/releases/download/v0.6.1-v6/77-ledger-0.6.1-v6-arm64-v8a.apk',
          unread: true,
          hasNewBadge: true,
          bannerDismissed: false,
        };
        refresh(true);
      });
      await page.waitForTimeout(120);

      // Verify Home update reminder bar + bottom Settings red dot + Profile About update pill
      const reminderState = await page.evaluate(() => {
        const wrap = document.getElementById('home-ops-notice');
        const navDot = document.querySelector('.nav-item[data-tab="settings"] .nav-face')?.classList.contains('has-update-dot');
        const pill = document.getElementById('profile-about-update');
        return {
          bannerVisible: Boolean(wrap && !wrap.hidden && wrap.classList.contains('is-app-update')),
          badge: wrap?.querySelector('.home-ops-notice-badge')?.textContent?.trim() || '',
          title: document.getElementById('home-ops-notice-title')?.textContent?.trim() || '',
          navDot: Boolean(navDot),
          pillVisible: Boolean(pill && !pill.hidden),
          pillUnread: Boolean(pill?.classList.contains('is-unread')),
          overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        };
      });
      assert.equal(reminderState.bannerVisible, true, `[${spec.label}] Home update reminder banner should appear`);
      assert.equal(reminderState.badge, '新版本');
      assert.ok(reminderState.title.includes('v0.6.1-v6'));
      assert.equal(reminderState.navDot, true, `[${spec.label}] Settings tab unread red dot should appear`);
      assert.equal(reminderState.pillVisible, true);
      assert.equal(reminderState.pillUnread, true);
      assert.equal(reminderState.overflowX, false);

      if (shotDir && spec.label === '390') {
        await page.screenshot({ path: path.join(shotDir, `home-update-banner-${spec.label}.png`) });
      }

      // Click Home update reminder bar -> opens Update Reminder & Changelog Modal and clears unread dot
      await page.click('#home-ops-notice-open');
      await page.waitForTimeout(120);

      const updateModalState = await page.evaluate(() => {
        const sheet = document.getElementById('sheet');
        const modal = document.getElementById('ab-update-modal');
        const sRect = sheet?.getBoundingClientRect();
        const btns = [...(modal?.querySelectorAll('.ab-modal-actions button') || [])];
        const buttonsInBounds = Boolean(sRect && btns.length === 2 && btns.every(b => {
          const r = b.getBoundingClientRect();
          return r.width > 0 && r.height >= 40 && r.top >= sRect.top - 1 && r.bottom <= sRect.bottom + 1 && r.bottom <= window.innerHeight + 1;
        }));
        const navDot = document.querySelector('.nav-item[data-tab="settings"] .nav-face')?.classList.contains('has-update-dot');
        return {
          open: Boolean(sheet?.open),
          variant: sheet?.dataset.sheetVariant || '',
          verFlow: modal?.querySelector('.ab-modal-ver-flow')?.textContent?.replace(/\s+/g, ' ').trim() || '',
          items: [...(modal?.querySelectorAll('.ab-modal-text') || [])].map(el => el.textContent.trim()),
          navDotAfterOpen: Boolean(navDot),
          seenCodes: window.__updMock.seenUpdateCodes.slice(),
          buttonsInBounds,
          overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        };
      });
      assert.equal(updateModalState.open, true);
      assert.equal(updateModalState.variant, 'about-update-modal');
      assert.ok(updateModalState.verFlow.includes('v0.6.0-v6') && updateModalState.verFlow.includes('v0.6.1-v6'));
      assert.equal(updateModalState.items.length, 3);
      assert.equal(updateModalState.navDotAfterOpen, false, `[${spec.label}] Opening update modal clears unread dot`);
      assert.ok(updateModalState.seenCodes.includes(94));
      assert.equal(updateModalState.buttonsInBounds, true, `[${spec.label}] Update modal bottom CTA buttons must be fully inside sheet bounds`);
      assert.equal(updateModalState.overflowX, false);

      if (shotDir) {
        await page.screenshot({ path: path.join(shotDir, `update-reminder-modal-${spec.label}.png`) });
      }

      // Test copy link & "本版暂不提醒" dismisses Home banner while preserving About entry
      await page.click('#ab-modal-copy-url');
      await page.click('#ab-modal-remind-later');
      await page.waitForTimeout(120);

      const afterDismiss = await page.evaluate(() => ({
        sheetOpen: Boolean(document.getElementById('sheet')?.open),
        bannerHidden: Boolean(document.getElementById('home-ops-notice')?.hidden),
        copiedCount: window.__updMock.copiedUrls.length,
        dismissedCodes: window.__updMock.dismissedBannerCodes.slice(),
      }));
      assert.equal(afterDismiss.sheetOpen, false);
      assert.equal(afterDismiss.bannerHidden, true);
      assert.equal(afterDismiss.copiedCount, 1);
      assert.deepEqual(afterDismiss.dismissedCodes, [94]);

      // Navigate to Settings -> About -> Version Updates and test download CTA
      await page.evaluate(() => {
        go('settings', null, false);
        window.ThemeTwoAbout.open({ animate: false });
        window.ThemeTwoAbout.openUpdates(false);
      });
      await page.waitForTimeout(120);
      if (shotDir) {
        await page.screenshot({ path: path.join(shotDir, `about-updates-page-${spec.label}.png`) });
      }
      await page.click('#about-open-changelog-modal');
      await page.waitForTimeout(100);
      assert.equal(await page.evaluate(() => document.getElementById('sheet')?.dataset.sheetVariant), 'about-changelog-modal');
      await page.click('#ab-changelog-ack');
      await page.waitForTimeout(100);

      await page.click('#about-upgrade-changelog');
      await page.waitForTimeout(100);
      assert.equal(await page.evaluate(() => document.getElementById('sheet')?.dataset.sheetVariant), 'about-update-modal');
      await page.click('#ab-modal-download-now');
      await page.waitForTimeout(100);
      assert.equal(await page.evaluate(() => window.__updMock.openedUrls.length), 1);

      assert.deepEqual(errors, [], `[${spec.label}] Unexpected page errors: ${errors.join('; ')}`);
      await context.close();
    }

    console.log('PASS: ops-config version update reminder, unread dots, and changelog modals verified across 390px, 320px, and 1.5x textZoom');
  } finally {
    await browser.close();
    webServer.close();
  }
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
