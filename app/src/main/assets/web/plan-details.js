'use strict';

let paymentEditor=null, wishDetail=null;
const paymentKinds={rent:'房租',utilities:'水电燃气费',phone:'手机话费',internet:'宽带费',mortgage:'房贷车贷',property:'物业费',investment:'定期定投',subscription:'周期订阅',membership:'会员续费',salary:'工资薪水',other:'其他计划'};
const paymentCycleLabels={ONCE:'单次',WEEKLY:'每周',MONTHLY:'每月',QUARTERLY:'每季',YEARLY:'每年'};
const paymentAutoModeLabels={MANUAL:'仅到期提醒',CONFIRM_BANNER:'到期进待确认横幅',AUTO_POST:'到期静默自动入账'};
const paymentShiftLabels={NONE:'不顺延',NEXT_WORKDAY:'顺延至下一工作日',PREV_WORKDAY:'提前至前一工作日'};
const fullPlanMoney=cents=>'¥'+money(cents);
const planChevron=LedgerThemes.component("plan-details-plan-chevron");
const shortPlanDate=date=>Number(date.slice(5,7))+'月'+Number(date.slice(8,10))+'日';
const planAssets=()=>accounts.filter(a=>a.type==='ASSET');
const planAsset=id=>planAssets().find(a=>a.id===Number(id));

function planReturnPage(id) {
 if(id==='goal-editor')return planReturnPage(goalEditor.parent);
 if(id==='goal-detail')return wishDetail.parent;
 if(id==='wish-archive')return wishArchive.parent;
 if(id==='payment-editor')return paymentEditor.parent;
 return id;
}

function populatePlanAssets(select,id) {
 select.innerHTML=LedgerThemes.picker("payment-account-options", {planAssets, escapeText, planCurrency});
 if(id&&!planAsset(id))select.add(new Option('原资产不可用，请重新选择',id,true,true));
 select.value=String(id);
}

function paymentIcon(kind) {
 const svg=LedgerThemes.component("plan-details-payment-icon", {kind, escapeText});
 return LedgerThemes.component("plan-details-payment-icon-2", {escapeText, kind, svg});
}

function paymentDueLabel(due,today) {
 const days=(Date.parse(due)-Date.parse(today))/86400000;
 return days<0?'已逾期':days===0?'今天到期':days+'天后到期';
}

function renderSubscriptionSummary(subscriptions) {
 const banner=$('plan-subscription-summary');
 if(!banner)return;
 if(!subscriptions||(!subscriptions.recurringExpenseCount&&!subscriptions.recurringIncomeCount)){
  banner.hidden=true;banner.replaceChildren();return;
 }
 const parts=[];
 if(subscriptions.recurringExpenseCount>0){
  parts.push(`<span>固定支出折合月均 <strong style="white-space:nowrap">${fullPlanMoney(subscriptions.monthlyExpenseCents)}</strong>（<span style="white-space:nowrap">日均 ${fullPlanMoney(subscriptions.dailyExpenseCents)} · ${subscriptions.recurringExpenseCount} 项</span>）</span>`);
 }
 if(subscriptions.recurringIncomeCount>0){
  parts.push(`<span class="plan-sub-income">固定收入折合月均 <strong style="white-space:nowrap">+${fullPlanMoney(subscriptions.monthlyIncomeCents)}</strong>（<span style="white-space:nowrap">${subscriptions.recurringIncomeCount} 项</span>）</span>`);
 }
 banner.hidden=false;
 banner.innerHTML=parts.join('');
}

