'use strict';

let goalEditor=null, goalPermissionSequence=0;
const savingsCents=value=>{
 const text=value.trim();
 if(!/^\d{1,9}(?:\.\d{1,2})?$/.test(text)&&!/^\d{1,3}(?:,\d{3}){1,2}(?:\.\d{1,2})?$/.test(text))return null;
 const [whole,fraction='']=text.replace(/,/g,'').split('.');
 return Number(whole)*100+Number((fraction+'00').slice(0,2));
};

function wishCardIcon(icon) {
 if(icon==='pig')return LedgerThemes.component("plan-savings-wish-card-icon");
 const kind=escapeText(icon);
 return LedgerThemes.component("plan-savings-wish-card-icon-2", {kind});
}

function wishEditorError(message) {
 const error=$('goal-editor-error');
 error.textContent=message;error.hidden=!message;
 if(message)error.scrollIntoView({block:'nearest'});
}

function setGoalFormBusy(busy) {
 for(const submit of $('goal-editor-form').querySelectorAll('[type="submit"]'))submit.disabled=busy;
 $('goal-remind').disabled=busy;
}

function showInstallmentFields(open) {
 $('goal-installment').setAttribute('aria-expanded',String(open));
 $('goal-installment-fields').hidden=!open;
}

const goalStickerMap={pig:'savings',travel:'travel-route',camera:'photography',gift:'gift',laptop:'office'};

function renderGoalEditor() {
 const form=$('goal-editor-form');
 const fixed=form.elements.mode.value==='FIXED';
 const target=savingsCents($('goal-amount').value),installment=savingsCents($('goal-installment-amount').value);
 const remaining=target-goalEditor.saved,day=$('goal-installment-day').value;
 $('goal-amount-mirror').textContent=$('goal-amount').value||'0';
 $('goal-installment').hidden=!fixed;
 if(!fixed)showInstallmentFields(false);
 $('goal-installment-summary').textContent=installment?`每月 ${day} 日 · ${planCurrency(installment)}`:'未设置';
 $('goal-date-summary').textContent=$('goal-date').value||'未设置';
 const estimate=$('goal-forecast');
 estimate.hidden=!fixed||!installment||remaining<=0;
 if(!estimate.hidden)estimate.textContent=`按当前计划，预计 ${Math.ceil(remaining/installment)} 个月达成心愿`;
 if(Boolean(window.LedgerThemes?.isExtended?.())&&window.ThemeTwoWishEditor){
  window.ThemeTwoWishEditor.sync();
  return;
 }
 const preview=$('goal-live-preview');
 if(preview){
  const icon=form.elements.icon.value||'pig';
  const name=$('goal-name').value.trim()||'写下你的心愿';
  const targetLabel=target?planCurrency(target):'¥0';
  const modeLabel=fixed?(installment?`每月${day}日 ${planCurrency(installment)}`:'定期定额'):'自由攒钱';
  const orb=$('goal-preview-orb');
  if(orb){
   orb.dataset.wishIcon=icon;
   const img=orb.querySelector('img');
   if(img&&window.LedgerThemes)img.src=`${LedgerThemes.asset('')}category-icons/${goalStickerMap[icon]||'savings'}.png`;
  }
  if($('goal-preview-name'))$('goal-preview-name').textContent=name;
  if($('goal-preview-meta'))$('goal-preview-meta').textContent=`目标 ${targetLabel} · ${modeLabel}`;
 }
}

