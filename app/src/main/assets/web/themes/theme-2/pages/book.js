'use strict';

const ThemeTwoBookPages = {
  "home": assets => {
    const icon = name => `<svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#${name}"/></svg>`;
    return `
   <section aria-label="首页" class="screen app budget-home mobile-active" id="home" data-nav-tab="home">
    <header class="home-topbar"><div class="home-title-group"><h1>首页</h1><button type="button" id="home-book-chip" class="book-switcher-pill" aria-label="切换账本" aria-haspopup="dialog"><span class="book-chip-icon" aria-hidden="true"></span><span id="home-book-name">日常账本</span>${icon('chevron-down')}</button></div><div class="home-toolbar">
     <button type="button" id="budget-month" aria-label="选择月份" aria-haspopup="dialog">${icon('plan')}<span></span>${icon('chevron-down')}</button>
     <button type="button" id="home-monthly-review" class="home-monthly-pill" aria-label="查看月度财务复盘">月报</button>
     <button type="button" id="budget-search" aria-label="搜索账单">${icon('search')}</button>
    </div></header>
    <div class="home-ops-notice" id="home-ops-notice" hidden>
     <button type="button" class="home-ops-notice-open" id="home-ops-notice-open">
      <span class="home-ops-notice-badge" aria-hidden="true">公告</span>
      <span class="home-ops-notice-title" id="home-ops-notice-title"></span>
      <span class="home-ops-notice-more" aria-hidden="true">查看</span>
     </button>
     <button type="button" class="home-ops-notice-close" id="home-ops-notice-close" aria-label="关闭公告"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
    </div>
    <div class="home-ops-notice home-capture-repair" id="home-capture-repair" hidden>
     <button type="button" class="home-ops-notice-open" id="home-capture-repair-open">
      <span class="home-ops-notice-badge" aria-hidden="true">提醒</span>
      <span class="home-ops-notice-title">系统省电策略关闭了无障碍辅助，自动记账已暂停</span>
      <span class="home-ops-notice-more" aria-hidden="true">一键恢复</span>
     </button>
     <button type="button" class="home-ops-notice-close" id="home-capture-repair-close" aria-label="暂不恢复"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
    </div>
    <section class="home-card home-budget" id="theme-two-budget" aria-labelledby="theme-two-budget-label" hidden>
     <div class="home-budget-head">
      <h2 id="theme-two-budget-label"></h2>
      <button type="button" id="budget-limit" aria-haspopup="dialog"><span></span>${icon('chevron-right')}</button>
     </div>
     <button type="button" id="budget-balance"><strong class="home-budget-amount"><span id="budget-available">—</span><small id="theme-two-budget-decimal"></small></strong></button>
     <div class="home-budget-meter" id="theme-two-budget-meter" hidden>
      <progress id="budget-usage" max="100" value="0" aria-label="月预算已用比例"></progress>
      <span id="budget-percent" aria-hidden="true"></span>
      <div class="home-budget-day" id="theme-two-budget-day" hidden><span id="theme-two-budget-day-label"></span></div>
     </div>
     <dl class="home-budget-summary">
      <div><dt id="theme-two-spent-label">本月已支</dt><dd id="theme-two-spent"></dd></div>
      <div id="theme-two-daily" hidden><dt>日均可用</dt><dd></dd></div>
      <div id="theme-two-days" hidden><dt>剩余天数</dt><dd></dd></div>
     </dl>
    </section>
    <div id="budget-error" role="alert" hidden><span></span><button type="button" onclick="retryPlans()">重试</button></div>
    <div class="home-stack" id="budget-details" hidden>
     <section class="home-card home-project-budget" id="home-book-project-bar" aria-label="当前项目账本累计与总预算" hidden></section>
     <section class="home-card home-reimburse" id="home-reimburse-card" aria-label="待报销垫付池" hidden></section>
     <section class="home-card home-wealth" id="home-wealth-card" aria-label="净资产速览"></section>
     <div class="home-mini-grid">
      <section class="home-card home-mini" aria-labelledby="theme-two-wishes-title">
       <div class="home-card-heading"><h2 id="theme-two-wishes-title">心愿储蓄</h2><button class="home-card-chevron" type="button" aria-label="查看全部心愿" onclick="showAllWishes()">${icon('chevron-right')}</button></div>
       <div id="budget-goal" hidden>
        <div class="home-mini-identity"><span class="home-mini-icon" id="theme-two-wish-icon" aria-hidden="true"></span><div>
         <h3 id="wish-title"></h3><span class="home-badge" id="wish-percent"></span>
        </div></div>
        <div class="home-wish-money"><p><strong id="wish-saved"></strong> <span id="wish-target"></span></p>
         <button type="button" id="wish-deposit" aria-haspopup="dialog"><span>存一笔</span></button>
        </div>
        <progress id="wish-progress" aria-label="储蓄进度" max="100"></progress>
       </div>
       <button type="button" id="wish-new" onclick="editGoal()" hidden>${icon('plus')}添加心愿</button>
      </section>
      <section class="home-card home-mini home-payment" aria-labelledby="theme-two-payments-title">
       <div class="home-card-heading"><h2 id="theme-two-payments-title">近期缴费</h2></div>
       <div id="theme-two-payment" hidden>
        <div class="home-mini-identity"><span class="home-mini-icon" id="theme-two-payment-icon" aria-hidden="true"></span><div>
         <h3 id="theme-two-payment-name"></h3><span class="home-badge" id="theme-two-payment-status"></span>
        </div></div>
        <strong class="home-payment-amount" id="theme-two-payment-amount"></strong>
        <p class="home-payment-meta"><time id="theme-two-payment-date"></time><span id="theme-two-payment-count"></span></p>
       </div>
       <p class="home-empty" id="theme-two-payment-empty" hidden>暂无待缴</p>
       <button id="budget-next-payment" type="button" aria-haspopup="dialog" hidden>${icon('chevron-right')}</button>
      </section>
     </div>
     <section class="home-card home-recent" aria-labelledby="theme-two-recent-title">
      <div class="home-card-heading"><h2 id="theme-two-recent-title">近期账单</h2><button class="home-see-all" type="button" onclick="openThemeTwoLedger()">查看全部 ${icon('chevron-right')}</button></div>
      <ul id="theme-two-recent-list" onclick="openThemeTwoRecentBill(event)" hidden></ul>
      <p class="home-empty" id="theme-two-recent-empty" hidden>暂无记录</p>
      <div class="home-recent-error" id="theme-two-recent-error" role="alert" hidden><span></span><button type="button" onclick="renderThemeTwoRecentBills(true)">重试</button></div>
     </section>
    </div>
   </section>`;
  },
  "ledger": assets => `
   <section aria-label="账单" class="screen app screen-ledger" id="ledger" inert data-nav-tab="ledger" data-direction="expense">
    <div class="ledger-scroll">
    <header class="v21-header">
     <div class="ledger-title">
      <button type="button" class="detail-back" aria-label="返回首页" onclick="go('home')"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
      <h1>
       账单
      </h1>
      <button type="button" id="ledger-book-chip" class="book-switcher-pill" aria-label="切换账本" aria-haspopup="dialog"><span class="book-chip-icon" aria-hidden="true"></span><span id="ledger-book-name">日常账本</span><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-down"/></svg></button>
     </div>
     <div class="header-actions">
      <span class="detail-month" id="detail-month"></span>
      <div id="month"><h1><button aria-label="选择账本月份" aria-haspopup="dialog" class="month" type="button"><span id="ledger-month-value"></span><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-down"/></svg></button></h1></div>
      <button type="button" id="ledger-stats" onclick="go('stats')"><svg class="budget-icon ledger-stats-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19V11M12 19V5M19 19v-8"/></svg><span>统计</span></button>
      <button aria-label="搜索账单" aria-expanded="false" aria-controls="ledger-search-form" class="icon-btn" id="search-toggle" type="button">
       <svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#search"/></svg>
      </button>
     </div>
     <form class="search-box" id="ledger-search-form" role="search" hidden>
      <div class="search-field">
       <svg class="budget-icon search-field-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#search"/></svg>
       <input aria-label="搜索账单" id="ledger-search" placeholder="搜索商户、分类或备注" type="search" maxlength="200" enterkeyhint="search" autocomplete="off"/>
       <button id="search-clear" aria-label="清空搜索" type="button" hidden><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7"/></svg></button>
      </div>
      <button id="search-cancel" type="button">取消</button>
     </form>
    </header>
    <div class="ledger-folder">
     <div class="ledger-folder-edge">
      <div class="ledger-leaves" aria-hidden="true">
       <svg data-leaf="expense" class="ledger-leaf" viewBox="0 0 360 53" preserveAspectRatio="none" focusable="false">
        <path d="M.5 75V18Q.5 1 18 1H77C98 1 92 37 115 37C174 37 278 37 343 37Q359.5 37 359.5 53V75" data-lift="M.5 75V17Q.5 -2 18 -2H75C98 -2 92 30 115 31C174 30 278 41 343 37Q359.5 37 359.5 53V75"/>
       </svg>
       <svg data-leaf="income" class="ledger-leaf" viewBox="0 0 360 53" preserveAspectRatio="none" focusable="false">
        <path d="M.5 75V52Q.5 37 17 37H76C97 37 92 1 114 1H162C183 1 177 37 201 37C246 37 295 37 343 37Q359.5 37 359.5 53V75" data-lift="M.5 75V52Q.5 37 17 37H75C98 37 91 -2 114 -2H160C183 -2 179 29 201 31C247 30 296 41 343 37Q359.5 37 359.5 53V75"/>
       </svg>
      </div>
      ${LedgerThemes.picker("ledger-flow")}
     </div>
     <div class="ledger-paper">
      <button type="button" class="summary balance" id="ledger-trend" aria-controls="trend">
       <span class="ledger-total"><span class="ledger-total-head"><span class="summary-label balance-title">本月支出</span><span class="small" id="home-count"></span></span><span class="summary-amount balance-number"></span></span>
       <span class="ledger-total-side"><span class="ledger-trend-link"><svg class="budget-icon ledger-trend-spark" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 16.5l5.2-5.2 4.1 3.8L20.5 6.8"/><path d="M16 6.8h4.5v4.5"/></svg><span>日趋势</span></span></span>
      </button>
      <div class="ledger-batch-strip" id="ledger-batch-strip" hidden>
       <div class="ledger-batch-idle" id="ledger-batch-idle">
        <span class="ledger-batch-book-hint" id="ledger-batch-book-hint">账单批量整理</span>
        <button type="button" class="ledger-batch-toggle" id="ledger-batch-move-toggle">批量整理</button>
       </div>
       <div class="ledger-batch-bar" id="ledger-batch-bar" role="region" aria-label="批量操作栏" hidden>
        <span class="ledger-batch-count" id="ledger-batch-count">已选 0 笔</span>
        <div class="ledger-batch-actions">
         <button type="button" id="ledger-batch-select-all">全选当前列表</button>
         <button type="button" id="ledger-batch-cancel">取消</button>
         <button type="button" class="primary" id="ledger-batch-submit" disabled>批量操作…</button>
        </div>
       </div>
      </div>
      <div id="entries"></div>
     </div>
    </div>
    <div class="totals" hidden="">
    </div>
    </div>
   </section>`,
  "expense-category": assets => `
   <section class="screen app" id="expense-category" aria-labelledby="expense-category-title">
    <header class="expense-category-header">
     <button id="expense-category-back" type="button" aria-label="返回首页"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
     <h1 id="expense-category-title" tabindex="-1"></h1>
     <button id="expense-category-month" type="button" aria-haspopup="dialog"><span></span><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-down"/></svg></button>
    </header>
    <article class="expense-category-summary" id="expense-category-summary" hidden>
     <div class="expense-category-overview">
      <div class="expense-category-numbers">
       <p id="expense-category-count"></p>
       <p id="expense-category-total"></p>
       <p id="expense-category-average"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 3 10 10m-5 0h5V8"/></svg><span></span></p>
      </div>
      <svg class="expense-category-chart" id="expense-category-chart" viewBox="0 0 160 88" role="img">
       <defs><linearGradient id="expense-category-shade" x2="0" y2="1"><stop offset="0%" stop-color="#79dcc3" stop-opacity=".62"/><stop offset="100%" stop-color="#edf9f4" stop-opacity=".18"/></linearGradient></defs>
       <path class="expense-category-chart-guide" d="M2 81H158"/>
       <path id="expense-category-fill" fill="url(#expense-category-shade)"/>
       <path id="expense-category-line"/>
       <circle id="expense-category-dot-halo" r="7"/>
       <circle id="expense-category-dot" r="3.5"/>
      </svg>
     </div>
     <div class="expense-category-breakdown" id="expense-category-breakdown">
      <div id="expense-category-share" aria-hidden="true"></div>
      <ul id="expense-category-legend"></ul>
     </div>
    </article>
    <div class="expense-category-tools" id="expense-category-tools" hidden>
     ${LedgerThemes.picker("expense-category-filter")}
     <button type="button" id="expense-category-sort"><span>按时间</span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v12m-5-5 5 5 5-5"/></svg></button>
    </div>
    <div id="expense-category-entries"></div>
    <div id="expense-category-error" hidden><p role="alert"></p><button type="button" class="load-more-records">重试</button></div>
    <button type="button" id="expense-category-more" class="load-more-records" hidden>加载更多账单</button>
   </section>`,
  "trend": assets => `
   <section aria-labelledby="trend-title" class="screen app" id="trend" data-trend-mode="month">
    <header class="trend-header">
     <button id="trend-back" type="button" aria-label="返回账单" onclick="closeTrendPage()"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
     <h1 id="trend-title">日趋势</h1>
     <span id="trend-period"></span>
    </header>
    ${ThemeTwoTrend.markup(assets)}
    <div id="trend-weeks" role="group" aria-label="按周查看日趋势" hidden></div>
   </section>`,
  "stats": assets => `
   <section aria-labelledby="stats-title" class="screen app screen-stats" id="stats" inert data-nav-tab="ledger" data-direction="expense" data-period="month">
    <header class="stats-header">
     <button type="button" class="stats-back" aria-label="返回账单" onclick="go('ledger')">
      <svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg>
     </button>
     <h1 id="stats-title">收支统计</h1>
     <div class="stats-header-right">
      <button type="button" id="stats-monthly-review" class="stats-monthly-pill" aria-label="查看月度财务复盘">月报</button>
      <button type="button" aria-label="选择统计月份" aria-haspopup="dialog" class="stats-month-button" onclick="chooseStatsMonth()">
       <span id="stats-month"></span>
       <svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-down"/></svg>
      </button>
     </div>
    </header>
    <div class="stats-filters">
     ${LedgerThemes.picker("stats-flow")}
     <div class="stats-segment stats-period-segment" role="group" aria-label="统计周期">
      <button type="button" data-stats-period="month" aria-pressed="true">按月</button>
      <button type="button" data-stats-period="year" aria-pressed="false">按年</button>
     </div>
    </div>
    <div id="stats-status" class="stats-card stats-status" hidden></div>
    <div id="stats-data" class="stats-data" hidden>
     <article class="stats-card stats-overview" aria-labelledby="stats-label">
      <div class="stats-overview-window">
       <div class="stats-overview-ink">
        <h2 id="stats-label"></h2>
        <strong id="stats-total"></strong>
        <div id="stats-pair" class="stats-pair" hidden></div>
        <div class="stats-charts">
         <div class="stats-composition">
          <button type="button" id="stats-category-filter" aria-haspopup="dialog" hidden>
           <span id="stats-category-heading"></span>
           <svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-down"/></svg>
          </button>
          <div class="stats-ring" id="stats-ring"><span id="stats-ring-caption"></span></div>
         </div>
         <div id="stats-trend" class="stats-trend"></div>
        </div>
       </div>
      </div>
     </article>
     <section class="stats-card stats-ranking" aria-labelledby="stats-rank-heading">
      <h2 id="stats-rank-heading"></h2>
      <ol id="ranking" class="stats-rank-list"></ol>
      <p id="stats-rank-empty" class="stats-empty" hidden>暂无记录</p>
     </section>
    </div>
   </section>`,
  "monthly-review": assets => `
   <section aria-labelledby="monthly-review-title" class="screen app screen-monthly-review" id="monthly-review">
    <header class="monthly-review-header">
     <button type="button" id="monthly-review-back" aria-label="返回"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
     <h1 id="monthly-review-title" tabindex="-1">月度财务复盘</h1>
    </header>
    <div class="monthly-review-subbar">
     <div id="review-period-mode" class="review-period-mode" role="group" aria-label="切换统计维度">
      <button type="button" data-review-mode="month" aria-pressed="true">月报</button>
      <button type="button" data-review-mode="year" aria-pressed="false">年报</button>
     </div>
     <div class="monthly-review-stepper" role="group" aria-label="切换复盘月份">
      <button type="button" id="monthly-review-prev" aria-label="上一个月"><i class="fa-solid fa-chevron-left" aria-hidden="true"></i></button>
      <span id="monthly-review-month"></span>
      <button type="button" id="monthly-review-next" aria-label="下一个月"><i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button>
     </div>
    </div>
    <div id="monthly-review-body" class="monthly-review-body"></div>
   </section>`
};

