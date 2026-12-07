'use strict';

function themeTwoCashflowCalendarPage(assets) {
  const backIcon = `<svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg>`;
  return `
  <section id="cashflow-calendar" class="screen app cashflow-calendar-page" aria-labelledby="cashflow-calendar-title">
    <header class="cc-header">
      <button type="button" id="cashflow-calendar-back" class="cc-back-btn" aria-label="返回">${backIcon}</button>
      <h1 id="cashflow-calendar-title" tabindex="-1">收支日历</h1>
      <div class="cc-header-side">
        <button type="button" id="cashflow-calendar-today" class="cc-today-btn" hidden>回今日</button>
        <button type="button" id="cashflow-calendar-memory-btn" class="cc-memory-entry-pill" aria-label="打开时光手账">✦ 时光手账</button>
      </div>
    </header>
    <div id="cashflow-calendar-body" class="cc-body"></div>
  </section>`;
}

window.ThemeTwoCalendar = (() => {
  const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];
  const VALID_MONTH = /^(?:20[0-9]{2}|2100)-(?:0[1-9]|1[0-2])$/;
  const VALID_LENSES = ['all', 'zero', 'sched'];

  const ui = {
    month: '',
    selectedDay: 1,
    lens: 'all',
    returnPage: 'home',
    returnTriggerSelector: '',
    calData: null,
    safeData: null,
    stats: null,
    dayState: null,
  };

  function el(id) { return document.getElementById(id); }
  function assetsRoot() { return window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/'; }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function esc(v) {
    if (typeof window.escapeText === 'function') return window.escapeText(v);
    return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function isMasked() {
    try {
      return typeof assetsHidden !== 'undefined' && Boolean(assetsHidden);
    } catch (_) {
      return false;
    }
  }
  function fmtMoney(cents) {
    const abs = Math.abs(Number(cents || 0));
    if (typeof window.money === 'function') return window.money(abs);
    return (abs / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function fmtYuan(cents) {
    const n = Number(cents || 0);
    return `${n < 0 ? '−' : ''}¥${fmtMoney(n)}`;
  }
  function fmtSignedYuan(cents) {
    const n = Number(cents || 0);
    const sign = n > 0 ? '+' : n < 0 ? '−' : '';
    return `${sign}¥${fmtMoney(n)}`;
  }
  function fmtShortYuan(cents) {
    const abs = Math.abs(Number(cents || 0));
    const prefix = Number(cents || 0) < 0 ? '−' : '';
    if (abs >= 1000000) {
      return `${prefix}¥${(abs / 1000000).toFixed(1).replace(/\.0$/, '')}万`;
    }
    if (abs % 100 === 0) {
      return `${prefix}¥${Math.round(abs / 100).toLocaleString('en-US')}`;
    }
    return `${prefix}¥${fmtMoney(abs)}`;
  }
  function fmtSplitYuanHtml(cents, sign = '', symTone = '') {
    if (isMasked()) {
      return `<span class="cc-fig-sym${symTone ? ' ' + symTone : ''}">¥</span><span class="cc-fig-int">•••••</span>`;
    }
    const abs = Math.abs(Number(cents || 0));
    const full = fmtMoney(abs);
    const dot = full.indexOf('.');
    const intPart = dot >= 0 ? full.slice(0, dot) : full;
    const decPart = dot >= 0 ? full.slice(dot) : '';
    const prefix = sign || (Number(cents || 0) < 0 ? '−' : '');
    return `<span class="cc-fig-sym${symTone ? ' ' + symTone : ''}">${prefix}¥</span><span class="cc-fig-int">${esc(intPart)}</span>${decPart ? `<span class="cc-fig-dec">${esc(decPart)}</span>` : ''}`;
  }
  function compactCellMoney(cents, withCompactK = false) {
    if (isMasked()) return '••';
    const yuan = Math.abs(Number(cents || 0)) / 100;
    if (yuan === 0) return '';
    if (yuan >= 10000) return `${(yuan / 10000).toFixed(1).replace(/\.0$/, '')}w`;
    if (yuan >= 1000) {
      return withCompactK
        ? `${(yuan / 1000).toFixed(1).replace(/\.0$/, '')}k`
        : `${Math.round(yuan)}`;
    }
    if (yuan >= 100) return String(Math.round(yuan));
    return Number.isInteger(yuan) ? String(yuan) : yuan.toFixed(1).replace(/\.0$/, '');
  }
  function todayIso() {
    if (typeof window.localTime === 'function') return window.localTime(Date.now()).slice(0, 10);
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }
  function shiftMonth(ym, delta) {
    const [y, m] = String(ym || todayIso().slice(0, 7)).split('-').map(Number);
    const moved = (y - 2000) * 12 + (m - 1) + delta;
    const clamped = Math.max(0, Math.min(1211, moved));
    const ny = 2000 + Math.floor(clamped / 12);
    const nm = (clamped % 12) + 1;
    return `${ny}-${pad2(nm)}`;
  }
  function activeBookLabel() {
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

  function bindChrome() {
    const backBtn = el('cashflow-calendar-back');
    const todayBtn = el('cashflow-calendar-today');
    const memBtn = el('cashflow-calendar-memory-btn');
    if (backBtn && !backBtn._ccBound) {
      backBtn._ccBound = true;
      backBtn.onclick = () => back();
    }
    if (todayBtn && !todayBtn._ccBound) {
      todayBtn._ccBound = true;
      todayBtn.onclick = () => jumpToToday();
    }
    if (memBtn && !memBtn._ccBound) {
      memBtn._ccBound = true;
      memBtn.onclick = () => {
        const activeBook = isNonDefaultBook()
          ? (window.__ledgerBookSnapshot?.activeBookUid || (typeof ledgerView !== 'undefined' ? ledgerView?.summary?.activeBookUid : '') || 'ALL')
          : 'ALL';
        window.ThemeTwoMemoryLane?.open?.({
          bookScope: activeBook || 'ALL',
          includeAllBookBills: Boolean(activeBook && activeBook !== 'ALL' && activeBook !== 'DEFAULT'),
          returnPage: 'cashflow-calendar',
        });
      };
    }
  }

  function syncTodayButton() {
    const btn = el('cashflow-calendar-today');
    if (!btn) return;
    const today = todayIso();
    const todayYm = today.slice(0, 7);
    const todayDay = Number(today.slice(8, 10));
    const onToday = ui.month === todayYm && ui.selectedDay === todayDay && Boolean(ui.calData);
    btn.hidden = onToday;
    btn.textContent = ui.month === todayYm ? '今日' : '本月';
  }

  function rememberTriggerSelector(trigger) {
    if (!trigger || !(trigger instanceof Element)) return '';
    if (trigger.id) return `#${CSS.escape(trigger.id)}`;
    if (trigger.dataset?.service) return `[data-service="${CSS.escape(trigger.dataset.service)}"]`;
    return '';
  }

  function open(targetMonth, trigger = null, targetDay = null, targetLens = null) {
    const screen = el('cashflow-calendar');
    if (!screen) return false;
    bindChrome();

    if (el('monthly-budget-settings')?.open) {
      window.LedgerMonthlyBudget?.back?.(false);
    }

    const prevPage = typeof page === 'string' ? page : 'home';
    if (prevPage && prevPage !== 'cashflow-calendar') {
      ui.returnPage = prevPage;
      ui.returnTriggerSelector = rememberTriggerSelector(trigger);
    }

    const today = todayIso();
    const todayYm = today.slice(0, 7);
    const cleanMonth = VALID_MONTH.test(String(targetMonth || '').trim()) ? String(targetMonth).trim() : todayYm;
    const maxDay = new Date(Number(cleanMonth.slice(0, 4)), Number(cleanMonth.slice(5, 7)), 0).getDate();
    ui.month = cleanMonth;
    ui.lens = VALID_LENSES.includes(targetLens) ? targetLens : 'all';
    ui.selectedDay = Number.isInteger(targetDay) && targetDay >= 1
      ? Math.min(maxDay, targetDay)
      : (cleanMonth === todayYm ? Number(today.slice(8, 10)) : 1);

    if (typeof go === 'function' && prevPage !== 'cashflow-calendar') {
      go('cashflow-calendar', null, false);
    }
    const ok = renderMonth();
    screen.scrollTop = 0;
    el('cashflow-calendar-title')?.focus({ preventScroll: true });
    if (typeof remember === 'function') remember();
    return ok;
  }

  function back() {
    if (el('sheet')?.open) {
      window.closeSheet?.();
      return true;
    }
    const dest = ui.returnPage && ui.returnPage !== 'cashflow-calendar' ? ui.returnPage : 'home';
    const sel = ui.returnTriggerSelector;
    if (typeof go === 'function') go(dest, null, false);
    if (sel) {
      const target = el(dest)?.querySelector(sel) || document.querySelector(sel);
      target?.focus?.({ preventScroll: true });
    } else if (dest === 'home') {
      document.querySelector('[data-service="calendar"]')?.focus?.({ preventScroll: true });
    }
    return true;
  }

  function state() {
    return {
      month: ui.month,
      selectedDay: ui.selectedDay,
      lens: ui.lens,
      returnPage: ui.returnPage,
      returnTriggerSelector: ui.returnTriggerSelector,
    };
  }

  function restore(saved) {
    if (!el('cashflow-calendar')) return;
    const today = todayIso();
    const todayYm = today.slice(0, 7);
    ui.month = VALID_MONTH.test(String(saved?.month || '')) ? saved.month : todayYm;
    ui.lens = VALID_LENSES.includes(saved?.lens) ? saved.lens : 'all';
    ui.selectedDay = Number.isInteger(saved?.selectedDay) && saved.selectedDay >= 1 && saved.selectedDay <= 31
      ? saved.selectedDay
      : (ui.month === todayYm ? Number(today.slice(8, 10)) : 1);
    ui.returnPage = saved?.returnPage && saved.returnPage !== 'cashflow-calendar' ? saved.returnPage : 'home';
    ui.returnTriggerSelector = typeof saved?.returnTriggerSelector === 'string' ? saved.returnTriggerSelector : '';
    bindChrome();
    if (typeof go === 'function') go('cashflow-calendar', null, false);
    renderMonth();
  }

  function jumpToToday() {
    const today = todayIso();
    const todayYm = today.slice(0, 7);
    const todayDay = Number(today.slice(8, 10));
    if (ui.month === todayYm && ui.calData) {
      selectDay(todayDay, true);
    } else {
      ui.month = todayYm;
      ui.selectedDay = todayDay;
      renderMonth();
      if (typeof remember === 'function') remember();
    }
  }

  function chooseCalendarMonth() {
    if (typeof window.showSheet !== 'function' || !window.LedgerThemes?.picker) return;
    window.showSheet('选择日历月份', window.LedgerThemes.picker('month', { forPlans: false, scene: 'calendar', month: ui.month }));
    const input = el('month-picker');
    const prev = el('month-prev');
    const next = el('month-next');
    const apply = el('month-apply');
    if (!input || !apply) return;
    if (prev) prev.onclick = () => { input.value = shiftMonth(input.value || ui.month, -1); };
    if (next) next.onclick = () => { input.value = shiftMonth(input.value || ui.month, 1); };
    apply.onclick = () => {
      const val = String(input.value || '').trim();
      if (!VALID_MONTH.test(val)) {
        window.notify?.('请选择有效月份');
        return;
      }
      window.closeSheet?.();
      if (val !== ui.month) {
        const today = todayIso();
        ui.month = val;
        ui.selectedDay = val === today.slice(0, 7) ? Number(today.slice(8, 10)) : 1;
        renderMonth();
        if (typeof remember === 'function') remember();
      }
    };
  }

  function readHeatmap(ym) {
    const b = window.LedgerNative;
    if (!b || typeof b.calendarCashflowHeatmap !== 'function') {
      return { ok: false, error: '需要 Android 记账服务读取收支日历' };
    }
    try {
      const parsed = JSON.parse(b.calendarCashflowHeatmap(ym));
      return parsed && typeof parsed === 'object' ? parsed : { ok: false, error: '日历数据格式异常' };
    } catch (_) {
      return { ok: false, error: '读取月度收支日历失败，请重试' };
    }
  }

  function readSafeToSpend(ym) {
    const b = window.LedgerNative;
    if (!b || typeof b.safeToSpendOverview !== 'function') return null;
    try {
      const parsed = JSON.parse(b.safeToSpendOverview(ym));
      return parsed?.ok ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function renderError(body, message) {
    ui.calData = null;
    ui.safeData = null;
    ui.stats = null;
    syncTodayButton();
    const assets = assetsRoot();
    body.innerHTML = `
      <section class="cc-error-card" role="alert">
        <img class="cc-error-clay" src="${assets}plan-calendar.webp" alt="" draggable="false" />
        <h2>日历暂时未能展开</h2>
        <p>${esc(message)}</p>
        <button type="button" class="cc-cta-btn" id="cc-retry-month">重新加载</button>
      </section>`;
    el('cc-retry-month').onclick = () => renderMonth();
  }

  function computeMonthStats(data, safeData, ym) {
    const cells = Array.isArray(data.cells) ? data.cells : [];
    const [yStr, mStr] = ym.split('-');
    const yearNum = Number(yStr);
    const monthNum = Number(mStr);

    const totalExp = Number(data.totalExpenseCents || 0);
    const totalInc = Number(data.totalIncomeCents || 0);
    const netCents = totalInc - totalExp;
    const zeroDays = Number(data.zeroSpendDays || 0);
    const elapsedDays = Number(data.elapsedDays || 0);
    const peakDay = typeof data.peakDay === 'number' && data.peakDay >= 1 ? data.peakDay : 0;
    const peakExp = Number(data.peakExpenseCents || 0);
    const upcomingCount = Number(data.upcomingEventCount || 0);

    let totalRecordCount = 0;
    let spendDaysCount = 0;
    let curStreak = 0;
    let curStart = 0;
    let longestStreak = 0;
    let streakStart = 0;
    let streakEnd = 0;
    let zeroCounter = 0;
    const zeroOrdinalByDay = new Map();

    const weekdayBuckets = Array.from({ length: 7 }, (_, idx) => ({
      idx,
      label: WEEKDAYS[idx],
      expCents: 0,
      topDay: 0,
      topDayExp: 0,
    }));

    const allEvents = [];
    let planExpCents = 0;
    let creditExpCents = 0;
    let instExpCents = 0;
    let schedTotalExpCents = 0;
    let schedTotalIncCents = 0;
    let firstPlanDay = 0;
    let firstCreditDay = 0;
    let firstInstDay = 0;

    for (const c of cells) {
      const recCnt = Number(c.recordCount || 0);
      const exp = Number(c.expenseCents || 0);
      totalRecordCount += recCnt;
      if (exp > 0) spendDaysCount += 1;

      if (c.isZeroSpendDay) {
        zeroCounter += 1;
        zeroOrdinalByDay.set(c.day, zeroCounter);
      }

      if (!c.isFuture && elapsedDays > 0) {
        if (c.isZeroSpendDay) {
          if (curStreak === 0) curStart = c.day;
          curStreak += 1;
          if (curStreak > longestStreak) {
            longestStreak = curStreak;
            streakStart = curStart;
            streakEnd = c.day;
          }
        } else {
          curStreak = 0;
        }
      }

      const computedDow = (new Date(yearNum, monthNum - 1, c.day).getDay() + 6) % 7;
      const dowIdx = Number.isInteger(c.dayOfWeek) && c.dayOfWeek >= 1 && c.dayOfWeek <= 7
        ? c.dayOfWeek - 1
        : computedDow;
      const wb = weekdayBuckets[dowIdx];
      if (wb && exp > 0) {
        wb.expCents += exp;
        if (exp > wb.topDayExp) {
          wb.topDayExp = exp;
          wb.topDay = c.day;
        }
      }

      const evs = Array.isArray(c.scheduledEvents) ? c.scheduledEvents : [];
      for (const ev of evs) {
        const amt = Math.max(0, Number(ev.amountCents || 0));
        const dir = ev.direction === 'INCOME' ? 'INCOME' : 'EXPENSE';
        allEvents.push({
          ...ev,
          day: c.day,
          isToday: Boolean(c.isToday),
          isFuture: Boolean(c.isFuture),
          amountCents: amt,
          direction: dir,
        });
        if (dir === 'INCOME') {
          schedTotalIncCents += amt;
        } else {
          schedTotalExpCents += amt;
          if (ev.kind === 'CREDIT_DUE') {
            creditExpCents += amt;
            if (!firstCreditDay) firstCreditDay = c.day;
          } else if (ev.kind === 'INSTALLMENT') {
            instExpCents += amt;
            if (!firstInstDay) firstInstDay = c.day;
          } else {
            planExpCents += amt;
            if (!firstPlanDay) firstPlanDay = c.day;
          }
        }
      }
    }

    const zeroRate = elapsedDays > 0 ? Math.round((zeroDays / elapsedDays) * 100) : 0;

    let hasBudgetSplit = false;
    let budgetCountedExp = totalExp;
    let excludedExp = 0;
    if (safeData && typeof safeData.spentBeforeTodayCents === 'number') {
      hasBudgetSplit = true;
      budgetCountedExp = Math.max(0, Number(safeData.spentBeforeTodayCents || 0) + Number(safeData.todaySpentCents || 0));
      excludedExp = totalExp > budgetCountedExp ? (totalExp - budgetCountedExp) : 0;
    }

    const upcomingFirst = allEvents.find(e => e.isToday || e.isFuture) || allEvents[0] || null;
    const schedJumpDay = upcomingFirst ? upcomingFirst.day : 0;

    return {
      yearNum,
      monthNum,
      totalExp,
      totalInc,
      netCents,
      zeroDays,
      elapsedDays,
      zeroRate,
      peakDay,
      peakExp,
      upcomingCount,
      totalRecordCount,
      spendDaysCount,
      longestStreak,
      streakStart,
      streakEnd,
      zeroOrdinalByDay,
      weekdayBuckets,
      allEvents,
      planExpCents,
      creditExpCents,
      instExpCents,
      schedTotalExpCents,
      schedTotalIncCents,
      firstPlanDay,
      firstCreditDay,
      firstInstDay,
      schedJumpDay,
      hasBudgetSplit,
      budgetCountedExp,
      excludedExp,
    };
  }

  function computeVisualHeat(cell, peakExpenseCents) {
    const exp = Number(cell.expenseCents || 0);
    if (exp <= 0) return 0;
    const nativeHeat = Number(cell.heatLevel || 0);
    const peak = Math.max(exp, Number(peakExpenseCents || 0));
    if (peak < 3000) return exp >= 1500 ? 2 : 1;
    const ratio = exp / peak;
    if (ratio >= 0.6) return 4;
    if (ratio >= 0.25) return Math.max(3, Math.min(3, nativeHeat || 3));
    if (ratio >= 0.08) return 2;
    return 1;
  }

  function primarySchedKind(events) {
    if (!Array.isArray(events) || !events.length) return '';
    if (events.some(e => e.kind === 'CREDIT_DUE')) return 'CREDIT_DUE';
    if (events.some(e => e.kind === 'INSTALLMENT')) return 'INSTALLMENT';
    return 'PLAN';
  }

  function buildCellMarkup(cell, selected, ym, stats, lens) {
    const monthNum = stats.monthNum;
    const events = Array.isArray(cell.scheduledEvents) ? cell.scheduledEvents : [];
    const hasSched = events.length > 0;
    const schedKind = primarySchedKind(events);
    const heat = computeVisualHeat(cell, stats.peakExp);

    let tileTone = 'idle';
    let subHtml = '<span class="cc-cell-sub is-blank" aria-hidden="true"></span>';
    let cornerDotHtml = '';

    if (lens === 'zero') {
      if (cell.isZeroSpendDay) {
        tileTone = 'mint-stamp';
        subHtml = `<span class="cc-cell-sub is-mint-mark">${selected ? '✓清醒' : '✓'}</span>`;
      } else if (cell.isFuture) {
        tileTone = 'future';
      } else if (cell.expenseCents > 0) {
        tileTone = 'dim';
        subHtml = `<span class="cc-cell-sub is-dim">-${esc(compactCellMoney(cell.expenseCents, false))}</span>`;
      } else if (cell.incomeCents > 0) {
        tileTone = 'dim';
        subHtml = `<span class="cc-cell-sub is-dim">+${esc(compactCellMoney(cell.incomeCents, false))}</span>`;
      }
    } else if (lens === 'sched') {
      if (hasSched) {
        if (schedKind === 'CREDIT_DUE') {
          tileTone = 'sched-credit';
          const amt = events.filter(e => e.kind === 'CREDIT_DUE').reduce((s, e) => s + Number(e.amountCents || 0), 0);
          subHtml = `<span class="cc-cell-sub is-butter">${amt > 0 ? '还' + esc(compactCellMoney(amt, true)) : '免还'}</span>`;
        } else if (schedKind === 'INSTALLMENT') {
          tileTone = 'sched-inst';
          const amt = events.filter(e => e.kind === 'INSTALLMENT').reduce((s, e) => s + Number(e.amountCents || 0), 0);
          subHtml = `<span class="cc-cell-sub is-lavender">分${esc(compactCellMoney(amt, true))}</span>`;
        } else if (cell.scheduledExpenseCents > 0) {
          tileTone = 'sched-plan';
          subHtml = `<span class="cc-cell-sub is-sched">待${esc(compactCellMoney(cell.scheduledExpenseCents, true))}</span>`;
        } else {
          tileTone = 'sched-inc';
          subHtml = `<span class="cc-cell-sub is-inc">预${esc(compactCellMoney(cell.scheduledIncomeCents, true))}</span>`;
        }
      } else if (cell.isToday) {
        tileTone = 'today-calm';
        subHtml = '<span class="cc-cell-sub is-dim">无排期</span>';
      } else if (cell.isFuture) {
        tileTone = 'future';
      } else {
        tileTone = 'dim';
      }
    } else {
      // 'all' lens
      if (cell.expenseCents > 0) {
        tileTone = `heat-${heat}`;
        subHtml = `<span class="cc-cell-sub is-exp">-${esc(compactCellMoney(cell.expenseCents, false))}</span>`;
        if (hasSched) cornerDotHtml = '<i class="cc-corner-dot is-sky" aria-hidden="true"></i>';
      } else if (cell.incomeCents > 0) {
        tileTone = 'income';
        subHtml = `<span class="cc-cell-sub is-inc">+${esc(compactCellMoney(cell.incomeCents, false))}</span>`;
        if (hasSched) cornerDotHtml = '<i class="cc-corner-dot is-sky" aria-hidden="true"></i>';
      } else if (hasSched) {
        tileTone = schedKind === 'CREDIT_DUE' ? 'sched-credit' : schedKind === 'INSTALLMENT' ? 'sched-inst' : 'sched-plan';
        if (cell.scheduledExpenseCents > 0) {
          const prefix = schedKind === 'CREDIT_DUE' ? '还' : schedKind === 'INSTALLMENT' ? '分' : '待';
          const cls = schedKind === 'CREDIT_DUE' ? 'is-butter' : schedKind === 'INSTALLMENT' ? 'is-lavender' : 'is-sched';
          subHtml = `<span class="cc-cell-sub ${cls}">${prefix}${esc(compactCellMoney(cell.scheduledExpenseCents, true))}</span>`;
        } else if (cell.scheduledIncomeCents > 0) {
          subHtml = `<span class="cc-cell-sub is-inc">预${esc(compactCellMoney(cell.scheduledIncomeCents, true))}</span>`;
        }
      } else if (cell.isZeroSpendDay) {
        tileTone = 'zero';
        subHtml = '<span class="cc-cell-sub is-zero-dot" aria-hidden="true"><i></i></span>';
      } else if (cell.isFuture) {
        tileTone = 'future';
      }
    }

    const ariaParts = [`${monthNum}月${cell.day}日`];
    if (cell.isToday) ariaParts.push('今天');
    if (cell.expenseCents > 0) ariaParts.push(isMasked() ? '有支出' : `支出${fmtYuan(cell.expenseCents)}`);
    if (cell.incomeCents > 0) ariaParts.push(isMasked() ? '有收入' : `收入${fmtYuan(cell.incomeCents)}`);
    if (cell.isZeroSpendDay && cell.expenseCents === 0) ariaParts.push('零消费日');
    if (hasSched) ariaParts.push(`含${events.length}项待扣或还款排期`);

    return `
      <button type="button"
        class="cc-cell${selected ? ' is-selected' : ''}${cell.isToday ? ' is-today' : ''}"
        data-cal-day="${cell.day}"
        data-tone="${tileTone}"
        aria-pressed="${selected}"
        tabindex="${selected ? '0' : '-1'}"
        aria-label="${esc(ariaParts.join('，'))}">
        ${cornerDotHtml}
        <span class="cc-day-num">${cell.isToday ? '今' : cell.day}</span>
        ${subHtml}
      </button>`;
  }

  function buildStageContentHtml(stats) {
    const assets = assetsRoot();
    const masked = isMasked();
    const safe = ui.safeData;

    if (ui.lens === 'zero') {
      const rateBadge = stats.elapsedDays > 0
        ? `<span class="cc-micro-tag is-mint">达成率 ${stats.zeroRate}%</span>`
        : `<span class="cc-micro-tag is-sky">月份未开启</span>`;
      const streakNote = stats.longestStreak > 0
        ? `<span class="cc-hero-note">最长连守 <b>${stats.longestStreak}天</b></span>`
        : `<span class="cc-hero-note">从今天攒起清醒章</span>`;
      const rangeVal = stats.longestStreak > 0
        ? `${pad2(stats.monthNum)}.${pad2(stats.streakStart)} - ${pad2(stats.monthNum)}.${pad2(stats.streakEnd)}`
        : '待点亮首章';
      const thirdCol = safe?.configured && safe?.isCurrentMonth
        ? `<button type="button" class="cc-ribbon-col is-link" id="cc-stage-safe-jump">
            <span class="cc-ribbon-lbl">今日安心花 <em>›</em></span>
            <strong class="cc-ribbon-val is-mint">${masked ? '¥•••' : fmtYuan(Math.max(0, Number(safe.todayRemainingCents || 0)))}</strong>
          </button>`
        : `<div class="cc-ribbon-col">
            <span class="cc-ribbon-lbl">累计支出</span>
            <strong class="cc-ribbon-val">${masked ? '¥•••' : fmtShortYuan(stats.totalExp)}</strong>
          </div>`;

      return {
        stageTone: 'is-mint-stage',
        heroHtml: `
          <div class="cc-stage-hero">
            <div class="cc-hero-copy">
              <div class="cc-hero-kicker-row">
                <span class="cc-hero-kicker">本月零消费自律达成</span>
                ${rateBadge}
              </div>
              <div class="cc-hero-figure-row">
                <div class="cc-hero-figure is-count">
                  <span class="cc-fig-int is-mint">${stats.zeroDays}</span>
                  <span class="cc-fig-unit"> / ${stats.elapsedDays || 30} ${stats.elapsedDays > 0 ? '已过天数' : '天'}</span>
                </div>
                ${streakNote}
              </div>
            </div>
            <img class="cc-hero-art is-framed" src="${assets}annual-clay-bloom.webp" alt="" draggable="false" />
          </div>
          <div class="cc-stage-ribbon">
            <div class="cc-ribbon-col">
              <span class="cc-ribbon-lbl">连守纪录</span>
              <strong class="cc-ribbon-val is-mint">${esc(rangeVal)}</strong>
            </div>
            <div class="cc-ribbon-col">
              <span class="cc-ribbon-lbl">有开销天数</span>
              <strong class="cc-ribbon-val">${stats.elapsedDays > 0 ? `仅 ${stats.spendDaysCount} 天` : '0 天'}</strong>
            </div>
            ${thirdCol}
          </div>`,
      };
    }

    if (ui.lens === 'sched') {
      const countBadge = stats.allEvents.length > 0
        ? `<span class="cc-micro-tag is-sky">${stats.allEvents.length} 项关注节点</span>`
        : `<span class="cc-micro-tag is-mint">本月零待扣</span>`;
      const primarySchedAmt = stats.schedTotalExpCents > 0 ? stats.schedTotalExpCents : stats.schedTotalIncCents;
      const sideNote = stats.allEvents.length > 0
        ? `<span class="cc-hero-note">${stats.upcomingCount > 0 ? `待到期 <b>${stats.upcomingCount}项</b>` : '本月排期已过'}</span>`
        : `<span class="cc-hero-note">暂无固定扣款提醒</span>`;

      return {
        stageTone: 'is-sky-stage',
        heroHtml: `
          <div class="cc-stage-hero">
            <div class="cc-hero-copy">
              <div class="cc-hero-kicker-row">
                <span class="cc-hero-kicker">本月待扣与还款排期</span>
                ${countBadge}
              </div>
              <div class="cc-hero-figure-row">
                <div class="cc-hero-figure">${fmtSplitYuanHtml(primarySchedAmt, '', 'is-sky')}</div>
                ${sideNote}
              </div>
            </div>
            <img class="cc-hero-art is-framed" src="${assets}credit-cycle-clay.webp" alt="" draggable="false" />
          </div>
          <div class="cc-stage-ribbon">
            <button type="button" class="cc-ribbon-col${stats.firstPlanDay ? ' is-link' : ''}" id="cc-jump-plan-day"${stats.firstPlanDay ? '' : ' disabled'}>
              <span class="cc-ribbon-lbl">待缴订阅${stats.firstPlanDay ? ` <em>${stats.firstPlanDay}日›</em>` : ''}</span>
              <strong class="cc-ribbon-val is-sky">${masked ? '¥•••' : fmtShortYuan(stats.planExpCents)}</strong>
            </button>
            <button type="button" class="cc-ribbon-col${stats.firstCreditDay ? ' is-link' : ''}" id="cc-jump-credit-day"${stats.firstCreditDay ? '' : ' disabled'}>
              <span class="cc-ribbon-lbl">信用卡待还${stats.firstCreditDay ? ` <em>${stats.firstCreditDay}日›</em>` : ''}</span>
              <strong class="cc-ribbon-val is-butter">${masked ? '¥•••' : fmtShortYuan(stats.creditExpCents)}</strong>
            </button>
            <button type="button" class="cc-ribbon-col${stats.firstInstDay ? ' is-link' : ''}" id="cc-jump-inst-day"${stats.firstInstDay ? '' : ' disabled'}>
              <span class="cc-ribbon-lbl">分期应计${stats.firstInstDay ? ` <em>${stats.firstInstDay}日›</em>` : ''}</span>
              <strong class="cc-ribbon-val is-lavender">${masked ? '¥•••' : fmtShortYuan(stats.instExpCents)}</strong>
            </button>
          </div>`,
      };
    }

    // Default 'all' lens
    const peakTag = stats.peakDay && stats.peakExp > 0
      ? `<button type="button" class="cc-micro-tag is-peach is-btn" id="cc-jump-peak" aria-label="跳至峰值 ${stats.peakDay}日">${stats.peakDay}日峰值 ›</button>`
      : '';
    const realSpendTag = !masked && stats.excludedExp > 0
      ? `<span class="cc-micro-tag is-mint">日常实支 ${esc(fmtShortYuan(stats.budgetCountedExp))}</span>`
      : masked
        ? `<span class="cc-micro-tag is-peach">金额已防窥</span>`
        : '';
    const figureSideNote = !masked && stats.excludedExp > 0
      ? `<span class="cc-hero-note">含免计/待报销 ${esc(fmtShortYuan(stats.excludedExp))}</span>`
      : (!masked && stats.elapsedDays > 0 && stats.totalExp > 0
        ? `<span class="cc-hero-note">日均 ${esc(fmtShortYuan(Math.round(stats.totalExp / stats.elapsedDays)))}</span>`
        : '');

    const zeroRibbonHtml = stats.elapsedDays > 0
      ? `<button type="button" class="cc-ribbon-col is-link" id="cc-switch-zero" aria-label="切换至零消费印章历">
          <span class="cc-ribbon-lbl">零消费清醒日 <em>›</em></span>
          <strong class="cc-ribbon-val is-mint">${stats.zeroDays}/${stats.elapsedDays}天 (${stats.zeroRate}%)</strong>
        </button>`
      : `<div class="cc-ribbon-col">
          <span class="cc-ribbon-lbl">月份进度</span>
          <strong class="cc-ribbon-val is-sky">尚未开启</strong>
        </div>`;

    const thirdRibbonHtml = stats.allEvents.length > 0
      ? `<button type="button" class="cc-ribbon-col is-link" id="cc-jump-sched" aria-label="查看待扣排期">
          <span class="cc-ribbon-lbl">待扣排期 <em>${stats.allEvents.length}笔›</em></span>
          <strong class="cc-ribbon-val is-sky">${masked ? '¥•••' : fmtShortYuan(stats.schedTotalExpCents > 0 ? stats.schedTotalExpCents : stats.schedTotalIncCents)}</strong>
        </button>`
      : `<div class="cc-ribbon-col">
          <span class="cc-ribbon-lbl">本月结余</span>
          <strong class="cc-ribbon-val">${masked ? '¥•••' : fmtSignedYuan(stats.netCents)}</strong>
        </div>`;

    return {
      stageTone: '',
      heroHtml: `
        <div class="cc-stage-hero">
          <div class="cc-hero-copy">
            <div class="cc-hero-kicker-row">
              <span class="cc-hero-kicker">本月支出${stats.totalRecordCount > 0 ? ` · ${stats.totalRecordCount}笔` : ''}</span>
              ${peakTag}
              ${realSpendTag}
            </div>
            <div class="cc-hero-figure-row">
              <div class="cc-hero-figure">${fmtSplitYuanHtml(stats.totalExp)}</div>
              ${figureSideNote}
            </div>
          </div>
          <img class="cc-hero-art" src="${assets}plan-calendar.webp" alt="" draggable="false" />
        </div>
        <div class="cc-stage-ribbon">
          <div class="cc-ribbon-col">
            <span class="cc-ribbon-lbl">本月收入</span>
            <strong class="cc-ribbon-val${stats.totalInc > 0 ? ' is-mint' : ''}">${masked ? '¥•••' : fmtShortYuan(stats.totalInc)}</strong>
          </div>
          ${zeroRibbonHtml}
          ${thirdRibbonHtml}
        </div>`,
    };
  }

  function buildFooterHtml(stats) {
    const masked = isMasked();
    const safe = ui.safeData;

    if (ui.lens === 'zero') {
      return `
        <div class="cc-cal-foot">
          <div class="cc-legend-items" aria-hidden="true">
            <span><i class="is-mint-solid"></i>✓ 已盖清醒章 (${stats.zeroDays}枚)</span>
            <span><i class="is-dim-dot"></i>有消费日淡出</span>
          </div>
          <button type="button" class="cc-foot-pill is-mint" id="cc-foot-action">成就勋章 ›</button>
        </div>`;
    }

    if (ui.lens === 'sched') {
      return `
        <div class="cc-cal-foot">
          <div class="cc-legend-items" aria-hidden="true">
            <span><i class="is-sched"></i>待缴计划</span>
            <span><i class="is-butter"></i>信用卡还款</span>
            <span><i class="is-lavender"></i>分期应计</span>
          </div>
          <button type="button" class="cc-foot-pill is-sky" id="cc-foot-action">排期管家 ›</button>
        </div>`;
    }

    const safeLabel = safe?.configured && safe?.isCurrentMonth
      ? `今日安心花 ${masked ? '¥•••' : fmtShortYuan(Math.max(0, Number(safe.todayRemainingCents || 0)))} ›`
      : '预算管家 ›';

    return `
      <div class="cc-cal-foot">
        <div class="cc-legend-items" aria-hidden="true">
          <span><i class="is-zero"></i>零消费</span>
          <span><i class="is-heat-lo"></i><i class="is-heat-hi"></i>支出热力</span>
          <span><i class="is-sched"></i>待扣排期</span>
        </div>
        <button type="button" class="cc-foot-pill is-mint" id="cc-foot-action">${esc(safeLabel)}</button>
      </div>`;
  }

  function buildPulseUpperHtml(stats) {
    const assets = assetsRoot();
    const masked = isMasked();

    // Future month or brand-new 0-elapsed welcome stage
    if (stats.elapsedDays === 0 && stats.totalExp === 0 && stats.totalInc === 0) {
      const schedHint = stats.allEvents.length > 0
        ? `当月已自动排入 ${stats.allEvents.length} 项固定待扣或还款计划（${masked ? '¥•••' : fmtShortYuan(stats.schedTotalExpCents || stats.schedTotalIncCents)}），到日子会温柔提醒你。`
        : '可以提前配置固定缴费订阅提醒，让下月现金流从容有序。';
      return `
        <div class="cc-future-welcome">
          <img class="cc-future-art" src="${assets}plan-jar.webp" alt="" draggable="false" />
          <div class="cc-future-copy">
            <strong>${stats.yearNum}年${stats.monthNum}月尚未拉开序幕</strong>
            <p>${esc(schedHint)}</p>
            <div class="cc-future-actions">
              <button type="button" class="cc-micro-btn is-jelly" id="cc-future-plans">管理固定排期 ›</button>
              <button type="button" class="cc-micro-btn is-well" id="cc-future-today">回本月今天</button>
            </div>
          </div>
        </div>`;
    }

    const maxWk = Math.max(1, ...stats.weekdayBuckets.map(b => b.expCents));
    const barsHtml = stats.weekdayBuckets.map(b => {
      const hasSpend = b.expCents > 0;
      const pct = hasSpend ? Math.max(22, Math.round((b.expCents / maxWk) * 100)) : 14;
      const isPeakWk = hasSpend && b.expCents === maxWk;
      const fillCls = isPeakWk ? 'is-peak' : hasSpend ? 'is-warm' : 'is-mint';
      const tag = b.topDay ? 'button' : 'div';
      const attrs = b.topDay
        ? `type="button" class="cc-wk-col is-clickable" data-jump-day="${b.topDay}" aria-label="周${b.label}累计${masked ? '' : fmtShortYuan(b.expCents)}，跳至${b.topDay}日"`
        : 'class="cc-wk-col"';
      return `<${tag} ${attrs}>
        <span class="cc-wk-track"><span class="cc-wk-fill ${fillCls}" style="height:${pct}%"></span></span>
        <span class="cc-wk-lbl${isPeakWk ? ' is-peak' : ''}">${b.label}</span>
      </${tag}>`;
    }).join('');

    const anchors = [];
    if (stats.allEvents.length > 0 && stats.schedJumpDay > 0) {
      const nextEv = stats.allEvents.find(e => e.day === stats.schedJumpDay) || stats.allEvents[0];
      const evTone = nextEv.kind === 'CREDIT_DUE' ? 'butter' : nextEv.kind === 'INSTALLMENT' ? 'lavender' : 'sky';
      const evLabel = nextEv.kind === 'CREDIT_DUE' ? '还款' : nextEv.kind === 'INSTALLMENT' ? '分期' : '待扣';
      anchors.push(`
        <button type="button" class="cc-quick-anchor is-${evTone}" data-jump-day="${nextEv.day}">
          <span>⚡ ${stats.monthNum}/${pad2(nextEv.day)} ${evLabel}</span>
          <strong>${masked ? '¥•••' : fmtShortYuan(nextEv.amountCents)} ›</strong>
        </button>`);
    }
    if (stats.peakDay && stats.peakExp > 0) {
      anchors.push(`
        <button type="button" class="cc-quick-anchor is-peach" data-jump-day="${stats.peakDay}">
          <span>🔥 ${stats.monthNum}/${pad2(stats.peakDay)} 峰值</span>
          <strong>${masked ? '¥•••' : fmtShortYuan(stats.peakExp)} ›</strong>
        </button>`);
    }
    if (anchors.length < 2 && stats.longestStreak > 0) {
      anchors.push(`
        <button type="button" class="cc-quick-anchor is-mint" data-jump-day="${stats.streakEnd}">
          <span>🌿 最长连守零花</span>
          <strong>${stats.longestStreak}天 ›</strong>
        </button>`);
    }
    if (anchors.length === 0) {
      anchors.push(`
        <button type="button" class="cc-quick-anchor is-mint" id="cc-pulse-open-milestones">
          <span>✦ 软陶成就展柜</span>
          <strong>去看看 ›</strong>
        </button>`);
    }

    const pulseSub = stats.spendDaysCount === 0
      ? '全月零支出'
      : `仅 ${stats.spendDaysCount} 天有支出`;

    return `
      <div class="cc-pulse-grid">
        <div class="cc-pulse-left">
          <div class="cc-pulse-head">
            <b>星期消费脉冲</b>
            <span>${esc(pulseSub)}</span>
          </div>
          <div class="cc-wk-bars">${barsHtml}</div>
        </div>
        <div class="cc-pulse-right">
          ${anchors.slice(0, 2).join('')}
        </div>
      </div>`;
  }

  function renderMonth() {
    const body = el('cashflow-calendar-body');
    if (!body) return false;

    const ym = VALID_MONTH.test(ui.month) ? ui.month : todayIso().slice(0, 7);
    ui.month = ym;
    if (!VALID_LENSES.includes(ui.lens)) ui.lens = 'all';

    const data = readHeatmap(ym);
    if (!data.ok) {
      renderError(body, data.error || '读取收支日历失败');
      return false;
    }

    const cells = Array.isArray(data.cells) ? data.cells : [];
    if (!cells.length) {
      renderError(body, '当月日历数据为空');
      return false;
    }

    ui.calData = data;
    ui.safeData = readSafeToSpend(ym);
    const stats = computeMonthStats(data, ui.safeData, ym);
    ui.stats = stats;

    if (!ui.selectedDay || ui.selectedDay < 1 || ui.selectedDay > cells.length) {
      ui.selectedDay = cells.find(c => c.isToday)?.day || 1;
    }
    syncTodayButton();

    const atMinMonth = ym <= '2000-01';
    const atMaxMonth = ym >= '2100-12';
    const bookChip = isNonDefaultBook() && activeBookLabel()
      ? `<span class="cc-book-chip">${esc(activeBookLabel())}</span>`
      : '';

    const { stageTone, heroHtml } = buildStageContentHtml(stats);
    const offset = Math.max(0, Math.min(6, Number(data.mondayFirstOffset || 0)));
    const leadingPads = Array.from({ length: offset }, () => '<span class="cc-cell-pad" aria-hidden="true"></span>').join('');
    const cellsHtml = cells.map(c => buildCellMarkup(c, c.day === ui.selectedDay, ym, stats, ui.lens)).join('');
    const chevronDown = `<svg class="budget-icon" aria-hidden="true"><use href="${assetsRoot()}budget-icons.svg#chevron-down"/></svg>`;

    const zeroTabLabel = stats.elapsedDays > 0 ? `零消费 ${stats.zeroDays}` : '零消费';
    const schedTabLabel = stats.allEvents.length > 0 ? `排期 ${stats.allEvents.length}` : '排期';

    body.innerHTML = `
      <section class="cc-almanac" aria-label="月度收支活页台历">
        <div class="cc-spiral-rings" aria-hidden="true">
          <span class="cc-spiral-ring"></span>
          <span class="cc-spiral-ring"></span>
        </div>

        <div class="cc-stage${stageTone ? ' ' + stageTone : ''}">
          <div class="cc-stage-top">
            <div class="cc-month-nav" role="group" aria-label="切换月份">
              <button type="button" class="cc-nav-arrow" id="cc-prev-month" aria-label="上个月"${atMinMonth ? ' disabled' : ''}>‹</button>
              <button type="button" class="cc-month-title" id="cc-pick-month" aria-haspopup="dialog" aria-label="选择月份，当前 ${stats.yearNum}年${stats.monthNum}月">
                <span>${stats.yearNum}年${stats.monthNum}月</span>${chevronDown}
              </button>
              <button type="button" class="cc-nav-arrow" id="cc-next-month" aria-label="下个月"${atMaxMonth ? ' disabled' : ''}>›</button>
              ${bookChip}
            </div>

            <div class="cc-lens-track" role="group" aria-label="日历透视视角">
              <button type="button" class="cc-lens-pill${ui.lens === 'all' ? ' is-active' : ''}" data-cc-lens="all" aria-pressed="${ui.lens === 'all'}">全部</button>
              <button type="button" class="cc-lens-pill${ui.lens === 'zero' ? ' is-active-mint' : ''}" data-cc-lens="zero" aria-pressed="${ui.lens === 'zero'}">${esc(zeroTabLabel)}</button>
              <button type="button" class="cc-lens-pill${ui.lens === 'sched' ? ' is-active-sky' : ''}" data-cc-lens="sched" aria-pressed="${ui.lens === 'sched'}">${esc(schedTabLabel)}</button>
            </div>
          </div>

          ${heroHtml}
        </div>

        <div class="cc-perf-seam" aria-hidden="true">
          <span class="cc-notch is-left"></span>
          <div class="cc-perf-line"></div>
          <span class="cc-notch is-right"></span>
        </div>

        <div class="cc-sheet-calendar" aria-labelledby="cashflow-calendar-title">
          <div class="cc-weekdays" aria-hidden="true">
            ${WEEKDAYS.map((w, idx) => `<span${idx >= 5 ? ' class="is-weekend"' : ''}>${w}</span>`).join('')}
          </div>
          <div id="cc-grid" class="cc-grid" data-lens="${ui.lens}" role="grid" aria-label="${stats.yearNum}年${stats.monthNum}月收支月历">
            ${leadingPads}${cellsHtml}
          </div>
          ${buildFooterHtml(stats)}
        </div>
      </section>

      <section id="cc-day-panel" class="cc-day-voucher" aria-live="polite"></section>

      <section class="cc-pulse-dock" aria-label="月度节律脉冲与时光回响">
        <div id="cc-pulse-upper" class="cc-pulse-upper">
          ${buildPulseUpperHtml(stats)}
        </div>
        <div id="cc-pulse-seam" class="cc-pulse-seam" hidden aria-hidden="true"></div>
        <button type="button" id="cc-memory-echo" class="cc-memory-echo" hidden></button>
      </section>`;

    bindBodyEvents(stats);
    renderSelectedDay();
    return true;
  }

  function bindBodyEvents(stats) {
    el('cc-prev-month').onclick = () => stepMonth(-1);
    el('cc-next-month').onclick = () => stepMonth(1);
    el('cc-pick-month').onclick = () => chooseCalendarMonth();

    el('cashflow-calendar-body')?.querySelectorAll('[data-cc-lens]').forEach(btn => {
      btn.onclick = () => switchLens(btn.dataset.ccLens);
    });

    el('cc-jump-peak')?.addEventListener('click', () => selectDay(stats.peakDay, true));
    el('cc-switch-zero')?.addEventListener('click', () => switchLens('zero'));
    el('cc-jump-sched')?.addEventListener('click', () => {
      if (stats.schedJumpDay > 0) selectDay(stats.schedJumpDay, true);
      switchLens('sched');
    });
    el('cc-stage-safe-jump')?.addEventListener('click', () => openBudgetHub());
    el('cc-jump-plan-day')?.addEventListener('click', () => stats.firstPlanDay && selectDay(stats.firstPlanDay, true));
    el('cc-jump-credit-day')?.addEventListener('click', () => stats.firstCreditDay && selectDay(stats.firstCreditDay, true));
    el('cc-jump-inst-day')?.addEventListener('click', () => stats.firstInstDay && selectDay(stats.firstInstDay, true));

    el('cc-foot-action')?.addEventListener('click', () => {
      if (ui.lens === 'zero') {
        if (window.ThemeTwoMilestones?.open) window.ThemeTwoMilestones.open('cashflow-calendar');
      } else if (ui.lens === 'sched') {
        openScheduledTarget('PLAN');
      } else {
        openBudgetHub();
      }
    });

    el('cc-future-plans')?.addEventListener('click', () => openScheduledTarget('PLAN'));
    el('cc-future-today')?.addEventListener('click', () => jumpToToday());
    el('cc-pulse-open-milestones')?.addEventListener('click', () => window.ThemeTwoMilestones?.open?.('cashflow-calendar'));

    el('cc-pulse-upper')?.querySelectorAll('[data-jump-day]').forEach(btn => {
      btn.onclick = () => selectDay(Number(btn.dataset.jumpDay), true);
    });

    const grid = el('cc-grid');
    if (grid) {
      grid.addEventListener('click', e => {
        const btn = e.target.closest('[data-cal-day]');
        if (!btn) return;
        selectDay(Number(btn.dataset.calDay), false);
      });
      grid.addEventListener('keydown', onGridKeyDown);
    }
  }

  function openBudgetHub() {
    if (window.ThemeTwoBudget?.open) {
      window.ThemeTwoBudget.open(ui.month);
    } else if (typeof go === 'function') {
      go('plans');
    }
  }

  function switchLens(nextLens) {
    if (!VALID_LENSES.includes(nextLens) || nextLens === ui.lens) return;
    ui.lens = nextLens;
    window.LedgerHaptics?.light?.();
    if (ui.stats) {
      if (nextLens === 'zero') {
        const curCell = ui.calData?.cells?.find(c => c.day === ui.selectedDay);
        if (!curCell?.isZeroSpendDay) {
          const lastZero = [...(ui.calData?.cells || [])].reverse().find(c => c.isZeroSpendDay);
          if (lastZero) ui.selectedDay = lastZero.day;
        }
      } else if (nextLens === 'sched' && ui.stats.schedJumpDay > 0) {
        const curCell = ui.calData?.cells?.find(c => c.day === ui.selectedDay);
        if (!curCell?.scheduledEvents?.length) {
          ui.selectedDay = ui.stats.schedJumpDay;
        }
      }
    }
    renderMonth();
    if (typeof remember === 'function') remember();
  }

  function stepMonth(delta) {
    const nextYm = shiftMonth(ui.month, delta);
    if (nextYm === ui.month) return;
    const today = todayIso();
    ui.month = nextYm;
    ui.selectedDay = nextYm === today.slice(0, 7) ? Number(today.slice(8, 10)) : 1;
    renderMonth();
    if (typeof remember === 'function') remember();
  }

  function onGridKeyDown(event) {
    const target = event.target;
    if (!target?.matches?.('[data-cal-day]') || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const total = Array.isArray(ui.calData?.cells) ? ui.calData.cells.length : 0;
    if (!total) return;
    const current = Number(target.dataset.calDay);
    let next = 0;
    if (event.key === 'ArrowLeft') next = current - 1;
    else if (event.key === 'ArrowRight') next = current + 1;
    else if (event.key === 'ArrowUp') next = current - 7;
    else if (event.key === 'ArrowDown') next = current + 7;
    else if (event.key === 'Home') next = 1;
    else if (event.key === 'End') next = total;
    if (next < 1 || next > total) return;
    event.preventDefault();
    selectDay(next, false);
    el('cc-grid')?.querySelector(`[data-cal-day="${next}"]`)?.focus();
  }

  function selectDay(day, scrollGridIfNeeded = false) {
    const cells = Array.isArray(ui.calData?.cells) ? ui.calData.cells : [];
    if (!cells.length || day < 1 || day > cells.length) return;
    ui.selectedDay = day;
    syncTodayButton();

    const grid = el('cc-grid');
    if (grid && ui.stats) {
      const offset = Math.max(0, Math.min(6, Number(ui.calData?.mondayFirstOffset || 0)));
      const leadingPads = Array.from({ length: offset }, () => '<span class="cc-cell-pad" aria-hidden="true"></span>').join('');
      grid.innerHTML = leadingPads + cells.map(c => buildCellMarkup(c, c.day === day, ui.month, ui.stats, ui.lens)).join('');
      if (scrollGridIfNeeded) {
        grid.querySelector(`[data-cal-day="${day}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }

    renderSelectedDay();
    if (typeof remember === 'function') remember();
  }

  function fetchDayPageDirection(book, ym, day, direction, cursor, revision) {
    const b = window.LedgerNative;
    if (!b || typeof b.trendDayPage !== 'function') {
      throw Error('需要 Android 记账服务读取当日明细');
    }
    const raw = b.trendDayPage(
      book,
      ym,
      day,
      direction,
      '',
      cursor?.occurredAt ?? 0,
      cursor?.id ?? 0,
      revision,
    );
    const parsed = JSON.parse(raw);
    if (!parsed.ok) throw Error(parsed.error || '读取当日账单失败');
    return parsed;
  }

  function ensureBookAndRevision() {
    let book = '';
    let rev = '';
    try {
      book = (typeof ledgerView !== 'undefined' ? ledgerView?.summary?.plans?.book : '') || '';
      rev = typeof dataRevision === 'string' ? dataRevision : '';
      if ((!book || !rev) && typeof window.refresh === 'function') {
        window.refresh(true);
        book = (typeof ledgerView !== 'undefined' ? ledgerView?.summary?.plans?.book : '') || '';
        rev = typeof dataRevision === 'string' ? dataRevision : '';
      }
    } catch (_) {}
    return { book, rev };
  }

  function loadSelectedDayRecords(append = false) {
    const st = ui.dayState;
    if (!st) return;
    const errorBox = el('cc-day-error');
    const moreBtn = el('cc-day-more');
    if (errorBox) errorBox.hidden = true;
    if (moreBtn) moreBtn.hidden = true;

    let { book, rev } = ensureBookAndRevision();
    if (!book || !rev) {
      showDayBillsError(typeof statsSnapshotError === 'string' && statsSnapshotError ? statsSnapshotError : '账本状态尚未就绪，请重试');
      return;
    }

    const runFetch = (currentBook, currentRev) => {
      if (!append) {
        if (st.needExpense) {
          const expRes = fetchDayPageDirection(currentBook, st.ym, st.day, 'EXPENSE', null, currentRev);
          st.expRecords = Array.isArray(expRes.records) ? expRes.records : [];
          st.expCursor = expRes.nextCursor || null;
          st.expHasMore = Boolean(expRes.hasMore && st.expCursor);
        }
        if (st.needIncome) {
          const incRes = fetchDayPageDirection(currentBook, st.ym, st.day, 'INCOME', null, currentRev);
          st.incRecords = Array.isArray(incRes.records) ? incRes.records : [];
          st.incCursor = incRes.nextCursor || null;
          st.incHasMore = Boolean(incRes.hasMore && st.incCursor);
        }
      } else {
        if (st.expHasMore && st.expCursor) {
          const expRes = fetchDayPageDirection(currentBook, st.ym, st.day, 'EXPENSE', st.expCursor, currentRev);
          st.expRecords.push(...(Array.isArray(expRes.records) ? expRes.records : []));
          st.expCursor = expRes.nextCursor || null;
          st.expHasMore = Boolean(expRes.hasMore && st.expCursor);
        }
        if (st.incHasMore && st.incCursor) {
          const incRes = fetchDayPageDirection(currentBook, st.ym, st.day, 'INCOME', st.incCursor, currentRev);
          st.incRecords.push(...(Array.isArray(incRes.records) ? incRes.records : []));
          st.incCursor = incRes.nextCursor || null;
          st.incHasMore = Boolean(incRes.hasMore && st.incCursor);
        }
      }
    };

    try {
      runFetch(book, rev);
    } catch (firstErr) {
      if (String(firstErr.message || '').includes('已更新') && typeof window.refresh === 'function') {
        try {
          window.refresh(true);
          ({ book, rev } = ensureBookAndRevision());
          runFetch(book, rev);
        } catch (retryErr) {
          showDayBillsError(retryErr.message || '读取当日账单失败');
          return;
        }
      } else {
        showDayBillsError(firstErr.message || '读取当日账单失败');
        return;
      }
    }

    paintDayBillRows();
  }

  function showDayBillsError(message) {
    const errorBox = el('cc-day-error');
    const emptyBox = el('cc-day-empty');
    if (emptyBox) emptyBox.hidden = true;
    if (!errorBox) return;
    errorBox.querySelector('p').textContent = message;
    errorBox.hidden = false;
  }

  function renderBillRow(r) {
    const masked = isMasked();
    const isIncome = r.direction === 'INCOME';
    const merchant = r.merchant || r.category || '待补全商户';
    const category = r.category || (isIncome ? '其他收入' : '其他');
    const hhmm = typeof window.localTime === 'function' && r.occurredAt
      ? window.localTime(r.occurredAt).slice(11, 16)
      : '';
    const srcName = typeof window.captureName === 'function' ? window.captureName(r) : '';
    const metaParts = [hhmm, category !== merchant ? category : '', r.note ? r.note : srcName].filter(Boolean);

    const badges = [];
    if (r.reimburseStatus === 'PENDING') {
      badges.push('<span class="cc-row-tag is-butter">待报销</span>');
    } else if (r.reimburseStatus === 'REIMBURSED') {
      badges.push('<span class="cc-row-tag is-mint">已报销</span>');
    }
    if (r.refund && Number(r.refund.refundedCents) > 0) {
      badges.push(`<span class="cc-row-tag is-sky">${masked ? '已退' : `已退 ¥${fmtMoney(r.refund.refundedCents)}`}</span>`);
    } else if (r.excludeFromBudget && r.reimburseStatus !== 'REIMBURSED') {
      badges.push('<span class="cc-row-tag is-peach">免计预算</span>');
    }

    const iconHtml = typeof window.ledgerIcon === 'function'
      ? window.ledgerIcon(r, false)
      : `<span class="cc-fallback-icon">${esc(Array.from(category)[0] || '账')}</span>`;
    const amtText = masked ? '¥••••' : `${isIncome ? '+' : '−'}${fmtYuan(r.amountCents)}`;
    const chevronRight = `<svg class="budget-icon cc-row-chevron" aria-hidden="true"><use href="${assetsRoot()}budget-icons.svg#chevron-right"/></svg>`;

    return `
      <li>
        <button type="button" class="cc-bill-row" data-record="${Number(r.id)}">
          ${iconHtml}
          <span class="cc-bill-copy">
            <span class="cc-bill-head">
              <b>${esc(merchant)}</b>
              ${badges.join('')}
            </span>
            <small>${esc(metaParts.join(' · '))}</small>
          </span>
          <span class="cc-bill-right">
            <strong class="cc-bill-amt${isIncome ? ' is-income' : r.reimburseStatus === 'REIMBURSED' ? ' is-muted' : ''}">${esc(amtText)}</strong>${chevronRight}
          </span>
        </button>
      </li>`;
  }

  function paintDayBillRows() {
    const st = ui.dayState;
    const listEl = el('cc-day-bills');
    const emptyEl = el('cc-day-empty');
    const moreBtn = el('cc-day-more');
    const reimbBanner = el('cc-day-reimb-banner');
    if (!st || !listEl) return;

    const merged = [...st.expRecords, ...st.incRecords].sort((a, b) =>
      (Number(b.occurredAt || 0) - Number(a.occurredAt || 0)) || (Number(b.id || 0) - Number(a.id || 0)),
    );

    listEl.innerHTML = merged.map(renderBillRow).join('');
    if (moreBtn) moreBtn.hidden = !(st.expHasMore || st.incHasMore);
    if (emptyEl) emptyEl.hidden = merged.length > 0 || st.eventsCount > 0;

    if (reimbBanner) {
      const pendingReimbList = merged.filter(r => r.direction !== 'INCOME' && (r.reimburseStatus === 'PENDING' || r.excludeFromBudget));
      if (pendingReimbList.length > 0) {
        const sumCents = pendingReimbList.reduce((acc, r) => acc + Math.max(0, Number(r.amountCents || 0)), 0);
        const hasPendingReimb = pendingReimbList.some(r => r.reimburseStatus === 'PENDING');
        const masked = isMasked();
        const text = hasPendingReimb
          ? `含待报销 ${masked ? '¥••••' : fmtYuan(sumCents)} · 已隔离免计预算`
          : `含免计预算 ${masked ? '¥••••' : fmtYuan(sumCents)} · 不占日常额度`;
        reimbBanner.innerHTML = `
          <span>💡 ${esc(text)}</span>
          ${hasPendingReimb ? '<button type="button" class="cc-reimb-jump" id="cc-open-reimb">报销包 ›</button>' : ''}`;
        reimbBanner.hidden = false;
        el('cc-open-reimb')?.addEventListener('click', () => {
          if (window.ThemeTwoReimbursements?.open) window.ThemeTwoReimbursements.open();
        });
      } else {
        reimbBanner.hidden = true;
        reimbBanner.innerHTML = '';
      }
    }
  }

  function openScheduledTarget(kind) {
    if (kind === 'INSTALLMENT' && window.ThemeTwoInstallments?.open) {
      window.ThemeTwoInstallments.open();
      return;
    }
    if (kind === 'CREDIT_DUE') {
      if (window.ThemeTwoCreditCycles?.open) {
        window.ThemeTwoCreditCycles.open();
      } else if (typeof go === 'function') {
        go('assets');
      }
      return;
    }
    if (window.ThemeTwoPaymentPlans?.open) {
      window.ThemeTwoPaymentPlans.open({ month: ui.month });
      return;
    }
    if (typeof go === 'function') {
      go('plans');
    }
  }

  function schedIconMarkup(kind) {
    const assets = assetsRoot();
    const imgName = kind === 'CREDIT_DUE' ? 'bank-card' : kind === 'INSTALLMENT' ? 'repayment' : 'subscription';
    const tone = kind === 'CREDIT_DUE' ? 'butter' : kind === 'INSTALLMENT' ? 'lavender' : 'sky';
    return `<span class="cc-sched-icon is-${tone}"><img src="${assets}category-icons/${imgName}.png" alt="" draggable="false"></span>`;
  }

  function buildDayEmptyMarkup(cell, stats) {
    if (cell.isZeroSpendDay) {
      const ordinal = stats?.zeroOrdinalByDay?.get(cell.day) || 1;
      return `
        <div class="cc-mint-stamp-card">
          <div class="cc-postmark-seal" aria-hidden="true">
            <b>人间清醒</b>
            <span>NO.${pad2(ordinal)} 章</span>
          </div>
          <div class="cc-stamp-copy">
            <strong>已盖下本月第 ${ordinal} 枚零消费印章</strong>
            <span>全天零额外买单，把额度留给真正心动的事</span>
          </div>
        </div>`;
    }
    if (cell.isFuture) {
      return `
        <div class="cc-calm-empty">
          <strong>这一天尚未到来 · 暂无待扣或还款计划</strong>
          <span>如需提前规划周期账单，可点右上角添加排期提醒</span>
        </div>`;
    }
    return `
      <div class="cc-calm-empty">
        <strong>当日暂无收支入账与排期提醒</strong>
        <span>若有现金或漏记开销，可点右上角一键补记至当日</span>
      </div>`;
  }

  function renderSelectedDay() {
    const host = el('cc-day-panel');
    const cells = Array.isArray(ui.calData?.cells) ? ui.calData.cells : [];
    const cell = cells.find(c => c.day === ui.selectedDay) || cells[0];
    if (!host || !cell) return;

    const masked = isMasked();
    const stats = ui.stats;
    const [yStr, mStr] = ui.month.split('-');
    const monthNum = Number(mStr);
    const dateIso = `${yStr}-${mStr}-${pad2(cell.day)}`;
    const computedDow = (new Date(Number(yStr), monthNum - 1, cell.day).getDay() + 6) % 7;
    const dowIdx = Number.isInteger(cell.dayOfWeek) && cell.dayOfWeek >= 1 && cell.dayOfWeek <= 7
      ? cell.dayOfWeek - 1
      : computedDow;
    const dowLabel = WEEKDAYS[dowIdx];
    const events = Array.isArray(cell.scheduledEvents) ? cell.scheduledEvents : [];
    const isPeakDay = Boolean(stats && stats.peakDay === cell.day && stats.peakExp > 0);

    let badgeHtml = '';
    let leafTone = '';
    if (cell.isToday) {
      badgeHtml = '<span class="cc-micro-tag is-peach">今天</span>';
    } else if (isPeakDay) {
      badgeHtml = '<span class="cc-micro-tag is-peach">峰值日</span>';
    } else if (events.length > 0 && cell.expenseCents === 0 && cell.incomeCents === 0) {
      badgeHtml = `<span class="cc-micro-tag is-sky">${events.length}项排期</span>`;
      leafTone = ' is-sky';
    } else if (cell.isZeroSpendDay) {
      badgeHtml = '<span class="cc-micro-tag is-mint">清醒日</span>';
      leafTone = ' is-mint';
    } else if (cell.isFuture) {
      badgeHtml = '<span class="cc-micro-tag is-well">未到</span>';
    }

    const subParts = [];
    if (cell.recordCount > 0) subParts.push(`共 ${cell.recordCount} 笔`);
    if (cell.expenseCents > 0) subParts.push(`支 ${masked ? '¥••••' : fmtYuan(cell.expenseCents)}`);
    if (cell.incomeCents > 0) subParts.push(`收 ${masked ? '¥••••' : fmtYuan(cell.incomeCents)}`);
    if (!subParts.length) {
      if (events.length > 0) subParts.push('到期账单与计划提醒');
      else if (cell.isZeroSpendDay) subParts.push('全天 0 支出 · 0 待扣安排');
      else if (cell.isFuture) subParts.push('暂无预计扣款');
      else subParts.push('暂无收支明细');
    }

    const actionLabel = cell.isToday
      ? '+ 补记当日'
      : cell.isFuture
        ? '+ 设排期'
        : `+ 补记 ${monthNum}/${pad2(cell.day)}`;

    const schedHtml = events.length ? `
      <ul class="cc-sched-list" aria-label="当日待扣与还款计划">
        ${events.map(ev => {
          const isCredit = ev.kind === 'CREDIT_DUE';
          const isInst = ev.kind === 'INSTALLMENT';
          const tone = isCredit ? 'butter' : isInst ? 'lavender' : 'sky';
          const tagLabel = isCredit ? '还款提醒' : isInst ? '分期应计' : (ev.direction === 'INCOME' ? '固定收入' : '待缴计划');
          const amtText = masked
            ? '¥••••'
            : (isCredit && Number(ev.amountCents || 0) === 0
              ? '本期免还'
              : `${ev.direction === 'INCOME' ? '+' : '−'}${fmtYuan(ev.amountCents)}`);
          const dueHint = isCredit ? '账单还款日' : isInst ? '本期自动应计' : '固定计划提醒';
          return `
            <li>
              <button type="button" class="cc-sched-strip is-${tone}" data-sched-kind="${esc(ev.kind)}">
                ${schedIconMarkup(ev.kind)}
                <span class="cc-bill-copy">
                  <span class="cc-bill-head">
                    <b>${esc(ev.title)}</b>
                    <span class="cc-row-tag is-${tone}">${tagLabel}</span>
                  </span>
                  <small>${monthNum}月${cell.day}日到期 · ${dueHint}</small>
                </span>
                <span class="cc-sched-right">
                  <strong>${esc(amtText)}</strong>
                  <span class="cc-mini-go is-${tone}">去处理 ›</span>
                </span>
              </button>
            </li>`;
        }).join('')}
      </ul>` : '';

    const needExpense = Number(cell.expenseCents || 0) > 0 || Number(cell.recordCount || 0) > 0;
    const needIncome = Number(cell.incomeCents || 0) > 0 || (Number(cell.recordCount || 0) > 0 && Number(cell.expenseCents || 0) === 0);
    const hasAnyRecords = needExpense || needIncome;

    ui.dayState = {
      ym: ui.month,
      day: cell.day,
      needExpense,
      needIncome,
      eventsCount: events.length,
      expRecords: [],
      incRecords: [],
      expCursor: null,
      incCursor: null,
      expHasMore: false,
      incHasMore: false,
    };

    host.innerHTML = `
      <div class="cc-voucher-head">
        <div class="cc-voucher-left">
          <div class="cc-mini-leaf${leafTone}" aria-hidden="true">
            <span class="cc-mini-leaf-top">${monthNum}月</span>
            <strong class="cc-mini-leaf-num">${pad2(cell.day)}</strong>
          </div>
          <div class="cc-voucher-titles">
            <div class="cc-voucher-title-row">
              <strong id="cc-day-title">${monthNum}月${cell.day}日 · 周${dowLabel}</strong>
              ${badgeHtml}
            </div>
            <span class="cc-voucher-sub">${esc(subParts.join(' · '))}</span>
          </div>
        </div>
        <button type="button" class="cc-micro-btn" id="cc-day-action">${esc(actionLabel)}</button>
      </div>

      <div id="cc-day-reimb-banner" class="cc-reimb-banner" hidden></div>
      ${schedHtml}
      <ul id="cc-day-bills" class="cc-bill-list"></ul>
      <div id="cc-day-error" class="cc-day-error" role="alert" hidden>
        <p></p>
        <button type="button" class="cc-mini-btn" id="cc-day-retry">重试</button>
      </div>
      <div id="cc-day-empty" class="cc-day-empty-wrap"${(hasAnyRecords || events.length > 0) ? ' hidden' : ''}>
        ${buildDayEmptyMarkup(cell, stats)}
      </div>
      <button type="button" id="cc-day-more" class="cc-more-btn" hidden>加载更多账单</button>`;

    el('cc-day-action').onclick = () => {
      if (cell.isFuture) {
        openScheduledTarget('PLAN');
      } else if (typeof window.openManualForDate === 'function') {
        window.openManualForDate(dateIso);
      }
    };

    host.querySelectorAll('[data-sched-kind]').forEach(btn => {
      btn.onclick = () => openScheduledTarget(btn.dataset.schedKind);
    });
    el('cc-day-bills').onclick = e => {
      const btn = e.target.closest('[data-record]');
      if (!btn) return;
      const rid = Number(btn.dataset.record);
      if (rid > 0 && typeof window.openRecord === 'function') {
        window.openRecord(rid, { trigger: btn });
      }
    };
    el('cc-day-retry').onclick = () => loadSelectedDayRecords(false);
    el('cc-day-more').onclick = () => loadSelectedDayRecords(true);

    if (hasAnyRecords) {
      loadSelectedDayRecords(false);
    }
    renderMemoryEcho(ui.month, cell.day);
  }

  function resolveEchoStickerHtml(res) {
    if (typeof ThemeTwoCategoryIcons !== 'undefined' && typeof ThemeTwoCategoryIcons.billArt === 'function' && (res.billIconId || res.category)) {
      return ThemeTwoCategoryIcons.billArt(res, res.category || '餐饮', res.direction || 'EXPENSE');
    }
    const assets = assetsRoot();
    if (res.wishId && !res.recordId) {
      return `<img src="${assets}wish-dream-clay.webp" alt="" draggable="false"/>`;
    }
    return `<img src="${assets}category-icons/dining.png" alt="" draggable="false"/>`;
  }

  function renderMemoryEcho(ym, day) {
    const echoEl = el('cc-memory-echo');
    const seamEl = el('cc-pulse-seam');
    if (!echoEl) return;
    const hideEcho = () => {
      echoEl.hidden = true;
      echoEl.innerHTML = '';
      if (seamEl) seamEl.hidden = true;
    };

    const b = window.LedgerNative;
    if (!b || typeof b.memoryEcho !== 'function') {
      hideEcho();
      return;
    }
    const dateIso = `${ym}-${pad2(day)}`;
    const masked = isMasked();
    const activeBook = isNonDefaultBook()
      ? (window.__ledgerBookSnapshot?.activeBookUid || (typeof ledgerView !== 'undefined' ? ledgerView?.summary?.activeBookUid : '') || 'ALL')
      : 'ALL';
    try {
      const res = JSON.parse(b.memoryEcho(JSON.stringify({
        dateIso,
        bookScope: activeBook || 'ALL',
        maskAmounts: masked,
      })));
      if (!res?.ok || !res.found) {
        hideEcho();
        return;
      }
      const chevronRight = `<svg class="budget-icon cc-echo-chevron" aria-hidden="true"><use href="${assetsRoot()}budget-icons.svg#chevron-right"/></svg>`;
      const place = res.title || res.category || '一笔日常记忆';
      const amtText = masked ? '¥****' : (res.displayAmount || '');
      const kicker = res.relativeLabel || '那年今日';
      echoEl.innerHTML = `
        <span class="cc-echo-sticker" aria-hidden="true">${resolveEchoStickerHtml(res)}</span>
        <span class="cc-echo-text"><span class="cc-echo-kicker">时光回响</span> · ${esc(kicker)}在『${esc(place)}』记下 <strong class="cc-echo-amt">${esc(amtText)}</strong></span>
        ${chevronRight}`;
      echoEl.setAttribute('aria-label', `时光回响：${kicker}在${place}记下${amtText}`);
      echoEl.hidden = false;
      if (seamEl) seamEl.hidden = false;
      echoEl.onclick = () => {
        window.ThemeTwoMemoryLane?.open?.({
          bookScope: activeBook || 'ALL',
          includeAllBookBills: Boolean(activeBook && activeBook !== 'ALL' && activeBook !== 'DEFAULT'),
          focusRecordId: res.recordId || null,
          focusWishId: res.wishId || null,
          returnPage: 'cashflow-calendar',
        });
      };
    } catch (_) {
      hideEcho();
    }
  }

  function syncPrivacy() {
    if (typeof page === 'string' && page === 'cashflow-calendar' && ui.calData) {
      renderMonth();
    }
  }

  function refreshPage() {
    if (typeof page === 'string' && page === 'cashflow-calendar') {
      renderMonth();
    }
  }

  return {
    open,
    back,
    state,
    restore,
    refresh: refreshPage,
    syncPrivacy,
  };
})();
