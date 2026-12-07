'use strict';

function themeTwoBudgetCenterPage(assets) {
  const backIcon = `<svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg>`;
  const slidersIcon = `<svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#backup-sliders"/></svg>`;
  return `
  <section id="budget-center" class="screen app budget-center-page" aria-labelledby="budget-center-title">
    <header class="bc-header">
      <button type="button" id="budget-center-back" class="bc-back-btn" aria-label="返回">${backIcon}</button>
      <h1 id="budget-center-title" tabindex="-1">预算中心</h1>
      <div class="bc-header-side">
        <button type="button" id="budget-center-today" class="bc-today-btn" hidden>回本月</button>
        <button type="button" id="budget-center-rules" class="bc-rules-btn" aria-haspopup="dialog" aria-label="预算规则与提醒">
          ${slidersIcon}<span>规则</span><i class="bc-rules-dot" id="budget-center-rules-dot" hidden></i>
        </button>
      </div>
    </header>
    <div id="budget-center-body" class="bc-body"></div>
  </section>`;
}

window.ThemeTwoBudget = (() => {
  const VALID_MONTH = /^(?:20[0-9]{2}|2100)-(?:0[1-9]|1[0-2])$/;
  const MAX_AMOUNT = 99_999_999_999;
  const POPULAR_CATEGORIES = ['餐饮', '交通', '购物', '日用', '娱乐', '居住'];
  const TOTAL_PRESETS = [300000, 500000, 800000, 1200000];
  const LIMIT_PRESETS = [50000, 100000, 200000, 300000];
  const TONE_NAMES = ['peach', 'sky', 'mint', 'butter', 'lavender'];
  const VALID_TABS = new Set(['envelopes', 'rhythm', 'bills']);
  const VALID_CHART_MODES = new Set(['daily', 'cumulative']);
  const VALID_BILL_FILTERS = new Set(['all', 'counted', 'excluded', 'fixed']);

  const ui = {
    month: '',
    book: '',
    tab: 'envelopes',
    chartMode: 'daily',
    billFilter: 'all',
    selectedChartDay: 0,
    returnPage: 'home',
    returnTriggerSelector: '',
    pendingCarryForward: false,
    pendingWarnAt80: true,
    budgetData: null,
    safeData: null,
    heatmapData: null,
    reviewData: null,
    paymentsData: [],
    recordsCache: null,
    historyCache: new Map(),
    error: '',
  };

  function el(id) { return document.getElementById(id); }
  function assetsRoot() { return window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/'; }

  function esc(val) {
    if (typeof window.escapeText === 'function') return window.escapeText(val);
    return String(val ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function currentMonthIso() {
    if (typeof window.localMonth === 'function') return window.localMonth(Date.now());
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  function todayIso() {
    if (typeof window.localTime === 'function') return window.localTime(Date.now()).slice(0, 10);
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function fmtMoney(cents) {
    const abs = Math.abs(Number(cents || 0));
    if (typeof window.money === 'function') return window.money(abs);
    return (abs / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function fmtCompactYuan(cents) {
    if (typeof window.planCurrency === 'function') {
      return (Number(cents || 0) < 0 ? '−' : '') + window.planCurrency(Math.abs(Number(cents || 0)));
    }
    const n = Number(cents || 0);
    return `${n < 0 ? '−' : ''}¥${fmtMoney(n).replace(/\.00$/, '')}`;
  }

  function fmtShortK(cents) {
    const abs = Math.abs(Number(cents || 0));
    const sign = Number(cents || 0) < 0 ? '−' : '';
    if (abs >= 1_000_000) {
      return `${sign}¥${(abs / 1_000_000).toFixed(1).replace(/\.0$/, '')}w`;
    }
    if (abs >= 100_000) {
      return `${sign}¥${(abs / 100_000).toFixed(1).replace(/\.0$/, '')}k`;
    }
    if (abs >= 10_000) {
      return `${sign}¥${Math.round(abs / 100)}`;
    }
    return fmtCompactYuan(cents);
  }

  function fmtSplitYuanHtml(cents, sign = '') {
    const abs = Math.abs(Number(cents || 0));
    const full = fmtMoney(abs);
    const dot = full.indexOf('.');
    const intPart = dot >= 0 ? full.slice(0, dot) : full;
    const decPart = dot >= 0 ? full.slice(dot) : '';
    const prefix = sign || (Number(cents || 0) < 0 ? '−' : '');
    return `<span class="bc-fig-sym">${prefix}¥</span><span class="bc-fig-int">${esc(intPart)}</span>${decPart ? `<span class="bc-fig-dec">${esc(decPart)}</span>` : ''}`;
  }

  function toInputYuan(cents) {
    if (typeof window.planInputMoney === 'function') return window.planInputMoney(cents);
    return (Number(cents || 0) / 100).toFixed(2).replace(/\.00$/, '');
  }

  function shiftMonth(ym, delta) {
    const [y, m] = String(ym || currentMonthIso()).split('-').map(Number);
    const moved = (y - 2000) * 12 + (m - 1) + delta;
    const clamped = Math.max(0, Math.min(1211, moved));
    const ny = 2000 + Math.floor(clamped / 12);
    const nm = (clamped % 12) + 1;
    return `${ny}-${String(nm).padStart(2, '0')}`;
  }

  function daysInYearMonth(ym) {
    const [y, m] = String(ym || currentMonthIso()).split('-').map(Number);
    return new Date(y, m, 0).getDate();
  }

  function activeBookName() {
    try {
      if (window.LedgerBooks?.activeBookName) return window.LedgerBooks.activeBookName();
      if (window.__ledgerBookSnapshot?.activeBookName) return window.__ledgerBookSnapshot.activeBookName;
    } catch (_) {}
    return '';
  }

  function isNonDefaultBook() {
    try {
      if (window.__ledgerBookSnapshot?.activeBookUid) return true;
      if (typeof ledgerView !== 'undefined' && ledgerView?.activeBookUid) return true;
    } catch (_) {}
    return false;
  }

  function activeBookDbName() {
    try {
      if (typeof planOverview === 'function' && planOverview()?.book) return planOverview().book;
      if (typeof ledgerView !== 'undefined' && ledgerView?.summary?.plans?.book) return ledgerView.summary.plans.book;
    } catch (_) {}
    return 'default';
  }

  function bridgeObj() {
    return (typeof native !== 'undefined' && native) || window.LedgerNative || null;
  }

  function rememberTriggerSelector(trigger) {
    if (!trigger || !(trigger instanceof Element)) return '';
    if (trigger.id) return `#${CSS.escape(trigger.id)}`;
    if (trigger.dataset?.service) return `[data-service="${CSS.escape(trigger.dataset.service)}"]`;
    return '';
  }

  function invalidateMonthCaches() {
    ui.recordsCache = null;
    ui.historyCache.clear();
  }

  function bindChrome() {
    const backBtn = el('budget-center-back');
    const todayBtn = el('budget-center-today');
    const rulesBtn = el('budget-center-rules');
    if (backBtn && !backBtn._bcBound) {
      backBtn._bcBound = true;
      backBtn.onclick = () => back();
    }
    if (todayBtn && !todayBtn._bcBound) {
      todayBtn._bcBound = true;
      todayBtn.onclick = () => jumpToCurrentMonth();
    }
    if (rulesBtn && !rulesBtn._bcBound) {
      rulesBtn._bcBound = true;
      rulesBtn.onclick = () => openRulesSheet();
    }
    if (!window._bcVisibilityBound) {
      window._bcVisibilityBound = true;
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && typeof page === 'string' && page === 'budget-center') refreshPage();
      });
    }
  }

  function isBudgetNotifAllowed() {
    if (ui.budgetData && ui.budgetData.notificationsAllowed === false) return false;
    const b = bridgeObj();
    if (b && typeof b.savingsNotificationAllowed === 'function') {
      try { return Boolean(b.savingsNotificationAllowed()); } catch (_) {}
    }
    return true;
  }

  function getPlansOverviewSafe() {
    try {
      if (typeof planOverview === 'function') return planOverview();
      if (typeof window.planOverview === 'function') return window.planOverview();
    } catch (_) {}
    if (typeof ledgerView !== 'undefined' && ledgerView?.summary?.plans) return ledgerView.summary.plans;
    return null;
  }

  function syncChromeState() {
    const todayBtn = el('budget-center-today');
    const rulesBtn = el('budget-center-rules');
    const rulesDot = el('budget-center-rules-dot');
    const nowYm = currentMonthIso();
    if (todayBtn) todayBtn.hidden = ui.month === nowYm || !ui.budgetData;
    if (rulesBtn) rulesBtn.hidden = !ui.budgetData;
    if (rulesDot) {
      const warnOn = ui.budgetData && (ui.budgetData.amount !== null && ui.budgetData.amount !== undefined
        ? Boolean(ui.budgetData.warnAt80)
        : ui.pendingWarnAt80);
      rulesDot.hidden = !(warnOn && !isBudgetNotifAllowed());
    }
  }

  function buildFallbackData(ym) {
    const plans = (typeof ledgerView !== 'undefined' && ledgerView?.summary?.plans) || {};
    const book = plans.book || 'default';
    const allRecords = Array.isArray(typeof records !== 'undefined' ? records : null) ? records : [];
    const monthPrefix = `${ym}-`;
    const monthPostedExpenses = allRecords.filter(r => {
      if (!r || r.direction !== 'EXPENSE' || r.state !== 'POSTED') return false;
      const iso = typeof window.localTime === 'function' ? window.localTime(r.occurredAt) : '';
      return iso.startsWith(monthPrefix);
    });
    const monthExpRecords = monthPostedExpenses.filter(r => !r.excludeFromBudget && r.reimburseStatus !== 'REIMBURSED');
    const excludedRecords = monthPostedExpenses.filter(r => r.excludeFromBudget);

    const byCat = new Map();
    const byDay = new Map();
    const countByDay = new Map();
    let spent = 0;
    for (const r of monthExpRecords) {
      const amt = Number(r.amountCents || 0);
      spent += amt;
      const cat = r.category || '其他';
      byCat.set(cat, (byCat.get(cat) || 0) + amt);
      const iso = typeof window.localTime === 'function' ? window.localTime(r.occurredAt) : '';
      const d = Number(iso.slice(8, 10) || 1);
      byDay.set(d, (byDay.get(d) || 0) + amt);
      countByDay.set(d, (countByDay.get(d) || 0) + 1);
    }
    const excludedCents = excludedRecords.reduce((s, r) => s + Number(r.amountCents || 0), 0);
    const dim = daysInYearMonth(ym);
    const today = todayIso();
    const nowYm = today.slice(0, 7);
    const todayDay = Number(today.slice(8, 10));
    const amount = plans.month === ym && plans.budget !== undefined ? plans.budget : null;
    const effectiveSpent = plans.month === ym && plans.budgetSpent !== undefined ? plans.budgetSpent : spent;

    const cells = Array.from({ length: dim }, (_, idx) => {
      const day = idx + 1;
      const date = `${ym}-${String(day).padStart(2, '0')}`;
      const isToday = ym === nowYm && day === todayDay;
      const isFuture = ym > nowYm || (ym === nowYm && day > todayDay);
      return {
        day,
        date,
        expenseCents: byDay.get(day) || 0,
        recordCount: countByDay.get(day) || 0,
        isToday,
        isFuture,
        scheduledExpenseCents: 0,
      };
    });

    const elapsedDays = ym < nowYm ? dim : ym > nowYm ? 0 : todayDay;
    const remDays = ym === nowYm ? Math.max(1, dim - todayDay + 1) : dim;
    const remaining = amount != null ? amount - effectiveSpent : 0;
    const todaySpent = byDay.get(todayDay) || 0;
    const beforeToday = Math.max(0, effectiveSpent - todaySpent);
    const payments = Array.isArray(plans.payments) && plans.month === ym ? plans.payments : [];
    const unpaidFixed = payments
      .filter(p => !p.paid && p.planDirection !== 'INCOME')
      .reduce((s, p) => s + Number(p.amount || 0), 0);
    const poolAfterFixed = Math.max(0, (amount || 0) - beforeToday - unpaidFixed);
    const allowance = amount != null ? Math.floor(poolAfterFixed / remDays) : 0;
    const todayRem = amount != null ? allowance - todaySpent : 0;

    return {
      budgetData: {
        ok: true,
        amount,
        carryForward: false,
        warnAt80: true,
        limits: [],
        expenses: [...byCat.entries()].map(([name, amt]) => ({ name, amount: amt })).sort((a, b) => b.amount - a.amount),
        spent: effectiveSpent,
        excludedCount: excludedRecords.length,
        excludedCents,
        installmentAmortization: plans.installmentAmortization || { activeCount: 0, monthDueCents: 0, budgetDeltaCents: 0 },
      },
      safeData: {
        ok: true,
        month: ym,
        isCurrentMonth: ym === nowYm,
        configured: amount != null,
        state: amount == null ? 'UNCONFIGURED' : remaining < 0 ? 'MONTH_EXHAUSTED' : todayRem < 0 ? 'TODAY_OVER' : 'COMFORTABLE',
        monthBudgetCents: amount || 0,
        spentBeforeTodayCents: beforeToday,
        todaySpentCents: todaySpent,
        unpaidFixedExpenseCents: unpaidFixed,
        remainingPoolAfterFixedCents: poolAfterFixed,
        remainingDaysIncludingToday: remDays,
        todayAllowanceCents: allowance,
        todayRemainingCents: todayRem,
        tomorrowProjectedAllowanceCents: allowance,
      },
      heatmapData: {
        ok: true,
        month: ym,
        daysInMonth: dim,
        totalExpenseCents: spent + excludedCents,
        elapsedDays,
        zeroSpendDays: cells.filter(c => !c.isFuture && c.expenseCents === 0).length,
        cells,
      },
      reviewData: null,
      paymentsData: payments,
      book,
    };
  }

  function loadMonthData(ym) {
    const b = bridgeObj();
    const book = activeBookDbName();
    ui.book = book;
    ui.error = '';
    ui.recordsCache = null;

    if (!b || typeof b.monthlyBudget !== 'function') {
      const fb = buildFallbackData(ym);
      ui.book = fb.book;
      ui.budgetData = fb.budgetData;
      ui.safeData = fb.safeData;
      ui.heatmapData = fb.heatmapData;
      ui.reviewData = fb.reviewData;
      ui.paymentsData = fb.paymentsData;
      return true;
    }

    try {
      const budgetRes = JSON.parse(b.monthlyBudget(book, ym));
      if (!budgetRes?.ok) throw Error(budgetRes?.error || '预算读取失败，请重试');
      ui.budgetData = budgetRes;
    } catch (err) {
      ui.budgetData = null;
      ui.safeData = null;
      ui.heatmapData = null;
      ui.reviewData = null;
      ui.paymentsData = [];
      ui.error = err.message || '预算读取失败，请重试';
      return false;
    }

    ui.safeData = null;
    if (typeof b.safeToSpendOverview === 'function') {
      try {
        const res = JSON.parse(b.safeToSpendOverview(ym));
        if (res?.ok) ui.safeData = res;
      } catch (_) {}
    }

    ui.heatmapData = null;
    if (typeof b.calendarCashflowHeatmap === 'function') {
      try {
        const res = JSON.parse(b.calendarCashflowHeatmap(ym));
        if (res?.ok) ui.heatmapData = res;
      } catch (_) {}
    }

    ui.reviewData = null;
    if (typeof b.monthlyFinancialReview === 'function') {
      try {
        const res = JSON.parse(b.monthlyFinancialReview(ym));
        if (res?.ok) ui.reviewData = res;
      } catch (_) {}
    }

    ui.paymentsData = [];
    if (typeof b.planPaymentMonth === 'function') {
      try {
        const res = JSON.parse(b.planPaymentMonth(book, ym));
        if (res?.ok && Array.isArray(res.payments)) ui.paymentsData = res.payments;
      } catch (_) {}
    } else {
      const ov = getPlansOverviewSafe();
      if (ov?.month === ym && Array.isArray(ov.payments)) ui.paymentsData = ov.payments;
    }

    return true;
  }

  function ensureMonthExpenseRecords(loadMore = false) {
    const cacheKey = `${ui.book || 'default'}:${ui.month}:${ui.billFilter}`;
    const b = bridgeObj();
    const isExcludedView = ui.billFilter === 'excluded';

    if (!loadMore && ui.recordsCache && ui.recordsCache.key === cacheKey) {
      return ui.recordsCache;
    }

    const prev = loadMore && ui.recordsCache && ui.recordsCache.key === cacheKey
      ? ui.recordsCache
      : { key: cacheKey, list: [], offset: 0, hasMore: false, error: '' };

    if (!b || typeof b.categoryRecords !== 'function') {
      const allRecords = Array.isArray(typeof records !== 'undefined' ? records : null) ? records : [];
      const prefix = `${ui.month}-`;
      const list = allRecords.filter(r => {
        if (!r || r.direction !== 'EXPENSE' || r.state !== 'POSTED') return false;
        const iso = typeof window.localTime === 'function' ? window.localTime(r.occurredAt) : '';
        if (!iso.startsWith(prefix)) return false;
        if (isExcludedView) return Boolean(r.excludeFromBudget);
        return true;
      }).sort((a, b2) => Number(b2.occurredAt || 0) - Number(a.occurredAt || 0));
      ui.recordsCache = { key: cacheKey, list, offset: list.length, hasMore: false, error: '' };
      return ui.recordsCache;
    }

    try {
      let res;
      if (isExcludedView && typeof b.budgetExcludedRecords === 'function') {
        res = JSON.parse(b.budgetExcludedRecords(ui.book || activeBookDbName(), ui.month, prev.offset));
      } else {
        res = JSON.parse(b.categoryRecords(ui.month, '', 'EXPENSE', prev.offset));
      }
      if (!res?.ok) throw Error(res?.error || '账单明细读取失败');
      const rawRows = Array.isArray(res.records) ? res.records : [];
      const postedRows = rawRows.filter(r => r && r.state === 'POSTED' && r.direction === 'EXPENSE');
      const merged = loadMore ? [...prev.list, ...postedRows] : postedRows;
      ui.recordsCache = {
        key: cacheKey,
        list: merged,
        offset: prev.offset + rawRows.length,
        hasMore: Boolean(res.hasMore),
        error: '',
      };
    } catch (err) {
      ui.recordsCache = {
        key: cacheKey,
        list: prev.list,
        offset: prev.offset,
        hasMore: false,
        error: err.message || '账单明细读取失败',
      };
    }
    return ui.recordsCache;
  }

  function loadHistorySeries(anchorYm) {
    const b = bridgeObj();
    const book = ui.book || activeBookDbName();
    const months = [];
    for (let i = -5; i <= 0; i++) {
      months.push(shiftMonth(anchorYm, i));
    }

    return months.map(ym => {
      const key = `${book}:${ym}`;
      if (ym === ui.month && ui.budgetData) {
        const snap = {
          ym,
          amount: ui.budgetData.amount,
          spent: Number(ui.budgetData.spent || 0),
          warnAt80: Boolean(ui.budgetData.warnAt80),
        };
        ui.historyCache.set(key, snap);
        return snap;
      }
      if (ui.historyCache.has(key)) return ui.historyCache.get(key);

      let snap = { ym, amount: null, spent: 0, warnAt80: true };
      if (b && typeof b.monthlyBudget === 'function') {
        try {
          const res = JSON.parse(b.monthlyBudget(book, ym));
          if (res?.ok) {
            snap = {
              ym,
              amount: res.amount,
              spent: Number(res.spent || 0),
              warnAt80: Boolean(res.warnAt80),
            };
          }
        } catch (_) {}
      } else {
        const fb = buildFallbackData(ym);
        snap = {
          ym,
          amount: fb.budgetData.amount,
          spent: Number(fb.budgetData.spent || 0),
          warnAt80: Boolean(fb.budgetData.warnAt80),
        };
      }
      ui.historyCache.set(key, snap);
      return snap;
    });
  }

  const CATEGORY_TIER_MAP = {
    '交通': [10000, 20000, 30000, 50000],
    '通讯': [10000, 20000, 30000, 50000],
    '餐饮': [50000, 80000, 120000, 200000],
    '购物': [50000, 80000, 120000, 200000],
    '日用': [20000, 40000, 60000, 100000],
    '娱乐': [20000, 40000, 60000, 100000],
    '医疗': [20000, 40000, 60000, 100000],
    '人情': [20000, 40000, 60000, 100000],
  };

  function smartCategoryPresets(name, prevCatSpent) {
    const base = CATEGORY_TIER_MAP[name] || LIMIT_PRESETS;
    if (prevCatSpent > 0) {
      const tiers = base.filter(c => Math.abs(c - prevCatSpent) >= 5000).slice(0, 3);
      return [
        { cents: prevCatSpent, label: `上月 ${fmtCompactYuan(prevCatSpent)}`, isRef: true },
        ...tiers.map(c => ({ cents: c, label: fmtCompactYuan(c), isRef: false })),
      ];
    }
    return base.slice(0, 4).map(c => ({ cents: c, label: fmtCompactYuan(c), isRef: false }));
  }

  function showBudgetSheet(a11yTitle, headerHtml, bodyHtml, variant) {
    if (typeof window.showSheet !== 'function') return;
    window.showSheet(a11yTitle, bodyHtml, variant);
    const titleEl = el('sheet-title');
    if (titleEl && headerHtml) titleEl.innerHTML = headerHtml;
    const sheetEl = el('sheet');
    if (sheetEl) sheetEl.dataset.planBook = ui.book || activeBookDbName();
  }

  function syncStageInputWidth(input, placeholderDigits = 1.2) {
    if (!input) return;
    const val = String(input.value || '').trim();
    const len = val ? val.length : placeholderDigits;
    const ch = Math.max(1.2, Math.min(11, len + 0.25));
    input.style.setProperty('--bc-amt-ch', String(ch));
  }

  function bindPresetButtons(form, input, onMatchChange) {
    const presets = [...form.querySelectorAll('[data-preset-yuan]')];
    function syncActive() {
      const raw = input.value.trim();
      presets.forEach(btn => {
        const matched = raw !== '' && Number(raw) === Number(btn.dataset.presetYuan);
        btn.classList.toggle('is-active', matched);
        btn.setAttribute('aria-pressed', matched ? 'true' : 'false');
      });
    }
    presets.forEach(btn => {
      btn.onclick = () => {
        input.value = btn.dataset.presetYuan;
        input.removeAttribute('aria-invalid');
        syncStageInputWidth(input);
        syncActive();
        onMatchChange?.();
      };
    });
    syncStageInputWidth(input);
    syncActive();
    return syncActive;
  }

  function catArtHtml(name) {
    if (typeof ThemeTwoCategoryIcons !== 'undefined' && typeof ThemeTwoCategoryIcons.icon === 'function') {
      return `<span class="category-icon category-art" aria-hidden="true">${ThemeTwoCategoryIcons.icon(name, 'EXPENSE')}</span>`;
    }
    if (typeof window.categoryBadge === 'function') {
      return window.categoryBadge(name, 'EXPENSE');
    }
    return `<span class="category-icon" aria-hidden="true">${esc(Array.from(String(name || '其'))[0])}</span>`;
  }

  function toneForCategory(name, fallbackIdx = 0) {
    const fixed = { '餐饮': 0, '交通': 1, '购物': 4, '日用': 2, '娱乐': 3, '居住': 1 };
    const idx = Object.prototype.hasOwnProperty.call(fixed, name) ? fixed[name] : (fallbackIdx % 5);
    return { idx, name: TONE_NAMES[idx] };
  }

  function envelopeStatus(spent, limit, warnAt80) {
    if (limit <= 0) return { key: 'normal', label: '' };
    if (spent > limit) return { key: 'over', label: '已超支' };
    if (spent === limit) return { key: 'over', label: '已用完' };
    if (warnAt80 && spent * 5 >= limit * 4) return { key: 'warn', label: '近封顶' };
    return { key: 'normal', label: '' };
  }

  function computeElapsedDays() {
    const dim = daysInYearMonth(ui.month);
    const nowYm = currentMonthIso();
    if (ui.month < nowYm) return { elapsed: dim, dim, isCurrent: false, isFuture: false };
    if (ui.month > nowYm) return { elapsed: 0, dim, isCurrent: false, isFuture: true };
    const todayDay = Math.min(dim, Math.max(1, Number(todayIso().slice(8, 10) || 1)));
    return { elapsed: todayDay, dim, isCurrent: true, isFuture: false };
  }

  function buildDailyBudgetSpendMap() {
    const dim = daysInYearMonth(ui.month);
    const map = new Map();
    const countMap = new Map();
    const bd = ui.budgetData;
    const excludedCount = Number(bd?.excludedCount || 0);

    if (excludedCount > 0 || (ui.recordsCache && ui.recordsCache.key.startsWith(`${ui.book || 'default'}:${ui.month}:`))) {
      const b = bridgeObj();
      let list = [];
      let complete = false;
      if (ui.recordsCache && ui.recordsCache.key === `${ui.book || 'default'}:${ui.month}:all` && !ui.recordsCache.hasMore) {
        list = ui.recordsCache.list;
        complete = true;
      } else if (b && typeof b.categoryRecords === 'function') {
        try {
          const res = JSON.parse(b.categoryRecords(ui.month, '', 'EXPENSE', 0));
          if (res?.ok && !res.hasMore) {
            list = (res.records || []).filter(r => r && r.state === 'POSTED' && r.direction === 'EXPENSE');
            complete = true;
          }
        } catch (_) {}
      } else {
        const fb = ensureMonthExpenseRecords(false);
        list = fb.list;
        complete = true;
      }

      if (complete) {
        for (const r of list) {
          if (r.excludeFromBudget || r.reimburseStatus === 'REIMBURSED') continue;
          const iso = typeof window.localTime === 'function' ? window.localTime(r.occurredAt) : '';
          const d = Number(iso.slice(8, 10) || 0);
          if (d >= 1 && d <= dim) {
            map.set(d, (map.get(d) || 0) + Number(r.amountCents || 0));
            countMap.set(d, (countMap.get(d) || 0) + 1);
          }
        }
        return { byDay: map, countByDay: countMap, exact: true };
      }
    }

    const cells = Array.isArray(ui.heatmapData?.cells) ? ui.heatmapData.cells : [];
    for (const c of cells) {
      map.set(Number(c.day), Number(c.expenseCents || 0));
      countMap.set(Number(c.day), Number(c.recordCount || 0));
    }
    return { byDay: map, countByDay: countMap, exact: false };
  }

  function buildBurnChartData() {
    const dim = daysInYearMonth(ui.month);
    const budgetCents = Number(ui.budgetData?.amount || 0);
    const budgetSpent = Number(ui.budgetData?.spent || 0);
    const { elapsed, isFuture } = computeElapsedDays();
    const { byDay, countByDay } = buildDailyBudgetSpendMap();
    const today = todayIso();
    const nowYm = today.slice(0, 7);
    const todayDay = Number(today.slice(8, 10));

    const activeElapsed = isFuture ? 0 : Math.max(1, elapsed);
    const rawDaily = [];
    for (let d = 1; d <= dim; d++) {
      rawDaily.push({
        day: d,
        dailyCents: byDay.get(d) || 0,
        count: countByDay.get(d) || 0,
        isToday: ui.month === nowYm && d === todayDay,
        isElapsed: !isFuture && d <= activeElapsed,
      });
    }

    let rawElapsedTotal = 0;
    for (let i = 0; i < activeElapsed; i++) rawElapsedTotal += rawDaily[i].dailyCents;

    const points = [];
    let running = 0;
    for (let i = 0; i < activeElapsed; i++) {
      running += rawDaily[i].dailyCents;
      let cumulative = running;
      if (rawElapsedTotal > 0 && budgetSpent !== rawElapsedTotal) {
        cumulative = Math.round((running * budgetSpent) / rawElapsedTotal);
      } else if (rawElapsedTotal === 0 && budgetSpent > 0 && i === activeElapsed - 1) {
        cumulative = budgetSpent;
      }
      points.push({
        day: rawDaily[i].day,
        dailyCents: rawDaily[i].dailyCents,
        cumulativeCents: i === activeElapsed - 1 ? budgetSpent : cumulative,
        count: rawDaily[i].count,
        isToday: rawDaily[i].isToday,
      });
    }

    if (!ui.selectedChartDay || ui.selectedChartDay < 1 || ui.selectedChartDay > activeElapsed) {
      ui.selectedChartDay = activeElapsed > 0 ? activeElapsed : 0;
    }

    const peakCumulative = points.reduce((m, p) => Math.max(m, p.cumulativeCents), 0);
    const peakDaily = points.reduce((m, p) => Math.max(m, p.dailyCents), 0);
    const maxY = Math.max(100, budgetCents, peakCumulative);
    return { dim, elapsed: activeElapsed, isFuture, rawDaily, points, maxY, peakDaily, budgetCents, budgetSpent };
  }

  function renderDailyWaterChart(chart) {
    const W = 320;
    const H = 128;
    const padL = 8;
    const padR = 8;
    const padT = 24;
    const padB = 20;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const baseY = padT + plotH;

    const dailyRef = chart.budgetCents > 0 ? Math.round(chart.budgetCents / chart.dim) : 0;
    const dailyRefLabel = dailyRef >= 1000 ? fmtCompactYuan(Math.round(dailyRef / 100) * 100) : fmtCompactYuan(dailyRef);
    const showRefLine = dailyRef > 0 && (chart.peakDaily === 0 || chart.peakDaily >= dailyRef * 0.35);
    const maxDailyY = showRefLine
      ? Math.max(100, Math.round(Math.max(chart.peakDaily, dailyRef) * 1.15))
      : Math.max(100, Math.round(chart.peakDaily * 1.28));
    const midGridY = padT + plotH * 0.5;

    const stepW = plotW / chart.dim;
    const barW = Math.min(7.2, Math.max(3.4, stepW * 0.56));
    const xCenter = d => padL + (d - 0.5) * stepW;
    const refY = padT + (1 - Math.min(1, dailyRef / maxDailyY)) * plotH;

    const barsHtml = chart.rawDaily.map(item => {
      const cx = xCenter(item.day);
      const isSelected = item.day === ui.selectedChartDay;
      const haloHtml = isSelected
        ? `<rect x="${(cx - stepW * 0.48).toFixed(1)}" y="${padT + 2}" width="${(stepW * 0.96).toFixed(1)}" height="${plotH}" rx="4" fill="var(--t2-accent-soft)"/>`
        : '';

      if (!item.isElapsed) {
        return `${haloHtml}<circle cx="${cx.toFixed(1)}" cy="${(baseY - 2).toFixed(1)}" r="1.2" fill="var(--t2-line-strong)"/>`;
      }

      if (item.dailyCents <= 0) {
        return `${haloHtml}<circle cx="${cx.toFixed(1)}" cy="${(baseY - 2.6).toFixed(1)}" r="${isSelected ? 2.5 : 1.7}" fill="var(--t2-mint-ink)" opacity="${isSelected ? 1 : .68}"/>`;
      }

      const ratio = Math.min(1, item.dailyCents / maxDailyY);
      const barH = Math.max(6, ratio * plotH);
      const barY = baseY - barH;
      const isOverRef = dailyRef > 0 && item.dailyCents > dailyRef;
      const fill = isSelected ? 'var(--t2-accent-strong)' : isOverRef ? 'var(--t2-butter-fill)' : 'var(--t2-accent)';
      return `
        ${haloHtml}
        <rect x="${(cx - barW / 2).toFixed(1)}" y="${barY.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="${(barW / 2).toFixed(1)}" fill="${fill}"/>
      `;
    }).join('');

    const hitsHtml = chart.points.map(p => {
      const cx = xCenter(p.day);
      return `<rect class="bc-chart-hit" data-chart-day="${p.day}" x="${(cx - stepW / 2).toFixed(1)}" y="0" width="${stepW.toFixed(1)}" height="${H}" fill="transparent"/>`;
    }).join('');

    const midTickDay = Math.ceil(chart.dim / 2);
    const monthNum = Number(ui.month.slice(5, 7));

    return `
      <div class="bc-svg-wrap">
        <svg class="bc-pace-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="每日消费水位柱状图">
          <line x1="${padL}" y1="${padT.toFixed(1)}" x2="${padL + plotW}" y2="${padT.toFixed(1)}" stroke="var(--t2-line)" stroke-width="1"/>
          <line x1="${padL}" y1="${midGridY.toFixed(1)}" x2="${padL + plotW}" y2="${midGridY.toFixed(1)}" stroke="var(--t2-line)" stroke-width="1"/>
          <line x1="${padL}" y1="${baseY.toFixed(1)}" x2="${padL + plotW}" y2="${baseY.toFixed(1)}" stroke="var(--t2-line-strong)" stroke-width="1"/>
          ${showRefLine ? `
            <line x1="${padL}" y1="${refY.toFixed(1)}" x2="${padL + plotW}" y2="${refY.toFixed(1)}" stroke="var(--t2-mint-edge)" stroke-width="1.2" stroke-dasharray="3 3"/>
            <text x="${padL + plotW}" y="${Math.max(12, refY - 4).toFixed(1)}" text-anchor="end" class="bc-svg-ref-label">日均线 ${esc(dailyRefLabel)}</text>
          ` : dailyRef > 0 ? `
            <text x="${padL + plotW}" y="${(padT - 7).toFixed(1)}" text-anchor="end" class="bc-svg-ref-label">峰值 ${esc(fmtCompactYuan(chart.peakDaily))} · 预算日均 ${esc(dailyRefLabel)}</text>
          ` : ''}
          ${barsHtml}
          <text x="${xCenter(1).toFixed(1)}" y="${H - 4}" text-anchor="start" class="bc-svg-axis-label">${monthNum}/1</text>
          <text x="${xCenter(midTickDay).toFixed(1)}" y="${H - 4}" text-anchor="middle" class="bc-svg-axis-label">${monthNum}/${midTickDay}</text>
          <text x="${xCenter(chart.dim).toFixed(1)}" y="${H - 4}" text-anchor="end" class="bc-svg-axis-label">${monthNum}/${chart.dim}</text>
          ${hitsHtml}
        </svg>
      </div>`;
  }

  function renderBurnChartSvg(chart) {
    const W = 320;
    const H = 128;
    const padL = 4;
    const padR = 38;
    const padT = 18;
    const padB = 20;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const xFor = day => padL + ((day - 1) / Math.max(1, chart.dim - 1)) * plotW;
    const yFor = cents => padT + (1 - Math.min(1, Math.max(0, cents / chart.maxY))) * plotH;

    const budgetY = yFor(chart.budgetCents);
    const midY = yFor(chart.budgetCents / 2);
    const baseY = padT + plotH;

    const idealStart = `${xFor(1).toFixed(1)},${baseY.toFixed(1)}`;
    const idealEnd = `${xFor(chart.dim).toFixed(1)},${budgetY.toFixed(1)}`;

    let areaPath = '';
    let linePath = '';
    if (chart.points.length > 0) {
      const coords = chart.points.map(p => [xFor(p.day), yFor(p.cumulativeCents)]);
      linePath = coords.map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
      const firstX = coords[0][0].toFixed(1);
      const lastX = coords[coords.length - 1][0].toFixed(1);
      areaPath = `${linePath} L${lastX},${baseY.toFixed(1)} L${firstX},${baseY.toFixed(1)} Z`;
    }

    const selected = chart.points.find(p => p.day === ui.selectedChartDay) || chart.points[chart.points.length - 1] || null;
    const selX = selected ? xFor(selected.day) : 0;
    const selY = selected ? yFor(selected.cumulativeCents) : 0;
    const idealAtSel = selected ? Math.round((chart.budgetCents * selected.day) / chart.dim) : 0;
    const idealSelY = selected ? yFor(idealAtSel) : 0;

    const hitColumns = chart.points.map(p => {
      const cx = xFor(p.day);
      const colW = Math.max(7, plotW / chart.dim);
      return `<rect class="bc-chart-hit" data-chart-day="${p.day}" x="${(cx - colW / 2).toFixed(1)}" y="${padT}" width="${colW.toFixed(1)}" height="${plotH}" fill="transparent"/>`;
    }).join('');

    const midTickDay = Math.ceil(chart.dim / 2);
    const monthNum = Number(ui.month.slice(5, 7));

    return `
      <div class="bc-svg-wrap">
        <svg class="bc-pace-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="本月累计支出与理想匀速预算对比图">
          <defs>
            <linearGradient id="bc-area-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style="stop-color:var(--t2-accent);stop-opacity:.28"/>
              <stop offset="100%" style="stop-color:var(--t2-accent-soft);stop-opacity:.04"/>
            </linearGradient>
          </defs>
          <g class="bc-svg-legend" aria-hidden="true">
            <line x1="${padL}" y1="7" x2="${padL + 11}" y2="7" stroke="var(--t2-accent)" stroke-width="2" stroke-linecap="round"/>
            <text x="${padL + 15}" y="9.5" class="bc-svg-axis-label">实际</text>
            ${chart.budgetCents > 0 ? `
              <line x1="${padL + 42}" y1="7" x2="${padL + 53}" y2="7" stroke="var(--t2-faint)" stroke-width="1.4" stroke-dasharray="3 2"/>
              <text x="${padL + 57}" y="9.5" class="bc-svg-axis-label">匀速</text>
              <line x1="${padL + 84}" y1="7" x2="${padL + 95}" y2="7" stroke="var(--t2-accent-border)" stroke-width="1.2" stroke-dasharray="2 2"/>
              <text x="${padL + 99}" y="9.5" class="bc-svg-axis-label">上限</text>
            ` : ''}
          </g>
          ${chart.budgetCents > 0 ? `<line x1="${padL}" y1="${budgetY.toFixed(1)}" x2="${padL + plotW}" y2="${budgetY.toFixed(1)}" stroke="var(--t2-accent-border)" stroke-width="1" stroke-dasharray="3 3"/>` : ''}
          <line x1="${padL}" y1="${midY.toFixed(1)}" x2="${padL + plotW}" y2="${midY.toFixed(1)}" stroke="var(--t2-line)" stroke-width="1"/>
          <line x1="${padL}" y1="${baseY.toFixed(1)}" x2="${padL + plotW}" y2="${baseY.toFixed(1)}" stroke="var(--t2-line-strong)" stroke-width="1"/>
          ${chart.budgetCents > 0 ? `<polyline points="${idealStart} ${idealEnd}" fill="none" stroke="var(--t2-faint)" stroke-width="1.4" stroke-dasharray="4 3"/>` : ''}
          ${areaPath ? `<path d="${areaPath}" fill="url(#bc-area-grad)"/>` : ''}
          ${linePath ? `<path d="${linePath}" fill="none" stroke="var(--t2-accent)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
          ${selected ? `
            <line x1="${selX.toFixed(1)}" y1="${padT}" x2="${selX.toFixed(1)}" y2="${baseY.toFixed(1)}" stroke="var(--t2-accent-border)" stroke-width="1"/>
            ${chart.budgetCents > 0 ? `<circle cx="${selX.toFixed(1)}" cy="${idealSelY.toFixed(1)}" r="2.6" fill="var(--t2-surface)" stroke="var(--t2-muted)" stroke-width="1.3"/>` : ''}
            <circle cx="${selX.toFixed(1)}" cy="${selY.toFixed(1)}" r="4.2" fill="var(--t2-accent)" stroke="var(--t2-surface)" stroke-width="1.8"/>
          ` : ''}
          <text x="${W - 2}" y="${(chart.budgetCents > 0 ? budgetY + 3 : padT + 6).toFixed(1)}" text-anchor="end" class="bc-svg-axis-right">${esc(fmtShortK(chart.maxY))}</text>
          <text x="${W - 2}" y="${(baseY + 2).toFixed(1)}" text-anchor="end" class="bc-svg-axis-right">¥0</text>
          <text x="${xFor(1).toFixed(1)}" y="${H - 4}" text-anchor="start" class="bc-svg-axis-label">${monthNum}/1</text>
          <text x="${xFor(midTickDay).toFixed(1)}" y="${H - 4}" text-anchor="middle" class="bc-svg-axis-label">${monthNum}/${midTickDay}</text>
          <text x="${xFor(chart.dim).toFixed(1)}" y="${H - 4}" text-anchor="end" class="bc-svg-axis-label">${monthNum}/${chart.dim}</text>
          ${hitColumns}
        </svg>
      </div>`;
  }

  function renderChartInspectorText(chart) {
    if (chart.isFuture || !chart.points.length) {
      return `<span>该月尚未开始</span><span>${chart.budgetCents > 0 ? `按 ${chart.dim} 天均摊` : '等待开启记账'}</span>`;
    }
    const sel = chart.points.find(p => p.day === ui.selectedChartDay) || chart.points[chart.points.length - 1];
    const monthNum = Number(ui.month.slice(5, 7));
    const countNote = sel.count > 0 ? ` (${sel.count}笔)` : '';
    let rightText = `累计 ¥${fmtMoney(sel.cumulativeCents)}`;
    if (chart.budgetCents > 0) {
      const idealAtSel = Math.round((chart.budgetCents * sel.day) / chart.dim);
      const diff = idealAtSel - sel.cumulativeCents;
      rightText = diff >= 0 ? `较匀速省 ${fmtCompactYuan(diff)}` : `较匀速超 ${fmtCompactYuan(Math.abs(diff))}`;
    }
    return `<span><b>${monthNum}月${sel.day}日</b> 当日支 ${fmtCompactYuan(sel.dailyCents)}${countNote} · 累计 ${fmtCompactYuan(sel.cumulativeCents)}</span><span class="bc-inspect-badge">${esc(rightText)}</span>`;
  }

  function buildDualRingGaugeSvg(amount, spent, fixedCents, timePct, isFuture, isOver, warnAt80) {
    const rOuter = 40;
    const rInner = 27.5;
    const C1 = 2 * Math.PI * rOuter;
    const C2 = 2 * Math.PI * rInner;

    const spentRatio = amount > 0 ? Math.min(1, Math.max(0, spent / amount)) : 0;
    const fixedRatio = amount > 0 && !isOver ? Math.min(Math.max(0, 1 - spentRatio), fixedCents / amount) : 0;
    const availRatio = amount > 0 && !isOver ? Math.max(0, 1 - spentRatio - fixedRatio) : 0;

    let spentSlot = 0;
    let fixedSlot = 0;
    let availSlot = 0;

    if (isOver) {
      spentSlot = C1;
    } else {
      const segs = [
        { key: 'spent', active: spent > 0, raw: spentRatio * C1 },
        { key: 'fixed', active: fixedCents > 0 && fixedRatio > 0, raw: fixedRatio * C1 },
        { key: 'avail', active: availRatio > 0 || (spent === 0 && fixedCents === 0), raw: (availRatio > 0 ? availRatio : 1) * C1 },
      ].filter(s => s.active);

      const minSlot = segs.length > 1 ? 13 : C1;
      for (const s of segs) s.slot = segs.length > 1 ? Math.max(minSlot, s.raw) : C1;
      const sumSlots = segs.reduce((acc, s) => acc + s.slot, 0);
      if (sumSlots > C1 + 0.01) {
        let excess = sumSlots - C1;
        const sorted = [...segs].sort((a, b) => b.slot - a.slot);
        for (const s of sorted) {
          const room = Math.max(0, s.slot - minSlot);
          const take = Math.min(room, excess);
          s.slot -= take;
          excess -= take;
          if (excess <= 0.01) break;
        }
      }
      spentSlot = segs.find(s => s.key === 'spent')?.slot || 0;
      fixedSlot = segs.find(s => s.key === 'fixed')?.slot || 0;
      availSlot = segs.find(s => s.key === 'avail')?.slot || 0;
    }

    const activeCount = (spentSlot > 0 ? 1 : 0) + (fixedSlot > 0 ? 1 : 0) + (availSlot > 0 ? 1 : 0);
    const padEach = activeCount > 1 ? 12 : 0;
    const halfPad = padEach / 2;

    const drawSpent = spentSlot > 0 ? Math.max(0.8, spentSlot - padEach) : 0;
    const drawFixed = fixedSlot > 0 ? Math.max(0.8, fixedSlot - padEach) : 0;
    const drawAvail = availSlot > 0 ? Math.max(0.8, availSlot - padEach) : 0;

    const spentOffset = -halfPad;
    const fixedOffset = -(spentSlot + halfPad);
    const availOffset = -(spentSlot + fixedSlot + halfPad);

    const timeLen = isFuture ? 0 : (Math.min(100, Math.max(0, timePct)) / 100) * C2;
    const spentColor = isOver ? 'var(--t2-danger)' : (warnAt80 && spent * 5 >= amount * 4) ? 'var(--t2-butter-fill)' : 'var(--t2-accent)';

    const remPct = amount > 0 ? Math.max(0, ((amount - spent) * 100) / amount) : 0;
    const remMainText = isOver
      ? '超支'
      : isFuture
        ? '待启'
        : remPct >= 99.5 && spent > 0
          ? '余99%'
          : `余${Math.round(remPct)}%`;
    const subText = isFuture ? '未开始' : `月进度${timePct}%`;

    return `
      <svg class="bc-gauge-svg" viewBox="0 0 104 104" aria-hidden="true">
        <defs>
          <linearGradient id="bc-mint-ring" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" style="stop-color:#4cc793"/>
            <stop offset="100%" style="stop-color:#237855"/>
          </linearGradient>
        </defs>
        <g transform="rotate(-90 52 52)">
          <circle cx="52" cy="52" r="${rOuter}" fill="none" stroke="var(--t2-track)" stroke-width="9.5"/>
          ${drawAvail > 0 ? `<circle cx="52" cy="52" r="${rOuter}" fill="none" stroke="url(#bc-mint-ring)" stroke-width="9.5" stroke-linecap="round" stroke-dasharray="${drawAvail.toFixed(2)} ${C1.toFixed(2)}" stroke-dashoffset="${availOffset.toFixed(2)}"/>` : ''}
          ${drawFixed > 0 ? `<circle cx="52" cy="52" r="${rOuter}" fill="none" stroke="var(--t2-sky-ink)" stroke-width="9.5" stroke-linecap="round" stroke-dasharray="${drawFixed.toFixed(2)} ${C1.toFixed(2)}" stroke-dashoffset="${fixedOffset.toFixed(2)}"/>` : ''}
          ${drawSpent > 0 ? `<circle cx="52" cy="52" r="${rOuter}" fill="none" stroke="${spentColor}" stroke-width="9.5" stroke-linecap="round" stroke-dasharray="${drawSpent.toFixed(2)} ${C1.toFixed(2)}" stroke-dashoffset="${spentOffset.toFixed(2)}"/>` : ''}
          <circle cx="52" cy="52" r="${rInner}" fill="none" stroke="var(--t2-line)" stroke-width="3.2" stroke-dasharray="2.5 3.5"/>
          ${timeLen > 0 ? `<circle cx="52" cy="52" r="${rInner}" fill="none" stroke="var(--t2-ink-2)" stroke-opacity=".42" stroke-width="3.2" stroke-linecap="round" stroke-dasharray="${timeLen.toFixed(2)} ${C2.toFixed(2)}"/>` : ''}
        </g>
        <text x="52" y="49" text-anchor="middle" class="bc-gauge-main${isOver ? ' is-over' : ''}">${esc(remMainText)}</text>
        <text x="52" y="63" text-anchor="middle" class="bc-gauge-sub">${esc(subText)}</text>
      </svg>`;
  }

  function buildHeroBar(isOver, healthTagHtml, editPillHtml, inheritedHtml) {
    const monthNum = Number(ui.month.slice(5, 7));
    const yearNum = Number(ui.month.slice(0, 4));
    const chevronDown = `<svg class="budget-icon" aria-hidden="true"><use href="${assetsRoot()}budget-icons.svg#chevron-down"/></svg>`;
    const bookChip = isNonDefaultBook() && activeBookName()
      ? `<span class="bc-book-chip">${esc(activeBookName())}</span>`
      : '';

    return `
      <div class="bc-hero-bar">
        <div class="bc-month-nav">
          <button type="button" class="bc-month-title" id="bc-pick-month" aria-haspopup="dialog" aria-label="选择预算月份，当前 ${yearNum}年${monthNum}月">
            <span>${yearNum}年${monthNum}月</span>${chevronDown}
          </button>
          ${bookChip}
        </div>
        <div class="bc-hero-bar-right">
          ${inheritedHtml}
          ${healthTagHtml}
          ${editPillHtml}
        </div>
      </div>`;
  }

  function buildConfiguredHero() {
    const bd = ui.budgetData;
    const safe = ui.safeData;
    const amount = Number(bd.amount || 0);
    const spent = Number(bd.spent || 0);
    const remaining = amount - spent;
    const isOver = remaining < 0;
    const monthNum = Number(ui.month.slice(5, 7));
    const { elapsed, dim, isCurrent, isFuture } = computeElapsedDays();
    const timePct = isFuture ? 0 : Math.min(100, Math.round((elapsed * 100) / dim));
    const remDays = Math.max(1, dim - elapsed + 1);
    const chevronRight = `<svg class="budget-icon bc-ticket-chevron" aria-hidden="true"><use href="${assetsRoot()}budget-icons.svg#chevron-right"/></svg>`;

    let healthTone = 'is-mint';
    let healthText = '预算充裕';
    if (isFuture) {
      healthTone = 'is-sky';
      healthText = '计划中';
    } else if (isOver) {
      healthTone = 'is-peach';
      healthText = '已超支';
    } else if (bd.warnAt80 && spent * 5 >= amount * 4) {
      healthTone = 'is-butter';
      healthText = '近预警线';
    } else if (!isCurrent) {
      healthTone = 'is-mint';
      healthText = '达标';
    }

    const paceDiff = Math.round((amount * (isFuture ? 0 : elapsed)) / dim) - spent;
    let paceChipText = '';
    let paceToneClass = 'is-mint';
    if (isFuture) {
      paceChipText = `均摊 ${fmtCompactYuan(Math.round(amount / dim))}/天`;
      paceToneClass = 'is-sky';
    } else if (isOver) {
      paceChipText = `超预算 ${fmtCompactYuan(Math.abs(remaining))}`;
      paceToneClass = 'is-over';
    } else if (paceDiff >= 0) {
      paceChipText = `较匀速省 ${fmtCompactYuan(paceDiff)}`;
      paceToneClass = 'is-mint';
    } else {
      paceChipText = `较匀速快 ${fmtCompactYuan(Math.abs(paceDiff))}`;
      paceToneClass = 'is-warn';
    }

    const fixedCents = Number(safe?.unpaidFixedExpenseCents || 0);
    const installDelta = Number(bd.installmentAmortization?.budgetDeltaCents || 0);
    const excludedCents = Number(bd.excludedCents || 0);
    const limits = Array.isArray(bd.limits) ? bd.limits : [];
    const sumLimits = limits.reduce((s, r) => s + Number(r.amount || 0), 0);
    const zeroDays = Number(ui.heatmapData?.zeroSpendDays || 0);

    const legendRows = [
      `<button type="button" class="bc-legend-item" data-bc-jump-bills="counted">
         <i class="bc-leg-dot is-coral"></i>
         <span class="bc-leg-name">${installDelta !== 0 ? '计入已支' : '本月已支'}</span>
         <strong class="bc-leg-val">¥${esc(fmtMoney(spent))}</strong>
       </button>`,
    ];

    if (isCurrent && fixedCents > 0) {
      legendRows.push(`
        <button type="button" class="bc-legend-item" data-kpi-drill="fixed">
          <i class="bc-leg-dot is-sky"></i>
          <span class="bc-leg-name">待缴预留</span>
          <strong class="bc-leg-val">¥${esc(fmtMoney(fixedCents))} ›</strong>
        </button>`);
    } else if (sumLimits > 0) {
      legendRows.push(`
        <button type="button" class="bc-legend-item" data-bc-jump-tab="envelopes">
          <i class="bc-leg-pill">限</i>
          <span class="bc-leg-name">专属信封</span>
          <strong class="bc-leg-val">${esc(fmtCompactYuan(sumLimits))}</strong>
        </button>`);
    } else if (!isFuture) {
      legendRows.push(`
        <button type="button" class="bc-legend-item" data-kpi-drill="zero">
          <i class="bc-leg-pill is-mint">0</i>
          <span class="bc-leg-name">零消费日</span>
          <strong class="bc-leg-val">${zeroDays} 天 ›</strong>
        </button>`);
    }

    if (installDelta !== 0) {
      legendRows.push(`
        <button type="button" class="bc-legend-item" data-kpi-drill="install">
          <i class="bc-leg-pill is-mint">期</i>
          <span class="bc-leg-name">分期调节</span>
          <strong class="bc-leg-val">${installDelta > 0 ? '+' : '−'}¥${esc(fmtMoney(Math.abs(installDelta)))} ›</strong>
        </button>`);
    } else if (excludedCents > 0) {
      legendRows.push(`
        <button type="button" class="bc-legend-item" data-bc-jump-bills="excluded">
          <i class="bc-leg-pill">免</i>
          <span class="bc-leg-name">免计不占</span>
          <strong class="bc-leg-val">¥${esc(fmtMoney(excludedCents))} ›</strong>
        </button>`);
    }

    const remDigits = fmtMoney(Math.abs(remaining));
    const isLongHero = remDigits.length > 9;
    const healthTagHtml = `<span class="bc-health-tag ${healthTone}"><i></i>${esc(healthText)}</span>`;
    const inheritedHtml = bd.inheritedFromMonth && /^\d{4}-\d{2}$/.test(String(bd.inheritedFromMonth))
      ? `<span class="bc-inherit-tag">沿用${Number(String(bd.inheritedFromMonth).slice(5))}月</span>`
      : '';
    const editPillHtml = `
      <button type="button" class="bc-total-pill" id="bc-edit-total" aria-haspopup="dialog" aria-label="编辑月度总预算，当前 ${esc(fmtCompactYuan(amount))}">
        <span>总额 ${esc(fmtCompactYuan(amount))}</span>
        <i class="fa-solid fa-pen" aria-hidden="true"></i>
      </button>`;

    let ticketHtml = '';
    if (isCurrent) {
      const todayVal = safe ? Number(safe.todayRemainingCents || 0) : Math.max(0, Math.floor(remaining / remDays));
      const isTodayOver = todayVal < 0;
      const ticketLabel = isTodayOver ? '今日超日额' : '今日安心花';

      ticketHtml = `
        <button type="button" class="bc-safe-ticket" data-kpi-drill="safe" aria-haspopup="dialog" aria-label="查看${esc(ticketLabel)}算式明细">
          <span class="bc-ticket-left">
            <span class="bc-ticket-emblem${isTodayOver || isOver ? ' is-warn' : ''}" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 3c2.5 1.7 5.2 2.7 8 3.2v5.3c0 4.3-3 7.7-8 9.8-5-2.1-8-5.5-8-9.8V6.2C6.8 5.7 9.5 4.7 12 3Z"/>
                <path d="m9 12 2.1 2.1L15.4 10"/>
              </svg>
            </span>
            <span class="bc-ticket-title-row">
              <strong>${esc(ticketLabel)}</strong>
              <em class="bc-pace-chip ${paceToneClass}">${esc(paceChipText)}</em>
            </span>
          </span>
          <span class="bc-ticket-right">
            <strong class="bc-ticket-amt${isTodayOver || isOver ? ' is-danger' : ' is-mint'}">${fmtSplitYuanHtml(isOver ? 0 : Math.abs(todayVal))}</strong>
            ${chevronRight}
          </span>
        </button>`;
    } else if (!isFuture && remaining > 0) {
      const savePct = Math.max(1, Math.round((remaining * 100) / Math.max(1, amount)));
      ticketHtml = `
        <div class="bc-safe-ticket is-surplus">
          <span class="bc-ticket-left">
            <span class="bc-ticket-emblem" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="8.5"/><path d="m9 12.2 2.1 2.1L15.4 10"/>
              </svg>
            </span>
            <span class="bc-ticket-title-row">
              <strong>${monthNum}月预算结余</strong>
              <em class="bc-pace-chip is-mint">省 ${savePct}%</em>
            </span>
          </span>
          <button type="button" class="bc-surplus-btn" id="bc-surplus-to-wish">存入心愿 ›</button>
        </div>`;
    } else {
      const avgDays = isFuture ? dim : Math.max(1, elapsed);
      const avgVal = isFuture ? Math.floor(amount / dim) : Math.floor(spent / avgDays);
      ticketHtml = `
        <button type="button" class="bc-safe-ticket" data-kpi-drill="safe" aria-haspopup="dialog" aria-label="查看日均额度明细">
          <span class="bc-ticket-left">
            <span class="bc-ticket-emblem${isOver ? ' is-warn' : ''}" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v4.8l3 1.8"/>
              </svg>
            </span>
            <span class="bc-ticket-title-row">
              <strong>${isFuture ? '计划日均配额' : '当月日均支出'}</strong>
              <em class="bc-pace-chip ${paceToneClass}">${esc(paceChipText)}</em>
            </span>
          </span>
          <span class="bc-ticket-right">
            <strong class="bc-ticket-amt">${fmtSplitYuanHtml(avgVal)}</strong>
            ${chevronRight}
          </span>
        </button>`;
    }

    const permNudgeHtml = Boolean(bd.warnAt80) && !isBudgetNotifAllowed()
      ? `<div class="bc-perm-nudge" role="status">
           <span>系统通知未开启，80% 与超支提醒暂无法送达</span>
           <button type="button" class="bc-perm-btn" id="bc-open-notif">开启通知</button>
         </div>`
      : '';

    return `
      <section class="bc-hero-card" aria-label="预算概览驾驶舱">
        <div class="bc-hero-top${isOver ? ' is-over' : ''}">
          ${buildHeroBar(isOver, '', editPillHtml, inheritedHtml)}
          <div class="bc-hero-stage">
            <div class="bc-hero-info">
              <div class="bc-hero-kicker">
                <span>${isOver ? `${monthNum}月已超支` : isFuture ? `${monthNum}月计划预算` : !isCurrent ? `${monthNum}月预算结余` : `${monthNum}月剩余可花`}</span>
                ${healthTagHtml}
                ${isCurrent ? `<small>剩 ${remDays} 天</small>` : ''}
              </div>
              <div class="bc-hero-amount${isOver ? ' is-over' : ''}${isLongHero ? ' is-long' : ''}">
                ${fmtSplitYuanHtml(Math.abs(remaining))}
              </div>
              <div class="bc-pool-legend">${legendRows.join('')}</div>
            </div>
            <button type="button" class="bc-hero-gauge-btn" data-bc-jump-tab="rhythm" aria-label="查看消耗节奏图表">
              ${buildDualRingGaugeSvg(amount, spent, fixedCents, timePct, isFuture, isOver, Boolean(bd.warnAt80))}
            </button>
          </div>
        </div>
        ${ticketHtml}
        ${permNudgeHtml}
      </section>`;
  }

  function buildUnconfiguredHero(assets) {
    const bd = ui.budgetData;
    const spent = Number(bd?.spent || 0);
    const prevSpent = Number(bd?.prevSpent ?? ui.reviewData?.prevMonthExpenseCents ?? 0);
    const monthNum = Number(ui.month.slice(5, 7));

    const refParts = [`${monthNum}月已支 <b>¥${esc(fmtMoney(spent))}</b>`];
    if (prevSpent > 0) refParts.push(`上月实际 <b>${esc(fmtCompactYuan(prevSpent))}</b>`);

    const smartRefBtn = prevSpent > 0
      ? `<button type="button" class="bc-preset-chip is-ref" data-quick-total="${prevSpent}">按上月 ${esc(fmtCompactYuan(prevSpent))}</button>`
      : '';
    const presetList = prevSpent > 0
      ? TOTAL_PRESETS.filter(c => Math.abs(c - prevSpent) >= 50000).slice(0, 3)
      : TOTAL_PRESETS;

    return `
      <section class="bc-hero-card" aria-label="开启月度预算">
        <div class="bc-hero-top">
          ${buildHeroBar(false, '<span class="bc-health-tag is-sky"><i></i>尚未设定</span>', '', '')}
        </div>
        <div class="bc-unconfigured">
          <div class="bc-unconfigured-art" aria-hidden="true">
            <img src="${assets}first-use-purse.webp" alt="" draggable="false"/>
          </div>
          <h2>开启 ${monthNum} 月预算管家</h2>
          <p class="bc-unconfigured-desc">${refParts.join(' · ')}</p>
          <div class="bc-preset-row" role="group" aria-label="快捷设定总预算">
            ${smartRefBtn}
            ${presetList.map(c => `<button type="button" class="bc-preset-chip" data-quick-total="${c}">${esc(fmtCompactYuan(c))}</button>`).join('')}
          </div>
          <button type="button" class="bc-petite-cta" id="bc-setup-total" aria-haspopup="dialog">自定义本月预算</button>
        </div>
      </section>`;
  }

  function buildModuleTabs() {
    const bd = ui.budgetData;
    const limitsCount = Array.isArray(bd?.limits) ? bd.limits.length : 0;
    const excludedCount = Number(bd?.excludedCount || 0);
    const tabs = [
      { id: 'envelopes', label: '分类信封', badge: limitsCount > 0 ? String(limitsCount) : '', badgeTone: '' },
      { id: 'rhythm', label: '消耗节奏', badge: '', badgeTone: '' },
      { id: 'bills', label: '预算账单', badge: excludedCount > 0 ? `${excludedCount}免` : '', badgeTone: 'is-butter' },
    ];
    return `
      <div class="bc-tabs" role="tablist" aria-label="预算功能板块">
        ${tabs.map(t => `
          <button type="button" role="tab" class="bc-tab-btn${ui.tab === t.id ? ' is-active' : ''}" data-bc-tab="${t.id}" aria-selected="${ui.tab === t.id}">
            <span>${t.label}</span>${t.badge ? `<em class="bc-tab-badge ${t.badgeTone}">${esc(t.badge)}</em>` : ''}
          </button>`).join('')}
      </div>`;
  }

  function pocketFlapSvg(tone, dashed = false) {
    return `
      <svg class="bc-pocket-flap tone-${tone}${dashed ? ' is-dashed' : ''}" viewBox="0 0 180 34" preserveAspectRatio="none" aria-hidden="true">
        <path class="bc-flap-bg" d="M0 0 H180 V14 Q90 34 0 14 Z"/>
        <path class="bc-flap-seam" d="M0 14 Q90 34 180 14" fill="none"/>
      </svg>`;
  }

  function buildEnvelopesTab(assets) {
    const bd = ui.budgetData;
    const configured = bd.amount !== null && bd.amount !== undefined;
    const totalBudget = configured ? Number(bd.amount) : 0;
    const limits = Array.isArray(bd.limits) ? bd.limits : [];
    const expenses = Array.isArray(bd.expenses) ? bd.expenses : [];
    const prevExpenses = Array.isArray(bd.prevExpenses) ? bd.prevExpenses : [];
    const expenseMap = new Map(expenses.map(r => [r.name, Number(r.amount || 0)]));
    const prevMap = new Map(prevExpenses.map(r => [r.name, Number(r.amount || 0)]));
    const limitSet = new Set(limits.map(r => r.name));
    const warnAt80 = configured ? Boolean(bd.warnAt80) : ui.pendingWarnAt80;

    const sumLimits = limits.reduce((s, r) => s + Number(r.amount || 0), 0);
    const flexibleCents = configured && sumLimits <= totalBudget ? totalBudget - sumLimits : null;
    const flexExpenses = expenses.filter(r => !limitSet.has(r.name) && Number(r.amount || 0) > 0);
    const flexSpentSum = flexExpenses.reduce((s, r) => s + Number(r.amount || 0), 0);

    const plusIcon = `<svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#plus"/></svg>`;
    const folderIcon = `<svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#folder-line"/></svg>`;

    const pocketCards = [];

    // 1. Configured Category Envelope Cards
    limits.forEach((item, idx) => {
      const spent = expenseMap.get(item.name) || 0;
      const limit = Number(item.amount || 0);
      const rem = limit - spent;
      const pct = limit > 0 ? Math.floor((spent * 100) / limit) : 0;
      const widthPct = limit > 0 ? (spent > 0 ? Math.max(3.5, Math.min(100, (spent * 100) / limit)) : 0) : 0;
      const st = envelopeStatus(spent, limit, warnAt80);
      const tone = toneForCategory(item.name, idx);
      const badgeText = st.label || `余 ${Math.max(0, 100 - pct)}%`;
      const badgeCls = st.key === 'over' ? 'is-over' : st.key === 'warn' ? 'is-warn' : 'is-normal';

      pocketCards.push(`
        <button type="button" class="bc-pocket-card tone-${tone.name}" data-bc-envelope="${esc(item.name)}" aria-haspopup="dialog" aria-label="${esc(item.name)}信封，限额${esc(fmtCompactYuan(limit))}，已支¥${esc(fmtMoney(spent))}">
          ${pocketFlapSvg(tone.name, false)}
          <div class="bc-pocket-top">
            <span class="bc-pocket-seal">${catArtHtml(item.name)}</span>
            <span class="bc-pocket-badge ${badgeCls}">${esc(badgeText)}</span>
          </div>
          <div class="bc-pocket-body">
            <strong class="bc-pocket-name">${esc(item.name)}</strong>
            <div class="bc-pocket-fig${rem < 0 ? ' is-over' : ''}">${rem < 0 ? `超 ${esc(fmtCompactYuan(Math.abs(rem)))}` : `余 ${esc(fmtCompactYuan(rem))}`}</div>
            <div class="bc-pocket-sub">已支 ${esc(fmtCompactYuan(spent))} / ${esc(fmtCompactYuan(limit))}</div>
            <div class="bc-pocket-track" aria-hidden="true"><span class="bc-pocket-fill${st.key !== 'normal' ? ` is-${st.key}` : ''}" style="inline-size:${widthPct.toFixed(1)}%"></span></div>
            ${rem < 0 ? '<span class="bc-pocket-nudge">点击一键调剂 ›</span>' : ''}
          </div>
        </button>`);
    });

    // 2. Flexible Shared Pool Pocket Card (when budget is configured)
    if (configured) {
      const poolLimit = flexibleCents ?? 0;
      const poolRem = poolLimit - flexSpentSum;
      const poolOver = sumLimits > totalBudget || poolRem < 0;
      const poolWidth = poolLimit > 0 ? (flexSpentSum > 0 ? Math.max(3.5, Math.min(100, (flexSpentSum * 100) / poolLimit)) : 0) : (flexSpentSum > 0 ? 100 : 0);
      const poolBadge = sumLimits > totalBudget ? '待平衡' : poolRem < 0 ? '超机动' : '共享池';

      pocketCards.push(`
        <button type="button" class="bc-pocket-card is-flex-pool tone-mint" id="bc-flex-pocket-btn">
          ${pocketFlapSvg('mint', false)}
          <div class="bc-pocket-top">
            <span class="bc-pocket-seal is-pool-icon">${folderIcon}</span>
            <span class="bc-pocket-badge ${poolOver ? 'is-over' : 'is-mint'}">${poolBadge}</span>
          </div>
          <div class="bc-pocket-body">
            <strong class="bc-pocket-name">机动共享池</strong>
            <div class="bc-pocket-fig${poolOver ? ' is-over' : ''}">${sumLimits > totalBudget ? `差 ${esc(fmtCompactYuan(sumLimits - totalBudget))}` : poolRem < 0 ? `超 ${esc(fmtCompactYuan(Math.abs(poolRem)))}` : `余 ${esc(fmtCompactYuan(poolRem))}`}</div>
            <div class="bc-pocket-sub">${sumLimits > totalBudget ? '限额超总预算' : `已用 ${esc(fmtCompactYuan(flexSpentSum))} / ${esc(fmtCompactYuan(poolLimit))}`}</div>
            <div class="bc-pocket-track" aria-hidden="true"><span class="bc-pocket-fill${poolOver ? ' is-over' : ' is-mint'}" style="inline-size:${poolWidth.toFixed(1)}%"></span></div>
          </div>
        </button>`);
    }

    // 3. Starter Recommended Envelopes when user has 0 category limits
    if (limits.length === 0) {
      const candidates = [
        ...expenses.map(e => e.name),
        ...POPULAR_CATEGORIES,
      ].filter((name, pos, arr) => arr.indexOf(name) === pos).slice(0, configured ? 3 : 4);

      candidates.forEach((name, idx) => {
        const spent = expenseMap.get(name) || 0;
        const prevAmt = prevMap.get(name) || 0;
        const tone = toneForCategory(name, idx);
        const mainFig = spent > 0
          ? `已支 ${fmtCompactYuan(spent)}`
          : prevAmt > 0
            ? `上月 ${fmtCompactYuan(prevAmt)}`
            : '已支 ¥0';

        pocketCards.push(`
          <button type="button" class="bc-pocket-card is-starter tone-${tone.name}" data-bc-quick-cat="${esc(name)}" aria-haspopup="dialog">
            ${pocketFlapSvg(tone.name, true)}
            <div class="bc-pocket-top">
              <span class="bc-pocket-seal">${catArtHtml(name)}</span>
              <span class="bc-pocket-badge is-unset">未设限</span>
            </div>
            <div class="bc-pocket-body">
              <strong class="bc-pocket-name">${esc(name)}</strong>
              <div class="bc-pocket-fig is-starter-fig">${esc(mainFig)}</div>
              <span class="bc-pocket-starter-cta">+ 设限额 ›</span>
            </div>
          </button>`);
      });
    }

    const allocWarnHtml = configured && sumLimits > totalBudget
      ? `<p class="bc-alloc-warn" role="alert">专属信封合计超出总预算 ${esc(fmtCompactYuan(sumLimits - totalBudget))}，请调整限额或上调总预算</p>`
      : '';

    // Card 2: Monthly Category Spending Breakdown
    const totalCountedCat = expenses.reduce((s, r) => s + Number(r.amount || 0), 0);
    let rankBodyHtml = '';
    if (expenses.length > 0) {
      const segsHtml = expenses.slice(0, 6).map((row, idx) => {
        const pct = totalCountedCat > 0 ? Math.max(2, (Number(row.amount || 0) * 100) / totalCountedCat) : 0;
        const tone = toneForCategory(row.name, idx);
        return `<span class="bc-alloc-seg is-${tone.name}" style="inline-size:${pct.toFixed(2)}%" title="${esc(row.name)} ${esc(fmtCompactYuan(row.amount))}"></span>`;
      }).join('');

      const rowsHtml = expenses.map((row, idx) => {
        const amt = Number(row.amount || 0);
        const sharePct = totalCountedCat > 0 ? Math.max(1, Math.round((amt * 100) / totalCountedCat)) : 0;
        const barW = totalCountedCat > 0 ? Math.min(100, Math.max(4, (amt * 100) / totalCountedCat)) : 0;
        const tone = toneForCategory(row.name, idx);
        const hasLimit = limitSet.has(row.name);
        return `
          <div class="bc-cat-row">
            <button type="button" class="bc-cat-open" data-bc-inspect-cat="${esc(row.name)}" aria-label="查看${esc(row.name)}本月支出明细，已支¥${esc(fmtMoney(amt))}">
              ${catArtHtml(row.name)}
              <span class="bc-cat-copy">
                <span class="bc-cat-name-line">
                  <b>${esc(row.name)}</b>
                  <small>${sharePct}%</small>
                </span>
                <span class="bc-cat-bar" aria-hidden="true"><span class="is-${tone.name}" style="inline-size:${barW.toFixed(1)}%"></span></span>
              </span>
              <strong class="bc-cat-amt">¥${esc(fmtMoney(amt))}</strong>
            </button>
            ${hasLimit
              ? `<button type="button" class="bc-set-limit-btn is-edit" data-bc-envelope="${esc(row.name)}">调限额</button>`
              : `<button type="button" class="bc-set-limit-btn" data-bc-quick-cat="${esc(row.name)}">设封顶</button>`}
          </div>`;
      }).join('');

      rankBodyHtml = `
        <div class="bc-rank-bar-wrap">
          <div class="bc-alloc-bar" aria-hidden="true">${segsHtml}</div>
        </div>
        <div class="bc-cat-list">${rowsHtml}</div>`;
    } else {
      rankBodyHtml = `<p class="bc-empty-inline">本月暂无计入预算的支出分类</p>`;
    }

    return `
      <section class="bc-pocket-sheet" aria-label="分类预算信封">
        <div class="bc-sheet-head">
          <div class="bc-sheet-title-col">
            <h2>分类预算信封</h2>
          </div>
          <button type="button" class="bc-add-chip" id="bc-add-category" aria-haspopup="dialog">${plusIcon}<span>添加分类</span></button>
        </div>
        ${allocWarnHtml}
        <div class="bc-pocket-grid">${pocketCards.join('')}</div>
      </section>
      <section class="bc-rank-sheet" id="bc-flex-rank-section" aria-label="本月分类支出构成">
        <div class="bc-sheet-head is-compact">
          <div class="bc-sheet-title-col">
            <h2>本月分类支出构成</h2>
          </div>
          <span class="bc-head-meta">${expenses.length} 类 · 共 ¥${esc(fmtMoney(totalCountedCat))}</span>
        </div>
        ${rankBodyHtml}
      </section>`;
  }

  function buildRhythmTab(assets) {
    const bd = ui.budgetData;
    const safe = ui.safeData;
    const chart = buildBurnChartData();
    const { elapsed, dim, isCurrent, isFuture } = computeElapsedDays();
    const chevronRight = `<svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg>`;

    const zeroDays = chart.rawDaily.filter(d => d.isElapsed && d.dailyCents === 0).length;
    const avgDaily = elapsed > 0 ? Math.floor(Number(bd?.spent || 0) / elapsed) : 0;
    const fixedCents = Number(safe?.unpaidFixedExpenseCents || 0);
    const unpaidPlans = (Array.isArray(ui.paymentsData) ? ui.paymentsData : []).filter(p => !p.paid && p.planDirection !== 'INCOME');

    const upcomingHtml = unpaidPlans.length > 0
      ? `<button type="button" class="bc-upcoming-strip" data-kpi-drill="fixed">
           <span class="bc-upcoming-pill">待扣</span>
           <span class="bc-upcoming-copy">${unpaidPlans.slice(0, 2).map(p => `${p.due ? `${Number(String(p.due).slice(8, 10))}日 ` : ''}${esc(p.name)} ${esc(fmtCompactYuan(p.amount))}`).join(' · ')}${unpaidPlans.length > 2 ? ` 等${unpaidPlans.length}项` : ''}</span>
           <span class="bc-upcoming-link">明细 ›</span>
         </button>`
      : '';

    const historyItems = loadHistorySeries(ui.month);
    const configuredHist = historyItems.filter(h => h.amount !== null && h.amount !== undefined && h.amount > 0);
    const metCount = configuredHist.filter(h => h.spent <= h.amount).length;
    const nowYm = currentMonthIso();

    const histBarsHtml = historyItems.map(item => {
      const mNum = Number(item.ym.slice(5, 7));
      const hasBudget = item.amount !== null && item.amount !== undefined && Number(item.amount) > 0;
      const isSelected = item.ym === ui.month;
      let stateCls = 'is-unset';
      let tagText = '未设';
      let fillPct = 0;

      if (hasBudget) {
        const amt = Number(item.amount);
        fillPct = Math.min(100, Math.max(item.spent > 0 ? 10 : 0, (item.spent * 100) / amt));
        if (item.spent > amt) {
          stateCls = 'is-over';
          tagText = '超支';
        } else if (item.warnAt80 && item.spent * 5 >= amt * 4) {
          stateCls = 'is-warn';
          tagText = '近线';
        } else if (item.ym === nowYm) {
          stateCls = 'is-mint';
          tagText = '进行';
        } else {
          stateCls = 'is-mint';
          tagText = '达标';
        }
      }

      return `
        <button type="button" class="bc-hist-col${isSelected ? ' is-selected' : ''}" data-bc-jump-month="${esc(item.ym)}" aria-label="切换至 ${esc(item.ym)}，${hasBudget ? `${tagText}，已支${esc(fmtCompactYuan(item.spent))}` : '未设预算'}">
          <span class="bc-hist-tag ${stateCls}">${tagText}</span>
          <span class="bc-hist-track" aria-hidden="true">
            ${hasBudget ? `<span class="bc-hist-fill ${stateCls}" style="block-size:${fillPct.toFixed(1)}%"></span>` : '<span class="bc-hist-empty-slot"></span>'}
          </span>
          <strong class="bc-hist-month">${mNum}月</strong>
          <small class="bc-hist-amt">${item.spent > 0 ? esc(fmtShortK(item.spent)) : (hasBudget ? '¥0' : '—')}</small>
        </button>`;
    }).join('');

    return `
      <section class="bc-rhythm-sheet" aria-label="月度消耗节奏">
        <div class="bc-rhythm-head">
          <div class="bc-rhythm-title-row">
            <h2>月度消耗走势</h2>
            <button type="button" class="bc-cal-link" id="bc-open-calendar">收支日历${chevronRight}</button>
          </div>
          <div class="bc-mode-seg" role="group" aria-label="图表视图模式">
            <button type="button" class="bc-mode-btn${ui.chartMode === 'daily' ? ' is-active' : ''}" data-bc-chart-mode="daily" aria-pressed="${ui.chartMode === 'daily'}">每日水位</button>
            <button type="button" class="bc-mode-btn${ui.chartMode === 'cumulative' ? ' is-active' : ''}" data-bc-chart-mode="cumulative" aria-pressed="${ui.chartMode === 'cumulative'}">累计轨迹</button>
          </div>
        </div>
        <div class="bc-chart-inspect" id="bc-chart-inspect" aria-live="polite">
          ${renderChartInspectorText(chart)}
        </div>
        ${ui.chartMode === 'daily' ? renderDailyWaterChart(chart) : renderBurnChartSvg(chart)}
        <div class="bc-rhythm-kpis">
          <button type="button" class="bc-rkpi-col" data-kpi-drill="zero">
            <span>零消费打卡</span>
            <strong class="is-mint">${zeroDays}<em> / ${isFuture ? dim : Math.max(1, elapsed)}天</em></strong>
          </button>
          <button type="button" class="bc-rkpi-col" data-kpi-drill="safe">
            <span>${isFuture ? '计划日均' : '实际日均'}</span>
            <strong>¥${esc(fmtMoney(isFuture && bd?.amount ? Math.floor(bd.amount / dim) : avgDaily))}</strong>
          </button>
          <button type="button" class="bc-rkpi-col" data-kpi-drill="fixed">
            <span>待缴预留</span>
            <strong${fixedCents > 0 ? ' class="is-sky"' : ''}>¥${esc(fmtMoney(fixedCents))}</strong>
          </button>
        </div>
        ${upcomingHtml}
      </section>

      <section class="bc-history-sheet" aria-label="近6个月预算达成志">
        <div class="bc-sheet-head is-compact">
          <div class="bc-sheet-title-col">
            <h2>近 6 个月达成志</h2>
          </div>
          ${configuredHist.length > 0 ? `<span class="bc-head-meta">达标 ${metCount}/${configuredHist.length} 月</span>` : ''}
        </div>
        <div class="bc-hist-grid">${histBarsHtml}</div>
      </section>`;
  }

  function renderRecordListRows(list, emptyText) {
    if (!list.length) return `<p class="bc-empty-inline">${esc(emptyText)}</p>`;
    return `
      <div class="bc-cat-records">
        ${list.map(r => {
          const catName = r.category || '其他';
          const art = typeof ThemeTwoCategoryIcons !== 'undefined' && typeof ThemeTwoCategoryIcons.billArt === 'function'
            ? `<span class="category-icon category-art" aria-hidden="true">${ThemeTwoCategoryIcons.billArt(r)}</span>`
            : catArtHtml(catName);
          const timeStr = typeof window.localTime === 'function' ? window.localTime(r.occurredAt).slice(5, 16).replace('T', ' ') : '';
          const statusNote = r.reimburseStatus === 'PENDING' ? ' · 待报销' : r.excludeFromBudget ? ' · 已免计' : '';
          let sideCtrlHtml = '';
          if (r.reimburseStatus === 'PENDING') {
            sideCtrlHtml = '<span class="bc-excl-tag is-locked">待报销免计</span>';
          } else if (r.excludeFromBudget) {
            sideCtrlHtml = `<button type="button" class="bc-excl-btn is-excluded" data-bc-excl="${Number(r.id)}" data-next="0">恢复计入</button>`;
          } else {
            sideCtrlHtml = `<button type="button" class="bc-excl-btn" data-bc-excl="${Number(r.id)}" data-next="1">设为免计</button>`;
          }
          return `
            <div class="bc-cat-record-item">
              <button type="button" class="bc-cat-record-main" data-bc-bill="${Number(r.id)}">
                ${art}
                <span class="bc-cat-record-copy">
                  <b>${esc(r.merchant || catName)}</b>
                  <small>${esc(catName)} · ${esc(timeStr + statusNote)}</small>
                </span>
              </button>
              <div class="bc-cat-record-side">
                <strong class="bc-cat-record-amt">−¥${esc(fmtMoney(r.amountCents))}</strong>
                ${sideCtrlHtml}
              </div>
            </div>`;
        }).join('')}
      </div>`;
  }

  function buildBillsTab() {
    const bd = ui.budgetData;
    const rawBudgetSpent = (Array.isArray(bd?.expenses) ? bd.expenses : []).reduce((s, r) => s + Number(r.amount || 0), 0);
    const excludedCount = Number(bd?.excludedCount || 0);
    const excludedCents = Number(bd?.excludedCents || 0);
    const installDelta = Number(bd?.installmentAmortization?.budgetDeltaCents || 0);
    const countedSpent = Number(bd?.spent || 0);
    const actualBookExpense = rawBudgetSpent + excludedCents;

    const unpaidPlans = (Array.isArray(ui.paymentsData) ? ui.paymentsData : []).filter(p => !p.paid && p.planDirection !== 'INCOME');
    const allPlans = (Array.isArray(ui.paymentsData) ? ui.paymentsData : []).filter(p => p.planDirection !== 'INCOME');

    const filters = [
      { id: 'all', label: '全部支出' },
      { id: 'counted', label: '计入预算' },
      { id: 'excluded', label: excludedCount > 0 ? `已免计 ${excludedCount}` : '已免计' },
      { id: 'fixed', label: unpaidPlans.length > 0 ? `待缴预留 ${unpaidPlans.length}` : '固定预留' },
    ];

    let listHtml = '';
    if (ui.billFilter === 'fixed') {
      if (!allPlans.length) {
        listHtml = `<p class="bc-empty-inline">本月暂无周期缴费或固定支出计划。</p>`;
      } else {
        listHtml = `
          <div class="bc-drill-list is-embedded">
            ${allPlans.map(p => `
              <div class="bc-drill-row">
                <span class="bc-drill-main">
                  <b>${esc(p.name || '固定计划')}</b>
                  <small>${p.paid ? '本月已缴' : `预计扣款 ${esc(p.due || ui.month)}`}</small>
                </span>
                <span class="bc-plan-side">
                  <span class="bc-plan-badge ${p.paid ? 'is-paid' : 'is-pending'}">${p.paid ? '已缴' : '预留'}</span>
                  <strong>¥${esc(fmtMoney(p.amount))}</strong>
                </span>
              </div>`).join('')}
          </div>
          <div class="bc-bills-footer">
            <button type="button" class="bc-sheet-link-btn" id="bc-bills-go-plans">前往管理缴费订阅 ›</button>
          </div>`;
      }
    } else {
      const cache = ensureMonthExpenseRecords(false);
      if (cache.error && !cache.list.length) {
        listHtml = `<p class="bc-empty-inline" role="alert">${esc(cache.error)}</p>`;
      } else {
        const filtered = ui.billFilter === 'counted'
          ? cache.list.filter(r => !r.excludeFromBudget && r.reimburseStatus !== 'REIMBURSED')
          : ui.billFilter === 'excluded'
            ? cache.list.filter(r => r.excludeFromBudget)
            : cache.list;
        const emptyText = ui.billFilter === 'excluded'
          ? '本月暂无豁免不计预算的支出账单。'
          : ui.billFilter === 'counted'
            ? '本月暂无计入预算的已入账支出。'
            : '本月暂无已入账支出账单。';
        listHtml = `
          ${renderRecordListRows(filtered, emptyText)}
          ${cache.hasMore ? '<div class="bc-bills-footer"><button type="button" class="bc-load-more-btn" id="bc-tab-bills-more">加载更多账单</button></div>' : ''}`;
      }
    }

    return `
      <section class="bc-bills-sheet" aria-label="预算账单与口径对账">
        <div class="bc-recon-banner">
          <div class="bc-recon-cell">
            <span>账本实支</span>
            <strong>¥${esc(fmtMoney(actualBookExpense))}</strong>
          </div>
          <span class="bc-recon-op" aria-hidden="true">−</span>
          <div class="bc-recon-cell">
            <span>免计/报销</span>
            <strong>¥${esc(fmtMoney(excludedCents))}</strong>
          </div>
          ${installDelta !== 0 ? `
            <span class="bc-recon-op" aria-hidden="true">${installDelta > 0 ? '+' : '−'}</span>
            <div class="bc-recon-cell">
              <span>分期调节</span>
              <strong>¥${esc(fmtMoney(Math.abs(installDelta)))}</strong>
            </div>` : ''}
          <span class="bc-recon-op" aria-hidden="true">=</span>
          <div class="bc-recon-cell is-result">
            <span>计入预算</span>
            <strong>¥${esc(fmtMoney(countedSpent))}</strong>
          </div>
        </div>

        <div class="bc-bill-filters" role="group" aria-label="筛选预算账单">
          ${filters.map(f => `
            <button type="button" class="bc-filter-chip${ui.billFilter === f.id ? ' is-active' : ''}" data-bc-bill-filter="${f.id}" aria-pressed="${ui.billFilter === f.id}">${esc(f.label)}</button>`).join('')}
        </div>

        ${listHtml}
      </section>`;
  }

  function renderPage(preserveScroll = true) {
    const screen = el('budget-center');
    const body = el('budget-center-body');
    if (!screen || !body) return false;
    const prevScroll = preserveScroll ? screen.scrollTop : 0;

    if (!ui.budgetData) {
      syncChromeState();
      body.innerHTML = `
        <section class="bc-error-card" role="alert">
          <h2>预算加载失败</h2>
          <p>${esc(ui.error || '未能读取月度预算设置')}</p>
          <button type="button" class="bc-petite-cta" id="bc-retry-load">重新加载</button>
        </section>`;
      el('bc-retry-load').onclick = () => {
        loadMonthData(ui.month);
        renderPage(false);
      };
      return false;
    }

    syncChromeState();
    const assets = assetsRoot();
    const configured = ui.budgetData.amount !== null && ui.budgetData.amount !== undefined;

    let tabPanelHtml = '';
    if (ui.tab === 'rhythm') tabPanelHtml = buildRhythmTab(assets);
    else if (ui.tab === 'bills') tabPanelHtml = buildBillsTab();
    else tabPanelHtml = buildEnvelopesTab(assets);

    body.innerHTML = `
      ${configured ? buildConfiguredHero() : buildUnconfiguredHero(assets)}
      ${buildModuleTabs()}
      <div class="bc-tab-panel" role="tabpanel">${tabPanelHtml}</div>`;

    el('bc-pick-month').onclick = () => chooseBudgetMonth();
    el('bc-edit-total')?.addEventListener('click', () => openTotalBudgetSheet());
    el('bc-setup-total')?.addEventListener('click', () => openTotalBudgetSheet());
    el('bc-open-calendar')?.addEventListener('click', () => openCalendarForMonth());
    el('bc-add-category')?.addEventListener('click', () => openCategoryChoiceSheet());
    el('bc-bills-go-plans')?.addEventListener('click', () => { if (typeof go === 'function') go('plans'); });
    el('bc-surplus-to-wish')?.addEventListener('click', () => {
      const rem = Number(ui.budgetData?.amount || 0) - Number(ui.budgetData?.spent || 0);
      if (rem > 0) openSurplusToWishSheet(rem);
    });
    el('bc-open-notif')?.addEventListener('click', () => {
      const b = bridgeObj();
      if (typeof b?.openNotificationSettings === 'function') b.openNotificationSettings();
      else if (typeof b?.requestSavingsNotification === 'function') b.requestSavingsNotification(1);
      else window.notify?.('请在系统设置中开启应用通知权限');
    });

    el('bc-flex-pocket-btn')?.addEventListener('click', () => {
      const target = el('bc-flex-rank-section');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    body.querySelectorAll('[data-bc-tab]').forEach(btn => {
      btn.onclick = () => {
        const nextTab = btn.dataset.bcTab;
        if (!VALID_TABS.has(nextTab) || ui.tab === nextTab) return;
        ui.tab = nextTab;
        renderPage(false);
        if (typeof remember === 'function') remember();
      };
    });

    body.querySelectorAll('[data-bc-jump-tab]').forEach(btn => {
      btn.onclick = () => {
        const target = btn.dataset.bcJumpTab;
        if (!VALID_TABS.has(target)) return;
        ui.tab = target;
        renderPage(false);
        if (typeof remember === 'function') remember();
      };
    });

    body.querySelectorAll('[data-bc-jump-bills]').forEach(btn => {
      btn.onclick = () => {
        const nextFilter = btn.dataset.bcJumpBills;
        ui.tab = 'bills';
        if (VALID_BILL_FILTERS.has(nextFilter)) ui.billFilter = nextFilter;
        ui.recordsCache = null;
        renderPage(false);
        if (typeof remember === 'function') remember();
      };
    });

    body.querySelectorAll('[data-bc-chart-mode]').forEach(btn => {
      btn.onclick = () => {
        const mode = btn.dataset.bcChartMode;
        if (!VALID_CHART_MODES.has(mode) || ui.chartMode === mode) return;
        ui.chartMode = mode;
        renderPage(true);
        if (typeof remember === 'function') remember();
      };
    });

    body.querySelectorAll('[data-bc-jump-month]').forEach(btn => {
      btn.onclick = () => {
        const targetYm = btn.dataset.bcJumpMonth;
        if (!VALID_MONTH.test(String(targetYm || '')) || targetYm === ui.month) return;
        ui.month = targetYm;
        ui.selectedChartDay = 0;
        loadMonthData(targetYm);
        renderPage(false);
        if (typeof remember === 'function') remember();
      };
    });

    body.querySelectorAll('[data-bc-bill-filter]').forEach(btn => {
      btn.onclick = () => {
        const nextFilter = btn.dataset.bcBillFilter;
        if (!VALID_BILL_FILTERS.has(nextFilter) || ui.billFilter === nextFilter) return;
        ui.billFilter = nextFilter;
        ui.recordsCache = null;
        renderPage(true);
        if (typeof remember === 'function') remember();
      };
    });

    el('bc-tab-bills-more')?.addEventListener('click', () => {
      ensureMonthExpenseRecords(true);
      renderPage(true);
    });

    body.querySelectorAll('[data-bc-bill]').forEach(btn => {
      btn.onclick = () => {
        const rid = Number(btn.dataset.bcBill);
        if (rid > 0 && typeof window.openRecord === 'function') {
          window.openRecord(rid, { trigger: btn });
        }
      };
    });

    body.querySelectorAll('[data-bc-excl]').forEach(btn => {
      btn.onclick = () => {
        toggleBillExclusion(Number(btn.dataset.bcExcl), btn.dataset.next === '1');
      };
    });

    body.querySelectorAll('[data-kpi-drill]').forEach(btn => {
      btn.onclick = () => {
        const kind = btn.dataset.kpiDrill;
        if (kind === 'safe') openSafeToSpendSheet();
        else if (kind === 'fixed') openFixedPlansDrillSheet();
        else if (kind === 'zero') openCalendarForMonth();
        else if (kind === 'install') openInstallmentOrScopeSheet();
      };
    });

    body.querySelectorAll('[data-quick-total]').forEach(btn => {
      btn.onclick = () => persistSettings({ amount: Number(btn.dataset.quickTotal) }, '已设定本月预算');
    });

    body.querySelectorAll('[data-bc-envelope]').forEach(btn => {
      btn.onclick = () => openCategoryLimitSheet(btn.dataset.bcEnvelope);
    });

    body.querySelectorAll('[data-bc-quick-cat]').forEach(btn => {
      btn.onclick = () => openCategoryLimitSheet(btn.dataset.bcQuickCat);
    });

    body.querySelectorAll('[data-bc-inspect-cat]').forEach(btn => {
      btn.onclick = () => openCategoryBillsSheet(btn.dataset.bcInspectCat);
    });

    body.querySelectorAll('[data-chart-day]').forEach(hit => {
      hit.addEventListener('click', () => {
        ui.selectedChartDay = Number(hit.dataset.chartDay);
        renderPage(true);
      });
    });

    if (preserveScroll) screen.scrollTop = prevScroll;
    return true;
  }

  function persistSettings(patch, toastText = '已保存') {
    const bd = ui.budgetData;
    if (!bd) return false;
    const nextAmount = patch.amount !== undefined ? patch.amount : bd.amount;
    if (nextAmount === null || nextAmount === undefined || Number(nextAmount) <= 0) {
      window.notify?.('请先设置总预算');
      openTotalBudgetSheet();
      return false;
    }

    const nextCarry = patch.carryForward !== undefined
      ? Boolean(patch.carryForward)
      : (bd.amount !== null && bd.amount !== undefined ? Boolean(bd.carryForward) : ui.pendingCarryForward);
    const nextWarn = patch.warnAt80 !== undefined
      ? Boolean(patch.warnAt80)
      : (bd.amount !== null && bd.amount !== undefined ? Boolean(bd.warnAt80) : ui.pendingWarnAt80);

    const baseLimits = new Map((bd.limits || []).map(r => [r.name, Number(r.amount)]));
    const nextLimits = patch.limits instanceof Map ? patch.limits : baseLimits;

    const payload = {
      book: ui.book || activeBookDbName(),
      month: ui.month,
      amount: toInputYuan(Number(nextAmount)),
      carryForward: nextCarry,
      warnAt80: nextWarn,
      limits: [...nextLimits].map(([name, amount]) => ({ name, amount: toInputYuan(amount) })),
    };

    const b = bridgeObj();
    if (b && typeof b.savePlan === 'function') {
      try {
        const res = JSON.parse(b.savePlan('budget-settings', JSON.stringify(payload)));
        if (!res?.ok) throw Error(res?.error || '保存失败，请重试');
      } catch (err) {
        window.notify?.(err.message || '保存失败，请重试');
        return false;
      }
      if (typeof window.refresh === 'function') window.refresh(true);
      invalidateMonthCaches();
      loadMonthData(ui.month);
    } else {
      bd.amount = Number(nextAmount);
      bd.carryForward = nextCarry;
      bd.warnAt80 = nextWarn;
      bd.limits = [...nextLimits].map(([name, amount]) => ({ name, amount }));
      if (typeof ledgerView !== 'undefined' && ledgerView?.summary?.plans?.month === ui.month) {
        ledgerView.summary.plans.budget = Number(nextAmount);
        window.ThemeTwoHome?.refresh?.();
      }
      invalidateMonthCaches();
    }

    renderPage(true);
    if (typeof remember === 'function') remember();
    if (toastText) window.notify?.(toastText);
    return true;
  }

  function onToggleRule(field, inputEl) {
    const bd = ui.budgetData;
    const checked = Boolean(inputEl.checked);
    if (!bd || bd.amount === null || bd.amount === undefined) {
      if (field === 'carryForward') ui.pendingCarryForward = checked;
      else ui.pendingWarnAt80 = checked;
      syncChromeState();
      window.notify?.('将在设置本月总预算后一并生效');
      return;
    }
    const ok = persistSettings({ [field]: checked }, '规则已更新');
    if (!ok) {
      inputEl.checked = !checked;
    }
  }

  function jumpToCurrentMonth() {
    const nowYm = currentMonthIso();
    if (ui.month === nowYm && ui.budgetData) return;
    ui.month = nowYm;
    ui.selectedChartDay = 0;
    loadMonthData(nowYm);
    renderPage(false);
    if (typeof remember === 'function') remember();
  }

  function chooseBudgetMonth() {
    if (typeof window.showSheet !== 'function' || !window.LedgerThemes?.picker) return;
    window.showSheet('选择预算月份', window.LedgerThemes.picker('month', { forPlans: false, scene: 'budget', month: ui.month }));
    const sheetEl = el('sheet');
    if (sheetEl) sheetEl.dataset.planBook = ui.book || activeBookDbName();
    const input = el('month-picker');
    const prev = el('month-prev');
    const next = el('month-next');
    const apply = el('month-apply');
    if (!input || !apply) return;
    input.required = true;
    input.setAttribute('aria-label', '预算月份');
    input.oninput = () => input.setCustomValidity('');
    if (prev) prev.onclick = () => { input.value = shiftMonth(input.value || ui.month, -1); input.setCustomValidity(''); };
    if (next) next.onclick = () => { input.value = shiftMonth(input.value || ui.month, 1); input.setCustomValidity(''); };
    apply.onclick = () => {
      const value = String(input.value || '').trim();
      if (!VALID_MONTH.test(value)) {
        input.setCustomValidity('请选择有效月份');
        input.reportValidity();
        return;
      }
      window.closeSheet?.(false);
      if (value !== ui.month) {
        ui.month = value;
        ui.selectedChartDay = 0;
        loadMonthData(value);
        renderPage(false);
        if (typeof remember === 'function') remember();
      }
      el('bc-pick-month')?.focus({ preventScroll: true });
    };
  }

  function openCalendarForMonth() {
    if (window.ThemeTwoCalendar?.open) {
      window.ThemeTwoCalendar.open(ui.month, el('bc-open-calendar'));
    } else if (window.PersonalFinanceSuite?.openCalendarDialog) {
      window.PersonalFinanceSuite.openCalendarDialog(ui.month, el('bc-open-calendar'));
    }
  }

  function clearMonthBudget(stopCarryForward = true, toastText = '已关闭本月预算') {
    const bd = ui.budgetData;
    if (!bd) return false;
    const b = bridgeObj();
    if (b && typeof b.savePlan === 'function') {
      try {
        const res = JSON.parse(b.savePlan('clear-budget', JSON.stringify({
          book: ui.book || activeBookDbName(),
          month: ui.month,
          stopCarryForward,
        })));
        if (!res?.ok) throw Error(res?.error || '操作失败，请重试');
      } catch (err) {
        window.notify?.(err.message || '操作失败，请重试');
        return false;
      }
      if (typeof window.refresh === 'function') window.refresh(true);
      invalidateMonthCaches();
      loadMonthData(ui.month);
    } else {
      bd.amount = null;
      bd.limits = [];
      bd.hasOwnBudget = false;
      bd.inheritedFromMonth = null;
      invalidateMonthCaches();
    }
    window.closeSheet?.(false);
    renderPage(true);
    if (typeof remember === 'function') remember();
    if (toastText) window.notify?.(toastText);
    return true;
  }

  function stageWaveSvg(toneName) {
    return `
      <svg class="bc-stage-wave tone-${toneName}" viewBox="0 0 320 14" preserveAspectRatio="none" aria-hidden="true">
        <path class="bc-stage-wave-fill" d="M0 0 H320 V2 Q160 16 0 2 Z"/>
        <path class="bc-stage-wave-seam" d="M0 2 Q160 16 320 2" fill="none"/>
      </svg>`;
  }

  function openRulesSheet() {
    const bd = ui.budgetData;
    if (!bd || typeof window.showSheet !== 'function') return;
    const configured = bd.amount !== null && bd.amount !== undefined;
    const carryForward = configured ? Boolean(bd.carryForward) : ui.pendingCarryForward;
    const warnAt80 = configured ? Boolean(bd.warnAt80) : ui.pendingWarnAt80;
    const notifOk = isBudgetNotifAllowed();

    const permHtml = warnAt80 && !notifOk
      ? `<div class="bc-perm-nudge is-sheet" role="status">
           <span>系统通知未开启，提醒暂无法送达</span>
           <button type="button" class="bc-perm-btn" id="bc-rule-open-notif">开启通知</button>
         </div>`
      : '';

    const actionsRowHtml = configured
      ? `<div class="bc-rules-footer">
           ${bd.hasOwnBudget && bd.fallbackCarryMonth
             ? `<button type="button" class="bc-sheet-pill-btn" id="bc-rule-restore-carry">恢复沿用${Number(String(bd.fallbackCarryMonth).slice(5))}月 (${esc(fmtCompactYuan(bd.fallbackCarryAmount))})</button>`
             : ''}
           <button type="button" class="bc-rule-danger-pill" id="bc-rule-clear-budget">关闭本月预算</button>
         </div>`
      : '';

    const repeatIcon = `<svg class="bc-head-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>`;
    const bellIcon = `<svg class="bc-head-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>`;
    const headerHtml = `<span class="bc-sheet-head-custom"><span class="bc-sheet-head-emblem is-peach"><svg class="bc-head-svg" aria-hidden="true"><use href="${assetsRoot()}budget-icons.svg#backup-sliders"/></svg></span><span class="bc-sheet-head-title">预算规则与提醒</span></span>`;

    showBudgetSheet('预算规则与提醒', headerHtml, `
      <div class="bc-sheet-body">
        <div class="bc-rules-sheet-list">
          <label class="bc-rule-row" for="bc-carry-switch">
            <span class="bc-rule-left">
              <span class="bc-rule-orb is-mint" aria-hidden="true">${repeatIcon}</span>
              <span class="bc-rule-copy">
                <strong>每月自动延续</strong>
              </span>
            </span>
            <span class="payment-switch"><input class="sr-only" id="bc-carry-switch" type="checkbox" role="switch"${carryForward ? ' checked' : ''}/><span aria-hidden="true"></span></span>
          </label>
          <label class="bc-rule-row" for="bc-warn-switch">
            <span class="bc-rule-left">
              <span class="bc-rule-orb is-peach" aria-hidden="true">${bellIcon}</span>
              <span class="bc-rule-copy">
                <strong>80% 临近预警</strong>
              </span>
            </span>
            <span class="payment-switch"><input class="sr-only" id="bc-warn-switch" type="checkbox" role="switch"${warnAt80 ? ' checked' : ''}/><span aria-hidden="true"></span></span>
          </label>
        </div>
        ${permHtml}
        ${actionsRowHtml}
      </div>`, 'budget-rules');

    const carryEl = el('bc-carry-switch');
    const warnEl = el('bc-warn-switch');
    if (carryEl) carryEl.onchange = () => onToggleRule('carryForward', carryEl);
    if (warnEl) warnEl.onchange = () => onToggleRule('warnAt80', warnEl);

    el('bc-rule-open-notif')?.addEventListener('click', () => {
      const b = bridgeObj();
      if (typeof b?.openNotificationSettings === 'function') b.openNotificationSettings();
      else if (typeof b?.requestSavingsNotification === 'function') b.requestSavingsNotification(1);
      else window.notify?.('请在系统设置中开启应用通知权限');
    });

    el('bc-rule-restore-carry')?.addEventListener('click', () => {
      clearMonthBudget(false, '已恢复沿用上月预算');
    });

    let confirmClear = false;
    const clearBtn = el('bc-rule-clear-budget');
    if (clearBtn) {
      clearBtn.onclick = () => {
        if (!confirmClear) {
          confirmClear = true;
          clearBtn.textContent = '确认关闭本月预算？';
          return;
        }
        clearMonthBudget(true, '已关闭本月预算');
      };
    }
  }

  function openTotalBudgetSheet() {
    const bd = ui.budgetData;
    if (!bd || typeof window.showSheet !== 'function') return;
    const configured = bd.amount !== null && bd.amount !== undefined;
    const current = configured ? Number(bd.amount) : null;
    const spent = Number(bd.spent || 0);
    const prevSpent = Number(bd.prevSpent ?? ui.reviewData?.prevMonthExpenseCents ?? 0);
    const sumLimits = (bd.limits || []).reduce((s, r) => s + Number(r.amount || 0), 0);
    const dim = daysInYearMonth(ui.month);
    const monthNum = Number(ui.month.slice(5, 7));

    const presetItems = prevSpent > 0
      ? [
          { cents: prevSpent, label: `上月 ${fmtCompactYuan(prevSpent)}`, isRef: true },
          ...TOTAL_PRESETS.filter(c => Math.abs(c - prevSpent) >= 50000).slice(0, 3).map(c => ({ cents: c, label: fmtCompactYuan(c), isRef: false })),
        ]
      : TOTAL_PRESETS.map(c => ({ cents: c, label: fmtCompactYuan(c), isRef: false }));

    const headerTitle = configured ? `${monthNum}月总预算` : `设定${monthNum}月总预算`;
    const headerHtml = `<span class="bc-sheet-head-custom"><span class="bc-sheet-head-emblem is-peach"><img class="bc-head-img" src="${assetsRoot()}first-use-purse.webp" alt=""/></span><span class="bc-sheet-head-title">${esc(headerTitle)}</span></span>`;

    const hasRestore = configured && bd.hasOwnBudget && bd.fallbackCarryMonth;
    const initVal = current === null ? '' : toInputYuan(current);

    showBudgetSheet(headerTitle, headerHtml, `
      <form class="plan-form bc-sheet-body" id="bc-total-form" method="post" novalidate>
        <div class="bc-modal-stage tone-peach">
          <div class="bc-stage-top tone-peach">
            <div class="bc-stage-pills">
              <span class="bc-stage-chip">本月已支 <strong>¥${esc(fmtMoney(spent))}</strong></span>
              <span class="bc-stage-chip">${prevSpent > 0 ? `上月实际 <strong>${esc(fmtCompactYuan(prevSpent))}</strong>` : `当月 <strong>${dim} 天</strong>`}</span>
            </div>
          </div>
          ${stageWaveSvg('peach')}
          <div class="bc-money-stage" id="bc-total-stage-tap">
            <label class="sr-only" for="bc-stage-amount">月度总预算金额（元）</label>
            <div class="bc-money-stage-field">
              <span class="bc-stage-yen" aria-hidden="true">¥</span>
              <input id="bc-stage-amount" class="bc-stage-input" name="amount" type="text" inputmode="decimal" maxlength="14" placeholder="0" autocomplete="off" value="${esc(initVal)}"/>
            </div>
          </div>
          <div class="bc-stage-meter">
            <div class="bc-stage-hint-row">
              <p class="bc-stage-hint" id="bc-total-preview"></p>
              <span class="bc-stage-pct" id="bc-total-pct"></span>
            </div>
            <div class="bc-stage-meter-track" aria-hidden="true"><span class="bc-stage-meter-fill" id="bc-total-bar"></span></div>
          </div>
        </div>
        <div class="bc-stage-presets${prevSpent > 0 ? ' has-ref' : ''}" role="group" aria-label="快捷选择预算金额">
          ${presetItems.map(p => `<button type="button" class="bc-stage-preset${p.isRef ? ' is-ref' : ''}" data-preset-yuan="${esc(toInputYuan(p.cents))}">${esc(p.label)}</button>`).join('')}
        </div>
        <p class="account-field-error" id="bc-total-error" role="alert" hidden></p>
        <div class="bc-sheet-footer${hasRestore ? '' : ' is-single'}">
          ${hasRestore ? `<div class="bc-sheet-foot-left"><button type="button" class="bc-sheet-pill-btn" id="bc-restore-carry">恢复沿用${Number(String(bd.fallbackCarryMonth).slice(5))}月</button></div>` : ''}
          <button type="submit" class="bc-sheet-save-btn">保存总预算</button>
        </div>
      </form>`, 'budget-total-editor');

    const form = el('bc-total-form');
    const input = form.elements.namedItem('amount');
    const previewEl = el('bc-total-preview');
    const pctEl = el('bc-total-pct');
    const barEl = el('bc-total-bar');
    const errEl = el('bc-total-error');

    el('bc-total-stage-tap')?.addEventListener('click', e => {
      if (e.target !== input) input.focus();
    });
    el('bc-restore-carry')?.addEventListener('click', () => {
      clearMonthBudget(false, '已恢复沿用上月预算');
    });

    function syncPreview() {
      const raw = input.value.trim();
      const cents = /^\d+(?:\.\d{1,2})?$/.test(raw) ? Math.round(Number(raw) * 100) : 0;
      previewEl.classList.remove('is-warn', 'is-active');
      barEl.classList.remove('is-warn');
      if (cents <= 0) {
        previewEl.textContent = sumLimits > 0 ? `已设信封合计 ${fmtCompactYuan(sumLimits)}` : '点击金额或选择档位设定';
        pctEl.textContent = '';
        barEl.style.inlineSize = '0%';
        return;
      }
      if (cents < sumLimits) {
        previewEl.textContent = `低于已设信封合计 ${fmtCompactYuan(sumLimits)}`;
        previewEl.classList.add('is-warn');
        pctEl.textContent = `差 ${fmtCompactYuan(sumLimits - cents)}`;
        barEl.style.inlineSize = '100%';
        barEl.classList.add('is-warn');
        return;
      }
      const daily = Math.round(cents / dim);
      const flex = cents - sumLimits;
      const ratioPct = sumLimits > 0
        ? Math.min(100, Math.round((sumLimits * 100) / cents))
        : (spent > 0 ? Math.min(100, Math.round((spent * 100) / cents)) : 0);
      previewEl.classList.add('is-active');
      previewEl.textContent = sumLimits > 0
        ? `专属 ${fmtCompactYuan(sumLimits)} · 机动池 ${fmtCompactYuan(flex)}`
        : `折合日均 ${fmtCompactYuan(daily)} / 天`;
      pctEl.textContent = sumLimits > 0
        ? `日均 ${fmtCompactYuan(daily)}`
        : (spent > 0 ? `已支 ${Math.round((spent * 100) / cents)}%` : `${dim} 天`);
      barEl.style.inlineSize = `${Math.max(spent > 0 || sumLimits > 0 ? 4 : 0, ratioPct)}%`;
    }

    const syncPresetState = bindPresetButtons(form, input, () => {
      errEl.textContent = '';
      errEl.hidden = true;
      syncPreview();
    });

    input.oninput = () => {
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
      errEl.textContent = '';
      errEl.hidden = true;
      syncStageInputWidth(input);
      syncPresetState();
      syncPreview();
    };
    syncPreview();

    form.onsubmit = event => {
      event.preventDefault();
      const raw = input.value.trim();
      const cents = /^\d+(?:\.\d{1,2})?$/.test(raw) ? Math.round(Number(raw) * 100) : 0;
      if (cents <= 0 || cents > MAX_AMOUNT) {
        errEl.textContent = '请输入 0.01 至 999,999,999.99 元，最多两位小数';
        errEl.hidden = false;
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', errEl.id);
        input.focus();
        return;
      }
      if (cents < sumLimits) {
        errEl.textContent = `总预算不能低于分类限额合计 ${fmtCompactYuan(sumLimits)}`;
        errEl.hidden = false;
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', errEl.id);
        input.focus();
        return;
      }
      window.closeSheet?.(false);
      persistSettings({ amount: cents }, '总预算已更新');
      el('bc-edit-total')?.focus({ preventScroll: true });
    };
  }

  function availableExpenseCategoryNames() {
    if (typeof window.categoryOptions === 'function') {
      return [...new Set(window.categoryOptions('expense').map(([name]) => name))];
    }
    return [...POPULAR_CATEGORIES, '医疗', '教育', '服饰', '通讯', '人情', '其他'];
  }

  function openCategoryChoiceSheet() {
    const bd = ui.budgetData;
    if (!bd || typeof window.showSheet !== 'function') return;
    const limitSet = new Set((bd.limits || []).map(r => r.name));
    const expenseMap = new Map((bd.expenses || []).map(r => [r.name, Number(r.amount || 0)]));
    const names = availableExpenseCategoryNames().filter(name => !limitSet.has(name));

    const headerHtml = `<span class="bc-sheet-head-custom"><span class="bc-sheet-head-emblem is-peach"><svg class="budget-icon bc-head-svg" aria-hidden="true"><use href="${assetsRoot()}budget-icons.svg#plus"/></svg></span><span class="bc-sheet-head-title">选择支出分类</span></span>`;

    if (!names.length) {
      showBudgetSheet('添加分类限额', headerHtml, '<div class="bc-sheet-body"><p class="bc-empty-inline">全部支出分类均已设限。</p></div>', 'budget-cat-pick');
      return;
    }

    names.sort((a, b) => (expenseMap.get(b) || 0) - (expenseMap.get(a) || 0));

    const cellsHtml = names.map((name, idx) => {
      const spent = expenseMap.get(name) || 0;
      const tone = toneForCategory(name, idx);
      return `
        <button type="button" class="bc-cat-pick-cell tone-${tone.name}" data-bc-pick-cat="${esc(name)}">
          <span class="bc-cat-pick-seal">${catArtHtml(name)}</span>
          <b>${esc(name)}</b>
          ${spent > 0 ? `<span class="bc-cat-pick-amt">${esc(fmtShortK(spent))}</span>` : ''}
        </button>`;
    }).join('');

    showBudgetSheet('选择支出分类', headerHtml, `<div class="bc-cat-picker-grid">${cellsHtml}</div>`, 'budget-cat-pick');
    el('sheet-content').querySelector('.bc-cat-picker-grid').onclick = event => {
      const cell = event.target.closest('[data-bc-pick-cat]');
      if (cell) openCategoryLimitSheet(cell.dataset.bcPickCat);
    };
  }

  function openCategoryLimitSheet(name) {
    const bd = ui.budgetData;
    if (!bd || typeof window.showSheet !== 'function') return;
    const limitsMap = new Map((bd.limits || []).map(r => [r.name, Number(r.amount)]));
    const expenseMap = new Map((bd.expenses || []).map(r => [r.name, Number(r.amount || 0)]));
    const exists = limitsMap.has(name);
    const existingLimit = exists ? limitsMap.get(name) : null;
    const spent = expenseMap.get(name) || 0;
    const prevCatSpent = Number((bd.prevExpenses || []).find(r => r.name === name)?.amount || 0);
    const otherLimitsSum = [...limitsMap].filter(([k]) => k !== name).reduce((s, [, v]) => s + v, 0);
    const currentTotal = bd.amount !== null && bd.amount !== undefined ? Number(bd.amount) : null;
    const tone = toneForCategory(name, 0);

    const rebalanceActions = [];
    if (exists && currentTotal !== null && spent > existingLimit) {
      const deficit = spent - existingLimit;
      const flexibleCents = Math.max(0, currentTotal - (otherLimitsSum + existingLimit));
      if (flexibleCents >= deficit) {
        rebalanceActions.push({
          key: 'flex',
          cls: 'is-mint',
          label: `用机动池补足 (+${fmtCompactYuan(deficit)})`,
          run: () => {
            const nextLimits = new Map(limitsMap);
            nextLimits.set(name, spent);
            window.closeSheet?.(false);
            persistSettings({ limits: nextLimits }, `已从机动池补足「${name}」`);
          },
        });
      }
      const donors = [...limitsMap]
        .filter(([other]) => other !== name)
        .map(([other, lim]) => ({ other, lim, surplus: lim - (expenseMap.get(other) || 0) }))
        .filter(d => d.surplus > 0)
        .sort((a, b) => b.surplus - a.surplus);
      for (const donor of donors) {
        if (rebalanceActions.length >= 2) break;
        if (donor.surplus >= deficit) {
          rebalanceActions.push({
            key: `donor-${donor.other}`,
            cls: 'is-sky',
            label: `从「${donor.other}」调剂 ${fmtCompactYuan(deficit)}`,
            run: () => {
              const nextLimits = new Map(limitsMap);
              nextLimits.set(donor.other, donor.lim - deficit);
              nextLimits.set(name, spent);
              window.closeSheet?.(false);
              persistSettings({ limits: nextLimits }, `已从「${donor.other}」调剂至「${name}」`);
            },
          });
        } else if (donor.surplus + flexibleCents >= deficit) {
          rebalanceActions.push({
            key: `mix-${donor.other}`,
            cls: 'is-sky',
            label: `「${donor.other}」余量+机动池补足`,
            run: () => {
              const nextLimits = new Map(limitsMap);
              nextLimits.set(donor.other, donor.lim - donor.surplus);
              nextLimits.set(name, spent);
              window.closeSheet?.(false);
              persistSettings({ limits: nextLimits }, `已调剂「${donor.other}」余量补足「${name}」`);
            },
          });
        }
      }
      if (!rebalanceActions.length) {
        const neededTotal = currentTotal + Math.max(0, deficit - flexibleCents);
        rebalanceActions.push({
          key: 'raise',
          cls: 'is-peach',
          label: `同步上调总预算补足 (+${fmtCompactYuan(neededTotal - currentTotal)})`,
          run: () => {
            const nextLimits = new Map(limitsMap);
            nextLimits.set(name, spent);
            window.closeSheet?.(false);
            persistSettings({ amount: neededTotal, limits: nextLimits }, `已上调总预算并补足「${name}」`);
          },
        });
      }
    }

    const rebalanceHtml = rebalanceActions.length
      ? `<div class="bc-rebalance-panel">
           <span class="bc-rebalance-title">超支 ${esc(fmtCompactYuan(spent - existingLimit))} · 一键平账</span>
           <div class="bc-rebalance-pills">
             ${rebalanceActions.map(a => `<button type="button" class="bc-rebalance-btn ${a.cls}" data-rebalance-key="${esc(a.key)}">${esc(a.label)}</button>`).join('')}
           </div>
         </div>`
      : '';

    const presetItems = smartCategoryPresets(name, prevCatSpent);
    const hasLeftTools = spent > 0 || exists;
    const initVal = existingLimit === null ? '' : toInputYuan(existingLimit);
    const leftChipsHtml = [
      `<span class="bc-stage-chip">已支 <strong>¥${esc(fmtMoney(spent))}</strong></span>`,
      prevCatSpent > 0 ? `<span class="bc-stage-chip">上月 <strong>${esc(fmtCompactYuan(prevCatSpent))}</strong></span>` : '',
    ].filter(Boolean).join('');

    const headerTitle = `${name}信封`;
    const headerHtml = `<span class="bc-sheet-head-custom"><span class="bc-sheet-head-emblem">${catArtHtml(name)}</span><span class="bc-sheet-head-title">${esc(headerTitle)}</span></span>`;

    showBudgetSheet(headerTitle, headerHtml, `
      <form class="plan-form bc-sheet-body" id="bc-limit-form" method="post" novalidate>
        <div class="bc-modal-stage tone-${tone.name}">
          <div class="bc-stage-top tone-${tone.name}">
            <div class="bc-stage-pills">
              <span class="bc-stage-pills-group">${leftChipsHtml}</span>
              <span class="bc-stage-chip">${currentTotal !== null ? `总预算 <strong>${esc(fmtCompactYuan(currentTotal))}</strong>` : '总预算未设'}</span>
            </div>
          </div>
          ${stageWaveSvg(tone.name)}
          <div class="bc-money-stage" id="bc-limit-stage-tap">
            <label class="sr-only" for="bc-stage-amount">${esc(name)}月度限额（元）</label>
            <div class="bc-money-stage-field">
              <span class="bc-stage-yen" aria-hidden="true">¥</span>
              <input id="bc-stage-amount" class="bc-stage-input" name="amount" type="text" inputmode="decimal" maxlength="14" placeholder="0" autocomplete="off" value="${esc(initVal)}"/>
            </div>
          </div>
          <div class="bc-stage-meter">
            <div class="bc-stage-hint-row">
              <p class="bc-stage-hint" id="bc-limit-hint"></p>
              <span class="bc-stage-pct" id="bc-limit-pct"></span>
            </div>
            <div class="bc-stage-meter-track" aria-hidden="true"><span class="bc-stage-meter-fill" id="bc-limit-bar"></span></div>
          </div>
        </div>
        ${rebalanceHtml}
        <div class="bc-stage-presets${prevCatSpent > 0 ? ' has-ref' : ''}" role="group" aria-label="快捷选择分类限额">
          ${presetItems.map(p => `<button type="button" class="bc-stage-preset${p.isRef ? ' is-ref' : ''}" data-preset-yuan="${esc(toInputYuan(p.cents))}">${esc(p.label)}</button>`).join('')}
        </div>
        <p class="account-field-error" id="bc-limit-error" role="alert" hidden></p>
        <div class="bc-sheet-footer${hasLeftTools ? '' : ' is-single'}">
          ${hasLeftTools ? `
            <div class="bc-sheet-foot-left">
              ${spent > 0 ? '<button type="button" class="bc-sheet-pill-btn" id="bc-view-cat-bills">明细 ›</button>' : ''}
              ${exists ? '<button type="button" class="bc-sheet-danger-pill" id="bc-remove-limit">移除限额</button>' : ''}
            </div>` : ''}
          <button type="submit" class="bc-sheet-save-btn" id="bc-limit-submit">保存限额</button>
        </div>
      </form>`, 'budget-limit-editor');

    const form = el('bc-limit-form');
    form.querySelectorAll('[data-rebalance-key]').forEach(btn => {
      const action = rebalanceActions.find(a => a.key === btn.dataset.rebalanceKey);
      if (action) btn.onclick = () => action.run();
    });
    const input = form.elements.namedItem('amount');
    const hintEl = el('bc-limit-hint');
    const pctEl = el('bc-limit-pct');
    const barEl = el('bc-limit-bar');
    const errEl = el('bc-limit-error');
    const submitBtn = el('bc-limit-submit');

    el('bc-limit-stage-tap')?.addEventListener('click', e => {
      if (e.target !== input) input.focus();
    });

    function computeLinkedTotal(cents) {
      if (cents <= 0) return currentTotal;
      const needed = otherLimitsSum + cents;
      if (currentTotal === null) return needed;
      return needed > currentTotal ? needed : currentTotal;
    }

    function syncLimitHint() {
      const raw = input.value.trim();
      const cents = /^\d+(?:\.\d{1,2})?$/.test(raw) ? Math.round(Number(raw) * 100) : 0;
      hintEl.classList.remove('is-warn', 'is-active');
      barEl.classList.remove('is-warn');
      if (cents <= 0) {
        hintEl.textContent = exists ? `当前限额 ${fmtCompactYuan(existingLimit)}` : '点击金额或下方档位封顶';
        pctEl.textContent = '';
        barEl.style.inlineSize = '0%';
        submitBtn.textContent = '保存限额';
        return;
      }
      const needed = otherLimitsSum + cents;
      if (currentTotal === null) {
        hintEl.classList.add('is-warn');
        barEl.classList.add('is-warn');
        hintEl.textContent = `保存将同步开启月预算 ${fmtCompactYuan(needed)}`;
        pctEl.textContent = '同步开启';
        barEl.style.inlineSize = '100%';
        submitBtn.textContent = '设定并保存';
      } else if (needed > currentTotal) {
        hintEl.classList.add('is-warn');
        barEl.classList.add('is-warn');
        hintEl.textContent = `超出总预算，保存将同步上调至 ${fmtCompactYuan(needed)}`;
        pctEl.textContent = `+${fmtCompactYuan(needed - currentTotal)}`;
        barEl.style.inlineSize = '100%';
        submitBtn.textContent = '上调并保存';
      } else {
        const sharePct = currentTotal > 0 ? Math.max(1, Math.round((cents * 100) / currentTotal)) : 0;
        hintEl.classList.add('is-active');
        hintEl.textContent = `机动共享池余 ${fmtCompactYuan(currentTotal - needed)}`;
        pctEl.textContent = `占总额 ${sharePct}%`;
        barEl.style.inlineSize = `${Math.min(100, Math.max(3.5, sharePct))}%`;
        submitBtn.textContent = '保存限额';
      }
    }

    const syncPresetState = bindPresetButtons(form, input, () => {
      errEl.textContent = '';
      errEl.hidden = true;
      syncLimitHint();
    });

    input.oninput = () => {
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
      errEl.textContent = '';
      errEl.hidden = true;
      syncStageInputWidth(input);
      syncPresetState();
      syncLimitHint();
    };
    syncLimitHint();

    el('bc-view-cat-bills')?.addEventListener('click', () => openCategoryBillsSheet(name));
    el('bc-remove-limit')?.addEventListener('click', () => {
      limitsMap.delete(name);
      window.closeSheet?.(false);
      persistSettings({ limits: limitsMap }, `已移除${name}限额`);
    });

    form.onsubmit = event => {
      event.preventDefault();
      const raw = input.value.trim();
      const cents = /^\d+(?:\.\d{1,2})?$/.test(raw) ? Math.round(Number(raw) * 100) : 0;
      if (cents <= 0 || cents > MAX_AMOUNT) {
        errEl.textContent = '请输入 0.01 至 999,999,999.99 元，最多两位小数';
        errEl.hidden = false;
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', errEl.id);
        input.focus();
        return;
      }
      const nextTotal = computeLinkedTotal(cents);
      if (nextTotal > MAX_AMOUNT) {
        errEl.textContent = '总预算不能超过 999,999,999.99 元';
        errEl.hidden = false;
        input.setAttribute('aria-invalid', 'true');
        input.focus();
        return;
      }
      limitsMap.set(name, cents);
      window.closeSheet?.(false);
      persistSettings({ amount: nextTotal, limits: limitsMap }, `${name}限额已保存`);
    };
  }

  function toggleBillExclusion(recordId, nextExclude, onDone) {
    const b = bridgeObj();
    if (b && typeof b.setRecordBudgetExclusion === 'function') {
      try {
        const res = JSON.parse(b.setRecordBudgetExclusion(ui.book || activeBookDbName(), Number(recordId), Boolean(nextExclude)));
        if (!res?.ok) throw Error(res?.error || '操作失败，请重试');
      } catch (err) {
        window.notify?.(err.message || '操作失败，请重试');
        return false;
      }
      if (typeof window.refresh === 'function') window.refresh(true);
      invalidateMonthCaches();
      loadMonthData(ui.month);
    } else if (Array.isArray(typeof records !== 'undefined' ? records : null)) {
      const rec = records.find(r => Number(r.id) === Number(recordId));
      if (rec) rec.excludeFromBudget = Boolean(nextExclude);
      invalidateMonthCaches();
      loadMonthData(ui.month);
    }
    renderPage(true);
    window.notify?.(nextExclude ? '已设为不计预算' : '已恢复计入预算');
    if (typeof onDone === 'function') onDone();
    return true;
  }

  function openCategoryBillsSheet(name) {
    if (typeof window.showSheet !== 'function') return;
    const b = bridgeObj();
    let list = [];
    let offset = 0;
    let hasMore = false;
    const monthLabel = `${Number(ui.month.slice(0, 4))}年${Number(ui.month.slice(5, 7))}月`;
    const headerHtml = `<span class="bc-sheet-head-custom"><span class="bc-sheet-head-emblem">${catArtHtml(name)}</span><span class="bc-sheet-head-title">${esc(name)}明细</span></span>`;

    function loadMore(append = false) {
      if (b && typeof b.categoryRecords === 'function') {
        try {
          const res = JSON.parse(b.categoryRecords(ui.month, name, 'EXPENSE', offset));
          if (!res?.ok) throw Error(res?.error || '明细读取失败');
          const rows = (res.records || []).filter(r => r.state === 'POSTED');
          list = append ? [...list, ...rows] : rows;
          offset += (res.records || []).length;
          hasMore = Boolean(res.hasMore);
        } catch (err) {
          showBudgetSheet(`${name}明细`, headerHtml, `<p class="bc-empty-inline" role="alert">${esc(err.message)}</p>`, 'budget-cat-bills');
          return;
        }
      } else {
        const allRecords = Array.isArray(typeof records !== 'undefined' ? records : null) ? records : [];
        const prefix = `${ui.month}-`;
        list = allRecords.filter(r => r && r.category === name && r.direction === 'EXPENSE' && r.state === 'POSTED' &&
          (typeof window.localTime === 'function' ? window.localTime(r.occurredAt).startsWith(prefix) : true))
          .sort((a, b2) => Number(b2.occurredAt || 0) - Number(a.occurredAt || 0));
        hasMore = false;
      }

      const countedSum = list.filter(r => !r.excludeFromBudget).reduce((s, r) => s + Number(r.amountCents || 0), 0);
      const excludedSum = list.filter(r => r.excludeFromBudget).reduce((s, r) => s + Number(r.amountCents || 0), 0);
      const rowsHtml = renderRecordListRows(list, '本月该分类暂无已入账支出。');

      showBudgetSheet(`${name}明细`, headerHtml, `
        <div class="bc-sheet-body">
          <div class="bc-sheet-banner">
            <span class="bc-banner-copy">
              <span>${esc(monthLabel)} · ${list.length} 笔 · <strong>¥${esc(fmtMoney(countedSum))}</strong></span>
              ${excludedSum > 0 ? `<small>已免计 ¥${esc(fmtMoney(excludedSum))}</small>` : ''}
            </span>
            <button type="button" class="bc-banner-action-pill" id="bc-bills-limit">调限额 ›</button>
          </div>
          ${rowsHtml}
          ${hasMore ? '<button type="button" class="load-more-records" id="bc-bills-more">加载更多</button>' : ''}
        </div>`, 'budget-cat-bills');

      const host = el('sheet-content');
      host.querySelectorAll('[data-bc-bill]').forEach(btn => {
        btn.onclick = () => {
          const rid = Number(btn.dataset.bcBill);
          if (rid > 0 && typeof window.openRecord === 'function') {
            window.closeSheet?.(false);
            window.openRecord(rid, { trigger: btn });
          }
        };
      });
      host.querySelectorAll('[data-bc-excl]').forEach(btn => {
        btn.onclick = () => {
          toggleBillExclusion(Number(btn.dataset.bcExcl), btn.dataset.next === '1', () => openCategoryBillsSheet(name));
        };
      });
      el('bc-bills-more')?.addEventListener('click', () => loadMore(true));
      el('bc-bills-limit')?.addEventListener('click', () => openCategoryLimitSheet(name));
    }

    loadMore(false);
  }

  function openExcludedBillsSheet() {
    if (typeof window.showSheet !== 'function') return;
    const b = bridgeObj();
    let list = [];
    let offset = 0;
    let hasMore = false;
    const monthLabel = `${Number(ui.month.slice(0, 4))}年${Number(ui.month.slice(5, 7))}月`;
    const tagSvg = `<svg class="bc-head-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2L4 6v6c0 5.5 3.4 9.6 8 11 4.6-1.4 8-5.5 8-11V6l-8-4Z"/><path d="m9 12 2 2 4-4"/></svg>`;
    const headerHtml = `<span class="bc-sheet-head-custom"><span class="bc-sheet-head-emblem is-butter">${tagSvg}</span><span class="bc-sheet-head-title">免计预算账单</span></span>`;

    function loadMore(append = false) {
      if (b && typeof b.budgetExcludedRecords === 'function') {
        try {
          const res = JSON.parse(b.budgetExcludedRecords(ui.book || activeBookDbName(), ui.month, offset));
          if (!res?.ok) throw Error(res?.error || '明细读取失败');
          const rows = (res.records || []).filter(r => r.state === 'POSTED');
          list = append ? [...list, ...rows] : rows;
          offset += (res.records || []).length;
          hasMore = Boolean(res.hasMore);
        } catch (err) {
          showBudgetSheet('免计预算账单', headerHtml, `<p class="bc-empty-inline" role="alert">${esc(err.message)}</p>`, 'budget-excluded-bills');
          return;
        }
      } else {
        const allRecords = Array.isArray(typeof records !== 'undefined' ? records : null) ? records : [];
        const prefix = `${ui.month}-`;
        list = allRecords.filter(r => r && r.direction === 'EXPENSE' && r.state === 'POSTED' && r.excludeFromBudget &&
          (typeof window.localTime === 'function' ? window.localTime(r.occurredAt).startsWith(prefix) : true))
          .sort((a, b2) => Number(b2.occurredAt || 0) - Number(a.occurredAt || 0));
        hasMore = false;
      }

      const sumCents = list.reduce((s, r) => s + Number(r.amountCents || 0), 0);
      const rowsHtml = renderRecordListRows(list, '本月暂无豁免不计入预算的支出账单。');

      showBudgetSheet('免计预算账单', headerHtml, `
        <div class="bc-sheet-body">
          <div class="bc-sheet-banner">
            <span>${esc(monthLabel)} · 共 ${list.length} 笔</span>
            <span>合计 <strong>¥${esc(fmtMoney(sumCents))}</strong></span>
          </div>
          ${rowsHtml}
          ${hasMore ? '<button type="button" class="load-more-records" id="bc-excl-more">加载更多</button>' : ''}
        </div>`, 'budget-excluded-bills');

      const host = el('sheet-content');
      host.querySelectorAll('[data-bc-bill]').forEach(btn => {
        btn.onclick = () => {
          const rid = Number(btn.dataset.bcBill);
          if (rid > 0 && typeof window.openRecord === 'function') {
            window.closeSheet?.(false);
            window.openRecord(rid, { trigger: btn });
          }
        };
      });
      host.querySelectorAll('[data-bc-excl]').forEach(btn => {
        btn.onclick = () => {
          toggleBillExclusion(Number(btn.dataset.bcExcl), btn.dataset.next === '1', () => openExcludedBillsSheet());
        };
      });
      el('bc-excl-more')?.addEventListener('click', () => loadMore(true));
    }

    loadMore(false);
  }

  function openSafeToSpendSheet() {
    if (typeof window.showSheet !== 'function' || !ui.budgetData) return;
    const bd = ui.budgetData;
    const safe = ui.safeData;
    const { elapsed, dim, isCurrent, isFuture } = computeElapsedDays();
    const amount = Number(bd.amount || 0);
    const spent = Number(bd.spent || 0);
    const shieldSvg = `<svg class="budget-icon bc-head-svg" aria-hidden="true"><use href="${assetsRoot()}budget-icons.svg#shield-check"/></svg>`;

    if (isCurrent && safe) {
      const remToday = Number(safe.todayRemainingCents || 0);
      const isOver = remToday < 0;
      const allow = Number(safe.todayAllowanceCents || 0);
      const remDays = Number(safe.remainingDaysIncludingToday || 1);
      const fixed = Number(safe.unpaidFixedExpenseCents || 0);
      const before = Number(safe.spentBeforeTodayCents || 0);
      const todaySp = Number(safe.todaySpentCents || 0);
      const tomorrow = Number(safe.tomorrowProjectedAllowanceCents || 0);
      const poolBefore = Math.max(0, Number(safe.monthBudgetCents || 0) - before - fixed);

      const headerHtml = `<span class="bc-sheet-head-custom"><span class="bc-sheet-head-emblem ${isOver ? 'is-peach' : 'is-mint'}">${shieldSvg}</span><span class="bc-sheet-head-title">今日安心花算式</span></span>`;

      showBudgetSheet('今日安心花算式', headerHtml, `
        <div class="bc-sheet-body">
          <div class="bc-safe-result-card${isOver ? ' is-warn' : ''}">
            <div class="bc-safe-res-left">
              <strong>${isOver ? '今日已超日额' : '今日还可安心花'}</strong>
              <span class="bc-safe-days-chip">含今日剩 ${remDays} 天</span>
            </div>
            <strong class="bc-safe-res-amt">${isOver ? '−' : ''}¥${esc(fmtMoney(Math.abs(remToday)))}</strong>
          </div>
          <div class="bc-formula-steps">
            <div class="bc-formula-step">
              <span class="bc-step-num">1</span>
              <span class="bc-step-copy">
                <b>可用预算池</b>
                <small>${esc(fmtCompactYuan(safe.monthBudgetCents))} − 昨前 ${esc(fmtCompactYuan(before))}${fixed > 0 ? ` − 预留 ${esc(fmtCompactYuan(fixed))}` : ''}</small>
              </span>
              <strong class="bc-step-val">¥${esc(fmtMoney(poolBefore))}</strong>
            </div>
            <div class="bc-formula-step">
              <span class="bc-step-num">2</span>
              <span class="bc-step-copy">
                <b>今日基准额</b>
                <small>可用池 ÷ 含今日 ${remDays} 天</small>
              </span>
              <strong class="bc-step-val">¥${esc(fmtMoney(allow))}</strong>
            </div>
            <div class="bc-formula-step">
              <span class="bc-step-num is-final">3</span>
              <span class="bc-step-copy">
                <b>今日净余额</b>
                <small>基准 ${esc(fmtCompactYuan(allow))} − 今日已支 ${esc(fmtCompactYuan(todaySp))}</small>
              </span>
              <strong class="bc-step-val ${isOver ? 'is-danger' : 'is-mint'}">${isOver ? '−' : ''}¥${esc(fmtMoney(Math.abs(remToday)))}</strong>
            </div>
          </div>
          <div class="bc-safe-tomorrow">明日预计基准 <strong>¥${esc(fmtMoney(tomorrow))}</strong> / 天</div>
        </div>`, 'budget-kpi-safe');
      return;
    }

    const avgDays = isFuture ? dim : Math.max(1, elapsed);
    const avgVal = isFuture ? Math.floor(amount / dim) : Math.floor(spent / avgDays);
    const headerHtml = `<span class="bc-sheet-head-custom"><span class="bc-sheet-head-emblem is-mint">${shieldSvg}</span><span class="bc-sheet-head-title">日均额度拆解</span></span>`;
    showBudgetSheet('日均额度拆解', headerHtml, `
      <div class="bc-sheet-body">
        <div class="bc-safe-result-card">
          <div class="bc-safe-res-left">
            <strong>${isFuture ? '计划日均配额' : '当月日均支出'}</strong>
            <span class="bc-safe-days-chip">${isFuture ? `共 ${dim} 天` : `统计 ${avgDays} 天`}</span>
          </div>
          <strong class="bc-safe-res-amt">¥${esc(fmtMoney(avgVal))}</strong>
        </div>
        <div class="bc-formula-steps">
          <div class="bc-formula-step">
            <span class="bc-step-num">1</span>
            <span class="bc-step-copy">
              <b>月度总预算</b>
              <small>全月预算上限</small>
            </span>
            <strong class="bc-step-val">${esc(fmtCompactYuan(amount))}</strong>
          </div>
          <div class="bc-formula-step">
            <span class="bc-step-num is-final">2</span>
            <span class="bc-step-copy">
              <b>${isFuture ? '均摊口径' : '计入支出'}</b>
              <small>${isFuture ? `按 ${dim} 天均分` : `共统计 ${avgDays} 天`}</small>
            </span>
            <strong class="bc-step-val">¥${esc(fmtMoney(spent))}</strong>
          </div>
        </div>
      </div>`, 'budget-kpi-safe');
  }

  function openFixedPlansDrillSheet() {
    if (typeof window.showSheet !== 'function') return;
    const unpaid = (Array.isArray(ui.paymentsData) ? ui.paymentsData : [])
      .filter(p => !p.paid && p.planDirection !== 'INCOME');
    const total = unpaid.reduce((s, p) => s + Number(p.amount || 0), 0);
    const planSvg = `<svg class="bc-head-svg" aria-hidden="true"><use href="${assetsRoot()}budget-icons.svg#plan"/></svg>`;
    const headerHtml = `<span class="bc-sheet-head-custom"><span class="bc-sheet-head-emblem is-sky">${planSvg}</span><span class="bc-sheet-head-title">待缴固定预留</span></span>`;

    const listHtml = unpaid.length ? `
      <div class="bc-drill-list">
        ${unpaid.map(p => `
          <div class="bc-drill-row">
            <span class="bc-drill-main">
              <b>${esc(p.name || '固定计划')}</b>
              <small>预计扣款 ${esc(p.due || ui.month)}</small>
            </span>
            <strong>¥${esc(fmtMoney(p.amount))}</strong>
          </div>`).join('')}
      </div>` : '<p class="bc-empty-inline">本月暂无待扣固定支出计划。</p>';

    showBudgetSheet('待缴固定预留', headerHtml, `
      <div class="bc-sheet-body">
        <div class="bc-sheet-banner">
          <span>待缴 ${unpaid.length} 项</span>
          <span>合计预留 <strong>¥${esc(fmtMoney(total))}</strong></span>
        </div>
        ${listHtml}
        <div class="bc-sheet-footer is-single">
          <button type="button" class="bc-sheet-save-btn" id="bc-go-plans">管理缴费订阅 ›</button>
        </div>
      </div>`, 'budget-kpi-fixed');

    el('bc-go-plans')?.addEventListener('click', () => {
      window.closeSheet?.(false);
      if (window.ThemeTwoPaymentPlans?.open) window.ThemeTwoPaymentPlans.open({ month: ui.month });
      else if (typeof go === 'function') go('plans');
    });
  }

  function openInstallmentOrScopeSheet() {
    const bd = ui.budgetData;
    if (!bd) return;
    const inst = bd.installmentAmortization || {};
    const activeCount = Number(inst.activeCount || 0);
    const monthDue = Number(inst.monthDueCents || 0);
    const delta = Number(inst.budgetDeltaCents || 0);
    const excludedCount = Number(bd.excludedCount || 0);

    if (delta === 0 && activeCount === 0) {
      if (excludedCount > 0) {
        openExcludedBillsSheet();
        return;
      }
      ui.tab = 'envelopes';
      renderPage(false);
      return;
    }

    if (typeof window.showSheet !== 'function') return;
    const layerSvg = `<svg class="bc-head-svg" aria-hidden="true"><use href="${assetsRoot()}budget-icons.svg#layers-line"/></svg>`;
    const headerHtml = `<span class="bc-sheet-head-custom"><span class="bc-sheet-head-emblem is-lavender">${layerSvg}</span><span class="bc-sheet-head-title">分期摊销调节</span></span>`;

    showBudgetSheet('分期摊销调节', headerHtml, `
      <div class="bc-sheet-body">
        <div class="bc-drill-list">
          <div class="bc-drill-row"><span>进行中分期计划</span><strong>${activeCount} 笔</strong></div>
          <div class="bc-drill-row"><span>本月应摊本息</span><strong>¥${esc(fmtMoney(monthDue))}</strong></div>
          <div class="bc-drill-row">
            <span>对本月预算净调节</span>
            <strong class="${delta < 0 ? 'is-mint' : 'is-accent'}">${delta > 0 ? '+' : '−'}¥${esc(fmtMoney(Math.abs(delta)))}</strong>
          </div>
        </div>
        <div class="bc-sheet-footer is-single">
          <button type="button" class="bc-sheet-save-btn" id="bc-go-installments">前往分期管理 ›</button>
        </div>
      </div>`, 'budget-kpi-install');

    el('bc-go-installments')?.addEventListener('click', () => {
      window.closeSheet?.(false);
      window.ThemeTwoInstallments?.open?.();
    });
  }

  function openSurplusToWishSheet(surplusCents) {
    if (typeof window.showSheet !== 'function') return;
    const yearNum = Number(ui.month.slice(0, 4));
    const monthNum = Number(ui.month.slice(5, 7));
    const ov = getPlansOverviewSafe();
    const allGoals = Array.isArray(ov?.goals) ? ov.goals : [];
    const activeGoals = allGoals.filter(g => Number(g.saved || 0) < Number(g.target || 0));
    const goals = activeGoals.length ? activeGoals : allGoals;
    const depositFn = typeof depositToGoal === 'function' ? depositToGoal : window.depositToGoal;
    const wishSvg = `<svg class="bc-head-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.2 4.6L19 9.8l-4.8 2.2L12 16.6 9.8 12 5 9.8l4.8-2.2L12 3z"/></svg>`;
    const headerHtml = `<span class="bc-sheet-head-custom"><span class="bc-sheet-head-emblem is-mint">${wishSvg}</span><span class="bc-sheet-head-title">结余存入心愿</span></span>`;

    if (!goals.length || typeof depositFn !== 'function') {
      showBudgetSheet('结余存入心愿', headerHtml, `
        <div class="bc-sheet-body">
          <div class="bc-sheet-banner">
            <span>${yearNum}年${monthNum}月结余</span>
            <strong>¥${esc(fmtMoney(surplusCents))}</strong>
          </div>
          <p class="bc-empty-inline">${!goals.length ? '当前还没有进行中的心愿储蓄' : '请先在计划页开启心愿存款'}</p>
          <div class="bc-sheet-footer is-single">
            <button type="button" class="bc-sheet-save-btn" id="bc-go-create-wish">去心愿储蓄 ›</button>
          </div>
        </div>`, 'budget-surplus-wish');
      el('bc-go-create-wish')?.addEventListener('click', () => {
        window.closeSheet?.(false);
        if (typeof go === 'function') go('plans');
      });
      return;
    }

    const noteText = `${yearNum}年${monthNum}月预算结余转入`;
    showBudgetSheet('选择要存入的心愿', headerHtml, `
      <div class="bc-sheet-body">
        <div class="bc-sheet-banner">
          <span>${yearNum}年${monthNum}月预算结余</span>
          <strong>¥${esc(fmtMoney(surplusCents))}</strong>
        </div>
        <div class="bc-drill-list">
          ${goals.map(g => {
            const pct = Number(g.target || 0) > 0 ? Math.min(100, LedgerThemes.roundWishPercent((Number(g.saved || 0) * 100) / Number(g.target))) : 0;
            return `
              <button type="button" class="bc-drill-row is-clickable" data-bc-wish-id="${Number(g.id)}">
                <span class="bc-drill-main">
                  <b>${esc(g.name || '心愿目标')}</b>
                  <small>已攒 ¥${esc(fmtMoney(g.saved || 0))} / 目标 ¥${esc(fmtMoney(g.target || 0))}（${pct}%）</small>
                </span>
                <span class="bc-drill-arrow">存入 ›</span>
              </button>`;
          }).join('')}
        </div>
      </div>`, 'budget-surplus-wish');

    el('sheet-content').querySelectorAll('[data-bc-wish-id]').forEach(btn => {
      btn.onclick = () => {
        const goal = goals.find(g => Number(g.id) === Number(btn.dataset.bcWishId));
        if (!goal) return;
        window.closeSheet?.(false);
        depositFn(goal, surplusCents, noteText);
      };
    });
  }

  function open(targetMonth, trigger = null) {
    const screen = el('budget-center');
    if (!screen) return false;
    bindChrome();

    const prevPage = typeof page === 'string' ? page : 'home';
    if (prevPage && prevPage !== 'budget-center') {
      ui.returnPage = prevPage;
      ui.returnTriggerSelector = rememberTriggerSelector(trigger);
    }

    const nowYm = currentMonthIso();
    const cleanMonth = VALID_MONTH.test(String(targetMonth || '').trim()) ? String(targetMonth).trim() : nowYm;
    ui.month = cleanMonth;
    ui.selectedChartDay = 0;

    if (typeof go === 'function' && prevPage !== 'budget-center') {
      go('budget-center', null, false);
    }
    loadMonthData(cleanMonth);
    const ok = renderPage(false);
    screen.scrollTop = 0;
    el('budget-center-title')?.focus({ preventScroll: true });
    if (typeof remember === 'function') remember();
    return ok;
  }

  function back() {
    if (el('sheet')?.open) {
      window.closeSheet?.();
      return true;
    }
    const dest = ui.returnPage && ui.returnPage !== 'budget-center' ? ui.returnPage : 'home';
    const sel = ui.returnTriggerSelector;
    if (typeof go === 'function') go(dest, null, false);
    if (sel) {
      const target = el(dest)?.querySelector(sel) || document.querySelector(sel);
      target?.focus?.({ preventScroll: true });
    } else if (dest === 'home') {
      document.querySelector('[data-service="budget"]')?.focus?.({ preventScroll: true });
    }
    return true;
  }

  function state() {
    return {
      month: ui.month,
      tab: ui.tab,
      chartMode: ui.chartMode,
      billFilter: ui.billFilter,
      selectedChartDay: ui.selectedChartDay,
      returnPage: ui.returnPage,
      returnTriggerSelector: ui.returnTriggerSelector,
    };
  }

  function restore(saved) {
    if (!el('budget-center')) return;
    const nowYm = currentMonthIso();
    ui.month = VALID_MONTH.test(String(saved?.month || '')) ? saved.month : nowYm;
    ui.tab = VALID_TABS.has(saved?.tab) ? saved.tab : 'envelopes';
    ui.chartMode = VALID_CHART_MODES.has(saved?.chartMode) ? saved.chartMode : 'daily';
    ui.billFilter = VALID_BILL_FILTERS.has(saved?.billFilter) ? saved.billFilter : 'all';
    ui.selectedChartDay = Number.isInteger(saved?.selectedChartDay) ? saved.selectedChartDay : 0;
    ui.returnPage = saved?.returnPage && saved.returnPage !== 'budget-center' ? saved.returnPage : 'home';
    ui.returnTriggerSelector = typeof saved?.returnTriggerSelector === 'string' ? saved.returnTriggerSelector : '';
    bindChrome();
    if (typeof go === 'function') go('budget-center', null, false);
    loadMonthData(ui.month);
    renderPage(false);
  }

  function refreshPage() {
    if (typeof page === 'string' && page === 'budget-center') {
      invalidateMonthCaches();
      loadMonthData(ui.month || currentMonthIso());
      renderPage(true);
    }
  }

  function checkBook(book) {
    if (ui.book && ui.book !== book && typeof page === 'string' && page === 'budget-center') {
      ui.book = book;
      invalidateMonthCaches();
      loadMonthData(ui.month || currentMonthIso());
      renderPage(false);
    }
  }

  return {
    open,
    back,
    state,
    restore,
    refresh: refreshPage,
    checkBook,
  };
})();

window.LedgerMonthlyBudget = {
  open(period, _animate, trigger = null) {
    return window.ThemeTwoBudget.open(period, trigger);
  },
  back() {
    if (typeof page === 'string' && page === 'budget-center') {
      return window.ThemeTwoBudget.back();
    }
    return false;
  },
  checkBook(book) {
    window.ThemeTwoBudget.checkBook(book);
  },
};