function editGoal(goal, preset=null) {
 const form=$('goal-editor-form');
 goalEditor={book:planOverview().book,parent:page,id:goal?.id||0,saved:goal?.saved||0,permission:0};
 $('goal-editor-title').textContent=goal?'编辑心愿':'新建心愿';
 form.reset();
 form.elements.icon.value=goal?.icon||preset?.icon||'pig';
 form.elements.mode.value=goal?.mode||'FREE';
 $('goal-name').value=goal?.name||preset?.name||'';
 $('goal-amount').value=goal?planMoney(goal.target):'';
 const day=$('goal-installment-day');
 if(!day.options.length)for(let n=1;n<=31;n++)day.add(new Option(n+' 日',n));
 day.value=goal?.installmentDay||new Date().getDate();
 $('goal-installment-amount').value=goal?.installmentAmount?planInputMoney(goal.installmentAmount):'';
 $('goal-date').value=goal?.targetDate||'';
 $('goal-remind').setAttribute('aria-checked',String(!!goal?.remind));
 setGoalFormBusy(false);showInstallmentFields(false);wishEditorError('');
 const presetsBox=$('goal-quick-presets');
 if(presetsBox){
  presetsBox.hidden=!!goal;
  if(!window.LedgerThemes?.isExtended?.()){
   presetsBox.onclick=e=>{
    const b=e.target.closest('[data-goal-preset-name]');
    if(!b)return;
    if(b.dataset.goalPresetIcon)form.elements.icon.value=b.dataset.goalPresetIcon;
    if(b.dataset.goalPresetName)$('goal-name').value=b.dataset.goalPresetName;
    wishEditorError('');renderGoalEditor();
   };
  }
 }
 form.oninput=event=>{
  if(event.target===$('goal-date')&&!event.target.value)$('goal-remind').setAttribute('aria-checked','false');
  wishEditorError('');renderGoalEditor();
 };
 form.onsubmit=submitGoalEditor;
 $('goal-installment').onclick=()=>{
  showInstallmentFields($('goal-installment-fields').hidden);
 };
 $('goal-remind').onclick=toggleGoalReminder;
 const figure=$('goal-amount');
 figure.onfocus=()=>{if(savingsCents(figure.value)!==null)figure.value=figure.value.replace(/,/g,'');renderGoalEditor()};
 figure.onblur=()=>{
  const cents=savingsCents(figure.value);
  if(cents!==null)figure.value=planMoney(cents);
  $('goal-amount-mirror').textContent=figure.value||'0';
 };
 if(Boolean(window.LedgerThemes?.isExtended?.())&&window.ThemeTwoWishEditor){
  window.ThemeTwoWishEditor.init(goalEditor,goal,preset);
 }else{
  renderGoalEditor();
 }
 go('goal-editor',null,false);
 $('goal-editor').scrollTop=0;
 $('goal-editor-title').focus({preventScroll:true});
}

function closeGoalEditor(force=false) {
 if(!force&&window.ThemeTwoWishEditor?.backFromSubView?.())return;
 const parent=goalEditor.parent;
 goalEditor=null;
 go(parent,null,false);
}

function toggleGoalReminder() {
 const toggle=$('goal-remind');
 wishEditorError('');
 if(toggle.getAttribute('aria-checked')==='true'){toggle.setAttribute('aria-checked','false');renderGoalEditor();return}
 window.ThemeTwoWishEditor?.ensureReminderDateForFixed?.();
 const date=$('goal-date').value;
 if(!date){wishEditorError('请先选择目标日期');return}
 if(date<localTime(Date.now()).slice(0,10)){wishEditorError('提醒日期不能早于今天');return}
 if(native.savingsNotificationAllowed()){toggle.setAttribute('aria-checked','true');renderGoalEditor();return}
 goalEditor.permission=++goalPermissionSequence;
 setGoalFormBusy(true);
 native.requestSavingsNotification(goalEditor.permission);
}

const pendingPlanActions=new Map();
async function sendPlanAction(form,requestId,action,input) {
 const controls=Array.from(form.elements).filter(control=>!control.disabled);
 form.setAttribute('aria-busy','true');
 for(const control of controls)control.disabled=true;
 try{
  const result=await new Promise(resolve=>{
   pendingPlanActions.set(requestId,resolve);
   native.submitPlanAction(requestId,action,JSON.stringify(input));
  });
  if(!result.ok)throw Error(result.error);
 }finally{
  form.removeAttribute('aria-busy');
  for(const control of controls)control.disabled=false;
 }
}

window.PlanSavings={
 actionResult(requestId,result) {
  const resolve=pendingPlanActions.get(requestId);
  pendingPlanActions.delete(requestId);
  resolve?.(result);
 },
 permissionResult(request,allowed) {
  if(page==='payment-editor'){paymentReminderPermission(request,allowed);return}
  if(page!=='goal-editor'||goalEditor.permission!==request)return;
  goalEditor.permission=0;setGoalFormBusy(false);
  $('goal-remind').setAttribute('aria-checked',String(allowed));
  renderGoalEditor();
  if(!allowed)wishEditorError('系统通知未开启');
 }
};

