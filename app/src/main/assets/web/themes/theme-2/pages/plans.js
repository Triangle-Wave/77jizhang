'use strict';

const ThemeTwoPlanPages = {
  "plans": assets => `
   <section aria-label="计划" class="screen app" id="plans" inert data-nav-tab="plans">
    <header class="v21-header">
     <h1>计划</h1>
     <span class="plan-saved-total" id="plan-wish-summary"></span>
    </header>
    <div id="plans-error" role="alert" hidden><span></span><button type="button" onclick="retryPlans()">重试</button></div>
    <div id="plan-details" hidden>
     <section class="plan-section" id="plan-wishes" aria-labelledby="plan-wishes-title">
      <div class="budget-heading"><h2 id="plan-wishes-title">心愿储蓄</h2>
       <div class="plan-heading-actions">
        <button type="button" id="plan-wishes-hub" onclick="window.ThemeTwoWishSavings?.open({returnPage:'plans'})">心愿主页 ›</button>
        <button type="button" id="plan-archive-link" onclick="openWishArchive()"></button>
        <button type="button" onclick="editGoal()">＋ 许愿</button>
       </div>
      </div>
      <div id="plan-goals"></div>
      <button class="plan-goals-toggle" id="plan-goals-toggle" type="button" aria-controls="plan-goals" aria-expanded="false" hidden></button>
     </section>
     <section class="plan-section" aria-labelledby="plan-payments-title">
      <div class="budget-heading"><h2 id="plan-payments-title">缴费计划</h2>
       <div class="plan-heading-actions">
        <button type="button" id="plan-month" class="month plan-pill" aria-label="选择缴费月份" aria-haspopup="dialog" onclick="chooseMonth()">
         <svg class="budget-icon plan-month-calendar" aria-hidden="true"><use href="${assets}budget-icons.svg#plan"/></svg>
         <span></span><svg class="budget-icon plan-month-chevron" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-down"/></svg>
        </button>
        <button class="plan-pill plan-add-payment" type="button" aria-label="添加缴费计划" onclick="editPayment()"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#plus"/></svg>添加计划</button>
       </div>
      </div>
      <div class="plan-subscription-summary card" id="plan-subscription-summary" hidden></div>
      <div class="wish-error" id="plan-payment-error" role="alert" hidden><span></span><button type="button" onclick="renderPlanList(planOverview())">重试</button></div>
      <article class="card plan-unpaid-empty" id="plan-unpaid-empty" hidden>
       <img class="plan-calendar" src="${assets}plan-calendar.webp" alt="" decoding="async"/>
       <h3>暂无本月账期</h3>
       <p>添加房租、水电、话费或连续订阅，到期准时提醒</p>
       <div class="plan-quick">
        <p>快捷添加：</p>
        <div class="plan-presets">
         <button class="plan-pill" type="button" onclick="editPayment(null, 'rent')">房租<span aria-hidden="true">🏠</span></button>
         <button class="plan-pill" type="button" onclick="editPayment(null, 'utilities')">水电气<span aria-hidden="true">⚡</span></button>
         <button class="plan-pill" type="button" onclick="editPayment(null, 'phone')">话费<span aria-hidden="true">📱</span></button>
         <button class="plan-pill" type="button" onclick="editPayment(null, 'internet')">宽带<span aria-hidden="true">🌐</span></button>
         <button class="plan-pill" type="button" onclick="editPayment(null, 'subscription')">订阅<span aria-hidden="true">📺</span></button>
        </div>
       </div>
       <button type="button" class="pp-empty-hub-link" onclick="window.ThemeTwoPaymentPlans?.open({month:paymentMonth(),returnPage:'plans'})">打开缴费与订阅管家 ›</button>
      </article>
      <div class="card" id="plan-payments" hidden></div>
     </section>
    </div>
   </section>`,
  "goal-editor": assets => `
   <section class="screen app" id="goal-editor" aria-labelledby="goal-editor-title" data-studio-view="studio" data-wish-aura="peach">
    <form id="goal-editor-form" novalidate>
     <header class="wish-editor-header">
      <button type="button" class="wish-back" aria-label="返回" onclick="window.ThemeTwoWishEditor ? window.ThemeTwoWishEditor.handleBack() : closeGoalEditor()">
       <svg class="budget-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m5.3 2.5 5.3 5.5-5.3 5.5" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <h1 id="goal-editor-title" tabindex="-1">新建心愿</h1>
      <button type="button" id="goal-head-action" class="wish-head-pill">✦ 灵感库</button>
     </header>

     <div id="goal-studio-main" class="wish-studio-main">
      <section class="wish-editor-stage">
       <div class="wish-postcard" id="goal-live-preview">
        <div class="wish-postcard-cover" id="goal-postcard-cover" data-tone="butter">
         <svg class="wish-cover-scene" viewBox="0 0 353 110" preserveAspectRatio="none" aria-hidden="true">
          <circle cx="290" cy="27" r="23" fill="#ffffff" opacity=".62"/>
          <path d="M0 85 Q82 61 168 81 T353 73 L353 110 L0 110 Z" fill="#ffffff" opacity=".42"/>
          <path d="M0 94 Q118 73 230 91 T353 83 L353 110 L0 110 Z" fill="#ffffff" opacity=".58"/>
          <path d="M116 32 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2 z" fill="#ffffff" opacity=".88"/>
          <path d="M240 41 l1.5 4 4 1.5 -4 1.5 -1.5 4 -1.5 -4 -4 -1.5 4 -1.5 z" fill="#ffffff" opacity=".82"/>
         </svg>
         <img id="goal-cover-photo" class="wish-cover-photo" alt="" decoding="async" hidden/>
         <div class="wish-cover-top">
          <span class="wish-cover-badge" id="goal-cover-badge" data-tone="butter">日常账本</span>
          <button type="button" class="wish-cover-btn" id="goal-open-dressup">换封面 ›</button>
         </div>
         <div class="wish-live-orb is-jar" id="goal-preview-orb">
          <img id="goal-preview-img" src="${assets}wish-jar-clay.webp" alt="" decoding="async"/>
         </div>
         <span class="wish-cover-eta" id="goal-cover-eta" hidden></span>
        </div>
        <div class="wish-postcard-body">
         <div class="wish-pc-head">
          <strong class="wish-pc-title is-placeholder" id="goal-preview-name">未命名心愿</strong>
          <span class="wish-pc-target is-muted" id="goal-preview-target">¥0</span>
         </div>
         <div class="wish-pc-rail-row">
          <div class="wish-pc-rail" aria-hidden="true">
           <span class="wish-pc-rail-fill" id="goal-preview-fill" style="width:0%"></span>
           <i class="wish-pc-dot" style="left:25%"></i>
           <i class="wish-pc-dot" style="left:50%"></i>
           <i class="wish-pc-dot" style="left:75%"></i>
          </div>
          <span class="wish-pc-meta" id="goal-preview-meta">0%</span>
         </div>
        </div>
       </div>

       <div class="wish-strip-bar">
        <button type="button" id="goal-custom-slot" class="wish-custom-slot" hidden>
         <span class="wish-custom-orb"><img id="goal-custom-slot-img" alt="" decoding="async"/></span>
         <em id="goal-custom-slot-label">封面</em>
        </button>
        ${LedgerThemes.picker("wish-icon", {assets})}
        <button type="button" id="goal-more-dressup" class="wish-more-slot" aria-haspopup="dialog">
         <span class="wish-more-orb">+10</span>
         <em>更多</em>
        </button>
       </div>
      </section>

      <section class="wish-editor-sheet">
       <div class="wish-inspire-block" id="goal-quick-presets" aria-label="推荐心愿">
        <div class="wish-inspire-head">
         <span>推荐心愿</span>
         <button type="button" id="goal-open-gallery-inline" class="wish-inspire-more">更多 ›</button>
        </div>
        <div class="wish-inspire-grid">
         <button type="button" class="wish-ins-chip" data-goal-preset-id="kyoto">
          <img src="${assets}category-icons/travel-route.png" alt="" decoding="async"/>
          <span class="wish-ins-txt"><strong>京都旅行</strong><small>¥6,000</small></span>
         </button>
         <button type="button" class="wish-ins-chip" data-goal-preset-id="camera">
          <img src="${assets}category-icons/photography.png" alt="" decoding="async"/>
          <span class="wish-ins-txt"><strong>镜头升级</strong><small>¥3,200</small></span>
         </button>
         <button type="button" class="wish-ins-chip" data-goal-preset-id="gift">
          <img src="${assets}category-icons/gift.png" alt="" decoding="async"/>
          <span class="wish-ins-txt"><strong>纪念礼物</strong><small>¥800</small></span>
         </button>
         <button type="button" class="wish-ins-chip" data-goal-preset-id="emergency">
          <img src="${assets}category-icons/savings.png" alt="" decoding="async"/>
          <span class="wish-ins-txt"><strong>安心金罐</strong><small>¥10,000</small></span>
         </button>
        </div>
       </div>

       <div class="wish-fields">
        <label class="wish-field">
         <span>心愿名称</span>
         <input id="goal-name" name="name" type="text" placeholder="请输入" maxlength="40" enterkeyhint="done" autocomplete="off" required/>
        </label>
        <div class="wish-amount-block">
         <label class="wish-field wish-target">
          <span>目标金额</span>
          <span class="wish-target-figure" id="goal-target-figure"><span class="wish-sym" aria-hidden="true">¥</span><span class="wish-figure-value">
           <span id="goal-amount-mirror" aria-hidden="true">0</span><input id="goal-amount" name="amount" type="text" size="1" inputmode="decimal" placeholder="0" maxlength="16" enterkeyhint="done" required/>
          </span></span>
         </label>
         <div class="wish-quick-amounts" id="goal-quick-amounts" role="group" aria-label="快捷目标金额">
          <button type="button" data-quick-target="1000">¥1,000</button>
          <button type="button" data-quick-target="3000">¥3,000</button>
          <button type="button" data-quick-target="6000">¥6,000</button>
          <button type="button" data-quick-target="10000">¥10,000</button>
         </div>
        </div>
       </div>

       <div class="wish-fields wish-plan-settings">
        <div class="wish-mode-block">
         <div class="wish-field wish-mode-row">
          <span>攒钱模式</span>
          ${LedgerThemes.picker("wish-savings-mode")}
         </div>
         <button class="wish-field wish-disclosure" type="button" id="goal-installment" aria-controls="goal-installment-fields" aria-expanded="false" hidden>
          <span>定额计划</span><span class="wish-field-value"><span id="goal-installment-summary">未设置</span></span>
         </button>
         <div id="goal-installment-fields" class="wish-rhythm-well" hidden>
          <div class="wish-rw-grid">
           ${LedgerThemes.picker("wish-installment-day")}
           <label class="wish-rw-field wish-rw-amt-field">
            <span class="wish-rw-kicker">每期存入</span>
            <span class="wish-rw-amt-wrap"><i aria-hidden="true">¥</i><input id="goal-installment-amount" name="installmentAmount" type="text" inputmode="decimal" placeholder="1,000" maxlength="16" enterkeyhint="done"/></span>
           </label>
          </div>
          <div class="wish-rw-timeline" id="goal-rhythm-timeline" hidden>
           <div class="wish-tl-bar" aria-hidden="true">
            <span class="wish-tl-fill"></span>
            <i class="wish-tl-node" style="left:2%"></i>
            <i class="wish-tl-node" style="left:50%"></i>
            <i class="wish-tl-node" style="left:98%"></i>
           </div>
           <div class="wish-tl-labels">
            <span>今日</span>
            <span id="goal-tl-mid"></span>
            <b id="goal-tl-end"></b>
           </div>
          </div>
         </div>

         <div id="goal-free-kickoff" class="wish-rhythm-well wish-kickoff-well" hidden>
          <div class="wish-kickoff-head">
           <span>首笔存入</span>
          </div>
          <div class="wish-kickoff-pills" role="group" aria-label="首笔存入">
           <button type="button" data-kickoff-cents="0" aria-pressed="true">暂不存</button>
           <button type="button" data-kickoff-cents="5200" aria-pressed="false">¥52</button>
           <button type="button" data-kickoff-cents="20000" aria-pressed="false">¥200</button>
           <button type="button" data-kickoff-cents="custom" aria-pressed="false">自定义</button>
          </div>
          <label class="wish-kickoff-custom" id="goal-kickoff-custom-wrap" hidden>
           <span>首笔金额</span>
           <span class="wish-rw-amt-wrap"><i aria-hidden="true">¥</i><input id="goal-kickoff-custom" type="text" inputmode="decimal" placeholder="0" maxlength="12" enterkeyhint="done"/></span>
          </label>
         </div>
        </div>

        <label class="wish-field wish-account" id="goal-earmark-row">
         <span>专款存放</span>
         <span class="wish-field-value"><span id="goal-earmark-summary" aria-hidden="true">不关联</span><svg class="budget-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m5.3 2.5 5.3 5.5-5.3 5.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
         <select id="goal-earmark-account" aria-label="专款存放账户"><option value="0">不关联账户</option></select>
        </label>

        ${LedgerThemes.picker("wish-target-date", {assets})}

        <div class="wish-field">
         <span id="goal-remind-label">到期提醒</span>
         <button class="wish-switch" type="button" id="goal-remind" role="switch" aria-labelledby="goal-remind-label" aria-checked="false"></button>
        </div>
       </div>

       <p id="goal-forecast" class="wish-forecast" hidden></p>
       <p id="goal-editor-error" class="wish-error" role="alert" hidden></p>

       <footer class="wish-commit-dock">
        <div class="wish-dock-copy">
         <strong id="goal-dock-title" class="is-muted">待填写目标</strong>
        </div>
        <button type="submit" id="goal-submit-btn" class="wish-cta-capsule">种下心愿</button>
       </footer>
      </section>
     </div>

     <div id="goal-gallery-view" class="wish-gallery-view" hidden>
      <section class="wish-gal-sheet">
       <div class="wish-gal-tabs" id="goal-gallery-tabs" role="tablist" aria-label="灵感分类">
        <button type="button" role="tab" data-gal-cat="all" aria-selected="true">全部</button>
        <button type="button" role="tab" data-gal-cat="travel" aria-selected="false">旅行</button>
        <button type="button" role="tab" data-gal-cat="tech" aria-selected="false">数码</button>
        <button type="button" role="tab" data-gal-cat="life" aria-selected="false">生活</button>
        <button type="button" role="tab" data-gal-cat="safe" aria-selected="false">储备</button>
       </div>
       <div class="wish-gal-grid" id="goal-gallery-grid"></div>
      </section>
     </div>
    </form>
   </section>`,
  "payment-editor": assets => `
   <section class="screen app" id="payment-editor" aria-labelledby="payment-editor-title">
    <form id="payment-editor-form" aria-labelledby="payment-editor-title" novalidate>
     <header class="wish-editor-header">
      <button type="button" class="wish-back" id="payment-editor-back" aria-label="返回"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
      <h1 id="payment-editor-title" tabindex="-1">新建缴费计划</h1>
      <button type="submit" class="wish-top-save">保存</button>
     </header>
     <div class="card wish-fields payment-kinds-card">
      <div class="wish-field payment-direction-row">
       <span>收支方向</span>
       <fieldset class="wish-mode payment-direction-mode">
        <legend class="sr-only">计划收支方向</legend>
        <label><input class="sr-only" type="radio" name="planDirection" value="EXPENSE" checked/><span>固定支出</span></label>
        <label><input class="sr-only" type="radio" name="planDirection" value="INCOME"/><span>固定收入</span></label>
       </fieldset>
      </div>
      ${LedgerThemes.picker("payment-category", {assets})}
     </div>
     <div class="card wish-fields payment-identity">
      <label class="wish-field"><span>计划名称</span><input id="payment-name" name="name" placeholder="请输入名称" maxlength="40" autocomplete="off" required/></label>
      <label class="wish-field wish-target"><span id="payment-amount-field-label">应缴金额</span><span class="wish-target-figure"><span aria-hidden="true">¥</span><span class="wish-figure-value">
       <span id="payment-amount-mirror" aria-hidden="true">0.00</span><input id="payment-amount" name="amount" inputmode="decimal" placeholder="0.00" maxlength="16" enterkeyhint="done" required/>
      </span></span></label>
     </div>
     <div class="card wish-fields payment-timing">
      ${LedgerThemes.picker("payment-cycle", {assets})}
      <label class="wish-field wish-date" id="payment-once-row"><span id="payment-once-label">缴费日期</span>
       <span class="wish-field-value"><span id="payment-date-label" aria-hidden="true"></span><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></span>
       ${LedgerThemes.picker("payment-date")}
      </label>
      <button class="wish-field wish-disclosure" type="button" id="payment-monthly-row" aria-controls="payment-monthly-fields" aria-expanded="false" hidden>
       <span id="payment-monthly-row-label">缴费日期</span><span class="wish-field-value"><span id="payment-day-label"></span><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></span>
      </button>
      ${LedgerThemes.picker("payment-monthly")}
      <button class="wish-field wish-disclosure" type="button" id="payment-reminder" aria-controls="payment-reminder-fields" aria-expanded="false">
       <span>提前提醒</span><span class="wish-field-value"><span id="payment-reminder-label">不提醒</span><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></span>
      </button>
      ${LedgerThemes.picker("payment-reminder")}
      ${LedgerThemes.picker("payment-holiday-shift", {assets})}
     </div>
     <div class="card wish-fields payment-linking">
      ${LedgerThemes.picker("payment-auto-mode", {assets})}
      <input class="sr-only" type="checkbox" id="payment-auto" name="autoRecord" hidden/>
      ${LedgerThemes.picker("payment-account-field", {assets})}
      <p class="payment-auto-hint" id="payment-auto-hint">自动入账仅生成收支账单并记录备注，不会静默增减资产账户余额</p>
     </div>
     <p id="payment-editor-error" class="wish-error" role="alert" hidden></p>
     <footer class="wish-editor-footer payment-editor-footer">
      <button type="button" id="payment-editor-delete" class="payment-delete-btn" hidden>删除计划</button>
      <button type="submit" class="wish-primary">保存计划</button>
     </footer>
    </form>
   </section>`,
  "goal-detail": assets => `
   <section class="screen app" id="goal-detail" aria-labelledby="goal-detail-title">
    <header class="wish-editor-header">
     <button type="button" class="wish-back" id="goal-detail-back" aria-label="返回"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
     <h1 id="goal-detail-title" tabindex="-1">心愿详情</h1>
     <button type="button" class="wish-more" id="goal-detail-more" aria-label="更多" aria-haspopup="dialog"><span aria-hidden="true">•••</span></button>
    </header>
    <article class="card wish-fields wish-detail-overview">
     <div class="wish-detail-heading"><div id="goal-detail-icon"></div><div><h2 id="goal-detail-name"></h2><p id="goal-detail-mode"></p></div></div>
     <div class="wish-detail-amount"><strong id="goal-detail-saved"></strong><span id="goal-detail-target"></span></div>
     <progress id="goal-detail-progress" max="100" aria-label="储蓄进度"></progress>
     <dl class="wish-detail-metrics">
      <div><dt>已存</dt><dd id="goal-detail-percent"></dd></div>
      <div><dt>还差</dt><dd id="goal-detail-gap"></dd></div>
      <div><dt>预计</dt><dd id="goal-detail-estimate"></dd></div>
     </dl>
     <div class="wish-detail-actions">
      <button class="wish-secondary" type="button" id="goal-detail-withdraw" aria-haspopup="dialog">转出取钱</button>
      <button class="wish-primary" type="button" id="goal-detail-deposit" aria-haspopup="dialog">存入一笔</button>
     </div>
    </article>
    <section class="card wish-fields wish-detail-history" aria-labelledby="goal-history-title">
     <h2 id="goal-history-title">存取明细 <small>左滑可修改或删除</small></h2>
     <div id="goal-history"></div>
     <button type="button" id="goal-history-more" class="load-more-records" hidden>加载更多</button>
    </section>
   </section>`,
  "wish-archive": assets => `
   <section class="screen app" id="wish-archive" aria-labelledby="wish-archive-title">
    <header class="wish-editor-header">
     <button type="button" class="wish-back" id="wish-archive-back" onclick="closeWishArchive()" aria-label="返回"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
     <h1 id="wish-archive-title" tabindex="-1">历史心愿</h1>
    </header>
    <section class="card wish-archive-summary" aria-label="历史心愿统计" hidden>
     <h2>累计圆梦总额（元）</h2>
     <strong id="wish-archive-amount"></strong>
     <dl><div><dt>已达成</dt><dd id="wish-archive-fulfilled"></dd></div><div><dt>已终止</dt><dd id="wish-archive-terminated"></dd></div><div><dt>平均历时</dt><dd id="wish-archive-days"></dd></div></dl>
    </section>
    ${LedgerThemes.picker("wish-history-filter")}
    <div id="wish-archive-list"></div>
    <p id="wish-archive-empty" class="empty-state" hidden>暂无记录</p>
    <p class="wish-error" id="wish-archive-error" role="alert" hidden></p>
    <button class="load-more-records" id="wish-archive-more" type="button" hidden>加载更多</button>
   </section>`
};

window.ThemeTwoPlansToolbox = Object.freeze({
  sync() {},
  render() {},
  openCustomizerSheet() {},
});
