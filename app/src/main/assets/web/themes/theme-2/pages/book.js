'use strict';

const ThemeTwoBookPages = {
  "home": ThemeTwoHome.page,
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
      <div id="month" class="month-stepper-capsule">
       <button type="button" class="ledger-month-step" data-ledger-month-step="-1" aria-label="上个月"><svg class="budget-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m10 3.5-4.5 4.5 4.5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
       <h1><button aria-label="选择账本月份" aria-haspopup="dialog" class="month" type="button"><span id="ledger-month-value"></span><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-down"/></svg></button></h1>
       <button type="button" class="ledger-month-step" data-ledger-month-step="1" aria-label="下个月"><svg class="budget-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3.5 4.5 4.5-4.5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      </div>
      <button type="button" id="ledger-stats" onclick="go('stats')"><svg class="budget-icon ledger-stats-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19V11M12 19V5M19 19v-8"/></svg><span>统计</span></button>
      <button aria-label="搜索账单" aria-expanded="false" aria-controls="ledger-search-form" class="icon-btn" id="search-toggle" type="button">
       <svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#search"/></svg>
      </button>
     </div>
     <form class="search-box" id="ledger-search-form" role="search" hidden>
      <div class="search-field">
       <svg class="budget-icon search-field-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#search"/></svg>
       <input aria-label="搜索账单" id="ledger-search" placeholder="搜账单或自然语言问账" type="search" maxlength="200" enterkeyhint="search" autocomplete="off"/>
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
      <button type="button" id="ledger-batch-trigger" class="ledger-batch-head-btn" aria-pressed="false" aria-label="批量整理账单">
       <svg class="batch-icon-idle" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="4.5" cy="6" r="1.5" fill="currentColor"/><circle cx="4.5" cy="12" r="1.5" fill="currentColor"/><circle cx="4.5" cy="18" r="1.5" fill="currentColor"/></svg>
       <svg class="batch-icon-done" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.2 8.3 6.5 11.5 12.8 4.8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
       <span id="ledger-batch-trigger-label">整理</span>
      </button>
     </div>
     <div class="ledger-paper">
      <div class="ledger-masthead-wrap">
       <button type="button" class="summary balance" id="ledger-trend" aria-controls="trend">
        <span class="ledger-total-top">
         <span class="ledger-total-head"><span class="summary-label balance-title">本月支出</span><span class="small" id="home-count"></span><span class="ledger-avg-hint" id="ledger-avg-hint"></span></span>
         <span class="ledger-total-side"><span class="ledger-trend-link"><span class="ledger-mini-bars" id="ledger-mini-bars" aria-hidden="true"><i style="height:35%"></i><i style="height:28%"></i><i class="is-hi" style="height:95%"></i><i style="height:44%"></i><i style="height:36%"></i></span><span>日趋势 ›</span></span></span>
        </span>
        <span class="summary-amount balance-number"></span>
       </button>
       <button type="button" class="ledger-batch-head-all" id="ledger-batch-head-select-all" hidden>全选本月</button>
       <div class="ledger-masthead-foot" id="ledger-masthead-foot"></div>
      </div>
      <div class="ledger-batch-strip" id="ledger-batch-strip" hidden>
       <div class="ledger-batch-idle" id="ledger-batch-idle">
        <span class="ledger-batch-book-hint" id="ledger-batch-book-hint">账单批量整理</span>
        <button type="button" class="ledger-batch-toggle" id="ledger-batch-move-toggle">批量整理</button>
       </div>
       <div class="ledger-batch-bar" id="ledger-batch-bar" role="region" aria-label="批量操作栏" hidden>
        <div class="t2-dock-head">
         <div class="t2-dock-head-left">
          <span class="ledger-batch-count" id="ledger-batch-count">已选 0 笔</span>
          <span class="t2-dock-sum" id="ledger-batch-sum">点按账单即可多选</span>
         </div>
         <button type="button" class="t2-dock-cancel" id="ledger-batch-cancel">取消整理</button>
        </div>
        <div class="t2-dock-grid" role="group" aria-label="批量整理快捷动作">
         <button type="button" class="t2-dock-tile" data-batch-dock-action="category" disabled>
          <span class="t2-dock-circle is-sky"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><circle cx="17" cy="17" r="3.5"/></svg></span>
          <span>改分类</span>
         </button>
         <button type="button" class="t2-dock-tile" data-batch-dock-action="reimburse" disabled>
          <span class="t2-dock-circle is-butter"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12a1 1 0 0 1 1 1v17l-3.5-2-3.5 2-3.5-2L5 21V4a1 1 0 0 1 1-1z"/><path d="m9 11 2 2 4-4"/></svg></span>
          <span id="t2-dock-reimburse-label">标报销</span>
         </button>
         <button type="button" class="t2-dock-tile" data-batch-dock-action="tag" disabled>
          <span class="t2-dock-circle is-peach"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/></svg></span>
          <span>加标签</span>
         </button>
         <button type="button" class="t2-dock-tile" data-batch-dock-action="book" disabled>
          <span class="t2-dock-circle is-lavender"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M10 10h4m0 0-2-2m2 2-2 2"/></svg></span>
          <span>移账本</span>
         </button>
        </div>
        <div class="ledger-batch-actions" hidden>
         <button type="button" id="ledger-batch-select-all">全选当前列表</button>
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
      <div class="expense-category-chart-stage">
       <output id="expense-category-callout" class="expense-category-callout" aria-live="off" hidden></output>
       <svg class="expense-category-chart" id="expense-category-chart" viewBox="0 0 160 88" role="img">
        <defs><linearGradient id="expense-category-shade" x2="0" y2="1"><stop offset="0%" stop-color="#79dcc3" stop-opacity=".62"/><stop offset="100%" stop-color="#edf9f4" stop-opacity=".18"/></linearGradient></defs>
        <path class="expense-category-chart-guide" d="M2 81H158"/>
        <path id="expense-category-fill" fill="url(#expense-category-shade)"/>
        <path id="expense-category-line"/>
        <line id="expense-category-scrub-line" x1="0" y1="6" x2="0" y2="81" style="display:none"/>
        <circle id="expense-category-dot-halo" r="7"/>
        <circle id="expense-category-dot" r="3.5"/>
       </svg>
      </div>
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
     <button id="trend-period" type="button" aria-label="选择日趋势月份" aria-haspopup="dialog"></button>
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
    <div class="stats-denoise-bar" id="stats-denoise-bar">
     <button type="button" class="stats-denoise-pill" id="stats-denoise-toggle" aria-pressed="false">
      <span class="stats-denoise-dot" aria-hidden="true"></span>
      <span id="stats-denoise-label">剔除大额偶发</span>
      <small id="stats-denoise-rule">≥¥1,000</small>
     </button>
     <button type="button" class="stats-denoise-gear" id="stats-denoise-gear" aria-label="设置大额偶发判定口径" title="设置大额偶发判定口径">
      <i class="fa-solid fa-sliders" aria-hidden="true"></i>
     </button>
    </div>
    <div id="stats-status" class="stats-card stats-status" hidden></div>
    <div id="stats-data" class="stats-data" hidden>
     <article class="stats-card stats-overview" aria-labelledby="stats-label">
      <div class="stats-overview-window">
       <div class="stats-overview-ink">
        <div class="stats-hero-top">
         <div class="stats-hero-copy">
          <h2 id="stats-label"></h2>
          <strong id="stats-total"></strong>
          <div id="stats-pair" class="stats-pair" hidden></div>
         </div>
         <div class="stats-composition">
          <button type="button" id="stats-category-filter" aria-haspopup="dialog" hidden>
           <span id="stats-category-heading"></span>
           <svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-down"/></svg>
          </button>
          <div class="stats-ring" id="stats-ring"><span id="stats-ring-caption"></span></div>
         </div>
        </div>
        <p id="stats-denoise-hint" class="stats-denoise-hint" role="status" hidden></p>
        <div id="stats-trend" class="stats-trend"></div>
       </div>
      </div>
     </article>
     <section class="stats-card stats-ranking" aria-labelledby="stats-rank-heading">
      <div class="stats-rank-header">
       <div class="stats-rank-title-row">
        <h2 id="stats-rank-heading"></h2>
        <div class="stats-merchant-sort-switch" id="stats-merchant-sort-switch" role="group" aria-label="商户排序维度" hidden>
         <button type="button" data-merchant-sort="amount" aria-pressed="true">按金额</button>
         <button type="button" data-merchant-sort="count" aria-pressed="false">按频次</button>
        </div>
       </div>
       <div class="stats-rank-tabs" id="stats-rank-tabs" role="tablist" aria-label="排行榜维度">
        <button type="button" role="tab" data-rank-dim="category" aria-selected="true">按分类</button>
        <button type="button" role="tab" data-rank-dim="tag" aria-selected="false">#标签</button>
        <button type="button" role="tab" data-rank-dim="merchant" aria-selected="false">商户</button>
       </div>
      </div>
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
