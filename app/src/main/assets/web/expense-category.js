'use strict';

let expenseCategoryState=null;
let cancelExpenseCategoryScroll=null;

function openExpenseCategory(name,trigger=null,saved=null){
 expenseCategoryState={
  name,trigger,group:['coffee','meal'].includes(saved?.group)&&name==='餐饮'?saved.group:'all',
  ascending:saved?.ascending===true,period:'',revision:'',rows:[],summary:null,next:null,saved
 };
 go('expense-category');
 $('expense-category-title').focus({preventScroll:true});
}

function closeExpenseCategory(){
 const trigger=expenseCategoryState.trigger;
 cancelExpenseCategoryScroll?.();
 go('home');
 (trigger?.isConnected?trigger:$('budget-month')).focus({preventScroll:true});
}

function expenseCategoryLocation(){
 const {name,group,ascending,rows}=expenseCategoryState;
 return {name,group,ascending,count:rows.length,top:$('expense-category').scrollTop};
}

function restoreExpenseCategoryAfterResize(top){
 cancelExpenseCategoryScroll?.();
 if(!top)return;
 const view=expenseCategoryState,screen=$('expense-category'),period=month;
 const {group,ascending}=view;
 const interrupts=['pointerdown','keydown','wheel','click'];
 const stop=()=>{
  window.removeEventListener('resize',restore);
  for(const event of interrupts)screen.removeEventListener(event,stop,true);
  cancelExpenseCategoryScroll=null;
 };
 // Leaving the native record overlay restores the status inset asynchronously.
 const restore=()=>{
  if(page!=='expense-category'||recordPanelOpen||view!==expenseCategoryState||month!==period||
     view.group!==group||view.ascending!==ascending){stop();return}
  screen.scrollTop=top;
  if(screen.scrollTop+1>=top){stop();remember()}
 };
 cancelExpenseCategoryScroll=stop;
 window.addEventListener('resize',restore);
 for(const event of interrupts)screen.addEventListener(event,stop,true);
}

function requestExpenseCategory(view,cursor,revision){
 if(!native)throw Error('明细读取失败，请重试');
 const result=JSON.parse(native.expenseCategoryPage(month,view.name,view.group,view.ascending,cursor?.occurredAt??0,cursor?.id??0,revision));
 if(!result.ok)throw Error(result.error);
 if(result.reset)throw Error('账本已更新，请重试');
 return result;
}

function showExpenseCategoryError(error,retry,keepRows){
 if(!keepRows){
  $('expense-category-summary').hidden=true;$('expense-category-tools').hidden=true;
  setPlanRows($('expense-category-entries'),'');
 }
 $('expense-category-more').hidden=true;
 const box=$('expense-category-error');
 box.querySelector('p').textContent=error.message;
 box.querySelector('button').onclick=retry;
 box.hidden=false;
}

function refreshExpenseCategory(force=false,keepPosition=true){
 const view=expenseCategoryState,screen=$('expense-category');
 const title=view.name+'明细',[year,number]=month.split('-');
 $('expense-category-title').textContent=title;
 if(!recordPanelOpen)document.title=title+' · 77记账';
 const monthLabel=year+'年'+Number(number)+'月',monthButton=$('expense-category-month');
 monthButton.querySelector('span').textContent=monthLabel;
 monthButton.setAttribute('aria-label','选择月份，当前'+monthLabel);
 const preserve=keepPosition&&view.period===month;
 const restoreTop=view.saved?.top??(preserve?screen.scrollTop:0);
 const minimum=view.saved?.count??(preserve?view.rows.length:0);
 const focus=screen.contains(document.activeElement)?document.activeElement.dataset.record:null;
 try{
  const first=requestExpenseCategory(view,null,!force&&preserve?view.revision:'');
  if(first.unchanged)return;
  view.group=first.group;
  const rows=first.records;
  let next=first.nextCursor;
  while(next&&rows.length<minimum){
   const part=requestExpenseCategory(view,next,first.revision);
   rows.push(...part.records);next=part.nextCursor;
  }
  Object.assign(view,{period:month,revision:first.revision,summary:first.summary,rows,next,saved:null});
  $('expense-category-error').hidden=true;
  renderExpenseCategorySummary(view);
  renderExpenseCategoryList(view);
  screen.scrollTop=restoreTop;
  if(focus)screen.querySelector(`[data-record="${focus}"]`)?.focus({preventScroll:true});
 }catch(error){
  view.revision='';
  showExpenseCategoryError(error,()=>refreshExpenseCategory(true,keepPosition),false);
 }
}

function loadMoreExpenseCategory(){
 const view=expenseCategoryState;
 try{
  const part=requestExpenseCategory(view,view.next,view.revision);
  view.rows.push(...part.records);view.next=part.nextCursor;
  $('expense-category-error').hidden=true;
  renderExpenseCategoryList(view);
 }catch(error){
  showExpenseCategoryError(error,()=>refreshExpenseCategory(true),true);
 }
}

