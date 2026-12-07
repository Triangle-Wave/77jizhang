'use strict';

function themeTwoGlobalSearchPage(assets) {
  const searchSparkSvg = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.5" cy="10.5" r="7"/><path d="m15.8 15.8 4.7 4.7"/><path d="M19 3v3m-1.5-1.5h3" stroke-width="2"/></svg>';
  const clearSvg = '<svg viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7"/></svg>';
  return `
  <section id="global-search" class="screen app global-search-page" aria-label="全能搜索" inert>
    <header class="gs-header">
      <form id="gs-form" class="gs-bar-row" role="search">
        <div class="gs-input-shell">
          <span class="gs-lens-dot" aria-hidden="true">${searchSparkSvg}</span>
          <input id="gs-input" class="gs-input" type="search" maxlength="200" enterkeyhint="search" autocomplete="off" aria-label="全能搜索" placeholder="搜功能、账单、心愿往来，或直接提问…"/>
          <button type="button" id="gs-clear" class="gs-clear-btn" aria-label="清空搜索词" hidden>${clearSvg}</button>
        </div>
        <button type="button" id="gs-cancel" class="gs-cancel-btn">取消</button>
      </form>
      <div id="gs-lens-strip" class="gs-lens-strip" role="group" aria-label="四维快捷筛选"></div>
      <div id="gs-seg-track" class="gs-seg-track" role="group" aria-label="搜索结果分区" hidden></div>
    </header>
    <div id="gs-body" class="gs-body" aria-live="polite"></div>
  </section>`;
}

