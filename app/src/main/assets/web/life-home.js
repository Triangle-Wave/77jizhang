'use strict';

const budgetNav=document.getElementById('primary-navigation');
const navTabs=[...budgetNav.querySelectorAll('[data-tab]')];
const navScenes=navTabs.flatMap(button=>[...document.querySelectorAll(`.tab-window > [data-nav-tab="${button.dataset.tab}"]`)]);
const reduceTabMotion=matchMedia('(prefers-reduced-motion: reduce)');
const revealTiming={duration:260,easing:'cubic-bezier(.37, 0, .63, 1)',fill:'both'};
const tabPlane=screen=>screen.parentElement.parentElement;
const usesEdgeChrome=screen=>!!screen.dataset.navTab||screen.id==='goal-detail'||screen.id==='screenshot-review'||(LedgerThemes.isExtended()&&(screen.id==='assets'||screen.id==='account-add'||screen.id==='asset-checkup'||screen.id==='monthly-review'||screen.id==='asset-review-editor'||screen.id==='recognition-settings'||screen.id==='about-app'||screen.id==='about-updates'||screen.id==='about-licenses-page'||screen.id==='privacy-lock'||screen.id==='data-privacy'||screen.id==='help-feedback'||screen.id==='support-ticket-detail'||screen.id==='social-ledger'||screen.id==='gear-studio'||screen.id==='cooling-pool'||screen.id==='installments'||screen.id==='credit-cycles'||screen.id==='cashflow-calendar'||screen.id==='shared-aa'||screen.id==='ledger-books'||screen.id==='reimbursements'||screen.id==='budget-center'||screen.id==='annual-bill'||screen.id==='payment-plans'||screen.id==='wish-savings'||screen.id==='milestones'||screen.id==='invite-hub'||screen.id==='memory-gallery'||screen.id==='global-search'||screen.id==='smart-entry'||screen.id==='bill-search'||screen.id==='active-hub'||screen.id==='pending-hub'||screen.id==='goal-editor'));
let reveal=null,pressedTab=null,primedPlane=null;

function releaseTabPress(){
 pressedTab?.classList.remove('nav-pressed');pressedTab=null;
}
function primeTab(screen){
 const plane=screen&&tabPlane(screen);
 if(plane===primedPlane)return;
 primedPlane?.classList.remove('tab-primed');primedPlane=null;
 if(plane){plane.classList.add('tab-primed');primedPlane=plane}
}
budgetNav.addEventListener('pointerdown',event=>{
 if(!event.isPrimary||event.button!==0)return;
 pressedTab=event.target.closest('button');
 if(!pressedTab)return;
 pressedTab.classList.add('nav-pressed');
 const id=pressedTab.dataset.tab;
 if(id&&id!==page&&!reveal&&!reduceTabMotion.matches)primeTab($(id));
});
document.addEventListener('pointerup',releaseTabPress,true);
document.addEventListener('pointercancel',releaseTabPress,true);

function selectBudgetTab(tab,motion){
 const visible=!budgetNav.hidden;
 budgetNav.hidden=!tab;
 if(!tab)return;
 budgetNav.classList.toggle('nav-moving',visible&&motion);
 const current=budgetNav.querySelector('[aria-current]');
 if(current.dataset.tab===tab)return;
 current.removeAttribute('aria-current');
 navTabs.find(button=>button.dataset.tab===tab).setAttribute('aria-current','page');
}

