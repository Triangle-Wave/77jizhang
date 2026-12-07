/* Browser regression & visual screenshot check for VIP Benefits Matrix:
 * verifies 8-item comparison matrix (#vip-plans), 8-perk interactive launchpad & quota meters (#vip-benefits),
 * Soft-Clay scene paywall sheet (openPaywallSheet + 0-yuan 7d trial auto-unlock continuation),
 * Cross-Book Global Merged Overview sheet (openCrossBookOverview),
 * Theme-2 free-for-all unlock + 4-color Soft-Clay desktop widget skin bar (#themes),
 * Classic & Theme-2 parity, and zero horizontal overflow at 393px and 320px. */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const SHOT_DIR = process.env.VIP_SHOT_DIR || '';
if (SHOT_DIR) fs.mkdirSync(SHOT_DIR, { recursive: true });

async function saveShot(page, name, fullPage = false) {
  if (!SHOT_DIR) return;
  await page.screenshot({ path: path.join(SHOT_DIR, name), fullPage });
}

async function assertNoOverflow(page, selector, label) {
  const diff = await page.evaluate(sel => {
    const el = document.querySelector(sel);
    if (!el) return 0;
    return el.scrollWidth - el.clientWidth;
  }, selector);
  assert(diff <= 1, `Horizontal overflow ${diff}px on ${label} (${selector})`);
}

