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
   await page.goto(pathToFileURL(path.resolve(__dirname,'../app/src/main/assets/web/index.html')).href);
   await page.evaluate(()=>{
    document.body.classList.add('native-app');
    // Supply scroll distance, not ledger data: file:// has no Android account or database.
    document.getElementById('stats-paper').style.minHeight='calc(100vh + 1000px)';
    go('stats');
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
    const sourceLeft=paperLeft('stats'),targetLeft=paperLeft('home');
    const offsets=()=>[paperLeft('stats')-sourceLeft,paperLeft('home')-targetLeft];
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
   await page.evaluate(()=>go('stats',null,false));
   await page.evaluate(()=>document.querySelector('#stats').scrollTop=900);
   await dock.getByRole('button',{name:'首页',exact:true}).click();
   await dock.getByRole('button',{name:'账单',exact:true}).click();
   await page.locator('#ledger-stats').click();
   // Observe several actual animation frames, not only the final settled layout.
   const samples=await dock.evaluate(nav=>new Promise(resolve=>{const values=[];function sample(){values.push({scroll:document.querySelector('#stats').scrollTop,bottom:nav.getBoundingClientRect().bottom});if(values.length<8)requestAnimationFrame(sample);else resolve(values)}requestAnimationFrame(sample)}));
   samples.forEach(s=>{assert(s.scroll>100);assert(Math.abs(s.bottom-dockBottom)<1,JSON.stringify({width,reducedMotion,...s}))});
   const tabs=page.locator('#stats-leaf-tabs');
   assert.deepEqual((await tabs.locator('button').allInnerTexts()).map(label=>label.trim()),['支出','收入','全部']);
   for(const type of ['income','all','expense']){
    await tabs.locator('[data-filter="'+type+'"]').click();
    await page.waitForFunction(selected=>document.querySelector('#stats-leaf-tabs [aria-pressed="true"]')?.dataset.filter===selected,type);
    assert.equal(await page.locator('#stats-total').innerText(),'—');
    assert(await page.locator('#ranking [role="alert"]').isVisible(),'A missing bridge must not look like an empty month');
   }
   assert.equal(await dock.locator('[aria-current="page"]').getAttribute('data-tab'),'ledger');
   await dock.getByRole('button',{name:'我的',exact:true}).click();
   await page.locator('#profile-theme').click();
   await page.locator('#themes.mobile-active .theme-card[data-theme="classic"]').click();
   const preview=page.locator('#theme-preview.mobile-active');
   await preview.getByRole('button',{name:'账单',exact:true}).click();
   await preview.getByRole('button',{name:'月份选择'}).click();
   assert.equal(await preview.getByRole('button',{name:'月份选择'}).getAttribute('aria-pressed'),'true');
   assert.equal(await preview.locator('#apply-theme').isVisible(),false);
   await page.waitForFunction(()=>document.getElementById('theme-preview-image').naturalWidth>0);
   await preview.locator('#theme-preview-back').click();
   await page.locator('#themes.mobile-active .theme-card[data-theme="theme-2"]').click();
   await page.waitForFunction(()=>document.getElementById('theme-preview-image').naturalWidth>0);
   await preview.locator('#theme-preview-back').click();
   await page.locator('#themes-back').click();
   const footer=await page.locator('#settings').evaluate(settings=>{
    settings.scrollTop=settings.scrollHeight;
    const end=document.getElementById('profile-about').getBoundingClientRect().bottom;
    const nav=document.getElementById('primary-navigation').getBoundingClientRect().top;
    return {end,nav};
   });
   assert(footer.end<=footer.nav,JSON.stringify({width,reducedMotion,...footer}));
   await page.getByRole('button',{name:/我的资产/}).click();
   await page.getByRole('button',{name:'添加账户',exact:true}).click();
   await page.locator('#account-add-form').waitFor({state:'visible'});
   assert.equal(await page.locator('#account-add-name').count(),1);
   assert.deepEqual(errors,[]);
   console.log(`PASS width=${width} motion=${reducedMotion}: fixed dock; theme preview and settings footer; asset editor`);
   await page.close();
  }
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
