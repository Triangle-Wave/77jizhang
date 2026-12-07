'use strict';

function themeTwoMonthlyReportPage(assets) {
  const backIcon = '<svg class="budget-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>';
  const chevronLeft = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>';
  const chevronRight = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>';
  const chevronDown = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
  const sparkleIcon = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 1.6l1.35 3.65L13 6.6l-3.65 1.35L8 11.6 6.65 7.95 3 6.6l3.65-1.35L8 1.6z"/><path d="M12.6 10.6l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6.6-1.6z" stroke-width="1.3"/></svg>';
  return `
  <section aria-labelledby="monthly-review-title" class="screen app screen-monthly-review mr2-page" id="monthly-review">
    <header class="mr2-header" id="mr2-header">
      <button type="button" id="monthly-review-back" class="mr2-back-btn" aria-label="返回">${backIcon}</button>
      <h1 id="monthly-review-title" tabindex="-1">月度账单</h1>
      <div class="mr2-header-right">
        <button type="button" id="mr-privacy-toggle" class="mr2-icon-pill" aria-pressed="false" aria-label="隐藏或显示页面金额"></button>
        <button type="button" id="mr-head-poster" class="mr2-peach-pill">${sparkleIcon}<span>晒单</span></button>
        <button type="button" id="mr-head-story" class="mr2-peach-pill" hidden>${sparkleIcon}<span>年度故事 ›</span></button>
      </div>
    </header>
    <div class="mr2-subbar monthly-review-subbar">
      <div class="mr2-subbar-left">
        <div class="mr2-stepper monthly-review-stepper" role="group" aria-label="切换复盘月份">
          <button type="button" id="monthly-review-prev" aria-label="上一个月">${chevronLeft}</button>
          <button type="button" id="monthly-review-pick" class="mr2-period-pick" aria-haspopup="dialog" aria-label="选择复盘月份">
            <span id="monthly-review-month"></span>${chevronDown}
          </button>
          <button type="button" id="monthly-review-next" aria-label="下一个月">${chevronRight}</button>
        </div>
        <button type="button" id="mr-book-chip" class="mr2-book-chip" aria-haspopup="dialog" aria-label="切换账本">
          <i class="mr2-book-dot" aria-hidden="true"></i>
          <span id="mr-book-name">日常账本</span>
        </button>
      </div>
      <div id="review-period-mode" class="mr2-seg review-period-mode" role="group" aria-label="切换统计维度">
        <button type="button" data-review-mode="month" aria-pressed="true">月报</button>
        <button type="button" data-review-mode="year" aria-pressed="false">年报</button>
      </div>
    </div>
    <div id="monthly-review-body" class="mr2-body monthly-review-body"></div>
    <div id="mr2-share-studio" class="mr2-studio" data-studio-mood="peach" hidden aria-label="晒单手账馆"></div>
  </section>`;
}