// The cuts partition the viewport in tab order. Skipped tabs have zero width;
// retargeting between frames starts with the *same* visible slices, even on a third tap.
const restingCuts=index=>Array.from({length:navScenes.length+1},(_,i)=>Number(i>index));
function stopReveal(){
 if(!reveal)return;
 const effects=reveal.effects;reveal=null;
 effects[0].onfinish=null;
 effects.forEach(effect=>effect.cancel());
}
function settleTabPages(to,previous=null){
 stopReveal();
 navScenes.forEach(screen=>{
  const plane=tabPlane(screen);plane.classList.remove('tab-base');plane.classList.toggle('tab-live',screen===to);
 });
 primeTab(to.dataset.navTab&&!reduceTabMotion.matches&&previous!==to?previous:null);
}
function sliceTransforms(left,right,edge,paperX){
 // Keep the paper at its own viewport position, including under two interrupted edges.
 const outer=edge==='left'?right-1:left;
 const inner=edge==='both'?right-left-1:0;
 return [outer,inner,paperX-outer-inner];
}
function revealTabPage(from,to){
 const source=navScenes.indexOf(from),target=navScenes.indexOf(to);
 let start=restingCuts(source),paperStart=navScenes.map(()=>0),startPage=from,base=from;
 if(reveal){
  const progress=reveal.effects[0].effect.getComputedTiming().progress??0;
  if(to===reveal.startPage||to===reveal.endPage){
   if((to===reveal.startPage&&progress===0)||(to===reveal.endPage&&progress===1))settleTabPages(to);
   else reveal.effects.forEach(effect=>effect.reverse());
   return;
  }
  start=reveal.start.map((x,i)=>x+(reveal.end[i]-x)*progress);
  paperStart=reveal.paperStart.map((x,i)=>x+(reveal.paperEnd[i]-x)*progress);
  base=reveal.base;
  startPage=null;
  stopReveal();
 }
 const end=restingCuts(target),effects=[];
 // A new sheet brings its leading edge with it; a partially visible sheet stays where it is.
 if(start[target]===start[target+1])paperStart[target]=target>source?start[target]:start[target+1]-1;
 const paperEnd=paperStart.map((x,i)=>{
  if(i===target)return 0;
  // The departing sheet yields one fifth of a viewport. Its paper must still cover its visible slice.
  return Math.min(end[i],Math.max(end[i+1]-1,x+Math.sign(i-target)*.2));
 });
 function translate(layer,a,b,unit){
  if(!a&&!b)return;
  const at=x=>({transform:`translateX(${x*100}${unit})`});
  effects.push(layer.animate([at(a),at(b)],revealTiming));
 }
 navScenes.forEach((screen,i)=>{
  const plane=tabPlane(screen),mask=screen.parentElement;
  const exposed=screen===base||start[i]!==start[i+1]||screen===to;
  plane.classList.toggle('tab-live',exposed);
  plane.classList.toggle('tab-base',screen===base);
  if(!exposed)return;
  if(screen===base){
   translate(screen,paperStart[i],paperEnd[i],'vw');
   return;
  }
  const edge=start[i]===0&&end[i]===0?'left':start[i+1]===1&&end[i+1]===1?'right':'both';
  const initial=sliceTransforms(start[i],start[i+1],edge,paperStart[i]);
  const final=sliceTransforms(end[i],end[i+1],edge,paperEnd[i]);
  [plane,mask,screen].forEach((layer,k)=>translate(layer,initial[k],final[k],k===2?'vw':'%'));
 });
 primeTab(null);
 if(!effects.length){settleTabPages(to);return}
 const run={start,end,paperStart,paperEnd,startPage,endPage:to,base,effects};
 reveal=run;
 // These effects are submitted in one task. Leave their start pending so the
 // compositor starts them together when the destination pixels are ready.
 effects[0].onfinish=()=>{if(reveal===run)settleTabPages($(page),page===to.id?from:to)};
}
reduceTabMotion.addEventListener('change',event=>{if(event.matches&&reveal)settleTabPages($(page))});

function syncWorkspaceScreens(targetId) {
 const to=$(targetId);
 document.querySelectorAll('.workspace .screen').forEach(screen=>{
  const isTarget=screen===to;
  screen.classList.toggle('mobile-active',isTarget);
  screen.toggleAttribute('inert',!isTarget);
 });
}

