'use strict';

const ClassicThemePickerFields = {
  "wish-icon": ({assets}) => `<fieldset class="wish-icons">
       <legend class="sr-only">心愿图标</legend>
       <label><input class="sr-only" type="radio" name="icon" value="pig" aria-label="小猪存钱罐" checked/><span><svg aria-hidden="true"><use href="${assets}savings-icons.svg#pig"/></svg></span></label>
       <label><input class="sr-only" type="radio" name="icon" value="travel" aria-label="旅行"/><span><svg aria-hidden="true"><use href="${assets}savings-icons.svg#travel"/></svg></span></label>
       <label><input class="sr-only" type="radio" name="icon" value="camera" aria-label="相机"/><span><svg aria-hidden="true"><use href="${assets}savings-icons.svg#camera"/></svg></span></label>
       <label><input class="sr-only" type="radio" name="icon" value="gift" aria-label="礼物"/><span><svg aria-hidden="true"><use href="${assets}savings-icons.svg#gift"/></svg></span></label>
       <label><input class="sr-only" type="radio" name="icon" value="laptop" aria-label="电脑"/><span><svg aria-hidden="true"><use href="${assets}savings-icons.svg#laptop"/></svg></span></label>
      </fieldset>`,
  "wish-savings-mode": () => `<fieldset class="wish-mode">
        <legend class="sr-only">攒钱模式</legend>
        <label><input class="sr-only" type="radio" name="mode" value="FREE" checked/><span>自由存</span></label>
        <label><input class="sr-only" type="radio" name="mode" value="FIXED"/><span>定期定额</span></label>
       </fieldset>`,
  "wish-installment-day": () => `<label>每月几日<select id="goal-installment-day" name="installmentDay"></select></label>`,
  "wish-target-date": ({assets}) => `<label class="wish-field wish-date">
       <span>目标日期</span>
       <span class="wish-field-value"><span id="goal-date-summary" aria-hidden="true">未设置</span><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></span>
       <input type="date" id="goal-date" name="targetDate" min="2000-01-01" max="2100-12-31" aria-label="目标日期"/>
      </label>`,
  "payment-category": ({assets}) => `<fieldset class="payment-kinds">
       <legend class="sr-only">缴费分类</legend>
       <label data-payment-kind="rent"><input class="sr-only" type="radio" name="kind" value="rent"/><span><svg aria-hidden="true"><use href="${assets}payment-icons.svg#rent"/></svg>房租</span></label>
       <label data-payment-kind="utilities"><input class="sr-only" type="radio" name="kind" value="utilities"/><span><svg aria-hidden="true"><use href="${assets}payment-icons.svg#utilities"/></svg>水电气</span></label>
       <label data-payment-kind="phone"><input class="sr-only" type="radio" name="kind" value="phone"/><span><svg aria-hidden="true"><use href="${assets}payment-icons.svg#phone"/></svg>话费</span></label>
       <label data-payment-kind="internet"><input class="sr-only" type="radio" name="kind" value="internet"/><span><svg aria-hidden="true"><use href="${assets}payment-icons.svg#internet"/></svg>宽带</span></label>
       <label data-payment-kind="mortgage"><input class="sr-only" type="radio" name="kind" value="mortgage"/><span><svg aria-hidden="true"><use href="${assets}payment-icons.svg#mortgage"/></svg>房贷</span></label>
       <label data-payment-kind="subscription"><input class="sr-only" type="radio" name="kind" value="subscription"/><span><svg aria-hidden="true"><use href="${assets}payment-icons.svg#subscription"/></svg>订阅</span></label>
       <label data-payment-kind="membership"><input class="sr-only" type="radio" name="kind" value="membership"/><span><svg aria-hidden="true"><use href="${assets}payment-icons.svg#membership"/></svg>会员</span></label>
       <label data-payment-kind="salary"><input class="sr-only" type="radio" name="kind" value="salary"/><span><svg aria-hidden="true"><use href="${assets}payment-icons.svg#salary"/></svg>工资</span></label>
      </fieldset>`,
  "payment-cycle": ({assets}) => `<label class="wish-field wish-account"><span>重复周期</span>
       <span class="wish-field-value"><span id="payment-cycle-label" aria-hidden="true">单次</span><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></span>
       <select name="cycle" id="payment-cycle"><option value="ONCE">单次</option><option value="WEEKLY">每周</option><option value="MONTHLY">每月</option><option value="QUARTERLY">每季</option><option value="YEARLY">每年</option></select>
      </label>`,
  "payment-date": () => `<input type="date" id="payment-date" name="due" min="2000-01-01" max="2100-12-31" aria-label="计划日期"/>`,
  "payment-monthly": () => `<div class="wish-installment-fields" id="payment-monthly-fields" hidden>
       <label>首期月份<input type="month" id="payment-start-month" name="startMonth" min="2000-01" max="2100-12"/></label>
       <label>几日<select id="payment-day" name="day"></select></label>
      </div>`,
  "payment-reminder": () => `<div class="wish-installment-fields" id="payment-reminder-fields" hidden>
       <label>提醒日期<select id="payment-remind-days" name="remindDays"><option value="-1">不提醒</option><option value="0">到期当天</option></select></label>
       <label>提醒时间<input type="time" id="payment-remind-time" name="remindAt" value="09:00"/></label>
      </div>`,
  "payment-account-field": ({assets}) => `<label class="wish-field wish-account"><span id="payment-account-field-label">扣款资产</span>
       <span class="wish-field-value"><span id="payment-account-label" aria-hidden="true">不关联</span><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></span>
       <select id="payment-account" name="accountId" disabled></select>
      </label>`,
  "wish-history-filter": () => `<div id="wish-archive-filters" role="group" aria-label="筛选历史心愿" hidden>
     <button type="button" data-wish-filter="ALL" aria-pressed="true">全部</button>
     <button type="button" data-wish-filter="FULFILLED" aria-pressed="false">已达成</button>
     <button type="button" data-wish-filter="TERMINATED" aria-pressed="false">已终止</button>
    </div>`,
  "ledger-flow": () => `<nav aria-label="收支筛选" class="ledger-tabs">
       <button type="button" class="active" data-filter="expense" aria-pressed="true"><span>支出</span></button>
       <button type="button" data-filter="income" aria-pressed="false"><span>收入</span></button>
      </nav>`,
  "expense-category-filter": () => `<fieldset id="expense-category-filters">
      <legend class="sr-only">筛选支出</legend>
      <label class="expense-category-chip"><input class="sr-only" name="expense-category-group" value="all" type="radio" checked/><span>全部</span></label>
      <label class="expense-category-chip" id="expense-category-meal"><input class="sr-only" name="expense-category-group" value="meal" type="radio"/><span>餐饮</span></label>
      <label class="expense-category-chip" id="expense-category-coffee"><input class="sr-only" name="expense-category-group" value="coffee" type="radio"/><span>咖啡</span></label>
     </fieldset>`,
  "stats-flow": () => `<nav id="stats-leaf-tabs" class="ledger-tabs" aria-label="统计收支筛选">
      <button type="button" data-filter="expense" class="active" aria-pressed="true"><span>支出</span></button>
      <button type="button" data-filter="income" aria-pressed="false"><span>收入</span></button>
      <button type="button" data-filter="all" aria-pressed="false"><span>全部</span></button>
     </nav>`,
  "account-asset-kind": () => `<fieldset class="account-add-type">
       <legend class="sr-only">资产或负债</legend>
       <label><input type="radio" name="account-type" value="ASSET" checked/><span>资产</span></label>
       <label><input type="radio" name="account-type" value="LIABILITY"/><span>负债</span></label>
      </fieldset>`,
  "account-kind": () => `<fieldset class="account-kind-options" aria-label="账户类型">
        <legend>账户类型</legend><div id="account-add-kinds"></div>
       </fieldset>`,
  "account-bank": ({assets}) => `<label class="account-add-row" id="account-add-bank-row"><span id="account-add-bank-label">选择银行</span><span class="account-bank-choice"><select id="account-add-bank" name="bank"></select><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></span></label>`,
  "assets-filter": () => `<div id="assets-filters" class="assets-filters" role="group" aria-label="筛选账户">
     <button type="button" data-asset-filter="all" aria-pressed="true"><span>全部 <span id="account-count"></span></span></button>
     <button type="button" data-asset-filter="bank" aria-pressed="false"><span>银行卡</span></button>
     <button type="button" data-asset-filter="payment" aria-pressed="false"><span>支付与储值</span></button>
     <button type="button" data-asset-filter="crypto" aria-pressed="false"><span>加密资产</span></button>
     <button type="button" data-asset-filter="invest" aria-pressed="false"><span>投资理财</span></button>
     <button type="button" data-asset-filter="cash" aria-pressed="false"><span>现金</span></button>
     <button type="button" data-asset-filter="reserve" aria-pressed="false"><span>五险一金</span></button>
     <button type="button" data-asset-filter="other" aria-pressed="false"><span>其他与固产</span></button>
     <button type="button" data-asset-filter="debt" aria-pressed="false"><span>负债</span></button>
    </div>`,
  "vip-plan": () => `<div class="vip-plan-track" id="vip-plan-track" role="radiogroup" aria-label="VIP 套餐"></div>`,
  "manual-flow": () => `<div id="manual-type" class="budget-nav" role="group" aria-label="收支类型">
        <button type="button" class="nav-item" data-type="expense" aria-label="支出" aria-pressed="true"><span class="nav-face"><svg class="budget-icon" viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M7.8 6.45a7.45 7.45 0 1 0 8.9 10.65"/><circle cx="14" cy="10.25" r="7.35"/><path d="M10.7 10.25h6.6"/></g></svg><span>支出</span></span></button>
        <button type="button" class="nav-item" data-type="income" aria-label="收入" aria-pressed="false"><span class="nav-face"><svg class="budget-icon" viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M7.8 6.45a7.45 7.45 0 1 0 8.9 10.65"/><circle cx="14" cy="10.25" r="7.35"/><path d="M10.7 10.25h6.6M14 6.95v6.6"/></g></svg><span>收入</span></span></button>
       </div>`,
  "payment-confirm-account": () => `<div id="payment-confirm-account-row"><label id="payment-confirm-account-label" for="payment-confirm-account">扣款资产</label><select class="month-input" id="payment-confirm-account" name="accountId"></select></div>`,
  "wish-fulfill-category": ({options, escapeText}) => `<label class="wish-flow-field"><span>归属支出分类</span><select name="category" aria-label="归属支出分类">${options.map(c=>`<option${c==='其他'?' selected':''}>${escapeText(c)}</option>`).join('')}</select></label>`,
  "wish-fulfill-date": ({today}) => `<label class="wish-flow-field"><span>入账日期</span><input type="date" value="${today}" name="billDate" min="2000-01-01" max="2100-12-31" required /></label>`,
  "wish-end-target": ({targets, fullPlanMoney, goal, escapeText}) => `<fieldset class="wish-terminate-options"><legend class="sr-only">专款去向</legend>
   ${targets.length?`<div class="wish-end-choice"><label><input type="radio" name="mode" value="TRANSFER_TO_WISH" checked><span><b>无损结转至其他心愿 <i>推荐</i></b><small>将 ${fullPlanMoney(goal.saved)} 并入其他心愿，保留攒钱进度</small></span></label>
    <label class="wish-end-target"><span>转入目标</span><select name="target" aria-label="转入目标" required>${targets.length>1?'<option value="">选择心愿</option>':''}${targets.map(w=>`<option value="${w.id}">${escapeText(w.name)}</option>`).join('')}</select></label></div>`:''}
   <div class="wish-end-choice"><label><input type="radio" name="mode" value="RELEASE_ONLY"${targets.length?'':' checked'}><span><b>直接释放专款</b><small>解除专款标记，心愿移入「历史心愿 · 已终止」</small></span></label></div>
  </fieldset>`,
  "wish-movement-account": () => `<label class="wish-flow-field"><span>关联资产</span><select name="accountId"></select></label>`
};
