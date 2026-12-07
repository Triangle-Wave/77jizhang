'use strict';

function parseAccountAmount(value){
 const text=value.trim();
 if(!text)return {error:'请输入金额，可填 0'};
 const match=/^(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/.exec(text);
 if(!match)return {error:'金额需为零或正数，最多两位小数'};
 const cents=Number(match[1].replaceAll(',',''))*100+Number((match[2]||'').padEnd(2,'0'));
 if(cents>99_999_999_999)return {error:'账户金额过大'};
 return {cents,amount:(cents/100).toFixed(2)};
}

function writeAccountError(element,message=''){
 if(!element)return;
 element.textContent=message;
 element.hidden=!message;
}

function bindAccountAmount(input,error,onChange){
 const resize=()=>{
  const text=input.value||input.placeholder;
  const separators=text.length-text.replace(/[.,]/g,'').length;
  input.style.setProperty('--account-amount-width',String(text.length-separators*.46));
 };
 const feedback=message=>{
  writeAccountError(error,message);
  input.setAttribute('aria-invalid',String(!!message));
  if(message&&error?.id)input.setAttribute('aria-describedby',error.id);else input.removeAttribute('aria-describedby');
 };
 const read=()=>parseAccountAmount(input.value);
 const emit=()=>{resize();onChange?.(read().cents)};
 input.onfocus=()=>{if(!read().error)input.value=input.value.replaceAll(',','');resize()};
 input.oninput=()=>{if(!error.hidden)feedback(read().error||'');emit()};
 input.onblur=()=>{
  const result=read();
  if(input.value||!error.hidden)feedback(result.error||'');
  if(!result.error)input.value=money(result.cents);
  emit();
 };
 return {
  reset(){feedback('');emit()},
  sync(){if(!read().error&&document.activeElement!==input&&input.value)input.value=money(read().cents);emit()},
  validate(){
   const result=read();feedback(result.error||'');
   if(result.error){input.focus();return null}
   return result;
  },
 };
}

const FX_OVERRIDE_STORAGE_KEY='ledger.fxOverrides.v2';
const MAX_FX_UNIT_RATE=100_000_000;
const FX_NOTE_RE=/(?:^|\s*·\s*)(\d+(?:,\d{3})*(?:\.\d{1,8})?)\s*(USDT|USDC|BTC|ETH|BNB|SOL|TRX|DOGE|TON|XRP|USD|HKD|EUR|JPY|GBP|SGD|AUD|CAD|AU)\s*@\s*(\d+(?:,\d{3})*(?:\.\d{1,6})?)\s*$/i;

function formatRateDisplay(rate){
 const num=Number(rate);
 if(!Number.isFinite(num)||num<=0)return '—';
 if(num>=1000){
  return num.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
 }
 if(num>=1){
  const fixed=num.toFixed(4).replace(/0+$/,'').replace(/\.$/,'');
  const parts=fixed.split('.');
  if(!parts[1])return `${parts[0]}.00`;
  if(parts[1].length===1)return `${parts[0]}.${parts[1]}0`;
  return fixed;
 }
 return num.toFixed(6).replace(/0+$/,'').replace(/\.$/,'');
}

function formatPlainRate(rate){
 const num=Number(rate);
 if(!Number.isFinite(num)||num<=0)return '';
 if(num>=1000)return String(Math.round(num*100)/100);
 if(num>=1)return String(Math.round(num*10000)/10000);
 return String(Math.round(num*1000000)/1000000);
}

const LedgerLiveFx=(()=>{
 const baseDefaults=()=>Object.fromEntries(FX_CURRENCIES.map(c=>[c.code,c.rate]));
 let state={
  rates:baseDefaults(),
  liveRates:{},
  overrides:{},
  updatedAt:0,
  source:'',
  hasLive:false,
  stale:true,
  loading:false,
  lastError:'',
 };
 let reqSeq=0;
 const listeners=new Set();
 const portfolioPending=new Map();
 let syncDialog=null;
 let activeSyncContext=null;

 function readLocalOverridesFallback(){
  try{
   const parsed=JSON.parse(localStorage.getItem(FX_OVERRIDE_STORAGE_KEY)||'{}');
   const clean={};
   for(const [k,v] of Object.entries(parsed)){
    const n=Number(v);
    if(Number.isFinite(n)&&n>0&&n<=MAX_FX_UNIT_RATE)clean[k.toUpperCase()]=n;
   }
   return clean;
  }catch(_){return {}}
 }

 function writeLocalOverridesFallback(map){
  try{localStorage.setItem(FX_OVERRIDE_STORAGE_KEY,JSON.stringify(map))}catch(_){}
 }

 function applySnapshot(snap){
  if(!snap||typeof snap!=='object')return;
  const defs=baseDefaults();
  const nextLive={};
  if(snap.liveRates&&typeof snap.liveRates==='object'){
   for(const [k,v] of Object.entries(snap.liveRates)){
    const n=Number(v);
    if(k in defs&&Number.isFinite(n)&&n>0&&n<=MAX_FX_UNIT_RATE)nextLive[k]=n;
   }
  }
  const nextOverrides={};
  if(snap.overrides&&typeof snap.overrides==='object'){
   for(const [k,v] of Object.entries(snap.overrides)){
    const n=Number(v);
    if(k in defs&&Number.isFinite(n)&&n>0&&n<=MAX_FX_UNIT_RATE)nextOverrides[k]=n;
   }
  }
  const nextEffective={...defs,...nextLive,...nextOverrides};
  if(snap.rates&&typeof snap.rates==='object'){
   for(const [k,v] of Object.entries(snap.rates)){
    const n=Number(v);
    if(k in defs&&Number.isFinite(n)&&n>0&&n<=MAX_FX_UNIT_RATE)nextEffective[k]=n;
   }
  }
  state={
   ...state,
   rates:nextEffective,
   liveRates:nextLive,
   overrides:nextOverrides,
   updatedAt:Number(snap.updatedAt||state.updatedAt||0),
   source:String(snap.source||state.source||''),
   hasLive:Boolean(snap.hasLive||Object.keys(nextLive).length>0),
   stale:snap.stale!==undefined?Boolean(snap.stale):state.stale,
   lastError:snap.ok===false?String(snap.error||''):String(snap.refreshWarning||''),
  };
 }

 function hydrateInitial(){
  if(typeof native!=='undefined'&&native?.liveFxSnapshot){
   try{
    applySnapshot(JSON.parse(native.liveFxSnapshot()));
    return;
   }catch(_){}
  }
  const localOv=readLocalOverridesFallback();
  state.overrides=localOv;
  state.rates={...baseDefaults(),...localOv};
 }

 function emit(){
  listeners.forEach(fn=>{try{fn(state)}catch(_){}});
 }

 function refresh(force=false){
  if(typeof native!=='undefined'&&native?.requestLiveFxRates){
   const id=`fx_${Date.now()}_${++reqSeq}`;
   state.loading=true;
   state.lastError='';
   emit();
   try{
    native.requestLiveFxRates(id,Boolean(force));
    setTimeout(()=>{
     if(state.loading){state.loading=false;emit()}
    },8000);
   }catch(_){
    state.loading=false;
    emit();
   }
   return;
  }
  hydrateInitial();
  emit();
 }

 function onRates(payload){
  state.loading=false;
  applySnapshot(payload);
  emit();
 }

 function setOverride(codeRaw,rateOrNull){
  const code=String(codeRaw||'').trim().toUpperCase();
  const clear=rateOrNull===null||rateOrNull===undefined||rateOrNull===''||Number(rateOrNull)<=0;
  const num=clear?null:Number(rateOrNull);
  if(!clear&&(!Number.isFinite(num)||num<=0||num>MAX_FX_UNIT_RATE))return false;
  if(typeof native!=='undefined'&&native?.setLiveFxOverride){
   try{
    const res=JSON.parse(native.setLiveFxOverride(JSON.stringify({code,rate:num,clear})));
    if(res?.ok===false)return false;
    applySnapshot(res);
    emit();
    return true;
   }catch(_){return false}
  }
  const next={...readLocalOverridesFallback()};
  if(clear)delete next[code];else next[code]=num;
  writeLocalOverridesFallback(next);
  state.overrides=next;
  state.rates={...baseDefaults(),...state.liveRates,...next};
  emit();
  return true;
 }

 function requestValuation(payload){
  return new Promise((resolve,reject)=>{
   if(typeof native==='undefined'||!native?.requestCryptoValuation){
    reject(new Error('请在 Android 应用内连接节点拉取实时持仓'));
    return;
   }
   const id=`pf_${Date.now()}_${++reqSeq}`;
   const timer=setTimeout(()=>{
    portfolioPending.delete(id);
    reject(new Error('连接节点超时，请检查网络后重试'));
   },18000);
   portfolioPending.set(id,{resolve,reject,timer});
   try{
    native.requestCryptoValuation(id,JSON.stringify(payload));
   }catch(err){
    clearTimeout(timer);
    portfolioPending.delete(id);
    reject(err);
   }
  });
 }

 function onPortfolio(result){
  const id=result?.requestId;
  const entry=id?portfolioPending.get(id):null;
  if(!entry)return;
  clearTimeout(entry.timer);
  portfolioPending.delete(id);
  if(result?.ok)entry.resolve(result);
  else entry.reject(new Error(result?.error||'持仓拉取失败，请检查地址或密钥权限'));
 }

 function getBindingMeta(accountUid){
  if(!accountUid||typeof native==='undefined'||!native?.cryptoBindingMeta)return {bound:false};
  try{return JSON.parse(native.cryptoBindingMeta(accountUid))||{bound:false}}catch(_){return {bound:false}}
 }

 function saveBinding(accountUid,configObj){
  if(!accountUid||!configObj||typeof native==='undefined'||!native?.saveCryptoBinding)return;
  try{native.saveCryptoBinding(accountUid,JSON.stringify(configObj))}catch(_){}
 }

 function clearBinding(accountUid){
  if(!accountUid||typeof native==='undefined'||!native?.clearCryptoBinding)return;
  try{native.clearCryptoBinding(accountUid)}catch(_){}
 }

 function preferredSyncDefaults(kind=''){
  const k=String(kind||'');
  if(k==='cry_okx')return {mode:'exchange',exchange:'okx'};
  if(k==='cry_binance')return {mode:'exchange',exchange:'binance'};
  if(k==='cry_gate')return {mode:'exchange',exchange:'gate'};
  if(k==='cry_bitget')return {mode:'exchange',exchange:'bitget'};
  return {mode:'wallet',exchange:'okx'};
 }

 function ensureSyncDialog(){
  if(syncDialog)return syncDialog;
  const dlg=document.createElement('dialog');
  dlg.id='crypto-sync-dialog';
  dlg.className='t2-crypto-sync-dialog';
  dlg.setAttribute('aria-labelledby','crypto-sync-dlg-title');
  dlg.innerHTML=`
   <div class="t2-cs-sheet">
    <div class="t2-cs-grabber" aria-hidden="true"></div>
    <header class="t2-cs-header">
     <div class="t2-cs-title-group">
      <h2 id="crypto-sync-dlg-title">自动拉取实时持仓</h2>
      <small id="crypto-sync-dlg-sub">按实时币价与汇率直接算出人民币总值</small>
     </div>
     <button type="button" class="t2-cs-close" id="crypto-sync-close" aria-label="关闭弹窗">✕</button>
    </header>
    <div class="t2-cs-body">
     <div class="t2-cs-tabs" role="tablist" aria-label="连接方式">
      <button type="button" role="tab" id="cs-tab-wallet" data-cs-mode="wallet" aria-selected="true">链上钱包地址</button>
      <button type="button" role="tab" id="cs-tab-exchange" data-cs-mode="exchange" aria-selected="false">交易所只读 API</button>
     </div>
     <div id="cs-pane-wallet" class="t2-cs-pane">
      <div class="t2-cs-chains" aria-label="支持网络">
       <span>EVM 五链 (ETH/BSC/Arb/Base/OP)</span>
       <span>TRON 波场</span>
       <span>Bitcoin</span>
       <span>Solana</span>
      </div>
      <label class="t2-cs-field">
       <span class="t2-cs-label-row"><span>公开钱包地址</span><button type="button" class="t2-cs-paste-btn" id="cs-paste-addr">粘贴地址</button></span>
       <textarea id="cs-wallet-address" rows="2" maxlength="360" spellcheck="false" autocomplete="off" placeholder="输入 0x… / T… / bc1… / Solana 地址（多个地址可换行分隔）"></textarea>
      </label>
      <p class="t2-cs-tip">自动扫描主网原生代币与主流 USDT / USDC 持仓，无需任何私钥签名。</p>
     </div>
     <div id="cs-pane-exchange" class="t2-cs-pane" hidden>
      <div class="t2-cs-ex-pills" id="cs-ex-pills" role="group" aria-label="选择交易所">
       <button type="button" data-cs-ex="okx" aria-pressed="true">欧易 OKX</button>
       <button type="button" data-cs-ex="binance" aria-pressed="false">币安 Binance</button>
       <button type="button" data-cs-ex="gate" aria-pressed="false">Gate.io</button>
       <button type="button" data-cs-ex="bitget" aria-pressed="false">Bitget</button>
      </div>
      <label class="t2-cs-field">
       <span>只读 API Key</span>
       <input type="text" id="cs-api-key" maxlength="160" autocomplete="off" spellcheck="false" placeholder="粘贴仅勾选「读取」权限的 API Key"/>
      </label>
      <label class="t2-cs-field">
       <span>Secret Key</span>
       <input type="password" id="cs-secret-key" maxlength="256" autocomplete="new-password" spellcheck="false" placeholder="粘贴对应的 Secret Key"/>
      </label>
      <label class="t2-cs-field" id="cs-passphrase-wrap">
       <span>API Passphrase（口令）</span>
       <input type="password" id="cs-passphrase" maxlength="80" autocomplete="new-password" spellcheck="false" placeholder="创建 API 时设置的口令"/>
      </label>
      <label class="t2-cs-field" id="cs-apihost-wrap" hidden>
       <span>自定义接口域名（选填）</span>
       <input type="text" id="cs-api-host" maxlength="120" autocomplete="off" spellcheck="false" placeholder="默认官方节点；受限网络可填反代域名"/>
      </label>
     </div>
     <div class="t2-cs-security">
      <span aria-hidden="true">🔒</span>
      <span>严禁填入含交易/提币权限的密钥。勾选记住后经 Android 系统密钥库加密仅存本机，绝不同步云端。</span>
     </div>
     <label class="t2-cs-remember">
      <input type="checkbox" id="cs-remember" checked/>
      <span>记住此连接，下次盘点或调账时一键刷新余额</span>
     </label>
     <button type="button" class="t2-cs-unbind" id="cs-unbind-btn" hidden>解除当前账户已保存的绑定</button>
     <p id="cs-error" class="account-edit-error" role="alert" hidden></p>
    </div>
    <footer class="t2-cs-footer">
     <button type="button" class="t2-cs-cancel" id="cs-cancel-btn">取消</button>
     <button type="button" class="t2-cs-submit" id="cs-submit-btn">立即拉取并算人民币</button>
    </footer>
   </div>`;
  document.body.appendChild(dlg);
  syncDialog=dlg;

  let curMode='wallet';
  let curEx='okx';
  const syncModeUi=()=>{
   dlg.querySelectorAll('[data-cs-mode]').forEach(btn=>{
    btn.setAttribute('aria-selected',String(btn.dataset.csMode===curMode));
   });
   $('cs-pane-wallet').hidden=curMode!=='wallet';
   $('cs-pane-exchange').hidden=curMode!=='exchange';
   writeAccountError($('cs-error'),'');
  };
  const syncExUi=()=>{
   dlg.querySelectorAll('[data-cs-ex]').forEach(btn=>{
    btn.setAttribute('aria-pressed',String(btn.dataset.csEx===curEx));
   });
   $('cs-passphrase-wrap').hidden=!(curEx==='okx'||curEx==='bitget');
   $('cs-apihost-wrap').hidden=curEx!=='binance';
   writeAccountError($('cs-error'),'');
  };
  dlg._setModeAndEx=(mode,ex)=>{
   curMode=mode==='exchange'?'exchange':'wallet';
   curEx=['okx','binance','gate','bitget'].includes(ex)?ex:'okx';
   syncModeUi();
   syncExUi();
  };
  dlg._getModeAndEx=()=>({mode:curMode,exchange:curEx});

  dlg.querySelectorAll('[data-cs-mode]').forEach(btn=>{
   btn.onclick=()=>{curMode=btn.dataset.csMode;syncModeUi()};
  });
  dlg.querySelectorAll('[data-cs-ex]').forEach(btn=>{
   btn.onclick=()=>{curEx=btn.dataset.csEx;syncExUi()};
  });
  $('cs-paste-addr').onclick=async()=>{
   const ta=$('cs-wallet-address');
   try{
    if(navigator.clipboard?.readText){
     const txt=(await navigator.clipboard.readText()).trim();
     if(txt){ta.value=txt;ta.focus();return}
    }
   }catch(_){}
   ta.focus();
   if(typeof notify==='function')notify('请长按输入框粘贴钱包地址');
  };
  const closeDlg=()=>{if(dlg.open)dlg.close();activeSyncContext=null};
  $('crypto-sync-close').onclick=closeDlg;
  $('cs-cancel-btn').onclick=closeDlg;
  dlg.addEventListener('click',e=>{if(e.target===dlg)closeDlg()});

  $('cs-unbind-btn').onclick=()=>{
   if(!activeSyncContext?.accountUid)return;
   clearBinding(activeSyncContext.accountUid);
   activeSyncContext.onUnbound?.();
   closeDlg();
   if(typeof notify==='function')notify('已解除该账户的自动同步绑定');
  };

  $('cs-submit-btn').onclick=async()=>{
   if(!activeSyncContext)return;
   const {mode,exchange}=dlg._getModeAndEx();
   const remember=Boolean($('cs-remember').checked);
   const payload={
    mode,
    exchange,
    address:$('cs-wallet-address').value.trim(),
    apiKey:$('cs-api-key').value.trim(),
    secretKey:$('cs-secret-key').value.trim(),
    passphrase:$('cs-passphrase').value.trim(),
    apiHost:$('cs-api-host').value.trim(),
    remember,
    bindAccountUid:activeSyncContext.accountUid||'',
   };
   if(mode==='wallet'&&!payload.address){
    writeAccountError($('cs-error'),'请输入至少一个链上钱包地址');
    $('cs-wallet-address').focus();
    return;
   }
   if(mode==='exchange'&&(!payload.apiKey||!payload.secretKey)){
    writeAccountError($('cs-error'),'请完整填写只读 API Key 与 Secret Key');
    return;
   }
   if(mode==='exchange'&&(exchange==='okx'||exchange==='bitget')&&!payload.passphrase){
    writeAccountError($('cs-error'),'请填写创建 API 时设置的 Passphrase 口令');
    $('cs-passphrase').focus();
    return;
   }
   const btn=$('cs-submit-btn');
   btn.disabled=true;
   btn.textContent='正在连接节点计算…';
   writeAccountError($('cs-error'),'');
   try{
    const res=await requestValuation(payload);
    const ctx=activeSyncContext;
    closeDlg();
    window.LedgerHaptics?.confirm?.();
    ctx?.onSynced?.(res,remember?payload:null);
    if(typeof notify==='function')notify(`已同步实时总值 ¥${res.totalFormatted}`);
   }catch(err){
    writeAccountError($('cs-error'),err?.message||'持仓同步失败，请重试');
   }finally{
    btn.disabled=false;
    btn.textContent='立即拉取并算人民币';
   }
  };
  return dlg;
 }

 function openSyncDialog(context){
  const dlg=ensureSyncDialog();
  activeSyncContext=context;
  const defaults=preferredSyncDefaults(context?.kind||'');
  const meta=context?.accountUid?getBindingMeta(context.accountUid):{bound:false};
  const initMode=meta.bound?meta.mode:defaults.mode;
  const initEx=meta.bound&&meta.exchange?meta.exchange:defaults.exchange;
  dlg._setModeAndEx(initMode,initEx);
  $('cs-secret-key').value='';
  $('cs-passphrase').value='';
  if(!context?.keepDraftInputs){
   $('cs-wallet-address').value='';
   $('cs-api-key').value='';
   $('cs-api-host').value='';
  }
  $('cs-unbind-btn').hidden=!meta.bound;
  writeAccountError($('cs-error'),'');
  if(!dlg.open)dlg.showModal();
 }

 function mountCryptoSyncBar({barEl,kind,accountUid='',sessionResult=null,onApplyValuation,onSessionClear}){
  if(!barEl)return;
  const isT2=Boolean(window.LedgerThemes?.isExtended?.());
  const show=isT2&&typeof isCryptoAccountKind==='function'&&isCryptoAccountKind(kind);
  barEl.hidden=!show;
  if(!show){barEl.innerHTML='';return}

  const meta=accountUid?getBindingMeta(accountUid):{bound:false};
  const renderHoldingsChips=res=>{
   const items=Array.isArray(res?.holdings)?res.holdings:[];
   if(!items.length)return '';
   return `<div class="crypto-sync-holdings">${items.slice(0,4).map(h=>
    `<span class="crypto-holding-chip"><b>${escapeText(h.qty)} ${escapeText(h.symbol)}</b><small>¥${escapeText(h.cnyFormatted)}</small></span>`
   ).join('')}${items.length>4?`<span class="crypto-holding-chip is-more">+${items.length-4} 项</span>`:''}</div>`;
  };

  if(sessionResult?.ok){
   barEl.innerHTML=`
    <div class="crypto-sync-card is-synced">
     <div class="crypto-sync-top">
      <span class="crypto-sync-status"><i class="crypto-sync-dot" aria-hidden="true"></i><strong>已同步 · ${escapeText(sessionResult.sourceLabel||'实时持仓')}</strong></span>
      <div class="crypto-sync-btns">
       ${meta.bound?`<button type="button" class="crypto-sync-mini-btn" data-cs-act="quick">↻ 重刷</button>`:''}
       <button type="button" class="crypto-sync-mini-btn" data-cs-act="config">重新配置</button>
      </div>
     </div>
     ${renderHoldingsChips(sessionResult)}
    </div>`;
  }else if(meta.bound){
   barEl.innerHTML=`
    <div class="crypto-sync-card is-bound">
     <div class="crypto-sync-top">
      <div class="crypto-sync-copy">
       <strong>已连接 · ${escapeText(meta.label)}</strong>
       <small>免输数量，一键拉取链上或交易所最新人民币估值</small>
      </div>
      <div class="crypto-sync-btns">
       <button type="button" class="crypto-sync-primary-pill" data-cs-act="quick">↻ 同步余额</button>
       <button type="button" class="crypto-sync-mini-btn" data-cs-act="config" aria-label="连接设置">设置</button>
      </div>
     </div>
    </div>`;
  }else{
   barEl.innerHTML=`
    <div class="crypto-sync-card">
     <div class="crypto-sync-top">
      <div class="crypto-sync-copy">
       <strong>链上地址 / 只读 API 自动算</strong>
       <small>免手填数量，直连多链钱包或交易所拉取总值</small>
      </div>
      <button type="button" class="crypto-sync-primary-pill" data-cs-act="config"><svg class="crypto-bolt-svg" viewBox="0 0 16 16" width="12" height="12" fill="currentColor" aria-hidden="true"><path d="M9.2 1.2 3.4 9h4.1l-.7 5.8L12.6 7H8.5l.7-5.8Z"/></svg><span>自动拉取</span></button>
     </div>
    </div>`;
  }

  barEl.querySelectorAll('[data-cs-act]').forEach(btn=>{
   btn.onclick=async()=>{
    const act=btn.dataset.csAct;
    if(act==='quick'&&accountUid){
     const origText=btn.textContent;
     btn.disabled=true;
     btn.textContent='同步中…';
     try{
      const res=await requestValuation({useBound:true,accountUid});
      window.LedgerHaptics?.confirm?.();
      onApplyValuation?.(res,null);
      if(typeof notify==='function')notify(`已更新实时持仓 ¥${res.totalFormatted}`);
     }catch(err){
      if(typeof notify==='function')notify(err?.message||'同步失败，请检查网络或重新配置');
     }finally{
      btn.disabled=false;
      btn.textContent=origText;
     }
    }else if(act==='config'){
     openSyncDialog({
      kind,
      accountUid,
      onSynced:(res,savedCfg)=>onApplyValuation?.(res,savedCfg),
      onUnbound:()=>{
       onSessionClear?.();
       mountCryptoSyncBar({barEl,kind,accountUid,sessionResult:null,onApplyValuation,onSessionClear});
      },
     });
    }
   };
  });
 }

 hydrateInitial();
 queueMicrotask(()=>refresh(false));

 return {
  getState:()=>state,
  effectiveRates:()=>({...state.rates}),
  rateFor:code=>state.rates[String(code||'USDT').toUpperCase()]||7.24,
  liveRateFor:code=>state.liveRates[String(code||'USDT').toUpperCase()]||null,
  isOverridden:code=>Boolean(state.overrides[String(code||'USDT').toUpperCase()]),
  hasLive:()=>state.hasLive,
  isLoading:()=>state.loading,
  formatRate:formatRateDisplay,
  formatPlainRate,
  refresh,
  onRates,
  setOverride,
  subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn)},
  requestValuation,
  onPortfolio,
  getBindingMeta,
  saveBinding,
  clearBinding,
  openSyncDialog,
  mountCryptoSyncBar,
  isOpen:()=>Boolean(syncDialog?.open),
  back(){
   if(syncDialog?.open){syncDialog.close();activeSyncContext=null;return true}
   return false;
  },
 };
})();
window.LedgerLiveFx=LedgerLiveFx;