function showBudgetPage(previous,next,animate){
 document.body.classList.toggle('view-installments',next==='installments');
 const from=$(previous),to=$(next),oldTab=from.dataset.navTab,tab=to.dataset.navTab;
 const motion=animate&&!reduceTabMotion.matches&&!!oldTab&&!!tab;
 const edgeChrome=usesEdgeChrome(to);
 selectBudgetTab(tab,motion);
 if(!animate||usesEdgeChrome(from)!==edgeChrome){try{native?.setHomeChrome?.(edgeChrome)}catch(_){}}
 if(from===to&&animate)return;
 if(oldTab&&tab&&from.contains(document.activeElement))budgetNav.querySelector('[aria-current]').focus({preventScroll:true});
 syncWorkspaceScreens(next);
 navScenes.forEach(screen=>{
  const plane=tabPlane(screen);
  // The opaque window still catches taps over an outgoing page; its controls cannot run.
  screen.toggleAttribute('inert',screen!==to);
  if(screen===to)plane.removeAttribute('aria-hidden');else plane.setAttribute('aria-hidden','true');
 });
 if(motion)revealTabPage(from,to);else settleTabPages(to);
 if(next==='home'&&previous!=='home'&&LedgerThemes.isExtended())ThemeTwoHome.refresh();
}

function initBudgetNavigation() {
 syncWorkspaceScreens(page);
 budgetNav.addEventListener('click',event=>{
  const btn=event.target.closest('button');
  if(!btn)return;
  if(btn.id==='manual-add'||(btn.dataset.tab&&btn.getAttribute('aria-current')!=='page')){
   window.LedgerHaptics?.light?.();
  }
 },true);
 // Prepare the first bill list after the home frame, without another data read.
 requestIdleCallback(()=>{if(page==='home'&&!reveal&&!primedPlane&&!reduceTabMotion.matches)primeTab($('ledger'))});
 $('month').onclick=chooseMonth;
 if(LedgerThemes.isExtended()){ThemeTwoHome.bind();return}
 $('budget-month').onclick=chooseMonth;
 $('budget-limit').onclick=editBudget;
 $('budget-balance').onclick=()=>openHomeBills();
 $('budget-search').onclick=()=>{go('ledger');setSearchOpen(true)};
}

const planMoney=cents=>money(cents).replace(/\.00$/,'');
const planCurrency=cents=>'¥'+planMoney(cents);
const planInputMoney=cents=>(cents/100).toFixed(2).replace(/\.00$/,'');
const planOverview=()=>ledgerView.summary.plans;

function openHomeBills(selection={except:[]}) {
 go('ledger',selection);$('ledger').scrollTop=0;
}

function showAllWishes(){
 go('plans');$('plans').scrollTop=0;
}

function retryPlans(){viewKey='';refresh()}

function showBudgetError(reason) {
 if(LedgerThemes.isExtended())ThemeTwoHome.unavailable(reason);
 else {
  $('budget-usage').hidden=true;
  $('budget-balance').disabled=true;
  $('budget-categories').hidden=true;
  $('budget-limit').disabled=true;$('budget-limit').textContent='月预算';
  document.querySelector('.budget-label').textContent='本月可花';
  $('budget-available').textContent='—';$('budget-percent').textContent='';
  $('budget-details').hidden=true;
  $('budget-error').querySelector('span').textContent=reason;$('budget-error').hidden=false;
 }
 if($('plan-details'))$('plan-details').hidden=true;
 const pe=$('plans-error');
 if(pe){const sp=pe.querySelector('span');if(sp)sp.textContent=reason;pe.hidden=false;}
}

function setPlanRows(container,html) {
 // Preserve the touched button if a native refresh arrives before pointer-up.
 if(container._rows===html)return;
 container.innerHTML=html;container._rows=html;
}

function budgetGroups(categories) {
 const top=categories.filter(row=>row.name!=='其他').slice(0,2);
 const rest=categories.filter(row=>!top.includes(row));
 const single=row=>({name:row.name,amount:row.amount,selection:{category:row.name}});
 const groups=top.map(single);
 if(rest.length===1)groups.push(single(rest[0]));
 else if(rest.length)groups.push({name:'其他',amount:rest.reduce((sum,row)=>sum+row.amount,0),selection:{except:top.map(row=>row.name)}});
 return groups;
}

