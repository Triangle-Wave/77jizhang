'use strict';
window.CloudAccount=(()=>{
 let state=native?JSON.parse(native.cloudState()):null,view='',register=false,selectedConflict='';
 function renderEntry(){
  if(!state)return;
  $('profile-user').textContent=state.loggedIn?state.username:'未登录';
  $('profile-account-action').textContent=!state.loggedIn?'去登录':state.needsLink?'连接账本':'查看同步';
 }
 function request(action,data={}){
  const result=JSON.parse(native.cloudAction(action,JSON.stringify(data)));
  if(!result.ok){$('cloud-error').textContent=result.error;return}
  for(const button of $('sheet-content').querySelectorAll('button'))button.disabled=true;
 }
 function show(){
  if(!native){notify('请在 Android 应用中使用账号与同步');return}
  state=JSON.parse(native.cloudState());renderEntry();
  if(!state.loggedIn){register=false;auth();return}
  window.AccountProfile.open(state);
 }
 function auth(){
  view='auth';
  showSheet(register?'注册账号':'登录账号',LedgerThemes.overlay("login-register", {register}));
  $('cloud-username').value=state.username||'';
  $('cloud-error').textContent=state.error||'';
  $('account-form').onsubmit=event=>{
   event.preventDefault();
   if(state.busy)return;
   $('cloud-error').textContent='';
   request(register?'register':'login',{username:$('cloud-username').value.trim(),password:$('cloud-password').value});
  };
  $('cloud-show-password').onclick=()=>{const input=$('cloud-password'),shown=input.type==='password';input.type=shown?'text':'password';$('cloud-show-password').textContent=shown?'隐藏密码':'显示密码';$('cloud-show-password').setAttribute('aria-pressed',String(shown))};
  $('cloud-auth-switch').onclick=()=>{register=!register;auth()};
  if($('cloud-forgot-password'))$('cloud-forgot-password').onclick=()=>{view='';window.LedgerRecovery?.openForgotPassword($('cloud-username').value.trim())};
 }
 function reflectSheetState(){
  $('cloud-error').textContent=state.error||'';
  for(const button of $('sheet-content').querySelectorAll('button'))button.disabled=!!state.busy;
 }
 function showLink(){
  view='connect';
  showSheet('连接账本',LedgerThemes.overlay("attach-book", {escapeText, state}));
  $('cloud-download').onclick=()=>request('connect',{importLocal:false});
  $('cloud-connect').onclick=()=>request('connect',{importLocal:true});
  reflectSheetState();
 }
 function showConflicts(){
  view='conflicts';
  const conflicts=state.conflicts.map(item=>LedgerThemes.component("cloud-conflicts", {escapeText, item})).join('');
  showSheet('同步冲突',LedgerThemes.overlay("conflict-list", {conflicts}));
  for(const button of $('sheet-content').querySelectorAll('[data-cloud-conflict]'))button.onclick=()=>showConflict(button.dataset.cloudConflict);
  reflectSheetState();
 }
 function showSignOut(){
  view='logout';showSheet('退出登录？',LedgerThemes.overlay("logout"));
  $('cloud-cancel').onclick=()=>closeSheet();$('cloud-logout').onclick=()=>request('logout');
 }
 function showConflict(id){
  view='conflict';selectedConflict=id;const item=state.conflicts.find(item=>item.id===id);
  const details=data=>{
   if(!data)return '已删除';
   if(item.kind==='category')return escapeText(`${data.direction==='INCOME'?'收入':'支出'} · ${data.name}`);
   if(item.kind==='ledger_book'){
    const budgetText=typeof data.totalBudgetCents==='number'&&data.totalBudgetCents>0?` · 总预算 ¥${money(data.totalBudgetCents)}`:'';
    return escapeText(`${data.name}${budgetText}`);
   }
   if(item.kind==='merchant_rule')return escapeText(`${data.matchMode==='CONTAINS'?'包含 ':''}${data.merchantName||data.merchantKey} → 默认归类「${data.category}」${data.autoTag?` · #${data.autoTag}`:''}${data.autoReimburse?' · 自动待报销':''}`);
   if(item.kind==='installment_plan')return escapeText(`分期 ${data.periods} 期 · 总额 ¥${money(data.totalCents)} · 起始 ${data.startMonth}${data.feePerPeriodCents?` · 每期手续费 ¥${money(data.feePerPeriodCents)}`:''}`);
   if(item.kind==='credit_card_cycle')return escapeText(`每月 ${data.statementDay} 日账单日 · ${data.dueMode==='DAYS_AFTER'?`账单日后 ${data.dueDay} 天`:`每月 ${data.dueDay} 日`}还款 · ${data.remindDaysBefore?`提前 ${data.remindDaysBefore} 天`:'当天'}提醒`);
   if(item.kind==='monthly_budget'){
    const bookLabel=data.bookUid?'专项账本':'日常账本';
    const flags=[data.carryForward?'按月结转':'',data.warnAt80?'80% 预警':''].filter(Boolean).join(' · ');
    const limitEntries=Object.entries(data.limits||{});
    const limitLine=limitEntries.length?`<br/>分类限额：${limitEntries.map(([k,v])=>`${escapeText(k)} ¥${money(v)}`).join('、')}`:'';
    return `${escapeText(bookLabel)} · ${escapeText(data.month)}<br/>月预算 ¥${money(data.amountCents)}${flags?`<br/>${escapeText(flags)}`:''}${limitLine}`;
   }
   if(item.kind==='account')return LedgerThemes.component("cloud-details", {escapeText, data, money});
   if(item.kind==='savings_goal'){
    const mode=data.mode==='FIXED'?`每月 ${data.installmentDay} 日存 ¥${money(data.installmentAmount)}`:'自由存';
    const icon={pig:'小猪',travel:'旅行',camera:'相机',gift:'礼物',laptop:'电脑'}[data.icon];
    return LedgerThemes.component("cloud-details-2", {escapeText, data, money, icon, mode});
   }
   if(item.kind==='payment_plan'){
    const cycleMap={ONCE:'单次',WEEKLY:'每周',MONTHLY:'每月',QUARTERLY:'每季',YEARLY:'每年'};
    const cCode=data.cycle||(data.repeat?'MONTHLY':'ONCE');
    const cycle=cCode==='ONCE'?`单次 · ${escapeText(data.starts)}`:cCode==='WEEKLY'?`自 ${escapeText(data.starts)} 起每周`:`自 ${escapeText(data.starts.slice(0,7))} 起${cycleMap[cCode]||'每月'} ${data.day} 日`;
    const reminder=data.remindDays===null?'不提醒':`${data.remindDays?'提前 '+data.remindDays+' 天':'到期当天'} ${escapeText(data.remindAt)}`;
    const account=data.accountUid?planAssets().find(asset=>asset.uid===data.accountUid)?.name||'资产不可用':'不关联';
    return LedgerThemes.component("cloud-details-3", {escapeText, data, money, paymentKinds, cycle, reminder, account});
   }
   const r=data.record;
   return LedgerThemes.component("cloud-details-4", {escapeText, r, money, localTime, data});
  };
  showSheet('处理同步冲突',LedgerThemes.overlay("conflict-resolution", {details, item}));
  reflectSheetState();
  $('cloud-remote').onclick=()=>request('resolve',{id,keepLocal:false});$('cloud-local').onclick=()=>request('resolve',{id,keepLocal:true});$('cloud-back').onclick=showConflicts;
 }
 function update(next){
  const previous=state;state=next;renderEntry();
  window.LedgerVip?.accountChanged(next);
  window.AccountProfile?.update(next);
  if(previous?.activeUser!==state.activeUser){viewKey='';records=[];recognitionTasks=[];draft=null;$('delete-undo')?.remove();clearTimeout(undoTimer);refresh()}
  if(page==='account-profile'&&!state.loggedIn){
   window.AccountProfile.back();
   if(state.error)notify(state.error);
   window.LedgerRecovery?.onCloudState(next);
   window.LedgerSupport?.onCloudState(next);
   return;
  }
  if($('sheet').open&&$('cloud-error')){
   if(view==='auth'&&state.loggedIn&&!state.busy){
    view='';
    if(page==='vip-plans'){closeSheet(false);window.LedgerVip?.onAuthCompletedOnPlans?.()}
    else window.AccountProfile.open(state);
    window.LedgerRecovery?.onCloudState(next);
    window.LedgerSupport?.onCloudState(next);
    return;
   }
   if(view==='connect'&&!state.needsLink&&!state.busy){closeSheet();window.LedgerRecovery?.onCloudState(next);window.LedgerSupport?.onCloudState(next);return}
   if((view==='conflict'||view==='conflicts')&&!state.busy){
    if(!state.conflicts.length){closeSheet();window.LedgerRecovery?.onCloudState(next);window.LedgerSupport?.onCloudState(next);return}
    if(view==='conflict'&&state.conflicts.some(item=>item.id===selectedConflict))showConflict(selectedConflict);
    else showConflicts();
    window.LedgerRecovery?.onCloudState(next);
    window.LedgerSupport?.onCloudState(next);
    return;
   }
   reflectSheetState();
  }
  window.LedgerRecovery?.onCloudState(next);
  window.LedgerSupport?.onCloudState(next);
 }
 renderEntry();$('cloud-account').onclick=show;
 return {show,showLogin:()=>{register=false;auth()},update,showLink,showConflicts,showSignOut};
})();