function loadFxRates(){
 return LedgerLiveFx.effectiveRates();
}

function saveFxRate(code,rate){
 LedgerLiveFx.setOverride(code,rate);
}

function parseFxNote(description=''){
 const raw=String(description||'').trim();
 const m=FX_NOTE_RE.exec(raw);
 if(!m)return {userNote:raw,fx:null};
 const prefix=raw.slice(0,m.index).trim();
 return {
  userNote:prefix,
  fx:{qty:m[1].replaceAll(',',''),code:m[2].toUpperCase(),rate:m[3].replaceAll(',','')},
 };
}

function formatFxQty(numStr){
 const [intPart,decPart]=String(numStr).split('.');
 const grouped=intPart.replace(/\B(?=(\d{3})+(?!\d))/g,',');
 return decPart?`${grouped}.${decPart.replace(/0+$/,'')}`.replace(/\.$/,''):grouped;
}

function composeFxNote(userNote,fxTag){
 const clean=String(userNote||'').trim();
 if(!fxTag)return clean.slice(0,80);
 if(!clean)return fxTag.slice(0,80);
 const sep=' · ';
 const budget=80-sep.length-fxTag.length;
 return budget>0?`${clean.slice(0,budget)}${sep}${fxTag}`:fxTag.slice(0,80);
}

