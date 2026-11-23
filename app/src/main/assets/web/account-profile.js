'use strict';

window.AccountProfile=(()=>{
 let account=native?JSON.parse(native.cloudState()):null;
 let sequence=0,requestId='',billCount=null,countError='';
 const countFormat=new Intl.NumberFormat('zh-CN');
 const connected=()=>account.loggedIn&&!account.needsLink;
 const dayNumber=date=>Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())/86400000;

 function lastSyncLabel(time){
  const local=localTime(time),clock=local.slice(11);
  return local.slice(0,10)===localTime(Date.now()).slice(0,10)?'今天 '+clock:local.replace('T',' ');
 }

 function render(){
  if(page!=='account-profile'||!account.loggedIn)return;
  $('account-profile-name').textContent=account.username;
  $('account-profile-device').textContent=account.deviceName;
  const registered=new Date(account.registeredAt||'');
  const age=$('account-profile-age'),validDate=Number.isFinite(registered.getTime());
  age.hidden=!validDate;
  if(validDate){
   const days=Math.max(0,dayNumber(new Date())-dayNumber(registered));
   age.textContent=days?'已加入 '+days+' 天':'今天加入';
  }
  const pendingConflict=account.conflicts.length>0;
  const syncStatus=account.needsLink?'账本未连接':
   account.busy?'正在同步…':
   pendingConflict?'等待处理同步冲突':
   account.lastSynced?'上次成功同步：'+lastSyncLabel(account.lastSynced):'尚未同步';
  $('account-profile-sync-status').textContent=syncStatus;
  const syncError=$('account-profile-sync-error');
  syncError.textContent=!account.busy&&!pendingConflict?account.error:'';
  syncError.hidden=!syncError.textContent;
  $('account-profile-cloud-check').toggleAttribute('hidden',!connected()||account.busy||
   !account.lastSynced||!!account.error||pendingConflict);

  const action=account.needsLink?'连接账本':pendingConflict?'处理冲突':
   account.busy?'同步中':account.error?'重试同步':countError?'重试':'同步';
  $('account-profile-action-label').textContent=action;
  const button=$('account-profile-sync');
  button.setAttribute('aria-label',action);
  button.disabled=account.busy;
  $('account-profile-logout').disabled=account.busy;
  $('account-profile-stat').hidden=!connected();
  $('account-profile-count-loading').hidden=!requestId;
  $('account-profile-count-line').hidden=billCount===null||!!requestId;
  if(billCount!==null)$('account-profile-count').textContent=countFormat.format(billCount);
  const error=$('account-profile-count-error');
  error.textContent=countError;
  error.hidden=!countError;
  window.LedgerRecovery?.renderProfileRecovery();
 }

 function loadCount(){
  billCount=null;countError='';
  requestId=performance.timeOrigin+':'+(++sequence);
  render();
  native.requestProfileBillCount(requestId);
 }

 function receive(result){
  if(result.requestId!==requestId||page!=='account-profile'||!connected())return;
  if(result.ok&&result.accountId!==account.accountId)return;
  requestId='';
  if(result.ok)billCount=result.count;
  else countError=result.error;
  render();
 }

 function update(next){
  const previous=account;account=next;
  const changed=next.accountId!==previous?.accountId||next.needsLink!==previous?.needsLink;
  if(changed){requestId='';billCount=null;countError=''}
  if(page!=='account-profile'||!next.loggedIn)return;
  if(changed)window.LedgerRecovery?.loadStatus();
  if(connected()&&(changed||next.lastSynced!==previous.lastSynced))loadCount();
  else render();
 }

 function open(state){
  account=state;
  go('account-profile');
  $('account-profile').scrollTop=0;
  $('account-profile-title').focus({preventScroll:true});
 }

 function back(){
  if(page!=='account-profile')return false;
  go('settings');$('cloud-account').focus({preventScroll:true});
  return true;
 }

 function pageChanged(next){
  if(next!=='account-profile')return;
  if(!account?.loggedIn){back();return}
  window.LedgerRecovery?.loadStatus();
  if(connected())loadCount();
  else render();
 }

 $('account-profile-back').onclick=back;
 $('account-profile-vip').onclick=()=>window.LedgerVip.openFromAccountProfile();
 $('account-profile-logout').onclick=()=>window.CloudAccount.showSignOut();
 $('account-profile-sync').onclick=event=>{
  if(account.needsLink){window.CloudAccount.showLink();return}
  if(account.conflicts.length){window.CloudAccount.showConflicts();return}
  if(countError&&!account.error){loadCount();return}
  const button=event.currentTarget;
  button.disabled=true;
  const result=JSON.parse(native.cloudAction('sync','{}'));
  if(!result.ok){button.disabled=false;notify(result.error)}
 };

 return {open,back,pageChanged,update,receive};
})();
