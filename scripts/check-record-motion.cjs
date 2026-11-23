/* Full-screen bill navigation and the remaining recognition sheet. */
'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 try {
  for(const reducedMotion of ['no-preference','reduce'])for(const viewport of [{width:320,height:740},{width:393,height:852},{width:740,height:393}]){
   const page=await browser.newPage({viewport,reducedMotion}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(pathToFileURL(path.resolve(process.env.FLUID_WEB_ROOT||path.join(__dirname,'../app/src/main/assets/web'),'index.html')).href);
   await page.evaluate(()=>{
    document.body.classList.add('native-app');refresh=()=>render();
    records=[{id:1,state:'POSTED',source:'MANUAL',amountCents:1558,occurredAt:Date.now(),direction:'EXPENSE',merchant:'合成账单',category:'餐饮美食'}];
    recognitionTasks=[101,102].map(id=>({id,status:'FAILED',source:'IMAGE',createdAt:Date.now(),message:'识别失败'}));render();go('ledger',null,false);
   });
   const samples=await page.evaluate(()=>new Promise(resolve=>{
    openTask(101);const values=[];
    function sample(){values.push({panel:Number(getComputedStyle($('record-panel').querySelector('.record-panel-content')).opacity),shade:Number(getComputedStyle($('record-shade')).opacity)});if($('record-panel')._morph)requestAnimationFrame(sample);else resolve(values)}requestAnimationFrame(sample);
   }));
   if(reducedMotion==='no-preference'){
    assert(samples.some(s=>s.panel>0.01&&s.panel<0.99),'Recognition sheet must visibly fade in');
    assert(samples.some(s=>s.shade>0.01&&s.shade<0.99),'Recognition backdrop must fade in with the card');
   }
   assert.equal(await page.evaluate(()=>draft.recognitionTaskId),101);
   const exit=await page.evaluate(()=>new Promise(resolve=>{
    cancelEditor();const values=[];
    function sample(){values.push({panel:Number(getComputedStyle($('record-panel').querySelector('.record-panel-content')).opacity),shade:Number(getComputedStyle($('record-shade')).opacity)});if(!$('record-panel').hidden)requestAnimationFrame(sample);else resolve(values)}requestAnimationFrame(sample);
   }));
   if(reducedMotion==='no-preference')assert(exit.some(s=>s.panel>0.01&&s.panel<0.99&&s.shade>0.01&&s.shade<0.99),'Both card and backdrop must fade out');
   assert(await page.evaluate(()=>$('record-panel').hidden&&$('record-shade').hidden&&document.querySelector('.workspace').contains($('import'))));
   if(reducedMotion==='no-preference'){
    const reversal=await page.evaluate(()=>new Promise(resolve=>{
     openTask(101);
     function reverse(){const before=Number(getComputedStyle($('record-panel').querySelector('.record-panel-content')).opacity);if(before<0.1||before>0.8){requestAnimationFrame(reverse);return}cancelEditor();resolve({before,after:Number(getComputedStyle($('record-panel').querySelector('.record-panel-content')).opacity)})}requestAnimationFrame(reverse);
    }));
    assert(Math.abs(reversal.before-reversal.after)<0.04,`Reversing entrance must not flash fully opaque: ${JSON.stringify(reversal)}`);
   }
   await page.evaluate(()=>{openTask(101);cancelEditor();openTask(102)});
   await page.waitForFunction(()=>!document.querySelector('#record-panel')._morph);
   assert(await page.evaluate(()=>recordPanelOpen&&!recordPanelClosing&&$('record-panel').open&&!$('record-panel').hidden&&$('record-panel').contains($('import'))));
   assert.equal(await page.evaluate(()=>draft.recognitionTaskId),102);
   await page.evaluate(()=>window.LedgerUI.back());await page.waitForFunction(()=>document.querySelector('#record-panel').hidden);
   assert(await page.evaluate(()=>{const nav=$('primary-navigation');return $('record-panel').hidden&&!document.querySelector('.workspace').hasAttribute('aria-hidden')&&Math.abs(nav.getBoundingClientRect().bottom+parseFloat(getComputedStyle(nav).bottom)-innerHeight)<2}));
   await page.locator('[data-record="1"]').click();
   const bill=page.locator('#record-panel');
   assert(await bill.evaluate(panel=>{
    const r=panel.getBoundingClientRect();
    return panel.classList.contains('record-viewing')&&!panel.hasAttribute('aria-modal')&&!panel._morph&&
      $('record-shade').hidden&&document.querySelector('.workspace').inert&&
      r.left===0&&r.top===0&&Math.abs(r.right-innerWidth)<1&&Math.abs(r.bottom-innerHeight)<1;
   }));
   assert.equal(await page.locator('.record-page-total').textContent(),'−¥15.58');
   assert.equal(await page.locator('#delete-record').isVisible(),false);
   await page.locator('#record-page-edit').click();
   assert.equal(await page.locator('#record-page-save').evaluate(button=>button.form.id),'import-form');
   assert.equal(await page.locator('#merchant').inputValue(),'合成账单');
   await page.locator('#record-page-back').click();
   assert(await page.locator('#record-page-summary').isVisible());
   await page.evaluate(()=>window.LedgerUI.back());
   assert.equal(await bill.isVisible(),false);
   assert.deepEqual(errors,[]);
   console.log(`PASS ${viewport.width}x${viewport.height} ${reducedMotion}: recognition sheet motion, full-screen bill, edit and back`);
   await page.close();
  }
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