function parsePositiveDecimal(raw,maxDecimals=8){
 const text=String(raw||'').trim().replaceAll(',','');
 if(!text)return null;
 const re=new RegExp(`^\\d+(?:\\.\\d{1,${maxDecimals}})?$`);
 if(!re.test(text))return NaN;
 return Number(text);
}

function bindFxConverter({toggle,panel,currency,qty,rate,hint,amountInput,amountField}){
 if(!toggle||!panel||!currency||!qty||!rate)return {
  openWith(){},autoSuggest(){},applyLiveNow(){},reset(){},compose(n){return String(n||'').trim()},
 };
 const liveBar=panel.querySelector('.account-fx-live-bar');
 const quoteEl=panel.querySelector('.account-fx-quote');
 const refreshBtn=panel.querySelector('.account-fx-refresh');
 const adjustBtn=panel.querySelector('.account-fx-adjust-btn');
 const overrideRow=panel.querySelector('.account-fx-override-row');
 const resetLiveBtn=panel.querySelector('.account-fx-reset-live');
 const isModernLiveUi=Boolean(liveBar&&overrideRow);

 let open=false,autoOpened=false,lastComputedCents=null,lockedHistoricalRate=null,overrideOpen=false;

 const metaFor=code=>FX_CURRENCIES.find(c=>c.code===code)||FX_CURRENCIES[0];

 const populateCurrencies=()=>{
  const prev=currency.value;
  const rates=LedgerLiveFx.effectiveRates();
  const hasLive=LedgerLiveFx.hasLive();
  currency.innerHTML=FX_CURRENCIES.map(item=>{
   const r=rates[item.code]??item.rate;
   const overridden=LedgerLiveFx.isOverridden(item.code);
   const badge=overridden?`自定义 ¥${formatRateDisplay(r)}`:hasLive?`实时 ¥${formatRateDisplay(r)}`:`¥${formatRateDisplay(r)}`;
   return `<option value="${item.code}" data-sub="${escapeText(item.sub)}" data-rate="${formatPlainRate(r)}" data-rate-label="${escapeText(badge)}">${escapeText(item.label)}</option>`;
  }).join('');
  if(prev&&FX_CURRENCIES.some(c=>c.code===prev))currency.value=prev;
 };
 populateCurrencies();

 const syncPlaceholder=()=>{
  const meta=metaFor(currency.value||'USDT');
  if(isModernLiveUi){
   qty.placeholder=meta.placeholder||`输入 ${meta.code} 数量，自动折算 ¥`;
  }
 };

 const currentEffectiveRate=()=>{
  const code=currency.value||'USDT';
  if(lockedHistoricalRate!==null)return lockedHistoricalRate;
  if(!isModernLiveUi){
   const typed=parsePositiveDecimal(rate.value,6);
   if(typed!==null&&!Number.isNaN(typed)&&typed>0)return typed;
  }else if(overrideOpen){
   const typed=parsePositiveDecimal(rate.value,6);
   if(typed!==null&&!Number.isNaN(typed)&&typed>0)return typed;
  }
  return LedgerLiveFx.rateFor(code);
 };

 const syncLiveQuoteBar=()=>{
  if(!isModernLiveUi||!quoteEl)return;
  const code=currency.value||'USDT';
  const unitLabel=code==='AU'?'1 克黄金':`1 ${code}`;
  const overridden=LedgerLiveFx.isOverridden(code);
  const loading=LedgerLiveFx.isLoading();
  const hasLive=LedgerLiveFx.hasLive();
  const liveVal=LedgerLiveFx.rateFor(code);

  if(refreshBtn){
   refreshBtn.disabled=loading;
   refreshBtn.textContent=loading?'刷新中…':'↻ 刷新';
  }
  if(resetLiveBtn){
   resetLiveBtn.hidden=!overridden&&lockedHistoricalRate===null;
  }
  if(adjustBtn){
   adjustBtn.setAttribute('aria-expanded',String(overrideOpen));
   adjustBtn.textContent=overrideOpen?'收起微调':(overridden?'已微调':'微调单价');
  }
  if(overrideRow){
   overrideRow.hidden=!overrideOpen;
  }

  let dotTone='live';
  let labelText='';
  if(loading&&!hasLive){
   dotTone='loading';
   labelText=`正在获取 ${code} 实时行情…`;
  }else if(lockedHistoricalRate!==null){
   dotTone='history';
   labelText=`上次记录单价 ¥${formatRateDisplay(lockedHistoricalRate)} · 今日实时 ¥${formatRateDisplay(liveVal)}`;
  }else if(overridden){
   dotTone='custom';
   labelText=`自定义 ${unitLabel} = ¥${formatRateDisplay(liveVal)}`;
  }else if(hasLive){
   dotTone='live';
   labelText=`实时 ${unitLabel} = ¥${formatRateDisplay(liveVal)}`;
  }else{
   dotTone='fallback';
   labelText=`参考 ${unitLabel} ≈ ¥${formatRateDisplay(liveVal)}`;
  }
  quoteEl.dataset.tone=dotTone;
  quoteEl.innerHTML=`<i class="account-fx-dot" aria-hidden="true"></i><span>${escapeText(labelText)}</span>`;
 };

 const setOpen=(next,isAuto=false)=>{
  open=next;autoOpened=next&&isAuto;
  panel.hidden=!open;
  toggle.setAttribute('aria-pressed',String(open));
  if(open){
   syncPlaceholder();
   syncLiveQuoteBar();
   if(!LedgerLiveFx.hasLive())LedgerLiveFx.refresh(false);
  }
 };

 const compute=(persistOverride=false)=>{
  const code=currency.value||'USDT';
  const q=parsePositiveDecimal(qty.value,8);
  const r=currentEffectiveRate();
  if(!overrideOpen||document.activeElement!==rate){
   rate.value=formatPlainRate(r);
  }
  syncLiveQuoteBar();
  if(q===null){
   if(hint){
    hint.textContent=isModernLiveUi
     ?`输入 ${code==='AU'?'黄金克数':code+' 数量'}，自动按${LedgerLiveFx.isOverridden(code)?'自定义':'实时'}单价折算人民币`
     :`输入 ${code} 数量与汇率，自动折算人民币并同步备注`;
   }
   return;
  }
  if(Number.isNaN(q)||!Number.isFinite(r)||r<=0||r>MAX_FX_UNIT_RATE){
   if(hint)hint.textContent='请输入有效的正数持仓数量（最多 8 位小数）';
   return;
  }
  if(persistOverride){
   LedgerLiveFx.setOverride(code,r);
  }
  const cents=Math.round(q*r*100);
  if(cents>99_999_999_999){
   if(hint)hint.textContent='折算后人民币金额超过上限';
   return;
  }
  lastComputedCents=cents;
  amountInput.value=money(cents);
  amountField.reset();
  if(hint){
   const cleanRate=formatPlainRate(r);
   const tag=`${formatFxQty(String(q))} ${code} @ ${cleanRate}`;
   hint.textContent=`≈ ¥${money(cents)}（保存时自动记入备注：${tag}）`;
  }
 };

 toggle.onclick=()=>{
  setOpen(!open,false);
  if(open){
   const code=currency.value||'USDT';
   rate.value=formatPlainRate(LedgerLiveFx.rateFor(code));
   syncLiveQuoteBar();
   qty.focus();
  }
 };

 currency.onchange=()=>{
  autoOpened=false;
  lockedHistoricalRate=null;
  const code=currency.value||'USDT';
  rate.value=formatPlainRate(LedgerLiveFx.rateFor(code));
  syncPlaceholder();
  compute(false);
 };

 qty.oninput=()=>{
  autoOpened=false;
  if(lockedHistoricalRate!==null)lockedHistoricalRate=null;
  compute(false);
 };

 rate.oninput=()=>{
  autoOpened=false;
  lockedHistoricalRate=null;
  const parsedRate=parsePositiveDecimal(rate.value,6);
  if(parsedRate!==null&&!Number.isNaN(parsedRate)&&parsedRate>0&&parsedRate<=MAX_FX_UNIT_RATE){
   if(!isModernLiveUi){
    LedgerLiveFx.setOverride(currency.value||'USDT',parsedRate);
   }
   compute(isModernLiveUi);
  }else if(hint){
   hint.textContent='请输入有效的自定义单价/汇率';
  }
 };

 if(refreshBtn){
  refreshBtn.onclick=()=>{
   lockedHistoricalRate=null;
   const code=currency.value||'USDT';
   if(LedgerLiveFx.isOverridden(code)){
    LedgerLiveFx.setOverride(code,null);
   }
   overrideOpen=false;
   LedgerLiveFx.refresh(true);
   if(qty.value.trim())compute(false);
  };
 }

 if(adjustBtn){
  adjustBtn.onclick=()=>{
   overrideOpen=!overrideOpen;
   if(overrideOpen){
    const code=currency.value||'USDT';
    rate.value=formatPlainRate(currentEffectiveRate()||LedgerLiveFx.rateFor(code));
    syncLiveQuoteBar();
    rate.focus();
    rate.select?.();
   }else{
    syncLiveQuoteBar();
   }
  };
 }

 if(resetLiveBtn){
  resetLiveBtn.onclick=()=>{
   const code=currency.value||'USDT';
   lockedHistoricalRate=null;
   overrideOpen=false;
   LedgerLiveFx.setOverride(code,null);
   rate.value=formatPlainRate(LedgerLiveFx.rateFor(code));
   compute(false);
  };
 }

 amountInput.addEventListener('input',()=>{
  const parsed=parseAccountAmount(amountInput.value);
  if(!parsed.error&&parsed.cents!==lastComputedCents)lastComputedCents=null;
 });

 LedgerLiveFx.subscribe(()=>{
  populateCurrencies();
  if(!open)return;
  const code=currency.value||'USDT';
  if(lockedHistoricalRate===null&&(!overrideOpen||document.activeElement!==rate)){
   rate.value=formatPlainRate(LedgerLiveFx.rateFor(code));
   if(qty.value.trim()){
    compute(false);
    return;
   }
  }
  syncLiveQuoteBar();
 });

 return {
  reset(){
   populateCurrencies();
   qty.value='';
   currency.value='USDT';
   lockedHistoricalRate=null;
   overrideOpen=false;
   rate.value=formatPlainRate(LedgerLiveFx.rateFor('USDT'));
   lastComputedCents=null;
   syncPlaceholder();
   syncLiveQuoteBar();
   if(hint){
    hint.textContent=isModernLiveUi
     ?'只填数量即可按实时汇率/币价自动折算人民币'
     :'输入数量与参考汇率，自动折算人民币并同步备注';
   }
   setOpen(false,false);
  },
  openWith(fx,{useLiveRate=false}={}){
   populateCurrencies();
   if(!fx){this.reset();return}
   const code=FX_CURRENCIES.some(c=>c.code===fx.code)?fx.code:'USDT';
   currency.value=code;
   qty.value=fx.qty;
   overrideOpen=false;
   const savedNum=Number(fx.rate);
   if(!useLiveRate&&Number.isFinite(savedNum)&&savedNum>0){
    lockedHistoricalRate=savedNum;
    rate.value=formatPlainRate(savedNum);
   }else{
    lockedHistoricalRate=null;
    rate.value=formatPlainRate(LedgerLiveFx.rateFor(code));
   }
   setOpen(true,false);
   if(useLiveRate){
    compute(false);
    return;
   }
   const q=parsePositiveDecimal(qty.value,8),r=currentEffectiveRate();
   if(q!==null&&!Number.isNaN(q)&&Number.isFinite(r)&&r>0){
    lastComputedCents=Math.round(q*r*100);
    if(hint){
     const liveNow=LedgerLiveFx.rateFor(code);
     hint.textContent=Math.abs(liveNow-r)>0.0005
      ?`已读取持仓 ${formatFxQty(String(q))} ${code}（点上方「↻ 刷新」可按最新 ¥${formatRateDisplay(liveNow)} 重算）`
      :`已识别备注持仓：${formatFxQty(String(q))} ${code} @ ${formatPlainRate(r)}`;
    }
   }
  },
  applyLiveNow(){
   if(!open)return;
   lockedHistoricalRate=null;
   overrideOpen=false;
   const code=currency.value||'USDT';
   rate.value=formatPlainRate(LedgerLiveFx.rateFor(code));
   compute(false);
  },
  autoSuggest(preferredCode){
   if(preferredCode){
    if(!open&&!amountInput.value.trim()){
     populateCurrencies();
     currency.value=preferredCode;
     lockedHistoricalRate=null;
     overrideOpen=false;
     rate.value=formatPlainRate(LedgerLiveFx.rateFor(preferredCode));
     setOpen(true,true);
     if(hint){
      hint.textContent=isModernLiveUi
       ?`直接输入 ${preferredCode==='AU'?'黄金克数':preferredCode+' 数量'}，实时自动算人民币`
       :`输入 ${preferredCode} 数量与汇率，自动折算人民币并同步备注`;
     }
    }else if(open&&autoOpened&&!qty.value.trim()){
     currency.value=preferredCode;
     lockedHistoricalRate=null;
     rate.value=formatPlainRate(LedgerLiveFx.rateFor(preferredCode));
     syncPlaceholder();
     syncLiveQuoteBar();
     if(hint){
      hint.textContent=isModernLiveUi
       ?`直接输入 ${preferredCode==='AU'?'黄金克数':preferredCode+' 数量'}，实时自动算人民币`
       :`输入 ${preferredCode} 数量与汇率，自动折算人民币并同步备注`;
     }
    }
   }else if(open&&autoOpened&&!qty.value.trim()){
    setOpen(false,false);
   }
  },
  compose(userNote){
   if(!open)return composeFxNote(userNote,'');
   const q=parsePositiveDecimal(qty.value,8),r=currentEffectiveRate();
   const current=parseAccountAmount(amountInput.value);
   if(q===null||Number.isNaN(q)||!Number.isFinite(r)||r<=0||current.error)return composeFxNote(userNote,'');
   if(lastComputedCents!==null&&current.cents!==lastComputedCents)return composeFxNote(userNote,'');
   const code=currency.value||'USDT';
   return composeFxNote(userNote,`${formatFxQty(String(q))} ${code} @ ${formatPlainRate(r)}`);
  },
 };
}