async function submitGoalEditor(event) {
 event.preventDefault();
 if(goalEditor.permission||event.currentTarget.querySelector('[type="submit"]').disabled)return;
 const form=event.currentTarget,fields=form.elements;
 const name=fields.name.value.trim(),target=savingsCents(fields.amount.value),mode=fields.mode.value;
 const installment=savingsCents(fields.installmentAmount.value);
 if(!name){wishEditorError('请输入心愿名称');fields.name.focus();return}
 if(!target){wishEditorError('请输入大于零、最多两位小数的目标金额');fields.amount.focus();return}
 if(mode==='FIXED'&&!installment){
  showInstallmentFields(true);wishEditorError('请输入大于零、最多两位小数的每月金额');fields.installmentAmount.focus();return;
 }
 const extraErr=window.ThemeTwoWishEditor?.validateExtra?.()||'';
 if(extraErr){wishEditorError(extraErr);return}
 setGoalFormBusy(true);wishEditorError('');
 const ctxSnap={...goalEditor};
 try {
  const result=JSON.parse(native.savePlan('goal',JSON.stringify({
   book:goalEditor.book,id:goalEditor.id,name,amount:planInputMoney(target),
   icon:fields.icon.value,mode,targetDate:fields.targetDate.value,remind:$('goal-remind').getAttribute('aria-checked')==='true',
   installmentDay:Number(fields.installmentDay.value),installmentAmount:installment?planInputMoney(installment):''
  })));
  if(!result.ok)throw Error(result.error);
 }catch(error){wishEditorError(error.message);setGoalFormBusy(false);return}
 refresh();
 const post=window.ThemeTwoWishEditor?.afterSave?.(ctxSnap,{name,target,mode})||{goalId:ctxSnap.id,kickoffCents:0,accountId:0};
 let kickoffDone=false;
 if(!ctxSnap.id&&mode==='FREE'&&post.kickoffCents>0&&post.goalId>0&&native?.submitPlanAction&&native?.newPlanRequest){
  try{
   await sendPlanAction(form,native.newPlanRequest(),'deposit',{
    book:ctxSnap.book,id:post.goalId,amount:planInputMoney(post.kickoffCents),
    accountId:Number(post.accountId||0),note:'首笔开张彩头',fill:post.kickoffCents>=target
   });
   kickoffDone=true;
   refresh();
  }catch(_){}
 }
 closeGoalEditor(true);
 if(page==='wish-savings')window.ThemeTwoWishSavings?.refresh?.();
 remember();notify(kickoffDone?'心愿已种下，首笔已存入':'已保存');
}

function depositToGoal(goal, prefillCents=0, prefillNote='') { openWishMovement(goal,false,prefillCents,prefillNote) }
function withdrawFromGoal(goal) { openWishMovement(goal,true) }

