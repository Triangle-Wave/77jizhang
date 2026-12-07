'use strict';

window.AccountProfile=(()=>{
 let account=native?JSON.parse(native.cloudState()):null;
 let sequence=0,requestId='',billCount=null,countError='',deleteReqId='',deletingAccount=false;
 const countFormat=new Intl.NumberFormat('zh-CN');
 const connected=()=>account.loggedIn&&!account.needsLink;
 const dayNumber=date=>Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())/86400000;

 function lastSyncLabel(time){
  const local=localTime(time),clock=local.slice(11);
  return local.slice(0,10)===localTime(Date.now()).slice(0,10)?'今天 '+clock:local.replace('T',' ');
 }

 function render(){
  if(page!=='account-profile'||!account.loggedIn)return;
  $('account-profile-name').textContent=account.email||account.username;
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
  let quotaBanner=$('account-media-quota-banner');
  if(!quotaBanner&&$('account-profile-stat')){
   quotaBanner=document.createElement('button');
   quotaBanner.type='button';
   quotaBanner.id='account-media-quota-banner';
   quotaBanner.className='account-media-quota-banner';
   $('account-profile-stat').insertAdjacentElement('afterend',quotaBanner);
  }
  if(quotaBanner){
   if(!connected()){
    quotaBanner.hidden=true;
   }else{
    const used=Number(account.cloudMediaUsed||0);
    const limit=Number(account.cloudMediaLimit||(account.vipActive?5000:50));
    const reached=Boolean(account.cloudMediaQuotaReached)||(!account.vipActive&&used>=50);
    quotaBanner.hidden=false;
    quotaBanner.classList.toggle('is-ok',!reached);
    quotaBanner.innerHTML=reached
     ?`<span><strong>云端原图配额已满（${used}/${limit} 张）</strong><br/>账单文字照常安全同步，本机原图完整保留；解锁 VIP 扩容至 5,000 张并自动补传</span><span>扩容 ›</span>`
     :`<span>云端原图存储：<strong class="tabular-nums">${used} / ${limit.toLocaleString('en-US')} 张</strong></span><span>${account.vipActive?'VIP 专属':'了解扩容 ›'}</span>`;
    quotaBanner.onclick=()=>window.LedgerVip?.openPaywallSheet?.({
     perk:'cloud_media_quota',
     previewNote:`当前账号云端原图已使用 ${used} / ${limit} 张。本机原图永久保留不限张数，升级 VIP 可享 5,000 张高清云同步。`,
     origin:'account-profile',
    });
   }
  }
  window.LedgerRecovery?.renderProfileRecovery();
  let deleteBtn=$('account-profile-delete-account');
  if(!deleteBtn&&$('account-profile-logout')){
   const wrap=document.createElement('div');
   wrap.className='account-delete-entry-wrap';
   deleteBtn=document.createElement('button');
   deleteBtn.type='button';
   deleteBtn.id='account-profile-delete-account';
   deleteBtn.textContent='注销云端账号';
   deleteBtn.onclick=openDeleteAccountSheet;
   wrap.append(deleteBtn);
   $('account-profile-logout').insertAdjacentElement('afterend',wrap);
  }
  if(deleteBtn)deleteBtn.disabled=account.busy||deletingAccount;
 }

 function openDeleteAccountSheet(){
  if(!account?.loggedIn||account.busy||deletingAccount)return;
  const label=escapeText(account.email||account.username||'当前账号');
  showSheet('注销云端账号',`
   <form class="del-acc-sheet" id="delete-account-form" novalidate>
    <div class="del-acc-warn">
     <strong>不可恢复操作：</strong>注销后将立即永久删除账号 <strong>${label}</strong> 及全部云端账单、云端原图与心愿照、共享账本关系及 VIP 权益。
    </div>
    <div class="del-acc-safe">
     手机本地离线账单、账户与分类将继续保留在本设备中，不会丢失。
    </div>
    <div class="del-acc-field">
     <label for="delete-account-password">输入当前登录密码确认注销</label>
     <input id="delete-account-password" name="password" type="password" placeholder="当前登录密码" autocomplete="current-password" maxlength="128" required/>
    </div>
    <p class="del-acc-error" id="delete-account-error" role="alert"></p>
    <div class="del-acc-actions">
     <button type="button" class="del-acc-cancel" id="delete-account-cancel">再想想</button>
     <button type="submit" class="del-acc-confirm" id="delete-account-submit">确认永久注销</button>
    </div>
   </form>
  `);
  const form=$('delete-account-form');
  const pwdEl=$('delete-account-password');
  const errEl=$('delete-account-error');
  const cancelBtn=$('delete-account-cancel');
  const submitBtn=$('delete-account-submit');
  if(cancelBtn)cancelBtn.onclick=()=>{if(!deletingAccount)closeSheet()};
  if(pwdEl)pwdEl.oninput=()=>{if(errEl)errEl.textContent=''};
  if(form){
   form.onsubmit=ev=>{
    ev.preventDefault();
    if(deletingAccount)return;
    const pwd=String(pwdEl?.value||'');
    if(!pwd){if(errEl)errEl.textContent='请输入当前登录密码以确认注销';pwdEl?.focus();return}
    if(!native?.deleteCloudAccount){if(errEl)errEl.textContent='当前环境不支持注销云端账号';return}
    deletingAccount=true;
    deleteReqId=`del:${Date.now()}:${++sequence}`;
    if(errEl)errEl.textContent='';
    if(cancelBtn)cancelBtn.disabled=true;
    if(submitBtn){submitBtn.disabled=true;submitBtn.textContent='正在注销…'}
    let res;
    try{
     res=JSON.parse(native.deleteCloudAccount(deleteReqId,JSON.stringify({password:pwd})));
    }catch(_){
     res={ok:false,error:'注销请求失败，请重试'};
    }
    if(!res?.ok){
     deletingAccount=false;
     if(cancelBtn)cancelBtn.disabled=false;
     if(submitBtn){submitBtn.disabled=false;submitBtn.textContent='确认永久注销'}
     if(errEl)errEl.textContent=res?.error||'注销请求失败';
    }
   };
  }
 }

 function onDeleteAccountResult(result){
  if(!result||(result.requestId&&deleteReqId&&result.requestId!==deleteReqId))return;
  deletingAccount=false;
  deleteReqId='';
  if(result.ok){
   closeSheet();
   if(page==='account-profile')go('settings');
   notify('云端账号已永久注销，本机离线账单已保留');
   return;
  }
  const cancelBtn=$('delete-account-cancel');
  const submitBtn=$('delete-account-submit');
  const errEl=$('delete-account-error');
  if(cancelBtn)cancelBtn.disabled=false;
  if(submitBtn){submitBtn.disabled=false;submitBtn.textContent='确认永久注销'}
  if(errEl)errEl.textContent=result.error||'注销失败，请核对登录密码后重试';
  else notify(result.error||'注销失败，请核对登录密码后重试');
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

 return {open,back,pageChanged,update,receive,onDeleteAccountResult};
})();
