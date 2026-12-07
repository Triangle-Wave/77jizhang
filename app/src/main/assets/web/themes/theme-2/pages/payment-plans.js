'use strict';

function themeTwoPaymentPlansPage(assets) {
  const backIcon = `<svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg>`;
  const plusIcon = `<svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#plus"/></svg>`;
  return `
  <section id="payment-plans" class="screen app payment-plans-page" aria-labelledby="payment-plans-title">
    <header class="pp-header">
      <button type="button" id="payment-plans-back" class="pp-back-btn" aria-label="返回">${backIcon}</button>
      <h1 id="payment-plans-title" tabindex="-1">缴费计划</h1>
      <div class="pp-header-side">
        <button type="button" id="payment-plans-today" class="pp-today-btn" hidden>回本月</button>
        <button type="button" id="payment-plans-add" class="pp-add-pill" aria-label="新建缴费计划">${plusIcon}<span>新建</span></button>
      </div>
    </header>
    <div id="payment-plans-body" class="pp-body"></div>
  </section>`;
}

window.ThemeTwoPaymentPlans = (() => {
  const VALID_MONTH = /^(?:20[0-9]{2}|2100)-(?:0[1-9]|1[0-2])$/;
  const CYCLE_LABELS = { ONCE: '单次', WEEKLY: '每周', MONTHLY: '每月', QUARTERLY: '每季', YEARLY: '每年' };
  const KIND_META = {
    rent: { label: '房租', tone: 'peach', cat: '居住' },
    utilities: { label: '水电气', tone: 'butter', cat: '居住' },
    phone: { label: '话费', tone: 'sky', cat: '通讯' },
    internet: { label: '宽带', tone: 'mint', cat: '通讯' },
    mortgage: { label: '房贷车贷', tone: 'peach', cat: '居住' },
    property: { label: '物业费', tone: 'butter', cat: '居住' },
    investment: { label: '定期定投', tone: 'sky', cat: '其他' },
    subscription: { label: '周期订阅', tone: 'lavender', cat: '娱乐' },
    membership: { label: '会员续费', tone: 'butter', cat: '娱乐' },
    salary: { label: '工资薪水', tone: 'mint', cat: '收入' },
    other: { label: '其他计划', tone: 'neutral', cat: '其他' },
  };
  const CAT_TONE = {
    '居住': 'peach',
    '通讯': 'sky',
    '娱乐': 'lavender',
    '其他': 'butter',
    '收入': 'mint',
  };
  const QUICK_PRESETS = [
    { kind: 'rent', emoji: '🏠', label: '房租' },
    { kind: 'property', emoji: '🏢', label: '物业' },
    { kind: 'utilities', emoji: '⚡', label: '水电气' },
    { kind: 'investment', emoji: '📈', label: '定投' },
    { kind: 'subscription', emoji: '📺', label: '订阅' },
    { kind: 'salary', emoji: '💰', label: '工资' },
  ];

  const ui = {
    month: '',
    tab: 'month', // month | rules
    monthFilter: 'all', // all | pending | paid
    rulesFilter: 'all', // all | recurring | once
    returnPage: 'home',
    returnTriggerSelector: '',
    book: '',
    hubData: null,
    sentinelData: null,
    error: '',
  };

  function el(id) { return document.getElementById(id); }
  function assetsRoot() { return window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/'; }

  function esc(val) {
    if (typeof window.escapeText === 'function') return window.escapeText(val);
    return String(val ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function bridgeObj() {
    return (typeof native !== 'undefined' && native) || window.LedgerNative || null;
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
    const n = Number(cents || 0);
    const sign = n < 0 ? '−' : '';
    return `${sign}¥${fmtMoney(Math.abs(n)).replace(/\.00$/, '')}`;
  }

  function fmtSplitYuanHtml(cents, sign = '') {
    const abs = Math.abs(Number(cents || 0));
    const full = fmtMoney(abs);
    const dot = full.indexOf('.');
    const intPart = dot >= 0 ? full.slice(0, dot) : full;
    const decPart = dot >= 0 ? full.slice(dot) : '';
    const prefix = sign || (Number(cents || 0) < 0 ? '−' : '');
    return `<span class="pp-fig-sym">${prefix}¥</span><span class="pp-fig-int">${esc(intPart)}</span>${decPart ? `<span class="pp-fig-dec">${esc(decPart)}</span>` : ''}`;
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

  function fmtShortDate(iso) {
    if (!iso || String(iso).length < 10) return String(iso || '');
    return `${Number(iso.slice(5, 7))}月${Number(iso.slice(8, 10))}日`;
  }

  function activeBookDbName() {
    try {
      if (typeof planOverview === 'function' && planOverview()?.book) return planOverview().book;
      if (typeof ledgerView !== 'undefined' && ledgerView?.summary?.plans?.book) return ledgerView.summary.plans.book;
    } catch (_) {}
    return 'default';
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

  function rememberTriggerSelector(trigger) {
    if (!trigger || !(trigger instanceof Element)) return '';
    if (trigger.id) return `#${CSS.escape(trigger.id)}`;
    if (trigger.dataset?.service) return `[data-service="${CSS.escape(trigger.dataset.service)}"]`;
    return '';
  }

  function kindMeta(kind) {
    return KIND_META[kind] || KIND_META.other;
  }

  function billCategoryFor(kind, planDirection) {
    if (planDirection === 'INCOME') return kind === 'salary' ? '工资' : '其他收入';
    return kindMeta(kind).cat || '其他';
  }

  function kindIconHtml(kind, extraCls = '') {
    const clean = Object.prototype.hasOwnProperty.call(KIND_META, kind) ? kind : 'other';
    const assets = assetsRoot();
    const inner = clean === 'other'
      ? `<svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#bill"/></svg>`
      : `<svg aria-hidden="true"><use href="${assets}payment-icons.svg#${esc(clean)}"/></svg>`;
    return `<span class="pp-kind-icon${extraCls ? ' ' + extraCls : ''}" data-payment-kind="${esc(clean)}" aria-hidden="true">${inner}</span>`;
  }

  function chevronRightSvg(cls = 'budget-icon') {
    return `<svg class="${cls}" aria-hidden="true"><use href="${assetsRoot()}budget-icons.svg#chevron-right"/></svg>`;
  }

  function chevronDownSvg(cls = 'budget-icon') {
    return `<svg class="${cls}" aria-hidden="true"><use href="${assetsRoot()}budget-icons.svg#chevron-down"/></svg>`;
  }

  function trashSvg() {
    return `<svg class="pp-trash-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9.5 4h5M7.5 7l.8 12a1.8 1.8 0 0 0 1.8 1.7h3.8a1.8 1.8 0 0 0 1.8-1.7L16.5 7M10.2 11.2v5.5M13.8 11.2v5.5"/></svg>`;
  }

  function editSvg() {
    return `<svg class="pp-edit-svg" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.8 3.2l3 3-9.6 9.6-3.8.8.8-3.8 9.6-9.6z"/></svg>`;
  }

  function dueMeta(due, today, isIncome = false) {
    if (!due) return { key: 'later', short: '', detail: '', tone: 'neutral', days: 999 };
    const days = Math.round((Date.parse(due) - Date.parse(today)) / 86400000);
    if (days < 0) {
      if (isIncome) return { key: 'overdue', short: '待入账', detail: `到账日已过 ${Math.abs(days)} 天`, tone: 'mint', days };
      return { key: 'overdue', short: '已逾期', detail: `逾期 ${Math.abs(days)} 天`, tone: 'peach', days };
    }
    if (days === 0) return { key: 'today', short: isIncome ? '今天到账' : '今天到期', detail: isIncome ? '今天到账' : '今天到期', tone: isIncome ? 'mint' : 'peach', days };
    if (days <= 3) return { key: 'soon', short: `${days}天后`, detail: isIncome ? `${days}天后到账` : `${days}天后到期`, tone: 'butter', days };
    if (days <= 7) return { key: 'week', short: `${days}天后`, detail: isIncome ? `${days}天后到账` : `${days}天后到期`, tone: 'sky', days };
    return { key: 'later', short: `${days}天后`, detail: isIncome ? `${days}天后到账` : `${days}天后到期`, tone: 'neutral', days };
  }

  function cycleText(p) {
    const cycle = String(p?.cycle || (p?.repeat ? 'MONTHLY' : 'ONCE')).toUpperCase();
    if (cycle === 'MONTHLY' && p?.day) return `每月${p.day}日`;
    if (cycle === 'QUARTERLY' && p?.day) return `每季${p.day}日`;
    if (cycle === 'YEARLY' && p?.starts) return `每年${fmtShortDate(p.starts)}`;
    return CYCLE_LABELS[cycle] || '单次';
  }

  function buildFallbackHubData(ym) {
    const plans = (typeof planOverview === 'function' ? planOverview() : null)
      || (typeof ledgerView !== 'undefined' && ledgerView?.summary?.plans)
      || {};
    const book = plans.book || 'default';
    const b = bridgeObj();
    let payments = [];
    if (b && typeof b.planPaymentMonth === 'function') {
      const res = JSON.parse(b.planPaymentMonth(book, ym));
      if (!res?.ok) throw Error(res?.error || '读取缴费计划失败');
      payments = Array.isArray(res.payments) ? res.payments : [];
    } else if (plans.month === ym && Array.isArray(plans.payments)) {
      payments = plans.payments;
    }

    const today = todayIso();
    const ruleMap = new Map();
    for (const p of payments) {
      if (p.ruleActive === false || ruleMap.has(p.id)) continue;
      const cycle = String(p.cycle || (p.repeat ? 'MONTHLY' : 'ONCE')).toUpperCase();
      const isIncome = p.planDirection === 'INCOME';
      const amt = Number(p.amount || 0);
      const monthly = cycle === 'WEEKLY' ? Math.round((amt * 52) / 12)
        : cycle === 'MONTHLY' ? amt
        : cycle === 'QUARTERLY' ? Math.round(amt / 3)
        : cycle === 'YEARLY' ? Math.round(amt / 12) : 0;
      const yearly = cycle === 'WEEKLY' ? amt * 52
        : cycle === 'MONTHLY' ? amt * 12
        : cycle === 'QUARTERLY' ? amt * 4
        : cycle === 'YEARLY' ? amt : 0;
      let nextDue = p.paid ? null : (p.due || null);
      if (p.paid && cycle !== 'ONCE') {
        if (cycle === 'WEEKLY') {
          const baseMs = Date.parse(p.due || `${ym}-01`);
          const nextDate = new Date(baseMs + 7 * 86400000);
          nextDue = `${nextDate.getUTCFullYear()}-${String(nextDate.getUTCMonth() + 1).padStart(2, '0')}-${String(nextDate.getUTCDate()).padStart(2, '0')}`;
        } else {
          const step = cycle === 'QUARTERLY' ? 3 : cycle === 'YEARLY' ? 12 : 1;
          const nextYm = shiftMonth(ym, step);
          const dayNum = Math.min(daysInYearMonth(nextYm), Math.max(1, Number(p.day || String(p.due || '01').slice(8, 10) || 1)));
          nextDue = `${nextYm}-${String(dayNum).padStart(2, '0')}`;
        }
      }
      ruleMap.set(p.id, {
        id: p.id,
        name: p.name,
        amount: amt,
        kind: p.kind || 'other',
        repeat: cycle !== 'ONCE',
        cycle,
        planDirection: p.planDirection || 'EXPENSE',
        starts: p.starts || p.due || `${ym}-01`,
        day: p.day || Number(String(p.due || '01').slice(8, 10)) || 1,
        remindDays: p.remindDays ?? null,
        remindAt: p.remindAt || '09:00',
        autoRecord: Boolean(p.autoRecord),
        autoMode: p.autoMode || (p.autoRecord ? 'CONFIRM_BANNER' : 'MANUAL'),
        holidayShift: p.holidayShift || 'NONE',
        accountId: Number(p.accountId || 0),
        accountName: p.accountName || null,
        billCategory: billCategoryFor(p.kind, isIncome ? 'INCOME' : 'EXPENSE'),
        monthlyEquivCents: monthly,
        yearlyEquivCents: yearly,
        nextDueDate: nextDue,
        daysUntilNextDue: nextDue ? Math.round((Date.parse(nextDue) - Date.parse(today)) / 86400000) : null,
        paidCount: p.paid ? 1 : 0,
        totalPaidCents: p.paid ? Number(p.paidAmount || amt) : 0,
        ruleActive: true,
      });
    }
    const rules = [...ruleMap.values()];
    const recurringExp = rules.filter(r => r.cycle !== 'ONCE' && r.planDirection !== 'INCOME');
    const recurringInc = rules.filter(r => r.cycle !== 'ONCE' && r.planDirection === 'INCOME');
    const monthlyExpenseCents = recurringExp.reduce((s, r) => s + r.monthlyEquivCents, 0);
    const subscriptions = plans.subscriptions || {
      monthlyExpenseCents,
      dailyExpenseCents: Math.round(monthlyExpenseCents / 30),
      monthlyIncomeCents: recurringInc.reduce((s, r) => s + r.monthlyEquivCents, 0),
      recurringExpenseCount: recurringExp.length,
      recurringIncomeCount: recurringInc.length,
    };

    return {
      ok: true,
      month: ym,
      payments,
      subscriptions,
      rules,
      historyByPlan: {},
    };
  }

  function loadHubData(ym) {
    const b = bridgeObj();
    const book = activeBookDbName();
    ui.book = book;
    ui.error = '';

    try {
      if (b && typeof b.planPaymentHub === 'function') {
        const res = JSON.parse(b.planPaymentHub(book, ym));
        if (!res?.ok) throw Error(res?.error || '读取缴费订阅失败');
        ui.hubData = res;
      } else {
        ui.hubData = buildFallbackHubData(ym);
      }
    } catch (err) {
      ui.hubData = null;
      ui.sentinelData = null;
      ui.error = err.message || '读取缴费计划失败，请重试';
      return false;
    }

    ui.sentinelData = null;
    if (b && typeof b.subscriptionSentinelOverview === 'function') {
      try {
        const res = JSON.parse(b.subscriptionSentinelOverview(ym));
        if (res?.ok) ui.sentinelData = res;
      } catch (_) {}
    }
    return true;
  }

  function bindChrome() {
    const backBtn = el('payment-plans-back');
    const todayBtn = el('payment-plans-today');
    const addBtn = el('payment-plans-add');
    if (backBtn && !backBtn._ppBound) {
      backBtn._ppBound = true;
      backBtn.onclick = () => back();
    }
    if (todayBtn && !todayBtn._ppBound) {
      todayBtn._ppBound = true;
      todayBtn.onclick = () => {
        ui.month = currentMonthIso();
        if (typeof selectedPaymentMonth !== 'undefined') selectedPaymentMonth = ui.month;
        renderPage();
        if (typeof remember === 'function') remember();
      };
    }
    if (addBtn && !addBtn._ppBound) {
      addBtn._ppBound = true;
      addBtn.onclick = () => {
        if (typeof editPayment === 'function') editPayment();
      };
    }
  }

  function syncChromeState() {
    const todayBtn = el('payment-plans-today');
    if (todayBtn) {
      todayBtn.hidden = ui.month === currentMonthIso() || !ui.hubData;
    }
  }

  function buildCompletionRing(paidCount, totalCount, paidAmt, totalAmt) {
    const r = 32;
    const circ = 2 * Math.PI * r;
    if (totalCount === 0) {
      return `
        <svg class="pp-ring-svg" viewBox="0 0 84 84" aria-hidden="true">
          <circle cx="42" cy="42" r="${r}" fill="none" stroke="var(--t2-track)" stroke-width="7.5" stroke-dasharray="4 4"/>
          <text x="42" y="40" text-anchor="middle" class="pp-ring-main">—</text>
          <text x="42" y="53" text-anchor="middle" class="pp-ring-sub">待规划</text>
        </svg>`;
    }
    const allDone = paidCount === totalCount;
    const ratio = totalAmt > 0 ? Math.min(1, Math.max(0, paidAmt / totalAmt)) : (paidCount / totalCount);
    const drawLen = paidCount > 0 ? Math.max(4, ratio * circ) : 0;
    const pct = allDone ? 100 : Math.round(ratio * 100);
    return `
      <svg class="pp-ring-svg" viewBox="0 0 84 84" aria-hidden="true">
        <defs>
          <linearGradient id="pp-ring-coral" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" style="stop-color:#ffa062"/>
            <stop offset="100%" style="stop-color:#fa6552"/>
          </linearGradient>
          <linearGradient id="pp-ring-mint" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" style="stop-color:#4cc793"/>
            <stop offset="100%" style="stop-color:#2b9b6d"/>
          </linearGradient>
        </defs>
        <g transform="rotate(-90 42 42)">
          <circle cx="42" cy="42" r="${r}" fill="none" stroke="var(--t2-track)" stroke-width="7.5"/>
          ${drawLen > 0 ? `<circle cx="42" cy="42" r="${r}" fill="none" stroke="url(#${allDone ? 'pp-ring-mint' : 'pp-ring-coral'})" stroke-width="7.5" stroke-linecap="round" stroke-dasharray="${drawLen.toFixed(2)} ${circ.toFixed(2)}"/>` : ''}
        </g>
        <text x="42" y="39" text-anchor="middle" class="pp-ring-main${allDone ? ' is-mint' : ''}">${allDone ? '已清' : `${pct}%`}</text>
        <text x="42" y="52" text-anchor="middle" class="pp-ring-sub">${paidCount}/${totalCount}笔</text>
      </svg>`;
  }

  function buildMonthAxis(payments, ym, today) {
    if (!payments.length) return '';
    const dim = daysInYearMonth(ym);
    const todayYm = today.slice(0, 7);
    const todayDay = Number(today.slice(8, 10));
    const showToday = ym === todayYm;

    const byDay = new Map();
    for (const p of payments) {
      const day = Math.min(dim, Math.max(1, Number(String(p.due || '').slice(8, 10)) || 1));
      if (!byDay.has(day)) byDay.set(day, []);
      byDay.get(day).push(p);
    }

    const pctForDay = d => Math.min(96, Math.max(4, ((d - 0.5) / dim) * 100));
    const pinsHtml = [...byDay.entries()].map(([day, list]) => {
      const unpaid = list.filter(item => !item.paid);
      const target = unpaid[0] || list[0];
      let cls = 'is-paid';
      if (unpaid.some(item => item.due < today)) cls = 'is-overdue';
      else if (unpaid.some(item => item.planDirection !== 'INCOME')) cls = 'is-pending';
      else if (unpaid.length > 0) cls = 'is-income';
      const period = target.periodKey || String(target.due || '').slice(0, 7);
      const label = list.length > 1 ? `${day}日 ${list.length} 笔计划` : `${day}日 ${target.name}`;
      return `<button type="button" class="pp-axis-dot ${cls}" style="left:${pctForDay(day).toFixed(2)}%" data-pp-open="${target.id}" data-pp-period="${esc(period)}" aria-label="${esc(label)}"></button>`;
    }).join('');

    const todayHtml = showToday
      ? `<span class="pp-axis-today" style="left:${pctForDay(todayDay).toFixed(2)}%" aria-hidden="true"><em>今</em></span>`
      : '';

    return `
      <div class="pp-axis-block">
        <div class="pp-axis-head">
          <span>账期时间轴</span>
          <span class="pp-axis-keys">
            <b><i class="is-overdue"></i>逾期</b>
            <b><i class="is-pending"></i>待缴</b>
            <b><i class="is-paid"></i>已缴</b>
          </span>
        </div>
        <div class="pp-axis-rail-wrap">
          <div class="pp-axis-rail">
            ${todayHtml}
            ${pinsHtml}
          </div>
          <div class="pp-axis-ticks">
            <span>1日</span>
            <span>15日</span>
            <span>${dim}日</span>
          </div>
        </div>
      </div>`;
  }

  function buildCockpitCard(data) {
    const payments = Array.isArray(data.payments) ? data.payments : [];
    const subs = data.subscriptions || {};
    const today = todayIso();
    const ym = ui.month;
    const yearNum = Number(ym.slice(0, 4));
    const monthNum = Number(ym.slice(5, 7));

    const pending = payments.filter(p => !p.paid);
    const paid = payments.filter(p => p.paid);
    const pendingExp = pending.filter(p => p.planDirection !== 'INCOME');
    const paidExp = paid.filter(p => p.planDirection !== 'INCOME');
    const pendingInc = pending.filter(p => p.planDirection === 'INCOME');

    const pendingExpCents = pendingExp.reduce((s, p) => s + Number(p.amount || 0), 0);
    const paidExpCents = paidExp.reduce((s, p) => s + Number(p.paidAmount || p.amount || 0), 0);
    const pendingIncCents = pendingInc.reduce((s, p) => s + Number(p.amount || 0), 0);
    const totalExpPlanned = pendingExpCents + paidExpCents;

    const overdueCount = pending.filter(p => p.due && p.due < today).length;
    const soonCount = pending.filter(p => {
      if (!p.due || p.due < today) return false;
      const d = Math.round((Date.parse(p.due) - Date.parse(today)) / 86400000);
      return d >= 0 && d <= 5;
    }).length;

    let badgeTone = 'is-sky';
    let badgeText = '周期管家';
    if (payments.length > 0 && pending.length === 0) {
      badgeTone = 'is-mint';
      badgeText = '本月已清 ✓';
    } else if (overdueCount > 0) {
      badgeTone = 'is-peach';
      badgeText = `${overdueCount}笔已逾期`;
    } else if (soonCount > 0) {
      badgeTone = 'is-butter';
      badgeText = `${soonCount}笔临近到期`;
    } else if (pending.length > 0) {
      badgeTone = 'is-butter';
      badgeText = `待核销 ${pending.length} 笔`;
    }

    let heroKicker = '本月待缴支出';
    let heroCents = pendingExpCents;
    let heroSign = '';
    if (pendingExpCents === 0 && paidExpCents > 0) {
      heroKicker = '本月已缴支出';
      heroCents = paidExpCents;
    } else if (pendingExpCents === 0 && paidExpCents === 0 && pendingIncCents > 0) {
      heroKicker = '本月待收固定入账';
      heroCents = pendingIncCents;
      heroSign = '+';
    }

    const subParts = [];
    if (paidExpCents > 0 || pendingExp.length > 0) {
      subParts.push(`已缴 ${fmtCompactYuan(paidExpCents)}`);
    }
    subParts.push(`共 ${payments.length} 笔`);
    if (pendingIncCents > 0 && heroKicker !== '本月待收固定入账') {
      subParts.push(`<span class="pp-sub-income">待收 +${fmtCompactYuan(pendingIncCents)}</span>`);
    }

    const bookChip = isNonDefaultBook() && activeBookName()
      ? `<span class="pp-book-chip">${esc(activeBookName())}</span>`
      : '';

    const recExpCount = Number(subs.recurringExpenseCount || 0);
    const recIncCount = Number(subs.recurringIncomeCount || 0);
    const monthlyExp = Number(subs.monthlyExpenseCents || 0);
    const dailyExp = Number(subs.dailyExpenseCents || 0);
    const monthlyInc = Number(subs.monthlyIncomeCents || 0);

    let stubSub = '设置每月/季/年固定扣款折算';
    let stubVal = '去添加 ›';
    if (recExpCount > 0) {
      stubSub = `${recExpCount}项支出${recIncCount > 0 ? ` · ${recIncCount}项收入` : ''} · 日均${fmtCompactYuan(dailyExp)}`;
      stubVal = `月均 ${fmtCompactYuan(monthlyExp)} ›`;
    } else if (recIncCount > 0) {
      stubSub = `${recIncCount} 项固定收入`;
      stubVal = `月均 +${fmtCompactYuan(monthlyInc)} ›`;
    }

    const alerts = (ui.sentinelData?.alerts || []).slice(0, 2);
    const sentinelHtml = alerts.length ? `
      <div class="pp-sentinel-strip">
        ${alerts.map(a => {
          const isHike = a.alertType === 'PRICE_HIKE';
          return `
            <div class="pp-sentinel-row${isHike ? ' is-hike' : ''}">
              <span class="pp-sentinel-copy">
                <b>${isHike ? '扣款涨价' : '已防重匹配'} · ${esc(a.planName)}</b>
                <small>${isHike ? `原 ${fmtCompactYuan(a.expectedCents)} → 实扣 ${fmtCompactYuan(a.actualCents)}` : `已关联账单 ${fmtCompactYuan(a.actualCents)}`}</small>
              </span>
              <button type="button" class="pp-sentinel-dismiss" data-pp-dismiss-alert="${a.id}">知道了</button>
            </div>`;
        }).join('')}
      </div>` : '';

    return `
      <section class="pp-cockpit-card" aria-label="本月缴费账期总览">
        <div class="pp-cockpit-top">
          <div class="pp-cockpit-bar">
            <div class="pp-month-nav" role="group" aria-label="切换账期月份">
              <button type="button" class="pp-nav-arrow" id="pp-prev-month" aria-label="上个月"${ym <= '2000-01' ? ' disabled' : ''}>‹</button>
              <button type="button" class="pp-month-title" id="pp-pick-month" aria-haspopup="dialog" aria-label="选择月份，当前 ${yearNum}年${monthNum}月">
                <span>${yearNum}年${monthNum}月</span>${chevronDownSvg()}
              </button>
              <button type="button" class="pp-nav-arrow" id="pp-next-month" aria-label="下个月"${ym >= '2100-12' ? ' disabled' : ''}>›</button>
              ${bookChip}
            </div>
            <span class="pp-health-tag ${badgeTone}"><i></i>${esc(badgeText)}</span>
          </div>
          <div class="pp-cockpit-stage">
            <div class="pp-hero-copy">
              <span class="pp-hero-kicker">${esc(heroKicker)}</span>
              <strong class="pp-hero-amount${heroSign ? ' is-income' : ''}${fmtMoney(heroCents).length > 9 ? ' is-long' : ''}">${fmtSplitYuanHtml(heroCents, heroSign)}</strong>
              <p class="pp-hero-sub">${subParts.join(' · ')}</p>
            </div>
            <div class="pp-gauge-tray">
              ${buildCompletionRing(paid.length, payments.length, paidExpCents, totalExpPlanned)}
            </div>
          </div>
          ${buildMonthAxis(payments, ym, today)}
        </div>
        <button type="button" class="pp-ticket-stub" id="pp-stub-jump">
          <span class="pp-stub-left">
            <span class="pp-stub-emblem" aria-hidden="true">${kindIconHtml(recExpCount > 0 ? 'subscription' : 'other')}</span>
            <span class="pp-stub-copy">
              <strong>固定周期折算</strong>
              <small>${esc(stubSub)}</small>
            </span>
          </span>
          <span class="pp-stub-val">${esc(stubVal)}</span>
        </button>
        ${sentinelHtml}
      </section>`;
  }

  function paymentRowHtml(p, today) {
    const isIncome = p.planDirection === 'INCOME';
    const cycle = String(p.cycle || (p.repeat ? 'MONTHLY' : 'ONCE')).toUpperCase();
    const cycleTag = cycle !== 'MONTHLY' ? (CYCLE_LABELS[cycle] || '') : '';
    const dm = dueMeta(p.due, today, isIncome);
    const periodAttr = esc(p.periodKey || String(p.due || '').slice(0, 7));

    let tagHtml = '';
    if (!p.paid) {
      if (dm.key === 'overdue' || dm.key === 'today') {
        tagHtml = `<span class="pp-badge is-${dm.tone}">${esc(dm.short)}</span>`;
      } else if (dm.key === 'soon') {
        tagHtml = `<span class="pp-badge is-butter">${esc(dm.short)}</span>`;
      } else if (cycleTag) {
        tagHtml = `<span class="pp-badge is-neutral">${esc(cycleTag)}</span>`;
      }
    } else if (cycleTag) {
      tagHtml = `<span class="pp-badge is-neutral">${esc(cycleTag)}</span>`;
    }

    let metaLine = '';
    const shiftText = p.effectiveDue && p.effectiveDue !== p.due
      ? `${p.holidayShift === 'PREV_WORKDAY' ? '提前' : '顺延'}至 ${fmtShortDate(p.effectiveDue)}`
      : '';
    if (p.paid) {
      const paidIso = typeof window.localTime === 'function' ? window.localTime(p.paidAt).slice(0, 10) : '';
      const paidDateStr = paidIso ? fmtShortDate(paidIso) : fmtShortDate(p.due);
      const statusVerb = p.queueStatus === 'AUTO_POSTED' ? '自动入账' : p.recorded ? '入账' : (isIncome ? '已收' : '已缴');
      metaLine = `${paidDateStr}${statusVerb}${p.accountName ? ' · ' + esc(p.accountName) : ''}`;
    } else {
      const dueStr = fmtShortDate(p.due);
      const modeStr = p.autoMode === 'AUTO_POST'
        ? '静默直入'
        : p.autoMode === 'CONFIRM_BANNER'
          ? '横幅待确认'
          : (p.autoRecord ? '自动记账' : (dm.days >= 0 && dm.days <= 7 ? dm.detail : (isIncome ? '待入账' : '待核销')));
      if (p.accountName) {
        metaLine = `${dueStr}${shiftText ? '（' + shiftText + '）' : ''} · ${esc(p.accountName)} · ${modeStr}`;
      } else {
        metaLine = `${dueStr}${shiftText ? '（' + shiftText + '）' : ''} · ${modeStr}`;
      }
    }

    const displayAmt = p.paid ? Number(p.paidAmount || p.amount || 0) : Number(p.amount || 0);
    const actionPill = p.paid
      ? `<span class="pp-row-pill is-done">${isIncome ? '已收 ✓' : '已缴 ✓'}</span>`
      : `<span class="pp-row-pill is-cta${isIncome ? ' is-income' : ''}">${isIncome ? '入账' : '核销'}</span>`;

    return `
      <button type="button" class="pp-row${p.paid ? ' is-done' : ''}${isIncome ? ' is-income' : ''}" data-pp-open="${p.id}" data-pp-period="${periodAttr}"
        aria-label="${esc(p.name)}，${p.paid ? (isIncome ? '已收' : '已缴') : (isIncome ? '确认入账' : '确认已缴')}" aria-haspopup="dialog">
        ${kindIconHtml(p.kind)}
        <span class="pp-row-copy">
          <span class="pp-row-title"><b>${esc(p.name)}</b>${tagHtml}</span>
          <small>${metaLine}</small>
        </span>
        <span class="pp-row-side">
          <strong>${isIncome ? '+' : ''}¥${esc(fmtMoney(displayAmt))}</strong>
          ${actionPill}
        </span>
      </button>`;
  }

  function buildEmptyStage(copyTitle, copySub) {
    return `
      <div class="pp-empty-stage">
        <img class="pp-empty-art" src="${assetsRoot()}plan-calendar.webp" alt="" decoding="async" draggable="false"/>
        <h3>${esc(copyTitle)}</h3>
        <p>${esc(copySub)}</p>
        <div class="pp-preset-chips">
          ${QUICK_PRESETS.map(item => `
            <button type="button" class="pp-preset-chip" data-pp-preset="${esc(item.kind)}">
              <span aria-hidden="true">${item.emoji}</span><span>${esc(item.label)}</span>
            </button>`).join('')}
        </div>
        <button type="button" class="pp-slim-cta" id="pp-empty-new">＋ 新建缴费计划</button>
      </div>`;
  }

  function buildMonthSheet(data) {
    const payments = Array.isArray(data.payments) ? data.payments : [];
    const today = todayIso();

    if (!payments.length) {
      return `
        <section class="pp-ledger-sheet" aria-label="本月账期明细">
          ${buildEmptyStage('本月暂无缴费账期', '记下房租、水电气、话费或连续订阅，到期前准时提醒')}
        </section>`;
    }

    const pending = payments.filter(p => !p.paid);
    const paid = payments.filter(p => p.paid);
    const filterTabs = (pending.length > 0 && paid.length > 0) || payments.length >= 4
      ? `<div class="pp-filter-pills" role="group" aria-label="筛选账期状态">
          <button type="button" data-pp-mfilter="all" aria-pressed="${ui.monthFilter === 'all'}">全部 ${payments.length}</button>
          <button type="button" data-pp-mfilter="pending" aria-pressed="${ui.monthFilter === 'pending'}">待核销 ${pending.length}</button>
          <button type="button" data-pp-mfilter="paid" aria-pressed="${ui.monthFilter === 'paid'}">已核销 ${paid.length}</button>
        </div>`
      : `<span class="pp-sheet-count">共 ${payments.length} 笔</span>`;

    const showPending = ui.monthFilter !== 'paid' && pending.length > 0;
    const showPaid = ui.monthFilter !== 'pending' && paid.length > 0;
    let bodyHtml = '';
    if (!showPending && !showPaid) {
      bodyHtml = `<p class="pp-inline-empty">${ui.monthFilter === 'pending' ? '本月账期已全部核销完成' : '本月暂无已核销记录'}</p>`;
    } else {
      if (showPending) {
        bodyHtml += (showPaid || ui.monthFilter === 'all') && paid.length > 0
          ? `<div class="pp-group-label"><span>待核销</span><b>${pending.length} 笔</b></div>`
          : '';
        bodyHtml += `<div class="pp-row-list">${pending.map(p => paymentRowHtml(p, today)).join('')}</div>`;
      }
      if (showPaid) {
        bodyHtml += (showPending || ui.monthFilter === 'all') && pending.length > 0
          ? `<div class="pp-group-label"><span>本月已核销</span><b>${paid.length} 笔</b></div>`
          : '';
        bodyHtml += `<div class="pp-row-list">${paid.map(p => paymentRowHtml(p, today)).join('')}</div>`;
      }
    }

    return `
      <section class="pp-ledger-sheet" aria-label="本月账期明细">
        <div class="pp-sheet-head">
          <h2>本期明细</h2>
          ${filterTabs}
        </div>
        ${bodyHtml}
      </section>`;
  }

  function buildRulesSheet(data) {
    const rules = Array.isArray(data.rules) ? data.rules : [];
    const today = todayIso();

    if (!rules.length) {
      return `
        <section class="pp-ledger-sheet" aria-label="长期订阅与固定规则">
          ${buildEmptyStage('还没有固定缴费或订阅计划', '添加周期扣款或固定收入后，这里会自动折算月均与年支出')}
        </section>`;
    }

    const recurringExp = rules.filter(r => r.cycle !== 'ONCE' && r.planDirection !== 'INCOME');
    const totalMonthlyExp = recurringExp.reduce((s, r) => s + Number(r.monthlyEquivCents || 0), 0);
    const totalYearlyExp = recurringExp.reduce((s, r) => s + Number(r.yearlyEquivCents || 0), 0);

    let structureHtml = '';
    if (totalMonthlyExp > 0) {
      const byCat = new Map();
      for (const r of recurringExp) {
        const cat = r.billCategory || '其他';
        byCat.set(cat, (byCat.get(cat) || 0) + Number(r.monthlyEquivCents || 0));
      }
      const entries = [...byCat.entries()].sort((a, b) => b[1] - a[1]);
      structureHtml = `
        <div class="pp-cat-summary">
          <div class="pp-cat-head">
            <span>固定支出构成 · 月均 ${fmtCompactYuan(totalMonthlyExp)}</span>
            <strong>预计年支 ${fmtCompactYuan(totalYearlyExp)}</strong>
          </div>
          <div class="pp-cat-bar" aria-hidden="true">
            ${entries.map(([cat, amt]) => `<span class="is-${CAT_TONE[cat] || 'butter'}" style="inline-size:${Math.max(3, (amt * 100) / totalMonthlyExp).toFixed(2)}%"></span>`).join('')}
          </div>
          <div class="pp-cat-legend">
            ${entries.map(([cat, amt]) => `<span><i class="is-${CAT_TONE[cat] || 'butter'}"></i>${esc(cat)} ${fmtCompactYuan(amt)}</span>`).join('')}
          </div>
        </div>`;
    }

    const recCount = rules.filter(r => r.cycle !== 'ONCE').length;
    const onceCount = rules.length - recCount;
    const shown = rules.filter(r => {
      if (ui.rulesFilter === 'recurring') return r.cycle !== 'ONCE';
      if (ui.rulesFilter === 'once') return r.cycle === 'ONCE';
      return true;
    });

    const headRight = recCount > 0 && onceCount > 0
      ? `<div class="pp-filter-pills" role="group" aria-label="筛选规则周期">
          <button type="button" data-pp-rfilter="all" aria-pressed="${ui.rulesFilter === 'all'}">全部 ${rules.length}</button>
          <button type="button" data-pp-rfilter="recurring" aria-pressed="${ui.rulesFilter === 'recurring'}">周期 ${recCount}</button>
          <button type="button" data-pp-rfilter="once" aria-pressed="${ui.rulesFilter === 'once'}">单次 ${onceCount}</button>
        </div>`
      : `<span class="pp-sheet-count">共 ${rules.length} 项</span>`;

    const rowsHtml = shown.map(r => {
      const isIncome = r.planDirection === 'INCOME';
      const cycleStr = cycleText(r);
      const dm = r.nextDueDate ? dueMeta(r.nextDueDate, today, isIncome) : null;
      let nextStr = r.nextDueDate ? `下期 ${fmtShortDate(r.nextDueDate)}` : '已完成';
      if (dm && dm.days < 0) nextStr = isIncome ? `待入账 ${fmtShortDate(r.nextDueDate)}` : `${fmtShortDate(r.nextDueDate)} · 逾期${Math.abs(dm.days)}天`;
      else if (dm && dm.days === 0) nextStr = `今天到期 (${fmtShortDate(r.nextDueDate)})`;
      else if (dm && dm.days <= 7) nextStr = `下期${fmtShortDate(r.nextDueDate)} · ${dm.short}`;
      const equivStr = r.cycle !== 'ONCE' && r.cycle !== 'MONTHLY' && r.monthlyEquivCents > 0
        ? `折${fmtCompactYuan(r.monthlyEquivCents)}/月`
        : r.autoMode === 'AUTO_POST'
          ? '静默直入'
          : r.autoMode === 'CONFIRM_BANNER'
            ? '待确认入账'
            : r.autoRecord ? '自动记账' : `${r.paidCount || 0}期已缴`;

      return `
        <button type="button" class="pp-row${isIncome ? ' is-income' : ''}" data-pp-rule="${r.id}" aria-label="${esc(r.name)}，${esc(cycleStr)}，${fmtCompactYuan(r.amount)}" aria-haspopup="dialog">
          ${kindIconHtml(r.kind)}
          <span class="pp-row-copy">
            <span class="pp-row-title"><b>${esc(r.name)}</b><span class="pp-badge is-${isIncome ? 'mint' : 'neutral'}">${esc(cycleStr)}</span></span>
            <small>${esc(nextStr)}${r.accountName ? ' · ' + esc(r.accountName) : ''}</small>
          </span>
          <span class="pp-row-side">
            <strong>${isIncome ? '+' : ''}¥${esc(fmtMoney(r.amount))}</strong>
            <span class="pp-rule-equiv">${esc(equivStr)}</span>
          </span>
        </button>`;
    }).join('');

    return `
      <section class="pp-ledger-sheet" aria-label="全部固定计划与订阅">
        <div class="pp-sheet-head">
          <h2>订阅与规则</h2>
          ${headRight}
        </div>
        ${structureHtml}
        <div class="pp-row-list">${rowsHtml}</div>
      </section>`;
  }

  function renderPage() {
    const body = el('payment-plans-body');
    if (!body) return;
    bindChrome();
    if (!VALID_MONTH.test(ui.month)) ui.month = currentMonthIso();
    loadHubData(ui.month);
    syncChromeState();

    if (ui.error || !ui.hubData) {
      body.innerHTML = `
        <section class="pp-ledger-sheet" role="alert">
          <div class="pp-empty-stage">
            <h3>无法读取缴费计划</h3>
            <p>${esc(ui.error || '请稍后重试')}</p>
            <button type="button" class="pp-slim-cta" id="pp-retry-load">重试</button>
          </div>
        </section>`;
      el('pp-retry-load')?.addEventListener('click', () => renderPage());
      return;
    }

    const data = ui.hubData;
    const payments = Array.isArray(data.payments) ? data.payments : [];
    const rules = Array.isArray(data.rules) ? data.rules : [];
    const unpaidCount = payments.filter(p => !p.paid).length;

    const segHtml = `
      <div class="pp-seg-bar" role="tablist" aria-label="缴费计划视图切换">
        <button type="button" role="tab" aria-selected="${ui.tab === 'month'}" data-pp-tab="month">
          本月账期${unpaidCount > 0 ? ` <i>${unpaidCount}</i>` : (payments.length > 0 ? ` <i>${payments.length}</i>` : '')}
        </button>
        <button type="button" role="tab" aria-selected="${ui.tab === 'rules'}" data-pp-tab="rules">
          长期订阅${rules.length > 0 ? ` <i>${rules.length}</i>` : ''}
        </button>
      </div>`;

    const sheetHtml = ui.tab === 'rules' ? buildRulesSheet(data) : buildMonthSheet(data);
    body.innerHTML = `${buildCockpitCard(data)}${segHtml}${sheetHtml}`;
    bindBodyEvents(body);
  }

  function bindBodyEvents(body) {
    el('pp-prev-month')?.addEventListener('click', () => {
      ui.month = shiftMonth(ui.month, -1);
      if (typeof selectedPaymentMonth !== 'undefined') selectedPaymentMonth = ui.month;
      renderPage();
      if (typeof remember === 'function') remember();
    });
    el('pp-next-month')?.addEventListener('click', () => {
      ui.month = shiftMonth(ui.month, 1);
      if (typeof selectedPaymentMonth !== 'undefined') selectedPaymentMonth = ui.month;
      renderPage();
      if (typeof remember === 'function') remember();
    });
    el('pp-pick-month')?.addEventListener('click', () => openHubMonthPicker());
    el('pp-stub-jump')?.addEventListener('click', () => {
      const rules = ui.hubData?.rules || [];
      if (!rules.some(r => r.cycle !== 'ONCE')) {
        if (typeof editPayment === 'function') editPayment(null, 'subscription');
        return;
      }
      ui.tab = 'rules';
      renderPage();
      if (typeof remember === 'function') remember();
    });
    el('pp-empty-new')?.addEventListener('click', () => {
      if (typeof editPayment === 'function') editPayment();
    });

    body.querySelectorAll('[data-pp-tab]').forEach(btn => {
      btn.onclick = () => {
        const next = btn.dataset.ppTab;
        if (next && next !== ui.tab) {
          ui.tab = next;
          renderPage();
          if (typeof remember === 'function') remember();
        }
      };
    });
    body.querySelectorAll('[data-pp-mfilter]').forEach(btn => {
      btn.onclick = () => {
        ui.monthFilter = btn.dataset.ppMfilter;
        renderPage();
      };
    });
    body.querySelectorAll('[data-pp-rfilter]').forEach(btn => {
      btn.onclick = () => {
        ui.rulesFilter = btn.dataset.ppRfilter;
        renderPage();
      };
    });
    body.querySelectorAll('[data-pp-preset]').forEach(btn => {
      btn.onclick = () => {
        if (typeof editPayment === 'function') editPayment(null, btn.dataset.ppPreset);
      };
    });
    body.querySelectorAll('[data-pp-dismiss-alert]').forEach(btn => {
      btn.onclick = () => {
        const id = Number(btn.dataset.ppDismissAlert);
        const b = bridgeObj();
        if (b && typeof b.dismissSentinelAlert === 'function') {
          try { b.dismissSentinelAlert(id); } catch (_) {}
        }
        renderPage();
      };
    });
    body.querySelectorAll('[data-pp-open]').forEach(btn => {
      btn.onclick = () => {
        const id = Number(btn.dataset.ppOpen);
        const period = btn.dataset.ppPeriod || '';
        const list = ui.hubData?.payments || [];
        const hit = list.find(p => p.id === id && (p.periodKey || String(p.due || '').slice(0, 7)) === period)
          || list.find(p => p.id === id);
        if (hit) openPaymentSheet(hit);
      };
    });
    body.querySelectorAll('[data-pp-rule]').forEach(btn => {
      btn.onclick = () => {
        const id = Number(btn.dataset.ppRule);
        const rule = (ui.hubData?.rules || []).find(r => r.id === id);
        if (rule) openPaymentSheet(rule, { isRuleView: true });
      };
    });
  }

  function openHubMonthPicker() {
    if (typeof window.showSheet !== 'function' || !window.LedgerThemes?.picker) return;
    window.showSheet('选择缴费月份', window.LedgerThemes.picker('month', {
      forPlans: true,
      scene: 'plans',
      paymentMonth: () => ui.month,
      month: ui.month,
    }));
    const move = delta => {
      const picker = el('month-picker');
      if (picker) picker.value = shiftMonth(picker.value || ui.month, delta);
    };
    el('month-prev')?.addEventListener('click', () => move(-1));
    el('month-next')?.addEventListener('click', () => move(1));
    const apply = el('month-apply');
    if (apply) {
      apply.onclick = () => {
        const val = el('month-picker')?.value || '';
        if (VALID_MONTH.test(val)) {
          ui.month = val;
          if (typeof selectedPaymentMonth !== 'undefined') selectedPaymentMonth = val;
          window.closeSheet?.();
          renderPage();
          if (typeof remember === 'function') remember();
        } else {
          window.notify?.('请选择有效月份');
        }
      };
    }
  }

  function findHistoryForPlan(planId) {
    const map = ui.hubData?.historyByPlan;
    if (map && Array.isArray(map[String(planId)])) return map[String(planId)];
    return [];
  }

  function deletePaymentRule(plan, errorEl, onDone) {
    const b = bridgeObj();
    if (!b || typeof b.savePlan !== 'function') {
      if (errorEl) {
        errorEl.textContent = '请在 Android 应用中删除计划';
        errorEl.hidden = false;
      }
      return;
    }
    const book = activeBookDbName();
    try {
      const res = JSON.parse(b.savePlan('delete-payment', JSON.stringify({ book, id: plan.id })));
      if (!res?.ok) throw Error(res?.error || '删除失败');
    } catch (err) {
      if (errorEl) {
        errorEl.textContent = err.message || '删除失败';
        errorEl.hidden = false;
      }
      return;
    }
    onDone?.();
  }

  function openPaymentSheet(p, opts = {}) {
    if (!p || typeof window.showSheet !== 'function') return;
    const book = activeBookDbName();
    const today = todayIso();
    const isIncome = p.planDirection === 'INCOME';
    const ruleActive = p.ruleActive !== false;
    const isRuleView = Boolean(opts.isRuleView);
    if ((!ui.hubData || ui.book !== book) && bridgeObj()?.planPaymentHub) {
      try {
        loadHubData(String(p.due || '').slice(0, 7) || currentMonthIso());
      } catch (_) {}
    }
    const history = findHistoryForPlan(p.id);
    const billCat = billCategoryFor(p.kind, isIncome ? 'INCOME' : 'EXPENSE');

    // When opened from the 长期订阅 tab, check if there is an unpaid occurrence in the active month or current month.
    const unpaidMatch = isRuleView
      ? (ui.hubData?.payments || []).find(item => item.id === p.id && !item.paid)
      : null;

    const showConfirmForm = !isRuleView && !p.paid;
    const hasFooterEdit = !showConfirmForm && !unpaidMatch && ruleActive;
    const cycleBadge = cycleText(p);

    let statusPillHtml = '';
    if (showConfirmForm) {
      const dm = dueMeta(p.due, today, isIncome);
      const text = dm.days < 0 ? dm.detail : dm.days === 0 ? (isIncome ? '今天到账' : '今天到期') : dm.days <= 7 ? dm.detail : (isIncome ? '待入账' : '待核销');
      statusPillHtml = `<span class="pp-badge is-${dm.tone === 'neutral' ? 'butter' : dm.tone}">${esc(text)}</span>`;
    } else if (p.paid) {
      statusPillHtml = `<span class="pp-badge is-mint">${isIncome ? '本期已收 ✓' : '本期已缴 ✓'}</span>`;
    } else if (p.nextDueDate) {
      const dm = dueMeta(p.nextDueDate, today, isIncome);
      statusPillHtml = `<span class="pp-badge is-${dm.days < 0 ? (isIncome ? 'mint' : 'peach') : dm.days <= 5 ? 'butter' : 'sky'}">${dm.days < 0 ? dm.detail : `下期 ${fmtShortDate(p.nextDueDate)}`}</span>`;
    } else {
      statusPillHtml = `<span class="pp-badge is-mint">已完成</span>`;
    }

    const identityBar = `
      <div class="pp-sheet-identity">
        <div class="pp-sheet-id-left">
          ${kindIconHtml(p.kind, 'is-sm')}
          <div class="pp-sheet-badges">
            <span class="pp-badge is-neutral">${esc(cycleBadge)}</span>
            ${statusPillHtml}
          </div>
        </div>
        ${ruleActive && !hasFooterEdit ? `<button type="button" class="pp-sheet-edit-pill" id="payment-edit">${editSvg()}<span>编辑</span></button>` : ''}
      </div>`;

    const deleteConfirmHtml = ruleActive ? `
      <div class="pp-delete-confirm" id="pp-sheet-delete-confirm" hidden>
        <p>删除「${esc(p.name)}」？已核销的账期和历史账单都会保留。</p>
        <div class="pp-delete-confirm-btns">
          <button type="button" id="pp-sheet-delete-cancel">不删了</button>
          <button type="button" class="is-danger" id="pp-sheet-delete-yes">确认删除</button>
        </div>
      </div>` : '';

    if (showConfirmForm) {
      const defaultAmtText = typeof planInputMoney === 'function' ? planInputMoney(p.amount) : fmtMoney(p.amount).replace(/\.00$/, '');
      const recentHtml = history.length ? `
        <div class="pp-sheet-ref">
          <span>近期实${isIncome ? '收' : '缴'}</span>
          <div class="pp-sheet-ref-chips">
            ${history.slice(0, 3).map(h => `<i>${esc(h.periodKey.slice(5))}月 ¥${esc(fmtMoney(h.paidAmount).replace(/\.00$/, ''))}</i>`).join('')}
          </div>
        </div>` : '';

      window.showSheet(p.name, `
        <div class="pp-detail-sheet">
          ${identityBar}
          <form id="payment-confirm-form" class="pp-confirm-form" novalidate>
            <div class="pp-confirm-ticket${isIncome ? ' is-income' : ''}">
              <div class="pp-ticket-meta">
                <span>${esc(fmtShortDate(p.due))}${isIncome ? '应收' : '应缴'} · 计划 ¥${esc(fmtMoney(p.amount))}</span>
                <button type="button" class="pp-reset-amt" id="pp-confirm-reset" hidden>恢复原额</button>
              </div>
              <label class="pp-amt-row" for="plan-amount">
                <span class="pp-amt-label">${isIncome ? '实收金额' : '实缴金额'}</span>
                <span class="pp-amt-input-wrap">
                  <i aria-hidden="true">¥</i>
                  <input id="plan-amount" name="amount" type="text" inputmode="decimal" maxlength="14" value="${esc(defaultAmtText)}" required autocomplete="off"/>
                </span>
              </label>
            </div>
            <div class="pp-sheet-group">
              <label class="pp-sheet-switch-row" for="payment-confirm-record">
                <span class="pp-sheet-row-copy">
                  <b>本期同步记入账单</b>
                  <small>自动归入「${esc(billCat)}」${isIncome ? '收入' : '支出'}</small>
                </span>
                <span class="pp-switch">
                  <input class="sr-only" type="checkbox" id="payment-confirm-record" name="record"${p.autoRecord ? ' checked' : ''}/>
                  <span aria-hidden="true"></span>
                </span>
              </label>
              <div class="pp-sheet-select-row" id="payment-confirm-account-row">
                <span class="pp-sheet-row-label" id="payment-confirm-account-label">${isIncome ? '收款资产' : '扣款资产'}</span>
                <span class="pp-sheet-select-wrap">
                  <select id="payment-confirm-account" name="accountId"></select>
                </span>
              </div>
            </div>
            ${recentHtml}
            <p class="account-field-error" id="pp-sheet-error" role="alert" hidden></p>
            ${deleteConfirmHtml}
            <div class="pp-sheet-actions">
              ${ruleActive ? `<button type="button" class="pp-sheet-trash" id="pp-sheet-delete-btn" aria-label="删除计划">${trashSvg()}</button>` : ''}
              <button type="button" class="pp-sheet-btn-sec" id="payment-confirm-cancel">取消</button>
              <button type="submit" class="pp-sheet-btn-pri${isIncome ? ' is-income' : ''}">${isIncome ? '确认已收' : '确认已缴'}</button>
            </div>
          </form>
        </div>`, 'payment-detail');

      $('sheet').dataset.planBook = book;
      const form = $('payment-confirm-form');
      const f = form.elements;
      const submit = form.querySelector('[type="submit"]');
      const error = $('pp-sheet-error');
      const resetBtn = $('pp-confirm-reset');
      const requestId = bridgeObj()?.newPlanRequest?.() || '';

      if (typeof populatePlanAssets === 'function') populatePlanAssets(f.accountId, p.accountId || 0);
      const syncRecordToggle = () => {
        $('payment-confirm-account-row').hidden = !f.record.checked;
        error.hidden = true;
      };
      f.record.onchange = syncRecordToggle;
      syncRecordToggle();

      const syncAmtReset = () => {
        const cents = typeof savingsCents === 'function' ? savingsCents(f.amount.value) : null;
        if (resetBtn) resetBtn.hidden = cents === null || cents === Number(p.amount);
        error.hidden = true;
      };
      f.amount.addEventListener('input', syncAmtReset);
      if (resetBtn) {
        resetBtn.onclick = () => {
          f.amount.value = defaultAmtText;
          syncAmtReset();
          f.amount.focus();
        };
      }

      if ($('payment-edit')) $('payment-edit').onclick = () => { window.closeSheet?.(false); editPayment(p); };
      $('payment-confirm-cancel').onclick = () => window.closeSheet?.();
      bindSheetDelete(p, error);

      form.onsubmit = async event => {
        event.preventDefault();
        if (submit.disabled) return;
        const amount = typeof savingsCents === 'function' ? savingsCents(f.amount.value) : null;
        if (!amount) {
          error.hidden = false;
          error.textContent = isIncome ? '请输入有效的实收金额' : '请输入有效的实缴金额';
          f.amount.focus();
          return;
        }
        error.hidden = true;
        const periodKey = p.periodKey || String(p.due || '').slice(0, 7);
        try {
          await sendPlanAction(form, requestId, 'paid', {
            book,
            id: p.id,
            month: String(p.due || '').slice(0, 7),
            period: periodKey,
            amount: planInputMoney(amount),
            record: f.record.checked,
            accountId: f.record.checked ? Number(f.accountId.value) : 0,
          });
        } catch (failure) {
          error.hidden = false;
          error.textContent = failure.message;
          submit.textContent = '重试';
          return;
        }
        if (!form.isConnected || !$('sheet').open) return;
        window.closeSheet?.(false);
        refresh();
        if (page === 'payment-plans') renderPage();
        remember();
        notify(isIncome ? '已确认入账' : '已确认缴费');
      };
      return;
    }

    // Paid Receipt OR Rule Overview Mode
    let summaryTicketHtml = '';
    if (p.paid) {
      const paidIso = typeof window.localTime === 'function' ? window.localTime(p.paidAt).slice(0, 10) : '';
      const diffNote = p.paidAmount !== p.amount ? ` · 计划 ¥${esc(fmtMoney(p.amount))}` : '';
      summaryTicketHtml = `
        <div class="pp-receipt-ticket">
          <div class="pp-ticket-meta">
            <span>${esc(paidIso ? fmtShortDate(paidIso) : fmtShortDate(p.due))}${p.recorded ? '已入账' : (isIncome ? '已收' : '已缴')}${diffNote}</span>
            <span>${p.accountName ? esc(p.accountName) : (p.recorded ? '已记入账单' : '未记入账单')}</span>
          </div>
          <div class="pp-receipt-amt">
            <span>实${isIncome ? '收' : '缴'}金额</span>
            <strong>${isIncome ? '+' : ''}¥${esc(fmtMoney(p.paidAmount))}</strong>
          </div>
        </div>`;
    } else {
      const equivLine = p.cycle !== 'ONCE' && p.monthlyEquivCents > 0
        ? `折合月均 ${fmtCompactYuan(p.monthlyEquivCents)} · 年计 ${fmtCompactYuan(p.yearlyEquivCents)}`
        : `${esc(billCat)} · ${p.autoRecord ? '核销自动记账' : '手动核销'}`;
      summaryTicketHtml = `
        <div class="pp-receipt-ticket is-rule">
          <div class="pp-ticket-meta">
            <span>${esc(equivLine)}</span>
            <span>${p.accountName ? esc(p.accountName) : '不关联资产'}</span>
          </div>
          <div class="pp-receipt-amt">
            <span>每期${isIncome ? '应收' : '应缴'}</span>
            <strong>${isIncome ? '+' : ''}¥${esc(fmtMoney(p.amount))}</strong>
          </div>
          ${p.paidCount > 0 ? `<p class="pp-rule-stats">累计已核销 ${p.paidCount} 期 · 共 ¥${esc(fmtMoney(p.totalPaidCents))}</p>` : ''}
        </div>`;
    }

    const historyRowsHtml = history.length ? `
      <div class="pp-sheet-history">
        <div class="pp-sheet-history-head"><span>近期核销记录</span><small>共 ${history.length} 笔</small></div>
        <div class="pp-sheet-history-list">
          ${history.slice(0, 5).map(h => {
            const hDate = typeof window.localTime === 'function' ? fmtShortDate(window.localTime(h.paidAt).slice(0, 10)) : fmtShortDate(h.due);
            const tag = h.recordId ? '<button type="button" class="pp-hist-bill" data-pp-hist-bill="' + h.recordId + '">看账单 ›</button>' : '';
            return `<div class="pp-sheet-history-row">
              <span><b>${esc(h.periodKey)}</b><small>${esc(hDate)}${h.accountName ? ' · ' + esc(h.accountName) : ''}</small></span>
              <span class="pp-hist-right"><strong>${isIncome ? '+' : ''}¥${esc(fmtMoney(h.paidAmount))}</strong>${tag}</span>
            </div>`;
          }).join('')}
        </div>
      </div>` : '';

    const hasBillBtn = !isRuleView && p.paid && p.recordId;
    const footerActions = [];
    if (ruleActive) footerActions.push(`<button type="button" class="pp-sheet-trash" id="pp-sheet-delete-btn" aria-label="删除计划">${trashSvg()}</button>`);
    if (hasBillBtn) {
      footerActions.push(`<button type="button" class="pp-sheet-btn-sec" id="pp-sheet-open-bill">查看账单</button>`);
    } else {
      footerActions.push(`<button type="button" class="pp-sheet-btn-sec" onclick="closeSheet()">关闭</button>`);
    }
    if (unpaidMatch) {
      footerActions.push(`<button type="button" class="pp-sheet-btn-pri${isIncome ? ' is-income' : ''}" id="pp-sheet-confirm-now">${isIncome ? '入账本期' : '核销本期'}</button>`);
    } else if (ruleActive) {
      footerActions.push(`<button type="button" class="pp-sheet-btn-pri" id="pp-sheet-edit-main">编辑规则</button>`);
    }

    window.showSheet(p.name, `
      <div class="pp-detail-sheet">
        ${identityBar}
        ${summaryTicketHtml}
        ${historyRowsHtml}
        <p class="account-field-error" id="pp-sheet-error" role="alert" hidden></p>
        ${deleteConfirmHtml}
        <div class="pp-sheet-actions">
          ${footerActions.join('')}
        </div>
      </div>`, 'payment-detail');

    $('sheet').dataset.planBook = book;
    const error = $('pp-sheet-error');
    if ($('payment-edit')) $('payment-edit').onclick = () => { window.closeSheet?.(false); editPayment(p); };
    if ($('pp-sheet-edit-main')) $('pp-sheet-edit-main').onclick = () => { window.closeSheet?.(false); editPayment(p); };
    if ($('pp-sheet-confirm-now') && unpaidMatch) {
      $('pp-sheet-confirm-now').onclick = () => openPaymentSheet(unpaidMatch);
    }
    if ($('pp-sheet-open-bill') && p.recordId) {
      $('pp-sheet-open-bill').onclick = () => {
        const rid = Number(p.recordId);
        window.closeSheet?.(false);
        openRecord(rid);
      };
    }
    $('sheet-content')?.querySelectorAll('[data-pp-hist-bill]').forEach(btn => {
      btn.onclick = () => {
        const rid = Number(btn.dataset.ppHistBill);
        window.closeSheet?.(false);
        openRecord(rid);
      };
    });
    bindSheetDelete(p, error);
  }

  function bindSheetDelete(p, errorEl) {
    const delBtn = $('pp-sheet-delete-btn');
    const confirmBox = $('pp-sheet-delete-confirm');
    const cancelBtn = $('pp-sheet-delete-cancel');
    const yesBtn = $('pp-sheet-delete-yes');
    if (!delBtn || !confirmBox) return;
    delBtn.onclick = () => {
      confirmBox.hidden = !confirmBox.hidden;
      if (!confirmBox.hidden) cancelBtn?.focus({ preventScroll: true });
    };
    if (cancelBtn) cancelBtn.onclick = () => { confirmBox.hidden = true; };
    if (yesBtn) {
      yesBtn.onclick = () => {
        deletePaymentRule(p, errorEl, () => {
          window.closeSheet?.(false);
          if (typeof refresh === 'function') refresh();
          if (page === 'payment-plans') renderPage();
          if (typeof remember === 'function') remember();
          window.notify?.('已删除缴费计划');
        });
      };
    }
  }

  function renderPlansPreview(payments) {
    const list = el('plan-payments');
    const empty = el('plan-unpaid-empty');
    const subBanner = el('plan-subscription-summary');
    if (subBanner) {
      subBanner.hidden = true;
      subBanner.replaceChildren();
    }
    if (!list || !empty) return;

    const rows = Array.isArray(payments) ? payments : [];
    empty.hidden = rows.length > 0;
    list.hidden = !rows.length;
    if (!rows.length) {
      list.innerHTML = '';
      list._rows = '';
      return;
    }

    const pending = rows.filter(p => !p.paid);
    const paid = rows.filter(p => p.paid);
    const pendingExp = pending.filter(p => p.planDirection !== 'INCOME').reduce((s, p) => s + Number(p.amount || 0), 0);
    const paidExp = paid.filter(p => p.planDirection !== 'INCOME').reduce((s, p) => s + Number(p.paidAmount || p.amount || 0), 0);
    const subs = typeof planOverview === 'function' ? planOverview()?.subscriptions : null;
    const subCount = Number(subs?.recurringExpenseCount || 0);
    const subMonth = Number(subs?.monthlyExpenseCents || 0);

    let headMain = '';
    if (pending.length > 0) {
      headMain = `本月待缴 <strong>${fmtCompactYuan(pendingExp)}</strong>（${pending.length}笔）${paidExp > 0 ? ` · 已缴 ${fmtCompactYuan(paidExp)}` : ''}`;
    } else {
      headMain = `本月已缴 <strong>${fmtCompactYuan(paidExp)}</strong> · 全部结清 ✓`;
    }
    const subSpan = subCount > 0 && subMonth > 0
      ? `<span class="pp-embed-sub">订阅月均 ${fmtCompactYuan(subMonth)}</span>`
      : '';

    const today = todayIso();
    const html = `
      <div class="pp-embed-head">
        <p><span class="pp-embed-main">${headMain}</span>${subSpan}</p>
        <button type="button" class="pp-embed-more" data-pp-open-hub>全部${chevronRightSvg()}</button>
      </div>
      <div class="pp-row-list">
        ${rows.map(p => paymentRowHtml(p, today)).join('')}
      </div>`;

    if (list._rows !== html) {
      list.innerHTML = html;
      list._rows = html;
    }

    list.onclick = event => {
      if (event.target.closest('[data-pp-open-hub]')) {
        open({ month: typeof paymentMonth === 'function' ? paymentMonth() : ui.month, returnPage: 'plans' });
        return;
      }
      const button = event.target.closest('[data-pp-open]');
      if (!button) return;
      const targetId = Number(button.dataset.ppOpen);
      const targetPeriod = button.dataset.ppPeriod || '';
      const hit = rows.find(p => p.id === targetId && (p.periodKey || String(p.due || '').slice(0, 7)) === targetPeriod)
        || rows.find(p => p.id === targetId);
      if (hit) openPaymentSheet(hit);
    };
  }

  function open(opts = {}) {
    const screen = el('payment-plans');
    if (!screen) return false;
    bindChrome();

    const prevPage = typeof page === 'string' ? page : 'home';
    if (opts.returnPage) {
      ui.returnPage = opts.returnPage;
      ui.returnTriggerSelector = rememberTriggerSelector(opts.trigger);
    } else if (prevPage && prevPage !== 'payment-plans') {
      ui.returnPage = prevPage;
      ui.returnTriggerSelector = rememberTriggerSelector(opts.trigger);
    }

    const reqMonth = String(opts.month || '').trim();
    if (VALID_MONTH.test(reqMonth)) ui.month = reqMonth;
    else if (!VALID_MONTH.test(ui.month)) ui.month = currentMonthIso();

    if (opts.tab === 'rules' || opts.tab === 'month') ui.tab = opts.tab;
    else if (!opts.keepTab) ui.tab = 'month';

    if (typeof go === 'function' && prevPage !== 'payment-plans') {
      go('payment-plans', null, false);
    }
    renderPage();
    screen.scrollTop = 0;
    el('payment-plans-title')?.focus({ preventScroll: true });
    if (typeof remember === 'function') remember();
    return true;
  }

  function back() {
    if (el('sheet')?.open) {
      window.closeSheet?.();
      return true;
    }
    const dest = ui.returnPage && ui.returnPage !== 'payment-plans' ? ui.returnPage : 'home';
    const sel = ui.returnTriggerSelector;
    if (typeof go === 'function') go(dest, null, false);
    if (sel) {
      const target = el(dest)?.querySelector(sel) || document.querySelector(sel);
      target?.focus?.({ preventScroll: true });
    } else if (dest === 'home') {
      document.querySelector('[data-service="subscriptions"]')?.focus?.({ preventScroll: true });
    }
    return true;
  }

  function state() {
    return {
      month: ui.month,
      tab: ui.tab,
      monthFilter: ui.monthFilter,
      rulesFilter: ui.rulesFilter,
      returnPage: ui.returnPage,
      returnTriggerSelector: ui.returnTriggerSelector,
    };
  }

  function restore(saved) {
    if (!el('payment-plans')) return;
    ui.month = VALID_MONTH.test(String(saved?.month || '')) ? saved.month : currentMonthIso();
    ui.tab = saved?.tab === 'rules' ? 'rules' : 'month';
    ui.monthFilter = ['all', 'pending', 'paid'].includes(saved?.monthFilter) ? saved.monthFilter : 'all';
    ui.rulesFilter = ['all', 'recurring', 'once'].includes(saved?.rulesFilter) ? saved.rulesFilter : 'all';
    ui.returnPage = saved?.returnPage && saved.returnPage !== 'payment-plans' ? saved.returnPage : 'home';
    ui.returnTriggerSelector = typeof saved?.returnTriggerSelector === 'string' ? saved.returnTriggerSelector : '';
    if (typeof go === 'function') go('payment-plans', null, false);
    renderPage();
  }

  function refresh() {
    if (typeof page === 'string' && page === 'payment-plans') {
      renderPage();
    }
  }

  return {
    open,
    back,
    state,
    restore,
    refresh,
    currentMonth: () => (VALID_MONTH.test(ui.month) ? ui.month : currentMonthIso()),
    setMonth: ym => { if (VALID_MONTH.test(ym)) ui.month = ym; },
    openPaymentSheet,
    deletePaymentRule,
    renderPlansPreview,
  };
})();
