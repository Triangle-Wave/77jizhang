'use strict';
const $=id=>document.getElementById(id);
const native=window.LedgerNative;
const themeTwoStats=LedgerThemes.isExtended()?ThemeTwoStats:null;
const themeTwoIcons=LedgerThemes.isExtended()?ThemeTwoCategoryIcons:null;
const themeTwoSheetMotion=LedgerThemes.isExtended()?window.ThemeTwoSheetMotion:null;
// Android 11 may ship an older WebView that supports grid gap but not flex gap.
const gapProbe=document.createElement('div');gapProbe.style.cssText='display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden';gapProbe.innerHTML='<div style="height:1px"></div><div style="height:1px"></div>';document.body.append(gapProbe);document.body.classList.toggle('no-flex-gap',gapProbe.scrollHeight!==3);gapProbe.remove();
let query='',searching=false,expenseDetail=null;
let ledgerView=null,viewKey='',viewLimit=200,searchTimer,undoTimer;
let statsSnapshotError='';
let dataRevision='',loadedScope='',loadingPage=false,editorBaseline=null,recordReturnControl=null;
const listScope=()=>JSON.stringify([month,query,filter,expenseDetail,window.LedgerBooks?.activeBookUid?.()??null]);
const expenseScope=()=>expenseDetail?JSON.stringify(expenseDetail):'';
const ledgerDays=()=>expenseDetail?ledgerView.summary.detailDays:ledgerView?.summary?.days;
const expenseName=()=>expenseDetail.category??(expenseDetail.except.length?'其他':'支出');
let recognitionTasks=[],recordPanelOpen=false,recordPanelClosing=false,recordAnchor=null,recordHome=null;
let recordEditing=false,recordSource=null;
let ledgerTouchActive=false,ledgerRenderPending=false;
let folderFold=null;
let lastControl=null,lastControlAt=0,sheetAnchor=null,sheetClosing=false,manualOpen=false,manualClosing=false,manualHome=null;
let manualImportReturn=null;
function controlBounds(control){if(!control?.getBoundingClientRect)return null;const r=control.getBoundingClientRect();return {left:r.left,top:r.top,width:r.width,height:r.height,radius:parseFloat(getComputedStyle(control).borderTopLeftRadius)||Math.min(r.width,r.height)/2}}
function clickOrigin(){return Date.now()-lastControlAt<1200?controlBounds(lastControl):null}
function nativeOrigin(control){const r=controlBounds(control);if(!r)return '{}';const left=Math.max(0,r.left),top=Math.max(0,r.top),width=Math.max(0,Math.min(innerWidth,r.left+r.width)-left),height=Math.max(0,Math.min(innerHeight,r.top+r.height)-top);return JSON.stringify({left,top,width,height,radius:Math.min(r.radius,width/2,height/2),viewportWidth:innerWidth})}
document.addEventListener('click',e=>{const control=e.target.closest('button,[role="button"]');if(control){lastControl=control;lastControlAt=Date.now()}},true);
let automatic={enabled:false,applications:[]},screenshotStorage={},captureHealth={enabled:false,ready:false},appVersion='';
let records=[],channels={},accounts=[],bankOptions=[],customCategories={expense:[],income:[]},automationRunning=false,filter='expense',page='home',month=localMonth(Date.now()),draft=null,working=false,importError='',previewUrl='',timer;
const defaultSubcategories={expense:{'餐饮':['三餐','咖啡茶饮','外卖零食','聚餐请客'],'交通':['公共交通','打车','高铁机票','养车加油'],'购物':['日用百货','数码电器','美妆护肤'],'居住':['房租房贷','水电燃气','物业宽带'],'娱乐':['影音会员','游戏周边','运动演出'],'服饰':['日常穿搭','鞋靴箱包'],'医疗':['门诊挂号','常备药品','体检齿科'],'日用':['商超采买','清洁纸品']},income:{'工资':['底薪绩效','年终奖金','补贴津贴'],'投资':['理财收益','股票基金']}};
let subcategories=defaultSubcategories;
function formatCategoryLabel(cat,sub){const c=String(cat||'其他').trim()||'其他',s=String(sub||'').trim();return s?`${c} · ${s}`:c}
function subcategoriesFor(parent,type='expense'){const dir=type==='INCOME'||type==='income'?'income':'expense';const map=subcategories?.[dir];if(map&&Object.prototype.hasOwnProperty.call(map,parent))return Array.isArray(map[parent])?map[parent]:[];return defaultSubcategories[dir]?.[parent]||[]}
window.formatCategoryLabel=formatCategoryLabel;
window.subcategoriesFor=subcategoriesFor;
window.setSubcategoriesSnapshot=next=>{if(next&&typeof next==='object')subcategories=next};
const captureName=r=>r.captureMode==='page'||['page_auto','wechat_auto','payment_auto'].some(origin=>String(r.origin||'').startsWith(origin))||/^(page_auto|wechat_auto|payment_auto)/.test(String(r.diagnostic?.trigger||''))?'自动记账':sourceNames[r.source];
window.captureName=captureName;
const sourceNames={OCR:'摇一摇',IMAGE:'图片导入',SMS:'自动 · 短信',NOTIFICATION:'自动 · 通知',MANUAL:'手动'};
const categories=['餐饮','交通','购物','娱乐','居住','医疗','教育','服饰','日用','通讯','人情','其他','工资','礼物','其他收入','退款'];
const amountFormatter=new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const money=cents=>amountFormatter.format(Number(cents||0)/100);
const signedMoney=(cents,income=false)=>`¥ ${income?'+':'-'}${money(cents)}`;
function escapeText(value){const e=document.createElement('span');e.textContent=value??'';return e.innerHTML.replace(/"/g,'&quot;').replace(/'/g,'&#39;')}
function localTime(time){const d=new Date(time),pad=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`}
function localMonth(time){const d=new Date(time),value=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;return value.length<7?localTime(time).slice(0,7):value.slice(0,7)}
function monthRecords(){return records.filter(r=>r.state==='POSTED'&&localMonth(r.occurredAt)===month)}
function sums(list){return list.reduce((a,r)=>{if(r.direction==='INCOME'){if(!r.reimburseOffsetBatchUid)a.income+=Number(r.amountCents||0)}else{a.expense+=Number(r.amountCents||0)}return a},{income:0,expense:0})}
function notify(text){const t=document.querySelector('.toast');if(text instanceof DocumentFragment)t.replaceChildren(text);else t.textContent=text;t.classList.add('show');clearTimeout(timer);timer=setTimeout(()=>t.classList.remove('show'),2600)}
function showUndo(deletion){
 let bar=$('delete-undo');
 clearTimeout(undoTimer);
 if(!deletion||deletion.expiresAt<=Date.now()){bar?.remove();return}
 if(!bar){bar=document.createElement('div');bar.id='delete-undo';bar.className='delete-undo';bar.setAttribute('role','status')}
 const sheet=$('sheet'),host=sheet.open&&sheet._recordList?sheet:document.body;
 if(bar.parentElement!==host)host.append(bar);
 bar.innerHTML=LedgerThemes.component("app-show-undo");
 bar.querySelector('button').onclick=()=>{
  const list=sheet.open&&sheet._recordList;
  try{
   const result=JSON.parse(native.undoDelete(deletion.id));
   if(!result.ok){notify(result.error||'撤销时间已过');bar.remove();return}
  }catch(_){notify('恢复失败，请重试');return}
  bar.remove();viewKey='';refresh();
  if(page==='stats')drawStats();
  if(list)restoreRecordList(list);
  notify('已恢复账单');
 };
 undoTimer=setTimeout(()=>bar.remove(),deletion.expiresAt-Date.now());
}
function loadedTotals(){return ledgerView?.summary?.totals||sums(monthRecords())}
const statsPreviewLimit=7;
const statsPreviewScope=()=>JSON.stringify([ledgerView?.summary?.plans?.book,ledgerView?.summary?.activeBookUid??window.LedgerBooks?.activeBookUid?.()??null,month,dataRevision]);
let statsPreviewCache={scope:null,byType:new Map()};
function statsCategoryPreviews(type,groups){
 const scope=statsPreviewScope(),period=month;
 if(statsPreviewCache.scope!==scope)statsPreviewCache={scope,byType:new Map()};
 const cache=statsPreviewCache.byType;
 if(cache.has(type))return cache.get(type);
 const load=async()=>{
  const result=new Map(),direction=type==='income'?'INCOME':'EXPENSE';
  const byAmount=(a,b)=>b.amountCents-a.amountCents||b.occurredAt-a.occurredAt||b.id-a.id;
  // The bridge pages by transaction time; a large, older bill may be on the last page.
  for(const {name} of groups){
   let top=[],offset=0,more;
   do{
    if(offset||result.size)await new Promise(resolve=>setTimeout(resolve,0));
    if(page!=='stats'||scope!==statsPreviewScope()||rankingType!==type)throw new DOMException('已切换统计视图','AbortError');
    const batch=JSON.parse(native.categoryRecords(period,name,direction,offset));
    if(!batch.ok)throw Error(batch.error||'明细读取失败');
    const rows=batch.records.filter(r=>r.state==='POSTED'&&r.direction===direction);
    top=top.concat(rows.map(({id,merchant,amountCents,occurredAt})=>({id,merchant,amountCents,occurredAt}))).sort(byAmount).slice(0,statsPreviewLimit);
    offset+=batch.records.length;more=batch.hasMore;
   }while(more);
   result.set(name,top);
  }
  return result;
 };
 const pending=load().catch(error=>{cache.delete(type);throw error});
 cache.set(type,pending);return pending;
}
function loadedCategories(type){return ledgerView?.summary?.categories?.filter(r=>r.direction===(type==='income'?'INCOME':'EXPENSE'))||categoryTotals(monthRecords().filter(r=>r.direction===(type==='income'?'INCOME':'EXPENSE')))}
function remember(){try{native?.remember(JSON.stringify(getState()))}catch(_){}}
function getState(){const shot=page==='screenshot-review'||page===window.ThemeTwoAssetReview?.pageId;return {installmentView:page==='installments'?ThemeTwoInstallments.state():undefined,backupView:page==='backup-center'?ThemeTwoBackup.state():undefined,socialLedgerView:page==='social-ledger'?window.ThemeTwoSocialLedger?.state():undefined,gearStudioView:page==='gear-studio'?window.ThemeTwoGearStudio?.state():undefined,coolingPoolView:page==='cooling-pool'?window.ThemeTwoCoolingPool?.state():undefined,creditCyclesView:page==='credit-cycles'?window.ThemeTwoCreditCycles?.state():undefined,calendarView:page==='cashflow-calendar'?window.ThemeTwoCalendar?.state():undefined,sharedAaView:page==='shared-aa'?window.ThemeTwoSharedAA?.state():undefined,ledgerBooksView:page==='ledger-books'?window.ThemeTwoLedgerBooks?.state():undefined,reimbursementsView:page==='reimbursements'?window.ThemeTwoReimbursements?.state():undefined,budgetCenterView:page==='budget-center'?window.ThemeTwoBudget?.state():undefined,annualBillView:page==='annual-bill'?window.ThemeTwoAnnualBill?.state():undefined,paymentPlansView:page==='payment-plans'?window.ThemeTwoPaymentPlans?.state():undefined,wishSavingsView:page==='wish-savings'?window.ThemeTwoWishSavings?.state():undefined,milestonesView:page==='milestones'?window.ThemeTwoMilestones?.state():undefined,inviteHubView:page==='invite-hub'?window.ThemeTwoInviteHub?.state():undefined,memoryGalleryView:page==='memory-gallery'?window.ThemeTwoMemoryLane?.state():undefined,globalSearchView:page==='global-search'?window.ThemeTwoGlobalSearch?.state():undefined,billSearchView:page==='bill-search'?window.ThemeTwoBillSearch?.state():undefined,smartEntryView:page==='smart-entry'?window.ThemeTwoSmartEntry?.state():undefined,activeHubView:page==='active-hub'?window.ThemeTwoActiveHub?.state():undefined,pendingHubView:page==='pending-hub'?window.ThemeTwoPendingHub?.state():undefined,aboutView:(page==='about-app'||page==='about-updates'||page==='about-licenses-page')?window.ThemeTwoAbout?.state():undefined,dataPrivacyView:page==='data-privacy'?window.ThemeTwoDataPrivacy?.state():undefined,helpFeedbackView:(page==='help-feedback'||page==='support-ticket-detail')?window.ThemeTwoHelpFeedback?.state():undefined,privacyLockFrom:page==='privacy-lock'?privacyLockReturnPage:undefined,page:shot?'screenshot-review':(page==='account-add'||page==='asset-checkup')?'assets':page==='support-ticket-detail'?'help-feedback':(page==='about-updates'||page==='about-licenses-page')?'about-app':page==='monthly-review'?(window.LedgerAssetCfo?.monthlyReturnPage?.()||'home'):planReturnPage(page),recognitionFromHome:page==='recognition-settings'&&recognitionFromHome,trendDay:page==='trend'?trendDay:0,categoryExpense:page==='expense-category'?expenseCategoryLocation():null,recordPanel:recordPanelOpen,recordEditing,recordSource,searching,query,manualPanel:manualOpen,manualImportReturn,shotOrigin:shot?window.ThemeTwoScreenshotReview.origin():undefined,month,filter,expenseDetail,editorBaseline,draft:draft?{...draft,...readDraft()}:null,previewUrl,manual:{amount:$('manual-amount').value,note:$('manual-note').value,type:manualType,category:manualCategory,subCategory:manualSubCategory,reimbursePending:!!manualReimbursePending,merchant:manualPrefillMerchant,occurredAt:$('manual-occurred-at')?.value||'',keypadOpen:!!window.ThemeTwoManualKeypad?.isOpen?.(),billIcon:themeTwoIcons?.billDraft(manualCategory,manualType)},statsType,rankingType,statsYear:themeTwoStats?.year(),assetsHidden,vipFromBenefits:window.LedgerVip?.returningFromBenefits(),vipEntry:window.LedgerVip?.entryPage(),theme:window.LedgerThemeSettings?.state()}}
function go(id,selection=null,animate=true){
 cancelFolderFold();
 if(id==='import'&&manualOpen)manualImportReturn={page,detail:expenseDetail};else if(id!=='import')manualImportReturn=null;
 closeSheet(false);if(manualOpen||manualClosing)closeManual(false);if(recordPanelOpen||recordPanelClosing)closeRecordPanel(false);
 if(searching&&id!=='trend'&&(id!=='ledger'||selection))setSearchOpen(false,false);
 const next=id==='ledger'||id==='trend'?selection:null,scopeChanged=expenseDetail!==next;
 expenseDetail=next;if(next)filter='expense';
 const previous=page;page=id;showBudgetPage(previous,id,animate);
 if(previous==='ledger'&&id!=='ledger')window.LedgerBooks?.exitBatchMode?.();
 if(previous==='stats'&&id!=='stats')themeTwoStats?.restoreYear('');
 if(id==='expense-category')refreshExpenseCategory();
 else if(previous==='expense-category')document.title='77记账';
 if(scopeChanged){
  window.LedgerBooks?.exitBatchMode?.();
  $('ledger').classList.toggle('expense-detail',!!next);
  $('ledger').parentElement.classList.toggle('ledger-window',!next);
  document.querySelector('#ledger .ledger-title h1').textContent=next?expenseName()+'明细':'账单';
  viewLimit=200;viewKey='';refresh();
 }
 if(id==='import'&&!draft)newDraft();if(id==='manual')drawCategories();if(id==='stats')drawStats();if(id==='assets')drawAssets();if(id==='trend')drawTrendPage();if(id==='monthly-review')window.LedgerAssetCfo?.renderMonthlyReviewPage();if(id==='shared-aa')window.ThemeTwoSharedAA?.refresh?.();if(id==='ledger-books')window.ThemeTwoLedgerBooks?.refresh?.();if(id==='invite-hub')window.ThemeTwoInviteHub?.refresh?.();window.LedgerVip?.pageChanged(id,previous);window.AccountProfile?.pageChanged(id);window.LedgerThemeSettings?.pageChanged(id,previous);window.LedgerLifecycle?.emit('page',{id,previous,selection});remember();
}
function categoryStyle(r){return [iconForCategory(r.category),r.direction==='INCOME'?'pink':/交通|停车|高速/.test(r.category)?'blue':/购物|服饰|日用/.test(r.category)?'orange':'green']}
function ledgerIcon(r,pending=false){
 const wechat=r.paymentProvider==='wechat'&&['','其他','其他收入'].includes(String(r.category||'').trim());
 const [icon,color]=wechat?['weixin','green']:pending?['wand-magic-sparkles','blue']:categoryStyle(r);
 const categoryArt=themeTwoIcons&&!wechat&&!pending?themeTwoIcons.billArt(r):'';
 const fallback=LedgerThemes.component("app-ledger-icon", {icon, wechat, escapeText, r, categoryArt});
 if((categoryArt&&r.billIconId)||!r.hasMerchantIcon||!/^[a-f0-9]{64}$/.test(r.merchantIconKey||''))return LedgerThemes.component("app-ledger-icon-2", {color, fallback, categoryArt});
 return LedgerThemes.component("app-ledger-icon-3", {color, r, fallback, categoryArt});
}

function ledgerRecordRow(r){
 const pending=r.state==='REVIEW',income=r.direction==='INCOME',source=captureName(r)||'手动';
 const merchant=r.merchant||'待补全商户',rawCategory=r.category||'其他',category=formatCategoryLabel(rawCategory,r.subCategory);
 const categoryMeta=LedgerThemes.component("app-ledger-record-row", {expenseDetail, category, rawCategory, merchant, escapeText});
 const tone=['OCR','IMAGE'].includes(r.source)?'ai':r.source==='MANUAL'?'manual':'';
 const amount=expenseDetail?signedMoney(r.amountCents,income):`${income?'+':'−'}¥${money(r.amountCents)}`;
 return swipeRow(LedgerThemes.component("app-ledger-record-row-2", {pending, r, escapeText, merchant, income, money, category, source, ledgerIcon, localTime, categoryMeta, tone, amount}),r.id,false,merchant,false,r);
}

function syncFolderTabs(screen,direction){
 screen.dataset.direction=direction;
 for(const button of screen.querySelectorAll('.ledger-tabs [data-filter]')){
  const active=button.dataset.filter===direction;
  button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));
 }
}

function render(){
 const list=monthRecords(),total=loadedTotals(),[y,m]=month.split('-');
 const isThemeTwo=typeof LedgerThemes!=='undefined'&&Boolean(LedgerThemes.isExtended?.());
 $('ledger-month-value').textContent=isThemeTwo?`${y}.${m}`:`${y}年${Number(m)}月`;
 $('detail-month').textContent=`${y}年${Number(m)}月`;
 const selected=filter==='income'?'income':'expense',direction=selected==='income'?'INCOME':'EXPENSE';
 syncFolderTabs($('ledger'),filter);
 $('ledger-trend').disabled=false;
 const days=ledgerDays(),entryTotal=expenseDetail?days.reduce((n,r)=>n+r.amount,0):total[selected];
 const entryCount=expenseDetail?days.reduce((n,r)=>n+r.count,0):(total[selected+'Count']??list.filter(r=>r.direction===direction).length);
 document.querySelector('.balance-title').textContent=expenseDetail?'已入账支出':selected==='income'?'本月收入':'本月支出';
 document.querySelector('.balance-number').innerHTML=LedgerThemes.component("app-render", {money, entryTotal});
 $('home-count').textContent=`${expenseDetail?'共 ':''}${entryCount} 笔`;
 if(isThemeTwo){
  const avgEl=$('ledger-avg-hint');
  if(avgEl){
   if(!expenseDetail&&entryCount>0&&entryTotal>0){
    const nowYm=localTime(Date.now()).slice(0,7);
    const daysInM=new Date(Number(y),Number(m),0).getDate();
    const elapsed=month===nowYm?Math.max(1,Number(localTime(Date.now()).slice(8,10))):daysInM;
    const avgYuan=Math.round((entryTotal/elapsed)/100);
    avgEl.textContent=avgYuan>0?`· 日均 ¥${avgYuan.toLocaleString('en-US')}`:'';
   }else{avgEl.textContent=''}
  }
  const barsEl=$('ledger-mini-bars');
  if(barsEl&&!expenseDetail){
   const dirDays=(days||[]).filter(d=>d.direction===direction&&d.amount>0).sort((a,b)=>a.day-b.day);
   const sample=dirDays.slice(-5);
   if(sample.length){
    const maxV=Math.max(...sample.map(s=>s.amount),1);
    const padded=Array.from({length:5},(_,i)=>sample[i-(5-sample.length)]?.amount||0);
    barsEl.innerHTML=padded.map(v=>{const h=v>0?Math.max(26,Math.round((v/maxV)*100)):22;return `<i class="${v===maxV&&v>0?'is-hi':''}" style="height:${h}%"></i>`}).join('');
   }
  }
  const footEl=$('ledger-masthead-foot');
  if(footEl){
   if(expenseDetail){footEl.hidden=true;footEl.innerHTML=''}
   else{
    footEl.hidden=false;
    const pendingReimbCents=list.filter(r=>r.state==='POSTED'&&r.direction!=='INCOME'&&r.reimburseStatus==='PENDING').reduce((s,r)=>s+Number(r.amountCents||0),0);
    const compactMoney=cents=>{const v=Math.abs(Number(cents||0))/100;return v>=100&&Math.abs(v-Math.round(v))<0.005?Math.round(v).toLocaleString('en-US'):money(Math.abs(cents))};
    if(selected==='expense'){
     const netPersonal=Math.max(0,entryTotal-pendingReimbCents);
     const netAll=Number(total.income||0)-Number(total.expense||0);
     const secondStat=pendingReimbCents>0?`日常实支 <b>¥${money(netPersonal)}</b>`:`月结余 <b>${netAll<0?'-':''}¥${money(Math.abs(netAll))}</b>`;
     const rightChip=pendingReimbCents>0
      ?`<button type="button" class="ledger-reimb-foot-pill" id="ledger-reimb-jump">含待报销 ¥${compactMoney(pendingReimbCents)} ›</button>`
      :(ledgerView?.summary?.plans?.budget?.amount>0?`<span class="ledger-budget-foot-pill">月预算 ¥${compactMoney(ledgerView.summary.plans.budget.amount)}</span>`:'');
     footEl.innerHTML=`<span class="ledger-foot-stats"><span>收入 <b>¥${money(total.income||0)}</b></span><i class="ledger-foot-sep" aria-hidden="true">|</i><span>${secondStat}</span></span>${rightChip}`;
    }else{
     const netAll=Number(total.income||0)-Number(total.expense||0);
     footEl.innerHTML=`<span class="ledger-foot-stats"><span>支出 <b>¥${money(total.expense||0)}</b></span><i class="ledger-foot-sep" aria-hidden="true">|</i><span>月结余 <b>${netAll<0?'-':''}¥${money(Math.abs(netAll))}</b></span></span>`;
    }
    const jumpBtn=$('ledger-reimb-jump');
    if(jumpBtn)jumpBtn.onclick=e=>{e.stopPropagation();if(typeof openReimbursementPoolSheet==='function')openReimbursementPoolSheet(jumpBtn)};
   }
  }
 }
 renderBudgetHome();
 document.querySelector('.totals').innerHTML=LedgerThemes.component("app-render-2", {money, total});
 if(page==='trend')drawTrendPage();
 const search=query.toLowerCase();
 const shown=records.filter(r=>(r.state==='POSTED'||r.state==='REVIEW')&&(query||localMonth(r.occurredAt)===month)
  &&(filter==='income'?r.direction==='INCOME':r.direction!=='INCOME')
  &&(!query||[r.merchant,r.category,r.subCategory,r.note,r.transactionId,sourceNames[r.source]].some(v=>String(v||'').toLowerCase().includes(search))));
 const attempts=expenseDetail?[]:recognitionTasks.filter(t=>!t.recordId&&!['SKIPPED','DUPLICATE'].includes(t.status)&&localMonth(t.createdAt)===month&&(!query||[captureName(t),taskNames[t.status],t.message].some(v=>String(v||'').toLowerCase().includes(search))));
 const timeline=[...shown.map(record=>({record,time:record.occurredAt,id:record.id})),...attempts.map(task=>({task,time:task.createdAt,id:task.id}))].sort((a,b)=>b.time-a.time||b.id-a.id||Number(!!a.task)-Number(!!b.task));
 const groups=new Map();for(const item of timeline){const key=localTime(item.time).slice(0,10);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(item)}
 const dailyExpByDom=new Map(),dailyIncByDom=new Map();
 if(!query&&days)for(const row of days){
  if(row.direction==='EXPENSE')dailyExpByDom.set(row.day,(dailyExpByDom.get(row.day)||0)+row.amount);
  else if(row.direction==='INCOME')dailyIncByDom.set(row.day,(dailyIncByDom.get(row.day)||0)+row.amount);
 }
 const fallbackByDate=new Map();
 for(const r of records){
  if(r.state!=='POSTED'||(!query&&localMonth(r.occurredAt)!==month))continue;
  if(r.direction==='INCOME'&&r.reimburseOffsetBatchUid)continue;
  const k=localTime(r.occurredAt).slice(0,10);
  const slot=fallbackByDate.get(k)||{expense:0,income:0};
  if(r.direction==='INCOME')slot.income+=Number(r.amountCents||0);
  else slot.expense+=Number(r.amountCents||0);
  fallbackByDate.set(k,slot);
 }
 const today=localTime(Date.now()).slice(0,10),yesterday=localTime(Date.now()-86400000).slice(0,10),curYear=new Date().getFullYear();
 const timelineMarkup=[...groups].map(([key,items])=>{
  const rows=items.filter(item=>item.record).map(item=>item.record),d=new Date(items[0].time);
  const label=key===today?'今天':key===yesterday?'昨天':['星期日','星期一','星期二','星期三','星期四','星期五','星期六'][d.getDay()];
  const weekday=['周日','周一','周二','周三','周四','周五','周六'][d.getDay()];
  const relTag=key===today?'今天':key===yesterday?'昨天':'';
  const mm=String(d.getMonth()+1).padStart(2,'0'),dd=String(d.getDate()).padStart(2,'0');
  const mmdd=(query&&d.getFullYear()!==curYear?`${d.getFullYear()}年`:'')+`${mm}月${dd}日`;
  const fb=fallbackByDate.get(key)||{expense:0,income:0};
  const dayExpense=!query&&days?(dailyExpByDom.get(d.getDate())??fb.expense):fb.expense;
  const dayIncome=!query&&days?(dailyIncByDom.get(d.getDate())??fb.income):fb.income;
  const pending=rows.filter(r=>r.state==='REVIEW').length,dayTotal=selected==='income'?dayIncome:dayExpense;
  const hasPosted=rows.some(r=>r.state==='POSTED'),caption=pending?pending+' 笔待确认':hasPosted?'¥'+money(dayTotal):'识别记录';
  const entries=items.map(item=>item.task?recognitionRow(item.task):ledgerRecordRow(item.record)).join('');
  if(expenseDetail)return LedgerThemes.component("app-timeline-markup", {d, label, caption, entries});
  return LedgerThemes.component("app-timeline-markup-2", {key, d, query, label, mmdd, weekday, relTag, pending, hasPosted, caption, dayExpense, dayIncome, filter, money, escapeText, entries});
 }).join('');
 renderTimeline((query?'<p class="search-scope">搜索全部月份</p>':'')+(timelineMarkup||`<div class="empty-state">${query?'未找到匹配的账单':'暂无记录'}</div>`)+(ledgerView?.hasMore?'<button type="button" id="load-more-records" class="load-more-records">加载更多账单</button>':''));
 if($('load-more-records'))$('load-more-records').onclick=loadMoreRecords;
 $('entries').querySelectorAll('.merchant-icon > img:not(.category-image)').forEach(img=>{const failed=()=>{img.parentElement.classList.remove('merchant-icon');img.remove()};img.onerror=failed;if(img.complete&&!img.naturalWidth)failed()});
 $('entries').querySelectorAll('[data-record],[data-pending]').forEach(e=>e.onclick=()=>{if(window.LedgerBooks?.isBatchMode?.()){window.LedgerBooks.toggleBatchRecord(Number(e.dataset.record||e.dataset.pending));return}openRecord(Number(e.dataset.record||e.dataset.pending),{trigger:e})});
 $('entries').querySelectorAll('[data-task]').forEach(e=>e.onclick=()=>{if(window.LedgerBooks?.isBatchMode?.())return;openTask(Number(e.dataset.task),e.getBoundingClientRect())});
 bindSwipeRows();
 drawSettings();
 window.LedgerBooks?.paintBars();
 window.LedgerBooks?.paintOpsNotice?.();
 window.LedgerBooks?.syncBatchDom?.();
 window.LedgerLifecycle?.emit('render',{page,month,filter});
}
// Keep unchanged rows alive across native snapshot updates. Replacing a button
// between touch-down and touch-up cancels its click in Android WebView.
function renderTimeline(markup){
 if(ledgerTouchActive){ledgerRenderPending=true;return}
 if($('entries')._timelineMarkup===markup)return;
 const existing=new Map(Array.from($('entries').querySelectorAll('.swipe-row')).map(row=>[row.dataset.swipeKey,row]));
 const template=document.createElement('template');template.innerHTML=markup;
 template.content.querySelectorAll('.swipe-row').forEach(row=>{const previous=existing.get(row.dataset.swipeKey),html=row.outerHTML;if(previous&&previous._timelineMarkup===html)row.replaceWith(previous);else row._timelineMarkup=html});
 // Avoid detaching the touch target at all when the timeline has not changed.
 $('entries').textContent='';$('entries').appendChild(template.content);$('entries')._timelineMarkup=markup;
}
const taskNames={QUEUED:'等待识别',CAPTURING:'正在截图',RECOGNIZING:'AI 识别中',FAILED:'识别失败',NO_BILL:'未识别到账单',DUPLICATE:'已跳过重复',CANCELLED:'已停止',REVIEW:'待确认',SUCCEEDED:'已记账'};
function recognitionRow(t){const running=['CAPTURING','QUEUED','RECOGNIZING'].includes(t.status),label=taskNames[t.status]||'识别记录';return swipeRow(LedgerThemes.component("app-recognition-row", {running, t, escapeText, captureName, label, localTime}),t.id,true,'识别记录',running,null)}
function swipeRow(content,id,task,label,busy=false,record=null){return LedgerThemes.component("app-swipe-row", {task, id, escapeText, label, busy, content, record})}
function getSwipeDrawerWidth(row){
 const box=row?.querySelector('.swipe-actions');
 if(box){
  const w=Math.round(box.offsetWidth||box.getBoundingClientRect().width||0);
  if(w>0)return w+6;
 }
 return 80;
}
function setSwipeOpen(row,open){
 row.classList.toggle('swipe-open',open);row.classList.remove('swipe-dragging');
 const box=row.querySelector('.swipe-actions');
 if(box){
  const drawerW=getSwipeDrawerWidth(row);
  box.setAttribute('aria-hidden',String(!open));
  row.style.setProperty('--swipe-open-x',open?`-${drawerW}px`:'0px');
  row.style.setProperty('--swipe-drawer-w',`${drawerW}px`);
 }else{
  row.style.removeProperty('--swipe-open-x');
  row.style.removeProperty('--swipe-drawer-w');
 }
 row.querySelectorAll('.swipe-delete,[data-swipe-action]').forEach(btn=>{
  btn.tabIndex=open?0:-1;
  btn.setAttribute('aria-hidden',String(!open));
 });
 row.querySelector('.entry').style.removeProperty('transform');
}
function closeSwipeRows(except=null){$('entries')?.querySelectorAll('.swipe-open').forEach(row=>{if(row!==except)setSwipeOpen(row,false)})}
function openThemeTwoQuickClassifySheet(recordsList,triggerBtn=null,onDone=null){
 const items=(Array.isArray(recordsList)?recordsList:[recordsList]).filter(Boolean);
 if(!items.length)return;
 const first=items[0];
 const ids=items.map(r=>Number(r.id)).filter(n=>Number.isFinite(n)&&n>0);
 const allIncome=items.every(r=>r.direction==='INCOME');
 const directionType=allIncome?'income':'expense';
 let selectedCat=first.category||(directionType==='income'?'工资':'餐饮');
 let selectedSub=items.length===1?(first.subCategory||''):'';
 const totalCents=items.reduce((s,r)=>s+Math.abs(Number(r.amountCents||0)),0);
 const rawMerchant=String(first.merchant||'').trim();
 const sameSingleMerchant=items.every(r=>String(r.merchant||'').trim()===rawMerchant);
 const canRememberMerchant=directionType==='expense'&&sameSingleMerchant&&Boolean(window.LedgerMerchantRules?.isRememberable?.(rawMerchant));
 let rememberMerchant=canRememberMerchant;

 const options=categoryOptions(directionType);
 const catNames=[...new Set(options.map(([name])=>name))];
 if(selectedCat&&!catNames.includes(selectedCat))catNames.unshift(selectedCat);
 const rowArt=typeof ThemeTwoCategoryIcons!=='undefined'
  ?ThemeTwoCategoryIcons.billArt(first)
  :`<span>${escapeText(Array.from(selectedCat)[0]||'账')}</span>`;
 const titleText=items.length===1
  ?escapeText(rawMerchant||selectedCat||'账单')
  :(sameSingleMerchant&&rawMerchant?`${escapeText(rawMerchant)} · 已选 ${items.length} 笔`:`已选 ${items.length} 笔账单`);
 const subText=items.length===1
  ?`${allIncome?'+':'-'}¥${money(totalCents)} · 当前归属「${escapeText(formatCategoryLabel(selectedCat,selectedSub))}」`
  :`合计 ¥${money(totalCents)} · 点按贴纸或子类即刻归类`;
 const popularTags=directionType==='income'?['工资','奖金','兼职','礼金']:['通勤','报销','出差','聚餐'];
 const existingNote=items.length===1?String(first.note||''):'';

 const renderGridHtml=()=>catNames.map((name,idx)=>{
  const active=name===selectedCat;
  const art=typeof ThemeTwoCategoryIcons!=='undefined'
   ?ThemeTwoCategoryIcons.icon(name,directionType)
   :`<span>${escapeText(Array.from(name)[0])}</span>`;
  return `<button type="button" class="t2-qc-item${active?' is-active':''}" data-t2-qc-cat="${escapeText(name)}" aria-pressed="${active}">`+
   `<span class="t2-qc-circle tone-${idx%5}">${art}${active?'<i class="t2-qc-check" aria-hidden="true">✓</i>':''}</span>`+
   `<span class="t2-qc-name">${escapeText(name)}</span></button>`;
 }).join('');

 const renderSubsHtml=()=>{
  const subs=subcategoriesFor(selectedCat,directionType)||[];
  if(!subs.length){
   return `<div class="t2-qc-sub-head"><span class="t2-qc-sub-title">${escapeText(selectedCat)}</span><span class="t2-qc-sub-hint">点按贴纸即刻生效</span></div>`+
    `<div class="t2-qc-sub-pills"><button type="button" class="t2-qc-sub-pill is-active" data-t2-qc-sub="">✓ 归入「${escapeText(selectedCat)}」</button></div>`;
  }
  return `<div class="t2-qc-sub-head"><span class="t2-qc-sub-title">${escapeText(selectedCat)} · 二级细分</span><span class="t2-qc-sub-hint">点按即刻生效</span></div>`+
   `<div class="t2-qc-sub-pills">`+
   `<button type="button" class="t2-qc-sub-pill${!selectedSub?' is-active':''}" data-t2-qc-sub="">${!selectedSub?'✓ ':''}直入大类</button>`+
   subs.map(s=>{const on=selectedSub===s;return `<button type="button" class="t2-qc-sub-pill${on?' is-active':''}" data-t2-qc-sub="${escapeText(s)}">${on?'✓ ':''}${escapeText(s)}</button>`}).join('')+
   `</div>`;
 };

 showSheet('快捷修改分类',`<div class="t2-qc-sheet">`+
  `<div class="t2-qc-target">`+
   `<div class="t2-qc-target-left"><span class="t2-qc-target-icon category-art">${rowArt}</span><div class="t2-qc-target-copy"><b>${titleText}</b><small>${subText}</small></div></div>`+
   (canRememberMerchant?`<button type="button" class="t2-qc-rule-chip" id="t2-qc-rule-toggle" aria-pressed="true"><span>记住该商户</span><i class="t2-qc-switch" aria-hidden="true"></i></button>`:'')+
  `</div>`+
  `<div class="t2-qc-grid" id="t2-qc-grid">${renderGridHtml()}</div>`+
  `<div class="t2-qc-sub-box" id="t2-qc-sub-box">${renderSubsHtml()}</div>`+
  `<div class="t2-qc-foot">`+
   `<div class="t2-qc-tags">${popularTags.map(t=>{const has=existingNote.includes('#'+t);return `<button type="button" class="t2-qc-tag${has?' is-on':''}" data-t2-qc-tag="${escapeText(t)}">#${escapeText(t)}</button>`}).join('')}</div>`+
   `<button type="button" class="t2-qc-manage" id="t2-qc-manage">管理分类 ›</button>`+
  `</div>`+
 `</div>`,'t2-book-quick-category');

 const sheet=$('sheet');
 delete sheet.dataset.manual;
 if(triggerBtn)sheet._returnControl=triggerBtn;

 const commitCat=(pickedCat,pickedSub='')=>{
  if(!native?.batchUpdateRecords){notify('请在 Android 应用中修改分类');return}
  let res;
  try{res=JSON.parse(native.batchUpdateRecords(JSON.stringify({ids,category:pickedCat,subCategory:pickedSub})))}catch(_){res=null}
  if(!res?.ok){window.LedgerHaptics?.reject?.();notify(res?.error||'修改分类失败');return}
  let ruleSaved=false;
  if(rememberMerchant&&canRememberMerchant&&native?.saveMerchantCategoryRule){
   try{
    const rr=JSON.parse(native.saveMerchantCategoryRule(JSON.stringify({merchantName:rawMerchant,category:pickedCat,subCategory:pickedSub,applyToHistory:false,matchMode:'EXACT',targetBookUid:null,autoTag:'',autoReimburse:false,minAmountCents:0,afterHour:-1})));
    ruleSaved=Boolean(rr?.ok);
   }catch(_){}
  }
  window.LedgerHaptics?.confirm?.();
  if(typeof onDone==='function')onDone();
  closeSheet();viewKey='';refresh(true);
  const label=formatCategoryLabel(pickedCat,pickedSub);
  notify(items.length>1?`已将 ${items.length} 笔改为「${label}」`:`已改为「${label}」${ruleSaved?' · 已记住商户':''}`);
 };

 const ruleBtn=$('t2-qc-rule-toggle');
 if(ruleBtn){
  ruleBtn.onclick=()=>{
   rememberMerchant=!rememberMerchant;
   ruleBtn.setAttribute('aria-pressed',String(rememberMerchant));
   window.LedgerHaptics?.tick?.();
  };
 }
 const manageBtn=$('t2-qc-manage');
 if(manageBtn){
  manageBtn.onclick=()=>{
   manualType=directionType;
   showManualManager();
  };
 }
 sheet.querySelector('.t2-qc-sheet')?.addEventListener('click',e=>{
  const tagBtn=e.target.closest('[data-t2-qc-tag]');
  if(tagBtn){
   const tag=tagBtn.dataset.t2QcTag||'';
   if(!tag||!native?.batchUpdateRecords)return;
   let res;
   try{res=JSON.parse(native.batchUpdateRecords(JSON.stringify({ids,addTag:tag})))}catch(_){res=null}
   if(res?.ok){
    tagBtn.classList.add('is-on');
    window.LedgerHaptics?.tick?.();
    viewKey='';refresh(true);
    notify(`已追加 #${tag}`);
   }
   return;
  }
  const subBtn=e.target.closest('[data-t2-qc-sub]');
  if(subBtn){commitCat(selectedCat,subBtn.dataset.t2QcSub||'');return}
  const catBtn=e.target.closest('[data-t2-qc-cat]');
  if(!catBtn)return;
  const nextCat=catBtn.dataset.t2QcCat||'';
  if(!nextCat)return;
  const subs=subcategoriesFor(nextCat,directionType)||[];
  if(!subs.length||nextCat===selectedCat){
   commitCat(nextCat,'');
   return;
  }
  window.LedgerHaptics?.tick?.();
  selectedCat=nextCat;selectedSub='';
  const grid=$('t2-qc-grid'),subBox=$('t2-qc-sub-box');
  if(grid)grid.innerHTML=renderGridHtml();
  if(subBox)subBox.innerHTML=renderSubsHtml();
 });
}
window.openThemeTwoQuickClassifySheet=openThemeTwoQuickClassifySheet;
function openQuickCategorySheet(record,triggerBtn){
 if(typeof LedgerThemes!=='undefined'&&Boolean(LedgerThemes.isExtended?.())){
  openThemeTwoQuickClassifySheet([record],triggerBtn);
  return;
 }
 const directionType=record.direction==='INCOME'?'income':'expense';
 let selectedCat=record.category||'餐饮',selectedSub=record.subCategory||'';
 showSheet(`修改分类 · ${record.merchant||record.category||'账单'}`,LedgerThemes.picker("category-catalog",{categoryOptions,manualOption,manualCategory:selectedCat,directionType,selectedCategory:selectedCat,hideManage:true}),'ledger-quick-category');
 $('sheet').dataset.manual='categories';
 const sheet=$('sheet'),catalog=sheet.querySelector('.manual-catalog');
 const applyQuickCat=(pickedCat,pickedSub='')=>{
  if(!native?.batchUpdateRecords){notify('请在 Android 应用中修改分类');return}
  let res;
  try{res=JSON.parse(native.batchUpdateRecords(JSON.stringify({ids:[record.id],category:pickedCat,subCategory:pickedSub})))}
  catch(_){res=null}
  if(!res?.ok){window.LedgerHaptics?.reject?.();notify(res?.error||'修改分类失败');return}
  window.LedgerHaptics?.confirm?.();
  closeSheet();viewKey='';refresh(true);notify(`已改为「${formatCategoryLabel(pickedCat,pickedSub)}」`);
 };
 const syncQuickSubs=()=>{
  let bar=$('quick-cat-sub-ribbon');
  const subs=subcategoriesFor(selectedCat,directionType);
  if(!subs.length){bar?.remove();return}
  if(!bar&&catalog){bar=document.createElement('div');bar.id='quick-cat-sub-ribbon';bar.className='manual-sub-ribbon quick-cat-sub-ribbon';catalog.after(bar)}
  if(!bar)return;
  bar.innerHTML=`<div class="manual-sub-scroll"><button type="button" class="manual-sub-pill${!selectedSub?' is-active':''}" data-quick-sub="" aria-pressed="${!selectedSub}">不选直入 ${escapeText(selectedCat)}</button>${subs.map(s=>`<button type="button" class="manual-sub-pill${selectedSub===s?' is-active':''}" data-quick-sub="${escapeText(s)}" aria-pressed="${selectedSub===s}">${escapeText(s)}</button>`).join('')}</div>`;
 };
 syncQuickSubs();
 sheet.querySelector('.manual-sheet')?.addEventListener('click',e=>{
  const subBtn=e.target.closest('[data-quick-sub]');
  if(subBtn){applyQuickCat(selectedCat,subBtn.dataset.quickSub||'');return}
  const choice=e.target.closest('[data-manual-category]');
  if(!choice)return;
  applyQuickCat(choice.dataset.manualCategory,'');
 });
 if(triggerBtn)$('sheet')._returnControl=triggerBtn;
}
function toggleSwipeReimburse(record){
 if(record.direction==='INCOME'){window.LedgerHaptics?.reject?.();notify('收入账单不支持标记报销');return}
 if(record.reimburseStatus==='REIMBURSED'){window.LedgerHaptics?.light?.();notify('该笔已完成报销核销，可在报销页查看');return}
 if(!native?.batchUpdateRecords){notify('请在 Android 应用中更新报销状态');return}
 const action=record.reimburseStatus==='PENDING'?'CLEAR':'MARK_PENDING';
 let res;
 try{res=JSON.parse(native.batchUpdateRecords(JSON.stringify({ids:[record.id],reimburseAction:action})))}
 catch(_){res=null}
 if(!res?.ok){window.LedgerHaptics?.reject?.();notify(res?.error||'报销状态更新失败');return}
 window.LedgerHaptics?.confirm?.();viewKey='';refresh(true);
 notify(action==='MARK_PENDING'?'已标为待报销（不计预算）':'已取消待报销');
}
function repeatFromSwipeRecord(record){
 window.LedgerHaptics?.step?.();
 beginManual(true);
 manualType=record.direction==='INCOME'?'income':'expense';
 manualCategory=record.category||(manualType==='income'?'工资':'餐饮');
 manualSubCategory=record.subCategory||'';
 manualReimbursePending=manualType!=='income'&&record.reimburseStatus==='PENDING';
 manualPrefillMerchant=record.merchant&&record.merchant!==manualCategory?record.merchant:'';
 const amtStr=record.amountCents>0
  ?(record.amountCents%100===0?String(record.amountCents/100):(record.amountCents/100).toFixed(2).replace(/0$/,''))
  :'';
 if($('manual-amount'))$('manual-amount').value=amtStr;
 window.ThemeTwoManualKeypad?.reset?.(amtStr,{skipRemember:true});
 window.ThemeTwoManualKeypad?.open?.({focusAmount:true});
 if($('manual-note'))$('manual-note').value=record.note||'';
 syncManualReimburseToggle();window.ThemeTwoManualAA?.sync?.(manualType,false);
 drawCategories();sizeManualAmount();syncManualThemeTwoChrome();
 window.syncManualQuickBar?.();window.ThemeTwoManualKeypad?.syncHorizontalFades?.();
 remember();
}
function bindSwipeRows(){
 const scrollHost=$('ledger')?.querySelector('.ledger-scroll');
 if(scrollHost&&!scrollHost._swipeScrollBound){
  scrollHost._swipeScrollBound=true;
  scrollHost.addEventListener('scroll',()=>closeSwipeRows(),{passive:true});
 }
 $('entries').querySelectorAll('.swipe-row').forEach(row=>{
  if(row._swipeBound)return;row._swipeBound=true;
  const entry=row.querySelector('.entry');
  const actionButtons=[...row.querySelectorAll('.swipe-delete,[data-swipe-action]')];
  let gesture=null,suppressUntil=0,longPressTimer=0;
  const clearLongPress=()=>{if(longPressTimer){clearTimeout(longPressTimer);longPressTimer=0}};
  const triggerBatchLongPress=()=>{
   const recId=Number(entry.dataset.record||entry.dataset.pending);
   if(!Number.isFinite(recId)||recId<=0||row.classList.contains('swipe-open')||$('ledger')?.classList.contains('expense-detail')||window.LedgerBooks?.isBatchMode?.())return false;
   clearLongPress();gesture=null;suppressUntil=Date.now()+650;
   closeSwipeRows();
   window.LedgerHaptics?.light?.();
   window.LedgerBooks?.enterBatchMode?.(recId);
   return true;
  };
  const bindActionTap=(btn,activate)=>{
   let press=null,pointerHandled=false;
   btn.addEventListener('pointerdown',e=>{pointerHandled=true;if(e.isPrimary===false||e.button>0||btn.disabled||!row.classList.contains('swipe-open'))return;press={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};try{btn.setPointerCapture(e.pointerId)}catch(_){}});
   btn.addEventListener('pointermove',e=>{if(press?.id===e.pointerId&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>10)press.moved=true});
   btn.addEventListener('pointercancel',()=>{press=null});
   btn.addEventListener('pointerup',e=>{if(press?.id!==e.pointerId)return;const p=press;press=null;const r=btn.getBoundingClientRect();if(p.moved||Math.hypot(e.clientX-p.x,e.clientY-p.y)>10||e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)return;e.preventDefault();activate()});
   btn.onclick=e=>{if(!pointerHandled||e.detail===0)activate()};
  };
  entry.addEventListener('pointerdown',e=>{
   if(window.LedgerBooks?.isBatchMode?.()||e.isPrimary===false||e.button>0)return;
   const rowIsOpen=row.classList.contains('swipe-open');
   closeSwipeRows(row);
   const maxOpen=getSwipeDrawerWidth(row),now=performance.now();
   gesture={id:e.pointerId,x:e.clientX,y:e.clientY,lastX:e.clientX,lastT:now,vx:0,base:rowIsOpen?-maxOpen:0,maxOpen,axis:'',hapticFired:rowIsOpen};
   clearLongPress();
   if(!rowIsOpen&&!$('ledger')?.classList.contains('expense-detail')&&(entry.dataset.record||entry.dataset.pending)){
    longPressTimer=setTimeout(()=>{
     longPressTimer=0;
     if(!gesture||gesture.axis)return;
     triggerBatchLongPress();
    },360);
   }
  });
  entry.addEventListener('pointermove',e=>{
   if(!gesture||e.pointerId!==gesture.id)return;
   const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;
   if(Math.hypot(dx,dy)>8)clearLongPress();
   if(!gesture.axis&&Math.max(Math.abs(dx),Math.abs(dy))>8){
    gesture.axis=(gesture.base===0&&dx>0)?'y':(Math.abs(dx)>Math.abs(dy)*1.25?'x':'y');
    if(gesture.axis==='x')try{entry.setPointerCapture(e.pointerId)}catch(_){}
   }
   if(gesture.axis!=='x')return;
   row.classList.add('swipe-dragging');e.preventDefault();
   const now=performance.now(),dt=Math.max(1,now-gesture.lastT);
   gesture.vx=(e.clientX-gesture.lastX)/dt;gesture.lastX=e.clientX;gesture.lastT=now;
   const rawX=gesture.base+dx;
   const nextX=rawX>0?0:rawX<-gesture.maxOpen?-gesture.maxOpen+(rawX+gesture.maxOpen)*0.22:rawX;
   const threshold=Math.min(64,Math.round(gesture.maxOpen*0.34));
   if(!gesture.hapticFired&&nextX<=-threshold){gesture.hapticFired=true;window.LedgerHaptics?.step?.()}
   entry.style.transform=`translateX(${nextX.toFixed(1)}px)`;suppressUntil=Date.now()+400;
  });
  const finish=e=>{
   clearLongPress();
   if(!gesture||e.pointerId!==gesture.id)return;
   if(gesture.axis==='x'){
    const curX=Math.min(0,gesture.base+(e.clientX-gesture.x));
    const threshold=Math.min(64,Math.round(gesture.maxOpen*0.34));
    const open=e.type!=='pointercancel'&&(gesture.vx>0.35?false:(curX<=-threshold||(gesture.vx<-0.32&&curX<-18)));
    setSwipeOpen(row,open);suppressUntil=Date.now()+400;
   }
   gesture=null;
  };
  // Android implicitly captures the original text/icon target. Its release bubbles
  // when capture moves to this button; that is not cancellation of our gesture.
  entry.addEventListener('pointerup',finish);entry.addEventListener('pointercancel',finish);
  entry.addEventListener('lostpointercapture',e=>{if(e.target===entry&&gesture){clearLongPress();row.classList.remove('swipe-dragging');entry.style.removeProperty('transform');gesture=null}});
  entry.addEventListener('contextmenu',e=>{if(ledgerTouchActive||Date.now()<suppressUntil){e.preventDefault();if(ledgerTouchActive&&(!gesture||!gesture.axis))triggerBatchLongPress()}});
  entry.addEventListener('click',e=>{if(Date.now()<suppressUntil||row.classList.contains('swipe-open')){e.preventDefault();e.stopImmediatePropagation();if(Date.now()>=suppressUntil)setSwipeOpen(row,false)}},true);
  row.addEventListener('keydown',e=>{if(e.key==='Escape')setSwipeOpen(row,false)});
  actionButtons.forEach(btn=>{
   bindActionTap(btn,()=>{
    if(!row.classList.contains('swipe-open')||btn.disabled)return;
    const action=btn.dataset.swipeAction||(btn.classList.contains('swipe-delete')?'delete':'');
    if(action==='delete'){deleteEntry(Number(btn.dataset.deleteId),btn.dataset.deleteTask==='true');return}
    const recId=Number(btn.dataset.recordId);
    const rec=records.find(r=>r.id===recId);
    setSwipeOpen(row,false);
    if(!rec){notify('账单已不存在');return}
    if(action==='category')openQuickCategorySheet(rec,entry);
    else if(action==='reimburse')toggleSwipeReimburse(rec);
    else if(action==='repeat')repeatFromSwipeRecord(rec);
   });
  });
 });
}
document.addEventListener('pointerdown',e=>{if(!e.target.closest?.('.swipe-row')&&!e.target.closest?.('dialog[open]'))closeSwipeRows()});
$('entries').addEventListener('pointerdown',e=>{if(e.isPrimary!==false)ledgerTouchActive=true},true);
function finishLedgerTouch(){ledgerTouchActive=false;if(ledgerRenderPending){ledgerRenderPending=false;setTimeout(()=>render(),80)}}
document.addEventListener('pointerup',finishLedgerTouch,true);document.addEventListener('pointercancel',finishLedgerTouch,true);window.addEventListener('blur',finishLedgerTouch);
function openTask(id,anchor=null){const t=recognitionTasks.find(t=>t.id===id);if(!t){notify('识别记录已不存在');return}if(t.recordId){openRecord(t.recordId,{trigger:document.activeElement});return}recordReturnControl=document.activeElement;editorBaseline=null;draft={id:0,recognitionTaskId:t.id,taskStatus:t.status,source:t.source,captureMode:/^(page_auto|wechat_auto|payment_auto)/.test(String(t.origin||''))?'page':'',amount:'',merchant:'',category:'其他',subCategory:'',direction:'EXPENSE',occurredAt:t.createdAt,note:'',reason:t.message,state:'REVIEW',rawText:''};working=['CAPTURING','QUEUED','RECOGNIZING'].includes(t.status);importError=t.status==='FAILED'?t.message:'';previewUrl=t.hasScreenshot?'https://appassets.androidplatform.net/task-capture/'+t.id+'.jpg':'';updateEditor();showRecordPanel(anchor);remember()}
function syncTaskEditor(){if((!recordPanelOpen&&page!=='import')||!draft?.recognitionTaskId)return;const t=recognitionTasks.find(t=>t.id===draft.recognitionTaskId);if(!t)return;
 // Imports can land outside the source page's month, filter or loaded batch.
 if(t.recordId&&(working||manualImportReturn)){openRecord(t.recordId,{keepPreview:true});return}
 if(t.status!==draft.taskStatus||(!previewUrl&&t.hasScreenshot)){draft={...draft,...readDraft(),taskStatus:t.status,reason:t.message};working=['CAPTURING','QUEUED','RECOGNIZING'].includes(t.status);importError=t.status==='FAILED'?t.message:'';if(t.hasScreenshot)previewUrl='https://appassets.androidplatform.net/task-capture/'+t.id+'.jpg';updateEditor();remember()}}
