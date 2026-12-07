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
 (trigger?.isConnected?trigger:LedgerThemes.isExtended()?document.querySelector('#home [data-service="stats"]'):$('budget-month')).focus({preventScroll:true});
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

function buildExpenseCategoryScrubNodes(view){
 const summary=view?.summary;
 if(!summary)return [];
 const days=Array.isArray(summary.days)?summary.days:[];
 const steps=Array.isArray(summary.steps)?summary.steps:[];
 const base=81,left=2,right=152;
 const stride=(right-left)/(steps.length+.45);
 const monthNum=Number((view.period||month||'').slice(5))||new Date().getMonth()+1;
 const filtered=[];
 let totalFilteredBills=0;
 for(const d of days){
  const rawTotal=Number(d.total||0);
  const rawCoffee=Number(d.coffee||0);
  const dayCents=view.group==='coffee'?rawCoffee:view.group==='meal'?Math.max(0,rawTotal-rawCoffee):rawTotal;
  if(dayCents<=0)continue;
  const totalCount=Number(d.count??1);
  const coffeeCount=Number(d.coffeeCount??(rawCoffee>0?1:0));
  const dayCount=view.group==='coffee'?Math.max(1,coffeeCount):view.group==='meal'?Math.max(1,totalCount-coffeeCount):Math.max(1,totalCount);
  totalFilteredBills+=dayCount;
  filtered.push({day:Number(d.day),dayCents,count:dayCount});
 }
 let cumCents=0,cumBills=0;
 return filtered.map((entry,idx)=>{
  cumCents+=entry.dayCents;
  cumBills+=entry.count;
  const stepIdx=steps.length
   ? Math.min(steps.length-1,Math.max(0,Math.round((cumBills/Math.max(1,totalFilteredBills))*steps.length)-1))
   : 0;
  const stepX=left+(stepIdx+1)*stride;
  const nextX=stepIdx===steps.length-1?right:left+(stepIdx+2)*stride;
  const x=idx===filtered.length-1?right:Math.min(right,(stepX+nextX)/2);
  const stepVal=steps.length?Number(steps[stepIdx]||0):cumCents;
  const y=summary.total?base-73*stepVal/summary.total:base;
  let deltaText='首日支出';
  if(idx>0){
   const prev=filtered[idx-1].dayCents;
   if(prev>0){
    const pct=Math.round((entry.dayCents-prev)*100/prev);
    deltaText='较前次 '+(pct>0?'+':'')+pct+'%';
   }else{
    deltaText='较前次新增';
   }
  }
  return {
   day:entry.day,
   label:`${monthNum}月${entry.day}日`,
   dayCents:entry.dayCents,
   count:entry.count,
   cumCents,
   x,
   y,
   deltaText,
  };
 });
}