function renderPayments(payments) {
 if(LedgerThemes.isExtended()&&window.ThemeTwoPaymentPlans){
  window.ThemeTwoPaymentPlans.renderPlansPreview(payments);
  return;
 }
 renderSubscriptionSummary(planOverview()?.subscriptions);
 const list=$('plan-payments'),pending=payments.filter(p=>!p.paid),paid=payments.filter(p=>p.paid);
 $('plan-unpaid-empty').hidden=pending.length>0;list.hidden=!payments.length;
 const pendingExpense=pending.filter(p=>p.planDirection!=='INCOME').reduce((sum,p)=>sum+p.amount,0);
 const paidExpense=paid.filter(p=>p.planDirection!=='INCOME').reduce((sum,p)=>sum+p.paidAmount,0);
 const incomeCount=payments.filter(p=>p.planDirection==='INCOME').length;
 const pendingIncome=pending.filter(p=>p.planDirection==='INCOME').reduce((sum,p)=>sum+p.amount,0);
 const summaryParts=[`<span style="white-space:nowrap">本月待缴 ${fullPlanMoney(pendingExpense)}（${pending.filter(p=>p.planDirection!=='INCOME').length}笔）</span>`, `<span style="white-space:nowrap">已缴 ${fullPlanMoney(paidExpense)}</span>`];
 if(incomeCount>0)summaryParts.push(`<span style="white-space:nowrap">待收 +${fullPlanMoney(pendingIncome)}</span>`);
 const today=localTime(Date.now()).slice(0,10);
 setPlanRows(list,payments.length?`<p class="payment-list-total">${summaryParts.join(' · ')}</p>
 ${payments.map(p=>{
  const isIncome=p.planDirection==='INCOME';
  const cycleTag=(p.cycle&&p.cycle!=='ONCE'&&p.cycle!=='MONTHLY')?(paymentCycleLabels[p.cycle]||''):'';
  const due=paymentDueLabel(p.due,today),confirm=!p.paid&&!p.autoRecord;
  const line=p.paid?shortPlanDate(localTime(p.paidAt))+(p.recorded?'已入账':(isIncome?'已收':'已缴'))+(p.accountName?' · '+escapeText(p.accountName):''):
   shortPlanDate(p.due)+(cycleTag?' · '+cycleTag:'')+(p.autoRecord?' · 确认后记账':(isIncome?' · 待确认入账':' · 待核销金额'));
  const badge=LedgerThemes.component("plan-details-badge", {confirm, p, today, due});
  return LedgerThemes.component("plan-details-view", {p, escapeText, paymentIcon, badge, line, fullPlanMoney, confirm, due});
 }).join('')}`:'');
 list.onclick=event=>{
  const button=event.target.closest('[data-plan-id]');
  if(!button)return;
  const targetId=Number(button.dataset.planId),targetPeriod=button.dataset.planPeriod||'';
  const hit=payments.find(p=>p.id===targetId&&((p.periodKey||String(p.due||'').slice(0,7))===targetPeriod))||payments.find(p=>p.id===targetId);
  if(hit)paymentDetail(hit);
 };
}

function paymentError(message,field) {
 const box=$('payment-editor-error'),form=$('payment-editor-form');
 for(const element of form.querySelectorAll('[aria-invalid="true"]'))element.removeAttribute('aria-invalid');
 box.textContent=message;box.hidden=!message;
 if(field){field.setAttribute('aria-invalid','true');field.focus()}
 if(message)box.scrollIntoView({block:'nearest'});
}

function paymentDisclosure(id,open) {
 $(id).setAttribute('aria-expanded',String(open));
 $($(id).getAttribute('aria-controls')).hidden=!open;
}

function renderPaymentEditor() {
 const form=$('payment-editor-form'),f=form.elements;
 const cycle=(f.cycle.value||'ONCE').toUpperCase();
 const usesDayPicker=['MONTHLY','QUARTERLY','YEARLY'].includes(cycle);
 const isIncome=f.planDirection?.value==='INCOME';
 const autoMode=f.autoMode?(f.autoMode.value||'MANUAL'):(f.autoRecord.checked?'CONFIRM_BANNER':'MANUAL');
 if(f.autoMode)f.autoRecord.checked=autoMode!=='MANUAL';
 const auto=f.autoRecord.checked;
 const holidayShift=f.holidayShift?(f.holidayShift.value||'NONE'):'NONE';
 $('payment-editor-title').textContent=paymentEditor?.id?(isIncome?'编辑固定收入':'编辑固定计划'):(isIncome?'新建固定收入':'新建固定计划');
 if($('payment-amount-field-label'))$('payment-amount-field-label').textContent=isIncome?'应收金额':'应缴金额';
 if($('payment-once-label'))$('payment-once-label').textContent=cycle==='WEEKLY'?(isIncome?'首次收款日':'首次日期'):(isIncome?'收款日期':'缴费日期');
 if($('payment-monthly-row-label'))$('payment-monthly-row-label').textContent=isIncome?'收款日期':'缴费日期';
 if($('payment-account-field-label'))$('payment-account-field-label').textContent=isIncome?'收款资产':'扣款资产';
 $('payment-amount-mirror').textContent=f.amount.value||f.amount.placeholder;
 $('payment-cycle-label').textContent=paymentCycleLabels[cycle]||'单次';
 $('payment-once-row').hidden=usesDayPicker;$('payment-monthly-row').hidden=!usesDayPicker;
 if(!usesDayPicker)paymentDisclosure('payment-monthly-row',false);
 $('payment-date-label').textContent=f.due.value||'请选择';
 const cyclePrefix=cycle==='QUARTERLY'?'每季 ':cycle==='YEARLY'?'每年 ':'每月 ';
 $('payment-day-label').textContent=cyclePrefix+f.day.value+' 日';
 const lead=Number(f.remindDays.value),at=f.remindAt.value;
 $('payment-reminder-label').textContent=lead<0?'不提醒':(lead===0?'到期当天':'提前 '+lead+' 天')+(at?'（'+at+'）':'');
 if($('payment-auto-mode-label'))$('payment-auto-mode-label').textContent=paymentAutoModeLabels[autoMode]||'仅到期提醒';
 if($('payment-holiday-shift-label'))$('payment-holiday-shift-label').textContent=paymentShiftLabels[holidayShift]||'不顺延';
 f.remindAt.disabled=lead<0;
 f.accountId.disabled=!auto;
 f.accountId.closest('.wish-account')?.classList.toggle('is-disabled',!auto);
 $('payment-account-label').textContent=auto&&Number(f.accountId.value)?planAsset(f.accountId.value)?.name||'原资产不可用':'不关联';
}