function capsuleBounds(){return {left:innerWidth/2-80,top:innerHeight-90,width:160,height:52}}
function fluidPanel(panel,origin,reverse=false,done=()=>{}){
 FluidMotion.run(panel,origin,reverse,done,$('record-shade'));
}
function usesThemeTwoRecordCheck(){
 return !!draft?.id&&draft.state==='REVIEW'&&!draft.refund&&LedgerThemes.isExtended();
}
function positionRecordCheck(panel,enabled){
 if(panel.classList.contains('record-check')===enabled)return;
 const editor=$('import');
 panel.classList.toggle('record-check',enabled);
 editor.querySelector(enabled?'.editor-tools':'.scanning').before($('capture-gallery'),editor.querySelector('.scanner'));
 $('record-merchant-label').classList.toggle('sr-only',enabled);
 $('record-amount-label').classList.toggle('sr-only',enabled);
 $('note').placeholder=enabled?'添加备注':'添加备注（可选）';
 if(enabled)editor.querySelector('.amount-row').before(editor.querySelector('.record-identity'));
}
function showRecordPanel(origin){
 if(page==='import')go('ledger');
 if(recordPanelClosing)closeRecordPanel(false);
 if(recordPanelOpen)return;
 closeSheet(false);
 const panel=$('record-panel'),fullPage=!!draft.id;
 recordHome=document.createComment('record-editor-home');
 $('import').inert=false;$('import').removeAttribute('inert');
 $('import').before(recordHome);
 panel.querySelector('.record-panel-content').append($('import'));
 recordPanelOpen=true;
 panel.hidden=false;panel.open=true;panel.scrollTop=0;
 $('record-shade').hidden=fullPage;
 if(fullPage){
  recordSource??={scrollTop:$(page).scrollTop};
  panel.classList.add('record-page');
  panel.removeAttribute('role');panel.removeAttribute('aria-modal');panel.removeAttribute('aria-label');
  panel.setAttribute('aria-labelledby','record-page-title');
  panel.querySelector('.record-page-header').hidden=false;
  $('record-merchant-label').hidden=false;
  $('record-amount-label').classList.remove('sr-only');
  panel.querySelector('.amount-row').after(panel.querySelector('.record-identity'));
  positionRecordCheck(panel,usesThemeTwoRecordCheck());
  native?.setHomeChrome(true);
  updateAmountSign();renderRecordPage();
 }else{
  recordAnchor=origin||capsuleBounds();
 }
 PanelFocus.activate(panel,recordReturnControl);
 if(!fullPage)fluidPanel(panel,recordAnchor);
 window.LedgerLifecycle?.emit('record',{action:'open',draft,editing:recordEditing,source:recordSource,returnList:recordSource?.returnList??null});
 remember();
}
function closeRecordPanel(animate=true,done=()=>{}){
 const panel=$('record-panel');
 if(!panel.open){done();return}
 const fullPage=panel.classList.contains('record-page');
 recordPanelOpen=false;recordPanelClosing=true;
 const finish=()=>{
  if(!fullPage)FluidMotion.stop(panel);
  panel.removeAttribute('style');panel.classList.remove('morphing');panel._fade?.cancel();panel._fade=null;
  panel.querySelector('.record-panel-content').style.opacity='1';
  panel.hidden=true;panel.open=false;$('record-shade').hidden=true;
  if(fullPage){
   positionRecordCheck(panel,false);
   panel.classList.remove('record-page','record-viewing','record-awaiting');
   panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','识别记录');
   panel.removeAttribute('aria-labelledby');
   panel.querySelector('.record-page-header').hidden=true;
   $('record-page-summary').hidden=true;
   $('record-merchant-label').hidden=true;
   $('record-amount-label').classList.add('sr-only');
   $('direction').before(panel.querySelector('.record-identity'));
   document.title=page==='expense-category'?$('expense-category-title').textContent+' · 77记账':'77记账';
    native?.setHomeChrome(usesEdgeChrome($(page)));
   updateAmountSign();
  }
  if(recordHome){recordHome.replaceWith($('import'));recordHome=null}
  PanelFocus.release(panel);recordPanelClosing=false;
  recordEditing=false;recordSource=null;
  window.LedgerLifecycle?.emit('record',{action:'close',draft:null,editing:false,source:null});
  remember();done();
 };
 if(animate&&!fullPage)fluidPanel(panel,recordAnchor,true,finish);else finish();
}
function settingsHelp(){showSheet('如何记账',LedgerThemes.overlay("help"))}
let recognitionFromHome=false;
function openRecognitionSettings(fromHome=false,animate=true){
 recognitionFromHome=fromHome;
 if($('profile-extra-apps'))$('profile-extra-apps').open=false;
 go('recognition-settings',null,animate);
 $('recognition-settings').scrollTop=0;
 if(LedgerThemes.isExtended())window.ThemeTwoSmartCapsule?.onOpen?.();
 $('recognition-settings-title').focus({preventScroll:true});
}
function closeRecognitionSettings(){
 if(LedgerThemes.isExtended())window.ThemeTwoSmartCapsule?.clearRehearsal?.();
 if(recognitionFromHome==='themes'){go('themes');window.ThemeTwoAppearanceStudio?.openTab?.('details');$('t2-bento-capsule')?.focus({preventScroll:true});return;}
 if(recognitionFromHome==='data-privacy'){go('data-privacy');window.ThemeTwoDataPrivacy?.refresh?.();$('dp-metric-capture')?.focus({preventScroll:true});return;}
 if(recognitionFromHome==='help-feedback'){go('help-feedback');window.ThemeTwoHelpFeedback?.refresh?.();$('hf-topic-capture')?.focus({preventScroll:true});return;}
 if(recognitionFromHome==='global-search'){go('global-search');window.ThemeTwoGlobalSearch?.refresh?.();$('gs-input')?.focus({preventScroll:true});return;}
 go(recognitionFromHome?'home':'settings');
 $(recognitionFromHome?'onboard-step-capture':'profile-recognition-entry')?.focus({preventScroll:true});
}
function resolveAppVersionLabel(){
 const raw=String(appVersion||'').trim();
 if(raw)return raw.startsWith('v')||raw.startsWith('V')?`v${raw.slice(1)}`:`v${raw}`;
 try{
  const diag=native?.supportDiagnostics?JSON.parse(native.supportDiagnostics()):null;
  const diagVer=String(diag?.appVersion||'').trim();
  if(diagVer)return diagVer.startsWith('v')||diagVer.startsWith('V')?`v${diagVer.slice(1)}`:`v${diagVer}`;
 }catch(_){}
 return '';
}
function drawAboutPage(){
 const versionLabel=resolveAppVersionLabel();
 const entryVersion=$('profile-about-version');
 const entryUpdate=$('profile-about-update');
 if(entryVersion){
  const updateVisible=!!(entryUpdate&&!entryUpdate.hidden);
  entryVersion.textContent=versionLabel;
  entryVersion.hidden=!versionLabel||updateVisible;
 }
 window.ThemeTwoAbout?.refresh?.();
}
function openAboutPage(animate=true){
 drawAboutPage();
 if(window.ThemeTwoAbout?.open&&$('about-app')){window.ThemeTwoAbout.open({animate});return}
 go('about-app',null,animate);
 $('about-app').scrollTop=0;
 $('about-app-title')?.focus({preventScroll:true});
}
function closeAboutPage(){
 if(window.ThemeTwoAbout?.close&&$('about-app')){window.ThemeTwoAbout.close();return}
 go('settings');
 $('profile-about')?.focus({preventScroll:true});
}
let privacyLockReturnPage='settings';
function openPrivacyLockPage(animate=true,fromPage='settings'){
 privacyLockReturnPage=fromPage||'settings';
 window.LedgerEnhancements?.syncPrivacyLockPage?.();
 go('privacy-lock',null,animate);
 $('privacy-lock').scrollTop=0;
 $('privacy-lock-title')?.focus({preventScroll:true});
}
function closePrivacyLockPage(){
 if(privacyLockReturnPage==='data-privacy'&&$('data-privacy')){
  privacyLockReturnPage='settings';
  go('data-privacy');
  window.ThemeTwoDataPrivacy?.refresh?.();
  $('dp-metric-lock')?.focus({preventScroll:true});
  return;
 }
 if(privacyLockReturnPage==='global-search'&&$('global-search')){
  privacyLockReturnPage='settings';
  go('global-search');
  window.ThemeTwoGlobalSearch?.refresh?.();
  $('gs-input')?.focus({preventScroll:true});
  return;
 }
 privacyLockReturnPage='settings';
 go('settings');
 $('profile-app-lock')?.focus({preventScroll:true});
}
function checkAboutUpdate(){
 if(LedgerThemes.isExtended()&&$('about-updates')&&window.ThemeTwoAbout?.openUpdates){window.ThemeTwoAbout.openUpdates();return}
 if(native?.openAppUpdate){native.openAppUpdate();return}
 if(window.LedgerEnhancements?.openAppUpdate&&window.__ledgerBookSnapshot?.appUpdate){
  window.LedgerEnhancements.openAppUpdate();
  return;
 }
 notify(resolveAppVersionLabel()?`当前已是最新版本（${resolveAppVersionLabel()}）`:'当前已是最新版本');
}
function openAboutLicenses(){
 if(LedgerThemes.isExtended()&&$('about-licenses-page')&&window.ThemeTwoAbout?.openLicenses){window.ThemeTwoAbout.openLicenses();return}
 if(native?.licensesFrom){native.licensesFrom(nativeOrigin($('about-licenses')));return}
 if(native?.licenses){native.licenses();return}
 showSheet('许可与第三方声明',LedgerThemes.overlay("licenses-web"));
}
function privacyFromEl(el){
 if(LedgerThemes.isExtended()&&$('data-privacy')&&window.ThemeTwoDataPrivacy?.open){
  window.ThemeTwoDataPrivacy.open({returnPage:page==='about-app'?'about-app':'settings',returnFocus:el?.id||'about-privacy'});
  return;
 }
 const target=el||$('profile-privacy');
 if(native?.privacyFrom)native.privacyFrom(nativeOrigin(target));
 else if(native)native.privacy();
 else showSheet('截图与账本保存在本机',LedgerThemes.overlay("privacy-web"));
}
function syncClassicCaptureBackend(){
 const root=document.getElementById('settings');
 if(!root||LedgerThemes.isExtended())return;
 const health=(captureHealth&&typeof captureHealth==='object')?captureHealth:{};
 const pref=String(health.backendPreference||'auto').toLowerCase();
 const pstate=String(health.privilege?.state||'');
 const labels={auto:'当前走'+(health.backend==='privilege'?'特权识别':health.backend==='accessibility'?'无障碍':'_NA_'),privilege:pstate||'未知',accessibility:health.permitted?'服务已开启':'服务未开启'};
 root.querySelectorAll('[data-capture-backend]').forEach(btn=>{
  const v=String(btn.dataset.captureBackend||'auto').toLowerCase();
  btn.setAttribute('aria-checked',String(v===pref));
  if(!btn.onclick)btn.onclick=()=>{
   if(!native||typeof native.setCaptureBackend!=='function')return;
   let res;try{res=JSON.parse(native.setCaptureBackend(v.toUpperCase()))}catch{return}
   if(!res||res.ok!==true)return;
   root.querySelectorAll('[data-capture-backend]').forEach(b=>b.setAttribute('aria-checked',String(b===btn)));
  };
 });
 const status=document.getElementById('profile-capture-backend-status');
 if(status)status.textContent=labels[pref]||labels.auto.replace('_NA_','不可用');
}function drawSettings(){
 for(const toggle of document.querySelectorAll('[data-payment-app]')) {
  const app=automatic.applications.find(a=>a.packageName===toggle.dataset.paymentApp);
  const enabled=Boolean(automatic.enabled&&app?.selected);
  const compact=toggle.closest('.profile-extra-apps')!==null;
  toggle.setAttribute('aria-checked',String(enabled));
  toggle.disabled=!app||(!app.installed&&!(compact?enabled:app.selected));
  toggle.title=app&&!app.installed?'请先安装'+app.label:'';
  const status=$(toggle.getAttribute('aria-describedby'));
  status.textContent=!app?'':!app.installed?'未安装':!enabled?'已关闭':!channels.ocr.permitted?'等待授权':automationRunning?'运行中':'正在启动';
  if(compact)status.hidden=!app||app.installed;
 }
 const incomeToggle=$('profile-income-auto');
 if(incomeToggle){
  const incEnabled=automatic.incomeAutoCapture!==false;
  incomeToggle.setAttribute('aria-checked',String(incEnabled));
  incomeToggle.disabled=!native;
  const incStatus=$('profile-income-auto-status');
  if(incStatus)incStatus.textContent=incEnabled?'已开启':'已关闭';
 }
 const shake=channels.ocr,toggle=$('profile-shake'),status=document.querySelector('[data-channel-info="ocr"]');
 toggle.disabled=status.disabled=!shake;
 toggle.setAttribute('aria-checked',String(Boolean(shake?.enabled)));
 const label=!shake?'':!shake.enabled?'已关闭':!shake.permitted?'等待授权':automationRunning?'运行中':'正在启动';
 const authorization=shake&&!shake.enabled&&shake.permitted?' · 系统仍授权':'';
 const detail=shake?.enabled&&captureHealth.enabled&&!captureHealth.ready?' · 检查后台设置':'';
 const description=label+authorization+detail;
 if(!LedgerThemes.isExtended())$('profile-shake-status').textContent=label;
 $('profile-shake-description').textContent=description;
 status.setAttribute('aria-label','摇一摇记账状态'+(description?'，'+description:''));
 if(LedgerThemes.isExtended())window.ThemeTwoSmartCapsule?.syncSettings?.();
 syncClassicCaptureBackend(); drawAboutPage();
}
function showTrendDetails(){
 if(LedgerThemes.isExtended())ThemeTwoTrend.reset();
 trendDay=0;go('trend',expenseDetail);
 $('trend').scrollTop=0;$('trend-back').focus({preventScroll:true});
}
function closeTrendPage(){
 if(LedgerThemes.isExtended()&&ThemeTwoTrend.backToMonth())return;
 go('ledger',expenseDetail);$('ledger-trend').focus({preventScroll:true});
}

