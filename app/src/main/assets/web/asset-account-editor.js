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
  if(message)input.setAttribute('aria-describedby',error.id);else input.removeAttribute('aria-describedby');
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

const FX_STORAGE_KEY='ledger.fxRates.v1';
const FX_NOTE_RE=/(?:^|\s*·\s*)(\d+(?:,\d{3})*(?:\.\d{1,6})?)\s*(USDT|USD|HKD|EUR|JPY|GBP|SGD)\s*@\s*(\d+(?:\.\d{1,6})?)\s*$/i;

function loadFxRates(){
 const base=Object.fromEntries(FX_CURRENCIES.map(c=>[c.code,c.rate]));
 try{
  const saved=JSON.parse(localStorage.getItem(FX_STORAGE_KEY)||'{}');
  for(const [k,v] of Object.entries(saved)){
   const num=Number(v);
   if(k in base&&Number.isFinite(num)&&num>0&&num<=1_000_000)base[k]=num;
  }
 }catch(_){}
 return base;
}

function saveFxRate(code,rate){
 const num=Number(rate);
 if(!Number.isFinite(num)||num<=0||num>1_000_000)return;
 try{
  const next=loadFxRates();next[code]=num;
  localStorage.setItem(FX_STORAGE_KEY,JSON.stringify(next));
 }catch(_){}
}

function parseFxNote(description=''){
 const raw=String(description||'').trim();
 const m=FX_NOTE_RE.exec(raw);
 if(!m)return {userNote:raw,fx:null};
 const prefix=raw.slice(0,m.index).trim();
 return {
  userNote:prefix,
  fx:{qty:m[1].replaceAll(',',''),code:m[2].toUpperCase(),rate:m[3]},
 };
}

