'use strict';

// Synthetic browser verification for Theme-2 Memory Lane ("时光手账与票据拍立得画廊").
// Verifies entry points (#settings, #cashflow-calendar, #ledger-books), 4 filters, cursor pagination,
// detail flip + note edit, global privacy sync, 44px calendar echo show/hide, narrow 320px, and all 4 red lines.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || path.resolve(__dirname, '../tools/ui-checks/node_modules/playwright'));

const REPO_ROOT = path.resolve(__dirname, '..');
const WEB_ROOT = path.resolve(REPO_ROOT, 'app/src/main/assets/web');
const THEME2_ASSETS = path.resolve(WEB_ROOT, 'themes/theme-2/assets');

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

(async () => {
  const browser = await chromium.launch({ headless: true });
  const shotDir = process.env.MEMORY_LANE_SHOT_DIR || '';

  try {
    const context = await browser.newContext({
      viewport: { width: 393, height: 852 },
      deviceScaleFactor: 2,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // Mirror Android WebView's https://appassets.androidplatform.net/ virtual origin so CSP img-src 'self' allows local assets & synthetic images
    await page.route('https://appassets.androidplatform.net/**', async (route) => {
      const u = new URL(route.request().url());
      if (u.pathname.startsWith('/web/')) {
        const rel = decodeURIComponent(u.pathname.slice('/web/'.length)) || 'index.html';
        const target = path.resolve(WEB_ROOT, rel);
        if (!target.startsWith(WEB_ROOT) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
          await route.fulfill({ status: 404, body: '' });
          return;
        }
        const ext = path.extname(target).toLowerCase();
        await route.fulfill({
          status: 200,
          contentType: MIME_TYPES[ext] || 'application/octet-stream',
          body: fs.readFileSync(target),
        });
        return;
      }

      const url = u.toString();
      let filePath = path.join(THEME2_ASSETS, 'wish-camera-cover.webp');
      const contentType = 'image/webp';
      if (url.includes('/record-capture/102.jpg')) {
        filePath = path.join(THEME2_ASSETS, 'budget-coast.webp');
      } else if (url.includes('/record-capture/104.jpg')) {
        filePath = path.join(THEME2_ASSETS, 'budget-window.webp');
      } else if (url.includes('/record-capture/105.jpg')) {
        filePath = path.join(THEME2_ASSETS, 'first-use-lunch.webp');
      } else if (url.includes('/record-capture/101.jpg') && !url.includes('thumb=1')) {
        filePath = path.join(THEME2_ASSETS, 'record-check-receipt.webp');
      }
      await route.fulfill({ status: 200, contentType, body: fs.readFileSync(filePath) });
    });

    await page.addInitScript(() => {
      try { localStorage.setItem('ledger.firstUse.completed', '1'); } catch (_) {}
      const TRAVEL_UID = '11111111-1111-4111-8111-111111111111';
      const at = (y, m, d, h = 16, min = 42) => new Date(y, m - 1, d, h, min, 0, 0).getTime();

      const books = [
        { uid: 'DEFAULT', name: '日常生活', icon: 'daily', isDefault: true, expenseCents: 492200, recordCount: 4, allTimeExpenseCents: 492200, allTimeRecordCount: 4 },
        { uid: TRAVEL_UID, name: '京都秋游', icon: 'travel', isDefault: false, expenseCents: 128000, recordCount: 2, allTimeExpenseCents: 128000, allTimeRecordCount: 2, totalBudgetCents: 300000 },
      ];

      const items = [
        {
          id: 'rec:101', kind: 'WISH', recordId: 101, wishId: 7, occurredAt: at(2026, 11, 18, 16, 42), sortKey: 203,
          title: '人生第一台微单相机', category: '购物', direction: 'EXPENSE', amountCents: 485000,
          story: '存满 180 天心愿罐，终于把秋日晴空装进取景器', tags: ['心愿达成', '数码影像'],
          hasPhoto: true, hasScreenshot: true,
          thumbUrl: 'https://appassets.androidplatform.net/wish-photo/' + 'a'.repeat(64) + '.jpg',
          fullImageUrl: 'https://appassets.androidplatform.net/wish-photo/' + 'a'.repeat(64) + '.jpg?full=1',
          originalScreenshotUrl: 'https://appassets.androidplatform.net/record-capture/101.jpg',
          billIconId: 'photography', wishSavedDays: 180, isWishFulfilled: true, isHighlight: true,
          bookUid: null, bookName: '日常生活', monthZeroSpendDays: 21,
        },
        {
          id: 'rec:102', kind: 'BILL_PHOTO', recordId: 102, wishId: null, occurredAt: at(2026, 11, 10, 18, 20), sortKey: 205,
          title: '镰仓海街晚餐', category: '餐饮', direction: 'EXPENSE', amountCents: 32600,
          story: '靠窗听海浪声的日落定食', tags: ['看海'],
          hasPhoto: true, hasScreenshot: true,
          thumbUrl: 'https://appassets.androidplatform.net/record-capture/102.jpg?thumb=1',
          fullImageUrl: 'https://appassets.androidplatform.net/record-capture/102.jpg',
          originalScreenshotUrl: 'https://appassets.androidplatform.net/record-capture/102.jpg',
          billIconId: 'flight', wishSavedDays: null, isWishFulfilled: false, isHighlight: false,
          bookUid: TRAVEL_UID, bookName: '京都秋游', monthZeroSpendDays: 21,
        },
        {
          id: 'rec:103', kind: 'TAG_STAMP', recordId: 103, wishId: null, occurredAt: at(2026, 11, 6, 15, 10), sortKey: 207,
          title: '草莓拿铁下午茶', category: '餐饮', direction: 'EXPENSE', amountCents: 6800,
          story: '给自己点亮蜡烛的小确幸', tags: ['仪式感'],
          hasPhoto: false, hasScreenshot: false,
          thumbUrl: null, fullImageUrl: null, originalScreenshotUrl: null,
          billIconId: 'coffee', wishSavedDays: null, isWishFulfilled: false, isHighlight: false,
          bookUid: null, bookName: '日常生活', monthZeroSpendDays: 21,
        },
        {
          id: 'rec:104', kind: 'HIGHLIGHT', recordId: 104, wishId: null, occurredAt: at(2026, 10, 24, 14, 0), sortKey: 209,
          title: '海边白纱民宿', category: '居住', direction: 'EXPENSE', amountCents: 128000,
          story: '被海风和晨光叫醒的两天一夜', tags: ['旅行手账'],
          hasPhoto: true, hasScreenshot: true,
          thumbUrl: 'https://appassets.androidplatform.net/record-capture/104.jpg?thumb=1',
          fullImageUrl: 'https://appassets.androidplatform.net/record-capture/104.jpg',
          originalScreenshotUrl: 'https://appassets.androidplatform.net/record-capture/104.jpg',
          billIconId: 'hotel', wishSavedDays: null, isWishFulfilled: false, isHighlight: true,
          bookUid: TRAVEL_UID, bookName: '京都秋游', monthZeroSpendDays: 19,
        },
        {
          id: 'rec:105', kind: 'BILL_PHOTO', recordId: 105, wishId: null, occurredAt: at(2025, 11, 24, 19, 15), sortKey: 211,
          title: '京都拉面小路', category: '餐饮', direction: 'EXPENSE', amountCents: 7800,
          story: '热腾腾的夜宵拉面暖手又暖心', tags: ['那年今日'],
          hasPhoto: true, hasScreenshot: true,
          thumbUrl: 'https://appassets.androidplatform.net/record-capture/105.jpg?thumb=1',
          fullImageUrl: 'https://appassets.androidplatform.net/record-capture/105.jpg',
          originalScreenshotUrl: 'https://appassets.androidplatform.net/record-capture/105.jpg',
          billIconId: 'dining', wishSavedDays: null, isWishFulfilled: false, isHighlight: false,
          bookUid: null, bookName: '日常生活', monthZeroSpendDays: 18,
        },
        {
          id: 'rec:107', kind: 'TAG_STAMP', recordId: 107, wishId: null, occurredAt: at(2025, 10, 12, 11, 5), sortKey: 213,
          title: '旧书店黑胶唱片', category: '娱乐', direction: 'EXPENSE', amountCents: 14500,
          story: '淘到一张绝版爵士黑胶', tags: ['黑胶'],
          hasPhoto: false, hasScreenshot: false,
          thumbUrl: null, fullImageUrl: null, originalScreenshotUrl: null,
          billIconId: 'music', wishSavedDays: null, isWishFulfilled: false, isHighlight: false,
          bookUid: null, bookName: '日常生活', monthZeroSpendDays: 16,
        },
        {
          id: 'rec:108', kind: 'TAG_STAMP', recordId: 108, wishId: null, occurredAt: at(2025, 10, 3, 9, 20), sortKey: 215,
          title: '植物园手冲豆', category: '餐饮', direction: 'EXPENSE', amountCents: 5800,
          story: '清晨阳光落在窗边杯沿上', tags: ['日常'],
          hasPhoto: false, hasScreenshot: false,
          thumbUrl: null, fullImageUrl: null, originalScreenshotUrl: null,
          billIconId: 'coffee', wishSavedDays: null, isWishFulfilled: false, isHighlight: false,
          bookUid: null, bookName: '日常生活', monthZeroSpendDays: 16,
        },
      ];

      const rawRecords = [
        { id: 106, uid: 'uid-106', merchant: '地铁', category: '交通', direction: 'EXPENSE', amountCents: 400, occurredAt: at(2026, 11, 24, 9, 22), note: '', state: 'POSTED', source: 'MANUAL', billIconId: 'metro' },
        { id: 101, uid: 'uid-101', merchant: '人生第一台微单相机', category: '购物', direction: 'EXPENSE', amountCents: 485000, occurredAt: at(2026, 11, 18, 16, 42), note: '存满 180 天心愿罐 #心愿达成', state: 'POSTED', source: 'MANUAL', billIconId: 'photography' },
      ];

      const calCells = Array.from({ length: 30 }, (_, idx) => {
        const day = idx + 1;
        return {
          day,
          dayOfWeek: ((new Date(2026, 10, day).getDay() + 6) % 7) + 1,
          isToday: day === 24,
          isFuture: day > 24,
          isZeroSpendDay: day <= 24 && day !== 18 && day !== 23 && day !== 24,
          expenseCents: day === 18 ? 485000 : day === 23 ? 1800 : day === 24 ? 400 : 0,
          incomeCents: 0,
          recordCount: day === 18 || day === 23 || day === 24 ? 1 : 0,
          scheduledExpenseCents: day === 21 ? 6000 : 0,
          scheduledIncomeCents: 0,
          scheduledEvents: day === 21 ? [{ kind: 'PAYMENT_PLAN', title: '音乐会员', amountCents: 6000, direction: 'EXPENSE' }] : [],
        };
      });

      window.LedgerNative = {
        snapshot: () => JSON.stringify({
          ok: true,
          theme: 'theme-2',
          dataRevision: 'rev-1',
          activeBookUid: null,
          channels: { ocr: { enabled: false, permitted: false } },
          automatic: { applications: [] },
          books: books.slice(1),
          accounts: [],
          records: rawRecords,
          tasks: [],
          ledgerView: {
            activeBookUid: null,
            summary: {
              activeBookUid: null,
              plans: { book: 'ledger.db', month: '2026-11', totalBudgetCents: 800000 },
              totals: { expense: 487200, income: 0 },
              categories: [],
            },
          },
          summary: {
            activeBookUid: null,
            plans: { book: 'ledger.db', month: '2026-11', totalBudgetCents: 800000 },
            totals: { expense: 487200, income: 0 },
            categories: [],
          },
        }),
        ledgerBooks: () => JSON.stringify({
          ok: true,
          activeBookUid: null,
          maxCustomBooks: 20,
          vipActive: true,
          books,
        }),
        bookSummaryReport: (uid) => JSON.stringify({
          ok: true,
          book: books.find(b => b.uid === uid) || books[1],
          bookUid: uid,
          expenseCents: 128000,
          incomeCount: 0,
          expenseCount: 2,
          spanDays: 18,
          topCategories: [{ name: '居住', amountCents: 128000, sharePct: 100 }],
          recentRecords: [],
        }),
        calendarCashflowHeatmap: () => JSON.stringify({
          ok: true,
          month: '2026-11',
          mondayFirstOffset: 6,
          totalExpenseCents: 487200,
          totalIncomeCents: 0,
          zeroSpendDays: 21,
          elapsedDays: 24,
          peakDay: 18,
          peakExpenseCents: 485000,
          upcomingEventCount: 0,
          cells: calCells,
        }),
        trendDayPage: (_book, _ym, day, dir) => JSON.stringify({
          ok: true,
          records: dir === 'EXPENSE' && day === 24 ? [rawRecords[0]] : [],
          hasMore: false,
          nextCursor: null,
        }),
        recordDetails: (id) => {
          const rec = rawRecords.find(r => r.id === id) || rawRecords[1];
          return JSON.stringify({ ok: true, record: { ...rec, history: [] } });
        },
        memoryGallery: (raw) => {
          const req = JSON.parse(raw || '{}');
          const filter = req.filter || 'ALL';
          const scope = req.bookScope || 'ALL';
          const masked = Boolean(req.maskAmounts);
          const filtered = items.filter((it) => {
            if (scope === 'DEFAULT' && it.bookUid !== null) return false;
            if (scope !== 'ALL' && scope !== 'DEFAULT' && it.bookUid !== scope) return false;
            if (filter === 'PHOTO') return it.hasPhoto;
            if (filter === 'WISH') return it.isWishFulfilled;
            if (filter === 'HIGHLIGHT') return it.isHighlight;
            return true;
          }).map((it) => ({
            ...it,
            amountCents: masked ? null : it.amountCents,
            masked,
          }));
          // Force 2-page cursor pagination when ALL/ALL with cursor support
          const pageLimit = req.cursorOccurredAt ? 10 : Math.min(Number(req.limit || 20), 6);
          const startIdx = req.cursorOccurredAt
            ? filtered.findIndex(x => x.occurredAt < req.cursorOccurredAt || (x.occurredAt === req.cursorOccurredAt && x.sortKey < req.cursorSortKey))
            : 0;
          const slice = startIdx < 0 ? [] : filtered.slice(startIdx, startIdx + pageLimit);
          const hasMore = startIdx >= 0 && startIdx + pageLimit < filtered.length;
          const last = slice[slice.length - 1];
          return JSON.stringify({
            ok: true,
            items: slice,
            hasMore,
            nextCursor: hasMore && last ? { occurredAt: last.occurredAt, sortKey: last.sortKey } : null,
            books: books.map(b => ({ uid: b.uid, name: b.name, icon: b.icon, isDefault: b.isDefault })),
            masked,
          });
        },
        memoryEcho: (raw) => {
          const req = JSON.parse(raw || '{}');
          if (req.dateIso !== '2026-11-24') {
            return JSON.stringify({ ok: true, found: false });
          }
          const masked = Boolean(req.maskAmounts);
          const displayAmount = masked ? '¥****' : '¥78';
          return JSON.stringify({
            ok: true,
            found: true,
            periodKind: 'YEAR_AGO',
            relativeLabel: '去年的今天',
            displayAmount,
            copyText: `去年的今天在『京都拉面小路』记下 ${displayAmount}`,
            masked,
            recordId: 105,
            wishId: null,
            title: '京都拉面小路',
            category: '餐饮',
            direction: 'EXPENSE',
            billIconId: 'dining',
          });
        },
        updateMemoryNote: (raw) => {
          const req = JSON.parse(raw || '{}');
          const item = items.find(x => x.recordId === req.recordId);
          if (!item) return JSON.stringify({ ok: false, error: '账单已不存在' });
          item.story = String(req.story || '').trim();
          return JSON.stringify({ ok: true, recordId: item.recordId, story: item.story, tags: item.tags });
        },
        remember: () => {},
        setHomeChrome: () => {},
        cloudState: () => JSON.stringify({ loggedIn: false }),
        appearanceTheme: () => 'theme-2',
      };
    });

    await page.goto('https://appassets.androidplatform.net/web/index.html', { waitUntil: 'networkidle' });
    await page.evaluate(() => {
      if (typeof refresh === 'function') refresh();
    });

    // 1. Entry Point 1: Settings -> 时光手账
    await page.evaluate(() => go('settings', null, false));
    await page.locator('#profile-memory-lane').waitFor({ state: 'visible' });
    await page.locator('#profile-memory-lane').click();
    await page.locator('#memory-gallery.mobile-active').waitFor({ state: 'visible' });
    await page.waitForSelector('.ml-polaroid-card');

    // Wait for eager first-fold images in page 1 to load
    await page.waitForFunction(() => {
      const imgs = [...document.querySelectorAll('#memory-gallery img')].slice(0, 4);
      return imgs.length >= 4 && imgs.every(i => i.complete && i.naturalWidth > 0);
    });

    // Verify Aesthetic Red Lines on Screen 01
    const galleryMetrics = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('#memory-gallery .ml-polaroid-card')];
      const inCardButtons = document.querySelectorAll('#memory-gallery .ml-polaroid-card button').length;
      const pills = [...document.querySelectorAll('#memory-gallery .ml-filter-pill')].map(p => ({
        text: p.textContent.trim(),
        h: Math.round(p.getBoundingClientRect().height),
        fs: getComputedStyle(p).fontSize,
      }));
      const text = document.getElementById('memory-gallery-stream').innerText;
      return {
        cardCount: cards.length,
        inCardButtons,
        pills,
        hasTechGarbage: /POSTED|累计图片数|占用空间|OCR|订单号/.test(text),
        scrollWidth: document.getElementById('memory-gallery').scrollWidth,
        clientWidth: document.getElementById('memory-gallery').clientWidth,
      };
    });
    assert.equal(galleryMetrics.cardCount, 6);
    assert.equal(galleryMetrics.inCardButtons, 0, 'Polaroid cards must contain 0 buttons');
    assert.equal(galleryMetrics.hasTechGarbage, false, 'Gallery must not contain B-end stats or POSTED/OCR text');
    assert.ok(galleryMetrics.scrollWidth <= galleryMetrics.clientWidth, 'No horizontal overflow at 393px');
    galleryMetrics.pills.forEach(p => {
      assert.ok(p.h >= 28 && p.h <= 30, `Filter pill ${p.text} height ${p.h} outside 28..30`);
      assert.equal(p.fs, '12px');
    });

    if (shotDir) {
      await page.screenshot({ path: path.join(shotDir, 'phase2-gallery-live.png') });
    }

    // Test pagination (load page 2 via more button)
    await page.locator('#ml-load-more-btn').click();
    await page.waitForFunction(() => document.querySelectorAll('#memory-gallery .ml-polaroid-card').length === 7);

    // Test all 4 filters
    await page.locator('[data-ml-filter="WISH"]').click();
    assert.equal(await page.locator('#memory-gallery .ml-polaroid-card').count(), 1);
    await page.locator('[data-ml-filter="HIGHLIGHT"]').click();
    assert.equal(await page.locator('#memory-gallery .ml-polaroid-card').count(), 2);
    await page.locator('[data-ml-filter="PHOTO"]').click();
    assert.equal(await page.locator('#memory-gallery .ml-polaroid-card').count(), 4);
    await page.locator('[data-ml-filter="ALL"]').click();

    // 2. Detail Overlay + Flip + Edit Story Note
    await page.locator('#memory-gallery .ml-polaroid-card[data-memory-id="rec:101"]').click();
    await page.locator('#ml-detail-overlay').waitFor({ state: 'visible' });
    const detailCheck = await page.evaluate(() => {
      const ov = document.getElementById('ml-detail-overlay');
      const caps = [...ov.querySelectorAll('.ml-action-capsule')].map(c => Math.round(c.getBoundingClientRect().height));
      return {
        scrimFilter: getComputedStyle(ov).backdropFilter,
        capsuleHeights: caps,
      };
    });
    assert.ok(!detailCheck.scrimFilter || detailCheck.scrimFilter === 'none');
    assert.ok(detailCheck.capsuleHeights.every(h => h <= 40), `Action capsules exceeded 40px: ${detailCheck.capsuleHeights}`);

    if (shotDir) {
      await page.screenshot({ path: path.join(shotDir, 'phase2-detail-front-live.png') });
    }

    // Flip to original payment screenshot
    await page.locator('#ml-detail-overlay [data-ml-face="back"]').first().click();
    await page.waitForFunction(() => {
      const img = document.querySelector('#ml-detail-overlay .ml-back-shot-frame img');
      return img && img.complete && img.naturalWidth > 0;
    });
    if (shotDir) {
      await page.screenshot({ path: path.join(shotDir, 'phase2-detail-back-live.png') });
    }

    // Flip back & edit story note
    await page.locator('#ml-detail-overlay [data-ml-face="front"]').click();
    await page.locator('#ml-detail-edit-btn').click();
    await page.locator('#ml-story-input').fill('第一次背上微单去拍秋日银杏');
    await page.locator('#ml-story-save').click();
    await page.waitForFunction(() =>
      document.querySelector('#ml-detail-overlay .ml-story-quote')?.textContent.includes('秋日银杏')
    );
    await page.locator('#ml-detail-close').click();

    // 3. Global Privacy Sync
    await page.locator('#ml-privacy-toggle').click();
    await page.waitForFunction(() => {
      const amts = [...document.querySelectorAll('#memory-gallery .ml-polaroid-amount')];
      return amts.length > 0 && amts.every(a => a.textContent.trim() === '¥****');
    });

    // 4. Entry Point 2: Cashflow Calendar + 44px Echo Bar
    await page.evaluate(() => window.ThemeTwoCalendar.open('2026-11', null, 24));
    await page.locator('#cashflow-calendar.mobile-active').waitFor({ state: 'visible' });
    await page.locator('#cc-memory-echo').waitFor({ state: 'visible' });
    // Verify masked echo when privacy is active
    assert.ok((await page.locator('#cc-memory-echo').innerText()).includes('¥****'));

    // Disable privacy and verify unmasked 44px echo bar
    await page.evaluate(() => window.setAssetsHidden(false));
    await page.waitForFunction(() => document.getElementById('cc-memory-echo')?.innerText.includes('¥78'));
    const echoCheck = await page.evaluate(() => {
      const el = document.getElementById('cc-memory-echo');
      const txt = el.querySelector('.cc-echo-text');
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        height: Math.round(r.height),
        borderTop: cs.borderTopWidth,
        textScroll: txt.scrollWidth,
        textClient: txt.clientWidth,
      };
    });
    assert.equal(echoCheck.height, 44, `Echo bar height ${echoCheck.height} != 44`);
    assert.equal(echoCheck.borderTop, '0px', 'Echo bar must be frameless');
    assert.ok(echoCheck.textScroll <= echoCheck.textClient, 'Echo bar text must not truncate');

    await page.waitForFunction(() => document.getElementById('cc-day-bills')?.innerText.includes('地铁'));
    assert.equal(await page.locator('#cc-day-error').isVisible(), false, 'Calendar day card must render cleanly without errors');
    await page.evaluate(() => document.querySelector('.toast')?.classList.remove('show'));

    if (shotDir) {
      await page.screenshot({ path: path.join(shotDir, 'phase2-calendar-echo-live.png') });
    }

    // Select day 25 (no historical echo) -> zero height / hidden
    await page.locator('#cc-grid [data-cal-day="25"]').click();
    const hiddenHeight = await page.evaluate(() => document.getElementById('cc-memory-echo').getBoundingClientRect().height);
    assert.equal(hiddenHeight, 0, 'Echo bar must occupy 0px when no historical memory exists');

    // Select day 24 and click echo bar -> opens Memory Gallery focused on rec:105
    await page.locator('#cc-grid [data-cal-day="24"]').click();
    await page.locator('#cc-memory-echo').click();
    await page.locator('#ml-detail-overlay').waitFor({ state: 'visible' });
    assert.ok((await page.locator('#ml-detail-overlay h2').innerText()).includes('京都拉面小路'));
    await page.locator('#ml-detail-close').click();

    // 5. Entry Point 3: Travel Book Detail -> 手账画廊视图
    await page.evaluate(() => window.ThemeTwoLedgerBooks.open('settings', '11111111-1111-4111-8111-111111111111'));
    await page.locator('#lb-detail-memory-gallery').waitFor({ state: 'visible' });
    await page.locator('#lb-detail-memory-gallery').click();
    await page.waitForFunction(() => document.getElementById('memory-gallery-title')?.textContent.includes('京都秋游'));
    assert.equal(await page.locator('#memory-gallery .ml-polaroid-card').count(), 2);

    // 6. Narrow 320px overflow check & Android 11 WebView no-flex-gap fallback spacing
    await page.setViewportSize({ width: 320, height: 852 });
    const narrowOverflow = await page.evaluate(() => ({
      sw: document.getElementById('memory-gallery').scrollWidth,
      cw: document.getElementById('memory-gallery').clientWidth,
    }));
    assert.ok(narrowOverflow.sw <= narrowOverflow.cw, `320px overflow: ${narrowOverflow.sw} > ${narrowOverflow.cw}`);

    await page.setViewportSize({ width: 393, height: 852 });
    await page.evaluate(() => {
      document.body.classList.add('no-flex-gap');
      document.querySelectorAll('#memory-gallery .ml-filter-bar, #ml-detail-overlay .ml-detail-actions').forEach(el => {
        el.style.gap = '0px';
      });
    });
    const noGapPillDelta = await page.evaluate(() => {
      const pills = [...document.querySelectorAll('#memory-gallery .ml-filter-pill')];
      if (pills.length < 2) return 0;
      return pills[1].getBoundingClientRect().left - pills[0].getBoundingClientRect().right;
    });
    assert.ok(noGapPillDelta >= 6, `no-flex-gap filter pill spacing ${noGapPillDelta}px < 6px`);

    assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join('; ')}`);
    console.log('CHECK_MEMORY_LANE_PASS');
  } finally {
    await browser.close();
  }
})();