function refresh(reset=false){
 if(reset)viewKey='';
 if(page==='expense-category')refreshExpenseCategory();
 if(!native){render();syncManualThemeTwoChrome();return true}
 try{
  const scope=listScope();
  const result=JSON.parse(native.snapshotFirst?native.snapshotFirst(month,query,filter==='income'?'INCOME':'EXPENSE',viewKey,expenseScope()):native.snapshotView?native.snapshotView(month,query,viewLimit,filter==='income'?'INCOME':'EXPENSE',viewKey):native.snapshot());
  if(result.error||result.ok===false)throw Error(result.error);
  statsSnapshotError='';
  if(result.unchanged)return false;
  themeTwoIcons?.update(result.categoryIcons);
  const retainTail=!!native.snapshotFirst&&loadedScope===scope&&dataRevision===result.dataRevision&&records.length>(result.records||[]).length;
  const previousView=ledgerView;
  records=retainTail?[...result.records,...records.slice(result.records.length)]:result.records;
  viewKey=result.viewKey||'';dataRevision=result.dataRevision||'';loadedScope=scope;
  ledgerView=result.ledgerView||null;
  if(retainTail&&ledgerView){ledgerView.hasMore=previousView.hasMore;ledgerView.nextCursor=previousView.nextCursor}
  recognitionTasks=result.recognitionTasks||[];channels=result.channels;accounts=result.accounts||[];assetPulse=result.assetPulse||null;bankOptions=result.bankOptions||[];customCategories=result.customCategories||{expense:[],income:[]};if(result.subcategories)subcategories=result.subcategories;automationRunning=!!result.automationRunning;automatic=result.automatic||{enabled:false,applications:[]};screenshotStorage=result.screenshotStorage||{};captureHealth=result.captureHealth||{enabled:false,ready:false};if(result.version)appVersion=String(result.version);
  window.LedgerAssetCfo?.invalidateCache();
  if(window.LedgerBooks)window.LedgerBooks.syncSnapshot(result);else window.__ledgerBookSnapshot=result;
  window.LedgerSupport?.syncSnapshot?.(result);
  showUndo(result.pendingDeletion);render();syncTaskEditor();syncRecordHistory();syncManualThemeTwoChrome();return true;
 }catch(error){
  viewKey='';const reason=error.message||'账本读取失败';statsSnapshotError=reason;showBudgetError(reason);
  if(page==='ledger'){
   syncFolderTabs($('ledger'),filter);
   document.querySelector('#ledger .balance-number').textContent='—';$('home-count').textContent='';
   $('ledger-trend').disabled=true;
   renderTimeline(`<p class="sheet-copy" role="alert">${escapeText(reason)}</p><button class="load-more-records" type="button" onclick="refresh()">重试</button>`);
  }else if(page==='trend')renderTrendError(reason);else if(page==='stats')drawStats();else if(page!=='home'&&page!=='plans')notify(reason);
  console.error('读取账本',error);return false;
 }
}
function loadMoreRecords(){
 if(loadingPage)return;
 if(!native?.recordPage){viewLimit+=200;refresh();return}
 const cursor=ledgerView?.nextCursor;if(!cursor)return;
 loadingPage=true;
 try{
  const result=JSON.parse(native.recordPage(month,query,filter==='income'?'INCOME':'EXPENSE',cursor.occurredAt,cursor.id,dataRevision,expenseScope()));
  if(!result.ok)throw Error(result.error);
  if(result.reset){viewKey='';refresh();notify('账本已更新，请继续加载');return}
  const knownIds=new Set(records.map(r=>r.id));records.push(...result.records.filter(r=>!knownIds.has(r.id)));
  ledgerView.hasMore=result.ledgerView.hasMore;ledgerView.nextCursor=result.ledgerView.nextCursor;render();
 }catch(_){notify('更多账单读取失败，请重试')}finally{loadingPage=false}
}
function newDraft(){editorBaseline=null;const bookUid=window.LedgerBooks?.defaultDraftBookUid?.()??null;const bookName=window.LedgerBooks?.activeBookName?.()||'日常账本';draft={id:0,amount:'',direction:'EXPENSE',merchant:'',category:'餐饮',subCategory:'',occurredAt:Date.now(),note:'',state:'REVIEW',source:'MANUAL',reason:'',rawText:'',bookUid,bookName};window.LedgerBooks?.setDraftBook(bookUid,bookName,null);previewUrl='';importError='';updateEditor()}
function readRecord(id,summary=records.find(r=>r.id===id)){
 if(!native?.recordDetails){
  if(!summary)throw Error('账单已不存在');
  return summary;
 }
 const details=JSON.parse(native.recordDetails(id));
 if(!details.ok)throw Error(details.error);
 return {...summary,...details.record,rawText:details.rawText,history:details.history};
}
const recordScreenshot=record=>record.hasScreenshot?'https://appassets.androidplatform.net/record-capture/'+record.id+'.jpg':'';
function syncRecordHistory(){
 if(!draft?.id||(!recordPanelOpen&&page!=='import'))return;
 const current=records.find(r=>r.id===draft.id);if(!current)return;
 const revision=r=>JSON.stringify([r.refund,r.historyRevision,r.hasScreenshot,r._storedMerchant??r.merchant,r.hasMerchantIcon,r.merchantIconKey,r.merchantIconRevision,r.iconStatus,r.paymentProvider]);
 if(revision(current)===revision(draft))return;
 const wasDirty=editorDirty(),edits=readDraft(),financialChanged=current.amountCents!==draft.amountCents;
 const merchant=edits.merchant===(draft._storedMerchant??draft.merchant)?current.merchant:edits.merchant;
 let loaded;
 try{loaded=readRecord(current.id)}catch(error){notify(error.message);return}
 draft=wasDirty?{...loaded,...edits,merchant,_storedMerchant:loaded.merchant,amount:financialChanged?(loaded.amountCents/100).toFixed(2):edits.amount}:loaded;
 previewUrl=recordScreenshot(loaded);
 updateEditor();if(!wasDirty)editorBaseline=JSON.stringify(readDraft());remember();
}
function readDraft(){return {merchant:$('merchant').value,category:$('record-category-value')?.dataset?.category||$('category').textContent,subCategory:$('record-category-value')?.dataset?.subCategory||'',amount:$('amount').value,direction:$('direction').dataset.value,occurredAt:draft&&(draft.refund||localTime(draft.occurredAt)===$('occurred-at').value)?draft.occurredAt:new Date($('occurred-at').value).getTime(),note:$('note').value,bookUid:window.LedgerBooks?window.LedgerBooks.getDraftBookUid():(draft?.bookUid??null),reimburseStatus:$('direction').dataset.value==='EXPENSE'?($('record-reimburse-box')?.dataset.status||'NONE'):'NONE',excludeFromBudget:$('direction').dataset.value==='EXPENSE'&&Boolean($('record-exclude-budget')?.checked)}}
function syncRecordInlineSubRibbon(){
 const el=$('record-sub-ribbon');
 if(!el)return;
 const viewing=recordPanelOpen&&draft?.id&&draft.state==='POSTED'&&!recordEditing;
 if(!draft||working||draft.refund||viewing){el.hidden=true;el.innerHTML='';return}
 const cat=($('record-category-value')?.dataset?.category||'其他').trim()||'其他';
 const curSub=($('record-category-value')?.dataset?.subCategory||'').trim();
 const subs=subcategoriesFor(cat,$('direction').dataset.value);
 if(!subs.length){el.hidden=true;el.innerHTML='';return}
 el.hidden=false;
 el.innerHTML=`<div class="manual-sub-scroll"><button type="button" class="manual-sub-pill${!curSub?' is-active':''}" data-record-sub="" aria-pressed="${!curSub}">不选直入大类</button>${subs.map(s=>`<button type="button" class="manual-sub-pill${curSub===s?' is-active':''}" data-record-sub="${escapeText(s)}" aria-pressed="${curSub===s}">${escapeText(s)}</button>`).join('')}</div>`;
 el.onclick=e=>{
  const btn=e.target.closest('[data-record-sub]');
  if(!btn)return;
  window.LedgerHaptics?.light?.();
  const nextSub=btn.dataset.recordSub||'';
  $('record-category-value').dataset.subCategory=nextSub;
  $('record-category-value').textContent=formatCategoryLabel(cat,nextSub);
  syncRecordInlineSubRibbon();
  syncSameMerchantHint();
  remember();
 };
}
function syncReimburseBox(status=($('record-reimburse-box')?.dataset.status||'NONE'),exclude=Boolean($('record-exclude-budget')?.checked)){
 const box=$('record-reimburse-box'),excludeRow=$('record-exclude-budget-row'),excludeCb=$('record-exclude-budget');
 if(!box)return;
 const hidden=!draft||working||draft.refund||$('direction').dataset.value!=='EXPENSE';
 box.hidden=hidden;
 if(hidden)return;
 box.dataset.status=status;
 box.querySelectorAll('[data-reimburse-status]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.reimburseStatus===status)));
 if(excludeCb)excludeCb.checked=exclude;
 if(excludeRow)excludeRow.hidden=status==='NONE'&&!exclude;
}
function syncSameMerchantHint(){
 const row=$('same-merchant-sync-row'),check=$('same-merchant-sync-check'),label=$('same-merchant-sync-label');
 if(!row||!check||!label)return;
 if(!draft||working||draft.refund||$('direction').dataset.value!=='EXPENSE'){row.hidden=true;return}
 const merch=($('merchant').value||'').trim(),cat=($('record-category-value').dataset.category||$('record-category-value').textContent||'其他').trim()||'其他',subCat=($('record-category-value').dataset.subCategory||'').trim(),fullLabel=formatCategoryLabel(cat,subCat);
 const rememberable=window.LedgerMerchantRules?window.LedgerMerchantRules.isRememberable(merch):(!!merch&&!['未填写商户','微信支付','微信红包','转账','扫二维码付款','二维码收款'].includes(merch));
 if(!rememberable){row.hidden=true;return}
 let count=0;
 if(native?.sameMerchantBillCount){
  try{
   const res=JSON.parse(native.sameMerchantBillCount(JSON.stringify({merchantName:merch,excludeId:draft.id||0,category:cat,subCategory:subCat})));
   if(res?.ok)count=Number(res.count||0);
  }catch(_){}
 }else{
  const key=merch.toLowerCase();
  count=records.filter(r=>r.state==='POSTED'&&r.direction==='EXPENSE'&&r.id!==(draft.id||0)&&String(r.merchant||'').trim().toLowerCase()===key&&((r.category||'其他')!==cat||String(r.subCategory||'').trim()!==subCat)).length;
 }
 label.textContent=count>0?`记住此商户以后均归为「${fullLabel}」，并同步修改 ${count} 笔同商户支出`:`记住此商户以后均归为「${fullLabel}」`;
 row.hidden=false;
}
function updateEditor(){
 if(!draft)return;
 const cat=draft.category||'其他',sub=draft.subCategory||'';
 $('merchant').value=draft.merchant||'';$('record-category-value').dataset.category=cat;$('record-category-value').dataset.subCategory=sub;$('record-category-value').textContent=formatCategoryLabel(cat,sub);
 $('occurred-at').value=localTime(draft.occurredAt||Date.now());updateTimeChip();
 const posted=draft.state==='POSTED',amount=$('amount');
 amount.parentElement.classList.remove('error-field');amount.removeAttribute('aria-invalid');
 amount.value=draft.amount??(draft.amountCents==null?'':posted?(draft.amountCents/100).toFixed(2):String(draft.amountCents/100));
 $('note').value=draft.note||'';$('direction').dataset.value=draft.direction||'EXPENSE';
 $('direction').textContent=draft.direction==='INCOME'?'收入':'支出';updateAmountSign();syncRecordInlineSubRibbon();
 $('source-label').textContent=draft.captureMode==='page'?'交易自动识别':({OCR:'摇一摇识别',IMAGE:'截图识别',SMS:'短信记账',NOTIFICATION:'通知记账',MANUAL:'手动记账'})[draft.source]||'';
 const editor=$('import'),automatic=['SMS','NOTIFICATION'].includes(draft.source),aiRecord=['OCR','IMAGE'].includes(draft.source);
 editor.classList.toggle('standard-record',!!draft.id&&(automatic||draft.source==='MANUAL'));editor.classList.toggle('ai-record',aiRecord);editor.classList.toggle('posted-record',posted);
 editor.classList.toggle('compact-record',!!(draft.id||draft.recognitionTaskId));
 const hero=editor.querySelector('.record-hero');hero.hidden=!draft.id;hero.innerHTML=draft.id?ledgerIcon(draft):'';
 const original=$('original-message');original.hidden=true;original.querySelector('p').textContent=draft.rawText||'';
document.querySelector('#import .pending').textContent=draft.recognitionTaskId?(taskNames[draft.taskStatus]||'识别记录'):(posted?'已入账':'待确认');$('editor-title').textContent=captureName(draft)||'手动记账';$('delete-record').hidden=(!draft.id&&!draft.recognitionTaskId)||working;$('delete-record').textContent=draft.recognitionTaskId?'删除识别记录':'删除账单';$('raw-text-button').hidden=!draft.rawText;document.querySelector('.editor-tools').style.display=draft.rawText?'flex':'none';
 $('review-reason').hidden=posted||!draft.reason||(usesThemeTwoRecordCheck()&&draft.reason==='请确认微信支付账单');
 $('review-reason').textContent=draft.reason||'';
 const scanner=document.querySelector('.scanner');scanner.hidden=draft.source==='MANUAL'&&!!draft.id;const canPick=!working&&!draft.id&&!draft.recognitionTaskId,canView=!!previewUrl&&!working;scanner.setAttribute('aria-disabled',String(!canPick&&!canView));scanner.setAttribute('aria-label',canView?'查看原始截图':canPick?'选择支付截图':'暂无原始截图');scanner.tabIndex=canPick||canView?0:-1;scanner.classList.toggle('placeholder',!previewUrl);scanner.classList.toggle('has-preview',!!previewUrl);$('capture-preview').hidden=!previewUrl;if(previewUrl)$('capture-preview').src=previewUrl;
 document.querySelector('.scanning').textContent=working?(draft.taskStatus==='CAPTURING'?'正在获取账单截图…':draft.taskStatus==='QUEUED'?'已获取截图，等待识别…':'正在识别账单…'):importError||(previewUrl?'本次识别截图 · 请核对记账信息':draft.id?(draft.source==='OCR'||draft.source==='IMAGE'?'这笔历史记录未保存原始截图，可查看识别原文并核对字段':'此记录来自'+(captureName(draft)||'手动记账')+'，没有截图'):'点击上方选择支付截图，自动识别');
 document.querySelector('.scanner').classList.toggle('no-record-image',!!(draft.id||draft.recognitionTaskId)&&!previewUrl);
 document.querySelector('#import .page-title h1').textContent=draft.recognitionTaskId?'识别记录':draft.id?'账单详情':'截图智能导入';
 document.querySelector('#import .subtitle').textContent=draft.id?(posted?'已自动入账，可编辑或删除':'请补全提示项后保存'):'主动选择支付截图，自动识别后本地记账';
 document.querySelector('#import .subtitle').hidden=!!draft.id;
 document.querySelector('.scanning').classList.toggle('recognition-error',!!importError);document.querySelector('.scanning').hidden=!!draft.id||!!draft.recognitionTaskId&&!working;document.querySelector('.dots').hidden=!!draft.id;
 document.querySelectorAll('.dots span').forEach((e,i)=>e.classList.toggle('active',working?i===0:i===1));scanner.classList.toggle('working',working);
 const refundPending=!!draft.refund&&!posted;
 document.querySelector('#import-form .primary').disabled=working;document.querySelector('#import-form .primary').hidden=refundPending;document.querySelector('#import-form .primary').textContent=working?'识别中，请稍候':posted?'保存修改':'确认记账';document.querySelectorAll('#merchant,#amount,#note,#category,#time-label,#record-book').forEach(e=>e.disabled=working);
 if($('same-merchant-sync-check')){$('same-merchant-sync-check').checked=false;$('same-merchant-sync-check').disabled=working}
 syncReimburseBox(draft.reimburseStatus||'NONE',Boolean(draft.excludeFromBudget));
 syncSameMerchantHint();
 $('amount').readOnly=!!draft.refund;$('amount').min=posted&&draft.refund?'0':'0.01';$('merchant').readOnly=!!draft.refund;$('time-label').disabled=working||!!draft.refund;if($('record-book'))$('record-book').disabled=working||!!draft.refund;
 $('category').setAttribute('aria-label',draft.refund?'修改分类':'修改分类与收支方向');
 $('refund-match').hidden=!refundPending||!(draft.refundCandidateCount>0);$('refund-match').disabled=working;
 $('refund-summary').hidden=!draft.refund;
 if(draft.refund){const r=draft.refund;$('refund-summary').textContent=refundPending?`原付 ¥${money(r.originalAmountCents)} · ${r.mode==='single'?'本次':'累计'}成功退款 ¥${money(r.refundedCents)}`:`${r.refundedCents===r.originalAmountCents?'已全额退款 · ':''}原付 ¥${money(r.originalAmountCents)} · 已退 ¥${money(r.refundedCents)} · 实付 ¥${money(draft.amountCents)}`}
 renderCaptureGallery();
 if(recordPanelOpen&&draft.id)renderRecordPage();
}
function renderRecordPage(){
 const panel=$('record-panel'),summary=$('record-page-summary'),posted=draft.state==='POSTED',viewing=posted&&!recordEditing;
 const title=viewing?'账单详情':posted?'编辑账单':'核对账单';
 panel.classList.toggle('record-viewing',viewing);
 panel.classList.toggle('record-awaiting',!posted);
 $('record-page-title').textContent=title;
 document.title=title+' · 77记账';
 $('record-page-edit').hidden=!viewing;
 $('record-page-save').hidden=viewing||!posted;
 summary.hidden=!viewing;
 syncRecordInlineSubRibbon();
 if(!viewing){summary.replaceChildren();return}
 const income=draft.direction==='INCOME',name=draft.merchant||draft.category;
 const row=(label,value)=>LedgerThemes.component("app-row", {label, escapeText, value});
 summary.innerHTML=LedgerThemes.component("app-render-record-page", {ledgerIcon, draft, escapeText, name, income, money, row, localTime, captureName, $});
 window.LedgerLifecycle?.emit('record',{action:'render',draft,editing:recordEditing,source:recordSource,returnList:recordSource?.returnList??null});
}
function historyKind(item){return ({payment:'付款截图',payment_supplement:'补充截图',refund_pending:'退款截图',partial_refund:'退款截图',full_refund:'退款截图',refund_supplement:'退款补图'})[item.kind]||'账单截图'}
function renderCaptureGallery(){
 const history=draft?.history||[],section=$('capture-gallery'),scroll=section.querySelector('.capture-thumbnails')?.scrollLeft||0;
 const available=history.filter(item=>item.hasScreenshot).length;
 const emptyCheck=usesThemeTwoRecordCheck()&&!available&&(history.length>0||!previewUrl||draft.source==='MANUAL');
 section.hidden=!emptyCheck&&(!draft?.id||history.length===0||draft.source==='MANUAL');
 if(section.hidden){section.innerHTML='';return}
 document.querySelector('.scanner').hidden=true;
 if(emptyCheck){
  const additionalText=history.find(item=>item.rawText&&item.rawText!==draft.rawText);
  section.innerHTML=LedgerThemes.component("app-record-check-empty-capture", {additionalText});
 }else{
  section.innerHTML=LedgerThemes.component("app-render-capture-gallery", {available, history, historyKind, escapeText});
  section.querySelector('.capture-thumbnails').scrollLeft=scroll;
 }
 section.querySelectorAll('[data-history-sequence]').forEach(button=>button.onclick=()=>viewHistory(Number(button.dataset.historySequence)));
}
function viewHistory(sequence){
 const history=draft?.history||[],index=history.findIndex(item=>item.sequence===sequence);if(index<0)return;
 showSheet('原始截图',LedgerThemes.overlay("capture-history", {history, escapeText, historyKind}));
 $('sheet').classList.add('capture-viewer');
 const pages=$('capture-pages');let current=index;
 const describe=()=>{const item=history[current];$('sheet-title').textContent=`${historyKind(item)} · ${current+1} / ${history.length}`;$('capture-position').textContent=`${current+1} / ${history.length}`;$('capture-previous').disabled=current===0;$('capture-next').disabled=current===history.length-1;$('capture-description').innerHTML=LedgerThemes.component("app-capture-description", {localTime, item, money, escapeText})};
 const move=delta=>pages.scrollTo({left:Math.max(0,Math.min(history.length-1,current+delta))*pages.clientWidth,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
 $('capture-previous').onclick=()=>move(-1);$('capture-next').onclick=()=>move(1);
 pages.onkeydown=e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();move(e.key==='ArrowLeft'?-1:1)}};
 pages.onscroll=()=>{const next=Math.max(0,Math.min(history.length-1,Math.round(pages.scrollLeft/Math.max(1,pages.clientWidth))));if(next!==current){current=next;describe()}};
 pages.scrollLeft=index*pages.clientWidth;describe();
}
function chooseRefundTarget(){if(!native||!draft?.id)return;try{const result=JSON.parse(native.refundCandidates(draft.id));if(!result.ok){notify(result.error||'无法读取原账单');return}showSheet('选择退款对应的原账单',LedgerThemes.picker("refund-original", {result, escapeText, localTime, money}));for(const target of result.candidates)$('sheet-content').querySelector(`[data-refund-target="${target.id}"]`).onclick=()=>confirmRefundTarget(target)}catch(_){notify('读取失败，请稍后重试')}}
function confirmRefundTarget(target){
 if(!draft?.refund)return;
 const pendingId=draft.id;
 showSheet('确认更新原账单？',LedgerThemes.overlay("refund-confirm", {escapeText, target, localTime, money, draft}));
 $('refund-back').onclick=chooseRefundTarget;
 $('confirm-refund').onclick=()=>{
  const result=JSON.parse(native.confirmRefund(pendingId,target.id));
  if(!result.ok){notify(result.error);return}
  closeSheet(false);refresh();
  if(page==='stats')drawStats();
  try{reviewRecordPage(result.id)}catch(error){leaveRecordPage();notify('退款已处理，'+error.message);return}
  notify(result.updated?'退款已更新':'该退款已记录');
 };
}
function updateTimeChip(){$('record-time-value').textContent=$('occurred-at').value.replace('T',' ').replace(/-/g,'/');$('time-label').title='修改交易时间：'+$('record-time-value').textContent}
function updateAmountSign(){
 const income=$('direction').dataset.value==='INCOME';
 $('amount-sign').textContent=recordPanelOpen&&draft?.id?'¥':'¥ '+(income?'+':'-');
 $('record-category-value').dataset.direction=income?'收入 · ':'支出 · ';
}
function applyRecord(record){draft={...record,_storedMerchant:record.merchant};window.LedgerBooks?.setDraftBook(record.bookUid??null,record.bookName??null,record.bookUid??null);previewUrl=recordScreenshot(record);working=false;importError='';updateEditor();editorBaseline=JSON.stringify(readDraft());window.LedgerLifecycle?.emit('record',{action:'apply',draft,editing:recordEditing,source:recordSource})}
function openRecord(id,{keepPreview=false,trigger=null,returnList=null,summary}={}){
 if(keepPreview&&recordPanelOpen&&draft?.id===id)return;
 let record;
 try{record=readRecord(id,summary)}catch(error){notify(error.message);return}
 const control=trigger||(recordPanelOpen?recordReturnControl:document.activeElement);
 if(recordPanelOpen||recordPanelClosing)closeRecordPanel(false);
 if(keepPreview&&page==='import'&&manualImportReturn){
  go(manualImportReturn.page,manualImportReturn.detail,false);
 }else if(!['home','ledger','stats','expense-category'].includes(page)&&!((page==='trend'||page==='cashflow-calendar'||page==='shared-aa'||page==='ledger-books'||page==='reimbursements'||page==='payment-plans'||page==='memory-gallery'||page==='global-search'||page==='bill-search'||page==='active-hub'||page==='pending-hub')&&LedgerThemes.isExtended()))go('ledger');
 recordReturnControl=control;
 recordSource={scrollTop:$(page).scrollTop,returnList};
 applyRecord(record);
 showRecordPanel();
}
function editRecordPage(){
 recordEditing=true;
 renderRecordPage();
 $('record-panel').scrollTop=0;
 $('record-page-back').focus({preventScroll:true});
 remember();
}
function reviewRecordPage(id){
 const record=readRecord(id);
 recordEditing=false;
 applyRecord(record);
 $('record-panel').scrollTop=0;
 $('record-page-edit').focus({preventScroll:true});
 remember();
}
function leaveRecordPage(){
 const {scrollTop,returnList}=recordSource,source=$(page),id=draft.id,trigger=recordReturnControl;
 draft=null;editorBaseline=null;working=false;previewUrl='';
 closeRecordPanel(false);
 source.scrollTop=scrollTop;
 if(page==='expense-category')restoreExpenseCategoryAfterResize(scrollTop);
 if(returnList){restoreRecordList(returnList);return}
 if(!trigger?.isConnected)source.querySelector(`[data-record="${id}"],[data-pending="${id}"],[data-stats-record="${id}"]`)?.focus({preventScroll:true});
}
function restoreRecordList(list){
 if(list.kind==='merchant-profile'&&window.ThemeTwoMerchantProfile?.restore)return window.ThemeTwoMerchantProfile.restore(list);
 if(list.kind==='stats-subcategory'&&themeTwoStats?.showSubcategoryDetails)return themeTwoStats.showSubcategoryDetails(list.parent,list.rawSub,list.label,list.type,list);
 if(list.kind==='stats-tag'&&themeTwoStats?.showTagDetails)return themeTwoStats.showTagDetails(list.tag,list.type,list);
 if(list.type==='review')showPendingBills(list);
 else if(themeTwoStats)return themeTwoStats.showDetails(list.name,list.type,list);
 else showCategoryDetails(list.name,list.type,list);
 const sheet=$('sheet');
 if(sheet.open)sheet._recordList=list;
}
function pickImage(){if(draft?.id||draft?.recognitionTaskId){notify('原始截图仅供核对，不能替换；请从新增入口导入新截图');return}if(working){notify('正在识别，请稍候');return}if(native)native.importImage();else notify('请在 Android 应用中导入截图')}
function viewOrPickImage(){if(previewUrl&&!working){showSheet('原始截图',LedgerThemes.overlay("capture-image", {escapeText, previewUrl}));$('sheet').classList.add('capture-viewer');return}pickImage()}
function editorDirty(){return !!draft?.id&&editorBaseline!==null&&JSON.stringify(readDraft())!==editorBaseline}
function cancelEditor(force=false){
 if(!force&&editorDirty()){
  showSheet('保留这次修改？',LedgerThemes.overlay("discard-record"));
  $('keep-editing').onclick=()=>closeSheet();$('discard-edits').onclick=()=>{closeSheet(false);cancelEditor(true)};return;
 }
 if(recordPanelOpen&&draft?.id){
  if(recordEditing){
   try{reviewRecordPage(draft.id)}catch(error){notify(error.message)}
  }else leaveRecordPage();
  return;
 }
 const returnPage=manualImportReturn?.page??(recordPanelOpen?page:'ledger'),returnDetail=manualImportReturn?manualImportReturn.detail:expenseDetail;
 const done=()=>{draft=null;editorBaseline=null;working=false;previewUrl='';go(returnPage,returnDetail)};
 if(recordPanelOpen)closeRecordPanel(true,done);else done();
}
function setChannel(key,enabled){if(native){native.setChannel(key,enabled);setTimeout(refresh,100)}else notify('系统权限需要在 Android 应用中开启')}
function revokeChannel(key){if(native){native.revokeChannel(key);setTimeout(refresh,100)}else notify('请在 Android 应用中管理系统授权')}
function privacy(){if(LedgerThemes.isExtended()&&$('data-privacy')&&window.ThemeTwoDataPrivacy?.open){window.ThemeTwoDataPrivacy.open({returnPage:'settings',returnFocus:'profile-privacy'});return}if(native?.privacyFrom)native.privacyFrom(nativeOrigin($('profile-privacy')));else if(native)native.privacy();else showSheet('截图与账本保存在本机',LedgerThemes.overlay("privacy-web"))}
function sheetUsesMorph(variant=''){return variant!=='account-review'&&!variant.startsWith('wish-')&&!variant.startsWith('t2-book-')}
function showSheet(title,html,variant=''){
 document.querySelector('.toast')?.classList.remove('show');
 const morph=!themeTwoSheetMotion&&sheetUsesMorph(variant);
 const panel=$('sheet'),wasOpen=panel.open,wasClosing=sheetClosing;sheetClosing=false;panel.classList.remove('sheet-closing','capture-viewer');delete panel.dataset.fileOperation;delete panel.dataset.planBook;delete panel.dataset.manual;
 panel.dataset.sheetVariant=variant;panel._recordList=null;
 $('wish-sheet-footer').hidden=true;$('wish-sheet-footer').replaceChildren();
 const undo=panel.querySelector('#delete-undo');if(undo)document.body.append(undo);
 $('sheet-title').textContent=title;$('sheet-content').innerHTML=html;$('sheet-content').scrollTop=0;
 queueMicrotask(()=>window.LedgerLifecycle?.emit('sheet',{action:'open',variant,title,wasOpen,panel}));
 if(wasOpen){
  if(themeTwoSheetMotion)themeTwoSheetMotion.swap(panel,wasClosing);
  else if(!morph)FluidMotion.stop(panel);else if(wasClosing||panel._morph)FluidMotion.run(panel,sheetAnchor,false,()=>{},null);
  (panel.querySelector('#sheet-content [autofocus]')||(!panel.contains(document.activeElement)?panel.querySelector('.sheet-close'):null))?.focus({preventScroll:true});
  return;
 }
 sheetAnchor=clickOrigin()||capsuleBounds();panel._returnControl=lastControl;
 if(themeTwoSheetMotion){themeTwoSheetMotion.show(panel,variant);return}
 if(morph)panel.classList.add('fluid-pending');
 panel.showModal();
 if(!morph)return;
 // Establish the transparent backdrop before removing the pending state.
 getComputedStyle(panel,'::backdrop').opacity;
 // Delay one frame so callers can finish bank fields, image-viewer class and title.
 requestAnimationFrame(()=>{if(panel.open&&!sheetClosing&&panel.dataset.sheetVariant===variant)FluidMotion.run(panel,sheetAnchor,false,()=>{},null)});
}
function closeSheet(animate=true){
 const panel=$('sheet');if(!panel?.open||themeTwoIcons?.back())return;if(sheetClosing&&animate)return;sheetClosing=true;panel.classList.add('sheet-closing');
 const closedVariant=panel.dataset.sheetVariant||'';
 const finish=()=>{themeTwoSheetMotion?.stop(panel);FluidMotion.stop(panel);panel.close();delete panel.dataset.sheetVariant;panel._recordList=null;const undo=panel.querySelector('#delete-undo');if(undo)document.body.append(undo);panel.classList.remove('capture-viewer','sheet-closing');sheetClosing=false;window.LedgerLifecycle?.emit('sheet',{action:'close',variant:closedVariant,panel});if(panel._returnControl?.isConnected)panel._returnControl.focus({preventScroll:true})};
 if(themeTwoSheetMotion)themeTwoSheetMotion.close(panel,animate,finish);
 else if(animate&&sheetUsesMorph(panel.dataset.sheetVariant))FluidMotion.run(panel,sheetAnchor,true,finish,null);else finish();
}
$('sheet').addEventListener('cancel',e=>{e.preventDefault();if($('sheet').dataset.sheetVariant==='statement-reconcile'&&window.LedgerStatementReconciler?.handleSubOverlayBack?.())return;closeSheet()});
$('sheet').addEventListener('click',e=>{if(e.target===$('sheet')){const r=$('sheet').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeSheet()}});
function about(){
 if(LedgerThemes.isExtended()&&$('about-app')){openAboutPage();return}
 if(native?.aboutFrom)native.aboutFrom(nativeOrigin($('profile-about')));else if(native)native.about();else showSheet('关于77记账',LedgerThemes.overlay("about-web"))
}
function submitDraft(confirmDuplicate=false){
 const edited=draft?.state==='POSTED',fullPage=recordPanelOpen&&!!draft?.id;
 if(fullPage&&edited&&!recordEditing)return;
 if(draft?.refund&&!edited){chooseRefundTarget();return}
 if(working){notify('正在识别，请稍候');return}
 const values=readDraft(),amount=$('amount');
 amount.parentElement.classList.remove('error-field');amount.removeAttribute('aria-invalid');
 if(!/^\d+(\.\d{1,2})?$/.test(values.amount)||(Number(values.amount)===0&&!(draft?.refund&&edited&&draft.amountCents===0))){
  window.LedgerHaptics?.reject?.();
  amount.parentElement.classList.add('error-field');amount.setAttribute('aria-invalid','true');amount.focus();
  notify('请输入大于零、最多两位小数的金额');return;
 }
 if(!Number.isFinite(values.occurredAt)){window.LedgerHaptics?.reject?.();$('time-label').focus();notify('请选择有效交易时间');return}
 if(!native){notify('请在 Android 应用中保存账单');return}
 const syncCheck=$('same-merchant-sync-check'),syncRow=$('same-merchant-sync-row'),syncChecked=!!(syncCheck?.checked&&syncRow&&!syncRow.hidden);
 const result=JSON.parse(native.save(JSON.stringify({...values,id:draft?.id||0,recognitionTaskId:draft?.recognitionTaskId||0,confirmDuplicate,rememberMerchantRule:syncChecked,applyMerchantRuleToHistory:syncChecked})));
 if(result.vipRequired){window.LedgerBooks?.handleVipRequired(result);return}
 if(result.duplicateRequired){
  showSheet('疑似重复，仍然保存？',LedgerThemes.overlay("duplicate-record"));
  $('confirm-duplicate').onclick=()=>submitDraft(true);return;
 }
 if(!result.ok){window.LedgerHaptics?.reject?.();notify(result.error||'保存失败，请重试');return}
 window.LedgerHaptics?.confirm?.();
 if(fullPage){
  closeSheet(false);refresh();if(page==='stats')drawStats();if(page==='cashflow-calendar')window.ThemeTwoCalendar?.refresh?.();if(page==='reimbursements')window.ThemeTwoReimbursements?.refresh?.();if(page==='ledger-books')window.ThemeTwoLedgerBooks?.refresh?.();if(page==='global-search')window.ThemeTwoGlobalSearch?.refresh?.();if(page==='bill-search')window.ThemeTwoBillSearch?.refresh?.();
  if(edited){
   try{reviewRecordPage(result.id)}catch(error){leaveRecordPage();notify('已保存，'+error.message);return}
  }else leaveRecordPage();
 }else{
  filter=!expenseDetail&&values.direction==='INCOME'?'income':'expense';refresh();cancelEditor(true);
 }
 const updatedSame=Number(result.updatedMerchantBills||0);
 notify(updatedSame>0?`已保存 · 已同步 ${updatedSame} 笔同商户支出`:(edited?'已保存':LedgerThemes.postedNotice('记账成功', values)));
}
function restoreState(state){
 if(!state)return;
 month=/^\d{4}-\d{2}$/.test(state.month)?state.month:month;filter=state.filter==='income'?'income':'expense';
 draft=state.draft||null;editorBaseline=typeof state.editorBaseline==='string'?state.editorBaseline:null;
 previewUrl=state.previewUrl||'';if(draft)updateEditor();
 if(state.manual){manualType=state.manual.type==='income'?'income':'expense';manualCategory=state.manual.category||'餐饮';manualSubCategory=state.manual.subCategory||'';manualReimbursePending=!!state.manual.reimbursePending;manualPrefillMerchant=state.manual.merchant||'';themeTwoIcons?.restoreBill(state.manual.billIcon);$('manual-amount').value=state.manual.amount||'';window.ThemeTwoManualKeypad?.reset?.(state.manual.amount||'');window.ThemeTwoManualKeypad?.setKeypadOpen?.(!!state.manual.keypadOpen,{focusAmount:false});$('manual-note').value=state.manual.note||'';if($('manual-occurred-at'))$('manual-occurred-at').value=state.manual.occurredAt||''}
 statsType=['expense','income','all'].includes(state.statsType)?state.statsType:'expense';rankingType=state.rankingType==='income'?'income':'expense';assetsHidden=!!state.assetsHidden;trendDay=state.trendDay;
 themeTwoStats?.restoreYear(state.statsYear);
 window.LedgerVip?.restore(state.vipFromBenefits,state.vipEntry);
 window.LedgerThemeSettings?.restore(state.theme);
 if(state.page==='expense-category'&&typeof state.categoryExpense?.name==='string')
  openExpenseCategory(state.categoryExpense.name,null,state.categoryExpense);
 else if(state.page==='screenshot-review'&&$('screenshot-review'))window.ThemeTwoScreenshotReview.restore(state.shotOrigin);
 else if(state.page==='recognition-settings'&&$('recognition-settings'))openRecognitionSettings(state.recognitionFromHome||false,false);
 else if(state.page==='backup-center'&&$('backup-center'))ThemeTwoBackup.restore(state.backupView);
 else if(state.page==='installments'&&$('installments'))ThemeTwoInstallments.restore(state.installmentView);
 else if(state.page==='social-ledger'&&$('social-ledger'))window.ThemeTwoSocialLedger?.restore(state.socialLedgerView);
 else if(state.page==='gear-studio'&&$('gear-studio'))window.ThemeTwoGearStudio?.restore(state.gearStudioView);
 else if(state.page==='cooling-pool'&&$('cooling-pool'))window.ThemeTwoCoolingPool?.restore(state.coolingPoolView);
 else if(state.page==='credit-cycles'&&$('credit-cycles'))window.ThemeTwoCreditCycles?.restore(state.creditCyclesView);
 else if(state.page==='cashflow-calendar'&&$('cashflow-calendar'))window.ThemeTwoCalendar?.restore(state.calendarView);
 else if(state.page==='shared-aa'&&$('shared-aa'))window.ThemeTwoSharedAA?.restore(state.sharedAaView);
 else if(state.page==='ledger-books'&&$('ledger-books'))window.ThemeTwoLedgerBooks?.restore(state.ledgerBooksView);
 else if(state.page==='reimbursements'&&$('reimbursements'))window.ThemeTwoReimbursements?.restore(state.reimbursementsView);
 else if(state.page==='budget-center'&&$('budget-center'))window.ThemeTwoBudget?.restore(state.budgetCenterView);
 else if(state.page==='annual-bill'&&$('annual-bill'))window.ThemeTwoAnnualBill?.restore(state.annualBillView);
 else if(state.page==='payment-plans'&&$('payment-plans'))window.ThemeTwoPaymentPlans?.restore(state.paymentPlansView);
 else if(state.page==='wish-savings'&&$('wish-savings'))window.ThemeTwoWishSavings?.restore(state.wishSavingsView);
 else if(state.page==='milestones'&&$('milestones'))window.ThemeTwoMilestones?.restore(state.milestonesView);
 else if(state.page==='invite-hub'&&$('invite-hub'))window.ThemeTwoInviteHub?.restore(state.inviteHubView);
 else if(state.page==='memory-gallery'&&$('memory-gallery'))window.ThemeTwoMemoryLane?.restore(state.memoryGalleryView);
 else if(state.page==='global-search'&&$('global-search'))window.ThemeTwoGlobalSearch?.restore(state.globalSearchView);
 else if(state.page==='bill-search'&&$('bill-search'))window.ThemeTwoBillSearch?.restore(state.billSearchView);
 else if(state.page==='smart-entry'&&$('smart-entry'))window.ThemeTwoSmartEntry?.restore(state.smartEntryView);
 else if(state.page==='active-hub'&&$('active-hub'))window.ThemeTwoActiveHub?.restore(state.activeHubView);
 else if(state.page==='pending-hub'&&$('pending-hub'))window.ThemeTwoPendingHub?.restore(state.pendingHubView);
 else if(state.page==='about-app'&&$('about-app')){if(window.ThemeTwoAbout?.restore&&state.aboutView)window.ThemeTwoAbout.restore(state.aboutView);else openAboutPage(false)}
 else if(state.page==='privacy-lock'&&$('privacy-lock'))openPrivacyLockPage(false,state.privacyLockFrom||'settings');
 else if(state.page==='data-privacy'&&$('data-privacy'))window.ThemeTwoDataPrivacy?.restore(state.dataPrivacyView);
 else if(state.page==='help-feedback'&&$('help-feedback'))window.ThemeTwoHelpFeedback?.restore(state.helpFeedbackView);
 else go(['home','ledger','trend','plans','import','settings','manual','stats','assets','vip-benefits','vip-plans','account-profile','themes','theme-preview'].includes(state.page)?state.page:'home',state.expenseDetail,false);
 if(state.searching&&page==='ledger'){
  query=state.query||'';$('ledger-search').value=query;$('search-clear').hidden=!query;setSearchOpen(true,false);
 }
 manualImportReturn=state.manualImportReturn||null;if(refresh()&&page==='stats')drawStats();if(manualImportReturn)syncTaskEditor();
 if(draft){
  updateEditor();
  if(state.recordPanel&&!recordPanelOpen){
   recordSource=state.recordSource;recordEditing=!!state.recordEditing;showRecordPanel();
  }
 }
 if(state.manualPanel)beginManual(false);
 if(state.firstUseResult)window.LedgerFirstUse?.handleReloadResult?.(state.firstUseResult);
 remember();
}
window.LedgerUI={getState,back(){if(window.LedgerSetup?.isOpen()){window.LedgerSetup.close();return true}if(window.LedgerLiveFx?.back?.())return true;if(window.ThemeTwoFieldPicker?.back())return true;if($('sheet').open){if($('sheet').dataset.sheetVariant==='statement-reconcile'&&window.LedgerStatementReconciler?.handleSubOverlayBack?.())return true;closeSheet();return true}
 if(window.LedgerFirstUse?.isOpen())return window.LedgerFirstUse.back();
 if(page===window.ThemeTwoAssetReview?.pageId)return window.ThemeTwoAssetReview.back();
 if(page==='screenshot-review')return window.ThemeTwoScreenshotReview.back();
 if(window.LedgerMonthlyBudget.back())return true;
 if(manualOpen||manualClosing){if(!manualClosing)closeManual();return true}if(recordPanelOpen||recordPanelClosing){if(!recordPanelClosing)cancelEditor();return true}
 if(page==='recognition-settings'){closeRecognitionSettings();return true}
 if(page==='backup-center')return ThemeTwoBackup.back();
 if(page==='social-ledger')return window.ThemeTwoSocialLedger?.back() ?? false;
 if(page==='gear-studio')return window.ThemeTwoGearStudio?.back() ?? false;
 if(page==='cooling-pool')return window.ThemeTwoCoolingPool?.back() ?? false;
 if(page==='credit-cycles')return window.ThemeTwoCreditCycles?.back() ?? false;
 if(page==='cashflow-calendar')return window.ThemeTwoCalendar?.back() ?? false;
 if(page==='shared-aa')return window.ThemeTwoSharedAA?.back() ?? false;
 if(page==='ledger-books')return window.ThemeTwoLedgerBooks?.back() ?? false;
 if(page==='reimbursements')return window.ThemeTwoReimbursements?.back() ?? false;
 if(page==='budget-center')return window.ThemeTwoBudget?.back() ?? false;
 if(page==='annual-bill')return window.ThemeTwoAnnualBill?.back() ?? false;
 if(page==='payment-plans')return window.ThemeTwoPaymentPlans?.back() ?? false;
 if(page==='wish-savings')return window.ThemeTwoWishSavings?.back() ?? false;
 if(page==='milestones')return window.ThemeTwoMilestones?.back() ?? false;
 if(page==='invite-hub')return window.ThemeTwoInviteHub?.back() ?? false;
 if(page==='memory-gallery')return window.ThemeTwoMemoryLane?.back() ?? false;
 if(page==='global-search')return window.ThemeTwoGlobalSearch?.back() ?? false;
 if(page==='bill-search')return window.ThemeTwoBillSearch?.back() ?? false;
 if(page==='smart-entry')return window.ThemeTwoSmartEntry?.back() ?? false;
 if(page==='active-hub')return window.ThemeTwoActiveHub?.back() ?? false;
 if(page==='pending-hub')return window.ThemeTwoPendingHub?.back() ?? false;
 if(page==='installments')return ThemeTwoInstallments.back();
 if(page==='about-updates')return window.ThemeTwoAbout?.closeUpdates() ?? false;
 if(page==='about-licenses-page')return window.ThemeTwoAbout?.closeLicenses() ?? false;
 if(page==='about-app'){closeAboutPage();return true}
 if(page==='privacy-lock'){closePrivacyLockPage();return true}
 if(page==='data-privacy')return window.ThemeTwoDataPrivacy?.back() ?? false;
 if(page==='support-ticket-detail')return window.ThemeTwoHelpFeedback?.backFromDetail() ?? false;
 if(page==='help-feedback')return window.ThemeTwoHelpFeedback?.back() ?? false;
 if(page==='import'&&manualImportReturn){cancelEditor();return true}if(page==='trend'){closeTrendPage();return true}if(page==='expense-category'){closeExpenseCategory();return true}if(window.LedgerVip?.back()||window.AccountProfile?.back()||window.LedgerThemeSettings?.back())return true;if(page==='goal-editor'){closeGoalEditor();return true}if(page==='goal-detail'){closeWishDetail();return true}if(page==='wish-archive'){closeWishArchive();return true}if(page==='payment-editor'){closePaymentEditor();return true}if(page==='account-add'){closeAccountAdd();return true}if(page==='asset-checkup'){window.LedgerAssetCfo?.handleBack();return true}if(page==='monthly-review'){window.LedgerAssetCfo?.closeMonthlyReview();return true}if(searching){setSearchOpen(false);return true}if(page!=='home'){go(page==='stats'?'ledger':page==='assets'?'settings':'home');return true}return false},event(type,data){
 window.LedgerFirstUse?.nativeNavigation(type,data);
 if(type==='refresh'&&page==='installments')ThemeTwoInstallments.refresh();
 if(type==='fileOperation'&&page==='backup-center'){ThemeTwoBackup.progress(data);return}
 switch(type){case'screenshotBatch':window.ThemeTwoScreenshotReview.receive(data);break;case'wishPhoto':receiveWishPhoto(data);break;case'coolingPhoto':window.ThemeTwoCoolingPool?.receivePhoto(data);break;case'categoryIconPhoto':themeTwoIcons?.receivePhoto(data);break;case'reimburseAttachment':window.ThemeTwoReimbursements?.receiveAttachment?.(data);break;case'reimbursePackExported':window.ThemeTwoReimbursements?.onPackExported?.(data);break;case'manualPaperHeight':manualPaperHeight(data);break;case'fileOperation':if(data){showSheet('文件处理中',LedgerThemes.overlay("file-progress", {escapeText, data}));$('sheet').dataset.fileOperation='true'}else if($('sheet').dataset.fileOperation){closeSheet();delete $('sheet').dataset.fileOperation}break;case'permissionSetup':window.LedgerSetup?.render(data);break;case'statusInset':document.documentElement.style.setProperty('--home-status-inset',data+'px');break;case'fontScale':window.__systemFontScale=Number(data)||1;document.body.classList.toggle('large-text',window.__systemFontScale>=1.4||window.ThemeTwoAppearanceStudio?.isComfortLarge?.());document.body.style.setProperty('--scaled-fab-font',`${35/Math.max(1,data)}px`);break;case'refresh':if(refresh()){if(page==='stats')drawStats();if(page==='assets')drawAssets();if(page==='monthly-review')window.LedgerAssetCfo?.renderMonthlyReviewPage(true);if(page==='social-ledger')window.ThemeTwoSocialLedger?.refresh?.();if(page==='gear-studio')window.ThemeTwoGearStudio?.refresh?.();if(page==='cooling-pool')window.ThemeTwoCoolingPool?.refresh?.();if(page==='credit-cycles')window.ThemeTwoCreditCycles?.refresh?.();if(page==='cashflow-calendar')window.ThemeTwoCalendar?.refresh?.();if(page==='shared-aa')window.ThemeTwoSharedAA?.refresh?.();if(page==='ledger-books')window.ThemeTwoLedgerBooks?.refresh?.();if(page==='reimbursements')window.ThemeTwoReimbursements?.refresh?.();if(page==='budget-center')window.ThemeTwoBudget?.refresh?.();if(page==='annual-bill')window.ThemeTwoAnnualBill?.refresh?.();if(page==='payment-plans')window.ThemeTwoPaymentPlans?.refresh?.();if(page==='wish-savings')window.ThemeTwoWishSavings?.refresh?.();if(page==='milestones')window.ThemeTwoMilestones?.refresh?.();if(page==='invite-hub')window.ThemeTwoInviteHub?.refresh?.();if(page==='memory-gallery')window.ThemeTwoMemoryLane?.refresh?.();if(page==='global-search')window.ThemeTwoGlobalSearch?.refresh?.();if(page==='bill-search')window.ThemeTwoBillSearch?.refresh?.();if(page==='smart-entry')window.ThemeTwoSmartEntry?.refresh?.();if(page==='active-hub')window.ThemeTwoActiveHub?.refresh?.();if(page==='pending-hub')window.ThemeTwoPendingHub?.refresh?.();if(page==='data-privacy')window.ThemeTwoDataPrivacy?.refresh?.();if(page==='help-feedback')window.ThemeTwoHelpFeedback?.refresh?.();if(page==='about-app'||page==='about-updates'||page==='about-licenses-page')window.ThemeTwoAbout?.refresh?.();if(manualOpen||page==='manual')drawCategories()}window.ThemeTwoMilestones?.renderShelf?.();window.LedgerLifecycle?.emit('refresh',{page});break;case'openScreen':if(data==='asset-checkup'){if(accounts.length)window.LedgerAssetCfo?.openAssetCheckup('home');else go('assets')}else if(data==='quick-manual'){if(page!=='home'&&page!=='ledger')go('home',null,false);if(!manualOpen)beginManual(true)}else if(data==='quick-import'){closeSheet(false);if(manualOpen)closeManual(false);if(recordPanelOpen)closeRecordPanel(false);draft=null;editorBaseline=null;if(page!=='home'&&page!=='ledger')go('home',null,false);pickImage()}else if(data==='home'){closeSheet(false);if(manualOpen)closeManual(false);if(recordPanelOpen)closeRecordPanel(false);go('home',null,false)}else if(data==='budget-center'){closeSheet(false);if(manualOpen)closeManual(false);if(recordPanelOpen)closeRecordPanel(false);if($('budget-center')&&window.ThemeTwoBudget?.open)window.ThemeTwoBudget.open();else go('plans')}else if(data==='payment-plans'){closeSheet(false);if(manualOpen)closeManual(false);if(recordPanelOpen)closeRecordPanel(false);if($('payment-plans')&&window.ThemeTwoPaymentPlans?.open)window.ThemeTwoPaymentPlans.open();else go('plans')}else if(data==='wish-savings'){closeSheet(false);if(manualOpen)closeManual(false);if(recordPanelOpen)closeRecordPanel(false);if($('wish-savings')&&window.ThemeTwoWishSavings?.open)window.ThemeTwoWishSavings.open();else go('plans')}else if(data==='milestones'){closeSheet(false);if(manualOpen)closeManual(false);if(recordPanelOpen)closeRecordPanel(false);if($('milestones')&&window.ThemeTwoMilestones?.open)window.ThemeTwoMilestones.open('settings');else go('settings')}else if(data==='invite-hub'){closeSheet(false);if(manualOpen)closeManual(false);if(recordPanelOpen)closeRecordPanel(false);if($('invite-hub')&&window.ThemeTwoInviteHub?.open)window.ThemeTwoInviteHub.open({returnPage:'settings'});else go('settings')}else if(data==='annual-bill'||data==='annual-wrapped'){closeSheet(false);if(manualOpen)closeManual(false);if(recordPanelOpen)closeRecordPanel(false);if($('annual-bill')&&window.ThemeTwoAnnualBill?.open)window.ThemeTwoAnnualBill.open();else window.NextGenGrowth?.openWrappedDialog?.()}else if(data==='credit-cycles'){closeSheet(false);if(manualOpen)closeManual(false);if(recordPanelOpen)closeRecordPanel(false);if($('credit-cycles')&&window.ThemeTwoCreditCycles?.open)window.ThemeTwoCreditCycles.open();else go('assets')}else if(data==='cooling-create'){closeSheet(false);if(manualOpen)closeManual(false);if(recordPanelOpen)closeRecordPanel(false);if(window.ThemeTwoCoolingPool&&$('cooling-pool'))window.ThemeTwoCoolingPool.open('create');else go('plans')}else if(typeof data==='string'&&data.startsWith('cooling:')){closeSheet(false);if(manualOpen)closeManual(false);if(recordPanelOpen)closeRecordPanel(false);const cid=Number(data.slice(8))||0;if(window.ThemeTwoCoolingPool&&$('cooling-pool'))window.ThemeTwoCoolingPool.openFromNotification(cid);else go('plans')}else if(data)go(data);break;case'navigate':go(data);break;case'message':notify(data);break;case'restoreState':restoreState(data);break;case'openRecord':openRecord(data,{keepPreview:true});break;case'preview':previewUrl=data.url;updateEditor();break;case'importStatus':working=!!data.working;if(working){newDraft();if(data.taskId){draft.recognitionTaskId=data.taskId;draft.taskStatus='CAPTURING'}go('import')}if(data.error)importError=String(data.error);updateEditor();break;case'importError':working=false;importError=typeof data==='string'?data:String(data?.error||'识别失败，请重新选择截图重试');updateEditor();break;case'autoBackupState':window.OpsGrowthSuite?.onAutoBackupState?.(data);break;case'statementReconcile':window.LedgerStatementReconciler?.receive?.(data);break;case'incomingCommandToken':window.OpsGrowthSuite?.onIncomingCommandToken?.(data);break;case'incomingQuickText':window.OpsGrowthSuite?.onIncomingQuickText?.(data);break;case'incomingCoolingShare':closeSheet(false);if(manualOpen)closeManual(false);if(recordPanelOpen)closeRecordPanel(false);if(window.ThemeTwoCoolingPool&&$('cooling-pool'))window.ThemeTwoCoolingPool.openFromShare(data);else{go('plans');notify('已收到分享商品，请在购物冷静期页面查看')}break}}};
function commitLedgerFilter(to){
 if(filter===to)return;
 filter=to;viewLimit=200;refresh();remember();
}
function cancelFolderFold(){
 if(!folderFold)return;
 const {effects,frame,rear}=folderFold;folderFold=null;
 cancelAnimationFrame(frame);effects[0].onfinish=null;effects.forEach(effect=>effect.cancel());
 rear?.classList.remove('behind-folder-turn');
}
function finishFolderFold(turn){
 if(folderFold!==turn)return;
 cancelFolderFold();turn.commit(turn.target);
 if(turn.next)selectFolderFilter(turn.screen,turn.next,true,turn.commit);
}
function selectFolderFilter(screen,to,animate,commit){
 if(!animate||reduceTabMotion.matches){cancelFolderFold();commit(to);return}
 const duration=220,turn=folderFold;
 if(turn){
  const t=turn.effects[0].currentTime||0;
  // For a third leaf, settle the nearest edge before lifting it; never snap a bowed sheet flat.
  turn.next=to!==turn.from&&to!==turn.to?to:null;
  const target=turn.next?(t<duration/2?turn.from:turn.to):to;
  if(target===turn.target)return;
  turn.target=target;
  if((target===turn.from&&t<=0)||(target===turn.to&&t>=duration))finishFolderFold(turn);
  else turn.effects.forEach(effect=>effect.reverse());
  return;
 }
 const from=screen.dataset.direction;
 if(from===to)return;
 const leaf=key=>screen.querySelector('.ledger-leaf[data-leaf="'+key+'"]');
 const front=leaf(from),back=leaf(to),oldPaper=front.firstElementChild,newPaper=back.firstElementChild;
 const paper=getComputedStyle(oldPaper).fill,stock=getComputedStyle(newPaper).fill,behind=getComputedStyle(back).transform;
 const rest='path("'+newPaper.getAttribute('d')+'")',bow='path("'+newPaper.dataset.lift+'")';
 const label=direction=>screen.querySelector('.ledger-tabs [data-filter="'+direction+'"] > span');
 const sign=label(from).compareDocumentPosition(label(to))&Node.DOCUMENT_POSITION_FOLLOWING?1:-1;
 const timing={duration,easing:revealTiming.easing,fill:'both'};
 const rear=Array.from(screen.querySelectorAll('.ledger-leaf')).find(s=>s!==front&&s!==back);
 rear?.classList.add('behind-folder-turn');
 // Only the paper shoulder flexes. The two buttons and the ledger below remain real, stationary targets.
 const effects=[
  back.animate([{transform:behind},{offset:.4,transform:`perspective(26rem) translateY(-4.5px) rotateX(-6deg) rotate(${sign*.7}deg) scaleY(.97)`},{offset:.68,transform:`perspective(26rem) translateY(-1.2px) rotateX(-2deg) rotate(${sign*.23}deg)`},{transform:'none'}],timing),
  front.animate([{transform:'none'},{offset:.46,transform:`perspective(26rem) translateY(2.8px) rotateX(4deg) rotate(${-sign*.36}deg) scaleY(.92)`},{transform:behind}],timing),
  newPaper.animate([{d:rest,fill:stock},{offset:.4,d:bow},{offset:.5,fill:paper},{d:rest,fill:paper}],timing),
  oldPaper.animate([{fill:paper},{offset:.5,fill:paper},{fill:stock}],timing),
  label(to).animate([{transform:'none'},{offset:.4,transform:'translateY(-2.5px)'},{transform:'none'}],timing),
  label(from).animate([{transform:'none'},{offset:.46,transform:'translateY(1px)'},{transform:'none'}],timing)
 ];
 const run=folderFold={screen,commit,from,to,target:to,next:null,effects,frame:0,rear};
 // One clock hands off stacking, pressed state, totals and records together, in either direction.
 function followEdge(){
  if(folderFold!==run)return;
  commit(effects[0].currentTime>=duration/2?to:from);
  run.frame=requestAnimationFrame(followEdge);
 }
 effects[0].onfinish=()=>finishFolderFold(run);
 run.frame=requestAnimationFrame(followEdge);
}
function commitStatsFilter(to,animateLayout=false){
 if(statsType===to)return;
 statsType=to;if(to!=='all')rankingType=to;
 drawStats(animateLayout);remember();
}
const folderFilters=[[$('ledger'),commitLedgerFilter]];
if(themeTwoStats)themeTwoStats.bind();
else {
 // Resting paint order, back to front: all, expense, income.
 $('stats').querySelector('.ledger-leaves').append(...Array.from($('ledger').querySelectorAll('.ledger-leaf'),leaf=>leaf.cloneNode(true)));
 folderFilters.push([$('stats'),commitStatsFilter]);
}
for(const [screen,commit] of folderFilters){
 for(const button of screen.querySelectorAll('.ledger-tabs [data-filter]')){
  button.onclick=event=>selectFolderFilter(screen,button.dataset.filter,event.detail!==0,commit);
 }
 // A detail tap belongs to the sheet that was actually touched, not a later snapshot.
 screen.addEventListener('pointerdown',event=>{
  if(event.target.closest('.ledger-paper button,.ledger-paper select'))cancelFolderFold();
 },true);
}
reduceTabMotion.addEventListener('change',event=>{
 if(!event.matches||!folderFold)return;
 const {commit,next,target}=folderFold;
 cancelFolderFold();commit(next||target);
});
document.querySelectorAll('[data-channel]').forEach(s=>s.onclick=()=>setChannel(s.dataset.channel,s.getAttribute('aria-checked')!=='true'));
function chooseMonth(){const forPlans=page==='plans';showSheet(forPlans?'选择缴费月份':'选择账本月份',LedgerThemes.picker("month", {forPlans, paymentMonth, month}));const move=delta=>{const [y,m]=$('month-picker').value.split('-').map(Number),d=new Date(y,m-1+delta,1);$('month-picker').value=localTime(d.getTime()).slice(0,7)};$('month-prev').onclick=()=>move(-1);$('month-next').onclick=()=>move(1);$('month-apply').onclick=()=>{const value=$('month-picker').value;if(/^(?:20[0-9]{2}|2100)-(?:0[1-9]|1[0-2])$/.test(value)){if(forPlans){selectedPaymentMonth=value;renderPlanList(planOverview())}else{month=value;viewLimit=200;refresh();if(page==='stats')drawStats()}closeSheet();remember()}else notify('请选择有效月份')};}
$('category').onclick=()=>{
 showSheet(draft?.refund?'分类':'分类与收支方向',LedgerThemes.picker("record-classification", {
  draft, $, categories, customCategories, escapeText, categoryBadge:name=>categoryBadge(name,$('direction').dataset.value), subcategoriesFor
 }));
 const bindSheetActions=()=>{
  const choices=$('sheet-content').querySelectorAll('[data-category]'), subChoices=$('sheet-content').querySelectorAll('[data-record-picker-sub]'), directions=$('sheet-content').querySelectorAll('[data-direction]');
  directions.forEach(button=>button.onclick=()=>{
   const direction=button.dataset.direction;
   $('direction').dataset.value=direction;updateAmountSign();
   directions.forEach(other=>other.classList.toggle('active',other===button));
   if(themeTwoIcons)choices.forEach(item=>{item.firstElementChild.innerHTML=themeTwoIcons.icon(item.dataset.category,direction)});
   if(direction==='INCOME')syncReimburseBox('NONE',false);else syncReimburseBox();
   syncRecordInlineSubRibbon();syncSameMerchantHint();remember();
  });
  choices.forEach(button=>button.onclick=()=>{
   const nextCat=button.dataset.category,prevCat=$('record-category-value').dataset.category||'';
   $('record-category-value').dataset.category=nextCat;
   if(nextCat!==prevCat)$('record-category-value').dataset.subCategory='';
   $('record-category-value').textContent=formatCategoryLabel(nextCat,$('record-category-value').dataset.subCategory||'');
   syncRecordInlineSubRibbon();syncSameMerchantHint();closeSheet();remember();
  });
  subChoices.forEach(button=>button.onclick=()=>{
   const nextCat=button.dataset.parentCat||$('record-category-value').dataset.category||'其他',nextSub=button.dataset.recordPickerSub||'';
   $('record-category-value').dataset.category=nextCat;
   $('record-category-value').dataset.subCategory=nextSub;
   $('record-category-value').textContent=formatCategoryLabel(nextCat,nextSub);
   syncRecordInlineSubRibbon();syncSameMerchantHint();closeSheet();remember();
  });
 };
 bindSheetActions();
};
$('direction').onclick=()=>{if(draft?.refund)return;const income=$('direction').dataset.value!=='INCOME';$('direction').dataset.value=income?'INCOME':'EXPENSE';$('direction').textContent=income?'收入':'支出';updateAmountSign();syncReimburseBox(income?'NONE':($('record-reimburse-box')?.dataset.status||'NONE'),income?false:Boolean($('record-exclude-budget')?.checked));syncRecordInlineSubRibbon();syncSameMerchantHint();remember()};
if($('record-reimburse-box')){
 $('record-reimburse-box').onclick=event=>{
  const btn=event.target.closest('[data-reimburse-status]');
  if(!btn)return;
  const nextStatus=btn.dataset.reimburseStatus||'NONE';
  const prevStatus=$('record-reimburse-box').dataset.status||'NONE';
  const nextExclude=nextStatus==='PENDING'?(prevStatus!=='PENDING'?true:Boolean($('record-exclude-budget')?.checked)):nextStatus==='NONE'?false:Boolean($('record-exclude-budget')?.checked);
  syncReimburseBox(nextStatus,nextExclude);remember();
 };
 $('record-exclude-budget')?.addEventListener('change',()=>{syncReimburseBox($('record-reimburse-box').dataset.status||'NONE',$('record-exclude-budget').checked);remember()});
}
$('time-label').onclick=()=>{showSheet('修改交易时间',LedgerThemes.picker("transaction-time", {$}));$('time-apply').onclick=()=>{const value=$('time-picker').value;if(value){$('occurred-at').value=value;updateTimeChip();closeSheet();remember()}}};
$('import-form').onsubmit=e=>{e.preventDefault();submitDraft()};$('import-form').oninput=e=>{if(e.target===$('amount')){e.target.removeAttribute('aria-invalid');e.target.parentElement.classList.remove('error-field')}if(e.target===$('merchant'))syncSameMerchantHint();remember()};
$('refund-match').onclick=chooseRefundTarget;
function merchantIconExplanation(record){
const reason=record?.iconDetails?.match(/(?:^|;\s*)reason=(\w+)/)?.[1];
const cropReason={image_size:'截图大小不符合裁剪要求',image_dimensions:'截图尺寸无效',out_of_bounds:'图标位置超出截图范围',too_small:'图标区域太小',aspect_ratio:'区域比例不符合图标要求',too_large:'图标区域过大',decode_failed:'截图无法读取',no_detail:'定位区域接近纯色，未保存为图标',encode_failed:'图标保存失败',processing_failed:'图标处理失败'}[reason];
return record?.iconStatus==='crop_rejected'&&cropReason?cropReason:{cached:'已使用本机商家图标',saved:'已提取并保存',missing_field:'未找到图标位置',not_visible:'未找到明确的商家图标',invalid_metadata:'图标位置信息无效',wrong_kind:'区域内容不是商家图标',confidence_low:'图标位置不够明确',invalid_box_or_confidence:'图标坐标、单位或置信度无效',crop_rejected:'定位区域未通过图片校验'}[record?.iconStatus];
}
$('raw-text-button').onclick=()=>{const status=merchantIconExplanation(draft);showSheet('识别原文',LedgerThemes.overlay("raw-text", {status, escapeText, draft}))};
function requestDelete(id,task=false){
 if(!Number.isSafeInteger(id)||id<=0){notify('记录编号无效');return}
 const record=task?recognitionTasks.find(t=>t.id===id):records.find(r=>r.id===id);
 if(task&&['CAPTURING','QUEUED','RECOGNIZING'].includes(record?.status)){notify('正在识别，请稍后再删除');return}
 showSheet(task?'删除这次识别记录？':'删除这笔账单？',LedgerThemes.overlay("delete-record", {task, escapeText, record, money}));
 $('confirm-delete').onclick=()=>deleteEntry(id,task);
}
function deleteEntry(id,task=false){
 if(!Number.isSafeInteger(id)||id<=0){notify('记录编号无效');return}
 if(task&&['CAPTURING','QUEUED','RECOGNIZING'].includes(recognitionTasks.find(t=>t.id===id)?.status)){notify('正在识别，请稍后再删除');return}
 if(!native){notify('请在 Android 应用中删除记录');return}
 let result;
 try{result=JSON.parse(task?native.deleteTask(id):native.delete(id))}
 catch(_){notify('删除失败，请重试');return}
 if(!result.ok){window.LedgerHaptics?.reject?.();notify(result.error||'删除失败');return}
 window.LedgerHaptics?.light?.();
 const openBill=!task&&recordPanelOpen&&draft?.id===id;
 closeSheet(!openBill);closeSwipeRows();viewKey='';refresh();if(page==='stats')drawStats();if(page==='cashflow-calendar')window.ThemeTwoCalendar?.refresh?.();if(page==='reimbursements')window.ThemeTwoReimbursements?.refresh?.();if(page==='global-search')window.ThemeTwoGlobalSearch?.refresh?.();if(page==='bill-search')window.ThemeTwoBillSearch?.refresh?.();
 if(openBill)leaveRecordPage();else if(task&&recordPanelOpen&&draft?.recognitionTaskId===id)cancelEditor(true);
 if(!task&&result.expiresAt)showUndo({id,expiresAt:result.expiresAt});else notify('已删除');
}
$('delete-record').onclick=()=>requestDelete(draft?.recognitionTaskId||draft?.id,!!draft?.recognitionTaskId);
function showBackupForm(title,html,step){
 if($('backup-center'))return ThemeTwoBackup.render(title,html,step);
 showSheet(title,html,step==='backup-tools'?'':step);
 return $('sheet-content');
}
function showDataTools(){
 showBackupForm('账单与备份',LedgerThemes.overlay("backup-tools"),'backup-tools');
 $('open-merchant-rules').onclick=()=>window.LedgerMerchantRules?.openSheet?.();
 if($('open-auto-backup'))$('open-auto-backup').onclick=()=>window.OpsGrowthSuite?.openAutoBackupSheet?.();
 window.OpsGrowthSuite?.decorateBackupToolsSheet?.();
 $('import-bills').onclick=()=>{closeSheet();native?.importBills?.()};
 if($('open-statement-reconciler'))$('open-statement-reconciler').onclick=()=>{closeSheet();native?.importBills?.()};
 $('export-bills').onclick=showBillExport;
 $('export-backup').onclick=()=>{closeSheet();native?.backup('export')};
 $('restore-backup').onclick=()=>{closeSheet();native?.backup('restore')};
}
function showBillExport(){
 const fallbackCount=ledgerView?.summary?.postedCount??records.filter(r=>r.state==='POSTED').length;
 let info={showScopeSelector:false,activeBookName:window.LedgerBooks?.activeBookName?.()||'日常账本',currentCount:fallbackCount,allCount:fallbackCount,reimbursePendingCount:0,reimbursePendingAmountCents:0};
 if(native?.billExportInfo){
  try{
   const parsed=JSON.parse(native.billExportInfo());
   if(parsed?.ok)info=parsed;
   else if($('backup-center'))return ThemeTwoBackup.error('导出账单','export-bills',parsed?.error||'导出统计读取失败',showBillExport);
  }catch(error){if($('backup-center'))return ThemeTwoBackup.error('导出账单','export-bills','导出统计读取失败',showBillExport)}
 }
 const reimbursePendingCount=Number(info.reimbursePendingCount||0);
 const reimbursePendingAmountText=money(Number(info.reimbursePendingAmountCents||0));
 const showScopeSelector=!!info.showScopeSelector||reimbursePendingCount>0;
 const count=Number(info.currentCount??fallbackCount);
 const content=showBackupForm('导出全部账单',LedgerThemes.picker("export-format", {
  count,
  showScopeSelector,
  activeBookName:info.activeBookName||'日常账本',
  currentCount:Number(info.currentCount??fallbackCount),
  allCount:Number(info.allCount??fallbackCount),
  reimbursePendingCount,
  reimbursePendingAmountText,
  escapeText,
 }),'export-bills');
 const scopeFieldset=$('export-scope-fieldset');
 const formatFieldset=content.querySelector('.export-formats:not(#export-scope-fieldset)');
 let packOption=null;
 if(formatFieldset&&reimbursePendingCount>0&&native?.saveReimbursementPack){
  packOption=document.createElement('label');
  packOption.className='export-format';
  packOption.hidden=true;
  packOption.innerHTML='<input type="radio" name="export-format" value="reimburse_pack"/><span><b>报销凭证包 ZIP</b><small>包含报销明细汇总 CSV 与规范命名的付款原图</small></span>';
  formatFieldset.append(packOption);
 }
 if(scopeFieldset){
  scopeFieldset.onchange=()=>{
   const selectedScope=document.querySelector('input[name="export-scope"]:checked')?.value||'current';
   const summaryEl=$('export-scope-summary');
   if(summaryEl){
    summaryEl.textContent=selectedScope==='all'
     ?`所有月份 · 全部账本已入账收支，共 ${Number(info.allCount??fallbackCount)} 笔`
     :selectedScope==='reimburse_pending'
     ?`待报销财务清单 · 共 ${reimbursePendingCount} 笔 · 合计 ¥${reimbursePendingAmountText}`
     :`所有月份 · 当前账本「${info.activeBookName||'日常账本'}」已入账收支，共 ${Number(info.currentCount??fallbackCount)} 笔`;
   }
   if(packOption){
    const isReimburse=selectedScope==='reimburse_pending';
    packOption.hidden=!isReimburse;
    if(!isReimburse&&packOption.querySelector('input')?.checked){
     const firstFmt=formatFieldset.querySelector('input[value="general"]');
     if(firstFmt)firstFmt.checked=true;
    }
   }
  };
 }
 $('export-return').onclick=showDataTools;
 $('export-start').onclick=()=>{
  const format=document.querySelector('input[name="export-format"]:checked').value;
  const scope=document.querySelector('input[name="export-scope"]:checked')?.value||'current';
  if(format==='reimburse_pack'){
   if(!native?.saveReimbursementPack){notify('请在 Android 应用中导出');return}
   closeSheet();
   const res=JSON.parse(native.saveReimbursementPack('{}'));
   if(!res?.ok)notify(res?.error||'导出失败');
   return;
  }
  if(!native?.exportBills&&!native?.exportBillsScoped){notify('请在 Android 应用中导出');return}
  closeSheet();
  if(native?.exportBillsScoped)native.exportBillsScoped(format,scope);
  else native.exportBills(format);
 };
}
$('backup').onclick=showDataTools;
document.querySelectorAll('[data-payment-app]').forEach(button=>button.onclick=()=>{if(!native?.setPaymentApplication){notify('请在 Android 应用中设置支付自动识别');return}native.setPaymentApplication(button.dataset.paymentApp,button.getAttribute('aria-checked')!=='true');});
if($('profile-income-auto'))$('profile-income-auto').onclick=()=>{if(!native?.setIncomeAutoCapture){notify('请在 Android 应用中设置收款自动入账');return}const next=$('profile-income-auto').getAttribute('aria-checked')!=='true';native.setIncomeAutoCapture(next);};
document.querySelectorAll('[data-channel-info]').forEach(b=>b.onclick=()=>{const key=b.dataset.channelInfo,state=channels[key]||{};if(key==='ocr'&&state.enabled&&captureHealth.enabled&&!captureHealth.ready&&native?.repairCapture){native.repairCapture();return}if(key==='ocr'&&state.enabled&&native?.shakeStatus){native.shakeStatus();return}if(!state.enabled&&state.permitted)revokeChannel(key);else setChannel(key,!state.enabled)});
document.querySelector('.scanner').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();viewOrPickImage()}};
document.querySelectorAll('i').forEach(i=>i.setAttribute('aria-hidden','true'));