function formatFxQty(numStr){
 const [intPart,decPart]=numStr.split('.');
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

function parsePositiveDecimal(raw,maxDecimals=6){
 const text=String(raw||'').trim().replaceAll(',','');
 if(!text)return null;
 const re=new RegExp(`^\\d+(?:\\.\\d{1,${maxDecimals}})?$`);
 if(!re.test(text))return NaN;
 return Number(text);
}

function bindFxConverter({toggle,panel,currency,qty,rate,hint,amountInput,amountField}){
 if(!toggle||!panel||!currency||!qty||!rate)return {
  openWith(){},autoSuggest(){},reset(){},compose(n){return String(n||'').trim()},
 };
 let open=false,autoOpened=false,lastComputedCents=null;
 const populateCurrencies=()=>{
  const rates=loadFxRates();
  currency.innerHTML=FX_CURRENCIES.map(item=>
   `<option value="${item.code}" data-sub="${escapeText(item.sub)}" data-rate="${rates[item.code]}">${escapeText(item.label)}</option>`
  ).join('');
 };
 populateCurrencies();

 const setOpen=(next,isAuto=false)=>{
  open=next;autoOpened=next&&isAuto;
  panel.hidden=!open;
  toggle.setAttribute('aria-pressed',String(open));
 };

 const compute=()=>{
  const code=currency.value||'USDT';
  const q=parsePositiveDecimal(qty.value,6);
  const r=parsePositiveDecimal(rate.value,6);
  if(q===null||r===null){
   if(hint)hint.textContent=`输入 ${code} 数量与汇率，自动折算人民币并同步备注`;
   return;
  }
  if(Number.isNaN(q)||Number.isNaN(r)||r<=0){
   if(hint)hint.textContent='请输入有效的正数数量与汇率';
   return;
  }
  saveFxRate(code,r);
  const cents=Math.round(q*r*100);
  if(cents>99_999_999_999){
   if(hint)hint.textContent='折算后人民币金额过大';
   return;
  }
  lastComputedCents=cents;
  amountInput.value=money(cents);
  amountField.reset();
  if(hint){
   const tag=`${formatFxQty(String(q))} ${code} @ ${r}`;
   hint.textContent=`≈ ¥${money(cents)}（保存时记入备注：${tag}）`;
  }
 };

 toggle.onclick=()=>{
  setOpen(!open,false);
  if(open){
   if(!rate.value)rate.value=String(loadFxRates()[currency.value||'USDT']||7.25);
   qty.focus();
  }
 };
 currency.onchange=()=>{
  autoOpened=false;
  rate.value=String(loadFxRates()[currency.value]||7.25);
  compute();
 };
 qty.oninput=()=>{autoOpened=false;compute()};
 rate.oninput=()=>{autoOpened=false;compute()};
 amountInput.addEventListener('input',()=>{
  const parsed=parseAccountAmount(amountInput.value);
  if(!parsed.error&&parsed.cents!==lastComputedCents)lastComputedCents=null;
 });

 return {
  reset(){
   populateCurrencies();
   qty.value='';
   currency.value='USDT';
   rate.value=String(loadFxRates().USDT);
   lastComputedCents=null;
   if(hint)hint.textContent='输入数量与参考汇率，自动折算人民币并同步备注';
   setOpen(false,false);
  },
  openWith(fx){
   populateCurrencies();
   if(!fx){this.reset();return}
   currency.value=FX_CURRENCIES.some(c=>c.code===fx.code)?fx.code:'USDT';
   qty.value=fx.qty;
   rate.value=fx.rate||String(loadFxRates()[currency.value]);
   setOpen(true,false);
   const q=parsePositiveDecimal(qty.value,6),r=parsePositiveDecimal(rate.value,6);
   if(q!==null&&!Number.isNaN(q)&&r!==null&&!Number.isNaN(r)){
    lastComputedCents=Math.round(q*r*100);
    if(hint)hint.textContent=`已识别备注持仓：${formatFxQty(String(q))} ${currency.value} @ ${r}`;
   }
  },
  autoSuggest(preferredCode){
   if(preferredCode){
    if(!open&&!amountInput.value.trim()){
     populateCurrencies();
     currency.value=preferredCode;
     rate.value=String(loadFxRates()[preferredCode]||7.25);
     if(hint)hint.textContent=`输入 ${preferredCode} 数量与汇率，自动折算人民币并同步备注`;
     setOpen(true,true);
    }else if(open&&autoOpened&&!qty.value.trim()){
     currency.value=preferredCode;
     rate.value=String(loadFxRates()[preferredCode]||7.25);
     if(hint)hint.textContent=`输入 ${preferredCode} 数量与汇率，自动折算人民币并同步备注`;
    }
   }else if(open&&autoOpened&&!qty.value.trim()){
    setOpen(false,false);
   }
  },
  compose(userNote){
   if(!open)return composeFxNote(userNote,'');
   const q=parsePositiveDecimal(qty.value,6),r=parsePositiveDecimal(rate.value,6);
   const current=parseAccountAmount(amountInput.value);
   if(q===null||r===null||Number.isNaN(q)||Number.isNaN(r)||r<=0||current.error)return composeFxNote(userNote,'');
   if(lastComputedCents!==null&&current.cents!==lastComputedCents)return composeFxNote(userNote,'');
   const code=currency.value||'USDT';
   return composeFxNote(userNote,`${formatFxQty(String(q))} ${code} @ ${r}`);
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

window.LedgerAccountFx={parseAccountAmount,bindAccountAmount,writeAccountError,loadFxRates,saveFxRate,parseFxNote,composeFxNote,bindFxConverter,defaultAccountBucket,ACCOUNT_BUCKET_META};

const accountAddForm=$('account-add-form');
const accountAddAmount=bindAccountAmount($('account-add-amount'),$('account-add-amount-error'));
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

let accountBeingEdited=null,previousAutoName='',renderedAccountType='',accountReturnPage='assets';
let selectedAccountBucket='LIQUID',accountBucketCustomized=false;

function syncAccountBucketUi(){
 const row=$('account-bucket-row'),desc=$('account-bucket-desc'),pills=$('account-bucket-pills');
 if(!row||!pills)return;
 const isAsset=currentAccountType()!=='LIABILITY';
 row.hidden=!isAsset;
 if(!isAsset)return;
 const valid=['LIQUID','STEADY','GROWTH','RESERVE'].includes(selectedAccountBucket)?selectedAccountBucket:'LIQUID';
 selectedAccountBucket=valid;
 if(desc)desc.textContent=ACCOUNT_BUCKET_META[valid]?.desc||'';
 pills.querySelectorAll('[data-bucket]').forEach(btn=>{
  btn.setAttribute('aria-pressed',String(btn.dataset.bucket===valid));
 });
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

function updateAccountAddFields(event){
 const type=currentAccountType();
 const targetName=event?.target?.name||'';
 if(targetName==='account-type'||renderedAccountType!==type){
  renderAccountKindGrid(type,type==='LIABILITY'?'credit':'bank');
  populatePlatformSelect(type,currentAccountChannel());
 }else if(targetName==='account-kind'){
  populatePlatformSelect(type,currentAccountChannel());
 }
 const kind=selectedAccountKind();
 if(type==='ASSET'&&!accountBucketCustomized){
  selectedAccountBucket=defaultAccountBucket(kind,'ASSET');
 }
 syncAccountBucketUi();
 const defTitle=defaultAccountTitle(kind,type);
 $('account-add-amount-label').textContent=type==='LIABILITY'?'当前欠款金额':'当前账户余额';
 const nameInput=$('account-add-name');
 if(!accountBeingEdited){
  nameInput.placeholder=`选填（默认：${defTitle}）`;
  accountAddFx.autoSuggest(accountPreferredFx(kind));
  return;
 }
 nameInput.placeholder='留空使用'+defTitle;
 if(targetName==='account-type'||targetName==='account-kind'||event?.target?.id==='account-add-bank'){
  if(!nameInput.value.trim()||nameInput.value===previousAutoName)nameInput.value=defTitle;
  previousAutoName=defTitle;
 }
}

function openAccountForm(account=null,returnTo=null){
 accountReturnPage=returnTo||(page==='home'?'home':'assets');
 accountBeingEdited=account?{id:account.id,uid:account.uid,book:ledgerView?.summary?.plans?.book}:null;
 accountAddForm.reset();
 $('account-add-title').textContent=account?'编辑账户':'添加账户';
 if(accountPhotoImport)accountPhotoImport.hidden=!!account;
 $('account-edit-delete').hidden=!account;
 const type=account?.type||'ASSET';
 accountAddForm.elements['account-type'].value=type;
 const channel=account?accountChannelFor(account.kind,type):'bank';
 renderAccountKindGrid(type,channel);
 const preferredPlatform=account
  ?(account.type==='LIABILITY'&&account.kind==='alipay'?'dbt_huabei':account.kind)
  :'';
 populatePlatformSelect(type,channel,preferredPlatform);
 accountAddFx.reset();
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
 accountAddForm.querySelector('.account-add-body').scrollTop=0;
 $('account-add-title').focus({preventScroll:true});
}

function openAccountAdd(returnTo=null){openAccountForm(null,returnTo)}

function closeAccountAdd(saved=false){
 const previous=accountBeingEdited,dest=!saved&&accountReturnPage==='home'?'home':'assets';
 accountBeingEdited=null;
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
  refresh();closeAccountAdd();notify('账户已删除');
 };
};

function openAccountBalance(id){
 const account=accounts.find(item=>item.id===id),book=ledgerView?.summary?.plans?.book;
 if(!account||!book){notify('无法读取当前账户，请重新打开');return}
 const debt=account.type==='LIABILITY',group=accountAssetGroup(account);
 let previous=account.amountCents;
 showSheet(account.name,LedgerThemes.overlay("account-balance",{debt,money,previous}),'account-balance');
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
  const delta=cents===undefined?null:cents-previous;
  difference.textContent=delta===null?'—':`${delta<0?'-':delta>0?'+':''}¥${money(Math.abs(delta))}`;
  difference.classList.toggle('positive',!debt&&delta>0);
 };
 const field=bindAccountAmount(input,$('account-balance-amount-error'),showDifference);
 const parsedNote=parseFxNote(account.description);
 const balanceFx=bindFxConverter({
  toggle:$('balance-fx-toggle'),
  panel:$('balance-fx-panel'),
  currency:$('balance-fx-currency'),
  qty:$('balance-fx-qty'),
  rate:$('balance-fx-rate'),
  amountInput:input,
  amountField:field,
 });
 if(parsedNote.fx)balanceFx.openWith(parsedNote.fx);
 else if(accountPreferredFx(account.kind)){
  const pref=accountPreferredFx(account.kind);
  $('balance-fx-currency').value=pref;
  $('balance-fx-rate').value=String(loadFxRates()[pref]||7.25);
 }
 field.reset();
 window.LedgerAssetCfo?.renderAccountTimeline(account);
 $('account-balance-form').onsubmit=event=>{
  event.preventDefault();
  const result=field.validate();
  if(!result)return;
  const nextDescription=balanceFx.compose(parsedNote.userNote);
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
