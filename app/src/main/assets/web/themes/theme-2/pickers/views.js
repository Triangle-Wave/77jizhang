'use strict';

function themeTwoSelectionList(kind, body) {
  return `<div class="selection-list" data-selection-kind="${kind}">${body}</div>`;
}

function themeTwoRefundTargets({candidates, note, emptyCopy, targetAttr, renderItem}) {
  if (!candidates.length) {
    return themeTwoSelectionList('refund', `<div class="selection-empty" role="status"><p class="sheet-copy">${emptyCopy}</p></div>`);
  }
  const chevron = `${LedgerThemes.asset('budget-icons.svg')}#chevron-right`;
  const rows = candidates.map((item, index) => {
    const {merchant, meta, amount} = renderItem(item);
    return `<button type="button" class="selection-option selection-bill" ${targetAttr}="${item.id}"${index === 0 ? ' autofocus' : ''}>
      <span class="selection-main">
        <b class="selection-title">${merchant}</b>
        ${meta ? `<small class="selection-meta">${meta}</small>` : ''}
      </span>
      <span class="selection-side">
        ${amount ? `<strong class="selection-amount">${amount}</strong>` : ''}
        <svg class="budget-icon selection-arrow" aria-hidden="true"><use href="${chevron}"/></svg>
      </span>
    </button>`;
  }).join('');
  return themeTwoSelectionList('refund', `${note ? `<p class="sheet-copy selection-note">${note}</p>` : ''}<div class="selection-items">${rows}</div>`);
}