// The second reference adds dedicated manual entry, statistics and local asset accounts.
let manualType='expense',manualCategory='餐饮',manualSubCategory='',manualReimbursePending=false,manualPrefillMerchant='',statsType='expense',rankingType='expense',assetsHidden=false,assetPulse=null;
window.getManualSubCategory=()=>manualSubCategory;
window.selectManualSubCategory=sub=>{manualSubCategory=String(sub||'').trim();drawCategories();remember()};
let manualHeightBeforeInput=0;
const expenseCategories=[['餐饮','utensils','dining'],['交通','bus','transit'],['购物','bag-shopping','shopping'],['娱乐','gamepad','entertainment'],['居住','house','housing'],['医疗','plus','medical'],['教育','graduation-cap','education'],['服饰','shirt','clothing'],['日用','basket-shopping','household'],['通讯','phone','phone'],['人情','gift','gift'],['其他','ellipsis','other']];
const incomeCategories=[['工资','wallet','salary'],['奖金','award','bonus'],['礼物','gift','gift'],['退款','rotate-left','refund'],['其他收入','ellipsis','other']];
const manualArt=key=>`${LedgerThemes.asset("")}manual-entry/`+key+'.webp';
const manualTurnMs=180;
const manualViews=themeTwoIcons?null:Object.fromEntries(['expense','income'].map(type=>[type,{
 art:$('manual').querySelector(`.manual-art-page[data-manual-view="${type}"]`),
 shelf:$('manual').querySelector(`.manual-shelf-page[data-manual-view="${type}"]`)
}]));
let manualTurn=null;
function categoryOptions(type=manualType){return [...(type==='income'?incomeCategories:expenseCategories),...customCategories[type].map(name=>[name,'tag','custom'])]}
let manualSafeOverviewCache={key:'',data:null};
function compactManualYuan(cents){
 const text=money(Math.abs(Number(cents||0)));
 return text.endsWith('.00')?text.slice(0,-3):text;
}
function readManualSafeOverview(period){
 if(!native?.safeToSpendOverview||ledgerView?.summary?.plans?.budget==null)return null;
 const key=JSON.stringify([period,dataRevision,window.LedgerBooks?.activeBookUid?.()??null]);
 if(manualSafeOverviewCache.key===key)return manualSafeOverviewCache.data;
 let parsed=null;
 try{
  const res=JSON.parse(native.safeToSpendOverview(period));
  if(res?.ok)parsed=res;
 }catch(_){}
 manualSafeOverviewCache={key,data:parsed};
 return parsed;
}
function manualDateLabelText(){
 const raw=$('manual-occurred-at')?.value||'';
 const now=new Date();
 if(!raw)return `今天 ${now.getMonth()+1}/${now.getDate()}`;
 const match=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(raw);
 if(!match)return `今天 ${now.getMonth()+1}/${now.getDate()}`;
 const y=Number(match[1]),m=Number(match[2]),d=Number(match[3]),hhmm=`${match[4]}:${match[5]}`;
 const pickedDay=new Date(y,m-1,d),today=new Date(now.getFullYear(),now.getMonth(),now.getDate());
 const diffDays=Math.round((today-pickedDay)/86400000);
 if(diffDays===0)return `今天 ${hhmm}`;
 if(diffDays===1)return `昨天 ${hhmm}`;
 return `${m}/${d} ${hhmm}`;
}
function syncManualThemeTwoChrome(){
 const root=$('manual');
 if(!themeTwoIcons||!root)return;
 root.dataset.direction=manualType;
 const isIncome=manualType==='income';
 const shelfTitle=$('manual-shelf-title');
 if(shelfTitle)shelfTitle.textContent=isIncome?'收入来源':'选择分类';
 const manageLabel=$('manual-manage-label');
 if(manageLabel)manageLabel.textContent=isIncome?'管理分类':'管理分类 · 规则';
 const saveLabel=$('manual-save-label');
 if(saveLabel&&!window.ThemeTwoManualKeypad?.hasPendingExpression?.())saveLabel.textContent=isIncome?'记入收入':'记一笔';
 const merchantPill=$('manual-merchant-pill'),merchantPillText=$('manual-merchant-pill-text');
 if(merchantPill&&merchantPillText){
  const showMerchant=!!manualPrefillMerchant&&manualPrefillMerchant!==manualCategory;
  merchantPill.hidden=!showMerchant;
  if(showMerchant)merchantPillText.textContent=`商户：${manualPrefillMerchant}`;
 }
 const importSub=$('manual-import-sub');
 if(importSub)importSub.textContent=isIncome?'收款截图识单':'支付页自动识单';
 const reimburseLabel=$('manual-reimburse-label');
 if(reimburseLabel)reimburseLabel.textContent=!isIncome&&manualReimbursePending?'待报销 · 不计预算':'待报销';
 const dateLabel=$('manual-date-label');
 if(dateLabel)dateLabel.textContent=manualDateLabelText();
 window.ThemeTwoManualKeypad?.syncQuickDatePills?.();
 const incomeHint=$('manual-income-hint');
 if(incomeHint){
  incomeHint.hidden=!isIncome;
  if(isIncome){
   const periodNow=localMonth(Date.now());
   const activeName=window.LedgerBooks?.activeBookName?.()||'日常账本';
   incomeHint.textContent=`计入 ${Number(periodNow.slice(5))}月 · ${activeName}收入`;
  }
 }
 const pulseEl=$('manual-folder-pulse'),pulseDot=$('manual-pulse-dot'),pulseText=$('manual-pulse-text');
 if(pulseEl&&pulseDot&&pulseText){
  const bookMeta=window.LedgerBooks?.activeBookMeta?.();
  const aaBar=$('manual-aa-bar');
  const isAa=Boolean(aaBar&&!aaBar.hidden);
  const periodNow=localMonth(Date.now());
  let text='',dotClass='';
  if(isAa){
   const memberCount=bookMeta?.shared?.memberCount||aaBar.querySelectorAll('[data-manual-aa-payer]').length||2;
   const excluded=aaBar.querySelector('[data-manual-aa-split="excluded"][aria-pressed="true"]');
   const selectedMembers=aaBar.querySelectorAll('[data-manual-aa-split="member"][aria-pressed="true"]').length;
   const splitCount=excluded?0:(selectedMembers>0?selectedMembers:memberCount);
   const amtValue=Number($('manual-amount')?.value||0);
   if(!isIncome&&Number.isFinite(amtValue)&&amtValue>0&&splitCount>0){
    text=`${memberCount}人AA · 人均 ¥${compactManualYuan(Math.round(amtValue*100/splitCount))}`;
   }else{
    text=`${memberCount}人AA · ${excluded?'个人自费':(isIncome?'抵扣算账':'均摊算账')}`;
   }
   dotClass='is-lavender';
  }else if(isIncome){
   if(ledgerView?.summary?.month===periodNow&&ledgerView?.summary?.totals){
    text=`本月已入 ¥${compactManualYuan(ledgerView.summary.totals.income)}`;
    dotClass='';
   }
  }else{
   const safe=readManualSafeOverview(periodNow);
   if(safe&&typeof safe.todayRemainingCents==='number'){
    text=safe.todayRemainingCents>=0
     ?`今日安心花余 ¥${compactManualYuan(safe.todayRemainingCents)}`
     :`今日超额 ¥${compactManualYuan(-safe.todayRemainingCents)}`;
    dotClass=safe.todayRemainingCents>=0?'':'is-peach';
   }else if(bookMeta?.uid&&Number(bookMeta.totalBudgetCents)>0){
    const left=Number(bookMeta.totalBudgetCents)-Number(bookMeta.allTimeExpenseCents||0);
    text=left>=0?`项目余 ¥${compactManualYuan(left)}`:`项目超支 ¥${compactManualYuan(-left)}`;
    dotClass=left>=0?'':'is-peach';
   }else if(ledgerView?.summary?.month===periodNow&&ledgerView?.summary?.totals){
    text=`本月已支 ¥${compactManualYuan(ledgerView.summary.totals.expense)}`;
    dotClass='is-peach';
   }
  }
  pulseEl.hidden=!text;
  pulseText.textContent=text;
  pulseDot.className='manual-pulse-dot'+(dotClass?' '+dotClass:'');
 }
}
window.syncManualThemeTwoChrome=syncManualThemeTwoChrome;
function sizeManualAmount(){
 const input=$('manual-amount'),value=input.value,stage=$('manual').querySelector('.manual-stage');
 if(themeTwoIcons){
  const text=value||input.placeholder;
  const dot=text.indexOf('.');
  const rawInt=dot<0?text:text.slice(0,dot);
  const rawDec=dot<0?'':text.slice(dot);
  const commaInt=/^-?\d+$/.test(rawInt)?rawInt.replace(/\B(?=(\d{3})+(?!\d))/g,','):rawInt;
  const editing=document.activeElement===input;
  const mirrorText=editing?text:(commaInt+rawDec);
  const commaCount=(mirrorText.match(/,/g)||[]).length;
  stage.style.setProperty('--manual-chars',mirrorText.length-(mirrorText.includes('.')?0.5:0)-commaCount*0.25);
  const mirror=$('manual-amount-mirror'),pretty=$('manual-amount-pretty'),fig=input.closest('.manual-figure');
  if(mirror)mirror.textContent=mirrorText;
  if(pretty){
   const intEl=pretty.querySelector('.amt-int'),decEl=pretty.querySelector('.amt-dec');
   if(intEl)intEl.textContent=commaInt;
   if(decEl)decEl.textContent=rawDec;
  }
  if(fig){
   fig.classList.toggle('is-empty',!value);
   fig.classList.toggle('is-editing',editing);
  }
  syncManualThemeTwoChrome();
  return;
 }
 stage.classList.toggle('manual-long',value.length>6);
 stage.style.setProperty('--manual-chars',Math.max(5,value.length));
}
function turnManualPaper(opening,done){
 const panel=$('manual-panel');
 panel.dataset.turn=opening?'opening':'closing';
 if(!opening)$('manual').style.maxHeight=$('manual').getBoundingClientRect().height+'px';
 native?.holdEntryViewport(true);
 // Let the editor end its own input connection. Hiding the IME natively
 // while the editor is still focused makes WebView request it again.
 if(!opening)panel.focus({preventScroll:true});
 ManualPaper.play(panel,$('manual-shade'),$('manual-add'),opening,()=>{
  releaseManualViewport();done?.();
 });
}
function releaseManualViewport(){
 const panel=$('manual-panel');
 if(panel.dataset.turn){delete panel.dataset.turn;native?.holdEntryViewport(false)}
}
function manualPaperHeight(height){
 if($('manual-panel').dataset.turn==='opening')$('manual').style.maxHeight=height+'px';
}
window.addEventListener('resize',()=>{
 if(manualOpen&&!$('manual-panel').dataset.turn)$('manual').style.removeProperty('max-height');
});
function beginManual(reset=true){
 if(manualOpen)return;
 closeSheet(false);if(recordPanelOpen)closeRecordPanel(false);
 const panel=$('manual-panel'),shade=$('manual-shade'),add=$('manual-add');
 $('manual-type').classList.remove('nav-moving');
 if(reset){manualType='expense';manualCategory='餐饮';manualSubCategory='';manualReimbursePending=false;manualPrefillMerchant='';if($('manual-occurred-at'))$('manual-occurred-at').value='';themeTwoIcons?.resetBill();$('manual-form').reset();window.ThemeTwoManualKeypad?.reset?.('',{skipRemember:true});window.ThemeTwoManualKeypad?.close?.()}else{window.ThemeTwoManualKeypad?.syncView?.({skipRemember:true})}
 syncManualReimburseToggle();
 window.ThemeTwoManualAA?.sync?.(manualType, reset);
 drawCategories();sizeManualAmount();syncManualThemeTwoChrome();
 $('manual').inert=false;$('manual').removeAttribute('inert');
 if(!manualClosing){
  manualHeightBeforeInput=innerHeight;
  manualHome=document.createComment('manual-home');$('manual').before(manualHome);panel.firstElementChild.append($('manual'));
  panel.hidden=false;shade.hidden=false;PanelFocus.activate(panel,add);
 }
  manualOpen=true;manualClosing=false;
 document.body.classList.add('manual-sheet-open');
 window.ThemeTwoManualKeypad?.setNoteMode?.(false);
 window.syncManualQuickBar?.();
 window.ThemeTwoManualKeypad?.syncHorizontalFades?.();
 if(themeTwoIcons&&reset)$('manual').querySelector('.manual-deck').scrollTop=0;
 // Classic theme opens system decimal IME immediately; Theme 2 keeps built-in keypad collapsed until requested.
 if(!themeTwoIcons)$('manual-amount').focus({preventScroll:true});
 sizeManualAmount();
 if(reset)turnManualPaper(true);
 window.LedgerLifecycle?.emit('manual',{action:'open',manualType,draft,reset});
 remember();
}
function closeManual(animate=true){
 if(!manualOpen&&!manualClosing)return;manualOpen=false;manualClosing=true;
 themeTwoIcons?.resetBill();
 if(!themeTwoIcons){stopManualTurn();$('manual').dataset.scene=manualType}
 const panel=$('manual-panel'),shade=$('manual-shade');
 const finish=()=>{manualPrefillMerchant='';window.ThemeTwoManualKeypad?.setNoteMode?.(false);window.ThemeTwoManualKeypad?.close?.();document.body.classList.remove('manual-sheet-open');panel.hidden=true;shade.hidden=true;$('manual').style.removeProperty('max-height');manualHome.replaceWith($('manual'));manualHome=null;manualClosing=false;PanelFocus.release(panel);window.LedgerLifecycle?.emit('manual',{action:'close',manualType});remember()};
 if(animate)turnManualPaper(false,finish);
 else{ManualPaper.stop();releaseManualViewport();finish()}
}
$('manual-shade').onclick=()=>closeManual();
$('manual').querySelector('.manual-back').onpointerdown=e=>{
 // Let closeManual end editing after it measures the current form.
 if(e.isPrimary&&e.button===0&&document.activeElement.matches('#manual input'))e.preventDefault();
};
$('manual').querySelector('.manual-back').onclick=()=>manualOpen?closeManual():go('ledger');
$('manual-import').onclick=()=>{if(native)native.importImage();else notify('请在 Android 应用中导入截图')};
if(themeTwoIcons){
 $('manual-amount').addEventListener('focus',()=>sizeManualAmount());
 $('manual-amount').addEventListener('blur',()=>sizeManualAmount());
 if($('manual-merchant-pill')){
  $('manual-merchant-pill').onclick=e=>{e.stopPropagation();manualPrefillMerchant='';window.LedgerHaptics?.light?.();syncManualThemeTwoChrome();remember()};
  $('manual-merchant-pill').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();manualPrefillMerchant='';window.LedgerHaptics?.light?.();syncManualThemeTwoChrome();remember()}};
 }
 if($('manual-manage-entry'))$('manual-manage-entry').onclick=()=>showManualManager();
 if($('manual-book-chip'))$('manual-book-chip').onclick=()=>window.LedgerBooks?.openSwitcher?.();
 const openManualDatePicker=()=>{
  const current=$('manual-occurred-at')?.value||localTime(Date.now());
  showSheet('选择记账时间',window.ThemeTwoFieldPicker.renderSheetDateTime(current),'manual-time');
  $('time-apply').onclick=()=>{
   const value=$('time-picker')?.value;
   if(value&&$('manual-occurred-at')){
    $('manual-occurred-at').value=value;
    syncManualThemeTwoChrome();
    closeSheet();
    remember();
   }
  };
 };
 window.openManualDatePicker=openManualDatePicker;
 window.openManualForDate=dateIso=>{
  const clean=/^\d{4}-\d{2}-\d{2}$/.test(String(dateIso||''))?String(dateIso):'';
  beginManual(true);
  if(clean&&$('manual-occurred-at')){
   const nowStr=localTime(Date.now());
   const hhmm=nowStr.slice(0,10)===clean?nowStr.slice(11,16):'12:00';
   $('manual-occurred-at').value=`${clean}T${hhmm}`;
   syncManualThemeTwoChrome();
   window.ThemeTwoManualKeypad?.open?.({focusAmount:true});
   window.ThemeTwoManualKeypad?.syncQuickDatePills?.();
   remember();
  }
 };
 if($('manual-date-chip'))$('manual-date-chip').onclick=openManualDatePicker;
}
function manualOption([name,,art],selectedName,artworkOnly=false,type=manualType){
 const selected=name===selectedName,tag=artworkOnly?'span':'button';
 const action=artworkOnly?'':` type="button" data-manual-category="${escapeText(name)}" aria-pressed="${selected}"`;
 const categoryArt=themeTwoIcons?.icon(name,type);
 return LedgerThemes.component("app-manual-option", {tag, action, selected, manualArt, art, escapeText, name, categoryArt});
}
function paintManualView(type,name){
 const view=manualViews[type],options=categoryOptions(type),selected=options.find(o=>o[0]===name)||options[0];
 if(view.name===selected[0])return view.name;
 view.name=selected[0];
 const shelf=options.slice(0,4);if(!shelf.includes(selected))shelf[3]=selected;
 view.names=shelf.map(option=>option[0]);
 view.shelf.firstElementChild.innerHTML=shelf.map(option=>manualOption(option,view.name,true,type)).join('');
 const art=selected[2],img=view.art.querySelector('.manual-hero-object'),dining=view.art.querySelector('.manual-dining-picture');
 if(dining){dining.hidden=art!=='dining';if(!dining.hidden&&!dining.hasAttribute('src'))dining.src=manualArt('hero-dining')}
 img.hidden=art==='dining';if(!img.hidden)img.src=manualArt(art);
 const images=[...view.shelf.querySelectorAll('img'),img.hidden?dining:img];
 view.ready=Promise.allSettled(images.map(image=>image.decode()));
 return view.name;
}
function stopManualTurn(){
 if(!manualTurn)return;
 const effects=manualTurn.effects;manualTurn=null;effects[0].onfinish=null;effects.forEach(effect=>effect.cancel());
}
function changeManualScene(to){
 const root=$('manual'),from=root.dataset.scene;
 if(!manualOpen||reduceTabMotion.matches){stopManualTurn();root.dataset.scene=to;return}
 if(from===to)return;
 const ready=manualViews[to].ready;
 // Keep the current artwork on screen while a cold target decodes; never delay the form state.
 ready.then(results=>{
  if(!manualOpen||manualType!==to||manualViews[to].ready!==ready||root.dataset.scene===to)return;
  root.dataset.scene=to;
  const failed=results.find(result=>result.status==='rejected');
  if(failed||reduceTabMotion.matches){stopManualTurn();if(failed){console.error('分类图片加载失败',failed.reason);notify('分类图片加载失败')}return}
  if(manualTurn){
   const {start,end,effects}=manualTurn,t=effects[0].currentTime;
   if((to===start&&t<=0)||(to===end&&t>=manualTurnMs))stopManualTurn();
   else effects.forEach(effect=>effect.reverse());
   return;
  }
  const dir=to==='income'?1:-1;
  const timing={duration:manualTurnMs,easing:getComputedStyle($('manual-type')).getPropertyValue('--nav-glide').trim(),fill:'both'};
  // Income is an opaque scene over expense: one alpha blends the pair without a pale midpoint.
  const effects=[manualViews.income.art.animate([{opacity:Number(from==='income')},{opacity:Number(to==='income')}],timing)];
  function move(layer,atRest,away,enter){
   effects.push(layer.animate(enter?[away,atRest]:[atRest,away],timing));
  }
  function travel(view,enter){
   const sign=enter?dir:-dir,drift=enter?8:6;
   move(view.art.firstElementChild,{transform:'translateX(0px)'},{transform:`translateX(${sign*(enter?12:8)}px)`},enter);
   // Opposite translations keep the paper almost still while one shared edge reveals the four slots.
   move(view.shelf,{transform:'translateX(0%)',opacity:1},{transform:`translateX(${sign*100}%)`,opacity:1},enter);
   move(view.shelf.firstElementChild,{transform:'translateX(0px)'},{transform:`translateX(calc(${-sign*100}% ${sign>0?'+':'-'} ${drift}px))`},enter);
  }
  travel(manualViews[from],false);travel(manualViews[to],true);
  manualTurn={start:from,end:to,effects};
  effects[0].onfinish=()=>{if(manualTurn?.effects===effects)stopManualTurn()};
 });
}
reduceTabMotion.addEventListener('change',event=>{
 if(!event.matches||themeTwoIcons)return;
 stopManualTurn();$('manual').dataset.scene=manualType;
});
function drawCategories(){
 if(manualOpen)window.ThemeTwoManualAA?.sync?.(manualType,false);
 if(themeTwoIcons){
  manualCategory=themeTwoIcons.drawManualFields(manualCategory,manualType);
 }else{
  manualCategory=paintManualView(manualType,manualCategory);
  const other=manualType==='expense'?'income':'expense';
  if(!manualViews[other].name)paintManualView(other);
  // Hit targets never travel with the decorative masks and always operate on the current mode.
  $('category-grid').querySelectorAll('.manual-shelf-hits button').forEach((button,i)=>{
   const name=manualViews[manualType].names[i],selected=name===manualCategory;
   if(button.dataset.manualCategory!==name){button.dataset.manualCategory=name;button.setAttribute('aria-label',name)}
   if(button.getAttribute('aria-pressed')!==String(selected)){
    button.setAttribute('aria-pressed',String(selected));button.classList.toggle('active',selected);
   }
  });
 }
 for(const button of $('manual-type').querySelectorAll('button')){
  const pressed=String(button.dataset.type===manualType);
  if(button.getAttribute('aria-pressed')!==pressed)button.setAttribute('aria-pressed',pressed);
 }
 if(themeTwoIcons)syncManualThemeTwoChrome();
 else changeManualScene(manualType);
 window.LedgerLifecycle?.emit('manual',{action:'categories',manualType,categories});
}
function selectManualCategory(name,sub){
 if(name!==manualCategory){themeTwoIcons?.resetBill();manualSubCategory=''}
 if(arguments.length>=2)manualSubCategory=String(sub||'').trim();
 manualCategory=name;drawCategories();remember();
}
$('category-grid').onclick=e=>{
 if(e.target.closest('#manual-all')){showManualCategories();return}
 const subChoice=e.target.closest('[data-manual-sub]');
 if(subChoice){window.LedgerHaptics?.light?.();const nextSub=subChoice.dataset.manualSub||'';manualSubCategory=manualSubCategory===nextSub?'':nextSub;drawCategories();window.ThemeTwoManualKeypad?.open?.();remember();return}
 const choice=e.target.closest('[data-manual-category]');
 if(choice){window.LedgerHaptics?.step?.();selectManualCategory(choice.dataset.manualCategory,'');if(themeTwoIcons)window.ThemeTwoManualKeypad?.open?.();else $('manual-amount').focus({preventScroll:true})}
};
 if(themeTwoIcons)$('manual-bill-picker').onclick=e=>{
  if(e.target.closest('#manual-merchant-pill')){
   manualPrefillMerchant='';window.LedgerHaptics?.light?.();syncManualThemeTwoChrome();remember();return;
  }
  themeTwoIcons.showBillPicker(manualCategory,manualType);
 };
