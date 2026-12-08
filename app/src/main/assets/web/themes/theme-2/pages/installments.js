'use strict';

function themeTwoInstallmentsPage(assets) {
  return `<section id="installments" class="screen app installments-page" aria-labelledby="inst-title">
    <header class="ia-header">
      <button type="button" data-ia="back" class="ia-back" aria-label="返回">${themeTwoProfileGlyph(assets, 'chevron-right')}</button>
      <h1 id="inst-title" tabindex="-1">分期摊销</h1>
      <button type="button" id="inst-action" class="ia-head-action" hidden></button>
    </header>
    <div id="inst-error" class="ia-error" role="alert" hidden><span></span><button type="button" class="ia-pill-soft" data-ia="retry">重试</button></div>
    <div id="inst-body" class="ia-body"></div>
  </section>`;
}

window.ThemeTwoInstallments = (() => {
  const titles = { home: '分期摊销', pick: '选择原消费', detail: '分期详情', edit: '分期设置' };
  const yuan = cents => '¥' + money(cents);
  const compactYuan = cents => yuan(cents).replace(/\.00$/, '');
  const monthName = key => key.slice(0, 4) + '年' + Number(key.slice(5)) + '月';
  const monthAt = (key, offset) => {
    const n = Number(key.slice(0, 4)) * 12 + Number(key.slice(5)) - 1 + offset;
    return Math.floor(n / 12) + '-' + String(n % 12 + 1).padStart(2, '0');
  };
  const assetsRoot = () => LedgerThemes.asset('');
  const sticker = name => `<img class="category-image" src="${assetsRoot()}category-icons/${name}.png" alt="" draggable="false">`;
  const icon = r => `<span class="ia-icon">${ThemeTwoCategoryIcons.billArt(r, r.category, 'EXPENSE')}</span>`;
  const label = r => escapeText(r.merchant || r.category || '消费支出');
  const paidOf = p => (p && p.paidPeriods != null ? Number(p.paidPeriods) : Number(p?.completedPeriods || 0));
  const ended = p => !!p && (!!p.settled || (p.currentPeriod == null && paidOf(p) >= p.periods));
  const periodAmount = (p, index) => (index === 1 ? p.firstPaymentCents : p.laterPaymentCents);
  const isEligible = r => r.state === 'POSTED' && r.direction === 'EXPENSE' && r.amountCents > 0 && !r.refund;
  const glyph = name => themeTwoProfileGlyph(assetsRoot(), name);

  // Platform mirrors the linked account kind; it never writes back to the plan.
  const PLATFORMS = [
    { key: 'CREDIT_CARD', label: '信用卡', tag: 'is-sky' },
    { key: 'HUABEI', label: '花呗', tag: 'is-peach' },
    { key: 'BAI_TIAO', label: '京东白条', tag: 'is-lavender' },
  ];
  const INTEREST_MODES = [
    { key: 'NONE', label: '无息' },
    { key: 'PERIOD_FEE', label: '手续费' },
    { key: 'ANNUAL_RATE', label: '年化' },
  ];
  const platformMeta = key => PLATFORMS.find(x => x.key === key) || PLATFORMS[0];
  const findAccount = uid => {
    if (!uid || typeof accounts === 'undefined' || !Array.isArray(accounts)) return null;
    return accounts.find(a => a.uid === uid) || null;
  };
  const platformOf = r => {
    const kind = findAccount(r?.installment?.accountUid)?.kind || '';
    if (kind === 'dbt_huabei') return 'HUABEI';
    if (kind === 'dbt_baitiao') return 'BAI_TIAO';
    if (kind === 'credit') return 'CREDIT_CARD';
    const text = `${r?.merchant || ''} ${r?.category || ''}`;
    if (text.includes('花呗')) return 'HUABEI';
    if (text.includes('白条')) return 'BAI_TIAO';
    return 'CREDIT_CARD';
  };
  const cycleText = cycle => {
    if (!cycle) return '';
    const due = cycle.dueMode === 'DAYS_AFTER' ? `账单日后 ${cycle.dueDay} 天` : `还款日 ${cycle.dueDay} 日`;
    return `账单日 ${cycle.statementDay} 日 · ${due}`;
  };
  const dueShort = cycle => {
    if (!cycle) return '';
    return cycle.dueMode === 'DAYS_AFTER' ? `账单日后 ${cycle.dueDay} 天` : `每月 ${cycle.dueDay} 日`;
  };
  const annualFeeText = profile => {
    if (!profile || profile.annualFeeMode === 'NONE') return '未设置年费规则';
    if (profile.annualFeeMode === 'SWIPE_COUNT') return `刷 ${Number(profile.annualFeeTarget || 0)} 次免年费 · 已刷 ${Number(profile.annualFeeProgress || 0)} 次`;
    return profile.annualFeeNote ? `积分/日期免年费 · ${profile.annualFeeNote}` : '积分/日期免年费';
  };
  const overdueTag = p => {
    const state = p?.overdueState;
    if (!state || state === 'NONE' || state === 'SETTLED' || state === 'PAID_OFF') return '';
    if (state === 'DUE_SOON') return '<span class="ia-tag is-butter">即将到期</span>';
    const missed = Number(p.missedPeriods || 0);
    const days = Number(p.overdueDays || 0);
    const text = missed > 0 ? `逾期 ${missed} 期` : days > 0 ? `逾期 ${days} 天` : '逾期';
    return `<span class="ia-tag is-danger">${text}</span>`;
  };
  const parseRateBps = text => {
    const raw = String(text || '').trim();
    if (!raw) return 0;
    if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) throw Error('年化利率须为非负百分比，最多两位小数');
    const pct = Number(raw);
    if (!(pct >= 0 && pct <= 100)) throw Error('年化利率须在 0 至 100% 之间');
    return Math.round(pct * 100);
  };
  const syncAppViews = () => {
    refresh();
    window.PersonalFinanceSuite?.syncAll?.();
    window.ThemeTwoHome?.refresh?.();
  };

  let frames = [], origin = null, currentRecord, retry, timer;
  const frame = () => frames[frames.length - 1];

  function result(json) {
    const data = JSON.parse(json);
    if (!data.ok) throw Error(data.error);
    return data;
  }

  function recordFor(f) {
    const r = result(native.recordDetails(f.id)).record;
    if (r.uid !== f.uid) throw Error('原消费已变更');
    return r;
  }

  function run(fn) {
    const err = $('inst-error');
    err.hidden = true;
    retry = null;
    try { return fn(); }
    catch (e) {
      err.firstElementChild.textContent = e.message;
      err.hidden = false;
      retry = fn;
    }
  }

  function showAction(action, text, style = 'pill', aria = '') {
    const btn = $('inst-action');
    btn.hidden = !action;
    btn.dataset.ia = action || '';
    if (style) btn.dataset.style = style;
    else delete btn.dataset.style;
    btn.textContent = text || '';
    if (aria) btn.setAttribute('aria-label', aria);
    else btn.removeAttribute('aria-label');
  }

  function progressTrack(periods, completed, isMint, segmentedLimit, extraClass = '') {
    const pct = completed > 0 ? Math.max(4, Math.min(100, Math.round(100 * completed / periods))) : 0;
    const fillCls = `ia-filled${isMint ? ' is-mint' : ''}`;
    if (periods <= segmentedLimit) {
      const bars = Array.from({ length: periods }, (_, i) => `<i class="${i < completed ? fillCls : ''}"></i>`).join('');
      return `<span class="ia-track${extraClass ? ' ' + extraClass : ''}" aria-hidden="true">${bars}</span>`;
    }
    return `<span class="ia-track ia-continuous${extraClass ? ' ' + extraClass : ''}" aria-hidden="true"><i class="${fillCls}" style="width:${pct}%"></i></span>`;
  }

  function home(f) {
    const { items: rawItems, month } = result(native.installmentOverview());
    const filterUid = f.accountUid || '';
    const items = filterUid
      ? rawItems.filter(r => (r.accountUid || r.installment?.accountUid || '') === filterUid)
      : rawItems;
    const filterAcc = filterUid && typeof accounts !== 'undefined' && Array.isArray(accounts)
      ? accounts.find(a => a.uid === filterUid)
      : null;
    const filterName = filterAcc?.name || items[0]?.accountName || '';
    let due = 0, dueCount = 0, budget = 0, budgetCount = 0, remaining = 0, finished = 0;
    for (const r of items) {
      const p = r.installment;
      if (ended(p)) finished++;
      remaining += p.remainingPrincipalCents;
      if (p.currentPeriod != null) {
        const amount = periodAmount(p, p.currentPeriod);
        due += amount;
        dueCount++;
        if (p.budgetAmortized && !r.excludeFromBudget) {
          budget += amount;
          budgetCount++;
        }
      }
    }
    const totalCount = items.length;
    const activeCount = totalCount - finished;
    const headInfo = totalCount === 0
      ? `${monthName(month)} · 平滑月度预算`
      : activeCount > 0
        ? `${monthName(month)} · 进行中 <b>${activeCount}</b> 笔`
        : `${monthName(month)} · 已结清 <b>${finished}</b> 笔`;

    const dueVal = dueCount > 0 ? compactYuan(due) : '—';
    const dueSub = totalCount === 0
      ? '当期应计本息'
      : activeCount === 0
        ? '本月无应摊'
        : dueCount > 0
          ? `当期应计 ${dueCount} 笔`
          : '将于起始月起算';

    const remVal = totalCount > 0 ? compactYuan(remaining) : '—';
    const remSub = totalCount === 0
      ? '剩余未摊总额'
      : activeCount > 0
        ? '未摊剩余本金'
        : '本金已结清';

    const budgetVal = totalCount === 0 || activeCount === 0 || dueCount === 0
      ? '—'
      : budgetCount > 0
        ? compactYuan(budget)
        : '¥0';
    const budgetSub = totalCount === 0
      ? '替代单笔全额'
      : activeCount === 0
        ? '全部已结束'
        : dueCount === 0
          ? '按月平滑预算'
          : budgetCount > 0
            ? '按月平滑预算'
            : '未设摊入预算';

    const summaryHtml = `<section class="ia-summary-panel" aria-label="本月分期摊销总览">
      <div class="ia-summary-head">
        <span class="ia-summary-pill">月度摊销</span>
        <span class="ia-summary-info">${headInfo}</span>
      </div>
      <div class="ia-summary-metrics">
        <div class="ia-summary-col">
          <span class="ia-m-label">本月应摊</span>
          <strong class="ia-m-val${dueCount > 0 ? ' is-accent' : ''}${dueVal.length >= 9 ? ' is-long' : ''}">${dueVal}</strong>
          <span class="ia-m-sub">${dueSub}</span>
        </div>
        <div class="ia-summary-col">
          <span class="ia-m-label">待摊本金</span>
          <strong class="ia-m-val${remVal.length >= 9 ? ' is-long' : ''}">${remVal}</strong>
          <span class="ia-m-sub">${remSub}</span>
        </div>
        <div class="ia-summary-col">
          <span class="ia-m-label">本月计入预算</span>
          <strong class="ia-m-val${dueCount > 0 && budgetCount > 0 ? ' is-mint' : ''}${budgetVal.length >= 9 ? ' is-long' : ''}">${budgetVal}</strong>
          <span class="ia-m-sub">${budgetSub}</span>
        </div>
      </div>
    </section>`;

    if (totalCount === 0) {
      $('inst-body').innerHTML = `${summaryHtml}
        <section class="ia-deck-sheet" aria-label="开始设置分期摊销">
          <div class="ia-empty-stage">
            <div class="ia-sticker-cluster" aria-hidden="true">
              <img class="category-image ia-cluster-side is-left" src="${assetsRoot()}category-icons/shopping.png" alt="" draggable="false">
              <img class="category-image ia-cluster-main" src="${assetsRoot()}category-icons/repayment.png" alt="" draggable="false">
              <img class="category-image ia-cluster-side is-right" src="${assetsRoot()}category-icons/bank-card.png" alt="" draggable="false">
            </div>
            <h2>把大额消费拆进每个月</h2>
            <p>将大额消费按月平摊，平滑月度预算波动</p>
            <div class="ia-inline-actions">
              <button type="button" class="ia-pill-cta" data-ia="new">＋ 选择消费账单分期</button>
            </div>
          </div>
        </section>`;
      return;
    }

    const shown = items.filter(r => ended(r.installment) === !!f.finished);
    const tab = (done, text, count) => `<button type="button" data-ia="filter" data-done="${done}" aria-pressed="${done === !!f.finished}">${text} <i>${count}</i></button>`;
    const listHtml = shown.length
      ? `<div class="ia-row-list">${shown.map(planRow).join('')}</div>`
      : `<div class="ia-tab-empty">
          <p>${f.finished ? '暂无已结清的分期记录，按期完成的分期会自动归档到这里' : '当前没有进行中的分期计划，可在「已结束」查看历史分期'}</p>
          ${f.finished ? '' : '<div class="ia-inline-actions"><button type="button" class="ia-pill-soft" data-ia="new">＋ 选择消费账单分期</button></div>'}
        </div>`;

    $('inst-body').innerHTML = `${summaryHtml}
      <section class="ia-deck-sheet" aria-label="分期计划明细">
        <div class="ia-sheet-bar">
          <div class="ia-tabs" role="group" aria-label="计划状态">
            ${tab(false, '进行中', activeCount)}
            ${tab(true, '已结束', finished)}
          </div>
          ${filterUid
            ? `<button type="button" class="ia-card-filter-chip" data-ia="clear-card">${escapeText(filterName || '指定卡片')} ×</button>`
            : `<span class="ia-sheet-count">共 ${shown.length} 笔</span>`}
        </div>
        ${listHtml}
      </section>`;
  }

  function planRow(r) {
    const p = r.installment;
    const isEnded = ended(p);
    const isCurrent = !isEnded && p.currentPeriod != null;
    const tagCls = isEnded ? 'is-mint' : isCurrent ? 'is-peach' : 'is-sky';
    const tagText = isEnded ? `已结清 · ${p.periods}期` : isCurrent ? `第${p.currentPeriod}/${p.periods}期` : `待开始 · ${p.periods}期`;
    const endMonth = monthAt(p.startMonth, p.periods - 1);
    const sideAmount = isEnded ? yuan(p.laterPaymentCents) : isCurrent ? yuan(periodAmount(p, p.currentPeriod)) : yuan(p.firstPaymentCents);
    const sideTone = isEnded ? 'is-muted' : isCurrent ? 'is-accent' : '';
    const sideSub = isEnded ? '每期应摊 ›' : isCurrent ? '本期应摊 ›' : '首期应摊 ›';
    const cardLabel = r.accountName || p.accountName || '';
    const platform = platformMeta(platformOf(r));
    const cycle = findAccount(p.accountUid)?.creditCycle;
    const dueMeta = cycle ? ` · 应还 ${dueShort(cycle)}` : '';

    return `<button type="button" class="ia-plan-row${isEnded ? ' is-ended' : ''}" data-ia="detail" data-id="${r.id}" data-uid="${escapeText(r.uid)}">
      ${icon(r)}
      <span class="ia-plan-copy">
        <span class="ia-plan-title"><strong>${label(r)}</strong><span class="ia-tag ${tagCls}">${tagText}</span><span class="ia-tag ${platform.tag}">${platform.label}</span>${overdueTag(p)}</span>
        ${progressTrack(p.periods, paidOf(p), isEnded, 12)}
        <span class="ia-row-meta">${escapeText(cardLabel || r.bookName)} · 原消费 ${compactYuan(p.totalCents)}${dueMeta} · <span class="ia-nowrap">${p.startMonth.replace('-', '.')}–${endMonth.replace('-', '.')}</span></span>
      </span>
      <span class="ia-plan-side">
        <strong class="ia-side-amount ${sideTone}">${sideAmount}</strong>
        <small class="ia-side-sub">${sideSub}</small>
      </span>
    </button>`;
  }

  function picker(f) {
    $('inst-body').innerHTML = `<div class="ia-picker-top">
      <form id="ia-search" class="ia-search-pill" role="search">
        ${glyph('search')}
        <input type="search" name="query" aria-label="搜索原消费" placeholder="搜商户、分类或备注" autocomplete="off" enterkeyhint="search" maxlength="120">
        <button type="button" class="ia-clear-btn" data-ia="clear-q" aria-label="清空搜索"${f.q ? '' : ' hidden'}>×</button>
      </form>
    </div>
    <div id="ia-results" class="ia-bill-groups"></div>
    <div id="ia-more-wrap" class="ia-submit-wrap" hidden><button type="button" data-ia="more" class="ia-pill-soft">加载更多账单</button></div>`;

    const form = $('ia-search');
    const input = form.elements.query;
    const clearBtn = form.querySelector('[data-ia="clear-q"]');
    input.value = f.q;
    clearBtn.hidden = !f.q;

    const search = () => {
      clearTimeout(timer);
      f.q = input.value.trim();
      clearBtn.hidden = !f.q;
      f.rows = [];
      f.more = false;
      $('ia-results').replaceChildren();
      $('ia-more-wrap').hidden = true;
      run(() => loadPage(f));
      remember();
    };
    input.oninput = e => {
      clearBtn.hidden = !input.value;
      clearTimeout(timer);
      if (!e.isComposing) timer = setTimeout(search, 180);
    };
    input.oncompositionend = () => { clearTimeout(timer); timer = setTimeout(search, 180); };
    form.onsubmit = e => { e.preventDefault(); search(); input.blur(); };
    if (f.rows) drawRows(f);
    else { f.rows = []; run(() => loadPage(f)); }
  }

  function loadPage(f) {
    const data = result(native.advancedSearchBills(JSON.stringify({
      query: f.q,
      allBooks: true,
      installmentCandidatesOnly: true,
      limit: 50,
      offset: f.rows.length,
    })));
    f.rows.push(...data.items);
    f.more = data.hasMore;
    drawRows(f);
  }

  function drawRows(f) {
    const host = $('ia-results');
    const moreWrap = $('ia-more-wrap');
    if (!f.rows.length) {
      host.innerHTML = `<section class="ia-deck-sheet"><div class="ia-tab-empty">
        <div class="ia-solo-sticker" aria-hidden="true">${sticker('shopping')}</div>
        <p>${f.q ? `没有找到与“${escapeText(f.q)}”匹配的支出账单` : '暂无可用于分期的消费账单'}</p>
        ${f.q
          ? '<div class="ia-inline-actions"><button type="button" class="ia-pill-soft" data-ia="clear-q">清空搜索词</button></div>'
          : '<small class="ia-empty-note">仅支持已入账、未退款且尚未设置分期的支出账单</small>'}
      </div></section>`;
      moreWrap.hidden = true;
      return;
    }

    const groups = new Map();
    for (const r of f.rows) {
      const ym = localMonth(r.occurredAt);
      if (!groups.has(ym)) groups.set(ym, []);
      groups.get(ym).push(r);
    }

    let html = '';
    for (const [ym, rows] of groups) {
      html += `<section class="ia-month-group">
        <h2 class="ia-month-label">${monthName(ym)}</h2>
        <div class="ia-deck-sheet ia-bill-sheet">
          ${rows.map(r => {
            const d = new Date(r.occurredAt);
            const metaParts = [`${d.getMonth() + 1}月${d.getDate()}日`];
            if (r.category) metaParts.push(escapeText(r.category));
            if (r.bookName) metaParts.push(escapeText(r.bookName));
            return `<button type="button" class="ia-bill-row" data-ia="select" data-id="${r.id}" data-uid="${escapeText(r.uid)}">
              <span class="ia-bill-art">${ThemeTwoCategoryIcons.billArt(r, r.category, 'EXPENSE')}</span>
              <span class="ia-bill-info">
                <strong>${label(r)}</strong>
                <small>${metaParts.join(' · ')}</small>
              </span>
              <b class="ia-bill-price">${yuan(r.amountCents)}</b>
            </button>`;
          }).join('')}
        </div>
      </section>`;
    }
    host.innerHTML = html;
    moreWrap.hidden = !f.more;
  }

  function detail(r) {
    const p = r.installment;
    if (!p) throw Error('这笔分期已取消');
    const isSettled = !!p.settled;
    showAction('adjust', '调整', 'text', '调整分期设置');

    const isEnded = ended(p);
    const paid = paidOf(p);
    const remainPeriods = Math.max(0, p.periods - paid);
    const d = new Date(r.occurredAt);
    const flagTone = r.excludeFromBudget ? 'is-butter' : p.budgetAmortized ? 'is-mint' : 'is-neutral';
    const flagText = r.excludeFromBudget ? '原消费不计预算' : p.budgetAmortized ? '按月计入预算' : '不摊入月预算';
    const platform = platformMeta(platformOf(r));
    const acc = findAccount(p.accountUid);
    const cycle = acc?.creditCycle;
    const profile = acc?.creditProfile;
    const interestMode = p.interestMode || 'NONE';

    const heroLabel = isSettled
      ? '提前结清（剩余本金归零）'
      : isEnded
        ? '每期应摊（已完成）'
        : p.currentPeriod != null
          ? `本期应摊（第 ${p.currentPeriod}/${p.periods} 期）`
          : `首期应摊（${monthName(p.startMonth)}起）`;
    const heroVal = isSettled ? 0 : isEnded
      ? p.laterPaymentCents
      : p.currentPeriod != null
        ? periodAmount(p, p.currentPeriod)
        : p.firstPaymentCents;
    const endMonth = monthAt(p.startMonth, p.periods - 1);
    const totalFeeCents = Number(p.feePerPeriodCents || 0) * p.periods;
    const interestValue = interestMode === 'ANNUAL_RATE'
      ? `年化 ${(Number(p.annualRateBps || 0) / 100).toFixed(2)}%`
      : interestMode === 'PERIOD_FEE'
        ? compactYuan(totalFeeCents)
        : '免息';
    const interestSub = interestMode === 'ANNUAL_RATE'
      ? '按剩余本金逐期计'
      : interestMode === 'PERIOD_FEE'
        ? '每期手续费合计'
        : '无利息';
    const overdueCount = !isSettled && p.overdueState === 'OVERDUE'
      ? Math.max(1, Number(p.missedPeriods || 0) || (Number(p.overdueDays || 0) > 0 ? 1 : 0))
      : 0;

    const rows = Array.from({ length: p.periods }, (_, i) => {
      const idx = i + 1;
      const isOverdue = !isSettled && idx > paid && idx <= paid + overdueCount;
      const isCur = !isSettled && p.currentPeriod === idx;
      const isDone = isSettled || idx <= paid;
      const stateCls = isOverdue ? 'is-overdue' : isDone ? 'is-done' : isCur ? 'is-current' : 'is-upcoming';
      const statusHtml = isOverdue
        ? '<span class="ia-tag is-danger">逾期</span>'
        : isDone
          ? '<small>已还</small>'
          : isCur
            ? '<span class="ia-tag is-peach">本期</span>'
            : '<small>待还</small>';

      return `<li class="ia-period ${stateCls}">
        <span class="ia-period-dot" aria-hidden="true"></span>
        <span class="ia-period-copy">
          <strong>${monthName(monthAt(p.startMonth, i))}</strong>
          <span class="ia-period-sub">第${idx}期 ${statusHtml}</span>
        </span>
        <b class="ia-period-amt">${yuan(periodAmount(p, idx))}</b>
      </li>`;
    }).join('');

    $('inst-body').innerHTML = `<section class="ia-deck-sheet ia-detail-card" aria-label="分期概览">
      <div class="ia-detail-head">
        <span class="ia-detail-icon">${ThemeTwoCategoryIcons.billArt(r, r.category, 'EXPENSE')}</span>
        <div class="ia-detail-title">
          <div class="ia-detail-name-row">
            <h2>${label(r)}</h2>
            <span class="ia-tag ${platform.tag}">${platform.label}</span>
            ${overdueTag(p)}
            ${isSettled ? '<span class="ia-tag is-mint">已结清</span>' : `<span class="ia-tag ${flagTone}">${flagText}</span>`}
          </div>
          <span class="ia-detail-meta">${escapeText(r.bookName)}${p.accountName ? ' · ' + escapeText(p.accountName) : ''} · ${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日消费</span>
        </div>
      </div>

      <div class="ia-detail-readout">
        <div class="ia-detail-figure">
          <span class="ia-m-label">${heroLabel}</span>
          <strong class="ia-detail-big${isEnded ? ' is-mint' : ''}">${yuan(heroVal)}</strong>
        </div>
        <div class="ia-detail-progress-meta">
          <span>已还 ${paid} / 共 ${p.periods} 期 · 剩余 ${remainPeriods} 期</span>
          <small>${p.startMonth.replace('-', '.')}–${endMonth.replace('-', '.')}</small>
        </div>
      </div>

      <div class="ia-detail-bar">
        ${progressTrack(p.periods, paid, isEnded, 18, 'is-tall')}
      </div>

      <div class="ia-line-field ia-paid-row ia-detail-paid">
        <span class="ia-field-key" id="ia-detail-paid-label">已还期数</span>
        <div class="ia-stepper" role="group" aria-labelledby="ia-detail-paid-label">
          <button type="button" data-ia="paid-minus" aria-label="减少一期"${isSettled || paid <= 0 ? ' disabled' : ''}>−</button>
          <output id="ia-paid-value" aria-live="polite">${paid}</output>
          <button type="button" data-ia="paid-plus" aria-label="增加一期"${isSettled || paid >= p.periods ? ' disabled' : ''}>＋</button>
        </div>
      </div>

      <dl class="ia-detail-metrics">
        <div>
          <dt>原消费总额</dt>
          <dd>${compactYuan(p.totalCents)}</dd>
          <small>共 ${p.periods} 期</small>
        </div>
        <div>
          <dt>利息合计</dt>
          <dd>${interestValue}</dd>
          <small>${interestSub}</small>
        </div>
        <div>
          <dt>剩余待还</dt>
          <dd>${compactYuan(Number(p.remainingPrincipalCents || 0))}</dd>
          <small>${isEnded ? '本金已结清' : '剩余 ' + remainPeriods + ' 期'}</small>
        </div>
      </dl>

      <dl class="ia-detail-facts">
        <div><dt>首期</dt><dd>${monthName(p.startMonth)}</dd></div>
        ${cycle ? `<div><dt>账单 / 还款</dt><dd>${cycleText(cycle)}</dd></div>` : ''}
        ${platform.key === 'CREDIT_CARD' && profile ? `<div><dt>额度</dt><dd>${Number(profile.creditLimitCents || 0) > 0 ? compactYuan(profile.creditLimitCents) : '未设置'}</dd></div>
        <div><dt>年费</dt><dd>${annualFeeText(profile)}</dd></div>` : ''}
      </dl>
    </section>
    <section class="ia-deck-sheet ia-schedule-sheet" aria-label="逐月摊销计划">
      <div class="ia-schedule-head">
        <h2>逐月摊销计划</h2>
        <span>共 ${p.periods} 期</span>
      </div>
      <ol class="ia-timeline">${rows}</ol>
    </section>
    ${!isSettled && !isEnded ? `<div class="ia-submit-wrap ia-settle-wrap"><button type="button" class="ia-pill-cta" data-ia="settle">提前结清</button></div>` : ''}`;
  }

  function interestModeOf(form) {
    return form.querySelector('[data-ia="interest"][aria-pressed="true"]')?.dataset.mode || 'NONE';
  }

  function amounts(form, total) {
    const v = form.elements;
    const rawPeriods = String(v.periods.value || '').trim();
    const n = rawPeriods ? Number(rawPeriods) : NaN;
    if (!Number.isInteger(n) || n < 2 || n > 60) throw Error('分期期数须为 2 至 60 期');
    const mode = interestModeOf(form);
    let fee = 0;
    let bps = 0;
    if (mode === 'PERIOD_FEE') {
      const s = String(v.fee?.value || '').trim();
      if (s && !/^\d+(?:\.\d{1,2})?$/.test(s)) throw Error('每期手续费须为非负金额，最多两位小数');
      fee = s ? Math.round(Number(s) * 100) : 0;
      if (fee > 10000000) throw Error('每期手续费不能超过 ¥100,000.00');
    }
    if (mode === 'ANNUAL_RATE') bps = parseRateBps(v.rate?.value);
    const base = LedgerEnhancements.installmentPayments(total, n, fee);
    // Preview only: first-period interest on the full outstanding principal; native core owns the schedule.
    const firstInterest = bps > 0 ? Math.round(total * bps / 120000) : 0;
    return { n, fee, mode, bps, firstInterest, first: base.first + firstInterest, later: base.later };
  }

  function editor(f, r) {
    if (!isEligible(r)) throw Error('这笔消费不支持分期');
    const p = r.installment;
    if (!!p !== f.adjust) throw Error(p ? '这笔消费已有分期计划' : '这笔分期已取消');
    showAction('save', '保存', 'text', '保存分期');

    const liabilityAccounts = (typeof accounts !== 'undefined' && Array.isArray(accounts) ? accounts : [])
      .filter(a => a.type === 'LIABILITY');
    const data = f.input || {
      periods: String(p?.periods ?? 12),
      fee: p?.feePerPeriodCents ? (p.feePerPeriodCents / 100).toFixed(2) : '',
      budget: p ? p.budgetAmortized : true,
      accountUid: p?.accountUid || '__none__',
      platform: platformOf(r),
      interestMode: p?.interestMode === 'NONE' && p?.feePerPeriodCents > 0 ? 'PERIOD_FEE' : (p?.interestMode || 'NONE'),
      annualRate: p?.annualRateBps ? (p.annualRateBps / 100).toFixed(2) : '',
      paid: String(p ? paidOf(p) : 0),
    };
    const d = new Date(r.occurredAt);
    const dateStr = `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
    const startMonth = p?.startMonth || `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const accountFor = uid => findAccount(uid === '__none__' ? '' : uid);
    const initialAcc = accountFor(data.accountUid);

    $('inst-body').innerHTML = `<form id="ia-form" class="ia-editor-form" novalidate>
      <div class="ia-stage">
        <div class="ia-stage-figure">
          <span class="ia-stage-label">原消费实付 · ${escapeText(r.bookName)} · <span class="ia-nowrap">${dateStr}</span></span>
          <div class="ia-stage-amount"><span>¥</span><strong>${money(r.amountCents)}</strong></div>
          <span class="ia-stage-merchant">${label(r)}</span>
        </div>
        <div class="ia-stage-badge" aria-hidden="true">
          ${ThemeTwoCategoryIcons.billArt(r, r.category, 'EXPENSE')}
          <span>${escapeText(r.category || '消费')}</span>
        </div>
      </div>

      <section class="ia-deck-sheet ia-form-sheet">
        <div class="ia-line-field is-periods-block">
          <label class="ia-line-inner" for="ia-periods-input">
            <span class="ia-field-key">分期期数</span>
            <span class="ia-inline-unit">
              <input id="ia-periods-input" name="periods" type="number" inputmode="numeric" step="1" min="2" max="60" required>
              <i>期</i>
            </span>
          </label>
          <div class="ia-mini-tags" role="group" aria-label="快捷期数">
            ${[3, 6, 12, 24].map(n => `<button type="button" class="ia-mini-tag" data-ia="preset" data-n="${n}" aria-pressed="false">${n}期</button>`).join('')}
          </div>
        </div>

        <div class="ia-line-field ia-stack-field">
          <span class="ia-field-key" id="ia-platform-label">分期平台</span>
          <div class="ia-choice-row" role="radiogroup" aria-labelledby="ia-platform-label">
            ${PLATFORMS.map(x => `<button type="button" class="ia-choice" data-ia="platform" data-platform="${x.key}" aria-pressed="${String(data.platform === x.key)}">${x.label}</button>`).join('')}
          </div>
        </div>

        <div class="ia-line-field ia-stack-field">
          <span class="ia-field-key" id="ia-interest-label">利息模式</span>
          <div class="ia-choice-row" role="radiogroup" aria-labelledby="ia-interest-label">
            ${INTEREST_MODES.map(x => `<button type="button" class="ia-choice" data-ia="interest" data-mode="${x.key}" aria-pressed="${String(data.interestMode === x.key)}">${x.label}</button>`).join('')}
          </div>
        </div>

        <label class="ia-line-field" for="ia-fee-input" data-interest-field="PERIOD_FEE">
          <span class="ia-field-key">每期手续费</span>
          <span class="ia-inline-yen">
            <i>¥</i>
            <input id="ia-fee-input" name="fee" type="text" inputmode="decimal" maxlength="12" placeholder="0.00" autocomplete="off">
          </span>
        </label>

        <label class="ia-line-field" for="ia-rate-input" data-interest-field="ANNUAL_RATE" hidden>
          <span class="ia-field-key">年化利率</span>
          <span class="ia-inline-unit">
            <input id="ia-rate-input" name="rate" type="text" inputmode="decimal" maxlength="6" placeholder="12.00" autocomplete="off">
            <i>%</i>
          </span>
        </label>

        <div class="ia-line-field ia-paid-row">
          <span class="ia-field-key" id="ia-paid-label">已还期数</span>
          <div class="ia-stepper" role="group" aria-labelledby="ia-paid-label">
            <button type="button" data-ia="paid-minus" aria-label="减少一期">−</button>
            <output id="ia-paid-value" aria-live="polite">${data.paid}</output>
            <button type="button" data-ia="paid-plus" aria-label="增加一期">＋</button>
          </div>
        </div>

        ${liabilityAccounts.length ? `
          <label class="ia-line-field ia-select-row">
            <span class="ia-field-key">关联账户</span>
            <select id="ia-card-select" name="accountUid">
              <option value="__none__">暂不关联</option>
              ${liabilityAccounts.map(c => `<option value="${escapeText(c.uid)}" data-kind="${escapeText(c.kind)}">${escapeText(c.name)}</option>`).join('')}
            </select>
          </label>` : ''}

        <div class="ia-line-field ia-readonly-field">
          <span class="ia-field-key">首期</span>
          <span class="ia-info-value">${monthName(startMonth)} · 按原消费月份</span>
        </div>

        <div class="ia-line-field ia-readonly-field">
          <span class="ia-field-key">账单 / 还款日</span>
          <span class="ia-info-value" id="ia-cycle-value">${initialAcc?.creditCycle ? cycleText(initialAcc.creditCycle) : '随关联账户设置'}</span>
        </div>

        <section class="ia-line-field ia-stack-field ia-card-only" id="ia-card-only" aria-label="信用卡专属资料"${data.platform === 'CREDIT_CARD' ? '' : ' hidden'}>
          <span class="ia-field-key">信用卡资料</span>
          <div class="ia-card-facts" id="ia-card-facts"></div>
          <small class="ia-empty-note">年费与额度在账户资料中维护，此处只读展示</small>
        </section>

        <label class="ia-line-field ia-switch-row" for="ia-budget-input">
          <span class="ia-switch-copy">
            <span class="ia-field-key">按月摊入预算</span>
            <small id="ia-budget-hint" class="${r.excludeFromBudget ? 'is-butter-note' : ''}"></small>
          </span>
          <input id="ia-budget-input" class="ia-sr-only" name="budget" type="checkbox">
          <span class="ia-switch-track" aria-hidden="true"></span>
        </label>
      </section>

      <p id="ia-preview" class="ia-forecast-pill" aria-live="polite"></p>

      <div class="ia-submit-wrap">
        <button class="ia-pill-cta is-wide" type="submit">保存分期</button>
      </div>
      ${p ? '<div class="ia-danger-wrap"><button class="ia-danger-link" type="button" data-ia="cancel">取消这笔分期</button></div>' : ''}
    </form>`;

    const form = $('ia-form'), v = form.elements;
    const previewEl = $('ia-preview');
    const budgetHint = $('ia-budget-hint');
    v.periods.value = data.periods;
    v.fee.value = data.fee;
    v.budget.checked = data.budget;
    if (v.accountUid) v.accountUid.value = data.accountUid || '__none__';
    if (v.rate) v.rate.value = data.annualRate || '';
    window.ThemeTwoFieldPicker?.scan?.(form);

    const syncLinkedFacts = () => {
      const platform = form.querySelector('[data-ia="platform"][aria-pressed="true"]')?.dataset.platform || 'CREDIT_CARD';
      const acc = accountFor(v.accountUid ? v.accountUid.value : '__none__');
      const cycleEl = $('ia-cycle-value');
      if (cycleEl) cycleEl.textContent = acc?.creditCycle ? cycleText(acc.creditCycle) : '随关联账户设置';
      const cardOnly = $('ia-card-only');
      if (cardOnly) cardOnly.hidden = platform !== 'CREDIT_CARD';
      const facts = $('ia-card-facts');
      if (facts) {
        const profile = acc?.creditProfile;
        facts.innerHTML = platform !== 'CREDIT_CARD'
          ? ''
          : profile
            ? `<div><span>额度</span><strong>${Number(profile.creditLimitCents || 0) > 0 ? compactYuan(profile.creditLimitCents) : '未设置'}</strong></div>
               <div><span>年费</span><strong>${annualFeeText(profile)}</strong></div>`
            : '<p class="ia-empty-note">关联信用卡账户后显示额度与年费规则</p>';
      }
    };

    const preview = () => {
      const n = Math.max(2, Math.min(60, parseInt(v.periods.value || '12', 10) || 12));
      const mode = interestModeOf(form);
      form.querySelectorAll('[data-interest-field]').forEach(el => { el.hidden = el.dataset.interestField !== mode; });
      const perLen = (String(v.periods.value || '').trim() || '12').length;
      v.periods.style.inlineSize = `${Math.max(2.2, Math.min(4.2, perLen + 0.5))}ch`;
      if (v.fee) {
        const feeText = String(v.fee.value || '').trim();
        const feeLen = (feeText || v.fee.placeholder || '0.00').length;
        v.fee.style.inlineSize = `${Math.max(3.6, Math.min(9.5, feeLen + 0.4))}ch`;
      }
      form.querySelectorAll('[data-n]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.n === String(v.periods.value).trim())));
      if (budgetHint) {
        budgetHint.textContent = r.excludeFromBudget
          ? '原消费已设「不计入预算」，开启后仍不计入月预算'
          : v.budget.checked
            ? '以每期应摊额替代原消费全额计入当月预算'
            : '仅记录分期进度，原消费仍按全额计入消费月';
      }
      const paidOut = $('ia-paid-value');
      let paid = Number(paidOut?.textContent || 0);
      if (!Number.isInteger(paid) || paid < 0) paid = 0;
      if (paid > n) {
        paid = n;
        if (paidOut) paidOut.textContent = String(paid);
      }
      const minus = form.querySelector('[data-ia="paid-minus"]');
      const plus = form.querySelector('[data-ia="paid-plus"]');
      if (minus) minus.disabled = paid <= 0;
      if (plus) plus.disabled = paid >= n;
      syncLinkedFacts();
      f.input = {
        periods: v.periods.value,
        fee: v.fee ? v.fee.value : '',
        budget: v.budget.checked,
        accountUid: v.accountUid ? v.accountUid.value : '__none__',
        platform: form.querySelector('[data-ia="platform"][aria-pressed="true"]')?.dataset.platform || 'CREDIT_CARD',
        interestMode: mode,
        annualRate: v.rate ? v.rate.value : '',
        paid: String(paid),
      };
      try {
        const a = amounts(form, r.amountCents);
        previewEl.classList.remove('is-error');
        const tail = a.n === 2 ? `第2期 ${yuan(a.later)}` : `第2~${a.n}期每月 ${yuan(a.later)}`;
        previewEl.textContent = a.mode === 'ANNUAL_RATE'
          ? `首期约 ${yuan(a.first)}（含首期利息 ${yuan(a.firstInterest)}） · 年化 ${(a.bps / 100).toFixed(2)}% 按剩余本金递减`
          : `首期应摊 ${yuan(a.first)} · ${tail}`;
      } catch (e) {
        previewEl.classList.add('is-error');
        previewEl.textContent = e.message;
      }
    };

    form.oninput = preview;
    form.onchange = () => { preview(); remember(); };
    form.onsubmit = e => { e.preventDefault(); run(() => save(f, form)); };
    preview();
  }

  function save(f, form) {
    const r = recordFor(f);
    if (!isEligible(r) || r.amountCents !== currentRecord.amountCents || JSON.stringify(r.installment) !== JSON.stringify(currentRecord.installment)) {
      throw Error('原消费或分期已变更，请返回后重新打开');
    }
    const a = amounts(form, r.amountCents);
    const paid = Number($('ia-paid-value')?.textContent || 0);
    if (!Number.isInteger(paid) || paid < 0 || paid > a.n) throw Error('已还期数须在 0 至分期期数之间');
    const selectedAccUid = form.elements.accountUid
      ? (form.elements.accountUid.value === '__none__' ? '' : form.elements.accountUid.value)
      : undefined;
    const payload = {
      recordUid: r.uid,
      periods: a.n,
      feePerPeriodCents: a.fee,
      budgetAmortized: form.elements.budget.checked,
      interestMode: a.mode,
      annualRateBps: a.bps,
      paidPeriods: paid,
    };
    if (selectedAccUid !== undefined) payload.accountUid = selectedAccUid;
    result(native.saveInstallmentPlan(JSON.stringify(payload)));
    frames = frames.filter(s => s.view === 'home');
    frames.push({ view: 'detail', id: r.id, uid: r.uid });
    syncAppViews();
    render(true);
    notify('已保存分期计划');
  }

  function settle(f) {
    const r = recordFor(f);
    const p = r.installment;
    if (!p) throw Error('这笔分期已取消');
    result(native.settleInstallmentPlan(JSON.stringify({ recordUid: r.uid })));
    syncAppViews();
    render(true);
    notify(p.settled ? '已更新结清信息' : '已提前结清');
  }

  function confirmSettleSheet(f) {
    const r = currentRecord;
    const p = r?.installment;
    if (!p) return;
    const name = r ? (r.merchant || r.category || '该笔消费') : '该笔消费';
    if (typeof window.showSheet !== 'function') {
      run(() => settle(f));
      return;
    }
    const remain = Math.max(0, p.periods - paidOf(p));
    window.showSheet(
      '提前结清',
      `<p class="sheet-copy">「<strong>${escapeText(name)}</strong>」还剩 ${remain} 期，剩余本金 <strong>${yuan(Number(p.remainingPrincipalCents || 0))}</strong>。结清后本计划停止后续摊销，已还期数与账单保留。</p>
      <div class="sheet-actions">
        <button type="button" id="ia-settle-keep">稍后再说</button>
        <button type="button" class="primary" id="ia-settle-confirm">确认结清</button>
      </div>`,
      'installment-settle-confirm',
    );
    $('ia-settle-keep').onclick = () => window.closeSheet?.();
    $('ia-settle-confirm').onclick = () => {
      window.closeSheet?.(false);
      run(() => settle(f));
    };
  }

  function remove(f) {
    const r = recordFor(f);
    if (!r.installment) throw Error('这笔分期已取消');
    result(native.clearInstallmentPlan(r.uid));
    syncAppViews();
    if (origin && origin.id != null) leave();
    else { frames = [{ view: 'home' }]; render(true); }
    notify('已取消分期');
  }

  function confirmCancelSheet(f) {
    const r = currentRecord;
    const name = r ? (r.merchant || r.category || '该笔消费') : '该笔消费';
    if (typeof window.showSheet !== 'function') {
      run(() => remove(f));
      return;
    }
    window.showSheet(
      '取消分期计划',
      `<p class="sheet-copy">确定取消「<strong>${escapeText(name)}</strong>」的分期摊销？取消后原消费账单会完整保留，并按原消费时间计入账本与预算。</p>
      <div class="sheet-actions">
        <button type="button" id="ia-sheet-keep">保留分期</button>
        <button type="button" class="danger" id="ia-sheet-remove">确认取消</button>
      </div>`,
      'installment-cancel-confirm',
    );
    $('ia-sheet-keep').onclick = () => window.closeSheet?.();
    $('ia-sheet-remove').onclick = () => {
      window.closeSheet?.(false);
      run(() => remove(f));
    };
  }

  function render(focus = false) {
    clearTimeout(timer);
    const f = frame(), title = $('inst-title');
    title.textContent = titles[f.view];
    document.title = title.textContent;
    if (f.view === 'home') showAction('new', '＋ 新建', 'pill', '新建分期');
    else showAction('', '', '');
    $('inst-body').replaceChildren();
    run(() => {
      if (f.view === 'home') home(f);
      else if (f.view === 'pick') picker(f);
      else {
        const r = recordFor(f);
        currentRecord = r;
        if (f.view === 'detail') detail(r);
        else editor(f, r);
      }
    });
    if (focus) {
      $('installments').scrollTop = f.scroll || 0;
      const target = f.control && $('installments').querySelector(f.control);
      (target || title).focus({ preventScroll: true });
    }
    remember();
  }

  function push(next, button) {
    const f = frame();
    f.scroll = $('installments').scrollTop;
    f.control = button?.dataset?.id ? `[data-id="${Number(button.dataset.id)}"]` : '#inst-action';
    frames.push(next);
    render(true);
  }

  function leave() {
    clearTimeout(timer);
    document.title = '77记账';
    const o = origin;
    origin = null;
    go(o ? o.page : 'home', o?.selection ?? null, false);
    if (!o || o.id == null) {
      if (!o) document.querySelector('[data-service="installment"]')?.focus({ preventScroll: true });
      return;
    }
    $(o.page).scrollTop = o.scroll || 0;
    try {
      recordFor(o);
      openRecord(o.id, { returnList: o.returnList });
    } catch (e) {
      notify(e.message);
    }
  }

  function back() {
    if (window.ThemeTwoFieldPicker?.back?.()) return true;
    if ($('sheet')?.open) {
      window.closeSheet?.();
      return true;
    }
    if (frames.length > 1) {
      frames.pop();
      render(true);
    } else {
      leave();
    }
    return true;
  }

  function click(e) {
    const b = e.target.closest('[data-ia]');
    if (!b) return;
    const f = frame(), key = b.dataset.ia;
    if (key === 'retry') { if (retry) run(retry); return; }
    run(() => {
      if (key === 'back') return back();
      if (key === 'new') return push({ view: 'pick', q: '' }, b);
      if (key === 'more') return loadPage(f);
      if (key === 'clear-q') {
        const form = $('ia-search');
        const input = form?.elements?.query;
        if (input) input.value = '';
        const clr = form?.querySelector('[data-ia="clear-q"]');
        if (clr) clr.hidden = true;
        f.q = '';
        f.rows = [];
        f.more = false;
        $('ia-results').replaceChildren();
        $('ia-more-wrap').hidden = true;
        loadPage(f);
        remember();
        input?.focus();
        return;
      }
      if (key === 'filter') {
        f.finished = b.dataset.done === 'true';
        home(f);
        $('inst-body').querySelector('[data-ia="filter"][aria-pressed="true"]')?.focus({ preventScroll: true });
        remember();
        return;
      }
      if (key === 'clear-card') {
        delete f.accountUid;
        home(f);
        remember();
        return;
      }
      if (key === 'detail' || key === 'select') {
        return push({ view: key === 'detail' ? 'detail' : 'edit', adjust: false, id: Number(b.dataset.id), uid: b.dataset.uid }, b);
      }
      if (key === 'adjust') return push({ view: 'edit', adjust: true, id: f.id, uid: f.uid }, b);
      if (key === 'save') {
        const form = $('ia-form');
        if (form) save(f, form);
        return;
      }
      if (key === 'preset') {
        const form = $('ia-form');
        if (form) {
          form.elements.periods.value = b.dataset.n;
          form.oninput();
          remember();
        }
        return;
      }
      if (key === 'cancel') return confirmCancelSheet(f);
      if (key === 'settle') return confirmSettleSheet(f);
      if (key === 'platform') {
        const form = $('ia-form');
        if (!form) return;
        f.input = { ...(f.input || {}), platform: b.dataset.platform };
        editor(f, currentRecord);
        $('inst-body').querySelector(`[data-ia="platform"][data-platform="${b.dataset.platform}"]`)?.focus({ preventScroll: true });
        remember();
        return;
      }
      if (key === 'interest') {
        const form = $('ia-form');
        if (!form) return;
        form.querySelectorAll('[data-ia="interest"]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        form.oninput();
        remember();
        return;
      }
      if (key === 'paid-minus' || key === 'paid-plus') {
        const form = $('ia-form');
        const out = $('ia-paid-value');
        if (!out) return;
        const p = currentRecord?.installment;
        const max = p ? p.periods : Math.max(2, Math.min(60, parseInt(form?.elements?.periods?.value || '12', 10) || 12));
        const before = Number(out.textContent || 0);
        const next = Math.max(0, Math.min(max, before + (key === 'paid-plus' ? 1 : -1)));
        if (next === before) return;
        out.textContent = String(next);
        if (!p) {
          form?.oninput?.();
          remember();
          return;
        }
        try {
          const res = result(native.updateInstallmentProgress(JSON.stringify({ recordUid: currentRecord.uid, paidPeriods: next })));
          if (res.installment) currentRecord.installment = res.installment;
          notify('已更新已还期数');
          if (frame().view === 'detail') {
            frame().control = `[data-ia="${key}"]`;
            render(true);
          } else {
            form?.oninput?.();
            remember();
          }
        } catch (err) {
          out.textContent = String(before);
          form?.oninput?.();
          notify(err.message);
        }
        return;
      }
    });
  }

  function enter() {
    $('installments').onclick = click;
    go('installments', null, false);
    render(true);
  }

  return {
    open() {
      const curPage = typeof page === 'string' ? page : 'home';
      origin = (curPage && curPage !== 'home' && curPage !== 'installments')
        ? { page: curPage, selection: (curPage === 'ledger' || curPage === 'trend') && typeof expenseDetail !== 'undefined' ? expenseDetail : null }
        : null;
      frames = [{ view: 'home' }];
      enter();
    },
    openForAccount(accountUid) {
      const curPage = typeof page === 'string' ? page : 'home';
      origin = (curPage && curPage !== 'home' && curPage !== 'installments')
        ? { page: curPage, selection: null }
        : null;
      frames = [{ view: 'home', accountUid: String(accountUid || '') }];
      enter();
    },
    fromRecord(r) {
      origin = {
        page,
        selection: typeof expenseDetail !== 'undefined' ? expenseDetail : null,
        id: r.id,
        uid: r.uid,
        scroll: typeof recordSource !== 'undefined' ? (recordSource?.scrollTop || 0) : 0,
        returnList: typeof recordSource !== 'undefined' ? (recordSource?.returnList ?? null) : null,
      };
      frames = [{ view: r.installment ? 'detail' : 'edit', adjust: false, id: r.id, uid: r.uid }];
      enter();
    },
    state() {
      return { origin, frames: frames.map(({ rows, more, ...rest }) => rest) };
    },
    restore(saved) {
      origin = saved?.origin ?? null;
      frames = Array.isArray(saved?.frames) && saved.frames.length ? saved.frames : [{ view: 'home' }];
      enter();
    },
    refresh() {
      if (['home', 'detail'].includes(frame()?.view)) render();
    },
    back,
  };
})();