window.ThemeTwoGlobalSearch = (() => {
  const HISTORY_KEY = 'ledger.t2.globalSearchHistory.v1';
  const MAX_HISTORY = 8;
  const BILL_STEP = 40;
  const BILL_PAGE_SIZE = 200;

  const SVG = {
    spark: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M12 2.5 14.4 9.6 21.5 12 14.4 14.4 12 21.5 9.6 14.4 2.5 12 9.6 9.6Z"/></svg>',
    grid: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.8"/><rect x="14" y="3" width="7" height="7" rx="1.8"/><rect x="3" y="14" width="7" height="7" rx="1.8"/><rect x="14" y="14" width="7" height="7" rx="1.8"/></svg>',
    yen: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="m6 4 6 7 6-7M6 12h12M6 16h12M12 11v9"/></svg>',
    tag: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/></svg>',
    books: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
    coffee: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v7a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/></svg>',
    moon: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg>',
    receipt: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2v20l3-2 2.5 2 2.5-2 2.5 2 2.5-2 3 2V2l-3 2-2.5-2-2.5 2-2.5-2-2.5 2Z"/><path d="M8 10h8M8 14h5"/></svg>',
    gem: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12l4 6-10 12L2 9Z"/><path d="M2 9h20"/></svg>',
    photo: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="8.5" cy="10" r="1.5"/><path d="m21 15-5-5L5 19"/></svg>',
    undo: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
    calendarCircle: '<svg aria-hidden="true" viewBox="0 0 64 64"><circle cx="32" cy="32" r="31" fill="var(--t2-sky-bg)" stroke="var(--t2-sky-edge)"/><g fill="none" stroke="var(--t2-sky-ink)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><rect x="14" y="18" width="36" height="32" rx="5"/><path d="M16 27h32M22 13v9m18-9v9m-16 12h5m6 0h5m-16 7h5"/></g></svg>',
    hourglassCircle: '<svg aria-hidden="true" viewBox="0 0 64 64"><circle cx="32" cy="32" r="31" fill="var(--t2-sky-bg)" stroke="var(--t2-sky-edge)"/><g fill="none" stroke="var(--t2-sky-ink)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14h24m-24 36h24M22 15c0 10 2 11 10 17-8 6-10 8-10 17m20-34c0 10-2 11-10 17 8 6 10 8 10 17"/><path d="m26 43 6-5 6 5"/></g></svg>',
  };

  const PROMPTS = [
    { text: '今年咖啡奶茶花了多少', short: '今年咖啡花多少', tone: 'peach', svg: SVG.coffee },
    { text: '近三个月深夜外卖', short: '近三月深夜外卖', tone: 'lavender', svg: SVG.moon },
    { text: '待报销账单汇总', short: '待报销账单汇总', tone: 'mint', svg: SVG.receipt },
    { text: '超过 300 元的消费', short: '超 300 元的消费', tone: 'butter', svg: SVG.gem },
  ];

  const FILTER_CATS = [
    { name: '餐饮', icon: 'coffee' },
    { name: '购物', icon: 'shopping' },
    { name: '交通', icon: 'taxi' },
    { name: '娱乐', icon: 'entertainment' },
    { name: '居住', icon: 'housing' },
    { name: '日用', icon: 'supermarket' },
    { name: '服饰', icon: 'clothing' },
    { name: '医疗', icon: 'medical' },
    { name: '数码', icon: 'phone' },
    { name: '人情', icon: 'gift' },
  ];

  const WISH_ART = { pig: 'savings', travel: 'luggage', camera: 'photography', gift: 'gift', laptop: 'software' };
  const GEAR_ART = { laptop: 'office', mobile: 'phone', camera: 'photography', gamepad: 'entertainment', dumbbell: 'fitness', home: 'appliances', car: 'bicycle', bag: 'shopping', sparkles: 'membership' };
  const PAY_ART = { rent: 'rent', utilities: 'water-bill', phone: 'phone', internet: 'internet', mortgage: 'loan', property: 'property', investment: 'investing', subscription: 'subscription', membership: 'membership', salary: 'salary', other: 'other' };

  const ui = {
    returnPage: 'home',
    query: '',
    tab: 'all', // 'all' | 'fn' | 'obj' | 'bill'
    allBooks: false,
    drawerOpen: false,
    activeLens: '',
    expandAllCats: false,
    expandAllDir: false,
    catFilter: '',
    amtFilter: '', // '' | 'LTE_35' | 'GTE_100' | 'GTE_500'
    featFilter: '', // '' | 'PHOTO' | 'REIMBURSE' | 'REFUND' | '#...'
    billSort: 'TIME_DESC', // 'TIME_DESC' | 'AMOUNT_DESC'
    removedChips: [],
    forceStats: false,
    billLimit: BILL_STEP,
    extraItems: [],
    extraKey: '',
    lastPayload: null,
    lastBillItems: [],
    lastBillHasMore: false,
    nativePopularTags: null,
    nativePopularTagsKey: '',
    bound: false,
    actionMap: new Map(),
  };

  function el(id) { return document.getElementById(id); }
  function assetsRoot() { return window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/'; }
  function esc(v) {
    if (typeof window.escapeText === 'function') return window.escapeText(v);
    return String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
  function bridge() {
    return typeof native !== 'undefined' && native ? native : window.LedgerNative;
  }
  function safeJson(raw) {
    if (!raw) return null;
    if (typeof raw === 'object') return raw;
    try { return JSON.parse(raw); } catch (_) { return null; }
  }
  function fmtMoney(cents) {
    const abs = Math.abs(Number(cents || 0));
    if (typeof window.money === 'function') return window.money(abs);
    return (abs / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function fmtCompact(cents) {
    const s = fmtMoney(cents);
    return s.endsWith('.00') ? s.slice(0, -3) : s;
  }
  function fmtAvg(cents) {
    const v = (Math.abs(Number(cents || 0)) / 100).toFixed(1);
    return v.endsWith('.0') ? v.slice(0, -2) : v;
  }
  function catIconHtml(iconName) {
    if (iconName === 'svg:calendar') return SVG.calendarCircle;
    if (iconName === 'svg:hourglass') return SVG.hourglassCircle;
    const root = assetsRoot();
    if (iconName && iconName.endsWith('.webp')) {
      return `<img src="${root}${iconName}" alt="" decoding="async" draggable="false">`;
    }
    return `<img src="${root}category-icons/${iconName || 'default'}.png" alt="" decoding="async" draggable="false">`;
  }

  const SOURCE_FALLBACK_NAMES = {
    OCR: '摇一摇',
    IMAGE: '图片导入',
    SMS: '自动 · 短信',
    NOTIFICATION: '自动 · 通知',
    MANUAL: '手动',
  };

  function hasBillScreenshot(r) {
    if (!r) return false;
    return Boolean(
      r.hasScreenshot ||
      r.hasImage ||
      r.screenshotPath ||
      r.imageKey ||
      (Array.isArray(r.images) && r.images.length)
    );
  }

  function resolveSourceLabel(r) {
    if (!r) return '手动';
    if (typeof window.captureName === 'function') {
      const n = window.captureName(r);
      if (n) return n;
    } else if (typeof captureName === 'function') {
      const n = captureName(r);
      if (n) return n;
    }
    const origin = String(r.origin || '');
    const trig = String(r.diagnostic?.trigger || '');
    if (
      r.captureMode === 'page' ||
      origin.startsWith('page_auto') ||
      origin.startsWith('wechat_auto') ||
      origin.startsWith('payment_auto') ||
      /^(page_auto|wechat_auto|payment_auto)/.test(trig)
    ) {
      return '自动记账';
    }
    return SOURCE_FALLBACK_NAMES[r.source] || '手动';
  }

  function renderNoteWithTags(noteClean, rawQuery) {
    const src = String(noteClean ?? '');
    if (!src) return '';
    const parts = src.split(/(#[^\s#,，;；/、#]{1,24})/g);
    return parts.map(part => {
      if (!part) return '';
      if (part.startsWith('#') && part.length > 1) {
        return `<span class="gs-tag-inline">${highlightText(part, rawQuery)}</span>`;
      }
      return highlightText(part, rawQuery);
    }).join('');
  }

  function highlightText(text, rawQuery) {
    const src = String(text ?? '');
    const q = String(rawQuery ?? '').trim();
    if (!q || !src) return esc(src);
    const tokens = q.split(/\s+/).filter(t => t.length >= 1).slice(0, 4);
    if (!tokens.length) return esc(src);
    // Prefer matching longest token or exact query substring
    const candidates = [q, ...tokens].filter(Boolean).sort((a, b) => b.length - a.length);
    const escapedTokens = candidates.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    try {
      const re = new RegExp(`(${escapedTokens.join('|')})`, 'gi');
      const parts = src.split(re);
      if (parts.length <= 1) return esc(src);
      const lowerSet = new Set(candidates.map(c => c.toLowerCase()));
      return parts.map(part => lowerSet.has(part.toLowerCase()) ? `<mark>${esc(part)}</mark>` : esc(part)).join('');
    } catch (_) {
      return esc(src);
    }
  }

  /* ==================== Recent History ==================== */
  function readHistory() {
    try {
      const parsed = safeJson(window.localStorage?.getItem(HISTORY_KEY));
      if (Array.isArray(parsed)) return parsed.slice(0, MAX_HISTORY);
    } catch (_) {}
    return [];
  }

  function saveHistoryItem(entry) {
    if (!entry || !entry.label) return;
    const label = String(entry.label).trim().slice(0, 48);
    if (!label) return;
    const prev = readHistory().filter(it => it && it.label !== label);
    const next = [{
      label,
      query: String(entry.query ?? label).trim().slice(0, 120),
      kind: entry.kind || '',
      icon: entry.icon || '',
      fnId: entry.fnId || '',
    }, ...prev].slice(0, MAX_HISTORY);
    try { window.localStorage?.setItem(HISTORY_KEY, JSON.stringify(next)); } catch (_) {}
  }

  function clearHistory() {
    try { window.localStorage?.removeItem(HISTORY_KEY); } catch (_) {}
    renderAll();
  }

  /* ==================== Corpus & Live Status Helpers ==================== */
  function getAllRecordsCorpus() {
    const map = new Map();
    const snapAll = Array.isArray(window.__ledgerBookSnapshot?.allRecords) ? window.__ledgerBookSnapshot.allRecords : [];
    const curRecords = typeof records !== 'undefined' && Array.isArray(records) ? records : [];
    for (const r of snapAll) {
      if (r && r.id != null) map.set(Number(r.id), r);
    }
    for (const r of curRecords) {
      if (r && r.id != null) map.set(Number(r.id), r);
    }
    if (!snapAll.length) {
      const b = bridge();
      if (b?.askLedgerBills) {
        try {
          const res = safeJson(b.askLedgerBills(JSON.stringify({ query: '', allBooks: true, limit: BILL_PAGE_SIZE })));
          if (res?.ok && Array.isArray(res.items)) {
            for (const r of res.items) {
              if (r && r.id != null && !map.has(Number(r.id))) map.set(Number(r.id), r);
            }
          }
        } catch (_) {}
      }
    }
    return [...map.values()];
  }

  function getActiveBookInfo() {
    const uid = (window.LedgerBooks?.activeBookUid?.() ?? null) || null;
    const name = window.LedgerBooks?.activeBookName?.()
      || window.__ledgerBookSnapshot?.activeBookName
      || '日常账本';
    return { uid, name };
  }

  function getSmartCapsuleLiveStatus() {
    const list = typeof automatic === 'object' && Array.isArray(automatic?.applications) ? automatic.applications : [];
    const activeCount = automatic?.enabled ? list.filter(a => a.selected && a.installed).length : 0;
    const shakeOn = Boolean(typeof channels === 'object' && channels?.ocr?.enabled);
    const health = typeof captureHealth === 'object' && captureHealth ? captureHealth : {};
    if ((health.enabled || shakeOn) && !health.ready) {
      return { text: '权限待唤醒 · 点击一键检查', live: false };
    }
    if (activeCount > 0) {
      return { text: `● 守护运行中 · ${activeCount}项支付渠道已开`, short: `● 守护中 · ${activeCount}项已开`, live: true };
    }
    if (shakeOn) {
      return { text: '● 摇一摇截图守护已开启', short: '● 摇一摇已开', live: true };
    }
    return { text: '支持微信 / 支付宝支付完成即记', short: '微信 / 支付宝即记', live: false };
  }

  function getMerchantRuleCount() {
    if (typeof window.LedgerMerchantRules?.count === 'function') {
      return Number(window.LedgerMerchantRules.count()) || 0;
    }
    const b = bridge();
    let total = 0;
    if (b?.merchantCategoryRules) {
      const p = safeJson(b.merchantCategoryRules());
      if (Array.isArray(p?.rules)) total += p.rules.length;
    }
    return total;
  }

  /* ==================== Domain 1: 30-Item Function & Settings Directory ==================== */
  function openHomeService(key, trigger) {
    if (window.ThemeTwoHomeActions?.open) {
      window.ThemeTwoHomeActions.open(key, trigger);
    }
  }

  function openRecognitionFromSearch() {
    if (typeof window.openRecognitionSettings === 'function') {
      window.openRecognitionSettings('global-search', true);
    } else if (typeof window.go === 'function') {
      window.go('recognition-settings');
    }
  }

  function openMerchantRulesFromSearch(focusId = 'gs-input') {
    if (window.ThemeTwoBackup?.setRulesReturn) {
      window.ThemeTwoBackup.setRulesReturn('global-search', focusId);
    }
    window.LedgerMerchantRules?.openSheet?.();
  }

  function openBackupCenterStep(mode = 'tools') {
    if (window.ThemeTwoBackup?.setEntryReturn) {
      window.ThemeTwoBackup.setEntryReturn('global-search', 'gs-input');
    }
    if (typeof window.showDataTools === 'function') {
      window.showDataTools();
      if (mode === 'export' && typeof window.showBillExport === 'function') {
        window.showBillExport();
      } else if (mode === 'import' && bridge()?.importBills) {
        window.closeSheet?.(false);
        bridge().importBills();
      } else if (mode === 'reconcile' && window.LedgerStatementReconciler?.open) {
        window.LedgerStatementReconciler.open();
      }
    }
  }

  function buildFunctionCatalog() {
    const purse = el('hub-month-budget')?.dataset;
    const coolingTitle = el('cooling-pool-title')?.dataset.listTitle;
    const plans = typeof ledgerView === 'object' ? ledgerView?.summary?.plans : null;
    const reimbCount = Number(plans?.reimbursement?.pendingCount || 0);
    const reimbAmt = Number(plans?.reimbursement?.pendingAmountCents || 0);
    const capStatus = getSmartCapsuleLiveStatus();
    const ruleCnt = getMerchantRuleCount();
    const activeBook = getActiveBookInfo();
    const lockState = el('profile-app-lock-state')?.textContent?.trim() || '指纹 / 面容保护';
    const curMonth = typeof localMonth === 'function' ? localMonth(Date.now()) : '';

    return [
      {
        id: 'smart-capsule',
        title: '自动记账 · 灵动胶囊',
        shortTitle: '灵动胶囊自动记',
        shortSub: capStatus.short || '微信 / 支付宝即记',
        sub: capStatus.text,
        live: capStatus.live,
        path: '我的 › 自动记账',
        icon: 'smart-capsule-clay.webp',
        spotlight: true,
        pillText: '去配置 ›',
        pillTone: 'jelly',
        keywords: '自动记账 灵动胶囊 微信支付 支付宝 美团 京东 拼多多 抖音 淘宝 云闪付 悬浮窗 浮岛 摇一摇 截图识别 无障碍 zdjz ldjn wyy weixin zhifubao alipay',
        open: () => openRecognitionFromSearch(),
        subActions: [
          {
            label: '实景演练灵动胶囊',
            tail: '试玩 ›',
            run: () => {
              openRecognitionFromSearch();
              setTimeout(() => window.ThemeTwoSmartCapsule?.startRehearsal?.(), 90);
            },
          },
          {
            label: '商户自动归类规则',
            tail: ruleCnt > 0 ? `${ruleCnt}条 ›` : '配置 ›',
            run: () => openMerchantRulesFromSearch(),
          },
        ],
      },
      {
        id: 'import-bills',
        title: '导入微信 / 支付宝账单',
        shortTitle: '账单导入与备份',
        shortSub: '微信 / 支付宝 / CSV',
        sub: '支持官方 XLSX / CSV 账单解析与智能去重',
        path: '我的 › 账单与备份',
        icon: 'documents',
        spotlight: true,
        pillText: '去导入 ›',
        pillTone: 'peach',
        keywords: '导入 账单导入 微信账单 支付宝账单 外部账单 迁移 表格 xlsx csv excel daoru dr',
        open: () => openBackupCenterStep('tools'),
        subActions: [
          { label: '直接选择账单文件', tail: '选择 ›', run: () => openBackupCenterStep('import') },
          { label: '导出账单 CSV', tail: '导出 ›', run: () => openBackupCenterStep('export') },
        ],
      },
      {
        id: 'statement-reconcile',
        title: '对账单智能核对',
        shortSub: '查漏补录对账',
        sub: '比对微信 / 支付宝官方流水，一键补录漏记账单',
        path: '账单与备份 › 智能对账',
        icon: 'certificate',
        pillText: '核对 ›',
        pillTone: 'sky',
        keywords: '对账 核对 对账单 查漏 补录 漏记 微信对账 支付宝对账 duizhang hd',
        open: () => {
          if (window.LedgerStatementReconciler?.open) window.LedgerStatementReconciler.open();
          else openBackupCenterStep('tools');
        },
      },
      {
        id: 'backup-export',
        title: '本地备份与账单导出',
        shortSub: '加密备份 / 导出CSV',
        sub: '导出全量 CSV 明细、报销 ZIP 包或本机备份归档',
        path: '我的 › 账单与备份',
        icon: 'documents',
        spotlight: true,
        pillText: '打开 ›',
        pillTone: 'peach',
        keywords: '备份 恢复 导出 下载 归档 报销凭证包 zip csv beifen daochu bf dc',
        open: () => openBackupCenterStep('tools'),
        subActions: [
          { label: '导出 CSV / 报销包', tail: '导出 ›', run: () => openBackupCenterStep('export') },
          { label: '打开备份与恢复中心', tail: '进入 ›', run: () => openBackupCenterStep('tools') },
        ],
      },
      {
        id: 'reimburse',
        title: '报销垫付账夹',
        shortSub: reimbCount > 0 ? `● ${reimbCount}笔待核销` : '公私账隔离核销',
        sub: reimbCount > 0 ? `当前有 ${reimbCount} 笔待报销（¥${fmtCompact(reimbAmt)}）` : '隔离月预算，支持批量核销与导出凭证包',
        live: reimbCount > 0,
        path: '首页 › 报销',
        icon: 'reimbursement',
        spotlight: true,
        pillText: reimbCount > 0 ? '去核销 ›' : '打开 ›',
        pillTone: reimbCount > 0 ? 'jelly' : 'peach',
        keywords: '报销 垫付 核销 出差 差旅 发票 凭证 公账 baoxiao dianfu bx',
        open: btn => openHomeService('reimburse', btn),
      },
      {
        id: 'budget',
        title: purse?.limitTitle || '月度预算与今日安心花',
        shortSub: plans?.budget != null ? `总额 ¥${fmtCompact(plans.budget)}` : '滚存弹性预算',
        sub: plans?.budget != null ? `本月预算 ¥${fmtCompact(plans.budget)} · 支持日额度结余滚存` : '设置月度总预算与分类限额，自动计算今日安心花',
        path: '首页 › ' + (purse?.limitTitle || '预算'),
        icon: 'documents',
        spotlight: true,
        pillText: '打开 ›',
        pillTone: 'peach',
        keywords: '预算 安心花 月预算 限额 超支 滚存 结余 yusuan ys' + (purse?.walletTitle ? ' ' + purse.walletTitle : ''),
        open: btn => openHomeService('budget', btn),
      },
      {
        id: 'books',
        title: '多账本切换与管理',
        shortSub: `当前：${activeBook.name}`,
        sub: `当前「${activeBook.name}」· 支持家庭、差旅、装修独立账本`,
        path: '首页 › 账本',
        icon: 'education',
        pillText: '切换 ›',
        pillTone: 'sky',
        keywords: '账本 多账本 切换账本 新建账本 家庭账本 差旅账本 日常账本 zhangben zb',
        open: btn => window.ThemeTwoLedgerBooks
          ? window.ThemeTwoLedgerBooks.open('global-search', '', btn)
          : openHomeService('books', btn),
      },
      {
        id: 'aa',
        title: '多人AA · 结伴分摊',
        shortSub: '聚餐旅行AA结算',
        sub: '支持按人头或自定义权重分摊，一键算清谁付谁收',
        path: '首页 › 多人AA',
        icon: 'split',
        pillText: '打开 ›',
        pillTone: 'peach',
        keywords: '多人aa aa制 分摊 聚餐 旅行 合租 结伴 平摊 fentan',
        open: btn => openHomeService('aa', btn),
      },
      {
        id: 'monthly-report',
        title: '月度账单与晒单手账',
        shortTitle: '月度与年度账单',
        shortSub: '消费节律 · 晒单',
        sub: '30天消费节律热力图、结构拆解与隐私脱敏晒单海报',
        path: '统计 › 月度账单',
        icon: 'investing',
        spotlight: true,
        pillText: '查看 ›',
        pillTone: 'peach',
        keywords: '月报 月度账单 月结 月度总结 复盘 晒单 海报 小票手账 yuebao yb',
        open: () => {
          if (window.ThemeTwoMonthlyReport?.openMonthlyReview) {
            window.ThemeTwoMonthlyReport.openMonthlyReview(curMonth, 'global-search');
          } else if (window.LedgerAssetCfo?.openMonthlyReview) {
            window.LedgerAssetCfo.openMonthlyReview(curMonth, 'global-search');
          }
        },
        subActions: [
          {
            label: '查看本月消费月报',
            tail: '月报 ›',
            run: () => window.ThemeTwoMonthlyReport?.openMonthlyReview?.(curMonth, 'global-search'),
          },
          {
            label: '打开全年年度账单',
            tail: '年报 ›',
            run: btn => window.ThemeTwoAnnualBill?.open?.(null, btn),
          },
        ],
      },
      {
        id: 'annual-bill',
        title: '年度账单全景报告',
        shortTitle: '年度账单总结',
        shortSub: '全年收支与年度人设',
        sub: '回顾全年收支峰值、常去品牌、高光时刻与年度手账海报',
        path: '统计 › 年度账单',
        icon: 'festival',
        pillText: '查看 ›',
        pillTone: 'peach',
        keywords: '年报 年度账单 年度报告 年度总结 全年 晒单 nianbao nb',
        open: btn => {
          if (window.ThemeTwoAnnualBill?.open) window.ThemeTwoAnnualBill.open(null, btn);
          else window.NextGenGrowth?.openWrappedDialog?.();
        },
      },
      {
        id: 'merchant-rules',
        title: '商户自动归类规则',
        shortTitle: '商户归类规则',
        shortSub: ruleCnt > 0 ? `${ruleCnt}条规则生效` : '智能分类 · 别名',
        sub: ruleCnt > 0 ? `已配置 ${ruleCnt} 条商户分类与收款方别名规则` : '按商户关键词自动匹配分类、子分类或待报销标记',
        path: '账单与备份 › 自动规则',
        icon: 'discount',
        pillText: '管理 ›',
        pillTone: 'sky',
        keywords: '商户规则 自动归类 自动分类 规则 别名 映射 合并商户 guize shanghu gz',
        open: () => openMerchantRulesFromSearch(),
      },
      {
        id: 'memory-gallery',
        title: '时光手账 · 票据画廊',
        shortTitle: '时光手账画廊',
        shortSub: '小票照片 · 留念',
        sub: '按季节章节浏览带图小票、高光消费与心愿达成纪念票根',
        path: '我的 › 时光手账',
        icon: 'photography',
        pillText: '浏览 ›',
        pillTone: 'peach',
        keywords: '时光手账 手账 画廊 照片 小票 原图 凭证 票根 回忆 shiguang shouzhang xp',
        open: () => window.ThemeTwoMemoryLane?.open?.({ returnPage: 'global-search' }),
      },
      {
        id: 'privacy-lock',
        title: '应用隐私锁与后台防窥',
        shortTitle: '隐私锁与分类',
        shortSub: lockState,
        sub: '支持指纹 / 面容解锁与切换多任务卡片时自动模糊金额',
        path: '我的 › 应用隐私锁',
        icon: 'privacy-shield.webp',
        spotlight: true,
        pillText: '设置 ›',
        pillTone: 'mint',
        keywords: '隐私锁 密码 指纹 面容 解锁 防窥 模糊 安全 保护 加密 yinsi mima zhiwen',
        open: () => {
          if (typeof window.openPrivacyLockPage === 'function' && el('privacy-lock')) {
            window.openPrivacyLockPage(true, 'global-search');
          } else if (window.LedgerEnhancements?.openPrivacyLock) {
            window.LedgerEnhancements.openPrivacyLock('global-search');
          }
        },
        subActions: [
          { label: '收支分类与二级类目', tail: '管理 ›', run: () => typeof window.showManualManager === 'function' && window.showManualManager() },
          {
            label: '数据与本机隐私说明',
            tail: '查看 ›',
            run: () => {
              if (window.ThemeTwoDataPrivacy?.open && el('data-privacy')) {
                window.ThemeTwoDataPrivacy.open({ returnPage: 'global-search', returnFocus: 'gs-input' });
              } else if (typeof window.privacy === 'function') {
                window.privacy();
              }
            },
          },
        ],
      },
      {
        id: 'category-manager',
        title: '收支分类与二级分类管理',
        shortSub: '多级分类 · 贴纸图标',
        sub: '新建或排序支出/收入分类、管理二级子类目与马卡龙贴纸图标',
        path: '记账 › 分类管理',
        icon: 'family',
        pillText: '管理 ›',
        pillTone: 'peach',
        keywords: '分类管理 二级分类 子分类 类目 新建分类 自定义分类 图标 fenlei fl',
        open: () => {
          if (typeof window.showManualManager === 'function') window.showManualManager();
        },
      },
      {
        id: 'wishes',
        title: '心愿储蓄罐',
        shortSub: '目标攒钱与圆梦',
        sub: '为旅行、数码或心仪好物建立独立储蓄进度罐',
        path: '首页 › 心愿储蓄',
        icon: 'savings',
        pillText: '打开 ›',
        pillTone: 'peach',
        keywords: '心愿 储蓄 攒钱 存钱 目标 梦想 心愿罐 xinyuan chuxu xy',
        open: btn => openHomeService('wishes', btn),
      },
      {
        id: 'subscriptions',
        title: '缴费订阅与周期账单',
        shortSub: '房租 / 会员 / 水电',
        sub: '管理每月固定房租、房贷、话费与连续包月会员到期提醒',
        path: '首页 › 缴费订阅',
        icon: 'subscription',
        pillText: '打开 ›',
        pillTone: 'sky',
        keywords: '缴费 订阅 周期 固定支出 房租 水电 宽带 话费 会员 自动续费 连续包月 jiaofei dingyue dy',
        open: btn => openHomeService('subscriptions', btn),
      },
      {
        id: 'iou',
        title: '借还往来与押金待退',
        shortSub: '待收 / 待还 / 押金',
        sub: '清晰记录朋友借款、分期归还进度与租房押金待退提醒',
        path: '首页 › 借还往来',
        icon: 'loan',
        pillText: '打开 ›',
        pillTone: 'peach',
        keywords: '借还 往来 借款 欠款 待收 待还 借出 借入 押金 jiehuan wanglai yajin jh',
        open: btn => openHomeService('iou', btn),
      },
      {
        id: 'gift',
        title: '人情礼金往来簿',
        shortSub: '随礼与回礼记录',
        sub: '婚礼、满月、乔迁与节日红包收支往来归档，回礼有数',
        path: '首页 › 人情礼金',
        icon: 'gift',
        pillText: '打开 ›',
        pillTone: 'peach',
        keywords: '人情 礼金 随礼 份子钱 红包 回礼 婚礼 过年 renqing lijin rq',
        open: btn => openHomeService('gift', btn),
      },
      {
        id: 'installment',
        title: '分期摊销管理',
        shortSub: '信用卡 / 花呗分期',
        sub: '跟踪每期应还本息与剩余期数，自动计入当月预算摊销',
        path: '首页 › 分期摊销',
        icon: 'repayment',
        pillText: '打开 ›',
        pillTone: 'sky',
        keywords: '分期 摊销 花呗 白条 信用卡分期 月供 免息 fenqi tanxiao fq',
        open: btn => openHomeService('installment', btn),
      },
      {
        id: 'credit',
        title: '信用卡账期与免息管家',
        shortSub: '账单日 · 还款倒计时',
        sub: '管理多张信用卡账单日、最后还款日与最长免息刷卡窗口',
        path: '首页 › 信用卡账期',
        icon: 'bank-card',
        pillText: '打开 ›',
        pillTone: 'sky',
        keywords: '信用卡 账期 账单日 还款日 待还 免息期 招行 xinyongka xyk',
        open: btn => openHomeService('credit', btn),
      },
      {
        id: 'gear',
        title: '装备持有与单次成本',
        shortSub: '日均 / 按次折算',
        sub: '计算数码、家电、运动装备的日均陪伴成本与单次使用回本进度',
        path: '首页 › 装备成本',
        icon: 'photography',
        pillText: '打开 ›',
        pillTone: 'sky',
        keywords: '装备 装备成本 物尽其用 日均成本 按次 折旧 相机 耳机 电脑 zhuangbei zbcb',
        open: btn => openHomeService('gear', btn),
      },
      {
        id: 'cooling',
        title: coolingTitle || '购物冷静期时间胶囊',
        shortSub: '延迟满足 · 拔草省钱',
        sub: '把冲动想买的商品封存降温，满期后再决定买下或拔草省钱',
        path: '首页 › ' + (coolingTitle || '购物冷静期'),
        icon: 'cooling-capsule-clay.webp',
        pillText: '打开 ›',
        pillTone: 'mint',
        keywords: '冷静期 购物冷静期 拔草 种草 冲动消费 省钱 封存 lengjingqi ljq',
        open: btn => openHomeService('cooling', btn),
      },
      {
        id: 'calendar',
        title: '收支日历与零消费打卡',
        shortSub: '按日查看收支热力',
        sub: '一目了然查看整月每日收支笔数、零消费绿洲日与补记入口',
        path: '首页 › 收支日历',
        icon: 'svg:calendar',
        pillText: '打开 ›',
        pillTone: 'sky',
        keywords: '日历 收支日历 每日账单 零消费 打卡 热力图 rili szrl',
        open: btn => openHomeService('calendar', btn),
      },
      {
        id: 'stats',
        title: '收支统计与分类占比',
        shortSub: '分类圆环 · 排行分析',
        sub: '按月或按年查看分类占比、二级分类拆解、标签统计与收支排行',
        path: '底部导航 › 统计',
        icon: 'investing',
        pillText: '查看 ›',
        pillTone: 'peach',
        keywords: '统计 收支统计 分类统计 占比 排行榜 图表 分析 tongji tj',
        open: () => window.go?.('stats'),
      },
      {
        id: 'trend',
        title: '每日收支趋势折线',
        shortSub: '日趋势波动分析',
        sub: '滑动检视当月每日支出折线与按周对比变化',
        path: '账单 › 日趋势',
        icon: 'investing',
        pillText: '查看 ›',
        pillTone: 'sky',
        keywords: '趋势 日趋势 折线图 每日波动 qushi rqs',
        open: () => window.go?.('trend'),
      },
      {
        id: 'assets',
        title: '我的资产与账户总览',
        shortSub: '净资产 · 账户余额',
        sub: '统一管理储蓄卡、微信零钱通、支付宝、投资与负债净资产',
        path: '我的 › 我的资产',
        icon: 'cash',
        pillText: '查看 ›',
        pillTone: 'butter',
        keywords: '资产 我的资产 净资产 账户 余额 储蓄卡 银行卡 现金 钱包 zichan zc',
        open: () => window.go?.('assets'),
      },
      {
        id: 'asset-checkup',
        title: '月度资产盘点核对',
        shortSub: '一键盘点各卡余额',
        sub: '快速核对更新各资金账户最新余额，生成净资产变动轨迹',
        path: '我的资产 › 资产盘点',
        icon: 'cash',
        pillText: '盘点 ›',
        pillTone: 'mint',
        keywords: '盘点 资产盘点 核对余额 更新余额 pandian',
        open: () => {
          if (typeof accounts !== 'undefined' && Array.isArray(accounts) && accounts.length && window.LedgerAssetCfo?.openAssetCheckup) {
            window.LedgerAssetCfo.openAssetCheckup('global-search');
          } else {
            window.go?.('assets');
          }
        },
      },
      {
        id: 'milestones',
        title: '记账里程碑与勋章陈列室',
        shortSub: '坚持记账荣誉印记',
        sub: '查看累计记账天数、零消费成就、心愿达成与拔草里程碑徽章',
        path: '我的 › 里程碑',
        icon: 'bonus',
        pillText: '查看 ›',
        pillTone: 'butter',
        keywords: '里程碑 勋章 徽章 成就 打卡 天数 lichengbei lcb',
        open: () => window.ThemeTwoMilestones?.open?.('global-search'),
      },
      {
        id: 'invite-hub',
        title: '邀请与礼遇',
        shortSub: '互赠7天VIP · 账本口令 · 卡密激活',
        sub: '查看我的 77INV 邀请码与好友互赠 7 天 VIP，输入 77BOOK 口令加入共享账本，或激活 77VIP 会员兑换码',
        path: '我的 › 邀请与礼遇',
        icon: 'gift',
        pillText: '进入 ›',
        pillTone: 'peach',
        keywords: '邀请码 兑换码 激活码 卡密 口令 互赠 好友 免费VIP 共享口令 77INV 77BOOK 77VIP vip yaoqingma duihuanma kouling',
        open: () => {
          if (window.ThemeTwoInviteHub?.open && document.getElementById('invite-hub')) {
            window.ThemeTwoInviteHub.open({ returnPage: 'global-search' });
          } else {
            window.go?.('settings');
          }
        },
      },
      {
        id: 'themes',
        title: '主题外观与触感设置',
        shortSub: '奶油蜜桃 · 经典主题',
        sub: '切换应用视觉主题风格或在「我的」页调节振动触感反馈',
        path: '我的 › 主题',
        icon: 'clothing',
        pillText: '打开 ›',
        pillTone: 'sky',
        keywords: '主题 外观 皮肤 配色 奶油蜜桃 触感 震动 zhuti pifu',
        open: () => window.go?.('themes'),
      },
      {
        id: 'cloud-vip-support',
        title: '帮助与反馈',
        shortSub: '自检排障 · 工单与共创',
        sub: '实时检测识屏保活状态、查阅排障指南、提交人工反馈或参与 77 共创路线图投票',
        path: '我的 › 帮助与反馈',
        icon: 'service',
        pillText: '前往 ›',
        pillTone: 'peach',
        keywords: '帮助 反馈 客服 工单 共创 投票 漏记 自检 保活 问题 建议 fankui bangzhu kefu',
        open: () => {
          if (window.ThemeTwoHelpFeedback?.open && document.getElementById('help-feedback')) {
            window.ThemeTwoHelpFeedback.open({ returnPage: 'global-search' });
          } else {
            window.go?.('settings');
          }
        },
      },
    ];
  }

  function matchFunctionsAndBooks(rawQuery) {
    const q = String(rawQuery || '').trim().toLowerCase();
    if (!q) return { spotlight: null, items: [] };
    const tokens = q.split(/\s+/).filter(Boolean);
    const catalog = buildFunctionCatalog();

    const scored = [];
    for (const item of catalog) {
      const titleL = item.title.toLowerCase();
      const subL = `${item.shortSub || ''} ${item.sub || ''}`.toLowerCase();
      const kwL = (item.keywords || '').toLowerCase();
      const hay = `${titleL} ${subL} ${kwL}`;
      if (!tokens.every(t => hay.includes(t))) continue;
      let score = 0;
      if (titleL === q) score += 120;
      else if (titleL.includes(q)) score += 85;
      if (kwL.split(/\s+/).includes(q)) score += 70;
      else if (kwL.includes(q)) score += 45;
      if (subL.includes(q)) score += 25;
      if (item.spotlight) score += 8;
      scored.push({ kind: 'fn', score, item });
    }

    // Also match Multi-Books from native.ledgerBooks
    const b = bridge();
    if (b?.ledgerBooks) {
      const m = typeof month === 'string' && month ? month : '';
      const res = safeJson(b.ledgerBooks(m));
      if (res?.ok && Array.isArray(res.books)) {
        const activeBook = getActiveBookInfo();
        for (const bk of res.books) {
          if (!bk || !bk.name) continue;
          const bName = String(bk.name);
          const hay = `${bName} 账本 多账本`.toLowerCase();
          if (!tokens.every(t => hay.includes(t))) continue;
          const isCurrent = (bk.uid || null) === activeBook.uid;
          const totalCnt = Number(bk.allTimeRecordCount ?? bk.recordCount ?? bk.count ?? 0);
          scored.push({
            kind: 'book',
            score: bName.toLowerCase().includes(q) ? 82 : 40,
            item: {
              id: `book:${bk.uid || 'default'}`,
              title: bName,
              shortSub: isCurrent ? '当前使用账本' : `独立账本 · ${totalCnt} 笔`,
              sub: isCurrent ? '当前正在查看此账本' : `累计 ${totalCnt} 笔 · 点击切换至「${bName}」查看收支`,
              badgeText: '多账本',
              badgeTone: 'sky',
              icon: 'education',
              pillText: isCurrent ? '当前 ›' : '切换 ›',
              pillTone: 'sky',
              bentoTone: 'is-sky',
              open: () => window.ThemeTwoHomeActions?.openBook?.(bk.uid || null),
            },
          });
        }
      }
    }

    scored.sort((a, b2) => b2.score - a.score);
    const items = scored.map(s => s.item);
    // Pick spotlight if top hit is a strong system/deep module match (score >= 70 & has spotlight)
    const top = scored[0];
    const spotlight = (top && top.kind === 'fn' && top.item.spotlight && top.score >= 70 && (top.item.subActions?.length || q.length <= 6))
      ? top.item
      : null;

    return {
      spotlight,
      items: spotlight ? items.filter(x => x.id !== spotlight.id) : items,
      allItems: items,
    };
  }

  /* ==================== Domain 2: Live Objects & Asset Accounts ==================== */
  function collectAllLiveObjects() {
    const out = [];
    const plans = typeof ledgerView === 'object' ? ledgerView?.summary?.plans : null;
    const b = bridge();

    // 1. Wish Savings Goals
    const goals = Array.isArray(plans?.goals) ? plans.goals : [];
    for (const g of goals) {
      if (!g || !g.name) continue;
      const saved = Number(g.saved || 0);
      const target = Math.max(1, Number(g.target || 1));
      const pct = Math.min(100, Math.floor((saved * 100) / target));
      const ready = saved >= target;
      out.push({
        id: `wish:${g.id}`,
        domain: '心愿储蓄',
        title: String(g.name),
        icon: WISH_ART[g.icon] || 'savings',
        badgeText: ready ? '已满额 100%' : `进度 ${pct}%`,
        badgeTone: ready ? 'mint' : 'peach',
        percent: pct,
        meterText: `¥${fmtCompact(saved)} / ¥${fmtCompact(target)}`,
        sub: `心愿储蓄 · 已攒 ¥${fmtCompact(saved)} / 目标 ¥${fmtCompact(target)}`,
        peekSub: ready ? '心愿 · 已满额 100%' : `心愿 · 已攒 ${pct}%`,
        peekMint: ready,
        pillText: ready ? '达成 ›' : '存一笔 ›',
        pillTone: ready ? 'jelly' : 'peach',
        keywords: `${g.name} 心愿 储蓄 攒钱 基金`,
        open: () => {
          if (ready && typeof window.fulfillWish === 'function') window.fulfillWish(g);
          else if (typeof window.goalDetail === 'function') window.goalDetail(g);
          else window.ThemeTwoWishSavings?.open?.({ tab: 'active' });
        },
      });
    }

    // 2. Pending Reimbursements (Individual pending bills across all months!)
    let pendingReimbBills = [];
    if (b?.reimbursementPoolScoped || b?.reimbursementPool) {
      const poolRes = safeJson(
        typeof b.reimbursementPoolScoped === 'function'
          ? b.reimbursementPoolScoped(ui.allBooks ? 'all' : 'current')
          : b.reimbursementPool()
      );
      if (poolRes?.ok && Array.isArray(poolRes.items)) {
        pendingReimbBills = poolRes.items;
      }
    }
    if (!pendingReimbBills.length) {
      const activeBook = getActiveBookInfo();
      pendingReimbBills = getAllRecordsCorpus().filter(r =>
        r && r.state === 'POSTED' && r.reimburseStatus === 'PENDING' &&
        (ui.allBooks || (r.bookUid || null) === activeBook.uid)
      );
    }
    for (const r of pendingReimbBills.slice(0, 8)) {
      const hasImg = Boolean(hasBillScreenshot(r) || r.hasInvoice);
      const mmdd = typeof window.localTime === 'function' ? window.localTime(r.occurredAt).slice(5, 10) : '';
      out.push({
        id: `reimb-rec:${r.id}`,
        domain: '待报销垫付',
        title: String(r.merchant || r.category || '待报销账单'),
        icon: 'reimbursement',
        badgeText: hasImg ? '待报销' : '待报销 · 缺原图',
        badgeTone: hasImg ? 'mint' : 'butter',
        sub: `¥${fmtMoney(r.amountCents)} · ${mmdd ? mmdd + ' · ' : ''}报销垫付池`,
        peekSub: `待报销 · ¥${fmtCompact(r.amountCents)}`,
        peekMint: false,
        pillText: '去核销 ›',
        pillTone: 'peach',
        keywords: `${r.merchant || ''} ${r.category || ''} ${r.subCategory || ''} ${r.note || ''} 报销 垫付 待报销 核销`,
        open: btn => openHomeService('reimburse', btn),
      });
    }

    // 3. Urgent / Active Credit Cycles
    const creditUrgent = window.ThemeTwoCreditCycles?.urgentDueSummary?.();
    if (creditUrgent && creditUrgent.count > 0 && creditUrgent.first) {
      const first = creditUrgent.first;
      const dueShort = first.metrics?.dueCountdownShort || '近期还款';
      out.push({
        id: `credit:${first.uid || 'first'}`,
        domain: '信用卡账期',
        title: String(first.name || '信用卡待还'),
        icon: 'bank-card',
        badgeText: dueShort,
        badgeTone: 'peach',
        sub: `本期应还 ¥${fmtCompact(creditUrgent.totalDueCents)} · ${dueShort}`,
        peekSub: `账期 · ${dueShort}`,
        pillText: '去还款 ›',
        pillTone: 'jelly',
        keywords: `${first.name || ''} 信用卡 账期 还款 待还`,
        open: () => window.ThemeTwoCreditCycles?.open?.({ focusUid: first.uid, openRepay: creditUrgent.count === 1 }),
      });
    }

    // 4. Scheduled Payment Plans
    const payments = Array.isArray(plans?.payments) ? plans.payments : [];
    for (const p of payments) {
      if (!p || p.paid || p.planDirection !== 'EXPENSE') continue;
      out.push({
        id: `pay:${p.id}`,
        domain: '缴费订阅',
        title: String(p.name || '定期计划'),
        icon: PAY_ART[p.kind] || 'subscription',
        badgeText: p.due ? `${Number(String(p.due).slice(5, 7))}月${Number(String(p.due).slice(8, 10))}日到期` : '周期计划',
        badgeTone: 'sky',
        sub: `缴费订阅 · 每次 ¥${fmtCompact(p.amount)}`,
        peekSub: `缴费 · ¥${fmtCompact(p.amount)}`,
        pillText: '查看 ›',
        pillTone: 'sky',
        keywords: `${p.name || ''} 缴费 订阅 房租 会员 续费 水电 宽带 话费`,
        open: () => typeof window.paymentDetail === 'function' ? window.paymentDetail(p) : openHomeService('subscriptions'),
      });
    }

    // 5. Cooling Pool Active Items
    if (b?.coolingPoolOverview) {
      const cp = safeJson(b.coolingPoolOverview());
      for (const item of (cp?.activeItems || [])) {
        const remMs = Math.max(0, Number(item.maturesAt || 0) - Date.now());
        const hrs = Math.ceil(remMs / 3600000);
        const leftText = hrs > 0 ? (hrs > 24 ? `剩${Math.ceil(hrs / 24)}天` : `剩${hrs}小时`) : '已满期可决策';
        out.push({
          id: `cooling:${item.uid}`,
          domain: '购物冷静期',
          title: String(item.name || '冷静期商品'),
          icon: 'cooling-capsule-clay.webp',
          badgeText: leftText,
          badgeTone: hrs > 0 ? 'sky' : 'mint',
          sub: `降温冻结 ¥${fmtCompact(item.amountCents)} · ${leftText}`,
          peekSub: `冷静期 · ${leftText}`,
          pillText: hrs > 0 ? '查看 ›' : '去决策 ›',
          pillTone: hrs > 0 ? 'sky' : 'mint',
          keywords: `${item.name || ''} ${item.category || ''} ${item.reason || ''} 冷静期 拔草 种草`,
          open: () => window.ThemeTwoCoolingPool ? window.ThemeTwoCoolingPool.focusItem(item.uid) : openHomeService('cooling'),
        });
      }
    }

    // 6. Active IOUs
    if (b?.socialLedgerOverview) {
      const sl = safeJson(b.socialLedgerOverview());
      for (const item of (sl?.iou?.openItems || [])) {
        const deposit = item.kind === 'LENT' && item.scene === '押金待退';
        const lent = item.kind === 'LENT';
        const title = deposit && item.note ? item.note : `${item.counterparty} · ${item.scene}`;
        const prefix = deposit ? '待退' : lent ? '待收' : '待还';
        const pct = item.principalCents > 0 ? Math.floor((Number(item.repaidCents || 0) * 100) / Number(item.principalCents)) : 0;
        out.push({
          id: `iou:${item.uid}`,
          domain: '借还往来',
          title: String(title),
          icon: deposit ? 'rent' : 'loan',
          badgeText: `${prefix} ¥${fmtCompact(item.remainingCents)}`,
          badgeTone: 'butter',
          percent: pct > 0 ? pct : undefined,
          meterText: pct > 0 ? `已结 ${pct}%` : '',
          sub: `借还往来 · ${prefix} ¥${fmtCompact(item.remainingCents)} / 总额 ¥${fmtCompact(item.principalCents)}`,
          peekSub: `${prefix} ¥${fmtCompact(item.remainingCents)}`,
          pillText: '去登记 ›',
          pillTone: 'peach',
          keywords: `${item.counterparty || ''} ${item.scene || ''} ${item.note || ''} 借还 往来 借款 欠款 押金`,
          open: () => window.PersonalFinanceSuite?.openHomeIou ? window.PersonalFinanceSuite.openHomeIou(item.uid) : openHomeService('iou'),
        });
      }
    }

    // 7. Active Gear Items
    if (b?.gearOverview) {
      const goRes = safeJson(b.gearOverview());
      for (const g of (goRes?.activeItems || [])) {
        const byUse = g.mode === 'PER_USE';
        const costStr = byUse && !g.useCount ? '尚未使用' : `¥${fmtCompact(g.primaryUnitCostCents)}${g.unitSuffix || '/天'}`;
        out.push({
          id: `gear:${g.uid}`,
          domain: '装备成本',
          title: String(g.name || '服役装备'),
          icon: GEAR_ART[g.icon] || 'photography',
          badgeText: costStr,
          badgeTone: 'sky',
          sub: `装备持有 · ${byUse ? `已用 ${g.useCount} 次` : `陪伴 ${g.holdingDays} 天`}`,
          peekSub: `装备 · ${costStr}`,
          pillText: '查看 ›',
          pillTone: 'well',
          keywords: `${g.name || ''} 装备 成本 折旧`,
          open: () => window.PersonalFinanceSuite?.openHomeGear ? window.PersonalFinanceSuite.openHomeGear(g.uid) : openHomeService('gear'),
        });
      }
    }

    // 8. Asset Accounts
    const accList = typeof accounts !== 'undefined' && Array.isArray(accounts) ? accounts : [];
    for (const acc of accList) {
      if (!acc || !acc.name) continue;
      const balCents = Number(acc.balanceCents ?? acc.amountCents ?? 0);
      out.push({
        id: `acc:${acc.id || acc.name}`,
        domain: '资产账户',
        title: String(acc.name),
        icon: 'savings',
        badgeText: '资产账户',
        badgeTone: 'mint',
        sub: `我的资产 › 当前余额 ¥${fmtMoney(balCents)}`,
        peekSub: `余额 ¥${fmtCompact(balCents)}`,
        pillText: '查看 ›',
        pillTone: 'well',
        keywords: `${acc.name} ${acc.bank || ''} ${acc.kind || ''} 资产 账户 余额 零钱通 余额宝 银行卡`,
        open: () => window.go?.('assets'),
      });
    }

    return out;
  }

  function matchLiveObjects(rawQuery) {
    const q = String(rawQuery || '').trim().toLowerCase();
    if (!q) return [];
    const tokens = q.split(/\s+/).filter(Boolean);
    const all = collectAllLiveObjects();
    const matched = [];
    for (const obj of all) {
      const hay = `${obj.title} ${obj.domain} ${obj.keywords || ''}`.toLowerCase();
      if (!tokens.every(t => hay.includes(t))) continue;
      const exactTitle = obj.title.toLowerCase().includes(q) ? 50 : 10;
      matched.push({ score: exactTitle, obj });
    }
    matched.sort((a, b2) => b2.score - a.score);
    return matched.map(m => m.obj);
  }

  /* ==================== Domain 3 & 4: Bills, Smart Ask & 4-Lens Filters ==================== */
  function hasActiveLenses() {
    return Boolean(ui.catFilter || ui.amtFilter || ui.featFilter);
  }

  function extractPopularTags() {
    const rev = typeof dataRevision === 'string' ? dataRevision : '';
    const activeBook = getActiveBookInfo();
    const cacheKey = `${rev}|${ui.allBooks ? 'all' : (activeBook.uid || 'default')}`;
    const b = bridge();
    if (b?.askLedgerBills && ui.nativePopularTagsKey !== cacheKey) {
      try {
        const res = safeJson(b.askLedgerBills(JSON.stringify({
          query: '',
          allBooks: ui.allBooks,
          limit: 1,
          includePopularTags: true,
        })));
        if (res?.ok && Array.isArray(res.popularTags)) {
          ui.nativePopularTags = res.popularTags;
          ui.nativePopularTagsKey = cacheKey;
        }
      } catch (_) {}
    }
    if (Array.isArray(ui.nativePopularTags) && ui.nativePopularTags.length) {
      return ui.nativePopularTags.slice(0, 4);
    }
    const counts = new Map();
    for (const r of getAllRecordsCorpus()) {
      if (!ui.allBooks && (r?.bookUid || null) !== activeBook.uid) continue;
      const note = String(r?.note || '');
      const matches = note.match(/#([^\s#,，;；/、#]{1,16})/g);
      if (matches) {
        for (const tag of matches) {
          counts.set(tag, (counts.get(tag) || 0) + 1);
        }
      }
    }
    return [...counts.entries()].sort((a, b2) => b2[1] - a[1]).slice(0, 4).map(([t]) => t);
  }

  function buildAskPayload(rawQ, offset = 0) {
    return {
      query: rawQ,
      allBooks: ui.allBooks,
      removedChips: ui.removedChips,
      forceStats: ui.forceStats,
      sortOrder: ui.billSort,
      offset,
      limit: BILL_PAGE_SIZE,
      ...(ui.catFilter ? { lensCategory: ui.catFilter } : {}),
      ...(ui.amtFilter === 'LTE_35' ? { lensMaxAmountCents: 3500 } : {}),
      ...(ui.amtFilter === 'GTE_100' ? { lensMinAmountCents: 10000 } : {}),
      ...(ui.amtFilter === 'GTE_500' ? { lensMinAmountCents: 50000 } : {}),
      ...(ui.featFilter === 'PHOTO' ? { lensOnlyWithScreenshot: true } : {}),
      ...(ui.featFilter === 'REIMBURSE' ? { lensOnlyReimbursePending: true } : {}),
      ...(ui.featFilter === 'REFUND' ? { lensOnlyRefunded: true } : {}),
      ...(ui.featFilter.startsWith('#') ? { lensTag: ui.featFilter } : {}),
    };
  }

  function queryBillsAndAsk() {
    const rawQ = ui.query.trim();
    const hasLens = hasActiveLenses();
    if (!rawQ && !hasLens) {
      ui.lastBillItems = [];
      ui.lastBillHasMore = false;
      ui.lastPayload = null;
      return null;
    }

    const activeBook = getActiveBookInfo();
    const rev = typeof dataRevision === 'string' ? dataRevision : '';
    const sig = JSON.stringify([
      rev, rawQ, ui.allBooks, activeBook.uid || '', ui.catFilter, ui.amtFilter,
      ui.featFilter, ui.billSort, ui.removedChips, ui.forceStats,
    ]);
    if (ui.extraKey !== sig) {
      ui.extraItems = [];
      ui.extraKey = sig;
    }

    const payload = buildAskPayload(rawQ, 0);
    ui.lastPayload = payload;
    let askRes = null;
    const b = bridge();
    if (b?.askLedgerBills) {
      askRes = safeJson(b.askLedgerBills(JSON.stringify(payload)));
    }
    if (!askRes?.ok && rawQ && window.AskLedgerUI?.askOfflineFallback) {
      askRes = window.AskLedgerUI.askOfflineFallback(payload);
    }

    const nativeFiltered = Boolean(askRes?.ok && typeof askRes.offset === 'number');
    let candidateBills = [];

    if (askRes?.ok && Array.isArray(askRes.items)) {
      const seenIds = new Set();
      for (const r of [...askRes.items, ...ui.extraItems]) {
        if (r && r.id != null && !seenIds.has(Number(r.id))) {
          candidateBills.push(r);
          seenIds.add(Number(r.id));
        }
      }
      // Supplement numeric amount matches only when running against simplified mocks without native offset/amount support
      if (!nativeFiltered && /^\d+(?:\.\d{1,2})?$/.test(rawQ)) {
        const targetCents = Math.round(Number(rawQ) * 100);
        for (const r of getAllRecordsCorpus()) {
          if (!r || r.state !== 'POSTED' || seenIds.has(Number(r.id))) continue;
          if (!ui.allBooks && (r.bookUid || null) !== activeBook.uid) continue;
          const amtStr = fmtMoney(r.amountCents).replace(/,/g, '');
          if (Number(r.amountCents) === targetCents || amtStr.includes(rawQ)) {
            candidateBills.push(r);
            seenIds.add(Number(r.id));
          }
        }
      }
    } else {
      const tokens = rawQ.toLowerCase().split(/\s+/).filter(Boolean);
      candidateBills = getAllRecordsCorpus().filter(r => {
        if (!r || r.state !== 'POSTED') return false;
        if (r.direction === 'INCOME' && r.reimburseOffsetBatchUid) return false;
        if (!ui.allBooks && (r.bookUid || null) !== activeBook.uid) return false;
        if (!tokens.length) return true;
        const amtPlain = fmtMoney(r.amountCents).replace(/,/g, '');
        const hay = `${r.merchant || ''} ${r.category || ''} ${r.subCategory || ''} ${r.note || ''} ${r.transactionId || ''} ${amtPlain}`.toLowerCase();
        return tokens.every(t => hay.includes(t));
      });
    }

    // Apply client-side 4-Lens Quick Filters & sort when running against mocks/offline corpus
    if (!nativeFiltered) {
      if (hasLens) {
        candidateBills = candidateBills.filter(r => {
          if (ui.catFilter) {
            const c = `${r.category || ''} ${r.subCategory || ''}`;
            if (!c.includes(ui.catFilter)) return false;
          }
          const amt = Number(r.amountCents || 0);
          if (ui.amtFilter === 'LTE_35' && amt > 3500) return false;
          if (ui.amtFilter === 'GTE_100' && amt < 10000) return false;
          if (ui.amtFilter === 'GTE_500' && amt < 50000) return false;
          if (ui.featFilter === 'PHOTO' && !hasBillScreenshot(r)) return false;
          if (ui.featFilter === 'REIMBURSE' && r.reimburseStatus !== 'PENDING') return false;
          if (ui.featFilter === 'REFUND' && !(r.refund && Number(r.refund.refundedCents || 0) > 0)) return false;
          if (ui.featFilter.startsWith('#') && !String(r.note || '').toLowerCase().includes(ui.featFilter.toLowerCase())) return false;
          return true;
        });
      }
      candidateBills.sort((a, b2) => ui.billSort === 'AMOUNT_DESC'
        ? (Number(b2.amountCents || 0) - Number(a.amountCents || 0) || Number(b2.occurredAt || 0) - Number(a.occurredAt || 0))
        : (Number(b2.occurredAt || 0) - Number(a.occurredAt || 0) || Number(b2.id || 0) - Number(a.id || 0)));
    }

    const totalCount = nativeFiltered
      ? Math.max(candidateBills.length, Number(askRes.summary?.matchedCount ?? candidateBills.length))
      : candidateBills.length;
    const totalExpenseCents = nativeFiltered
      ? Number(askRes.summary?.totalExpenseCents ?? 0)
      : candidateBills.reduce((s, r) => s + (r.direction !== 'INCOME' ? Number(r.amountCents || 0) : 0), 0);
    const totalIncomeCents = nativeFiltered
      ? Number(askRes.summary?.totalIncomeCents ?? 0)
      : candidateBills.reduce((s, r) => s + (r.direction === 'INCOME' ? Number(r.amountCents || 0) : 0), 0);
    const hasMore = nativeFiltered && candidateBills.length < totalCount;

    ui.lastBillItems = candidateBills;
    ui.lastBillHasMore = hasMore;

    return {
      isAskStats: Boolean(askRes?.isAskStats && !hasLens),
      askRes,
      items: candidateBills,
      totalCount,
      hasMore,
      totalExpenseCents,
      totalIncomeCents,
    };
  }

  function aggregateTopMerchants(items) {
    const map = new Map();
    for (const r of items) {
      const name = String(r?.merchant || '').trim();
      if (!name || name === '未命名商户' || name === '待补全商户') continue;
      const cur = map.get(name) || { name, count: 0, sum: 0, sample: r };
      cur.count += 1;
      cur.sum += Number(r.amountCents || 0);
      map.set(name, cur);
    }
    return [...map.values()].sort((a, b2) => b2.count - a.count || b2.sum - a.sum).slice(0, 3);
  }

  function recordIconHtml(r) {
    if (typeof ThemeTwoCategoryIcons !== 'undefined' && typeof ThemeTwoCategoryIcons.billArt === 'function') {
      return ThemeTwoCategoryIcons.billArt(r, r.category || '其他', r.direction || 'EXPENSE');
    }
    return catIconHtml('default');
  }

  /* ==================== Renderers ==================== */
  function registerAction(key, fn) {
    ui.actionMap.set(key, fn);
    return key;
  }

  function renderLensStrip() {
    const strip = el('gs-lens-strip');
    if (!strip) return;
    const catLabel = ui.catFilter ? `${ui.catFilter} ▴` : '按分类';
    const amtLabel = ui.amtFilter === 'LTE_35' ? '≤¥35' : ui.amtFilter === 'GTE_100' ? '¥100+' : ui.amtFilter === 'GTE_500' ? '¥500+' : '金额区间';
    const featLabel = ui.featFilter === 'PHOTO' ? '含小票' : ui.featFilter === 'REIMBURSE' ? '待报销' : ui.featFilter === 'REFUND' ? '含退款' : ui.featFilter ? ui.featFilter : '标签/有图';
    const bookLabel = ui.allBooks ? '全部账本' : '跨账本';

    strip.innerHTML = `
      <button type="button" class="gs-lens-pill ${ui.catFilter ? 'is-active' : ''}" data-gs-lens="cat" aria-expanded="${String(ui.drawerOpen && ui.activeLens === 'cat')}">
        <span class="gs-lens-face">${SVG.grid}<span>${esc(catLabel)}</span></span>
      </button>
      <button type="button" class="gs-lens-pill ${ui.amtFilter ? 'is-active' : ''}" data-gs-lens="amt" aria-expanded="${String(ui.drawerOpen && ui.activeLens === 'amt')}">
        <span class="gs-lens-face">${SVG.yen}<span>${esc(amtLabel)}</span></span>
      </button>
      <button type="button" class="gs-lens-pill ${ui.featFilter ? 'is-active' : ''}" data-gs-lens="feat" aria-expanded="${String(ui.drawerOpen && ui.activeLens === 'feat')}">
        <span class="gs-lens-face">${ui.featFilter === 'PHOTO' ? SVG.photo : SVG.tag}<span>${esc(featLabel)}</span></span>
      </button>
      <button type="button" class="gs-lens-pill ${ui.allBooks ? 'is-active' : ''}" data-gs-lens="books" aria-pressed="${String(ui.allBooks)}">
        <span class="gs-lens-face">${SVG.books}<span>${esc(bookLabel)}</span></span>
      </button>`;
  }

  function renderFilterDrawer(matchedBills, totalExpenseCents) {
    if (!ui.drawerOpen) return '';
    const cats = ui.expandAllCats ? FILTER_CATS : FILTER_CATS.slice(0, 5);
    const popTags = extractPopularTags();
    const count = matchedBills ? matchedBills.length : 0;
    return `
      <section class="gs-filter-drawer" aria-label="快捷组合筛选面板">
        <div>
          <div class="gs-fd-label">
            <span>选择高频分类</span>
            <button type="button" class="gs-text-link is-accent" data-gs-toggle-cats>${ui.expandAllCats ? '收起类目 ▴' : '更多类目 ›'}</button>
          </div>
          <div class="gs-fd-cats">
            ${cats.map(c => `
              <button type="button" class="gs-fd-cat" data-gs-cat="${esc(c.name)}" aria-pressed="${String(ui.catFilter === c.name)}">
                ${catIconHtml(c.icon)}
                <span>${esc(c.name)}</span>
              </button>`).join('')}
          </div>
        </div>
        <div>
          <div class="gs-fd-label"><span>金额与凭证特征</span></div>
          <div class="gs-fd-pills">
            <button type="button" class="gs-fd-pill" data-gs-amt="LTE_35" aria-pressed="${String(ui.amtFilter === 'LTE_35')}">¥35以内小额</button>
            <button type="button" class="gs-fd-pill" data-gs-amt="GTE_100" aria-pressed="${String(ui.amtFilter === 'GTE_100')}">¥100 以上</button>
            <button type="button" class="gs-fd-pill" data-gs-amt="GTE_500" aria-pressed="${String(ui.amtFilter === 'GTE_500')}">¥500 大额</button>
            <button type="button" class="gs-fd-pill" data-gs-feat="PHOTO" aria-pressed="${String(ui.featFilter === 'PHOTO')}">${SVG.photo}<span>含小票原图</span></button>
            <button type="button" class="gs-fd-pill" data-gs-feat="REIMBURSE" aria-pressed="${String(ui.featFilter === 'REIMBURSE')}">${SVG.receipt}<span>待报销</span></button>
            <button type="button" class="gs-fd-pill" data-gs-feat="REFUND" aria-pressed="${String(ui.featFilter === 'REFUND')}">${SVG.undo}<span>含退款</span></button>
            ${popTags.map(t => `<button type="button" class="gs-fd-pill" data-gs-feat="${esc(t)}" aria-pressed="${String(ui.featFilter === t)}">${esc(t)}</button>`).join('')}
          </div>
        </div>
        <div class="gs-fd-foot">
          <span class="gs-fd-meta">${hasActiveLenses() || ui.query.trim() ? `已实时匹配 <b>${count} 笔</b>（支出 <b>¥${fmtMoney(totalExpenseCents || 0)}</b>）` : '点选上方分类或条件即刻筛选'}</span>
          <div style="display:flex;gap:.38rem">
            ${hasActiveLenses() ? '<button type="button" class="gs-act-pill is-well" data-gs-lens-reset>重置</button>' : ''}
            <button type="button" class="gs-act-pill is-jelly" data-gs-drawer-close>收起面板 ▴</button>
          </div>
        </div>
      </section>`;
  }

  function renderDiscoveryHub() {
    const history = readHistory();
    const catalog = buildFunctionCatalog();
    const plans = typeof ledgerView === 'object' ? ledgerView?.summary?.plans : null;
    const reimbCount = Number(plans?.reimbursement?.pendingCount || 0);
    const reimbAmt = Number(plans?.reimbursement?.pendingAmountCents || 0);
    const reviewCount = Number(plans?.reviewCount || 0);
    const creditUrgent = window.ThemeTwoCreditCycles?.urgentDueSummary?.();

    // Urgent strip inside Unified Directory Sheet
    let urgentHtml = '';
    if (reimbCount > 0) {
      const k = registerAction('urgent:reimburse', btn => openHomeService('reimburse', btn));
      urgentHtml = `
        <button type="button" class="gs-urgent-strip" data-gs-act="${k}">
          ${catIconHtml('reimbursement')}
          <span class="gs-urgent-copy">
            <strong>报销垫付 · 实时待办直达</strong>
            <small>${reimbCount} 笔待核销 · 合计 ¥${fmtCompact(reimbAmt)}</small>
          </span>
          <span class="gs-act-pill is-jelly">去核销 ›</span>
        </button>`;
    } else if (reviewCount > 0) {
      const k = registerAction('urgent:review', () => typeof window.showPendingBills === 'function' && window.showPendingBills());
      urgentHtml = `
        <button type="button" class="gs-urgent-strip" data-gs-act="${k}">
          ${catIconHtml('documents')}
          <span class="gs-urgent-copy">
            <strong>账单待确认 · 实时待办</strong>
            <small>当前有 ${reviewCount} 笔自动识别账单待核对</small>
          </span>
          <span class="gs-act-pill is-jelly">去核对 ›</span>
        </button>`;
    } else if (creditUrgent && creditUrgent.count > 0 && creditUrgent.totalDueCents > 0) {
      const k = registerAction('urgent:credit', () => window.ThemeTwoCreditCycles?.open?.());
      urgentHtml = `
        <button type="button" class="gs-urgent-strip" data-gs-act="${k}">
          ${catIconHtml('bank-card')}
          <span class="gs-urgent-copy">
            <strong>信用卡账期 · 近期还款提醒</strong>
            <small>${creditUrgent.count} 张卡待还 · 合计 ¥${fmtCompact(creditUrgent.totalDueCents)}</small>
          </span>
          <span class="gs-act-pill is-jelly">去还款 ›</span>
        </button>`;
    }

    const featuredIds = ['import-bills', 'smart-capsule', 'monthly-report', 'merchant-rules', 'memory-gallery', 'privacy-lock'];
    const dirItems = ui.expandAllDir
      ? catalog
      : featuredIds.map(id => catalog.find(c => c.id === id)).filter(Boolean);

    const liveObjects = collectAllLiveObjects().filter(o => o.domain !== '资产账户').slice(0, 2);

    const recentHtml = history.length ? `
      <section class="gs-canvas-sec" aria-label="最近搜索">
        <div class="gs-canvas-head">
          <span>最近搜索</span>
          <button type="button" class="gs-text-link" data-gs-clear-history>清空</button>
        </div>
        <div class="gs-recent-wrap">
          ${history.map((h, idx) => `
            <button type="button" class="gs-recent-pill" data-gs-history-idx="${idx}">
              ${h.icon && !h.icon.startsWith('svg:') ? catIconHtml(h.icon) : ''}
              <span>${esc(h.label)}</span>
              ${h.kind ? `<small>${esc(h.kind)}</small>` : ''}
            </button>`).join('')}
        </div>
      </section>` : '';

    const peekHtml = liveObjects.length ? `
      <section class="gs-canvas-sec" aria-label="进行中事项速查">
        <div class="gs-canvas-head">
          <span>进行中事项速查</span>
          <button type="button" class="gs-text-link is-accent" data-gs-go-plans>全部事项 ›</button>
        </div>
        <div class="gs-peek-grid">
          ${liveObjects.map((obj, idx) => {
            const k = registerAction(`peek:${idx}`, btn => {
              saveHistoryItem({ label: obj.title, query: obj.title, kind: obj.domain.slice(0, 2), icon: obj.icon });
              obj.open(btn);
            });
            return `
              <button type="button" class="gs-peek-card" data-gs-act="${k}">
                ${catIconHtml(obj.icon)}
                <span class="gs-peek-copy">
                  <strong>${esc(obj.title)}</strong>
                  <small class="${obj.peekMint ? 'is-mint' : ''}">${esc(obj.peekSub || obj.sub)}</small>
                </span>
              </button>`;
          }).join('')}
        </div>
      </section>` : '';

    return `
      ${ui.drawerOpen ? renderFilterDrawer([], 0) : ''}
      ${recentHtml}
      <section class="gs-ask-stage" aria-label="自然语言智能问账">
        <div class="gs-ask-top">
          <div class="gs-ask-copy">
            <span class="gs-ask-kicker">${SVG.spark}<span>自然语言问账引擎</span></span>
            <h2 class="gs-ask-title">一句话问清开销与习惯</h2>
            <p class="gs-ask-desc">本机离线秒算总额、均价、月趋势与常去商户</p>
          </div>
          <img class="gs-clay-hero" src="${assetsRoot()}search-omnibox-clay.webp" alt="" decoding="async" draggable="false"/>
        </div>
        <div class="gs-prompt-grid">
          ${PROMPTS.map(p => `
            <button type="button" class="gs-prompt-tile" data-gs-sample="${esc(p.text)}">
              <span class="gs-prompt-ico is-${p.tone}" aria-hidden="true">${p.svg}</span>
              <span class="gs-prompt-text">${esc(p.short)}</span>
              <span class="gs-prompt-arr" aria-hidden="true">↗</span>
            </button>`).join('')}
        </div>
      </section>

      <section class="gs-sheet" aria-label="全站功能与深层工具快达">
        <div class="gs-sheet-head">
          <h2 class="gs-sheet-title">全站功能与深层工具快达</h2>
          <span class="gs-sheet-sub">支持拼音 / 别名检索 · ${catalog.length} 项</span>
        </div>
        ${urgentHtml}
        <div class="gs-dir-grid">
          ${dirItems.map(fn => {
            const k = registerAction(`dir:${fn.id}`, btn => {
              saveHistoryItem({ label: fn.title, query: fn.title, kind: '功能', icon: fn.icon, fnId: fn.id });
              fn.open(btn);
            });
            return `
              <button type="button" class="gs-dir-cell" data-gs-act="${k}">
                <span class="gs-dir-ico">${catIconHtml(fn.icon)}</span>
                <span class="gs-dir-copy">
                  <strong>${esc(fn.shortTitle || fn.title)}</strong>
                  <small class="${fn.live ? 'is-live' : ''}">${esc(fn.shortSub || fn.sub)}</small>
                </span>
              </button>`;
          }).join('')}
        </div>
        <button type="button" class="gs-dir-more" data-gs-toggle-dir>
          ${ui.expandAllDir ? '收起完整功能目录 ▴' : `展开全部 ${catalog.length} 项全站功能 ▾`}
        </button>
      </section>
      ${peekHtml}`;
  }

  function renderTicketDistribution(dist) {
    if (!dist || !Array.isArray(dist.buckets) || !dist.buckets.length || dist.mode === 'NONE') return '';
    if (dist.mode === 'CATEGORY_SHARE') {
      const segs = dist.buckets.filter(b2 => Number(b2.amountCents || 0) > 0);
      if (!segs.length) return '';
      return `
        <div>
          <div class="gs-share-bar" role="img" aria-label="分类占比分布">
            ${segs.map(b2 => `<span class="gs-share-seg is-${esc(b2.tone || 'peach')}" style="width:${Math.max(5, Number(b2.sharePct || 0)).toFixed(1)}%"></span>`).join('')}
          </div>
          <div class="gs-share-leg">
            ${segs.map(b2 => {
              const pct = Number(b2.sharePct || 0);
              const pctLabel = (pct > 0 && pct < 1) || (segs.length > 1 && pct > 99 && pct < 100) ? pct.toFixed(1) : pct.toFixed(0);
              return `<span><i class="gs-share-dot is-${esc(b2.tone || 'peach')}"></i><b>${esc(b2.label)}</b><small>${pctLabel}%</small></span>`;
            }).join('')}
          </div>
        </div>`;
    }

    const buckets = dist.buckets;
    const peak = Math.max(1, ...buckets.map(b2 => Number(b2.amountCents || 0)));
    const peakBucket = buckets.find(b2 => Number(b2.amountCents || 0) === peak && peak > 0);
    const compactMonth = dist.mode === 'MONTHLY_BARS' && buckets.length > 6;
    const titleText = dist.mode === 'MONTHLY_BARS' ? '月度消费节律分布' : '周次消费分布';
    return `
      <div>
        <div class="gs-bars-head">
          <span>${titleText}</span>
          ${peakBucket ? `<b>峰值 ${esc(peakBucket.label)} · ¥${fmtCompact(peakBucket.amountCents)}</b>` : ''}
        </div>
        <div class="gs-bars" style="--gs-cols:${buckets.length}">
          ${buckets.map((b2, idx) => {
            const amt = Number(b2.amountCents || 0);
            const isPeak = amt > 0 && amt === peak;
            const hPct = amt <= 0 ? 7 : Math.max(18, Math.round((amt * 100) / peak));
            const label = compactMonth && !isPeak && idx < buckets.length - 1
              ? String(b2.label || '').replace(/月$/, '')
              : String(b2.label || '');
            return `
              <div class="gs-bar-col ${isPeak ? 'is-peak' : ''} ${amt <= 0 ? 'is-empty' : ''}">
                <div class="gs-bar-track"><i style="height:${hPct}%"></i></div>
                <small>${esc(label)}</small>
              </div>`;
          }).join('')}
        </div>
      </div>`;
  }

  function renderTicketCard(askRes, billItems) {
    if (!askRes) return '';
    const sum = askRes.summary || {};
    const chips = Array.isArray(askRes.chips) ? askRes.chips : [];
    const dir = askRes.direction || 'EXPENSE';
    const primaryLabel = dir === 'INCOME' ? '累计实收总额' : dir === 'ALL' ? '累计净支出' : '累计净实付总额';
    const primaryCents = Number(sum.primaryTotalCents || 0);
    const negPrefix = primaryCents < 0 ? '−' : '';
    const count = Number(sum.matchedCount || 0);
    const avgCents = Number(sum.avgAmountCents || 0);
    const refundedCents = Number(sum.totalRefundedCents || 0);
    const maxSingle = sum.maxSingle || null;

    const fullMoney = fmtMoney(primaryCents);
    const dot = fullMoney.indexOf('.');
    const intPart = dot >= 0 ? fullMoney.slice(0, dot) : fullMoney;
    const decPart = dot >= 0 ? fullMoney.slice(dot) : '';

    const topMerchants = aggregateTopMerchants(billItems || askRes.items || []);
    const distHtml = renderTicketDistribution(askRes.distribution);
    const merchHtml = topMerchants.length ? `
      <div class="gs-merch-strip" role="group" aria-label="常去商户档案穿透">
        ${topMerchants.map((m, idx) => {
          const k = registerAction(`merch:${idx}`, btn => {
            if (window.ThemeTwoMerchantProfile?.open) {
              const merchDir = dir === 'INCOME' || (dir === 'ALL' && m.sample?.direction === 'INCOME')
                ? 'INCOME'
                : 'EXPENSE';
              window.ThemeTwoMerchantProfile.open({
                merchant: m.name,
                direction: merchDir,
                scope: ui.allBooks ? 'all' : 'current',
                trigger: btn,
              });
            }
          });
          const shortName = m.name.replace(/咖啡|Coffee/i, '').trim() || m.name;
          return `
            <button type="button" class="gs-merch-pill" data-gs-act="${k}" aria-label="查看${esc(m.name)}消费档案，共${m.count}笔">
              ${recordIconHtml(m.sample)}
              <span class="gs-merch-name">${esc(shortName.length <= 5 ? m.name : shortName)}</span>
              <span class="gs-merch-cnt">${m.count}笔</span>
              <span class="gs-merch-arr" aria-hidden="true">›</span>
            </button>`;
        }).join('')}
      </div>` : '';

    return `
      <article class="gs-ticket" aria-label="智能问账票根直答卡">
        <div class="gs-tk-top">
          <div class="gs-tk-head">
            <span class="gs-tk-badge">${SVG.spark}<span>智能直答回执</span></span>
            <div class="gs-mini-switch" role="group" aria-label="统计账本范围">
              <button type="button" data-gs-books="current" aria-pressed="${String(!ui.allBooks)}">当前账本</button>
              <button type="button" data-gs-books="all" aria-pressed="${String(ui.allBooks)}">全部账本</button>
            </div>
          </div>
          ${(chips.length || ui.removedChips.length) ? `
            <div class="gs-tk-chips" role="group" aria-label="识别条件芯片">
              ${chips.map(c => `
                <button type="button" class="gs-tk-chip is-${esc(c.tone || 'peach')}" data-gs-remove-chip="${esc(c.key)}">
                  <span>${esc(c.label)}</span>
                  <i aria-hidden="true">×</i>
                </button>`).join('')}
              ${ui.removedChips.length ? '<button type="button" class="gs-text-link is-accent" data-gs-reset-chips>重置条件</button>' : ''}
            </div>` : ''}
          <div>
            <div class="gs-tk-label-row">
              <span>${esc(primaryLabel)}</span>
              ${refundedCents > 0 ? `<span class="gs-micro-tag is-mint">已扣退款 ¥${esc(fmtCompact(refundedCents))}</span>` : ''}
            </div>
            <div class="gs-tk-hero">
              <span class="gs-tk-yen">${negPrefix}¥</span><span class="gs-tk-int">${esc(intPart)}</span>${decPart ? `<span class="gs-tk-dec">${esc(decPart)}</span>` : ''}
            </div>
          </div>
          <div class="gs-tk-subs">
            <span>共 <b>${count}</b> 笔</span>
            <span aria-hidden="true">·</span>
            <span>单笔均价 <b>¥${esc(fmtAvg(avgCents))}</b></span>
            ${maxSingle ? `<button type="button" class="gs-tk-peak" data-gs-open-rec="${Number(maxSingle.id)}">最高 ¥${esc(fmtCompact(maxSingle.amountCents))} ${esc(maxSingle.merchant)} ↗</button>` : ''}
          </div>
        </div>
        ${(distHtml || merchHtml) ? `
          <div class="gs-tk-seam" aria-hidden="true"></div>
          <div class="gs-tk-bottom">
            ${distHtml}
            ${merchHtml}
          </div>` : ''}
      </article>`;
  }

  function renderSpotlightStage(fn) {
    if (!fn) return '';
    const mainKey = registerAction(`sp:${fn.id}`, btn => {
      saveHistoryItem({ label: fn.title, query: ui.query || fn.title, kind: '功能', icon: fn.icon, fnId: fn.id });
      fn.open(btn);
    });
    const subsHtml = Array.isArray(fn.subActions) && fn.subActions.length ? `
      <div class="gs-cmd-subs">
        ${fn.subActions.map((sa, idx) => {
          const sk = registerAction(`spsub:${fn.id}:${idx}`, btn => {
            saveHistoryItem({ label: sa.label, query: ui.query || fn.title, kind: '功能', icon: fn.icon });
            sa.run(btn);
          });
          return `<button type="button" class="gs-cmd-sub-btn" data-gs-act="${sk}"><span>${esc(sa.label)}</span><b>${esc(sa.tail)}</b></button>`;
        }).join('')}
      </div>` : '';

    return `
      <section class="gs-cmd-spotlight" aria-label="核心功能直达">
        <button type="button" class="gs-cmd-main" data-gs-act="${mainKey}">
          <span class="gs-dir-ico">${catIconHtml(fn.icon)}</span>
          <span class="gs-cmd-copy">
            <span class="gs-cmd-kicker">核心功能直达 · ${esc(fn.path || '系统模块')}</span>
            <strong class="gs-cmd-title">${highlightText(fn.title, ui.query)}</strong>
            <span class="gs-cmd-sub ${fn.live ? 'is-live' : ''}">${esc(fn.sub)}</span>
          </span>
          <span class="gs-act-pill is-${esc(fn.pillTone || 'jelly')}">${esc(fn.pillText || '打开 ›')}</span>
        </button>
        ${subsHtml}
      </section>`;
  }

  function renderFunctionsSection(fnList, fullListMode) {
    if (!fnList.length) return '';
    if (!fullListMode && fnList.length <= 2) {
      return `
        <section class="gs-canvas-sec" aria-label="功能与多账本直达">
          <div class="gs-canvas-head">
            <span>功能与多账本直达</span>
            <span>${fnList.length} 项</span>
          </div>
          <div class="gs-bento-pair">
            ${fnList.map((fn, idx) => {
              const k = registerAction(`fnb:${idx}:${fn.id}`, btn => {
                saveHistoryItem({ label: fn.title, query: ui.query || fn.title, kind: '功能', icon: fn.icon, fnId: fn.id });
                fn.open(btn);
              });
              const toneCls = fn.bentoTone || (idx % 2 === 1 ? 'is-sky' : '');
              return `
                <button type="button" class="gs-bento-tile ${toneCls}" data-gs-act="${k}">
                  <span class="gs-bento-top">
                    ${catIconHtml(fn.icon)}
                    <span class="gs-act-pill is-${esc(fn.pillTone || 'peach')}">${esc(fn.pillText || '打开 ›')}</span>
                  </span>
                  <span>
                    <strong class="gs-bento-title">${highlightText(fn.title, ui.query)}</strong>
                    <small class="gs-bento-sub">${highlightText(fn.shortSub || fn.sub, ui.query)}</small>
                  </span>
                </button>`;
            }).join('')}
          </div>
        </section>`;
    }

    const shown = fullListMode ? fnList : fnList.slice(0, 4);
    return `
      <section class="gs-sheet" aria-label="关联功能与工具">
        <div class="gs-sheet-head">
          <h2 class="gs-sheet-title">关联功能与账本</h2>
          <span class="gs-sheet-sub">匹配 ${fnList.length} 项</span>
        </div>
        ${shown.map((fn, idx) => {
          const k = registerAction(`fnr:${idx}:${fn.id}`, btn => {
            saveHistoryItem({ label: fn.title, query: ui.query || fn.title, kind: '功能', icon: fn.icon, fnId: fn.id });
            fn.open(btn);
          });
          return `
            <button type="button" class="gs-hit-row" data-gs-act="${k}">
              <span class="gs-hit-ico">${catIconHtml(fn.icon)}</span>
              <span class="gs-hit-copy">
                <span class="gs-hit-title">
                  <span>${highlightText(fn.title, ui.query)}</span>
                  ${fn.badgeText ? `<span class="gs-micro-tag is-${esc(fn.badgeTone || 'sky')}">${esc(fn.badgeText)}</span>` : ''}
                </span>
                <span class="gs-hit-sub">${highlightText(fn.sub || fn.shortSub, ui.query)}</span>
              </span>
              <span class="gs-act-pill is-${esc(fn.pillTone || 'peach')}">${esc(fn.pillText || '打开 ›')}</span>
            </button>`;
        }).join('')}
        ${!fullListMode && fnList.length > 4 ? `<button type="button" class="gs-dir-more" data-gs-switch-tab="fn">查看全部 ${fnList.length} 项功能 ›</button>` : ''}
      </section>`;
  }

  function renderLiveObjectsSection(objList, fullListMode) {
    if (!objList.length) return '';
    const shown = fullListMode ? objList : objList.slice(0, 3);
    const shortLabel = d => d === '待报销垫付' ? '报销' : d.slice(0, 2);
    const domains = [...new Set(shown.map(o => shortLabel(o.domain)))].join(' / ');
    return `
      <section class="gs-obj-stage" aria-label="进行中事项与待办命中">
        <div class="gs-obj-head">
          <span>✦ 进行中事项与资产命中</span>
          <small>${esc(domains)}</small>
        </div>
        ${shown.map((obj, idx) => {
          const k = registerAction(`obj:${idx}:${obj.id}`, btn => {
            saveHistoryItem({ label: obj.title, query: ui.query || obj.title, kind: obj.domain.slice(0, 2), icon: obj.icon });
            obj.open(btn);
          });
          return `
            <button type="button" class="gs-obj-card" data-gs-act="${k}">
              ${catIconHtml(obj.icon)}
              <span class="gs-hit-copy">
                <span class="gs-hit-title">
                  <span>${highlightText(obj.title, ui.query)}</span>
                  ${obj.badgeText ? `<span class="gs-micro-tag is-${esc(obj.badgeTone || 'mint')}">${esc(obj.badgeText)}</span>` : ''}
                </span>
                ${obj.percent !== undefined ? `
                  <span class="gs-inline-meter">
                    <span class="gs-meter-track"><i style="width:${obj.percent}%"></i></span>
                    <span style="font-size:.65rem;color:var(--t2-ink-2);font-weight:660">${esc(obj.meterText || '')}</span>
                  </span>` : `<span class="gs-hit-sub">${highlightText(obj.sub, ui.query)}</span>`}
              </span>
              <span class="gs-act-pill is-${esc(obj.pillTone || 'peach')}">${esc(obj.pillText || '查看 ›')}</span>
            </button>`;
        }).join('')}
        ${!fullListMode && objList.length > 3 ? `<button type="button" class="gs-text-link is-accent" style="align-self:center;padding-top:.15rem" data-gs-switch-tab="obj">查看全部 ${objList.length} 项关联事项 ›</button>` : ''}
      </section>`;
  }

  function renderBillsSheet(billData, activeBookName) {
    const items = billData?.items || [];
    if (!items.length) return '';

    const totalCount = Math.max(items.length, Number(billData.totalCount ?? items.length));
    const visibleItems = items.slice(0, ui.billLimit);
    const remainingCount = Math.max(0, totalCount - visibleItems.length);
    const totalExp = Number(billData.totalExpenseCents || 0);
    const totalInc = Number(billData.totalIncomeCents || 0);
    const summaryRight = totalExp > 0
      ? `支出 ¥${fmtMoney(totalExp)}`
      : totalInc > 0
        ? `收入 +¥${fmtMoney(totalInc)}`
        : `共 ${totalCount} 笔`;

    // Group by date when sorted by time
    let rowsHtml = '';
    if (ui.billSort === 'TIME_DESC') {
      const groups = new Map();
      for (const r of visibleItems) {
        const key = typeof window.localTime === 'function'
          ? window.localTime(r.occurredAt).slice(0, 10)
          : new Date(Number(r.occurredAt || 0)).toISOString().slice(0, 10);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(r);
      }
      const nowMs = Date.now();
      const todayKey = typeof window.localTime === 'function' ? window.localTime(nowMs).slice(0, 10) : '';
      const yestKey = typeof window.localTime === 'function' ? window.localTime(nowMs - 86400000).slice(0, 10) : '';
      const wkNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

      rowsHtml = [...groups.entries()].map(([dayKey, dayRows]) => {
        const d = new Date(Number(dayRows[0].occurredAt || 0));
        const mmdd = `${Number(dayKey.slice(5, 7))}月${Number(dayKey.slice(8, 10))}日`;
        const rel = dayKey === todayKey ? '今天' : dayKey === yestKey ? '昨天' : (wkNames[d.getDay()] || '');
        const dayExp = dayRows.reduce((s, x) => s + (x.direction !== 'INCOME' ? Number(x.amountCents || 0) : 0), 0);
        const dayInc = dayRows.reduce((s, x) => s + (x.direction === 'INCOME' ? Number(x.amountCents || 0) : 0), 0);
        const dayCap = dayExp > 0 ? `-¥${fmtMoney(dayExp)}` : `+¥${fmtMoney(dayInc)}`;
        return `
          <div class="gs-day-bar">
            <span>${esc(mmdd)} ${esc(rel)}</span>
            <span>${dayRows.length} 笔 · ${esc(dayCap)}</span>
          </div>
          ${dayRows.map(r => renderSingleBillRow(r, activeBookName, false)).join('')}`;
      }).join('');
    } else {
      rowsHtml = visibleItems.map(r => renderSingleBillRow(r, activeBookName, true)).join('');
    }

    return `
      <section class="gs-sheet" aria-label="匹配账单明细">
        <div class="gs-sheet-head">
          <h2 class="gs-sheet-title">
            <span>账单明细</span>
            <span class="gs-micro-tag is-peach">${totalCount} 笔</span>
          </h2>
          <div style="display:flex;align-items:center;gap:.45rem">
            <span class="gs-sheet-sub">${esc(summaryRight)}</span>
            <div class="gs-mini-switch" role="group" aria-label="账单排序">
              <button type="button" data-gs-sort="TIME_DESC" aria-pressed="${String(ui.billSort === 'TIME_DESC')}">最新</button>
              <button type="button" data-gs-sort="AMOUNT_DESC" aria-pressed="${String(ui.billSort === 'AMOUNT_DESC')}">最贵</button>
            </div>
          </div>
        </div>
        ${rowsHtml}
        ${remainingCount > 0 ? `<button type="button" class="gs-dir-more" data-gs-more-bills>加载更多（剩余 ${remainingCount} 笔）▾</button>` : ''}
      </section>`;
  }

  function renderSingleBillRow(r, activeBookName, showFullDate) {
    const isIncome = r.direction === 'INCOME';
    const merchant = String(r.merchant || r.category || '未命名账单');
    const catLabel = typeof window.formatCategoryLabel === 'function'
      ? window.formatCategoryLabel(r.category || '其他', r.subCategory)
      : (r.category || '其他');
    const hasExplicitClock = r.timeExplicit !== false;
    let timeStr = '';
    if (typeof window.localTime === 'function' && r.occurredAt != null) {
      const iso = window.localTime(r.occurredAt);
      if (showFullDate) {
        timeStr = hasExplicitClock ? iso.slice(5, 16).replace('T', ' ') : iso.slice(5, 10);
      } else if (hasExplicitClock) {
        timeStr = iso.slice(11, 16);
      }
    }
    const hasImg = hasBillScreenshot(r);
    const isReimbPending = r.reimburseStatus === 'PENDING';
    const hasRefund = Boolean(r.refund && Number(r.refund.refundedCents || 0) > 0);
    const noteClean = String(r.note || '').trim();
    const srcName = resolveSourceLabel(r);
    const bookHint = (ui.allBooks && r.bookName && r.bookName !== activeBookName) ? r.bookName : srcName;

    const noteHtml = noteClean ? ' · ' + renderNoteWithTags(noteClean, ui.query) : '';

    return `
      <button type="button" class="gs-hit-row" data-gs-open-rec="${Number(r.id)}">
        <span class="gs-hit-ico">${recordIconHtml(r)}</span>
        <span class="gs-hit-copy">
          <span class="gs-hit-title">
            <span>${highlightText(merchant, ui.query)}</span>
            ${isReimbPending ? '<span class="gs-micro-tag is-mint">待报销</span>' : ''}
            ${hasImg ? `<span class="gs-micro-tag is-sky">${SVG.photo}<span>小票</span></span>` : ''}
            ${hasRefund ? '<span class="gs-micro-tag is-butter">含退款</span>' : ''}
          </span>
          <span class="gs-hit-sub">${esc(timeStr ? timeStr + ' · ' : '')}${highlightText(catLabel, ui.query)}${noteHtml}</span>
        </span>
        <span class="gs-amt-col">
          <strong class="gs-amt-val ${isIncome ? 'is-income' : (Number(r.amountCents || 0) >= 30000 ? 'is-accent' : '')}">${isIncome ? '+' : '−'}¥${esc(fmtMoney(r.amountCents))}</strong>
          <small class="gs-amt-sub">${esc(bookHint)}</small>
        </span>
      </button>`;
  }

  function renderSegmentedBar(fnTotal, objTotal, billTotal) {
    const seg = el('gs-seg-track');
    if (!seg) return;
    const rawQ = ui.query.trim();
    if (!rawQ) {
      seg.hidden = true;
      seg.innerHTML = '';
      return;
    }
    const allTotal = fnTotal + objTotal + billTotal;
    seg.hidden = false;
    seg.innerHTML = `
      <button type="button" class="gs-seg-btn" data-gs-tab="all" aria-pressed="${String(ui.tab === 'all')}">全部 <small>${allTotal}</small></button>
      <button type="button" class="gs-seg-btn" data-gs-tab="fn" aria-pressed="${String(ui.tab === 'fn')}">功能 <small>${fnTotal}</small></button>
      <button type="button" class="gs-seg-btn" data-gs-tab="obj" aria-pressed="${String(ui.tab === 'obj')}">事项 <small>${objTotal}</small></button>
      <button type="button" class="gs-seg-btn" data-gs-tab="bill" aria-pressed="${String(ui.tab === 'bill')}">账单 <small>${billTotal}</small></button>`;
  }

  function renderAll() {
    const body = el('gs-body');
    const clearBtn = el('gs-clear');
    if (!body) return;
    ui.actionMap.clear();

    const rawQ = ui.query.trim();
    if (clearBtn) clearBtn.hidden = !rawQ && !hasActiveLenses();
    renderLensStrip();

    // Case 1: Zero query and no active filter lenses -> Discovery Hub!
    if (!rawQ && !hasActiveLenses()) {
      renderSegmentedBar(0, 0, 0);
      body.innerHTML = renderDiscoveryHub();
      return;
    }

    // Case 2: Active query and/or active lenses
    const fnMatch = rawQ ? matchFunctionsAndBooks(rawQ) : { spotlight: null, items: [], allItems: [] };
    const objList = rawQ ? matchLiveObjects(rawQ) : [];
    const billData = queryBillsAndAsk();
    const billItems = billData?.items || [];

    const fnTotal = (fnMatch.allItems || []).length;
    const objTotal = objList.length;
    const billTotal = Number(billData?.totalCount ?? billItems.length);
    renderSegmentedBar(fnTotal, objTotal, billTotal);

    // If current tab has 0 hits while other tabs have hits and user didn't explicitly lock it, stay responsive
    const activeBook = getActiveBookInfo();
    const parts = [];

    if (ui.drawerOpen) {
      parts.push(renderFilterDrawer(billData ? { length: billTotal } : [], billData?.totalExpenseCents || 0));
    }

    if (ui.tab === 'fn') {
      parts.push(renderSpotlightStage(fnMatch.spotlight));
      parts.push(renderFunctionsSection(fnMatch.items, true));
    } else if (ui.tab === 'obj') {
      parts.push(renderLiveObjectsSection(objList, true));
    } else if (ui.tab === 'bill') {
      if (billData?.isAskStats) parts.push(renderTicketCard(billData.askRes, billItems));
      parts.push(renderBillsSheet(billData, activeBook.name));
    } else {
      // 'all' Omnibox Mixed View!
      if (billData?.isAskStats) {
        // Natural language question: Ticket Answer Card leads as Hero!
        parts.push(renderTicketCard(billData.askRes, billItems));
        if (fnMatch.spotlight) parts.push(renderSpotlightStage(fnMatch.spotlight));
        else if (fnMatch.items.length) parts.push(renderFunctionsSection(fnMatch.items, false));
        if (objList.length) parts.push(renderLiveObjectsSection(objList, false));
        parts.push(renderBillsSheet(billData, activeBook.name));
      } else {
        // Keyword / Function / Object / Lens Search: Spotlight -> Functions -> Live Objects -> Bills!
        if (fnMatch.spotlight) parts.push(renderSpotlightStage(fnMatch.spotlight));
        if (fnMatch.items.length) parts.push(renderFunctionsSection(fnMatch.items, false));
        if (objList.length) parts.push(renderLiveObjectsSection(objList, false));
        parts.push(renderBillsSheet(billData, activeBook.name));
      }
    }

    const html = parts.filter(Boolean).join('');
    if (!html || (fnTotal + objTotal + billTotal === 0 && !ui.drawerOpen)) {
      body.innerHTML = `
        ${ui.drawerOpen ? renderFilterDrawer([], 0) : ''}
        <div class="gs-sheet gs-empty-box" role="status">
          <strong>未找到与「${esc(rawQ || '当前筛选')}」匹配的功能、事项或账单</strong>
          <p>试试搜「微信导入」「灵动胶囊」「报销」「隐私锁」，或点选上方四维透镜放宽条件</p>
          ${(hasActiveLenses() || ui.allBooks === false) ? `
            <div style="display:flex;gap:.45rem;margin-top:.2rem">
              ${!ui.allBooks ? '<button type="button" class="gs-act-pill is-sky" data-gs-books="all">切换搜全部账本 ›</button>' : ''}
              ${hasActiveLenses() ? '<button type="button" class="gs-act-pill is-peach" data-gs-lens-reset>清空筛选条件</button>' : ''}
            </div>` : ''}
        </div>`;
      return;
    }

    body.innerHTML = html;
  }

  /* ==================== Event Delegation & Lifecycle ==================== */
  function setQueryAndSync(nextQuery, { focusInput = false, saveHistory = false } = {}) {
    ui.query = String(nextQuery || '').slice(0, 200);
    ui.tab = 'all';
    ui.removedChips = [];
    ui.forceStats = false;
    ui.billLimit = BILL_STEP;
    const input = el('gs-input');
    if (input && input.value !== ui.query) input.value = ui.query;
    if (saveHistory && ui.query.trim()) {
      saveHistoryItem({ label: ui.query.trim(), query: ui.query.trim() });
    }
    renderAll();
    if (focusInput) input?.focus({ preventScroll: true });
  }

  function bindOnce() {
    if (ui.bound) return;
    const screen = el('global-search');
    if (!screen) return;
    ui.bound = true;

    const form = el('gs-form');
    const input = el('gs-input');
    const clearBtn = el('gs-clear');
    const cancelBtn = el('gs-cancel');

    if (form) {
      form.onsubmit = e => {
        e.preventDefault();
        if (ui.query.trim()) {
          saveHistoryItem({ label: ui.query.trim(), query: ui.query.trim() });
        }
        input?.blur();
        renderAll();
      };
    }

    if (input) {
      input.addEventListener('input', () => {
        ui.query = input.value.slice(0, 200);
        ui.tab = 'all';
        ui.removedChips = [];
        ui.forceStats = false;
        ui.billLimit = BILL_STEP;
        renderAll();
      });
      input.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
          e.preventDefault();
          back();
        }
      });
    }

    if (clearBtn) {
      clearBtn.onclick = () => {
        ui.query = '';
        ui.catFilter = '';
        ui.amtFilter = '';
        ui.featFilter = '';
        ui.drawerOpen = false;
        ui.tab = 'all';
        ui.removedChips = [];
        ui.forceStats = false;
        if (input) {
          input.value = '';
          input.focus({ preventScroll: true });
        }
        renderAll();
      };
    }

    if (cancelBtn) {
      cancelBtn.onclick = () => closeSearch();
    }

    screen.addEventListener('click', e => {
      const btn = e.target.closest('button');
      if (!btn || btn.id === 'gs-clear' || btn.id === 'gs-cancel') return;
      const d = btn.dataset;

      if (d.gsAct) {
        const handler = ui.actionMap.get(d.gsAct);
        if (handler) handler(btn);
        return;
      }
      if (d.gsLens) {
        if (d.gsLens === 'books') {
          ui.allBooks = !ui.allBooks;
        } else if (ui.drawerOpen && ui.activeLens === d.gsLens) {
          ui.drawerOpen = false;
          ui.activeLens = '';
        } else {
          ui.drawerOpen = true;
          ui.activeLens = d.gsLens;
        }
        renderAll();
        return;
      }
      if ('gsDrawerClose' in d) {
        ui.drawerOpen = false;
        ui.activeLens = '';
        renderAll();
        return;
      }
      if ('gsToggleCats' in d) {
        ui.expandAllCats = !ui.expandAllCats;
        renderAll();
        return;
      }
      if (d.gsCat) {
        ui.catFilter = ui.catFilter === d.gsCat ? '' : d.gsCat;
        ui.billLimit = BILL_STEP;
        renderAll();
        return;
      }
      if (d.gsAmt) {
        ui.amtFilter = ui.amtFilter === d.gsAmt ? '' : d.gsAmt;
        ui.billLimit = BILL_STEP;
        renderAll();
        return;
      }
      if (d.gsFeat) {
        ui.featFilter = ui.featFilter === d.gsFeat ? '' : d.gsFeat;
        ui.billLimit = BILL_STEP;
        renderAll();
        return;
      }
      if ('gsLensReset' in d) {
        ui.catFilter = '';
        ui.amtFilter = '';
        ui.featFilter = '';
        ui.billLimit = BILL_STEP;
        renderAll();
        return;
      }
      if (d.gsTab) {
        ui.tab = d.gsTab;
        renderAll();
        return;
      }
      if (d.gsSwitchTab) {
        ui.tab = d.gsSwitchTab;
        screen.scrollTop = 0;
        renderAll();
        return;
      }
      if (d.gsSample) {
        setQueryAndSync(d.gsSample, { focusInput: false, saveHistory: true });
        input?.blur();
        return;
      }
      if (d.gsHistoryIdx !== undefined) {
        const item = readHistory()[Number(d.gsHistoryIdx)];
        if (item) {
          saveHistoryItem(item);
          setQueryAndSync(item.query || item.label, { focusInput: false, saveHistory: false });
        }
        return;
      }
      if ('gsClearHistory' in d) {
        clearHistory();
        return;
      }
      if ('gsToggleDir' in d) {
        ui.expandAllDir = !ui.expandAllDir;
        renderAll();
        return;
      }
      if ('gsGoPlans' in d) {
        window.go?.('plans');
        return;
      }
      if (d.gsBooks) {
        ui.allBooks = d.gsBooks === 'all';
        renderAll();
        return;
      }
      if (d.gsRemoveChip) {
        if (!ui.removedChips.includes(d.gsRemoveChip)) {
          ui.removedChips = [...ui.removedChips, d.gsRemoveChip];
          ui.forceStats = true;
          renderAll();
        }
        return;
      }
      if ('gsResetChips' in d) {
        ui.removedChips = [];
        renderAll();
        return;
      }
      if (d.gsSort) {
        ui.billSort = d.gsSort;
        renderAll();
        return;
      }
      if ('gsMoreBills' in d) {
        const nextLimit = ui.billLimit + BILL_STEP;
        if (nextLimit > ui.lastBillItems.length && ui.lastBillHasMore && ui.lastPayload) {
          const b = bridge();
          if (b?.askLedgerBills) {
            try {
              const moreRes = safeJson(b.askLedgerBills(JSON.stringify({
                ...ui.lastPayload,
                offset: ui.lastBillItems.length,
                limit: BILL_PAGE_SIZE,
              })));
              if (moreRes?.ok && Array.isArray(moreRes.items) && moreRes.items.length) {
                ui.extraItems = [...ui.extraItems, ...moreRes.items];
              }
            } catch (_) {}
          }
        }
        ui.billLimit = nextLimit;
        renderAll();
        return;
      }
      if (d.gsOpenRec) {
        const recId = Number(d.gsOpenRec);
        if (recId && typeof window.openRecord === 'function') {
          if (ui.query.trim()) saveHistoryItem({ label: ui.query.trim(), query: ui.query.trim() });
          const row = ui.lastBillItems.find(r => Number(r.id) === recId)
            || getAllRecordsCorpus().find(r => Number(r.id) === recId);
          window.openRecord(recId, { trigger: btn, summary: row });
        }
      }
    });
  }

  function open(opts = {}) {
    const screen = el('global-search');
    if (!screen) return false;
    bindOnce();

    const curPage = typeof page === 'string' ? page : 'home';
    if (opts.returnPage) {
      ui.returnPage = opts.returnPage;
    } else if (curPage && curPage !== 'global-search') {
      ui.returnPage = curPage;
    }

    const initQ = String(opts.query || '').trim().slice(0, 200);
    ui.query = initQ;
    ui.tab = opts.tab || 'all';
    ui.drawerOpen = Boolean(opts.drawerOpen);
    if (opts.resetFilters !== false && !opts.preserveFilters) {
      ui.allBooks = Boolean(opts.allBooks);
      ui.activeLens = opts.activeLens || '';
      ui.expandAllCats = false;
      ui.expandAllDir = false;
      ui.catFilter = opts.catFilter || '';
      ui.amtFilter = opts.amtFilter || '';
      ui.featFilter = opts.featFilter || '';
      ui.billSort = opts.billSort || 'TIME_DESC';
      ui.removedChips = [];
      ui.forceStats = false;
      ui.billLimit = BILL_STEP;
      ui.extraItems = [];
      ui.extraKey = '';
    }

    if (typeof window.go === 'function' && curPage !== 'global-search') {
      window.go('global-search', null, false);
    }

    const input = el('gs-input');
    if (input) input.value = ui.query;
    if (initQ) saveHistoryItem({ label: initQ, query: initQ });

    renderAll();
    screen.scrollTop = 0;

    if (!initQ && opts.autoFocus !== false) {
      setTimeout(() => {
        if (typeof page === 'string' && page === 'global-search') {
          el('gs-input')?.focus({ preventScroll: true });
        }
      }, 30);
    } else {
      el('gs-input')?.blur();
    }

    if (typeof window.remember === 'function') window.remember();
    return true;
  }

  function closeSearch() {
    const dest = ui.returnPage && ui.returnPage !== 'global-search' ? ui.returnPage : 'home';
    el('gs-input')?.blur();
    if (typeof window.go === 'function') window.go(dest, null, false);
    return true;
  }

  function back() {
    if (el('sheet')?.open) {
      window.closeSheet?.();
      return true;
    }
    if (ui.drawerOpen) {
      ui.drawerOpen = false;
      renderAll();
      return true;
    }
    if (ui.query.trim() || hasActiveLenses()) {
      ui.query = '';
      ui.catFilter = '';
      ui.amtFilter = '';
      ui.featFilter = '';
      ui.tab = 'all';
      ui.removedChips = [];
      ui.forceStats = false;
      const input = el('gs-input');
      if (input) input.value = '';
      renderAll();
      return true;
    }
    return closeSearch();
  }

  function state() {
    return {
      returnPage: ui.returnPage,
      query: ui.query,
      tab: ui.tab,
      allBooks: ui.allBooks,
      catFilter: ui.catFilter,
      amtFilter: ui.amtFilter,
      featFilter: ui.featFilter,
      billSort: ui.billSort,
    };
  }

  function restore(saved) {
    if (!el('global-search')) return;
    bindOnce();
    ui.returnPage = saved?.returnPage && saved.returnPage !== 'global-search' ? saved.returnPage : 'home';
    ui.query = String(saved?.query || '');
    ui.tab = saved?.tab || 'all';
    ui.allBooks = Boolean(saved?.allBooks);
    ui.catFilter = saved?.catFilter || '';
    ui.amtFilter = saved?.amtFilter || '';
    ui.featFilter = saved?.featFilter || '';
    ui.billSort = saved?.billSort || 'TIME_DESC';
    if (typeof window.go === 'function') window.go('global-search', null, false);
    const input = el('gs-input');
    if (input) input.value = ui.query;
    renderAll();
  }

  function refreshPage() {
    ui.extraItems = [];
    ui.extraKey = '';
    ui.nativePopularTags = null;
    ui.nativePopularTagsKey = '';
    if (typeof page === 'string' && page === 'global-search') {
      renderAll();
    }
  }

  return {
    open,
    back,
    close: closeSearch,
    state,
    restore,
    refresh: refreshPage,
  };
})();