$('manual-type').onpointerdown=e=>{
 // Native IME insets shrink this WebView. After dismissal, allow the button to take focus.
 if(e.isPrimary&&e.button===0&&innerHeight<manualHeightBeforeInput&&$('manual-form').contains(document.activeElement)&&document.activeElement.matches('input'))e.preventDefault();
};
$('manual-type').onclick=e=>{
 const type=e.target.closest('[data-type]')?.dataset.type;if(!type||manualType===type)return;
 if(!themeTwoIcons)$('manual-type').classList.add('nav-moving');
 themeTwoIcons?.resetBill();manualType=type;manualSubCategory='';if(type==='income')manualReimbursePending=false;syncManualReimburseToggle();window.ThemeTwoManualAA?.sync?.(manualType,false);selectManualCategory(type==='income'?'工资':'餐饮','');window.syncManualQuickBar?.();window.ThemeTwoManualKeypad?.syncHorizontalFades?.();
};
function syncManualReimburseToggle(){
 const btn=$('manual-reimburse-toggle');
 if(!btn)return;
 btn.hidden=manualType==='income';
 btn.setAttribute('aria-pressed',String(manualReimbursePending&&manualType!=='income'));
 btn.classList.toggle('is-active',manualReimbursePending&&manualType!=='income');
 syncManualThemeTwoChrome();
}
if($('manual-reimburse-toggle'))$('manual-reimburse-toggle').onclick=()=>{manualReimbursePending=!manualReimbursePending;window.LedgerHaptics?.light?.();syncManualReimburseToggle();remember()};
function showManualCategories(){
 showSheet('全部分类',LedgerThemes.picker("category-catalog", {categoryOptions, manualOption, manualCategory}));
 $('sheet').dataset.manual='categories';
 $('manage-category').onclick=showManualManager;
 $('sheet').querySelector('.manual-catalog').onclick=e=>{const choice=e.target.closest('[data-manual-category]');if(!choice)return;window.LedgerHaptics?.step?.();selectManualCategory(choice.dataset.manualCategory);closeSheet(false);if(themeTwoIcons)window.ThemeTwoManualKeypad?.open?.();else $('manual-amount').focus({preventScroll:true})};
}
function showManualManager(){
 if(themeTwoIcons){themeTwoIcons.showManager(manualType);return}
 const names=customCategories[manualType];
 showSheet('管理分类',LedgerThemes.overlay("category-manager", {names, escapeText}));
 $('sheet').dataset.manual='manage';$('manual-catalog-back').onclick=showManualCategories;
 if($('open-merchant-rules-shortcut'))$('open-merchant-rules-shortcut').onclick=()=>window.LedgerMerchantRules?.openSheet?.();
 $('manual-category-form').onsubmit=e=>{
  e.preventDefault();const name=$('new-category-name').value.trim();if(!name){notify('请输入分类名称');$('new-category-name').focus();return}
  if(!native){notify('请在 Android 应用中管理分类');return}
  const result=JSON.parse(native.addCategory(name,manualType));if(!result.ok){notify(result.error);return}
  refresh();selectManualCategory(name);closeSheet(false);$('manual-amount').focus({preventScroll:true});
 };
 $('sheet').querySelector('.manual-custom-list').onclick=e=>{
  const button=e.target.closest('[data-remove-category]');if(!button)return;
  if(!native){notify('请在 Android 应用中管理分类');return}
  const result=JSON.parse(native.deleteCategory(button.dataset.removeCategory,manualType));if(!result.ok){notify(result.error);return}
  refresh();drawCategories();showManualManager();remember();
 };
}
$('manual-form').oninput=e=>{if(e.target===$('manual-amount'))sizeManualAmount();remember()};
function submitManualForm({keepOpen=false}={}){
 let amount=$('manual-amount').value;
 if(themeTwoIcons&&window.ThemeTwoManualKeypad){
  const prep=window.ThemeTwoManualKeypad.prepareForSubmit({requireClosedExpr:keepOpen});
  if(!prep.ok){
   window.LedgerHaptics?.reject?.();
   notify(prep.error||'请输入 0.01 至 999,999,999.99 之间的有效金额');
   $('manual-amount').focus({preventScroll:true});
   return false;
  }
  amount=prep.amount;
 }else{
  const m=/^(\d+)(?:\.(\d{1,2}))?$/.exec(amount);
  const cents=m?Number(m[1])*100+Number(((m[2]||'')+'00').slice(0,2)):NaN;
  if(!m||!Number.isFinite(cents)||cents<1||cents>99999999999){
   window.LedgerHaptics?.reject?.();
   notify('请输入 0.01 至 999,999,999.99 之间的有效金额');
   $('manual-amount').focus();
   return false;
  }
 }
 if(!native){notify('请在 Android 应用中保存账单');return false}
 const billIcon=themeTwoIcons?.billDraft(manualCategory,manualType);
 const aaMeta=window.ThemeTwoManualAA?.draft?.(manualType);
 const rawOccurred=$('manual-occurred-at')?.value||'';
 const occurredMatch=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(rawOccurred);
 const occurredAt=occurredMatch?new Date(Number(occurredMatch[1]),Number(occurredMatch[2])-1,Number(occurredMatch[3]),Number(occurredMatch[4]),Number(occurredMatch[5])).getTime():Date.now();
 const merchantValue=(manualPrefillMerchant||manualCategory||'其他').trim();
 const result=JSON.parse(native.save(JSON.stringify({id:0,amount,direction:manualType==='income'?'INCOME':'EXPENSE',merchant:merchantValue,category:manualCategory,subCategory:manualSubCategory,occurredAt,note:$('manual-note').value,confirmDuplicate:false,
  ...(manualType!=='income'&&manualReimbursePending?{reimburseStatus:'PENDING',excludeFromBudget:true}:{}),
  ...(aaMeta?{aaMeta}:{}),
  ...(billIcon?{billIconId:billIcon.id,billIconBook:billIcon.book}:{})
 })));
 if(result.vipRequired){window.LedgerBooks?.handleVipRequired(result);return false}
 if(!result.ok){window.LedgerHaptics?.reject?.();notify(result.error||'保存失败');return false}
 window.LedgerHaptics?.confirm?.();
 const postedBill={direction:manualType==='income'?'INCOME':'EXPENSE',category:manualCategory};
 if(!expenseDetail){month=localMonth(occurredAt);filter=manualType}
 if(keepOpen){
  manualPrefillMerchant='';
  if($('manual-amount'))$('manual-amount').value='';
  if($('manual-note'))$('manual-note').value='';
  window.ThemeTwoManualKeypad?.reset?.('',{skipRemember:true});
  window.ThemeTwoManualAA?.sync?.(manualType,false);
  sizeManualAmount();drawCategories();syncManualThemeTwoChrome();refresh();if(page==='cashflow-calendar')window.ThemeTwoCalendar?.refresh?.();
  window.ThemeTwoManualKeypad?.syncHorizontalFades?.();
  $('manual-amount')?.focus({preventScroll:true});
  notify(LedgerThemes.postedNotice('已记一笔，可继续输入', postedBill));
  remember();
  return true;
 }
 manualSubCategory='';manualReimbursePending=false;manualPrefillMerchant='';if($('manual-occurred-at'))$('manual-occurred-at').value='';syncManualReimburseToggle();window.ThemeTwoManualAA?.sync?.(manualType,true);themeTwoIcons?.resetBill();$('manual-form').reset();window.ThemeTwoManualKeypad?.reset?.('',{skipRemember:true});if(themeTwoIcons){sizeManualAmount();drawCategories()}refresh();go(manualOpen?page:'ledger',expenseDetail);if(page==='cashflow-calendar'){if(manualOpen)closeManual();window.ThemeTwoCalendar?.refresh?.()}if(page==='shared-aa'){if(manualOpen)closeManual();window.ThemeTwoSharedAA?.refresh?.()}if(page==='ledger-books'){if(manualOpen)closeManual();window.ThemeTwoLedgerBooks?.refresh?.()}if(page==='reimbursements')window.ThemeTwoReimbursements?.refresh?.();if(page==='budget-center')window.ThemeTwoBudget?.refresh?.();if(page==='annual-bill')window.ThemeTwoAnnualBill?.refresh?.();if(page==='payment-plans')window.ThemeTwoPaymentPlans?.refresh?.();notify(LedgerThemes.postedNotice('已保存', postedBill));
 return true;
}
window.submitManualForm=submitManualForm;
$('manual-form').onsubmit=e=>{
 e.preventDefault();
 if(themeTwoIcons&&window.ThemeTwoManualKeypad?.hasPendingExpression?.()){
  if($('manual-save-btn')?.dataset.kpMode==='equals'){
   window.ThemeTwoManualKeypad.evaluate({hapticOnSuccess:true});
   return;
  }
 }
 submitManualForm({keepOpen:false});
};
const categoryAliases=[
 [/停车|泊车/,'square-parking'],[/高速|路桥|过路|通行/,'road'],[/母婴|亲子|育儿|奶粉|宝宝/,'baby'],[/宠物/,'paw'],
 [/咖啡|茶饮|奶茶/,'mug-saucer'],[/餐|美食|饮食|食品|外卖|零食|吃饭/,'utensils'],[/交通|打车|公交|地铁|出行|车费/,'bus'],
 [/汽车|加油|充电|养车/,'car'],[/购物|网购|数码|电器|淘宝|拼多多/,'bag-shopping'],[/日用|生活用品|超市/,'basket-shopping'],
 [/服饰|衣|鞋|包|配饰/,'shirt'],[/医疗|药|健康|看病/,'briefcase-medical'],[/教育|学习|培训|书/,'graduation-cap'],
 [/居住|住房|房租|物业|家居/,'house'],[/水电|燃气/,'bolt'],[/通讯|通信|话费|网络/,'phone'],[/娱乐|游戏|电影/,'gamepad'],
 [/运动|健身/,'dumbbell'],[/旅行|旅游|酒店/,'suitcase'],[/美容|护肤|美妆/,'spa'],[/红包/,'envelope'],
 [/人情|礼物|礼品|赠/,'gift'],[/转账/,'money-bill-transfer'],[/工资|薪资/,'wallet'],[/奖金|奖励/,'award'],[/退款|退货/,'rotate-left'],
 [/投资|理财|利息/,'chart-line'],[/办公|工作/,'briefcase']
];
function iconForCategory(name){const value=String(name||'其他').trim();return [...expenseCategories,...incomeCategories].find(c=>c[0]===value)?.[1]||categoryAliases.find(([pattern])=>pattern.test(value))?.[1]||''}
function categoryBadge(name,direction='EXPENSE'){const icon=iconForCategory(name),key=icon||String(name||'其他'),tone=Array.from(key).reduce((sum,c)=>sum+c.codePointAt(0),0)%5;return LedgerThemes.component("app-category-badge", {tone, icon, escapeText, name, categoryArt:themeTwoIcons?.icon(name,direction)})}