function renderThemeTwoHome(summary, plans, monthLabel) {
  const today = localTime(Date.now()).slice(0, 10);
  const current = today.startsWith(plans.month);
  const spent = plans.budgetSpent ?? summary.totals.expense;
  const budget = plans.budget;
  const configured = budget !== null;
  const balance = budget - spent;
  const [year, monthNumber] = plans.month.split('-').map(Number);
  const daysInMonth = new Date(year, monthNumber, 0).getDate();
  const day = Number(today.slice(-2));
  const remainingDays = daysInMonth - day + 1;
  const label = monthLabel + (configured ? (balance < 0 ? '预算超支' : '剩余预算') : '预算');
  const [whole, decimal] = money(Math.abs(balance)).split('.');

  $('theme-two-budget').hidden = false;
  $('theme-two-budget-label').textContent = label;
  $('budget-limit').querySelector('span').textContent = configured ? '总预算 ' + planCurrency(budget) : '设置月预算';
  $('budget-available').textContent = configured ? '¥' + whole : '未设预算';
  $('budget-available').classList.toggle('is-unset', !configured);
  $('theme-two-budget-decimal').textContent = configured ? '.' + decimal : '';
  $('budget-balance').setAttribute('aria-label', (configured ? label + ' ' + fullPlanMoney(Math.abs(balance)) + '，' : '') + '查看' + monthLabel + '支出明细');
  $('theme-two-spent-label').textContent = current ? '本月已支' : monthLabel + '已支';
  $('theme-two-spent').textContent = fullPlanMoney(spent);
  $('theme-two-days').hidden = !current;
  $('theme-two-days').lastElementChild.textContent = remainingDays + ' 天';
  $('theme-two-daily').hidden = !current || !configured;
  if (current && configured) {
    $('theme-two-daily').lastElementChild.textContent = fullPlanMoney(Math.floor(Math.max(0, balance) / remainingDays));
  }

  const meter = $('theme-two-budget-meter');
  meter.hidden = !configured;
  if (configured) {
    const ratio = spent / budget * 100;
    const percent = Math.round(ratio) + '%';
    const progress = $('budget-usage');
    progress.max = budget;
    progress.value = Math.min(spent, budget);
    progress.setAttribute('aria-valuetext', '已用 ' + percent);
    meter.style.setProperty('--home-used', Math.min(100, ratio) + '%');
    meter.toggleAttribute('data-short-fill', ratio < 16);
    $('budget-percent').textContent = percent;
    $('theme-two-budget-day').hidden = !current;
    if (current) {
      const elapsed = day / daysInMonth * 100;
      meter.style.setProperty('--home-today', elapsed + '%');
      $('theme-two-budget-day-label').textContent = '今日进度 ' + Math.round(elapsed) + '%';
    }
  }

  const goal = plans.goals[0];
  $('budget-goal').hidden = !goal;
  $('wish-new').hidden = !!goal;
  if (goal) {
    const percent = goal.saved / goal.target * 100;
    setPlanRows($('theme-two-wish-icon'), wishCardIcon(goal.icon));
    $('wish-title').textContent = goal.name;
    $('wish-saved').textContent = planCurrency(goal.saved);
    $('wish-target').textContent = '/ ' + planCurrency(goal.target);
    $('wish-percent').textContent = '已存 ' + Math.round(percent) + '%';
    $('wish-progress').value = Math.min(100, percent);
    $('wish-progress').setAttribute('aria-valuetext', '已存 ' + planCurrency(goal.saved) + '，目标 ' + planCurrency(goal.target));
    $('wish-deposit').onclick = () => depositToGoal(goal);
  }

  const pending = plans.payments.filter(row => !row.paid);
  const payment = pending[0];
  const paymentButton = $('budget-next-payment');
  paymentButton.hidden = $('theme-two-payment').hidden = !payment;
  $('theme-two-payment-empty').hidden = !!payment;
  if (payment) {
    setPlanRows($('theme-two-payment-icon'), paymentIcon(payment.kind));
    $('theme-two-payment-name').textContent = payment.name;
    $('theme-two-payment-status').textContent = paymentDueLabel(payment.due, today);
    $('theme-two-payment-status').toggleAttribute('data-overdue', payment.due < today);
    $('theme-two-payment-amount').textContent = fullPlanMoney(payment.amount);
    const due = $('theme-two-payment-date');
    due.dateTime = payment.due;
    due.textContent = shortPlanDate(payment.due);
    $('theme-two-payment-count').textContent = '共' + pending.length + '笔待缴';
    paymentButton.setAttribute('aria-label', '查看' + payment.name + '缴费详情');
    paymentButton.onclick = () => paymentDetail(payment);
  }
  renderThemeTwoRecentBills();
}

