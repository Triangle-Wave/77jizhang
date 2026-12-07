'use strict';
window.LedgerEmailAuth=(()=>{
 const EMAIL_RE=/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;
 const channels={};
 let seq=0;
 function normalizeEmail(raw){return String(raw||'').trim().toLowerCase()}
 function validateEmail(raw){
  const email=normalizeEmail(raw);
  if(!email||email.length>254||/\s/.test(email)||!EMAIL_RE.test(email))return {ok:false,error:'请输入有效的邮箱地址'};
  const [local,domain]=email.split('@');
  if(!local||local.length>64||local.startsWith('.')||local.endsWith('.')||local.includes('..'))return {ok:false,error:'请输入有效的邮箱地址'};
  if(domain==='users.huiming.app'||domain.endsWith('.users.huiming.app'))return {ok:false,error:'请使用真实邮箱地址'};
  return {ok:true,email};
 }
 function ensureChannel(purpose){
  if(!channels[purpose])channels[purpose]={sending:false,until:0,timer:null,reqId:'',ui:null};
  return channels[purpose];
 }
 function syncButton(purpose){
  const ch=ensureChannel(purpose);
  const btn=ch.ui?.button;
  if(!btn||!btn.isConnected)return;
  const remain=Math.max(0,Math.ceil((ch.until-Date.now())/1000));
  if(ch.sending){
   btn.dataset.codeLocked='1';
   btn.disabled=true;
   btn.textContent='发送中…';
  }else if(remain>0){
   btn.dataset.codeLocked='1';
   btn.disabled=true;
   btn.textContent=`${remain}s 后重发`;
  }else{
   delete btn.dataset.codeLocked;
   btn.disabled=false;
   btn.textContent='获取验证码';
  }
 }
 function startCountdown(purpose,seconds){
  const ch=ensureChannel(purpose);
  const secs=Math.max(1,Number(seconds)||60);
  ch.until=Date.now()+secs*1000;
  if(ch.timer)clearInterval(ch.timer);
  syncButton(purpose);
  ch.timer=setInterval(()=>{
   if(Date.now()>=ch.until){
    clearInterval(ch.timer);ch.timer=null;ch.until=0;
   }
   syncButton(purpose);
  },500);
 }
 function bind(purpose,ui){
  const ch=ensureChannel(purpose);
  ch.ui=ui;
  syncButton(purpose);
 }
 function sendCode(purpose,{emailInput,codeInput,button,hintEl,errorEl}){
  const ch=ensureChannel(purpose);
  ch.ui={button,hintEl,errorEl,codeInput};
  if(ch.sending||Date.now()<ch.until)return;
  if(errorEl)errorEl.textContent='';
  if(hintEl)hintEl.textContent='';
  const check=validateEmail(emailInput?.value);
  if(!check.ok){
   if(errorEl)errorEl.textContent=check.error;
   emailInput?.focus();
   return;
  }
  if(!native?.sendEmailAuthCode){
   if(errorEl)errorEl.textContent='请在 Android 应用中获取邮箱验证码';
   return;
  }
  ch.sending=true;
  ch.reqId=`${performance.timeOrigin}:${++seq}`;
  syncButton(purpose);
  let res;
  try{
   res=JSON.parse(native.sendEmailAuthCode(ch.reqId,JSON.stringify({email:check.email,purpose})));
  }catch(_){
   res={ok:false,error:'验证码请求失败，请重试'};
  }
  if(!res?.ok){
   ch.sending=false;
   syncButton(purpose);
   if(errorEl)errorEl.textContent=res?.error||'验证码请求失败，请重试';
  }
 }
 function onCodeResult(result){
  if(!result)return;
  const purpose=result.purpose||'register';
  const ch=ensureChannel(purpose);
  if(result.requestId&&ch.reqId&&result.requestId!==ch.reqId)return;
  ch.sending=false;
  const ui=ch.ui||{};
  if(result.ok){
   startCountdown(purpose,result.countdown||60);
   if(ui.errorEl&&ui.errorEl.isConnected)ui.errorEl.textContent='';
   if(ui.hintEl&&ui.hintEl.isConnected)ui.hintEl.textContent=`验证码已发送，${result.expiresMinutes||15} 分钟内有效`;
   if(ui.codeInput&&ui.codeInput.isConnected)ui.codeInput.focus();
  }else{
   if(Number(result.retryAfter)>0)startCountdown(purpose,Number(result.retryAfter));
   else syncButton(purpose);
   if(ui.hintEl&&ui.hintEl.isConnected)ui.hintEl.textContent='';
   if(ui.errorEl&&ui.errorEl.isConnected)ui.errorEl.textContent=result.error||'验证码发送失败，请稍后重试';
  }
 }
 return {normalizeEmail,validateEmail,bind,sendCode,onCodeResult,isCodeLocked:btn=>btn?.dataset?.codeLocked==='1'};
})();