function categoryTotals(list){const groups={};list.forEach(r=>groups[r.category]=(groups[r.category]||0)+r.amountCents);return Object.entries(groups).sort((a,b)=>b[1]-a[1]).map(([name,amount])=>({name,amount}))}
let statsDrawRevision=0;
function statsMessage(content){
 return '<tr><td colspan="2" class="stats-message">'+content+'</td></tr>';
}
function statsReadFailure(error){
 return statsMessage(LedgerThemes.component("app-stats-read-failure", {escapeText, error}));
}
function statsGroup(group,rows,total,peak,groupsCount,type){
 const category=escapeText(group.name),dir=type==='income'?'收入':'支出',share=total?(100*group.amount/total).toFixed(0):'0';
 const icon=iconForCategory(group.name),label=category+'，'+group.count+' 笔'+dir+'，合计 '+money(group.amount)+' 元，占比 '+share+'%。查看全部明细';
 // A singleton has one amount; a single-category total is already printed in its page header.
 const needsSubtotal=group.count>1&&(groupsCount>1||statsType!==type);
 const entries=rows.map(r=>{
  const merchant=escapeText(r.merchant||'待补全商户'),width=peak?100*r.amountCents/peak:0;
  return LedgerThemes.component("app-entries", {r, merchant, dir, money, group, width});
 }).join('');
 return LedgerThemes.component("app-stats-group", {category, label, icon, share, group, needsSubtotal, money, entries, rows});
}
async function drawStats(animateLayout=false){
 if(page!=='stats')return;
 if(themeTwoStats)return themeTwoStats.draw(animateLayout);
 const revision=++statsDrawRevision,type=rankingType,scope=statsPreviewScope();
 syncFolderTabs($('stats'),statsType);
 const [year,number]=month.split('-'),period=year+'年'+Number(number)+'月',dir=type==='income'?'收入':'支出';
 $('stats-month').textContent=period;
 $('stats-month').parentNode.setAttribute('aria-label','选择统计月份，当前'+period);
 $('stats-label').textContent='本月'+(statsType==='all'?'收支合计':statsType==='income'?'收入':'支出');
 $('stats-category-filter').setAttribute('aria-label','分类方向，当前'+dir);
 $('stats-category-heading').textContent=type===statsType?'分类':dir+'分类';
 const ranking=$('ranking');
 ranking.dataset.type=type;
 if(statsSnapshotError||ledgerView?.summary?.month!==month){
  $('stats-total').textContent='—';
  ranking.removeAttribute('aria-busy');
  ranking.innerHTML=statsReadFailure(statsSnapshotError||'未读取到本月账本');
  return;
 }
 const totals=loadedTotals(),groups=loadedCategories(type);
 $('stats-total').innerHTML=LedgerThemes.component("app-draw-stats", {money, statsType, totals});
 if(!groups.length){
  ranking.removeAttribute('aria-busy');
  ranking.innerHTML=statsMessage(LedgerThemes.component("app-draw-stats-2"));
  window.LedgerLifecycle?.emit('stats',{page:'stats',theme:'classic',type,period:month});
  return;
 }
 ranking.setAttribute('aria-busy','true');
 ranking.innerHTML=statsMessage(LedgerThemes.component("app-draw-stats-3"));
 const isCurrent=()=>page==='stats'&&revision===statsDrawRevision&&scope===statsPreviewScope()&&type===rankingType;
 try{
  const samples=await statsCategoryPreviews(type,groups);
  if(!isCurrent())return;
  let peak=0;
  for(const rows of samples.values())if(rows.length)peak=Math.max(peak,rows[0].amountCents);
  ranking.innerHTML=groups.map(group=>statsGroup(group,samples.get(group.name),totals[type],peak,groups.length,type)).join('');
 }catch(error){
  if(isCurrent())ranking.innerHTML=statsReadFailure(error.message);
 }finally{
  if(isCurrent()){
   ranking.removeAttribute('aria-busy');
   window.LedgerLifecycle?.emit('stats',{page:'stats',theme:'classic',type,period:month});
  }
 }
}
if(!themeTwoStats)$('ranking').onclick=event=>{
 const button=event.target.closest('button');
 if(!button)return;
 if(button.hasAttribute('data-retry-stats')){refresh();drawStats();return}
 if(button.hasAttribute('data-ranking-category'))showCategoryDetails(button.dataset.rankingCategory,rankingType);
 else if(button.hasAttribute('data-stats-record'))openRecord(Number(button.dataset.statsRecord),{trigger:button});
};
$('stats-category-filter').onclick=()=>{
 showSheet('分类方向',LedgerThemes.picker("stats-direction", {rankingType}));
 for(const option of $('sheet-content').querySelectorAll('[data-ranking-type]'))option.onclick=()=>{
  rankingType=option.dataset.rankingType;closeSheet();drawStats();remember();
 };
};
function showCategoryDetails(category,type,resume=null){
 let list=[],more=false,offset=0;
 const direction=type==='income'?'INCOME':'EXPENSE',content=$('sheet-content');
 function load(count,scrollTop,focusId){
  if(native?.categoryRecords){
   do{
    const result=JSON.parse(native.categoryRecords(month,category,direction,offset));
    if(!result.ok){notify(result.error);return}
    list.push(...result.records.filter(r=>r.state==='POSTED'));
    offset+=result.records.length;more=result.hasMore;
   }while(more&&offset<count);
  }else list=monthRecords().filter(r=>r.category===category&&r.direction===direction).sort((a,b)=>b.occurredAt-a.occurredAt||b.id-a.id);
  const summary=loadedCategories(type).find(r=>r.name===category);
  showSheet(`${category} · ${type==='income'?'收入':'支出'}明细`,LedgerThemes.overlay("stats-category", {month, summary, list, money, ledgerIcon, escapeText, localTime, signedMoney, type, more}));
  for(const button of content.querySelectorAll('[data-category-record]'))button.onclick=()=>{
   const id=Number(button.dataset.categoryRecord);
   openRecord(id,{trigger:button,returnList:{name:category,type,count:offset,scrollTop:content.scrollTop,focusId:id}});
  };
  if(more)$('category-more').onclick=()=>load(offset+1,content.scrollTop);
  content.scrollTop=scrollTop;
  if(focusId)content.querySelector(`[data-category-record="${focusId}"]`)?.focus({preventScroll:true});
 }
 load(resume?.count??0,resume?.scrollTop??0,resume?.focusId);
}
function chooseStatsMonth(){
 if(themeTwoStats?.year())return themeTwoStats.chooseYear();
 chooseMonth();
 if(themeTwoStats){
  $('sheet-title').textContent='选择统计月份';
  $('month-picker').setAttribute('aria-label','统计月份');
 }
}
// The same month selector drives the ledger and statistics from one real data set.
const monthClick=$('month').onclick;$('month').onclick=()=>{monthClick();const apply=$('month-apply').onclick;$('month-apply').onclick=()=>{apply();drawStats()}};
const DEFAULT_BANKS=[
 {kind:'bank_icbc',label:'工商银行',icon:'banks/icbc.png',sub:'国有商业银行'},
 {kind:'bank_abc',label:'农业银行',icon:'banks/abc.png',sub:'国有商业银行'},
 {kind:'bank_boc',label:'中国银行',icon:'banks/boc.png',sub:'国有商业银行 · 外币跨境'},
 {kind:'bank_ccb',label:'建设银行',icon:'banks/ccb.png',sub:'国有商业银行'},
 {kind:'bank_bocom',label:'交通银行',icon:'banks/bocom.png',sub:'国有商业银行'},
 {kind:'bank_cmb',label:'招商银行',icon:'',sub:'股份制商业银行 · 一卡通'},
 {kind:'bank_psbc',label:'邮储银行',icon:'',sub:'国有大型商业银行'},
 {kind:'bank_citic',label:'中信银行',icon:'',sub:'股份制商业银行'},
 {kind:'bank_spdb',label:'浦发银行',icon:'',sub:'股份制商业银行'},
 {kind:'bank_cib',label:'兴业银行',icon:'',sub:'股份制商业银行'},
 {kind:'bank_pingan',label:'平安银行',icon:'',sub:'股份制商业银行'},
 {kind:'bank_cmbc',label:'民生银行',icon:'',sub:'股份制商业银行'},
 {kind:'bank_ceb',label:'光大银行',icon:'',sub:'股份制商业银行'},
 {kind:'bank_cgb',label:'广发银行',icon:'',sub:'股份制商业银行'},
 {kind:'bank_hxb',label:'华夏银行',icon:'',sub:'股份制商业银行'},
 {kind:'bank_bob',label:'北京银行',icon:'',sub:'城市商业银行'},
 {kind:'bank_bos',label:'上海银行',icon:'',sub:'城市商业银行'},
 {kind:'bank_nbcb',label:'宁波银行',icon:'',sub:'城市商业银行'},
 {kind:'bank_mybank',label:'网商银行',icon:'',sub:'互联网银行'},
 {kind:'bank_webank',label:'微众银行',icon:'',sub:'互联网银行'},
 {kind:'bank_hsbc',label:'汇丰银行',icon:'',sub:'外资及香港多币种账户',fx:'HKD'},
 {kind:'bank_bochk',label:'中银香港',icon:'',sub:'香港综合多币种账户',fx:'HKD'},
 {kind:'bank_za',label:'众安银行',icon:'',sub:'香港数字银行 ZA Bank',fx:'HKD'},
];
const ACCOUNT_CHANNELS={
 ASSET:[
  {kind:'bank',label:'银行卡',pickerLabel:'选择银行'},
  {kind:'wechat',label:'微信'},
  {kind:'alipay',label:'支付宝'},
  {kind:'wallet',label:'支付/储值',pickerLabel:'选择平台或卡券'},
  {kind:'cash',label:'现金'},
  {kind:'crypto',label:'加密资产',pickerLabel:'选择交易所或钱包',fx:'USDT'},
  {kind:'invest',label:'投资理财',pickerLabel:'选择投资渠道'},
  {kind:'reserve',label:'五险一金',pickerLabel:'选择保障账户'},
  {kind:'claim',label:'应收/固产',pickerLabel:'选择资产细项'},
  {kind:'custom',label:'其他账户'},
 ],
 LIABILITY:[
  {kind:'credit',label:'信用卡',pickerLabel:'选择发卡银行'},
  {kind:'paylater',label:'信用付',pickerLabel:'选择信用消费产品'},
  {kind:'loan',label:'消费贷',pickerLabel:'选择借贷渠道'},
  {kind:'mortgage',label:'房车贷',pickerLabel:'选择长期贷款'},
  {kind:'payable',label:'借入/其他',pickerLabel:'选择欠款类型'},
 ],
};
const ACCOUNT_PLATFORMS={
 wallet:[
  {kind:'pay_union',label:'云闪付',sub:'银联云闪付零钱与卡包'},
  {kind:'pay_ecny',label:'数字人民币',sub:'e-CNY 数字钱包'},
  {kind:'pay_jd',label:'京东小金库',sub:'京东金融活期与零钱'},
  {kind:'pay_douyin',label:'抖音零钱',sub:'抖音支付账户余额'},
  {kind:'pay_meituan',label:'美团零钱',sub:'美团钱包余额'},
  {kind:'pay_paypal',label:'PayPal',sub:'跨境美元及多币种电子钱包',fx:'USD'},
  {kind:'pay_wise',label:'Wise',sub:'跨境多币种清结算账户',fx:'USD'},
  {kind:'pay_apple',label:'Apple 账户',sub:'App Store 储值余额'},
  {kind:'pre_transit',label:'交通卡',sub:'公交地铁乘车卡 / 交通联合'},
  {kind:'pre_shop',label:'商超购物卡',sub:'山姆 / 盒马 / 京东 E 卡等'},
  {kind:'pre_meal',label:'饭卡',sub:'企业餐卡 / 校园卡'},
  {kind:'pre_member',label:'会员储值卡',sub:'咖啡 / 健身 / 生活会员卡'},
  {kind:'wallet',label:'其他支付/储值',sub:'自定义支付或储值账户'},
 ],
 crypto:[
  {kind:'cry_binance',label:'币安 Binance',sub:'全球交易平台 · 现货 / 理财 / 合约',fx:'USDT'},
  {kind:'cry_okx',label:'欧易 OKX',sub:'综合加密资产交易平台',fx:'USDT'},
  {kind:'cry_bitget',label:'Bitget',sub:'加密资产现货与衍生品平台',fx:'USDT'},
  {kind:'cry_bybit',label:'Bybit',sub:'加密资产交易与理财账户',fx:'USDT'},
  {kind:'cry_coinbase',label:'Coinbase',sub:'合规美元加密交易平台',fx:'USD'},
  {kind:'cry_gate',label:'Gate.io',sub:'多币种数字资产交易平台',fx:'USDT'},
  {kind:'cry_kraken',label:'Kraken',sub:'欧美主流加密交易平台',fx:'USD'},
  {kind:'cry_htx',label:'火币 HTX',sub:'数字资产交易账户',fx:'USDT'},
  {kind:'cry_okxweb3',label:'OKX Web3 钱包',sub:'多链自托管去中心化钱包',fx:'USDT'},
  {kind:'cry_metamask',label:'MetaMask',sub:'EVM 链上自托管热钱包',fx:'USDT'},
  {kind:'cry_phantom',label:'Phantom 钱包',sub:'Solana / 多链自托管钱包',fx:'USDT'},
  {kind:'cry_trust',label:'Trust Wallet',sub:'移动端多链自托管钱包',fx:'USDT'},
  {kind:'cry_imtoken',label:'imToken 钱包',sub:'多链数字资产自托管钱包',fx:'USDT'},
  {kind:'cry_ledger',label:'Ledger 冷钱包',sub:'离线硬件冷存储金库',fx:'USDT'},
  {kind:'cry_trezor',label:'硬件冷钱包',sub:'Trezor / OneKey 等冷钱包',fx:'USDT'},
  {kind:'cry_defi',label:'链上 DeFi',sub:'流动性池 / 质押 / 链上协议仓位',fx:'USDT'},
  {kind:'crypto',label:'其他加密资产',sub:'其他交易所、钱包或代币持仓',fx:'USDT'},
 ],
 invest:[
  {kind:'inv_stock',label:'A股证券',sub:'同花顺 / 东方财富 / 券商股票账户'},
  {kind:'inv_futu',label:'富途牛牛',sub:'港股 · 美股 · 现金宝',fx:'HKD'},
  {kind:'inv_tiger',label:'老虎证券',sub:'美股 · 港股综合证券账户',fx:'USD'},
  {kind:'inv_ibkr',label:'盈透 IBKR',sub:'全球多市场证券账户',fx:'USD'},
  {kind:'inv_longbr',label:'长桥证券',sub:'港美股证券账户',fx:'HKD'},
  {kind:'inv_schwab',label:'嘉信理财',sub:'Charles Schwab 美元证券账户',fx:'USD'},
  {kind:'inv_fund',label:'基金账户',sub:'天天基金 / 蚂蚁财富 / 且慢'},
  {kind:'inv_yuebao',label:'货币基金',sub:'余额宝 / 零钱通 / 朝朝宝'},
  {kind:'inv_wealth',label:'银行理财',sub:'理财产品 / 定期存款 / 大额存单'},
  {kind:'inv_gold',label:'黄金资产',sub:'积存金 / 黄金 ETF / 实物金条',fx:'AU'},
  {kind:'inv_bond',label:'债券国债',sub:'储蓄国债 / 债券 / 国债逆回购'},
  {kind:'invest',label:'其他投资理财',sub:'私募 / 期权 / 另类投资等'},
 ],
 reserve:[
  {kind:'res_housing',label:'住房公积金',sub:'个人及单位缴存公积金账户'},
  {kind:'res_medical',label:'医保个人账户',sub:'职工医保个人账户余额'},
  {kind:'res_pension',label:'个人养老金',sub:'个人养老金资金与理财专户'},
  {kind:'res_annuity',label:'企业年金',sub:'企业年金 / 职业年金账户'},
  {kind:'res_insure',label:'保单现金价值',sub:'增额终身寿 / 年金险现金价值'},
  {kind:'reserve',label:'其他保障账户',sub:'专项储备或受限资金'},
 ],
 claim:[
  {kind:'clm_loan',label:'借出款',sub:'借给亲友或他人的待收回款项'},
  {kind:'clm_deposit',label:'押金',sub:'租房押金 / 保证金 / 履约押金'},
  {kind:'clm_reimb',label:'待报销款',sub:'公司差旅或垫付待报销金额'},
  {kind:'clm_salary',label:'应收款',sub:'待结算劳务费 / 尾款 / 分红'},
  {kind:'fix_house',label:'房产',sub:'自住或投资不动产估值'},
  {kind:'fix_car',label:'车辆',sub:'汽车及交通工具残值'},
  {kind:'fix_collect',label:'贵重藏品',sub:'腕表 / 数码 / 艺术收藏品'},
  {kind:'claim',label:'其他应收/固产',sub:'其他债权或实物资产'},
 ],
 paylater:[
  {kind:'dbt_huabei',label:'蚂蚁花呗',sub:'支付宝花呗待还账单'},
  {kind:'dbt_baitiao',label:'京东白条',sub:'京东白条待还与分期'},
  {kind:'dbt_fenfu',label:'微信分付',sub:'微信分付已用待还额度'},
  {kind:'dbt_douyin',label:'抖音月付',sub:'抖音月付待还账单'},
  {kind:'dbt_meituan',label:'美团月付',sub:'美团月付待还账单'},
  {kind:'paylater',label:'其他信用付',sub:'其他先享后付或分期账单'},
 ],
 loan:[
  {kind:'dbt_jiebei',label:'蚂蚁借呗',sub:'借呗 / 信用贷剩余本金'},
  {kind:'dbt_weilidai',label:'微粒贷',sub:'微众银行微粒贷待还本金'},
  {kind:'dbt_jintiao',label:'京东金条',sub:'京东金条待还借款'},
  {kind:'dbt_bankloan',label:'银行消费贷',sub:'闪电贷 / 快贷等信用贷款'},
  {kind:'dbt_margin',label:'融资杠杆负债',sub:'券商融资融券 / 加密借币负债',fx:'USDT'},
  {kind:'loan',label:'其他消费贷',sub:'其他平台或机构信用贷款'},
 ],
 mortgage:[
  {kind:'dbt_house',label:'商业房贷',sub:'住房商业按揭贷款剩余本金'},
  {kind:'dbt_gjjloan',label:'公积金房贷',sub:'住房公积金贷款剩余本金'},
  {kind:'dbt_car',label:'车贷',sub:'汽车金融或银行购车分期'},
  {kind:'dbt_study',label:'助学贷款',sub:'国家助学或教育分期贷款'},
  {kind:'mortgage',label:'其他长期贷款',sub:'经营贷或中长期抵押贷款'},
 ],
 payable:[
  {kind:'dbt_friend',label:'亲友借款',sub:'向亲友周转待归还的款项'},
  {kind:'dbt_bill',label:'待付款项',sub:'待结清尾款 / 物业 / 账单'},
  {kind:'dbt_tax',label:'待缴税费',sub:'个税汇算或其他应缴税费'},
  {kind:'custom',label:'其他负债',sub:'其他自定义负债项目'},
 ],
};
const FX_CURRENCIES=[
 {code:'USDT',label:'USDT',sub:'泰达币 · 美元稳定币',rate:7.24,group:'crypto',placeholder:'输入 USDT 数量'},
 {code:'USDC',label:'USDC',sub:'美元稳定币 · USD Coin',rate:7.24,group:'crypto',placeholder:'输入 USDC 数量'},
 {code:'BTC',label:'BTC ₿',sub:'比特币 · Bitcoin',rate:420000,group:'crypto',placeholder:'输入 BTC 持仓数量'},
 {code:'ETH',label:'ETH Ξ',sub:'以太坊 · Ethereum',rate:13500,group:'crypto',placeholder:'输入 ETH 持仓数量'},
 {code:'BNB',label:'BNB',sub:'币安币 · BNB Chain',rate:3800,group:'crypto',placeholder:'输入 BNB 持仓数量'},
 {code:'SOL',label:'SOL',sub:'Solana 原生代币',rate:650,group:'crypto',placeholder:'输入 SOL 持仓数量'},
 {code:'TRX',label:'TRX',sub:'波场 · TRON',rate:1.60,group:'crypto',placeholder:'输入 TRX 持仓数量'},
 {code:'DOGE',label:'DOGE',sub:'狗狗币 · Dogecoin',rate:1.25,group:'crypto',placeholder:'输入 DOGE 数量'},
 {code:'TON',label:'TON',sub:'Toncoin',rate:28,group:'crypto',placeholder:'输入 TON 数量'},
 {code:'XRP',label:'XRP',sub:'瑞波币 · Ripple',rate:12,group:'crypto',placeholder:'输入 XRP 数量'},
 {code:'USD',label:'USD $',sub:'美元 · US Dollar',rate:7.24,group:'fiat',placeholder:'输入美元金额'},
 {code:'HKD',label:'HKD HK$',sub:'港币 · Hong Kong Dollar',rate:0.93,group:'fiat',placeholder:'输入港币金额'},
 {code:'EUR',label:'EUR €',sub:'欧元 · Euro',rate:7.85,group:'fiat',placeholder:'输入欧元金额'},
 {code:'JPY',label:'JPY ¥',sub:'日元 · Japanese Yen',rate:0.048,group:'fiat',placeholder:'输入日元金额'},
 {code:'GBP',label:'GBP £',sub:'英镑 · British Pound',rate:9.15,group:'fiat',placeholder:'输入英镑金额'},
 {code:'SGD',label:'SGD S$',sub:'新加坡元 · Singapore Dollar',rate:5.40,group:'fiat',placeholder:'输入新币金额'},
 {code:'AUD',label:'AUD A$',sub:'澳元 · Australian Dollar',rate:4.70,group:'fiat',placeholder:'输入澳元金额'},
 {code:'CAD',label:'CAD C$',sub:'加元 · Canadian Dollar',rate:5.15,group:'fiat',placeholder:'输入加元金额'},
 {code:'AU',label:'黄金(克)',sub:'实物金 / 积存金按克实时折算',rate:615,group:'metal',placeholder:'输入持有克重 (g)'},
];
function isCryptoAccountKind(kind){
 const k=String(kind||'');
 return k==='crypto'||k.startsWith('cry_')||k==='dbt_margin';
}
const addAccountKinds=(()=>{
 const map={payable:'应付款项'};
 for(const b of DEFAULT_BANKS)map[b.kind]=b.label;
 for(const list of Object.values(ACCOUNT_CHANNELS))for(const item of list)map[item.kind]=item.label;
 for(const list of Object.values(ACCOUNT_PLATFORMS))for(const item of list)map[item.kind]=item.label;
 return map;
})();
function allBankOptions(){
 if(!bankOptions.length)return DEFAULT_BANKS;
 const meta=Object.fromEntries(DEFAULT_BANKS.map(b=>[b.kind,b]));
 return bankOptions.map(b=>({...meta[b.kind],...b}));
}
function accountBank(kind){return allBankOptions().find(bank=>bank.kind===kind)}
function accountPlatformOptions(channel,type='ASSET'){
 if(channel==='bank')return [...allBankOptions(),{kind:'bank',label:'其他银行',sub:'未列出的城商行 / 农商行 / 外资行'}];
 if(channel==='credit')return [...allBankOptions().map(b=>({...b,label:b.label+'信用卡',sub:'信用卡账单与分期欠款'})),{kind:'credit',label:'其他信用卡',sub:'其他发卡机构信用卡'}];
 return ACCOUNT_PLATFORMS[channel]||[];
}
function accountChannelFor(kind,type='ASSET'){
 if(!kind)return type==='LIABILITY'?'credit':'bank';
 if(type==='LIABILITY'){
  if(kind==='credit'||kind==='bank'||accountBank(kind))return 'credit';
  if(kind==='alipay')return 'paylater';
  if(kind==='wechat')return 'loan';
  for(const ch of ['paylater','loan','mortgage','payable']){
   if(kind===ch||ACCOUNT_PLATFORMS[ch].some(item=>item.kind===kind))return ch;
  }
  return 'payable';
 }
 if(kind==='bank'||accountBank(kind))return 'bank';
 if(['wechat','alipay','cash','custom'].includes(kind))return kind;
 for(const ch of ['wallet','crypto','invest','reserve','claim']){
  if(kind===ch||ACCOUNT_PLATFORMS[ch].some(item=>item.kind===kind))return ch;
 }
 return 'custom';
}
function accountPreferredFx(kind){
 const bank=accountBank(kind);if(bank?.fx)return bank.fx;
 for(const list of Object.values(ACCOUNT_PLATFORMS)){
  const hit=list.find(item=>item.kind===kind);if(hit?.fx)return hit.fx;
 }
 for(const list of Object.values(ACCOUNT_CHANNELS)){
  const hit=list.find(item=>item.kind===kind);if(hit?.fx)return hit.fx;
 }
 return '';
}
function bankSealSvg(glyph,color){
 const small=glyph.length>1;
 return `<svg class="account-brand-svg" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.2" fill="none" stroke="${color}" stroke-width="1.7" opacity=".28"/><text x="12" y="${small?'15.1':'16.1'}" text-anchor="middle" fill="${color}" font-size="${small?'8.4':'11.2'}" font-weight="800" font-family="system-ui,-apple-system,sans-serif">${glyph}</text></svg>`;
}
const BRAND_SVGS={
 cry_binance:'<svg class="account-brand-svg" viewBox="0 0 24 24" aria-hidden="true" fill="#c68606"><path d="M12 3.3 17.1 8.4 15 10.5 12 7.5 9 10.5 6.9 8.4ZM12 9.4 14.6 12 12 14.6 9.4 12ZM3.3 12 5.4 9.9 7.5 12 5.4 14.1ZM20.7 12 18.6 9.9 16.5 12 18.6 14.1ZM12 20.7 6.9 15.6 9 13.5 12 16.5 15 13.5 17.1 15.6Z"/></svg>',
 cry_okx:'<svg class="account-brand-svg" viewBox="0 0 24 24" aria-hidden="true" fill="#1e2329"><rect x="4.5" y="4.5" width="5" height="5" rx="1"/><rect x="14.5" y="4.5" width="5" height="5" rx="1"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><rect x="4.5" y="14.5" width="5" height="5" rx="1"/><rect x="14.5" y="14.5" width="5" height="5" rx="1"/></svg>',
 cry_okxweb3:'<svg class="account-brand-svg" viewBox="0 0 24 24" aria-hidden="true" fill="#5b3fd6"><rect x="4.5" y="4.5" width="5" height="5" rx="1.2"/><rect x="14.5" y="4.5" width="5" height="5" rx="1.2"/><rect x="9.5" y="9.5" width="5" height="5" rx="1.2"/><rect x="4.5" y="14.5" width="5" height="5" rx="1.2"/><rect x="14.5" y="14.5" width="5" height="5" rx="1.2"/></svg>',
 cry_bitget:'<svg class="account-brand-svg" viewBox="0 0 24 24" aria-hidden="true" fill="#008c9e"><path d="M9.6 4.5h4.3L9.1 9.3l4.9 4.9H9.7L4.8 9.3Zm4.8 5.3h4.3l-4.9 4.9 2.3 2.3-2.1 2.1-4.5-4.4Z"/></svg>',
 cry_bybit:'<svg class="account-brand-svg" viewBox="0 0 24 24" aria-hidden="true" fill="#b87a08"><path d="M5 6h3.2v12H5Zm5.4 0h3.2v8.2h-3.2Zm5.4 3.8H19V18h-3.2Z"/><circle cx="17.4" cy="6.9" r="1.7"/></svg>',
 cry_coinbase:'<svg class="account-brand-svg" viewBox="0 0 24 24" aria-hidden="true" fill="#1652f0"><path d="M12 3.8a8.2 8.2 0 1 0 0 16.4 8.2 8.2 0 0 0 7.4-4.7h-3.5a4.9 4.9 0 1 1 0-7h3.5A8.2 8.2 0 0 0 12 3.8Z"/></svg>',
 cry_gate:'<svg class="account-brand-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4a8 8 0 1 0 8 8h-4a4 4 0 1 1-4-4V4Z" fill="#2354e6"/><rect x="12" y="8" width="4" height="4" fill="#17b26a"/></svg>',
 cry_metamask:'<svg class="account-brand-svg" viewBox="0 0 24 24" aria-hidden="true" fill="#d9621e"><path d="M5.2 4.5 10.6 9h2.8l5.4-4.5 1.4 6.2-2.6 4.4-3.8 4.4h-3.6l-3.8-4.4-2.6-4.4Z"/></svg>',
 inv_futu:'<svg class="account-brand-svg" viewBox="0 0 24 24" aria-hidden="true" fill="#e05a19"><path d="M5.5 6.2c2.2 0 3.7 1.3 4.3 2.5h4.4c.6-1.2 2.1-2.5 4.3-2.5-.4 2.4-1.7 3.8-3 4.4.8 1.2 1.2 2.6 1.2 4.1 0 2.9-2.1 4.8-4.7 4.8s-4.7-1.9-4.7-4.8c0-1.5.4-2.9 1.2-4.1-1.3-.6-2.6-2-3-4.4Z"/></svg>',
 inv_tiger:'<svg class="account-brand-svg" viewBox="0 0 24 24" aria-hidden="true" fill="#d48806"><circle cx="12" cy="12" r="8.2" opacity=".18"/><path d="M7 9.2h10v2.1H13v6.2h-2.3v-6.2H7Zm2.4-2.7h5.2v1.6H9.4Z"/></svg>',
 inv_ibkr:'<svg class="account-brand-svg" viewBox="0 0 24 24" aria-hidden="true" fill="#b82e2e"><path d="M7 4.5v15l9.5-7.5Z"/><circle cx="16.2" cy="7.2" r="2.3" opacity=".55"/></svg>',
 pay_union:'<svg class="account-brand-svg" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="6.5" width="7" height="11" rx="1.8" transform="skewX(-10)" fill="#c92a2a"/><rect x="8.5" y="6.5" width="7" height="11" rx="1.8" transform="skewX(-10)" fill="#1864ab" opacity=".92"/><rect x="13.5" y="6.5" width="7" height="11" rx="1.8" transform="skewX(-10)" fill="#099268" opacity=".92"/></svg>',
 pay_ecny:bankSealSvg('数','#b8292f'),
 pay_wise:'<svg class="account-brand-svg" viewBox="0 0 24 24" aria-hidden="true" fill="#15803d"><path d="M6.2 5.5h11.6l-4.8 13h-2.5l3.7-10.2H9.6l1.4 2.4-1.4 2.3H5.5l2.2-3.8Z"/></svg>',
 bank_cmb:bankSealSvg('招','#c92a2a'),
 bank_psbc:bankSealSvg('邮','#1b7f4b'),
 bank_citic:bankSealSvg('信','#b8292f'),
 bank_spdb:bankSealSvg('浦','#1c4b88'),
 bank_cib:bankSealSvg('兴','#1a56a8'),
 bank_pingan:bankSealSvg('平','#de5b1c'),
 bank_cmbc:bankSealSvg('民','#16776c'),
 bank_ceb:bankSealSvg('光','#6b3fa0'),
 bank_cgb:bankSealSvg('广','#c4302b'),
 bank_hxb:bankSealSvg('华','#b8322a'),
 bank_bob:bankSealSvg('京','#c22d2d'),
 bank_bos:bankSealSvg('沪','#2356a8'),
 bank_nbcb:bankSealSvg('甬','#d9641e'),
 bank_mybank:bankSealSvg('网','#1677ff'),
 bank_webank:bankSealSvg('微','#2264c8'),
 bank_hsbc:'<svg class="account-brand-svg" viewBox="0 0 24 24" aria-hidden="true" fill="#cc1f2f"><path d="M6.5 7.5h11L12 12Zm0 9h11L12 12ZM2.5 12l4-4.5v9Zm19 0-4-4.5v9Z"/></svg>',
 bank_bochk:bankSealSvg('港','#9e2235'),
 bank_za:bankSealSvg('ZA','#15995e'),
};
const accountStyles={
 bank:['credit-card','#b84f3b',false],
 alipay:['alipay','#1b7ec2',true],
 wechat:['weixin','#259b68',true],
 wallet:['mobile-screen-button','#1d8088',false],
 pay_jd:['coins','#c93b2b',false],
 pay_douyin:['bolt','#262626',false],
 pay_meituan:['utensils','#c2820a',false],
 pay_paypal:['paypal','#00457c',true],
 pay_apple:['apple','#2c2c2e',true],
 pre_transit:['train-subway','#2368a2',false],
 pre_shop:['bag-shopping','#c25929',false],
 pre_meal:['utensils','#b86228',false],
 pre_member:['id-card','#6e569c',false],
 cash:['wallet','#c26a2d',false],
 crypto:['bitcoin','#b87914',true],
 cry_kraken:['cubes','#5b3fd6',false],
 cry_htx:['bitcoin','#1f6feb',true],
 cry_phantom:['globe','#6e56cf',false],
 cry_trust:['shield-halved','#1668dc',false],
 cry_imtoken:['wallet','#1182a8',false],
 cry_ledger:['shield-halved','#2b3038',false],
 cry_trezor:['microchip','#247a4d',false],
 cry_defi:['cubes','#0e8a7e',false],
 invest:['arrow-trend-up','#c44735',false],
 inv_stock:['chart-line','#c43b2d',false],
 inv_longbr:['arrow-trend-up','#5c46b8',false],
 inv_schwab:['building-columns','#1864ab',false],
 inv_fund:['chart-line','#1f7ae0',false],
 inv_yuebao:['piggy-bank','#d46b1f',false],
 inv_wealth:['vault','#9e5a24',false],
 inv_gold:['coins','#b8820e',false],
 inv_bond:['scale-balanced','#3b6998',false],
 reserve:['building-shield','#3c7d59',false],
 res_housing:['house-chimney','#2e7d56',false],
 res_medical:['shield-halved','#24788f',false],
 res_pension:['piggy-bank','#3c7d59',false],
 res_annuity:['building-columns','#3d6f5e',false],
 res_insure:['shield-halved','#8c5828',false],
 claim:['hand-holding-dollar','#49629e',false],
 clm_loan:['hand-holding-dollar','#49629e',false],
 clm_deposit:['vault','#536b9e',false],
 clm_reimb:['file-invoice-dollar','#3b6e8c',false],
 clm_salary:['sack-dollar','#49629e',false],
 fix_house:['house','#8c4f32',false],
 fix_car:['car','#3e6288',false],
 fix_collect:['gem','#7a4e96',false],
 credit:['credit-card','#b84b39',false],
 paylater:['bolt','#cc5c28',false],
 dbt_huabei:['alipay','#1b7ec2',true],
 dbt_baitiao:['bolt','#c93b2b',false],
 dbt_fenfu:['weixin','#259b68',true],
 dbt_douyin:['bolt','#3a3a3c',false],
 dbt_meituan:['bag-shopping','#b87a08',false],
 loan:['coins','#9e5a24',false],
 dbt_jiebei:['coins','#1b7ec2',false],
 dbt_weilidai:['coins','#259b68',false],
 dbt_jintiao:['coins','#c93b2b',false],
 dbt_bankloan:['building-columns','#a84832',false],
 dbt_margin:['arrows-rotate','#8f3f65',false],
 mortgage:['house','#a63d4f',false],
 dbt_house:['house-chimney','#a63d4f',false],
 dbt_gjjloan:['building-shield','#2e7d56',false],
 dbt_car:['car','#9c4b36',false],
 dbt_study:['graduation-cap','#5b548a',false],
 payable:['file-invoice-dollar','#7a4f78',false],
 dbt_friend:['hand-holding-dollar','#7a4f78',false],
 dbt_bill:['file-invoice-dollar','#99503d',false],
 dbt_tax:['scale-balanced','#6c5378',false],
 custom:['layer-group','#6d5c96',false],
};
function accountSymbol(kind){
 const bank=accountBank(kind);
 if(bank?.icon)return LedgerThemes.component("app-account-symbol", {escapeText, bank});
 if(BRAND_SVGS[kind])return LedgerThemes.component("app-account-symbol-2", {kind, svg:BRAND_SVGS[kind]});
 const [icon,color,brand]=accountStyles[kind]||accountStyles.custom;
 return LedgerThemes.component("app-account-symbol-2", {kind, icon, color, brand});
}
const assetGroupTitles={
 bank:'银行卡',
 payment:'支付与储值',
 crypto:'加密资产',
 invest:'投资理财',
 cash:'现金',
 reserve:'五险一金',
 other:'其他与固产',
 debt:'负债',
};
let assetFilter='all';
const coreAssetTypes=new Set(['all','bank','payment','crypto','invest','debt']);
function filterAssetAccounts(type){
 const hadBucket=!!window.LedgerAssetCfo?.activeBucketFilter();
 if(!hadBucket&&type===assetFilter)return;
 window.LedgerAssetCfo?.clearBucketFilter();
 assetFilter=type;
 drawAssets();
}
function accountAssetGroup(account){
 if(account.type==='LIABILITY')return 'debt';
 const k=account.kind;
 if(k==='bank'||accountBank(k))return 'bank';
 if(k==='alipay'||k==='wechat'||k==='wallet'||k.startsWith('pay_')||k.startsWith('pre_'))return 'payment';
 if(k==='crypto'||k.startsWith('cry_'))return 'crypto';
 if(k==='invest'||k.startsWith('inv_'))return 'invest';
 if(k==='cash')return 'cash';
 if(k==='reserve'||k.startsWith('res_'))return 'reserve';
 return 'other';
}
function assetAmount(cents){
 return assetsHidden?'****':`${cents<0?'-':''}¥${money(Math.abs(cents))}`;
}
function drawAssets(){
 const groups={bank:[],payment:[],crypto:[],invest:[],cash:[],reserve:[],other:[],debt:[]};
 let assets=0,debt=0,earmarked=0;
 for(const account of accounts){
  const group=accountAssetGroup(account);
  groups[group].push(account);
  if(group==='debt')debt+=account.amountCents;else {assets+=account.amountCents;earmarked+=account.earmarkedCents;}
 }
 if(!coreAssetTypes.has(assetFilter)&&!groups[assetFilter].length&&accounts.length){
  assetFilter='all';
 }
 const net=assets-debt,alloc=$('assets-allocation');
 $('net-amount').textContent=assetAmount(net);
 $('assets-earmarked').textContent=assetAmount(earmarked);
 $('assets-disposable').textContent=assetAmount(net-earmarked);
 const typePicker=$('assets-type-picker');
 if(typePicker){
  $('assets-summary-net').textContent=assetAmount(net);
  $('assets-analysis').hidden=!accounts.length;
  $('assets-info').onclick=()=>showSheet('净资产说明',LedgerThemes.component('assets-net-breakdown',{
   assets:assetAmount(assets),debt:assetAmount(-debt),net:assetAmount(net)
  }),'asset-net-breakdown');
 }else{
  $('assets-total').textContent=assetAmount(assets);
  $('assets-debt').textContent=assetAmount(-debt);
  const ratio=$('assets-ratio');
  ratio.hidden=assetsHidden;
  ratio.value=assetsHidden||assets===0?0:Math.max(0,net/assets);
 }
 if(alloc){
  if(window.LedgerAssetCfo?.renderAssetsAllocation){
   window.LedgerAssetCfo.renderAssetsAllocation({alloc,groups,assets,debt,assetFilter,setAssetFilter:next=>{
    assetFilter=next;drawAssets();
    const heading=$('assets-accounts-title');
    if(heading){heading.focus({preventScroll:true});heading.scrollIntoView({block:'start'})}
   }});
  }else{
   const assetEntries=['bank','payment','crypto','invest','cash','reserve','other']
    .map(g=>[g,groups[g].reduce((sum,a)=>sum+a.amountCents,0)])
    .filter(([,amt])=>amt>0);
   if(assetsHidden||!assetEntries.length){
    alloc.hidden=true;alloc.innerHTML='';
   }else{
    const debtRate=debt>0?`负债率 ${Math.min(999.9,debt*100/assets).toFixed(1)}%`:'零负债';
    alloc.hidden=false;
    alloc.innerHTML=`<div class="assets-alloc-head"><span>资产配置</span><small${debt>0?' class="has-debt"':''}>${debtRate}</small></div>
     <div class="assets-alloc-bar" aria-hidden="true">${assetEntries.map(([g,amt])=>`<span data-alloc="${g}" style="--alloc-w:${(amt*100/assets).toFixed(2)}%"></span>`).join('')}</div>
     <div class="assets-alloc-legend">${assetEntries.map(([g,amt])=>{
      const pct=amt*100/assets;
      const pctText=pct<0.1?'<0.1%':pct.toFixed(1)+'%';
      return `<button type="button" class="assets-alloc-chip${assetFilter===g?' is-active':''}" data-alloc-filter="${g}"><i data-alloc="${g}" aria-hidden="true"></i><span>${assetGroupTitles[g]}</span><b>${pctText}</b></button>`;
     }).join('')}</div>`;
    alloc.querySelectorAll('[data-alloc-filter]').forEach(chip=>{
     chip.onclick=()=>{assetFilter=assetFilter===chip.dataset.allocFilter?'all':chip.dataset.allocFilter;drawAssets()};
    });
   }
  }
 }
 const activeBucket=window.LedgerAssetCfo?.activeBucketFilter?.()||'';
 const visibleType=key=>coreAssetTypes.has(key)||groups[key].length>0||key===assetFilter;
 if(typePicker){
  const label=activeBucket?window.LedgerAccountFx.ACCOUNT_BUCKET_META[activeBucket].label:assetFilter==='all'?'全部类型':assetGroupTitles[assetFilter];
  typePicker.querySelector('span').textContent=label;
  typePicker.setAttribute('aria-label','筛选账户：'+label);
  typePicker.onclick=()=>{
   const choices=[['all','全部类型'],...Object.entries(assetGroupTitles).filter(([key])=>visibleType(key))];
   showSheet('账户类型',LedgerThemes.picker('assets-filter',{choices,selected:activeBucket?'':assetFilter}),'asset-type');
   for(const button of $('sheet-content').querySelectorAll('[data-asset-filter]')){
    button.onclick=()=>{filterAssetAccounts(button.dataset.assetFilter);closeSheet()};
   }
  };
 }else{
  $('account-count').textContent=String(accounts.length);
  $('assets-filters').querySelectorAll('button').forEach(b=>{
   const f=b.dataset.assetFilter;
   b.hidden=!visibleType(f);
   b.setAttribute('aria-pressed',String(!activeBucket&&f===assetFilter));
  });
 }
 $('accounts').innerHTML=Object.entries(groups).map(([group,rows])=>{
  const filteredRows=activeBucket
   ?rows.filter(a=>a.type==='ASSET'&&(a.bucket||window.LedgerAccountFx?.defaultAccountBucket?.(a.kind,a.type)||'LIQUID')===activeBucket)
   :rows;
  return [group,filteredRows];
 }).filter(([group,rows])=>rows.length&&(activeBucket||assetFilter==='all'||group===assetFilter)).map(([group,rows])=>{
  const signed=account=>group==='debt'?-account.amountCents:account.amountCents;
  const subtotal=rows.reduce((sum,a)=>sum+a.amountCents,0);
  const denom=group==='debt'?debt:assets;
  const share=!assetsHidden&&denom>0&&subtotal>0?`${(subtotal*100/denom).toFixed(1)}%`:'';
  return LedgerThemes.component("app-accounts", {assetGroupTitles, group, share, assetAmount, rows, signed, escapeText, accountSymbol, assetsHidden});
 }).join('')||(activeBucket?'<p class="empty-state">暂无该分层账户</p>':assetFilter==='all'?'<p class="empty-state">暂无账户</p>':'<p class="empty-state">暂无该类账户</p>');
 $('accounts').querySelectorAll('[data-open-credit-hub]').forEach(b=>b.onclick=()=>window.ThemeTwoCreditCycles?.open?.({returnPage:'assets'}));
 $('accounts').querySelectorAll('[data-account]').forEach(b=>b.onclick=()=>{const id=Number(b.dataset.account),acc=accounts.find(a=>a.id===id);if(LedgerThemes.isExtended()&&acc&&window.ThemeTwoCreditCycles?.isCreditHubAccount?.(acc)){window.ThemeTwoCreditCycles.open({focusUid:acc.uid,focusAccountId:acc.id,returnPage:'assets'});return}openAccountBalance(id)});
 $('hide-assets').setAttribute('aria-label',assetsHidden?'显示资产':'隐藏资产');$('hide-assets').setAttribute('aria-pressed',String(assetsHidden));$('hide-assets').innerHTML=LedgerThemes.component("app-draw-assets", {assetsHidden});
 window.LedgerAssetCfo?.syncAssetsPage(net,assets,debt);
 window.LedgerLifecycle?.emit('assets',{net,assets,debt});
}
function setAssetsHidden(next){
 assetsHidden=!!next;
 drawAssets();
 window.LedgerAssetCfo?.renderHomeWealth();
 window.ThemeTwoMemoryLane?.syncPrivacy?.();
 window.ThemeTwoCalendar?.syncPrivacy?.();
 remember();
}
$('assets-back').addEventListener('click',()=>go('settings'));
if($('assets-filters')){
 $('assets-info').addEventListener('click',()=>notify('净资产 = 总资产 − 总负债；余额由你手动维护'));
 $('assets-filters').querySelectorAll('button').forEach(b=>b.onclick=()=>filterAssetAccounts(b.dataset.assetFilter));
}
$('hide-assets').onclick=()=>setAssetsHidden(!assetsHidden);
$('add-account').onclick=()=>openAccountAdd();