function renderBudgetCategories(summary) {
 const groups=budgetGroups(summary.categories.filter(row=>row.direction==='EXPENSE'));
 const categories=$('budget-categories');
 setPlanRows(categories,groups.map((row,i)=>LedgerThemes.component("life-home-view", {i, escapeText, row, planCurrency, planMoney})).join(''));
 categories.hidden=!groups.length;
 categories.onclick=e=>{
  const button=e.target.closest('[data-budget-group]');
  if(!button)return;
  const {selection}=groups[Number(button.dataset.budgetGroup)];
  if(selection.category)openExpenseCategory(selection.category,button);
  else openHomeBills(selection);
 };
}

function renderReimbursementCard(plans) {
 const card=$('home-reimburse-card');
 if(!card)return;
 const r=plans?.reimbursement;
 const pendingCount=Number(r?.pendingCount||0),pendingCents=Number(r?.pendingAmountCents||0);
 const settledCount=Number(r?.settledMonthCount||0),settledCents=Number(r?.settledMonthAmountCents||0);
 if(!pendingCount&&!settledCount){card.hidden=true;card.replaceChildren();return;}
 card.hidden=false;
 card.innerHTML=`<button type="button" class="home-reimburse-btn" id="home-reimburse-open">
  <span class="home-reimburse-badge">待报销垫付</span>
  <span class="home-reimburse-main">
   <strong>${pendingCount>0?`${pendingCount} 笔共 ¥${money(pendingCents)}`:`本月已核销 ${settledCount} 笔`}</strong>
   <small>${pendingCount>0?'默认不占本月预算 · 点击核销入账':'共收回报销款 ¥'+money(settledCents)+' · 查看详情'}</small>
  </span>
  <span class="home-reimburse-action">${pendingCount>0?'去核销 ›':'查看 ›'}</span>
 </button>`;
 $('home-reimburse-open').onclick=()=>openReimbursementPoolSheet();
}

