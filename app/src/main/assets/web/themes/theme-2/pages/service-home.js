'use strict';

window.ThemeTwoHome = (() => {
  const assetsBase = () => window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/';
  const primary = [
    ['books','账本','education'], ['aa','多人AA','split'],
    ['reimburse','报销','reimbursement'], ['budget','预算','documents'],
  ];
  const services = [
    ['iou','借还往来','loan'], ['installment','分期摊销','repayment'], ['subscriptions','缴费订阅','subscription'],
    ['wishes','心愿储蓄','savings'], ['calendar','收支日历','calendar'],
    ['gift','人情礼金','gift'], ['gear','装备成本','photography'], ['stats','收支统计','investing'],
    ['credit','信用卡账期','bank-card'], ['cooling','购物冷静期','hourglass'],
  ];
  const channels = [['all','全部'],['wish','心愿'],['payment','缴费'],['iou','往来'],['coolgear','冷静·装备']];
  const wishArt = {pig:'savings',travel:'luggage',camera:'photography',gift:'gift',laptop:'office'};
  const gearArt = {laptop:'office',mobile:'phone',camera:'photography',gamepad:'entertainment',dumbbell:'fitness',home:'appliances',car:'bicycle',bag:'shopping',sparkles:'membership'};
  const paymentArt = {rent:'rent',utilities:'water-bill',phone:'phone',internet:'internet',mortgage:'loan',property:'property',investment:'investing',subscription:'subscription',membership:'membership',salary:'salary',other:'other'};
  const otherSymbols = {
    calendar:'<rect x="14" y="18" width="36" height="32" rx="5"/><path d="M16 27h32M22 13v9m18-9v9m-16 12h5m6 0h5m-16 7h5"/>',
    hourglass:'<path d="M20 14h24m-24 36h24M22 15c0 10 2 11 10 17-8 6-10 8-10 17m20-34c0 10-2 11-10 17 8 6 10 8 10 17"/><path d="m26 43 6-5 6 5"/>',
  };
  const omniSearchSvg = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.5" cy="10.5" r="7"/><path d="m15.8 15.8 4.7 4.7"/><path d="M19 3v3m-1.5-1.5h3" stroke-width="2"/></svg>';
  const railImportSvg = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m-4-4 4 4 4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>';
  const railSparkSvg = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M12 2.5 14.4 9.6 21.5 12 14.4 14.4 12 21.5 9.6 14.4 2.5 12 9.6 9.6Z"/></svg>';
  const MAX_HOME_TASKS = 2;
  const chevronRightSvg = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>';
  let channel = 'all', visible = 12, lastDatabase = '', cards = new Map(), failures = [];
  let budgetDay='', budgetDayTimer, activePendingTasks = [];
  function art(name) {
    if (Object.prototype.hasOwnProperty.call(otherSymbols, name)) {
      return `<svg aria-hidden="true" focusable="false" viewBox="0 0 64 64"><circle cx="32" cy="32" r="31" fill="var(--t2-sky-bg)" stroke="var(--t2-sky-edge)"/><g fill="none" stroke="var(--t2-sky-ink)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${otherSymbols[name]}</g></svg>`;
    }
    return `<img alt="" src="${assetsBase()}category-icons/${name}.png" draggable="false">`;
  }
  function tile([key,name,icon]) {
    return `<button type="button" class="hub-service" data-service="${key}"><span class="hub-icon">${art(icon)}${key==='reimburse'?'<i class="hub-badge" id="hub-reimburse-count" hidden></i>':''}</span><span class="hub-label">${name}</span></button>`;
  }
  function defaultRailHtml(leadLabel = '灵动胶囊自动记', leadQuery = '灵动胶囊', leadAction = '') {
    const esc = v => (typeof window.escapeText === 'function' ? window.escapeText(v) : String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'));
    const leadAttr = leadAction ? `data-rail-action="${leadAction}"` : `data-rail-query="${esc(leadQuery)}"`;
    return `<span class="hub-rail-label" aria-hidden="true">快搜</span>`
      + `<button type="button" class="hub-rail-chip" ${leadAttr}><span class="hub-rail-face"><i class="hub-rail-dot" aria-hidden="true"></i><span>${esc(leadLabel)}</span></span></button>`
      + `<button type="button" class="hub-rail-chip" data-rail-query="微信"><span class="hub-rail-face">${railImportSvg}<span>微信账单导入</span></span></button>`
      + `<button type="button" class="hub-rail-chip" data-rail-query="今年咖啡花了多少"><span class="hub-rail-face">${railSparkSvg}<span>今年咖啡开销</span></span></button>`;
  }
  function homePage() {
    return `<section id="home" class="screen app service-home mobile-active" data-nav-tab="home" aria-label="首页">
      <div class="hub-search-zone" role="search">
        <button type="button" class="hub-search-capsule" id="hub-search" aria-label="打开全能搜索板块：搜账单、查功能或自然语言问账">
          <span class="hub-omni-icon" aria-hidden="true">${omniSearchSvg}</span>
          <span class="hub-omni-copy">搜账单 · 查<b>功能</b> · 问「今年咖啡花多少」</span>
          <span class="hub-omni-cta">全局搜</span>
        </button>
        <div class="hub-quick-rail" id="hub-quick-rail" role="group" aria-label="快捷热搜">${defaultRailHtml()}</div>
      </div>
      <div class="hub-primary" role="group" aria-label="主要业务">${primary.map(tile).join('')}</div>
      <div class="hub-body">
        <div class="hub-services" role="group" aria-label="常用服务">${services.map(tile).join('')}</div>
        <div id="hub-data-error" hidden></div>
        <section id="hub-cockpit" class="hub-cockpit" data-has-dock="false" aria-label="月度钱袋与待办中枢">
          <div id="hub-month-budget" class="hub-cockpit-stage"></div>
          <div id="hub-cockpit-seam" class="hub-cockpit-seam" aria-hidden="true" hidden>
            <i class="hub-seam-notch is-left"></i><span class="hub-seam-line"></span><i class="hub-seam-notch is-right"></i>
          </div>
          <div id="hub-tasks-dock" class="hub-cockpit-dock" role="region" aria-labelledby="hub-tasks-title" hidden></div>
        </section>
        <div id="hub-tasks" hidden aria-hidden="true"></div>
        <div class="home-ops-notice home-capture-repair" id="home-capture-repair" hidden>
          <button type="button" class="home-ops-notice-open" id="home-capture-repair-open"><span class="home-ops-notice-badge">提醒</span><span class="home-ops-notice-title"></span><span class="home-ops-notice-more">一键恢复</span></button><button type="button" class="home-ops-notice-close" id="home-capture-repair-close" aria-label="暂不恢复">×</button>
        </div>
        <div class="home-ops-notice" id="home-ops-notice" hidden>
          <button type="button" class="home-ops-notice-open" id="home-ops-notice-open"><span class="home-ops-notice-badge">公告</span><span class="home-ops-notice-title" id="home-ops-notice-title"></span><span class="home-ops-notice-more" id="home-ops-notice-more">查看</span></button><button type="button" class="home-ops-notice-close" id="home-ops-notice-close" aria-label="关闭公告">×</button>
        </div>
        <section class="hub-channel" id="hub-channel" aria-labelledby="hub-channel-title">
          <div class="hub-sticky-head">
            <header class="hub-crown">
              <div class="hub-crown-main">
                <h2 id="hub-channel-title" class="hub-crown-title">进行中账务</h2>
                <span class="hub-live-pill" id="hub-live-pill" hidden></span>
              </div>
              <div class="hub-crown-actions" id="hub-crown-actions">
                <button type="button" class="hub-crown-chip" id="hub-crown-create" data-hub-create="all"><span class="hub-crown-chip-face" id="hub-crown-create-label">＋ 新建</span></button>
                <button type="button" class="hub-crown-link" id="hub-crown-more" data-hub-more-nav="overview">总览 ›</button>
              </div>
            </header>
            <div class="hub-seg-bar" id="hub-tabs" role="group" aria-label="筛选进行中账务">${channels.map(([key,label])=>`<button type="button" class="hub-seg-btn" data-hub-tab="${key}" aria-pressed="${key==='all'}"><span>${label}</span><i data-hub-count="${key}" hidden></i></button>`).join('')}</div>
          </div>
          <div class="hub-feed" id="hub-feed"></div>
        </section>
      </div></section>`;
  }
  function read(json) {
    const result = JSON.parse(json);
    if (!result.ok) throw Error(result.error);
    return result;
  }
  function errorRow(reason) {
    return `<div class="hub-error" role="alert"><span>${escapeText(reason)}</span><button type="button" data-hub-retry>重试</button></div>`;
  }
  function clearBadge() {
    const badge = $('hub-reimburse-count');
    if (!badge) return;
    badge.hidden = true;
    badge.textContent = '';
    badge.closest('button')?.setAttribute('aria-label','报销');
  }
  function unavailable(reason) {
    clearBadge();
    cards.clear(); failures = []; activePendingTasks = []; lastSnapshot = null;
    const box = $('hub-data-error');
    setPlanRows(box,errorRow(reason)); box.hidden = false;
    $('hub-cockpit').hidden = true;
    $('hub-month-budget').hidden = true;
    $('hub-cockpit-seam').hidden = true;
    $('hub-tasks-dock').hidden = true;
    if ($('hub-channel')) $('hub-channel').hidden = true;
    setPlanRows($('hub-feed'),'');
  }
  function splitMoneyHtml(cents, signPrefix = '') {
    const abs = Math.abs(Math.round(Number(cents || 0)));
    const intPart = Math.floor(abs / 100).toLocaleString('en-US');
    const decPart = String(abs % 100).padStart(2, '0');
    return `<span class="hub-fig-sym">${signPrefix}¥</span><span class="hub-fig-int">${intPart}</span><span class="hub-fig-dec">.${decPart}</span>`;
  }
  function catIconHtml(catName) {
    if (typeof ThemeTwoCategoryIcons !== 'undefined' && typeof ThemeTwoCategoryIcons.icon === 'function') {
      return `<span class="hub-env-ico" aria-hidden="true">${ThemeTwoCategoryIcons.icon(catName, 'EXPENSE')}</span>`;
    }
    return `<span class="hub-env-ico">${art('shopping')}</span>`;
  }
  function paintBudget(plans) {
    const cockpit = $('hub-cockpit'), host = $('hub-month-budget');
    cockpit.hidden = false;
    host.hidden = false;
    const now = new Date(), day = localTime(now.getTime()).slice(0,10), period = localMonth(now.getTime());
    const monthNum = now.getMonth() + 1;
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    if(day!==budgetDay){
      budgetDay=day;
      clearTimeout(budgetDayTimer);
      const nextDay=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1);
      budgetDayTimer=setTimeout(updateBudgetDay,nextDay.getTime()-now.getTime());
    }
    try {
      const progress = Math.floor(100 * now.getDate() / daysInMonth);
      const bookKey = plans?.book || 'default';
      let limit = plans?.budget ?? null, used = plans?.budgetSpent ?? 0;
      let {expense = 0, expenseCount = 0} = ledgerView?.summary?.totals || {};
      let settings = null;
      if (native?.monthlyBudget) {
        try { settings = read(native.monthlyBudget(bookKey, period)); } catch (_) { settings = null; }
      }
      if (plans?.month && plans.month !== period && settings && native?.monthlyFinancialReview) {
        const actuals = read(native.monthlyFinancialReview(period));
        limit = settings.amount; used = settings.spent;
        expense = actuals.expenseCents; expenseCount = actuals.expenseCount;
      }
      const configured = limit !== null && Number(limit) > 0;
      host.classList.toggle('is-over', Boolean(configured && (limit - used) < 0));
      if (!configured) {
        const subText = expense > 0
          ? `本月已记 ${planCurrency(expense)}（${expenseCount}笔）· 自动隔离报销垫付并算准每日安心花`
          : '自动隔离报销垫付、预留固定待缴，算准每天安心花多少';
        setPlanRows(host, `<button type="button" data-service="budget" class="hub-stage-btn is-unconfigured">
          <img src="${assetsBase()}wish-jar-clay.webp" class="hub-unconf-art" alt="" decoding="async">
          <span class="hub-unconf-copy">
            <strong class="hub-unconf-title">${escapeText(host.dataset.walletTitle || '给 ' + monthNum + ' 月设个温柔花销边界')}</strong>
            <span class="hub-unconf-sub">${escapeText(subText)}</span>
          </span>
          <span class="hub-micro-pill is-jelly">${host.dataset.limitTitle ? '设份例银' : '设预算'} ${chevronRightSvg}</span>
        </button>`);
        return;
      }

      const left = limit - used;
      const safe = native?.safeToSpendOverview ? read(native.safeToSpendOverview(period)) : null;
      const today = safe ? safe.todayRemainingCents : null;
      const unpaidFixed = safe ? Math.max(0, Number(safe.unpaidFixedExpenseCents || 0)) : 0;
      const remDays = safe ? Math.max(1, Number(safe.remainingDaysIncludingToday || 1)) : Math.max(1, daysInMonth - now.getDate() + 1);
      const canRoll = Boolean(safe && today > 0 && remDays > 1);
      const burnPct = limit > 0 ? (100 * Math.max(0, used) / limit) : 0;

      let statusTone = 'mint', statusText = '节奏极稳';
      if (left < 0) {
        statusTone = 'danger'; statusText = '本月超支';
      } else if ((today !== null && today < 0) || burnPct >= 85 || (burnPct - progress >= 12 && burnPct >= 50)) {
        statusTone = 'butter'; statusText = today !== null && today < 0 ? '今日超额' : '进度偏快';
      } else if (burnPct > progress - 8) {
        statusTone = 'mint'; statusText = '余量稳健';
      }

      if (statusTone === 'mint' && host.dataset.steadyLabel) statusText = host.dataset.steadyLabel;

      const heroCaption = left < 0 ? `超出月度预算（总额 ${planCurrency(limit)}）` : '本月剩余可花';
      const heroValHtml = splitMoneyHtml(Math.abs(left), left < 0 ? '-' : '');
      const isLongHero = Math.abs(left) >= 10000000;

      let safeTopHtml = '', safeValHtml = '<span class="hub-fig-int">—</span>';
      if (left < 0) {
        safeTopHtml = '<span>本月计入实支</span>';
        safeValHtml = splitMoneyHtml(used);
      } else if (safe) {
        const badgeTxt = today < 0 ? '明日重算' : canRoll ? '滚存' : remDays === 1 ? '月末日' : '今日额';
        const badgeCls = today < 0 ? 'is-warn' : canRoll ? 'is-mint' : '';
        safeTopHtml = `<span>${today < 0 ? '今日超额' : '今日安心花'}</span><em class="${badgeCls}">${badgeTxt}</em>`;
        safeValHtml = splitMoneyHtml(Math.abs(today), today < 0 ? '-' : '');
      } else {
        safeTopHtml = '<span>今日安心花</span>';
      }

      const burnWidth = used <= 0 ? 0 : Math.min(100, Math.max(4.5, burnPct));
      const reservedWidth = (left > 0 && unpaidFixed > 0)
        ? Math.min(Math.max(0, 100 - burnWidth), Math.max(3, 100 * unpaidFixed / limit))
        : 0;
      const pinLeft = Math.min(92, Math.max(8, progress));

      const excludedCents = Math.max(0, Number(settings?.excludedCents || 0));
      const excludedCount = Math.max(0, Number(settings?.excludedCount || 0));
      const reimbCents = Math.max(0, Number(plans?.reimbursement?.pendingAmountCents || 0));
      const budgetBillCount = Math.max(0, expenseCount - excludedCount);

      const storyParts = [`<span>计入实支 <b>${planCurrency(used)}</b>${budgetBillCount > 0 ? ` <small>(${budgetBillCount}笔)</small>` : ''}</span>`];
      if (unpaidFixed > 0 && left >= 0) {
        storyParts.push(`<span class="is-sky">待缴预留 <b>${planCurrency(unpaidFixed)}</b></span>`);
      }
      if (excludedCents > 0) {
        const isoLabel = (reimbCents > 0 && excludedCents === reimbCents) ? '已隔离垫付' : '另隔离';
        storyParts.push(`<span class="is-coral">${isoLabel} <b>${planCurrency(excludedCents)}</b> 不占预算</span>`);
      } else if (reimbCents > 0 && expense > used) {
        storyParts.push(`<span class="is-coral">已隔离垫付 <b>${planCurrency(reimbCents)}</b> 不占预算</span>`);
      } else {
        storyParts.push(`<span>共 ${expenseCount} 笔 · 剩 ${remDays} 天</span>`);
      }

      let envStripHtml = '';
      const rawLimits = Array.isArray(settings?.limits) ? settings.limits.filter(l => l && Number(l.amount) > 0) : [];
      if (rawLimits.length > 0) {
        const expMap = new Map((Array.isArray(settings?.expenses) ? settings.expenses : []).map(x => [x.name, Number(x.amount || 0)]));
        const topEnvs = rawLimits.slice(0, 3).map(l => {
          const cName = String(l.category || l.name || '分类');
          const cLim = Number(l.amount || 0);
          const cSpent = expMap.get(cName) || 0;
          const cRem = cLim - cSpent;
          const cPct = Math.min(100, Math.max(0, Math.round(100 * cSpent / cLim)));
          const warnCls = cRem < 0 || cPct >= 80 ? ' is-warn' : '';
          return `<span class="hub-env-cell">
            ${catIconHtml(cName)}
            <span class="hub-env-copy">
              <span class="hub-env-txt">${escapeText(cName)}${cRem < 0 ? '超 ' : '余 '}<b>${planCurrency(Math.abs(cRem))}</b></span>
              <span class="hub-env-bar${warnCls}"><i style="width:${cPct}%"></i></span>
            </span>
          </span>`;
        }).join('');
        envStripHtml = `<span class="hub-env-strip">${topEnvs}</span>`;
      }

      setPlanRows(host, `<button type="button" data-service="budget" class="hub-stage-btn">
        <span class="hub-stage-eyebrow">
          <span class="hub-eyebrow-left">
            <span class="hub-stage-title">${escapeText(host.dataset.walletTitle || monthNum + '月钱袋中枢')}</span>
            <span class="hub-status-chip is-${statusTone}"><i></i>${statusText}</span>
          </span>
          <span class="hub-stage-total">${escapeText(host.dataset.limitTitle || '总预算')} <b>${planCurrency(limit)}</b>${chevronRightSvg}</span>
        </span>
        <span class="hub-cp-hero">
          <span class="hub-hero-main">
            <span class="hub-hero-caption">${escapeText(heroCaption)}</span>
            <strong class="hub-hero-figure${left < 0 ? ' is-danger' : ''}${isLongHero ? ' is-long' : ''}">${heroValHtml}</strong>
          </span>
          <span class="hub-safe-cluster">
            <img src="${assetsBase()}budget-cockpit-clay.webp" class="hub-clay-art" alt="" decoding="async">
            <span class="hub-safe-plinth">
              <span class="hub-safe-top">${safeTopHtml}</span>
              <strong class="hub-safe-val">${safeValHtml}</strong>
            </span>
          </span>
        </span>
        <span class="hub-ruler-block">
          <span class="hub-ruler-wrap">
            <span class="hub-ruler-track" role="img" aria-label="预算已用 ${Math.round(burnPct)}%，本月时间进度 ${progress}%">
              ${host.dataset.steadyLabel ? `<i aria-hidden="true" class="toy25-calendar-fill" style="width:${progress}%"></i>` : ''}
              <span class="hub-ruler-ticks"><i></i><i></i><i></i><i></i></span>
              <span class="hub-ruler-burn" style="width:${burnWidth.toFixed(1)}%"></span>
              ${reservedWidth > 0 ? `<span class="hub-ruler-reserved" style="left:${burnWidth.toFixed(1)}%;width:${reservedWidth.toFixed(1)}%"></span>` : ''}
            </span>
            <span class="hub-ruler-pin" style="left:${pinLeft}%">
              <span class="hub-pin-tag">今日 ${progress}%</span>
              <i class="hub-pin-dot"></i>
            </span>
          </span>
          <span class="hub-story-row">${storyParts.join('<span class="hub-story-sep">·</span>')}</span>
        </span>
        ${envStripHtml}
      </button>`);
    } catch(e) {
      setPlanRows(host, errorRow(e.message));
    }
  }
  function updateBudgetDay(){
    if(!document.hidden && page==='home' && !statsSnapshotError && ledgerView?.summary?.plans &&
        localTime(Date.now()).slice(0,10)!==budgetDay)paintBudget(ledgerView.summary.plans);
  }
  function formatTaskSignedYuan(cents, prefix = '') {
    const abs = Math.abs(Math.round(Number(cents || 0)));
    if (abs === 0) return '';
    const hasCents = (abs % 100) !== 0;
    if (abs < 100000 || hasCents) {
      return `${prefix}¥${money(abs)}`;
    }
    return `${prefix}${planCurrency(abs)}`;
  }

  function collectPendingTasks(plansInput) {
    const plans = plansInput || ledgerView?.summary?.plans || {};
    const list = [];
    const now = new Date(), nowMs = now.getTime();
    const todayStr = localTime(nowMs).slice(0, 10);
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const reimb = plans?.reimbursement || {};
    const reimbCount = Number(reimb.pendingCount || 0);
    const badge = $('hub-reimburse-count');
    clearBadge();

    // 1. Pending OCR / Review bills
    const reviewCount = Number(plans?.reviewCount || 0);
    if (reviewCount > 0) {
      const bookName = (window.LedgerBooks ? LedgerBooks.activeBookName() : window.__ledgerBookSnapshot?.activeBookName) || '日常账本';
      const monthNum = plans?.month ? Number(plans.month.slice(5)) : (now.getMonth() + 1);
      list.push({
        key: 'review',
        kind: 'review',
        group: 'inflow',
        polarity: 'review',
        amountCents: 0,
        isOverdue: false,
        isUrgent: false,
        sortRank: 28,
        visualKind: 'icon',
        icon: 'reimbursement',
        tone: 'mint',
        pillTone: 'mint',
        title: '识屏账单待确认',
        homeTitle: '账单待确认',
        tag: `${reviewCount}笔待入账`,
        homeTag: `${reviewCount}笔待入账`,
        amount: `${reviewCount} 笔`,
        amtNote: '待入账',
        sub: `${bookName} · ${monthNum}月自动捕获待核对`,
        homeSub: `${bookName} · ${monthNum}月识屏账单待核对`,
        cta: '核对',
        run: () => showPendingBills(),
        openDetail: () => showPendingBills(),
      });
    }

    // 2. Pending Reimbursements
    if (reimbCount > 0) {
      if (badge) {
        badge.hidden = false;
        badge.textContent = String(reimbCount);
        badge.closest('button')?.setAttribute('aria-label', `报销，${reimbCount}笔待核销`);
      }
      let leadMerchant = '';
      if (native?.reimbursementPoolScoped || native?.reimbursementPool) {
        try {
          const raw = typeof native.reimbursementPoolScoped === 'function'
            ? native.reimbursementPoolScoped('all')
            : native.reimbursementPool();
          const pool = JSON.parse(raw);
          if (pool?.ok && Array.isArray(pool.items) && pool.items[0]?.merchant) {
            leadMerchant = String(pool.items[0].merchant).trim();
          }
        } catch (_) {}
      }
      const reimbAmt = Math.max(0, Number(reimb.pendingAmountCents || 0));
      const subPrefix = leadMerchant ? `${leadMerchant}${reimbCount > 1 ? ' 等' : ''} · ` : '';
      list.push({
        key: 'reimburse',
        kind: 'reimburse',
        group: 'inflow',
        polarity: 'in',
        amountCents: reimbAmt,
        isOverdue: false,
        isUrgent: false,
        sortRank: 30,
        visualKind: 'icon',
        icon: 'business',
        tone: 'peach',
        pillTone: 'peach',
        title: '报销垫付',
        homeTitle: '报销垫付',
        tag: `${reimbCount}笔待核销`,
        homeTag: `${reimbCount}笔待核销`,
        amount: formatTaskSignedYuan(reimbAmt, '+'),
        amtNote: '待回款',
        sub: `${subPrefix}免占预算，回款平账`,
        homeSub: `${subPrefix}免占预算 · 核销平账`,
        cta: '核销',
        leadMerchant,
        reimbCount,
        run: btn => window.ThemeTwoReimbursements ? ThemeTwoReimbursements.open('pending', btn) : openReimbursementPoolSheet(),
        openDetail: btn => window.ThemeTwoReimbursements ? ThemeTwoReimbursements.open('pending', btn) : openReimbursementPoolSheet(),
      });
    }

    // 3. Urgent due credit cards
    const creditDue = window.ThemeTwoCreditCycles?.urgentDueSummary?.();
    if (creditDue && Array.isArray(creditDue.items) && creditDue.items.length > 0) {
      for (const c of creditDue.items) {
        const dueCents = Math.max(0, Number(c?.profile?.effectiveDueCents || 0));
        if (dueCents <= 0) continue;
        const daysLeft = Number(c?.metrics?.daysUntilDue ?? 2);
        const overdue = daysLeft < 0;
        list.push({
          key: `credit:${c.uid}`,
          kind: 'credit',
          group: 'outflow',
          polarity: 'out',
          amountCents: dueCents,
          isOverdue: overdue,
          isUrgent: true,
          sortRank: overdue ? 12 : 18 + Math.max(0, daysLeft),
          visualKind: 'icon',
          icon: 'bank-card',
          tone: overdue ? 'danger' : 'lavender',
          pillTone: 'lavender',
          title: c.name || '信用卡待还',
          homeTitle: c.name || '信用卡待还',
          tag: c.metrics?.dueCountdownShort || '近期到期',
          homeTag: c.metrics?.dueCountdownShort || '近期到期',
          amount: formatTaskSignedYuan(dueCents, '-'),
          amtNote: '本期应还',
          sub: '本期已出账单 · 按时还款免逾期',
          homeSub: '本期账单临期应还 · 按时还款免逾期',
          cta: '还款',
          run: () => window.ThemeTwoCreditCycles.open({ focusUid: c.uid, openRepay: true }),
          openDetail: () => window.ThemeTwoCreditCycles.open({ focusUid: c.uid, openRepay: false }),
        });
      }
    }

    // 4. Overdue or imminent (<= 3 days) scheduled expense payments
    try {
      const current = localMonth(nowMs);
      const next = localMonth(new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime());
      const readM = m => (m === plans?.month && Array.isArray(plans?.payments))
        ? plans.payments
        : (native?.planPaymentMonth ? read(native.planPaymentMonth(plans?.book || 'default', m)).payments : []);
      const seenPay = new Set();
      for (const p of [...readM(current), ...readM(next)]) {
        if (!p || p.paid || p.planDirection !== 'EXPENSE' || !p.due || seenPay.has(p.id)) continue;
        seenPay.add(p.id);
        const dueIso = String(p.due).slice(0, 10);
        const parts = dueIso.split('-').map(Number);
        if (parts.length !== 3 || parts.some(Number.isNaN)) continue;
        const dueMs = new Date(parts[0], parts[1] - 1, parts[2]).getTime();
        const diffDays = Math.round((dueMs - todayMidnight) / 86400000);
        if (diffDays <= 3) {
          const overdue = diffDays < 0;
          const tagTxt = overdue ? `逾期${Math.abs(diffDays)}天` : diffDays === 0 ? '今日应缴' : `${diffDays}天后到期`;
          const homeTagTxt = overdue ? `逾期${Math.abs(diffDays)}天` : diffDays === 0 ? '今日应缴' : `${diffDays}天后`;
          const cyc = (typeof paymentCycleLabels === 'object' && paymentCycleLabels?.[p.cycle]) ? paymentCycleLabels[p.cycle] : '周期缴费';
          const amtCents = Math.max(0, Number(p.amount || 0));
          const reservedNote = (plans?.budget !== null && Number(plans?.budget || 0) > 0 && dueIso.slice(0, 7) === current)
            ? ' · 已预留'
            : '';
          list.push({
            key: `payment:${p.id}:${p.periodKey || dueIso}`,
            kind: 'payment',
            group: 'outflow',
            polarity: 'out',
            amountCents: amtCents,
            isOverdue: overdue,
            isUrgent: true,
            sortRank: overdue ? Math.max(1, 10 + diffDays) : (diffDays === 0 ? 15 : 20 + diffDays),
            visualKind: 'calendar',
            calMonth: `${parts[1]}月`,
            calDay: String(parts[2]),
            icon: paymentArt[p.kind] || 'subscription',
            tone: overdue ? 'danger' : (diffDays === 0 ? 'peach' : 'butter'),
            pillTone: overdue || diffDays === 0 ? 'peach' : 'butter',
            title: p.name || '待缴计划',
            homeTitle: p.name || '待缴计划',
            tag: tagTxt,
            homeTag: homeTagTxt,
            amount: formatTaskSignedYuan(amtCents, '-'),
            amtNote: '待支出',
            sub: `${shortPlanDate(p.due)}应缴 · ${cyc}${reservedNote}`,
            homeSub: `${shortPlanDate(p.due)}应缴 · ${cyc}`,
            cta: '缴清',
            rawPayment: p,
            run: () => paymentDetail(p),
            openDetail: () => paymentDetail(p),
          });
        }
      }
    } catch (_) {}

    // 5. Matured cooling-off items waiting for decision
    if (native?.coolingPoolOverview) {
      try {
        const coolItems = read(native.coolingPoolOverview()).activeItems || [];
        for (const item of coolItems) {
          if (!item || Number(item.maturesAt || 0) > nowMs) continue;
          const coolCents = Math.max(0, Number(item.amountCents || 0));
          const openCoolDecision = () => {
            if (window.ThemeTwoCoolingPool) {
              if (item.id && ThemeTwoCoolingPool.openDecision) ThemeTwoCoolingPool.openDecision(item.id);
              else ThemeTwoCoolingPool.focusItem(item.uid);
            } else {
              NextGenGrowth.openCoolingList(item.uid);
            }
          };
          list.push({
            key: `cooling:${item.uid}`,
            kind: 'cooling',
            group: 'milestone',
            polarity: 'cool',
            amountCents: coolCents,
            isOverdue: false,
            isUrgent: false,
            sortRank: 45,
            visualKind: 'clay',
            claySrc: `${assetsBase()}cooling-capsule-clay.webp`,
            icon: 'hourglass',
            tone: 'sky',
            pillTone: 'sky',
            title: item.name || '冷静期商品',
            homeTitle: item.name || '冷静期商品',
            tag: '冷静期已满',
            homeTag: '冷静期已满',
            amount: planCurrency(coolCents),
            amtNote: '待决策',
            sub: `倒计时结束 · 拔草立省 ${planCurrency(coolCents)}`,
            homeSub: `冷静倒计时已结束 · 拔草立省或购入`,
            cta: '决策',
            rawCooling: item,
            run: openCoolDecision,
            openDetail: openCoolDecision,
          });
        }
      } catch (_) {}
    }

    // 6. 100% funded wish savings ready to fulfill
    const goalsList = Array.isArray(plans?.goals) ? plans.goals : [];
    for (const g of goalsList) {
      if (!g || !(Number(g.target) > 0) || Number(g.saved || 0) < Number(g.target)) continue;
      const savedCents = Math.max(0, Number(g.saved || 0));
      const targetCents = Math.max(1, Number(g.target || 1));
      const overPct = Math.round((savedCents * 100) / targetCents);
      const photoCover = g.photoKey
        ? (typeof wishPhotoUrl === 'function' ? wishPhotoUrl(g.photoKey) : `https://appassets.androidplatform.net/wish-photo/${g.photoKey}`)
        : (g.icon === 'camera' ? `${assetsBase()}wish-camera-cover.webp` : '');
      list.push({
        key: `wish:${g.id}`,
        kind: 'wish',
        group: 'milestone',
        polarity: 'wish',
        amountCents: savedCents,
        targetCents,
        overPct,
        isOverdue: false,
        isUrgent: false,
        sortRank: 50,
        visualKind: 'wish',
        photoCover,
        icon: wishArt[g.icon] || 'savings',
        tone: 'mint',
        pillTone: 'mint',
        title: g.name || '心愿储蓄',
        homeTitle: g.name || '心愿储蓄',
        tag: overPct > 105 ? `超额${overPct}%` : '已攒满100%',
        homeTag: '已攒满100%',
        wishBadge: overPct > 105 ? `★ 超额 ${overPct}% 达成` : '● 100% 满额备齐',
        wishFootHint: photoCover ? '含实拍封面' : '随时可拔草',
        amount: planCurrency(savedCents),
        amtNote: '已攒满',
        sub: `目标 ${planCurrency(targetCents)} 已备齐 · 可解锁圆梦`,
        homeSub: `目标 ${planCurrency(targetCents)} 已达成 · 可解锁心愿`,
        cta: '去圆梦',
        rowCta: '圆梦',
        rawGoal: g,
        run: () => fulfillWish(g),
        openDetail: () => openWishDetail(g, typeof page === 'string' ? page : 'pending-hub'),
      });
    }

    // 7. Deposits pending refund or overdue IOUs
    if (native?.socialLedgerOverview) {
      try {
        const openIous = read(native.socialLedgerOverview())?.iou?.openItems || [];
        for (const item of openIous) {
          if (!item || Number(item.remainingCents || 0) <= 0) continue;
          const isDeposit = item.kind === 'LENT' && item.scene === '押金待退';
          const dueDateStr = item.dueDate ? String(item.dueDate).slice(0, 10) : '';
          const isOverdue = Boolean(dueDateStr && dueDateStr <= todayStr);
          if (!isDeposit && !isOverdue) continue;
          const lent = item.kind === 'LENT';
          const remCents = Math.max(0, Number(item.remainingCents || 0));
          const title = isDeposit && item.note ? item.note : `${item.counterparty || '往来'} · ${item.scene || (lent ? '借出' : '借入')}`;
          const settleFn = btn => window.ThemeTwoPendingHub?.openIouSettleSheet
            ? window.ThemeTwoPendingHub.openIouSettleSheet(item.uid, btn)
            : PersonalFinanceSuite.settleHomeIou(item.uid);
          list.push({
            key: `iou:${item.uid}`,
            kind: 'iou',
            group: lent ? 'inflow' : 'outflow',
            polarity: lent ? 'in' : 'out',
            amountCents: remCents,
            isOverdue: !isDeposit && isOverdue,
            isUrgent: !lent && isOverdue,
            sortRank: !lent ? 16 : (isDeposit ? 36 : 32),
            visualKind: 'icon',
            icon: isDeposit ? 'rent' : 'loan',
            tone: !lent ? 'danger' : 'butter',
            pillTone: !lent ? 'peach' : 'butter',
            title,
            homeTitle: title,
            tag: isDeposit ? '押金待退' : (lent ? '到期未收' : '到期未还'),
            homeTag: isDeposit ? '押金待退' : (lent ? '到期未收' : '到期未还'),
            amount: formatTaskSignedYuan(remCents, lent ? '+' : '-'),
            amtNote: isDeposit ? '待退回' : (lent ? '待收回' : '待归还'),
            sub: `${isDeposit ? '已退 ' : lent ? '已收 ' : '已还 '}${planCurrency(Number(item.repaidCents || 0))} / 本金 ${planCurrency(Number(item.principalCents || 0))}`,
            homeSub: `${isDeposit ? '已退 ' : lent ? '已收 ' : '已还 '}${planCurrency(Number(item.repaidCents || 0))} / ${planCurrency(Number(item.principalCents || 0))}`,
            cta: isDeposit ? '退还' : lent ? '收回' : '归还',
            iouUid: item.uid,
            rawIou: item,
            run: settleFn,
            openDetail: () => window.ThemeTwoSocialLedger?.focusIou
              ? window.ThemeTwoSocialLedger.focusIou(item.uid, { returnPage: typeof page === 'string' ? page : 'pending-hub' })
              : settleFn(),
          });
        }
      } catch (_) {}
    }

    list.sort((a, b) => (a.sortRank - b.sortRank));

    const outflowItems = list.filter(x => x.group === 'outflow');
    const inflowItems = list.filter(x => x.group === 'inflow');
    const milestoneItems = list.filter(x => x.group === 'milestone');
    const wishItems = milestoneItems.filter(x => x.kind === 'wish');
    const coolingItems = milestoneItems.filter(x => x.kind === 'cooling');
    const overdueCount = list.filter(x => x.isOverdue).length;
    const outflowCents = outflowItems.reduce((s, x) => s + x.amountCents, 0);
    const inflowCents = inflowItems.reduce((s, x) => s + x.amountCents, 0);
    const netCashflowCents = inflowCents - outflowCents;
    const wishTotalCents = wishItems.reduce((s, x) => s + x.amountCents, 0);
    const milestoneTotalCents = milestoneItems.reduce((s, x) => s + x.amountCents, 0);

    return {
      list,
      reimbCount,
      reviewCount,
      creditDue,
      outflowItems,
      inflowItems,
      milestoneItems,
      wishItems,
      coolingItems,
      overdueCount,
      outflowCents,
      inflowCents,
      netCashflowCents,
      wishTotalCents,
      milestoneTotalCents,
    };
  }
  function renderHomeTaskAnchorHtml(t) {
    if (t.visualKind === 'calendar') {
      return `<span class="hub-dock-cal" aria-hidden="true">
        <span class="hub-dock-cal-top">${escapeText(t.calMonth)}</span>
        <strong class="hub-dock-cal-day">${escapeText(t.calDay)}</strong>
      </span>`;
    }
    if (t.visualKind === 'clay' && t.claySrc) {
      return `<span class="hub-dock-ico"><img alt="" src="${t.claySrc}" draggable="false"></span>`;
    }
    if (t.photoCover) {
      return `<span class="hub-dock-thumb"><img alt="" src="${t.photoCover}" draggable="false"></span>`;
    }
    return `<span class="hub-dock-ico">${art(t.icon)}</span>`;
  }
  function renderTaskRowHtml(t, idx, attrName) {
    const polarityCls = t.polarity === 'out' ? ' is-out' : t.polarity === 'in' ? ' is-in' : t.polarity === 'wish' ? ' is-mint' : '';
    const pillTone = t.pillTone || t.tone || 'peach';
    const ctaLabel = t.kind === 'wish' && t.rowCta ? t.rowCta : t.cta;
    return `<button type="button" class="hub-dock-row" ${attrName}="${idx}">
      ${renderHomeTaskAnchorHtml(t)}
      <span class="hub-dock-mid">
        <span class="hub-dock-line1">
          <strong>${escapeText(t.homeTitle || t.title)}</strong>
          ${(t.homeTag || t.tag) ? `<span class="hub-task-tag is-${t.tone}">${escapeText(t.homeTag || t.tag)}</span>` : ''}
        </span>
        <span class="hub-dock-line2">${escapeText(t.homeSub || t.sub)}</span>
      </span>
      <span class="hub-dock-right">
        ${t.amount ? `<strong class="hub-task-amt${polarityCls}">${escapeText(t.amount)}</strong>` : `<span class="hub-task-note">${escapeText(t.amtNote || '')}</span>`}
        <span class="hub-micro-pill is-${pillTone}">${escapeText(ctaLabel)}${chevronRightSvg}</span>
      </span>
    </button>`;
  }
  function openAllPendingTasksSheet(trigger, opts = {}) {
    if (window.ThemeTwoPendingHub?.open && $('pending-hub')) {
      window.ThemeTwoPendingHub.open({ returnPage: 'home', trigger, ...opts });
      return;
    }
    if (!activePendingTasks.length) return;
    if (trigger) lastControl = trigger;
    const total = activePendingTasks.length;
    const rowsHtml = activePendingTasks.map((t, i) => renderTaskRowHtml(t, i, 'data-ph-task-idx')).join('');
    const html = `<div class="t2-book-pending-hub-sheet">
      <div class="t2-ph-scroll" role="list">${rowsHtml}</div>
    </div>`;
    showSheet(`待处理事项 (${total})`, html, 't2-book-pending-hub');
    const host = $('sheet-content');
    host.querySelectorAll('[data-ph-task-idx]').forEach(btn => {
      btn.onclick = () => {
        const idx = Number(btn.dataset.phTaskIdx);
        const item = activePendingTasks[idx];
        if (!item) return;
        closeSheet(false);
        item.run(trigger || btn);
      };
    });
  }
  function buildHomePendingSummaryText(data) {
    const parts = [];
    if (data.overdueCount > 0) {
      parts.push(`${data.overdueCount} 逾期`);
      const otherOut = Math.max(0, data.outflowItems.length - data.overdueCount);
      if (otherOut > 0) parts.push(`${otherOut} 待付`);
    } else if (data.outflowItems.length > 0) {
      parts.push(`${data.outflowItems.length} 待付`);
    }
    if (data.inflowItems.length > 0) {
      const hasOnlyReview = data.inflowItems.every(x => x.kind === 'review');
      parts.push(`${data.inflowItems.length} ${hasOnlyReview ? '待核' : '回款'}`);
    }
    if (data.wishItems.length > 0) {
      parts.push(`${data.wishItems.length} 圆梦`);
    }
    if (data.coolingItems.length > 0) {
      parts.push(`${data.coolingItems.length} 满期`);
    }
    return parts.slice(0, 3).join(' · ');
  }
  function paintTasks(plans) {
    const taskData = collectPendingTasks(plans);
    const { list, reimbCount, reviewCount, creditDue, outflowItems, inflowItems, milestoneItems, wishItems, coolingItems } = taskData;
    activePendingTasks = list;
    const total = list.length;
    const cockpit = $('hub-cockpit'), seam = $('hub-cockpit-seam'), dock = $('hub-tasks-dock');

    if (total === 0) {
      cockpit.dataset.hasDock = 'false';
      seam.hidden = true;
      dock.hidden = true;
      setPlanRows(dock, '');
    } else {
      cockpit.dataset.hasDock = 'true';
      seam.hidden = false;
      dock.hidden = false;

      const cashItems = [...outflowItems, ...inflowItems];
      const shownItems = cashItems.length > 0
        ? cashItems.slice(0, MAX_HOME_TASKS)
        : milestoneItems.slice(0, MAX_HOME_TASKS);

      const shownRowsHtml = shownItems.map(item => {
        const realIdx = list.indexOf(item);
        return renderTaskRowHtml(item, realIdx, 'data-hub-task-idx');
      }).join('');

      const remainingCount = Math.max(0, total - shownItems.length);
      let footHtml = '';
      if (cashItems.length > 0 && cashItems.length <= MAX_HOME_TASKS && coolingItems.length === 0 && wishItems.length > 0) {
        const leadWish = wishItems[0].title;
        const wishCopy = wishItems.length === 1
          ? `✦ 另有心愿「${escapeText(leadWish)}」已攒满 100%`
          : `✦ 另有「${escapeText(leadWish)}」等 ${wishItems.length} 个心愿已攒满 100%`;
        footHtml = `<button type="button" class="hub-dock-wish-ribbon" data-hub-tasks-wish aria-label="前往待处理事项解锁已攒满心愿">
          <span class="hub-dock-wish-txt">${wishCopy}</span>
          <span class="hub-dock-wish-cta">去圆梦${chevronRightSvg}</span>
        </button>`;
      } else if (remainingCount > 0) {
        footHtml = `<button type="button" class="hub-dock-more-foot" data-hub-tasks-all>还有 ${remainingCount} 项待处理事项 · <b>进入板块</b>${chevronRightSvg}</button>`;
      }

      const summaryTxt = buildHomePendingSummaryText(taskData);
      setPlanRows(dock, `
        <header class="hub-dock-head">
          <div class="hub-dock-head-left">
            <h2 id="hub-tasks-title" class="hub-dock-title">待处理事项<i class="hub-dock-count">${total}</i></h2>
            ${summaryTxt ? `<span class="hub-dock-summary">${escapeText(summaryTxt)}</span>` : ''}
          </div>
          <button type="button" class="hub-dock-enter" data-hub-tasks-all aria-label="进入待处理事项板块，共 ${total} 项">进入板块${chevronRightSvg}</button>
        </header>
        <div class="hub-task-list" id="hub-task-list">${shownRowsHtml}</div>
        ${footHtml}`);
    }

    const rail = $('hub-quick-rail');
    if (rail) {
      if (reimbCount > 0) setPlanRows(rail, defaultRailHtml(`待报销 ${reimbCount}笔`, '报销'));
      else if (reviewCount > 0) setPlanRows(rail, defaultRailHtml(`待确认 ${reviewCount}笔`, '', 'review'));
      else if (creditDue && creditDue.count > 0 && creditDue.totalDueCents > 0) setPlanRows(rail, defaultRailHtml('信用卡待还', '信用卡'));
      else setPlanRows(rail, defaultRailHtml());
    }
  }
  let lastSnapshot = null;

  function syncSearchOffset() {
    const homeEl = $('home');
    const searchZone = homeEl?.querySelector('.hub-search-zone');
    if (homeEl && searchZone && searchZone.offsetHeight > 24) {
      homeEl.style.setProperty('--hub-search-height', `${searchZone.offsetHeight}px`);
    }
  }

  function lavHourglassSvg() {
    return `<svg aria-hidden="true" focusable="false" viewBox="0 0 64 64"><circle cx="32" cy="32" r="31" fill="var(--t2-lavender-bg)" stroke="var(--t2-lavender-edge)"/><g fill="none" stroke="var(--t2-lavender-ink)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${otherSymbols.hourglass}</g></svg>`;
  }

  function formatCompactMoney(cents) {
    return typeof planCurrency === 'function' ? planCurrency(Math.abs(Number(cents || 0))) : '¥' + money(Math.abs(Number(cents || 0)));
  }

  function formatExactMoney(cents) {
    return typeof fullPlanMoney === 'function' ? fullPlanMoney(Math.abs(Number(cents || 0))) : '¥' + money(Math.abs(Number(cents || 0)));
  }

  function openWishDetail(g, fromPage = 'home') {
    if (window.ThemeTwoWishSavings?.openGoal) {
      window.ThemeTwoWishSavings.openGoal(g.id, { returnPage: fromPage });
      return;
    }
    goalDetail(g);
  }

  function buildWishItem(g) {
    const saved = Math.max(0, Number(g.saved || 0));
    const target = Math.max(1, Number(g.target || 1));
    const ready = saved >= target;
    const pct = ready ? 100 : Math.min(99, Math.floor((saved * 100) / target));
    const activeDays = Math.max(1, Number(g.activeDays || 1));
    return {
      key: `wish:${g.id}`,
      kind: 'wish',
      id: g.id,
      raw: g,
      title: g.name || '心愿储蓄',
      icon: wishArt[g.icon] || 'savings',
      photoCover: g.icon === 'camera' ? `${assetsBase()}wish-camera-cover.webp` : '',
      saved,
      target,
      ready,
      pct,
      activeDays,
      mode: g.mode || 'FREE',
      installmentDay: g.installmentDay,
      installmentAmount: Number(g.installmentAmount || 0),
      ctaLabel: ready ? '达成 ›' : '+存一笔',
      open: (fromPage = 'home') => openWishDetail(g, fromPage),
      act: () => (ready ? fulfillWish(g) : depositToGoal(g)),
    };
  }

  function buildPaymentItems(plans) {
    const now = new Date();
    const todayIso = localTime(now.getTime()).slice(0, 10);
    const current = localMonth(now.getTime());
    const next = localMonth(new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime());
    const readMonth = m => (m === plans.month ? (plans.payments || []) : (read(native.planPaymentMonth(plans.book, m)).payments || []));
    const seen = new Set();
    return [...readMonth(current), ...readMonth(next)]
      .filter(p => {
        if (!p || p.paid || p.planDirection !== 'EXPENSE' || seen.has(p.id)) return false;
        seen.add(p.id);
        return true;
      })
      .sort((a, b) => String(a.due || '').localeCompare(String(b.due || '')))
      .map(p => {
        const dueStr = String(p.due || todayIso).slice(0, 10);
        const dueDays = Math.round((Date.parse(dueStr) - Date.parse(todayIso)) / 86400000);
        const isRecurring = p.cycle && p.cycle !== 'ONCE';
        const cycleText = paymentCycleLabels[p.cycle] || '计划';
        const dueChip = dueDays < 0 ? '已逾期' : dueDays === 0 ? '今天到期' : dueDays <= 7 ? `${dueDays}天后到期` : (p.cycle === 'MONTHLY' ? '连续包月' : cycleText);
        const shortChip = dueDays < 0 ? '已逾期' : dueDays === 0 ? '今天到期' : dueDays <= 7 ? `${dueDays}天后` : (p.cycle === 'MONTHLY' ? '连续包月' : cycleText);
        const dueTone = dueDays <= 0 ? 'peach' : dueDays <= 7 ? 'butter' : (isRecurring ? 'lav' : 'butter');
        const autoLabel = p.autoMode === 'AUTO_POST' ? '自动入账' : p.autoMode === 'CONFIRM_BANNER' ? '到期进待确认' : '届时自动提醒入账';
        const subText = isRecurring
          ? `${p.cycle === 'MONTHLY' ? `每月${Number(dueStr.slice(8, 10))}日` : cycleText} · ${p.accountName || autoLabel}`
          : `单次计划 · ${autoLabel}`;
        return {
          key: `payment:${p.id}:${p.periodKey}`,
          kind: 'payment',
          raw: p,
          title: p.name || '缴费计划',
          icon: paymentArt[p.kind] || 'subscription',
          due: dueStr,
          monthLabel: `${Number(dueStr.slice(5, 7))}月`,
          dayLabel: String(Number(dueStr.slice(8, 10))),
          amountCents: Number(p.amount || 0),
          dueDays,
          dueChip,
          shortChip,
          dueTone,
          isRecurring,
          subText,
          open: () => paymentDetail(p),
          act: dueDays <= 0 ? () => paymentDetail(p) : null,
          ctaLabel: dueDays <= 0 ? '去处理 ›' : '',
        };
      });
  }

  function buildGearItem(g) {
    const byUse = g.mode === 'PER_USE';
    const holdingDays = Math.max(1, Number(g.holdingDays || 1));
    const useCount = Math.max(0, Number(g.useCount || 0));
    const unitCents = Number(g.primaryUnitCostCents || 0);
    const targetUnit = Number(g.targetUnitCents || 0);
    let dotsOn = 2;
    if (g.isPaidOffTarget) dotsOn = 5;
    else if (targetUnit > 0 && unitCents > 0) dotsOn = Math.min(5, Math.max(1, Math.round((5 * targetUnit) / unitCents)));
    else if (byUse) dotsOn = useCount >= 50 ? 5 : useCount >= 20 ? 4 : useCount >= 8 ? 3 : useCount >= 2 ? 2 : 1;
    else dotsOn = holdingDays >= 180 ? 5 : holdingDays >= 60 ? 4 : holdingDays >= 15 ? 3 : holdingDays >= 2 ? 2 : 1;
    const purchaseCents = Number(g.purchaseCents || 0);
    return {
      key: `gear:${g.uid}`,
      kind: 'gear',
      uid: g.uid,
      title: g.name || '在役装备',
      icon: gearArt[g.icon] || 'office',
      byUse,
      useCount,
      holdingDays,
      purchaseCents,
      unitCents,
      unitSuffix: g.unitSuffix || (byUse ? '/次' : '/天'),
      valueText: byUse && !useCount ? '待首用' : formatCompactMoney(unitCents),
      unitLabel: byUse && !useCount ? '' : (g.unitSuffix || (byUse ? '/次' : '/天')),
      shortMeta: byUse ? `已用 ${useCount} 次` : `已服役 ${holdingDays} 天`,
      fullMeta: byUse
        ? (useCount ? `每打卡一次实时拉低单次成本` : `购入 ${formatCompactMoney(purchaseCents)} · 打卡即算单次成本`)
        : `购入 ${formatCompactMoney(purchaseCents)} · 已服役 ${holdingDays} 天 · 自动逐日摊薄`,
      dotsOn,
      ctaLabel: byUse ? '+用1次' : '',
      open: () => (window.PersonalFinanceSuite?.openHomeGear ? PersonalFinanceSuite.openHomeGear(g.uid) : window.ThemeTwoGearStudio?.focusGear?.(g.uid)),
      act: byUse ? () => PersonalFinanceSuite.checkInGear(g.uid) : null,
    };
  }

  function buildIouItem(item) {
    const deposit = item.kind === 'LENT' && item.scene === '押金待退';
    const lent = item.kind === 'LENT';
    const remainingCents = Math.max(0, Number(item.remainingCents || 0));
    const repaidCents = Math.max(0, Number(item.repaidCents || 0));
    const principalCents = Math.max(1, Number(item.principalCents || remainingCents || 1));
    const pct = Math.min(100, Math.max(0, Math.floor((100 * repaidCents) / principalCents)));
    const counterparty = String(item.counterparty || '往来').trim() || '往来';
    const title = deposit && item.note ? item.note : `${counterparty}${item.scene ? ' · ' + item.scene : ''}`;
    const prefix = deposit ? '待退 ' : lent ? '待收 ' : '待还 ';
    const subPrefix = deposit ? '已退 ' : lent ? '已收 ' : '已还 ';
    return {
      key: `iou:${item.uid}`,
      kind: 'iou',
      uid: item.uid,
      deposit,
      lent,
      counterparty,
      initial: counterparty.slice(0, 1),
      title,
      icon: deposit ? 'rent' : 'loan',
      tagLabel: deposit ? '押金待退' : lent ? '待收回' : '待归还',
      tagTone: deposit ? 'butter' : lent ? 'mint' : 'peach',
      remainingCents,
      repaidCents,
      principalCents,
      pct,
      amountLabel: prefix + formatCompactMoney(remainingCents),
      subText: repaidCents > 0
        ? `${subPrefix}${formatCompactMoney(repaidCents)} / 本金 ${formatCompactMoney(principalCents)}`
        : `本金 ${formatCompactMoney(principalCents)} · 尚未${deposit ? '退还' : lent ? '收回' : '归还'}`,
      ctaLabel: deposit ? '记退还' : lent ? '记收回' : '记归还',
      ctaTone: lent ? 'mint' : 'peach',
      open: () => (window.PersonalFinanceSuite?.openHomeIou ? PersonalFinanceSuite.openHomeIou(item.uid) : window.ThemeTwoSocialLedger?.focusIou?.(item.uid)),
      act: () => (window.PersonalFinanceSuite?.settleHomeIou ? PersonalFinanceSuite.settleHomeIou(item.uid) : window.ThemeTwoSocialLedger?.focusIou?.(item.uid)),
    };
  }

  function buildCoolingItem(item) {
    const nowMs = Date.now();
    const maturesAt = Number(item.maturesAt || nowMs);
    const remainingMs = Math.max(0, maturesAt - nowMs);
    const hours = Math.ceil(remainingMs / 3600000);
    const matured = hours <= 0;
    const totalMs = Math.max(3600000, Number(item.coolingHours || 24) * 3600000);
    const elapsedPct = matured ? 100 : Math.min(96, Math.max(10, Math.round(((totalMs - remainingMs) * 100) / totalMs)));
    const photoSrc = item.photoKey
      ? (item.photoKey.startsWith('data:') ? item.photoKey : `https://appassets.androidplatform.net/cooling-photo/${item.photoKey}`)
      : '';
    const remainShort = matured ? '已满期可决策' : `剩 ${hours > 24 ? Math.ceil(hours / 24) + ' 天' : hours + ' 小时'}解冻`;
    return {
      key: `cooling:${item.uid}`,
      kind: 'cooling',
      uid: item.uid,
      title: item.name || '冷静期商品',
      amountCents: Number(item.amountCents || 0),
      matured,
      hours,
      elapsedPct,
      photoSrc,
      remainShort,
      shortSub: matured ? '已满期解冻' : `还${remainShort}`,
      ctaLabel: matured ? '去决策 ›' : '',
      open: () => {
        if (window.ThemeTwoCoolingPool) {
          if (matured && ThemeTwoCoolingPool.openDecision) ThemeTwoCoolingPool.openDecision(item.uid);
          else ThemeTwoCoolingPool.focusItem(item.uid);
        } else {
          NextGenGrowth.openCoolingList(item.uid);
        }
      },
      act: matured ? () => {
        if (window.ThemeTwoCoolingPool?.openDecision) window.ThemeTwoCoolingPool.openDecision(item.uid);
        else if (window.ThemeTwoCoolingPool?.focusItem) ThemeTwoCoolingPool.focusItem(item.uid);
        else NextGenGrowth.openCoolingList(item.uid);
      } : null,
    };
  }

  function collectSnapshot(plansInput) {
    const plans = plansInput || ledgerView?.summary?.plans || {};
    const errs = [];
    const safeGroup = (kind, label, fn) => {
      try { return fn(); } catch (e) { errs.push({ kind, message: `${label}：${e.message}` }); return null; }
    };

    const wishes = (Array.isArray(plans?.goals) ? plans.goals : []).map(buildWishItem);
    const payments = safeGroup('payment', '缴费计划', () => buildPaymentItems(plans)) || [];

    const gearRes = native?.gearOverview ? safeGroup('coolgear', '装备成本', () => read(native.gearOverview())) : null;
    const gears = (gearRes?.activeItems || []).map(buildGearItem);
    const activeDailyCostCents = Number(gearRes?.activeDailyCostCents || 0);

    const socialRes = native?.socialLedgerOverview ? safeGroup('iou', '借还往来', () => read(native.socialLedgerOverview())) : null;
    const ious = (socialRes?.iou?.openItems || []).filter(it => Number(it?.remainingCents || 0) > 0).map(buildIouItem);

    const coolRes = native?.coolingPoolOverview ? safeGroup('coolgear', '购物冷静池', () => read(native.coolingPoolOverview())) : null;
    const coolings = (coolRes?.activeItems || []).map(buildCoolingItem);

    const wishSavedTotal = wishes.reduce((s, w) => s + w.saved, 0);
    const wishTargetTotal = wishes.reduce((s, w) => s + w.target, 0);
    const wishReadySaved = wishes.filter(w => w.ready).reduce((s, w) => s + w.saved, 0);
    const wishInProgSaved = Math.max(0, wishSavedTotal - wishReadySaved);
    const wishReadyCount = wishes.filter(w => w.ready).length;

    const paymentUpcomingTotal = payments.reduce((s, p) => s + p.amountCents, 0);
    const urgentPaymentCount = payments.filter(p => p.dueDays <= 3).length;

    const iouReceivableCents = ious.filter(i => i.lent).reduce((s, i) => s + i.remainingCents, 0);
    const iouPayableCents = ious.filter(i => !i.lent).reduce((s, i) => s + i.remainingCents, 0);

    const coolingFrozenCents = coolings.reduce((s, c) => s + c.amountCents, 0);
    const coolingSavedCents = Number(coolRes?.abandonedSavedCents || 0) + Number(coolRes?.downgradeSavedCents || 0);
    const coolingMaturedCount = coolings.filter(c => c.matured).length;

    const map = new Map();
    for (const item of [...wishes, ...payments, ...ious, ...gears, ...coolings]) {
      map.set(item.key, item);
    }

    return {
      book: plans.book || '',
      wishes,
      payments,
      ious,
      gears,
      coolings,
      cards: map,
      failures: errs,
      totalCount: map.size,
      wishSummary: {
        savedCents: wishSavedTotal,
        targetCents: wishTargetTotal,
        readySavedCents: wishReadySaved,
        inProgSavedCents: wishInProgSaved,
        readyCount: wishReadyCount,
        overallPct: wishTargetTotal > 0 ? Math.min(100, LedgerThemes.roundWishPercent((wishSavedTotal * 100) / wishTargetTotal, 10)) : 0,
      },
      paymentSummary: {
        totalCents: paymentUpcomingTotal,
        urgentCount: urgentPaymentCount,
        nearest: payments[0] || null,
      },
      iouSummary: {
        receivableCents: iouReceivableCents,
        payableCents: iouPayableCents,
        netCents: iouReceivableCents - iouPayableCents,
      },
      coolGearSummary: {
        frozenCents: coolingFrozenCents,
        savedCents: coolingSavedCents,
        maturedCount: coolingMaturedCount,
        dailyBurnCents: activeDailyCostCents,
        totalCount: coolings.length + gears.length,
      },
    };
  }

  function pickSpotlight(snap) {
    const readyWish = snap.wishes.find(w => w.ready);
    if (readyWish) {
      return {
        key: readyWish.key,
        badge: `✦ 心愿已满额 · 历时 ${readyWish.activeDays} 天攒满`,
        badgeTone: 'mint',
        sideNote: '随时可拔草',
        clay: `${assetsBase()}wish-dream-clay.webp`,
        thumbHtml: readyWish.photoCover
          ? `<span class="hub-spot-photo"><img src="${escapeText(readyWish.photoCover)}" alt="" decoding="async"></span>`
          : `<span class="hub-spot-orb">${art(readyWish.icon)}</span>`,
        title: readyWish.title,
        mainFig: formatCompactMoney(readyWish.saved),
        subFig: ` / ${formatCompactMoney(readyWish.target)}`,
        ctaLabel: '达成心愿 ›',
        hasAction: true,
        pct: 100,
        barTone: 'done',
      };
    }
    const maturedCool = snap.coolings.find(c => c.matured);
    if (maturedCool) {
      return {
        key: maturedCool.key,
        badge: '✦ 冷静期已满 · 可理性拔草或放弃',
        badgeTone: 'lav',
        sideNote: '满期解冻',
        clay: `${assetsBase()}cooling-capsule-clay.webp`,
        thumbHtml: maturedCool.photoSrc
          ? `<span class="hub-spot-photo"><img src="${escapeText(maturedCool.photoSrc)}" alt="" decoding="async"></span>`
          : `<span class="hub-spot-orb"><img src="${assetsBase()}cooling-capsule-clay.webp" alt="" decoding="async"></span>`,
        title: maturedCool.title,
        mainFig: formatCompactMoney(maturedCool.amountCents),
        subFig: ' 暂缓金额',
        ctaLabel: '去决策 ›',
        hasAction: true,
        pct: 100,
        barTone: 'lav',
      };
    }
    const urgentPay = snap.payments.find(p => p.dueDays <= 3);
    if (urgentPay) {
      return {
        key: urgentPay.key,
        badge: `✦ 近期账期提醒 · ${urgentPay.dueChip}`,
        badgeTone: urgentPay.dueDays <= 0 ? 'peach' : 'butter',
        sideNote: `${urgentPay.monthLabel}${urgentPay.dayLabel}日`,
        clay: `${assetsBase()}plan-calendar.webp`,
        thumbHtml: `<span class="hub-spot-orb">${art(urgentPay.icon)}</span>`,
        title: urgentPay.title,
        mainFig: formatExactMoney(urgentPay.amountCents),
        subFig: ` · ${urgentPay.isRecurring ? '周期计划' : '单次计划'}`,
        ctaLabel: urgentPay.dueDays <= 0 ? '去处理 ›' : '查看计划 ›',
        hasAction: urgentPay.dueDays <= 0,
        pct: null,
        barTone: 'coral',
      };
    }
    if (snap.wishes.length) {
      const topWish = [...snap.wishes].sort((a, b) => b.pct - a.pct)[0];
      return {
        key: topWish.key,
        badge: `✦ 重点心愿推进 · 已坚持 ${topWish.activeDays} 天`,
        badgeTone: 'peach',
        sideNote: `还差 ${formatCompactMoney(Math.max(0, topWish.target - topWish.saved))}`,
        clay: `${assetsBase()}wish-jar-clay.webp`,
        thumbHtml: topWish.photoCover
          ? `<span class="hub-spot-photo"><img src="${escapeText(topWish.photoCover)}" alt="" decoding="async"></span>`
          : `<span class="hub-spot-orb">${art(topWish.icon)}</span>`,
        title: topWish.title,
        mainFig: formatCompactMoney(topWish.saved),
        subFig: ` / ${formatCompactMoney(topWish.target)}`,
        ctaLabel: '+存一笔',
        hasAction: true,
        pct: topWish.pct,
        barTone: 'coral',
      };
    }
    if (snap.ious.length) {
      const topIou = snap.ious[0];
      return {
        key: topIou.key,
        badge: `✦ 往来跟进 · ${topIou.tagLabel}`,
        badgeTone: topIou.tagTone,
        sideNote: topIou.subText,
        clay: '',
        thumbHtml: `<span class="hub-spot-orb">${art(topIou.icon)}</span>`,
        title: topIou.title,
        mainFig: formatCompactMoney(topIou.remainingCents),
        subFig: ` / 本金 ${formatCompactMoney(topIou.principalCents)}`,
        ctaLabel: `${topIou.ctaLabel} ›`,
        hasAction: true,
        pct: topIou.pct,
        barTone: topIou.lent ? 'done' : 'coral',
      };
    }
    return null;
  }

  function renderSpotlightHtml(spot) {
    if (!spot) return '';
    const key = escapeText(spot.key);
    const title = escapeText(spot.title);
    const ctaBtn = spot.hasAction
      ? `<button type="button" class="hub-spot-cta" data-card="${key}" data-card-action aria-label="${escapeText(spot.ctaLabel.replace(' ›', ''))}：${title}"><span class="hub-spot-cta-face">${escapeText(spot.ctaLabel)}</span></button>`
      : `<span class="hub-spot-open-hint" aria-hidden="true">${escapeText(spot.ctaLabel)}</span>`;
    const progressHtml = spot.pct === null ? '' : `
      <span class="hub-spot-progress-row" aria-hidden="true">
        <span class="hub-spot-bar"><i class="hub-spot-fill is-${spot.barTone}" style="width:${spot.pct}%"></i></span>
        <b class="hub-spot-pct">${spot.pct}%</b>
      </span>`;
    return `<article class="hub-spotlight">
      <button type="button" class="hub-spot-open" data-card="${key}" aria-label="${escapeText([spot.title, spot.badge, spot.mainFig + spot.subFig].join('，'))}">
        ${spot.clay ? `<img class="hub-spot-clay" src="${spot.clay}" alt="" decoding="async" draggable="false">` : ''}
        <span class="hub-spot-top">
          <span class="hub-tag is-${spot.badgeTone} is-glass">${escapeText(spot.badge)}</span>
          <span class="hub-spot-side">${escapeText(spot.sideNote)}</span>
        </span>
        <span class="hub-spot-main">
          ${spot.thumbHtml}
          <span class="hub-spot-copy">
            <span class="hub-spot-name">${title}</span>
            <span class="hub-spot-figs"><strong>${escapeText(spot.mainFig)}</strong><span>${escapeText(spot.subFig)}</span></span>
          </span>
        </span>
        ${progressHtml}
      </button>
      ${ctaBtn}
    </article>`;
  }

  function renderPaymentRow(p) {
    const key = escapeText(p.key);
    const stubTone = p.isRecurring && p.dueDays > 3 ? ' is-lav' : '';
    const actionBtn = p.act
      ? `<button type="button" class="hub-row-act" data-card="${key}" data-card-action aria-label="${escapeText(p.ctaLabel.replace(' ›', ''))}：${escapeText(p.title)}"><span class="hub-pill-face is-peach">${escapeText(p.ctaLabel)}</span></button>`
      : '';
    return `<div class="hub-ed-item hub-ticket-item">
      <button type="button" class="hub-ed-open hub-ticket-open" data-card="${key}" aria-label="${escapeText([p.title, p.monthLabel + p.dayLabel + '日', p.dueChip, formatExactMoney(p.amountCents)].join('，'))}">
        <span class="hub-date-stub${stubTone}" aria-hidden="true">
          <span class="hub-date-stub-top">${escapeText(p.monthLabel)}</span>
          <span class="hub-date-stub-day">${escapeText(p.dayLabel)}</span>
        </span>
        <span class="hub-ed-mid">
          <span class="hub-ed-line1">
            <span class="hub-ed-title-wrap">
              <span class="hub-ed-title">${escapeText(p.title)}</span>
              <span class="hub-tag is-${p.dueTone}">${escapeText(p.shortChip)}</span>
            </span>
          </span>
          <span class="hub-ed-meta">${escapeText(p.subText)}</span>
        </span>
        <span class="hub-ed-right">
          <strong class="hub-ed-amt">${escapeText(formatExactMoney(p.amountCents))}</strong>
          ${p.act ? '' : '<span class="hub-chev" aria-hidden="true">›</span>'}
        </span>
      </button>
      ${actionBtn}
    </div>`;
  }

  function renderWishRow(w) {
    const key = escapeText(w.key);
    const thumb = w.photoCover
      ? `<span class="hub-wish-photo"><img src="${escapeText(w.photoCover)}" alt="" decoding="async"></span>`
      : `<span class="hub-wish-ico">${art(w.icon)}</span>`;
    const pillClass = w.ready ? 'is-jelly' : 'is-peach';
    return `<div class="hub-ed-item hub-wish-item">
      <button type="button" class="hub-ed-open" data-card="${key}" aria-label="${escapeText([w.title, `${formatCompactMoney(w.saved)} / ${formatCompactMoney(w.target)}`, `进度 ${w.pct}%`].join('，'))}">
        ${thumb}
        <span class="hub-ed-mid">
          <span class="hub-ed-line1">
            <span class="hub-ed-title-wrap">
              <span class="hub-ed-title">${escapeText(w.title)}</span>
              ${w.ready ? '<span class="hub-tag is-mint">可圆梦</span>' : ''}
            </span>
            <span class="hub-wish-figs"><b>${escapeText(formatCompactMoney(w.saved))}</b> / ${escapeText(formatCompactMoney(w.target))}</span>
          </span>
          <span class="hub-wish-bar-row" aria-hidden="true">
            <span class="hub-mini-track"><i class="hub-mini-fill${w.ready ? ' is-done' : ''}" style="width:${w.pct}%"></i></span>
            <b class="hub-mini-pct${w.ready ? ' is-done' : ''}">${w.pct}%</b>
          </span>
        </span>
      </button>
      <button type="button" class="hub-row-act" data-card="${key}" data-card-action aria-label="${escapeText(w.ctaLabel.replace(' ›', ''))}：${escapeText(w.title)}">
        <span class="hub-pill-face ${pillClass}">${escapeText(w.ctaLabel)}</span>
      </button>
    </div>`;
  }

  function renderIouRow(item) {
    const key = escapeText(item.key);
    const thumb = item.deposit
      ? `<span class="hub-wish-ico">${art('rent')}</span>`
      : `<span class="hub-avatar-orb is-${item.tagTone}">${escapeText(item.initial)}</span>`;
    const amtClass = item.lent ? 'is-mint' : 'is-coral';
    return `<div class="hub-ed-item hub-iou-item">
      <button type="button" class="hub-ed-open" data-card="${key}" aria-label="${escapeText([item.title, item.amountLabel, item.subText].join('，'))}">
        ${thumb}
        <span class="hub-ed-mid">
          <span class="hub-ed-line1">
            <span class="hub-ed-title-wrap">
              <span class="hub-ed-title">${escapeText(item.title)}</span>
              <span class="hub-tag is-${item.tagTone}">${escapeText(item.tagLabel)}</span>
            </span>
            <b class="hub-iou-amt ${amtClass}">${escapeText(item.amountLabel)}</b>
          </span>
          ${item.repaidCents > 0 ? `<span class="hub-mini-track hub-iou-bar" aria-hidden="true"><i class="hub-mini-fill${item.lent ? ' is-done' : ''}" style="width:${item.pct}%"></i></span>` : ''}
          <span class="hub-ed-meta">${escapeText(item.subText)}</span>
        </span>
      </button>
      <button type="button" class="hub-row-act" data-card="${key}" data-card-action aria-label="${escapeText(item.ctaLabel)}：${escapeText(item.title)}">
        <span class="hub-pill-face is-${item.ctaTone}">${escapeText(item.ctaLabel)}</span>
      </button>
    </div>`;
  }

  function renderCoolingRow(c) {
    const key = escapeText(c.key);
    const thumb = c.photoSrc
      ? `<span class="hub-wish-photo"><img src="${escapeText(c.photoSrc)}" alt="" decoding="async"></span>`
      : `<span class="hub-wish-ico">${lavHourglassSvg()}</span>`;
    const rightAction = c.act
      ? `<button type="button" class="hub-row-act" data-card="${key}" data-card-action aria-label="去决策：${escapeText(c.title)}"><span class="hub-pill-face is-lav">${escapeText(c.ctaLabel)}</span></button>`
      : '';
    return `<div class="hub-ed-item hub-cooling-item">
      <button type="button" class="hub-ed-open" data-card="${key}" aria-label="${escapeText([c.title, c.remainShort, formatCompactMoney(c.amountCents)].join('，'))}">
        ${thumb}
        <span class="hub-ed-mid">
          <span class="hub-ed-line1">
            <span class="hub-ed-title-wrap">
              <span class="hub-ed-title">${escapeText(c.title)}</span>
              <span class="hub-tag is-lav">${escapeText(c.remainShort)}</span>
            </span>
            <span class="hub-wish-figs"><b class="is-lav-ink">${escapeText(formatCompactMoney(c.amountCents))}</b> 冻结</span>
          </span>
          <span class="hub-mini-track hub-lav-track" aria-hidden="true"><i class="hub-lav-fill" style="width:${c.elapsedPct}%"></i></span>
        </span>
        ${c.act ? '' : '<span class="hub-chev" aria-hidden="true">›</span>'}
      </button>
      ${rightAction}
    </div>`;
  }

  function renderGearRow(g) {
    const key = escapeText(g.key);
    const chipLabel = g.byUse ? '按次打卡' : '装备 · 按天';
    const figText = g.byUse && !g.useCount ? '待首用' : `${formatCompactMoney(g.unitCents)}${g.unitSuffix}`;
    const rightAction = g.act
      ? `<button type="button" class="hub-row-act" data-card="${key}" data-card-action aria-label="打卡一次：${escapeText(g.title)}"><span class="hub-pill-face is-sky">${escapeText(g.ctaLabel)}</span></button>`
      : '';
    return `<div class="hub-ed-item hub-gear-item">
      <button type="button" class="hub-ed-open" data-card="${key}" aria-label="${escapeText([g.title, chipLabel, figText, g.shortMeta].join('，'))}">
        <span class="hub-wish-ico">${art(g.icon)}</span>
        <span class="hub-ed-mid">
          <span class="hub-ed-line1">
            <span class="hub-ed-title-wrap">
              <span class="hub-ed-title">${escapeText(g.title)}</span>
              <span class="hub-tag is-sky">${chipLabel}</span>
            </span>
            <span class="hub-wish-figs"><b class="is-sky-ink">${escapeText(figText)}</b>${g.byUse && g.useCount ? ` · 已用${g.useCount}次` : ''}</span>
          </span>
          <span class="hub-ed-meta">${escapeText(g.fullMeta)}</span>
        </span>
        ${g.act ? '' : '<span class="hub-chev" aria-hidden="true">›</span>'}
      </button>
      ${rightAction}
    </div>`;
  }

  function renderGaugeCard(item) {
    const key = escapeText(item.key);
    if (item.kind === 'gear') {
      const dots = Array.from({ length: 5 }, (_, i) => `<i class="${i < item.dotsOn ? 'is-on' : ''}"></i>`).join('');
      const actBtn = item.act
        ? `<button type="button" class="hub-gauge-act" data-card="${key}" data-card-action aria-label="打卡一次：${escapeText(item.title)}"><span class="hub-pill-face is-sky is-xs">${escapeText(item.ctaLabel)}</span></button>`
        : '';
      return `<article class="hub-gauge-card is-sky">
        <button type="button" class="hub-gauge-open" data-card="${key}" aria-label="${escapeText([item.title, '装备成本', item.valueText + item.unitLabel, item.shortMeta].join('，'))}">
          <span class="hub-gauge-head">
            <span class="hub-tag is-sky">装备成本</span>
            <span class="hub-chev" aria-hidden="true">›</span>
          </span>
          <span class="hub-gauge-body">
            <span class="hub-gauge-ico">${art(item.icon)}</span>
            <span class="hub-gauge-titles">
              <span class="hub-gauge-name">${escapeText(item.title)}</span>
              <span class="hub-gauge-sub">${escapeText(item.shortMeta)}</span>
            </span>
          </span>
          <span class="hub-gauge-metric">
            <strong class="hub-gauge-big">${escapeText(item.valueText)}${item.unitLabel ? `<small>${escapeText(item.unitLabel)}</small>` : ''}</strong>
            ${item.act ? '' : `<span class="hub-dots-meter" aria-hidden="true">${dots}</span>`}
          </span>
        </button>
        ${actBtn}
      </article>`;
    }
    const thumb = item.photoSrc
      ? `<span class="hub-gauge-photo"><img src="${escapeText(item.photoSrc)}" alt="" decoding="async"></span>`
      : `<span class="hub-gauge-ico">${lavHourglassSvg()}</span>`;
    const actBtn = item.act
      ? `<button type="button" class="hub-gauge-act" data-card="${key}" data-card-action aria-label="去决策：${escapeText(item.title)}"><span class="hub-pill-face is-lav is-xs">${escapeText(item.ctaLabel)}</span></button>`
      : '';
    return `<article class="hub-gauge-card is-lav">
      <button type="button" class="hub-gauge-open" data-card="${key}" aria-label="${escapeText([item.title, '购物冷静池', formatCompactMoney(item.amountCents), item.shortSub].join('，'))}">
        <span class="hub-gauge-head">
          <span class="hub-tag is-lav">购物冷静池</span>
          <span class="hub-chev" aria-hidden="true">›</span>
        </span>
        <span class="hub-gauge-body">
          ${thumb}
          <span class="hub-gauge-titles">
            <span class="hub-gauge-name">${escapeText(item.title)}</span>
            <span class="hub-gauge-sub">${escapeText(item.shortSub)}</span>
          </span>
        </span>
        <span class="hub-gauge-metric">
          <strong class="hub-gauge-big">${escapeText(formatCompactMoney(item.amountCents))} <small>暂缓</small></strong>
          <span class="hub-lav-mini-track" aria-hidden="true"><i class="hub-lav-fill" style="width:${item.elapsedPct}%"></i></span>
        </span>
      </button>
      ${actBtn}
    </article>`;
  }

  function renderWishStageHtml(snap) {
    const ws = snap.wishSummary;
    const mintPct = ws.targetCents > 0 ? Math.min(100, (ws.readySavedCents * 100) / ws.targetCents) : 0;
    const coralPct = ws.targetCents > 0 ? Math.min(100 - mintPct, (ws.inProgSavedCents * 100) / ws.targetCents) : 0;
    const gapCents = Math.max(0, ws.targetCents - ws.savedCents);
    const statusChip = ws.readyCount > 0
      ? `<span class="hub-tag is-mint">● ${ws.readyCount} 个已满额可拔草</span>`
      : `<span class="hub-tag is-peach">共 ${snap.wishes.length} 个在攒目标</span>`;
    return `<div class="hub-stage-hero is-wish">
      <img class="hub-stage-clay" src="${assetsBase()}wish-jar-clay.webp" alt="" decoding="async" draggable="false">
      <div class="hub-stage-kicker"><span>累计心愿已攒</span>${statusChip}</div>
      <div class="hub-stage-amount">${escapeText(formatExactMoney(ws.savedCents))} <small>/ 目标 ${escapeText(formatCompactMoney(ws.targetCents))}</small></div>
      <div class="hub-dual-bar" aria-hidden="true">
        ${mintPct > 0 ? `<i class="hub-seg-mint" style="width:${mintPct.toFixed(1)}%"></i>` : ''}
        ${coralPct > 0 ? `<i class="hub-seg-coral" style="width:${coralPct.toFixed(1)}%"></i>` : ''}
      </div>
      <div class="hub-stage-foot">
        <span>整体达成率 <b>${ws.overallPct}%</b>${ws.readyCount > 0 ? '（绿段为已满额心愿）' : ''}</span>
        <span>${gapCents > 0 ? '还差 ' + escapeText(formatCompactMoney(gapCents)) : '全部已满额'}</span>
      </div>
    </div>`;
  }

  function renderPaymentStageHtml(snap) {
    const ps = snap.paymentSummary;
    const todayStr = localTime(Date.now()).slice(5, 10).replace('-', '.');
    const nearest = ps.nearest;
    const badgeLabel = nearest
      ? (nearest.dueDays < 0 ? '存在逾期未缴' : nearest.dueDays === 0 ? '今日有待扣账期' : `最近 ${nearest.dueDays} 天后扣款`)
      : '近 30 天无待扣';

    const nodes = [{
      order: 0,
      tone: 'now',
      label: `今日 ${todayStr}`,
      strong: false,
    }];
    snap.payments.slice(0, 2).forEach((p, idx) => {
      const dateShort = p.due.slice(5, 10).replace('-', '.');
      const shortTitle = p.title.length > 4 ? p.title.slice(0, 4) : p.title;
      nodes.push({
        order: p.dueDays < 0 ? p.dueDays - 0.1 * (2 - idx) : (p.dueDays === 0 ? 0.1 * (idx + 1) : p.dueDays + 0.05 * idx),
        tone: p.dueDays <= 0 ? 'urgent' : (idx === 0 ? 'd1' : 'd2'),
        label: `${dateShort} ${shortTitle} ${formatCompactMoney(p.amountCents)}`,
        strong: idx === 0,
      });
    });
    while (nodes.length < 3) {
      nodes.push({
        order: 30 + nodes.length,
        tone: 'end',
        label: nodes.length === 1 ? '近两周无待扣' : '30天内顺畅',
        strong: false,
      });
    }
    nodes.sort((a, b) => a.order - b.order);

    return `<div class="hub-stage-hero is-payment">
      <img class="hub-stage-clay" src="${assetsBase()}plan-calendar.webp" alt="" decoding="async" draggable="false">
      <div class="hub-stage-kicker"><span>近 30 天待缴支出</span><span class="hub-tag is-butter">${escapeText(badgeLabel)}</span></div>
      <div class="hub-stage-amount">${escapeText(formatExactMoney(ps.totalCents))} <small>· 共 ${snap.payments.length} 笔待入账</small></div>
      <div class="hub-timeline-ruler" aria-hidden="true">
        <div class="hub-tr-nodes">
          ${nodes.map((n, idx) => `<span class="hub-tr-node is-pos-${idx}">
            <i class="hub-tr-dot is-${n.tone}"></i>
            ${n.strong ? `<b>${escapeText(n.label)}</b>` : `<span>${escapeText(n.label)}</span>`}
          </span>`).join('')}
        </div>
      </div>
    </div>`;
  }

  function renderIouStageHtml(snap) {
    const is = snap.iouSummary;
    const sum = Math.max(1, is.receivableCents + is.payableCents);
    const inPct = is.receivableCents + is.payableCents > 0 ? Math.max(8, Math.round((is.receivableCents * 100) / sum)) : 50;
    const outPct = Math.max(0, 100 - inPct);
    const netSign = is.netCents >= 0 ? '+' : '−';
    return `<div class="hub-stage-hero is-iou">
      <div class="hub-iou-cols">
        <div>
          <div class="hub-iou-lbl">● 待收回 / 待退押金</div>
          <div class="hub-iou-val is-in">${escapeText(formatExactMoney(is.receivableCents))}</div>
        </div>
        <div class="hub-iou-vsep"></div>
        <div>
          <div class="hub-iou-lbl">● 待归还他人</div>
          <div class="hub-iou-val is-out">${escapeText(formatExactMoney(is.payableCents))}</div>
        </div>
      </div>
      <div class="hub-dual-bar" aria-hidden="true">
        ${is.receivableCents > 0 ? `<i class="hub-seg-mint" style="width:${inPct}%"></i>` : ''}
        ${is.payableCents > 0 ? `<i class="hub-seg-coral" style="width:${outPct}%"></i>` : ''}
      </div>
      <div class="hub-stage-foot">
        <span>净待${is.netCents >= 0 ? '回流' : '归还'} <b class="${is.netCents >= 0 ? '' : 'is-coral'}">${netSign}${escapeText(formatExactMoney(Math.abs(is.netCents)))}</b> · ${snap.ious.length} 笔未结清</span>
        <span>支持分批核销</span>
      </div>
    </div>`;
  }

  function renderCoolGearStageHtml(snap) {
    const cg = snap.coolGearSummary;
    return `<div class="hub-stage-hero is-coolgear">
      <img class="hub-stage-clay is-sm" src="${assetsBase()}cooling-capsule-clay.webp" alt="" decoding="async" draggable="false">
      <div class="hub-stage-kicker">
        <span class="hub-tag is-lav">理性防剁手</span>
        <span class="hub-tag is-sky">长期持有回本</span>
      </div>
      <div class="hub-cg-metrics">
        <div>
          <div class="hub-cg-lbl">冷静池暂缓支出</div>
          <div class="hub-cg-val is-lav">${escapeText(formatExactMoney(cg.frozenCents))}</div>
        </div>
        <div>
          <div class="hub-cg-lbl">在役装备日均摊销</div>
          <div class="hub-cg-val is-sky">${escapeText(formatCompactMoney(cg.dailyBurnCents))}<small>/天</small></div>
        </div>
      </div>
    </div>`;
  }

  function renderEmptyStateHtml(ch) {
    const conf = {
      all: {
        clay: 'wish-jar-clay.webp',
        title: '把心愿、账期与待收押金放进动态舱',
        desc: '这里会自动聚焦满额圆梦时刻、近期扣款倒计时、借还往来与冷静期商品。',
        actions: [['wish', '＋ 许个心愿'], ['payment', '＋ 加缴费计划'], ['iou', '＋ 记借还往来'], ['cooling', '＋ 放入冷静池']],
      },
      wish: {
        clay: 'wish-jar-clay.webp',
        title: '还没有正在攒钱的心愿',
        desc: '定下旅行、镜头或安心储备小目标，每次存入都能看见圆梦进度。',
        actions: [['wish', '＋ 新建心愿']],
      },
      payment: {
        clay: 'plan-calendar.webp',
        title: '近两个月暂无待缴账期',
        desc: '添加房租、水电、宽带或连续订阅，到期前准时提醒不漏缴。',
        actions: [['payment-rent', '🏠 房租'], ['payment-utilities', '⚡ 水电'], ['payment-internet', '🌐 宽带'], ['payment-subscription', '📺 订阅']],
      },
      iou: {
        clay: 'wish-dream-clay.webp',
        title: '当前没有未结清的借还或押金',
        desc: '朋友周转代垫、租房押金待退登记后，支持分批收回与一键核销。',
        actions: [['iou', '＋ 登记借还 / 押金']],
      },
      coolgear: {
        clay: 'cooling-capsule-clay.webp',
        title: '暂无冷静期商品或在役装备',
        desc: '冲动想买先放冷静池降温；大件数码与年卡登记装备追踪日均回本。',
        actions: [['cooling', '＋ 放入冷静池'], ['gear', '＋ 登记在役装备']],
      },
    }[ch] || {};
    return `<div class="hub-empty-stage">
      <img class="hub-empty-clay" src="${assetsBase()}${conf.clay || 'wish-jar-clay.webp'}" alt="" decoding="async" draggable="false">
      <div class="hub-empty-copy">
        <h3>${escapeText(conf.title || '暂无进行中事项')}</h3>
        <p>${escapeText(conf.desc || '')}</p>
        <div class="hub-empty-actions">${(conf.actions || []).map(([k, lbl]) => `<button type="button" class="hub-preset-btn" data-new="${k}"><span class="hub-pill-face is-peach">${escapeText(lbl)}</span></button>`).join('')}</div>
      </div>
    </div>`;
  }

  function paintCrownAndTabs(snap) {
    const livePill = $('hub-live-pill');
    if (livePill) {
      if (channel === 'all' && snap.totalCount > 0) {
        const suffix = snap.wishSummary.readyCount > 0
          ? ` · ${snap.wishSummary.readyCount} 可圆梦`
          : snap.coolGearSummary.maturedCount > 0
            ? ` · ${snap.coolGearSummary.maturedCount} 可决策`
            : snap.paymentSummary.urgentCount > 0
              ? ` · ${snap.paymentSummary.urgentCount} 临期`
              : '';
        setPlanRows(livePill, `<i class="hub-live-dot" aria-hidden="true"></i><span class="hub-live-text">${snap.totalCount} 项活跃${suffix ? `<em class="hub-live-extra">${escapeText(suffix)}</em>` : ''}</span>`);
        livePill.hidden = false;
      } else {
        livePill.hidden = true;
        setPlanRows(livePill, '');
      }
    }

    const crownMap = {
      all: ['all', '＋ 新建', 'overview', '总览 ›'],
      wish: ['wish', '＋ 许心愿', 'wish', '心愿主页 · 圆梦馆 ›'],
      payment: ['payment', '＋ 加计划', 'payment', '缴费与订阅管家 ›'],
      iou: ['iou', '＋ 记往来', 'iou', '借还与人情簿 ›'],
      coolgear: ['coolgear', '＋ 加冷静/装备', 'coolgear', '装备库 · 冷静池 ›'],
    };
    const [createKey, createLbl, moreKey, moreLbl] = crownMap[channel] || crownMap.all;
    const createBtn = $('hub-crown-create');
    const createFace = $('hub-crown-create-label');
    const moreBtn = $('hub-crown-more');
    if (createBtn && createFace) {
      createBtn.dataset.hubCreate = createKey;
      createFace.textContent = createLbl;
    }
    if (moreBtn) {
      moreBtn.dataset.hubMoreNav = moreKey;
      moreBtn.textContent = moreLbl;
    }

    const countByTab = {
      all: snap.totalCount,
      wish: snap.wishes.length,
      payment: snap.payments.length,
      iou: snap.ious.length,
      coolgear: snap.coolGearSummary.totalCount,
    };
    $('home')?.querySelectorAll('[data-hub-tab]').forEach(btn => {
      const key = btn.dataset.hubTab;
      btn.setAttribute('aria-pressed', String(key === channel));
      const badge = btn.querySelector('[data-hub-count]');
      if (badge) {
        const cnt = Number(countByTab[key] || 0);
        badge.hidden = cnt <= 0;
        badge.textContent = cnt > 0 ? String(cnt) : '';
      }
    });
  }

  function renderAllChannelHtml(snap) {
    const spot = pickSpotlight(snap);
    const spotKey = spot?.key || '';
    const sheetRows = [];

    for (const p of snap.payments) {
      if (p.key !== spotKey) sheetRows.push(renderPaymentRow(p));
    }
    for (const w of snap.wishes) {
      if (w.key !== spotKey) sheetRows.push(renderWishRow(w));
    }
    for (const i of snap.ious) {
      if (i.key !== spotKey) sheetRows.push(renderIouRow(i));
    }

    const gaugePool = [];
    const remGears = snap.gears.filter(g => g.key !== spotKey);
    const remCools = snap.coolings.filter(c => c.key !== spotKey);
    const maxLen = Math.max(remGears.length, remCools.length);
    for (let idx = 0; idx < maxLen; idx++) {
      if (remGears[idx]) gaugePool.push(remGears[idx]);
      if (remCools[idx]) gaugePool.push(remCools[idx]);
    }

    const shownSheet = sheetRows.slice(0, visible);
    const remainCap = Math.max(0, visible - shownSheet.length);
    const shownGauges = gaugePool.slice(0, Math.max(2, remainCap));
    const totalRemainingItems = sheetRows.length + gaugePool.length;
    const shownTotal = shownSheet.length + shownGauges.length;

    const parts = [];
    if (spot) parts.push(renderSpotlightHtml(spot));

    if (shownSheet.length) {
      parts.push(`<div class="hub-ed-sheet">
        <div class="hub-sheet-subhead">
          <span><b>近期账期与储蓄推进</b> · ${sheetRows.length} 项跟进中</span>
          <span>按紧急度排序</span>
        </div>
        <div class="hub-ed-list">${shownSheet.join('')}</div>
      </div>`);
    }

    if (shownGauges.length === 1) {
      const single = shownGauges[0];
      parts.push(`<div class="hub-ed-sheet"><div class="hub-ed-list">${single.kind === 'gear' ? renderGearRow(single) : renderCoolingRow(single)}</div></div>`);
    } else if (shownGauges.length >= 2) {
      parts.push(`<div class="hub-dual-gauges">${shownGauges.map(renderGaugeCard).join('')}</div>`);
    }

    if (totalRemainingItems > shownTotal) {
      parts.push(`<button type="button" class="hub-more" data-hub-more>展开其余 ${totalRemainingItems - shownTotal} 项 ›</button>`);
    }
    return parts.join('');
  }

  function renderSubChannelHtml(snap, ch) {
    if (ch === 'wish') {
      if (!snap.wishes.length) return '';
      const rows = snap.wishes.slice(0, visible).map(renderWishRow).join('');
      const more = snap.wishes.length > visible ? `<button type="button" class="hub-more" data-hub-more>展开其余 ${snap.wishes.length - visible} 个心愿 ›</button>` : '';
      return `${renderWishStageHtml(snap)}<div class="hub-ed-sheet"><div class="hub-ed-list">${rows}</div></div>${more}`;
    }
    if (ch === 'payment') {
      if (!snap.payments.length) return '';
      const rows = snap.payments.slice(0, visible).map(renderPaymentRow).join('');
      const presets = `<div class="hub-preset-strip">
        <span>快添模板</span>
        <div class="hub-preset-pills">
          <button type="button" data-new="payment-rent"><span>🏠 房租</span></button>
          <button type="button" data-new="payment-utilities"><span>⚡ 水电</span></button>
          <button type="button" data-new="payment-phone"><span>📱 话费</span></button>
          <button type="button" data-new="payment-subscription"><span>📺 订阅</span></button>
        </div>
      </div>`;
      const more = snap.payments.length > visible ? `<button type="button" class="hub-more" data-hub-more>展开其余 ${snap.payments.length - visible} 笔计划 ›</button>` : '';
      return `${renderPaymentStageHtml(snap)}<div class="hub-ed-sheet"><div class="hub-ed-list">${rows}</div>${presets}</div>${more}`;
    }
    if (ch === 'iou') {
      if (!snap.ious.length) return '';
      const rows = snap.ious.slice(0, visible).map(renderIouRow).join('');
      const more = snap.ious.length > visible ? `<button type="button" class="hub-more" data-hub-more>展开其余 ${snap.ious.length - visible} 笔往来 ›</button>` : '';
      return `${renderIouStageHtml(snap)}<div class="hub-ed-sheet"><div class="hub-ed-list">${rows}</div></div>${more}`;
    }
    if (ch === 'coolgear') {
      const combined = [
        ...snap.coolings.map(c => ({ html: renderCoolingRow(c) })),
        ...snap.gears.map(g => ({ html: renderGearRow(g) })),
      ];
      if (!combined.length) return '';
      const rows = combined.slice(0, visible).map(r => r.html).join('');
      const more = combined.length > visible ? `<button type="button" class="hub-more" data-hub-more>展开其余 ${combined.length - visible} 项 ›</button>` : '';
      return `${renderCoolGearStageHtml(snap)}<div class="hub-ed-sheet"><div class="hub-ed-list">${rows}</div></div>${more}`;
    }
    return '';
  }

  function render(plans) {
    if (lastDatabase !== plans.book) {
      lastDatabase = plans.book;
      channel = 'all';
      visible = 12;
    }
    $('hub-data-error').hidden = true;
    if ($('hub-channel')) $('hub-channel').hidden = false;
    syncSearchOffset();
    paintBudget(plans);
    paintTasks(plans);
    lastSnapshot = collectSnapshot(plans);
    cards = lastSnapshot.cards;
    failures = lastSnapshot.failures;
    paintFeed();
  }

  function paintFeed() {
    const snap = lastSnapshot || collectSnapshot(ledgerView?.summary?.plans || {});
    paintCrownAndTabs(snap);
    const section = $('hub-channel') || $('hub-feed')?.parentElement;
    if (section) {
      section.toggleAttribute('data-hub-objects', snap.totalCount > 0);
      section.toggleAttribute('data-hub-spread', snap.totalCount >= 4);
    }
    const relevantErrors = snap.failures.filter(f => channel === 'all' || f.kind === channel);
    let bodyHtml = channel === 'all'
      ? (snap.totalCount > 0 ? renderAllChannelHtml(snap) : '')
      : renderSubChannelHtml(snap, channel);

    if (relevantErrors.length) {
      bodyHtml += relevantErrors.map(f => errorRow(f.message)).join('');
    }
    if (!bodyHtml) {
      bodyHtml = renderEmptyStateHtml(channel);
    }
    setPlanRows($('hub-feed'), bodyHtml);
  }

  function dispatchCreate(kind, returnTarget = 'home') {
    if (kind === 'wish') {
      editGoal();
      return;
    }
    if (kind === 'payment' || kind.startsWith('payment-')) {
      const presetKind = kind.includes('-') ? kind.slice('payment-'.length) : undefined;
      editPayment(null, presetKind);
      return;
    }
    if (kind === 'iou') {
      if (window.ThemeTwoSocialLedger?.open) window.ThemeTwoSocialLedger.open('iou', null, true, { returnPage: returnTarget });
      else PersonalFinanceSuite.openSocialDialog('iou', null, true);
      return;
    }
    if (kind === 'cooling') {
      if (window.ThemeTwoCoolingPool?.open) window.ThemeTwoCoolingPool.open('create');
      else window.NextGenGrowth?.openCoolingList?.();
      return;
    }
    if (kind === 'gear') {
      if (window.ThemeTwoGearStudio?.open) window.ThemeTwoGearStudio.open('create', null, { returnPage: returnTarget });
      else PersonalFinanceSuite.openGearDialog('create');
      return;
    }
    if (kind === 'aa') {
      window.ThemeTwoSharedAA?.open?.();
    }
  }

  function openQuickCreateSheet(trigger = null, returnTarget = 'home') {
    if (trigger) lastControl = trigger;
    const html = `<div class="hub-qc-sheet">
      <p class="hub-qc-sub">添加后自动在首页动态追踪进度、回本与到期提醒</p>
      <div class="hub-qc-grid">
        <button type="button" class="hub-qc-tile is-peach" data-qc-pick="wish">
          <img src="${assetsBase()}category-icons/savings.png" alt="" decoding="async">
          <span class="hub-qc-copy">
            <strong>心愿储蓄</strong>
            <small>定目标攒钱、记录每一次心动圆梦</small>
          </span>
        </button>
        <button type="button" class="hub-qc-tile is-butter" data-qc-pick="payment">
          <img src="${assetsBase()}category-icons/subscription.png" alt="" decoding="async">
          <span class="hub-qc-copy">
            <strong>缴费与订阅</strong>
            <small>房租水电、宽带会员账期准时提醒</small>
          </span>
        </button>
        <button type="button" class="hub-qc-tile is-mint" data-qc-pick="iou">
          <img src="${assetsBase()}category-icons/loan.png" alt="" decoding="async">
          <span class="hub-qc-copy">
            <strong>借还与押金</strong>
            <small>朋友周转、租房押金待收待退跟踪</small>
          </span>
        </button>
        <button type="button" class="hub-qc-tile is-lav" data-qc-pick="cooling">
          <span class="hub-qc-svg-ico">${lavHourglassSvg()}</span>
          <span class="hub-qc-copy">
            <strong>购物冷静池</strong>
            <small>冻结 24h~14天，理性决策防剁手</small>
          </span>
        </button>
      </div>
      <div class="hub-qc-extra">
        <span>更多长期摊销与分账工具</span>
        <div class="hub-qc-extra-links">
          <button type="button" data-qc-pick="gear">装备成本 ›</button>
          <button type="button" data-qc-pick="aa">多人 AA ›</button>
        </div>
      </div>
    </div>`;
    showSheet('新建进行中事项', html, 't2-book-hub-quick-create');
    const host = $('sheet-content');
    host?.querySelectorAll('[data-qc-pick]').forEach(btn => {
      btn.onclick = () => {
        const pick = btn.dataset.qcPick;
        closeSheet(false);
        dispatchCreate(pick, returnTarget);
      };
    });
  }

  function handleCrownCreate(key, trigger) {
    if (key === 'wish' || key === 'payment' || key === 'iou') {
      dispatchCreate(key, 'home');
      return;
    }
    openQuickCreateSheet(trigger, 'home');
  }

  function handleCrownMoreNav(key, trigger) {
    if (key === 'wish') {
      if (window.ThemeTwoWishSavings?.open) window.ThemeTwoWishSavings.open({ tab: 'active', returnPage: 'home' }, trigger);
      else go('plans', null, false);
      return;
    }
    if (key === 'payment') {
      if (window.ThemeTwoPaymentPlans?.open) window.ThemeTwoPaymentPlans.open({ returnPage: 'home', trigger });
      else go('plans', null, false);
      return;
    }
    if (key === 'iou') {
      if (window.ThemeTwoSocialLedger?.open) window.ThemeTwoSocialLedger.open('iou', null, false, { returnPage: 'home' });
      else PersonalFinanceSuite.openSocialDialog('iou');
      return;
    }
    if (key === 'coolgear') {
      if (lastSnapshot?.coolings?.length && !lastSnapshot?.gears?.length && window.ThemeTwoCoolingPool?.open) {
        window.ThemeTwoCoolingPool.open('active');
      } else if (window.ThemeTwoGearStudio?.open) {
        window.ThemeTwoGearStudio.open('active', null, { returnPage: 'home' });
      } else {
        PersonalFinanceSuite.openGearDialog('active');
      }
      return;
    }
    if (window.ThemeTwoActiveHub?.open) {
      window.ThemeTwoActiveHub.open({ returnPage: 'home', trigger });
      return;
    }
    go('plans', null, false);
  }

  function refreshHome() {
    if (LedgerThemes.isExtended() && page === 'home' && ledgerView?.summary?.plans && !statsSnapshotError) {
      render(ledgerView.summary.plans);
    }
  }

  function openGlobalSearch(initialQuery = '', trigger = null) {
    if (window.ThemeTwoGlobalSearch?.open) {
      window.ThemeTwoGlobalSearch.open({ query: initialQuery, returnPage: 'home', trigger });
      return;
    }
    if (window.AskLedgerUI?.openWithQuery) {
      window.AskLedgerUI.openWithQuery(initialQuery);
      return;
    }
    go('ledger'); setSearchOpen(true, !initialQuery); $('ledger-search').value = initialQuery;
    $('search-clear').hidden = !initialQuery; applySearch();
    if (initialQuery) $('ledger-search').blur();
  }

  function bind() {
    document.addEventListener('visibilitychange', updateBudgetDay);
    window.addEventListener('resize', syncSearchOffset, { passive: true });
    $('hub-search').onclick = e => {
      openGlobalSearch('', e.currentTarget);
    };
    $('home').addEventListener('click', e => {
      const button = e.target.closest('button');
      if (!button || button.id === 'hub-search') return;
      const d = button.dataset;
      if (d.railAction === 'review') showPendingBills();
      else if ('railQuery' in d) openGlobalSearch(d.railQuery || '', button);
      else if (d.service) ThemeTwoHomeActions.open(d.service, button);
      else if ('hubTasksAll' in d) openAllPendingTasksSheet(button);
      else if ('hubTasksWish' in d) openAllPendingTasksSheet(button, { focusSection: 'milestone' });
      else if ('hubTaskIdx' in d) { const item = activePendingTasks[Number(d.hubTaskIdx)]; if (item) item.run(button); }
      else if (d.hubTask === 'review') showPendingBills();
      else if (d.hubTask === 'reimburse') window.ThemeTwoReimbursements ? ThemeTwoReimbursements.open('pending', button) : openReimbursementPoolSheet();
      else if (d.hubTask === 'credit-due') { const u = window.ThemeTwoCreditCycles?.urgentDueSummary?.(); if (u?.first) window.ThemeTwoCreditCycles.open({ focusUid: u.first.uid, openRepay: u.count === 1 }); else window.ThemeTwoCreditCycles?.open?.(); }
      else if (d.hubTab) { channel = d.hubTab; visible = 12; if ($('hub-data-error').hidden) paintFeed(); }
      else if (d.hubCreate) handleCrownCreate(d.hubCreate, button);
      else if (d.hubMoreNav) handleCrownMoreNav(d.hubMoreNav, button);
      else if (d.card) { const c = cards.get(d.card); if (c) ('cardAction' in d && c.act ? c.act() : c.open('home')); }
      else if (d.new) dispatchCreate(d.new, 'home');
      else if ('hubMore' in d) { visible += 12; paintFeed(); }
      else if ('hubRetry' in d) refresh(true);
    });
  }

  return {
    page: homePage,
    bind,
    render,
    refresh: refreshHome,
    unavailable,
    collectSnapshot,
    collectPendingTasks,
    art,
    openAllPendingTasks: openAllPendingTasksSheet,
    openQuickCreateSheet,
    dispatchCreate,
    renderPaymentRow,
    renderWishRow,
    renderIouRow,
    renderCoolingRow,
    renderGearRow,
  };
})();
