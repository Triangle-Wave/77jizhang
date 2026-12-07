let wishExpanded=false,wishExpandedBook='',wishArchive=null,wishPhotoDraft=null;
let selectedPaymentMonth=null;
const paymentMonth=()=>selectedPaymentMonth||month;
const wishPhotoUrl=key=>'https://appassets.androidplatform.net/wish-photo/'+key;
const wishDate=at=>localTime(at).slice(0,10);
const wishChevron=(dir='right')=>LedgerThemes.component("wish-lifecycle-wish-chevron", {dir});

function renderActiveWishes(plans){
 if(wishExpandedBook!==plans.book){wishExpanded=false;wishExpandedBook=plans.book;}
 const list=$('plan-goals'),toggle=$('plan-goals-toggle');
 setPlanRows($('plan-wish-summary'),'累计已攒 <strong>'+escapeText(planCurrency(plans.totalActiveSavedCents))+'</strong>');
 setPlanRows($('plan-archive-link'),'历史心愿 ('+plans.archivedCount+') '+wishChevron());
 toggle.hidden=plans.goals.length<=2;
 toggle.setAttribute('aria-expanded',String(wishExpanded&&!toggle.hidden));
 setPlanRows(toggle,(wishExpanded?'收起心愿':'展开其余 '+Math.max(0,plans.goals.length-2)+' 个心愿')+' '+wishChevron(wishExpanded?'up':'down'));
 toggle.onclick=()=>{wishExpanded=!wishExpanded;renderActiveWishes(plans)};
 const visible=wishExpanded?plans.goals:plans.goals.slice(0,2);
 setPlanRows(list,visible.map(goal=>{
  const name=escapeText(goal.name),ready=goal.saved>=goal.target;
  const percent=goal.saved/goal.target*100,pct=(ready?Math.floor(percent):Math.min(99,Math.floor(percent)))+'%';
  const state=(ready?'已攒满 ':'已存 ')+pct;
  const linked=goal.buckets.filter(b=>b.accountUid);
  const detail=(ready?'历时 ':'已坚持 ')+goal.activeDays+' 天'+(linked.length===1&&linked[0].accountName?' · 存放于'+linked[0].accountName:'');
  return LedgerThemes.component("wish-lifecycle-view", {wishCardIcon, goal, name, ready, state, planCurrency, percent, pct, escapeText, detail});
 }).join('')||'<p class="card plan-no-goals">暂无记录</p>');
 list.querySelectorAll('.plan-goal').forEach((card,i)=>{
  const goal=visible[i];
  card.onclick=e=>{
   const action=e.target.closest('[data-wish-cta]')?.dataset.wishCta;
   if(action==='fulfill')fulfillWish(goal);
   else if(action==='deposit')depositToGoal(goal);
   else goalDetail(goal);
  };
 });
}

