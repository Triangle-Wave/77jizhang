'use strict';
// Synthetic browser data: capture backend selector, privilege states, permission overlay, touch targets and narrow layouts.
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
    const privilege=(over={})=>({state:'READY',installed:true,running:true,supported:true,permitted:true,uid:2000,version:13,message:'已授权',...over});
    window.__calls={setBackend:[],openManager:0,privilegeAuth:0,setup:[]};
    window.__captureHealth={enabled:true,ready:true,permitted:true,connected:true,runtimeRunning:true,backend:'accessibility',backendPreference:'auto',privilege:privilege()};
    window.LedgerNative={
     appearanceTheme:()=>theme,
     cloudState:()=>JSON.stringify({loggedIn:false}),
     remember(){},setHomeChrome(){},
     snapshotView:()=>JSON.stringify({ok:true,records:[],accounts:[],channels:{ocr:{enabled:true,permitted:true}},automatic:{enabled:false,applications:[]},captureHealth:window.__captureHealth}),
     supportDiagnostics:()=>JSON.stringify({accessibilityEnabled:false,batteryOptimizationIgnored:true,taskLockConfirmed:true,autostartConfirmed:true}),
     setCaptureBackend:backend=>{window.__calls.setBackend.push(backend);return JSON.stringify({ok:true,backend:String(backend).toLowerCase()})},
     requestPrivilegeAuth:()=>{window.__calls.privilegeAuth++},
     openShizukuManager:()=>{window.__calls.openManager++},
     privilegeDiagnostics:()=>JSON.stringify({ok:true,privilege:window.__captureHealth.privilege,backendPreference:window.__captureHealth.backendPreference,backend:window.__captureHealth.backend}),
     setupAction:action=>{window.__calls.setup.push(action)},
    };
   },theme);
   await page.goto(pathToFileURL(path.join(WEB_ROOT,'index.html')).href);
   await page.evaluate(()=>document.fonts.ready);
   const fits=async label=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,`${label} must not overflow horizontally`);
   // Mutates the page's captureHealth snapshot, then lets the recognition page re-sync from it.
   const setHealth=over=>page.evaluate(over=>{
    const previous=captureHealth.privilege||{};
    captureHealth=Object.assign({},captureHealth,over);
    if(over.privilege)captureHealth.privilege=Object.assign({},previous,over.privilege);
    window.__captureHealth=captureHealth;
    window.ThemeTwoSmartCapsule.syncSettings();
   },over);
   const checked=()=>page.evaluate(()=>[...document.querySelectorAll('#recognition-settings [data-capture-backend]')].filter(b=>b.getAttribute('aria-checked')==='true').map(b=>b.getAttribute('data-capture-backend')));
   const tile=value=>page.locator(`#recognition-settings [data-capture-backend="${value}"]`);
   const stateText=()=>page.locator('#recognition-settings [data-capture-backend="PRIVILEGE"] .sc-backend-state').textContent();
   const actionSlot=page.locator('#sc-backend-action');

   await page.evaluate(()=>window.openRecognitionSettings());
   await page.waitForFunction(()=>!document.querySelector('#recognition-settings')?.inert&&document.querySelectorAll('#recognition-settings [data-capture-backend]').length===3);
   await fits('Recognition settings');

   // The checked tile reads the snapshot preference while no local override exists.
   for(const [preference,expected] of [['auto','AUTO'],['privilege','PRIVILEGE'],['accessibility','ACCESSIBILITY']]){
    await setHealth({backendPreference:preference});
    assert.deepEqual(await checked(),[expected],`${preference} preference must check ${expected}`);
   }

   await setHealth({backend:'none',backendPreference:'auto'});
   assert.equal(await tile('AUTO').locator('.sc-backend-state').textContent(),'当前不可用','backend=none must read as unavailable');
   await setHealth({backend:'accessibility',backendPreference:'privilege',privilege:{state:'NOT_INSTALLED'}});

   assert.equal(await stateText(),'未安装 Shizuku');
   assert.equal(await actionSlot.isVisible(),true);
   assert.equal(await actionSlot.textContent(),'安装 Shizuku');
   const actionBox=await actionSlot.boundingBox();
   assert(actionBox&&actionBox.height>=44,`Backend action touch target must be at least 44px (got ${actionBox?.height})`);
   await actionSlot.click();
   await setHealth({privilege:{state:'NOT_RUNNING'}});
   assert.equal(await stateText(),'Shizuku 未运行');
   assert.equal(await actionSlot.textContent(),'打开 Shizuku 启动');
   await actionSlot.click();
   await setHealth({privilege:{state:'NO_PERMISSION'}});
   assert.equal(await stateText(),'未授权');
   assert.equal(await actionSlot.textContent(),'授权 77记账');
   await actionSlot.click();
   await setHealth({privilege:{state:'READY'}});
   assert.equal(await stateText(),'已就绪');
   assert.equal(await actionSlot.isVisible(),false,'READY must hide the backend action');
   assert.equal(await page.evaluate(()=>window.__calls.openManager),2,'NOT_INSTALLED and NOT_RUNNING must open the Shizuku manager');
   assert.equal(await page.evaluate(()=>window.__calls.privilegeAuth),1,'NO_PERMISSION must request privilege auth');

   for(const backendTile of await page.locator('#recognition-settings .sc-backend-tile').all()){
    const box=await backendTile.boundingBox();
    assert(box&&box.height>=44,`Backend tile touch target must be at least 44px (got ${box?.height})`);
   }

   await tile('PRIVILEGE').click();
   assert.deepEqual(await page.evaluate(()=>window.__calls.setBackend),['PRIVILEGE'],'Tapping the privilege tile must persist PRIVILEGE once');
   assert.deepEqual(await checked(),['PRIVILEGE']);
   await tile('AUTO').click();
   assert.deepEqual(await page.evaluate(()=>window.__calls.setBackend),['PRIVILEGE','AUTO'],'Tapping the auto tile must persist AUTO');
   assert.deepEqual(await checked(),['AUTO']);
   await fits('Recognition settings after backend switch');

   await page.evaluate(()=>window.LedgerUI.event('permissionSetup',{kind:'shake',stage:'privilege',privilege:{state:'NO_PERMISSION',message:'需要在 Shizuku 中授权'}}));
   await page.locator('#detailDialog[open]').waitFor();
   assert.equal(await page.locator('#setup-title').textContent(),'启用特权识别');
   assert.equal(await page.locator('#setup-primary').getAttribute('data-setup-action'),'privilege:request');
   await page.locator('#setup-primary').click();
   assert.deepEqual(await page.evaluate(()=>window.__calls.setup),['privilege:request'],'The overlay primary action must request privilege auth');

   await page.waitForFunction(()=>[...document.images].every(img=>img.complete));
   assert.deepEqual(errors,[]);
   console.log(`PASS ${theme} ${width}: backend selection, privilege states, overlay action, 44px targets and no overflow`);
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