function editPayment(payment,preset='') {
 const today=localTime(Date.now()).slice(0,10);
 const chosen=page==='plans'?paymentMonth():page==='payment-plans'&&window.ThemeTwoPaymentPlans?window.ThemeTwoPaymentPlans.currentMonth():month;
 const start=payment?.starts||(today.startsWith(chosen)?today:chosen+'-01');
 const form=$('payment-editor-form'),f=form.elements;
 const initDir=payment?.planDirection||(preset==='salary'?'INCOME':'EXPENSE');
 const initCycle=payment?.cycle||(payment?.repeat?'MONTHLY':'ONCE');
 const initAutoMode=payment?.autoMode||(payment?.autoRecord?'CONFIRM_BANNER':'MANUAL');
 const initShift=payment?.holidayShift||'NONE';
 paymentEditor={book:planOverview().book,parent:page,id:payment?.id||0,permission:0,kind:payment?.kind||preset||'other'};
 form.reset();
 const day=f.day,lead=f.remindDays;
 if(!day.options.length)for(let n=1;n<=31;n++)day.add(new Option(n+' 日',n));
 if(lead.options.length===2)for(let n=1;n<=30;n++)lead.add(new Option('提前 '+n+' 天',n));
 if(f.planDirection)f.planDirection.value=initDir;
 f.kind.value=paymentEditor.kind;
 if(!f.kind.value){f.kind.value='other';paymentEditor.kind='other';}
 f.name.value=payment?.name||(preset?paymentKinds[preset]:'');
 f.amount.value=payment?money(payment.amount):'';
 f.cycle.value=initCycle;f.due.value=start;f.startMonth.value=start.slice(0,7);
 day.value=payment?.day||Number(start.slice(8));
 lead.value=payment?.remindDays??-1;f.remindAt.value=payment?.remindAt||'09:00';
 if(f.autoMode)f.autoMode.value=initAutoMode;
 if(f.holidayShift)f.holidayShift.value=initShift;
 f.autoRecord.checked=initAutoMode!=='MANUAL';populatePlanAssets(f.accountId,payment?.accountId||0);
 $('payment-editor-back').onclick=closePaymentEditor;
 const delBtn=$('payment-editor-delete');
 if(delBtn){
  delBtn.hidden=!paymentEditor.id;
  delBtn.onclick=()=>{
   if(!paymentEditor?.id)return;
   showSheet('删除缴费计划？',`<p class="sheet-copy">删除「${escapeText(f.name.value||payment?.name||'该计划')}」后，不再生成后续账期，已核销记录会保留。</p><p class="account-field-error" id="payment-del-err" role="alert" hidden></p><div class="sheet-actions"><button type="button" onclick="closeSheet()">取消</button><button type="button" class="danger" id="payment-del-confirm">确认删除</button></div>`);
   $('payment-del-confirm').onclick=()=>{
    window.ThemeTwoPaymentPlans?.deletePaymentRule({id:paymentEditor.id,name:f.name.value},$('payment-del-err'),()=>{
     closeSheet(false);
     closePaymentEditor();
     refresh();
     window.ThemeTwoPaymentPlans?.refresh?.();
     remember();
     notify('已删除缴费计划');
    });
   };
  };
 }
 for(const id of ['payment-monthly-row','payment-reminder']){
  paymentDisclosure(id,false);
  $(id).onclick=()=>paymentDisclosure(id,$(id).getAttribute('aria-expanded')!=='true');
 }
 form.oninput=event=>{
  if(event.target.name==='kind'){
   if(!f.name.value||f.name.value===paymentKinds[paymentEditor.kind])f.name.value=paymentKinds[f.kind.value]||'';
   if(f.kind.value==='salary'&&f.planDirection)f.planDirection.value='INCOME';
   else if(['rent','utilities','phone','internet','mortgage','property','investment','subscription','membership'].includes(f.kind.value)&&f.planDirection)f.planDirection.value='EXPENSE';
   paymentEditor.kind=f.kind.value;
  }
  if(event.target.name==='autoMode'&&f.autoMode){
   f.autoRecord.checked=f.autoMode.value!=='MANUAL';
  }
  paymentError('');renderPaymentEditor();
 };
 lead.onchange=()=>{
  if(Number(lead.value)<0||native.savingsNotificationAllowed())return;
  paymentEditor.permission=++goalPermissionSequence;
  setPaymentBusy(true);native.requestSavingsNotification(paymentEditor.permission);
 };
 f.amount.onfocus=()=>{if(savingsCents(f.amount.value)!==null)f.amount.value=f.amount.value.replace(/,/g,'');renderPaymentEditor()};
 f.amount.onblur=()=>{const cents=savingsCents(f.amount.value);if(cents!==null)f.amount.value=money(cents);renderPaymentEditor()};
 form.onsubmit=submitPaymentEditor;
 paymentError('');setPaymentBusy(false);renderPaymentEditor();
 go('payment-editor',null,false);
 $('payment-editor').scrollTop=0;$('payment-editor-title').focus({preventScroll:true});
}

