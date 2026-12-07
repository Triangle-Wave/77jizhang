'use strict';

function themeTwoCreditCyclesPage(assets) {
  const backIcon = `<svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg>`;
  const plusIcon = `<svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#plus"/></svg>`;
  return `
  <section id="credit-cycles" class="screen app credit-cycles-page" aria-labelledby="credit-cycles-title">
    <header class="cc-header">
      <button type="button" id="credit-cycles-back" class="cc-back-btn" aria-label="返回">${backIcon}</button>
      <h1 id="credit-cycles-title" tabindex="-1">信用卡账期</h1>
      <button type="button" id="credit-cycles-action" class="cc-head-pill">${plusIcon}<span>添卡</span></button>
    </header>
    <div id="credit-cycles-body" class="cc-body"></div>
  </section>`;
}

window.ThemeTwoCreditCycles = (() => {
  const QUICK_CARD_PRESETS = [
    { kind: 'bank_cmb', channel: 'credit', title: '招商银行', sub: '5日/23日', stmt: 5, dueMode: 'FIXED_DAY', dueDay: 23, tone: 'peach' },
    { kind: 'bank_icbc', channel: 'credit', title: '工商银行', sub: '1日/25日', stmt: 1, dueMode: 'FIXED_DAY', dueDay: 25, tone: 'peach' },
    { kind: 'bank_ccb', channel: 'credit', title: '建设银行', sub: '7日/27日', stmt: 7, dueMode: 'FIXED_DAY', dueDay: 27, tone: 'sky' },
    { kind: 'bank_bocom', channel: 'credit', title: '交通银行', sub: '10日/+25天', stmt: 10, dueMode: 'DAYS_AFTER', dueDay: 25, tone: 'sky' },
    { kind: 'dbt_huabei', channel: 'paylater', title: '蚂蚁花呗', sub: '1日/10日', stmt: 1, dueMode: 'FIXED_DAY', dueDay: 10, tone: 'sky' },
    { kind: 'dbt_baitiao', channel: 'paylater', title: '京东白条', sub: '1日/10日', stmt: 1, dueMode: 'FIXED_DAY', dueDay: 10, tone: 'butter' },
  ];

  const WATERMARK_SVG = `<svg class="cc-card-watermark" viewBox="0 0 72 48" aria-hidden="true">
    <circle cx="28" cy="24" r="18" fill="currentColor" opacity=".035"/>
    <circle cx="46" cy="24" r="18" fill="currentColor" opacity=".028"/>
  </svg>`;

  const REMIND_OPTIONS = [
    { value: 3, short: '提前3天' },
    { value: 1, short: '提前1天' },
    { value: 5, short: '提前5天' },
    { value: 0, short: '仅页内' },
  ];

  const ANNUAL_MODES = [
    { value: 'NONE', label: '无需' },
    { value: 'SWIPE_COUNT', label: '刷次数' },
    { value: 'POINTS_OR_DATE', label: '年费月' },
  ];

  const CHIP_SVG = `<svg class="cc-emv-chip" viewBox="0 0 28 20" aria-hidden="true">
    <rect x=".75" y=".75" width="26.5" height="18.5" rx="4" fill="var(--t2-butter-bg)" stroke="var(--t2-butter-edge)" stroke-width="1.2"/>
    <path d="M9.5 1.2v17.6M18.5 1.2v17.6M1.2 10h8.3m9 0h8.3" stroke="var(--t2-butter-edge)" stroke-width="1"/>
  </svg>`;

  const ui = {
    view: 'list',          // list | editor
    filter: 'all',         // all | due | golden | unset
    returnPage: 'home',
    returnAccountId: 0,
    otherExpanded: false,
    historyExpanded: false,
    highlightUid: '',
    editingId: 0,
    editingUid: '',
    editingBook: '',
    draft: null,
  };

  function el(id) { return document.getElementById(id); }
  function assetsRoot() { return window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/'; }
  function plusGlyph() {
    return `<svg class="budget-icon" aria-hidden="true"><use href="${assetsRoot()}budget-icons.svg#plus"/></svg>`;
  }
  function chevronGlyph() {
    return `<svg class="cc-chevron-mini" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }
  function bridge() { return (typeof native !== 'undefined' && native) || window.LedgerNative || null; }
  function currentPageId() { return typeof page === 'string' ? page : 'home'; }
  function currentMonthId() { return typeof month === 'string' ? month : ''; }
  function currentAccounts() { return typeof accounts !== 'undefined' && Array.isArray(accounts) ? accounts : []; }
  function currentLedgerView() { return typeof ledgerView !== 'undefined' ? ledgerView : null; }
  function currentSnapshotError() { return typeof statsSnapshotError === 'string' ? statsSnapshotError : ''; }
  function esc(v) {
    if (typeof escapeText === 'function') return escapeText(v);
    return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function fmtYuan(cents) {
    const n = Number(cents || 0);
    const abs = Math.abs(n);
    const body = typeof money === 'function'
      ? money(abs)
      : (abs / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `${n < 0 ? '-' : ''}¥${body}`;
  }
  function fmtCompactYuan(cents) {
    const abs = Math.abs(Number(cents || 0));
    if (abs % 100 === 0) {
      return `¥${(abs / 100).toLocaleString('en-US')}`;
    }
    return fmtYuan(abs);
  }
  function fmtSnapTime(ms) {
    const d = new Date(Number(ms || Date.now()));
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getMonth() + 1}月${d.getDate()}日 ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }
  function dismissToast() {
    document.querySelector('.toast')?.classList.remove('show');
  }
  function toast(msg) {
    if (typeof notify === 'function') notify(msg);
  }
  function syncAmtWidth(input, minCh = 2.1) {
    if (!input) return;
    const val = String(input.value || '');
    const text = val || String(input.placeholder || '0.00');
    const isCjkPlaceholder = !val && /[^\x00-\x7f]/.test(text);
    if (isCjkPlaceholder) {
      input.style.setProperty('--cc-amt-ch', String(Math.min(13, text.length * 1.72)));
      return;
    }
    const narrow = (text.match(/[.,]/g) || []).length;
    const widthCh = Math.max(minCh, text.length - narrow * 0.5);
    input.style.setProperty('--cc-amt-ch', widthCh.toFixed(2));
  }
  function pad2(n) { return String(n).padStart(2, '0'); }

  /* ---------- Pure Calendar & Credit Cycle Schedule Engine ---------- */
  function todayParts() {
    if (typeof localTime === 'function') {
      const iso = localTime(Date.now()).slice(0, 10);
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
      if (m) return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
    }
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() };
  }
  function daysInMonth(year, monthNum) {
    return new Date(Date.UTC(year, monthNum, 0, 12, 0, 0)).getUTCDate();
  }
  function toNoonUtc(p) {
    return Date.UTC(p.year, p.month - 1, p.day, 12, 0, 0);
  }
  function fromNoonUtc(ms) {
    const d = new Date(ms);
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
  }
  function addDays(p, delta) {
    return fromNoonUtc(toNoonUtc(p) + delta * 86400000);
  }
  function addMonths(p, delta) {
    const total = p.year * 12 + (p.month - 1) + delta;
    const ny = Math.floor(total / 12);
    const nm = (total % 12 + 12) % 12 + 1;
    return { year: ny, month: nm, day: Math.min(p.day, daysInMonth(ny, nm)) };
  }
  function diffDays(fromP, toP) {
    return Math.round((toNoonUtc(toP) - toNoonUtc(fromP)) / 86400000);
  }
  function toIso(p) {
    return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
  }
  function fmtMonthDay(pOrIso) {
    if (!pOrIso) return '';
    if (typeof pOrIso === 'string') {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(pOrIso);
      if (!m) return pOrIso;
      return `${Number(m[2])}月${Number(m[3])}日`;
    }
    return `${pOrIso.month}月${pOrIso.day}日`;
  }

  function dueDateForStatement(stmtDate, cycle) {
    if (cycle.dueMode === 'DAYS_AFTER') {
      return addDays(stmtDate, Number(cycle.dueDay));
    }
    const dueDay = Number(cycle.dueDay);
    if (dueDay > Number(cycle.statementDay)) {
      return { year: stmtDate.year, month: stmtDate.month, day: dueDay };
    }
    return addMonths({ year: stmtDate.year, month: stmtDate.month, day: dueDay }, 1);
  }

  function computeCycleMetrics(cycle, today = todayParts()) {
    if (!cycle) return null;
    const statementDay = Math.min(28, Math.max(1, Number(cycle.statementDay) || 5));
    const dueMode = cycle.dueMode === 'DAYS_AFTER' ? 'DAYS_AFTER' : 'FIXED_DAY';
    const maxDue = dueMode === 'DAYS_AFTER' ? 30 : 28;
    const dueDay = Math.min(maxDue, Math.max(1, Number(cycle.dueDay) || (dueMode === 'DAYS_AFTER' ? 20 : 25)));
    const remindDaysBefore = [0, 1, 3, 5].includes(Number(cycle.remindDaysBefore)) ? Number(cycle.remindDaysBefore) : 3;
    const normalized = { statementDay, dueMode, dueDay, remindDaysBefore };

    let nextDue;
    if (dueMode === 'FIXED_DAY') {
      nextDue = dueDay >= today.day
        ? { year: today.year, month: today.month, day: dueDay }
        : addMonths({ year: today.year, month: today.month, day: dueDay }, 1);
    } else {
      const latestStmt = statementDay <= today.day
        ? { year: today.year, month: today.month, day: statementDay }
        : addMonths({ year: today.year, month: today.month, day: statementDay }, -1);
      const candidate = addDays(latestStmt, dueDay);
      nextDue = diffDays(today, candidate) >= 0
        ? candidate
        : addDays(addMonths(latestStmt, 1), dueDay);
    }

    const nextDueIso = typeof cycle.nextDueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(cycle.nextDueDate)
      ? cycle.nextDueDate
      : toIso(nextDue);
    const nextDueDayNum = Number(nextDueIso.slice(8, 10)) || nextDue.day;
    const nextDueInCurrentMonth = Number(nextDueIso.slice(5, 7)) === today.month;
    const daysUntilDue = Number.isInteger(cycle.daysUntilDue)
      ? cycle.daysUntilDue
      : diffDays(today, nextDue);

    let statusLabel = cycle.statusLabel;
    if (!statusLabel) {
      if (daysUntilDue === 0) statusLabel = '今日还款';
      else if (daysUntilDue === 1) statusLabel = '明日还款';
      else if (daysUntilDue <= 7) statusLabel = `${daysUntilDue}天后还`;
      else if (dueMode === 'FIXED_DAY') statusLabel = `每月${dueDay}日还`;
      else statusLabel = `账单+${dueDay}天`;
    }

    const thisMonthStmt = { year: today.year, month: today.month, day: statementDay };
    const statementClosedThisMonth = today.day > statementDay;
    const isStatementToday = today.day === statementDay;
    const nextStmt = statementClosedThisMonth ? addMonths(thisMonthStmt, 1) : thisMonthStmt;
    const daysUntilStatement = diffDays(today, nextStmt);
    const statementShortText = isStatementToday
      ? '今日出账'
      : statementClosedThisMonth
        ? '本月已出'
        : `${daysUntilStatement}天后出`;

    const dueCountdownShort = daysUntilDue === 0
      ? '今日到期'
      : daysUntilDue === 1
        ? '明日到期'
        : `剩${daysUntilDue}天`;

    const swipeStmt = today.day <= statementDay ? thisMonthStmt : addMonths(thisMonthStmt, 1);
    const swipeDue = dueDateForStatement(swipeStmt, normalized);
    const freeDaysToday = Math.max(1, diffDays(today, swipeDue));

    const minFreeDays = Math.max(1, diffDays(swipeStmt, swipeDue));
    const goldenSwipeDay = addDays(thisMonthStmt, 1);
    const goldenTargetStmt = addMonths(thisMonthStmt, 1);
    const goldenTargetDue = dueDateForStatement(goldenTargetStmt, normalized);
    const maxFreeDays = Math.max(minFreeDays + 1, diffDays(goldenSwipeDay, goldenTargetDue));

    const nextDueParts = {
      year: Number(nextDueIso.slice(0, 4)) || nextDue.year,
      month: Number(nextDueIso.slice(5, 7)) || nextDue.month,
      day: nextDueDayNum,
    };
    let cycleProgress = 6;
    if (diffDays(nextStmt, nextDueParts) < 0) {
      const activeStmt = statementClosedThisMonth ? thisMonthStmt : addMonths(thisMonthStmt, -1);
      const totalSpan = Math.max(1, diffDays(activeStmt, nextDueParts));
      const elapsed = Math.max(0, Math.min(totalSpan, diffDays(activeStmt, today)));
      cycleProgress = Math.min(94, Math.max(8, Math.round((elapsed / totalSpan) * 100)));
    }

    const isGoldenWindow = freeDaysToday >= 38 || (statementClosedThisMonth && (today.day - statementDay) <= 8);
    const nearStatementClosing = !statementClosedThisMonth && daysUntilStatement <= 2;

    const dueRuleShort = dueMode === 'FIXED_DAY' ? `每月${dueDay}日` : `出账+${dueDay}天`;
    const remindShortText = remindDaysBefore > 0 ? `提前${remindDaysBefore}天提醒` : '页内提醒';

    return {
      ...normalized,
      nextDueIso,
      nextDueDayNum,
      nextDueInCurrentMonth,
      nextDueLabel: fmtMonthDay(nextDueIso),
      daysUntilDue,
      dueCountdownShort,
      statusLabel,
      urgent: daysUntilDue <= 3,
      soon: daysUntilDue > 3 && daysUntilDue <= 7,
      statementShortText,
      daysUntilStatement,
      isStatementToday,
      statementClosedThisMonth,
      swipeStmtLabel: fmtMonthDay(swipeStmt),
      swipeDueLabel: fmtMonthDay(swipeDue),
      freeDaysToday,
      minFreeDays,
      maxFreeDays,
      cycleProgress,
      isGoldenWindow,
      nearStatementClosing,
      dueRuleShort,
      remindShortText,
    };
  }

  /* ---------- Profile, Rollover, Installment & Asset Liquidity Helpers ---------- */
  function currentStatementPeriodKey(statementDay, today = todayParts()) {
    const ym = `${today.year}-${pad2(today.month)}`;
    const sDay = Number(statementDay || 0);
    if (!sDay || sDay < 1 || sDay > 28) return ym;
    if (today.day >= sDay) return ym;
    const prev = addMonths({ year: today.year, month: today.month, day: 1 }, -1);
    return `${prev.year}-${pad2(prev.month)}`;
  }

  function currentAnnualFeeCycleKey(annualFeeMonth, today = todayParts()) {
    const m = Number(annualFeeMonth || 0);
    const cleanMonth = m >= 1 && m <= 12 ? m : 12;
    const targetYear = today.month <= cleanMonth ? today.year : today.year + 1;
    return `${targetYear}-${pad2(cleanMonth)}`;
  }

  function normalizeCreditProfile(rawProfile, totalAmountCents, statementDay = null, today = todayParts()) {
    const debt = Math.abs(Number(totalAmountCents || 0));
    const creditLimitCents = Math.max(0, Number(rawProfile?.creditLimitCents || 0));

    const storedStmtKey = typeof rawProfile?.statementPeriodKey === 'string' ? rawProfile.statementPeriodKey : '';
    const activeStmtKey = currentStatementPeriodKey(statementDay, today);
    const stmtRolledOver = Boolean(
      rawProfile?.statementDueCents != null &&
      storedStmtKey &&
      /^\d{4}-\d{2}$/.test(storedStmtKey) &&
      storedStmtKey < activeStmtKey
    );

    const hasStatementSplit = !stmtRolledOver
      && rawProfile != null
      && rawProfile.statementDueCents !== null
      && rawProfile.statementDueCents !== undefined
      && Number(rawProfile.statementDueCents) >= 0;
    const rawStmtDue = hasStatementSplit ? Math.max(0, Number(rawProfile.statementDueCents)) : debt;
    const effectiveDueCents = hasStatementSplit ? Math.min(debt, rawStmtDue) : debt;
    const unbilledCents = Math.max(0, debt - effectiveDueCents);
    const availableLimitCents = creditLimitCents > 0 ? Math.max(0, creditLimitCents - debt) : null;
    const utilizationPercent = creditLimitCents > 0 ? Math.min(999, Math.round((debt * 100) / creditLimitCents)) : null;

    const annualFeeMode = ['NONE', 'SWIPE_COUNT', 'POINTS_OR_DATE'].includes(rawProfile?.annualFeeMode)
      ? rawProfile.annualFeeMode
      : 'NONE';
    const annualFeeTarget = Math.max(0, Number(rawProfile?.annualFeeTarget || 0));
    const annualFeeMonth = Math.max(0, Math.min(12, Number(rawProfile?.annualFeeMonth || 0)));

    const storedAnnualKey = typeof rawProfile?.annualFeeCycleKey === 'string' ? rawProfile.annualFeeCycleKey : '';
    const activeAnnualKey = currentAnnualFeeCycleKey(annualFeeMonth, today);
    const annualRolledOver = Boolean(
      annualFeeMode === 'SWIPE_COUNT' &&
      storedAnnualKey &&
      /^\d{4}-\d{2}$/.test(storedAnnualKey) &&
      storedAnnualKey < activeAnnualKey
    );
    const annualFeeProgress = annualRolledOver ? 0 : Math.max(0, Number(rawProfile?.annualFeeProgress || 0));
    const annualFeeNote = String(rawProfile?.annualFeeNote || '').trim();
    const annualFeeMet = annualFeeMode === 'SWIPE_COUNT' && annualFeeTarget > 0 && annualFeeProgress >= annualFeeTarget;

    return {
      creditLimitCents,
      hasStatementSplit,
      statementDueCents: hasStatementSplit ? effectiveDueCents : null,
      effectiveDueCents,
      unbilledCents,
      availableLimitCents,
      utilizationPercent,
      annualFeeMode,
      annualFeeTarget,
      annualFeeProgress,
      annualFeeMonth,
      annualFeeNote,
      annualFeeMet,
    };
  }

  function normalizeInstallmentSummary(rawSummary) {
    const count = Number(rawSummary?.activeCount || 0);
    if (!count || count <= 0) return null;
    return {
      activeCount: count,
      monthPaymentCents: Math.max(0, Number(rawSummary.monthPaymentCents || 0)),
      remainingPrincipalCents: Math.max(0, Number(rawSummary.remainingPrincipalCents || 0)),
    };
  }

  function assetLiquidityOverview() {
    const all = currentAccounts().filter(a => a.type === 'ASSET');
    const liquid = all.filter(a => !a.bucket || a.bucket === 'LIQUID');
    const nonLiquid = all.filter(a => a.bucket && a.bucket !== 'LIQUID');
    const orderedAssets = [...liquid, ...nonLiquid];
    const liquidDisposableCents = liquid.reduce((sum, a) => {
      const disp = a.disposableCents != null ? Number(a.disposableCents) : Number(a.amountCents || 0);
      return sum + Math.max(0, disp);
    }, 0);
    return {
      liquidAccounts: liquid,
      orderedAssets,
      liquidDisposableCents,
    };
  }

  /* ---------- Account Classification & Macaron Card Themes ---------- */
  function liabilityChannel(account) {
    if (typeof accountChannelFor === 'function') {
      return accountChannelFor(account.kind, 'LIABILITY');
    }
    return 'credit';
  }

  function iconToneFor(kind) {
    const k = String(kind || '');
    if (['dbt_huabei', 'dbt_jiebei', 'alipay', 'bank_ccb', 'bank_bocom', 'bank_spdb', 'bank_cib', 'bank_bos', 'bank_hsbc', 'bank_za'].includes(k)) {
      return 'sky';
    }
    if (['dbt_fenfu', 'dbt_weilidai', 'wechat', 'bank_abc', 'bank_psbc', 'bank_cmbc', 'bank_mybank', 'bank_webank'].includes(k)) {
      return 'mint';
    }
    if (['dbt_baitiao', 'dbt_jintiao', 'dbt_meituan', 'bank_ceb', 'bank_nbcb'].includes(k)) {
      return 'butter';
    }
    if (['dbt_douyin', 'credit', 'paylater', 'loan', 'payable', 'custom'].includes(k)) {
      return 'lavender';
    }
    return 'peach';
  }

  function isPrimaryCreditAccount(account) {
    if (!account || account.type !== 'LIABILITY') return false;
    const ch = liabilityChannel(account);
    return ch === 'credit' || ch === 'paylater' || Boolean(account.creditCycle) || Boolean(account.creditProfile);
  }

  function partitionAccounts() {
    const all = currentAccounts();
    const primary = [];
    const otherLiabilities = [];
    const today = todayParts();
    for (const acc of all) {
      if (acc.type !== 'LIABILITY') continue;
      const item = {
        ...acc,
        channel: liabilityChannel(acc),
        tone: iconToneFor(acc.kind),
        metrics: acc.creditCycle ? computeCycleMetrics(acc.creditCycle, today) : null,
        profile: normalizeCreditProfile(acc.creditProfile, acc.amountCents, acc.creditCycle?.statementDay, today),
        installmentSummary: normalizeInstallmentSummary(acc.installmentSummary),
      };
      if (isPrimaryCreditAccount(acc)) primary.push(item);
      else otherLiabilities.push(item);
    }
    primary.sort((a, b) => {
      if (Boolean(a.metrics) !== Boolean(b.metrics)) return a.metrics ? -1 : 1;
      if (a.metrics && b.metrics && a.metrics.daysUntilDue !== b.metrics.daysUntilDue) {
        return a.metrics.daysUntilDue - b.metrics.daysUntilDue;
      }
      return b.profile.effectiveDueCents - a.profile.effectiveDueCents
        || Math.abs(b.amountCents || 0) - Math.abs(a.amountCents || 0)
        || a.id - b.id;
    });
    otherLiabilities.sort((a, b) => Math.abs(b.amountCents || 0) - Math.abs(a.amountCents || 0) || a.id - b.id);
    return { primary, otherLiabilities };
  }

  function urgentDueSummary() {
    const { primary } = partitionAccounts();
    const items = primary.filter(c => {
      if (!c.metrics || c.profile.effectiveDueCents <= 0) return false;
      const windowDays = Math.max(3, c.metrics.remindDaysBefore || 3);
      return c.metrics.daysUntilDue <= windowDays;
    });
    const totalDueCents = items.reduce((s, c) => s + c.profile.effectiveDueCents, 0);
    return { items, count: items.length, totalDueCents, first: items[0] || null };
  }

  function renderAccountIcon(kind) {
    const sym = typeof accountSymbol === 'function'
      ? accountSymbol(kind)
      : '<i class="fa-solid fa-credit-card" aria-hidden="true"></i>';
    const tone = iconToneFor(kind);
    return `<span class="circle account-symbol assets-row-icon" data-kind="${esc(kind)}" data-cc-tone="${tone}" aria-hidden="true">${sym}</span>`;
  }

  function platformChoicesFor(channel) {
    if (typeof accountPlatformOptions === 'function') {
      return accountPlatformOptions(channel, 'LIABILITY');
    }
    return [{ kind: channel === 'paylater' ? 'dbt_huabei' : 'credit', label: channel === 'paylater' ? '蚂蚁花呗' : '信用卡', sub: '' }];
  }

  function defaultTitleFor(kind) {
    if (typeof defaultAccountTitle === 'function') {
      return defaultAccountTitle(kind, 'LIABILITY');
    }
    return '信用卡';
  }

  function activeBookCode() {
    return currentLedgerView()?.summary?.plans?.book || '';
  }

  function syncBodyModeClass(active) {
    document.body?.classList.toggle('view-credit-cycles', Boolean(active));
  }

  function afterMutation() {
    if (typeof refresh === 'function') refresh(true);
    if (typeof drawAssets === 'function' && currentPageId() === 'assets') drawAssets();
    window.PersonalFinanceSuite?.syncAll?.();
    window.ThemeTwoHome?.refresh?.();
  }

  /* ---------- Header & Navigation ---------- */
  function syncHeader() {
    const titleEl = el('credit-cycles-title');
    const actBtn = el('credit-cycles-action');
    if (!titleEl || !actBtn) return;
    if (ui.view === 'editor') {
      titleEl.textContent = ui.editingId ? '账期设置' : '添加卡片';
      actBtn.innerHTML = '<span>保存</span>';
      actBtn.dataset.mode = 'save';
      actBtn.setAttribute('aria-label', '保存卡片与账期');
    } else {
      titleEl.textContent = '信用卡账期';
      actBtn.innerHTML = `${plusGlyph()}<span>添卡</span>`;
      actBtn.dataset.mode = 'add';
      actBtn.setAttribute('aria-label', '添加信用卡');
    }
  }

  function bindChrome() {
    const backBtn = el('credit-cycles-back');
    const actBtn = el('credit-cycles-action');
    if (backBtn && !backBtn._ccBound) {
      backBtn._ccBound = true;
      backBtn.onclick = () => back();
    }
    if (actBtn && !actBtn._ccBound) {
      actBtn._ccBound = true;
      actBtn.onclick = () => {
        if (ui.view === 'editor') {
          el('cc-editor-form')?.requestSubmit();
        } else {
          openEditor(null);
        }
      };
    }
  }

  function open(opts = {}) {
    if (!el('credit-cycles')) return false;
    bindChrome();
    if (currentSnapshotError() || !currentLedgerView()) {
      if (typeof refresh === 'function') refresh(true);
    }
    const prevPage = currentPageId();
    if (prevPage && prevPage !== 'credit-cycles') {
      ui.returnPage = opts.returnPage || prevPage;
    }
    ui.returnAccountId = Number(opts.focusAccountId || 0);
    ui.view = 'list';
    ui.filter = opts.filter || 'all';
    ui.editingId = 0;
    ui.editingUid = '';
    ui.draft = null;
    ui.highlightUid = opts.focusUid || '';

    if (typeof go === 'function' && prevPage !== 'credit-cycles') {
      go('credit-cycles', null, false);
    }
    syncBodyModeClass(true);
    render();
    const screen = el('credit-cycles');
    if (screen) screen.scrollTop = 0;
    if (ui.highlightUid) {
      const cardEl = screen?.querySelector(`[data-cc-uid="${CSS.escape(ui.highlightUid)}"]`);
      if (cardEl) {
        cardEl.classList.add('is-highlighted');
        cardEl.scrollIntoView({ block: 'center' });
        setTimeout(() => cardEl.classList.remove('is-highlighted'), 2000);
      }
      if (opts.openRepay) {
        const target = partitionAccounts().primary.find(c => c.uid === ui.highlightUid);
        if (target) setTimeout(() => openDebtUpdateSheet(target), 60);
      }
    } else {
      el('credit-cycles-title')?.focus({ preventScroll: true });
    }
    if (typeof remember === 'function') remember();
    return true;
  }

  function openEditor(account = null, preset = null) {
    dismissToast();
    ui.view = 'editor';
    ui.historyExpanded = false;
    if (account) {
      const ch = liabilityChannel(account);
      const parsedNote = window.LedgerAccountFx?.parseFxNote
        ? window.LedgerAccountFx.parseFxNote(account.description || '')
        : { userNote: String(account.description || '').trim(), fx: null };
      const fxSuffix = parsedNote.fx
        ? `${parsedNote.fx.qty} ${parsedNote.fx.code} @ ${parsedNote.fx.rate}`
        : '';
      const cyc = account.creditCycle;
      const prof = normalizeCreditProfile(account.creditProfile, account.amountCents, cyc?.statementDay);
      ui.editingId = account.id;
      ui.editingUid = account.uid;
      ui.editingBook = activeBookCode();
      ui.draft = {
        channel: ['credit', 'paylater', 'loan', 'mortgage', 'payable'].includes(ch) ? ch : 'credit',
        kind: account.type === 'LIABILITY' && account.kind === 'alipay' ? 'dbt_huabei' : account.kind,
        name: account.name || '',
        amount: typeof money === 'function' ? money(Math.abs(account.amountCents || 0)) : ((Math.abs(account.amountCents || 0)) / 100).toFixed(2),
        statementDue: prof.hasStatementSplit ? (prof.statementDueCents / 100).toFixed(2) : '',
        creditLimit: prof.creditLimitCents > 0 ? (prof.creditLimitCents / 100).toFixed(0) : '',
        note: parsedNote.userNote || '',
        fxSuffix,
        cycleEnabled: true,
        hadCycle: Boolean(cyc),
        statementDay: cyc?.statementDay || 5,
        dueMode: cyc?.dueMode === 'DAYS_AFTER' ? 'DAYS_AFTER' : 'FIXED_DAY',
        dueDay: cyc?.dueDay || 25,
        remindDaysBefore: cyc?.remindDaysBefore != null ? Number(cyc.remindDaysBefore) : 3,
        annualFeeMode: prof.annualFeeMode || 'NONE',
        annualFeeTarget: prof.annualFeeTarget || 6,
        annualFeeProgress: prof.annualFeeProgress || 0,
        annualFeeMonth: prof.annualFeeMonth || 0,
        annualFeeNote: prof.annualFeeNote || '',
      };
    } else {
      const ch = preset?.channel || 'credit';
      const choices = platformChoicesFor(ch);
      const defaultKind = preset?.kind && choices.some(c => c.kind === preset.kind)
        ? preset.kind
        : (choices.find(c => c.kind === 'bank_cmb')?.kind || choices[0]?.kind || 'credit');
      ui.editingId = 0;
      ui.editingUid = '';
      ui.editingBook = activeBookCode();
      ui.draft = {
        channel: ch,
        kind: defaultKind,
        name: '',
        amount: '0.00',
        statementDue: '',
        creditLimit: '',
        note: '',
        fxSuffix: '',
        cycleEnabled: true,
        hadCycle: false,
        statementDay: preset?.stmt || 5,
        dueMode: preset?.dueMode || 'FIXED_DAY',
        dueDay: preset?.dueDay || 25,
        remindDaysBefore: 3,
        annualFeeMode: 'NONE',
        annualFeeTarget: 6,
        annualFeeProgress: 0,
        annualFeeMonth: 0,
        annualFeeNote: '',
      };
    }
    render();
    const screen = el('credit-cycles');
    if (screen) screen.scrollTop = 0;
    el('credit-cycles-title')?.focus({ preventScroll: true });
    if (typeof remember === 'function') remember();
  }

  function back() {
    if (window.ThemeTwoFieldPicker?.back?.()) return true;
    if (el('sheet')?.open) { window.closeSheet?.(); return true; }
    if (ui.view === 'editor') {
      ui.view = 'list';
      ui.editingId = 0;
      ui.editingUid = '';
      ui.draft = null;
      render();
      const screen = el('credit-cycles');
      if (screen) screen.scrollTop = 0;
      el('credit-cycles-title')?.focus({ preventScroll: true });
      if (typeof remember === 'function') remember();
      return true;
    }
    syncBodyModeClass(false);
    const dest = ui.returnPage && ui.returnPage !== 'credit-cycles' ? ui.returnPage : 'home';
    const retAccId = ui.returnAccountId;
    ui.returnAccountId = 0;
    if (typeof go === 'function') go(dest, null, false);
    if (dest === 'assets') {
      if (typeof drawAssets === 'function') drawAssets();
      const rowBtn = retAccId ? document.querySelector(`#accounts [data-account="${retAccId}"]`) : null;
      (rowBtn || document.getElementById('add-account'))?.focus({ preventScroll: true });
    } else if (dest === 'home') {
      document.querySelector('[data-service="credit"]')?.focus({ preventScroll: true });
    }
    return true;
  }

  function assetsRowMetaHtml(account, assetsHidden = false) {
    if (!account || account.type !== 'LIABILITY') return '';
    if (!isPrimaryCreditAccount(account)) return '';
    const today = todayParts();
    const m = account.creditCycle ? computeCycleMetrics(account.creditCycle, today) : null;
    const p = normalizeCreditProfile(account.creditProfile, account.amountCents, account.creditCycle?.statementDay, today);
    const totalDebt = Math.abs(Number(account.amountCents || 0));
    const parts = [];
    if (m) {
      if (totalDebt === 0) {
        parts.push(`<span class="is-settled">本期无欠款</span>`);
        parts.push(`<span>享 ${m.freeDaysToday}天免息</span>`);
      } else if (p.hasStatementSplit && p.effectiveDueCents === 0 && p.unbilledCents > 0) {
        parts.push(`<span class="is-settled">本期已清</span>`);
        if (!assetsHidden) parts.push(`<span>未出账 ${fmtCompactYuan(p.unbilledCents)}</span>`);
      } else {
        const urgentCls = m.urgent && p.effectiveDueCents > 0 ? ' class="is-due"' : '';
        parts.push(`<span${urgentCls}>${esc(m.statusLabel)}</span>`);
        if (!assetsHidden && p.hasStatementSplit && p.unbilledCents > 0) {
          parts.push(`<span>本期应还 <strong>${fmtYuan(p.effectiveDueCents)}</strong></span>`);
        } else {
          parts.push(`<span>享 ${m.freeDaysToday}天免息</span>`);
        }
      }
    } else {
      parts.push(`<span class="is-muted-hint">点此设置账单日与还款提醒 ›</span>`);
    }
    if (!assetsHidden && p.creditLimitCents > 0) {
      parts.push(`<span>可用 ${fmtCompactYuan(p.availableLimitCents)}</span>`);
    }
    return parts.length ? `<span class="assets-earmark-row is-credit-meta">${parts.join('')}</span>` : '';
  }

  function state() {
    return {
      filter: ui.filter,
      returnPage: ui.returnPage,
      otherExpanded: ui.otherExpanded,
    };
  }

  function restore(saved) {
    if (!el('credit-cycles')) return;
    bindChrome();
    ui.view = 'list';
    ui.filter = ['all', 'due', 'golden', 'unset'].includes(saved?.filter) ? saved.filter : 'all';
    ui.returnPage = saved?.returnPage && saved.returnPage !== 'credit-cycles' ? saved.returnPage : 'home';
    ui.otherExpanded = Boolean(saved?.otherExpanded);
    if (typeof go === 'function') go('credit-cycles', null, false);
    syncBodyModeClass(true);
    render();
  }

  /* ---------- Atomic Repayment + Debit Deduction + Statement Split Sheet ---------- */
  function openDebtUpdateSheet(card) {
    const b = bridge();
    const book = activeBookCode();
    if (!b || !book) {
      toast('请在 Android 应用中更新账户待还金额');
      return;
    }
    dismissToast();
    let currentCents = Math.abs(Number(card.amountCents || 0));
    const prof = card.profile || normalizeCreditProfile(card.creditProfile, currentCents);
    let currentStmtDueCents = prof.hasStatementSplit ? prof.effectiveDueCents : null;
    let sheetMode = currentCents > 0 ? 'repay' : 'set';

    const { orderedAssets } = assetLiquidityOverview();
    const assetByUid = new Map(orderedAssets.map(a => [a.uid, a]));

    const initialRepayCents = currentStmtDueCents != null && currentStmtDueCents > 0 && currentStmtDueCents < currentCents
      ? currentStmtDueCents
      : currentCents;

    const dueHint = card.metrics
      ? `${card.metrics.statusLabel} · 下次还款 ${card.metrics.nextDueLabel}`
      : '建议同时设置账单日与还款日';

    const assetOptionsHtml = [
      `<option value="__none__">仅减待还（不扣储蓄卡）</option>`,
      ...orderedAssets.map(a => `<option value="${esc(a.uid)}" data-kind="${esc(a.kind)}" data-sub="可用 ${fmtYuan(a.disposableCents != null ? Math.max(0, a.disposableCents) : a.amountCents)}">${esc(a.name)}</option>`),
    ].join('');

    window.showSheet(card.name, `<div class="cc-repay-sheet">
      <div class="cc-repay-card-summary">
        ${renderAccountIcon(card.kind)}
        <div class="cc-repay-summary-copy">
          <span>${currentStmtDueCents != null && currentStmtDueCents < currentCents ? `本期应还 ${fmtYuan(currentStmtDueCents)} · 总待还` : '当前待还'}</span>
          <strong id="cc-repay-current">${fmtYuan(currentCents)}</strong>
          <small>${esc(dueHint)}</small>
        </div>
      </div>

      <div class="cc-repay-tabs" role="tablist" aria-label="更新方式">
        <button type="button" role="tab" data-repay-tab="repay" aria-selected="${sheetMode === 'repay'}"${currentCents === 0 ? ' disabled' : ''}>登记还款</button>
        <button type="button" role="tab" data-repay-tab="set" aria-selected="${sheetMode === 'set'}">改总额 / 拆账期</button>
      </div>

      <form id="cc-repay-form" class="cc-repay-form" novalidate>
        <label class="cc-sheet-amount-row">
          <span id="cc-repay-input-label">${sheetMode === 'repay' ? '本次还款' : '当前总待还'}</span>
          <div class="cc-sheet-amount-input">
            <b>¥</b>
            <input type="text" inputmode="decimal" id="cc-repay-amount" value="${(sheetMode === 'repay' ? initialRepayCents / 100 : currentCents / 100).toFixed(2)}" placeholder="0.00" autocomplete="off" required>
          </div>
        </label>

        <label class="cc-sheet-amount-row is-sub-row" id="cc-stmt-split-row"${sheetMode === 'repay' ? ' hidden' : ''}>
          <span>其中本期已出</span>
          <div class="cc-sheet-amount-input">
            <b>¥</b>
            <input type="text" inputmode="decimal" id="cc-repay-stmt-due" value="${currentStmtDueCents != null ? (currentStmtDueCents / 100).toFixed(2) : ''}" placeholder="不填默认全额计本期" autocomplete="off">
          </div>
        </label>

        <div class="cc-repay-presets" id="cc-repay-presets"></div>

        ${orderedAssets.length ? `
          <label class="cc-sheet-select-row" id="cc-repay-source-row"${sheetMode !== 'repay' ? ' hidden' : ''}>
            <span>付款账户</span>
            <select id="cc-repay-source">${assetOptionsHtml}</select>
          </label>` : ''}

        <div class="cc-repay-preview" id="cc-repay-preview"></div>
        <p class="cc-form-error" id="cc-repay-error" role="alert" hidden></p>

        <div class="sheet-actions">
          <button type="button" id="cc-repay-cancel">取消</button>
          <button type="submit" class="primary" id="cc-repay-submit">确认保存</button>
        </div>
      </form>
    </div>`, 'cc-repay-sheet');

    const host = el('sheet-content');
    window.ThemeTwoFieldPicker?.scan?.(host);

    const amountInput = el('cc-repay-amount');
    const stmtDueInput = el('cc-repay-stmt-due');
    const stmtSplitRow = el('cc-stmt-split-row');
    const sourceRow = el('cc-repay-source-row');
    const sourceSelect = el('cc-repay-source');
    const labelEl = el('cc-repay-input-label');
    const presetsEl = el('cc-repay-presets');
    const previewEl = el('cc-repay-preview');
    const errEl = el('cc-repay-error');

    function parseDecimalCents(rawStr, allowEmpty = false) {
      const clean = String(rawStr ?? '').trim().replaceAll(',', '');
      if (!clean) return allowEmpty ? { empty: true, cents: null, amount: '' } : { error: '请输入有效金额' };
      const parsed = window.LedgerAccountFx?.parseAccountAmount
        ? window.LedgerAccountFx.parseAccountAmount(clean)
        : null;
      if (parsed && !parsed.error) return parsed;
      if (!/^\d+(?:\.\d{1,2})?$/.test(clean)) return { error: '请输入有效非负金额，最多两位小数' };
      const cents = Math.round(Number(clean) * 100);
      return { cents, amount: (cents / 100).toFixed(2) };
    }

    function computeState() {
      const mainParsed = parseDecimalCents(amountInput.value, false);
      if (mainParsed.error) return { error: mainParsed.error };

      if (sheetMode === 'repay') {
        if (mainParsed.cents <= 0) return { error: '请输入大于 0 的还款金额' };
        const repayCents = Math.min(currentCents, mainParsed.cents);
        const nextCents = Math.max(0, currentCents - mainParsed.cents);
        const srcUid = sourceSelect?.value && sourceSelect.value !== '__none__' ? sourceSelect.value : '';
        const srcAcc = srcUid ? assetByUid.get(srcUid) : null;
        if (srcAcc && mainParsed.cents > Number(srcAcc.amountCents || 0)) {
          return {
            error: `「${srcAcc.name}」余额不足（当前 ${fmtYuan(srcAcc.amountCents)}）`,
            insufficientSource: srcAcc,
            nextCents,
            repayCents,
          };
        }
        const nextStmtDue = currentStmtDueCents != null
          ? Math.max(0, Math.min(nextCents, currentStmtDueCents - mainParsed.cents))
          : null;
        return {
          cents: nextCents,
          amount: (nextCents / 100).toFixed(2),
          repayCents,
          srcAcc,
          nextAssetCents: srcAcc ? Math.max(0, Number(srcAcc.amountCents || 0) - repayCents) : null,
          nextStmtDue,
        };
      }

      const stmtParsed = parseDecimalCents(stmtDueInput?.value || '', true);
      if (stmtParsed.error) return { error: `本期已出金额：${stmtParsed.error}` };
      const cappedStmt = stmtParsed.empty ? null : Math.min(mainParsed.cents, stmtParsed.cents);
      return {
        cents: mainParsed.cents,
        amount: mainParsed.amount,
        explicitStmtCents: cappedStmt,
        clearStmtSplit: stmtParsed.empty && currentStmtDueCents != null,
      };
    }

    function syncSheetUi() {
      syncAmtWidth(amountInput);
      syncAmtWidth(stmtDueInput, 4.2);
      host.querySelectorAll('[data-repay-tab]').forEach(btn => {
        btn.setAttribute('aria-selected', String(btn.dataset.repayTab === sheetMode));
      });
      labelEl.textContent = sheetMode === 'repay' ? '本次还款' : '当前总待还';
      if (stmtSplitRow) stmtSplitRow.hidden = sheetMode === 'repay';
      if (sourceRow) sourceRow.hidden = sheetMode !== 'repay';

      const parsedNow = parseDecimalCents(amountInput.value, false);
      const activeInputCents = parsedNow.error ? -1 : parsedNow.cents;

      if (sheetMode === 'repay' && currentCents > 0) {
        const halfCents = Math.round(currentCents / 2);
        const chips = [];
        if (currentStmtDueCents != null && currentStmtDueCents > 0 && currentStmtDueCents < currentCents) {
          chips.push(`<button type="button" class="cc-mini-chip${activeInputCents === currentStmtDueCents ? ' is-active' : ''}" data-fill-amt="${(currentStmtDueCents / 100).toFixed(2)}">还清本期 ${fmtCompactYuan(currentStmtDueCents)}</button>`);
        }
        chips.push(`<button type="button" class="cc-mini-chip${activeInputCents === currentCents ? ' is-active' : ''}" data-fill-amt="${(currentCents / 100).toFixed(2)}">全部结清</button>`);
        if (halfCents > 0 && halfCents !== currentCents && halfCents !== currentStmtDueCents) {
          chips.push(`<button type="button" class="cc-mini-chip${activeInputCents === halfCents ? ' is-active' : ''}" data-fill-amt="${(halfCents / 100).toFixed(2)}">还一半</button>`);
        }
        presetsEl.innerHTML = chips.join('');
      } else {
        const chips = [];
        if (currentCents > 0) {
          chips.push(`<button type="button" class="cc-mini-chip${activeInputCents === 0 ? ' is-active' : ''}" data-fill-amt="0.00">归零（已还清）</button>`);
        }
        if (stmtDueInput && stmtDueInput.value.trim() !== '') {
          chips.push(`<button type="button" class="cc-mini-chip" data-clear-split="1">取消未出账拆分</button>`);
        }
        presetsEl.innerHTML = chips.join('');
      }

      const calc = computeState();
      if (calc.insufficientSource) {
        previewEl.innerHTML = `<div class="cc-preview-line"><span>付款账户校验</span><strong class="is-danger">${esc(calc.error)}</strong></div>`;
      } else if (calc.error) {
        previewEl.innerHTML = `<div class="cc-preview-line"><span>请输入有效金额</span><b>—</b></div>`;
      } else if (sheetMode === 'repay') {
        const remainLabel = calc.cents === 0
          ? '¥0.00 · 全部结清'
          : (calc.nextStmtDue === 0 ? `${fmtYuan(calc.cents)}（本期已清）` : fmtYuan(calc.cents));
        const line1 = `<div class="cc-preview-line"><span>还款后剩余待还</span><strong class="${calc.cents === 0 || calc.nextStmtDue === 0 ? 'is-mint' : 'is-peach'}">${remainLabel}</strong></div>`;
        const line2 = calc.srcAcc
          ? `<div class="cc-preview-line"><span>扣款后「${esc(calc.srcAcc.name)}」余</span><strong>${fmtYuan(calc.nextAssetCents)}</strong></div>`
          : '';
        previewEl.innerHTML = line1 + line2;
      } else {
        if (calc.explicitStmtCents != null && calc.explicitStmtCents < calc.cents) {
          const unbilled = calc.cents - calc.explicitStmtCents;
          previewEl.innerHTML = `<div class="cc-preview-line"><span>拆分预览</span><strong>本期 ${fmtYuan(calc.explicitStmtCents)} · 未出账 ${fmtYuan(unbilled)}</strong></div>`;
        } else {
          const delta = calc.cents - currentCents;
          const deltaTxt = delta === 0 ? '无变化' : `${delta > 0 ? '+' : '-'}${fmtYuan(Math.abs(delta))}`;
          previewEl.innerHTML = `<div class="cc-preview-line"><span>待还差额</span><strong>${deltaTxt}</strong></div>`;
        }
      }
    }

    host.querySelectorAll('[data-repay-tab]').forEach(btn => {
      btn.onclick = () => {
        if (btn.disabled || btn.dataset.repayTab === sheetMode) return;
        sheetMode = btn.dataset.repayTab;
        amountInput.value = (sheetMode === 'repay' ? initialRepayCents / 100 : currentCents / 100).toFixed(2);
        errEl.hidden = true;
        syncSheetUi();
      };
    });

    presetsEl.onclick = e => {
      const clr = e.target.closest('[data-clear-split]');
      if (clr && stmtDueInput) {
        stmtDueInput.value = '';
        errEl.hidden = true;
        syncSheetUi();
        return;
      }
      const chip = e.target.closest('[data-fill-amt]');
      if (!chip) return;
      amountInput.value = chip.dataset.fillAmt;
      if (sheetMode === 'set' && chip.dataset.fillAmt === '0.00' && stmtDueInput) {
        stmtDueInput.value = '';
      }
      errEl.hidden = true;
      syncSheetUi();
    };

    amountInput.oninput = () => { errEl.hidden = true; syncSheetUi(); };
    if (stmtDueInput) stmtDueInput.oninput = () => { errEl.hidden = true; syncSheetUi(); };
    if (sourceSelect) sourceSelect.onchange = () => { errEl.hidden = true; syncSheetUi(); };

    el('cc-repay-cancel').onclick = () => window.closeSheet();
    el('cc-repay-form').onsubmit = e => {
      e.preventDefault();
      const calc = computeState();
      if (calc.error) {
        errEl.textContent = calc.error;
        errEl.hidden = false;
        amountInput.focus();
        return;
      }

      let res;
      if (typeof b.repayCreditAccount === 'function') {
        const payload = {
          id: card.id,
          uid: card.uid,
          book,
          expectedCents: card.amountCents,
          amount: calc.amount,
        };
        if (sheetMode === 'repay' && calc.srcAcc) {
          payload.sourceAssetId = calc.srcAcc.id;
          payload.sourceAssetUid = calc.srcAcc.uid;
          payload.expectedAssetCents = calc.srcAcc.amountCents;
        }
        if (sheetMode === 'set') {
          if (calc.explicitStmtCents != null) {
            payload.statementDue = (calc.explicitStmtCents / 100).toFixed(2);
          } else if (calc.clearStmtSplit) {
            payload.clearStatementSplit = true;
          }
        }
        res = JSON.parse(b.repayCreditAccount(JSON.stringify(payload)));
      } else {
        res = JSON.parse(b.updateAccountBalance(JSON.stringify({
          id: card.id,
          uid: card.uid,
          book,
          expectedCents: card.amountCents,
          amount: calc.amount,
        })));
      }

      if (!res.ok) {
        if ('currentCents' in res && (!res.conflictAccountId || Number(res.conflictAccountId) === card.id)) {
          currentCents = Math.abs(Number(res.currentCents || 0));
          card.amountCents = res.currentCents;
          el('cc-repay-current').textContent = fmtYuan(currentCents);
          syncSheetUi();
        }
        errEl.textContent = res.error || '更新失败，请重试';
        errEl.hidden = false;
        return;
      }
      window.closeSheet(false);
      afterMutation();
      render();
      if (sheetMode === 'repay' && calc.srcAcc) {
        toast(`已从「${calc.srcAcc.name}」还款 ${fmtYuan(calc.repayCents)}`);
      } else if (calc.cents === 0 && currentCents > 0) {
        toast(`${card.name} 已标记还清`);
      } else {
        toast('待还金额已更新');
      }
    };

    syncSheetUi();
  }

  /* ---------- Delete Card Confirmation ---------- */
  function confirmDeleteCard(account) {
    dismissToast();
    window.showSheet('删除这张卡片？', `<div class="cc-confirm-sheet">
      <p class="sheet-copy">确认删除「<strong>${esc(account.name)}</strong>」及其账单日、还款日提醒设置吗？历史已记账单不会被删除。</p>
      <div class="sheet-actions">
        <button type="button" id="cc-del-cancel">取消</button>
        <button type="button" class="danger" id="cc-del-ok">确认删除</button>
      </div>
    </div>`, 'cc-delete-confirm');
    el('cc-del-cancel').onclick = () => window.closeSheet();
    el('cc-del-ok').onclick = () => {
      const b = bridge();
      if (!b) { toast('请在 Android 应用中操作'); return; }
      const res = JSON.parse(b.deleteAccount(account.id));
      if (!res.ok) { toast(res.error || '删除失败'); return; }
      window.closeSheet(false);
      ui.view = 'list';
      ui.editingId = 0;
      ui.editingUid = '';
      ui.draft = null;
      afterMutation();
      render();
      toast('卡片账户已删除');
    };
  }

  /* ---------- Visual Monthly 1..31 Day Billing Axis + Liquidity Coverage ---------- */
  function renderMonthlyCycleAxis(configured, bestSwipeCard, avoidSwipeCard, liquidityHtml) {
    if (!configured.length && !liquidityHtml) return '';
    const today = todayParts();
    const totalDays = daysInMonth(today.year, today.month);
    const pct = day => Math.min(97, Math.max(3, Math.round(((day - 1) / Math.max(1, totalDays - 1)) * 100)));
    const todayPct = pct(today.day);

    let railSection = '';
    if (configured.length) {
      const stmtSet = new Set(configured.map(c => c.metrics.statementDay));
      const dueSet = new Set(
        configured
          .filter(c => c.metrics.nextDueInCurrentMonth || c.metrics.dueMode === 'FIXED_DAY')
          .map(c => c.metrics.nextDueInCurrentMonth ? c.metrics.nextDueDayNum : c.metrics.dueDay)
      );
      const allDays = [...new Set([...stmtSet, ...dueSet])].sort((a, b) => a - b);

      const dotsHtml = [
        ...allDays.map(d => {
          const both = stmtSet.has(d) && dueSet.has(d);
          const cls = both ? 'is-both' : stmtSet.has(d) ? 'is-stmt' : 'is-due';
          const shift = d === today.day ? ' style="inset-inline-start:calc(' + pct(d) + '% + 6px)"' : ` style="inset-inline-start:${pct(d)}%"`;
          return `<i class="cc-axis-dot ${cls}"${shift} title="${d}日${both ? '出账/还款' : stmtSet.has(d) ? '出账' : '还款'}"></i>`;
        }),
        `<span class="cc-axis-today" style="inset-inline-start:${todayPct}%"><em>${today.day}日</em></span>`,
      ].join('');

      railSection = `
        <div class="cc-axis-legend">
          <span>${today.month}月账期轴</span>
          <span class="cc-axis-keys">
            <b><i class="is-stmt"></i>出账日</b>
            <b><i class="is-due"></i>还款日</b>
            <b><i class="is-now"></i>今日</b>
          </span>
        </div>
        <div class="cc-axis-rail-wrap">
          <div class="cc-axis-rail">${dotsHtml}</div>
          <div class="cc-axis-ticks"><span>1日</span><span>10日</span><span>20日</span><span>${totalDays}日</span></div>
        </div>`;
    }

    const bestHint = bestSwipeCard
      ? `<div class="cc-axis-advice">
          <span class="cc-advice-spark">免息优选</span>
          <span class="cc-advice-text">今日刷 <b>${esc(bestSwipeCard.name)}</b> 享 <em>${bestSwipeCard.metrics.freeDaysToday}天</em> 免息${avoidSwipeCard ? ` · ${esc(avoidSwipeCard.name)}${avoidSwipeCard.metrics.isStatementToday ? '今日出账宜缓刷' : `${avoidSwipeCard.metrics.daysUntilStatement}天后出账`}` : ''}</span>
        </div>`
      : '';

    return `<div class="cc-axis-block" aria-label="${today.month}月账期时间轴">
      ${railSection}
      ${liquidityHtml}
      ${bestHint}
    </div>`;
  }

  /* ---------- Tactile Pastel Credit Card Face ---------- */
  function renderWalletCard(card) {
    const m = card.metrics;
    const p = card.profile;
    const inst = card.installmentSummary;
    const debtCents = Math.abs(Number(card.amountCents || 0));
    const hasDebt = debtCents > 0;
    const hasEffectiveDue = p.effectiveDueCents > 0;
    const tone = card.tone || 'peach';

    let badgeTone = 'neutral';
    let badgeText = '待设账期';
    if (m) {
      if (p.hasStatementSplit && !hasEffectiveDue && p.unbilledCents > 0) {
        badgeTone = 'mint';
        badgeText = '本期已清';
      } else if (m.urgent && hasEffectiveDue) {
        badgeTone = 'peach';
        badgeText = m.statusLabel;
      } else if (m.soon && hasEffectiveDue) {
        badgeTone = 'butter';
        badgeText = m.statusLabel;
      } else if (m.isGoldenWindow) {
        badgeTone = 'mint';
        badgeText = `免息 ${m.freeDaysToday}天`;
      } else {
        badgeTone = 'sky';
        badgeText = m.statusLabel;
      }
    }

    const trackTone = m
      ? ((m.urgent || m.soon) && hasEffectiveDue ? 'is-peach' : m.isGoldenWindow ? 'is-mint' : 'is-sky')
      : 'is-sky';

    const dueSubText = m
      ? ((p.hasStatementSplit && !hasEffectiveDue) ? '本期已结清' : m.dueCountdownShort)
      : '';
    const dueSubCls = m
      ? ((p.hasStatementSplit && !hasEffectiveDue) ? 'is-mint-ok' : (m.urgent && hasEffectiveDue ? 'is-urgent' : ''))
      : '';

    const cycleTrackHtml = m
      ? `<div class="cc-face-timeline">
          <div class="cc-face-node">
            <small>账单日</small>
            <strong>每月${m.statementDay}日</strong>
            <span>${esc(m.statementShortText)}</span>
          </div>
          <div class="cc-face-connector ${trackTone}" aria-hidden="true">
            <span class="cc-face-line">
              <i class="cc-line-fill" style="width:${m.cycleProgress}%"></i>
              <b class="cc-line-cursor" style="inset-inline-start:${m.cycleProgress}%"></b>
            </span>
            <em class="cc-face-free${m.isGoldenWindow ? ' is-mint' : ''}">刷享 ${m.freeDaysToday}天免息</em>
          </div>
          <div class="cc-face-node is-end">
            <small>最后还款日</small>
            <strong class="${m.urgent && hasEffectiveDue ? 'is-urgent' : ''}">${esc(m.nextDueLabel)}</strong>
            <span class="${dueSubCls}">${esc(dueSubText)}</span>
          </div>
        </div>`
      : `<div class="cc-face-timeline is-unset-track">
          <div class="cc-face-node"><small>账单日</small><strong class="is-faint">待设置</strong></div>
          <div class="cc-face-connector is-dashed" aria-hidden="true">
            <span class="cc-face-dashed"></span>
            <em class="cc-face-free">点此开启提醒与免息测算</em>
          </div>
          <div class="cc-face-node is-end"><small>最后还款日</small><strong class="is-faint">待设置</strong></div>
        </div>`;

    let amountHtml;
    if (p.hasStatementSplit && p.unbilledCents > 0) {
      if (hasEffectiveDue) {
        amountHtml = `<small>本期应还</small><strong class="is-debt">${fmtYuan(p.effectiveDueCents)}</strong><em class="cc-sub-amt">未出账 ${fmtCompactYuan(p.unbilledCents)}</em>`;
      } else {
        amountHtml = `<small>本期已清</small><strong class="is-mint-clear">¥0.00</strong><em class="cc-sub-amt">未出账 ${fmtCompactYuan(p.unbilledCents)}</em>`;
      }
    } else {
      amountHtml = `<small>${hasDebt ? '当前待还' : '本期无欠款'}</small><strong class="${hasDebt ? 'is-debt' : 'is-clear'}">${fmtYuan(debtCents)}</strong>`;
    }

    const perkPills = [];
    if (inst) {
      perkPills.push(`<button type="button" class="cc-perk-pill is-sky" data-cc-inst="${esc(card.uid)}">分期${inst.activeCount}笔 · 本期${fmtCompactYuan(inst.monthPaymentCents)}${chevronGlyph()}</button>`);
    }
    if (p.annualFeeMode === 'SWIPE_COUNT' && p.annualFeeTarget > 0) {
      if (p.annualFeeMet) {
        perkPills.push(`<span class="cc-perk-pill is-mint">已刷${p.annualFeeProgress}/${p.annualFeeTarget}笔 · 免年费 ✓</span>`);
      } else {
        perkPills.push(`<span class="cc-perk-pill is-butter"><span>免年费 ${p.annualFeeProgress}/${p.annualFeeTarget}笔</span><button type="button" class="cc-swipe-plus" data-cc-swipe="${esc(card.uid)}" aria-label="${esc(card.name)} 记刷卡一次">+1</button></span>`);
      }
    } else if (p.annualFeeMode === 'POINTS_OR_DATE' && (p.annualFeeMonth > 0 || p.annualFeeNote)) {
      perkPills.push(`<span class="cc-perk-pill is-neutral">${p.annualFeeMonth ? `${p.annualFeeMonth}月年费` : '年费备忘'}${p.annualFeeNote ? ` · ${esc(p.annualFeeNote)}` : ''}</span>`);
    }
    const perksRowHtml = perkPills.length ? `<div class="cc-card-perks">${perkPills.join('')}</div>` : '';

    let footLeftHtml;
    if (p.creditLimitCents > 0) {
      const highUtil = (p.utilizationPercent || 0) >= 80;
      const limitStr = `可用 ${fmtCompactYuan(p.availableLimitCents)} (${p.utilizationPercent}%)`;
      const extraNote = card.description || (m ? m.remindShortText : '');
      footLeftHtml = `<span class="${highUtil ? 'is-high-util' : ''}">${esc(limitStr)}${extraNote ? ` · ${esc(extraNote)}` : ''}</span>`;
    } else {
      const footMeta = [
        m ? m.remindShortText : '未开启账期提醒',
        card.description || (card.channel === 'paylater' ? '互联网信用付' : '信用卡账户'),
      ].filter(Boolean).join(' · ');
      footLeftHtml = `<span>${esc(footMeta)}</span>`;
    }

    return `<article class="cc-wallet-card is-tone-${tone}${m?.urgent && hasEffectiveDue ? ' is-urgent' : ''}" data-cc-uid="${esc(card.uid)}" tabindex="-1">
      ${WATERMARK_SVG}
      <div class="cc-wallet-main" role="button" tabindex="0" data-cc-edit="${card.id}" aria-label="设置 ${esc(card.name)} 账期">
        <div class="cc-wallet-top">
          ${renderAccountIcon(card.kind)}
          <div class="cc-wallet-title">
            <div class="cc-wallet-name-row">
              <h3>${esc(card.name)}</h3>
              <span class="cc-mini-tag is-${badgeTone}">${esc(badgeText)}</span>
            </div>
          </div>
          <div class="cc-wallet-amount">
            ${amountHtml}
          </div>
        </div>
        ${cycleTrackHtml}
      </div>
      ${perksRowHtml}
      <div class="cc-wallet-foot">
        <span class="cc-wallet-meta">${footLeftHtml}</span>
        <div class="cc-wallet-actions">
          <button type="button" class="cc-link-btn" data-cc-edit="${card.id}">${m ? '账期' : '设账期'}${chevronGlyph()}</button>
          <button type="button" class="cc-micro-pill${hasEffectiveDue ? ' is-accent' : ''}" data-cc-repay="${card.id}">${hasDebt ? '记还款' : '记待还'}</button>
        </div>
      </div>
    </article>`;
  }

  /* ---------- Borderless Bank Emblem Matrix ---------- */
  function renderBankDock(headingTitle) {
    return `<section class="cc-dock-panel" aria-label="${esc(headingTitle)}">
      <header class="cc-dock-head">
        <h2>${esc(headingTitle)}</h2>
        <span>点选带入常见账期</span>
      </header>
      <div class="cc-dock-grid">
        ${QUICK_CARD_PRESETS.map((p, idx) => `
          <button type="button" class="cc-dock-item" data-quick-preset="${idx}">
            ${renderAccountIcon(p.kind)}
            <strong>${esc(p.title)}</strong>
            <small>${esc(p.sub)}</small>
          </button>`).join('')}
      </div>
    </section>`;
  }

  /* ---------- Render View 1: Card Wallet & Cycle Board ---------- */
  function renderListView(body) {
    if (currentSnapshotError() || !currentLedgerView()) {
      body.innerHTML = `<section class="cc-stage-card" role="alert">
        <img class="cc-stage-clay" src="${assetsRoot()}credit-cycle-clay.webp" alt="" draggable="false">
        <h2>账户数据读取失败</h2>
        <p>${esc(currentSnapshotError() || '暂时无法加载信用卡与账期信息，请重试。')}</p>
        <button type="button" class="cc-slim-cta" id="cc-retry-btn">重新加载</button>
      </section>`;
      el('cc-retry-btn').onclick = () => {
        if (typeof refresh === 'function') refresh(true);
        render();
      };
      return;
    }

    const { primary, otherLiabilities } = partitionAccounts();
    const configured = primary.filter(c => Boolean(c.metrics));
    const unconfigured = primary.filter(c => !c.metrics);
    const dueSoon = configured.filter(c => c.metrics.daysUntilDue <= 7 && c.profile.effectiveDueCents > 0);
    const goldenCards = configured.filter(c => c.metrics.isGoldenWindow);

    if (!primary.length) {
      body.innerHTML = `
        <section class="cc-showcase" aria-label="信用卡账期总览引导">
          <div class="cc-fanned-deck" aria-hidden="true">
            <div class="cc-demo-card is-back">
              <span>出账自动提醒</span>
              <span>最长 56天免息</span>
            </div>
            <div class="cc-demo-card is-front">
              ${WATERMARK_SVG}
              <div class="cc-demo-top">
                ${CHIP_SVG}
                <span class="cc-demo-pill">免息黄金期</span>
              </div>
              <div class="cc-demo-number">••••  ••••  ••••  8821</div>
              <div class="cc-demo-track">
                <span><b>5日</b><small>账单日</small></span>
                <i></i>
                <span><b>25日</b><small>还款日</small></span>
              </div>
            </div>
          </div>
          <div class="cc-showcase-copy">
            <h2>账单日 · 还款日 · 免息期一屏掌控</h2>
            <p>集中管理银行信用卡与花呗白条，到期自动提醒，联动储蓄卡还款与免息优选。</p>
          </div>
          <button type="button" class="cc-slim-cta" id="cc-empty-add-btn">${plusGlyph()}<span>添加信用卡</span></button>
        </section>

        ${renderBankDock('常见卡片快速建档')}

        ${otherLiabilities.length ? renderOtherLiabilitiesSection(otherLiabilities) : ''}

        <footer class="cc-foot-links">
          <span>联动工具：</span>
          <button type="button" id="cc-open-calendar">收支日历${chevronGlyph()}</button>
          <i aria-hidden="true">·</i>
          <button type="button" id="cc-open-installments">分期摊销${chevronGlyph()}</button>
        </footer>`;

      el('cc-empty-add-btn').onclick = () => openEditor(null);
      bindHeroLinks(null);
      bindQuickPresets(body);
      bindOtherLiabilities(body, otherLiabilities);
      return;
    }

    const totalEffectiveDueCents = primary.reduce((sum, c) => sum + c.profile.effectiveDueCents, 0);
    const totalUnbilledCents = primary.reduce((sum, c) => sum + c.profile.unbilledCents, 0);
    const debtCardCount = primary.filter(c => Math.abs(Number(c.amountCents || 0)) > 0).length;

    const nearestActionCard = configured.find(c => c.profile.effectiveDueCents > 0) || configured[0] || null;
    const nearestHasDue = Boolean(nearestActionCard && nearestActionCard.profile.effectiveDueCents > 0);
    const bestSwipeCard = [...configured].sort((a, b) => b.metrics.freeDaysToday - a.metrics.freeDaysToday || a.id - b.id)[0] || null;
    const avoidSwipeCard = configured.find(c => c.metrics.nearStatementClosing && c.uid !== bestSwipeCard?.uid)
      || (bestSwipeCard?.metrics.nearStatementClosing && configured.length === 1 ? bestSwipeCard : null);

    // Liquidity coverage check against LIQUID disposable funds
    const { liquidAccounts, liquidDisposableCents } = assetLiquidityOverview();
    const due7dCents = dueSoon.reduce((s, c) => s + c.profile.effectiveDueCents, 0);
    const due30dCents = configured
      .filter(c => c.metrics.daysUntilDue <= 30 && c.profile.effectiveDueCents > 0)
      .reduce((s, c) => s + c.profile.effectiveDueCents, 0);
    const checkDueCents = due7dCents > 0 ? due7dCents : due30dCents;
    const checkWindowLabel = due7dCents > 0 ? '近7日' : '近期';
    let liquidityHtml = '';
    if (checkDueCents > 0 && liquidAccounts.length > 0) {
      if (liquidDisposableCents >= checkDueCents) {
        liquidityHtml = `<div class="cc-liquidity-line">
          <span class="cc-advice-spark is-sky">备付充足</span>
          <span class="cc-advice-text">${checkWindowLabel}应还 <b>${fmtCompactYuan(checkDueCents)}</b> · 活期可用 <b>${fmtCompactYuan(liquidDisposableCents)}</b></span>
        </div>`;
      } else {
        const gapCents = checkDueCents - liquidDisposableCents;
        liquidityHtml = `<div class="cc-liquidity-line is-shortfall">
          <span class="cc-advice-spark is-peach">备付缺口</span>
          <span class="cc-advice-text">${checkWindowLabel}应还 <b>${fmtCompactYuan(checkDueCents)}</b> · 活期还差 <em class="is-danger">${fmtCompactYuan(gapCents)}</em></span>
        </div>`;
      }
    }

    const filtered = primary.filter(c => {
      if (ui.filter === 'due') return Boolean(c.metrics && c.metrics.daysUntilDue <= 7 && c.profile.effectiveDueCents > 0);
      if (ui.filter === 'golden') return Boolean(c.metrics && c.metrics.isGoldenWindow);
      if (ui.filter === 'unset') return !c.metrics;
      return true;
    });

    const filterEmptyCopy = {
      due: '近 7 天内暂无待还到期的卡片',
      golden: '今日暂无刚过账单日的超长免息卡片',
      unset: '全部卡片均已配置好账期',
      all: '暂无信用卡账户',
    }[ui.filter];

    const listHtml = filtered.length
      ? filtered.map(renderWalletCard).join('')
      : `<div class="cc-filter-empty">
          <p>${esc(filterEmptyCopy)}</p>
          ${ui.filter !== 'all' ? '<button type="button" class="cc-link-btn" id="cc-reset-filter">返回全部卡片</button>' : ''}
        </div>`;

    const primarySubText = totalUnbilledCents > 0
      ? `${debtCardCount} 张有账单 · 另未出账 ${fmtCompactYuan(totalUnbilledCents)}`
      : (debtCardCount ? `${debtCardCount} 张有待还账单` : '当前全部无欠款');

    body.innerHTML = `
      <section class="cc-overview" aria-label="信用卡账期总览">
        <div class="cc-overview-bar">
          <span class="cc-overview-label">${totalUnbilledCents > 0 ? '本期应还' : '待还总额'} · ${primary.length}张卡</span>
          <div class="cc-overview-links">
            <button type="button" id="cc-open-calendar">收支日历${chevronGlyph()}</button>
            <button type="button" id="cc-open-installments">分期${chevronGlyph()}</button>
          </div>
        </div>

        <div class="cc-overview-main">
          <div class="cc-overview-primary">
            <strong class="cc-overview-figure${totalEffectiveDueCents > 0 ? ' is-debt' : ''}">${fmtYuan(totalEffectiveDueCents)}</strong>
            <small>${esc(primarySubText)}</small>
          </div>
          ${nearestActionCard ? `
            <button type="button" class="cc-overview-nearest cc-overview-nearest-btn" id="cc-jump-nearest-day" aria-label="在收支日历查看 ${esc(nearestActionCard.metrics.nextDueLabel)} 还款排期">
              <span>最近还款日${chevronGlyph()}</span>
              <strong class="${nearestActionCard.metrics.urgent && nearestHasDue ? 'is-urgent' : ''}">${esc(nearestActionCard.metrics.nextDueLabel)}</strong>
              <small>${esc(nearestActionCard.name)} · ${esc(nearestActionCard.metrics.dueCountdownShort)}</small>
            </button>` : `
            <div class="cc-overview-nearest">
              <span>最近还款日</span>
              <strong>待设置</strong>
              <small>点击卡片设账期</small>
            </div>`}
        </div>

        ${renderMonthlyCycleAxis(configured, bestSwipeCard, avoidSwipeCard, liquidityHtml)}
      </section>

      <div class="cc-tabs" role="tablist" aria-label="筛选卡片">
        <button type="button" role="tab" data-cc-filter="all" aria-selected="${ui.filter === 'all'}">全部 ${primary.length}</button>
        <button type="button" role="tab" data-cc-filter="due" aria-selected="${ui.filter === 'due'}">近期应还${dueSoon.length ? ` ${dueSoon.length}` : ''}</button>
        <button type="button" role="tab" data-cc-filter="golden" aria-selected="${ui.filter === 'golden'}">超长免息${goldenCards.length ? ` ${goldenCards.length}` : ''}</button>
        <button type="button" role="tab" data-cc-filter="unset" aria-selected="${ui.filter === 'unset'}">待设账期${unconfigured.length ? ` ${unconfigured.length}` : ''}</button>
      </div>

      <div class="cc-wallet-deck">${listHtml}</div>

      ${renderBankDock('快速添卡')}

      ${otherLiabilities.length ? renderOtherLiabilitiesSection(otherLiabilities) : ''}`;

    bindHeroLinks(nearestActionCard);
    bindQuickPresets(body);
    bindOtherLiabilities(body, otherLiabilities);

    body.querySelectorAll('[data-cc-filter]').forEach(btn => {
      btn.onclick = () => {
        ui.filter = btn.dataset.ccFilter;
        render();
        if (typeof remember === 'function') remember();
      };
    });
    el('cc-reset-filter')?.addEventListener('click', () => {
      ui.filter = 'all';
      render();
    });

    const byId = new Map(primary.map(c => [c.id, c]));
    body.querySelectorAll('[data-cc-edit]').forEach(node => {
      node.onclick = e => {
        if (e.target.closest('[data-cc-repay], [data-cc-inst], [data-cc-swipe]')) return;
        const target = byId.get(Number(node.dataset.ccEdit));
        if (target) openEditor(target);
      };
      if (node.tagName !== 'BUTTON') {
        node.onkeydown = e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            const target = byId.get(Number(node.dataset.ccEdit));
            if (target) openEditor(target);
          }
        };
      }
    });
    body.querySelectorAll('[data-cc-repay]').forEach(btn => {
      btn.onclick = e => {
        e.stopPropagation();
        const target = byId.get(Number(btn.dataset.ccRepay));
        if (target) openDebtUpdateSheet(target);
      };
    });
    body.querySelectorAll('[data-cc-inst]').forEach(btn => {
      btn.onclick = e => {
        e.stopPropagation();
        const uid = btn.dataset.ccInst;
        if (window.ThemeTwoInstallments?.openForAccount) {
          window.ThemeTwoInstallments.openForAccount(uid, btn);
        } else if (window.ThemeTwoInstallments?.open) {
          window.ThemeTwoInstallments.open();
        }
      };
    });
    body.querySelectorAll('[data-cc-swipe]').forEach(btn => {
      btn.onclick = e => {
        e.stopPropagation();
        const b = bridge();
        if (!b?.incrementCardAnnualSwipe) return;
        const uid = btn.dataset.ccSwipe;
        const res = JSON.parse(b.incrementCardAnnualSwipe(JSON.stringify({ accountUid: uid, delta: 1 })));
        if (!res.ok) { toast(res.error || '打卡失败'); return; }
        afterMutation();
        render();
        const p = res.creditProfile;
        if (p?.annualFeeMet) {
          toast('已达成本年免年费次数 ✓');
        } else if (p) {
          toast(`已记刷卡 1 笔（${p.annualFeeProgress}/${p.annualFeeTarget}）`);
        }
      };
    });
  }

  function renderOtherLiabilitiesSection(otherLiabilities) {
    return `<section class="cc-other-panel" aria-label="其他负债账户">
      <button type="button" class="cc-other-head${ui.otherExpanded ? ' is-open' : ''}" id="cc-other-toggle" aria-expanded="${ui.otherExpanded}">
        <span>其他负债账户（${otherLiabilities.length}）</span>
        <b>${ui.otherExpanded ? '收起' : '设还款提醒'}${chevronGlyph()}</b>
      </button>
      ${ui.otherExpanded ? `<div class="cc-other-rows">
        ${otherLiabilities.map(item => `
          <div class="cc-other-item">
            ${renderAccountIcon(item.kind)}
            <div class="cc-other-copy">
              <strong>${esc(item.name)}</strong>
              <small>待还 ${fmtYuan(Math.abs(item.amountCents || 0))}</small>
            </div>
            <button type="button" class="cc-micro-pill" data-cc-other-edit="${item.id}">设提醒</button>
          </div>`).join('')}
      </div>` : ''}
    </section>`;
  }

  function openCalendarAtDate(isoDate, triggerBtn) {
    const m = /^(\d{4}-\d{2})-(\d{2})$/.exec(String(isoDate || ''));
    const ym = m ? m[1] : currentMonthId();
    const dayNum = m ? Number(m[2]) : null;
    if (window.ThemeTwoCalendar?.open) {
      window.ThemeTwoCalendar.open(ym, triggerBtn || null, dayNum);
    } else if (window.PersonalFinanceSuite?.openCalendarDialog) {
      window.PersonalFinanceSuite.openCalendarDialog(ym);
    }
  }

  function bindHeroLinks(nearestCard) {
    el('cc-open-calendar')?.addEventListener('click', e => {
      openCalendarAtDate(nearestCard?.metrics?.nextDueIso || '', e.currentTarget);
    });
    el('cc-jump-nearest-day')?.addEventListener('click', e => {
      openCalendarAtDate(nearestCard?.metrics?.nextDueIso || '', e.currentTarget);
    });
    el('cc-open-installments')?.addEventListener('click', () => {
      if (window.ThemeTwoInstallments?.open) {
        window.ThemeTwoInstallments.open();
      }
    });
  }

  function bindQuickPresets(body) {
    body.querySelectorAll('[data-quick-preset]').forEach(btn => {
      btn.onclick = () => {
        const preset = QUICK_CARD_PRESETS[Number(btn.dataset.quickPreset)];
        if (preset) openEditor(null, preset);
      };
    });
  }

  function bindOtherLiabilities(body, otherLiabilities) {
    el('cc-other-toggle')?.addEventListener('click', () => {
      ui.otherExpanded = !ui.otherExpanded;
      render();
    });
    const map = new Map(otherLiabilities.map(i => [i.id, i]));
    body.querySelectorAll('[data-cc-other-edit]').forEach(btn => {
      btn.onclick = () => {
        const acc = map.get(Number(btn.dataset.ccOtherEdit));
        if (acc) openEditor(acc);
      };
    });
  }

  /* ---------- Single-Card Balance & Repayment Timeline (from AccountSnapshot) ---------- */
  function loadCardSnapshots(accountUid) {
    const b = bridge();
    if (!b?.assetHistory || !accountUid) return [];
    try {
      const res = JSON.parse(b.assetHistory(JSON.stringify({ accountUid, limit: 10 })));
      return res.ok && Array.isArray(res.items) ? res.items : [];
    } catch (_) {
      return [];
    }
  }

  function renderCardHistorySection(accountUid) {
    const rows = loadCardSnapshots(accountUid);
    if (!rows.length) return '';
    const visibleRows = ui.historyExpanded ? rows : rows.slice(0, 4);
    const itemsHtml = visibleRows.map(snap => {
      const curr = Math.abs(Number(snap.amountCents || 0));
      const hasPrev = snap.previousCents !== null && snap.previousCents !== undefined;
      const prev = hasPrev ? Math.abs(Number(snap.previousCents)) : null;
      let tagCls = 'is-sky';
      let tagLabel = '建档';
      let deltaText = fmtYuan(curr);

      if (snap.eventType === 'CREATED' || !hasPrev) {
        tagCls = 'is-sky';
        tagLabel = '初始建档';
        deltaText = `待还 ${fmtYuan(curr)}`;
      } else if (curr < prev) {
        tagCls = 'is-mint';
        tagLabel = curr === 0 ? '还清' : '还款';
        deltaText = `-${fmtYuan(prev - curr)}`;
      } else if (curr > prev) {
        tagCls = 'is-peach';
        tagLabel = '出账/调增';
        deltaText = `+${fmtYuan(curr - prev)}`;
      } else {
        tagCls = 'is-neutral';
        tagLabel = '备注更新';
        deltaText = fmtYuan(curr);
      }

      const subParts = [fmtSnapTime(snap.at)];
      if (snap.description) subParts.push(snap.description);
      return `<div class="cc-hist-row">
        <span class="cc-mini-tag ${tagCls}">${tagLabel}</span>
        <div class="cc-hist-copy">
          <strong>${esc(deltaText)}</strong>
          <small>${esc(subParts.join(' · '))}</small>
        </div>
        <span class="cc-hist-bal">余 ${fmtCompactYuan(curr)}</span>
      </div>`;
    }).join('');

    return `<section class="cc-sheet-group cc-hist-group" aria-label="近期还款与账单变动">
      <div class="cc-hist-head">
        <span>近期还款与变动记录</span>
        ${rows.length > 4 ? `<button type="button" class="cc-link-btn" id="cc-hist-more">${ui.historyExpanded ? '收起' : `全部 ${rows.length} 条`}</button>` : `<small>共 ${rows.length} 条</small>`}
      </div>
      <div class="cc-hist-list">${itemsHtml}</div>
    </section>`;
  }

  /* ---------- Render View 2: Live Card Preview + Compact Hairline Table Form ---------- */
  function buildDaySelectOptions(max, selectedVal, suffix) {
    let html = '';
    for (let d = 1; d <= max; d++) {
      html += `<option value="${d}"${d === Number(selectedVal) ? ' selected' : ''}>每月 ${d} ${suffix}</option>`;
    }
    return html;
  }

  function buildAfterDaysOptions(max, selectedVal) {
    let html = '';
    for (let d = 1; d <= max; d++) {
      html += `<option value="${d}"${d === Number(selectedVal) ? ' selected' : ''}>账单日后 ${d} 天</option>`;
    }
    return html;
  }

  function buildAnnualMonthOptions(selectedVal) {
    let html = `<option value="0"${Number(selectedVal) === 0 ? ' selected' : ''}>暂不指定月份</option>`;
    for (let m = 1; m <= 12; m++) {
      html += `<option value="${m}"${m === Number(selectedVal) ? ' selected' : ''}>每年 ${m} 月</option>`;
    }
    return html;
  }

  function renderEditorView(body) {
    const d = ui.draft;
    const isEditing = Boolean(ui.editingId);
    const isStandardChannel = d.channel === 'credit' || d.channel === 'paylater';
    const platformList = platformChoicesFor(d.channel);
    if (!platformList.some(p => p.kind === d.kind) && platformList.length) {
      d.kind = platformList[0].kind;
    }
    const defTitle = defaultTitleFor(d.kind);

    body.innerHTML = `
      <form id="cc-editor-form" class="cc-editor-form" novalidate>
        <div id="cc-live-card-stage" class="cc-live-card-stage" aria-live="polite"></div>

        <section class="cc-sheet-group" aria-label="账户信息">
          ${isStandardChannel ? `
            <div class="cc-row">
              <span class="cc-row-label">账户类型</span>
              <div class="cc-inline-seg" role="radiogroup" aria-label="选择账户类型">
                <button type="button" role="radio" data-cc-channel="credit" aria-checked="${d.channel === 'credit'}">信用卡</button>
                <button type="button" role="radio" data-cc-channel="paylater" aria-checked="${d.channel === 'paylater'}">信用付</button>
              </div>
            </div>` : ''}

          <label class="cc-row cc-row-select">
            <span class="cc-row-label">${d.channel === 'paylater' ? '消费平台' : '发卡银行'}</span>
            <span class="cc-row-bank-val">
              <span id="cc-bank-mini-icon" class="cc-bank-mini-icon">${renderAccountIcon(d.kind)}</span>
              <select id="cc-bank-select">
                ${platformList.map(b => `<option value="${esc(b.kind)}" data-sub="${esc(b.sub || '')}"${b.kind === d.kind ? ' selected' : ''}>${esc(b.label)}</option>`).join('')}
              </select>
            </span>
          </label>

          <label class="cc-row">
            <span class="cc-row-label">卡片别名</span>
            <input type="text" class="cc-row-input" id="cc-card-name" maxlength="40" value="${esc(d.name)}" placeholder="默认「${esc(defTitle)}」" autocomplete="off">
          </label>

          <label class="cc-row">
            <span class="cc-row-label">当前待还</span>
            <span class="cc-row-money">
              <b>¥</b>
              <input type="text" inputmode="decimal" id="cc-card-amount" value="${esc(d.amount)}" placeholder="0.00" autocomplete="off" required>
            </span>
          </label>

          ${isEditing ? `
            <label class="cc-row">
              <span class="cc-row-label">本期已出账</span>
              <span class="cc-row-money is-sub-money${d.statementDue === '' ? ' is-empty' : ''}" id="cc-stmt-money-wrap">
                <b>¥</b>
                <input type="text" inputmode="decimal" id="cc-card-stmt-due" value="${esc(d.statementDue)}" placeholder="选填，拆分未出账" autocomplete="off">
              </span>
            </label>` : ''}

          <label class="cc-row">
            <span class="cc-row-label">授信额度</span>
            <span class="cc-row-money is-sub-money${d.creditLimit === '' ? ' is-empty' : ''}" id="cc-limit-money-wrap">
              <b>¥</b>
              <input type="text" inputmode="decimal" id="cc-card-limit" value="${esc(d.creditLimit)}" placeholder="选填，如 50000" autocomplete="off">
            </span>
          </label>

          <label class="cc-row">
            <span class="cc-row-label">备注</span>
            <input type="text" class="cc-row-input" id="cc-card-note" maxlength="64" value="${esc(d.note)}" placeholder="选填，如尾号/权益说明" autocomplete="off">
          </label>
        </section>

        <section class="cc-sheet-group" aria-label="账单日与还款日设置">
          ${isEditing ? `
            <div class="cc-row">
              <span class="cc-row-label">开启账期提醒</span>
              <button type="button" role="switch" id="cc-cycle-switch" class="switch${d.cycleEnabled ? '' : ' off'}" aria-checked="${d.cycleEnabled}" aria-label="开启账单日与还款日提醒"></button>
            </div>` : ''}

          <div id="cc-cycle-fields"${!d.cycleEnabled ? ' hidden' : ''}>
            <label class="cc-row cc-row-select">
              <span class="cc-row-label">每月账单日</span>
              <select id="cc-statement-day">
                ${buildDaySelectOptions(28, d.statementDay, '日')}
              </select>
            </label>

            <div class="cc-row">
              <span class="cc-row-label">还款日方式</span>
              <div class="cc-inline-seg" role="radiogroup" aria-label="还款日计算方式">
                <button type="button" role="radio" data-due-mode="FIXED_DAY" aria-checked="${d.dueMode === 'FIXED_DAY'}">固定日期</button>
                <button type="button" role="radio" data-due-mode="DAYS_AFTER" aria-checked="${d.dueMode === 'DAYS_AFTER'}">账单后N天</button>
              </div>
            </div>

            <label class="cc-row cc-row-select">
              <span class="cc-row-label" id="cc-due-day-label">${d.dueMode === 'DAYS_AFTER' ? '免息还款期' : '最后还款日'}</span>
              <select id="cc-due-day" data-due-mode="${d.dueMode}">
                ${d.dueMode === 'DAYS_AFTER' ? buildAfterDaysOptions(30, d.dueDay) : buildDaySelectOptions(28, d.dueDay, '日')}
              </select>
            </label>

            <div class="cc-row cc-row-remind">
              <span class="cc-row-label">到期提醒</span>
              <div class="cc-remind-inline" role="radiogroup" aria-label="到期提醒">
                ${REMIND_OPTIONS.map(opt => `<button type="button" role="radio" data-remind-val="${opt.value}" aria-checked="${Number(d.remindDaysBefore) === opt.value}">${esc(opt.short)}</button>`).join('')}
              </div>
            </div>
          </div>

          <div class="cc-row">
            <span class="cc-row-label">免年费备忘</span>
            <div class="cc-inline-seg" role="radiogroup" aria-label="免年费备忘方式">
              ${ANNUAL_MODES.map(opt => `<button type="button" role="radio" data-annual-mode="${opt.value}" aria-checked="${d.annualFeeMode === opt.value}">${opt.label}</button>`).join('')}
            </div>
          </div>

          ${d.annualFeeMode === 'SWIPE_COUNT' ? `
            <div class="cc-row cc-annual-counts">
              <span class="cc-row-label">年度刷卡进度</span>
              <span class="cc-swipe-pair">
                <small>已刷</small>
                <input type="number" inputmode="numeric" id="cc-annual-progress" min="0" max="999" value="${d.annualFeeProgress}">
                <small>/ 需满</small>
                <input type="number" inputmode="numeric" id="cc-annual-target" min="1" max="200" value="${d.annualFeeTarget || 6}">
                <small>笔</small>
              </span>
            </div>
            <label class="cc-row cc-row-select">
              <span class="cc-row-label">年费考核月</span>
              <select id="cc-annual-month">${buildAnnualMonthOptions(d.annualFeeMonth)}</select>
            </label>` : ''}

          ${d.annualFeeMode === 'POINTS_OR_DATE' ? `
            <label class="cc-row cc-row-select">
              <span class="cc-row-label">年费考核月</span>
              <select id="cc-annual-month">${buildAnnualMonthOptions(d.annualFeeMonth || 12)}</select>
            </label>
            <label class="cc-row">
              <span class="cc-row-label">抵扣条件</span>
              <input type="text" class="cc-row-input" id="cc-annual-note" maxlength="40" value="${esc(d.annualFeeNote)}" placeholder="如 1万积分抵扣 / 刚性年费" autocomplete="off">
            </label>` : ''}
        </section>

        ${isEditing ? renderCardHistorySection(ui.editingUid) : ''}

        <p id="cc-editor-error" class="cc-form-error" role="alert" hidden></p>

        <div class="cc-editor-foot">
          <button type="submit" class="cc-slim-cta is-wide">${isEditing ? '保存修改' : '保存卡片与账期'}</button>
          ${isEditing ? `<button type="button" class="cc-text-danger" id="cc-editor-delete">删除该信用账户</button>` : ''}
        </div>
      </form>`;

    window.ThemeTwoFieldPicker?.scan?.(body);

    const bankSelect = el('cc-bank-select');
    const miniIconEl = el('cc-bank-mini-icon');
    const liveStage = el('cc-live-card-stage');
    const nameInput = el('cc-card-name');
    const amountInput = el('cc-card-amount');
    const stmtDueInput = el('cc-card-stmt-due');
    const limitInput = el('cc-card-limit');
    const noteInput = el('cc-card-note');
    const stmtSelect = el('cc-statement-day');
    const dueSelect = el('cc-due-day');
    const annualProgInput = el('cc-annual-progress');
    const annualTargetInput = el('cc-annual-target');
    const annualMonthSelect = el('cc-annual-month');
    const annualNoteInput = el('cc-annual-note');
    const errEl = el('cc-editor-error');
    let lastDefaultName = defaultTitleFor(d.kind);

    function syncDraftInputs() {
      d.name = nameInput.value;
      d.amount = amountInput.value;
      if (stmtDueInput) d.statementDue = stmtDueInput.value;
      if (limitInput) d.creditLimit = limitInput.value;
      d.note = noteInput.value;
      if (annualProgInput) d.annualFeeProgress = Math.max(0, Number(annualProgInput.value || 0));
      if (annualTargetInput) d.annualFeeTarget = Math.max(1, Number(annualTargetInput.value || 6));
      if (annualMonthSelect) d.annualFeeMonth = Math.max(0, Number(annualMonthSelect.value || 0));
      if (annualNoteInput) d.annualFeeNote = annualNoteInput.value;
    }

    function updateLiveCardPreview() {
      syncAmtWidth(amountInput);
      if (stmtDueInput) {
        syncAmtWidth(stmtDueInput, 2.2);
        el('cc-stmt-money-wrap')?.classList.toggle('is-empty', !stmtDueInput.value.trim());
      }
      if (limitInput) {
        syncAmtWidth(limitInput, 2.2);
        el('cc-limit-money-wrap')?.classList.toggle('is-empty', !limitInput.value.trim());
      }
      if (!liveStage) return;

      const cardTitle = nameInput.value.trim() || defaultTitleFor(d.kind);
      const tone = iconToneFor(d.kind);
      const rawAmt = String(amountInput.value || '0').trim().replaceAll(',', '');
      const previewCents = /^\d+(?:\.\d{1,2})?$/.test(rawAmt) ? Math.round(Number(rawAmt) * 100) : 0;
      const rawLimit = String(limitInput?.value || '').trim().replaceAll(',', '');
      const previewLimitCents = /^\d+(?:\.\d{1,2})?$/.test(rawLimit) ? Math.round(Number(rawLimit) * 100) : 0;
      const limitCaption = previewLimitCents > 0
        ? `<em class="cc-sub-amt">可用 ${fmtCompactYuan(Math.max(0, previewLimitCents - previewCents))}</em>`
        : '';

      if (!d.cycleEnabled) {
        liveStage.innerHTML = `<div class="cc-preview-card is-tone-${tone}">
          ${WATERMARK_SVG}
          <div class="cc-wallet-top">
            ${renderAccountIcon(d.kind)}
            <div class="cc-wallet-title"><h3>${esc(cardTitle)}</h3></div>
            <div class="cc-wallet-amount"><small>待还</small><strong>${fmtYuan(previewCents)}</strong>${limitCaption}</div>
          </div>
          <div class="cc-preview-strip"><span>已关闭账单日与还款日提醒</span>${CHIP_SVG}</div>
        </div>`;
        return;
      }

      const m = computeCycleMetrics({
        statementDay: d.statementDay,
        dueMode: d.dueMode,
        dueDay: d.dueDay,
        remindDaysBefore: d.remindDaysBefore,
      });
      const prevTone = m.isGoldenWindow ? 'is-mint' : 'is-sky';

      liveStage.innerHTML = `<div class="cc-preview-card is-tone-${tone}">
        ${WATERMARK_SVG}
        <div class="cc-wallet-top">
          ${renderAccountIcon(d.kind)}
          <div class="cc-wallet-title">
            <div class="cc-wallet-name-row">
              <h3>${esc(cardTitle)}</h3>
              <span class="cc-mini-tag is-mint">免息 ${m.minFreeDays}~${m.maxFreeDays}天</span>
            </div>
          </div>
          <div class="cc-wallet-amount">
            <small>当前待还</small>
            <strong>${fmtYuan(previewCents)}</strong>
            ${limitCaption}
          </div>
        </div>
        <div class="cc-face-timeline">
          <div class="cc-face-node">
            <small>账单日</small>
            <strong>每月${m.statementDay}日</strong>
          </div>
          <div class="cc-face-connector ${prevTone}" aria-hidden="true">
            <span class="cc-face-line">
              <i class="cc-line-fill" style="width:${m.cycleProgress}%"></i>
              <b class="cc-line-cursor" style="inset-inline-start:${m.cycleProgress}%"></b>
            </span>
            <em class="cc-face-free is-mint">今日刷享 ${m.freeDaysToday}天免息</em>
          </div>
          <div class="cc-face-node is-end">
            <small>下次还款</small>
            <strong>${esc(m.nextDueLabel)}</strong>
          </div>
        </div>
      </div>`;
    }

    body.querySelectorAll('[data-cc-channel]').forEach(btn => {
      btn.onclick = () => {
        const nextCh = btn.dataset.ccChannel;
        if (nextCh === d.channel) return;
        syncDraftInputs();
        const prevDefault = defaultTitleFor(d.kind);
        d.channel = nextCh;
        const nextChoices = platformChoicesFor(nextCh);
        d.kind = nextCh === 'credit'
          ? (nextChoices.find(c => c.kind === 'bank_cmb')?.kind || nextChoices[0]?.kind || 'credit')
          : (nextChoices[0]?.kind || 'dbt_huabei');
        if (d.name.trim() && d.name.trim() === prevDefault) d.name = '';
        renderEditorView(body);
      };
    });

    bankSelect.onchange = () => {
      const nextKind = bankSelect.value;
      const nextDefault = defaultTitleFor(nextKind);
      if (isEditing && (!nameInput.value.trim() || nameInput.value.trim() === lastDefaultName)) {
        nameInput.value = nextDefault;
      }
      d.kind = nextKind;
      lastDefaultName = nextDefault;
      if (miniIconEl) miniIconEl.innerHTML = renderAccountIcon(nextKind);
      nameInput.placeholder = `默认「${nextDefault}」`;
      updateLiveCardPreview();
    };

    nameInput.oninput = updateLiveCardPreview;
    amountInput.oninput = updateLiveCardPreview;
    if (stmtDueInput) stmtDueInput.oninput = updateLiveCardPreview;
    if (limitInput) limitInput.oninput = updateLiveCardPreview;

    const switchBtn = el('cc-cycle-switch');
    if (switchBtn) {
      switchBtn.onclick = () => {
        d.cycleEnabled = !d.cycleEnabled;
        switchBtn.classList.toggle('off', !d.cycleEnabled);
        switchBtn.setAttribute('aria-checked', String(d.cycleEnabled));
        el('cc-cycle-fields').hidden = !d.cycleEnabled;
        updateLiveCardPreview();
      };
    }

    stmtSelect.onchange = () => {
      d.statementDay = Number(stmtSelect.value) || 5;
      updateLiveCardPreview();
    };

    body.querySelectorAll('[data-due-mode]').forEach(btn => {
      btn.onclick = () => {
        const nextMode = btn.dataset.dueMode;
        if (nextMode === d.dueMode) return;
        syncDraftInputs();
        d.dueMode = nextMode;
        d.dueDay = nextMode === 'DAYS_AFTER'
          ? Math.min(30, d.dueDay || 20)
          : Math.min(28, d.dueDay || 25);
        renderEditorView(body);
      };
    });

    dueSelect.onchange = () => {
      d.dueDay = Number(dueSelect.value) || 20;
      updateLiveCardPreview();
    };

    body.querySelectorAll('[data-remind-val]').forEach(btn => {
      btn.onclick = () => {
        d.remindDaysBefore = Number(btn.dataset.remindVal);
        body.querySelectorAll('[data-remind-val]').forEach(b => {
          b.setAttribute('aria-checked', String(b === btn));
        });
        updateLiveCardPreview();
      };
    });

    body.querySelectorAll('[data-annual-mode]').forEach(btn => {
      btn.onclick = () => {
        const nextMode = btn.dataset.annualMode;
        if (nextMode === d.annualFeeMode) return;
        syncDraftInputs();
        d.annualFeeMode = nextMode;
        if (nextMode === 'POINTS_OR_DATE' && !d.annualFeeMonth) d.annualFeeMonth = 12;
        renderEditorView(body);
      };
    });

    el('cc-hist-more')?.addEventListener('click', () => {
      syncDraftInputs();
      ui.historyExpanded = !ui.historyExpanded;
      renderEditorView(body);
    });

    el('cc-editor-delete')?.addEventListener('click', () => {
      const current = currentAccounts().find(a => a.id === ui.editingId && a.uid === ui.editingUid);
      if (!current) { toast('账户已变化，请返回刷新'); return; }
      confirmDeleteCard(current);
    });

    el('cc-editor-form').onsubmit = e => {
      e.preventDefault();
      syncDraftInputs();
      errEl.hidden = true;
      const b = bridge();
      if (!b) {
        errEl.textContent = '请在 Android 应用中保存卡片与账期';
        errEl.hidden = false;
        return;
      }

      const rawAmount = amountInput.value.trim() || '0.00';
      const parsedAmount = window.LedgerAccountFx?.parseAccountAmount
        ? window.LedgerAccountFx.parseAccountAmount(rawAmount)
        : null;
      if (parsedAmount?.error) {
        errEl.textContent = parsedAmount.error;
        errEl.hidden = false;
        amountInput.focus();
        return;
      }
      if (!parsedAmount && !/^\d+(?:\.\d{1,2})?$/.test(rawAmount.replaceAll(',', ''))) {
        errEl.textContent = '请输入有效待还金额，最多两位小数';
        errEl.hidden = false;
        amountInput.focus();
        return;
      }
      const cleanAmount = parsedAmount ? parsedAmount.amount : (Math.round(Number(rawAmount.replaceAll(',', '')) * 100) / 100).toFixed(2);

      const rawLimit = (limitInput?.value || '').trim().replaceAll(',', '');
      if (rawLimit && !/^\d+(?:\.\d{1,2})?$/.test(rawLimit)) {
        errEl.textContent = '授信额度须为有效非负数字';
        errEl.hidden = false;
        limitInput?.focus();
        return;
      }

      const rawStmtDue = (stmtDueInput?.value || '').trim().replaceAll(',', '');
      if (rawStmtDue && !/^\d+(?:\.\d{1,2})?$/.test(rawStmtDue)) {
        errEl.textContent = '本期已出账金额须为有效非负数字';
        errEl.hidden = false;
        stmtDueInput?.focus();
        return;
      }

      if (isEditing) {
        const stillExists = activeBookCode() === ui.editingBook
          && currentAccounts().some(a => a.id === ui.editingId && a.uid === ui.editingUid);
        if (!stillExists) {
          errEl.textContent = '账户数据已变更，请返回列表重新打开';
          errEl.hidden = false;
          return;
        }
      }

      const description = window.LedgerAccountFx?.composeFxNote
        ? window.LedgerAccountFx.composeFxNote(noteInput.value, d.fxSuffix)
        : noteInput.value.trim().slice(0, 80);

      const enteredName = nameInput.value.trim() || defaultTitleFor(d.kind);
      const savedAcc = JSON.parse(b.saveAccount(JSON.stringify({
        id: ui.editingId || 0,
        name: enteredName,
        description,
        amount: cleanAmount,
        kind: d.kind,
        type: 'LIABILITY',
        bucket: 'DEBT',
      })));

      if (!savedAcc.ok) {
        errEl.textContent = savedAcc.error || '卡片账户保存失败';
        errEl.hidden = false;
        return;
      }

      if (d.cycleEnabled) {
        const cycRes = JSON.parse(b.saveCreditCardCycle(JSON.stringify({
          accountUid: savedAcc.uid,
          statementDay: Number(d.statementDay),
          dueMode: d.dueMode,
          dueDay: Number(d.dueDay),
          remindDaysBefore: Number(d.remindDaysBefore),
        })));
        if (!cycRes.ok) {
          ui.editingId = savedAcc.id;
          ui.editingUid = savedAcc.uid;
          ui.editingBook = activeBookCode();
          afterMutation();
          errEl.textContent = `卡片已保存，账期保存失败：${cycRes.error || '请重试'}`;
          errEl.hidden = false;
          return;
        }
      } else if (d.hadCycle) {
        const clrRes = JSON.parse(b.clearCreditCardCycle(savedAcc.uid));
        if (!clrRes.ok) {
          errEl.textContent = clrRes.error || '关闭账期提醒失败';
          errEl.hidden = false;
          return;
        }
      }

      if (typeof b.saveCreditCardProfile === 'function') {
        const profPayload = {
          accountUid: savedAcc.uid,
          creditLimit: rawLimit || null,
          statementDue: rawStmtDue !== '' ? rawStmtDue : null,
          annualFeeMode: d.annualFeeMode,
          annualFeeTarget: d.annualFeeMode === 'SWIPE_COUNT' ? Math.max(1, Number(d.annualFeeTarget || 6)) : 0,
          annualFeeProgress: d.annualFeeMode === 'SWIPE_COUNT' ? Math.max(0, Number(d.annualFeeProgress || 0)) : 0,
          annualFeeMonth: d.annualFeeMode !== 'NONE' ? Math.max(0, Number(d.annualFeeMonth || 0)) : 0,
          annualFeeNote: d.annualFeeMode === 'POINTS_OR_DATE' ? (d.annualFeeNote || '').trim() : '',
        };
        const profRes = JSON.parse(b.saveCreditCardProfile(JSON.stringify(profPayload)));
        if (!profRes.ok) {
          ui.editingId = savedAcc.id;
          ui.editingUid = savedAcc.uid;
          ui.editingBook = activeBookCode();
          afterMutation();
          errEl.textContent = profRes.error || '卡片附加信息保存失败';
          errEl.hidden = false;
          return;
        }
      }

      const targetUid = savedAcc.uid;
      ui.view = 'list';
      ui.filter = 'all';
      ui.editingId = 0;
      ui.editingUid = '';
      ui.draft = null;
      afterMutation();
      render();
      const screen = el('credit-cycles');
      if (screen) screen.scrollTop = 0;
      const savedCard = screen?.querySelector(`[data-cc-uid="${CSS.escape(targetUid)}"]`);
      if (savedCard) {
        savedCard.classList.add('is-highlighted');
        setTimeout(() => savedCard.classList.remove('is-highlighted'), 1800);
      }
      toast(isEditing ? '已保存修改' : `已添加「${enteredName}」`);
      if (typeof remember === 'function') remember();
    };

    updateLiveCardPreview();
  }

  function render() {
    const body = el('credit-cycles-body');
    if (!body) return false;
    syncHeader();
    if (ui.view === 'editor' && ui.draft) {
      renderEditorView(body);
    } else {
      ui.view = 'list';
      renderListView(body);
    }
    return true;
  }

  return {
    open,
    openEditor,
    back,
    state,
    restore,
    urgentDueSummary,
    isCreditHubAccount: isPrimaryCreditAccount,
    assetsRowMetaHtml,
    refresh() {
      if (currentPageId() === 'credit-cycles' && ui.view === 'list') {
        render();
      }
    },
  };
})();
