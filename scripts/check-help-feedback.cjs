'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

// 1. Static DESIGN-SPEC red-line scan on help-feedback.css
const cssPath = path.resolve(__dirname, '../app/src/main/assets/web/themes/theme-2/pages/help-feedback.css');
const cssText = fs.readFileSync(cssPath, 'utf8');
const mudHits = (cssText.match(/#(fcf8ef|f7f2e9|f6f2e9|f6f0eb|f8f3eb|f4ede2|f6eee3|f6efe4|f3eadc|f0e8d8|efdec5|f3dfc0|e2d2bc|f7eedb|c8a786|efe6da|efe5d6|f4e3cc|ead9c4|dfc9b0|e8dccb|e2d3be|dccab7|d8c6b0|e6d8c5|eadfce|f5e8d6|f2e8d9|f6ecde|fbf5ec|faf6ef|fcf5ea|fffaf0)\b/gi) || []).length;
const brickHits = (cssText.match(/#(a63f26|b94d33|8e331d|b54f34|a74128)\b/gi) || []).length;
const serifHits = (cssText.match(/Noto Serif|Georgia|Cambria|Times New Roman/gi) || []).length;
assert.equal(mudHits, 0, 'help-feedback.css must have 0 forbidden parchment hex values');
assert.equal(brickHits, 0, 'help-feedback.css must have 0 forbidden brick hex values');
assert.equal(serifHits, 0, 'help-feedback.css must have 0 serif font families');
assert.equal(/backdrop-filter/i.test(cssText), false, 'help-feedback.css must not use backdrop-filter');

(async () => {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  });

  try {
    for (const spec of [
      { width: 320, height: 780, fontScale: 1.0 },
      { width: 393, height: 852, fontScale: 1.0 },
      { width: 393, height: 852, fontScale: 1.5 },
    ]) {
      const context = await browser.newContext({
        viewport: { width: spec.width, height: spec.height },
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', err => errors.push(err.message));

      await page.addInitScript(() => {
        try { localStorage.setItem('ledger.firstUse.completed', '1'); } catch (_) {}
        const mock = {
          loggedIn: false,
          vipActive: false,
          unreadCount: 1,
          repairCount: 0,
          batteryIgnored: false,
          localIntents: [],
          tickets: [
            {
              id: 'tk-101',
              category: 'recognition',
              subject: '美团外卖找人代付页未弹出识别胶囊',
              status: 'replied',
              vipPriority: true,
              unreadByUser: true,
              messageCount: 2,
              lastPreview: '专属客服：已定位代付回执节点，v1.0.2 规则库直接覆盖',
              updatedAt: '2026-11-25T10:24:00+08:00',
              diagnostics: {
                appVersion: '1.0.0',
                themeId: 'theme-2',
                sdkInt: 35,
                accessibilityEnabled: true,
                batteryOptimizationIgnored: false,
                shakeEnabled: true,
              },
            },
          ],
          messagesByTicket: {
            'tk-101': [
              {
                id: 'm-1',
                senderRole: 'user',
                body: '今天中午在微信打开好友发来的美团代付链接，支付完成后未触发灵动胶囊。',
                createdAt: '2026-11-25T10:12:00+08:00',
              },
              {
                id: 'm-2',
                senderRole: 'admin',
                body: '您好！感谢细致反馈～我们已将该特征排入 v1.0.2 本地规则包。',
                createdAt: '2026-11-25T10:24:00+08:00',
              },
            ],
          },
          polls: [
            {
              id: 'p-1',
              code: 'bank-sms-local-parse',
              title: '银行动账短信与邮箱账单本机解析',
              summary: '纯端侧离线解析主流银行动账通知与月结账单',
              status: 'in_progress',
              votesCount: 18,
              voted: false,
            },
            {
              id: 'p-2',
              code: 'widget-soft-clay-skin',
              title: '奶油蜜桃桌面微件皮肤',
              summary: '快捷记账与今日安心花微件换上马卡龙软陶质感',
              status: 'in_progress',
              votesCount: 12,
              voted: false,
            },
            {
              id: 'p-3',
              code: 'milestone-vault-companion',
              title: '软陶里程碑勋章馆',
              summary: '零连签焦虑、只增不减的正向陪伴成就展柜',
              status: 'shipped',
              votesCount: 30,
              voted: false,
            },
          ],
        };
        window.__hfMock = mock;

        window.LedgerNative = {
          appearanceTheme: () => 'theme-2',
          setAppearanceTheme: () => JSON.stringify({ ok: true, current: 'theme-2' }),
          snapshot: () => JSON.stringify({ ok: true, records: [], accounts: [], version: '1.0.0', unreadSupportCount: mock.unreadCount }),
          cloudState: () => JSON.stringify({ loggedIn: mock.loggedIn, vipActive: mock.vipActive, unreadSupportCount: mock.unreadCount }),
          supportDiagnostics: () => JSON.stringify({
            appVersion: '1.0.0',
            themeId: 'theme-2',
            sdkInt: 35,
            accessibilityEnabled: true,
            batteryOptimizationIgnored: mock.batteryIgnored,
            shakeEnabled: true,
            bookScope: 'default',
          }),
          repairCapture: () => { mock.repairCount += 1; mock.batteryIgnored = true; },
          localPollIntents: () => JSON.stringify({ ok: true, codes: mock.localIntents }),
          toggleLocalPollIntent: code => {
            const idx = mock.localIntents.indexOf(code);
            const selected = idx < 0;
            if (selected) mock.localIntents.push(code); else mock.localIntents.splice(idx, 1);
            return JSON.stringify({ ok: true, selected, codes: mock.localIntents });
          },
          listFeaturePolls: reqId => {
            setTimeout(() => {
              window.LedgerSupport?.onPollResult({ action: 'list', requestId: reqId, ok: true, items: mock.polls });
            }, 10);
          },
          toggleFeaturePollVote: (reqId, json) => {
            const { pollId } = JSON.parse(json);
            setTimeout(() => {
              const p = mock.polls.find(x => x.id === pollId);
              if (p) {
                p.voted = !p.voted;
                p.votesCount += p.voted ? 1 : -1;
              }
              window.LedgerSupport?.onPollResult({
                action: 'vote',
                requestId: reqId,
                ok: true,
                pollId,
                voted: p ? p.voted : true,
                votesCount: p ? p.votesCount : 1,
              });
            }, 10);
            return JSON.stringify({ ok: true });
          },
          listSupportTickets: reqId => {
            setTimeout(() => {
              window.LedgerSupport?.onResult({
                action: 'list',
                requestId: reqId,
                ok: true,
                unreadCount: mock.tickets.filter(t => t.unreadByUser).length,
                items: mock.tickets,
              });
            }, 10);
          },
          getSupportTicket: (reqId, ticketId) => {
            setTimeout(() => {
              const tk = mock.tickets.find(t => t.id === ticketId);
              if (tk) tk.unreadByUser = false;
              window.LedgerSupport?.onResult({
                action: 'get',
                requestId: reqId,
                ok: true,
                ticket: tk,
                messages: mock.messagesByTicket[ticketId] || [],
              });
            }, 10);
          },
          createSupportTicket: (reqId, json) => {
            const payload = JSON.parse(json);
            const newTk = {
              id: 'tk-102',
              category: payload.category,
              subject: payload.subject,
              status: 'open',
              vipPriority: mock.vipActive,
              unreadByUser: false,
              messageCount: 1,
              lastPreview: payload.body,
              updatedAt: '2026-11-25T11:00:00+08:00',
              diagnostics: payload.includeDiagnostics ? { appVersion: '1.0.0', sdkInt: 35, accessibilityEnabled: true, batteryOptimizationIgnored: true } : null,
            };
            mock.tickets.unshift(newTk);
            mock.messagesByTicket['tk-102'] = [
              { id: 'm-new-1', senderRole: 'user', body: payload.body, createdAt: '2026-11-25T11:00:00+08:00' },
            ];
            setTimeout(() => {
              window.LedgerSupport?.onResult({
                action: 'create',
                requestId: reqId,
                ok: true,
                ticket: newTk,
                messages: mock.messagesByTicket['tk-102'],
              });
            }, 10);
            return JSON.stringify({ ok: true });
          },
          replySupportTicket: (reqId, json) => {
            const { ticketId, body } = JSON.parse(json);
            mock.messagesByTicket[ticketId].push({
              id: 'm-reply',
              senderRole: 'user',
              body,
              createdAt: '2026-11-25T11:05:00+08:00',
            });
            const tk = mock.tickets.find(t => t.id === ticketId);
            if (tk) tk.messageCount = mock.messagesByTicket[ticketId].length;
            setTimeout(() => {
              window.LedgerSupport?.onResult({
                action: 'reply',
                requestId: reqId,
                ok: true,
                ticket: tk,
                messages: mock.messagesByTicket[ticketId],
              });
            }, 10);
            return JSON.stringify({ ok: true });
          },
          closeSupportTicket: (reqId, ticketId) => {
            const tk = mock.tickets.find(t => t.id === ticketId);
            if (tk) tk.status = 'closed';
            setTimeout(() => {
              window.LedgerSupport?.onResult({
                action: 'close',
                requestId: reqId,
                ok: true,
                ticket: tk,
                messages: mock.messagesByTicket[ticketId],
              });
            }, 10);
          },
        };
      });

      await page.goto(pathToFileURL(path.resolve(__dirname, '../app/src/main/assets/web/index.html')).href);
      await page.evaluate(scale => {
        document.body.classList.add('native-app');
        if (scale > 1.0) window.LedgerUI?.event?.('fontScale', scale);
        go('settings');
      }, spec.fontScale);

      // Verify clean entry row label in #settings
      const entryLabel = await page.locator('#profile-feedback').textContent();
      assert.match(entryLabel, /帮助与反馈/);
      assert.equal(/77共创/.test(entryLabel), false, 'Settings entry label should be clean 帮助与反馈');

      // Open standalone #help-feedback module as guest (zero login wall!)
      await page.locator('#profile-feedback').click();
      await page.locator('#help-feedback.mobile-active').waitFor({ state: 'visible' });
      await page.waitForTimeout(40);

      const guestCheck = await page.evaluate(() => {
        const root = document.getElementById('help-feedback');
        const img = root.querySelector('.hf-hero-art img');
        const primaryBtn = document.getElementById('support-new-btn');
        return {
          sheetOpen: Boolean(document.getElementById('sheet')?.open),
          imgOk: Boolean(img && img.complete && img.naturalWidth > 0),
          btnWidthRatio: primaryBtn.getBoundingClientRect().width / window.innerWidth,
          overflow: document.documentElement.scrollWidth > window.innerWidth || root.scrollWidth > root.clientWidth + 1,
        };
      });
      assert.equal(guestCheck.sheetOpen, false, 'Guest tap must open full module, not login modal');
      assert.equal(guestCheck.imgOk, true, '3D soft-clay hero webp must load');
      assert(guestCheck.btnWidthRatio < 0.58, `Primary CTA must remain compact pill, got ratio ${guestCheck.btnWidthRatio}`);
      assert.equal(guestCheck.overflow, false, `Hub overflow at ${spec.width}px scale=${spec.fontScale}`);

      // Repair button & FAQ topic toggle
      await page.locator('#support-repair-capture-btn').click();
      await page.locator('[data-hf-topic="import"]').click();
      assert.equal(await page.locator('[data-hf-faq="import"]').getAttribute('aria-expanded'), 'true');

      // Guest local poll intent
      await page.locator('[data-poll-code="bank-sms-local-parse"]').click();
      assert.match(await page.locator('[data-poll-code="bank-sms-local-parse"]').textContent(), /已期待/);

      // Switch to logged-in VIP state
      await page.evaluate(() => {
        window.__hfMock.loggedIn = true;
        window.__hfMock.vipActive = true;
        window.LedgerSupport.onCloudState({ loggedIn: true, vipActive: true, unreadSupportCount: 1 });
        window.LedgerSupport.syncAndFetch();
      });
      await page.waitForSelector('#hf-tickets-card [data-support-ticket="tk-101"]');

      // Open Submit Feedback drawer & check layout
      await page.locator('#support-new-btn').click();
      await page.waitForSelector('#support-create-form');
      await page.waitForFunction(() => !document.getElementById('sheet')?.classList.contains('sheet-animating'));
      const sheetCheck = await page.evaluate(() => {
        const dlg = document.getElementById('sheet');
        const sw = document.getElementById('support-include-diag');
        const submit = document.getElementById('support-create-submit');
        return {
          dockedBottom: Math.abs(window.innerHeight - dlg.getBoundingClientRect().bottom) <= 2,
          swWidth: sw.getBoundingClientRect().width,
          submitWidthRatio: submit.getBoundingClientRect().width / window.innerWidth,
          overflow: document.documentElement.scrollWidth > window.innerWidth,
        };
      });
      assert.equal(sheetCheck.dockedBottom, true, 'Create feedback sheet must dock cleanly at bottom');
      assert(sheetCheck.swWidth < 40, `Diagnostics switch must be < 40px wide, got ${sheetCheck.swWidth}`);
      assert(sheetCheck.submitWidthRatio < 0.55, 'Submit pill must remain compact');
      assert.equal(sheetCheck.overflow, false, 'Create sheet must not overflow horizontally');

      // Select suggestion chip & submit new ticket -> transitions to #support-ticket-detail
      await page.locator('[data-support-cat="suggestion"]').click();
      await page.fill('#support-subject', '建议支持按账本定制月报主题色');
      await page.fill('#support-body', '双人账本与个人账本希望能用不同粉彩封面区分，非常喜欢现在的软陶设计！');
      await page.locator('#support-create-submit').click();
      await page.locator('#support-ticket-detail.mobile-active').waitFor({ state: 'visible' });
      await page.waitForTimeout(30);

      // Navigate back to #help-feedback, then open existing admin-replied ticket tk-101
      await page.locator('#support-detail-back').click();
      await page.locator('#help-feedback.mobile-active').waitFor({ state: 'visible' });
      await page.waitForSelector('[data-support-ticket="tk-101"]');
      await page.locator('[data-support-ticket="tk-101"]').click();
      await page.locator('#support-ticket-detail.mobile-active').waitFor({ state: 'visible' });
      await page.waitForSelector('#support-messages-box .support-msg.is-admin');

      const detailCheck = await page.evaluate(() => {
        const root = document.getElementById('support-ticket-detail');
        return {
          msgCount: root.querySelectorAll('.support-msg').length,
          overflow: document.documentElement.scrollWidth > window.innerWidth || root.scrollWidth > root.clientWidth + 1,
        };
      });
      assert.equal(detailCheck.msgCount, 2);
      assert.equal(detailCheck.overflow, false, `Detail page overflow at ${spec.width}px scale=${spec.fontScale}`);

      // Reply via IM dock & close ticket via top pill
      await page.fill('#support-reply-body', '已放行省电白名单，非常感谢客服耐心解答！');
      await page.locator('#support-reply-submit').click();
      await page.waitForFunction(() => document.querySelectorAll('#support-messages-box .support-msg').length === 3);

      await page.locator('#support-close-btn').click();
      await page.waitForSelector('#support-ticket-detail .support-closed-tip');

      // Verify LedgerUI.back() chain returns cleanly to #help-feedback then #settings.
      // backFromDetail() bails while a support request is submitting, so wait for the
      // observable submitting=false state before asserting navigation (no fixed sleep).
      await page.waitForFunction(() => window.LedgerSupport?._internalState?.().submitting === false);
      const b1 = await page.evaluate(() => window.LedgerUI.back());
      await page.locator('#help-feedback.mobile-active').waitFor({ state: 'visible' });
      const p1 = await page.evaluate(() => window.LedgerUI.getState().page);
      assert.equal(b1, true, 'back() from ticket detail should be handled');
      assert.equal(p1, 'help-feedback', `First back should land on help-feedback, got ${p1}`);

      const b2 = await page.evaluate(() => window.LedgerUI.back());
      await page.locator('#settings.mobile-active').waitFor({ state: 'visible' });
      const p2 = await page.evaluate(() => window.LedgerUI.getState().page);
      assert.equal(b2, true, 'back() from help-feedback hub should be handled');
      assert.equal(p2, 'settings', `Second back should land on settings, got ${p2}`);

      assert.deepEqual(errors, [], `Unexpected pageerror(s): ${errors.join('; ')}`);
      await context.close();
      console.log(`PASS help-feedback width=${spec.width} fontScale=${spec.fontScale}`);
    }
  } finally {
    await browser.close();
  }
})();