function setPaymentBusy(busy) {
 for(const b of $('payment-editor-form').querySelectorAll('[type="submit"]'))b.disabled=busy;
 $('payment-remind-days').disabled=busy;
}

function paymentReminderPermission(request,allowed) {
 if(paymentEditor.permission!==request)return;
 paymentEditor.permission=0;setPaymentBusy(false);
 if(!allowed){$('payment-remind-days').value='-1';paymentError('系统通知未开启')}
 renderPaymentEditor();
}

function submitPaymentEditor(event) {
 event.preventDefault();
 if(paymentEditor.permission||event.currentTarget.querySelector('[type="submit"]').disabled)return;
 const f=event.currentTarget.elements,name=f.name.value.trim(),amount=savingsCents(f.amount.value);
 const cycle=(f.cycle.value||'ONCE').toUpperCase(),repeat=cycle!=='ONCE';
 const usesDayPicker=['MONTHLY','QUARTERLY','YEARLY'].includes(cycle);
 const planDirection=f.planDirection?.value==='INCOME'?'INCOME':'EXPENSE';
 if(!name){paymentError('请输入计划名称',f.name);return}
 if(!amount){paymentError('请输入大于零、最多两位小数的金额',f.amount);return}
 const due=usesDayPicker?f.startMonth.value+'-01':f.due.value;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(due)){
  if(usesDayPicker)paymentDisclosure('payment-monthly-row',true);
  paymentError('请选择计划日期',usesDayPicker?f.startMonth:f.due);return;
 }
 if(Number(f.remindDays.value)>=0&&!f.remindAt.value){
  paymentDisclosure('payment-reminder',true);paymentError('请选择提醒时间',f.remindAt);return;
 }
 setPaymentBusy(true);paymentError('');
 try {
  const dayValue=usesDayPicker?Number(f.day.value):Number(due.slice(8));
  const autoMode=f.autoMode?(f.autoMode.value||'MANUAL'):(f.autoRecord.checked?'CONFIRM_BANNER':'MANUAL');
  const holidayShift=f.holidayShift?(f.holidayShift.value||'NONE'):'NONE';
  const result=JSON.parse(native.savePlan('payment',JSON.stringify({
   book:paymentEditor.book,id:paymentEditor.id,name,amount:planInputMoney(amount),kind:f.kind.value||'other',
   repeat,cycle,planDirection,due,day:dayValue,remindDays:Number(f.remindDays.value),remindAt:f.remindAt.value||'09:00',
   autoRecord:autoMode!=='MANUAL',autoMode,holidayShift,accountId:autoMode!=='MANUAL'?Number(f.accountId.value):0
  })));
  if(!result.ok)throw Error(result.error);
 }catch(error){paymentError(error.message);setPaymentBusy(false);return}
 if(paymentEditor.parent==='plans'){
  if(!paymentEditor.id||!repeat||paymentMonth()<due.slice(0,7))selectedPaymentMonth=due.slice(0,7);
 }else if(paymentEditor.parent==='payment-plans'&&window.ThemeTwoPaymentPlans){
  if(!paymentEditor.id||!repeat||window.ThemeTwoPaymentPlans.currentMonth()<due.slice(0,7))window.ThemeTwoPaymentPlans.setMonth(due.slice(0,7));
 }else if(!paymentEditor.id||!repeat||month<due.slice(0,7))month=due.slice(0,7);
 closePaymentEditor();refresh();window.ThemeTwoPaymentPlans?.refresh?.();remember();notify('已保存');
}