function openWishMovement(goal,withdrawal,prefillCents=0,prefillNote='') {
 const {book}=planOverview();
 const balanceFor=aid=>(goal.buckets||[]).find(b=>b.accountUid===aid)?.saved||0;
 const eligible=accounts.filter(account=>account.type==='ASSET'&&(!withdrawal||balanceFor(account.uid)>0));
 const canUnlink=!withdrawal||balanceFor(null)>0;
 const unlinked=withdrawal?'不关联（仅减进度）':'不关联（仅记进度）';
 const keys=['1','2','3','4','5','6','7','8','9','.','0','delete'];
 showSheet((withdrawal?'转出取钱 · ':'存入心愿 · ')+goal.name,LedgerThemes.overlay("wish-movement", {withdrawal, unlinked, canUnlink, eligible, escapeText, planCurrency, balanceFor, keys}),'wish-deposit');
 $('sheet').dataset.planBook=book;
 const form=$('wish-deposit-form'),amount=$('wish-deposit-amount'),asset=$('wish-deposit-asset'),note=$('wish-deposit-note');
 const submit=form.querySelector('[type="submit"]'),error=$('wish-deposit-error'),fill=form.querySelector('[data-wish-preset="fill"]');
 const requestId=native.newPlanRequest();
 let selected='';
 const remaining=()=>{
  const current=planOverview().goals.find(item=>item.id===goal.id);
  const selected=eligible.find(item=>item.id===Number(asset.value));
  return withdrawal?((current?.buckets||[]).find(b=>b.accountUid===(selected?.uid||null))?.saved||0):Math.max(0,(current?.target||0)-(current?.saved||0));
 };
 const sync=()=>{
  const gap=remaining();
  const label=withdrawal?'全部':'补齐';
  fill.disabled=gap===0;fill.textContent=gap?label+planCurrency(gap):label;
  $('wish-deposit-mirror').textContent=amount.value||amount.placeholder;
  for(const button of form.querySelectorAll('[data-wish-preset]'))button.setAttribute('aria-pressed',String(button.dataset.wishPreset===selected));
 };
 const setAmount=value=>{
  amount.value=value;amount.focus({preventScroll:true});amount.setSelectionRange(value.length,value.length);error.hidden=true;sync();
 };
 $('wish-deposit-asset-label').textContent=eligible.find(item=>item.id===Number(asset.value))?.name||unlinked;
 if(!withdrawal&&window.ThemeTwoWishEditor?.preferredAccountFor){
  const prefAcc=window.ThemeTwoWishEditor.preferredAccountFor(book,goal.id);
  if(prefAcc&&eligible.some(item=>item.id===prefAcc)){
   asset.value=String(prefAcc);
   $('wish-deposit-asset-label').textContent=eligible.find(item=>item.id===prefAcc)?.name||unlinked;
  }
 }
 sync();
 if(!withdrawal&&Number(prefillCents)>0){
  const gap=remaining();
  const useCents=gap>0?Math.min(Number(prefillCents),gap):Number(prefillCents);
  if(gap>0&&Number(prefillCents)>=gap)selected='fill';
  setAmount(useCents%100===0?String(useCents/100):(useCents/100).toFixed(2));
 }
 if(prefillNote&&note){
  note.value=String(prefillNote).slice(0,60);
 }
 amount.oninput=()=>{selected='';error.hidden=true;sync()};
 asset.onchange=()=>{
  const account=eligible.find(item=>item.id===Number(asset.value));
  $('wish-deposit-asset-label').textContent=account?.name||unlinked;error.hidden=true;selected='';sync();
 };
 note.onfocus=()=>form.classList.add('wish-editing-note');
 note.onblur=()=>form.classList.remove('wish-editing-note');
 form.querySelector('.wish-presets').onclick=event=>{
  const preset=event.target.closest('[data-wish-preset]');
  if(!preset)return;
  const kind=preset.dataset.wishPreset,cents=kind==='fill'?remaining():Number(kind);
  if(cents){selected=kind;setAmount((cents/100).toFixed(2))}
  else sync();
 };
 form.querySelector('.wish-keypad').onclick=event=>{
  const button=event.target.closest('[data-wish-key]');
  if(!button)return;
  const key=button.dataset.wishKey;
  const value=selected&&key!=='delete'?'':amount.value;
  const start=value?amount.selectionStart:0,end=value?amount.selectionEnd:0;
  const prefix=value.slice(0,start),suffix=value.slice(end);
  let next=key==='delete'?(start===end?prefix.slice(0,-1):prefix)+suffix:prefix+key+suffix;
  if(next.startsWith('.'))next='0'+next;
  if(!/^\d{0,9}(?:\.\d{0,2})?$/.test(next))return;
  selected='';setAmount(next);
  const cursor=Math.max(0, next.length-suffix.length);amount.setSelectionRange(cursor,cursor);
 };
 form.onsubmit=async event=>{
  event.preventDefault();
  if(submit.disabled)return;
  const cents=savingsCents(amount.value);
  if(!cents){window.LedgerHaptics?.reject?.();error.textContent='请输入有效金额';error.hidden=false;amount.focus();return}
  if(withdrawal&&cents>remaining()){window.LedgerHaptics?.reject?.();error.textContent='转出金额不能超过所选账户的专款';error.hidden=false;return;}
  error.hidden=true;
  try {
   await sendPlanAction(form,requestId,withdrawal?'withdraw':'deposit',{
    book,id:goal.id,amount:planInputMoney(cents),accountId:Number(asset.value),note:note.value,fill:selected==='fill'
   });
  }catch(failure){window.LedgerHaptics?.reject?.();error.textContent=failure.message;error.hidden=false;submit.textContent='重试';return}
  if(!form.isConnected||!$('sheet').open)return;
  window.LedgerHaptics?.confirm?.();
  closeSheet(false);refresh();
  if(page==='goal-detail')loadWishMovements(true);
  if(page==='wish-savings')window.ThemeTwoWishSavings?.refresh?.();
  remember();notify(withdrawal?'已转出':'已存入');
 };
}
