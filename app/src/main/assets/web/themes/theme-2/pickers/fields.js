'use strict';

const ThemeTwoThemePickerFields = {
  "wish-icon": ({assets}) => `<fieldset class="wish-icons">
       <legend class="sr-only">心愿图标</legend>
       <label><input class="sr-only" type="radio" name="icon" value="pig" aria-label="小猪存钱罐" checked/><span><img src="${assets}category-icons/savings.png" alt="" decoding="async"/></span><em>存钱罐</em></label>
       <label><input class="sr-only" type="radio" name="icon" value="travel" aria-label="旅行" /><span><img src="${assets}category-icons/travel-route.png" alt="" decoding="async"/></span><em>旅行</em></label>
       <label><input class="sr-only" type="radio" name="icon" value="camera" aria-label="相机" /><span><img src="${assets}category-icons/photography.png" alt="" decoding="async"/></span><em>影像</em></label>
       <label><input class="sr-only" type="radio" name="icon" value="gift" aria-label="礼物" /><span><img src="${assets}category-icons/gift.png" alt="" decoding="async"/></span><em>礼物</em></label>
       <label><input class="sr-only" type="radio" name="icon" value="laptop" aria-label="电脑" /><span><img src="${assets}category-icons/office.png" alt="" decoding="async"/></span><em>数码</em></label>
      </fieldset>`,
  "wish-savings-mode": () => `<fieldset class="wish-mode">
        <legend class="sr-only">攒钱模式</legend>
        <label><input class="sr-only" type="radio" name="mode" value="FREE" checked/><span>自由随心</span></label>
        <label><input class="sr-only" type="radio" name="mode" value="FIXED"/><span>定期定额</span></label>
       </fieldset>`,
  "wish-installment-day": () => `<label class="wish-rw-field"><span class="wish-rw-kicker">定存日期</span><select id="goal-installment-day" name="installmentDay"></select></label>`,
  "wish-target-date": () => `<label class="wish-field wish-date" id="goal-date-row">
       <span id="goal-date-label">期望达成日</span>
       <span class="wish-field-value"><span id="goal-date-summary" aria-hidden="true">未设置</span><svg class="budget-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m5.3 2.5 5.3 5.5-5.3 5.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
       <input type="date" id="goal-date" name="targetDate" min="2000-01-01" max="2100-12-31" aria-label="期望达成日"/>
      </label>`,
  "payment-category": ({assets}) => `<fieldset class="payment-kinds">
       <legend class="sr-only">缴费分类</legend>
       <label data-payment-kind="rent"><input class="sr-only" type="radio" name="kind" value="rent"/><span><svg aria-hidden="true"><use href="${assets}payment-icons.svg#rent"/></svg>房租</span></label>
       <label data-payment-kind="utilities"><input class="sr-only" type="radio" name="kind" value="utilities"/><span><svg aria-hidden="true"><use href="${assets}payment-icons.svg#utilities"/></svg>水电气</span></label>
       <label data-payment-kind="phone"><input class="sr-only" type="radio" name="kind" value="phone"/><span><svg aria-hidden="true"><use href="${assets}payment-icons.svg#phone"/></svg>话费</span></label>
       <label data-payment-kind="internet"><input class="sr-only" type="radio" name="kind" value="internet"/><span><svg aria-hidden="true"><use href="${assets}payment-icons.svg#internet"/></svg>宽带</span></label>
       <label data-payment-kind="mortgage"><input class="sr-only" type="radio" name="kind" value="mortgage"/><span><svg aria-hidden="true"><use href="${assets}payment-icons.svg#mortgage"/></svg>房贷</span></label>
       <label data-payment-kind="property"><input class="sr-only" type="radio" name="kind" value="property"/><span><svg aria-hidden="true"><use href="${assets}payment-icons.svg#property"/></svg>物业</span></label>
       <label data-payment-kind="investment"><input class="sr-only" type="radio" name="kind" value="investment"/><span><svg aria-hidden="true"><use href="${assets}payment-icons.svg#investment"/></svg>定投</span></label>
       <label data-payment-kind="subscription"><input class="sr-only" type="radio" name="kind" value="subscription"/><span><svg aria-hidden="true"><use href="${assets}payment-icons.svg#subscription"/></svg>订阅</span></label>
       <label data-payment-kind="membership"><input class="sr-only" type="radio" name="kind" value="membership"/><span><svg aria-hidden="true"><use href="${assets}payment-icons.svg#membership"/></svg>会员</span></label>
       <label data-payment-kind="salary"><input class="sr-only" type="radio" name="kind" value="salary"/><span><svg aria-hidden="true"><use href="${assets}payment-icons.svg#salary"/></svg>工资</span></label>
       <label data-payment-kind="other"><input class="sr-only" type="radio" name="kind" value="other"/><span><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#bill"/></svg>其他</span></label>
      </fieldset>`,
  "payment-cycle": () => `<label class="wish-field wish-account"><span>重复周期</span>
       <span class="wish-field-value"><span id="payment-cycle-label" aria-hidden="true">单次</span><svg class="budget-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m5.3 2.5 5.3 5.5-5.3 5.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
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
  "payment-account-field": () => `<label class="wish-field wish-account"><span id="payment-account-field-label">扣款资产</span>
       <span class="wish-field-value"><span id="payment-account-label" aria-hidden="true">不关联</span><svg class="budget-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m5.3 2.5 5.3 5.5-5.3 5.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
       <select id="payment-account" name="accountId" disabled></select>
      </label>`,
  "payment-auto-mode": () => `<label class="wish-field wish-account"><span>周期入账方式</span>
       <span class="wish-field-value"><span id="payment-auto-mode-label" aria-hidden="true">仅到期提醒</span><svg class="budget-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m5.3 2.5 5.3 5.5-5.3 5.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
       <select id="payment-auto-mode" name="autoMode">
        <option value="MANUAL" data-sub="只保留日历标记与到期通知，不自动生成账单">仅到期提醒</option>
        <option value="CONFIRM_BANNER" data-sub="到期在首页和账本顶部提示确认，适合水电与浮动费用">到期进待确认横幅（推荐）</option>
        <option value="AUTO_POST" data-sub="到期按固定金额静默直入账本，适合房租、工资和定投">到期静默自动入账</option>
       </select>
      </label>`,
  "payment-holiday-shift": () => `<label class="wish-field wish-account"><span>节假日顺延</span>
       <span class="wish-field-value"><span id="payment-holiday-shift-label" aria-hidden="true">不顺延</span><svg class="budget-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m5.3 2.5 5.3 5.5-5.3 5.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
       <select id="payment-holiday-shift" name="holidayShift">
        <option value="NONE" data-sub="固定按设定日历日执行，大月29-31日自动对齐月底">按日历日不顺延</option>
        <option value="NEXT_WORKDAY" data-sub="遇周末或法定假日延后至下一工作日，适合房贷定投">顺延至下一工作日</option>
        <option value="PREV_WORKDAY" data-sub="遇周末或法定假日提前至前一工作日，适合发薪日">提前至前一工作日</option>
       </select>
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
  "stats-flow": () => `<div class="stats-segment stats-type-segment" role="group" aria-label="统计收支筛选">
      <button type="button" data-filter="expense" aria-pressed="true">支出</button>
      <button type="button" data-filter="income" aria-pressed="false">收入</button>
      <button type="button" data-filter="all" aria-pressed="false">全部</button>
     </div>`,
  "account-asset-kind": () => `<fieldset class="account-add-type">
       <legend class="sr-only">资产或负债</legend>
       <label><input type="radio" name="account-type" value="ASSET" checked/><span>资产</span></label>
       <label><input type="radio" name="account-type" value="LIABILITY"/><span>负债</span></label>
      </fieldset>`,
  "account-kind": () => `<fieldset class="account-kind-options" aria-label="账户类型">
        <legend>账户类型</legend><div id="account-add-kinds"></div>
       </fieldset>`,
  "account-bank": () => `<label class="account-add-row" id="account-add-bank-row"><span id="account-add-bank-label">选择银行</span><span class="account-bank-choice"><select id="account-add-bank" name="bank"></select><svg class="budget-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m5.3 2.5 5.3 5.5-5.3 5.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg></span></label>`,
  "assets-filter": ({choices, selected}) => themeTwoSelectionList('asset-type', `<div class="selection-items">${choices.map(([key, label]) =>
    `<button type="button" class="selection-option selection-choice" data-asset-filter="${key}" aria-pressed="${key === selected}"${key === selected ? ' autofocus' : ''}>
      <span class="selection-bar" aria-hidden="true"></span><span class="selection-label">${label}</span><span class="selection-check" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3.5 8.4 6.6 11.5 12.6 4.8"/></svg></span>
    </button>`).join('')}</div>`),
  "vip-plan": () => `<div class="vip-plan-track" id="vip-plan-track" role="radiogroup" aria-label="VIP 套餐"></div>`,
  "manual-flow": () => `<div id="manual-type" role="group" aria-label="收支类型">
        <button type="button" data-type="expense" aria-pressed="true">支出</button>
        <button type="button" data-type="income" aria-pressed="false">收入</button>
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