function closePaymentEditor() {
 const {parent}=paymentEditor;paymentEditor=null;go(parent,null,false);
 if(parent==='payment-plans')window.ThemeTwoPaymentPlans?.refresh?.();
}

function paymentDetail(p) {
 if(LedgerThemes.isExtended()&&window.ThemeTwoPaymentPlans){
  window.ThemeTwoPaymentPlans.openPaymentSheet(p);
  return;
 }
 const {book}=planOverview();
 const isIncome=p.planDirection==='INCOME';
 if(p.paid){
  showSheet(p.name,LedgerThemes.overlay("payment-paid", {shortPlanDate, localTime, p, fullPlanMoney, escapeText}));
  $('sheet').dataset.planBook=book;return;
 }
 showSheet(p.name,LedgerThemes.overlay("payment-confirm", {shortPlanDate, p, fullPlanMoney, planField, planInputMoney, planChevron}));
 $('sheet').dataset.planBook=book;
 if($('payment-confirm-account-label'))$('payment-confirm-account-label').textContent=isIncome?'收款资产':'扣款资产';
 const form=$('payment-confirm-form'),f=form.elements,submit=form.querySelector('[type="submit"]'),error=form.querySelector('[role="alert"]');
 const requestId=native.newPlanRequest();
 populatePlanAssets(f.accountId,p.accountId);const sync=()=>{$('payment-confirm-account-row').hidden=!f.record.checked;error.hidden=true};
 f.record.onchange=sync;sync();
 $('payment-edit').onclick=()=>editPayment(p);$('payment-confirm-cancel').onclick=()=>closeSheet();
 form.onsubmit=async event=>{
  event.preventDefault();
  if(submit.disabled)return;
  const amount=savingsCents(f.amount.value);
  if(!amount){error.hidden=false;error.textContent=isIncome?'请输入有效的实收金额':'请输入有效的实缴金额';f.amount.focus();return}
  error.hidden=true;
  const periodKey=p.periodKey||p.due.slice(0,7);
  try {
   await sendPlanAction(form,requestId,'paid',{
    book,id:p.id,month:p.due.slice(0,7),period:periodKey,amount:planInputMoney(amount),record:f.record.checked,
    accountId:f.record.checked?Number(f.accountId.value):0
   });
  }catch(failure){error.hidden=false;error.textContent=failure.message;submit.textContent='重试';return}
  if(!form.isConnected||!$('sheet').open)return;
  closeSheet(false);refresh();remember();notify(isIncome?'已确认入账':'已确认缴费');
 };
}

function goalDetail(goal) {
 if(LedgerThemes.isExtended()&&window.ThemeTwoWishSavings){
  window.ThemeTwoWishSavings.openGoal(goal.id,{returnPage:page});
  return;
 }
 wishDetail={parent:page,book:planOverview().book,id:goal.id,offset:0};
 $('goal-detail-back').onclick=closeWishDetail;
 $('goal-history-more').onclick=()=>loadWishMovements(false);
 go('goal-detail',null,false);
 renderWishDetail(planOverview());
 $('goal-detail').scrollTop=0;$('goal-detail-title').focus({preventScroll:true});
}

function closeWishDetail() {
 const {parent}=wishDetail;wishDetail=null;go(parent,null,false);
}