let themeTwoRecentScope = '';

function renderThemeTwoRecentBills(retry = false) {
  const summary = ledgerView?.summary;
  if (page !== 'home' || $('budget-details').hidden || summary?.plans.month !== month) return;
  const scope = JSON.stringify([summary.plans.book, month, dataRevision, ThemeTwoCategoryIcons.revision()]);
  if (!retry && scope === themeTwoRecentScope) return;
  themeTwoRecentScope = scope;
  const list = $('theme-two-recent-list'), empty = $('theme-two-recent-empty'), error = $('theme-two-recent-error');
  try {
    const rows = [];
    const count = Math.min(2, summary.totals.incomeCount + summary.totals.expenseCount);
    // The ledger's visible page is filtered by direction and search; the home preview is not.
    let offset = 0, hasMore = count > 0;
    while (hasMore && rows.length < count) {
      const batch = JSON.parse(native.categoryRecords(month, '', '', offset));
      if (!batch.ok) throw Error(batch.error);
      rows.push(...batch.records.filter(row => row.state === 'POSTED'));
      offset += batch.records.length;
      hasMore = batch.hasMore;
    }
    setPlanRows(list, rows.slice(0, count).map(themeTwoRecentRow).join(''));
    list.hidden = !rows.length;
    empty.hidden = !!rows.length;
    error.hidden = true;
  } catch (failure) {
    list.hidden = empty.hidden = true;
    error.firstElementChild.textContent = failure.message;
    error.hidden = false;
  }
}

function themeTwoRecentRow(row) {
  const date = localTime(row.occurredAt);
  const income = row.direction === 'INCOME';
  const source = row.source === 'OCR' ? '识别记账' : sourceNames[row.source];
  const name = row.merchant || row.category;
  const tone = income ? 'income' : /咖啡|茶饮|奶茶/.test(name) ? 'coffee' : 'expense';
  return `<li><button class="home-bill" type="button" data-home-bill="${row.id}" data-tone="${tone}">
    ${ledgerIcon(row)}<span class="home-bill-copy"><strong>${escapeText(name)}</strong><small><time datetime="${date}">${shortPlanDate(date)} ${date.slice(11)}</time> · ${source}</small></span>
    <strong class="home-bill-amount">${income ? '+' : '−'}${fullPlanMoney(row.amountCents)}</strong>
  </button></li>`;
}

function openThemeTwoRecentBill(event) {
  const button = event.target.closest('[data-home-bill]');
  if (button) openRecord(Number(button.dataset.homeBill), {trigger: button});
}

function openThemeTwoLedger() {
  go('ledger');
  document.querySelector('#ledger .ledger-scroll').scrollTop = 0;
}