const ACCOUNT_BUCKET_META={
 LIQUID:{label:'活钱日常',desc:'随用随取 · 日常与应急'},
 STEADY:{label:'稳健储蓄',desc:'低波稳健 · 定期/国债/理财'},
 GROWTH:{label:'生钱投资',desc:'长期增值 · 股票/基金/黄金/加密'},
 RESERVE:{label:'保障固产',desc:'专款固产 · 公积金/保单/房车'},
 DEBT:{label:'负债欠款',desc:'独立核算欠款'},
};

const GROWTH_INVEST_KINDS=new Set(['invest','inv_stock','inv_futu','inv_tiger','inv_ibkr','inv_longbr','inv_schwab','inv_fund','inv_gold']);

function defaultAccountBucket(kind='custom',type='ASSET'){
 if(type==='LIABILITY')return 'DEBT';
 if(kind==='inv_wealth'||kind==='inv_bond')return 'STEADY';
 if(kind==='crypto'||String(kind).startsWith('cry_')||GROWTH_INVEST_KINDS.has(kind))return 'GROWTH';
 if(kind==='reserve'||String(kind).startsWith('res_')||kind==='claim'||String(kind).startsWith('clm_')||String(kind).startsWith('fix_'))return 'RESERVE';
 return 'LIQUID';
}