function drawExpenseCategoryChart(summary){
 const base=81,left=2,right=152;
 const steps=summary.steps;
 let path=`M${left} ${base}`,prevY=base,prevX=left;
 const stride=(right-left)/(steps.length+.45);
 for(const [index,cents] of steps.entries()){
  const x=left+(index+1)*stride;
  const y=summary.total?base-73*cents/summary.total:base;
  const radius=Math.min(3.5,(x-prevX)/3,(prevY-y)/2);
  if(radius>0){
   path+=`H${x-radius}Q${x} ${prevY} ${x} ${prevY-radius}V${y+radius}Q${x} ${y} ${x+radius} ${y}`;
  }else path+=`H${x}V${y}`;
  prevX=x;prevY=y;
 }
 path+=`H${right}`;
 const chart=$('expense-category-chart');
 chart.setAttribute('aria-label','按账单顺序累计支出 ¥'+money(summary.total));
 $('expense-category-line').setAttribute('d',steps.length?path:'');
 $('expense-category-fill').setAttribute('d',summary.total?path+`V${base}H${left}Z`:'');
 for(const id of ['expense-category-dot','expense-category-dot-halo']){
  const dot=$(id);dot.setAttribute('cx',right);dot.setAttribute('cy',prevY);
  dot.style.display=steps.length?'':'none';
 }
}

function renderExpenseCategorySummary(view){
 const {summary,name,group,ascending}=view;
 const {total,count,coffeeCount,coffeeTotal}=summary;
 $('expense-category-summary').hidden=false;
 $('expense-category-tools').hidden=false;
 $('expense-category-count').textContent=`已入账支出 · 共 ${count} 笔`;
 const [whole,decimals]=money(total).split('.');
 const amount=$('expense-category-total');
 amount.classList.toggle('is-long',whole.length>6);
 amount.innerHTML=LedgerThemes.component("expense-category-render-expense-category-summary", {whole, decimals});
 $('expense-category-average').querySelector('span').textContent=count?'笔均 ¥'+money(Math.round(total/count)):'笔均 —';
 drawExpenseCategoryChart(summary);
 const mealCount=count-coffeeCount;
 const segments=[];
 if(mealCount)segments.push({amount:total-coffeeTotal,label:name==='餐饮'?'正餐餐饮':name,coffee:false});
 if(coffeeCount)segments.push({amount:coffeeTotal,label:'咖啡饮品',coffee:true});
 $('expense-category-breakdown').hidden=!segments.length;
 $('expense-category-share').innerHTML=segments.map(segment=>
  LedgerThemes.component("expense-category-expense-category-share", {segment, total})).join('');
 $('expense-category-legend').innerHTML=segments.map(segment=>
  LedgerThemes.component("expense-category-expense-category-legend", {segment, escapeText, money})).join('');
 $('expense-category-meal').hidden=name!=='餐饮'||!mealCount;
 $('expense-category-coffee').hidden=!coffeeCount;
 $('expense-category-filters').querySelector(`input[value="${group}"]`).checked=true;
 const sort=$('expense-category-sort');
 sort.dataset.ascending=String(ascending);
 sort.setAttribute('aria-label','按时间，当前'+(ascending?'从旧到新':'从新到旧')+'，点击切换');
}

function expenseCategoryRow(record,name){
 const source=captureName(record),time=localTime(record.occurredAt).slice(11);
 const merchant=escapeText(record.merchant||name);
 const icon=LedgerThemes.component("expense-category-expense-category-row", {name, record, iconForCategory, escapeText});
 return LedgerThemes.component("expense-category-expense-category-row-2", {record, icon, merchant, time, source, escapeText, money});
}

function renderExpenseCategoryList(view){
 const {group,name,rows,summary,next}=view;
 const days=new Map(summary.days.map(day=>[day.day,group==='coffee'?day.coffee:group==='meal'?day.total-day.coffee:day.total]));
 const groups=new Map();
 for(const record of rows){
  const key=localTime(record.occurredAt).slice(0,10);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(record);
 }
 const weekdays=['日','一','二','三','四','五','六'];
 const html=[...groups].map(([key,records])=>{
  const date=new Date(records[0].occurredAt),day=date.getDate();
  return LedgerThemes.component("expense-category-html", {key, date, day, weekdays, money, days, records, expenseCategoryRow, name});
 }).join('');
 setPlanRows($('expense-category-entries'),html||'<p class="empty-state">暂无记录</p>');
 $('expense-category-more').hidden=!next;
}

function initExpenseCategory(){
 $('expense-category-back').onclick=closeExpenseCategory;
 $('expense-category-month').onclick=chooseMonth;
 $('expense-category-sort').onclick=()=>{
  expenseCategoryState.ascending=!expenseCategoryState.ascending;
  refreshExpenseCategory(true,false);remember();
 };
 $('expense-category-filters').onchange=event=>{
  expenseCategoryState.group=event.target.value;
  refreshExpenseCategory(true,false);remember();
 };
 $('expense-category-entries').onclick=event=>{
  const row=event.target.closest('[data-record]');
  if(row)openRecord(Number(row.dataset.record),{trigger:row});
 };
 $('expense-category-more').onclick=()=>{loadMoreExpenseCategory();remember()};
}