window.CloudAccount=(()=>{
 let state=native?JSON.parse(native.cloudState()):null,view='',selectedConflict='';
 function renderEntry(){
  if(!state)return;
  $('profile-user').textContent=state.loggedIn?(state.email||state.username):'未登录';
  $('profile-account-action').textContent=!state.loggedIn?'去登录':state.needsLink?'连接账本':'查看同步';
 }
 function request(action,data={},host=$('sheet-content')){
  const result=JSON.parse(native.cloudAction(action,JSON.stringify(data)));
  if(!result.ok){host.querySelector('[role="alert"]').textContent=result.error;return}
  for(const button of host.querySelectorAll('button'))button.disabled=true;
 }
 function show(){
  if(!native){notify('请在 Android 应用中使用账号与同步');return}
  state=JSON.parse(native.cloudState());renderEntry();
  if(!state.loggedIn){auth();return}
  window.AccountProfile.open(state);
 }
 function auth(register=false){
  view=register?'register':'login';
  window.LedgerFirstUse?.clearPausedSheet?.();
  closeSheet(false);
  const form=register?LedgerFirstUse.register():LedgerFirstUse.login();
  const emailEl=form.elements.email,password=form.elements.password,codeEl=form.elements.code||null,agreeEl=form.elements.agreeLegal||null;
  const knownEmail=state?.email||(LedgerEmailAuth.validateEmail(state?.username).ok?state.username:'');
  if(!emailEl.value&&!register&&knownEmail)emailEl.value=knownEmail;
  const error=form.querySelector('[role="alert"]'),eye=form.querySelector('[aria-pressed]');
  const hint=form.querySelector('.entry-hint');
  const sendBtn=register?$('entry-reg-send-code'):null;
  if(sendBtn){
   LedgerEmailAuth.bind('register',{button:sendBtn,hintEl:hint,errorEl:error,codeInput:codeEl});
   sendBtn.onclick=()=>LedgerEmailAuth.sendCode('register',{emailInput:emailEl,codeInput:codeEl,button:sendBtn,hintEl:hint,errorEl:error});
  }
  if(codeEl){
   codeEl.oninput=()=>{
    const digits=codeEl.value.replace(/\D/g,'').slice(0,6);
    if(codeEl.value!==digits)codeEl.value=digits;
    error.textContent='';
   };
  }
  if(agreeEl){
   agreeEl.onchange=()=>{if(agreeEl.checked)error.textContent=''};
  }
  emailEl.oninput=()=>{error.textContent=''};
  reflectSheetState(form);
  form.onsubmit=event=>{
   event.preventDefault();
   if(state.busy)return;
   error.textContent='';
   const emailCheck=LedgerEmailAuth.validateEmail(emailEl.value);
   if(!emailCheck.ok){error.textContent=emailCheck.error;emailEl.focus();return}
   if(register){
    const code=String(codeEl?.value||'').trim();
    if(!/^[0-9]{6}$/.test(code)){error.textContent='请输入 6 位数字验证码';codeEl?.focus();return}
   }
   if(password.value.length<7||password.value.length>128){error.textContent='密码需为 7 至 128 位';password.focus();return}
   if(register&&agreeEl&&!agreeEl.checked){
    error.textContent='请先阅读并勾选同意《用户协议》与《隐私政策》';
    agreeEl.focus();
    return;
   }
   const payload=register
    ?{email:emailCheck.email,code:String(codeEl.value||'').trim(),password:password.value}
    :{email:emailCheck.email,password:password.value};
   request(register?'register':'login',payload,form);
  };
  if(eye){
   eye.onclick=()=>{
    const shown=password.type==='password';password.type=shown?'text':'password';
    eye.setAttribute('aria-pressed',String(shown));
    eye.setAttribute('aria-label',shown?'隐藏密码':'显示密码');
    const icon=eye.querySelector('i');
    if(icon)icon.className='fa-regular '+(shown?'fa-eye-slash':'fa-eye');
   };
  }
  const switchBtn=$('entry-auth-switch');
  if(switchBtn)switchBtn.onclick=()=>auth(!register);
  if(!register){
   const forgotBtn=$('entry-forgot-password');
   if(forgotBtn)forgotBtn.onclick=()=>{
    const check=LedgerEmailAuth.validateEmail(emailEl.value);
    window.LedgerRecovery.openForgotPassword(check.ok?check.email:'');
   };
  }
 }
 function reflectSheetState(host=$('sheet-content')){
  host.querySelector('[role="alert"]').textContent=state.error||'';
  for(const button of host.querySelectorAll('button')){
   button.disabled=!!state.busy||LedgerEmailAuth.isCodeLocked(button);
  }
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
  window.ThemeTwoDataPrivacy?.onCloudState?.(next);
  if(previous?.activeUser!==state.activeUser){viewKey='';records=[];recognitionTasks=[];draft=null;$('delete-undo')?.remove();clearTimeout(undoTimer);refresh()}
  if(page==='account-profile'&&!state.loggedIn){
   window.AccountProfile.back();
   if(state.error)notify(state.error);
   window.LedgerRecovery?.onCloudState(next);
   window.LedgerSupport?.onCloudState(next);
   return;
  }
  const form=(LedgerFirstUse.authForm?LedgerFirstUse.authForm():LedgerFirstUse.loginForm())||($('sheet').open?$('sheet-content').querySelector('#account-form'):null);
  const signedIn=state.loggedIn&&!state.busy;
  const authWasRegister=view==='register';
  const firstOutcome=signedIn&&form?LedgerFirstUse.signedIn({state,register:authWasRegister}):false;
  const firstLogin=Boolean(firstOutcome);
  if(form&&signedIn){
   view='';
   if(page==='vip-plans'){closeSheet(false);window.LedgerVip?.onAuthCompletedOnPlans?.()}
   else if(firstOutcome==='resume-theme'){closeSheet(false);LedgerFirstUse.resumeThemeAfterAuth?.(state)}
   else if(firstLogin&&!state.needsLink&&!state.error){closeSheet(false);go('home',null,false)}
   else {closeSheet(false);window.AccountProfile.open(state);if(firstLogin&&state.needsLink)showLink()}
  }else if(form)reflectSheetState(form);
  else if($('sheet').open&&$('cloud-error')){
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
 LedgerFirstUse.start(state);
 return {show,showLogin:()=>auth(),update,showLink,showConflicts,showSignOut};
})();
