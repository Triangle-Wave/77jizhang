'use strict';

const ClassicBookPages = {
  "home": assets => `
   <section aria-label="首页" class="screen app budget-home mobile-active" id="home" data-nav-tab="home">
    <div class="budget-overview">
    <div class="budget-hero">
     <img alt="" class="budget-scene" src="${assets}budget-window.webp" width="887" height="1035" fetchpriority="high"/>
     <header class="budget-topbar"><div class="budget-title-group"><h1>77记账</h1><button type="button" id="home-book-chip" class="book-switcher-pill" aria-label="切换账本" aria-haspopup="dialog"><span class="book-chip-icon" aria-hidden="true"></span><span id="home-book-name">日常账本</span><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-down"/></svg></button></div><div class="budget-actions">
      <button type="button" id="budget-month" aria-label="选择月份"><span></span><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-down"/></svg></button>
      <button type="button" id="home-monthly-review" class="home-monthly-pill" aria-label="查看月度财务复盘">月报</button>
      <button type="button" id="budget-search" aria-label="搜索账单"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#search"/></svg></button>
     </div></header>
     <button type="button" class="budget-limit" id="budget-limit" disabled>月预算</button>
     <button type="button" class="budget-balance" id="budget-balance" disabled><span class="budget-label">本月可花</span>
      <strong class="budget-amount"><small>¥</small><span id="budget-available">—</span></strong>
      <span class="budget-percent" id="budget-percent"></span>
     </button>
    </div>
     <div aria-label="分类支出" class="budget-categories" id="budget-categories" hidden></div>
     <progress id="budget-usage" max="100" value="0" aria-label="月预算已用比例" hidden></progress>
    </div>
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
    <div id="budget-error" role="alert" hidden><span></span><button type="button" onclick="retryPlans()">重试</button></div>
    <div id="budget-details" hidden>
     <section class="home-card home-project-budget" id="home-book-project-bar" aria-label="当前项目账本累计与总预算" hidden></section>
     <section class="home-card home-reimburse" id="home-reimburse-card" aria-label="待报销垫付池" hidden></section>
     <section class="home-card home-wealth" id="home-wealth-card" aria-label="净资产速览"></section>
     <section class="budget-wishes"><div class="budget-heading"><h2>心愿储蓄</h2><button type="button" onclick="showAllWishes()">全部 <svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button></div>
      <article class="budget-goal" id="budget-goal" hidden><div class="budget-goal-copy">
       <h3 id="wish-title"></h3><p class="budget-goal-amount"><strong id="wish-saved"></strong> <span id="wish-target"></span></p>
       <progress id="wish-progress" aria-label="储蓄进度" max="100"></progress>
       <div class="budget-goal-foot"><span id="wish-percent"></span><button type="button" id="wish-deposit">存一笔 <svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#up-right"/></svg></button></div>
      </div></article>
      <button type="button" class="budget-goal-empty" id="wish-new" onclick="editGoal()" hidden>添加心愿 <span aria-hidden="true">＋</span></button>
     </section>
     <section class="budget-next"><h2>接下来</h2>
      <button type="button" class="budget-row" id="budget-next-payment" hidden>
       <span class="budget-date"><small></small><b></b></span><span class="budget-row-copy"><strong></strong><small>待缴</small></span>
       <span class="budget-row-value"></span><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg>
      </button>
      <button type="button" class="budget-row" id="budget-pending" onclick="showPendingBills()">
       <span class="budget-row-icon"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#bill"/></svg></span><span class="budget-row-copy"><strong>待确认账单</strong></span>
       <span class="budget-row-value"></span><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg>
      </button>
     </section>
    </div>
   </section>`,
  "ledger": assets => `
   <section aria-label="账单" class="screen app screen-ledger" id="ledger" inert data-nav-tab="ledger" data-direction="expense">
    <div class="ledger-scroll">
    <header class="v21-header">
     <div class="ledger-title">
      <button type="button" class="detail-back" aria-label="返回首页" onclick="go('home')"><i class="fa-solid fa-chevron-left" aria-hidden="true"></i></button>
      <h1>
       账单
      </h1>
      <button type="button" id="ledger-book-chip" class="book-switcher-pill" aria-label="切换账本" aria-haspopup="dialog"><span class="book-chip-icon" aria-hidden="true"></span><span id="ledger-book-name">日常账本</span><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-down"/></svg></button>
     </div>
     <div class="header-actions">
      <span class="detail-month" id="detail-month"></span>
      <div id="month"><h1><button aria-label="选择账本月份" aria-haspopup="dialog" class="month" type="button"><span id="ledger-month-value"></span><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-down"/></svg></button></h1></div>
      <button type="button" id="ledger-stats" onclick="go('stats')">统计</button>
      <button aria-label="搜索账单" aria-expanded="false" aria-controls="ledger-search-form" class="icon-btn" id="search-toggle" type="button">
       <svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#search"/></svg>
      </button>
     </div>
     <form class="search-box" id="ledger-search-form" role="search" hidden>
      <div class="search-field">
       <i aria-hidden="true" class="fa-solid fa-magnifying-glass"></i>
       <input aria-label="搜索账单" id="ledger-search" placeholder="搜索商户、分类或备注" type="search" maxlength="200" enterkeyhint="search" autocomplete="off"/>
       <button id="search-clear" aria-label="清空搜索" type="button" hidden><i aria-hidden="true" class="fa-solid fa-xmark"></i></button>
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
       <span class="ledger-total"><span class="summary-label balance-title">本月支出</span><span class="summary-amount balance-number"></span></span>
       <span class="ledger-total-side"><span class="small" id="home-count"></span><span class="ledger-trend-link">日趋势<svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></span></span>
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
   <section aria-labelledby="trend-title" class="screen app" id="trend">
    <header class="trend-header">
     <button id="trend-back" type="button" aria-label="返回账单" onclick="closeTrendPage()"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
     <h1 id="trend-title">日趋势</h1>
     <span id="trend-period"></span>
    </header>
    <div id="trend-weeks" role="group" aria-label="按周查看日趋势"></div>
   </section>`,
  "stats": assets => `
   <section aria-label="统计" class="screen app screen-stats" id="stats" inert data-nav-tab="ledger" data-direction="expense">
    <header class="stats-header">
     <button type="button" class="stats-back" aria-label="返回账单" onclick="go('ledger')"><i class="fa-solid fa-chevron-left" aria-hidden="true"></i></button>
     <h1>统计</h1>
     <div class="stats-header-right">
      <button type="button" id="stats-monthly-review" class="stats-monthly-pill" aria-label="查看月度财务复盘">月报</button>
      <button type="button" aria-label="选择统计月份" aria-haspopup="dialog" class="stats-month-button" onclick="chooseStatsMonth()">
       <span id="stats-month"></span>
       <svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-down"/></svg>
      </button>
     </div>
    </header>
    <div class="ledger-folder-edge">
     <div class="ledger-leaves" aria-hidden="true">
      <svg data-leaf="all" class="ledger-leaf" viewBox="0 0 360 53" preserveAspectRatio="none" focusable="false">
       <path d="M.5 75V52Q.5 37 17 37H162C183 37 178 1 200 1H248C269 1 263 37 287 37C316 37 329 37 343 37Q359.5 37 359.5 53V75" data-lift="M.5 75V52Q.5 37 17 37H161C183 37 177 -2 200 -2H246C269 -2 265 29 287 31C316 30 329 37 343 37Q359.5 37 359.5 53V75"/>
      </svg>
     </div>
     ${LedgerThemes.picker("stats-flow")}
    </div>
    <div class="stats-paper ledger-paper" id="stats-paper">
     <div class="stats-summary" id="stats-summary">
      <span id="stats-label">本月支出</span><strong id="stats-total"></strong>
     </div>
     <table class="stats-breakdown" aria-label="按分类查看单笔金额">
      <colgroup><col class="stats-index-column"/><col/></colgroup>
      <thead><tr><th scope="col">
       <button type="button" id="stats-category-filter" aria-haspopup="dialog" aria-label="分类方向，当前支出">
        <span id="stats-category-heading">分类</span>
        <svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-down"/></svg>
       </button>
      </th><th scope="col">单笔金额</th></tr></thead>
      <tbody id="ranking"></tbody>
     </table>
    </div><!-- /stats-paper -->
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