function applyExpenseCategoryReadout(view,idx){
 const chart=$('expense-category-chart');
 const scrubLine=$('expense-category-scrub-line');
 const callout=$('expense-category-callout');
 if(!view||!chart)return;
 const nodes=view._scrubNodes||[];
 if(idx<0||idx>=nodes.length){
  view._scrubIdx=-1;
  chart.classList.remove('is-scrubbing');
  if(scrubLine)scrubLine.style.display='none';
  if(callout){
   callout.hidden=true;
   callout.textContent='';
  }
  const def=view._defaultReadout;
  if(def){
   $('expense-category-count').textContent=`已入账支出 · 共 ${def.count} 笔`;
   const [whole,decimals]=money(def.total).split('.');
   const amount=$('expense-category-total');
   amount.classList.toggle('is-long',whole.length>6);
   amount.innerHTML=LedgerThemes.component("expense-category-render-expense-category-summary",{whole,decimals});
   $('expense-category-average').querySelector('span').textContent=def.count?'笔均 ¥'+money(Math.round(def.total/def.count)):'笔均 —';
   for(const id of ['expense-category-dot','expense-category-dot-halo']){
    const dot=$(id);
    if(dot){
     dot.setAttribute('cx',def.endX);
     dot.setAttribute('cy',def.endY);
     dot.style.display=def.hasSteps?'':'none';
    }
   }
  }
  return;
 }
 const node=nodes[idx];
 view._scrubIdx=idx;
 chart.classList.add('is-scrubbing');
 if(scrubLine){
  scrubLine.setAttribute('x1',node.x.toFixed(1));
  scrubLine.setAttribute('x2',node.x.toFixed(1));
  scrubLine.style.display='';
 }
 for(const id of ['expense-category-dot','expense-category-dot-halo']){
  const dot=$(id);
  if(dot){
   dot.setAttribute('cx',node.x.toFixed(1));
   dot.setAttribute('cy',node.y.toFixed(1));
   dot.style.display='';
  }
 }
 if(callout){
  callout.textContent=`${node.label} · ¥${money(node.dayCents)}`;
  callout.hidden=false;
  const stage=chart.parentElement;
  if(stage){
   const stageRect=stage.getBoundingClientRect();
   const chartRect=chart.getBoundingClientRect();
   const calloutWidth=callout.getBoundingClientRect().width;
   if(stageRect.width>0&&chartRect.width>0){
    const centerPx=(chartRect.left-stageRect.left)+(node.x/160)*chartRect.width;
    const clamped=Math.max(0,Math.min(stageRect.width-calloutWidth,centerPx-calloutWidth/2));
    callout.style.setProperty('--cat-callout-x',clamped.toFixed(1)+'px');
   }
  }
 }
 $('expense-category-count').textContent=`${node.label} · 当日 ${node.count} 笔`;
 const [whole,decimals]=money(node.dayCents).split('.');
 const amount=$('expense-category-total');
 amount.classList.toggle('is-long',whole.length>6);
 amount.innerHTML=LedgerThemes.component("expense-category-render-expense-category-summary",{whole,decimals});
 $('expense-category-average').querySelector('span').textContent=`${node.deltaText} · 累计 ¥${money(node.cumCents)}`;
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
 const scrubLine=$('expense-category-scrub-line');
 if(scrubLine)scrubLine.style.display='none';
 const callout=$('expense-category-callout');
 if(callout){callout.hidden=true;callout.textContent='';}
 chart.classList.remove('is-scrubbing');
 return prevY;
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
 const endY=drawExpenseCategoryChart(summary);
 view._defaultReadout={count,total,endX:152,endY,hasSteps:Boolean(summary.steps?.length)};
 view._scrubNodes=buildExpenseCategoryScrubNodes(view);
 view._scrubIdx=-1;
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
 const chart=$('expense-category-chart');
 if(chart&&window.LedgerChartScrub&&LedgerThemes.isExtended()){
  window.LedgerChartScrub.attach(chart,{
   getCount:()=>expenseCategoryState?._scrubNodes?.length||0,
   getActiveIndex:()=>typeof expenseCategoryState?._scrubIdx==='number'?expenseCategoryState._scrubIdx:-1,
   resolveIndex:(clientX,_clientY,container)=>{
    const nodes=expenseCategoryState?._scrubNodes||[];
    if(!nodes.length)return -1;
    const rect=container.getBoundingClientRect();
    if(!rect.width)return -1;
    const svgX=((clientX-rect.left)/rect.width)*160;
    let bestIdx=0,bestDist=Infinity;
    for(let i=0;i<nodes.length;i++){
     const d=Math.abs(nodes[i].x-svgX);
     if(d<bestDist){bestDist=d;bestIdx=i;}
    }
    return bestIdx;
   },
   onScrub:idx=>{if(expenseCategoryState)applyExpenseCategoryReadout(expenseCategoryState,idx);},
   onCommit:idx=>{if(expenseCategoryState)applyExpenseCategoryReadout(expenseCategoryState,idx);},
   onReset:()=>{if(expenseCategoryState)applyExpenseCategoryReadout(expenseCategoryState,-1);},
  });
  $('expense-category-summary')?.addEventListener('click',event=>{
   if(!expenseCategoryState||expenseCategoryState._scrubIdx<0)return;
   if(event.target.closest('#expense-category-chart,button,input,label'))return;
   window.LedgerHaptics?.step?.();
   applyExpenseCategoryReadout(expenseCategoryState,-1);
  });
 }
}