window.LedgerAccountFx={parseAccountAmount,bindAccountAmount,writeAccountError,loadFxRates,saveFxRate,parseFxNote,formatFxQty,composeFxNote,bindFxConverter,defaultAccountBucket,ACCOUNT_BUCKET_META};

const accountAddForm=$('account-add-form');
let accountBeingEdited=null,previousAutoName='',renderedAccountType='',accountReturnPage='assets';
let selectedAccountBucket='LIQUID',accountBucketCustomized=false;
let pendingCryptoSyncResult=null,pendingCryptoBindingConfig=null;

function syncAccountAddDockSummary(){
 const bucketEl=$('account-add-dock-bucket'),amtEl=$('account-add-dock-amt');
 if(!bucketEl&&!amtEl)return;
 const isDebt=accountAddForm?.elements['account-type']?.value==='LIABILITY';
 if(bucketEl){
  bucketEl.textContent=isDebt
   ?'归入：负债 · 信用欠款'
   :`归入：资产 · ${ACCOUNT_BUCKET_META[selectedAccountBucket]?.label||'活钱日常'}`;
 }
 if(amtEl){
  const raw=$('account-add-amount')?.value||'';
  const parsed=parseAccountAmount(raw);
  const formatted=!parsed.error?money(parsed.cents):'0.00';
  const prefix=accountBeingEdited?(isDebt?'当前欠款 ':'当前余额 '):(isDebt?'初始欠款 ':'初始基线 ');
  amtEl.textContent=`${prefix}¥${formatted}`;
 }
}