function openReimbursementPoolSheet(trigger=null) {
 if(LedgerThemes.isExtended()&&window.ThemeTwoReimbursements&&$('reimbursements')){window.ThemeTwoReimbursements.open('pending',trigger);return;}
 if(!native?.reimbursementPool){notify('请在 Android 应用中使用待报销池');return;}
 let data;
 try{data=JSON.parse(native.reimbursementPool());if(!data.ok)throw Error(data.error);}
 catch(e){notify(e.message||'待报销池读取失败');return;}
 const items=data.items||[];
 const selected=new Set(items.map(i=>i.id));
 const rowsHtml=items.length?items.map(item=>`
  <label class="reimburse-pool-row">
   <input type="checkbox" data-reimburse-pick="${item.id}" checked/>
   <span class="reimburse-pool-copy">
    <strong>${escapeText(item.merchant||'未填写商户')}</strong>
    <small>${localTime(item.occurredAt).slice(0,10)} · ${escapeText(item.category)}${item.bookUid?` · ${escapeText(item.bookName)}`:''}${item.excludeFromBudget?' · 不计预算':''}</small>
   </span>
   <strong class="reimburse-pool-amount">¥${money(item.amountCents)}</strong>
  </label>
 `).join(''):`<p class="sheet-copy">当前暂无待报销账单。本月已累计核销 ${Number(data.settledMonthCount||0)} 笔（¥${money(data.settledMonthAmountCents||0)}）。</p>`;
 showSheet('待报销垫付池',`
  <div class="reimburse-pool-sheet">
   <div class="reimburse-pool-kpi">
    <div><span>跨月待报销</span><strong>¥${money(data.pendingAmountCents||0)}</strong><small>${items.length} 笔</small></div>
    <div><span>本月已报销</span><strong>¥${money(data.settledMonthAmountCents||0)}</strong><small>${Number(data.settledMonthCount||0)} 笔</small></div>
   </div>
   ${items.length?`<div class="reimburse-pool-list">${rowsHtml}</div>
   <div class="reimburse-pack-actions">
    <button type="button" id="reimburse-pack-share">分享凭证包</button>
    <button type="button" id="reimburse-pack-save">保存 ZIP</button>
   </div>
   <input class="month-input" id="reimburse-settle-note" type="text" maxlength="120" placeholder="核销说明（选填，如：11月差旅报销到账）" autocomplete="off"/>
   <p class="account-field-error" id="reimburse-settle-error" role="alert"></p>
   <div class="sheet-actions">
    <button type="button" onclick="closeSheet()">关闭</button>
    <button type="button" class="primary" id="reimburse-settle-submit">一键核销 (${selected.size})</button>
   </div>`:`<div class="sheet-actions"><button type="button" class="primary" onclick="closeSheet()">我知道了</button></div>`}
  </div>
 `,'reimburse-pool');
 if(!items.length)return;
 const submitBtn=$('reimburse-settle-submit'),errEl=$('reimburse-settle-error');
 const sharePackBtn=$('reimburse-pack-share'),savePackBtn=$('reimburse-pack-save');
 const updateBtn=()=>{
  const empty=selected.size===0;
  submitBtn.disabled=empty;submitBtn.textContent=`一键核销 (${selected.size})`;
  if(sharePackBtn)sharePackBtn.disabled=empty;
  if(savePackBtn)savePackBtn.disabled=empty;
 };
 $('sheet-content').querySelectorAll('[data-reimburse-pick]').forEach(cb=>{
  cb.onchange=()=>{const id=Number(cb.dataset.reimbursePick);if(cb.checked)selected.add(id);else selected.delete(id);updateBtn();};
 });
 if(sharePackBtn){
  sharePackBtn.onclick=()=>{
   if(!selected.size)return;
   errEl.textContent='';
   if(!native?.shareReimbursementPack){errEl.textContent='请在 Android 应用中分享凭证包';return;}
   let res;
   try{res=JSON.parse(native.shareReimbursementPack(JSON.stringify({ids:[...selected]})));}
   catch(_){errEl.textContent='凭证包生成失败，请重试';return;}
   if(!res?.ok){errEl.textContent=res?.error||'凭证包生成失败';return;}
   notify(`已准备 ${res.recordCount} 笔报销单（含 ${res.screenshotCount} 张截图）`);
  };
 }
 if(savePackBtn){
  savePackBtn.onclick=()=>{
   if(!selected.size)return;
   errEl.textContent='';
   if(!native?.saveReimbursementPack){errEl.textContent='请在 Android 应用中保存凭证包';return;}
   let res;
   try{res=JSON.parse(native.saveReimbursementPack(JSON.stringify({ids:[...selected]})));}
   catch(_){errEl.textContent='凭证包导出失败，请重试';return;}
   if(!res?.ok){errEl.textContent=res?.error||'凭证包导出失败';return;}
  };
 }
 submitBtn.onclick=()=>{
  if(!selected.size)return;
  errEl.textContent='';
  const note=($('reimburse-settle-note')?.value||'').trim();
  let res;
  try{res=JSON.parse(native.batchSettleReimbursements(JSON.stringify({ids:[...selected],note})));}
  catch(_){errEl.textContent='核销失败，请重试';return;}
  if(!res?.ok){errEl.textContent=res?.error||'核销失败';return;}
  closeSheet();refresh(true);notify(`已核销 ${res.settledCount} 笔报销单`);
 };
}