function renderWishDetail(plans) {
 if(wishDetail.book!==plans.book){closeWishDetail();return}
 const goal=plans.goals.find(g=>g.id===wishDetail.id);
 if(!goal){closeWishDetail();return;}
 if(wishDetail.updatedAt!==goal.updatedAt){wishDetail.updatedAt=goal.updatedAt;loadWishMovements(true);}
 const percent=goal.saved/goal.target*100,remaining=Math.max(0,goal.target-goal.saved),fixed=goal.mode==='FIXED';
 setPlanRows($('goal-detail-icon'),`<span data-wish-icon="${escapeText(goal.icon)}"><svg aria-hidden="true"><use href="${LedgerThemes.asset("")}savings-icons.svg#${escapeText(goal.icon)}"/></svg></span>`);
 $('goal-detail-name').textContent=goal.name;
 $('goal-detail-mode').textContent=fixed?'每月'+goal.installmentDay+'日 · '+planCurrency(goal.installmentAmount):'自由存';
 $('goal-detail-saved').textContent=fullPlanMoney(goal.saved);
 $('goal-detail-target').textContent='目标 '+fullPlanMoney(goal.target);
 $('goal-detail-progress').value=Math.min(100,percent);
 $('goal-detail-progress').setAttribute('aria-valuetext',LedgerThemes.roundWishPercent(percent)+'%');
 $('goal-detail-percent').textContent=LedgerThemes.roundWishPercent(percent)+'%';
 $('goal-detail-gap').textContent=planCurrency(remaining);
 $('goal-detail-estimate').textContent=remaining===0?'已达成':fixed?Math.ceil(remaining/goal.installmentAmount)+'个月达成':'—';
 $('goal-detail-withdraw').disabled=goal.saved===0;
 $('goal-detail-withdraw').onclick=()=>withdrawFromGoal(goal);
 const primary=$('goal-detail-deposit'),ready=goal.saved>=goal.target;
 primary.textContent=ready?'达成拔草':'存入一笔';
 primary.onclick=()=>ready?fulfillWish(goal):depositToGoal(goal);
 $('goal-detail-more').onclick=()=>{
  const menu=[
   ['edit','编辑心愿',()=>editGoal(goal)],
   ['pin',goal.isPinned?'取消置顶':'置顶心愿',()=>pinWish(goal)],
   [ready?'deposit':'fulfill',ready?'继续存钱':'达成拔草',()=>ready?depositToGoal(goal):fulfillWish(goal)],
   ['end','终止心愿',()=>terminateWish(goal)]
  ];
  showSheet('心愿操作',LedgerThemes.overlay("wish-actions", {menu, planChevron}));
  $('sheet').dataset.planBook=plans.book;
  for(const [key,,invoke] of menu)$('goal-'+key).onclick=invoke;
 };
}

function pinWish(goal){
 const request=native.newPlanRequest(),label=goal.isPinned?'取消置顶':'置顶';
 const controls=showWishForm(label+' · '+goal.name,LedgerThemes.overlay("delete-wish"),'wish-record',label);
 wishFormAction(controls,goal,request,'pin',()=>({isPinned:!goal.isPinned}),goal.isPinned?'已取消置顶':'已置顶');
}

function loadWishMovements(reset) {
 const history=$('goal-history'),more=$('goal-history-more');
 let result;
 try {
  result=JSON.parse(native.planMovements(wishDetail.book,wishDetail.id,reset?0:wishDetail.offset));
  if(!result.ok)throw Error(result.error);
 }catch(error){
  if(reset){history.replaceChildren();const message=document.createElement('p');message.className='wish-error';message.setAttribute('role','alert');message.textContent=error.message;history.append(message)}
  more.hidden=false;more.textContent='重试';more.onclick=()=>loadWishMovements(reset);return;
 }
 if(reset){history.replaceChildren();wishDetail.offset=0}
 if(!result.rows.length&&reset)history.innerHTML=LedgerThemes.component("plan-details-load-wish-movements");
 history.insertAdjacentHTML('beforeend',result.rows.map(wishRecordRow).join(''));
 bindWishRecords(history,planOverview().goals.find(g=>g.id===wishDetail.id),result.rows);
 wishDetail.offset+=result.rows.length;more.hidden=!result.hasMore;more.textContent='加载更多';more.onclick=()=>loadWishMovements(false);
}
