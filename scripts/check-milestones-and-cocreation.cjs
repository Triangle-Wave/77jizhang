'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const MOCK_ITEMS_24 = [
  // Chapter 1: companionship (6)
  {
    code: 'FIRST_RECORD', order: 1, tier: 1, title: '初见77',
    groupKey: 'companionship', groupTitle: '记账初体验与长情', tone: 'peach',
    conditionText: '记下第 1 笔有效账单', gentleMessage: '从第一笔开始，看见生活的真实纹理。',
    actionTarget: 'manual', actionLabel: '记一笔账',
    unlocked: true, unlockedAt: 1763500000000,
    snapshotSummary: '记下第 1 笔真实日常账单', safeSummary: '记下第 1 笔真实日常账单',
    progressText: '已点亮', progressPct: 100,
  },
  {
    code: 'HUNDRED_BILLS', order: 2, tier: 1, title: '百笔成诗',
    groupKey: 'companionship', groupTitle: '记账初体验与长情', tone: 'butter',
    conditionText: '累计有效账单达 100 笔', gentleMessage: '点滴不曾被遗忘，每一笔都算作认真生活的回响。',
    actionTarget: 'manual', actionLabel: '继续记录',
    unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
    progressText: '已记 36 / 100 笔', progressPct: 36,
  },
  {
    code: 'SIX_MONTHS', order: 3, tier: 1, title: '岁月账房',
    groupKey: 'companionship', groupTitle: '记账初体验与长情', tone: 'lavender',
    conditionText: '累计在 6 个不同自然月留有账单', gentleMessage: '不追连签不断档，跨过春夏秋冬依然记得回来照看账本。',
    actionTarget: 'ledger', actionLabel: '回看账单',
    unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
    progressText: '已记录 3 / 6 个自然月', progressPct: 50,
  },
  {
    code: 'MEMORY_KEEPER', order: 4, tier: 1, title: '拾光手札',
    groupKey: 'companionship', groupTitle: '记账初体验与长情', tone: 'sky',
    conditionText: '累计为 15 笔有效账单留下备注或票据图', gentleMessage: '数字记下开销，那一行小字与照片留住了当时的温度。',
    actionTarget: 'memory-gallery', actionLabel: '看手账',
    unlocked: true, unlockedAt: 1763550000000,
    snapshotSummary: '珍藏 16 笔有故事的生活手记', safeSummary: '珍藏 16 笔有故事的生活手记',
    progressText: '已点亮', progressPct: 100,
  },
  {
    code: 'THOUSAND_BILLS', order: 5, tier: 2, title: '千笔长卷',
    groupKey: 'companionship', groupTitle: '记账初体验与长情', tone: 'peach',
    conditionText: '累计有效账单达 1,000 笔', gentleMessage: '千笔烟火成卷，日子在从容记录里愈发清晰。',
    actionTarget: 'manual', actionLabel: '继续记录',
    unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
    progressText: '已记 36 / 1000 笔', progressPct: 4,
  },
  {
    code: 'TWELVE_MONTHS', order: 6, tier: 2, title: '四季周全',
    groupKey: 'companionship', groupTitle: '记账初体验与长情', tone: 'mint',
    conditionText: '累计在 12 个不同自然月留有账单', gentleMessage: '走过完整四季冷暖，账本早已成为懂你的老朋友。',
    actionTarget: 'ledger', actionLabel: '回看账单',
    unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
    progressText: '已记录 3 / 12 个自然月', progressPct: 25,
  },

  // Chapter 2: discipline (6)
  {
    code: 'COOLING_SAVER', order: 7, tier: 1, title: '人间清醒',
    groupKey: 'discipline', groupTitle: '理性克制与自律', tone: 'mint',
    conditionText: '冷静期主动“拔草放弃”累计省满 ¥500', gentleMessage: '给欲望留一段散步的时间，把钱留给真正心动的事。',
    actionTarget: 'cooling-pool', actionLabel: '前往冷静期',
    unlocked: true, unlockedAt: 1763600000000,
    snapshotSummary: '累计冷静拔草 3 次 · 省下 ¥628', safeSummary: '累计冷静拔草 3 次 · 守住冲动消费防线',
    progressText: '已点亮', progressPct: 100,
  },
  {
    code: 'BUDGET_SURPLUS', order: 8, tier: 1, title: '月度掌舵人',
    groupKey: 'discipline', groupTitle: '理性克制与自律', tone: 'sky',
    conditionText: '任一已结束自然月结余率 ≥ 15%', gentleMessage: '不靠紧绷省钱，而是温柔地把控收支节奏。',
    actionTarget: 'budget-center', actionLabel: '看看预算',
    unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
    progressText: '设好月预算，月末稳稳留出 15% 结余', progressPct: 20,
  },
  {
    code: 'ON_TIME_KEEPER', order: 9, tier: 1, title: '守时契约',
    groupKey: 'discipline', groupTitle: '理性克制与自律', tone: 'butter',
    conditionText: '累计按期确认 3 笔定期收付固定账单', gentleMessage: '把固定收支安顿得井井有条，生活便少了匆忙与遗忘。',
    actionTarget: 'payment-plans', actionLabel: '看固定收付',
    unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
    progressText: '已按期履约 2 / 3 次', progressPct: 67,
  },
  {
    code: 'COOLING_MASTER', order: 10, tier: 2, title: '定力宗师',
    groupKey: 'discipline', groupTitle: '理性克制与自律', tone: 'lavender',
    conditionText: '冷静期主动“拔草放弃”累计省满 ¥2,000', gentleMessage: '每一次温柔克制，都在为真正重要的生活投票。',
    actionTarget: 'cooling-pool', actionLabel: '前往冷静期',
    unlocked: true, unlockedAt: 1763700000000,
    snapshotSummary: '累计冷静拔草 8 次 · 省下 ¥2,180', safeSummary: '累计冷静拔草 8 次 · 炼成消费定力防线',
    progressText: '已点亮', progressPct: 100,
  },
  {
    code: 'BUDGET_THREE_MONTHS', order: 11, tier: 2, title: '四时有度',
    groupKey: 'discipline', groupTitle: '理性克制与自律', tone: 'peach',
    conditionText: '累计 3 个已结束自然月实现预算结余率 ≥ 15%', gentleMessage: '张弛有度从不是一时兴起，而是自然而然的生活默契。',
    actionTarget: 'budget-center', actionLabel: '看看预算',
    unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
    progressText: '已达标 0 / 3 个自然月', progressPct: 0,
  },
  {
    code: 'REIMBURSE_CLEARED', order: 12, tier: 1, title: '颗粒归仓',
    groupKey: 'discipline', groupTitle: '理性克制与自律', tone: 'mint',
    conditionText: '完成 1 次垫付报销核销回款结清', gentleMessage: '每一笔奔波垫付都妥善回笼，不让糊涂账消耗自己。',
    actionTarget: 'reimbursements', actionLabel: '管理报销',
    unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
    progressText: '完成 1 次垫付报销核销即可点亮', progressPct: 0,
  },

  // Chapter 3: wealth (6)
  {
    code: 'FIRST_CHECKUP', order: 13, tier: 1, title: '心中有数',
    groupKey: 'wealth', groupTitle: '财富掌控与圆梦', tone: 'peach',
    conditionText: '首次完成一次「资产极速盘点」', gentleMessage: '核对一次全部家底，把模糊的不安变成笃定。',
    actionTarget: 'assets', actionLabel: '资产盘点',
    unlocked: true, unlockedAt: 1763650000000,
    snapshotSummary: '首次完成资产极速盘点 · 核对 4 个账户', safeSummary: '首次完成资产极速盘点 · 核对 4 个账户',
    progressText: '已点亮', progressPct: 100,
  },
  {
    code: 'RUNWAY_HALF_YEAR', order: 14, tier: 1, title: '自由底气',
    groupKey: 'wealth', groupTitle: '财富掌控与圆梦', tone: 'mint',
    conditionText: '自由生活跑道首次达到 ≥ 6.0 个月', gentleMessage: '半年从容缓冲垫已备好，这是给未来自己的温柔底气。',
    actionTarget: 'assets', actionLabel: '查看跑道',
    unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
    progressText: '当前跑道 4.2 / 6.0 个月', progressPct: 70,
  },
  {
    code: 'WISH_FULFILLED', order: 15, tier: 1, title: '心愿成真',
    groupKey: 'wealth', groupTitle: '财富掌控与圆梦', tone: 'butter',
    conditionText: '首次圆满达成一个心愿储蓄目标', gentleMessage: '攒下的不是数字，而是如约而至的小欢喜。',
    actionTarget: 'wish-savings', actionLabel: '心愿储蓄',
    unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
    progressText: '达成 1 个心愿储蓄目标即可点亮', progressPct: 0,
  },
  {
    code: 'THREE_BUCKETS', order: 16, tier: 1, title: '三仓稳筑',
    groupKey: 'wealth', groupTitle: '财富掌控与圆梦', tone: 'sky',
    conditionText: '正余额资产账户同时配齐活钱、稳健、长期三层资金仓', gentleMessage: '日常活钱、稳健安全垫与长远储备各安其位。',
    actionTarget: 'assets', actionLabel: '配置资产',
    unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
    progressText: '已配齐 2 / 3 层资产资金仓', progressPct: 67,
  },
  {
    code: 'RUNWAY_ONE_YEAR', order: 17, tier: 2, title: '海阔天空',
    groupKey: 'wealth', groupTitle: '财富掌控与圆梦', tone: 'lavender',
    conditionText: '自由生活跑道首次达到 ≥ 12.0 个月', gentleMessage: '整整一年的自由安全垫，让你拥有随时按下暂停键的勇气。',
    actionTarget: 'assets', actionLabel: '查看跑道',
    unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
    progressText: '当前跑道 4.2 / 12.0 个月', progressPct: 35,
  },
  {
    code: 'THREE_WISHES', order: 18, tier: 2, title: '繁星满罐',
    groupKey: 'wealth', groupTitle: '财富掌控与圆梦', tone: 'peach',
    conditionText: '累计圆满达成 3 个心愿储蓄目标', gentleMessage: '把憧憬一颗颗攒进星光罐，热爱的事终会件件有着落。',
    actionTarget: 'wish-savings', actionLabel: '心愿储蓄',
    unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
    progressText: '已达成 0 / 3 个心愿目标', progressPct: 0,
  },

  // Chapter 4: community (6)
  {
    code: 'AUTO_CAPTURE_TWENTY', order: 19, tier: 1, title: '默契捕手',
    groupKey: 'community', groupTitle: '共创与同行荣誉', tone: 'mint',
    conditionText: '灵动识别无感自动入账累计达 20 笔', gentleMessage: '不必每次驻足手敲，付款瞬间的默契已被稳稳接住。',
    actionTarget: 'smart-capsule', actionLabel: '灵动胶囊',
    unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
    progressText: '已无感入账 12 / 20 笔', progressPct: 60,
  },
  {
    code: 'NEAT_ORGANIZER', order: 20, tier: 1, title: '秩序美学',
    groupKey: 'community', groupTitle: '共创与同行荣誉', tone: 'butter',
    conditionText: '建立 ≥ 3 条商户归类规则或自定义分类', gentleMessage: '亲手理顺账本脉络，每一类收支都贴合你独特的生活方式。',
    actionTarget: 'expense-category', actionLabel: '整理分类',
    unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
    progressText: '已定制 1 / 3 项分类或规则', progressPct: 33,
  },
  {
    code: 'LONG_TERM_GEAR', order: 21, tier: 1, title: '物尽其用',
    groupKey: 'community', groupTitle: '共创与同行荣誉', tone: 'sky',
    conditionText: '装备工坊至少 1 件装备陪伴满 90 天或使用 30 次', gentleMessage: '好物不在多而在久伴，每一次使用都在沉淀真实价值。',
    actionTarget: 'gear-studio', actionLabel: '装备工坊',
    unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
    progressText: '装备已陪伴 45 / 90 天', progressPct: 50,
  },
  {
    code: 'SHARED_COMPANION', order: 22, tier: 1, title: '同行搭档',
    groupKey: 'community', groupTitle: '共创与同行荣誉', tone: 'peach',
    conditionText: '开启多人共享账本或完成 1 次 AA 分摊拆分', gentleMessage: '账目清清爽爽，同行路上每一份默契都更轻盈。',
    actionTarget: 'shared-aa', actionLabel: '共享与AA',
    unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
    progressText: '开启共享账本或完成 1 次 AA 分摊', progressPct: 0,
  },
  {
    code: 'VAULT_GUARDIAN', order: 23, tier: 1, title: '账本守夜人',
    groupKey: 'community', groupTitle: '共创与同行荣誉', tone: 'mint',
    conditionText: '完成 1 次本地备份导出、自动备份或云端守护', gentleMessage: '给珍贵的生活记忆加上双重保险，岁月变迁亦安心无虞。',
    actionTarget: 'backup-center', actionLabel: '备份中心',
    unlocked: true, unlockedAt: 1763750000000,
    snapshotSummary: '已完成账本加密备份与安心守护', safeSummary: '已完成账本加密备份与安心守护',
    progressText: '已点亮', progressPct: 100,
  },
  {
    code: 'CO_CREATOR', order: 24, tier: 1, title: '早期共建者',
    groupKey: 'community', groupTitle: '共创与同行荣誉', tone: 'lavender',
    conditionText: '首次参与共创实验室投票或提交有效产品反馈', gentleMessage: '谢谢你在早期同行，77 记账的每一寸打磨都有你的回声。',
    actionTarget: 'co-creation', actionLabel: '去共创投票',
    unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
    progressText: '在共创实验室投票或提交反馈即可点亮', progressPct: 0,
  },
];