function applySearch(){clearTimeout(searchTimer);query=$('ledger-search').value.slice(0,200);viewLimit=200;refresh()}
function setSearchOpen(open,returnFocus=true){
 clearTimeout(searchTimer);searching=open;
 const header=$('search-toggle').closest('header');
 header.classList.toggle('is-searching',open);$('ledger-search-form').hidden=!open;
 $('ledger').classList.toggle('life-searching',open);
 $('search-toggle').setAttribute('aria-expanded',String(open));
 if(open){if(returnFocus)$('ledger-search').focus();return}
 $('ledger-search').blur();$('ledger-search').value='';$('search-clear').hidden=true;
 query='';viewLimit=200;refresh();
 if(returnFocus)$('search-toggle').focus({preventScroll:true});
}
$('search-toggle').onclick=()=>{if(LedgerThemes.isExtended()&&$('bill-search')&&window.ThemeTwoBillSearch?.open){window.ThemeTwoBillSearch.open({returnPage:'ledger'});return}setSearchOpen(true)};
$('search-cancel').onclick=()=>setSearchOpen(false);
$('search-clear').onclick=()=>{$('ledger-search').value='';$('search-clear').hidden=true;applySearch();$('ledger-search').focus()};
$('ledger-search').oninput=()=>{$('search-clear').hidden=!$('ledger-search').value;clearTimeout(searchTimer);searchTimer=setTimeout(applySearch,180)};
$('ledger-search-form').onsubmit=e=>{e.preventDefault();applySearch();$('ledger-search').blur()};
$('ledger-search-form').onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();setSearchOpen(false)}};
initBudgetNavigation();initExpenseCategory();refresh();drawStats();drawAssets();
window.ThemeTwoScreenshotReview?.bind();
$('ledger-trend').onclick=showTrendDetails;
document.querySelectorAll('[data-ledger-month-step]').forEach(btn=>{
 btn.onclick=e=>{
  e.stopPropagation();
  const delta=Number(btn.dataset.ledgerMonthStep||0);
  if(!delta)return;
  const [cy,cm]=month.split('-').map(Number);
  const nextDate=new Date(cy,cm-1+delta,1);
  const ny=nextDate.getFullYear(),nm=nextDate.getMonth()+1;
  if(ny<2000||ny>2100)return;
  window.LedgerHaptics?.tick?.();
  month=`${ny}-${String(nm).padStart(2,'0')}`;
  viewLimit=200;refresh();remember();
 };
});