function renderBudgetHome() {
 const monthLabel=Number(month.slice(5))+'月';
 const themeTwo=LedgerThemes.isExtended();
 const fullMonthLabel=paymentMonth().replace('-','年')+'月';
 if(!themeTwo){
  $('budget-month').querySelector('span').textContent=monthLabel;
  $('budget-month').setAttribute('aria-label',fullMonthLabel+'，选择月份');
 }
 $('plan-month').querySelector('span').textContent=fullMonthLabel;
 $('plan-month').setAttribute('aria-label',fullMonthLabel+'，选择缴费月份');
 const summary=ledgerView?.summary,plans=summary?.plans;
 if(!plans||plans.month!==month){showBudgetError('未能读取当前账本');return}
 if(themeTwo)window.LedgerMonthlyBudget.checkBook(plans.book);
 const sheet=$('sheet');
 if(sheet.open && sheet.dataset.planBook && sheet.dataset.planBook!==plans.book)closeSheet(false);
 if(page==='goal-editor'&&goalEditor.book!==plans.book)closeGoalEditor();
 if(page==='payment-editor'&&paymentEditor.book!==plans.book)closePaymentEditor();
 if(page==='goal-detail')renderWishDetail(plans);
 if(page==='wish-archive')syncWishArchive(plans);
 $('plans-error').hidden=true;$('plan-details').hidden=false;
 if(themeTwo){
  if(page==='home')ThemeTwoHome.render(plans);
  if(page==='pending-hub')window.ThemeTwoPendingHub?.refresh?.(plans);
  if(page==='payment-plans')window.ThemeTwoPaymentPlans?.refresh?.();
  if(page==='wish-savings')window.ThemeTwoWishSavings?.refresh?.();
  renderPlanList(plans);
  return;
 }
 $('budget-error').hidden=true;$('budget-details').hidden=false;
 window.LedgerAssetCfo?.renderHomeWealth();
 renderReimbursementCard(plans);
 renderBudgetCategories(summary);
 const spent=plans.budgetSpent??summary.totals.expense,available=plans.budget===null?null:plans.budget-spent;
 $('budget-limit').disabled=false;
 $('budget-limit').textContent=plans.budget===null?'设置月预算':'月预算 '+planCurrency(plans.budget);
 document.querySelector('.budget-label').textContent=available!==null&&available<0?'本月超支':'本月可花';
 $('budget-available').textContent=available===null?'—':planMoney(Math.abs(available));
 $('budget-percent').textContent=available===null?'':(available<0?'超出 ':'剩余 ')+Math.round(Math.abs(available)/plans.budget*100)+'%';
 const balance=$('budget-balance'),usage=$('budget-usage');
 balance.disabled=false;
 balance.setAttribute('aria-label',available===null?'查看本月已入账支出明细':(available<0?'本月超支 ':'本月可花 ')+planCurrency(Math.abs(available))+'，查看本月已入账支出明细');
 usage.hidden=plans.budget===null;
 if(plans.budget!==null){
  usage.max=plans.budget;usage.value=Math.min(spent,plans.budget);
  usage.setAttribute('aria-valuetext',`已用 ${Math.round(spent/plans.budget*100)}%，支出 ${planCurrency(spent)}，预算 ${planCurrency(plans.budget)}`);
 }
 const goal=plans.goals[0];
 $('budget-goal').hidden=!goal;$('wish-new').hidden=!!goal;
 if(goal){
  const percent=LedgerThemes.roundWishPercent(goal.saved/goal.target*100);
  $('wish-title').textContent=goal.name;$('wish-saved').textContent=planCurrency(goal.saved);
  $('wish-target').textContent='/ '+planCurrency(goal.target);$('wish-percent').textContent='已攒 '+percent+'%';
  $('wish-progress').value=Math.min(100,goal.saved/goal.target*100);
  $('wish-progress').setAttribute('aria-valuetext','已攒 '+planCurrency(goal.saved)+'，目标 '+planCurrency(goal.target));
  $('wish-deposit').onclick=()=>depositToGoal(goal);
 }
 const payment=plans.payments.find(row=>!row.paid),button=$('budget-next-payment');
 button.hidden=!payment;
 if(payment){
  button.querySelector('.budget-date small').textContent=Number(payment.due.slice(5,7))+'月';
  button.querySelector('.budget-date b').textContent=Number(payment.due.slice(8));
  button.querySelector('.budget-row-copy strong').textContent=payment.name;
  button.querySelector('.budget-row-value').textContent=planCurrency(payment.amount);
  button.onclick=()=>paymentDetail(payment);
 }
 $('budget-pending').querySelector('.budget-row-value').textContent=plans.reviewCount+' 笔';
 renderPlanList(plans);
}

