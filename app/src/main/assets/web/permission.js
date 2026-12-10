/* V30 setup geometry; Android supplies real grants and confirmation state. */
(()=>{
 const panel=document.getElementById('detailDialog'),content=document.getElementById('detailContent');let state=null,closing=false,expectedClose=0;
 const esc=value=>escapeText(String(value??'')),icon=name=>LedgerThemes.overlay("permission-icon", {name});
 const action=value=>{if(window.LedgerNative)window.LedgerNative.setupAction(value);else if(value==='close')close(false)};
 const button=(id,text,value='open',secondary=false)=>LedgerThemes.overlay("permission-button", {id, secondary, value, text});
 const link=(text,value)=>LedgerThemes.overlay("permission-link", {value, text});
 const note=text=>LedgerThemes.overlay("permission-note", {icon, text});
 const hero=(ic,title,desc)=>LedgerThemes.overlay("permission-hero", {icon, ic, title, desc});
 const progress=step=>LedgerThemes.overlay("permission-progress", {step});
 const hint=key=>LedgerThemes.overlay("permission-hint", {state, key, icon, esc});
 const closeButton=LedgerThemes.overlay("permission-close-button");
 function close(tell=true){if(tell)action('close');closing=true;if(panel.open){expectedClose++;panel.close();}document.body.classList.remove('permission-open');document.querySelector('.workspace').removeAttribute('aria-hidden');closing=false;state=null}
 function accessibility(){return LedgerThemes.overlay("permission-accessibility", {hero, esc, state, hint, icon, button})}
 function restricted(){return LedgerThemes.overlay("permission-restricted", {hero, state, hint, note, button})}
 const labels={battery:['电池优化','battery-full'],autostart:['应用自启动','rocket'],task_lock:['最近任务加锁','lock']};
 function backgroundDetail(key){if(key==='task_lock')return LedgerThemes.overlay("permission-background-detail", {icon, hint, note, state, key, link});return LedgerThemes.overlay("permission-background-detail-2", {icon, labels, key, state, hint, link})}
 function background(){const key=state.focusStep||state.next;return LedgerThemes.overlay("permission-background", {key, state, labels, backgroundDetail, note, button, link})}
 function summary(){const done=state.stage==='done';return LedgerThemes.overlay("permission-summary", {hero, done, state, esc, icon, button})}
 function privilege(){return LedgerThemes.overlay("permission-privilege", {hero, state, esc, note, button, link})}
 function render(data){if(!['closed','core','shake','done'].includes(data.kind)){close();return}if(data.kind==='closed'){close(false);return}const same=state?.stage===data.stage,scroll=panel.scrollTop;state=data;panel.className='sms-sheet system-flow';content.innerHTML=LedgerThemes.overlay("permission-render", {closeButton, state, esc, progress, restricted, accessibility, background, summary, privilege});content.querySelectorAll('[data-setup-action]').forEach(b=>b.onclick=()=>action(b.dataset.setupAction));content.querySelectorAll('[data-sandbox-demo]').forEach(b=>b.onclick=()=>window.runAutoCaptureSandboxDemo?.(true));document.body.classList.add('permission-open');document.querySelector('.workspace').setAttribute('aria-hidden','true');if(!panel.open)panel.showModal();panel.scrollTop=same?scroll:0}
 panel.addEventListener('cancel',e=>{e.preventDefault();close()});panel.addEventListener('close',()=>{if(expectedClose){expectedClose--;return}if(!closing&&state)close()});panel.addEventListener('click',e=>{if(e.target===panel){const r=panel.getBoundingClientRect();if(e.clientY<r.top||e.clientX<r.left||e.clientX>r.right)close()}});
 window.LedgerSetup={render,close,isOpen:()=>panel.open};
})();