$('record-shade').onclick=()=>cancelEditor();
$('record-page-back').onclick=()=>cancelEditor();
$('record-page-edit').onclick=editRecordPage;

let sandboxDemoTimer=null;
window.runAutoCaptureSandboxDemo=function(inDialog){
 if(!inDialog&&LedgerThemes.isExtended()&&window.ThemeTwoSmartCapsule?.startRehearsal){
  window.ThemeTwoSmartCapsule.startRehearsal();
  return;
 }
 clearTimeout(sandboxDemoTimer);
 let demo={merchant:'瑞幸咖啡',amountCents:1850,category:'餐饮',channel:'微信支付 · 演示沙盒',steps:['1/3 检测到微信「支付成功」页面','2/3 本机 OCR 解析：瑞幸咖啡 ¥18.50','3/3 自动归类「餐饮」（演示模式，不写入账本）']};
 try{if(native?.runAutoCaptureSandboxDemo)demo=JSON.parse(native.runAutoCaptureSandboxDemo())}catch(_){}
 const steps=Array.isArray(demo.steps)&&demo.steps.length?demo.steps:['1/3 检测支付页','2/3 本机 OCR 解析','3/3 自动分类完成'];
 const buildMarkup=activeIndex=>`<div class="sandbox-demo-card" role="status">
  <div class="sandbox-demo-steps">${steps.map((s,idx)=>`<p class="${idx<=activeIndex?'is-active':''}">${idx<activeIndex?'✓ ':idx===activeIndex?'▶ ':'○ '}${escapeText(s)}</p>`).join('')}</div>
  ${activeIndex>=steps.length-1?`<div class="sandbox-demo-result"><strong>${escapeText(demo.merchant||'瑞幸咖啡')}</strong> · −¥${money(Number(demo.amountCents||1850))} · 分类「${escapeText(demo.category||'餐饮')}」</div>`:''}
  <p class="sandbox-demo-note">沙盒模拟（约 0.4 秒本机推理），不写入账本。</p>
 </div>`;
 if(inDialog&&$('sandbox-demo-inline')){
  const box=$('sandbox-demo-inline');
  box.hidden=false;
  let step=0;
  const tick=()=>{box.innerHTML=buildMarkup(step);if(step<steps.length-1){step+=1;sandboxDemoTimer=setTimeout(tick,750)}};
  tick();
  return;
 }
 showSheet('10秒体验无感记账',`<div id="sandbox-demo-sheet-body">${buildMarkup(0)}</div><div class="sheet-actions"><button type="button" class="primary" id="sandbox-demo-done">知道了</button></div>`,'sandbox-demo');
 $('sandbox-demo-done').onclick=()=>{clearTimeout(sandboxDemoTimer);closeSheet()};
 let step=0;
 const tick=()=>{
  const host=$('sandbox-demo-sheet-body');
  if(!host||!$('sheet').open){clearTimeout(sandboxDemoTimer);return}
  host.innerHTML=buildMarkup(step);
  if(step<steps.length-1){step+=1;sandboxDemoTimer=setTimeout(tick,750)}
 };
 tick();
};