function renderPlanList(plans) {
 renderActiveWishes(plans);
 const chosen=paymentMonth(),error=$('plan-payment-error');
 $('plan-month').querySelector('span').textContent=chosen.replace('-','年')+'月';
 $('plan-month').setAttribute('aria-label',chosen+'，选择缴费月份');
 try{
  let payments=plans.payments;
  if(chosen!==plans.month){
   const result=JSON.parse(native.planPaymentMonth(plans.book,chosen));
   if(!result.ok)throw Error(result.error);
   payments=result.payments;
  }
  error.hidden=true;
  renderPayments(payments);
 }catch(failure){
  $('plan-unpaid-empty').hidden=true;$('plan-payments').hidden=true;
  error.querySelector('span').textContent=failure.message;error.hidden=false;
 }
}

function planField(key,label,value='',type='text') {
 const attr=key==='amount'?'inputmode="decimal" maxlength="14"':type==='date'?'min="2000-01-01" max="2100-12-31"':'maxlength="40"';
 return LedgerThemes.component("life-home-plan-field", {key, label, type, attr, escapeText, value});
}

function planForm(title,action,fields,values,label='保存',afterSave=null) {
 const book=planOverview().book;
 showSheet(title,LedgerThemes.overlay("monthly-budget", {fields, label}));
 $('sheet').dataset.planBook=book;
 const form=$('sheet-content').querySelector('form'),submit=form.querySelector('[type="submit"]'),error=form.querySelector('[role="alert"]');
 form.onsubmit=e=>{
  e.preventDefault();
  if(submit.disabled)return;
  submit.disabled=true;error.hidden=true;
  const input={...values,...Object.fromEntries(new FormData(form)),book};
  try {
   const result=JSON.parse(native.savePlan(action,JSON.stringify(input)));
   if(!result.ok)throw Error(result.error);
  } catch(failure) {
   error.textContent=failure.message;error.hidden=false;submit.textContent='重试';submit.disabled=false;return;
  }
  closeSheet(false);
  if(afterSave)afterSave(input);
  refresh();remember();notify('已保存');
 };
}

function editBudget(event) {
 if(LedgerThemes.isExtended()){
  if(window.ThemeTwoBudget)window.ThemeTwoBudget.open(month,event?.currentTarget||null);
  else window.LedgerMonthlyBudget.open(month,Boolean(event?.detail>0));
  return;
 }
 const {budget}=planOverview();
 planForm('月预算','budget',planField('amount',Number(month.slice(5))+'月预算（元）',budget===null?'':planInputMoney(budget)),{month});
}

function showPlanReadFailure(title,message,retry) {
 showSheet(title,LedgerThemes.overlay("plan-read-error", {escapeText, message}));
 $('plan-read-retry').onclick=retry;
}

function showPendingBills(resume=null) {
 const rows=[];
 const content=$('sheet-content');
 function load(count,scrollTop,focusId){
  let result;
  try{
   do{
    result=JSON.parse(native.reviewRecords(month,rows.length));
    if(!result.ok)throw Error(result.error);
    rows.push(...result.records);
   }while(result.hasMore&&rows.length<count);
  }catch(error){showPlanReadFailure('待确认账单',error.message,()=>load(count,scrollTop,focusId));return}
  const list=rows.map(r=>LedgerThemes.component("life-home-list", {r, escapeText, localTime, planCurrency})).join('');
  showSheet('待确认账单',LedgerThemes.overlay("pending-bills", {list}));
  $('sheet').dataset.planBook=planOverview().book;
  for(const button of content.querySelectorAll('[data-review]'))button.onclick=()=>{
   const id=Number(button.dataset.review);
   openRecord(id,{trigger:button,summary:rows.find(r=>r.id===id),returnList:{type:'review',count:rows.length,scrollTop:content.scrollTop,focusId:id}});
  };
  if(result.hasMore){
   const more=document.createElement('button');more.type='button';more.className='load-more-records';more.textContent='加载更多';more.onclick=()=>load(rows.length+1,content.scrollTop);content.append(more);
  }
  content.scrollTop=scrollTop;
  if(focusId)content.querySelector(`[data-review="${focusId}"]`)?.focus({preventScroll:true});
 }
 load(resume?.count??0,resume?.scrollTop??0,resume?.focusId);
}
