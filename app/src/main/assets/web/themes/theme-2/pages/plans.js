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
        <button type="button" id="plan-archive-link" onclick="openWishArchive()"></button>
        <button type="button" onclick="editGoal()">＋ 添加心愿</button>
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
       <h3>暂无未缴计划</h3>
       <p>添加一个计划，提醒自己按时缴费吧</p>
       <div class="plan-quick">
        <p>快捷添加：</p>
        <div class="plan-presets">
         <button class="plan-pill" type="button" onclick="editPayment(null, 'rent')">小房租<span aria-hidden="true">🏠</span></button>
         <button class="plan-pill" type="button" onclick="editPayment(null, 'utilities')">水电气<span aria-hidden="true">⚡</span></button>
         <button class="plan-pill" type="button" onclick="editPayment(null, 'phone')">话费<span aria-hidden="true">📱</span></button>
         <button class="plan-pill" type="button" onclick="editPayment(null, 'internet')">宽带<span aria-hidden="true">🌐</span></button>
        </div>
       </div>
      </article>
      <div class="card" id="plan-payments" hidden></div>
     </section>
    </div>
   </section>`,
  "goal-editor": assets => `
   <section class="screen app" id="goal-editor" aria-labelledby="goal-editor-title">
    <form id="goal-editor-form" novalidate>
     <header class="wish-editor-header">
      <button type="button" class="wish-back" aria-label="返回" onclick="closeGoalEditor()">
       <svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg>
      </button>
      <h1 id="goal-editor-title" tabindex="-1">新建心愿</h1>
      <button type="submit" class="wish-top-save">保存</button>
     </header>
     <div class="card wish-fields">
      ${LedgerThemes.picker("wish-icon", {assets})}
      <label class="wish-field"><span>心愿名称</span><input id="goal-name" name="name" type="text" placeholder="请输入名称" maxlength="40" enterkeyhint="done" autocomplete="off" required/></label>
      <label class="wish-field wish-target">
       <span>目标金额</span>
       <span class="wish-target-figure"><span aria-hidden="true">¥</span><span class="wish-figure-value">
        <span id="goal-amount-mirror" aria-hidden="true">0</span><input id="goal-amount" name="amount" type="text" inputmode="decimal" placeholder="0" maxlength="16" enterkeyhint="done" required/>
       </span></span>
      </label>
     </div>
     <div class="card wish-fields wish-plan-settings">
      <div class="wish-field">
       <span>攒钱模式</span>
       ${LedgerThemes.picker("wish-savings-mode")}
      </div>
      <button class="wish-field wish-disclosure" type="button" id="goal-installment" aria-controls="goal-installment-fields" aria-expanded="false" hidden>
       <span>定额计划</span><span class="wish-field-value"><span id="goal-installment-summary">未设置</span><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></span>
      </button>
      <div id="goal-installment-fields" class="wish-installment-fields" hidden>
       ${LedgerThemes.picker("wish-installment-day")}
       <label>每月金额<input id="goal-installment-amount" name="installmentAmount" type="text" inputmode="decimal" placeholder="0" maxlength="16" enterkeyhint="done"/></label>
      </div>
      ${LedgerThemes.picker("wish-target-date", {assets})}
      <div class="wish-field"><span id="goal-remind-label">到期提醒</span>
       <button class="wish-switch" type="button" id="goal-remind" role="switch" aria-labelledby="goal-remind-label" aria-checked="false"></button>
      </div>
     </div>
     <p id="goal-forecast" class="wish-forecast" hidden></p>
     <p id="goal-editor-error" class="wish-error" role="alert" hidden></p>
     <footer class="wish-editor-footer"><button type="submit" class="wish-primary">保存心愿</button></footer>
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
     </div>
     <div class="card wish-fields payment-linking">
      <label class="wish-field"><span>自动记入账单</span><span class="payment-switch">
       <input class="sr-only" type="checkbox" id="payment-auto" name="autoRecord"/><span aria-hidden="true"></span>
      </span></label>
      ${LedgerThemes.picker("payment-account-field", {assets})}
     </div>
     <p id="payment-editor-error" class="wish-error" role="alert" hidden></p>
     <footer class="wish-editor-footer"><button type="submit" class="wish-primary">保存计划</button></footer>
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
