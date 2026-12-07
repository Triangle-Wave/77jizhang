'use strict';
// Synthetic browser data: Theme-2 month-end statement reconciler (password unlock, 3-column diff, binding, category override, narrow-screen layout).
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

function buildSyntheticDiff(bound = false) {
  const tBase = new Date(2026, 10, 18, 9, 30, 0).getTime();
  const aligned = [
    {
      uid: 'al-1',
      direction: 'EXPENSE',
      merchant: '瑞幸咖啡',
      amountCents: 2850,
      occurredAt: tBase,
      officialTxId: '4200001001',
      localRecordId: 101,
      localMerchant: '我的咖啡',
      localCategory: '餐饮',
      localBookName: '日常账本',
      localOccurredAt: tBase,
      localSourceLabel: '自动记账',
      matchReason: '单号精确对齐',
    },
    {
      uid: 'al-2',
      direction: 'EXPENSE',
      merchant: '合成早餐店',
      amountCents: 1200,
      occurredAt: tBase + 3600000,
      officialTxId: '4200001002',
      localRecordId: 102,
      localMerchant: '早餐铺',
      localCategory: '餐饮',
      localBookName: '日常账本',
      localOccurredAt: tBase + 180000,
      localSourceLabel: '摇一摇',
      matchReason: '时间金额对齐',
    },
  ];
  const missing = [
    {
      itemUid: 'miss-1',
      direction: 'EXPENSE',
      merchant: '滴滴快车',
      product: '快车订单',
      note: '机场接送',
      originalCents: 4500,
      refundedCents: 0,
      netCents: 4500,
      occurredAt: tBase + 7200000,
      txId: '4200002001',
      suggestedCategory: '交通',
      subCategory: '网约车',
      canRememberMerchant: true,
      ruleTargetBookUid: '11111111-1111-4111-8111-111111111111',
      ruleTargetBookName: '差旅账本',
      autoTag: '出差',
      autoReimburse: true,
      defaultChecked: true,
      suspectedLocal: null,
    },
  ];
  if (bound) {
    aligned.push({
      uid: 'miss-2',
      direction: 'EXPENSE',
      merchant: '合成地铁',
      amountCents: 1500,
      occurredAt: tBase + 10800000,
      officialTxId: '4200002002',
      localRecordId: 103,
      localMerchant: '今天坐地铁',
      localCategory: '交通',
      localBookName: '日常账本',
      localOccurredAt: tBase + 18000000,
      localSourceLabel: '手动记账',
      matchReason: '单号精确对齐',
    });
  } else {
    missing.push({
      itemUid: 'miss-2',
      direction: 'EXPENSE',
      merchant: '合成地铁',
      product: '地铁乘车',
      note: '',
      originalCents: 1500,
      refundedCents: 0,
      netCents: 1500,
      occurredAt: tBase + 10800000,
      txId: '4200002002',
      suggestedCategory: '交通',
      ruleTargetBookUid: null,
      ruleTargetBookName: null,
      autoTag: '',
      autoReimburse: false,
      defaultChecked: false,
      suspectedLocal: {
        localRecordId: 103,
        localMerchant: '今天坐地铁',
        localCategory: '交通',
        localNote: '手记通勤',
        localAmountCents: 1500,
        localOccurredAt: tBase + 18000000,
        localBookName: '日常账本',
        localSourceLabel: '手动记账',
        isReviewDraft: false,
        canBindTxId: true,
        deltaMinutes: 120,
      },
    });
  }
  return {
    ok: true,
    stage: 'diff',
    token: 'tok-sync-1',
    fileName: '微信支付账单(20261101-20261130).zip',
    provider: 'wechat',
    format: '微信支付官方账单',
    totalRows: 18,
    skippedNeutral: 3,
    skippedUnrecordedFullRefunds: 1,
    errorCount: 0,
    minOccurredAt: tBase,
    maxOccurredAt: tBase + 86400000 * 10,
    defaultBookUid: '',
    books: [
      { uid: '', name: '日常账本', icon: 'daily' },
      { uid: '11111111-1111-4111-8111-111111111111', name: '差旅账本', icon: 'travel' },
    ],
    expenseCategories: ['餐饮', '交通', '购物', '娱乐', '居住', '医疗', '教育', '服饰', '日用', '通讯', '人情', '其他'],
    incomeCategories: ['工资', '奖金', '礼物', '退款', '其他收入'],
    subcategories: {
      '餐饮': ['咖啡饮品', '正餐外食', '外卖简餐'],
      '交通': ['网约车', '地铁公交', '高铁机票'],
    },
    alignedTotal: aligned.length,
    alignedOverflow: 0,
    aligned,
    missing,
    refunds: [
      {
        localRecordId: 201,
        provider: 'wechat',
        merchant: '合成商城',
        localCategory: '服饰',
        localNote: '#双十一',
        localBookName: '日常账本',
        localOccurredAt: tBase + 3600000,
        hasScreenshot: true,
        originalCents: 10000,
        previousRefundedCents: 0,
        newRefundedCents: 3000,
        newNetCents: 7000,
        isFullRefund: false,
        isCrossPeriod: false,
        refundOccurredAt: tBase + 7200000,
        officialTxId: '4200003001',
        evidenceSummary: '官方账单部分退款',
        defaultChecked: true,
      },
      {
        localRecordId: 202,
        provider: 'wechat',
        merchant: '跨月退货店',
        localCategory: '购物',
        localNote: '上月网购',
        localBookName: '日常账本',
        localOccurredAt: tBase - 86400000 * 15,
        hasScreenshot: false,
        originalCents: 5000,
        previousRefundedCents: 0,
        newRefundedCents: 5000,
        newNetCents: 0,
        isFullRefund: true,
        isCrossPeriod: true,
        refundOccurredAt: tBase + 9000000,
        officialTxId: '4200003002',
        evidenceSummary: '全额退款冲销',
        defaultChecked: true,
      },
    ],
  };
}