const accountAddAmount=bindAccountAmount($('account-add-amount'),$('account-add-amount-error'),()=>syncAccountAddDockSummary());
const accountAddFx=bindFxConverter({
 toggle:$('account-fx-toggle'),
 panel:$('account-fx-panel'),
 currency:$('account-fx-currency'),
 qty:$('account-fx-qty'),
 rate:$('account-fx-rate'),
 hint:$('account-fx-hint'),
 amountInput:$('account-add-amount'),
 amountField:accountAddAmount,
});
const accountPhotoImport=$('account-photo-import');
if(accountPhotoImport)accountPhotoImport.onclick=()=>{
 if(native)native.importAssetImages();else notify('请在 Android 应用中导入图片');
};

function syncAccountBucketUi(){
 const row=$('account-bucket-row'),desc=$('account-bucket-desc'),pills=$('account-bucket-pills');
 if(!row||!pills){syncAccountAddDockSummary();return}
 const isAsset=currentAccountType()!=='LIABILITY';
 row.hidden=!isAsset;
 if(!isAsset){syncAccountAddDockSummary();return}
 const valid=['LIQUID','STEADY','GROWTH','RESERVE'].includes(selectedAccountBucket)?selectedAccountBucket:'LIQUID';
 selectedAccountBucket=valid;
 if(desc)desc.textContent=ACCOUNT_BUCKET_META[valid]?.desc||'';
 pills.querySelectorAll('[data-bucket]').forEach(btn=>{
  btn.setAttribute('aria-pressed',String(btn.dataset.bucket===valid));
 });
 syncAccountAddDockSummary();
}

