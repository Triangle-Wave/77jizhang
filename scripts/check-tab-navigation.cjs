/* Browser-only layout check. Real monthly totals are exercised by the Android UI test. */
'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 try {
  for(const reducedMotion of ['no-preference','reduce'])for(const width of [320,393,740]){
   const page=await browser.newPage({viewport:{width,height:852},reducedMotion});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.addInitScript(()=>{try{localStorage.setItem('ledger.firstUse.completed','1')}catch(_){}});
   await page.goto(pathToFileURL(path.resolve(__dirname,'../app/src/main/assets/web/index.html')).href);
   await page.evaluate(()=>{
    document.body.classList.add('native-app');
    // Supply scroll distance, not ledger data: file:// has no Android account or database.
    document.querySelector('#ledger .ledger-folder').style.minHeight='calc(100vh + 1000px)';
    go('ledger',null,false);
   });
   await page.waitForFunction(()=>document.querySelectorAll('.tab-plane.tab-live').length===1);
   const dock=page.getByRole('navigation',{name:'主导航'});
   const dockBottom=await dock.evaluate(nav=>nav.getBoundingClientRect().bottom);
   assert(await dock.evaluate(nav=>[...nav.querySelectorAll('button')].every(button=>{
    const r=button.getBoundingClientRect(),y=r.top+r.height/2;
    return [r.left+2,r.right-2].every(x=>button.contains(document.elementFromPoint(x,y)));
   })),'Every visible menu hit box, including its trailing edge, belongs to that button');
   const turn=await page.evaluate(reduced=>{
    const nav=document.querySelector('#primary-navigation'),button=id=>nav.querySelector('[data-tab='+id+']');
    const effects=()=>[...document.querySelectorAll('.tab-live')].flatMap(p=>p.getAnimations({subtree:true}));
    const slice=id=>{const s=document.getElementById(id),m=s.parentElement.getBoundingClientRect(),p=s.parentElement.parentElement.getBoundingClientRect();return [Math.max(0,m.left,p.left),Math.min(innerWidth,m.right,p.right),Number(getComputedStyle(s).opacity)]};
    const paperLeft=id=>document.getElementById(id).getBoundingClientRect().left;
    const sourceLeft=paperLeft('ledger'),targetLeft=paperLeft('home');
    const offsets=()=>[paperLeft('ledger')-sourceLeft,paperLeft('home')-targetLeft];
    button('home').click();
    if(reduced==='reduce')return {instant:effects().length===0&&document.querySelectorAll('.tab-live').length===1};
    for(const a of effects()){a.pause();a.currentTime=Number(a.effect.getTiming().duration)*.4}
    const mid=slice('home'),paper=offsets();
    button('plans').click();
    return {mid,paper,after:slice('home'),afterPaper:offsets(),width:innerWidth,interactive:[...document.querySelectorAll('.tab-window>.screen:not([inert])')].map(s=>s.id)};
   },reducedMotion);
   if(reducedMotion==='reduce')assert(turn.instant);
   else{
    assert(turn.mid[1]>1&&turn.mid[1]<turn.width-1&&turn.mid[2]===1,'Incoming page must be an opaque partial slice');
    assert(Math.abs(turn.paper[0]-.2*turn.mid[1])<1,'Outgoing content must give way with the incoming sheet');
    assert(Math.abs(turn.paper[1]-(turn.mid[1]-turn.width))<1,'Incoming content must travel with its edge, not behind a wipe');
    assert(Math.abs(turn.after[1]-turn.mid[1])<1,'A third tap must preserve the presented edge');
    assert(turn.paper.every((x,i)=>Math.abs(turn.afterPaper[i]-x)<1),'A third tap must preserve both presented paper positions');
    assert.deepEqual(turn.interactive,['plans']);
   }
   await page.evaluate(()=>go('ledger',null,false));
   await page.evaluate(()=>{const sc=document.querySelector('#ledger .ledger-scroll')||document.querySelector('#ledger');sc.scrollTop=900});
   await dock.getByRole('button',{name:'首页',exact:true}).click();
   await dock.getByRole('button',{name:'账单',exact:true}).click();
   // Observe several actual animation frames, not only the final settled layout.
   const samples=await dock.evaluate(nav=>new Promise(resolve=>{const values=[];const sc=document.querySelector('#ledger .ledger-scroll')||document.querySelector('#ledger');function sample(){values.push({scroll:sc.scrollTop,bottom:nav.getBoundingClientRect().bottom});if(values.length<8)requestAnimationFrame(sample);else resolve(values)}requestAnimationFrame(sample)}));
   samples.forEach(s=>{assert(s.scroll>100);assert(Math.abs(s.bottom-dockBottom)<1,JSON.stringify({width,reducedMotion,...s}))});
   assert.equal(await dock.locator('[aria-current="page"]').getAttribute('data-tab'),'ledger');
   await dock.getByRole('button',{name:'我的',exact:true}).click();
   await page.locator('#profile-theme').click();
   await page.locator('#themes.mobile-active .theme-card[data-theme="theme-2"]').waitFor({state:'visible'});
   await page.locator('#themes.mobile-active .theme-card[data-theme="theme-3"]').waitFor({state:'visible'});
   assert.equal(await page.locator('#themes.mobile-active .theme-card[data-theme="classic"]').count(),0,'Hidden classic fallback must not appear in theme studio');
   await page.locator('#themes-back').click();
   const footer=await page.locator('#settings').evaluate(settings=>{
    settings.scrollTop=settings.scrollHeight;
    const end=document.getElementById('profile-about').getBoundingClientRect().bottom;
    const nav=document.getElementById('primary-navigation').getBoundingClientRect().top;
    return {end,nav};
   });
   assert(footer.end<=footer.nav,JSON.stringify({width,reducedMotion,...footer}));
   await page.locator('#profile-assets-entry').click();
   await page.getByRole('button',{name:'添加账户',exact:true}).click();
   await page.locator('#account-add-form').waitFor({state:'visible'});
   assert.equal(await page.locator('#account-add-name').count(),1);
   assert.deepEqual(errors,[]);
   console.log(`PASS width=${width} motion=${reducedMotion}: fixed dock; theme studio and settings footer; asset editor`);
   await page.close();
  }
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