(async () => {
  const webRoot = path.resolve(__dirname, '../app/src/main/assets/web');
  const { server, baseUrl } = await startWebServer(webRoot);
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
  const shotDir = process.env.RECONCILE_SCREENSHOT_DIR || '';
  if (shotDir) fs.mkdirSync(shotDir, { recursive: true });

  try {
    for (const width of [320, 390, 430]) {
      const page = await browser.newPage({ viewport: { width, height: 852 }, reducedMotion: 'reduce' });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.route('https://**', r => r.abort());

      const diffInitial = buildSyntheticDiff(false);
      const diffAfterBind = buildSyntheticDiff(true);

      await page.addInitScript(({ diffInitial, diffAfterBind }) => {
        localStorage.setItem('ledger.firstUse.completed', '1');
        window.__reconcileLog = { unlockCalls: [], bindCalls: [], applyCalls: [], cancelCalls: [], importOpened: 0 };
        const now = Date.now();
        window.LedgerNative = {
          appearanceTheme() { return 'theme-2'; },
          snapshotView() {
            return JSON.stringify({
              ok: true,
              records: [{ id: 1, merchant: '测试咖啡', category: '餐饮', note: '', direction: 'EXPENSE', source: 'MANUAL', state: 'POSTED', amountCents: 2800, occurredAt: now }],
              channels: { ocr: { enabled: false } },
              accounts: [],
              automatic: { applications: [] },
              customCategories: { expense: [], income: [] },
              books: [{ uid: '11111111-1111-4111-8111-111111111111', name: '差旅账本', icon: 'travel' }],
            });
          },
          cloudState() { return JSON.stringify({ loggedIn: false }); },
          autoBackupStatus() { return JSON.stringify({ ok: true, enabled: false, overdueReminder: false }); },
          opsAutoBackupStatus() { return JSON.stringify({ ok: true, enabled: true, hasFolder: true, frequency: 'WEEKLY', folderName: '手机本地备份目录' }); },
          remember() {},
          setHomeChrome() {},
          importBills() { window.__reconcileLog.importOpened++; },
          unlockStatementArchive(token, pwd) {
            window.__reconcileLog.unlockCalls.push({ token, pwd });
            setTimeout(() => {
              if (pwd !== '123456') {
                window.LedgerUI.event('statementReconcile', {
                  ok: true,
                  stage: 'password',
                  token,
                  fileName: '微信支付账单(20261101-20261130).zip',
                  entryHint: '微信支付账单(20261101-20261130).xlsx',
                  error: '解压密码不正确，请核对微信/支付宝导出的解压码',
                });
              } else {
                window.LedgerUI.event('statementReconcile', diffInitial);
              }
            }, 0);
          },
          bindStatementTransactionId(token, itemUid) {
            window.__reconcileLog.bindCalls.push({ token, itemUid });
            return JSON.stringify(diffAfterBind);
          },
          applyStatementReconciliation(token, payloadJson) {
            const parsed = JSON.parse(payloadJson);
            window.__reconcileLog.applyCalls.push({ token, parsed });
            setTimeout(() => {
              window.LedgerUI.event('statementReconcile', {
                ok: true,
                stage: 'done',
                insertedCount: parsed.selectedMissingUids.length,
                refundedCount: parsed.selectedRefundIds.length,
                skippedDuplicateCount: 0,
                skippedRefundCount: 0,
                message: `对账完成：补齐 ${parsed.selectedMissingUids.length} 笔，更新退款 ${parsed.selectedRefundIds.length} 笔`,
              });
            }, 0);
          },
          cancelStatementReconciliation(token) {
            window.__reconcileLog.cancelCalls.push(token);
            return JSON.stringify({ ok: true });
          },
        };
      }, { diffInitial, diffAfterBind });

      await page.goto(`${baseUrl}/index.html`);
      await page.evaluate(() => document.fonts.ready);

      // 1. Open backup-center and verify top guide card & import-bills entry
      await page.evaluate(() => showDataTools());
      await page.waitForSelector('#open-statement-reconciler');
      assert.equal(await page.locator('#open-statement-reconciler').isVisible(), true);
      const heroCtaColor = await page.locator('#open-statement-reconciler').evaluate(el => getComputedStyle(el).color);
      assert.equal(heroCtaColor, 'rgb(255, 255, 255)', `Expected white CTA text, got ${heroCtaColor}`);
      assert.equal(await page.locator('#import-bills').isVisible(), true);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `backup-center overflow at ${width}`);
      await page.locator('#open-statement-reconciler').click();
      assert.equal(await page.evaluate(() => window.__reconcileLog.importOpened), 1);

      if (shotDir && width === 390) {
        await page.evaluate(() => { window.scrollTo(0, 0); const sc = document.getElementById('backup-center'); if (sc) sc.scrollTop = 0; });
        await page.screenshot({ path: path.join(shotDir, 'reconcile-backup-entry.png') });
      }

      // 2. Password unlock view (6-digit PIN + wrong password + arbitrary mode switch + success)
      await page.evaluate(() => {
        window.LedgerUI.event('statementReconcile', {
          ok: true,
          stage: 'password',
          token: 'tok-sync-1',
          fileName: '微信支付账单(20261101-20261130).zip',
          entryHint: '微信支付账单(20261101-20261130).xlsx',
          error: null,
        });
      });
      await page.waitForSelector('#reconcile-password-input');
      assert.equal(await page.locator('.reconcile-pin-dot').count(), 6);
      await page.locator('#reconcile-password-input').fill('000000');
      assert.equal(await page.locator('.reconcile-pin-dot.is-filled').count(), 6);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `password overflow at ${width}`);

      if (shotDir && width === 390) {
        await page.evaluate(() => { window.scrollTo(0, 0); const sc = document.getElementById('backup-center'); if (sc) sc.scrollTop = 0; });
        await page.screenshot({ path: path.join(shotDir, 'reconcile-password.png') });
      }

      await page.locator('#reconcile-pwd-submit').click();
      await page.waitForSelector('.reconcile-error-box');
      assert.match(await page.locator('.reconcile-error-box').textContent(), /解压密码不正确/);

      // Toggle mode to arbitrary password and back
      await page.locator('#reconcile-toggle-pwd-mode').click();
      assert.equal(await page.locator('.reconcile-pin-dot').count(), 0);
      await page.locator('#reconcile-toggle-pwd-mode').click();
      assert.equal(await page.locator('.reconcile-pin-dot').count(), 6);

      // Submit valid 6-digit password -> Diff workbench
      await page.locator('#reconcile-password-input').fill('123456');
      await page.locator('#reconcile-pwd-submit').click();
      await page.waitForSelector('[data-reconcile-tab="missing"]');

      // 3. Verify Missing Tab defaults (pure checked, yellow suspected unchecked)
      assert.equal(await page.locator('[data-toggle-missing="miss-1"]').getAttribute('aria-checked'), 'true');
      assert.equal(await page.locator('[data-toggle-missing="miss-2"]').getAttribute('aria-checked'), 'false');
      assert.match(await page.locator('[data-missing-uid="miss-2"]').textContent(), /疑似同日手工账/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `diff missing overflow at ${width}`);

      if (shotDir && width === 390) {
        const topSticky = await page.evaluate(() => {
          window.scrollTo(0, 0);
          const sc = document.getElementById('backup-center');
          if (sc) sc.scrollTop = 0;
          const a = document.querySelector('.reconcile-actions');
          return {
            scrollable: sc ? sc.scrollHeight > sc.clientHeight : false,
            actionsBottom: a ? a.getBoundingClientRect().bottom : 0,
            vh: window.innerHeight,
          };
        });
        assert(topSticky.actionsBottom >= topSticky.vh - 28, `Expected floating island anchored near viewport bottom (${topSticky.vh}), got ${topSticky.actionsBottom}`);
        await page.screenshot({ path: path.join(shotDir, 'reconcile-diff-missing.png') });
        const bottomCheck = await page.evaluate(() => {
          const sc = document.getElementById('backup-center');
          if (sc) sc.scrollTop = sc.scrollHeight;
          const bindBtn = document.querySelector('[data-bind-tx="miss-2"]');
          const actions = document.querySelector('.reconcile-actions');
          return {
            bindBottom: bindBtn ? bindBtn.getBoundingClientRect().bottom : 0,
            actionsTop: actions ? actions.getBoundingClientRect().top : 0,
          };
        });
        assert(bottomCheck.bindBottom <= bottomCheck.actionsTop + 0.5, `Expected bind button (${bottomCheck.bindBottom}) above sticky actions (${bottomCheck.actionsTop})`);
        await page.screenshot({ path: path.join(shotDir, 'reconcile-diff-missing-bottom.png') });
        await page.evaluate(() => { window.scrollTo(0, 0); const sc = document.getElementById('backup-center'); if (sc) sc.scrollTop = 0; });
      }

      // Check touch targets >= 43.5px on Diff tab
      const minControlH = await page.evaluate(() => {
        const els = [...document.querySelectorAll('#backup-page-body button, #backup-page-body summary')];
        return Math.min(...els.filter(e => e.offsetParent !== null).map(e => e.getBoundingClientRect().height));
      });
      assert(minControlH >= 43.5, `Expected touch target >= 44px, got ${minControlH}`);

      // 4. Category override flow (must clear stale subcategory across categories)
      await page.locator('[data-edit-cat="miss-1"]').click();
      await page.waitForSelector('[data-pick-cat="餐饮"]');
      if (shotDir && width === 390) {
        await page.screenshot({ path: path.join(shotDir, 'reconcile-cat-sheet.png') });
      }
      await page.locator('[data-pick-cat="餐饮"]').click();
      await page.waitForSelector('[data-edit-cat="miss-1"]');
      assert.equal((await page.locator('[data-edit-cat="miss-1"]').textContent()).trim(), '餐饮 ▾');
      await page.locator('[data-edit-cat="miss-1"]').click();
      await page.locator('[data-pick-subcat="咖啡饮品"]').click();
      assert.equal((await page.locator('[data-edit-cat="miss-1"]').textContent()).trim(), '餐饮·咖啡饮品 ▾');
      await page.locator('[data-edit-cat="miss-1"]').click();
      await page.locator('[data-pick-cat="购物"]').click();
      assert.equal((await page.locator('[data-edit-cat="miss-1"]').textContent()).trim(), '购物 ▾');
      await page.locator('[data-edit-cat="miss-1"]').click();
      await page.locator('[data-pick-cat="餐饮"]').click();
      assert.equal((await page.locator('[data-edit-cat="miss-1"]').textContent()).trim(), '餐饮 ▾');

      // 4b. IME composition search keeps input DOM node intact & pause/resume back navigation works
      const imeCheck = await page.evaluate(() => {
        const inputBefore = document.getElementById('reconcile-search-input');
        inputBefore.dispatchEvent(new CompositionEvent('compositionstart', { data: 'd' }));
        inputBefore.value = 'di';
        inputBefore.dispatchEvent(new InputEvent('input', { isComposing: true, data: 'di' }));
        const midNodeSame = document.getElementById('reconcile-search-input') === inputBefore;
        inputBefore.value = '滴滴';
        inputBefore.dispatchEvent(new CompositionEvent('compositionend', { data: '滴滴' }));
        const afterNodeSame = document.getElementById('reconcile-search-input') === inputBefore;
        const countDuringFilter = document.querySelectorAll('[data-missing-uid]').length;
        inputBefore.value = '';
        inputBefore.dispatchEvent(new InputEvent('input', { isComposing: false }));
        return { midNodeSame, afterNodeSame, countDuringFilter };
      });
      assert.equal(imeCheck.midNodeSame, true);
      assert.equal(imeCheck.afterNodeSame, true);
      assert.equal(imeCheck.countDuringFilter, 1);

      await page.evaluate(() => window.LedgerUI.back());
      await page.waitForSelector('#resume-statement-reconciler');
      assert.match(await page.locator('#resume-statement-reconciler').textContent(), /继续/);
      await page.locator('#resume-statement-reconciler').click();
      await page.waitForSelector('[data-reconcile-tab="missing"]');

      // 5. Bind official txId on suspected manual item -> moves to aligned
      await page.locator('[data-bind-tx="miss-2"]').click();
      await page.waitForFunction(() => document.querySelectorAll('[data-missing-uid]').length === 1);
      assert.match(await page.locator('[data-reconcile-tab="aligned"]').textContent(), /3 笔/);

      // 6. Refunds & Aligned tabs + fontScale 1.5 overflow checks
      await page.locator('[data-reconcile-tab="refunds"]').click();
      await page.waitForSelector('[data-refund-id="201"]');
      assert.equal(await page.locator('[data-toggle-refund="201"]').getAttribute('aria-checked'), 'true');
      assert.equal(await page.locator('[data-toggle-refund="202"]').getAttribute('aria-checked'), 'true');
      assert.match(await page.locator('[data-refund-id="202"]').textContent(), /全额退款冲销/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `refunds overflow at ${width}`);

      if (shotDir && width === 390) {
        const refundSticky = await page.evaluate(() => {
          document.querySelector('.toast')?.classList.remove('show');
          window.scrollTo(0, 0);
          const sc = document.getElementById('backup-center');
          if (sc) sc.scrollTop = 0;
          const a = document.querySelector('.reconcile-actions');
          return {
            scrollable: sc ? sc.scrollHeight > sc.clientHeight : false,
            actionsBottom: a ? a.getBoundingClientRect().bottom : 0,
            vh: window.innerHeight,
          };
        });
        assert(refundSticky.actionsBottom >= refundSticky.vh - 28, `Expected refunds floating island anchored near viewport bottom (${refundSticky.vh}), got ${refundSticky.actionsBottom}`);
        await page.screenshot({ path: path.join(shotDir, 'reconcile-diff-refunds.png') });
      }

      await page.locator('[data-reconcile-tab="aligned"]').click();
      await page.waitForSelector('.reconcile-stream-row.is-aligned');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `aligned overflow at ${width}`);

      await page.evaluate(() => window.LedgerUI.event('fontScale', 1.5));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `large-text overflow at ${width}`);

      // 7. Submit reconciliation -> Done view
      await page.evaluate(() => window.LedgerUI.event('fontScale', 1.0));
      await page.locator('#reconcile-apply-btn').click();
      await page.waitForSelector('#reconcile-done-ledger');
      if (shotDir && width === 390) {
        await page.evaluate(() => { window.scrollTo(0, 0); const sc = document.getElementById('backup-center'); if (sc) sc.scrollTop = 0; });
        await page.screenshot({ path: path.join(shotDir, 'reconcile-done-receipt.png') });
      }
      const applyRecord = await page.evaluate(() => window.__reconcileLog.applyCalls[0]);
      assert.deepEqual(applyRecord.parsed.selectedMissingUids, ['miss-1']);
      assert.deepEqual(applyRecord.parsed.categoryOverrides, { 'miss-1': '餐饮' });
      assert.deepEqual(applyRecord.parsed.subCategoryOverrides, { 'miss-1': '' });
      assert.deepEqual(applyRecord.parsed.selectedRefundIds, [201, 202]);

      await page.locator('#reconcile-done-back').click();
      await page.waitForSelector('#resume-statement-reconciler');
      assert.match(await page.locator('#resume-statement-reconciler').textContent(), /最近对账/);

      // 7b. Verify Visual Sample Spreadsheet Column Mapper (Screen 05)
      await page.evaluate(() => {
        window.LedgerUI.event('statementReconcile', {
          ok: true,
          stage: 'column_map',
          token: 'tok-map-1',
          fileName: '招行信用卡流水_202611.xlsx',
          headerRowIndex: 1,
          totalRows: 126,
          headers: ['交易日', '交易摘要', '人民币金额'],
          sampleRows: [
            ['2026-11-24', '星巴克咖啡', '-36.00'],
            ['2026-11-22', '山姆会员商店', '-428.50'],
            ['2026-11-19', '掌上生活还款', '+3200.00'],
          ],
          suggested: {
            headerRowIndex: 1,
            timeCol: 0,
            amountCol: 2,
            directionMode: 'SIGNED_AMOUNT',
            directionCol: -1,
            categoryCol: -1,
            subCategoryCol: -1,
            merchantCol: 1,
            noteCol: -1,
            tagCol: -1,
          },
          defaultBookUid: '',
          books: [
            { uid: '', name: '日常账本', icon: 'daily' },
            { uid: '11111111-1111-4111-8111-111111111111', name: '差旅账本', icon: 'travel' },
          ],
          error: null,
        });
      });
      await page.waitForSelector('.reconcile-mini-table');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `column-map overflow at ${width}`);
      if (shotDir && width === 390) {
        await page.evaluate(() => { window.scrollTo(0, 0); const sc = document.getElementById('backup-center'); if (sc) sc.scrollTop = 0; });
        await page.screenshot({ path: path.join(shotDir, 'reconcile-column-map.png') });
      }

      // 8. Verify malformed-row warning prevents false "no missing bills" banner
      await page.evaluate(() => {
        window.LedgerUI.event('statementReconcile', {
          ok: true,
          stage: 'diff',
          token: 'tok-err-1',
          fileName: 'bad.xlsx',
          provider: 'wechat',
          format: '微信支付官方账单',
          totalRows: 10,
          skippedNeutral: 2,
          skippedUnrecordedFullRefunds: 0,
          errorCount: 8,
          errorSamples: ['第 19 行：交易时间格式无效'],
          minOccurredAt: null,
          maxOccurredAt: null,
          defaultBookUid: '',
          books: [{ uid: '', name: '日常账本', icon: 'daily' }],
          expenseCategories: ['餐饮'],
          incomeCategories: ['其他收入'],
          alignedTotal: 0,
          alignedOverflow: 0,
          aligned: [],
          missing: [],
          refunds: [],
        });
      });
      await page.waitForSelector('.reconcile-error-box');
      assert.match(await page.locator('.reconcile-error-box').textContent(), /有 8 行账单因格式异常跳过/);
      assert.equal(await page.locator('.reconcile-banner-mint').count(), 0);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `error-diff overflow at ${width}`);

      assert.deepEqual(errors, []);
      console.log(`PASS ${width}: backup-entry, encrypted-zip-pin, error-retry, diff-3tabs, category-edit, tx-bind, refunds, fontScale1.5, submit`);
      await page.close();
    }

    // Classic theme regression: styled sheet + asset fallback + clean session cancel on dismiss
    const classicPage = await browser.newPage({ viewport: { width: 390, height: 852 }, reducedMotion: 'reduce' });
    const classicErrors = [];
    const failedAssets = [];
    classicPage.on('pageerror', e => classicErrors.push(e.message));
    classicPage.on('response', r => { if (r.status() >= 400) failedAssets.push(r.url()); });
    await classicPage.route('https://**', r => r.abort());
    await classicPage.addInitScript(() => {
      localStorage.setItem('ledger.firstUse.completed', '1');
      window.__classicCancelled = [];
      window.LedgerNative = {
        appearanceTheme() { return 'classic'; },
        snapshotView() {
          return JSON.stringify({
            ok: true,
            records: [],
            channels: { ocr: { enabled: false } },
            accounts: [],
            automatic: { applications: [] },
            customCategories: { expense: [], income: [] },
            books: [{ uid: '11111111-1111-4111-8111-111111111111', name: '差旅账本', icon: 'travel' }],
          });
        },
        cloudState() { return JSON.stringify({ loggedIn: false }); },
        autoBackupStatus() { return JSON.stringify({ ok: true, enabled: false }); },
        remember() {},
        cancelStatementReconciliation(t) { window.__classicCancelled.push(t); return '{"ok":true}'; },
      };
    });
    await classicPage.goto(`${baseUrl}/index.html`);
    await classicPage.evaluate((diffPayload) => {
      window.LedgerUI.event('statementReconcile', diffPayload);
    }, buildSyntheticDiff(false));
    await classicPage.waitForSelector('#sheet[open] .reconcile-funnel-card');
    const classicState = await classicPage.evaluate(() => {
      const svg = document.querySelector('#sheet .reconcile-brand-svg');
      const r = svg.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height), overflow: document.getElementById('sheet-content').scrollWidth > document.getElementById('sheet-content').clientWidth + 1 };
    });
    assert(classicState.w <= 24 && classicState.h <= 24, `Expected compact SVG in classic theme, got ${classicState.w}x${classicState.h}`);
    assert.equal(classicState.overflow, false);
    await classicPage.evaluate(() => window.LedgerUI.back());
    assert.deepEqual(await classicPage.evaluate(() => window.__classicCancelled), ['tok-sync-1']);
    assert.deepEqual(classicErrors, []);
    assert.deepEqual(failedAssets, []);
    console.log('PASS classic-theme: styled-sheet, zero-404-assets, back-cancels-session');
    await classicPage.close();
  } finally {
    await browser.close();
    server.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