(async () => {
  const indexUrl = pathToFileURL(path.resolve(__dirname, '../app/src/main/assets/web/index.html')).href;
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  });

  try {
    for (const themeId of ['theme-2', 'classic']) {
      const page = await browser.newPage({ viewport: { width: 393, height: 852 }, reducedMotion: 'reduce' });
      const errors = [];
      page.on('pageerror', err => errors.push(err.message));

      await page.addInitScript(initTheme => {
        let vipActive = false;
        let vipIsTrial = false;
        let trialEligible = true;
        let selectedSkin = 'classic_peach';
        let unlockedCallbackCount = 0;

        window.__vipMatrixTest = {
          setVip: (active, isTrial = false) => {
            vipActive = active;
            vipIsTrial = isTrial;
            if (active) trialEligible = false;
          },
          unlockedCallbacks: () => unlockedCallbackCount,
          markUnlockedCallback: () => { unlockedCallbackCount += 1; },
        };

        const matrixCatalog = [
          { code: 'multi_books', title: '独立多账本', freeValue: '日常+3个AA', vipValue: '20 个专项本', summary: '旅行、装修、副业独立核算，含项目预算与结项单' },
          { code: 'cross_book_overview', title: '跨账本总览', freeValue: '单账本统计', vipValue: '全本穿透汇总', summary: '一键合并个人与家庭全部账本收支、占比与排行' },
          { code: 'shared_books', title: '多人共享账本', freeValue: '免费受邀加入', vipValue: '5 人云端共记', summary: '生成口令或免安装链接，伴侣与旅伴免费加入共记' },
          { code: 'cloud_media_quota', title: '云端原图存储', freeValue: '50 张云端图', vipValue: '5,000 张原图', summary: '本机原图无限存；超额账单照常同步，开通自动补传' },
          { code: 'reimburse_pack', title: '报销交差包', freeValue: '记垫付传发票', vipValue: 'ZIP+CSV 打包', summary: '付款截图与电子发票按序配对命名，一键生成交差压缩包' },
          { code: 'poster_stationery', title: '限定画报信笺', freeValue: '标准小票日历', vipValue: '典藏杂志画报', summary: '专享月刊画报与年度节律封面，支持先预览后导出' },
          { code: 'widget_skins', title: '微件软陶皮肤', freeValue: '经典蜜桃微件', vipValue: '3 款限定色系', summary: '奶油蜜桃主界面免费；专享薄荷、香芋、流金微件' },
          { code: 'priority_support', title: '铭牌优先工单', freeValue: '标准社区反馈', vipValue: '工单置顶响应', summary: '点亮流金蜜桃会员铭牌，识别与同步工单优先处理' },
        ];

        const buildOverview = reqId => ({
          ok: true,
          requestId: reqId,
          userId: 'uid-matrix-1',
          status: vipActive ? 'active' : 'ordinary',
          trialEligible,
          trialClaimed: !trialEligible,
          membership: vipActive ? { planCode: vipIsTrial ? 'monthly' : 'yearly', isTrial: vipIsTrial, expiresOn: '2027-11-26' } : null,
          channelGuide: { enabled: true, title: '自助获取兑换码', body: '关注官方自助服务号领取兑换码', copyValue: '77VIP-OFFICIAL', copyLabel: '复制服务号' },
          entitlements: {
            freeCloudMediaLimit: 50,
            vipCloudMediaLimit: 5000,
            cloudMediaUsed: 50,
            cloudMediaLimit: vipActive ? 5000 : 50,
            maxCustomBooks: 20,
            freeLocalAaBooks: 3,
            customBooksUsed: 3,
            sharedBooksOwned: 1,
            themeTwoFree: true,
          },
          matrix: matrixCatalog,
          plans: [
            { code: 'monthly', priceCents: 600, renewalPriceCents: null },
            { code: 'yearly', priceCents: 6800, renewalPriceCents: null },
            { code: 'lifetime', priceCents: 12800, renewalPriceCents: null },
          ],
        });

        const stub = {
          appearanceTheme: () => initTheme,
          firstUseState: () => JSON.stringify({ completed: true }),
          cloudState: () => JSON.stringify({
            loggedIn: true,
            accountId: 'uid-matrix-1',
            username: '林小七',
            deviceName: 'OPPO Find X8',
            registeredAt: '2026-01-15T08:00:00Z',
            lastSynced: Date.now() - 60000,
            needsLink: false,
            busy: false,
            error: '',
            conflicts: [],
            vipActive,
            vipIsTrial,
            cloudMediaUsed: 50,
            cloudMediaLimit: vipActive ? 5000 : 50,
            cloudMediaQuotaReached: !vipActive,
            cloudMediaSkippedCount: vipActive ? 0 : 4,
          }),
          requestProfileBillCount: reqId => {
            setTimeout(() => window.AccountProfile?.receive?.({ ok: true, requestId: reqId, accountId: 'uid-matrix-1', count: 128 }), 5);
          },
          requestReferralOverview: reqId => {
            setTimeout(() => {
              window.LedgerEnhancements?.onReferralResult?.({
                ok: true,
                requestId: reqId,
                action: 'overview',
                inviteCode: '77INV-K8M2P9',
                invitedCount: 2,
                totalRewardDays: 14,
                withinNewUserWindow: true,
                hasSyncedBill: true,
                canRedeem: true,
                redeemedByMe: null,
                history: [],
              });
            }, 5);
          },
          detectClipboardRedeemCode: () => '',
          companionPwaUrl: () => 'https://example.invalid/aa',
          copyText: () => true,
          remember: () => {},
          setHomeChrome: () => {},
          applyAppearanceTheme: target => {
            if (target === 'theme-3' && !vipActive) {
              return JSON.stringify({ ok: false, vipRequired: true, error: '开通 VIP 后可解锁该专属主题' });
            }
            return JSON.stringify({ ok: true });
          },
          widgetSkinState: () => JSON.stringify({
            ok: true,
            vipActive,
            selectedSkin,
            effectiveSkin: (!vipActive && selectedSkin !== 'classic_peach') ? 'classic_peach' : selectedSkin,
            skins: [
              { id: 'classic_peach', label: '奶油蜜桃', vipOnly: false, locked: false },
              { id: 'mint_soda', label: '薄荷海盐', vipOnly: true, locked: !vipActive },
              { id: 'taro_velvet', label: '香芋奶冻', vipOnly: true, locked: !vipActive },
              { id: 'gilt_honey', label: '流金蜜桃', vipOnly: true, locked: !vipActive },
            ],
          }),
          applyWidgetSkin: skinId => {
            if (skinId !== 'classic_peach' && !vipActive) {
              return JSON.stringify({
                ok: false,
                vipRequired: true,
                perk: 'widget_skins',
                skinId,
                error: '开通 VIP 解锁马卡龙桌面小组件限定皮肤',
              });
            }
            selectedSkin = skinId;
            return JSON.stringify({ ok: true, selectedSkin, effectiveSkin: skinId, label: skinId === 'mint_soda' ? '薄荷海盐' : '奶油蜜桃' });
          },
          crossBookOverview: () => {
            if (!vipActive) {
              return JSON.stringify({
                ok: false,
                vipRequired: true,
                perk: 'cross_book_overview',
                bookCount: 4,
                error: '开通 VIP 解锁跨账本全局合并总览',
              });
            }
            return JSON.stringify({
              ok: true,
              month: '2026-11',
              bookCount: 3,
              monthExpenseCents: 684200,
              monthIncomeCents: 1850000,
              monthNetCents: 1165800,
              monthRecordCount: 86,
              allTimeExpenseCents: 4268000,
              allTimeRecordCount: 412,
              books: [
                { uid: null, name: '日常账本', isDefault: true, isShared: false, monthExpenseCents: 362000, monthIncomeCents: 1850000, sharePct: 52.9, monthRecordCount: 54, allTimeExpenseCents: 1888000 },
                { uid: 'b-family', name: '家庭共筑', isDefault: false, isShared: true, monthExpenseCents: 214200, monthIncomeCents: 0, sharePct: 31.3, monthRecordCount: 21, allTimeExpenseCents: 1520000 },
                { uid: 'b-travel', name: '京都秋游', isDefault: false, isShared: false, monthExpenseCents: 108000, monthIncomeCents: 0, sharePct: 15.8, monthRecordCount: 11, allTimeExpenseCents: 860000 },
              ],
              topCategories: [
                { category: '餐饮', amountCents: 218500, count: 38, sharePct: 31.9 },
                { category: '居住', amountCents: 180000, count: 4, sharePct: 26.3 },
                { category: '交通', amountCents: 98200, count: 22, sharePct: 14.4 },
              ],
            });
          },
          ledgerBooks: () => JSON.stringify({
            ok: true,
            vipActive,
            activeBookUid: null,
            maxCustomBooks: 20,
            books: [
              { uid: null, name: '日常账本', icon: 'daily', isDefault: true, recordCount: 54, expenseCents: 362000, shared: null, aa: null },
              { uid: 'b-family', name: '家庭共筑', icon: 'family', isDefault: false, recordCount: 21, expenseCents: 214200, allTimeExpenseCents: 1520000, shared: { isShared: true, isOwner: true, memberCount: 2, inviteCode: '77BOOK-9K3M2P' }, aa: null },
              { uid: 'b-travel', name: '京都秋游', icon: 'travel', isDefault: false, recordCount: 11, expenseCents: 108000, allTimeExpenseCents: 860000, totalBudgetCents: 1200000, shared: null, aa: null },
            ],
          }),
          requestVipOverview: reqId => {
            setTimeout(() => window.LedgerVip?.receive?.(buildOverview(reqId)), 8);
          },
          claimVipTrial: reqId => {
            vipActive = true;
            vipIsTrial = true;
            trialEligible = false;
            setTimeout(() => {
              const cloud = JSON.parse(stub.cloudState());
              window.CloudAccount?.onState?.(cloud);
              window.LedgerVip?.trialResult?.({ ...buildOverview(reqId), action: 'claimTrial' });
            }, 8);
          },
          redeemVipCode: reqId => {
            vipActive = true;
            vipIsTrial = false;
            trialEligible = false;
            setTimeout(() => {
              const cloud = JSON.parse(stub.cloudState());
              window.CloudAccount?.onState?.(cloud);
              window.LedgerVip?.redeemResult?.(buildOverview(reqId));
            }, 8);
          },
          ledgerBootstrap: () => JSON.stringify({
            ok: true,
            month: '2026-11',
            records: [],
            accounts: [],
            summary: {
              activeBookUid: null,
              activeBookName: '日常账本',
              totals: { expense: 362000, income: 1850000, expenseCount: 54, incomeCount: 2 },
              categories: [{ name: '餐饮', amount: 152000, count: 28 }],
              plans: { month: '2026-11', budget: 500000, budgetSpent: 362000, reviewCount: 0, reimbursement: { pendingCount: 3, pendingAmountCents: 86400 } },
            },
          }),
        };

        window.LedgerNative = stub;
        window.native = stub;
      }, themeId);

      await page.goto(indexUrl, { waitUntil: 'networkidle' });

      // 1. Verify Theme-2 is unlocked for non-VIP while Theme-3 stays VIP-locked
      await page.evaluate(() => go('themes', null, false));
      await page.waitForSelector('#theme-list .theme-card[data-theme="theme-2"]');
      const t2VipHidden = await page.evaluate(() => {
        const card = document.querySelector('#theme-list .theme-card[data-theme="theme-2"]');
        return [...card.querySelectorAll('[data-theme-vip]')].every(el => el.hidden);
      });
      assert.equal(t2VipHidden, true, `Theme-2 must NOT show VIP lock in ${themeId}`);

      if (themeId === 'theme-2') {
        await page.locator('[data-studio-tab="widgets"]').click();
        await page.waitForSelector('#t2-widget-skin-bar [data-widget-skin="mint_soda"]');
        await page.locator('#t2-widget-gallery').scrollIntoViewIfNeeded();
        await saveShot(page, 'app-t2-widget-skins-393.png');

        // Tap VIP widget skin as non-VIP -> previews skin & opens Soft-Clay Paywall Sheet
        await page.locator('#t2-widget-skin-bar [data-widget-skin="mint_soda"]').click();
        await page.waitForSelector('#sheet[open] .vip-paywall-sheet');
        const previewAttr = await page.locator('#t2-widget-wallpaper').getAttribute('data-preview-skin');
        assert.equal(previewAttr, 'mint_soda', 'Gallery wallpaper should immediately preview mint_soda');
        await saveShot(page, 'app-t2-paywall-sheet-393.png');
        await assertNoOverflow(page, '#sheet-content', 't2 paywall sheet 393');
        await page.evaluate(() => closeSheet(false));
      }

      // 2. Account Profile shows non-punitive 50/50 media quota notice for free user
      await page.evaluate(() => go('account-profile', null, false));
      await page.waitForSelector('#account-media-quota-banner');
      const quotaText = await page.locator('#account-media-quota-banner').innerText();
      assert(quotaText.includes('50/50'), `Expected 50/50 quota text, got: ${quotaText}`);
      if (themeId === 'theme-2') await saveShot(page, 'app-t2-account-quota-393.png');

      // 3. #vip-plans renders 8-item comparison matrix + usage meters + plans
      await page.evaluate(() => window.LedgerVip.enter('settings'));
      await page.waitForSelector('#vip-plans.mobile-active .vip-matrix-row');
      const rowCount = await page.locator('#vip-plans .vip-matrix-row').count();
      assert.equal(rowCount, 8, `Expected 8 comparison rows in #vip-plans (${themeId}), got ${rowCount}`);
      await assertNoOverflow(page, '#vip-plans', `${themeId} #vip-plans 393`);
      await saveShot(page, `app-${themeId}-vip-plans-393.png`);
      await page.locator('#vip-plans .vip-matrix-card').scrollIntoViewIfNeeded();
      await saveShot(page, `app-${themeId}-vip-matrix-table-393.png`);

      // Narrow 320px check on #vip-plans & paywall sheet
      await page.setViewportSize({ width: 320, height: 680 });
      await assertNoOverflow(page, '#vip-plans', `${themeId} #vip-plans 320`);
      await saveShot(page, `app-${themeId}-vip-plans-320.png`);

      // 4. Test openPaywallSheet -> 1-tap 7-day trial -> auto-runs onUnlocked callback!
      await page.evaluate(() => {
        window.LedgerVip.openPaywallSheet({
          perk: 'reimburse_pack',
          previewNote: '当前共 3 笔待报销凭证（¥864.00），解锁后一键打包 ZIP + CSV。',
          onUnlocked: () => window.__vipMatrixTest.markUnlockedCallback(),
          origin: 'settings',
        });
      });
      await page.waitForSelector('#sheet[open] #vip-paywall-claim-trial');
      await assertNoOverflow(page, '#sheet-content', `${themeId} paywall 320`);
      await saveShot(page, `app-${themeId}-paywall-sheet-320.png`);
      await page.locator('#vip-paywall-claim-trial').click();
      await page.waitForFunction(() => window.__vipMatrixTest.unlockedCallbacks() === 1);

      // 5. Now VIP is active! Verify #vip-benefits 8-perk launchpad & 50/5000 quota meter
      await page.setViewportSize({ width: 393, height: 852 });
      await page.evaluate(() => {
        window.LedgerVip.enter('settings');
        document.querySelector('.toast')?.classList.remove('show');
      });
      await page.waitForSelector('#vip-benefits.mobile-active #vip-perk-cross-book');
      await page.waitForTimeout(30);
      await page.evaluate(() => {
        document.querySelector('.toast')?.classList.remove('show');
      });
      const perkCards = await page.locator('#vip-benefits .vip-perks-grid button.vip-perk').count();
      assert.equal(perkCards, 8, `Expected 8 interactive perk cards in #vip-benefits (${themeId}), got ${perkCards}`);
      const meterTxt = await page.locator('#vip-usage-meters').innerText();
      assert(meterTxt.includes('5,000'), `Expected 5,000 VIP media limit in meters, got: ${meterTxt}`);
      await assertNoOverflow(page, '#vip-benefits', `${themeId} #vip-benefits 393`);
      await saveShot(page, `app-${themeId}-vip-benefits-393.png`);

      await page.setViewportSize({ width: 320, height: 680 });
      await assertNoOverflow(page, '#vip-benefits', `${themeId} #vip-benefits 320`);
      await saveShot(page, `app-${themeId}-vip-benefits-320.png`);

      // 6. Click Cross-Book Overview perk from #vip-benefits -> opens merged overview sheet
      await page.setViewportSize({ width: 393, height: 852 });
      await page.locator('#vip-perk-cross-book').click();
      await page.waitForSelector('#sheet[open] .vip-cross-book-sheet');
      const cbText = await page.locator('#sheet-content .vip-cross-book-sheet').innerText();
      assert(cbText.includes('家庭共筑') && cbText.includes('京都秋游'), 'Expected merged books in cross-book sheet');
      await assertNoOverflow(page, '#sheet-content', `${themeId} cross-book sheet 393`);
      await saveShot(page, `app-${themeId}-cross-book-overview-393.png`);

      assert.deepEqual(errors, [], `Page errors in ${themeId}: ${errors.join('; ')}`);
      await page.close();
    }

    console.log('PASS: VIP Benefits Matrix 8-perk contract, Theme-2 free unlock, paywall trial continuation, cross-book overview & 393/320 non-overflow');
  } finally {
    await browser.close();
  }
})();
