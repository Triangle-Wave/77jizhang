/* Browser regression check for Theme-2 Unified Invite & VIP Pass Hub (#invite-hub):
 * verifies #settings entry, 77INV friend referral flow, 77BOOK shared ledger passcode flow,
 * 77VIP synchronous activation contract (#vip-redeem-open -> #vip-redeem-input -> #vip-redeem-submit),
 * cross-token auto-routing, back-stack navigation, and zero horizontal overflow at 320px/large-text/landscape. */
'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async () => {
  const indexUrl = pathToFileURL(path.resolve(__dirname, '../app/src/main/assets/web/index.html')).href;
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  });

  try {
    const page = await browser.newPage({ viewport: { width: 393, height: 852 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));

    await page.addInitScript(() => {
      let clipToken = '77INV-9X4L2Q';
      let lastRedeemedVip = '';
      let lastRedeemedRef = '';
      let lastJoinedBook = '';

      window.__inviteHubCheck = {
        setClip: c => { clipToken = c; },
        lastVip: () => lastRedeemedVip,
        lastRef: () => lastRedeemedRef,
        lastBook: () => lastJoinedBook,
      };

      const stub = {
        appearanceTheme: () => 'theme-2',
        firstUseState: () => JSON.stringify({ completed: true }),
        cloudState: () => JSON.stringify({
          loggedIn: true,
          accountId: 'uid-check-1',
          username: '测试账友',
          vipActive: true,
          vipIsTrial: false,
        }),
        detectClipboardRedeemCode: () => clipToken,
        companionPwaUrl: () => 'https://example.invalid/aa',
        copyText: () => true,
        remember: () => {},
        setHomeChrome: () => {},
        ledgerBooks: () => JSON.stringify({
          ok: true,
          vipActive: true,
          activeBookUid: null,
          maxCustomBooks: 20,
          books: [
            { uid: null, name: '日常账本', icon: 'daily', isDefault: true, shared: null, aa: null },
            {
              uid: 'book-shared-1',
              name: '出游共记',
              icon: 'travel',
              isDefault: false,
              shared: { isShared: true, isOwner: true, memberCount: 3, inviteCode: '77BOOK-8N4P2K' },
              aa: { enabled: true },
            },
          ],
        }),
        sharedBookAction: (reqId, action, payloadStr) => {
          const payload = JSON.parse(payloadStr || '{}');
          if (action === 'join') lastJoinedBook = payload.inviteCode || '';
          setTimeout(() => {
            window.LedgerBooks?.onSharedResult?.({
              ok: true,
              requestId: reqId,
              action,
              bookUid: 'book-shared-1',
              name: '出游共记',
            });
          }, 10);
          return JSON.stringify({ ok: true });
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
              history: [
                { id: '1', invitee_name: 'a***z', reward_days: 7, created_at: '2026-11-20T10:00:00Z' },
              ],
            });
          }, 10);
        },
        redeemReferralCode: (reqId, code) => {
          lastRedeemedRef = code;
          setTimeout(() => {
            window.LedgerEnhancements?.onReferralResult?.({
              ok: true,
              requestId: reqId,
              action: 'redeem',
              rewardDays: 7,
              referral: {
                inviteCode: '77INV-K8M2P9',
                invitedCount: 2,
                totalRewardDays: 14,
                withinNewUserWindow: true,
                hasSyncedBill: true,
                canRedeem: false,
                redeemedByMe: { inviteCode: code, rewardDays: 7, redeemedAt: '2026-11-25T08:00:00Z' },
                history: [],
              },
            });
          }, 10);
        },
        requestVipOverview: reqId => {
          setTimeout(() => {
            window.LedgerVip?.receive?.({
              ok: true,
              requestId: reqId,
              userId: 'uid-check-1',
              status: 'active',
              trialEligible: false,
              membership: { planCode: 'yearly', isTrial: false, expiresOn: '2027-11-16' },
              channelGuide: { enabled: true, title: '获取兑换码指引', body: '关注官方自助渠道领取', copyValue: '77VIP-HELP', copyLabel: '复制' },
              plans: [
                { code: 'monthly', priceCents: 600, renewalPriceCents: null },
                { code: 'yearly', priceCents: 6800, renewalPriceCents: null },
                { code: 'lifetime', priceCents: 12800, renewalPriceCents: null },
              ],
            });
          }, 10);
        },
        redeemVipCode: (reqId, code) => {
          lastRedeemedVip = code;
          setTimeout(() => {
            window.LedgerVip?.redeemResult?.({
              ok: true,
              requestId: reqId,
              userId: 'uid-check-1',
              status: 'active',
              membership: { planCode: 'yearly', isTrial: false, expiresOn: '2028-11-16' },
              plans: [
                { code: 'monthly', priceCents: 600, renewalPriceCents: null },
                { code: 'yearly', priceCents: 6800, renewalPriceCents: null },
                { code: 'lifetime', priceCents: 12800, renewalPriceCents: null },
              ],
            });
          }, 10);
        },
        ledgerBootstrap: () => JSON.stringify({
          ok: true,
          month: '2026-11',
          records: [],
          accounts: [],
          summary: {
            activeBookUid: null,
            activeBookName: '日常账本',
            totals: { expense: 0, income: 0, expenseCount: 0, incomeCount: 0 },
            categories: [],
            plans: { month: '2026-11', budget: 300000, budgetSpent: 80000, reviewCount: 0, reimbursement: { pendingCount: 0, pendingAmountCents: 0 } },
          },
        }),
      };

      window.LedgerNative = stub;
      window.native = stub;
    });

    await page.goto(indexUrl, { waitUntil: 'networkidle' });
    await page.evaluate(() => go('settings', null, false));

    // 1. Settings entry -> VIP Referral Pass
    await page.locator('#profile-invite-entry').click();
    await page.waitForSelector('#invite-hub.mobile-active #ih-my-ref-code');
    assert.equal(await page.locator('#ih-my-ref-code').innerText(), '77INV-K8M2P9');

    await page.locator('#ih-ref-clip-btn').click();
    assert.equal(await page.locator('#ih-ref-input').inputValue(), '9X4L2Q');
    await page.locator('#ih-ref-submit').click();
    await page.waitForSelector('.ih-redeemed-banner');
    assert.equal(await page.evaluate(() => window.__inviteHubCheck.lastRef()), '77INV-9X4L2Q');

    // 2. Shared Book Passcode flow & back navigation
    await page.evaluate(() => {
      window.__inviteHubCheck.setClip('77BOOK-6H8K2P');
      go('ledger-books', null, false);
      window.ThemeTwoLedgerBooks.openJoinSheet('');
    });
    await page.waitForSelector('#invite-hub.mobile-active #ih-book-input');
    await page.locator('#ih-book-clip-btn').click();
    assert.equal(await page.locator('#ih-book-input').inputValue(), '6H8K2P');
    await page.locator('#ih-book-submit').click();
    await page.waitForSelector('#ledger-books.mobile-active');
    assert.equal(await page.evaluate(() => window.__inviteHubCheck.lastBook()), '77BOOK-6H8K2P');

    // 3. Synchronous VIP Redeem contract (#vip-redeem-open -> #vip-redeem-input -> #vip-redeem-submit)
    await page.evaluate(() => {
      go('vip-plans', null, false);
      document.getElementById('vip-redeem-open').click();
      document.getElementById('vip-redeem-input').value = '77VIP-A8K4-M9P2-X7Q3';
      document.getElementById('vip-redeem-submit').click();
    });
    await page.waitForSelector('#vip-benefits.mobile-active');
    assert.equal(await page.evaluate(() => window.__inviteHubCheck.lastVip()), '77VIP-A8K4-M9P2-X7Q3');

    // 4. Layout non-overflow across 320px, large-text, and landscape
    for (const [w, h, large] of [[320, 680, false], [393, 852, true], [780, 360, false]]) {
      await page.setViewportSize({ width: w, height: h });
      for (const [tab, submode] of [['vip', 'referral'], ['vip', 'redeem'], ['book', 'referral']]) {
        await page.evaluate(([t, s, lg]) => {
          document.body.classList.toggle('large-text', lg);
          window.ThemeTwoInviteHub.open({ tab: t, submode: s, returnPage: 'settings' });
        }, [tab, submode, large]);
        const overflow = await page.evaluate(() => {
          const host = document.getElementById('invite-hub');
          return host.scrollWidth - host.clientWidth;
        });
        assert(overflow <= 1, `Overflow ${overflow}px on ${tab}/${submode} at ${w}x${h} large=${large}`);
      }
    }

    assert.deepEqual(errors, []);
    console.log('PASS: invite-hub 3-mode interaction, synchronous redeem contract & responsive layout');
  } finally {
    await browser.close();
  }
})();
