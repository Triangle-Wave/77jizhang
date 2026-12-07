'use strict';

window.LedgerCfoGrowth = (() => {
  const POSTER_W = 1080;
  const POSTER_H = 1440;
  const POSTER_FONT = '"PingFang SC", "Noto Sans CJK SC", "MiSans", "Microsoft YaHei", system-ui, -apple-system, sans-serif';
  const BUCKET_COLORS = {
    LIQUID: '#D96B43',
    STEADY: '#3E8A73',
    GROWTH: '#526FB4',
    RESERVE: '#9A744F',
  };
  const CAT_BAR_COLORS = ['#D96B43', '#DF9A43', '#428A74'];
  const T2_BUCKET_COLORS = {
    LIQUID: '#FA7A5C',
    STEADY: '#45B889',
    GROWTH: '#5B95DF',
    RESERVE: '#B48CE2',
  };
  const T2_CAT_BAR_COLORS = ['#FA7A5C', '#F7B84F', '#45B889'];

  const T3_BUCKET_COLORS = {
    LIQUID: '#1593A8',
    STEADY: '#1B9676',
    GROWTH: '#656BC4',
    RESERVE: '#E69F35',
  };
  const T3_CAT_BAR_COLORS = ['#1593A8', '#22B89A', '#757BE0'];

  function posterPalette() {
    if (window.LedgerThemes?.isThemeThree?.()) {
      return {
        isT2: true,
        bgStops: ['#EEF8FA', '#E5F7FB', '#D8F1F7'],
        ruleStroke: 'rgba(19, 46, 53, 0.06)',
        glowColor: 'rgba(92, 224, 220, 0.22)',
        frameOuter: 'rgba(38, 174, 192, 0.26)',
        frameInner: 'rgba(19, 46, 53, 0.08)',
        kicker: '#0E7490',
        badgeBgHide: '#DCF7EC',
        badgeEdgeHide: '#9BE3C6',
        badgeInkHide: '#157F64',
        badgeBgShow: '#DFF7FA',
        badgeEdgeShow: '#A8EAF2',
        badgeInkShow: '#0E7490',
        ink: '#132E35',
        ink2: '#385963',
        muted: '#668792',
        cardBg: '#FFFFFF',
        cardEdge: '#D8ECEF',
        subCardBg: '#F0F9FB',
        subCardEdge: '#D8ECEF',
        track: '#DCEEF2',
        barMuted: '#D2E9EE',
        barPeak: '#1593A8',
        barNormal: '#7DDDE8',
        accent: '#1593A8',
        accentWarn: '#D97706',
        positive: '#157F64',
        sealBg: 'rgba(21, 147, 168, 0.08)',
        sealEdge: '#1593A8',
        sealInner: 'rgba(21, 147, 168, 0.42)',
        bucketColors: T3_BUCKET_COLORS,
        catBarColors: T3_CAT_BAR_COLORS,
      };
    }
    if (window.LedgerThemes?.current?.() === 'theme-2') {
      return {
        isT2: true,
        bgStops: ['#FFFBF7', '#FFF5EE', '#FFEBE7'],
        ruleStroke: 'rgba(250, 122, 92, 0.06)',
        glowColor: 'rgba(255, 160, 98, 0.22)',
        frameOuter: 'rgba(250, 122, 92, 0.22)',
        frameInner: 'rgba(250, 122, 92, 0.10)',
        kicker: '#EA5E44',
        badgeBgHide: '#DCF5EA',
        badgeEdgeHide: '#A6E1C6',
        badgeInkHide: '#237855',
        badgeBgShow: '#FFF0EA',
        badgeEdgeShow: '#FFC9B8',
        badgeInkShow: '#C84B36',
        ink: '#221B18',
        ink2: '#5E534D',
        muted: '#8C8079',
        cardBg: '#FFFFFF',
        cardEdge: '#F2E7E0',
        subCardBg: '#F9F6F3',
        subCardEdge: '#EFE7E1',
        track: '#F2ECE7',
        barMuted: '#EFE8E3',
        barPeak: '#EA5E44',
        barNormal: '#FFA989',
        accent: '#EA5E44',
        accentWarn: '#D94F35',
        positive: '#237855',
        sealBg: 'rgba(250, 101, 82, 0.08)',
        sealEdge: '#EA5E44',
        sealInner: 'rgba(234, 94, 68, 0.42)',
        bucketColors: T2_BUCKET_COLORS,
        catBarColors: T2_CAT_BAR_COLORS,
      };
    }
    return {
      isT2: false,
      bgStops: ['#FCF6EC', '#F8EFE1', '#F2E4CF'],
      ruleStroke: 'rgba(155, 118, 83, 0.06)',
      glowColor: 'rgba(232, 138, 94, 0.20)',
      frameOuter: 'rgba(138, 98, 64, 0.24)',
      frameInner: 'rgba(138, 98, 64, 0.10)',
      kicker: '#9E6240',
      badgeBgHide: '#E4F3EA',
      badgeEdgeHide: '#9CD0B1',
      badgeInkHide: '#1F6F4A',
      badgeBgShow: '#F3E7D7',
      badgeEdgeShow: '#DFC7AA',
      badgeInkShow: '#7A593E',
      ink: '#261A13',
      ink2: '#5F4C3C',
      muted: '#846E5B',
      cardBg: '#FFFDF9',
      cardEdge: '#E6D5BF',
      subCardBg: '#FAF4EA',
      subCardEdge: '#EDE0CE',
      track: '#F2E7D8',
      barMuted: '#EFE4D3',
      barPeak: '#C8563B',
      barNormal: '#E2A686',
      accent: '#C8563B',
      accentWarn: '#B94A32',
      positive: '#1F7A53',
      sealBg: 'rgba(196, 73, 49, 0.08)',
      sealEdge: '#C44931',
      sealInner: 'rgba(196, 73, 49, 0.45)',
      bucketColors: BUCKET_COLORS,
      catBarColors: CAT_BAR_COLORS,
    };
  }

  let reviewMonth = '';
  let reviewMode = 'month';
  let reviewYear = new Date().getFullYear();
  let reviewReturnPage = 'home';
  let cachedReview = null;
  let cachedAnnualReview = null;
  let domBound = false;

  function currentRealYear() {
    return Number(currentRealMonth().slice(0, 4)) || new Date().getFullYear();
  }

  function useThemeTwoReview() {
    return Boolean(window.LedgerThemes?.isExtended?.()) && Boolean(window.ThemeTwoMonthlyReport);
  }

  function invalidateCache() {
    cachedReview = null;
    cachedAnnualReview = null;
    if (useThemeTwoReview()) window.ThemeTwoMonthlyReport.invalidateCache();
  }

  function formatYuan(cents) {
    return `${cents < 0 ? '-' : ''}¥${money(Math.abs(cents))}`;
  }

  function formatSignedYuan(cents) {
    const abs = money(Math.abs(cents));
    return `${cents < 0 ? '-' : cents > 0 ? '+' : ''}¥${abs}`;
  }

  function formatMonthTitle(ym) {
    const [y, m] = String(ym || '').split('-');
    return y && m ? `${y}年${Number(m)}月` : '';
  }

  function formatPosterMonth(ym) {
    const [y, m] = String(ym || '').split('-');
    return y && m ? `${y} · ${String(m).padStart(2, '0')} 月度财务复盘` : '月度财务复盘';
  }

  function shiftYearMonth(ym, deltaMonths) {
    const [y, m] = String(ym).split('-').map(Number);
    const total = y * 12 + (m - 1) + deltaMonths;
    const ny = Math.max(2000, Math.min(2100, Math.floor(total / 12)));
    const nm = (total % 12 + 12) % 12 + 1;
    return `${ny}-${String(nm).padStart(2, '0')}`;
  }

  function currentRealMonth() {
    return localTime(Date.now()).slice(0, 7);
  }

  function bindEntryButtons() {
    if (domBound) return;
    domBound = true;

    const homeBtn = $('home-monthly-review');
    if (homeBtn) homeBtn.onclick = () => openMonthlyReview(month, 'home');

    const statsBtn = $('stats-monthly-review');
    if (statsBtn) statsBtn.onclick = () => openMonthlyReview(month, 'stats');

    if (useThemeTwoReview()) return;

    const backBtn = $('monthly-review-back');
    if (backBtn) backBtn.onclick = () => closeMonthlyReview();

    const prevBtn = $('monthly-review-prev');
    if (prevBtn) {
      prevBtn.onclick = () => {
        if (reviewMode === 'year') {
          reviewYear = Math.max(2000, reviewYear - 1);
          cachedAnnualReview = null;
          renderMonthlyReviewPage(true);
          return;
        }
        reviewMonth = shiftYearMonth(reviewMonth || month, -1);
        reviewYear = Number(reviewMonth.slice(0, 4)) || reviewYear;
        cachedReview = null;
        renderMonthlyReviewPage(true);
      };
    }
    const nextBtn = $('monthly-review-next');
    if (nextBtn) {
      nextBtn.onclick = () => {
        if (reviewMode === 'year') {
          const capYear = Math.max(currentRealYear(), Number(String(month || '').slice(0, 4)) || currentRealYear());
          if (reviewYear >= capYear) return;
          reviewYear += 1;
          cachedAnnualReview = null;
          renderMonthlyReviewPage(true);
          return;
        }
        const cap = currentRealMonth();
        const candidate = shiftYearMonth(reviewMonth || month, 1);
        if (candidate > cap && candidate > month) return;
        reviewMonth = candidate;
        reviewYear = Number(reviewMonth.slice(0, 4)) || reviewYear;
        cachedReview = null;
        renderMonthlyReviewPage(true);
      };
    }
    const modeBar = $('review-period-mode');
    if (modeBar) {
      modeBar.querySelectorAll('[data-review-mode]').forEach(btn => {
        btn.onclick = () => {
          const nextMode = btn.dataset.reviewMode === 'year' ? 'year' : 'month';
          if (reviewMode === nextMode) return;
          reviewMode = nextMode;
          if (reviewMode === 'year') {
            reviewYear = Number((reviewMonth || month).slice(0, 4)) || currentRealYear();
          }
          renderMonthlyReviewPage(false);
        };
      });
    }
  }

  function buildFallbackReview(targetMonth) {
    const summary = ledgerView?.summary;
    const isSameMonth = summary?.month === targetMonth || month === targetMonth;
    const incomeCents = isSameMonth ? (summary?.totals?.income || 0) : 0;
    const expenseCents = isSameMonth ? (summary?.totals?.expense || 0) : 0;
    const incomeCount = isSameMonth ? (summary?.totals?.incomeCount || 0) : 0;
    const expenseCount = isSameMonth ? (summary?.totals?.expenseCount || 0) : 0;
    const prevMonthExpenseCents = isSameMonth ? (summary?.previous?.expense || 0) : 0;
    const budgetCents = isSameMonth && summary?.plans?.budget != null ? summary.plans.budget : null;
    const surplusCents = incomeCents - expenseCents;
    const savingsRatePct = incomeCents > 0 ? Math.round((surplusCents * 1000) / incomeCents) / 10 : null;
    const rawCats = isSameMonth
      ? (summary?.categories || []).filter(c => c.direction === 'EXPENSE' && c.amount > 0).slice(0, 3)
      : [];
    const topCategories = rawCats.map(c => ({
      name: c.name,
      amountCents: c.amount,
      sharePct: expenseCents > 0 ? Math.round((c.amount * 1000) / expenseCents) / 10 : 0,
      count: c.count || 1,
    }));
    let assetsTotal = 0;
    let debtTotal = 0;
    for (const a of accounts) {
      if (a.type === 'LIABILITY') debtTotal += a.amountCents;
      else assetsTotal += a.amountCents;
    }
    const endNet = assetsTotal - debtTotal;
    const startNet = assetPulse?.previousNetWorthCents != null ? assetPulse.previousNetWorthCents : endNet;
    const delta = endNet - startNet;
    const deltaPct = startNet > 0 ? Math.round((delta * 1000) / startNet) / 10 : null;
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
      startNetWorthCents: startNet,
      endNetWorthCents: endNet,
      netWorthDeltaCents: delta,
      netWorthDeltaPct: deltaPct,
      hasAssetSnapshots: accounts.length > 0,
      runway: window.LedgerAssetCfo?.resolveRunway?.() || {
        safetyCents: 0,
        liquidCents: 0,
        steadyCents: 0,
        monthlyBurnCents: 0,
        months: null,
        basis: 'NONE',
        sampledMonths: 0,
      },
      habitFingerprints: window.AskLedgerUI?.computeFallbackHabitFingerprints?.(targetMonth) || [],
    };
  }

  function loadMonthlyReview(targetMonth, force = false) {
    if (!force && cachedReview && cachedReview.month === targetMonth) return cachedReview;
    if (!native?.monthlyFinancialReview) {
      cachedReview = buildFallbackReview(targetMonth);
      return cachedReview;
    }
    try {
      const parsed = JSON.parse(native.monthlyFinancialReview(targetMonth));
      cachedReview = parsed;
      return parsed;
    } catch (_) {
      return { ok: false, error: '月度复盘读取失败，请重试' };
    }
  }

  function openMonthlyReview(targetMonth = month, fromPage = 'home') {
    bindEntryButtons();
    if (useThemeTwoReview()) {
      window.ThemeTwoMonthlyReport.openMonthlyReview(targetMonth, fromPage);
      return;
    }
    reviewMode = 'month';
    reviewMonth = targetMonth || month;
    reviewYear = Number(reviewMonth.slice(0, 4)) || currentRealYear();
    reviewReturnPage = fromPage === 'stats' ? 'stats' : 'home';
    cachedReview = null;
    go('monthly-review', null, false);
    $('monthly-review-title')?.focus({ preventScroll: true });
  }

  function closeMonthlyReview() {
    if (useThemeTwoReview()) {
      window.ThemeTwoMonthlyReport.closeMonthlyReview();
      return;
    }
    const dest = reviewReturnPage || 'home';
    go(dest, null, false);
  }

  function deriveHeroMetrics(data, annual = false) {
    const label = annual ? '年度' : '本月';
    if (data.incomeCents > 0) {
      const rate = data.savingsRatePct ?? 0;
      if (rate >= 0) {
        return {
          mode: 'savings',
          kicker: `${label}储蓄率`,
          heroRatio: `${rate.toFixed(1)}%`,
          heroAmountSub: `${label}结余 ${formatSignedYuan(data.surplusCents)}`,
          posterSafeSub: '自律记账 · 掌握生活主动权',
          tone: rate >= 25 ? 'good' : 'calm',
        };
      }
      return {
        mode: 'deficit',
        kicker: `${label}收支对比`,
        heroRatio: '收支超支',
        heroAmountSub: `${label}差额 ${formatSignedYuan(data.surplusCents)}`,
        posterSafeSub: annual ? '复盘全年收支 · 优化长期消费结构' : '复盘收支结构 · 下月从容调整',
        tone: 'warn',
      };
    }

    if (data.expenseCents > 0) {
      if (!annual && data.budgetCents !== null && data.budgetCents !== undefined && data.budgetCents > 0) {
        const execPct = (data.expenseCents * 100) / data.budgetCents;
        return {
          mode: 'budget',
          kicker: '月预算执行率',
          heroRatio: `${execPct.toFixed(1)}%`,
          heroAmountSub: `实付支出 ¥${money(data.expenseCents)} / 预算 ¥${money(data.budgetCents)}`,
          posterSafeSub: execPct <= 100 ? '预算节奏清晰可控' : '留意分类支出节奏',
          tone: execPct <= 100 ? 'good' : 'warn',
        };
      }
      const prevExpense = annual ? data.prevYearExpenseCents : data.prevMonthExpenseCents;
      if (prevExpense > 0) {
        const diffPct = ((data.expenseCents - prevExpense) * 100) / prevExpense;
        const saved = diffPct <= 0;
        return {
          mode: 'mom-expense',
          kicker: annual ? '较上年实付支出' : '较上月实付支出',
          heroRatio: saved ? `节支 ${Math.abs(diffPct).toFixed(1)}%` : `+${diffPct.toFixed(1)}%`,
          heroAmountSub: `${label}实付 ¥${money(data.expenseCents)} · ${annual ? '上年' : '上月'} ¥${money(prevExpense)}`,
          posterSafeSub: saved ? '消费更克制 · 持续优化结构' : '真实记录每一笔日常开销',
          tone: saved ? 'good' : 'calm',
        };
      }
      return {
        mode: 'expense-only',
        kicker: `${label}实付支出`,
        heroRatio: `${data.expenseCount || 1} 笔记录`,
        heroDisplayPage: `¥${money(data.expenseCents)}`,
        heroAmountSub: annual ? '记录全年收入后可自动核算年度储蓄率' : '记录收入或设置月预算，自动解锁月度储蓄率',
        posterSafeSub: `${label}已完成 ${data.expenseCount || 1} 笔消费复盘`,
        tone: 'calm',
      };
    }

    return {
      mode: 'empty',
      kicker: annual ? '年度财务复盘' : '月度财务复盘',
      heroRatio: '待记账',
      heroAmountSub: annual ? '该年暂无已入账收支记录' : '该月暂无已入账收支记录',
      posterSafeSub: annual ? '开启记录，沉淀你的年度财务轨迹' : '开启记录，沉淀你的月度财务轨迹',
      tone: 'calm',
    };
  }

  function buildFallbackAnnualReview(targetYear) {
    const activeBook = window.LedgerBooks?.activeBookUid?.() ?? null;
    const posted = (typeof records !== 'undefined' ? records : []).filter(r => {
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
      const ym = localTime(r.occurredAt).slice(0, 7);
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
      .map(c => ({
        ...c,
        sharePct: expenseCents > 0 ? Math.round((c.amountCents * 1000) / expenseCents) / 10 : 0,
      }));
    const activeMonthsCount = months.filter(m => m.expenseCents > 0 || m.incomeCents > 0).length;
    const peak = months.filter(m => m.expenseCents > 0).sort((a, b) => b.expenseCents - a.expenseCents)[0];
    let assetsTotal = 0;
    let debtTotal = 0;
    for (const a of (typeof accounts !== 'undefined' ? accounts : [])) {
      if (a.type === 'LIABILITY') debtTotal += a.amountCents;
      else assetsTotal += a.amountCents;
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
      hasAssetSnapshots: (typeof accounts !== 'undefined' ? accounts : []).length > 0,
      runway: window.LedgerAssetCfo?.resolveRunway?.() || {
        safetyCents: 0, liquidCents: 0, steadyCents: 0, monthlyBurnCents: 0, months: null, basis: 'NONE', sampledMonths: 0,
      },
    };
  }

  function loadAnnualReview(targetYear, force = false) {
    if (!force && cachedAnnualReview && cachedAnnualReview.year === targetYear) return cachedAnnualReview;
    if (!native?.annualFinancialReview) {
      cachedAnnualReview = buildFallbackAnnualReview(targetYear);
      return cachedAnnualReview;
    }
    try {
      const parsed = JSON.parse(native.annualFinancialReview(targetYear));
      cachedAnnualReview = parsed;
      return parsed;
    } catch (_) {
      return { ok: false, error: '年度复盘读取失败，请重试' };
    }
  }

  function renderReviewModeState() {
    const titleEl = $('monthly-review-title');
    if (titleEl) titleEl.textContent = reviewMode === 'year' ? '年度财务复盘' : '月度财务复盘';
    const modeBar = $('review-period-mode');
    if (modeBar) {
      modeBar.querySelectorAll('[data-review-mode]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.reviewMode === reviewMode));
      });
    }
    const stepper = document.querySelector('.monthly-review-stepper');
    if (stepper) stepper.setAttribute('aria-label', reviewMode === 'year' ? '切换复盘年份' : '切换复盘月份');
    const prevBtn = $('monthly-review-prev');
    if (prevBtn) prevBtn.setAttribute('aria-label', reviewMode === 'year' ? '上一年' : '上一个月');
    const nextBtn = $('monthly-review-next');
    if (nextBtn) nextBtn.setAttribute('aria-label', reviewMode === 'year' ? '下一年' : '下一个月');
  }

  function renderAnnualReviewPage(force = false) {
    const targetYear = reviewYear || currentRealYear();
    reviewYear = targetYear;
    const periodLabel = $('monthly-review-month');
    if (periodLabel) periodLabel.textContent = `${targetYear}年`;

    const nextBtn = $('monthly-review-next');
    const prevBtn = $('monthly-review-prev');
    const capYear = Math.max(currentRealYear(), Number(String(month || '').slice(0, 4)) || currentRealYear());
    if (nextBtn) nextBtn.disabled = targetYear >= capYear;
    if (prevBtn) prevBtn.disabled = targetYear <= 2000;

    const host = $('monthly-review-body');
    if (!host) return;
    const data = loadAnnualReview(targetYear, force);
    if (!data || !data.ok) {
      host.innerHTML = `<div class="monthly-review-error" role="alert">
        <p>${escapeText(data?.error || '年度复盘读取失败')}</p>
        <button type="button" id="monthly-review-retry">重试</button>
      </div>`;
      $('monthly-review-retry').onclick = () => renderMonthlyReviewPage(true);
      return;
    }

    const hero = deriveHeroMetrics(data, true);
    const runwayText = assetsHidden
      ? '****'
      : (window.LedgerAssetCfo?.formatRunwayMonths?.(data.runway?.months) || '待解锁');
    const runwayEst = !assetsHidden && data.runway?.months != null && data.runway?.basis !== 'PAST_3M';

    let netEndText = '暂未添加账户';
    let netDeltaText = '去资产页建立基线 ›';
    let netDeltaTone = 'flat';
    if (data.hasAssetSnapshots) {
      if (assetsHidden) {
        netEndText = '****';
        netDeltaText = '****';
      } else {
        netEndText = formatYuan(data.endNetWorthCents);
        if (data.netWorthDeltaCents === 0) {
          netDeltaText = '全年净变化 持平';
          netDeltaTone = 'flat';
        } else {
          const pctPart = data.netWorthDeltaPct !== null && data.netWorthDeltaPct !== undefined
            ? ` (${data.netWorthDeltaPct > 0 ? '+' : ''}${Number(data.netWorthDeltaPct).toFixed(1)}%)`
            : '';
          netDeltaText = `${formatSignedYuan(data.netWorthDeltaCents)}${pctPart}`;
          netDeltaTone = data.netWorthDeltaCents > 0 ? 'up' : 'down';
        }
      }
    }

    const months = data.months || [];
    const maxExp = Math.max(1, ...months.map(m => Number(m.expenseCents || 0)));
    const hasYearExpense = months.some(m => Number(m.expenseCents || 0) > 0);
    const cats = data.topCategories || [];

    host.innerHTML = `<article class="mr-card mr-hero-card" data-tone="${hero.tone}">
        <div class="mr-hero-head">
          <span class="mr-kicker">${escapeText(hero.kicker)}</span>
          <span class="mr-period-badge">${targetYear} 年 · ${data.activeMonthsCount || 0}/12 活跃月</span>
        </div>
        <strong class="mr-hero-value">${escapeText(hero.heroDisplayPage || hero.heroRatio)}</strong>
        <p class="mr-hero-sub">${escapeText(hero.heroAmountSub)}</p>
        <dl class="mr-cashflow-grid">
          <div>
            <dt>全年收入</dt>
            <dd>${data.incomeCents > 0 ? `¥${money(data.incomeCents)}` : '¥0.00'}</dd>
          </div>
          <div>
            <dt>实付支出</dt>
            <dd>¥${money(data.expenseCents)}</dd>
          </div>
          <div>
            <dt>全年结余</dt>
            <dd>${escapeText(formatSignedYuan(data.surplusCents))}</dd>
          </div>
        </dl>
      </article>

      <section class="mr-card mr-annual-chart-card" aria-label="全年各月支出趋势">
        <div class="mr-section-head">
          <h2>全年 12 月消费节奏</h2>
          <span>${data.peakMonth ? `峰值：${data.peakMonth}月` : '暂无支出峰值'}</span>
        </div>
        ${hasYearExpense ? `<div class="mr-annual-bars" role="img" aria-label="${targetYear}年1至12月支出柱状图">
          ${months.map(point => {
            const exp = Number(point.expenseCents || 0);
            const hPct = exp <= 0 ? 4 : Math.max(14, Math.round((exp * 100) / maxExp));
            const isPeak = data.peakMonth === point.month && exp > 0;
            return `<div class="mr-annual-col" data-peak="${isPeak ? 'true' : 'false'}" data-empty="${exp <= 0 ? 'true' : 'false'}">
              <div class="mr-annual-track"><span style="height:${hPct}%"></span></div>
              <small>${point.month}</small>
            </div>`;
          }).join('')}
        </div>` : `<p class="mr-annual-empty">暂无 ${targetYear} 年各月支出节奏记录</p>`}
      </section>

      <section class="mr-card mr-wealth-card" aria-label="年度资产演变与安全垫">
        <div class="mr-section-head">
          <h2>年度资产与安全垫</h2>
          <button type="button" class="mr-link-btn" id="mr-open-assets">我的资产 ›</button>
        </div>
        <div class="mr-wealth-grid">
          <div class="mr-wealth-cell">
            <span>年末净资产</span>
            <strong>${escapeText(netEndText)}</strong>
            <small data-tone="${netDeltaTone}">${escapeText(netDeltaText)}</small>
          </div>
          <div class="mr-wealth-cell">
            <span>自由生活跑道</span>
            <strong>${escapeText(runwayText)}${runwayEst ? '<em>估算</em>' : ''}</strong>
            <small>${assetsHidden ? '隐私隐藏中' : '活钱+稳健安全垫支撑'}</small>
          </div>
        </div>
      </section>

      <section class="mr-card mr-cats-card" aria-label="年度消费分类结构">
        <div class="mr-section-head">
          <h2>年度消费结构 Top 5</h2>
          <span>${data.expenseCount > 0 ? `共 ${data.expenseCount} 笔实付` : '暂无支出'}</span>
        </div>
        ${cats.length ? `<ol class="mr-cat-list">${cats.map((cat, idx) => `
          <li class="mr-cat-row">
            <div class="mr-cat-top">
              <span class="mr-cat-rank">0${idx + 1}</span>
              <strong class="mr-cat-name">${escapeText(cat.name)}</strong>
              <span class="mr-cat-count">${cat.count} 笔</span>
              <span class="mr-cat-amount">¥${money(cat.amountCents)}</span>
              <b class="mr-cat-pct">${Number(cat.sharePct).toFixed(1)}%</b>
            </div>
            <div class="mr-cat-bar" aria-hidden="true">
              <span data-rank="${idx}" style="width:${Math.max(3, Math.min(100, Number(cat.sharePct))).toFixed(1)}%"></span>
            </div>
          </li>`).join('')}</ol>` : `<div class="mr-empty-cats">
            <p>${targetYear} 年还没有已入账支出记录。</p>
            <button type="button" id="mr-go-manual">记一笔账</button>
          </div>`}
      </section>

      <footer class="mr-footer">
        <button type="button" class="mr-poster-primary" id="mr-generate-poster">
          <i class="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i>
          <span>生成年度隐私晒单卡（默认隐藏金额）</span>
        </button>
      </footer>`;

    $('mr-open-assets').onclick = () => go('assets');
    const manualBtn = $('mr-go-manual');
    if (manualBtn) {
      manualBtn.onclick = () => {
        go('home', null, false);
        setTimeout(() => {
          if (typeof beginManual === 'function') beginManual();
        }, 60);
      };
    }
    $('mr-generate-poster').onclick = () => openAnnualPoster(data);
  }

  function renderMonthlyReviewPage(force = false) {
    bindEntryButtons();
    if (useThemeTwoReview()) {
      window.ThemeTwoMonthlyReport.renderMonthlyReviewPage(force);
      return;
    }
    renderReviewModeState();
    if (reviewMode === 'year') {
      renderAnnualReviewPage(force);
      return;
    }
    const target = reviewMonth || month;
    reviewMonth = target;

    const monthLabel = $('monthly-review-month');
    if (monthLabel) monthLabel.textContent = formatMonthTitle(target);

    const prevBtn = $('monthly-review-prev');
    if (prevBtn) prevBtn.disabled = false;
    const nextBtn = $('monthly-review-next');
    if (nextBtn) {
      const cap = currentRealMonth();
      nextBtn.disabled = shiftYearMonth(target, 1) > cap && shiftYearMonth(target, 1) > month;
    }

    const host = $('monthly-review-body');
    if (!host) return;

    const data = loadMonthlyReview(target, force);
    if (!data || !data.ok) {
      host.innerHTML = `<div class="monthly-review-error" role="alert">
        <p>${escapeText(data?.error || '月度复盘读取失败')}</p>
        <button type="button" id="monthly-review-retry">重试</button>
      </div>`;
      $('monthly-review-retry').onclick = () => renderMonthlyReviewPage(true);
      return;
    }

    const hero = deriveHeroMetrics(data);
    const runwayText = assetsHidden
      ? '****'
      : (window.LedgerAssetCfo?.formatRunwayMonths?.(data.runway?.months) || '待解锁');
    const runwayEst = !assetsHidden && data.runway?.months != null && data.runway?.basis !== 'PAST_3M';

    let netEndText = '暂未添加账户';
    let netDeltaText = '去资产页建立基线 ›';
    let netDeltaTone = 'flat';
    if (data.hasAssetSnapshots) {
      if (assetsHidden) {
        netEndText = '****';
        netDeltaText = '****';
      } else {
        netEndText = formatYuan(data.endNetWorthCents);
        if (data.netWorthDeltaCents === 0) {
          netDeltaText = '较上期 持平';
          netDeltaTone = 'flat';
        } else {
          const pctPart = data.netWorthDeltaPct !== null && data.netWorthDeltaPct !== undefined
            ? ` (${data.netWorthDeltaPct > 0 ? '+' : ''}${Number(data.netWorthDeltaPct).toFixed(1)}%)`
            : '';
          netDeltaText = `${formatSignedYuan(data.netWorthDeltaCents)}${pctPart}`;
          netDeltaTone = data.netWorthDeltaCents > 0 ? 'up' : 'down';
        }
      }
    }

    const cats = data.topCategories || [];
    const insightsParts = [];
    if (Number(data.elapsedDays || 0) > 0) {
      insightsParts.push(`<span class="mr-insight-pill">零消费 ${Number(data.zeroSpendDays || 0)} 天 / ${Number(data.elapsedDays)} 天</span>`);
    }
    if (data.topMerchant && data.topMerchant.merchantName) {
      insightsParts.push(`<span class="mr-insight-pill">常去 ${escapeText(data.topMerchant.merchantName)} · ${Number(data.topMerchant.count || 0)} 次</span>`);
    }
    const insightsHtml = insightsParts.length
      ? `<div class="mr-insights-strip" aria-label="消费节奏亮点">${insightsParts.join('')}</div>`
      : '';
    host.innerHTML = `<article class="mr-card mr-hero-card" data-tone="${hero.tone}">
        <div class="mr-hero-head">
          <span class="mr-kicker">${escapeText(hero.kicker)}</span>
          <span class="mr-period-badge">${escapeText(target)}</span>
        </div>
        <strong class="mr-hero-value">${escapeText(hero.heroDisplayPage || hero.heroRatio)}</strong>
        <p class="mr-hero-sub">${escapeText(hero.heroAmountSub)}</p>
        <dl class="mr-cashflow-grid">
          <div>
            <dt>本月收入</dt>
            <dd>${data.incomeCents > 0 ? `¥${money(data.incomeCents)}` : '¥0.00'}</dd>
          </div>
          <div>
            <dt>实付支出</dt>
            <dd>¥${money(data.expenseCents)}</dd>
          </div>
          <div>
            <dt>收支结余</dt>
            <dd>${escapeText(formatSignedYuan(data.surplusCents))}</dd>
          </div>
        </dl>
        ${insightsHtml}
      </article>

      <section class="mr-card mr-wealth-card" aria-label="财富与自由跑道">
        <div class="mr-section-head">
          <h2>资产联动与安全垫</h2>
          <button type="button" class="mr-link-btn" id="mr-open-assets">我的资产 ›</button>
        </div>
        <div class="mr-wealth-grid">
          <div class="mr-wealth-cell">
            <span>月末净资产</span>
            <strong>${escapeText(netEndText)}</strong>
            <small data-tone="${netDeltaTone}">${escapeText(netDeltaText)}</small>
          </div>
          <div class="mr-wealth-cell">
            <span>自由生活跑道</span>
            <strong>${escapeText(runwayText)}${runwayEst ? '<em>估算</em>' : ''}</strong>
            <small>${assetsHidden ? '隐私隐藏中' : '活钱+稳健安全垫支撑'}</small>
          </div>
        </div>
      </section>

      <section class="mr-card mr-cats-card" aria-label="消费分类结构">
        <div class="mr-section-head">
          <h2>本月消费结构 Top 3</h2>
          <span>${data.expenseCount > 0 ? `共 ${data.expenseCount} 笔实付` : '暂无支出'}</span>
        </div>
        ${cats.length ? `<ol class="mr-cat-list">${cats.map((cat, idx) => `
          <li class="mr-cat-row">
            <div class="mr-cat-top">
              <span class="mr-cat-rank">0${idx + 1}</span>
              <strong class="mr-cat-name">${escapeText(cat.name)}</strong>
              <span class="mr-cat-count">${cat.count} 笔</span>
              <span class="mr-cat-amount">¥${money(cat.amountCents)}</span>
              <b class="mr-cat-pct">${Number(cat.sharePct).toFixed(1)}%</b>
            </div>
            <div class="mr-cat-bar" aria-hidden="true">
              <span data-rank="${idx}" style="width:${Math.max(3, Math.min(100, Number(cat.sharePct))).toFixed(1)}%"></span>
            </div>
          </li>`).join('')}</ol>` : `<div class="mr-empty-cats">
            <p>本月还没有已入账支出，记一笔日常开销即可生成消费结构。</p>
            <button type="button" id="mr-go-manual">记一笔账</button>
          </div>`}
      </section>

      ${Array.isArray(data.habitFingerprints) && data.habitFingerprints.length ? `
      <section class="mr-card mr-fingerprints-card" aria-label="隐形消费习惯微洞察">
        <div class="mr-section-head">
          <h2>隐形消费习惯微洞察</h2>
          <span>点按查看明细</span>
        </div>
        <div class="mr-fp-list">
          ${data.habitFingerprints.map((fp, idx) => `
            <button type="button" class="mr-fp-row is-${escapeText(fp.tone || 'lavender')}" data-mr-fingerprint="${idx}">
              <div class="mr-fp-top">
                <span class="mr-fp-badge is-${escapeText(fp.tone || 'lavender')}">${escapeText(fp.badge || '微洞察')}</span>
                <span class="mr-fp-metric">${escapeText(fp.metricLabel || '')} ›</span>
              </div>
              <strong class="mr-fp-title">${escapeText(fp.title || '')}</strong>
              <p class="mr-fp-summary">${escapeText(fp.summary || '')}</p>
            </button>`).join('')}
        </div>
      </section>` : ''}

      <footer class="mr-footer">
        <button type="button" class="mr-poster-primary" id="mr-generate-poster">
          <i class="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i>
          <span>生成隐私晒单卡（默认隐藏金额）</span>
        </button>
      </footer>`;

    $('mr-open-assets').onclick = () => go('assets');
    host.querySelectorAll('[data-mr-fingerprint]').forEach(btn => {
      btn.onclick = () => {
        const fps = Array.isArray(data.habitFingerprints) ? data.habitFingerprints : [];
        const fp = fps[Number(btn.dataset.mrFingerprint)];
        if (fp) window.AskLedgerUI?.openFromFingerprint?.(fp);
      };
    });
    const manualBtn = $('mr-go-manual');
    if (manualBtn) {
      manualBtn.onclick = () => {
        go('home', null, false);
        setTimeout(() => {
          if (typeof beginManual === 'function') beginManual();
        }, 60);
      };
    }
    $('mr-generate-poster').onclick = () => openMonthlyPoster(data);
  }

  /* ==================== Pure Offline <canvas> Poster Engine ==================== */
  function fillRoundRect(ctx, x, y, w, h, r, fillStyle, strokeStyle = null, lineWidth = 1) {
    const radius = Math.min(r, w / 2, h / 2);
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
    while (out.length > 1 && ctx.measureText(out + '…').width > maxWidth) {
      out = out.slice(0, -1);
    }
    return out + '…';
  }

  function drawPaperFrame(ctx, kicker, title, subtitleRight, hideAmounts, pal) {
    const p = pal || posterPalette();
    const bg = ctx.createLinearGradient(0, 0, 0, POSTER_H);
    bg.addColorStop(0, p.bgStops[0]);
    bg.addColorStop(0.55, p.bgStops[1]);
    bg.addColorStop(1, p.bgStops[2]);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, POSTER_W, POSTER_H);

    // Subtle ruling lines
    ctx.strokeStyle = p.ruleStroke;
    ctx.lineWidth = 1;
    for (let y = 120; y < POSTER_H - 100; y += 48) {
      ctx.beginPath();
      ctx.moveTo(56, y);
      ctx.lineTo(POSTER_W - 56, y);
      ctx.stroke();
    }

    // Radial glow top-right
    const glow = ctx.createRadialGradient(POSTER_W - 140, 120, 20, POSTER_W - 140, 120, 420);
    glow.addColorStop(0, p.glowColor);
    glow.addColorStop(1, 'rgba(232, 138, 94, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, POSTER_W, 600);

    // Outer double border
    fillRoundRect(ctx, 36, 36, POSTER_W - 72, POSTER_H - 72, 36, null, p.frameOuter, 2);
    fillRoundRect(ctx, 48, 48, POSTER_W - 96, POSTER_H - 96, 28, null, p.frameInner, 1);

    // Top kicker & privacy badge
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = `700 24px ${POSTER_FONT}`;
    ctx.fillStyle = p.kicker;
    ctx.fillText(kicker, 88, 108);

    const badgeText = hideAmounts ? '隐私安全 · 已隐藏金额' : '个人留档 · 含金额明细';
    ctx.font = `600 23px ${POSTER_FONT}`;
    const bw = ctx.measureText(badgeText).width + 44;
    const bx = POSTER_W - 88 - bw;
    fillRoundRect(
      ctx,
      bx,
      84,
      bw,
      48,
      24,
      hideAmounts ? p.badgeBgHide : p.badgeBgShow,
      hideAmounts ? p.badgeEdgeHide : p.badgeEdgeShow,
      1.5
    );
    ctx.fillStyle = hideAmounts ? p.badgeInkHide : p.badgeInkShow;
    ctx.textAlign = 'center';
    ctx.fillText(badgeText, bx + bw / 2, 109);

    // Main title
    ctx.textAlign = 'left';
    ctx.font = `800 54px ${POSTER_FONT}`;
    ctx.fillStyle = p.ink;
    ctx.fillText(title, 88, 182);

    if (subtitleRight) {
      ctx.textAlign = 'right';
      ctx.font = `600 26px ${POSTER_FONT}`;
      ctx.fillStyle = p.muted;
      ctx.fillText(subtitleRight, POSTER_W - 88, 186);
    }
  }

  function drawFooterSeal(ctx, sealTop, sealBottom, slogan, autoCapturePct, pal) {
    const p = pal || posterPalette();
    const fy = POSTER_H - 148;
    ctx.strokeStyle = p.frameInner;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(88, fy - 24);
    ctx.lineTo(POSTER_W - 88, fy - 24);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `800 32px ${POSTER_FONT}`;
    ctx.fillStyle = p.ink;
    ctx.fillText('77记账 · 本地离线账本', 88, fy + 22);

    const pctNum = Number(autoCapturePct || 0);
    if (pctNum > 0) {
      const tagText = `自动无感记账 ${pctNum}%`;
      ctx.font = `700 21px ${POSTER_FONT}`;
      const tw = ctx.measureText(tagText).width + 28;
      fillRoundRect(ctx, 456, fy + 4, tw, 36, 18, p.badgeBgHide, p.badgeEdgeHide, 1.2);
      ctx.fillStyle = p.badgeInkHide;
      ctx.textAlign = 'center';
      ctx.fillText(tagText, 456 + tw / 2, fy + 22);
      ctx.textAlign = 'left';
    }

    ctx.font = `500 24px ${POSTER_FONT}`;
    ctx.fillStyle = p.muted;
    ctx.fillText(slogan, 88, fy + 64);

    // Stamp on the right
    ctx.save();
    ctx.translate(POSTER_W - 156, fy + 38);
    ctx.rotate(-0.08);
    fillRoundRect(ctx, -68, -44, 136, 88, 16, p.sealBg, p.sealEdge, 3);
    fillRoundRect(ctx, -60, -36, 120, 72, 11, null, p.sealInner, 1.2);
    ctx.fillStyle = p.sealEdge;
    ctx.font = `800 24px ${POSTER_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(sealTop, 0, -11);
    ctx.fillText(sealBottom, 0, 17);
    ctx.restore();
  }

  function drawMonthlyPosterCanvas(canvas, data, hideAmounts) {
    canvas.width = POSTER_W;
    canvas.height = POSTER_H;
    const ctx = canvas.getContext('2d');
    const p = posterPalette();
    const hero = deriveHeroMetrics(data);

    drawPaperFrame(ctx, 'MONTHLY CFO REPORT', formatPosterMonth(data.month), '', hideAmounts, p);

    // 1. Hero Card (y = 236..560)
    fillRoundRect(ctx, 84, 236, POSTER_W - 168, 320, 32, p.cardBg, p.cardEdge, 2);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `700 28px ${POSTER_FONT}`;
    ctx.fillStyle = p.muted;
    ctx.fillText(hero.kicker, 132, 296);

    const heroMainText = hideAmounts
      ? hero.heroRatio
      : (hero.mode === 'expense-only' ? `¥${money(data.expenseCents)}` : hero.heroRatio);
    ctx.font = `800 104px ${POSTER_FONT}`;
    ctx.fillStyle = hero.tone === 'warn' ? p.accentWarn : p.accent;
    ctx.fillText(truncateCanvasText(ctx, heroMainText, POSTER_W - 264), 132, 408);

    ctx.font = `600 28px ${POSTER_FONT}`;
    ctx.fillStyle = p.ink2;
    const subLine = hideAmounts
      ? hero.posterSafeSub
      : `结余 ${formatSignedYuan(data.surplusCents)}  ·  收入 ¥${money(data.incomeCents)}  ·  实付 ¥${money(data.expenseCents)}`;
    ctx.fillText(truncateCanvasText(ctx, subLine, POSTER_W - 264), 132, 504);

    // 2. Dual Sub-Cards (y = 584..796)
    const cardW = (POSTER_W - 168 - 28) / 2;
    fillRoundRect(ctx, 84, 584, cardW, 212, 28, p.cardBg, p.cardEdge, 2);
    fillRoundRect(ctx, 84 + cardW + 28, 584, cardW, 212, 28, p.cardBg, p.cardEdge, 2);

    // Left Sub-Card: Net Worth MoM
    ctx.font = `600 26px ${POSTER_FONT}`;
    ctx.fillStyle = p.muted;
    ctx.fillText('净资产环比', 124, 634);

    let nwBig = '已建基线';
    let nwSub = '月度资产快照记录';
    if (!data.hasAssetSnapshots) {
      nwBig = '待建档';
      nwSub = '开启资产快照追踪';
    } else if (hideAmounts) {
      if (data.netWorthDeltaCents === 0) {
        nwBig = '持平 0.0%';
      } else if (data.netWorthDeltaPct !== null && data.netWorthDeltaPct !== undefined) {
        nwBig = `${data.netWorthDeltaPct > 0 ? '+' : ''}${Number(data.netWorthDeltaPct).toFixed(1)}%`;
      } else {
        nwBig = data.netWorthDeltaCents > 0 ? '稳步增长' : '结构调整';
      }
      nwSub = '较上期净资产变化率';
    } else {
      nwBig = formatSignedYuan(data.netWorthDeltaCents);
      const pctSuffix = data.netWorthDeltaPct != null
        ? ` (${data.netWorthDeltaPct > 0 ? '+' : ''}${Number(data.netWorthDeltaPct).toFixed(1)}%)`
        : '';
      nwSub = `月末 ¥${money(data.endNetWorthCents)}${pctSuffix}`;
    }
    ctx.font = `800 50px ${POSTER_FONT}`;
    ctx.fillStyle = data.netWorthDeltaCents >= 0 ? p.positive : p.muted;
    ctx.fillText(truncateCanvasText(ctx, nwBig, cardW - 80), 124, 704);
    ctx.font = `500 23px ${POSTER_FONT}`;
    ctx.fillStyle = p.muted;
    ctx.fillText(truncateCanvasText(ctx, nwSub, cardW - 80), 124, 758);

    // Right Sub-Card: Survival Runway
    const rx = 84 + cardW + 28;
    ctx.font = `600 26px ${POSTER_FONT}`;
    ctx.fillStyle = p.muted;
    ctx.fillText('自由生活跑道', rx + 40, 634);

    const monthsLabel = window.LedgerAssetCfo?.formatRunwayMonths?.(data.runway?.months) || '蓄力中';
    ctx.font = `800 50px ${POSTER_FONT}`;
    ctx.fillStyle = p.ink;
    ctx.fillText(truncateCanvasText(ctx, monthsLabel, cardW - 80), rx + 40, 704);

    const runwaySub = hideAmounts
      ? (data.runway?.basis && data.runway.basis !== 'PAST_3M' && data.runway?.months != null ? '安全垫估算支撑时长' : '活钱+稳健安全垫支撑')
      : `安全垫 ¥${money(data.runway?.safetyCents || 0)}`;
    ctx.font = `500 23px ${POSTER_FONT}`;
    ctx.fillStyle = p.muted;
    ctx.fillText(truncateCanvasText(ctx, runwaySub, cardW - 80), rx + 40, 758);

    // 3. Top 3 Expense Structure Card (y = 824..1232)
    fillRoundRect(ctx, 84, 824, POSTER_W - 168, 404, 30, p.cardBg, p.cardEdge, 2);
    ctx.font = `700 28px ${POSTER_FONT}`;
    ctx.fillStyle = p.ink;
    ctx.fillText('本月消费结构 TOP 3', 128, 878);

    ctx.textAlign = 'right';
    ctx.font = `500 24px ${POSTER_FONT}`;
    ctx.fillStyle = p.muted;
    const posterRightMeta = [];
    if (Number(data.elapsedDays || 0) > 0) posterRightMeta.push(`零消费 ${Number(data.zeroSpendDays || 0)} 天`);
    posterRightMeta.push(data.expenseCount > 0 ? `共 ${data.expenseCount} 笔实付消费` : '极简生活月');
    ctx.fillText(
      posterRightMeta.join(' · '),
      POSTER_W - 128,
      878
    );

    const cats = (data.topCategories || []).slice(0, 3);
    if (!cats.length) {
      ctx.textAlign = 'center';
      ctx.font = `600 28px ${POSTER_FONT}`;
      ctx.fillStyle = p.muted;
      ctx.fillText('本月暂无消费分类支出记录', POSTER_W / 2, 1036);
    } else {
      cats.forEach((cat, idx) => {
        const rowY = 944 + idx * 96;
        ctx.textAlign = 'left';
        ctx.font = `700 28px ${POSTER_FONT}`;
        ctx.fillStyle = p.ink;
        ctx.fillText(`0${idx + 1}  ${truncateCanvasText(ctx, cat.name, 340)}`, 128, rowY);

        ctx.textAlign = 'right';
        ctx.font = `700 28px ${POSTER_FONT}`;
        ctx.fillStyle = p.ink2;
        const rightLabel = hideAmounts
          ? `${Number(cat.sharePct).toFixed(1)}%  ·  ${cat.count} 笔`
          : `¥${money(cat.amountCents)}  ·  ${Number(cat.sharePct).toFixed(1)}%`;
        ctx.fillText(rightLabel, POSTER_W - 128, rowY);

        const trackX = 128;
        const trackW = POSTER_W - 256;
        fillRoundRect(ctx, trackX, rowY + 24, trackW, 18, 9, p.track);
        const fillW = Math.max(24, Math.min(trackW, (trackW * Number(cat.sharePct)) / 100));
        fillRoundRect(ctx, trackX, rowY + 24, fillW, 18, 9, p.catBarColors[idx % p.catBarColors.length]);
      });
    }

    drawFooterSeal(ctx, '自律', '复盘', '数据仅存本机 · 不联网不上传 · 安心记录真实生活', data.autoCapturePct, p);
  }

  function drawCheckupPosterCanvas(canvas, summary, hideAmounts) {
    canvas.width = POSTER_W;
    canvas.height = POSTER_H;
    const ctx = canvas.getContext('2d');
    const p = posterPalette();
    const dateStr = localTime(summary.at || Date.now()).slice(0, 10).replaceAll('-', '.');
    const runway = summary.runway || window.LedgerAssetCfo?.resolveRunway?.() || {};

    drawPaperFrame(ctx, 'ASSET CHECKUP', '资产盘点打卡', dateStr, hideAmounts, p);

    // 1. Hero Card
    fillRoundRect(ctx, 84, 236, POSTER_W - 168, 320, 32, p.cardBg, p.cardEdge, 2);
    const diffCents = summary.afterNetCents - summary.beforeNetCents;
    const pct = summary.beforeNetCents > 0 ? (diffCents * 100) / summary.beforeNetCents : null;

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `700 28px ${POSTER_FONT}`;
    ctx.fillStyle = p.muted;
    ctx.fillText(hideAmounts ? '较上次盘点净资产变化' : '本期盘点净资产', 132, 296);

    let heroBig;
    if (hideAmounts) {
      if (diffCents === 0) heroBig = '账实相符';
      else if (pct !== null) heroBig = `${pct > 0 ? '+' : ''}${pct.toFixed(2)}%`;
      else heroBig = diffCents > 0 ? '稳健增值' : '已核对';
    } else {
      heroBig = formatYuan(summary.afterNetCents);
    }
    ctx.font = `800 100px ${POSTER_FONT}`;
    ctx.fillStyle = diffCents >= 0 ? p.positive : p.accent;
    ctx.fillText(truncateCanvasText(ctx, heroBig, POSTER_W - 264), 132, 408);

    const subText = hideAmounts
      ? `已核对 ${summary.checkedCount} 个账户  ·  ${summary.changedCount} 个余额更新`
      : `较盘点前 ${formatSignedYuan(diffCents)}${pct !== null && diffCents !== 0 ? ` (${pct > 0 ? '+' : ''}${pct.toFixed(2)}%)` : ''}  ·  已核 ${summary.checkedCount} 个账户`;
    ctx.font = `600 28px ${POSTER_FONT}`;
    ctx.fillStyle = p.ink2;
    ctx.fillText(truncateCanvasText(ctx, subText, POSTER_W - 264), 132, 504);

    // 2. Dual Sub-Cards
    const cardW = (POSTER_W - 168 - 28) / 2;
    fillRoundRect(ctx, 84, 584, cardW, 212, 28, p.cardBg, p.cardEdge, 2);
    fillRoundRect(ctx, 84 + cardW + 28, 584, cardW, 212, 28, p.cardBg, p.cardEdge, 2);

    ctx.font = `600 26px ${POSTER_FONT}`;
    ctx.fillStyle = p.muted;
    ctx.fillText('自由生活跑道', 124, 634);

    const monthsLabel = window.LedgerAssetCfo?.formatRunwayMonths?.(runway.months) || '蓄力中';
    ctx.font = `800 50px ${POSTER_FONT}`;
    ctx.fillStyle = p.ink;
    ctx.fillText(truncateCanvasText(ctx, monthsLabel, cardW - 80), 124, 704);
    ctx.font = `500 23px ${POSTER_FONT}`;
    ctx.fillStyle = p.muted;
    ctx.fillText(
      hideAmounts ? '活钱+稳健安全垫支撑' : `安全垫 ¥${money(runway.safetyCents || 0)}`,
      124,
      758
    );

    const rx = 84 + cardW + 28;
    ctx.font = `600 26px ${POSTER_FONT}`;
    ctx.fillStyle = p.muted;
    ctx.fillText('资产负债健康度', rx + 40, 634);

    const debtHealth = summary.afterDebtCents <= 0
      ? '零负债'
      : summary.afterAssetsCents > 0
        ? `负债率 ${Math.min(999.9, (summary.afterDebtCents * 100) / summary.afterAssetsCents).toFixed(1)}%`
        : '已核对';
    ctx.font = `800 50px ${POSTER_FONT}`;
    ctx.fillStyle = summary.afterDebtCents <= 0 ? p.positive : p.ink;
    ctx.fillText(truncateCanvasText(ctx, debtHealth, cardW - 80), rx + 40, 704);
    ctx.font = `500 23px ${POSTER_FONT}`;
    ctx.fillStyle = p.muted;
    ctx.fillText(
      hideAmounts ? '真实盘点 · 账实一致' : `总资产 ¥${money(summary.afterAssetsCents)}`,
      rx + 40,
      758
    );

    // 3. Four-Buckets Structure Card (y = 824..1232)
    fillRoundRect(ctx, 84, 824, POSTER_W - 168, 404, 30, p.cardBg, p.cardEdge, 2);
    ctx.textAlign = 'left';
    ctx.font = `700 28px ${POSTER_FONT}`;
    ctx.fillStyle = p.ink;
    ctx.fillText('四笔钱资产配置比例', 128, 878);

    const breakdown = window.LedgerAssetCfo?.computeBucketBreakdown?.() || { totalAssets: 0, items: [] };
    const barX = 128;
    const barW = POSTER_W - 256;
    fillRoundRect(ctx, barX, 916, barW, 24, 12, p.track);
    if (breakdown.totalAssets > 0) {
      let cursorX = barX;
      const nonZero = breakdown.items.filter(i => i.amountCents > 0);
      nonZero.forEach((item, idx) => {
        const segW = idx === nonZero.length - 1
          ? barX + barW - cursorX
          : Math.max(10, Math.round((barW * item.pct) / 100));
        ctx.fillStyle = p.bucketColors[item.key] || p.accent;
        ctx.fillRect(cursorX, 916, Math.max(0, segW), 24);
        cursorX += segW;
      });
    }

    breakdown.items.forEach((item, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const cellX = 128 + col * ((barW + 32) / 2);
      const cellY = 978 + row * 112;
      const cellW = (barW - 32) / 2;

      fillRoundRect(ctx, cellX, cellY, cellW, 92, 18, p.subCardBg, p.subCardEdge, 1.5);
      ctx.fillStyle = p.bucketColors[item.key] || p.accent;
      ctx.beginPath();
      ctx.arc(cellX + 30, cellY + 34, 9, 0, Math.PI * 2);
      ctx.fill();

      ctx.textAlign = 'left';
      ctx.font = `700 25px ${POSTER_FONT}`;
      ctx.fillStyle = p.ink;
      ctx.fillText(item.label, cellX + 50, cellY + 34);

      ctx.textAlign = 'right';
      ctx.font = `800 27px ${POSTER_FONT}`;
      ctx.fillStyle = p.ink2;
      ctx.fillText(`${item.pct.toFixed(1)}%`, cellX + cellW - 24, cellY + 34);

      ctx.textAlign = 'left';
      ctx.font = `500 21px ${POSTER_FONT}`;
      ctx.fillStyle = p.muted;
      const detail = hideAmounts
        ? (window.LedgerAccountFx?.ACCOUNT_BUCKET_META?.[item.key]?.desc || '')
        : `¥${money(item.amountCents)}`;
      ctx.fillText(truncateCanvasText(ctx, detail, cellW - 48), cellX + 24, cellY + 68);
    });

    drawFooterSeal(ctx, '账实', '相符', '3 分钟极速盘点 · 默认隐藏金额安心晒单打卡', 0, p);
  }

  function openPosterPreviewSheet({ type, tag, renderCanvas }) {
    let hideAmounts = true; // Strictly default ON for social safety!
    const safeTip = type === 'milestone'
      ? '已自动隐去所有具体金额，仅展示里程碑称号、达成日期与脱敏纪念摘要，可放心分享到社区。'
      : type === 'checkup'
        ? '已自动隐去所有具体金额，仅展示变化率、配置占比与跑道月数，可放心分享到社交社区。'
        : type === 'book'
          ? '已自动隐去所有具体金额，仅展示预算执行率、历时天数与支出结构占比，可放心分享项目归档成果。'
          : '已自动隐去所有具体金额，仅展示储蓄率、占比与跑道月数，可放心分享到社交社区。';
    const canvasAria = type === 'milestone'
      ? '77记账财务里程碑纪念晒单卡预览'
      : type === 'monthly'
        ? '月度财务复盘晒单海报预览'
        : type === 'annual'
          ? '年度财务复盘晒单海报预览'
          : type === 'book'
            ? '项目账本结项晒单海报预览'
            : '资产盘点打卡晒单海报预览';
    const sheetTitle = type === 'milestone' ? '生成纪念晒单卡' : '生成晒单战报卡';

    showSheet(
      sheetTitle,
      `<div class="poster-sheet-body">
        <div class="poster-privacy-switch" role="group" aria-label="晒单金额隐私模式">
          <button type="button" data-poster-privacy="hide" aria-pressed="true">隐藏金额（推荐）</button>
          <button type="button" data-poster-privacy="show" aria-pressed="false">显示金额</button>
        </div>
        <div class="poster-canvas-stage">
          <canvas id="cfo-poster-canvas" class="cfo-poster-canvas" width="${POSTER_W}" height="${POSTER_H}" aria-label="${canvasAria}"></canvas>
        </div>
        <p class="poster-privacy-tip" id="poster-privacy-tip">${safeTip}</p>
        <div class="poster-sheet-actions">
          <button type="button" class="poster-btn-secondary" id="poster-save-album">
            <i class="fa-regular fa-bookmark" aria-hidden="true"></i>
            <span>保存到相册</span>
          </button>
          <button type="button" class="poster-btn-primary" id="poster-share-system">
            <i class="fa-solid fa-share-nodes" aria-hidden="true"></i>
            <span>分享卡片</span>
          </button>
        </div>
      </div>`,
      'cfo-poster'
    );

    const canvas = $('cfo-poster-canvas');
    const tip = $('poster-privacy-tip');

    const repaint = () => {
      renderCanvas(canvas, hideAmounts);
      document.querySelectorAll('[data-poster-privacy]').forEach(btn => {
        const isHideBtn = btn.dataset.posterPrivacy === 'hide';
        btn.setAttribute('aria-pressed', String(isHideBtn === hideAmounts));
      });
      if (tip) {
        tip.textContent = hideAmounts
          ? safeTip
          : '当前包含具体人民币金额，适合保存在个人相册留档，公开分享前建议切回「隐藏金额」。';
      }
    };

    repaint();

    document.querySelectorAll('[data-poster-privacy]').forEach(btn => {
      btn.onclick = () => {
        const nextHide = btn.dataset.posterPrivacy === 'hide';
        if (nextHide === hideAmounts) return;
        hideAmounts = nextHide;
        repaint();
      };
    });

    const exportAction = mode => {
      let dataUrl;
      try {
        dataUrl = canvas.toDataURL('image/png');
      } catch (_) {
        notify('生成海报图片失败，请重试');
        return;
      }
      if (!native?.exportPosterCard) {
        notify('请在 Android 应用中保存或分享海报');
        return;
      }
      let res;
      try {
        res = JSON.parse(native.exportPosterCard(JSON.stringify({
          mode,
          tag: `${tag}-${hideAmounts ? 'safe' : 'full'}`,
          base64Png: dataUrl,
        })));
      } catch (_) {
        notify('海报导出失败，请稍后重试');
        return;
      }
      if (!res.ok) {
        notify(res.error || '海报导出失败');
        return;
      }
      if (mode === 'save') {
        notify('已保存至系统相册');
      }
    };

    $('poster-save-album').onclick = () => exportAction('save');
    $('poster-share-system').onclick = () => exportAction('share');
  }

  function drawAnnualPosterCanvas(canvas, data, hideAmounts) {
    canvas.width = POSTER_W;
    canvas.height = POSTER_H;
    const ctx = canvas.getContext('2d');
    const p = posterPalette();
    const hero = deriveHeroMetrics(data, true);

    drawPaperFrame(
      ctx,
      'ANNUAL CFO REPORT',
      `${data.year} 年度财务复盘`,
      `${data.activeMonthsCount || 0} / 12 活跃月`,
      hideAmounts,
      p
    );

    // 1. Annual Hero Card (y = 236..518)
    fillRoundRect(ctx, 84, 236, POSTER_W - 168, 282, 32, p.cardBg, p.cardEdge, 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `700 28px ${POSTER_FONT}`;
    ctx.fillStyle = p.muted;
    ctx.fillText(hero.kicker, 132, 290);

    const heroMainText = hideAmounts
      ? hero.heroRatio
      : (hero.mode === 'expense-only' ? `¥${money(data.expenseCents)}` : hero.heroRatio);
    ctx.font = `800 96px ${POSTER_FONT}`;
    ctx.fillStyle = hero.tone === 'warn' ? p.accentWarn : p.accent;
    ctx.fillText(truncateCanvasText(ctx, heroMainText, POSTER_W - 264), 132, 392);

    ctx.font = `600 26px ${POSTER_FONT}`;
    ctx.fillStyle = p.ink2;
    const subLine = hideAmounts
      ? hero.posterSafeSub
      : `结余 ${formatSignedYuan(data.surplusCents)}  ·  收入 ¥${money(data.incomeCents)}  ·  实付 ¥${money(data.expenseCents)}`;
    ctx.fillText(truncateCanvasText(ctx, subLine, POSTER_W - 264), 132, 474);

    // 2. 12-Month Expense Cadence Bar Chart (y = 544..822)
    fillRoundRect(ctx, 84, 544, POSTER_W - 168, 278, 30, p.cardBg, p.cardEdge, 2);
    ctx.textAlign = 'left';
    ctx.font = `700 27px ${POSTER_FONT}`;
    ctx.fillStyle = p.ink;
    ctx.fillText('全年 12 月消费节奏', 128, 596);
    ctx.textAlign = 'right';
    ctx.font = `600 24px ${POSTER_FONT}`;
    ctx.fillStyle = p.muted;
    ctx.fillText(data.peakMonth ? `消费峰值：${data.peakMonth}月` : '稳健节奏', POSTER_W - 128, 596);

    const months = data.months || Array.from({ length: 12 }, (_, idx) => ({ month: idx + 1, expenseCents: 0 }));
    const maxExp = Math.max(1, ...months.map(m => Number(m.expenseCents || 0)));
    const chartLeft = 128;
    const chartW = POSTER_W - 256;
    const colW = chartW / 12;
    const barW = Math.min(40, colW - 18);
    const barBottom = 758;
    const barMaxH = 122;
    months.forEach((point, idx) => {
      const exp = Number(point.expenseCents || 0);
      const bh = exp <= 0 ? 8 : Math.max(18, Math.round((exp * barMaxH) / maxExp));
      const bx = chartLeft + idx * colW + (colW - barW) / 2;
      const by = barBottom - bh;
      const isPeak = data.peakMonth === point.month && exp > 0;
      const color = exp <= 0 ? p.barMuted : (isPeak ? p.barPeak : p.barNormal);
      fillRoundRect(ctx, bx, by, barW, bh, 9, color);

      ctx.textAlign = 'center';
      ctx.font = `${isPeak ? '800' : '600'} 21px ${POSTER_FONT}`;
      ctx.fillStyle = isPeak ? p.accentWarn : p.muted;
      ctx.fillText(`${point.month}月`, bx + barW / 2, 788);
    });

    // 3. Lower Split: Wealth YoY + Top 3 Categories (y = 846..1234)
    const halfW = (POSTER_W - 168 - 26) / 2;
    fillRoundRect(ctx, 84, 846, halfW, 388, 28, p.cardBg, p.cardEdge, 2);
    fillRoundRect(ctx, 84 + halfW + 26, 846, halfW, 388, 28, p.cardBg, p.cardEdge, 2);

    ctx.textAlign = 'left';
    ctx.font = `700 26px ${POSTER_FONT}`;
    ctx.fillStyle = p.ink;
    ctx.fillText('年度资产与安全垫', 120, 898);

    ctx.font = `600 23px ${POSTER_FONT}`;
    ctx.fillStyle = p.muted;
    ctx.fillText('净资产变动', 120, 954);
    let nwBig = '待建档';
    if (data.hasAssetSnapshots) {
      if (hideAmounts) {
        if (data.netWorthDeltaCents === 0) nwBig = '持平 0.0%';
        else if (data.netWorthDeltaPct != null) nwBig = `${data.netWorthDeltaPct > 0 ? '+' : ''}${Number(data.netWorthDeltaPct).toFixed(1)}%`;
        else nwBig = data.netWorthDeltaCents > 0 ? '稳步增长' : '结构调整';
      } else {
        nwBig = formatSignedYuan(data.netWorthDeltaCents);
      }
    }
    ctx.font = `800 44px ${POSTER_FONT}`;
    ctx.fillStyle = data.netWorthDeltaCents >= 0 ? p.positive : p.muted;
    ctx.fillText(truncateCanvasText(ctx, nwBig, halfW - 72), 120, 1008);

    ctx.font = `600 23px ${POSTER_FONT}`;
    ctx.fillStyle = p.muted;
    ctx.fillText('自由生活跑道', 120, 1094);
    const monthsLabel = window.LedgerAssetCfo?.formatRunwayMonths?.(data.runway?.months) || '蓄力中';
    ctx.font = `800 44px ${POSTER_FONT}`;
    ctx.fillStyle = p.ink;
    ctx.fillText(truncateCanvasText(ctx, monthsLabel, halfW - 72), 120, 1148);
    ctx.font = `500 21px ${POSTER_FONT}`;
    ctx.fillStyle = p.muted;
    ctx.fillText(hideAmounts ? '活钱+稳健安全垫支撑' : `年末净资产 ¥${money(data.endNetWorthCents || 0)}`, 120, 1196);

    const rx = 84 + halfW + 26;
    ctx.font = `700 26px ${POSTER_FONT}`;
    ctx.fillStyle = p.ink;
    ctx.fillText('年度消费 TOP 3', rx + 36, 898);
    const topCats = (data.topCategories || []).slice(0, 3);
    if (!topCats.length) {
      ctx.font = `600 24px ${POSTER_FONT}`;
      ctx.fillStyle = p.muted;
      ctx.fillText('暂无年度消费记录', rx + 36, 1038);
    } else {
      topCats.forEach((cat, idx) => {
        const cy = 964 + idx * 92;
        ctx.textAlign = 'left';
        ctx.font = `700 24px ${POSTER_FONT}`;
        ctx.fillStyle = p.ink;
        ctx.fillText(`0${idx + 1} ${truncateCanvasText(ctx, cat.name, 175)}`, rx + 36, cy);
        ctx.textAlign = 'right';
        ctx.font = `600 23px ${POSTER_FONT}`;
        ctx.fillStyle = p.ink2;
        ctx.fillText(
          hideAmounts ? `${Number(cat.sharePct).toFixed(1)}%` : `¥${money(cat.amountCents)}`,
          rx + halfW - 36,
          cy
        );
        fillRoundRect(ctx, rx + 36, cy + 24, halfW - 72, 14, 7, p.track);
        const fw = Math.max(18, Math.min(halfW - 72, ((halfW - 72) * Number(cat.sharePct)) / 100));
        fillRoundRect(ctx, rx + 36, cy + 24, fw, 14, 7, p.catBarColors[idx % p.catBarColors.length]);
      });
    }

    drawFooterSeal(ctx, '年度', '复盘', '数据仅存本机 · 陪伴长期复利成长', data.autoCapturePct, p);
  }

  function drawBookPosterCanvas(canvas, report, hideAmounts) {
    canvas.width = POSTER_W;
    canvas.height = POSTER_H;
    const ctx = canvas.getContext('2d');
    const p = posterPalette();
    const book = report.book || {};
    const hasBudget = book.totalBudgetCents != null && Number(book.totalBudgetCents) > 0;
    const spanText = report.spanDays > 0 ? `历时 ${report.spanDays} 天` : '专项账本';

    drawPaperFrame(
      ctx,
      'PROJECT BOOK SUMMARY',
      `${book.name || '项目账本'} · 结项单`,
      spanText,
      hideAmounts,
      p
    );

    // 1. Project Hero Card (y = 236..560)
    fillRoundRect(ctx, 84, 236, POSTER_W - 168, 324, 32, p.cardBg, p.cardEdge, 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `700 28px ${POSTER_FONT}`;
    ctx.fillStyle = p.muted;
    ctx.fillText(hasBudget ? '项目总预算执行率' : '项目累计实付记录', 132, 296);

    const usedPct = report.budgetUsedPct != null ? Number(report.budgetUsedPct) : 0;
    const heroBig = hasBudget
      ? `${usedPct.toFixed(1)}%`
      : (hideAmounts ? `${report.expenseCount || 0} 笔消费` : `¥${money(report.expenseCents || 0)}`);
    ctx.font = `800 100px ${POSTER_FONT}`;
    ctx.fillStyle = hasBudget && usedPct > 100 ? p.accentWarn : p.accent;
    ctx.fillText(truncateCanvasText(ctx, heroBig, POSTER_W - 264), 132, 404);

    const heroSub = hideAmounts
      ? `历时 ${report.spanDays || 0} 天 · 共 ${report.expenseCount || 0} 笔实付消费归档`
      : (hasBudget
          ? `累计实付 ¥${money(report.expenseCents || 0)} / 总预算 ¥${money(book.totalBudgetCents)}`
          : `累计支出 ¥${money(report.expenseCents || 0)} · 收入 ¥${money(report.incomeCents || 0)}`);
    ctx.font = `600 26px ${POSTER_FONT}`;
    ctx.fillStyle = p.ink2;
    ctx.fillText(truncateCanvasText(ctx, heroSub, POSTER_W - 264), 132, 502);

    // 2. Three Stat Pills (y = 584..744)
    const boxW = (POSTER_W - 168 - 40) / 3;
    const statsItems = [
      { label: '跨月周期', value: report.spanDays > 0 ? `${report.spanDays} 天` : '暂无记录' },
      { label: '实付笔数', value: `${report.expenseCount || 0} 笔` },
      {
        label: hasBudget ? '预算状态' : '累计收入',
        value: hasBudget
          ? (usedPct > 100 ? '超出预算' : '可控达标')
          : (hideAmounts ? `${report.incomeCount || 0} 笔` : `¥${money(report.incomeCents || 0)}`),
      },
    ];
    statsItems.forEach((item, idx) => {
      const bx = 84 + idx * (boxW + 20);
      fillRoundRect(ctx, bx, 584, boxW, 156, 26, p.cardBg, p.cardEdge, 2);
      ctx.textAlign = 'left';
      ctx.font = `600 24px ${POSTER_FONT}`;
      ctx.fillStyle = p.muted;
      ctx.fillText(item.label, bx + 32, 636);
      ctx.font = `800 38px ${POSTER_FONT}`;
      ctx.fillStyle = p.ink;
      ctx.fillText(truncateCanvasText(ctx, item.value, boxW - 64), bx + 32, 694);
    });

    // 3. Project Category Breakdown (y = 768..1228)
    fillRoundRect(ctx, 84, 768, POSTER_W - 168, 460, 30, p.cardBg, p.cardEdge, 2);
    ctx.textAlign = 'left';
    ctx.font = `700 28px ${POSTER_FONT}`;
    ctx.fillStyle = p.ink;
    ctx.fillText('项目支出结构', 128, 824);

    const cats = (report.topCategories || []).slice(0, 4);
    if (!cats.length) {
      ctx.textAlign = 'center';
      ctx.font = `600 28px ${POSTER_FONT}`;
      ctx.fillStyle = p.muted;
      ctx.fillText('该项目账本暂无实付支出记录', POSTER_W / 2, 1004);
    } else {
      cats.forEach((cat, idx) => {
        const ry = 892 + idx * 82;
        ctx.textAlign = 'left';
        ctx.font = `700 26px ${POSTER_FONT}`;
        ctx.fillStyle = p.ink;
        ctx.fillText(`0${idx + 1}  ${truncateCanvasText(ctx, cat.name, 340)}`, 128, ry);
        ctx.textAlign = 'right';
        ctx.font = `700 26px ${POSTER_FONT}`;
        ctx.fillStyle = p.ink2;
        ctx.fillText(
          hideAmounts ? `${Number(cat.sharePct).toFixed(1)}% · ${cat.count} 笔` : `¥${money(cat.amountCents)} · ${Number(cat.sharePct).toFixed(1)}%`,
          POSTER_W - 128,
          ry
        );
        const trackW = POSTER_W - 256;
        fillRoundRect(ctx, 128, ry + 24, trackW, 16, 8, p.track);
        const fillW = Math.max(20, Math.min(trackW, (trackW * Number(cat.sharePct)) / 100));
        fillRoundRect(ctx, 128, ry + 24, fillW, 16, 8, p.catBarColors[idx % p.catBarColors.length]);
      });
    }

    drawFooterSeal(ctx, '项目', '结项', '专款专用归档 · 数据仅存本机', 0, p);
  }

  function buildFallbackBookReport(bookUid) {
    const books = window.LedgerBooks?.fetchBooks?.()?.books || [];
    const found = books.find(b => b.uid === bookUid) || { uid: bookUid, name: '项目账本', icon: 'travel', totalBudgetCents: null };
    const matched = (typeof records !== 'undefined' ? records : []).filter(r => r.state === 'POSTED' && r.bookUid === bookUid);
    const catMap = new Map();
    let exp = 0;
    let inc = 0;
    let expCount = 0;
    let incCount = 0;
    let firstAt = null;
    let lastAt = null;
    for (const r of matched) {
      const ts = Number(r.occurredAt || 0);
      if (firstAt === null || ts < firstAt) firstAt = ts;
      if (lastAt === null || ts > lastAt) lastAt = ts;
      if (r.direction === 'INCOME') {
        inc += Number(r.amountCents || 0);
        incCount += 1;
      } else {
        exp += Number(r.amountCents || 0);
        expCount += 1;
        const cat = r.category || '其他';
        const cur = catMap.get(cat) || { name: cat, amountCents: 0, count: 0 };
        cur.amountCents += Number(r.amountCents || 0);
        cur.count += 1;
        catMap.set(cat, cur);
      }
    }
    const spanDays = firstAt != null && lastAt != null ? Math.max(1, Math.floor((lastAt - firstAt) / 86400000) + 1) : 0;
    const totalBudget = found.totalBudgetCents != null ? Number(found.totalBudgetCents) : null;
    return {
      ok: true,
      book: {
        uid: bookUid,
        name: found.name,
        icon: found.icon || 'travel',
        totalBudgetCents: totalBudget,
      },
      expenseCents: exp,
      incomeCents: inc,
      expenseCount: expCount,
      incomeCount: incCount,
      firstOccurredAt: firstAt,
      lastOccurredAt: lastAt,
      spanDays,
      budgetUsedPct: totalBudget && totalBudget > 0 ? Math.round((exp * 1000) / totalBudget) / 10 : null,
      topCategories: [...catMap.values()].sort((a, b) => b.amountCents - a.amountCents).slice(0, 5).map(c => ({
        ...c,
        sharePct: exp > 0 ? Math.round((c.amountCents * 1000) / exp) / 10 : 0,
      })),
    };
  }

  function openBookSummary(bookUid) {
    if (!bookUid) return;
    let report;
    if (!native?.bookSummaryReport) {
      report = buildFallbackBookReport(bookUid);
    } else {
      try {
        report = JSON.parse(native.bookSummaryReport(bookUid));
      } catch (_) {
        notify('项目结项报告读取失败');
        return;
      }
    }
    if (!report?.ok) {
      notify(report?.error || '项目结项报告读取失败');
      return;
    }

    const book = report.book || {};
    const totalBudget = book.totalBudgetCents != null ? Number(book.totalBudgetCents) : null;
    const hasBudget = totalBudget != null && totalBudget > 0;
    const pct = hasBudget ? Number(report.budgetUsedPct || 0) : 0;
    const over = hasBudget && report.expenseCents > totalBudget;
    const cats = report.topCategories || [];
    const spanBadge = report.spanDays > 0 ? `跨 ${report.spanDays} 天 · ${report.expenseCount} 笔实付` : '暂无入账记录';

    showSheet(`${book.name || '项目账本'} · 结项单`, `
      <div class="book-summary-sheet">
        <div class="book-summary-meta">
          <span class="book-summary-span">${escapeText(spanBadge)}</span>
          ${hasBudget ? `<span class="book-summary-pct" data-over="${over ? 'true' : 'false'}">${over ? `超支 ${pct.toFixed(1)}%` : `预算已用 ${pct.toFixed(1)}%`}</span>` : ''}
        </div>
        <div class="book-summary-kpis">
          <div><small>累计支出</small><strong>¥${money(report.expenseCents || 0)}</strong></div>
          <div><small>累计收入</small><strong>¥${money(report.incomeCents || 0)}</strong></div>
          <div><small>${hasBudget ? '总预算' : '入账笔数'}</small><strong>${hasBudget ? `¥${money(totalBudget)}` : `${(report.expenseCount || 0) + (report.incomeCount || 0)} 笔`}</strong></div>
        </div>
        ${hasBudget ? `
          <div class="book-summary-meter">
            <div class="home-project-meter" aria-hidden="true"><span data-over="${over ? 'true' : 'false'}" style="width:${Math.min(100, pct).toFixed(1)}%"></span></div>
            <small>${over ? `超出预算 ¥${money(report.expenseCents - totalBudget)}` : `预算结余 ¥${money(Math.max(0, totalBudget - report.expenseCents))}`}</small>
          </div>
        ` : ''}
        <div class="book-summary-cats">
          <h3>支出构成</h3>
          ${cats.length ? `<ol class="mr-cat-list">${cats.map((cat, idx) => `
            <li class="mr-cat-row">
              <div class="mr-cat-top">
                <span class="mr-cat-rank">0${idx + 1}</span>
                <strong class="mr-cat-name">${escapeText(cat.name)}</strong>
                <span class="mr-cat-amount">¥${money(cat.amountCents)}</span>
                <b class="mr-cat-pct">${Number(cat.sharePct).toFixed(1)}%</b>
              </div>
              <div class="mr-cat-bar" aria-hidden="true"><span data-rank="${idx % 3}" style="width:${Math.max(3, Math.min(100, Number(cat.sharePct))).toFixed(1)}%"></span></div>
            </li>`).join('')}</ol>` : '<p class="book-summary-empty">该项目账本暂无实付支出记录。</p>'}
        </div>
        <button type="button" class="mr-poster-primary" id="book-summary-poster-btn">
          <i class="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i>
          <span>生成结项晒单卡（默认隐藏金额）</span>
        </button>
      </div>
    `, 'book-summary');

    $('book-summary-poster-btn').onclick = () => openBookPoster(report);
  }

  function openAnnualPoster(annualData) {
    const data = annualData || loadAnnualReview(reviewYear || currentRealYear());
    if (!data?.ok) {
      notify('请先加载年度复盘数据');
      return;
    }
    openPosterPreviewSheet({
      type: 'annual',
      tag: `annual-${data.year}`,
      renderCanvas: (canvas, hideAmounts) => drawAnnualPosterCanvas(canvas, data, hideAmounts),
    });
  }

  function openBookPoster(report) {
    if (!report?.ok) return;
    openPosterPreviewSheet({
      type: 'book',
      tag: `book-${String(report.book?.uid || 'project').slice(0, 8)}`,
      renderCanvas: (canvas, hideAmounts) => drawBookPosterCanvas(canvas, report, hideAmounts),
    });
  }

  function openMonthlyPoster(reviewData) {
    const data = reviewData || loadMonthlyReview(reviewMonth || month);
    if (!data?.ok) {
      notify('请先加载月度复盘数据');
      return;
    }
    openPosterPreviewSheet({
      type: 'monthly',
      tag: `monthly-${data.month}`,
      renderCanvas: (canvas, hideAmounts) => drawMonthlyPosterCanvas(canvas, data, hideAmounts),
    });
  }

  function openCheckupPoster(summary) {
    if (!summary) return;
    openPosterPreviewSheet({
      type: 'checkup',
      tag: 'checkup',
      renderCanvas: (canvas, hideAmounts) => drawCheckupPosterCanvas(canvas, summary, hideAmounts),
    });
  }

  function openCustomPoster({ type = 'milestone', tag = 'poster', renderCanvas }) {
    if (typeof renderCanvas !== 'function') return;
    openPosterPreviewSheet({ type, tag, renderCanvas });
  }

  queueMicrotask(bindEntryButtons);

  return {
    openMonthlyReview,
    renderMonthlyReviewPage,
    closeMonthlyReview,
    openMonthlyPoster,
    openAnnualPoster,
    openBookSummary,
    openBookPoster,
    openCheckupPoster,
    openCustomPoster,
    posterPalette,
    fillRoundRect,
    truncateCanvasText,
    drawPaperFrame,
    drawFooterSeal,
    invalidateCache,
    returnPage: () => (useThemeTwoReview() ? window.ThemeTwoMonthlyReport.returnPage() : reviewReturnPage),
  };
})();