function openWishArchive(){
 if(LedgerThemes.isExtended()&&window.ThemeTwoWishSavings){
  window.ThemeTwoWishSavings.open({tab:'archive',returnPage:page});
  return;
 }
 const plans=planOverview();
 wishArchive={parent:page,book:plans.book,filter:'ALL',count:plans.archivedCount};
 go('wish-archive',null,false);$('wish-archive').scrollTop=0;
 readWishArchive(true);$('wish-archive-title').focus({preventScroll:true});
}
function closeWishArchive(){
 const parent=wishArchive.parent;
 wishArchive=null;go(parent,null,false);
 if(parent==='plans')$('plan-archive-link').focus({preventScroll:true});
}
function syncWishArchive(plans){
 if(wishArchive.book!==plans.book){closeWishArchive();return;}
 if(wishArchive.count!==plans.archivedCount){wishArchive.count=plans.archivedCount;readWishArchive(true);}
}
function readWishArchive(reset){
 const {book,filter}=wishArchive,list=$('wish-archive-list'),more=$('wish-archive-more'),error=$('wish-archive-error');
 const empty=$('wish-archive-empty');
 const cursor=reset?null:wishArchive.cursor;
 if(reset){list.replaceChildren();empty.hidden=true;}
 try{
  const res=JSON.parse(native.wishArchive(book,filter,cursor?.at||0,cursor?.id||0));
  if(!res.ok)throw Error(res.error);
  error.hidden=true;
  $('wish-archive-amount').textContent=fullPlanMoney(res.totalSpendCents);
  $('wish-archive-fulfilled').textContent=res.fulfilledCount+' 个';
  $('wish-archive-terminated').textContent=res.terminatedCount+' 个';
  $('wish-archive-days').textContent=res.fulfilledCount?Math.round(res.averageDays)+' 天':'—';
  document.querySelector('.wish-archive-summary').hidden=false;
  const controls=$('wish-archive-filters');
  controls.hidden=false;
  for(const b of controls.querySelectorAll('[data-wish-filter]')){
   const f=b.dataset.wishFilter;
   b.setAttribute('aria-pressed',String(f===filter));
   b.textContent=f==='ALL'?'全部 '+(res.fulfilledCount+res.terminatedCount):
    f==='FULFILLED'?'已达成 '+res.fulfilledCount:'已终止 '+res.terminatedCount;
   b.onclick=()=>{if(wishArchive.filter!==f){wishArchive.filter=f;readWishArchive(true)}};
  }
  list.insertAdjacentHTML('beforeend',res.rows.map(wishArchiveCard).join(''));
  for(const photo of list.querySelectorAll('img[data-memorial]')) photo.onerror=()=>{
   const unavailable=document.createElement('span');unavailable.className='wish-memorial-missing';
   unavailable.textContent='照片未载入';photo.replaceWith(unavailable);
  };
  empty.hidden=list.childElementCount!==0;
  if(res.rows.length)wishArchive.cursor=res.rows.at(-1);
  more.hidden=!res.hasMore;more.textContent='加载更多';more.onclick=()=>readWishArchive(false);
 }catch(failure){
  error.textContent=failure.message;error.hidden=false;more.hidden=false;more.textContent='重试';more.onclick=()=>readWishArchive(reset);
 }
}
function wishArchiveCard(w){
 const done=w.status==='FULFILLED',early=done&&w.actualSpendCents<w.target&&w.saved<w.target;
 const heading=LedgerThemes.component("wish-lifecycle-wish-archive-card", {escapeText, w});
 const date=wishDate(w.at);
 if(!done){
  const destination=w.transferTargetWishName?'已结转至「'+w.transferTargetWishName+'」':'已解除专款';
  return LedgerThemes.component("wish-lifecycle-wish-archive-card-2", {wishCardIcon, w, heading, fullPlanMoney, escapeText, destination, date});
 }
 const status=LedgerThemes.component("wish-lifecycle-wish-archive-card-3", {w, early});
 return LedgerThemes.component("wish-lifecycle-wish-archive-card-4", {w, wishCardIcon, heading, status, fullPlanMoney, early, planCurrency, escapeText, wishPhotoUrl, date});
}

