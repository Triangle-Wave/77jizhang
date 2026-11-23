'use strict';

window.LedgerVip=(()=>{
 const offers={
  monthly:{name:'月度 VIP',unit:'首月',duration:'1 个月'},
  yearly:{name:'年度 VIP',unit:'年',duration:'1 年'},
  lifetime:{name:'终身 VIP',unit:'',duration:'终身有效'},
 };
 const statusText={guest:'未登录',ordinary:'未开通 VIP',expired:'VIP 已到期',revoked:'VIP 已撤销',active:'VIP 有效'};
 const priceFormat=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2});
 const track=$('vip-plan-track');
 const ribbon=$('profile-vip');
 let account=native?JSON.parse(native.cloudState()):null;
 let overview=null,requestId='',sequence=0,fromBenefits=false,selected='yearly',entryPage='settings';
 let redeemRequestId='',redeeming=false;
 let trialRequestId='',claimingTrial=false,pendingPostLogin='';
 const isVipPage=id=>id==='vip-benefits'||id==='vip-plans';
 const formatPrice=cents=>priceFormat.format(cents/100);
 const planUnit=plan=>plan.code==='monthly'&&plan.renewalPriceCents===null?'月':offers[plan.code].unit;
 const active=()=>overview?.status==='active';

 function remainingDaysCn(expiresOn){
  if(!expiresOn)return null;
  const todayCn=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const endMs=Date.parse(expiresOn+'T00:00:00Z');
  const nowMs=Date.parse(todayCn+'T00:00:00Z');
  if(!Number.isFinite(endMs)||!Number.isFinite(nowMs))return null;
  return Math.round((endMs-nowMs)/86400000);
 }
 function renderRibbon(){
  let label;
  if(overview?.status==='active'){
   label=overview.membership?.isTrial?'7 天体验会员':'有效会员';
  }else if(overview?.status){
   label=({expired:'已到期',revoked:'已撤销',ordinary:'普通用户',guest:'未登录'})[overview.status]??'会员';
  }else if(account?.loggedIn){
   label=account.vipActive?(account.vipIsTrial?'7 天体验会员':'有效会员'):'会员';
  }else{
   label='未登录';
  }
  $('profile-vip-label').textContent=label;
  ribbon.setAttribute('aria-label',active()?'查看 VIP 专属特权':'查看 VIP');
 }
 function stateView(status,message=''){
  if(!isVipPage(page))return;
  const screen=$(page);
  screen.querySelector('.vip-loading').textContent=status==='loading'?'正在读取会员信息…':'';
  const error=screen.querySelector('.vip-error');
  error.hidden=status!=='error';
  error.querySelector('p').textContent=message;
  screen.querySelector('.vip-body').hidden=status!=='ready';
  screen.setAttribute('aria-busy',String(status==='loading'));
 }
 function load(){
  stateView('loading');
  if(!native?.requestVipOverview){
   stateView('error','无法读取会员信息');
   return;
  }
  requestId=`${performance.timeOrigin}:${++sequence}`;
  native.requestVipOverview(requestId);
 }
 function snapMidpoint(){
  return (track.clientWidth+parseFloat(getComputedStyle(track).scrollPaddingInlineStart))/2;
 }
 function centerSelected(){
  const choice=track.querySelector('input:checked').parentElement;
  track.scrollTo({left:choice.offsetLeft+choice.offsetWidth/2-snapMidpoint(),behavior:'instant'});
 }
 function renderSelected(){
  const plan=overview.plans.find(candidate=>candidate.code===selected);
  const unit=planUnit(plan);
  $('vip-purchase-price').textContent=`¥${formatPrice(plan.priceCents)}${unit?`/${unit}`:''}`;
 }
 function selectVisiblePlan(){
  if(page!=='vip-plans'||!track.clientWidth||!track.children.length)return;
  const middle=track.scrollLeft+snapMidpoint();
  const distance=card=>Math.abs(card.offsetLeft+card.offsetWidth/2-middle);
  const closest=[...track.children].reduce((a,b)=>distance(b)<distance(a)?b:a);
  const input=closest.querySelector('input');
  if(input.value===selected)return;
  input.checked=true;
  selected=input.value;
  renderSelected();
 }
 function hasChannelGuide(){
  const guide=overview?.channelGuide;
  return Boolean(guide&&guide.enabled&&String(guide.body||'').trim());
 }
 function openChannelGuide(){
  const guide=overview?.channelGuide;
  if(!guide?.enabled||!String(guide.body||'').trim())return;
  const title=String(guide.title||'').trim()||'获取兑换码指引';
  const bodyText=String(guide.body||'').trim();
  const copyValue=String(guide.copyValue||'').trim();
  const copyLabel=String(guide.copyLabel||'').trim()||'一键复制';
  showSheet(title,`
   <div class="vip-channel-sheet">
    <p class="vip-channel-body">${escapeText(bodyText)}</p>
    ${copyValue?`<div class="vip-channel-copy-box">
     <code id="vip-channel-copy-code">${escapeText(copyValue)}</code>
     <button type="button" class="vip-channel-copy-btn" id="vip-channel-copy-btn">${escapeText(copyLabel)}</button>
    </div>`:''}
    <div class="sheet-actions">
     <button type="button" id="vip-channel-close">我知道了</button>
     <button type="button" class="primary" id="vip-channel-go-redeem">去填兑换码</button>
    </div>
   </div>
  `,'vip-channel');
  if(copyValue&&$('vip-channel-copy-btn')){
   $('vip-channel-copy-btn').onclick=()=>{
    if(native?.copyText&&native.copyText(title,copyValue)){
     notify('已复制到剪贴板');
    }else if(navigator.clipboard?.writeText){
     navigator.clipboard.writeText(copyValue).then(()=>notify('已复制到剪贴板')).catch(()=>notify('请长按内容复制'));
    }else{
     notify('请长按内容复制');
    }
   };
  }
  $('vip-channel-close').onclick=()=>closeSheet();
  $('vip-channel-go-redeem').onclick=()=>openRedeem();
 }
 function render(){
  if(!isVipPage(page)||!overview)return;
  stateView('ready');
  const showGuide=hasChannelGuide();
  if(page==='vip-benefits'){
   const member=overview.membership;
   const isTrial=Boolean(member?.isTrial);
   $('vip-current-plan').textContent=isTrial?'7 天体验会员':offers[member.planCode].name;
   $('vip-card-username').textContent=account.username;
   $('vip-card-expiry').textContent=member.expiresOn===null?'终身有效':`${member.expiresOn} 到期`;
   $('vip-benefits-redeem').hidden=member.expiresOn===null;
   if($('vip-benefits-channel-guide'))$('vip-benefits-channel-guide').hidden=!showGuide;
   const trialBanner=$('vip-trial-banner');
   const trialBannerText=$('vip-trial-banner-text');
   if(trialBanner&&trialBannerText){
    const diffDays=isTrial?remainingDaysCn(member.expiresOn):null;
    if(isTrial&&diffDays!==null&&diffDays<=2){
     trialBanner.hidden=false;
     trialBannerText.textContent=`7 天体验剩余 ${Math.max(1,diffDays)} 天 · 到期后自定义账本历史数据完整保留，使用兑换码可无缝转正`;
    }else{
     trialBanner.hidden=true;
     trialBannerText.textContent='';
    }
   }
   return;
  }
  $('vip-plans-username').textContent=account?.loggedIn?account.username:'';
  $('vip-plans-username').hidden=!account?.loggedIn;
  $('vip-plans-status').textContent=overview.membership?.isTrial&&overview.status==='active'?'7 天体验中':statusText[overview.status];
  if($('vip-channel-guide-btn'))$('vip-channel-guide-btn').hidden=!showGuide;
  const trialBtn=$('vip-trial-claim');
  if(trialBtn){
   const canTrial=overview.status==='guest'||overview.trialEligible===true;
   trialBtn.hidden=!canTrial;
   trialBtn.disabled=claimingTrial;
   trialBtn.textContent=claimingTrial?'正在开通 7 天体验…':'免费试用 7 天 VIP';
  }
  track.innerHTML=overview.plans.map(plan=>{
   const offer=offers[plan.code];
   const unit=planUnit(plan);
   const detail=plan.code==='monthly'&&plan.renewalPriceCents!==null
    ?`次月起 ¥${formatPrice(plan.renewalPriceCents)}/月`
    :plan.code==='yearly'?`折合 ¥${formatPrice(plan.priceCents/12)}/月`:offer.duration;
   return LedgerThemes.picker("vip-plan-option", {plan, selected, offer, formatPrice, unit, detail});
  }).join('');
  renderSelected();
  centerSelected();
 }
 function titleFocus(){ $(page+'-title').focus({preventScroll:true}); }
 function receive(result){
  if(result.requestId!==requestId)return;
  if(!result.ok){
   overview=null;renderRibbon();stateView('error',result.error);return;
  }
  if(result.userId!==(account?.accountId??null))return;
  overview=result;
  if(!active())fromBenefits=false;
  renderRibbon();
  if(page==='vip-benefits'&&!active()){
   go('vip-plans',null,false);titleFocus();
  }else if(page==='vip-plans'&&active()&&!fromBenefits){
   go('vip-benefits',null,false);titleFocus();
  }else render();
 }
 function accountChanged(next){
  const changed=(next.accountId??null)!==(account?.accountId??null);
  if(isVipPage(page)&&overview){
   if(page==='vip-benefits')render();
   else if(page==='vip-plans')render();
  }
  account=next;
  if(!changed){
   renderRibbon();
   return;
  }
  overview=null;requestId='';fromBenefits=false;selected='yearly';claimingTrial=false;trialRequestId='';
  renderRibbon();
  if(page==='settings'||isVipPage(page))load();
 }
 function enter(origin){
  fromBenefits=false;selected='yearly';entryPage=origin||'settings';
  const unlocked=overview?active():!!account?.vipActive;
  go(unlocked?'vip-benefits':'vip-plans');titleFocus();
 }
 function showPlans(){
  fromBenefits=true;selected='yearly';
  go('vip-plans');titleFocus();
 }
 function returnPage(){
  if(!isVipPage(page))return;
  return page==='vip-plans'&&fromBenefits?'vip-benefits':entryPage;
 }
 function back(){
  const parent=returnPage();
  if(!parent)return false;
  fromBenefits=false;
  go(parent);
  if(parent==='settings')ribbon.focus({preventScroll:true});
  else if(parent==='account-profile'&&page===parent)$('account-profile-vip').focus({preventScroll:true});
  else if(isVipPage(page))titleFocus();
  return true;
 }
 function pageChanged(next,previous){
  if(isVipPage(next))$(next).scrollTop=0;
  if(next!=='settings'&&!isVipPage(next))return;
  if(isVipPage(previous)&&isVipPage(next)&&overview&&!(next==='vip-plans'&&fromBenefits)){
   render();return;
  }
  load();
 }
 function claimTrial(){
  account=native?JSON.parse(native.cloudState()):account;
  if(!native?.claimVipTrial){
   notify('请在 Android 应用中免费试用 VIP');
   return;
  }
  if(!account?.loggedIn){
   pendingPostLogin='trial';
   notify('请先登录或注册账号，即可免费开通 7 天 VIP');
   window.CloudAccount?.show();
   return;
  }
  if(claimingTrial)return;
  claimingTrial=true;
  const trialBtn=$('vip-trial-claim');
  if(trialBtn){
   trialBtn.disabled=true;
   trialBtn.textContent='正在开通 7 天体验…';
  }
  trialRequestId=`${performance.timeOrigin}:${++sequence}`;
  native.claimVipTrial(trialRequestId);
 }
 function trialResult(result){
  if(!result||result.requestId!==trialRequestId)return;
  claimingTrial=false;
  const trialBtn=$('vip-trial-claim');
  if(!result.ok){
   if(trialBtn){
    trialBtn.disabled=false;
    trialBtn.textContent='免费试用 7 天 VIP';
   }
   notify(result.error||'领取失败，请稍后重试');
   return;
  }
  if(result.userId!==(account?.accountId??null))return;
  overview=result;
  fromBenefits=false;
  renderRibbon();
  if(page==='vip-benefits')render();
  else{
   go('vip-benefits',null,false);
   titleFocus();
  }
  notify('已开通 7 天 VIP 免费体验');
 }
 function openRedeem(){
  account=native?JSON.parse(native.cloudState()):account;
  if(!native?.redeemVipCode){
   notify('请在 Android 应用中使用兑换码');
   return;
  }
  if(!account?.loggedIn){
   pendingPostLogin='redeem';
   notify('请先登录账号后再兑换 VIP');
   window.CloudAccount?.show();
   return;
  }
  redeeming=false;
  redeemRequestId='';
  const detectedCode=String(native?.detectClipboardRedeemCode?.()||'').trim();
  const clipHintCode=detectedCode.startsWith('77VIP-')?detectedCode:'';
  const clipInvCode=detectedCode.startsWith('77INV-')?detectedCode:'';
  showSheet('使用兑换码',`
   <form id="vip-redeem-form" class="vip-redeem-form" novalidate>
    <p class="sheet-copy">兑换账号：<strong>${escapeText(account.username||'')}</strong></p>
    ${clipHintCode?`<button type="button" class="vip-clipboard-chip" id="vip-clipboard-chip">检测到剪贴板兑换码 ${escapeText(clipHintCode)} · 点击填入</button>`:''}
    ${clipInvCode?`<button type="button" class="vip-clipboard-chip vip-referral-clip-chip" id="vip-referral-clipboard-chip">检测到好友邀请码 ${escapeText(clipInvCode)} · 去互赠领 7 天 VIP ›</button>`:''}
    <label for="vip-redeem-input">兑换码</label>
    <input class="month-input vip-redeem-input" id="vip-redeem-input" name="code" type="text"
     autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false"
     maxlength="32" placeholder="77VIP-XXXX-XXXX-XXXX" required/>
    <p class="account-field-error" id="vip-redeem-error" role="alert"></p>
    <div class="sheet-actions">
     <button type="button" id="vip-redeem-cancel">取消</button>
     <button type="submit" class="primary" id="vip-redeem-submit">立即兑换</button>
    </div>
   </form>
  `,'vip-redeem');
  const input=$('vip-redeem-input');
  const errorEl=$('vip-redeem-error');
  const submitBtn=$('vip-redeem-submit');
  const cancelBtn=$('vip-redeem-cancel');
  const clipChip=$('vip-clipboard-chip');
  if(clipChip){
   clipChip.onclick=()=>{
    input.value=clipHintCode;
    input.removeAttribute('aria-invalid');
    errorEl.textContent='';
    clipChip.hidden=true;
    input.focus({preventScroll:true});
   };
  }
  const clipInvChip=$('vip-referral-clipboard-chip');
  if(clipInvChip){
   clipInvChip.onclick=()=>{
    closeSheet(false);
    window.LedgerEnhancements?.openReferralSheet?.(clipInvCode);
   };
  }
  input.oninput=()=>{
   const pos=input.selectionStart;
   const upper=input.value.toUpperCase();
   if(input.value!==upper){
    input.value=upper;
    if(pos!==null)input.setSelectionRange(pos,pos);
   }
   input.removeAttribute('aria-invalid');
   errorEl.textContent='';
  };
  cancelBtn.onclick=()=>{if(!redeeming)closeSheet()};
  $('vip-redeem-form').onsubmit=event=>{
   event.preventDefault();
   if(redeeming)return;
   const code=input.value.trim();
   if(!code){
    input.setAttribute('aria-invalid','true');
    errorEl.textContent='请输入兑换码';
    input.focus();
    return;
   }
   if(/^77INV/i.test(code.replace(/[\s-]+/g,''))){
    closeSheet(false);
    window.LedgerEnhancements?.openReferralSheet?.(code.toUpperCase());
    return;
   }
   redeeming=true;
   input.removeAttribute('aria-invalid');
   errorEl.textContent='';
   submitBtn.disabled=true;
   submitBtn.textContent='兑换中…';
   cancelBtn.disabled=true;
   redeemRequestId=`${performance.timeOrigin}:${++sequence}`;
   native.redeemVipCode(redeemRequestId,code);
  };
  requestAnimationFrame(()=>input.focus({preventScroll:true}));
 }
 function onAuthCompletedOnPlans(){
  const intent=pendingPostLogin;
  pendingPostLogin='';
  if(intent==='trial'){
   claimTrial();
  }else{
   openRedeem();
  }
 }
 function redeemResult(result){
  if(!result||result.requestId!==redeemRequestId)return;
  redeeming=false;
  const input=$('vip-redeem-input');
  const submitBtn=$('vip-redeem-submit');
  const cancelBtn=$('vip-redeem-cancel');
  const errorEl=$('vip-redeem-error');
  if(!result.ok){
   if(submitBtn){
    submitBtn.disabled=false;
    submitBtn.textContent='立即兑换';
   }
   if(cancelBtn)cancelBtn.disabled=false;
   if(input)input.setAttribute('aria-invalid','true');
   if(errorEl)errorEl.textContent=result.error||'兑换失败，请重试';
   else notify(result.error||'兑换失败，请重试');
   return;
  }
  if(result.userId!==(account?.accountId??null))return;
  overview=result;
  fromBenefits=false;
  renderRibbon();
  closeSheet();
  if(page==='vip-benefits')render();
  else{
   go('vip-benefits',null,false);
   titleFocus();
  }
  notify('VIP 已激活');
 }
 ribbon.onclick=()=>enter('settings');
 $('vip-show-plans').onclick=showPlans;
 $('vip-redeem-open').onclick=openRedeem;
 $('vip-benefits-redeem').onclick=openRedeem;
 if($('vip-channel-guide-btn'))$('vip-channel-guide-btn').onclick=openChannelGuide;
 if($('vip-benefits-channel-guide'))$('vip-benefits-channel-guide').onclick=openChannelGuide;
 if($('vip-trial-claim'))$('vip-trial-claim').onclick=claimTrial;
 if($('vip-trial-renew'))$('vip-trial-renew').onclick=openRedeem;
 if($('vip-perk-books'))$('vip-perk-books').onclick=()=>{go('home');window.LedgerBooks?.openSwitcher()};
 if($('vip-perk-skins'))$('vip-perk-skins').onclick=()=>go('themes');
 if($('vip-perk-support'))$('vip-perk-support').onclick=()=>window.LedgerSupport?.open('vip');
 document.querySelectorAll('.vip-back').forEach(button=>button.onclick=back);
 document.querySelectorAll('.vip-retry').forEach(button=>button.onclick=load);
 track.onchange=event=>{selected=event.target.value;renderSelected();centerSelected();};
 if('onscrollend' in track)track.addEventListener('scrollend',selectVisiblePlan);
 else{
  let settled;
  track.addEventListener('scroll',()=>{clearTimeout(settled);settled=setTimeout(selectVisiblePlan,140);},{passive:true});
 }
 renderRibbon();
 return {receive,redeemResult,trialResult,claimTrial,openRedeem,openChannelGuide,onAuthCompletedOnPlans,accountChanged,pageChanged,back,
  openFromAccountProfile:()=>enter('account-profile'),
  enter,isActive:()=>active()||!!account?.vipActive,
  returningFromBenefits:()=>fromBenefits,entryPage:()=>entryPage,
  restore:(from,entry)=>{fromBenefits=!!from;entryPage=entry==='account-profile'?entry:'settings'}};
})();