function themeTwoEsc(val) {
  if (typeof window.escapeText === 'function') return window.escapeText(val);
  return String(val ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function themeTwoCurrentMonth() {
  if (typeof window.localMonth === 'function') {
    const iso = window.localMonth(Date.now());
    if (/^\d{4}-\d{2}$/.test(iso)) return iso;
  }
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function themeTwoShiftMonth(ym, delta) {
  const [y, m] = String(ym || themeTwoCurrentMonth()).split('-').map(Number);
  const moved = Math.max(0, Math.min(1211, (y - 2000) * 12 + ((m || 1) - 1) + delta));
  return `${2000 + Math.floor(moved / 12)}-${String((moved % 12) + 1).padStart(2, '0')}`;
}

function themeTwoCompactMonthMoney(cents, withSymbol = true) {
  const yuan = Math.abs(Number(cents || 0)) / 100;
  const sym = withSymbol ? '¥' : '';
  if (yuan >= 100000) return sym + (yuan / 10000).toFixed(1).replace(/\.0$/, '') + '万';
  if (yuan >= 100) return sym + Math.round(yuan).toLocaleString('en-US');
  if (Math.abs(yuan - Math.round(yuan)) < 0.005) return sym + Math.round(yuan);
  return sym + yuan.toFixed(1);
}

/* ---------- Almanac In-Session Data Cache ---------- */
const themeTwoAlmanacCache = {
  stamp: 0,
  ledgerByYear: new Map(),
  plansByYear: new Map(),
  budgetByYear: new Map(),
};

function themeTwoResetAlmanacCacheIfStale() {
  const now = Date.now();
  if (now - themeTwoAlmanacCache.stamp > 4500) {
    themeTwoAlmanacCache.ledgerByYear.clear();
    themeTwoAlmanacCache.plansByYear.clear();
    themeTwoAlmanacCache.budgetByYear.clear();
  }
  themeTwoAlmanacCache.stamp = now;
}

function themeTwoActiveBookDb() {
  try {
    if (typeof planOverview === 'function' && planOverview()?.book) return planOverview().book;
    if (typeof ledgerView !== 'undefined' && ledgerView?.summary?.plans?.book) return ledgerView.summary.plans.book;
  } catch (_) {}
  return 'default';
}

function themeTwoActiveBookLabel() {
  try {
    const domText = document.getElementById('ledger-book-name')?.textContent?.trim();
    if (domText) return domText;
    if (window.LedgerBooks?.activeBookName) {
      const name = window.LedgerBooks.activeBookName();
      if (name) return name;
    }
    if (window.__ledgerBookSnapshot?.activeBookName) return window.__ledgerBookSnapshot.activeBookName;
  } catch (_) {}
  return '日常账本';
}

function themeTwoResolveScene(opts = {}) {
  if (opts.scene) return String(opts.scene);
  if (opts.forPlans) return 'plans';
  const curPage = typeof page !== 'undefined' ? String(page || '') : '';
  if (curPage === 'stats') return 'stats';
  if (curPage === 'trend') return 'trend';
  if (curPage === 'expense-category') return 'category';
  if (curPage === 'home') return 'budget';
  if (curPage === 'plans' || curPage === 'payment-plans') return 'plans';
  if (curPage === 'budget-center') return 'budget';
  if (curPage === 'cashflow-calendar') return 'calendar';
  if (curPage === 'monthly-review') return 'report';
  if (curPage === 'annual-bill') return 'annual';
  return 'ledger';
}

function themeTwoSceneChipMeta(scene) {
  switch (scene) {
    case 'stats': return { label: '收支统计', tone: 'peach' };
    case 'trend': return { label: '日趋势', tone: 'peach' };
    case 'category': return { label: '分类明细', tone: 'peach' };
    case 'calendar': return { label: '收支日历', tone: 'peach' };
    case 'report': return { label: '月度复盘', tone: 'lavender' };
    case 'annual': return { label: '年度账单', tone: 'lavender' };
    case 'budget': return { label: '预算中心', tone: 'mint' };
    case 'plans': return { label: '缴费排期', tone: 'sky' };
    default: return { label: themeTwoActiveBookLabel(), tone: 'peach' };
  }
}

function themeTwoDefaultDirection() {
  try {
    const curPage = typeof page !== 'undefined' ? String(page || '') : '';
    if (curPage === 'stats') {
      const statsEl = document.getElementById('stats');
      if (statsEl?.dataset?.direction === 'income') return 'income';
      return 'expense';
    }
    if (typeof filter !== 'undefined' && filter === 'income') return 'income';
  } catch (_) {}
  return 'expense';
}

/* ---------- 1. Ledger / Stats / Report Year Metrics ---------- */
function themeTwoReadLedgerYearRaw(viewYear) {
  themeTwoResetAlmanacCacheIfStale();
  const bookKey = `${themeTwoActiveBookDb()}:${viewYear}`;
  if (themeTwoAlmanacCache.ledgerByYear.has(bookKey)) {
    return themeTwoAlmanacCache.ledgerByYear.get(bookKey);
  }

  const byMonth = new Map();
  let loadedFromNative = false;
  const bridge = (typeof native !== 'undefined' && native) || window.LedgerNative || null;
  try {
    if (bridge && typeof bridge.statsInsights === 'function') {
      const raw = bridge.statsInsights(JSON.stringify({ period: String(viewYear), denoiseMode: 'OFF' }));
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed?.ok && Array.isArray(parsed.months)) {
        loadedFromNative = true;
        for (const item of parsed.months) {
          if (!item?.month) continue;
          const expCents = Number(item.expenseCents || 0);
          const incCents = Number(item.incomeCents || 0);
          const expCount = Number(item.expenseCount || 0);
          const incCount = Number(item.incomeCount || 0);
          byMonth.set(String(item.month), {
            expCents,
            incCents,
            expCount,
            incCount,
            anyExp: expCount > 0 || expCents > 0,
            anyInc: incCount > 0 || incCents > 0,
            anyActivity: expCount + incCount > 0 || expCents > 0 || incCents > 0,
          });
        }
      }
    }
  } catch (_) {}

  if (!loadedFromNative) {
    try {
      const curSummary = typeof ledgerView !== 'undefined' ? ledgerView?.summary : null;
      if (curSummary?.month && String(curSummary.month).startsWith(String(viewYear) + '-') && curSummary.totals) {
        const expCents = Number(curSummary.totals.expense || 0);
        const incCents = Number(curSummary.totals.income || 0);
        const expCount = Number(curSummary.totals.expenseCount || 0);
        const incCount = Number(curSummary.totals.incomeCount || 0);
        byMonth.set(String(curSummary.month), {
          expCents,
          incCents,
          expCount,
          incCount,
          anyExp: expCount > 0 || expCents > 0,
          anyInc: incCount > 0 || incCents > 0,
          anyActivity: expCount + incCount > 0 || expCents > 0 || incCents > 0,
        });
      }
      if (typeof records !== 'undefined' && Array.isArray(records) && typeof localMonth === 'function') {
        const activeBookUid = (typeof ledgerView !== 'undefined' ? ledgerView?.summary?.activeBookUid : null) ?? null;
        const acc = new Map();
        for (const r of records) {
          if (!r || r.state !== 'POSTED') continue;
          if (activeBookUid && r.bookUid && r.bookUid !== activeBookUid) continue;
          if (r.direction === 'INCOME' && r.reimburseOffsetBatchUid) continue;
          const ym = localMonth(r.occurredAt);
          if (!ym || !ym.startsWith(String(viewYear) + '-')) continue;
          const cur = acc.get(ym) || { expCents: 0, incCents: 0, expCount: 0, incCount: 0 };
          if (r.direction === 'INCOME') {
            cur.incCents += Number(r.amountCents || 0);
            cur.incCount += 1;
          } else {
            cur.expCents += Number(r.amountCents || 0);
            cur.expCount += 1;
          }
          acc.set(ym, cur);
        }
        for (const [ym, v] of acc.entries()) {
          const prev = byMonth.get(ym);
          if (!prev || (!prev.expCount && !prev.incCount && (v.expCount + v.incCount > 0))) {
            byMonth.set(ym, {
              ...v,
              anyExp: v.expCount > 0 || v.expCents > 0,
              anyInc: v.incCount > 0 || v.incCents > 0,
              anyActivity: v.expCount + v.incCount > 0 || v.expCents > 0 || v.incCents > 0,
            });
          }
        }
      }
    } catch (_) {}
  }

  themeTwoAlmanacCache.ledgerByYear.set(bookKey, byMonth);
  return byMonth;
}

function themeTwoProjectLedgerMetrics(viewYear, direction = 'expense') {
  const isIncome = direction === 'income';
  const rawMap = themeTwoReadLedgerYearRaw(viewYear);
  const byMonth = new Map();
  let activeMonths = 0;
  let totalCents = 0;
  let otherTotalCents = 0;
  let totalCount = 0;
  let maxCents = 0;

  for (let m = 1; m <= 12; m++) {
    const ym = `${viewYear}-${String(m).padStart(2, '0')}`;
    const item = rawMap.get(ym);
    const amountCents = item ? (isIncome ? item.incCents : item.expCents) : 0;
    const count = item ? (isIncome ? item.incCount : item.expCount) : 0;
    const otherCents = item ? (isIncome ? item.expCents : item.incCents) : 0;
    const hasDirData = Boolean(item && (isIncome ? item.anyInc : item.anyExp));
    const hasAny = Boolean(item?.anyActivity);
    otherTotalCents += otherCents;
    if (hasDirData) {
      activeMonths += 1;
      totalCents += amountCents;
      totalCount += count;
      if (amountCents > maxCents) maxCents = amountCents;
    }
    byMonth.set(ym, {
      amountCents,
      count,
      hasData: hasDirData,
      hasAny,
      expCents: item?.expCents || 0,
      incCents: item?.incCents || 0,
      totalCount: (item?.expCount || 0) + (item?.incCount || 0),
    });
  }

  const avgCents = activeMonths > 0 ? totalCents / activeMonths : 0;
  return {
    kind: 'ledger',
    direction,
    isIncomeMode: isIncome,
    byMonth,
    activeMonths,
    totalCents,
    otherTotalCents,
    totalCount,
    maxCents,
    avgCents,
  };
}

/* ---------- 2. Scheduled Payment Plans Year Metrics ---------- */
function themeTwoReadPlansYearMetrics(viewYear) {
  themeTwoResetAlmanacCacheIfStale();
  const book = themeTwoActiveBookDb();
  const cacheKey = `${book}:${viewYear}`;
  if (themeTwoAlmanacCache.plansByYear.has(cacheKey)) {
    return themeTwoAlmanacCache.plansByYear.get(cacheKey);
  }

  const bridge = (typeof native !== 'undefined' && native) || window.LedgerNative || null;
  const fallbackPlans = (typeof planOverview === 'function' ? planOverview() : null)
    || (typeof ledgerView !== 'undefined' ? ledgerView?.summary?.plans : null)
    || {};
  const byMonth = new Map();
  let totalDueCents = 0;
  let clearedMonths = 0;
  let pendingMonths = 0;
  let maxCents = 0;
  const todayYm = themeTwoCurrentMonth();

  for (let m = 1; m <= 12; m++) {
    const ym = `${viewYear}-${String(m).padStart(2, '0')}`;
    let payments = [];
    let loaded = false;
    try {
      if (bridge && typeof bridge.planPaymentMonth === 'function') {
        const res = JSON.parse(bridge.planPaymentMonth(book, ym));
        if (res?.ok && Array.isArray(res.payments)) {
          payments = res.payments;
          loaded = true;
        }
      }
    } catch (_) {}

    if (!loaded && Array.isArray(fallbackPlans.payments)) {
      if (fallbackPlans.month === ym) {
        payments = fallbackPlans.payments;
      } else {
        // Project recurring rules onto other months in browser fallback
        payments = fallbackPlans.payments.filter(p => {
          if (p.ruleActive === false) return false;
          const cycle = String(p.cycle || (p.repeat ? 'MONTHLY' : 'ONCE')).toUpperCase();
          if (cycle === 'ONCE') return String(p.due || '').startsWith(ym);
          const startYm = String(p.starts || p.due || '').slice(0, 7);
          if (startYm && ym < startYm) return false;
          if (cycle === 'MONTHLY' || cycle === 'WEEKLY') return true;
          if (cycle === 'QUARTERLY' && startYm) {
            const diff = (Number(ym.slice(0, 4)) - Number(startYm.slice(0, 4))) * 12 + (Number(ym.slice(5, 7)) - Number(startYm.slice(5, 7)));
            return diff >= 0 && diff % 3 === 0;
          }
          if (cycle === 'YEARLY' && startYm) return ym.slice(5, 7) === startYm.slice(5, 7);
          return false;
        }).map(p => ({ ...p, paid: ym < todayYm ? Boolean(p.paid) : false }));
      }
    }

    const activeItems = payments.filter(p => p && p.ruleActive !== false);
    const expItems = activeItems.filter(p => p.planDirection !== 'INCOME');
    const targetItems = expItems.length > 0 ? expItems : activeItems;
    const dueCents = targetItems.reduce((sum, p) => sum + Math.abs(Number(p.amount || 0)), 0);
    const unpaidCount = targetItems.filter(p => !p.paid).length;
    const totalCount = targetItems.length;
    const isFuture = ym > todayYm;

    if (totalCount > 0) {
      totalDueCents += dueCents;
      if (dueCents > maxCents) maxCents = dueCents;
      if (unpaidCount === 0) clearedMonths += 1;
      else if (!isFuture) pendingMonths += 1;
    }

    byMonth.set(ym, {
      hasData: totalCount > 0,
      amountCents: dueCents,
      totalCount,
      unpaidCount,
      allCleared: totalCount > 0 && unpaidCount === 0,
      isFuturePlan: isFuture && totalCount > 0,
    });
  }

  const result = {
    kind: 'plans',
    byMonth,
    totalCents: totalDueCents,
    clearedMonths,
    pendingMonths,
    activeMonths: clearedMonths + pendingMonths,
    maxCents,
    avgCents: (clearedMonths + pendingMonths) > 0 ? totalDueCents / (clearedMonths + pendingMonths) : 0,
  };
  themeTwoAlmanacCache.plansByYear.set(cacheKey, result);
  return result;
}

/* ---------- 3. Monthly Budget Year Metrics ---------- */
function themeTwoReadBudgetYearMetrics(viewYear) {
  themeTwoResetAlmanacCacheIfStale();
  const book = themeTwoActiveBookDb();
  const cacheKey = `${book}:${viewYear}`;
  if (themeTwoAlmanacCache.budgetByYear.has(cacheKey)) {
    return themeTwoAlmanacCache.budgetByYear.get(cacheKey);
  }

  const bridge = (typeof native !== 'undefined' && native) || window.LedgerNative || null;
  const ledger = themeTwoProjectLedgerMetrics(viewYear, 'expense');
  const fallbackPlans = (typeof planOverview === 'function' ? planOverview() : null)
    || (typeof ledgerView !== 'undefined' ? ledgerView?.summary?.plans : null)
    || {};

  const byMonth = new Map();
  let configuredMonths = 0;
  let underBudgetMonths = 0;
  let totalSpentCents = 0;
  let maxCents = 0;

  for (let m = 1; m <= 12; m++) {
    const ym = `${viewYear}-${String(m).padStart(2, '0')}`;
    const base = ledger.byMonth.get(ym) || { amountCents: 0, count: 0, hasData: false };
    let budgetCents = null;
    let spentCents = base.amountCents;
    try {
      if (bridge && typeof bridge.monthlyBudget === 'function') {
        const parsed = JSON.parse(bridge.monthlyBudget(book, ym));
        if (parsed?.ok) {
          if (parsed.amount != null && Number(parsed.amount) > 0) budgetCents = Number(parsed.amount);
          if (parsed.spent != null) spentCents = Number(parsed.spent);
        }
      } else if (fallbackPlans.month === ym && fallbackPlans.budget != null && Number(fallbackPlans.budget) > 0) {
        budgetCents = Number(fallbackPlans.budget);
        if (fallbackPlans.budgetSpent != null) spentCents = Number(fallbackPlans.budgetSpent);
      }
    } catch (_) {}

    const hasBudget = budgetCents != null && budgetCents > 0;
    const hasData = hasBudget || base.hasData || spentCents > 0;
    const overBudget = hasBudget && spentCents > budgetCents;
    if (hasBudget) {
      configuredMonths += 1;
      if (!overBudget) underBudgetMonths += 1;
    }
    if (hasData) {
      totalSpentCents += spentCents;
      const refMax = Math.max(spentCents, budgetCents || 0);
      if (refMax > maxCents) maxCents = refMax;
    }

    byMonth.set(ym, {
      hasData,
      hasBudget,
      budgetCents,
      amountCents: spentCents,
      count: base.count,
      overBudget,
    });
  }

  const result = {
    kind: 'budget',
    byMonth,
    configuredMonths,
    underBudgetMonths,
    activeMonths: ledger.activeMonths,
    totalCents: totalSpentCents || ledger.totalCents,
    maxCents: maxCents || ledger.maxCents,
    avgCents: ledger.avgCents,
  };
  themeTwoAlmanacCache.budgetByYear.set(cacheKey, result);
  return result;
}

function themeTwoReadSceneMetrics(viewYear, scene, direction = 'expense') {
  if (scene === 'plans') return themeTwoReadPlansYearMetrics(viewYear);
  if (scene === 'budget') return themeTwoReadBudgetYearMetrics(viewYear);
  return themeTwoProjectLedgerMetrics(viewYear, direction);
}

/* ---------- Render: Canopy Summary + 12-Month Rhythm Skyline ---------- */
function themeTwoRenderCanopySummary(metrics, scene) {
  const showDirToggle = scene !== 'plans' && scene !== 'budget';
  const isInc = metrics.direction === 'income';
  const dirHtml = showDirToggle
    ? `<div class="alm-dir-pills" role="group" aria-label="收支口径">
        <button type="button" class="alm-dir-pill${!isInc ? ' is-active' : ''}" data-alm-dir="expense" aria-pressed="${!isInc}">支出</button>
        <button type="button" class="alm-dir-pill${isInc ? ' is-active' : ''}" data-alm-dir="income" aria-pressed="${isInc}">收入</button>
      </div>`
    : '';

  if (scene === 'plans') {
    const hasAny = metrics.totalCents > 0 || metrics.clearedMonths + metrics.pendingMonths > 0;
    const caption = '本年固定排期（含周期账单与分期）';
    const sub = hasAny
      ? `已清 ${metrics.clearedMonths} 个月 · 待缴 ${metrics.pendingMonths} 个月`
      : '本年暂无固定缴费排期';
    return `<div class="alm-summary-row">
      <div class="alm-sum-main">
        <div class="alm-sum-caption">${caption}</div>
        <div class="alm-sum-num-wrap">
          <strong class="alm-sum-num"><small>¥</small>${themeTwoCompactMonthMoney(metrics.totalCents, false)}</strong>
          <span class="alm-sum-avg">${sub}</span>
        </div>
      </div>
    </div>`;
  }

  if (scene === 'budget') {
    const hasCfg = metrics.configuredMonths > 0;
    const caption = hasCfg
      ? `本年已设预算 ${metrics.configuredMonths} 个月`
      : `本年预算内支出 · 已记 ${metrics.activeMonths} 个月`;
    const sub = hasCfg
      ? `达标 ${metrics.underBudgetMonths}/${metrics.configuredMonths} 个月`
      : (metrics.activeMonths > 0 ? `月均 ${themeTwoCompactMonthMoney(metrics.avgCents)}` : '点按月份查看或设置预算');
    return `<div class="alm-summary-row">
      <div class="alm-sum-main">
        <div class="alm-sum-caption">${caption}</div>
        <div class="alm-sum-num-wrap">
          <strong class="alm-sum-num"><small>¥</small>${themeTwoCompactMonthMoney(metrics.totalCents, false)}</strong>
          <span class="alm-sum-avg">${sub}</span>
        </div>
      </div>
    </div>`;
  }

  const word = isInc ? '本年累计收入' : '本年累计支出';
  const caption = metrics.activeMonths > 0
    ? `${word} · 已记 ${metrics.activeMonths} 个月`
    : `${word} · 本年暂无记录`;
  const sub = metrics.activeMonths > 0
    ? `月均 ${themeTwoCompactMonthMoney(metrics.avgCents)}${metrics.totalCount > 0 ? ` · 共 ${metrics.totalCount} 笔` : ''}`
    : '点按任意月份切换账本视图';

  return `<div class="alm-summary-row">
    <div class="alm-sum-main">
      <div class="alm-sum-caption">${caption}</div>
      <div class="alm-sum-num-wrap">
        <strong class="alm-sum-num"><small>¥</small>${themeTwoCompactMonthMoney(metrics.totalCents, false)}</strong>
        <span class="alm-sum-avg">${sub}</span>
      </div>
    </div>
    ${dirHtml}
  </div>`;
}

function themeTwoRenderSkyline(viewYear, selectedMonth, todayMonth, metrics, scene) {
  const showAvgLine = scene !== 'plans' && metrics.activeMonths >= 2 && metrics.maxCents > 0;
  const avgRatio = showAvgLine ? Math.max(0.22, Math.min(0.82, metrics.avgCents / metrics.maxCents)) : 0.5;
  // Track height is 36px (2.25rem); top offset from bottom = avgRatio * 34
  const avgBottomPct = Math.round(avgRatio * 74) + 12;

  const cols = Array.from({ length: 12 }, (_, idx) => {
    const m = idx + 1;
    const ym = `${viewYear}-${String(m).padStart(2, '0')}`;
    const isSel = ym === selectedMonth;
    const isFuture = ym > todayMonth;
    const entry = metrics.byMonth.get(ym);
    const hasData = Boolean(entry?.hasData);
    const amt = Number(entry?.amountCents || 0);

    let fillTone = 'mint';
    let heightPct = 0;
    if (hasData) {
      heightPct = metrics.maxCents > 0
        ? Math.max(22, Math.min(94, Math.round((amt / metrics.maxCents) * 92)))
        : 34;
      if (isSel) {
        fillTone = 'selected';
      } else if (scene === 'plans') {
        fillTone = entry.isFuturePlan ? 'sky' : (entry.allCleared ? 'mint' : 'peach');
      } else if (scene === 'budget' && entry.hasBudget) {
        fillTone = entry.overBudget ? 'peach' : 'mint';
      } else {
        const isLow = metrics.avgCents > 0 ? amt <= metrics.avgCents * 0.88 : true;
        fillTone = isLow ? 'mint' : 'peach';
      }
    } else if (isSel) {
      heightPct = 36;
      fillTone = 'selected';
    }

    const slotCls = !hasData && !isSel && isFuture ? 'sky-slot is-future' : 'sky-slot';
    const colCls = `sky-col${hasData ? ' has-data' : ''}${isSel ? ' is-sel' : ''}`;
    const fillHtml = heightPct > 0 ? `<i class="sky-fill ${fillTone}" style="height:${heightPct}%"></i>` : '';
    return `<button type="button" class="${colCls}" data-month-value="${ym}" tabindex="-1" aria-hidden="true">
      <span class="${slotCls}">${fillHtml}</span>
      <span class="sky-num">${m}</span>
    </button>`;
  }).join('');

  return `<div class="skyline-wrap${showAvgLine ? ' has-avg' : ''}" aria-hidden="true">
    ${showAvgLine ? `<div class="skyline-avg-line" style="bottom:${avgBottomPct}%"></div><span class="skyline-avg-tag" style="bottom:calc(${avgBottomPct}% - .35rem)">均</span>` : ''}
    <div class="skyline-bars">${cols}</div>
  </div>`;
}

/* ---------- Render: Open Porcelain 4x3 Month Matrix ---------- */
function themeTwoMonthCells(viewYear, selected, todayPeriod, metrics, scene = 'ledger') {
  return Array.from({ length: 12 }, (_, index) => {
    const monthNumber = index + 1;
    const value = `${viewYear}-${String(monthNumber).padStart(2, '0')}`;
    const isSelected = value === selected;
    const isCurrent = value === todayPeriod;
    const isFuture = value > todayPeriod;
    const rowSep = index < 8 ? ' row-sep' : '';
    const entry = metrics.byMonth.get(value);
    const hasData = Boolean(entry?.hasData);
    const amountCents = Number(entry?.amountCents || 0);

    // Plans future preview cell
    if (!isSelected && scene === 'plans' && entry?.isFuturePlan) {
      const barW = metrics.maxCents > 0 ? Math.max(24, Math.min(96, Math.round((amountCents / metrics.maxCents) * 90))) : 60;
      return `<button type="button" class="month-grid-cell is-future-plan${rowSep}" data-month-value="${value}" aria-pressed="false">
        <span class="mc-top"><b>${monthNumber}月</b><i class="mc-dot sky" aria-hidden="true"></i></span>
        <span class="mc-sub-inline"><span class="mc-mid">${themeTwoCompactMonthMoney(amountCents)}</span><span class="mc-cnt">${entry.totalCount}笔</span></span>
        <span class="mc-bar-track" aria-hidden="true"><i class="mc-bar-fill sky" style="width:${barW}%"></i></span>
      </button>`;
    }

    // Selected cell (Coral Jelly Cushion)
    if (isSelected) {
      const badge = isCurrent ? '<small class="mc-pill">本月</small>' : '<small class="mc-pill">已选</small>';
      let rightMeta = '';
      let barW = 72;
      if (scene === 'plans') {
        rightMeta = entry?.totalCount > 0 ? (entry.unpaidCount > 0 ? `待缴${entry.unpaidCount}` : '已清') : '';
        barW = entry?.totalCount > 0 ? Math.max(28, Math.round(((entry.totalCount - entry.unpaidCount) / entry.totalCount) * 100)) : 45;
      } else if (scene === 'budget' && entry?.hasBudget) {
        rightMeta = entry.overBudget ? '超支' : '达标';
        barW = Math.max(20, Math.min(100, Math.round((amountCents / entry.budgetCents) * 100)));
      } else if (hasData) {
        rightMeta = entry.count > 0 ? `${entry.count}笔` : '';
        barW = metrics.maxCents > 0 ? Math.max(24, Math.min(96, Math.round((amountCents / metrics.maxCents) * 92))) : 64;
      } else {
        barW = 36;
      }
      const midText = hasData ? themeTwoCompactMonthMoney(amountCents) : (isFuture ? '未到' : '¥0');
      return `<button type="button" class="month-grid-cell is-selected${isCurrent ? ' is-current' : ''}" data-month-value="${value}" aria-pressed="true">
        <span class="mc-top"><b>${monthNumber}月</b>${badge}</span>
        <span class="mc-sub-inline"><span class="mc-mid">${midText}</span>${rightMeta ? `<span class="mc-cnt">${rightMeta}</span>` : ''}</span>
        <span class="mc-bar-track" aria-hidden="true"><i class="mc-bar-fill" style="width:${barW}%"></i></span>
      </button>`;
    }

    // Unrecorded Current Month (not selected, e.g. viewing current year while another month is selected)
    if (!hasData && isCurrent) {
      return `<button type="button" class="month-grid-cell is-current-open${rowSep}" data-month-value="${value}" aria-pressed="false">
        <span class="mc-top"><b>${monthNumber}月</b><small class="mc-cur-tag">当月</small></span>
        <span class="mc-sub-inline"><span class="mc-mid">¥0</span></span>
        <span class="mc-bar-track" aria-hidden="true"></span>
      </button>`;
    }

    // Unrecorded Future Month -> Airy minimalist cell
    if (!hasData && isFuture) {
      return `<button type="button" class="month-grid-cell is-future${rowSep}" data-month-value="${value}" aria-pressed="false">
        <b>${monthNumber}月</b>
        <small>未到</small>
      </button>`;
    }

    // Unrecorded Past Month -> Pure Open Whitespace (Zero gray card box, zero repeated "无记录" clutter!)
    if (!hasData) {
      return `<button type="button" class="month-grid-cell is-open${rowSep}" data-month-value="${value}" aria-pressed="false">
        <b>${monthNumber}月</b>
        <i class="quiet-dash" aria-hidden="true"></i>
      </button>`;
    }

    // Recorded Month -> Clean Porcelain Micro-Cushion
    let isFrugal = false;
    let rightMeta = '';
    let barW = 48;

    if (scene === 'plans') {
      isFrugal = Boolean(entry.allCleared);
      rightMeta = entry.allCleared ? '已清' : `待缴${entry.unpaidCount}`;
      barW = entry.allCleared ? 100 : Math.max(28, Math.round(((entry.totalCount - entry.unpaidCount) / Math.max(1, entry.totalCount)) * 100));
    } else if (scene === 'budget' && entry.hasBudget) {
      isFrugal = !entry.overBudget;
      rightMeta = entry.overBudget ? '超支' : '结余';
      barW = Math.max(18, Math.min(100, Math.round((amountCents / entry.budgetCents) * 100)));
    } else {
      isFrugal = metrics.avgCents > 0 ? amountCents <= metrics.avgCents * 0.88 : amountCents === 0;
      rightMeta = isCurrent ? '当月' : (entry.count > 0 ? `${entry.count}笔` : '');
      barW = metrics.maxCents > 0 ? Math.max(18, Math.min(94, Math.round((amountCents / metrics.maxCents) * 90))) : 36;
    }

    const tone = isFrugal ? 'mint' : 'peach';
    return `<button type="button" class="month-grid-cell is-recorded${isFrugal ? ' is-frugal' : ''}${isCurrent ? ' is-current' : ''}${rowSep}" data-month-value="${value}" aria-pressed="false">
      <span class="mc-top"><b>${monthNumber}月</b>${isCurrent ? '<small class="mc-cur-tag">当月</small>' : `<i class="mc-dot ${tone}" aria-hidden="true"></i>`}</span>
      <span class="mc-sub-inline"><span class="mc-mid">${themeTwoCompactMonthMoney(amountCents)}</span>${rightMeta ? `<span class="mc-cnt">${rightMeta}</span>` : ''}</span>
      <span class="mc-bar-track" aria-hidden="true"><i class="mc-bar-fill ${tone}" style="width:${barW}%"></i></span>
    </button>`;
  }).join('');
}

/* ---------- Render: Year Chronicle View ("按年画卷") ---------- */
function themeTwoBuildYearChronicleData(selectedYearNum, todayYearNum, direction = 'expense', restrictYears = null) {
  const isInc = direction === 'income';
  let candidateYears = [];
  if (Array.isArray(restrictYears) && restrictYears.length > 0) {
    candidateYears = [...new Set(restrictYears.map(Number).filter(Number.isFinite))].sort((a, b) => b - a);
  } else {
    const anchor = Math.max(todayYearNum, selectedYearNum);
    const set = new Set([todayYearNum, selectedYearNum]);
    for (let y = anchor; y >= Math.max(2000, anchor - 5); y--) set.add(y);
    candidateYears = [...set].filter(y => y >= 2000 && y <= 2100).sort((a, b) => b - a);
  }

  const summaries = candidateYears.map(y => {
    const m = themeTwoProjectLedgerMetrics(y, direction);
    return {
      year: y,
      metrics: m,
      hasActivity: m.activeMonths > 0 || m.otherTotalCents > 0,
    };
  });

  const featured = [];
  const quiet = [];
  for (const item of summaries) {
    const mustShow = item.year === selectedYearNum || item.year === todayYearNum || Boolean(restrictYears);
    if ((mustShow || item.hasActivity) && featured.length < 4) {
      featured.push(item);
    } else {
      quiet.push(item.year);
    }
  }
  // Ensure at least 3 rows so the stage feels balanced even on a brand-new ledger
  while (featured.length < 3 && quiet.length > 0) {
    const nextY = quiet.shift();
    const found = summaries.find(s => s.year === nextY);
    if (found) featured.push(found);
  }
  featured.sort((a, b) => b.year - a.year);

  // Add 3 quick earlier years if quiet is empty and not restricted
  if (!restrictYears && quiet.length === 0) {
    const minFeatured = featured.length ? featured[featured.length - 1].year : todayYearNum;
    for (let y = minFeatured - 1; y >= Math.max(2000, minFeatured - 3); y--) {
      quiet.push(y);
    }
  }

  let activeYearCount = 0;
  let grandTotalCents = 0;
  let grandRecordCount = 0;
  for (const s of summaries) {
    if (s.metrics.activeMonths > 0) {
      activeYearCount += 1;
      grandTotalCents += s.metrics.totalCents;
      grandRecordCount += s.metrics.totalCount;
    }
  }

  return {
    isInc,
    featured,
    quiet: quiet.slice(0, 4),
    activeYearCount,
    grandTotalCents,
    grandRecordCount,
  };
}

function themeTwoRenderYearChronicleCanopy(chronicle, direction, showDirToggle) {
  const isInc = direction === 'income';
  const dirHtml = showDirToggle
    ? `<div class="alm-dir-pills" role="group" aria-label="收支口径">
        <button type="button" class="alm-dir-pill${!isInc ? ' is-active' : ''}" data-alm-dir="expense" aria-pressed="${!isInc}">支出</button>
        <button type="button" class="alm-dir-pill${isInc ? ' is-active' : ''}" data-alm-dir="income" aria-pressed="${isInc}">收入</button>
      </div>`
    : '';
  const caption = chronicle.activeYearCount > 0
    ? `有记录 ${chronicle.activeYearCount} 年${chronicle.grandRecordCount > 0 ? ` · 累计 ${chronicle.grandRecordCount} 笔` : ''}`
    : '按年份快速检阅或跳转账册';
  const sub = isInc ? '近年累计总收入' : '近年累计总支出';

  return `<div class="alm-summary-row is-year-mode">
    <div class="alm-sum-main">
      <div class="alm-sum-caption">${caption}</div>
      <div class="alm-sum-num-wrap">
        <strong class="alm-sum-num"><small>¥</small>${themeTwoCompactMonthMoney(chronicle.grandTotalCents, false)}</strong>
        <span class="alm-sum-avg">${sub}</span>
      </div>
    </div>
    ${dirHtml}
  </div>`;
}

function themeTwoRenderYearChronicleBody(chronicle, selectedYearStr, todayYearStr, restrictYears = null, decadeOffset = 0) {
  if (decadeOffset !== 0) {
    const baseStart = Math.max(2000, Math.min(2089, Number(selectedYearStr) - 5 + decadeOffset * 12));
    const cells = Array.from({ length: 12 }, (_, idx) => {
      const y = String(baseStart + idx);
      const isSel = y === selectedYearStr;
      const isCur = y === todayYearStr;
      return `<button type="button" class="yr-grid-pill${isSel ? ' is-selected' : ''}${isCur ? ' is-current' : ''}" data-year-value="${y}" aria-pressed="${isSel}">
        <b>${y}年</b>${isCur ? '<small>今年</small>' : ''}
      </button>`;
    }).join('');
    return `<div class="year-chronicle-list">
      <div class="yr-decade-bar">
        <button type="button" class="alm-step-btn" data-decade-step="-1" aria-label="前十二年"${baseStart <= 2000 ? ' disabled' : ''}>‹</button>
        <span class="yr-decade-title">${baseStart} – ${baseStart + 11}</span>
        <button type="button" class="alm-step-btn" data-decade-step="1" aria-label="后十二年"${baseStart + 11 >= 2100 ? ' disabled' : ''}>›</button>
        <button type="button" class="micro-chip" data-decade-reset="1">返回近年</button>
      </div>
      <div class="yr-decade-grid">${cells}</div>
    </div>`;
  }

  const rows = chronicle.featured.map(item => {
    const yStr = String(item.year);
    const isSel = yStr === selectedYearStr;
    const isCur = yStr === todayYearStr;
    const m = item.metrics;
    const sub = m.activeMonths > 0
      ? `已记 ${m.activeMonths} 个月${m.totalCount > 0 ? ` · ${m.totalCount} 笔` : ''}`
      : '本年暂无入账记录';

    const sparks = Array.from({ length: 12 }, (_, idx) => {
      const ym = `${item.year}-${String(idx + 1).padStart(2, '0')}`;
      const cell = m.byMonth.get(ym);
      if (!cell?.hasData) return '<i class="is-idle" style="height:16%"></i>';
      const h = m.maxCents > 0 ? Math.max(24, Math.min(100, Math.round((cell.amountCents / m.maxCents) * 100))) : 40;
      return `<i style="height:${h}%"></i>`;
    }).join('');

    const otherPrefix = chronicle.isInc ? '支 ' : '收 ';
    const otherHtml = m.otherTotalCents > 0
      ? `<span class="yr-inc">${otherPrefix}${themeTwoCompactMonthMoney(m.otherTotalCents)}</span>`
      : `<span class="yr-inc is-muted">${isCur ? '当前年份' : '点按查看'}</span>`;

    return `<button type="button" class="yr-row${isSel ? ' is-selected' : ''}" data-year-value="${yStr}" aria-pressed="${isSel}">
      <span class="yr-left">
        <span class="yr-title">${yStr}年${isCur ? ' <small class="mc-pill">今年</small>' : ''}</span>
        <span class="yr-sub">${sub}</span>
      </span>
      <span class="yr-spark" aria-hidden="true">${sparks}</span>
      <span class="yr-right">
        <strong class="yr-amt">${themeTwoCompactMonthMoney(m.totalCents)}</strong>
        ${otherHtml}
      </span>
    </button>`;
  }).join('');

  const quietStrip = !restrictYears
    ? `<div class="yr-earlier-strip">
        <span class="yr-earlier-label">其他年份</span>
        <div class="yr-pills">
          ${chronicle.quiet.slice(0, 3).map(y => `<button type="button" class="yr-mini-pill" data-year-value="${y}">${y}</button>`).join('')}
          <button type="button" class="yr-mini-pill is-more" data-decade-step="-1">更多 ›</button>
        </div>
      </div>`
    : '';

  return `<div class="year-chronicle-list">${rows}${quietStrip}</div>`;
}

/* ---------- Render: Footer Strip ---------- */
function themeTwoRenderFooter(pickerMode, viewYear, selectedMonth, todayMonth, selectedYear, todayYear, scene) {
  if (pickerMode === 'year') {
    const atThisYear = selectedYear === todayYear;
    const leftHtml = atThisYear
      ? `<span class="micro-chip is-current">当前已在 ${todayYear} 年</span>`
      : `<button type="button" class="micro-chip is-accent" data-year-today="${todayYear}">回到今年 · ${todayYear}</button>`;
    const rightHtml = scene !== 'annual'
      ? `<button type="button" class="annual-pill-link" data-open-annual-bill="${selectedYear}">打开 ${selectedYear} 年度账单 ›</button>`
      : `<span class="alm-foot-hint">点按年份即刻切换</span>`;
    return `<div class="alm-footer"><div class="alm-foot-left">${leftHtml}</div>${rightHtml}</div>`;
  }

  const prevYm = themeTwoShiftMonth(selectedMonth, -1);
  const nextYm = themeTwoShiftMonth(selectedMonth, 1);
  const atToday = selectedMonth === todayMonth && String(viewYear) === todayMonth.slice(0, 4);

  if (scene === 'plans') {
    const leftBtn = !atToday
      ? `<button type="button" class="micro-chip is-accent" data-month-today="${todayMonth}">回到本月</button>`
      : `<button type="button" class="micro-chip" data-month-value="${nextYm}">下月排期 ›</button>`;
    return `<div class="alm-footer">
      <div class="alm-foot-left">
        ${leftBtn}
        <span class="micro-legend">
          <span><i class="is-peach"></i>待缴</span>
          <span><i class="is-mint"></i>已清</span>
          <span><i class="is-sky"></i>未来排期</span>
        </span>
      </div>
    </div>`;
  }

  if (scene === 'budget') {
    const leftBtn = !atToday
      ? `<button type="button" class="micro-chip is-accent" data-month-today="${todayMonth}">回到本月</button>`
      : `<button type="button" class="micro-chip" data-month-value="${prevYm}">‹ 上月</button>`;
    return `<div class="alm-footer">
      <div class="alm-foot-left">
        ${leftBtn}
        <span class="micro-legend">
          <span><i class="is-mint"></i>预算内</span>
          <span><i class="is-peach"></i>超预算</span>
        </span>
      </div>
      <button type="button" class="annual-pill-link" data-open-annual-bill="${viewYear}">${viewYear} 年度账单 ›</button>
    </div>`;
  }

  const quickBtn = !atToday
    ? `<button type="button" class="micro-chip is-accent" data-month-today="${todayMonth}">回到本月</button>`
    : `<button type="button" class="micro-chip" data-month-value="${prevYm}">‹ 上月</button>`;

  return `<div class="alm-footer">
    <div class="alm-foot-left">
      ${quickBtn}
      <span class="micro-legend">
        <span><i class="is-mint"></i>低于月均</span>
        <span><i class="is-peach"></i>高于月均</span>
      </span>
    </div>
    <button type="button" class="annual-pill-link" data-open-annual-bill="${viewYear}">${viewYear} 年度账单 ›</button>
  </div>`;
}

/* ---------- Full Inner Render & Live Re-render ---------- */
function themeTwoRenderAlmanacInner(state) {
  const {
    pickerMode,
    scene,
    viewYear,
    selectedMonth,
    todayMonth,
    selectedYear,
    todayYear,
    direction,
    allowModeSwitch,
    restrictYears,
    decadeOffset = 0,
  } = state;

  const chip = themeTwoSceneChipMeta(scene);
  const chipHtml = `<span class="alm-scene-chip is-${chip.tone}">${themeTwoEsc(chip.label)}</span>`;

  const modeSegHtml = allowModeSwitch
    ? `<div class="alm-mode-seg" role="tablist" aria-label="时间粒度">
        <button type="button" role="tab" class="${pickerMode === 'month' ? 'is-active' : ''}" aria-selected="${pickerMode === 'month'}" data-alm-mode="month">按月</button>
        <button type="button" role="tab" class="${pickerMode === 'year' ? 'is-active' : ''}" aria-selected="${pickerMode === 'year'}" data-alm-mode="year">按年</button>
      </div>`
    : '';

  if (pickerMode === 'year') {
    const chronicle = themeTwoBuildYearChronicleData(Number(selectedYear), Number(todayYear), direction, restrictYears);
    const showDir = scene !== 'plans' && scene !== 'budget';
    return `<div class="almanac-canopy">
        <div class="alm-topbar">
          <div class="alm-year-cluster">
            <span class="alm-year-text is-static">选择年份</span>
            ${chipHtml}
          </div>
          <div class="alm-right-tools">${modeSegHtml}</div>
        </div>
        ${themeTwoRenderYearChronicleCanopy(chronicle, direction, showDir)}
      </div>
      <div class="alm-body-zone">
        ${themeTwoRenderYearChronicleBody(chronicle, String(selectedYear), String(todayYear), restrictYears, decadeOffset)}
      </div>
      ${themeTwoRenderFooter('year', viewYear, selectedMonth, todayMonth, String(selectedYear), String(todayYear), scene)}`;
  }

  const metrics = themeTwoReadSceneMetrics(viewYear, scene, direction);
  return `<div class="almanac-canopy">
      <div class="alm-topbar">
        <div class="alm-year-cluster">
          <div class="alm-stepper">
            <button type="button" class="alm-step-btn" data-year-step="-1" aria-label="上一年"${viewYear <= 2000 ? ' disabled' : ''}>‹</button>
            <span class="alm-year-text" role="status" aria-live="polite">${viewYear}年</span>
            <button type="button" class="alm-step-btn" data-year-step="1" aria-label="下一年"${viewYear >= 2100 ? ' disabled' : ''}>›</button>
          </div>
          ${chipHtml}
        </div>
        <div class="alm-right-tools">${modeSegHtml}</div>
      </div>
      ${themeTwoRenderCanopySummary(metrics, scene)}
      ${themeTwoRenderSkyline(viewYear, selectedMonth, todayMonth, metrics, scene)}
    </div>
    <div class="alm-matrix-wrap">
      <div class="month-grid-cells">${themeTwoMonthCells(viewYear, selectedMonth, todayMonth, metrics, scene)}</div>
    </div>
    ${themeTwoRenderFooter('month', viewYear, selectedMonth, todayMonth, String(selectedYear), String(todayYear), scene)}`;
}

function themeTwoReadPickerState(picker) {
  let restrictYears = null;
  if (picker.dataset.restrictYears) {
    try { restrictYears = JSON.parse(picker.dataset.restrictYears); } catch (_) {}
  }
  return {
    pickerMode: picker.dataset.pickerMode || 'month',
    scene: picker.dataset.scene || 'ledger',
    viewYear: Number(picker.dataset.viewYear) || new Date().getFullYear(),
    selectedMonth: picker.dataset.selectedMonth || themeTwoCurrentMonth(),
    todayMonth: picker.dataset.todayMonth || themeTwoCurrentMonth(),
    selectedYear: picker.dataset.selectedYear || String(new Date().getFullYear()),
    todayYear: picker.dataset.todayYear || String(new Date().getFullYear()),
    direction: picker.dataset.direction || 'expense',
    allowModeSwitch: picker.dataset.allowModeSwitch !== 'false',
    yearCommitMode: picker.dataset.yearCommitMode || 'jump',
    decadeOffset: Number(picker.dataset.decadeOffset || 0),
    restrictYears,
  };
}

function themeTwoRepaintAlmanac(picker, nextState) {
  picker.dataset.pickerMode = nextState.pickerMode;
  picker.dataset.viewYear = String(nextState.viewYear);
  picker.dataset.selectedMonth = nextState.selectedMonth;
  picker.dataset.selectedYear = String(nextState.selectedYear);
  picker.dataset.direction = nextState.direction;
  picker.dataset.decadeOffset = String(nextState.decadeOffset || 0);
  const stage = picker.querySelector('.alm-stage');
  if (stage) {
    stage.innerHTML = themeTwoRenderAlmanacInner(nextState);
  }
}

function themeTwoStatsBridge() {
  if (typeof themeTwoStats !== 'undefined' && themeTwoStats) return themeTwoStats;
  if (typeof ThemeTwoStats !== 'undefined' && ThemeTwoStats) return ThemeTwoStats;
  return window.themeTwoStats || null;
}

/* ---------- Delegated Interaction Handler ---------- */
document.addEventListener('click', event => {
  const picker = event.target.closest('#sheet .month-grid-picker');
  if (!picker) return;
  const state = themeTwoReadPickerState(picker);

  // 1. Open Annual Bill shortcut
  const annualBtn = event.target.closest('[data-open-annual-bill]');
  if (annualBtn) {
    const targetYear = Number(annualBtn.dataset.openAnnualBill) || state.viewYear;
    if (typeof closeSheet === 'function') closeSheet();
    if (window.ThemeTwoAnnualBill?.open && document.getElementById('annual-bill')) {
      window.ThemeTwoAnnualBill.open(targetYear);
    } else if (typeof go === 'function') {
      go('stats');
    }
    return;
  }

  // 2. Toggle Month / Year mode inside the same Almanac sheet
  const modeBtn = event.target.closest('[data-alm-mode]');
  if (modeBtn) {
    const nextMode = modeBtn.dataset.almMode;
    if (nextMode && nextMode !== state.pickerMode) {
      window.LedgerHaptics?.step?.();
      state.pickerMode = nextMode;
      state.decadeOffset = 0;
      if (nextMode === 'year') {
        state.selectedYear = String(state.viewYear);
      } else {
        state.viewYear = Number(state.selectedYear) || state.viewYear;
      }
      themeTwoRepaintAlmanac(picker, state);
    }
    return;
  }

  // 3. Toggle Expense / Income readout inside Almanac
  const dirBtn = event.target.closest('[data-alm-dir]');
  if (dirBtn) {
    const nextDir = dirBtn.dataset.almDir;
    if (nextDir && nextDir !== state.direction) {
      window.LedgerHaptics?.step?.();
      state.direction = nextDir;
      themeTwoRepaintAlmanac(picker, state);
    }
    return;
  }

  // 4. Step Year in Month Mode
  const yearStep = event.target.closest('[data-year-step]');
  if (yearStep && !yearStep.disabled) {
    window.LedgerHaptics?.step?.();
    state.viewYear = Math.max(2000, Math.min(2100, state.viewYear + Number(yearStep.dataset.yearStep)));
    themeTwoRepaintAlmanac(picker, state);
    return;
  }

  // 5. Decade Paging in Year Mode
  const decadeStep = event.target.closest('[data-decade-step]');
  if (decadeStep && !decadeStep.disabled) {
    window.LedgerHaptics?.step?.();
    state.decadeOffset = (state.decadeOffset || 0) + Number(decadeStep.dataset.decadeStep);
    themeTwoRepaintAlmanac(picker, state);
    return;
  }
  if (event.target.closest('[data-decade-reset]')) {
    window.LedgerHaptics?.step?.();
    state.decadeOffset = 0;
    themeTwoRepaintAlmanac(picker, state);
    return;
  }

  // 6. Pick a Month (works from both Month Matrix, Skyline bar, and Quick Footer chip!)
  const monthTarget = event.target.closest('[data-month-value], [data-month-today]');
  if (monthTarget && !monthTarget.disabled) {
    const value = monthTarget.dataset.monthValue || monthTarget.dataset.monthToday;
    if (!value) return;
    window.LedgerHaptics?.confirm?.();
    const input = document.getElementById('month-picker');
    const apply = document.getElementById('month-apply');
    const statsApi = themeTwoStatsBridge();
    if (state.scene === 'stats' && typeof statsApi?.year === 'function' && statsApi.year()) {
      statsApi.restoreYear?.('');
      if (typeof month !== 'undefined') month = value;
      if (typeof viewLimit !== 'undefined') viewLimit = 200;
      if (typeof refresh === 'function') refresh();
      statsApi.draw?.(true);
      if (typeof remember === 'function') remember();
      if (typeof closeSheet === 'function') closeSheet();
      return;
    }
    if (input && apply) {
      input.value = value;
      apply.click();
    }
    return;
  }

  // 7. Pick a Year
  const yearTarget = event.target.closest('[data-year-value], [data-year-today]');
  if (yearTarget && !yearTarget.disabled) {
    const yVal = String(yearTarget.dataset.yearValue || yearTarget.dataset.yearToday || '');
    if (!yVal) return;
    window.LedgerHaptics?.confirm?.();

    const yearInput = document.getElementById('stats-year-picker');
    const yearApply = document.getElementById('stats-year-apply');

    // Direct year commit when caller supports full-year view (stats, monthly-report year, annual-bill)
    if (state.yearCommitMode === 'direct' && yearInput && yearApply) {
      yearInput.value = yVal;
      yearApply.click();
      return;
    }
    const statsApi = themeTwoStatsBridge();
    if (state.scene === 'stats' && statsApi?.restoreYear) {
      statsApi.restoreYear(yVal);
      statsApi.draw?.(true);
      if (typeof remember === 'function') remember();
      if (typeof closeSheet === 'function') closeSheet();
      return;
    }

    // On month-oriented pages (ledger, budget, plans, calendar, trend), picking a year in "按年" jumps to that year's 12-month grid!
    state.selectedYear = yVal;
    state.viewYear = Number(yVal) || state.viewYear;
    state.pickerMode = 'month';
    state.decadeOffset = 0;
    themeTwoRepaintAlmanac(picker, state);
  }
});

function themeTwoCreateAlmanacMarkup(opts = {}) {
  themeTwoAlmanacCache.stamp = 0; // Fresh snapshot on each open
  const todayMonth = themeTwoCurrentMonth();
  const todayYear = todayMonth.slice(0, 4);
  const scene = themeTwoResolveScene(opts);
  const pickerMode = opts.initialMode === 'year' ? 'year' : 'month';
  const rawMonth = opts.forPlans && typeof opts.paymentMonth === 'function'
    ? String(opts.paymentMonth() || todayMonth)
    : String(opts.month || (opts.year ? `${opts.year}-${todayMonth.slice(5, 7)}` : todayMonth));
  const selectedMonth = /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : todayMonth;
  const selectedYear = String(opts.year || selectedMonth.slice(0, 4) || todayYear);
  const viewYear = Math.max(2000, Math.min(2100, Number(selectedYear) || Number(todayYear)));
  const direction = opts.direction || themeTwoDefaultDirection();
  const allowModeSwitch = opts.allowModeSwitch !== false && scene !== 'annual';
  const yearCommitMode = opts.yearCommitMode || (opts.initialMode === 'year' ? 'direct' : 'jump');
  const restrictYears = Array.isArray(opts.availableYears) && opts.availableYears.length ? opts.availableYears : null;

  const state = {
    pickerMode,
    scene,
    viewYear,
    selectedMonth,
    todayMonth,
    selectedYear,
    todayYear,
    direction,
    allowModeSwitch,
    yearCommitMode,
    restrictYears,
    decadeOffset: 0,
  };

  const restrictAttr = restrictYears ? ` data-restrict-years='${JSON.stringify(restrictYears)}'` : '';
  return `<div class="month-grid-picker" data-picker-mode="${pickerMode}" data-scene="${themeTwoEsc(scene)}" data-for-plans="${Boolean(opts.forPlans)}" data-view-year="${viewYear}" data-selected-month="${selectedMonth}" data-today-month="${todayMonth}" data-selected-year="${selectedYear}" data-today-year="${todayYear}" data-direction="${direction}" data-allow-mode-switch="${allowModeSwitch}" data-year-commit-mode="${yearCommitMode}" data-decade-offset="0"${restrictAttr}>
    <input id="month-picker" type="hidden" value="${selectedMonth}" min="2000-01" max="2100-12"/>
    <input id="stats-year-picker" type="hidden" value="${selectedYear}"/>
    <div class="month-legacy-hooks" hidden>
      <button type="button" id="month-prev" tabindex="-1">上个月</button>
      <button type="button" id="month-next" tabindex="-1">下个月</button>
      <button type="button" id="month-apply" tabindex="-1">确定</button>
      <button type="button" id="stats-year-apply" tabindex="-1">确定</button>
    </div>
    <div class="alm-stage">${themeTwoRenderAlmanacInner(state)}</div>
  </div>`;
}

const ThemeTwoThemePickers = {
  "refund-original": ({result, escapeText, localTime, money}) => themeTwoRefundTargets({
    candidates: result.candidates,
    note: '核对商户、原付款金额和时间，确认后将更新原账单，并保留两次识别截图。',
    emptyCopy: '没有找到可关联的原账单。请先记录原付款，或核对支付平台和原付款金额后重新识别。',
    targetAttr: 'data-refund-target',
    renderItem: r => ({
      merchant: escapeText(r.merchant || '待补全商户'),
      meta: escapeText(localTime(r.occurredAt).replace('T', ' ')),
      amount: r.originalAmountCents == null ? '' : `<span class="selection-amount-tag">原付</span> ¥${money(r.originalAmountCents)}`,
    }),
  }),
  "screenshot-refund-original": ({candidates, refund, escapeText, shortDate, sourceNames, money, amountText}) => themeTwoRefundTargets({
    candidates,
    note: `${refund?.refunded ? `${refund.mode === 'single' ? '本次' : '累计'}退款 ¥${money(refund.refunded)} · ` : ''}核对商户、时间和金额，确认后将更新原账单。`,
    emptyCopy: '没有可关联的原账单，请核对付款截图。',
    targetAttr: 'data-shot-target',
    renderItem: item => ({
      merchant: escapeText(item.merchant || '待补全商户'),
      meta: escapeText([item.at == null ? '' : shortDate(item.at), sourceNames[item.source] || ''].filter(Boolean).join(' · ')),
      amount: item.amount == null ? '' : escapeText(amountText(item)),
    }),
  }),
  "month": opts => themeTwoCreateAlmanacMarkup({ ...opts, initialMode: opts?.initialMode || 'month' }),
  "stats-year": opts => themeTwoCreateAlmanacMarkup({ ...opts, initialMode: 'year', yearCommitMode: 'direct' }),
  "record-classification": ({draft, $, categories, customCategories, escapeText, categoryBadge, subcategoriesFor}) => {
    const dir = $('direction').dataset.value;
    const valEl = $('record-category-value');
    const activeCat = valEl?.dataset?.category || $('category').textContent;
    const activeSub = valEl?.dataset?.subCategory || '';
    const subOf = typeof subcategoriesFor === 'function' ? subcategoriesFor : (typeof window.subcategoriesFor === 'function' ? window.subcategoriesFor : () => []);
    const header = draft?.refund ? '' : `<div class="direction-choices"><button type="button" data-direction="EXPENSE" class="${dir==='EXPENSE'?'active':''}">支出</button><button type="button" data-direction="INCOME" class="${dir==='INCOME'?'active':''}">收入</button></div>`;
    const list = [...new Set([...categories, ...(customCategories.expense || []), ...(customCategories.income || [])])].map(c => {
      const selected = activeCat === c;
      const subs = subOf(c, dir) || [];
      const subBar = subs.length ? `<div class="record-picker-subs" role="group" aria-label="${escapeText(c)}二级分类">${subs.map(s => `<button type="button" class="manual-sub-pill${selected && activeSub === s ? ' is-active' : ''}" data-parent-cat="${escapeText(c)}" data-record-picker-sub="${escapeText(s)}">${escapeText(s)}</button>`).join('')}</div>` : '';
      return `<div class="record-picker-item${selected ? ' is-active' : ''}"><button class="sheet-row" data-category="${escapeText(c)}">${categoryBadge(c)}${escapeText(c)}<span>${selected?'✓':''}</span></button>${subBar}</div>`;
    }).join('');
    return `<div class="category-picker">${header}${list}</div>`;
  },
  "transaction-time": ({$}) => window.ThemeTwoFieldPicker.renderSheetDateTime($('occurred-at').value),
  "export-format": ({count, showScopeSelector = false, activeBookName = '日常账本', currentCount = count, allCount = count, reimbursePendingCount = 0, reimbursePendingAmountText = '0.00', escapeText = s => s}) => (`<p class="sheet-copy export-scope" id="export-scope-summary">${showScopeSelector ? `所有月份 · 当前账本「${escapeText(activeBookName)}」已入账收支，共 ${currentCount} 笔` : `所有月份 · 全部已入账收支，共 ${count} 笔`}</p>${showScopeSelector ? `<fieldset class="export-formats export-scopes" id="export-scope-fieldset"><legend>导出范围</legend><label class="export-format export-scope-option"><input type="radio" name="export-scope" value="current" checked/><span><b>当前账本（${escapeText(activeBookName)} · ${currentCount} 笔）</b><small>仅导出当前激活账本下的已入账账单</small></span></label><label class="export-format export-scope-option"><input type="radio" name="export-scope" value="all"/><span><b>全部账本汇总（共 ${allCount} 笔）</b><small>汇总导出所有账本账单，通用 CSV 含账本列</small></span></label>${reimbursePendingCount > 0 ? `<label class="export-format export-scope-option"><input type="radio" name="export-scope" value="reimburse_pending"/><span><b>待报销财务清单（${reimbursePendingCount} 笔 · ¥${escapeText(reimbursePendingAmountText)}）</b><small>专用于提交财务报销，含标签、报销状态与记录成员</small></span></label>` : ''}</fieldset>` : ''}<fieldset class="export-formats"><legend>选择格式</legend><label class="export-format"><input type="radio" name="export-format" value="general" checked/><span><b>通用账单 CSV</b><small>保留标签、报销状态、分期期数、成员及所属账本</small></span></label><label class="export-format"><input type="radio" name="export-format" value="qianji"/><span><b>钱迹导入模板</b><small>按钱迹官方模板整理，保留标签且商户在备注</small></span></label></fieldset><p class="sheet-copy export-hint">可用 Excel / WPS 打开。金额为最终入账金额；截图请使用完整备份保存。</p><div class="sheet-actions"><button type="button" id="export-return">返回</button><button type="button" id="export-start">选择保存位置</button></div>`
  ),
  "category-catalog": ({categoryOptions, manualOption, manualCategory, directionType, selectedCategory = manualCategory, hideManage = false}) => (`<div class="manual-sheet">${hideManage ? '' : '<div class="manual-sheet-tools"><button type="button" id="manage-category">管理分类</button></div>'}<div class="manual-catalog">${categoryOptions(directionType).map(option=>manualOption(option,selectedCategory,false,directionType)).join('')}</div></div>`
  ),
  "stats-direction": ({rankingType}) => themeTwoSelectionList('direction', `<div class="selection-items">${['expense', 'income'].map(type => {
    const name = type === 'expense' ? '支出' : '收入';
    const active = type === rankingType;
    return `<button type="button" class="selection-option selection-choice" data-ranking-type="${type}" aria-pressed="${active}"${active ? ' autofocus' : ''}>
      <span class="selection-bar" aria-hidden="true"></span>
      <span class="selection-label">${name}</span>
      <span class="selection-check" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3.5 8.4 6.6 11.5 12.6 4.8"/></svg></span>
    </button>`;
  }).join('')}</div>`)
};