function showWishForm(title,html,variant,label){
 showSheet(title,html,variant);
 $('sheet').dataset.planBook=planOverview().book;
 const form=$('wish-flow-form'),footer=$('wish-sheet-footer');
 footer.innerHTML=LedgerThemes.component("wish-lifecycle-show-wish-form", {label});
 footer.hidden=false;
 return {form,submit:footer.firstElementChild,error:form.querySelector('[role="alert"]')};
}
function wishFormAction(controls,goal,request,action,values,message,archive=false){
 const {form,submit,error}=controls,book=$('sheet').dataset.planBook;
 form.onsubmit=async event=>{
  event.preventDefault();
  if(submit.disabled)return;
  error.hidden=true;
  try{await sendPlanAction(form,request,action,{book,id:goal.id,...values()});}
  catch(failure){error.textContent=failure.message;error.hidden=false;return;}
  if(!form.isConnected||!$('sheet').open)return;
  closeSheet(false);
  if(page==='goal-detail'&&archive)closeWishDetail();
  refresh();if(page==='goal-detail')loadWishMovements(true);
  if(page==='wish-savings')window.ThemeTwoWishSavings?.refresh?.();
  remember();notify(message);
 };
}
function fulfillWish(goal){
 const request=native.newPlanRequest(),title='达成拔草 · '+goal.name;
 const options=[...new Set([...expenseCategories.map(c=>c[0]),...customCategories.expense])];
 const today=wishDate(Date.now());
 const controls=showWishForm(title,LedgerThemes.overlay("wish-fulfill", {options, escapeText, today}),'wish-fulfill','确认拔草并归档');
 $('sheet-title').innerHTML=LedgerThemes.component("wish-lifecycle-fulfill-wish", {wishCardIcon, goal, escapeText, title, fullPlanMoney});
 const {form}=controls,fields=form.elements,button=$('wish-photo-pick');
 wishPhotoDraft={request,key:'',form,button};
 button.onclick=()=>{
  button.disabled=true;controls.submit.disabled=true;
  native.pickWishPhoto($('sheet').dataset.planBook,request);
 };
 fields.sync.onchange=()=>{
  const group=form.querySelector('.wish-ledger-fields');group.hidden=!fields.sync.checked;
  for(const field of group.querySelectorAll('input,select'))field.disabled=!fields.sync.checked;
 };
 wishFormAction(controls,goal,request,'fulfill',()=>{
  const amount=savingsCents(fields.amount.value);
  if(!amount){fields.amount.focus();throw Error('请输入大于零、最多两位小数的实付金额')}
  return {amount:planInputMoney(amount),syncToLedger:fields.sync.checked,photoKey:wishPhotoDraft.key,
   category:fields.category.value,billDate:fields.billDate.value,remark:fields.remark.value};
 },'已达成',true);
}
function receiveWishPhoto(data){
 if(window.ThemeTwoWishEditor?.receivePhoto?.(data))return;
 const draft=wishPhotoDraft;
 if(!draft||draft.request!==data.requestId||!draft.form.isConnected||!$('sheet').open)return;
 draft.button.disabled=false;$('wish-sheet-footer').firstElementChild.disabled=false;
 if(data.cancelled)return;
 const error=draft.form.querySelector('[role="alert"]');
 if(data.error){error.textContent=data.error;error.hidden=false;return;}
 error.hidden=true;draft.key=data.key;
 const photo=document.createElement('img');photo.src=wishPhotoUrl(data.key);photo.alt='已选留念照';
 draft.button.replaceChildren(photo);draft.button.setAttribute('aria-label','更换留念照');
}
function terminateWish(goal){
 const targets=goal.saved>0?planOverview().goals.filter(w=>w.id!==goal.id):[];
 const request=native.newPlanRequest();
 const controls=showWishForm('终止心愿 · '+goal.name,LedgerThemes.overlay("wish-terminate", {fullPlanMoney, goal, targets, escapeText}),'wish-terminate',targets.length?'确认终止并结转':'确认终止');
 const {form,submit}=controls,f=form.elements;
 form.onchange=()=>{
  const transfer=f.mode.value==='TRANSFER_TO_WISH';
  if(f.target){f.target.disabled=!transfer;f.target.closest('label').hidden=!transfer;}
  submit.textContent=transfer?'确认终止并结转':'确认终止';
 };
 wishFormAction(controls,goal,request,'terminate',()=>({disposeMode:f.mode.value,targetId:Number(f.target?.value||0)}),'已终止',true);
}
function openWishRecordAction(goal,row,remove){
 const request=native.newPlanRequest();
 const controls=showWishForm(remove?'删除存取记录？':'修改存取记录',LedgerThemes.overlay("wish-movement-edit-delete", {remove, planInputMoney, row}),'wish-record',remove?'确认删除':'保存');
 const f=controls.form.elements;
 if(!remove)populatePlanAssets(f.accountId,row.accountId);
 wishFormAction(controls,goal,request,remove?'delete_record':'edit_record',()=>{
  if(remove)return {recordId:row.id};
  const amount=savingsCents(f.amount.value);
  if(!amount){f.amount.focus();throw Error('请输入有效金额')}
  const accountId=Number(f.accountId.value);
  return {recordId:row.id,amount:planInputMoney(amount),...(accountId===row.accountId?{}:{accountId})};
 },remove?'已删除':'已保存');
}
function wishRecordRow(row){
 const name=row.note||({DEPOSIT:'存入一笔',WITHDRAW:'应急转出',TRANSFER_IN:'结转并入',TRANSFER_OUT:'终止结转'}[row.recordType]);
 const date=wishDate(row.at);
 const record=LedgerThemes.component("wish-lifecycle-wish-record-row", {row, escapeText, name, date, fullPlanMoney});
 if(!row.editable)return record;
 return LedgerThemes.component("wish-lifecycle-wish-record-row-2", {row, record});
}
function bindWishRecords(history,goal,rows){
 for(const record of rows){
  if(!record.editable)continue;
  const row=history.querySelector('[data-wish-record="'+record.id+'"]');
  const entry=row.querySelector('.wish-movement'),actions=row.querySelector('.wish-record-actions'),toggle=row.querySelector('.wish-record-toggle');
  let gesture=null,suppress=0;
  const setOpen=open=>{
   if(open)history.querySelectorAll('.wish-swipe-row.is-open').forEach(other=>{if(other!==row)other._wishClose()});
   row.classList.toggle('is-open',open);row.classList.remove('is-dragging');row.style.removeProperty('--wish-reveal');
   actions.inert=!open;toggle.setAttribute('aria-expanded',String(open));
  };
  row._wishClose=()=>setOpen(false);
  toggle.onclick=e=>{
   if(Date.now()<suppress){e.preventDefault();return;}
   const open=!row.classList.contains('is-open');setOpen(open);
   if(open&&e.detail===0)actions.firstElementChild.focus({preventScroll:true});
  };
  row.onkeydown=e=>{if(e.key==='Escape'&&row.classList.contains('is-open')){setOpen(false);toggle.focus({preventScroll:true});}};
  entry.onpointerdown=e=>{
   if(!e.isPrimary||e.button!==0||e.target.closest('button'))return;
   const width=actions.offsetWidth;
   gesture={id:e.pointerId,x:e.clientX,y:e.clientY,base:row.classList.contains('is-open')?-width:0,width,axis:''};
  };
  entry.onpointermove=e=>{
   if(gesture?.id!==e.pointerId)return;
   const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;
   if(!gesture.axis&&Math.max(Math.abs(dx),Math.abs(dy))>9){
    gesture.axis=Math.abs(dx)>Math.abs(dy)*1.3?'x':'y';
    if(gesture.axis==='x')entry.setPointerCapture(e.pointerId);
   }
   if(gesture.axis!=='x')return;
   row.classList.add('is-dragging');row.style.setProperty('--wish-reveal',Math.max(0,Math.min(gesture.width,-gesture.base-dx))+'px');
  };
  const finish=e=>{
   if(gesture?.id!==e.pointerId)return;
   const g=gesture;gesture=null;
   if(g.axis==='x'){setOpen(e.type==='pointerup'&&g.base+e.clientX-g.x < -g.width*.35);suppress=Date.now()+320;}
  };
  entry.onpointerup=finish;entry.onpointercancel=finish;
  for(const btn of actions.querySelectorAll('button')){
   let press=null,tapped=false;
   btn.onpointerdown=e=>{if(e.isPrimary&&e.button===0){press=e;tapped=false}};
   btn.onpointercancel=()=>{press=null;tapped=false};
   btn.onpointerup=e=>{
    tapped=press?.pointerId===e.pointerId&&Math.hypot(e.clientX-press.clientX,e.clientY-press.clientY)<10;
    press=null;
   };
   // Opening on pointerup can retarget the ensuing click to the modal backdrop.
   btn.onclick=e=>{
    if(e.detail===0||tapped)openWishRecordAction(goal,record,btn.dataset.wishAct==='delete');
    tapped=false;
   };
  }
 }
}