window.ThemeTwoMonthlyReport = (() => {
  const VALID_MONTH = /^(?:20[0-9]{2}|2100)-(?:0[1-9]|1[0-2])$/;
  const POSTER_W = 1080;
  const POSTER_H = 1440;
  const POSTER_FONT = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, -apple-system, sans-serif';
  const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];
  const TONE_PALETTE = [
    { stroke: '#fa6552', bar: 'coral', grad: ['#ffa062', '#fa6552'] },
    { stroke: '#f2b43c', bar: 'butter', grad: ['#ffd466', '#f2b43c'] },
    { stroke: '#45b889', bar: 'mint', grad: ['#6bd6a8', '#3aa97b'] },
    { stroke: '#5b95df', bar: 'sky', grad: ['#7fb1ef', '#5b95df'] },
    { stroke: '#b48ce2', bar: 'lavender', grad: ['#cba9ee', '#986ec9'] },
  ];
  const STUDIO_EDITIONS = ['zine', 'receipt', 'calendar'];
  const STUDIO_MOODS = {
    peach: {
      label: '蜜桃暖白',
      cardTop: '#fff5ee',
      cardMid: '#fffaf6',
      aura: 'rgba(255, 212, 198, 0.72)',
      matStops: ['#fff3ec', '#fceae4'],
      notchBg: '#faeae3',
      calGlow: '#dcf5ea',
      calGlow2: '#ffe9e2',
    },
    mint: {
      label: '薄荷清透',
      cardTop: '#f1fcf6',
      cardMid: '#f9fefb',
      aura: 'rgba(196, 242, 222, 0.72)',
      matStops: ['#edfaf3', '#e2f5ec'],
      notchBg: '#e6f7ef',
      calGlow: '#ccf2e1',
      calGlow2: '#e6f8f0',
    },
    sky: {
      label: '晴空微风',
      cardTop: '#f2f8ff',
      cardMid: '#fafdff',
      aura: 'rgba(204, 229, 255, 0.74)',
      matStops: ['#eef6ff', '#e3effd'],
      notchBg: '#e7f1fe',
      calGlow: '#dceeff',
      calGlow2: '#eef5ff',
    },
  };
  const SEAL_PRESETS = [
    { label: '稳健生活', zineBottom: '稳健生活', receiptTop: '稳健生活', receiptSub: '准予快乐', calTop: '稳健生活' },
    { label: '人间清醒', zineBottom: '人间清醒', receiptTop: '人间清醒', receiptSub: '克制有度', calTop: '人间清醒' },
    { label: '准予快乐', zineBottom: '准予快乐', receiptTop: '准予快乐', receiptSub: '万事顺遂', calTop: '准予快乐' },
    { label: '收支有度', zineBottom: '收支有度', receiptTop: '核验通过', receiptSub: '收支有度', calTop: '收支有度' },
  ];

  const ui = {
    mode: 'month',          // 'month' | 'year'
    month: '',
    year: new Date().getFullYear(),
    returnPage: 'home',
    privacy: false,
    rankTab: 'category',    // 'category' | 'merchant'
    posterStyle: 'zine',    // 'zine' | 'receipt' | 'calendar'
    studioMood: 'peach',    // 'peach' | 'mint' | 'sky'
    sealIdx: 0,
    studioOpen: false,
    studioKind: 'month',
    studioHideAmounts: true,
    studioTrigger: null,
    savedScrollTop: 0,
    captionTimer: null,
    cachedMonth: null,
    cachedYear: null,
    cachedHeatmap: null,
    cachedMerchants: null,
    domBound: false,
    lastHeaderScrolled: false,
  };

  const posterImgCache = new Map();
  const featheredArtCache = new Map();
  let studioRepaintHook = null;

  function el(id) { return document.getElementById(id); }
  function assetsRoot() { return window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/'; }
  function bridge() {
    if (window.LedgerNative) return window.LedgerNative;
    if (typeof native !== 'undefined' && native) return native;
    return null;
  }
  function esc(v) {
    if (typeof window.escapeText === 'function') return window.escapeText(v);
    return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function fmtNum(cents) {
    const abs = Math.abs(Number(cents || 0));
    if (typeof window.money === 'function') return window.money(abs);
    return (abs / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function fmtYuan(cents) {
    const n = Number(cents || 0);
    return `${n < 0 ? '-' : ''}¥${fmtNum(n)}`;
  }
  function fmtSignedYuan(cents) {
    const n = Number(cents || 0);
    return `${n < 0 ? '-' : n > 0 ? '+' : ''}¥${fmtNum(n)}`;
  }
  function stubDdHtml(cents, { signed = false, masked = false, cls = '' } = {}) {
    const text = masked ? '¥****' : (signed ? fmtSignedYuan(cents) : fmtYuan(cents));
    const classes = [cls, !masked && text.length >= 11 ? 'is-long' : ''].filter(Boolean).join(' ');
    return `<dd${classes ? ` class="${classes}"` : ''}>${esc(text)}</dd>`;
  }
  function fmtCompactYuan(cents) {
    const abs = Math.abs(Number(cents || 0));
    const sign = Number(cents || 0) < 0 ? '-' : '';
    if (abs % 100 === 0) {
      return `${sign}¥${(abs / 100).toLocaleString('en-US')}`;
    }
    return `${sign}¥${fmtNum(abs)}`;
  }
  function fmtCellCompact(cents) {
    const yuan = Math.abs(Number(cents || 0)) / 100;
    if (yuan <= 0) return '';
    if (yuan >= 10000) return `-${(yuan / 10000).toFixed(1).replace(/\.0$/, '')}w`;
    if (yuan >= 1000) return `-${(yuan / 1000).toFixed(1).replace(/\.0$/, '')}k`;
    return `-${Number.isInteger(yuan) ? yuan : yuan.toFixed(0)}`;
  }
  function splitYuanHtml(cents, { signed = false, masked = false } = {}) {
    if (masked) {
      return '<span class="sym">¥</span><span class="int">****</span>';
    }
    const n = Number(cents || 0);
    const full = fmtNum(n);
    const dot = full.indexOf('.');
    const intPart = dot >= 0 ? full.slice(0, dot) : full;
    const decPart = dot >= 0 ? full.slice(dot) : '';
    const prefix = n < 0 ? '-' : (signed && n > 0 ? '+' : '');
    return `<span class="sym">${prefix}¥</span><span class="int">${esc(intPart)}</span>${decPart ? `<span class="dec">${esc(decPart)}</span>` : ''}`;
  }
  function todayIso() {
    if (typeof window.localTime === 'function') return window.localTime(Date.now()).slice(0, 10);
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function currentRealMonth() {
    return todayIso().slice(0, 7);
  }
  function currentRealYear() {
    return Number(currentRealMonth().slice(0, 4)) || new Date().getFullYear();
  }
  function appMonth() {
    return typeof month === 'string' && VALID_MONTH.test(month) ? month : currentRealMonth();
  }
  function shiftYearMonth(ym, deltaMonths) {
    const [y, m] = String(ym || currentRealMonth()).split('-').map(Number);
    const total = Math.max(2000 * 12, Math.min(2100 * 12 + 11, y * 12 + (m - 1) + deltaMonths));
    const ny = Math.floor(total / 12);
    const nm = (total % 12) + 1;
    return `${ny}-${String(nm).padStart(2, '0')}`;
  }
  function formatMonthLabel(ym) {
    const [y, m] = String(ym || '').split('-');
    return y && m ? `${y}年${Number(m)}月` : '';
  }
  function activeBookName() {
    try {
      if (window.LedgerBooks?.activeBookName) return window.LedgerBooks.activeBookName();
      if (window.__ledgerBookSnapshot?.activeBookName) return window.__ledgerBookSnapshot.activeBookName;
    } catch (_) {}
    return '日常账本';
  }
  function eyeSvg(hiddenMode) {
    if (hiddenMode) {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.1 10.1 0 0 1 12 19c-6 0-9.5-7-9.5-7a18.2 18.2 0 0 1 4.11-5.11M9.9 4.24A9.1 9.1 0 0 1 12 4c6 0 9.5 7 9.5 7a18.5 18.5 0 0 1-2.16 3.19"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><path d="M2 2l20 20"/></svg>';
    }
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>';
  }
  function bulbSvg() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.8 10.6c.7.6 1.2 1.4 1.3 2.4h5c.1-1 .6-1.8 1.3-2.4A6 6 0 0 0 12 3z"/></svg>';
  }
  function stickerImgHtml(categoryName) {
    let src = `${assetsRoot()}category-icons/other.png`;
    if (typeof ThemeTwoCategoryIcons !== 'undefined' && typeof ThemeTwoCategoryIcons.source === 'function') {
      src = ThemeTwoCategoryIcons.source(categoryName || '其他', 'EXPENSE');
    }
    return `<img class="mr2-sticker-img" src="${esc(src)}" alt="" decoding="async" draggable="false"/>`;
  }
  function toastMsg(msg) {
    if (typeof window.notify === 'function') window.notify(msg);
  }

  /* ==================== Data Loaders & Fallbacks ==================== */
  function invalidateCache() {
    ui.cachedMonth = null;
    ui.cachedYear = null;
    ui.cachedHeatmap = null;
    ui.cachedMerchants = null;
  }

  function buildFallbackMonthReview(targetMonth) {
    const summary = typeof ledgerView !== 'undefined' ? ledgerView?.summary : null;
    const isSame = summary?.month === targetMonth || appMonth() === targetMonth;
    const incomeCents = isSame ? Number(summary?.totals?.income || 0) : 0;
    const expenseCents = isSame ? Number(summary?.totals?.expense || 0) : 0;
    const incomeCount = isSame ? Number(summary?.totals?.incomeCount || 0) : 0;
    const expenseCount = isSame ? Number(summary?.totals?.expenseCount || 0) : 0;
    const prevMonthExpenseCents = isSame ? Number(summary?.previous?.expense || 0) : 0;
    const budgetCents = isSame && summary?.plans?.budget != null ? Number(summary.plans.budget) : null;
    const surplusCents = incomeCents - expenseCents;
    const savingsRatePct = incomeCents > 0 ? Math.round((surplusCents * 1000) / incomeCents) / 10 : null;
    const rawCats = isSame
      ? (summary?.categories || []).filter(c => c.direction === 'EXPENSE' && c.amount > 0).slice(0, 5)
      : [];
    const topCategories = rawCats.map(c => ({
      name: c.name,
      amountCents: c.amount,
      sharePct: expenseCents > 0 ? Math.round((c.amount * 1000) / expenseCents) / 10 : 0,
      count: c.count || 1,
    }));

    let assetsTotal = 0;
    let debtTotal = 0;
    const accts = typeof accounts !== 'undefined' && Array.isArray(accounts) ? accounts : [];
    for (const a of accts) {
      if (a.type === 'LIABILITY') debtTotal += Number(a.amountCents || 0);
      else assetsTotal += Number(a.amountCents || 0);
    }
    const endNet = assetsTotal - debtTotal;
    const prevNet = typeof assetPulse !== 'undefined' && assetPulse?.previousNetWorthCents != null
      ? Number(assetPulse.previousNetWorthCents)
      : endNet;
    const delta = endNet - prevNet;
    const deltaPct = prevNet > 0 ? Math.round((delta * 1000) / prevNet) / 10 : null;

    const heat = loadHeatmap(targetMonth);
    const merchants = loadMerchants(targetMonth);
    return {
      ok: true,
      month: targetMonth,
      incomeCents,
      expenseCents,
      incomeCount,
      expenseCount,
      prevMonthExpenseCents,
      budgetCents,
      surplusCents,
      savingsRatePct,
      topCategories,
      startNetWorthCents: prevNet,
      endNetWorthCents: endNet,
      netWorthDeltaCents: delta,
      netWorthDeltaPct: deltaPct,
      hasAssetSnapshots: accts.length > 0,
      runway: window.LedgerAssetCfo?.resolveRunway?.() || {
        safetyCents: 0, liquidCents: 0, steadyCents: 0, monthlyBurnCents: 0, months: null, basis: 'NONE', sampledMonths: 0,
      },
      zeroSpendDays: heat?.zeroSpendDays || 0,
      elapsedDays: heat?.elapsedDays || 0,
      topMerchant: merchants?.items?.[0] || null,
      habitFingerprints: window.AskLedgerUI?.computeFallbackHabitFingerprints?.(targetMonth) || [],
    };
  }

  function loadMonthReview(targetMonth, force = false) {
    if (!force && ui.cachedMonth?.month === targetMonth) return ui.cachedMonth;
    const b = bridge();
    if (!b?.monthlyFinancialReview) {
      ui.cachedMonth = buildFallbackMonthReview(targetMonth);
      return ui.cachedMonth;
    }
    try {
      const parsed = JSON.parse(b.monthlyFinancialReview(targetMonth));
      if (parsed?.ok) ui.cachedMonth = parsed;
      return parsed;
    } catch (_) {
      return { ok: false, error: '月度复盘读取失败，请重试' };
    }
  }

  function buildFallbackHeatmap(targetMonth) {
    const [y, m] = targetMonth.split('-').map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    const firstDow = new Date(y, m - 1, 1).getDay(); // 0=Sun..6=Sat
    const mondayFirstOffset = (firstDow + 6) % 7;
    const today = todayIso();
    const todayYm = today.slice(0, 7);
    const todayDay = Number(today.slice(8, 10));
    const activeBook = window.LedgerBooks?.activeBookUid?.() ?? null;
    const posted = (typeof records !== 'undefined' && Array.isArray(records) ? records : []).filter(r => {
      if (r.state !== 'POSTED') return false;
      if (activeBook && (r.bookUid || null) !== activeBook) return false;
      return typeof window.localTime === 'function' && window.localTime(r.occurredAt).slice(0, 7) === targetMonth;
    });

    const expByDay = new Array(daysInMonth + 1).fill(0);
    const incByDay = new Array(daysInMonth + 1).fill(0);
    let totalExpenseCents = 0;
    let totalIncomeCents = 0;
    for (const r of posted) {
      const d = Number(window.localTime(r.occurredAt).slice(8, 10));
      if (d < 1 || d > daysInMonth) continue;
      const amt = Number(r.amountCents || 0);
      if (r.direction === 'INCOME') {
        incByDay[d] += amt;
        totalIncomeCents += amt;
      } else {
        expByDay[d] += amt;
        totalExpenseCents += amt;
      }
    }

    let elapsedDays = 0;
    if (targetMonth < todayYm) elapsedDays = daysInMonth;
    else if (targetMonth === todayYm) elapsedDays = Math.min(daysInMonth, todayDay);

    let zeroSpendDays = 0;
    let peakDay = 0;
    let peakExpenseCents = 0;
    const cells = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const isToday = targetMonth === todayYm && day === todayDay;
      const isFuture = targetMonth > todayYm || (targetMonth === todayYm && day > todayDay);
      const expenseCents = expByDay[day];
      const incomeCents = incByDay[day];
      const isZeroSpendDay = !isFuture && expenseCents === 0;
      if (isZeroSpendDay) zeroSpendDays++;
      if (expenseCents > peakExpenseCents) {
        peakExpenseCents = expenseCents;
        peakDay = day;
      }
      cells.push({ day, expenseCents, incomeCents, isZeroSpendDay, isToday, isFuture });
    }
    return {
      ok: true,
      month: targetMonth,
      mondayFirstOffset,
      cells,
      totalExpenseCents,
      totalIncomeCents,
      zeroSpendDays,
      elapsedDays,
      peakDay,
      peakExpenseCents,
    };
  }

  function loadHeatmap(targetMonth, force = false) {
    if (!force && ui.cachedHeatmap?.month === targetMonth) return ui.cachedHeatmap;
    const b = bridge();
    if (!b?.calendarCashflowHeatmap) {
      ui.cachedHeatmap = buildFallbackHeatmap(targetMonth);
      return ui.cachedHeatmap;
    }
    try {
      const parsed = JSON.parse(b.calendarCashflowHeatmap(targetMonth));
      if (parsed?.ok && Array.isArray(parsed.cells)) {
        ui.cachedHeatmap = parsed;
        return parsed;
      }
    } catch (_) {}
    ui.cachedHeatmap = buildFallbackHeatmap(targetMonth);
    return ui.cachedHeatmap;
  }

  function buildFallbackMerchants(targetMonth) {
    const activeBook = window.LedgerBooks?.activeBookUid?.() ?? null;
    const posted = (typeof records !== 'undefined' && Array.isArray(records) ? records : []).filter(r => {
      if (r.state !== 'POSTED' || r.direction !== 'EXPENSE' || Number(r.amountCents || 0) <= 0) return false;
      if (r.reimburseStatus === 'REIMBURSED') return false;
      if (activeBook && (r.bookUid || null) !== activeBook) return false;
      return typeof window.localTime === 'function' && window.localTime(r.occurredAt).slice(0, 7) === targetMonth;
    });
    let total = 0;
    const map = new Map();
    for (const r of posted) {
      const amt = Number(r.amountCents || 0);
      total += amt;
      const name = String(r.merchant || '').trim() || '未命名商户';
      const cur = map.get(name) || { merchantName: name, category: r.category || '其他', amountCents: 0, count: 0 };
      cur.amountCents += amt;
      cur.count += 1;
      map.set(name, cur);
    }
    const items = [...map.values()]
      .sort((a, b) => b.amountCents - a.amountCents || b.count - a.count)
      .slice(0, 5)
      .map(m => ({
        ...m,
        avgCents: m.count > 0 ? Math.round(m.amountCents / m.count) : 0,
        sharePct: total > 0 ? Math.round((m.amountCents * 1000) / total) / 10 : 0,
      }));
    return { ok: true, period: targetMonth, items };
  }

  function loadMerchants(targetMonth, force = false) {
    if (!force && ui.cachedMerchants?.period === targetMonth) return ui.cachedMerchants;
    const b = bridge();
    if (b?.merchantRanking) {
      try {
        const parsed = JSON.parse(b.merchantRanking(JSON.stringify({
          period: targetMonth,
          direction: 'EXPENSE',
          sortBy: 'amount',
          limit: 5,
        })));
        if (parsed?.ok && Array.isArray(parsed.items)) {
          ui.cachedMerchants = { ...parsed, period: targetMonth };
          return ui.cachedMerchants;
        }
      } catch (_) {}
    }
    ui.cachedMerchants = buildFallbackMerchants(targetMonth);
    return ui.cachedMerchants;
  }

  function loadReimburseSummary() {
    const b = bridge();
    try {
      if (b?.reimbursementPoolScoped) {
        const p = JSON.parse(b.reimbursementPoolScoped('current'));
        if (p?.ok) return p;
      }
      if (b?.reimbursementPool) {
        const p = JSON.parse(b.reimbursementPool());
        if (p?.ok) return p;
      }
    } catch (_) {}
    const posted = typeof records !== 'undefined' && Array.isArray(records) ? records : [];
    const pending = posted.filter(r => r.state === 'POSTED' && r.direction === 'EXPENSE' && r.reimburseStatus === 'PENDING');
    return {
      pendingCount: pending.length,
      pendingAmountCents: pending.reduce((acc, r) => acc + Number(r.amountCents || 0), 0),
    };
  }

  function buildFallbackYearReview(targetYear) {
    const activeBook = window.LedgerBooks?.activeBookUid?.() ?? null;
    const posted = (typeof records !== 'undefined' && Array.isArray(records) ? records : []).filter(r => {
      if (r.state !== 'POSTED') return false;
      if (activeBook && (r.bookUid || null) !== activeBook) return false;
      return true;
    });
    const yearPrefix = `${targetYear}-`;
    const prevPrefix = `${targetYear - 1}-`;
    const months = Array.from({ length: 12 }, (_, idx) => ({ month: idx + 1, expenseCents: 0, incomeCents: 0 }));
    const catMap = new Map();
    let incomeCents = 0;
    let expenseCents = 0;
    let incomeCount = 0;
    let expenseCount = 0;
    let prevYearExpenseCents = 0;
    for (const r of posted) {
      const ym = typeof window.localTime === 'function' ? window.localTime(r.occurredAt).slice(0, 7) : '';
      if (ym.startsWith(prevPrefix)) {
        if (r.direction === 'EXPENSE') prevYearExpenseCents += Number(r.amountCents || 0);
        continue;
      }
      if (!ym.startsWith(yearPrefix)) continue;
      const mIdx = Math.max(0, Math.min(11, Number(ym.slice(5, 7)) - 1));
      const amt = Number(r.amountCents || 0);
      if (r.direction === 'INCOME') {
        incomeCents += amt;
        incomeCount += 1;
        months[mIdx].incomeCents += amt;
      } else {
        expenseCents += amt;
        expenseCount += 1;
        months[mIdx].expenseCents += amt;
        const cat = r.category || '其他';
        const cur = catMap.get(cat) || { name: cat, amountCents: 0, count: 0 };
        cur.amountCents += amt;
        cur.count += 1;
        catMap.set(cat, cur);
      }
    }
    const topCategories = [...catMap.values()]
      .sort((a, b) => b.amountCents - a.amountCents)
      .slice(0, 5)
      .map(c => ({ ...c, sharePct: expenseCents > 0 ? Math.round((c.amountCents * 1000) / expenseCents) / 10 : 0 }));
    const activeMonthsCount = months.filter(m => m.expenseCents > 0 || m.incomeCents > 0).length;
    const peak = months.filter(m => m.expenseCents > 0).sort((a, b) => b.expenseCents - a.expenseCents)[0];
    const accts = typeof accounts !== 'undefined' && Array.isArray(accounts) ? accounts : [];
    let assetsTotal = 0;
    let debtTotal = 0;
    for (const a of accts) {
      if (a.type === 'LIABILITY') debtTotal += Number(a.amountCents || 0);
      else assetsTotal += Number(a.amountCents || 0);
    }
    const endNet = assetsTotal - debtTotal;
    const surplusCents = incomeCents - expenseCents;
    return {
      ok: true,
      year: targetYear,
      incomeCents,
      expenseCents,
      incomeCount,
      expenseCount,
      prevYearExpenseCents,
      surplusCents,
      savingsRatePct: incomeCents > 0 ? Math.round((surplusCents * 1000) / incomeCents) / 10 : null,
      activeMonthsCount,
      peakMonth: peak ? peak.month : null,
      months,
      topCategories,
      startNetWorthCents: endNet,
      endNetWorthCents: endNet,
      netWorthDeltaCents: 0,
      netWorthDeltaPct: 0,
      hasAssetSnapshots: accts.length > 0,
      runway: window.LedgerAssetCfo?.resolveRunway?.() || {
        safetyCents: 0, liquidCents: 0, steadyCents: 0, monthlyBurnCents: 0, months: null, basis: 'NONE', sampledMonths: 0,
      },
    };
  }

  function loadYearReview(targetYear, force = false) {
    if (!force && ui.cachedYear?.year === targetYear) return ui.cachedYear;
    const b = bridge();
    if (!b?.annualFinancialReview) {
      ui.cachedYear = buildFallbackYearReview(targetYear);
      return ui.cachedYear;
    }
    try {
      const parsed = JSON.parse(b.annualFinancialReview(targetYear));
      if (parsed?.ok) ui.cachedYear = parsed;
      return parsed;
    } catch (_) {
      return { ok: false, error: '年度复盘读取失败，请重试' };
    }
  }

  /* ==================== Derived Visual Metrics ==================== */
  function maxZeroStreak(cells) {
    let best = 0;
    let cur = 0;
    for (const c of cells || []) {
      if (c.isFuture) continue;
      if (c.isZeroSpendDay) {
        cur += 1;
        if (cur > best) best = cur;
      } else {
        cur = 0;
      }
    }
    return best;
  }

  function computeMonthVisualModel(data, heat, merchantsData) {
    const [y, m] = String(data.month || currentRealMonth()).split('-').map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    const elapsedDays = Math.max(0, Number(heat?.elapsedDays ?? data.elapsedDays ?? 0));
    const zeroDays = Math.max(0, Number(heat?.zeroSpendDays ?? data.zeroSpendDays ?? 0));
    const timePct = elapsedDays > 0 ? Math.min(100, Math.round((elapsedDays * 100) / daysInMonth)) : 0;

    const hasBudget = data.budgetCents !== null && data.budgetCents !== undefined && Number(data.budgetCents) > 0;
    const hasIncome = Number(data.incomeCents || 0) > 0;
    const exp = Number(data.expenseCents || 0);
    const budget = hasBudget ? Number(data.budgetCents) : 0;

    // Gauge center + outer ring metric
    let gaugePct = 0;
    let gaugeLabel = '0%';
    let gaugeSub = '预算执行';
    let badgeText = '';
    let badgeTone = 'mint';
    let subCopy = '';
    let paceLeftText = '';
    let paceRightText = '';
    let usedTickCount = 0;

    if (hasBudget) {
      gaugePct = (exp * 100) / budget;
      gaugeLabel = `${Math.min(999, gaugePct).toFixed(1)}%`;
      gaugeSub = '预算执行';
      usedTickCount = Math.max(exp > 0 ? 1 : 0, Math.min(daysInMonth, Math.round((Math.min(100, gaugePct) * daysInMonth) / 100)));
      const rem = budget - exp;
      if (rem >= 0) {
        subCopy = ui.privacy
          ? '月预算已设定 · 仍在安全额度内'
          : `月预算 ${fmtCompactYuan(budget)} · 剩余可用 <strong>${fmtYuan(rem)}</strong>`;
      } else {
        subCopy = ui.privacy
          ? '月预算已超出 · 建议调整支出节奏'
          : `月预算 ${fmtCompactYuan(budget)} · 已超支 <strong>${fmtYuan(Math.abs(rem))}</strong>`;
      }
      if (gaugePct <= 100) {
        badgeTone = 'mint';
        badgeText = elapsedDays > 0 ? `预算节奏稳健 · 零消费 ${zeroDays} 天` : '预算节奏稳健';
      } else {
        badgeTone = 'peach';
        badgeText = `预算超支 · 零消费 ${zeroDays} 天`;
      }
      paceLeftText = `预算已用 ${gaugePct.toFixed(1)}%`;
      const paceExpected = budget * (timePct / 100);
      const savedVsTime = Math.round(paceExpected - exp);
      if (elapsedDays > 0 && timePct > 0) {
        if (savedVsTime >= 0) {
          paceRightText = ui.privacy
            ? `时间已过 ${timePct}% · 节奏稳健`
            : `时间已过 ${timePct}% · 节奏超前省下 ${fmtCompactYuan(savedVsTime)}`;
        } else {
          paceRightText = ui.privacy
            ? `时间已过 ${timePct}% · 略快于时间`
            : `时间已过 ${timePct}% · 超出进度 ${fmtCompactYuan(Math.abs(savedVsTime))}`;
        }
      } else {
        paceRightText = '全月预算刻度';
      }
    } else if (hasIncome) {
      const rate = Number(data.savingsRatePct ?? 0);
      gaugePct = Math.max(0, Math.min(100, rate));
      gaugeLabel = rate >= 0 ? `${rate.toFixed(1)}%` : '超支';
      gaugeSub = rate >= 0 ? '储蓄率' : '收支比';
      usedTickCount = Math.max(0, Math.min(daysInMonth, Math.round((gaugePct * daysInMonth) / 100)));
      badgeTone = rate >= 20 ? 'mint' : (rate < 0 ? 'peach' : 'mint');
      badgeText = rate >= 0
        ? `本月储蓄率 ${rate.toFixed(1)}% · 零消费 ${zeroDays} 天`
        : `收支偏紧 · 零消费 ${zeroDays} 天`;
      subCopy = ui.privacy
        ? '收入与支出已同步核算 · 可设月预算'
        : `本月已入账 ${fmtCompactYuan(data.incomeCents)} · <button type="button" class="mr2-inline-link" id="mr-inline-set-budget">设置月预算 ›</button>`;
      paceLeftText = rate >= 0 ? `储蓄留存 ${rate.toFixed(1)}%` : '本月净流出';
      paceRightText = elapsedDays > 0 ? `时间已过 ${timePct}% · ${zeroDays} 天零消费` : '全月时间刻度';
    } else {
      gaugePct = elapsedDays > 0 ? Math.round((zeroDays * 100) / elapsedDays) : 0;
      gaugeLabel = elapsedDays > 0 ? `${gaugePct}%` : `${data.expenseCount || 0}笔`;
      gaugeSub = elapsedDays > 0 ? '零消费率' : '本月记账';
      usedTickCount = Math.max(0, Math.min(daysInMonth, Math.round((gaugePct * daysInMonth) / 100)));
      badgeTone = 'mint';
      badgeText = elapsedDays > 0 ? `零消费 ${zeroDays}/${elapsedDays} 天 · 轻简生活` : '开启本月财务记录';
      subCopy = '设置月预算后可开启节奏对比 · <button type="button" class="mr2-inline-link" id="mr-inline-set-budget">设置月预算 ›</button>';
      paceLeftText = elapsedDays > 0 ? `零消费占比 ${gaugePct}%` : '等待首笔记录';
      paceRightText = elapsedDays > 0 ? `时间已过 ${timePct}%` : '本月时间刻度';
    }

    // MoM diff badge
    let momHtml = '';
    const prevExp = Number(data.prevMonthExpenseCents || 0);
    if (prevExp > 0 && exp > 0) {
      const diffPct = ((exp - prevExp) * 100) / prevExp;
      const saved = diffPct <= 0;
      momHtml = `<span class="mr2-mom-chip${saved ? ' is-good' : ' is-warn'}">较上月 ${saved ? '' : '+'}${diffPct.toFixed(1)}%</span>`;
    }

    const dailyAvgCents = elapsedDays > 0 ? Math.round(exp / elapsedDays) : 0;
    return {
      year: y,
      monthNum: m,
      daysInMonth,
      elapsedDays,
      zeroDays,
      timePct,
      hasBudget,
      gaugePct: Math.max(0, Math.min(100, gaugePct)),
      gaugeLabel,
      gaugeSub,
      badgeText,
      badgeTone,
      subCopy,
      paceLeftText,
      paceRightText,
      usedTickCount,
      momHtml,
      dailyAvgCents,
      streakDays: maxZeroStreak(heat?.cells),
      topMerchant: data.topMerchant || merchantsData?.items?.[0] || null,
    };
  }

  /* ==================== SVG Builders ==================== */
  function renderDualRingGaugeSvg(outerPct, innerPct, centerVal, centerSub, isWarn = false) {
    const rOut = 38;
    const cOut = 2 * Math.PI * rOut;
    const arcOut = (Math.max(0, Math.min(100, outerPct)) * cOut) / 100;
    const rIn = 29.5;
    const cIn = 2 * Math.PI * rIn;
    const arcIn = (Math.max(0, Math.min(100, innerPct)) * cIn) / 100;
    const gId = `mr2Coral_${Math.random().toString(36).slice(2, 7)}`;
    return `
      <div class="mr2-gauge-wrap">
        <svg class="mr2-gauge-svg" viewBox="0 0 88 88" aria-hidden="true">
          <defs>
            <linearGradient id="${gId}" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="${isWarn ? '#fa6552' : '#ffa062'}"/>
              <stop offset="100%" stop-color="${isWarn ? '#d94f35' : '#fa6552'}"/>
            </linearGradient>
          </defs>
          <g transform="rotate(-90 44 44)">
            <circle cx="44" cy="44" r="${rOut}" fill="none" stroke="#ede2dc" stroke-width="6"/>
            ${arcOut > 0.5 ? `<circle cx="44" cy="44" r="${rOut}" fill="none" stroke="url(#${gId})" stroke-width="6" stroke-linecap="round" stroke-dasharray="${arcOut.toFixed(1)} ${cOut.toFixed(1)}"/>` : ''}
            <circle cx="44" cy="44" r="${rIn}" fill="none" stroke="#e8eff7" stroke-width="3.6"/>
            ${arcIn > 0.5 ? `<circle cx="44" cy="44" r="${rIn}" fill="none" stroke="#5b95df" stroke-width="3.6" stroke-linecap="round" stroke-dasharray="${arcIn.toFixed(1)} ${cIn.toFixed(1)}"/>` : ''}
          </g>
        </svg>
        <div class="mr2-gauge-center">
          <b>${esc(centerVal)}</b>
          <small>${esc(centerSub)}</small>
        </div>
        <img class="mr2-clay-corner" src="${assetsRoot()}books-shelf-clay.webp" alt="" decoding="async" draggable="false"/>
      </div>`;
  }

  function renderDonutSvg(items, totalCents, countLabel) {
    const r = 38;
    const circ = 2 * Math.PI * r; // ~238.76
    const n = items.length;
    const gap = n > 1 ? 18.5 : 0;
    const minArc = n > 1 ? 3 : circ;
    const totalAvail = Math.max(20, circ - gap * n);
    let rawArcs = items.map(it => Math.max(minArc, (Math.max(0, Number(it.sharePct || 0)) * totalAvail) / 100));
    const sumArcs = rawArcs.reduce((a, b) => a + b, 0);
    if (sumArcs > totalAvail && n > 1) {
      const flexTotal = rawArcs.reduce((a, arc) => a + Math.max(0, arc - minArc), 0);
      const excess = sumArcs - totalAvail;
      if (flexTotal > 0) {
        rawArcs = rawArcs.map(arc => {
          const flex = Math.max(0, arc - minArc);
          return arc - (excess * flex) / flexTotal;
        });
      }
    }
    let offset = 0;
    const arcsHtml = items.map((item, idx) => {
      const len = n === 1 ? circ : Math.max(2, rawArcs[idx]);
      const tone = TONE_PALETTE[idx % TONE_PALETTE.length];
      const elHtml = `<circle cx="50" cy="50" r="${r}" fill="none" stroke="${tone.stroke}" stroke-width="13.5" stroke-linecap="${n === 1 ? 'butt' : 'round'}" stroke-dasharray="${len.toFixed(1)} ${circ.toFixed(1)}" stroke-dashoffset="${(-offset).toFixed(1)}"/>`;
      offset += len + gap;
      return elHtml;
    }).join('');

    const totalText = ui.privacy ? '¥****' : fmtCompactYuan(totalCents);
    return `
      <div class="mr2-donut-box" role="img" aria-label="消费结构占比环图">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <g transform="rotate(-90 50 50)">
            <circle cx="50" cy="50" r="${r}" fill="none" stroke="#f4ece7" stroke-width="13.5"/>
            ${arcsHtml}
          </g>
        </svg>
        <div class="mr2-donut-center">
          <small>${esc(countLabel)}</small>
          <b>${esc(totalText)}</b>
        </div>
      </div>`;
  }

  /* ==================== Section Renderers ==================== */
  function renderCalendarCard(data, heat, vm) {
    const cells = Array.isArray(heat?.cells) ? heat.cells : [];
    const offset = Math.max(0, Math.min(6, Number(heat?.mondayFirstOffset || 0)));
    const peakDay = Number(heat?.peakDay || 0);
    const peakExp = Number(heat?.peakExpenseCents || 0);

    const padsHtml = Array.from({ length: offset }, () => '<div class="mr2-cal-cell is-blank" aria-hidden="true"></div>').join('');
    const daysHtml = cells.map(c => {
      const exp = Number(c.expenseCents || 0);
      let cls = 'mr2-cal-cell';
      let inner = `<span class="d">${c.isToday ? '今' : c.day}</span>`;
      if (c.isToday) {
        cls += ' is-today';
        if (exp > 0 && !ui.privacy) inner += `<span class="amt">${esc(fmtCellCompact(exp))}</span>`;
        else if (c.isZeroSpendDay) inner += '<i class="zdot" aria-hidden="true"></i>';
      } else if (exp > 0) {
        const isPeak = peakDay === c.day && peakExp > 0 && exp >= peakExp * 0.65;
        cls += isPeak ? ' is-peak' : ' is-light';
        if (!ui.privacy) inner += `<span class="amt">${esc(fmtCellCompact(exp))}</span>`;
      } else if (c.isZeroSpendDay) {
        cls += ' is-zero';
        inner += '<i class="zdot" aria-hidden="true"></i>';
      } else if (c.isFuture) {
        cls += ' is-future';
      } else {
        cls += ' is-idle';
      }
      const aria = `${vm.monthNum}月${c.day}日${c.isToday ? ' 今天' : ''}${exp > 0 ? ` 支出${ui.privacy ? '已隐藏' : fmtYuan(exp)}` : c.isZeroSpendDay ? ' 零消费' : ''}`;
      return `<button type="button" class="${cls}" data-cal-day="${c.day}" aria-label="${esc(aria)}">${inner}</button>`;
    }).join('');

    const totalSlots = offset + cells.length;
    const remSlots = (7 - (totalSlots % 7)) % 7;
    let tailSpanHtml = '';
    if (remSlots >= 4) {
      const zeroPct = vm.elapsedDays > 0 ? ((vm.zeroDays * 100) / vm.elapsedDays).toFixed(1) : '0.0';
      tailSpanHtml = remSlots >= 5
        ? `<div class="mr2-cal-summary" style="grid-column: span ${remSlots};">
            <span>${vm.monthNum}月节奏总结</span>
            <b>${vm.zeroDays} 天零消费 · 自律达标 ${zeroPct}%</b>
          </div>`
        : `<div class="mr2-cal-summary" style="grid-column: span ${remSlots};">
            <b>零消费 ${vm.zeroDays} 天 · 达标 ${zeroPct}%</b>
          </div>`;
    }

    let leftTitle = '单笔峰值';
    let leftValue = '本月暂无支出';
    if (vm.topMerchant?.merchantName) {
      const singleDayMatch = peakDay > 0
        && Number(vm.topMerchant.count || 1) === 1
        && Math.abs(Number(vm.topMerchant.amountCents || 0) - peakExp) < 1;
      leftTitle = singleDayMatch
        ? `最高消费 · ${vm.monthNum}.${String(peakDay).padStart(2, '0')}`
        : (Number(vm.topMerchant.count || 0) > 1 ? `消费主力 · 累计 ${vm.topMerchant.count} 笔` : '消费主力');
      leftValue = ui.privacy
        ? `${vm.topMerchant.merchantName} · 已脱敏`
        : `${vm.topMerchant.merchantName} · ${fmtCompactYuan(vm.topMerchant.amountCents)}`;
    } else if (peakDay > 0 && peakExp > 0) {
      leftTitle = `单日峰值 · ${vm.monthNum}.${String(peakDay).padStart(2, '0')}`;
      leftValue = ui.privacy ? '最高消费日 · 已脱敏' : `支出 ${fmtCompactYuan(peakExp)}`;
    }

    const rightTitle = '自律纪录 · 连续达标';
    const rightValue = vm.streakDays > 0 ? `${vm.streakDays} 天零消费纪录` : '等待开启零消费';

    return `
      <section class="mr2-card mr2-cal-card" aria-label="${vm.monthNum}月消费节律谱">
        <div class="mr2-card-head">
          <h2>${vm.monthNum}月消费节律谱</h2>
          <div class="mr2-head-tools">
            <div class="mr2-mini-legend" aria-hidden="true">
              <span><i class="dot-mint"></i>零消费</span>
              <span><i class="dot-coral"></i>支出轻重</span>
            </div>
            <button type="button" class="mr2-link-btn" id="mr-open-calendar">日历 ›</button>
          </div>
        </div>
        <div class="mr2-cal-weekdays" aria-hidden="true">
          ${WEEKDAYS.map(w => `<span>${w}</span>`).join('')}
        </div>
        <div class="mr2-cal-grid">${padsHtml}${daysHtml}${tailSpanHtml}</div>
        <div class="mr2-highlights-strip">
          <div class="mr2-hl-item">
            <span class="mr2-hl-icon is-lav" aria-hidden="true">✦</span>
            <div class="mr2-hl-text">
              <small>${esc(leftTitle)}</small>
              <strong>${esc(leftValue)}</strong>
            </div>
          </div>
          <div class="mr2-hl-item">
            <span class="mr2-hl-icon is-mint" aria-hidden="true">✓</span>
            <div class="mr2-hl-text">
              <small>${esc(rightTitle)}</small>
              <strong>${esc(rightValue)}</strong>
            </div>
          </div>
        </div>
      </section>`;
  }

  function renderStructureCard(data, merchantsData, vm) {
    const isMerchant = ui.rankTab === 'merchant';
    const rawCats = data.topCategories || [];
    const rawMerchants = merchantsData?.items || [];
    const list = isMerchant
      ? rawMerchants.slice(0, 4).map(m => ({
          title: m.merchantName || '未命名商户',
          sub: `${m.count || 1} 笔 · ${m.category || '其他'}`,
          category: m.category || '其他',
          amountCents: Number(m.amountCents || 0),
          sharePct: Number(m.sharePct || 0),
          clickable: false,
        }))
      : rawCats.slice(0, 4).map((c, idx) => ({
          title: c.name,
          sub: idx === 0 && vm.topMerchant?.category === c.name && vm.topMerchant?.merchantName
            ? `${c.count} 笔 · ${vm.topMerchant.merchantName}`
            : `${c.count} 笔实付`,
          category: c.name,
          amountCents: Number(c.amountCents || 0),
          sharePct: Number(c.sharePct || 0),
          clickable: true,
        }));

    const totalExp = Number(data.expenseCents || 0);
    const countLabel = data.expenseCount > 0 ? `共 ${data.expenseCount} 笔` : '暂无支出';

    let bodyHtml = '';
    if (!list.length) {
      bodyHtml = `
        <div class="mr2-empty-state">
          <p>${isMerchant ? '本月暂无已识别商户消费记录。' : '本月还没有已入账支出，记一笔即可生成结构图谱。'}</p>
          <button type="button" class="mr2-soft-pill" id="mr-go-manual">记一笔 ›</button>
        </div>`;
    } else {
      const topItem = list[0];
      const restAmt = Math.max(0, totalExp - topItem.amountCents);
      const restPct = Math.max(0, 100 - topItem.sharePct);
      const daysDenom = Math.max(1, vm.elapsedDays || vm.daysInMonth);
      const avgWithoutTop = Math.round(restAmt / daysDenom);

      const diagTitle1 = topItem.sharePct >= 50 ? '核心消费主导' : '第一大支出项';
      const diagSub1 = `${topItem.title}占比最高（${topItem.sub}）`;
      const diagTitle2 = list.length > 1 ? '其余日常开销' : '其余项分布';
      const diagVal2 = ui.privacy ? '¥****' : fmtYuan(restAmt);
      const diagSub2 = list.length > 1 ? `合计占比 ${restPct.toFixed(1)}%` : '本月集中消费于单一类别';
      const tipText = topItem.sharePct >= 55 && restAmt > 0
        ? (ui.privacy
            ? `剔除「${topItem.title}」后其余占比仅 ${restPct.toFixed(1)}%`
            : `剔除「${topItem.title}」后日均仅 ${fmtYuan(avgWithoutTop)}`)
        : (ui.privacy
            ? `共记录 ${data.expenseCount || list.length} 笔消费 · 结构均衡`
            : `本月日均实付 ${fmtYuan(vm.dailyAvgCents)} · 分布${topItem.sharePct < 45 ? '均衡' : '集中'}`);

      const rowsHtml = list.map((item, idx) => {
        const tone = TONE_PALETTE[idx % TONE_PALETTE.length];
        const barWidth = Math.max(4, Math.min(100, item.sharePct)).toFixed(1);
        const amtText = ui.privacy ? '¥****' : fmtYuan(item.amountCents);
        const tag = item.clickable ? 'button' : 'div';
        const extraAttr = item.clickable ? `type="button" data-mr-cat="${esc(item.category)}"` : '';
        return `
          <${tag} class="mr2-sticker-row${item.clickable ? ' is-clickable' : ''}" ${extraAttr}>
            ${stickerImgHtml(item.category)}
            <div class="mr2-sticker-main">
              <div class="mr2-sticker-top">
                <span class="mr2-sticker-name-wrap">
                  <strong class="mr2-sticker-name">${esc(item.title)}</strong>
                  <small class="mr2-sticker-meta">${esc(item.sub)}</small>
                </span>
                <span class="mr2-sticker-right">
                  <span class="mr2-sticker-amt">${esc(amtText)}</span>
                  <b class="mr2-sticker-pct">${item.sharePct.toFixed(1)}%</b>
                  ${item.clickable ? '<span class="mr2-sticker-chev" aria-hidden="true">›</span>' : ''}
                </span>
              </div>
              <div class="mr2-bar-track" aria-hidden="true">
                <span class="mr2-bar-fill is-${tone.bar}" style="width:${barWidth}%"></span>
              </div>
            </div>
          </${tag}>`;
      }).join('');

      bodyHtml = `
        <div class="mr2-donut-section">
          ${renderDonutSvg(list, totalExp, countLabel)}
          <div class="mr2-donut-insights">
            <div class="mr2-diag-row">
              <span class="mr2-diag-title"><i class="mr2-diag-dot" style="background:${TONE_PALETTE[0].stroke}"></i>${esc(diagTitle1)}</span>
              <span class="mr2-diag-val">${topItem.sharePct.toFixed(1)}%</span>
            </div>
            <div class="mr2-diag-sub">${esc(diagSub1)}</div>
            <div class="mr2-diag-row">
              <span class="mr2-diag-title"><i class="mr2-diag-dot" style="background:#45b889"></i>${esc(diagTitle2)}</span>
              <span class="mr2-diag-val">${esc(diagVal2)}</span>
            </div>
            <div class="mr2-diag-sub">${esc(diagSub2)}</div>
            <div class="mr2-insight-tip">${bulbSvg()}<span>${esc(tipText)}</span></div>
          </div>
        </div>
        <div class="mr2-sticker-list">${rowsHtml}</div>`;
    }

    return `
      <section class="mr2-card mr2-cats-card" aria-label="消费结构拆解">
        <div class="mr2-card-head">
          <h2>消费结构拆解</h2>
          <div class="mr2-seg is-compact" role="group" aria-label="切换结构视角">
            <button type="button" data-mr-rank="category" aria-pressed="${!isMerchant}">按分类</button>
            <button type="button" data-mr-rank="merchant" aria-pressed="${isMerchant}">常去商户</button>
          </div>
        </div>
        ${bodyHtml}
      </section>`;
  }

  function maskFingerprintText(text) {
    return ui.privacy ? String(text || '').replace(/¥\s*\d+(?:,\d{3})*(?:\.\d+)?/g, '¥****') : String(text || '');
  }

  function renderHabitFingerprintsCard(data) {
    const fps = Array.isArray(data.habitFingerprints) ? data.habitFingerprints : [];
    if (!fps.length) return '';
    return `
      <section class="mr2-card mr2-fingerprints-card" aria-label="隐形消费习惯微洞察">
        <div class="mr2-card-head">
          <h2>隐形消费习惯微洞察</h2>
          <span class="mr2-fp-sub">温和回顾 · 点按查明细</span>
        </div>
        <div class="mr2-fp-list">
          ${fps.map((fp, idx) => `
            <button type="button" class="mr2-fp-row is-${esc(fp.tone || 'lavender')}" data-mr-fingerprint="${idx}">
              <div class="mr2-fp-top">
                <span class="mr2-fp-badge is-${esc(fp.tone || 'lavender')}">${esc(fp.badge || '微洞察')}</span>
                <span class="mr2-fp-metric">${esc(maskFingerprintText(fp.metricLabel || ''))} <span aria-hidden="true">›</span></span>
              </div>
              <strong class="mr2-fp-title">${esc(fp.title || '')}</strong>
              <p class="mr2-fp-summary">${esc(maskFingerprintText(fp.summary || ''))}</p>
            </button>`).join('')}
        </div>
      </section>`;
  }

  function renderWealthCard(data, isYear = false) {
    const hideAssets = ui.privacy || (typeof assetsHidden !== 'undefined' && assetsHidden);
    const runwayMonths = data.runway?.months != null ? Number(data.runway.months) : null;
    const runwayText = hideAssets
      ? '****'
      : (window.LedgerAssetCfo?.formatRunwayMonths?.(data.runway?.months) || '待解锁');
    const runwayEst = !hideAssets && runwayMonths != null && data.runway?.basis !== 'PAST_3M';

    let netValHtml = '暂未添加账户';
    let netBadgeText = '去资产页建立基线';
    let netTone = 'flat';
    if (data.hasAssetSnapshots) {
      if (hideAssets) {
        netValHtml = '¥****';
        netBadgeText = '隐私隐藏中';
      } else {
        netValHtml = splitYuanHtml(data.endNetWorthCents);
        const delta = Number(data.netWorthDeltaCents || 0);
        if (delta === 0) {
          netBadgeText = isYear ? '全年净变化 持平' : '较月初 持平';
          netTone = 'flat';
        } else {
          const pctPart = data.netWorthDeltaPct != null
            ? ` (${data.netWorthDeltaPct > 0 ? '+' : ''}${Number(data.netWorthDeltaPct).toFixed(1)}%)`
            : '';
          netBadgeText = `${fmtSignedYuan(delta)}${pctPart}`;
          netTone = delta > 0 ? 'up' : 'down';
        }
      }
    }

    // 6-segment fuel gauge mapped from runwayMonths (0..6 months)
    const filledUnits = hideAssets || runwayMonths == null ? 0 : Math.max(0, Math.min(6, runwayMonths));
    const segsHtml = Array.from({ length: 6 }, (_, idx) => {
      const rem = filledUnits - idx;
      if (rem >= 0.85) return '<span class="mr2-fuel-seg is-full"></span>';
      if (rem > 0.15) {
        const pct = Math.round(Math.max(25, Math.min(85, rem * 100)));
        return `<span class="mr2-fuel-seg is-partial"><i style="width:${pct}%"></i></span>`;
      }
      return '<span class="mr2-fuel-seg"></span>';
    }).join('');

    return `
      <section class="mr2-card mr2-wealth-card" aria-label="资产联动与安全垫">
        <div class="mr2-card-head">
          <h2>资产联动与安全垫</h2>
          <button type="button" class="mr2-link-btn" id="mr-open-assets">我的资产 ›</button>
        </div>
        <div class="mr2-assets-split">
          <div class="mr2-asset-col">
            <span class="mr2-asset-k">${isYear ? '年末净资产' : '月末净资产'}</span>
            <div class="mr2-asset-v">${data.hasAssetSnapshots ? netValHtml : '<span>暂未建档</span>'}</div>
            <span class="mr2-status-pill is-${netTone}">${esc(netBadgeText)}</span>
            <span class="mr2-asset-sub">${data.hasAssetSnapshots ? '资产总览已同步' : '添加账户后开启追踪'}</span>
          </div>
          <button type="button" class="mr2-asset-col is-runway-btn" id="mr-open-runway" aria-label="查看自由生活跑道说明">
            <span class="mr2-asset-k">自由生活跑道</span>
            <div class="mr2-asset-v is-mint">${esc(runwayText)}${runwayEst ? '<em>估算</em>' : ''}</div>
            <div class="mr2-fuel-gauge" aria-hidden="true">${segsHtml}</div>
            <span class="mr2-asset-sub">${hideAssets ? '隐私隐藏中' : '活钱+稳健安全垫支撑'}</span>
          </button>
        </div>
      </section>`;
  }

  function renderEditorialCard(data, reimburse, vm) {
    const items = [];
    const pendingCnt = Number(reimburse?.pendingCount || 0);
    const pendingAmt = Number(reimburse?.pendingAmountCents || 0);
    if (pendingCnt > 0) {
      items.push({
        dot: '#fa6552',
        text: ui.privacy
          ? `有 ${pendingCnt} 笔待报销垫付，可一键归集核销`
          : `有 ${pendingCnt} 笔待报销垫付（${fmtCompactYuan(pendingAmt)}），可一键核销`,
        cta: '去报销 ›',
        tone: 'peach',
        action: 'reimburse',
      });
    } else if (data.topCategories?.length && Number(data.topCategories[0].sharePct || 0) >= 60) {
      const top = data.topCategories[0];
      items.push({
        dot: '#fa6552',
        text: `${top.name}占本月支出 ${top.sharePct.toFixed(1)}%，其余日常刚需节奏稳健`,
        cta: '看明细 ›',
        tone: 'peach',
        action: 'top-cat',
        catName: top.name,
      });
    } else {
      items.push({
        dot: '#fa6552',
        text: `本月已有 ${vm.zeroDays} 天零消费，日均消费节律清晰可控`,
        cta: '收支统计 ›',
        tone: 'peach',
        action: 'stats',
      });
    }

    if (vm.hasBudget) {
      const rem = Number(data.budgetCents) - Number(data.expenseCents || 0);
      if (rem > 0) {
        items.push({
          dot: '#45b889',
          text: ui.privacy ? '本月预算尚有结余，可顺势存入心愿储蓄罐' : `预算尚余 ${fmtCompactYuan(rem)}，建议顺势存入心愿罐`,
          cta: '存心愿 ›',
          tone: 'mint',
          action: 'wishes',
        });
      } else {
        items.push({
          dot: '#f2b43c',
          text: ui.privacy ? '本月预算已超支，建议检视下月分类限额' : `已超出预算 ${fmtCompactYuan(Math.abs(rem))}，可检视下月分类限额`,
          cta: '调预算 ›',
          tone: 'butter',
          action: 'budget',
        });
      }
    } else {
      items.push({
        dot: '#45b889',
        text: '设置月度总预算与分类限额，下月复盘自动跟踪节奏',
        cta: '设预算 ›',
        tone: 'mint',
        action: 'budget',
      });
    }

    return `
      <section class="mr2-card mr2-editorial-card" aria-label="本月复盘小结">
        <div class="mr2-card-head">
          <h2>本月复盘小结</h2>
          <span class="mr2-ed-badge">下月调优建议</span>
        </div>
        <div class="mr2-ed-rows">
          ${items.map(it => `
            <div class="mr2-ed-row">
              <span class="mr2-ed-text"><i class="mr2-ed-dot" style="background:${it.dot}" aria-hidden="true"></i><span>${esc(it.text)}</span></span>
              <button type="button" class="mr2-ed-cta is-${it.tone}" data-mr-advice="${it.action}"${it.catName ? ` data-mr-advice-cat="${esc(it.catName)}"` : ''}>${esc(it.cta)}</button>
            </div>`).join('')}
        </div>
      </section>`;
  }

  function renderWorkbenchCard(title, sub, badgeNum) {
    const parts = String(sub || '').split(/\s*·\s*/).filter(Boolean);
    const subHtml = parts.map((p, idx) => `<span class="mr2-nw">${esc(p)}${idx < parts.length - 1 ? ' · ' : ''}</span>`).join('');
    return `
      <section class="mr2-workbench" aria-label="晒单手账馆入口">
        <div class="mr2-mini-fan" aria-hidden="true">
          <span class="mf-card is-c1"></span>
          <span class="mf-card is-c2"></span>
          <span class="mf-card is-c3">${esc(badgeNum)}</span>
        </div>
        <div class="mr2-workbench-copy">
          <strong>${esc(title)}</strong>
          <small>${subHtml}</small>
        </div>
        <button type="button" class="mr2-workbench-btn" id="mr-generate-poster">去制卡 ›</button>
      </section>`;
  }

  /* ==================== Main Page Renderers ==================== */
  function syncHeaderAndControls() {
    const isYear = ui.mode === 'year';
    const titleEl = el('monthly-review-title');
    const screen = el('monthly-review');
    const scrolledPastHero = !isYear && (screen?.scrollTop || 0) > 120;
    ui.lastHeaderScrolled = scrolledPastHero;

    if (titleEl) {
      titleEl.textContent = isYear
        ? '年度复盘'
        : (scrolledPastHero ? `月度账单 · ${(ui.month || appMonth()).replace('-', '.')}` : '月度账单');
    }
    el('mr2-header')?.classList.toggle('is-scrolled', (screen?.scrollTop || 0) > 12);

    const privBtn = el('mr-privacy-toggle');
    if (privBtn) {
      privBtn.innerHTML = eyeSvg(ui.privacy);
      privBtn.setAttribute('aria-pressed', String(ui.privacy));
      privBtn.setAttribute('aria-label', ui.privacy ? '显示页面金额' : '隐藏页面金额');
    }
    const posterBtn = el('mr-head-poster');
    const storyBtn = el('mr-head-story');
    if (posterBtn) posterBtn.hidden = isYear;
    if (storyBtn) storyBtn.hidden = !isYear;

    const modeBar = el('review-period-mode');
    if (modeBar) {
      modeBar.querySelectorAll('[data-review-mode]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.reviewMode === ui.mode));
      });
    }
    const stepper = document.querySelector('#monthly-review .mr2-stepper');
    if (stepper) stepper.setAttribute('aria-label', isYear ? '切换复盘年份' : '切换复盘月份');
    const prevBtn = el('monthly-review-prev');
    const nextBtn = el('monthly-review-next');
    const pickBtn = el('monthly-review-pick');
    const monthSpan = el('monthly-review-month');

    if (isYear) {
      if (monthSpan) monthSpan.textContent = `${ui.year}年`;
      if (prevBtn) {
        prevBtn.setAttribute('aria-label', '上一年');
        prevBtn.disabled = ui.year <= 2000;
      }
      if (nextBtn) {
        const capYear = Math.max(currentRealYear(), Number(appMonth().slice(0, 4)) || currentRealYear());
        nextBtn.setAttribute('aria-label', '下一年');
        nextBtn.disabled = ui.year >= capYear;
      }
      if (pickBtn) pickBtn.setAttribute('aria-label', `选择年份，当前${ui.year}年`);
    } else {
      const target = ui.month || appMonth();
      if (monthSpan) monthSpan.textContent = formatMonthLabel(target);
      if (prevBtn) {
        prevBtn.setAttribute('aria-label', '上一个月');
        prevBtn.disabled = target <= '2000-01';
      }
      if (nextBtn) {
        const cap = currentRealMonth();
        const candidate = shiftYearMonth(target, 1);
        nextBtn.setAttribute('aria-label', '下一个月');
        nextBtn.disabled = candidate > cap && candidate > appMonth();
      }
      if (pickBtn) pickBtn.setAttribute('aria-label', `选择月份，当前${formatMonthLabel(target)}`);
    }

    const bookNameEl = el('mr-book-name');
    if (bookNameEl) bookNameEl.textContent = activeBookName();
  }

  function renderMonthView(force = false) {
    const target = ui.month || appMonth();
    ui.month = target;
    syncHeaderAndControls();

    const host = el('monthly-review-body');
    if (!host) return;

    const data = loadMonthReview(target, force);
    if (!data || !data.ok) {
      host.innerHTML = `<div class="mr2-error-card" role="alert">
        <p>${esc(data?.error || '月度复盘读取失败')}</p>
        <button type="button" class="mr2-soft-pill" id="monthly-review-retry">重试</button>
      </div>`;
      el('monthly-review-retry').onclick = () => renderMonthlyReviewPage(true);
      return;
    }

    const heat = loadHeatmap(target, force);
    const merchantsData = loadMerchants(target, force);
    const reimburse = loadReimburseSummary();
    const vm = computeMonthVisualModel(data, heat, merchantsData);

    const paceTicksHtml = Array.from({ length: vm.daysInMonth }, (_, idx) => {
      const dayNum = idx + 1;
      let cls = 'mr2-pace-tick';
      if (dayNum <= vm.usedTickCount) cls += ' is-used';
      if (vm.elapsedDays > 0 && dayNum === vm.elapsedDays && vm.timePct > 0) cls += ' is-today-pin';
      return `<span class="${cls}"></span>`;
    }).join('');

    const issueCode = `VOL. ${target.replace('-', '.')}`;
    const thumbTop = `${vm.monthNum}月小票`;
    const thumbVal = vm.gaugeLabel;

    host.innerHTML = `
      <article class="mr2-ticket-card" aria-label="月度收支封面">
        <div class="mr2-ticket-top">
          <div class="mr2-ticket-meta">
            <span class="mr2-status-badge is-${vm.badgeTone}"><i class="b-dot" aria-hidden="true"></i>${esc(vm.badgeText)}</span>
            <span class="mr2-issue-code">${esc(issueCode)}</span>
          </div>
          <div class="mr2-hero-main">
            <div class="mr2-hero-left">
              <div class="mr2-hero-label-row">
                <span class="mr2-hero-label">本月实付支出</span>
                ${vm.momHtml}
              </div>
              <div class="mr2-hero-amount">${splitYuanHtml(data.expenseCents, { masked: ui.privacy })}</div>
              <div class="mr2-hero-sub">${vm.subCopy}</div>
            </div>
            ${renderDualRingGaugeSvg(vm.gaugePct, vm.timePct, vm.gaugeLabel, vm.gaugeSub, vm.badgeTone === 'peach')}
          </div>
          <div class="mr2-pace-box">
            <div class="mr2-pace-bars" aria-hidden="true">${paceTicksHtml}</div>
            <div class="mr2-pace-legend">
              <span class="left">${esc(vm.paceLeftText)}</span>
              <span class="right">${esc(vm.paceRightText)}</span>
            </div>
          </div>
        </div>
        <div class="mr2-ticket-seam" aria-hidden="true"><div class="mr2-ticket-seam-line"></div></div>
        <dl class="mr2-ticket-stub">
          <div class="mr2-stub-col">
            <dt>本月收入</dt>
            ${stubDdHtml(data.incomeCents, { masked: ui.privacy, cls: 'is-inc' })}
            <span class="stub-s">${data.incomeCount > 0 ? `入账 ${data.incomeCount} 笔` : '待记入账'}</span>
          </div>
          <div class="mr2-stub-col">
            <dt>收支结余</dt>
            ${stubDdHtml(data.surplusCents, { signed: true, masked: ui.privacy, cls: Number(data.surplusCents) < 0 ? 'is-neg' : 'is-pos' })}
            <span class="stub-s">实付 ${data.expenseCount || 0} 笔</span>
          </div>
          <div class="mr2-stub-col">
            <dt>日均开销</dt>
            ${stubDdHtml(vm.dailyAvgCents, { masked: ui.privacy })}
            <span class="stub-s">${vm.elapsedDays > 0 ? `统计 ${vm.elapsedDays} 天` : '本月统计'}</span>
          </div>
        </dl>
      </article>

      ${renderCalendarCard(data, heat, vm)}
      ${renderStructureCard(data, merchantsData, vm)}
      ${renderHabitFingerprintsCard(data)}
      ${renderWealthCard(data, false)}
      ${renderEditorialCard(data, reimburse, vm)}
      ${renderWorkbenchCard(`${vm.monthNum}月晒单卡`, '画报 · 小票 · 印章历', String(vm.monthNum))}
    `;

    bindMonthBodyActions(data, heat, merchantsData, vm);
  }

  function bindMonthBodyActions(data, heat, merchantsData, vm) {
    const host = el('monthly-review-body');
    if (!host) return;

    const inlineBudget = el('mr-inline-set-budget');
    if (inlineBudget) {
      inlineBudget.onclick = () => {
        if (window.ThemeTwoBudget?.open) window.ThemeTwoBudget.open(ui.month, inlineBudget);
        else window.LedgerMonthlyBudget?.open?.(ui.month, true, inlineBudget);
      };
    }

    const calBtn = el('mr-open-calendar');
    if (calBtn) {
      calBtn.onclick = () => {
        if (window.ThemeTwoCalendar?.open) window.ThemeTwoCalendar.open(ui.month, calBtn);
        else window.PersonalFinanceSuite?.openCalendarDialog?.(ui.month, calBtn);
      };
    }

    host.querySelectorAll('[data-cal-day]').forEach(btn => {
      btn.onclick = () => {
        const day = Number(btn.dataset.calDay);
        if (window.ThemeTwoCalendar?.open) window.ThemeTwoCalendar.open(ui.month, btn, day);
        else window.PersonalFinanceSuite?.openCalendarDialog?.(ui.month, btn);
      };
    });

    host.querySelectorAll('[data-mr-rank]').forEach(btn => {
      btn.onclick = () => {
        const next = btn.dataset.mrRank === 'merchant' ? 'merchant' : 'category';
        if (ui.rankTab === next) return;
        ui.rankTab = next;
        const catsCard = host.querySelector('.mr2-cats-card');
        if (catsCard) {
          catsCard.outerHTML = renderStructureCard(data, merchantsData, vm);
          bindMonthBodyActions(data, heat, merchantsData, vm);
        }
      };
    });

    host.querySelectorAll('[data-mr-cat]').forEach(btn => {
      btn.onclick = () => {
        const catName = btn.dataset.mrCat;
        if (!catName) return;
        if (typeof month !== 'undefined') month = ui.month;
        if (typeof window.openExpenseCategory === 'function') {
          window.openExpenseCategory(catName, btn);
        }
      };
    });

    const manualBtn = el('mr-go-manual');
    if (manualBtn) {
      manualBtn.onclick = () => {
        if (typeof window.go === 'function') window.go('home', null, false);
        setTimeout(() => { if (typeof window.beginManual === 'function') window.beginManual(); }, 60);
      };
    }

    const assetsBtn = el('mr-open-assets');
    if (assetsBtn) assetsBtn.onclick = () => window.go?.('assets');

    const runwayBtn = el('mr-open-runway');
    if (runwayBtn) {
      runwayBtn.onclick = () => window.LedgerAssetCfo?.openRunwaySheet?.();
    }

    host.querySelectorAll('[data-mr-advice]').forEach(btn => {
      btn.onclick = () => {
        const act = btn.dataset.mrAdvice;
        if (act === 'reimburse') {
          window.ThemeTwoReimbursements?.open?.('pending', btn);
        } else if (act === 'wishes') {
          window.ThemeTwoWishSavings?.open?.({ tab: 'active' }, btn);
        } else if (act === 'budget') {
          if (window.ThemeTwoBudget?.open) window.ThemeTwoBudget.open(ui.month, btn);
          else window.LedgerMonthlyBudget?.open?.(ui.month, true, btn);
        } else if (act === 'top-cat') {
          const cat = btn.dataset.mrAdviceCat;
          if (cat && typeof window.openExpenseCategory === 'function') {
            if (typeof month !== 'undefined') month = ui.month;
            window.openExpenseCategory(cat, btn);
          }
        } else if (act === 'stats') {
          window.go?.('stats');
        }
      };
    });

    host.querySelectorAll('[data-mr-fingerprint]').forEach(btn => {
      btn.onclick = () => {
        const fps = Array.isArray(data.habitFingerprints) ? data.habitFingerprints : [];
        const fp = fps[Number(btn.dataset.mrFingerprint)];
        if (fp) window.AskLedgerUI?.openFromFingerprint?.(fp);
      };
    });

    const posterBtn = el('mr-generate-poster');
    if (posterBtn) {
      posterBtn.onclick = () => openShareStudio('month', data, heat, posterBtn);
    }
  }

  function renderYearView(force = false) {
    const targetYear = ui.year || currentRealYear();
    ui.year = targetYear;
    syncHeaderAndControls();

    const host = el('monthly-review-body');
    if (!host) return;
    const data = loadYearReview(targetYear, force);
    if (!data || !data.ok) {
      host.innerHTML = `<div class="mr2-error-card" role="alert">
        <p>${esc(data?.error || '年度复盘读取失败')}</p>
        <button type="button" class="mr2-soft-pill" id="monthly-review-retry">重试</button>
      </div>`;
      el('monthly-review-retry').onclick = () => renderMonthlyReviewPage(true);
      return;
    }

    const months = Array.isArray(data.months) && data.months.length === 12
      ? data.months
      : Array.from({ length: 12 }, (_, idx) => ({ month: idx + 1, expenseCents: 0, incomeCents: 0 }));
    const maxExp = Math.max(1, ...months.map(m => Number(m.expenseCents || 0)));
    const activeMonths = months.filter(m => Number(m.expenseCents || 0) > 0);
    const minActive = activeMonths.length
      ? activeMonths.reduce((a, b) => (b.expenseCents < a.expenseCents ? b : a), activeMonths[0])
      : null;
    const avgActiveExp = data.activeMonthsCount > 0 ? Math.round(Number(data.expenseCents || 0) / data.activeMonthsCount) : 0;

    let momHtml = '';
    if (Number(data.prevYearExpenseCents || 0) > 0 && Number(data.expenseCents || 0) > 0) {
      const diffPct = ((Number(data.expenseCents) - Number(data.prevYearExpenseCents)) * 100) / Number(data.prevYearExpenseCents);
      const saved = diffPct <= 0;
      momHtml = `<span class="mr2-mom-chip${saved ? ' is-good' : ' is-warn'}">较上年 ${saved ? '' : '+'}${diffPct.toFixed(1)}%</span>`;
    }

    const barsHtml = months.map(pt => {
      const exp = Number(pt.expenseCents || 0);
      const isPeak = data.peakMonth === pt.month && exp > 0;
      const isBest = !isPeak && minActive && minActive.month === pt.month && exp > 0;
      const hPct = exp <= 0 ? 0 : Math.max(16, Math.round((exp * 94) / maxExp));
      const fillHtml = exp <= 0
        ? '<span class="mr2-a-dot" aria-hidden="true"></span>'
        : `<span class="mr2-a-fill${isPeak ? ' is-peak' : isBest ? ' is-mint' : ' is-peach'}" style="height:${hPct}%"></span>`;
      const ym = `${targetYear}-${String(pt.month).padStart(2, '0')}`;
      return `
        <button type="button" class="mr2-a-col${isPeak ? ' is-peak' : ''}" data-mr-jump-month="${ym}" aria-label="${targetYear}年${pt.month}月${exp > 0 ? `支出${ui.privacy ? '已隐藏' : fmtYuan(exp)}，点击查看月报` : '暂无支出'}">
          <div class="mr2-a-track">${fillHtml}</div>
          <small class="${isPeak ? 'is-peak' : ''}">${pt.month}</small>
        </button>`;
    }).join('');

    const cats = (data.topCategories || []).slice(0, 5);
    const catsHtml = cats.length
      ? `<div class="mr2-sticker-list is-compact">${cats.map((cat, idx) => {
          const tone = TONE_PALETTE[idx % TONE_PALETTE.length];
          const w = Math.max(4, Math.min(100, Number(cat.sharePct || 0))).toFixed(1);
          return `
            <div class="mr2-sticker-row">
              ${stickerImgHtml(cat.name)}
              <div class="mr2-sticker-main">
                <div class="mr2-sticker-top">
                  <span class="mr2-sticker-name-wrap">
                    <strong class="mr2-sticker-name">${esc(cat.name)}</strong>
                    <small class="mr2-sticker-meta">${cat.count} 笔</small>
                  </span>
                  <span class="mr2-sticker-right">
                    <span class="mr2-sticker-amt">${ui.privacy ? '¥****' : fmtYuan(cat.amountCents)}</span>
                    <b class="mr2-sticker-pct">${Number(cat.sharePct || 0).toFixed(1)}%</b>
                  </span>
                </div>
                <div class="mr2-bar-track" aria-hidden="true">
                  <span class="mr2-bar-fill is-${tone.bar}" style="width:${w}%"></span>
                </div>
              </div>
            </div>`;
        }).join('')}</div>`
      : `<div class="mr2-empty-state"><p>${targetYear} 年还没有已入账支出记录。</p></div>`;

    const peakValText = data.peakMonth && activeMonths.length
      ? `${data.peakMonth}月峰值${ui.privacy ? '' : ` · ${fmtCompactYuan(months[data.peakMonth - 1]?.expenseCents || 0)}`}`
      : '暂无峰值月份';

    const totalDaysYear = (targetYear % 4 === 0 && targetYear % 100 !== 0) || targetYear % 400 === 0 ? 366 : 365;
    const ratioDesc = data.savingsRatePct != null
      ? `储蓄率 ${Number(data.savingsRatePct).toFixed(1)}%`
      : `活跃 ${data.activeMonthsCount || 0}/12 月`;

    host.innerHTML = `
      <article class="mr2-ticket-card" aria-label="年度财务封面">
        <div class="mr2-ticket-top">
          <div class="mr2-ticket-meta">
            <span class="mr2-status-badge is-mint"><i class="b-dot" aria-hidden="true"></i>全年活跃 ${data.activeMonthsCount || 0}/12 个月 · 稳步记账</span>
            <span class="mr2-issue-code">YEAR ${targetYear}</span>
          </div>
          <div class="mr2-hero-main">
            <div class="mr2-hero-left">
              <div class="mr2-hero-label-row">
                <span class="mr2-hero-label">${targetYear} 年度实付支出</span>
                ${momHtml}
              </div>
              <div class="mr2-hero-amount">${splitYuanHtml(data.expenseCents, { masked: ui.privacy })}</div>
              <div class="mr2-hero-sub">共 ${data.expenseCount || 0} 笔实付 · 记账跨度 <strong>${totalDaysYear} 天</strong></div>
            </div>
            <img class="mr2-year-clay" src="${assetsRoot()}wish-jar-clay.webp" alt="" decoding="async" draggable="false"/>
          </div>
        </div>
        <div class="mr2-ticket-seam" aria-hidden="true"><div class="mr2-ticket-seam-line"></div></div>
        <dl class="mr2-ticket-stub">
          <div class="mr2-stub-col">
            <dt>全年收入</dt>
            ${stubDdHtml(data.incomeCents, { masked: ui.privacy, cls: 'is-inc' })}
            <span class="stub-s">已入账 ${data.incomeCount || 0} 笔</span>
          </div>
          <div class="mr2-stub-col">
            <dt>年度结余</dt>
            ${stubDdHtml(data.surplusCents, { signed: true, masked: ui.privacy, cls: Number(data.surplusCents) < 0 ? 'is-neg' : 'is-pos' })}
            <span class="stub-s">收支差额</span>
          </div>
          <div class="mr2-stub-col">
            <dt>月均开销</dt>
            ${stubDdHtml(avgActiveExp, { masked: ui.privacy })}
            <span class="stub-s">按活跃 ${Math.max(1, data.activeMonthsCount || 0)} 月</span>
          </div>
        </dl>
      </article>

      <section class="mr2-card mr2-annual-chart-card" aria-label="全年 12 月消费节律">
        <div class="mr2-card-head">
          <h2>全年 12 月消费节律</h2>
          <span class="mr2-macaron-pill is-peach">${esc(peakValText)}</span>
        </div>
        <div class="mr2-annual-bars">${barsHtml}</div>
        <div class="mr2-annual-pills">
          ${data.peakMonth ? `<span class="mr2-macaron-pill is-peach">● 峰值 ${data.peakMonth}月</span>` : ''}
          ${activeMonths.length > 1 && minActive && minActive.month !== data.peakMonth ? `<span class="mr2-macaron-pill is-mint">● 最省 ${minActive.month}月</span>` : ''}
          <span class="mr2-macaron-pill is-sky">● ${esc(ratioDesc)}</span>
        </div>
      </section>

      <section class="mr2-card" aria-label="年度消费结构">
        <div class="mr2-card-head">
          <h2>年度消费结构 Top ${Math.max(1, cats.length)}</h2>
          <span class="mr2-head-tools">${data.expenseCount > 0 ? `共 ${data.expenseCount} 笔实付` : '暂无支出'}</span>
        </div>
        ${catsHtml}
      </section>

      ${renderWealthCard(data, true)}
      ${renderWorkbenchCard(`${targetYear}晒单卡`, '画报 · 小票 · 印章历', String(targetYear).slice(-2))}
    `;

    host.querySelectorAll('[data-mr-jump-month]').forEach(btn => {
      btn.onclick = () => {
        const ym = btn.dataset.mrJumpMonth;
        if (!VALID_MONTH.test(ym)) return;
        ui.mode = 'month';
        ui.month = ym;
        ui.cachedMonth = null;
        renderMonthlyReviewPage(false);
        el('monthly-review')?.scrollTo?.({ top: 0, behavior: 'smooth' });
      };
    });
    const assetsBtn = el('mr-open-assets');
    if (assetsBtn) assetsBtn.onclick = () => window.go?.('assets');
    const runwayBtn = el('mr-open-runway');
    if (runwayBtn) runwayBtn.onclick = () => window.LedgerAssetCfo?.openRunwaySheet?.();
    const posterBtn = el('mr-generate-poster');
    if (posterBtn) posterBtn.onclick = () => openShareStudio('year', data, null, posterBtn);
  }

  /* ==================== Pickers & Entry Control ==================== */
  function openMonthOrYearPicker() {
    if (typeof window.showSheet !== 'function' || !window.LedgerThemes?.picker) return;
    const isYear = ui.mode === 'year';
    window.showSheet(
      isYear ? '选择复盘年份' : '选择复盘月份',
      window.LedgerThemes.picker(isYear ? 'stats-year' : 'month', {
        forPlans: false,
        scene: 'report',
        month: ui.month || appMonth(),
        year: ui.year || Number((ui.month || appMonth()).slice(0, 4)),
        yearCommitMode: 'direct',
      })
    );
    const input = el('month-picker');
    const prev = el('month-prev');
    const next = el('month-next');
    const apply = el('month-apply');
    const yearInput = el('stats-year-picker');
    const yearApply = el('stats-year-apply');
    if (prev && input) prev.onclick = () => { input.value = shiftYearMonth(input.value || ui.month, -1); };
    if (next && input) next.onclick = () => { input.value = shiftYearMonth(input.value || ui.month, 1); };
    if (apply && input) {
      apply.onclick = () => {
        const val = String(input.value || '').trim();
        if (!VALID_MONTH.test(val)) {
          toastMsg('请选择有效月份');
          return;
        }
        window.closeSheet?.();
        ui.mode = 'month';
        ui.month = val;
        ui.year = Number(val.slice(0, 4)) || ui.year;
        ui.cachedMonth = null;
        ui.cachedHeatmap = null;
        ui.cachedMerchants = null;
        renderMonthlyReviewPage(true);
      };
    }
    if (yearApply && yearInput) {
      yearApply.onclick = () => {
        const nextY = Number(yearInput.value);
        if (!Number.isFinite(nextY) || nextY < 2000 || nextY > 2100) return;
        window.closeSheet?.();
        ui.mode = 'year';
        ui.year = nextY;
        ui.cachedYear = null;
        renderMonthlyReviewPage(true);
      };
    }
  }

  function bindChrome() {
    if (ui.domBound) return;
    ui.domBound = true;

    const screen = el('monthly-review');
    if (screen) {
      screen.addEventListener('scroll', () => {
        if (ui.mode === 'month') {
          const scrolledPastHero = screen.scrollTop > 120;
          if (scrolledPastHero !== ui.lastHeaderScrolled) {
            ui.lastHeaderScrolled = scrolledPastHero;
            const titleEl = el('monthly-review-title');
            if (titleEl) {
              titleEl.textContent = scrolledPastHero ? `月度账单 · ${(ui.month || appMonth()).replace('-', '.')}` : '月度账单';
            }
          }
        }
        el('mr2-header')?.classList.toggle('is-scrolled', screen.scrollTop > 12);
      }, { passive: true });
    }

    const backBtn = el('monthly-review-back');
    if (backBtn) backBtn.onclick = () => closeMonthlyReview();

    const privBtn = el('mr-privacy-toggle');
    if (privBtn) {
      privBtn.onclick = () => {
        ui.privacy = !ui.privacy;
        renderMonthlyReviewPage(false);
      };
    }

    const headPoster = el('mr-head-poster');
    if (headPoster) {
      headPoster.onclick = () => {
        const d = loadMonthReview(ui.month || appMonth());
        if (!d?.ok) return toastMsg('请先加载月度数据');
        openShareStudio('month', d, loadHeatmap(ui.month || appMonth()), headPoster);
      };
    }

    const headStory = el('mr-head-story');
    if (headStory) {
      headStory.onclick = () => {
        if (window.ThemeTwoAnnualBill?.open) window.ThemeTwoAnnualBill.open(ui.year, headStory);
        else window.NextGenGrowth?.openWrappedDialog?.(headStory);
      };
    }

    const prevBtn = el('monthly-review-prev');
    if (prevBtn) {
      prevBtn.onclick = () => {
        if (ui.mode === 'year') {
          ui.year = Math.max(2000, ui.year - 1);
          ui.cachedYear = null;
          renderMonthlyReviewPage(true);
          return;
        }
        ui.month = shiftYearMonth(ui.month || appMonth(), -1);
        ui.year = Number(ui.month.slice(0, 4)) || ui.year;
        invalidateCache();
        renderMonthlyReviewPage(true);
      };
    }

    const nextBtn = el('monthly-review-next');
    if (nextBtn) {
      nextBtn.onclick = () => {
        if (ui.mode === 'year') {
          const capYear = Math.max(currentRealYear(), Number(appMonth().slice(0, 4)) || currentRealYear());
          if (ui.year >= capYear) return;
          ui.year += 1;
          ui.cachedYear = null;
          renderMonthlyReviewPage(true);
          return;
        }
        const cap = currentRealMonth();
        const candidate = shiftYearMonth(ui.month || appMonth(), 1);
        if (candidate > cap && candidate > appMonth()) return;
        ui.month = candidate;
        ui.year = Number(ui.month.slice(0, 4)) || ui.year;
        invalidateCache();
        renderMonthlyReviewPage(true);
      };
    }

    const pickBtn = el('monthly-review-pick');
    if (pickBtn) pickBtn.onclick = () => openMonthOrYearPicker();

    const bookBtn = el('mr-book-chip');
    if (bookBtn) {
      bookBtn.onclick = () => {
        if (window.ThemeTwoLedgerBooks?.open) window.ThemeTwoLedgerBooks.open('monthly-review', '', bookBtn);
        else window.LedgerBooks?.openSwitcher?.();
      };
    }

    const modeBar = el('review-period-mode');
    if (modeBar) {
      modeBar.querySelectorAll('[data-review-mode]').forEach(btn => {
        btn.onclick = () => {
          const nextMode = btn.dataset.reviewMode === 'year' ? 'year' : 'month';
          if (ui.mode === nextMode) return;
          ui.mode = nextMode;
          if (ui.mode === 'year') {
            ui.year = Number((ui.month || appMonth()).slice(0, 4)) || currentRealYear();
          }
          renderMonthlyReviewPage(false);
        };
      });
    }
  }

  /* ==================== Share Studio Image Preloader & Vector Primitives ==================== */
  function resolveStickerSrc(categoryName) {
    if (typeof ThemeTwoCategoryIcons !== 'undefined' && typeof ThemeTwoCategoryIcons.source === 'function') {
      return ThemeTwoCategoryIcons.source(categoryName || '其他', 'EXPENSE');
    }
    return `${assetsRoot()}category-icons/other.png`;
  }

  function requestPosterImage(src) {
    if (!src || typeof Image === 'undefined') return null;
    let entry = posterImgCache.get(src);
    if (entry) return entry.ready ? entry.img : null;
    entry = { img: null, ready: false, failed: false };
    posterImgCache.set(src, entry);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      entry.img = img;
      entry.ready = true;
      if (typeof studioRepaintHook === 'function') studioRepaintHook();
    };
    img.onerror = () => {
      entry.failed = true;
    };
    img.src = src;
    return null;
  }

  function getFeatheredSquareArt(src, sizePx = 640) {
    const img = requestPosterImage(src);
    if (!img) return null;
    const cacheKey = `${src}@${sizePx}`;
    if (featheredArtCache.has(cacheKey)) return featheredArtCache.get(cacheKey);
    try {
      const off = document.createElement('canvas');
      off.width = sizePx;
      off.height = sizePx;
      const octx = off.getContext('2d');
      if (!octx) return img;
      octx.imageSmoothingEnabled = true;
      octx.imageSmoothingQuality = 'high';
      octx.drawImage(img, 0, 0, sizePx, sizePx);
      octx.globalCompositeOperation = 'destination-in';
      const mask = octx.createRadialGradient(
        sizePx / 2, sizePx / 2, sizePx * 0.28,
        sizePx / 2, sizePx / 2, sizePx * 0.49
      );
      mask.addColorStop(0, 'rgba(255,255,255,1)');
      mask.addColorStop(0.72, 'rgba(255,255,255,0.92)');
      mask.addColorStop(1, 'rgba(255,255,255,0)');
      octx.fillStyle = mask;
      octx.fillRect(0, 0, sizePx, sizePx);
      featheredArtCache.set(cacheKey, off);
      return off;
    } catch (_) {
      return img;
    }
  }

  function fillRoundRect(ctx, x, y, w, h, r, fillStyle, strokeStyle = null, lineWidth = 1) {
    const radius = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
    if (fillStyle) {
      ctx.fillStyle = fillStyle;
      ctx.fill();
    }
    if (strokeStyle) {
      ctx.lineWidth = lineWidth;
      ctx.strokeStyle = strokeStyle;
      ctx.stroke();
    }
  }

  function truncateCanvasText(ctx, text, maxWidth) {
    const str = String(text || '');
    if (ctx.measureText(str).width <= maxWidth) return str;
    let out = str;
    while (out.length > 1 && ctx.measureText(out + '…').width > maxWidth) out = out.slice(0, -1);
    return out + '…';
  }

  function applyFittedCanvasFont(ctx, text, weight, maxPx, minPx, maxWidth) {
    let px = maxPx;
    ctx.font = `${weight} ${px}px ${POSTER_FONT}`;
    while (px > minPx && ctx.measureText(String(text || '')).width > maxWidth) {
      px -= 2;
      ctx.font = `${weight} ${px}px ${POSTER_FONT}`;
    }
    return px;
  }

  function wrapCanvasLines(ctx, text, maxWidth, maxLines = 2) {
    const chars = Array.from(String(text || ''));
    const lines = [];
    let cur = '';
    for (let i = 0; i < chars.length; i++) {
      const next = cur + chars[i];
      if (ctx.measureText(next).width > maxWidth && cur) {
        lines.push(cur);
        cur = chars[i];
        if (lines.length >= maxLines - 1) {
          const rest = cur + chars.slice(i + 1).join('');
          lines.push(truncateCanvasText(ctx, rest, maxWidth));
          return lines;
        }
      } else {
        cur = next;
      }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  function drawFourPointSparkle(ctx, cx, cy, outerR, color) {
    const innerR = outerR * 0.34;
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const rad = (i * Math.PI) / 4 - Math.PI / 2;
      const r = i % 2 === 0 ? outerR : innerR;
      const px = cx + Math.cos(rad) * r;
      const py = cy + Math.sin(rad) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawFiveStar(ctx, cx, cy, outerR, color) {
    const innerR = outerR * 0.44;
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = (i * Math.PI) / 5 - Math.PI / 2;
      const r = i % 2 === 0 ? outerR : innerR;
      const px = cx + Math.cos(rad) * r;
      const py = cy + Math.sin(rad) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawMintLeafMark(ctx, cx, cy, scale = 1, color = '#2b9b6d') {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(8, -9);
    ctx.bezierCurveTo(1, -9, -8, -3, -8, 6);
    ctx.bezierCurveTo(-8, 8.5, -6, 10, -3.5, 10);
    ctx.bezierCurveTo(3, 9, 9, 2, 8, -9);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-5, 7);
    ctx.quadraticCurveTo(0, 2, 4.5, -4.5);
    ctx.stroke();
    ctx.restore();
  }

  function drawLockGlyph(ctx, cx, cy, color, size = 18) {
    const w = size * 0.84;
    const h = size * 0.62;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    fillRoundRect(ctx, cx - w / 2, cy - h * 0.15, w, h, 4, null, color, 2.5);
    ctx.beginPath();
    ctx.arc(cx, cy - h * 0.18, w * 0.28, Math.PI, 0);
    ctx.stroke();
    ctx.restore();
  }

  function drawRoundStamp(ctx, x, y, topText, bottomText) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.19);
    ctx.beginPath();
    ctx.arc(0, 0, 72, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(250, 101, 82, 0.06)';
    ctx.fill();
    ctx.lineWidth = 4.2;
    ctx.strokeStyle = '#ea5e44';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, 60, 0, Math.PI * 2);
    ctx.setLineDash([7, 6]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(234, 94, 68, 0.55)';
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#ea5e44';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 26px ${POSTER_FONT}`;
    ctx.fillText(topText, 0, -14);
    ctx.fillText(bottomText, 0, 16);
    ctx.restore();
  }

  function drawRectStamp(ctx, x, y, topText, bottomText) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.105);
    fillRoundRect(ctx, -92, -46, 184, 92, 18, 'rgba(250, 101, 82, 0.055)', '#ea5e44', 4);
    fillRoundRect(ctx, -83, -37, 166, 74, 12, null, 'rgba(234, 94, 68, 0.42)', 1.5);
    ctx.fillStyle = '#ea5e44';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 26px ${POSTER_FONT}`;
    ctx.fillText(topText, 0, -13);
    ctx.fillText(bottomText, 0, 17);
    ctx.restore();
  }

  function drawAppBadgeLogo(ctx, x, y, size, useExternalImages) {
    const img = useExternalImages ? requestPosterImage(`${assetsRoot()}app-icon.webp`) : null;
    if (img) {
      ctx.save();
      fillRoundRect(ctx, x, y, size, size, size * 0.3, '#fff0ea');
      ctx.clip();
      ctx.drawImage(img, x, y, size, size);
      ctx.restore();
      return;
    }
    const g = ctx.createLinearGradient(x, y, x + size, y + size);
    g.addColorStop(0, '#ffa062');
    g.addColorStop(1, '#fa6552');
    fillRoundRect(ctx, x, y, size, size, size * 0.3, g);
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${Math.round(size * 0.44)}px ${POSTER_FONT}`;
    ctx.fillText('77', x + size / 2, y + size / 2 + 2);
    ctx.restore();
  }

  function drawCategoryStickerCircle(ctx, cx, cy, r, categoryName, idx, useExternalImages) {
    const src = resolveStickerSrc(categoryName);
    const img = useExternalImages ? requestPosterImage(src) : null;
    if (img) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
      ctx.restore();
      return;
    }
    const bgList = ['#ffe4de', '#fff0c7', '#dcf5ea', '#e0efff', '#efe6ff'];
    const inkList = ['#c84b36', '#965f14', '#237855', '#2f69a6', '#6c48a3'];
    const k = idx % bgList.length;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = bgList[k];
    ctx.fill();
    ctx.fillStyle = inkList[k];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round(r * 0.88)}px ${POSTER_FONT}`;
    ctx.fillText(String(categoryName || '记').slice(0, 1), cx, cy + 1);
    ctx.restore();
  }

  function drawVectorClayKeepsakeFallback(ctx, cx, cy) {
    ctx.save();
    ctx.translate(cx, cy);
    // Soft ambient shadow
    ctx.fillStyle = 'rgba(176, 118, 92, 0.12)';
    ctx.beginPath();
    ctx.ellipse(0, 146, 178, 24, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft-clay notebook on top-left
    ctx.save();
    ctx.translate(-78, -32);
    ctx.rotate(-0.24);
    fillRoundRect(ctx, -84, -96, 168, 192, 34, '#ffa88a');
    fillRoundRect(ctx, -84, 6, 168, 90, 32, '#ffd7ad');
    fillRoundRect(ctx, -46, -88, 134, 172, 26, '#fffaf4', 'rgba(234,94,68,0.12)', 2);
    drawMintLeafMark(ctx, 88, -18, 1.5, '#76d3ac');
    ctx.restore();

    // Soft-clay instant camera on right
    ctx.save();
    ctx.translate(92, -6);
    ctx.rotate(0.18);
    fillRoundRect(ctx, -82, -74, 164, 148, 36, '#fbe9d2');
    fillRoundRect(ctx, -82, -74, 52, 148, 32, '#bfead7');
    ctx.beginPath();
    ctx.arc(12, 6, 48, 0, Math.PI * 2);
    ctx.fillStyle = '#bfead7';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(12, 6, 34, 0, Math.PI * 2);
    ctx.fillStyle = '#fff8ef';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(12, 6, 16, 0, Math.PI * 2);
    ctx.fillStyle = '#7d655e';
    ctx.fill();
    ctx.restore();

    // Latte cup + pastel coins
    fillRoundRect(ctx, -118, 52, 128, 86, 40, '#f8dec4');
    ctx.beginPath();
    ctx.ellipse(-54, 64, 52, 20, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#cfa382';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-54, 64, 16, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    const coins = [
      { x: 54, y: 74, c: '#ffb399' },
      { x: 108, y: 96, c: '#bcebd7' },
      { x: 52, y: 122, c: '#ffe7ae' },
    ];
    coins.forEach(cn => {
      ctx.beginPath();
      ctx.arc(cn.x, cn.y, 30, 0, Math.PI * 2);
      ctx.fillStyle = cn.c;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.stroke();
    });

    drawFourPointSparkle(ctx, 28, -118, 18, '#ffc796');
    drawFourPointSparkle(ctx, 68, -142, 12, '#ffa88e');
    drawFourPointSparkle(ctx, -162, 36, 15, '#ffe0a3');
    ctx.restore();
  }

  function deriveStudioStory(kind, data, heat, hideAmounts) {
    const isYear = kind === 'year';
    const [yrStr, moStr] = String(data.month || appMonth()).split('-');
    const yearNum = isYear ? Number(data.year || currentRealYear()) : Number(yrStr || currentRealYear());
    const monthNum = isYear ? 12 : Number(moStr || 1);
    const daysInMonth = isYear ? 365 : new Date(yearNum, monthNum, 0).getDate();
    const elapsedDays = isYear
      ? 12
      : Math.max(1, Number(heat?.elapsedDays ?? data.elapsedDays ?? daysInMonth));
    const zeroDays = isYear
      ? Number(data.activeMonthsCount || 0)
      : Math.max(0, Number(heat?.zeroSpendDays ?? data.zeroSpendDays ?? 0));
    const zeroRate = !isYear && elapsedDays > 0 ? Math.round((zeroDays * 100) / elapsedDays) : 0;

    const expCents = Number(data.expenseCents || 0);
    const expCount = Number(data.expenseCount || 0);
    const hasBudget = !isYear && data.budgetCents != null && Number(data.budgetCents) > 0;
    const budgetPct = hasBudget ? (expCents * 100) / Number(data.budgetCents) : null;
    const hasSavings = Number(data.incomeCents || 0) > 0 && data.savingsRatePct != null;
    const savingsPct = hasSavings ? Number(data.savingsRatePct) : null;

    const runwayRaw = window.LedgerAssetCfo?.formatRunwayMonths?.(data.runway?.months) || '蓄力中';
    const runwayNumMatch = String(runwayRaw).match(/^([0-9.]+)\s*(.*)$/);
    const runwayMain = runwayNumMatch ? runwayNumMatch[1] : runwayRaw;
    const runwayUnit = runwayNumMatch ? (runwayNumMatch[2] || '个月') : '';

    const topCat = data.topCategories?.[0] || null;
    const topMerch = data.topMerchant?.merchantName || '';

    let floatPill = isYear ? `活跃 ${zeroDays}/12 月` : `零消费 ${zeroDays} 天`;
    let col1Val = `${expCount}笔`;
    let col1Lbl = isYear ? '全年笔数' : '本月笔数';
    let col1Tone = '#237855';
    let checkSummaryTitle = isYear ? '全年活跃月份' : '本月零花达成';
    let checkBigVal = isYear ? `${zeroDays}/12月` : `${zeroRate}%`;

    if (hasBudget) {
      const pStr = `${Math.min(999, budgetPct).toFixed(1)}%`;
      floatPill = `预算 ${pStr}`;
      col1Val = hideAmounts ? pStr : fmtCompactYuan(expCents);
      col1Lbl = hideAmounts ? '预算执行' : '本月实付';
      col1Tone = budgetPct <= 100 ? '#237855' : '#d94f35';
      checkSummaryTitle = hideAmounts ? '月预算执行' : '本月实付';
      checkBigVal = hideAmounts ? pStr : fmtCompactYuan(expCents);
    } else if (hasSavings) {
      const sStr = `${savingsPct.toFixed(1)}%`;
      floatPill = savingsPct >= 0 ? `储蓄率 ${sStr}` : `${expCount} 笔记录`;
      col1Val = hideAmounts ? (savingsPct >= 0 ? sStr : `${expCount}笔`) : fmtCompactYuan(expCents);
      col1Lbl = hideAmounts ? (savingsPct >= 0 ? (isYear ? '年度储蓄率' : '本月储蓄率') : '实付笔数') : (isYear ? '全年实付' : '本月实付');
      col1Tone = savingsPct >= 0 ? '#237855' : '#d94f35';
      checkSummaryTitle = hideAmounts ? '储蓄留存率' : '实付总额';
      checkBigVal = hideAmounts ? (savingsPct >= 0 ? sStr : `${expCount}笔`) : fmtCompactYuan(expCents);
    } else if (!hideAmounts && expCents > 0) {
      col1Val = fmtCompactYuan(expCents);
      col1Lbl = isYear ? '全年实付' : '本月实付';
      col1Tone = '#ea5e44';
      checkSummaryTitle = '实付总额';
      checkBigVal = fmtCompactYuan(expCents);
    }

    let personaTitle = '日常记录家';
    if (expCount === 0) {
      personaTitle = '极简零花生活家';
    } else if (!isYear && hasBudget && budgetPct <= 100 && zeroRate >= 65) {
      personaTitle = '稳健快乐收藏家';
    } else if (!isYear && zeroRate >= 70) {
      personaTitle = '清醒生活掌舵人';
    } else if (hasSavings && savingsPct >= 25) {
      personaTitle = '收支有度长期派';
    } else if (topCat) {
      personaTitle = `「${topCat.name}」鉴赏家`;
    }

    const monthCnNames = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];
    const monthEnNames = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    const cnMonthWord = isYear ? `${yearNum}年` : monthCnNames[(monthNum - 1) % 12];
    const enMonthWord = isYear ? 'YEAR' : monthEnNames[(monthNum - 1) % 12];

    return {
      isYear,
      yearNum,
      monthNum,
      daysInMonth,
      elapsedDays,
      zeroDays,
      zeroRate,
      expCents,
      expCount,
      hasBudget,
      budgetPct,
      runwayRaw,
      runwayMain,
      runwayUnit,
      topCat,
      topMerch,
      floatPill,
      col1Val,
      col1Lbl,
      col1Tone,
      checkSummaryTitle,
      checkBigVal,
      personaTitle,
      cnMonthWord,
      enMonthWord,
    };
  }

  /* ==================== Edition 01: Editorial Zine Cover (月刊画报) ==================== */
  function drawZinePoster(canvas, kind, data, heat, hideAmounts, useExternalImages = true) {
    canvas.width = POSTER_W;
    canvas.height = POSTER_H;
    const ctx = canvas.getContext('2d');
    const mood = STUDIO_MOODS[ui.studioMood] || STUDIO_MOODS.peach;
    const seal = SEAL_PRESETS[ui.sealIdx % SEAL_PRESETS.length];
    const st = deriveStudioStory(kind, data, heat, hideAmounts);

    // 1. High-brightness editorial cover wash
    const bg = ctx.createLinearGradient(0, 0, 0, POSTER_H);
    bg.addColorStop(0, mood.cardTop);
    bg.addColorStop(0.55, mood.cardMid);
    bg.addColorStop(1, '#ffffff');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, POSTER_W, POSTER_H);

    const aura = ctx.createRadialGradient(POSTER_W * 0.5, 450, 30, POSTER_W * 0.5, 450, 460);
    aura.addColorStop(0, mood.aura);
    aura.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 120, POSTER_W, 680);

    const leftX = 66;
    const rightX = POSTER_W - 66;
    const innerW = rightX - leftX;

    // 2. Minimalist Magazine Masthead
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ea5e44';
    ctx.font = `800 27px ${POSTER_FONT}`;
    ctx.fillText(
      st.isYear ? `ANNUAL ISSUE · ${st.yearNum}` : `ISSUE ${String(st.monthNum).padStart(2, '0')}`,
      leftX,
      88
    );

    ctx.fillStyle = '#7b6f68';
    ctx.font = `650 31px ${POSTER_FONT}`;
    const subMast = `${st.isYear ? `${st.yearNum}` : String(data.month || '').replace('-', '.')} · ${activeBookName()}`;
    ctx.fillText(truncateCanvasText(ctx, subMast, innerW - 250), leftX, 132);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#ea5e44';
    ctx.font = `800 31px ${POSTER_FONT}`;
    const enW = ctx.measureText(st.enMonthWord).width;
    ctx.fillText(st.enMonthWord, rightX, 130);

    ctx.fillStyle = '#221b18';
    ctx.font = `900 102px ${POSTER_FONT}`;
    const bigIssueStr = st.isYear ? String(st.yearNum).slice(-2) : String(st.monthNum).padStart(2, '0');
    ctx.fillText(bigIssueStr, rightX - enW - 10, 130);

    ctx.strokeStyle = 'rgba(50, 35, 28, 0.09)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(leftX, 158);
    ctx.lineTo(rightX, 158);
    ctx.stroke();

    // 3. Spacious 3D Soft-Clay Hero Stage
    const featheredClay = useExternalImages
      ? getFeatheredSquareArt(`${assetsRoot()}monthly-zine-clay.webp`, 680)
      : null;
    if (featheredClay) {
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(featheredClay, (POSTER_W - 680) / 2, 162, 680, 680);
      ctx.restore();
    } else {
      drawVectorClayKeepsakeFallback(ctx, POSTER_W / 2, 480);
    }

    // Compact floating metric pill
    ctx.font = `750 28px ${POSTER_FONT}`;
    const pillTxtW = ctx.measureText(st.floatPill).width;
    const pillW = pillTxtW + 64;
    const pillX = rightX - pillW;
    const pillY = 188;
    ctx.save();
    ctx.shadowColor = 'rgba(140, 88, 64, 0.14)';
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 7;
    fillRoundRect(ctx, pillX, pillY, pillW, 56, 28, 'rgba(255,255,255,0.94)', '#ffffff', 2);
    ctx.restore();
    ctx.fillStyle = '#35a978';
    ctx.beginPath();
    ctx.arc(pillX + 26, pillY + 28, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#237855';
    ctx.fillText(st.floatPill, pillX + 44, pillY + 29);

    // 4. Clean Bold Headline (Zero verbose paragraph underneath!)
    ctx.fillStyle = '#221b18';
    ctx.font = `850 62px ${POSTER_FONT}`;
    ctx.fillText(truncateCanvasText(ctx, st.personaTitle, innerW), leftX, 850);

    // 5. Open 1px Hairline Trio
    const stripTop = 918;
    const stripBot = 1066;
    ctx.strokeStyle = 'rgba(50, 35, 28, 0.09)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(leftX, stripTop);
    ctx.lineTo(rightX, stripTop);
    ctx.moveTo(leftX, stripBot);
    ctx.lineTo(rightX, stripBot);
    const colW = innerW / 3;
    ctx.moveTo(leftX + colW, stripTop + 22);
    ctx.lineTo(leftX + colW, stripBot - 22);
    ctx.moveTo(leftX + colW * 2, stripTop + 22);
    ctx.lineTo(leftX + colW * 2, stripBot - 22);
    ctx.stroke();

    // Col 1
    ctx.textAlign = 'left';
    ctx.fillStyle = st.col1Tone;
    applyFittedCanvasFont(ctx, st.col1Val, 850, 50, 32, colW - 24);
    ctx.fillText(st.col1Val, leftX, stripTop + 56);
    ctx.fillStyle = '#8c8079';
    ctx.font = `600 29px ${POSTER_FONT}`;
    ctx.fillText(st.col1Lbl, leftX, stripTop + 110);

    // Col 2
    const c2x = leftX + colW + 34;
    ctx.fillStyle = '#221b18';
    ctx.font = `850 50px ${POSTER_FONT}`;
    const zBig = String(st.zeroDays);
    const zBigW = ctx.measureText(zBig).width;
    ctx.fillText(zBig, c2x, stripTop + 56);
    ctx.fillStyle = '#8c8079';
    ctx.font = `700 32px ${POSTER_FONT}`;
    ctx.fillText(st.isYear ? ' /12月' : ` /${st.elapsedDays}天`, c2x + zBigW + 4, stripTop + 60);
    ctx.font = `600 29px ${POSTER_FONT}`;
    ctx.fillText(st.isYear ? '活跃月份' : '零消费', c2x, stripTop + 110);

    // Col 3
    const c3x = leftX + colW * 2 + 34;
    ctx.fillStyle = '#221b18';
    ctx.font = `850 50px ${POSTER_FONT}`;
    const rwMainW = ctx.measureText(st.runwayMain).width;
    ctx.fillText(truncateCanvasText(ctx, st.runwayMain, colW - 110), c3x, stripTop + 56);
    if (st.runwayUnit) {
      ctx.fillStyle = '#8c8079';
      ctx.font = `700 32px ${POSTER_FONT}`;
      ctx.fillText(` ${st.runwayUnit}`, c3x + Math.min(rwMainW, colW - 110), stripTop + 60);
    }
    ctx.fillStyle = '#8c8079';
    ctx.font = `600 29px ${POSTER_FONT}`;
    ctx.fillText('自由跑道', c3x, stripTop + 110);

    // 6. Single Macaron Spectrum Ribbon + Category Stickers Row
    const cats = (data.topCategories || []).slice(0, 3);
    const specY = 1104;
    fillRoundRect(ctx, leftX, specY, innerW, 21, 10.5, '#f2ece7');
    if (cats.length) {
      const gap = 8;
      const avail = innerW - gap * (cats.length - 1);
      const minSeg = Math.min(92, Math.floor(avail / cats.length));
      const rawShares = cats.map(c => Math.max(0, Number(c.sharePct || 0)));
      const sumShare = rawShares.reduce((a, b) => a + b, 0) || 100;
      let widths = rawShares.map(s => Math.max(minSeg, (s / sumShare) * avail));
      const wSum = widths.reduce((a, b) => a + b, 0);
      if (wSum > avail) {
        const flexSum = widths.reduce((a, w) => a + Math.max(0, w - minSeg), 0);
        const excess = wSum - avail;
        if (flexSum > 0) widths = widths.map(w => w - (excess * Math.max(0, w - minSeg)) / flexSum);
      }
      let sx = leftX;
      cats.forEach((cat, idx) => {
        const tone = TONE_PALETTE[idx % TONE_PALETTE.length];
        const segW = Math.max(24, widths[idx]);
        if (idx === 0) {
          const g = ctx.createLinearGradient(sx, specY, sx + segW, specY);
          g.addColorStop(0, '#ffa062');
          g.addColorStop(1, '#fa6552');
          fillRoundRect(ctx, sx, specY, segW, 21, 10.5, g);
        } else {
          fillRoundRect(ctx, sx, specY, segW, 21, 10.5, tone.stroke);
        }
        sx += segW + gap;
      });

      const stickerY = 1180;
      const slotW = innerW / cats.length;
      cats.forEach((cat, idx) => {
        const baseX = idx === 0
          ? leftX
          : idx === cats.length - 1 && cats.length > 1
          ? rightX - Math.min(slotW - 10, 290)
          : leftX + idx * slotW + 12;
        drawCategoryStickerCircle(ctx, baseX + 29, stickerY, 29, cat.name, idx, useExternalImages);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#3f3632';
        ctx.font = `700 31px ${POSTER_FONT}`;
        const nameStr = truncateCanvasText(ctx, cat.name, 130);
        const nw = ctx.measureText(nameStr).width;
        ctx.fillText(nameStr, baseX + 70, stickerY + 1);
        ctx.fillStyle = '#8c8079';
        ctx.font = `620 29px ${POSTER_FONT}`;
        const valStr = hideAmounts ? `${Number(cat.sharePct || 0).toFixed(1)}%` : fmtCompactYuan(cat.amountCents);
        ctx.fillText(valStr, baseX + 70 + nw + 12, stickerY + 1);
      });
    } else {
      fillRoundRect(ctx, leftX, specY, innerW * 0.38, 21, 10.5, '#bcebd7');
      ctx.textAlign = 'left';
      ctx.fillStyle = '#8c8079';
      ctx.font = `620 29px ${POSTER_FONT}`;
      ctx.fillText('暂无支出', leftX, 1178);
    }

    // 7. Minimalist Brand Lockup & Circular Ink Seal (Zero filler lines!)
    ctx.strokeStyle = 'rgba(50, 35, 28, 0.12)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(leftX, 1248);
    ctx.lineTo(rightX, 1248);
    ctx.stroke();
    ctx.setLineDash([]);

    drawAppBadgeLogo(ctx, leftX, 1286, 62, useExternalImages);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#221b18';
    ctx.font = `800 34px ${POSTER_FONT}`;
    ctx.fillText('77记账', leftX + 80, 1318);

    drawRoundStamp(ctx, rightX - 74, 1318, st.cnMonthWord, seal.zineBottom);
  }

  /* ==================== Edition 02: 77 Life Mart Thermal Receipt (便利店小票) ==================== */
  function drawReceiptPoster(canvas, kind, data, heat, hideAmounts, useExternalImages = true) {
    canvas.width = POSTER_W;
    canvas.height = POSTER_H;
    const ctx = canvas.getContext('2d');
    const mood = STUDIO_MOODS[ui.studioMood] || STUDIO_MOODS.peach;
    const seal = SEAL_PRESETS[ui.sealIdx % SEAL_PRESETS.length];
    const st = deriveStudioStory(kind, data, heat, hideAmounts);

    const matGrad = ctx.createLinearGradient(0, 0, POSTER_W, POSTER_H);
    matGrad.addColorStop(0, mood.matStops[0]);
    matGrad.addColorStop(1, mood.matStops[1]);
    ctx.fillStyle = matGrad;
    ctx.fillRect(0, 0, POSTER_W, POSTER_H);

    const cardX = 68;
    const cardY = 60;
    const cardW = POSTER_W - 136;
    const cardH = POSTER_H - 120;

    ctx.save();
    ctx.shadowColor = 'rgba(126, 78, 58, 0.17)';
    ctx.shadowBlur = 44;
    ctx.shadowOffsetY = 18;
    fillRoundRect(ctx, cardX, cardY, cardW, cardH, 38, '#ffffff');
    ctx.restore();

    for (let sx = cardX + 34; sx < cardX + cardW - 24; sx += 42) {
      ctx.fillStyle = mood.matStops[0];
      ctx.beginPath();
      ctx.arc(sx, cardY, 13, 0, Math.PI);
      ctx.fill();
      ctx.fillStyle = mood.matStops[1];
      ctx.beginPath();
      ctx.arc(sx, cardY + cardH, 13, Math.PI, Math.PI * 2);
      ctx.fill();
    }

    const leftX = cardX + 60;
    const rightX = cardX + cardW - 60;

    // Centered Minimal Store Masthead
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const storeKicker = '77 LIFE MART';
    ctx.font = `800 25px ${POSTER_FONT}`;
    const skW = ctx.measureText(storeKicker).width + 52;
    fillRoundRect(ctx, POSTER_W / 2 - skW / 2, cardY + 56, skW, 44, 22, '#fff0ea');
    ctx.fillStyle = '#d94f35';
    ctx.fillText(storeKicker, POSTER_W / 2, cardY + 79);

    ctx.fillStyle = '#221b18';
    ctx.font = `850 54px ${POSTER_FONT}`;
    ctx.fillText(
      st.isYear ? `${st.yearNum}年度结账单` : `${st.monthNum}月生活结账单`,
      POSTER_W / 2,
      cardY + 150
    );

    ctx.fillStyle = '#8c8079';
    ctx.font = `600 28px ${POSTER_FONT}`;
    ctx.fillText(
      `${st.isYear ? st.yearNum : String(data.month || '').replace('-', '.')} · ${activeBookName()}`,
      POSTER_W / 2,
      cardY + 202
    );

    ctx.strokeStyle = '#e3d9d2';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.moveTo(leftX, cardY + 246);
    ctx.lineTo(rightX, cardY + 246);
    ctx.moveTo(leftX, cardY + 260);
    ctx.lineTo(rightX, cardY + 260);
    ctx.stroke();
    ctx.setLineDash([]);

    // Sticker Itemized Checkout List
    ctx.textAlign = 'left';
    ctx.fillStyle = '#a0948d';
    ctx.font = `750 25px ${POSTER_FONT}`;
    ctx.fillText('项目', leftX, cardY + 308);
    ctx.textAlign = 'right';
    ctx.fillText(hideAmounts ? '占比' : '金额', rightX, cardY + 308);

    const cats = (data.topCategories || []).slice(0, 3);
    if (!cats.length) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#8c8079';
      ctx.font = `650 32px ${POSTER_FONT}`;
      ctx.fillText('暂无支出记录', POSTER_W / 2, cardY + 516);
    } else {
      cats.forEach((cat, idx) => {
        const ry = cardY + 398 + idx * 132;
        drawCategoryStickerCircle(ctx, leftX + 38, ry, 38, cat.name, idx, useExternalImages);

        ctx.textAlign = 'left';
        ctx.fillStyle = '#221b18';
        ctx.font = `780 36px ${POSTER_FONT}`;
        const cName = truncateCanvasText(ctx, cat.name, 220);
        const cNameW = ctx.measureText(cName).width;
        ctx.fillText(cName, leftX + 96, ry);

        const tagNote = idx === 0 && st.topMerch && data.topMerchant?.category === cat.name
          ? `×${cat.count || 1} · ${truncateCanvasText(ctx, st.topMerch, 170)}`
          : `×${cat.count || 1}`;
        ctx.fillStyle = '#8c8079';
        ctx.font = `600 29px ${POSTER_FONT}`;
        const tagW = ctx.measureText(tagNote).width;
        ctx.fillText(tagNote, leftX + 96 + cNameW + 12, ry + 1);

        const rTop = hideAmounts ? `${Number(cat.sharePct || 0).toFixed(1)}%` : fmtYuan(cat.amountCents);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#221b18';
        ctx.font = `800 36px ${POSTER_FONT}`;
        const rTopW = ctx.measureText(rTop).width;
        if (hideAmounts) {
          ctx.fillText(rTop, rightX, ry);
        } else {
          ctx.fillText(rTop, rightX, ry - 13);
          ctx.fillStyle = '#9a8e87';
          ctx.font = `600 26px ${POSTER_FONT}`;
          ctx.fillText(`${Number(cat.sharePct || 0).toFixed(1)}%`, rightX, ry + 21);
        }

        const dotStart = leftX + 96 + cNameW + 12 + tagW + 22;
        const dotEnd = rightX - rTopW - 22;
        if (dotEnd > dotStart + 24) {
          ctx.strokeStyle = '#dfd5ce';
          ctx.lineWidth = 3.5;
          ctx.setLineDash([4, 10]);
          ctx.beginPath();
          ctx.moveTo(dotStart, ry + 3);
          ctx.lineTo(dotEnd, ry + 3);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      });
    }

    // Perforated Side-Notch Tear Line
    const tearY = cardY + 776;
    ctx.strokeStyle = '#dfd5ce';
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.moveTo(cardX + 26, tearY);
    ctx.lineTo(cardX + cardW - 26, tearY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = mood.notchBg;
    ctx.beginPath();
    ctx.arc(cardX, tearY, 22, -Math.PI / 2, Math.PI / 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cardX + cardW, tearY, 22, Math.PI / 2, (Math.PI * 3) / 2);
    ctx.fill();

    // Clean Checkout Summary Stub (Zero repetitive green subtext!)
    ctx.textAlign = 'left';
    ctx.fillStyle = '#221b18';
    ctx.font = `800 36px ${POSTER_FONT}`;
    ctx.fillText(st.checkSummaryTitle, leftX, tearY + 86);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#ea5e44';
    applyFittedCanvasFont(ctx, st.checkBigVal, 900, 84, 48, 420);
    ctx.fillText(st.checkBigVal, rightX, tearY + 88);

    const spec1Y = tearY + 174;
    const spec2Y = tearY + 230;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#6d615a';
    ctx.font = `600 31px ${POSTER_FONT}`;
    ctx.fillText(st.isYear ? '活跃月份' : '零消费', leftX, spec1Y);
    ctx.fillText('自由跑道', leftX, spec2Y);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#221b18';
    ctx.font = `760 31px ${POSTER_FONT}`;
    ctx.fillText(
      st.isYear ? `${st.zeroDays} / 12 月` : `${st.zeroDays} / ${st.elapsedDays} 天`,
      rightX,
      spec1Y
    );
    ctx.fillText(st.runwayRaw, rightX, spec2Y);

    // Vector Barcode + Stamp
    const footTop = tearY + 286;
    ctx.strokeStyle = 'rgba(50, 35, 28, 0.08)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(leftX, footTop);
    ctx.lineTo(rightX, footTop);
    ctx.stroke();

    const barPattern = [6, 4, 3, 5, 9, 4, 3, 7, 6, 4, 9, 5, 3, 4, 8, 4, 6, 5, 3, 6, 9, 4, 3, 5, 8, 4, 6, 4, 3, 7, 5, 4, 9, 4, 3, 6, 5];
    let bx = leftX;
    const barY = footTop + 36;
    ctx.fillStyle = '#221b18';
    for (let i = 0; i < barPattern.length; i++) {
      const w = barPattern[i];
      if (i % 2 === 0 && bx + w <= leftX + 430) {
        ctx.fillRect(bx, barY, w, 68);
      }
      bx += w + 3;
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = '#9b8f88';
    ctx.font = `700 24px ${POSTER_FONT}`;
    ctx.fillText('77记账', leftX, barY + 94);

    drawRectStamp(
      ctx,
      rightX - 94,
      footTop + 82,
      seal.receiptTop,
      hideAmounts ? seal.receiptSub : `${st.isYear ? st.yearNum : `${st.monthNum}月`}留档`
    );
  }

  /* ==================== Edition 03: 30-Day Stamp Calendar (清醒印章历) ==================== */
  function drawCalendarPoster(canvas, kind, data, heat, hideAmounts, useExternalImages = true) {
    canvas.width = POSTER_W;
    canvas.height = POSTER_H;
    const ctx = canvas.getContext('2d');
    const mood = STUDIO_MOODS[ui.studioMood] || STUDIO_MOODS.peach;
    const seal = SEAL_PRESETS[ui.sealIdx % SEAL_PRESETS.length];
    const st = deriveStudioStory(kind, data, heat, hideAmounts);

    const bg = ctx.createLinearGradient(0, 0, 0, POSTER_H);
    bg.addColorStop(0, '#fffdf9');
    bg.addColorStop(1, '#ffffff');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, POSTER_W, POSTER_H);

    const g1 = ctx.createRadialGradient(POSTER_W * 0.9, 120, 20, POSTER_W * 0.9, 120, 460);
    g1.addColorStop(0, mood.calGlow);
    g1.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, POSTER_W, 620);

    const g2 = ctx.createRadialGradient(120, POSTER_H - 120, 20, 120, POSTER_H - 120, 440);
    g2.addColorStop(0, mood.calGlow2);
    g2.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, POSTER_H - 620, POSTER_W, 620);

    const leftX = 64;
    const rightX = POSTER_W - 64;
    const innerW = rightX - leftX;

    // Minimalist Calendar Header
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#221b18';
    ctx.font = `900 112px ${POSTER_FONT}`;
    const bigCalNum = st.isYear ? String(st.yearNum).slice(-2) : String(st.monthNum).padStart(2, '0');
    const bigNumW = ctx.measureText(bigCalNum).width;
    ctx.fillText(bigCalNum, leftX, 158);

    const metaX = leftX + bigNumW + 26;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#221b18';
    ctx.font = `850 42px ${POSTER_FONT}`;
    ctx.fillText(st.isYear ? `${st.yearNum}节律印章历` : `${st.cnMonthWord}印章历`, metaX, 100);
    ctx.fillStyle = '#7b6f68';
    ctx.font = `650 30px ${POSTER_FONT}`;
    ctx.fillText(
      `${st.isYear ? st.yearNum : String(data.month || '').replace('-', '.')} · ${activeBookName()}`,
      metaX,
      146
    );

    const zeroPillTxt = st.isYear ? `活跃 ${st.zeroDays} 月` : `零消费 ${st.zeroDays} 天`;
    ctx.font = `760 28px ${POSTER_FONT}`;
    const pbW = ctx.measureText(zeroPillTxt).width + 54;
    const pbX = rightX - pbW;
    fillRoundRect(ctx, pbX, 94, pbW, 56, 28, '#dcf5ea');
    ctx.textAlign = 'center';
    ctx.fillStyle = '#237855';
    ctx.fillText(zeroPillTxt, pbX + pbW / 2, 123);

    ctx.strokeStyle = 'rgba(50, 35, 28, 0.08)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(leftX, 206);
    ctx.lineTo(rightX, 206);
    ctx.stroke();

    // Spacious Stamp Matrix (Zero redundant sub-header row!)
    if (st.isYear) {
      const months = Array.isArray(data.months) && data.months.length === 12
        ? data.months
        : Array.from({ length: 12 }, (_, idx) => ({ month: idx + 1, expenseCents: 0 }));
      const gap = 22;
      const cw = (innerW - gap * 3) / 4;
      const ch = 228;
      const startY = 264;
      months.forEach((mObj, idx) => {
        const col = idx % 4;
        const row = Math.floor(idx / 4);
        const x = leftX + col * (cw + gap);
        const y = startY + row * (ch + gap);
        const exp = Number(mObj.expenseCents || 0);
        const isPeak = data.peakMonth === mObj.month && exp > 0;
        if (isPeak) {
          const g = ctx.createLinearGradient(x, y, x + cw, y + ch);
          g.addColorStop(0, '#ffa062');
          g.addColorStop(1, '#fa6552');
          fillRoundRect(ctx, x, y, cw, ch, 30, g);
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.font = `850 38px ${POSTER_FONT}`;
          ctx.fillText(`${mObj.month}月`, x + cw / 2, y + 84);
          drawFiveStar(ctx, x + cw / 2, y + 154, 20, '#ffffff');
        } else if (exp > 0) {
          fillRoundRect(ctx, x, y, cw, ch, 30, '#dcf5ea');
          ctx.fillStyle = '#1f6f4e';
          ctx.textAlign = 'center';
          ctx.font = `850 38px ${POSTER_FONT}`;
          ctx.fillText(`${mObj.month}月`, x + cw / 2, y + 84);
          drawMintLeafMark(ctx, x + cw / 2, y + 154, 1.4, '#2b9b6d');
        } else {
          fillRoundRect(ctx, x, y, cw, ch, 30, '#f6f2ee');
          ctx.fillStyle = '#b5aba5';
          ctx.textAlign = 'center';
          ctx.font = `750 36px ${POSTER_FONT}`;
          ctx.fillText(`${mObj.month}月`, x + cw / 2, y + 114);
        }
      });
    } else {
      const cells = Array.isArray(heat?.cells) && heat.cells.length
        ? heat.cells
        : buildFallbackHeatmap(data.month || appMonth()).cells;
      const offset = Math.max(0, Math.min(6, Number(heat?.mondayFirstOffset ?? buildFallbackHeatmap(data.month || appMonth()).mondayFirstOffset ?? 0)));
      const peakDay = Number(heat?.peakDay || 0);
      const peakExp = Number(heat?.peakExpenseCents || 0);

      const gap = 16;
      const cellW = (innerW - gap * 6) / 7;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#a0948d';
      ctx.font = `700 28px ${POSTER_FONT}`;
      WEEKDAYS.forEach((w, idx) => {
        ctx.fillText(w, leftX + idx * (cellW + gap) + cellW / 2, 266);
      });

      const totalSlots = offset + cells.length;
      const rows = Math.ceil(totalSlots / 7);
      const gridAvailH = 746;
      const cellH = Math.min(112, Math.floor((gridAvailH - gap * (rows - 1)) / rows));
      const gridTop = 308;

      if (offset >= 3) {
        const spanW = offset * cellW + (offset - 1) * gap;
        ctx.save();
        ctx.setLineDash([8, 7]);
        fillRoundRect(ctx, leftX, gridTop, spanW, cellH, 28, 'rgba(220, 245, 234, 0.36)', 'rgba(43, 155, 109, 0.30)', 2.2);
        ctx.restore();
        ctx.textAlign = 'center';
        ctx.fillStyle = '#237855';
        ctx.font = `740 28px ${POSTER_FONT}`;
        const briefMetric = st.hasBudget
          ? `预算 ${Math.min(999, st.budgetPct).toFixed(1)}% · 跑道 ${st.runwayRaw}`
          : `自律率 ${st.zeroRate}% · 跑道 ${st.runwayRaw}`;
        ctx.fillText(truncateCanvasText(ctx, briefMetric, spanW - 36), leftX + spanW / 2, gridTop + cellH / 2 + 1);
      } else {
        for (let p = 0; p < offset; p++) {
          const px = leftX + p * (cellW + gap);
          fillRoundRect(ctx, px, gridTop, cellW, cellH, 26, 'rgba(246, 242, 238, 0.5)');
        }
      }

      cells.forEach(c => {
        const slotIdx = offset + (c.day - 1);
        const col = slotIdx % 7;
        const row = Math.floor(slotIdx / 7);
        const x = leftX + col * (cellW + gap);
        const y = gridTop + row * (cellH + gap);
        const exp = Number(c.expenseCents || 0);
        const isPeak = peakDay === c.day && peakExp > 0 && exp >= peakExp * 0.65;

        if (c.isFuture) {
          fillRoundRect(ctx, x, y, cellW, cellH, 28, '#f6f2ee');
          ctx.fillStyle = '#c2b8b2';
          ctx.textAlign = 'center';
          ctx.font = `750 31px ${POSTER_FONT}`;
          ctx.fillText(String(c.day), x + cellW / 2, y + cellH / 2 + 1);
        } else if (isPeak) {
          ctx.save();
          ctx.shadowColor = 'rgba(250, 101, 82, 0.34)';
          ctx.shadowBlur = 18;
          ctx.shadowOffsetY = 6;
          const g = ctx.createLinearGradient(x, y, x + cellW, y + cellH);
          g.addColorStop(0, '#ffa062');
          g.addColorStop(1, '#fa6552');
          fillRoundRect(ctx, x, y, cellW, cellH, 28, g);
          ctx.restore();
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.font = `820 31px ${POSTER_FONT}`;
          ctx.fillText(String(c.day), x + cellW / 2, y + cellH * 0.38);
          drawFiveStar(ctx, x + cellW / 2, y + cellH * 0.72, 11, '#ffffff');
        } else if (exp > 0) {
          fillRoundRect(ctx, x, y, cellW, cellH, 28, '#fff3d1');
          ctx.fillStyle = '#8c5811';
          ctx.textAlign = 'center';
          ctx.font = `760 31px ${POSTER_FONT}`;
          ctx.fillText(String(c.day), x + cellW / 2, y + cellH * 0.38);
          ctx.fillStyle = '#e8a328';
          ctx.beginPath();
          ctx.arc(x + cellW / 2, y + cellH * 0.72, 6.5, 0, Math.PI * 2);
          ctx.fill();
        } else {
          fillRoundRect(ctx, x, y, cellW, cellH, 28, '#dcf5ea');
          ctx.fillStyle = '#1f6f4e';
          ctx.textAlign = 'center';
          ctx.font = `780 31px ${POSTER_FONT}`;
          ctx.fillText(String(c.day), x + cellW / 2, y + cellH * 0.38);
          drawMintLeafMark(ctx, x + cellW / 2, y + cellH * 0.72, 1.05, '#2b9b6d');
        }
      });
    }

    // Concise Peak Day Capsule (only essential facts)
    const spotY = 1118;
    fillRoundRect(ctx, leftX, spotY, innerW, 72, 36, '#fff5f0');
    const peakDay = Number(heat?.peakDay || 0);
    let spotLeft = `共 ${st.expCount} 笔记录`;
    let spotRight = `跑道 ${st.runwayRaw}`;
    if (!st.isYear && peakDay > 0 && st.topCat) {
      const mTag = st.topMerch ? ` · ${truncateCanvasText(ctx, st.topMerch, 200)}` : '';
      spotLeft = `★ ${st.monthNum}.${String(peakDay).padStart(2, '0')} ${st.topCat.name}${mTag}`;
      spotRight = hideAmounts
        ? `${Number(st.topCat.sharePct || 0).toFixed(1)}%`
        : fmtCompactYuan(st.topCat.amountCents);
    } else if (st.isYear && data.peakMonth && st.topCat) {
      spotLeft = `★ ${data.peakMonth}月峰值 · ${st.topCat.name}`;
      spotRight = hideAmounts ? `${Number(st.topCat.sharePct || 0).toFixed(1)}%` : fmtCompactYuan(st.topCat.amountCents);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = '#d94f35';
    ctx.font = `760 29px ${POSTER_FONT}`;
    ctx.fillText(truncateCanvasText(ctx, spotLeft, innerW - 220), leftX + 32, spotY + 37);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#6d5d56';
    ctx.font = `700 29px ${POSTER_FONT}`;
    ctx.fillText(spotRight, rightX - 32, spotY + 37);

    // Minimalist Brand Lockup & Seal (Zero legend/manual filler!)
    ctx.strokeStyle = 'rgba(50, 35, 28, 0.12)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(leftX, 1244);
    ctx.lineTo(rightX, 1244);
    ctx.stroke();
    ctx.setLineDash([]);

    drawAppBadgeLogo(ctx, leftX, 1284, 62, useExternalImages);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#221b18';
    ctx.font = `800 34px ${POSTER_FONT}`;
    ctx.fillText('77记账', leftX + 80, 1316);

    drawRoundStamp(
      ctx,
      rightX - 74,
      1314,
      seal.calTop,
      st.isYear ? `${st.yearNum}印记` : `${st.monthNum}月印记`
    );
  }

  function renderEditionCanvas(canvas, styleKey, kind, data, heat, hideAmounts, useExternalImages = true) {
    if (!canvas) return;
    if (styleKey === 'receipt') drawReceiptPoster(canvas, kind, data, heat, hideAmounts, useExternalImages);
    else if (styleKey === 'calendar') drawCalendarPoster(canvas, kind, data, heat, hideAmounts, useExternalImages);
    else drawZinePoster(canvas, kind, data, heat, hideAmounts, useExternalImages);
  }

  function buildShareCaption(kind, data, heat) {
    const st = deriveStudioStory(kind, data, heat, true);
    if (st.isYear) {
      return `${st.yearNum}账本复盘：活跃 ${st.zeroDays} 个月，跑道 ${st.runwayRaw} #77记账`;
    }
    if (st.hasBudget) {
      return `${st.monthNum}月：零消费 ${st.zeroDays} 天，预算执行 ${Math.min(999, st.budgetPct).toFixed(1)}% #77记账`;
    }
    return `${st.monthNum}月：零消费 ${st.zeroDays} 天 #77记账`;
  }

  /* ==================== Dedicated Full-Screen「晒单馆」Studio Section ==================== */
  function openShareStudio(kind, data, heat, triggerEl = null) {
    const host = el('mr2-share-studio');
    const screen = el('monthly-review');
    if (!host || !screen) return;

    // Preload clay & category sticker images for crisp immediate repaint
    requestPosterImage(`${assetsRoot()}monthly-zine-clay.webp`);
    requestPosterImage(`${assetsRoot()}app-icon.webp`);
    (data.topCategories || []).slice(0, 4).forEach(cat => {
      requestPosterImage(resolveStickerSrc(cat.name));
    });

    ui.studioOpen = true;
    ui.studioKind = kind === 'year' ? 'year' : 'month';
    ui.studioHideAmounts = true;
    ui.studioTrigger = triggerEl || null;
    ui.savedScrollTop = screen.scrollTop || 0;
    if (!STUDIO_EDITIONS.includes(ui.posterStyle)) ui.posterStyle = 'zine';

    const isYear = ui.studioKind === 'year';
    const [yrStr, moStr] = String(data.month || appMonth()).split('-');
    const studioTitle = isYear
      ? `${data.year || yrStr}晒单馆`
      : `${Number(moStr || 1)}月晒单馆`;

    const backSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>';
    const lockSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="3"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
    const zineSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4h10a4 4 0 0 1 4 4v12H8a4 4 0 0 1-4-4V4z"/><path d="M8 8h6M8 12h4"/></svg>';
    const receiptSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3v18l3-2 4 2 4-2 3 2V3l-3 1.5L12 3 8 4.5 5 3z"/><path d="M9 9h6M9 13h6"/></svg>';
    const calSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="3"/><path d="M8 2v4M16 2v4M3 9h18"/><circle cx="9" cy="14" r="1.2" fill="currentColor"/><circle cx="15" cy="14" r="1.2" fill="currentColor"/></svg>';
    const refreshSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>';
    const downloadSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"/><path d="M7.5 11.5L12 16l4.5-4.5"/><path d="M5 20h14"/></svg>';
    const copySvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15H4.5A2.5 2.5 0 0 1 2 12.5v-8A2.5 2.5 0 0 1 4.5 2h8A2.5 2.5 0 0 1 15 4.5V5"/></svg>';
    const sparkleSvg = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 1.5l1.4 3.7L13.1 6.6l-3.7 1.4L8 11.7 6.6 8 2.9 6.6l3.7-1.4L8 1.5z"/><path d="M12.7 10.5l.5 1.4 1.4.5-1.4.5-.5 1.4-.5-1.4-1.4-.5 1.4-.5.5-1.4z" stroke-width="1.3"/></svg>';

    host.dataset.studioMood = ui.studioMood;
    host.innerHTML = `
      <header class="mr2-studio-nav">
        <button type="button" class="mr2-studio-back" id="mr2-studio-back" aria-label="返回复盘页">${backSvg}</button>
        <div class="mr2-studio-titles">
          <h2 id="mr2-studio-title" tabindex="-1">${esc(studioTitle)}</h2>
        </div>
        <button type="button" class="mr2-studio-priv is-safe" id="mr-poster-priv-toggle" aria-pressed="true">
          ${lockSvg}<span>已隐金额</span>
        </button>
      </header>

      <div class="mr2-studio-stage" id="mr2-studio-stage">
        <button type="button" class="mr2-stage-peek is-left" id="mr2-peek-prev" aria-label="切换上一款晒单版式"></button>
        <button type="button" class="mr2-stage-peek is-right" id="mr2-peek-next" aria-label="切换下一款晒单版式"></button>
        <div class="mr2-stage-card-wrap">
          <canvas id="mr2-poster-canvas" class="mr2-studio-canvas" width="${POSTER_W}" height="${POSTER_H}" aria-label="晒单手账卡预览"></canvas>
        </div>
        <div class="mr2-stage-dots" aria-hidden="true">
          <span class="s-dot" data-studio-dot="zine"></span>
          <span class="s-dot" data-studio-dot="receipt"></span>
          <span class="s-dot" data-studio-dot="calendar"></span>
        </div>
        <div class="mr2-caption-toast" id="mr2-caption-toast" hidden role="status" aria-live="polite"></div>
      </div>

      <footer class="mr2-studio-dock" aria-label="制卡定制与分享操作台">
        <div class="mr2-edition-tabs" role="group" aria-label="选择晒单卡版式">
          <button type="button" data-mr-poster-style="zine" aria-pressed="${ui.posterStyle === 'zine'}">${zineSvg}<span>${isYear ? '年度画报' : '月刊画报'}${window.LedgerVip?.isActive?.() ? '' : '<i class="mr-vip-micro">VIP</i>'}</span></button>
          <button type="button" data-mr-poster-style="receipt" aria-pressed="${ui.posterStyle === 'receipt'}">${receiptSvg}<span>热敏小票</span></button>
          <button type="button" data-mr-poster-style="calendar" aria-pressed="${ui.posterStyle === 'calendar'}">${calSvg}<span>印章日历</span></button>
        </div>

        <div class="mr2-craft-row">
          <div class="mr2-mood-picker" role="group" aria-label="切换纸张气色">
            <span class="mr2-mood-lbl">纸张气色</span>
            <button type="button" class="mr2-mood-bead is-peach" data-studio-mood-btn="peach" aria-label="蜜桃暖白" aria-pressed="${ui.studioMood === 'peach'}"></button>
            <button type="button" class="mr2-mood-bead is-mint" data-studio-mood-btn="mint" aria-label="薄荷清透" aria-pressed="${ui.studioMood === 'mint'}"></button>
            <button type="button" class="mr2-mood-bead is-sky" data-studio-mood-btn="sky" aria-label="晴空微风" aria-pressed="${ui.studioMood === 'sky'}"></button>
          </div>
          <button type="button" class="mr2-seal-cycler" id="mr2-seal-cycle" aria-label="切换落款印章">
            <span>印章：<b id="mr2-seal-label">${esc(SEAL_PRESETS[ui.sealIdx % SEAL_PRESETS.length].label)}</b></span>${refreshSvg}
          </button>
        </div>

        <div class="mr2-dock-actions">
          <button type="button" class="mr2-dock-btn-sec" id="mr-poster-save">${downloadSvg}<span>存相册</span></button>
          <button type="button" class="mr2-dock-btn-sec" id="mr-poster-copy">${copySvg}<span>配文案</span></button>
          <button type="button" class="mr2-dock-btn-pri" id="mr-poster-share">${sparkleSvg}<span>分享晒单</span></button>
        </div>
      </footer>`;

    screen.classList.add('is-studio-open');
    screen.scrollTop = 0;
    host.hidden = false;
    el('mr2-studio-title')?.focus?.({ preventScroll: true });

    const canvas = el('mr2-poster-canvas');
    const privBtn = el('mr-poster-priv-toggle');
    const sealBtn = el('mr2-seal-cycle');
    const sealLbl = el('mr2-seal-label');

    const repaint = () => {
      if (!ui.studioOpen) return;
      host.dataset.studioMood = ui.studioMood;
      renderEditionCanvas(canvas, ui.posterStyle, ui.studioKind, data, heat, ui.studioHideAmounts, true);

      host.querySelectorAll('[data-mr-poster-style]').forEach(b => {
        b.setAttribute('aria-pressed', String(b.dataset.mrPosterStyle === ui.posterStyle));
      });
      host.querySelectorAll('[data-studio-dot]').forEach(d => {
        d.classList.toggle('is-active', d.dataset.studioDot === ui.posterStyle);
      });
      host.querySelectorAll('[data-studio-mood-btn]').forEach(b => {
        b.setAttribute('aria-pressed', String(b.dataset.studioMoodBtn === ui.studioMood));
      });
      if (sealLbl) {
        sealLbl.textContent = SEAL_PRESETS[ui.sealIdx % SEAL_PRESETS.length].label;
      }
      if (privBtn) {
        privBtn.setAttribute('aria-pressed', String(ui.studioHideAmounts));
        privBtn.classList.toggle('is-safe', ui.studioHideAmounts);
        privBtn.classList.toggle('is-full', !ui.studioHideAmounts);
        privBtn.innerHTML = ui.studioHideAmounts
          ? `${lockSvg}<span>已隐金额</span>`
          : `${eyeSvg(false)}<span>含真金额</span>`;
      }
    };

    studioRepaintHook = repaint;
    repaint();

    const stepEdition = delta => {
      const idx = STUDIO_EDITIONS.indexOf(ui.posterStyle);
      const nextIdx = (idx + delta + STUDIO_EDITIONS.length) % STUDIO_EDITIONS.length;
      ui.posterStyle = STUDIO_EDITIONS[nextIdx];
      window.LedgerHaptics?.perform?.('step');
      repaint();
    };

    el('mr2-studio-back')?.addEventListener('click', () => closeShareStudio());
    el('mr2-peek-prev')?.addEventListener('click', () => stepEdition(-1));
    el('mr2-peek-next')?.addEventListener('click', () => stepEdition(1));

    // Horizontal swipe on stage
    const stageEl = el('mr2-studio-stage');
    if (stageEl) {
      let startX = 0;
      let startY = 0;
      let tracking = false;
      stageEl.addEventListener('touchstart', e => {
        if (e.touches.length !== 1) return;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        tracking = true;
      }, { passive: true });
      stageEl.addEventListener('touchend', e => {
        if (!tracking || !e.changedTouches.length) return;
        tracking = false;
        const dx = e.changedTouches[0].clientX - startX;
        const dy = e.changedTouches[0].clientY - startY;
        if (Math.abs(dx) > 38 && Math.abs(dx) > Math.abs(dy) * 1.25) {
          stepEdition(dx < 0 ? 1 : -1);
        }
      }, { passive: true });
    }

    host.querySelectorAll('[data-mr-poster-style]').forEach(btn => {
      btn.onclick = () => {
        const next = btn.dataset.mrPosterStyle;
        if (!STUDIO_EDITIONS.includes(next) || next === ui.posterStyle) return;
        ui.posterStyle = next;
        window.LedgerHaptics?.perform?.('step');
        repaint();
      };
    });

    host.querySelectorAll('[data-studio-mood-btn]').forEach(btn => {
      btn.onclick = () => {
        const m = btn.dataset.studioMoodBtn;
        if (!STUDIO_MOODS[m] || m === ui.studioMood) return;
        ui.studioMood = m;
        window.LedgerHaptics?.perform?.('step');
        repaint();
      };
    });

    if (sealBtn) {
      sealBtn.onclick = () => {
        ui.sealIdx = (ui.sealIdx + 1) % SEAL_PRESETS.length;
        window.LedgerHaptics?.perform?.('step');
        repaint();
      };
    }

    if (privBtn) {
      privBtn.onclick = () => {
        ui.studioHideAmounts = !ui.studioHideAmounts;
        window.LedgerHaptics?.perform?.('light');
        repaint();
      };
    }

    const checkSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>';

    const showStudioStatusPill = html => {
      const toastEl = el('mr2-caption-toast');
      if (!toastEl) return;
      toastEl.innerHTML = html;
      toastEl.hidden = false;
      stageEl?.classList.add('has-caption-toast');
      if (ui.captionTimer) clearTimeout(ui.captionTimer);
      ui.captionTimer = setTimeout(() => {
        if (toastEl) toastEl.hidden = true;
        stageEl?.classList.remove('has-caption-toast');
      }, 2800);
    };

    const copyBtn = el('mr-poster-copy');
    if (copyBtn) {
      copyBtn.onclick = () => {
        const caption = buildShareCaption(ui.studioKind, data, heat);
        const b = bridge();
        let copied = false;
        try {
          if (b?.copyText) copied = !!b.copyText('77记账晒单文案', caption);
        } catch (_) {}
        if (!copied && navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(caption).catch(() => {});
          copied = true;
        }
        window.LedgerHaptics?.perform?.('light');
        showStudioStatusPill(
          `<span class="ct-main">${sparkleSvg}<span class="ct-txt">已复制：“${esc(caption)}”</span></span><b class="ct-tag">去粘贴</b>`
        );
      };
    }

    const exportPoster = mode => {
      let dataUrl = '';
      try {
        dataUrl = canvas.toDataURL('image/png');
      } catch (_) {
        try {
          const safeCanvas = document.createElement('canvas');
          renderEditionCanvas(safeCanvas, ui.posterStyle, ui.studioKind, data, heat, ui.studioHideAmounts, false);
          dataUrl = safeCanvas.toDataURL('image/png');
        } catch (__) {
          toastMsg('生成海报图片失败，请重试');
          return;
        }
      }
      const b = bridge();
      if (!b?.exportPosterCard) {
        toastMsg('请在 Android 应用中保存或分享海报');
        return;
      }
      try {
        const tagBase = ui.studioKind === 'year' ? `annual-${data.year}` : `monthly-${data.month}`;
        const res = JSON.parse(b.exportPosterCard(JSON.stringify({
          mode,
          tag: `${tagBase}-${ui.posterStyle}-${ui.studioHideAmounts ? 'safe' : 'full'}`,
          vipStationery: ui.posterStyle === 'zine',
          base64Png: dataUrl,
        })));
        if (res?.vipRequired) {
          window.LedgerVip?.openPaywallSheet?.({
            perk: 'poster_stationery',
            previewNote: '「热敏小票」与「印章日历」版式全员永久免费；解锁 VIP 即可导出当前「典藏画报」1080P 高清信笺。',
            onUnlocked: () => exportPoster(mode),
            origin: 'monthly-review',
          });
          return;
        }
        if (!res?.ok) toastMsg(res?.error || '海报导出失败');
        else if (mode === 'save') {
          window.LedgerHaptics?.confirm?.();
          showStudioStatusPill(
            `<span class="ct-main is-mint">${checkSvg}<span class="ct-txt">已高清保存至系统相册</span></span><b class="ct-tag is-mint">1080P</b>`
          );
        }
      } catch (_) {
        toastMsg('海报导出失败，请稍后重试');
      }
    };

    const saveBtn = el('mr-poster-save');
    const shareBtn = el('mr-poster-share');
    if (saveBtn) saveBtn.onclick = () => exportPoster('save');
    if (shareBtn) shareBtn.onclick = () => exportPoster('share');
  }

  function closeShareStudio() {
    if (!ui.studioOpen) return false;
    ui.studioOpen = false;
    studioRepaintHook = null;
    if (ui.captionTimer) {
      clearTimeout(ui.captionTimer);
      ui.captionTimer = null;
    }
    const host = el('mr2-share-studio');
    const screen = el('monthly-review');
    if (host) {
      host.hidden = true;
      host.innerHTML = '';
    }
    if (screen) {
      screen.classList.remove('is-studio-open');
      screen.scrollTop = ui.savedScrollTop || 0;
    }
    if (ui.studioTrigger?.focus) {
      try { ui.studioTrigger.focus({ preventScroll: true }); } catch (_) {}
    }
    ui.studioTrigger = null;
    return true;
  }

  /* ==================== Public Lifecycle API ==================== */
  function renderMonthlyReviewPage(force = false) {
    bindChrome();
    if (force) invalidateCache();
    const keepStudio = ui.studioOpen;
    if (ui.mode === 'year') renderYearView(force);
    else renderMonthView(force);
    if (keepStudio) {
      const screen = el('monthly-review');
      if (screen) {
        screen.classList.add('is-studio-open');
        screen.scrollTop = 0;
      }
      if (typeof studioRepaintHook === 'function') studioRepaintHook();
    }
  }

  function openMonthlyReview(targetMonth = appMonth(), fromPage = 'home') {
    bindChrome();
    if (ui.studioOpen) closeShareStudio();
    ui.mode = 'month';
    ui.month = VALID_MONTH.test(String(targetMonth || '')) ? String(targetMonth) : appMonth();
    ui.year = Number(ui.month.slice(0, 4)) || currentRealYear();
    ui.returnPage = ['stats', 'global-search', 'themes'].includes(fromPage) ? fromPage : 'home';
    invalidateCache();
    window.go?.('monthly-review', null, false);
    const screen = el('monthly-review');
    if (screen) screen.scrollTop = 0;
    el('monthly-review-title')?.focus?.({ preventScroll: true });
  }

  function closeMonthlyReview() {
    if (ui.studioOpen) {
      closeShareStudio();
      return;
    }
    window.go?.(ui.returnPage || 'home', null, false);
  }

  return {
    openMonthlyReview,
    renderMonthlyReviewPage,
    closeMonthlyReview,
    openShareStudio,
    closeShareStudio,
    invalidateCache,
    returnPage: () => ui.returnPage,
  };
})();