$('account-bucket-pills')?.querySelectorAll('[data-bucket]').forEach(btn=>{
 btn.onclick=()=>{
  selectedAccountBucket=btn.dataset.bucket;
  accountBucketCustomized=true;
  syncAccountBucketUi();
 };
});

function currentAccountType(){
 return accountAddForm.elements['account-type'].value||'ASSET';
}

function currentAccountChannel(){
 return accountAddForm.elements['account-kind']?.value||(currentAccountType()==='LIABILITY'?'credit':'bank');
}

function renderAccountKindGrid(type,selectedChannel){
 const list=ACCOUNT_CHANNELS[type]||ACCOUNT_CHANNELS.ASSET;
 const active=list.some(item=>item.kind===selectedChannel)?selectedChannel:list[0].kind;
 renderedAccountType=type;
 $('account-add-kinds').dataset.accountType=type;
 $('account-add-kinds').innerHTML=list.map(item=>
  LedgerThemes.picker("account-kind-option",{kind:item.kind,accountSymbol,label:item.label,checked:item.kind===active})
 ).join('');
}

function populatePlatformSelect(type,channel,preferredKind=''){
 const options=accountPlatformOptions(channel,type);
 const row=$('account-add-bank-row'),select=$('account-add-bank'),label=$('account-add-bank-label');
 if(!options.length){
  row.hidden=true;
  select.disabled=true;
  return;
 }
 const meta=(ACCOUNT_CHANNELS[type]||[]).find(item=>item.kind===channel);
 if(label)label.textContent=meta?.pickerLabel||'选择平台';
 select.innerHTML=options.map(bank=>LedgerThemes.picker("account-bank-option",{escapeText,bank})).join('');
 const chosen=options.some(item=>item.kind===preferredKind)?preferredKind:options[0].kind;
 row.hidden=false;
 select.disabled=false;
 select.value=chosen;
}

function selectedAccountKind(){
 const type=currentAccountType(),channel=currentAccountChannel();
 const options=accountPlatformOptions(channel,type);
 return options.length?$('account-add-bank').value:channel;
}

function defaultAccountTitle(kind,type){
 if(type==='LIABILITY'){
  const bank=accountBank(kind);
  if(bank)return `${bank.label}信用卡`;
  if(kind==='bank'||kind==='credit')return '信用卡';
  if(kind==='custom')return '其他负债';
 }
 return addAccountKinds[kind]||(type==='LIABILITY'?'其他负债':'其他账户');
}

function refreshAccountAddCryptoBar(){
 const kind=selectedAccountKind();
 LedgerLiveFx.mountCryptoSyncBar({
  barEl:$('account-crypto-sync-bar'),
  kind,
  accountUid:accountBeingEdited?.uid||'',
  sessionResult:pendingCryptoSyncResult,
  onApplyValuation:(res,savedCfg)=>{
   pendingCryptoSyncResult=res;
   if(savedCfg)pendingCryptoBindingConfig=savedCfg;
   $('account-add-amount').value=money(res.totalCnyCents);
   accountAddAmount.reset();
   if(res.singleFx&&res.singleFx.code){
    accountAddFx.openWith({code:res.singleFx.code,qty:res.singleFx.qty,rate:res.singleFx.rate},{useLiveRate:true});
   }else{
    accountAddFx.reset();
    if(res.summaryNote&&!$('account-add-note').value.trim()){
     $('account-add-note').value=res.summaryNote;
    }
   }
   syncAccountAddDockSummary();
   refreshAccountAddCryptoBar();
  },
  onSessionClear:()=>{
   pendingCryptoSyncResult=null;
   pendingCryptoBindingConfig=null;
  },
 });
}

function updateAccountAddFields(event){
 const type=currentAccountType();
 const targetName=event?.target?.name||'';
 if(targetName==='account-type'||renderedAccountType!==type){
  renderAccountKindGrid(type,type==='LIABILITY'?'credit':'bank');
  populatePlatformSelect(type,currentAccountChannel());
  pendingCryptoSyncResult=null;
  pendingCryptoBindingConfig=null;
 }else if(targetName==='account-kind'){
  populatePlatformSelect(type,currentAccountChannel());
  pendingCryptoSyncResult=null;
  pendingCryptoBindingConfig=null;
 }
 const kind=selectedAccountKind();
 if(type==='ASSET'&&!accountBucketCustomized){
  selectedAccountBucket=defaultAccountBucket(kind,'ASSET');
 }
 syncAccountBucketUi();
 refreshAccountAddCryptoBar();
 const defTitle=defaultAccountTitle(kind,type);
 $('account-add-amount-label').textContent=type==='LIABILITY'?'当前欠款金额':'当前账户余额';
 const nameInput=$('account-add-name');
 if(!accountBeingEdited){
  nameInput.placeholder=`选填（默认：${defTitle}）`;
  if(!pendingCryptoSyncResult){
   accountAddFx.autoSuggest(accountPreferredFx(kind));
  }
  return;
 }
 nameInput.placeholder='留空使用'+defTitle;
 if(targetName==='account-type'||targetName==='account-kind'||event?.target?.id==='account-add-bank'){
  if(!nameInput.value.trim()||nameInput.value===previousAutoName)nameInput.value=defTitle;
  previousAutoName=defTitle;
 }
}

function openAccountForm(account=null,returnTo=null,newType='ASSET'){
 accountReturnPage=returnTo||(page==='home'?'home':'assets');
 accountBeingEdited=account?{id:account.id,uid:account.uid,book:ledgerView?.summary?.plans?.book}:null;
 pendingCryptoSyncResult=null;
 pendingCryptoBindingConfig=null;
 accountAddForm.reset();
 $('account-add-title').textContent=account?'编辑账户':'添加账户';
 if(accountPhotoImport)accountPhotoImport.hidden=!!account;
 $('account-edit-delete').hidden=!account;
 const type=account?.type||newType;
 accountAddForm.elements['account-type'].value=type;
 const channel=account?accountChannelFor(account.kind,type):type==='LIABILITY'?'credit':'bank';
 renderAccountKindGrid(type,channel);
 const preferredPlatform=account
  ?(account.type==='LIABILITY'&&account.kind==='alipay'?'dbt_huabei':account.kind)
  :'';
 populatePlatformSelect(type,channel,preferredPlatform);
 accountAddFx.reset();
 LedgerLiveFx.refresh(false);
 if(account){
  previousAutoName=defaultAccountTitle(selectedAccountKind(),type);
  const parsed=parseFxNote(account.description);
  $('account-add-name').value=account.name;
  $('account-add-note').value=parsed.userNote;
  $('account-add-amount').value=money(account.amountCents);
  if(parsed.fx)accountAddFx.openWith(parsed.fx);
  if(type==='ASSET'){
   const savedBucket=['LIQUID','STEADY','GROWTH','RESERVE'].includes(account.bucket)?account.bucket:defaultAccountBucket(account.kind,'ASSET');
   selectedAccountBucket=savedBucket;
   accountBucketCustomized=savedBucket!==defaultAccountBucket(account.kind,'ASSET');
  }else{
   selectedAccountBucket='LIQUID';
   accountBucketCustomized=false;
  }
 }else{
  previousAutoName='';
  selectedAccountBucket='LIQUID';
  accountBucketCustomized=false;
 }
 writeAccountError($('account-add-error'));
 accountAddAmount.reset();
 updateAccountAddFields();
 go('account-add',null,false);
 window.LedgerEnhancements?.initCreditCycleEditor(account);
 accountAddForm.querySelector('.account-add-body').scrollTop=0;
 $('account-add-title').focus({preventScroll:true});
}

function openAccountAdd(returnTo=null){openAccountForm(null,returnTo)}