(async () => {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  });

  try {
    for (const width of [320, 390]) {
      for (const reducedMotion of ['no-preference', 'reduce']) {
        const context = await browser.newContext({
          viewport: { width, height: 844 },
          reducedMotion,
        });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', (err) => errors.push(err.message));

        await page.addInitScript((seedItems) => {
          try { localStorage.setItem('ledger.firstUse.completed', '1'); } catch (_) {}
          const state = {
            haptics: [],
            exported: [],
            localIntents: [],
            loggedIn: false,
            unlockedCoCreator: false,
            items: seedItems.map((it) => ({ ...it })),
          };
          window.__msTestState = state;
          const buildOverview = () => {
            const unlocked = state.items.filter((i) => i.unlocked);
            const recentUnlocked = unlocked
              .slice()
              .sort((a, b) => (b.unlockedAt || 0) - (a.unlockedAt || 0))
              .slice(0, 3)
              .map((i) => ({
                code: i.code,
                tier: i.tier,
                title: i.title,
                tone: i.tone,
                unlockedAt: i.unlockedAt,
                snapshotSummary: i.snapshotSummary,
              }));
            return {
              ok: true,
              unlockedCount: unlocked.length,
              totalCount: state.items.length,
              recentUnlocked,
              items: state.items,
            };
          };
          window.LedgerNative = {
            appearanceTheme: () => 'theme-2',
            setAppearanceTheme: () => JSON.stringify({ ok: true, current: 'theme-2' }),
            snapshot: () => JSON.stringify({ ok: true, records: [], accounts: [], version: '1.0.0' }),
            cloudState: () => JSON.stringify({ loggedIn: state.loggedIn, vipActive: false, unreadSupportCount: 0 }),
            supportDiagnostics: () => JSON.stringify({ appVersion: '1.0.0', themeId: 'theme-2', sdkInt: 35, accessibilityEnabled: true, batteryOptimizationIgnored: true, shakeEnabled: true, bookScope: 'default' }),
            milestonesOverview: () => JSON.stringify(buildOverview()),
            evaluateMilestones: () => JSON.stringify({ ok: true, newlyUnlocked: [], overview: buildOverview() }),
            triggerHaptic: (kind) => state.haptics.push(kind),
            exportPosterCard: (json) => {
              const payload = JSON.parse(json);
              state.exported.push(payload);
              return JSON.stringify({ ok: true, mode: payload.mode, fileName: '77-milestone-test.png' });
            },
            localPollIntents: () => JSON.stringify({ ok: true, codes: state.localIntents }),
            toggleLocalPollIntent: (code) => {
              const idx = state.localIntents.indexOf(code);
              const selected = idx < 0;
              if (selected) state.localIntents.push(code); else state.localIntents.splice(idx, 1);
              return JSON.stringify({ ok: true, selected, codes: state.localIntents });
            },
            listSupportTickets: () => {},
            listFeaturePolls: () => {},
            toggleFeaturePollVote: () => JSON.stringify({ ok: true }),
          };
        }, MOCK_ITEMS_24);

        await page.goto(
          pathToFileURL(path.resolve(__dirname, '../app/src/main/assets/web/index.html')).href,
        );
        await page.evaluate(() => {
          document.body.classList.add('native-app');
          window.ThemeTwoMilestones?.renderShelf?.();
          go('settings');
        });
        await page.waitForSelector('#t2-ms-shelf-btn');

        // 1. Settings 4-slot showcase checks
        const shelfState = await page.evaluate(() => {
          const btn = document.getElementById('t2-ms-shelf-btn');
          const title = btn.querySelector('.t2-ms-shelf-title').textContent.trim();
          const pill = btn.querySelector('.t2-ms-shelf-pill').textContent.trim();
          const slots = btn.querySelectorAll('.t2-ms-shelf-slot').length;
          return {
            title,
            pill,
            slots,
            overflow: document.documentElement.scrollWidth > window.innerWidth,
            serifHit: /serif/i.test(getComputedStyle(btn).fontFamily.replace(/sans-serif/gi, '')),
          };
        });
        assert.equal(shelfState.title, '成就勋章');
        assert.match(shelfState.pill, /6\s*\/\s*24/);
        assert.equal(shelfState.slots, 4);
        assert.equal(shelfState.overflow, false, `settings overflow at ${width}px`);
        assert.equal(shelfState.serifHit, false);

        // 2. Open #milestones module: Hero + 3D Clay Art + Spotlight + 3x8 (24) Cabinet + Timeline
        await page.locator('#t2-ms-shelf-btn').click();
        await page.locator('#milestones.mobile-active').waitFor({ state: 'visible' });
        await page.waitForTimeout(150);

        const vaultState = await page.evaluate(() => {
          const msEl = document.getElementById('milestones');
          const grid = document.querySelector('#milestones .t2-ms-grid');
          const cols = getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length;
          const tiles = document.querySelectorAll('#milestones .t2-ms-tile').length;
          const hero = document.querySelector('#milestones .t2-ms-hero-count').textContent;
          const heroImg = document.querySelector('#milestones .t2-ms-hero-art img');
          const spotText = document.querySelector('#milestones .t2-ms-spot-stage')?.textContent || '';
          const tlRows = document.querySelectorAll('#milestones .t2-ms-tl-item').length;
          return {
            title: document.getElementById('ms-title').textContent.trim(),
            navPill: document.getElementById('ms-poster-hub-btn').textContent.trim(),
            cols,
            tiles,
            hero,
            imgLoaded: Boolean(heroImg && heroImg.complete && heroImg.naturalWidth > 0),
            spotText,
            tlRows,
            overflow: document.documentElement.scrollWidth > window.innerWidth || msEl.scrollWidth > msEl.clientWidth + 1,
          };
        });
        assert.equal(vaultState.title, '成就勋章');
        assert.match(vaultState.navPill, /晒勋章/);
        assert.equal(vaultState.tiles, 24);
        assert.match(vaultState.hero, /6\s*\/\s*24.*已点亮/);
        assert.equal(vaultState.imgLoaded, true, '3D clay hero webp must load cleanly');
        assert.match(vaultState.spotText, /自由底气/);
        assert.equal(vaultState.tlRows, 6);
        assert.equal(vaultState.cols, 3);
        assert.equal(vaultState.overflow, false, `#milestones overflow at ${width}px`);

        // 2b. Switch to single-category Editorial Guide Book (each chapter has 6 rows) & verify zero overflow
        for (const groupKey of ['companionship', 'discipline', 'wealth', 'community']) {
          await page.locator(`[data-ms-filter="${groupKey}"]`).click();
          const guideState = await page.evaluate(() => ({
            rows: document.querySelectorAll('#milestones .t2-ms-guide-row').length,
            overflow: document.documentElement.scrollWidth > window.innerWidth,
          }));
          assert.equal(guideState.rows, 6, `Expected 6 rows in ${groupKey}`);
          assert.equal(guideState.overflow, false, `Filtered guide book overflow (${groupKey}) at ${width}px`);
        }
        await page.locator('[data-ms-filter="all"]').click();

        // 3. Open Clean Minimalist Detail Bottom Drawer on Tier-2 badge (COOLING_MASTER)
        await page.locator('#t2-ms-cabinet-card [data-ms-code="COOLING_MASTER"]').click();
        await page.waitForSelector('#t2-ms-cert-card');
        await page.waitForFunction(() => !document.getElementById('sheet')?.classList.contains('sheet-animating'));
        const certState = await page.evaluate(() => {
          const dlg = document.getElementById('sheet');
          const sc = document.getElementById('sheet-content');
          const r = dlg.getBoundingClientRect();
          return {
            sheetTitle: document.getElementById('sheet-title').textContent.trim(),
            content: sc.textContent || '',
            dockedBottom: Math.abs(window.innerHeight - r.bottom) <= 2,
            noSheetOverflow: sc.scrollWidth <= sc.clientWidth + 1,
          };
        });
        assert.equal(certState.sheetTitle, '勋章详情');
        assert.equal(certState.dockedBottom, true, 'Detail drawer must dock cleanly at bottom');
        assert.equal(certState.noSheetOverflow, true, `Detail drawer overflow at ${width}px`);
        assert.match(certState.content, /定力宗师/);
        assert.match(certState.content, /进阶典藏/);
        assert.match(certState.content, /累计冷静拔草 8 次 · 省下 ¥2,180/);

        await page.locator('#t2-ms-pin-toggle').click();
        assert.equal(await page.locator('#t2-ms-pin-toggle').getAttribute('aria-pressed'), 'true');

        // 4. Open 3-Mode Poster Studio (single -> highlight 9-grid -> collection 24-stamp)
        await page.locator('#t2-ms-sheet-primary').click();
        await page.waitForSelector('#cfo-poster-canvas');
        const posterInfo = await page.evaluate(() => {
          const canvas = document.getElementById('cfo-poster-canvas');
          const sc = document.getElementById('sheet-content');
          const hidePressed = document.querySelector('[data-poster-privacy="hide"]').getAttribute('aria-pressed');
          const showPressed = document.querySelector('[data-poster-privacy="show"]').getAttribute('aria-pressed');
          const singleSelected = document.querySelector('[data-ms-poster-mode="single"]').getAttribute('aria-selected');
          return {
            w: canvas.width,
            h: canvas.height,
            hidePressed,
            showPressed,
            singleSelected,
            noOverflow: sc.scrollWidth <= sc.clientWidth + 1,
            dataUrlLen: canvas.toDataURL('image/png').length,
          };
        });
        assert.equal(posterInfo.w, 1080);
        assert.equal(posterInfo.h, 1440);
        assert.equal(posterInfo.singleSelected, 'true');
        assert.equal(posterInfo.hidePressed, 'true', 'Milestone poster must default to hideAmounts=true');
        assert.equal(posterInfo.showPressed, 'false');
        assert.equal(posterInfo.noOverflow, true, `Poster studio overflow at ${width}px`);
        assert(posterInfo.dataUrlLen > 5000);

        await page.locator('#poster-save-album').click();
        await page.locator('[data-ms-poster-mode="highlight"]').click();
        await page.locator('#poster-save-album').click();
        await page.locator('[data-ms-poster-mode="collection"]').click();
        await page.locator('#poster-save-album').click();

        const exports = await page.evaluate(() => window.__msTestState.exported);
        assert.equal(exports[0].mode, 'save');
        assert.equal(exports[0].tag, 'milestone-cooling_master-safe');
        assert.equal(exports[1].mode, 'save');
        assert.equal(exports[1].tag, 'milestone-highlights-safe');
        assert.equal(exports[2].mode, 'save');
        assert.equal(exports[2].tag, 'milestone-vault-safe');

        // Close sheet and navigate back to settings
        await page.evaluate(() => { closeSheet(false); window.LedgerUI.back(); });
        await page.locator('#settings.mobile-active').waitFor({ state: 'visible' });

        // 5. Co-Creation Lab (#help-feedback hub or sheet): guest intent + FAQ + logged-in vote CO_CREATOR nudge
        await page.locator('#profile-feedback').click();
        const isHelpHub = await page.evaluate(() => Boolean(document.getElementById('help-feedback')));
        if (isHelpHub) {
          await page.locator('#help-feedback.mobile-active').waitFor({ state: 'visible' });
          assert(await page.locator('#hf-guide-card.support-faq-card').isVisible(), 'FAQ must remain accessible to guests');
          const pollOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
          assert.equal(pollOverflow, false, `Help & Co-Creation hub overflow at ${width}px`);

          await page.locator('#hf-roadmap-card [data-poll-code="bank-sms-local-parse"]').scrollIntoViewIfNeeded();
          await page.locator('#hf-roadmap-card [data-poll-code="bank-sms-local-parse"]').click();
          assert.match(await page.locator('#hf-roadmap-card [data-poll-code="bank-sms-local-parse"]').textContent(), /已期待/);
          assert.match(await page.locator('#hf-roadmap-card').textContent(), /早期共建者/);
        } else {
          await page.waitForSelector('.t2-lab-tabs');
          assert.equal(
            await page.locator('[data-lab-tab="polls"]').getAttribute('aria-selected'),
            'true',
          );
          const pollOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
          assert.equal(pollOverflow, false, `Co-Creation polls overflow at ${width}px`);

          await page.locator('[data-poll-code="bank-sms-local-parse"]').click();
          assert.match(await page.locator('[data-poll-code="bank-sms-local-parse"]').textContent(), /已期待/);
          assert.match(await page.locator('#sheet-content').textContent(), /早期共建者/);

          await page.locator('[data-lab-tab="feedback"]').click();
          assert.equal(
            await page.locator('[data-lab-tab="feedback"]').getAttribute('aria-selected'),
            'true',
          );
          assert(await page.locator('.support-faq-card').isVisible(), 'FAQ must remain accessible to guests');
        }

        await page.evaluate(() => {
          window.__msTestState.loggedIn = true;
          const coItem = window.__msTestState.items.find((i) => i.code === 'CO_CREATOR');
          coItem.unlocked = true;
          coItem.unlockedAt = 1763990000000;
          coItem.snapshotSummary = '参与 77 共创实验室投票共建';
          coItem.safeSummary = '参与 77 共创实验室投票共建';
          window.LedgerSupport.onCloudState({ loggedIn: true, vipActive: false, unreadSupportCount: 0 });
          window.LedgerSupport.open('polls');
          window.ThemeTwoMilestones.presentNewlyUnlocked([
            {
              code: 'CO_CREATOR',
              title: '早期共建者',
              tone: 'lavender',
              unlockedAt: 1763990000000,
              snapshotSummary: '参与 77 共创实验室投票共建',
              safeSummary: '参与 77 共创实验室投票共建',
            },
          ]);
        });
        await page.waitForSelector('#t2-ms-nudge-btn');
        const nudgeCheck = await page.evaluate(() => {
          const btn = document.getElementById('t2-ms-nudge-btn');
          const r = btn.getBoundingClientRect();
          const cx = Math.min(window.innerWidth - 4, Math.max(4, r.left + r.width / 2));
          const cy = Math.min(window.innerHeight - 4, Math.max(4, r.top + r.height / 2));
          const hit = document.elementFromPoint(cx, cy);
          return {
            text: btn.textContent || '',
            visibleTop: r.width > 0 && r.height > 0 && r.top >= 0 && r.top < 140,
            notOccludedBySheet: Boolean(hit && (hit === btn || btn.contains(hit))),
            haptics: window.__msTestState.haptics,
          };
        });
        assert.match(nudgeCheck.text, /早期共建者/);
        assert.equal(nudgeCheck.visibleTop, true, 'Unlock nudge must render near top of viewport');
        assert.equal(nudgeCheck.notOccludedBySheet, true, 'Unlock nudge must render above open modal dialog');
        assert(nudgeCheck.haptics.includes('confirm'), 'Unlock nudge must trigger confirm haptic feedback');

        assert.deepEqual(errors, [], `Unexpected pageerror(s): ${errors.join('; ')}`);
        await context.close();
        console.log(`PASS width=${width} reducedMotion=${reducedMotion}`);
      }
    }
  } finally {
    await browser.close();
  }
})();
