'use strict';
// Synthetic browser data: installment list, paid-period stepper, settle confirmation, overdue tag, touch targets and narrow layouts.
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const WEB_ROOT=process.env.LEDGER_WEB_ROOT||path.resolve(__dirname,'../app/src/main/assets/web');

(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 try{
  for(const theme of ['theme-2','theme-3'])for(const width of [320,393]){
   const page=await browser.newPage({viewport:{width,height:852},reducedMotion:'reduce'});
   const errors=[];
   page.on('pageerror',e=>errors.push(`pageerror: ${e.message}`));
   page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('Unsafe attempt to load URL'))errors.push(`console: ${m.text()}`)});
   await page.route('https://**',r=>r.abort());
   await page.addInitScript(theme=>{
    try{localStorage.setItem('ledger.firstUse.completed','1')}catch(_){}
    const at=Date.now();
    // Fields mirror LedgerWebBridge.installmentJson; rec-b omits overdueState to cover the defensive no-badge branch.
    const plan=over=>({totalCents:300000,periods:3,feePerPeriodCents:0,startMonth:'2026-10',budgetAmortized:true,basePrincipalCents:300000,firstRemainderCents:0,firstPaymentCents:100000,laterPaymentCents:100000,currentPeriod:2,completedPeriods:1,paidPeriods:1,interestMode:'NONE',annualRateBps:0,settled:false,settlementFeeCents:0,settledAt:null,overdueDays:0,nextDueDate:null,missedPeriods:0,remainingPrincipalCents:200000,accountUid:'acc-hb',accountName:'花呗',...over});
    const rows=[
     {id:1,uid:'rec-a',merchant:'花呗数码',category:'餐饮',bookName:'日常账本',occurredAt:at,excludeFromBudget:false,accountUid:'acc-hb',accountName:'花呗',installment:plan({overdueState:'OVERDUE',overdueDays:10,missedPeriods:1})},
     {id:2,uid:'rec-b',merchant:'无逾期购物',category:'购物',bookName:'日常账本',occurredAt:at,excludeFromBudget:false,accountUid:'acc-card',accountName:'招商信用卡',installment:plan({periods:6,paidPeriods:2,completedPeriods:2,currentPeriod:3,totalCents:600000,remainingPrincipalCents:400000,accountUid:'acc-card',accountName:'招商信用卡'})},
    ];
    window.installmentCalls={progress:0,settle:0,progressPaid:[],settleUids:[]};
    const accounts=[{uid:'acc-hb',kind:'dbt_huabei',name:'花呗'},{uid:'acc-card',kind:'credit',name:'招商信用卡'}];
    window.LedgerNative={
     appearanceTheme:()=>theme,
     cloudState:()=>JSON.stringify({loggedIn:false}),
     remember(){},setHomeChrome(){},
     snapshotView:()=>JSON.stringify({ok:true,records:[],channels:{ocr:{enabled:false}},accounts,automatic:{applications:[]}}),
     installmentOverview:()=>JSON.stringify({ok:true,month:'2026-12',items:rows}),
     recordDetails:id=>{const r=rows.find(x=>x.id===Number(id));return JSON.stringify(r?{ok:true,record:r,rawText:'',history:[]}:{ok:false,error:'未找到账单'})},
     updateInstallmentProgress:json=>{
      const d=JSON.parse(json),r=rows.find(x=>x.uid===d.recordUid),done=d.paidPeriods>=r.installment.periods;
      window.installmentCalls.progress++;window.installmentCalls.progressPaid.push(d.paidPeriods);
      Object.assign(r.installment,{paidPeriods:d.paidPeriods,completedPeriods:d.paidPeriods,currentPeriod:done?null:d.paidPeriods+1});
      return JSON.stringify({ok:true,installment:r.installment});
     },
     settleInstallmentPlan:json=>{
      const d=JSON.parse(json),r=rows.find(x=>x.uid===d.recordUid);
      window.installmentCalls.settle++;window.installmentCalls.settleUids.push(d.recordUid);
      Object.assign(r.installment,{settled:true,overdueState:'SETTLED',paidPeriods:r.installment.periods,completedPeriods:r.installment.periods,currentPeriod:null,remainingPrincipalCents:0});
      return JSON.stringify({ok:true,installment:r.installment});
     },
    };
   },theme);
   await page.goto(pathToFileURL(path.join(WEB_ROOT,'index.html')).href);
   await page.evaluate(()=>document.fonts.ready);
   const fits=async label=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,`${label} must not overflow horizontally`);

   await page.evaluate(()=>window.ThemeTwoInstallments.open());
   await page.waitForFunction(()=>document.querySelectorAll('#installments .ia-plan-row').length===2);
   await fits('Installment list');
   const rowA=page.locator('#installments .ia-plan-row[data-uid="rec-a"]'),rowB=page.locator('#installments .ia-plan-row[data-uid="rec-b"]');
   assert.equal(await rowA.locator('.ia-tag',{hasText:'花呗'}).textContent(),'花呗','The platform badge must follow the linked account kind');
   assert.equal(await rowA.locator('.ia-track i.ia-filled').count(),1,'Paid periods must fill the progress track');
   assert.equal(await rowA.locator('.ia-tag.is-danger').textContent(),'逾期 1 期');
   assert.equal(await rowB.locator('.ia-tag',{hasText:'信用卡'}).textContent(),'信用卡');
   assert.equal(await rowB.locator('.ia-track i.ia-filled').count(),2);
   assert.equal(await rowB.locator('.ia-tag.is-danger, .ia-tag.is-butter').count(),0,'A plan without overdueState must not show an overdue badge');

   await rowA.click();
   await page.waitForFunction(()=>document.querySelector('#ia-paid-value')?.textContent==='1');
   await page.locator('#installments [data-ia="settle"]').click();
   await page.locator('#ia-settle-confirm').waitFor({state:'visible'});
   assert.equal(await page.locator('#sheet-title').textContent(),'提前结清');
   assert.match(await page.locator('#sheet-content').textContent(),/还剩 2 期/);
   await page.locator('#ia-settle-confirm').click();
   await page.waitForFunction(()=>document.querySelectorAll('#installments [data-ia="settle"]').length===0);
   assert.equal(await page.evaluate(()=>window.installmentCalls.settle),1,'Confirming must call settleInstallmentPlan exactly once');
   assert.deepEqual(await page.evaluate(()=>window.installmentCalls.settleUids),['rec-a']);
   assert.equal(await page.locator('#installments .ia-detail-card .ia-tag.is-mint').textContent(),'已结清');
   await fits('Settled detail');
   await page.evaluate(()=>window.ThemeTwoInstallments.back());
   await page.waitForFunction(()=>document.querySelectorAll('#installments .ia-plan-row').length===1);

   await page.locator('#installments .ia-plan-row[data-uid="rec-b"]').click();
   await page.waitForFunction(()=>document.querySelector('#ia-paid-value')?.textContent==='2');
   const plus=page.locator('#installments [data-ia="paid-plus"]'),minus=page.locator('#installments [data-ia="paid-minus"]'),settle=page.locator('#installments [data-ia="settle"]');
   for(const [name,control] of [['paid-plus',plus],['paid-minus',minus],['settle',settle]]){
    const box=await control.boundingBox();
    assert(box&&box.height>=44,`${name} touch target must be at least 44px high (got ${box?.height})`);
   }
   assert.equal(await minus.isEnabled(),true);
   assert.equal(await plus.isEnabled(),true);
   await plus.click();
   await page.waitForFunction(()=>document.querySelector('#ia-paid-value')?.textContent==='3');
   assert.equal(await page.evaluate(()=>window.installmentCalls.progress),1,'＋ must call updateInstallmentProgress once');
   assert.equal(await page.evaluate(()=>window.installmentCalls.progressPaid[0]),3,'＋ must send the next paid period');
   await minus.click();
   await page.waitForFunction(()=>document.querySelector('#ia-paid-value')?.textContent==='2');
   assert.equal(await page.evaluate(()=>window.installmentCalls.progress),2,'− must call updateInstallmentProgress once');
   assert.equal(await page.evaluate(()=>window.installmentCalls.progressPaid[1]),2,'− must send the previous paid period');
   await minus.click();
   await page.waitForFunction(()=>document.querySelector('#ia-paid-value')?.textContent==='1');
   await minus.click();
   await page.waitForFunction(()=>document.querySelector('#ia-paid-value')?.textContent==='0');
   assert.equal(await minus.isDisabled(),true,'− must be disabled at zero paid periods');
   for(let n=1;n<=6;n++){
    await plus.click();
    await page.waitForFunction(target=>document.querySelector('#ia-paid-value')?.textContent===String(target),n);
   }
   assert.equal(await plus.isDisabled(),true,'＋ must be disabled at the last period');
   assert.equal(await page.evaluate(()=>window.installmentCalls.progress),10);
   await fits('Stepper detail');

   await page.waitForFunction(()=>[...document.images].every(img=>img.complete));
   assert.deepEqual(errors,[]);
   console.log(`PASS ${theme} ${width}: platform badge, progress track, overdue tag, settle confirmation, stepper bounds and 44px targets`);
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