function closeAccountAdd(saved=false){
 const previous=accountBeingEdited;
 const dest=accountReturnPage==='service-home-credit'||(!saved&&accountReturnPage==='home')?'home':'assets';
 accountBeingEdited=null;
 pendingCryptoSyncResult=null;
 pendingCryptoBindingConfig=null;
 accountReturnPage='assets';
 go(dest,null,false);
 if(dest==='assets'){
  const control=previous&&$('accounts').querySelector(`[data-account="${previous.id}"]`);
  (control||$('add-account')).focus({preventScroll:true});
 }
}

function accountStillCurrent(context){
 return ledgerView?.summary?.plans?.book===context.book&&accounts.some(item=>item.id===context.id&&item.uid===context.uid);
}

renderAccountKindGrid('ASSET','bank');
populatePlatformSelect('ASSET','bank');
updateAccountAddFields();

$('account-add-back').onclick=()=>closeAccountAdd(false);
accountAddForm.addEventListener('change',updateAccountAddFields);
accountAddForm.onsubmit=event=>{
 event.preventDefault();
 const result=accountAddAmount.validate();
 if(!result)return;
 if(!native){writeAccountError($('account-add-error'),'请在 Android 应用中保存账户');return}
 const context=accountBeingEdited;
 if(context&&!accountStillCurrent(context)){
  writeAccountError($('account-add-error'),'账户已变化，请重新打开');
  return;
 }
 const description=accountAddFx.compose($('account-add-note').value);
 const type=currentAccountType();
 const saved=JSON.parse(native.saveAccount(JSON.stringify({
  id:context?.id??0,name:$('account-add-name').value,description,amount:result.amount,
  kind:selectedAccountKind(),type,bucket:type==='LIABILITY'?'DEBT':selectedAccountBucket,
 })));
 if(!saved.ok){writeAccountError($('account-add-error'),saved.error);return}
 if(pendingCryptoBindingConfig&&saved.uid){
  LedgerLiveFx.saveBinding(saved.uid,pendingCryptoBindingConfig);
  pendingCryptoBindingConfig=null;
 }
 if(type==='LIABILITY'&&window.LedgerEnhancements){
  try{window.LedgerEnhancements.saveAccountCycle(saved.uid)}
  catch(error){
   accountBeingEdited={id:saved.id,uid:saved.uid,book:ledgerView.summary.plans.book};
   $('account-edit-delete').hidden=false;
   $('account-add-title').textContent='编辑账户';
   refresh(true);
   writeAccountError($('account-add-error'),'账户已保存，账期未保存：'+error.message);
   return;
  }
 }
 refresh();closeAccountAdd(true);notify(context?'账户已保存':'已保存');
};

$('account-edit-delete').onclick=()=>{
 const context=accountBeingEdited;
 if(!context)return;
 showSheet('删除这个账户？',LedgerThemes.overlay("delete-account"));
 $('cancel-account-delete').onclick=()=>closeSheet();
 $('confirm-delete-account').onclick=()=>{
  if(!accountStillCurrent(context)){notify('账户已变化，请重新打开');return}
  const result=JSON.parse(native.deleteAccount(context.id));
  if(!result.ok){notify(result.error||'删除失败');return}
  LedgerLiveFx.clearBinding(context.uid);
  refresh();closeAccountAdd();notify('账户已删除');
 };
};

function openAccountBalance(id){
 const account=accounts.find(item=>item.id===id),book=ledgerView?.summary?.plans?.book;
 if(!account||!book){notify('无法读取当前账户，请重新打开');return}
 const debt=account.type==='LIABILITY',group=accountAssetGroup(account);
 let previous=account.amountCents;
 let balanceSyncResult=null;
 let syncedNoteOverride=null;
 showSheet(account.name,LedgerThemes.overlay("account-balance",{debt,money,previous,account,escapeText,assetAmount,assetsHidden}),'account-balance');
 $('sheet-title').innerHTML=LedgerThemes.component("asset-account-editor-open-account-balance",{escapeText,account,group,accountSymbol});
 $('balance-account-settings').onclick=()=>{
  const current=accounts.find(item=>item.id===id&&item.uid===account.uid);
  if(ledgerView?.summary?.plans?.book!==book||!current){
   writeAccountError($('account-balance-error'),'账户已变化，请重新打开');
   return;
  }
  openAccountForm(current);
 };
 const original=$('account-balance-original'),difference=$('account-balance-difference'),input=$('account-balance-amount');
 const showDifference=cents=>{
  original.textContent='¥'+money(previous);
  const delta=cents===undefined||Number.isNaN(cents)?null:cents-previous;
  if(delta===null){
   difference.textContent='—';
   difference.classList.remove('positive','negative');
   return;
  }
  if(delta===0&&LedgerThemes.isExtended()){
   difference.textContent='核对无变化';
   difference.classList.remove('positive','negative');
   return;
  }
  difference.textContent=`${delta<0?'-':delta>0?'+':''}¥${money(Math.abs(delta))}`;
  const isGood=debt?delta<0:delta>0;
  const isBad=debt?delta>0:delta<0;
  difference.classList.toggle('positive',isGood);
  difference.classList.toggle('negative',isBad);
 };
 const field=bindAccountAmount(input,$('account-balance-amount-error'),showDifference);
 const parsedNote=parseFxNote(account.description);
 const balanceFx=bindFxConverter({
  toggle:$('balance-fx-toggle'),
  panel:$('balance-fx-panel'),
  currency:$('balance-fx-currency'),
  qty:$('balance-fx-qty'),
  rate:$('balance-fx-rate'),
  hint:$('balance-fx-hint'),
  amountInput:input,
  amountField:field,
 });
 LedgerLiveFx.refresh(false);
 if(parsedNote.fx)balanceFx.openWith(parsedNote.fx);
 else if(accountPreferredFx(account.kind)){
  const pref=accountPreferredFx(account.kind);
  $('balance-fx-currency').value=pref;
  $('balance-fx-rate').value=formatPlainRate(LedgerLiveFx.rateFor(pref));
 }
 const renderBalanceCryptoBar=()=>{
  LedgerLiveFx.mountCryptoSyncBar({
   barEl:$('balance-crypto-sync-bar'),
   kind:account.kind,
   accountUid:account.uid,
   sessionResult:balanceSyncResult,
   onApplyValuation:res=>{
    balanceSyncResult=res;
    input.value=money(res.totalCnyCents);
    field.reset();
    if(res.singleFx&&res.singleFx.code){
     syncedNoteOverride=null;
     balanceFx.openWith({code:res.singleFx.code,qty:res.singleFx.qty,rate:res.singleFx.rate},{useLiveRate:true});
    }else{
     balanceFx.reset();
     syncedNoteOverride=res.summaryNote||'';
    }
    renderBalanceCryptoBar();
   },
   onSessionClear:()=>{
    balanceSyncResult=null;
    syncedNoteOverride=null;
   },
  });
 };
 renderBalanceCryptoBar();
 field.reset();
 window.LedgerAssetCfo?.renderAccountTimeline(account);
 $('account-balance-form').onsubmit=event=>{
  event.preventDefault();
  const result=field.validate();
  if(!result)return;
  const nextDescription=syncedNoteOverride
   ?composeFxNote(parsedNote.userNote,syncedNoteOverride)
   :balanceFx.compose(parsedNote.userNote);
  const payload={id,uid:account.uid,book,expectedCents:previous,amount:result.amount};
  if(nextDescription!==account.description)payload.description=nextDescription;
  const saved=JSON.parse(native.updateAccountBalance(JSON.stringify(payload)));
  if(!saved.ok){
   if('currentCents' in saved){previous=saved.currentCents;showDifference(result.cents)}
   writeAccountError($('account-balance-error'),saved.error);
   return;
  }
  refresh();drawAssets();closeSheet();notify('已保存');
 };
}
