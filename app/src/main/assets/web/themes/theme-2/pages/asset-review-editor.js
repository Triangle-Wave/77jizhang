'use strict';

const ThemeTwoAssetReviewPage = assets => `
 <section id="asset-review-editor" class="screen app" aria-labelledby="asset-review-title">
  <header class="account-add-header">
   <button id="asset-review-back" type="button" aria-label="返回识别结果"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
   <h1 id="asset-review-title" tabindex="-1">核对账户</h1>
   <span id="asset-review-progress"></span>
  </header>
  <form id="asset-review-form" method="post" aria-labelledby="asset-review-title" novalidate>
   <div class="account-add-body">
    ${LedgerThemes.picker("account-asset-kind")}
    <div class="account-add-card">
     <fieldset class="account-kind-options">
      <legend class="sr-only">账户渠道</legend>
      <div id="asset-review-kinds"></div>
     </fieldset>
     <label class="account-add-row" id="asset-review-bank-row" hidden><span id="asset-review-bank-label">选择银行</span>
      <span class="account-bank-choice asset-review-bank-choice">
       <img id="asset-review-bank-icon" class="account-bank-logo" alt="" hidden/>
       <select id="asset-review-bank" name="bank"></select>
       <svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg>
      </span>
     </label>
     <label class="account-add-row"><span>账户名称</span><input id="asset-review-name" type="text" name="name" maxlength="40" placeholder="选填" autocomplete="off"/></label>
    </div>
    <div class="account-add-card account-add-balance-card">
     <button id="asset-review-source" type="button">
      <img id="asset-review-photo" alt=""/><span>原图</span>
      <span class="asset-review-source-link">查看原图 <svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></span>
     </button>
     <div class="account-add-balance-head"><label id="asset-review-amount-label" for="asset-review-amount">当前账户余额</label><button type="button" id="review-fx-toggle" class="account-fx-toggle" aria-pressed="false">实时汇率/币价</button></div>
     <div id="review-fx-panel" class="account-fx-panel" hidden>
      <div class="account-fx-row is-live-fx">
       <span class="account-fx-currency-wrap"><select id="review-fx-currency" aria-label="计价币种"></select></span>
       <input type="text" id="review-fx-qty" inputmode="decimal" maxlength="24" placeholder="输入持仓数量，自动折算 ¥" autocomplete="off" aria-label="原币数量"/>
      </div>
      <div class="account-fx-live-bar" id="review-fx-live-bar">
       <span class="account-fx-quote" id="review-fx-quote"><i class="account-fx-dot" aria-hidden="true"></i><span>实时行情准备就绪</span></span>
       <div class="account-fx-actions">
        <button type="button" class="account-fx-refresh" id="review-fx-refresh" aria-label="刷新实时行情">↻ 刷新</button>
        <button type="button" class="account-fx-adjust-btn" id="review-fx-adjust-btn" aria-expanded="false">微调单价</button>
       </div>
      </div>
      <div class="account-fx-override-row" id="review-fx-override-row" hidden>
       <label for="review-fx-rate">自定义单价 (¥)</label>
       <input type="text" id="review-fx-rate" inputmode="decimal" maxlength="16" placeholder="汇率/单价" autocomplete="off" aria-label="折算汇率"/>
       <button type="button" class="account-fx-reset-live" id="review-fx-reset-live" hidden>恢复实时</button>
      </div>
      <p id="review-fx-hint" class="account-fx-hint">只填数量即可按实时汇率/币价自动折算人民币</p>
     </div>
     <div class="account-money-field asset-review-money">
      <span aria-hidden="true">¥</span><input id="asset-review-amount" name="amount" type="text" inputmode="decimal" enterkeyhint="done" required maxlength="32" placeholder="输入金额" autocomplete="off"/>
      <label class="asset-review-amount-pencil" for="asset-review-amount" aria-hidden="true"><i class="fa-solid fa-pencil"></i></label>
     </div>
     <p id="asset-review-amount-error" class="account-edit-error" role="alert" hidden></p>
     <fieldset id="asset-review-candidates" hidden>
      <legend class="sr-only">金额候选</legend><div id="asset-review-amount-options"></div>
     </fieldset>
    </div>
    <p id="asset-review-error" class="account-edit-error" role="alert" hidden></p>
   </div>
   <footer class="account-add-footer asset-review-footer">
    <button id="asset-review-next" type="button" hidden>下一条待补全 <svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
    <button id="asset-review-save" type="submit" class="account-edit-submit">保存修改</button>
   </footer>
  </form>
 </section>`;

window.ThemeTwoAssetReview = (() => {
 const pageId = 'asset-review-editor';
 const batchPage = 'screenshot-review';
 const listScroll = () => $(batchPage).querySelector('.shot-scroll');
 let handlers, entry, amountField, reviewFx, baseline, listTop, listItem, renderedType = '';
 const form = () => $('asset-review-form');
 const input = () => $('asset-review-amount');
 const currentRow = () => handlers.state().items.find(row => row.id === entry);
 const type = () => form().elements['account-type'].value || 'ASSET';
 const channel = () => form().elements['account-kind']?.value || '';
 const selectedPlatform = () => $('asset-review-bank').value;

 function resolvedKind() {
  const ch = channel();
  if (!ch) return '';
  const options = accountPlatformOptions(ch, type());
  return options.length ? selectedPlatform() : ch;
 }

 function fields() {
  const value = input().value.trim();
  const checked = $('asset-review-amount-options').querySelector('input:checked');
  return {
   name: $('asset-review-name').value.trim(),
   type: type(), kind: resolvedKind(),
   amount: parseAccountAmount(value).amount ?? value,
   candidateChoice: checked ? Number(checked.value) : null,
  };
 }

 function nextPending() {
  const items = handlers.state().items;
  const start = items.findIndex(row => row.id === entry);
  return items.slice(start + 1).concat(items.slice(0, start)).find(row => row.editable && !row.selectable);
 }

 function sync() {
  const items = handlers.state().items;
  const position = items.findIndex(row => row.id === entry) + 1;
  const progress = $('asset-review-progress');
  progress.textContent = `${position} / ${items.length}`;
  progress.setAttribute('aria-label', `第 ${position} 张，共 ${items.length} 张`);
  $('asset-review-next').hidden = !nextPending();
 }

 function syncSave() {
  const data = fields();
  $('asset-review-save').disabled = !data.type || !data.kind || !data.amount;
 }

 function renderKinds(targetType, selectedCh) {
  const activeType = targetType || 'ASSET';
  renderedType = activeType;
  const list = ACCOUNT_CHANNELS[activeType] || ACCOUNT_CHANNELS.ASSET;
  $('asset-review-kinds').dataset.accountType = activeType;
  $('asset-review-kinds').innerHTML = list.map(item =>
   LedgerThemes.picker("account-kind-option", { kind: item.kind, accountSymbol, label: item.label, checked: item.kind === selectedCh })
  ).join('');
 }

 function populatePlatform(preferred = '') {
  const activeType = type(), ch = channel();
  const options = ch ? accountPlatformOptions(ch, activeType) : [];
  const row = $('asset-review-bank-row'), select = $('asset-review-bank'), label = $('asset-review-bank-label');
  const img = $('asset-review-bank-icon');
  if (!options.length) {
   row.hidden = true;
   select.disabled = true;
   img.hidden = true;
   img.removeAttribute('src');
   return;
  }
  const meta = (ACCOUNT_CHANNELS[activeType] || []).find(item => item.kind === ch);
  if (label) label.textContent = meta?.pickerLabel || '选择平台';
  select.innerHTML = options.map(bank =>
   LedgerThemes.picker("account-bank-option", { escapeText, bank })).join('');
  const chosen = options.some(item => item.kind === preferred) ? preferred : options[0].kind;
  row.hidden = false;
  select.disabled = false;
  select.value = chosen;
  syncBankLogo();
 }

 function syncBankLogo() {
  const bank = accountBank(selectedPlatform());
  const img = $('asset-review-bank-icon');
  img.hidden = !bank?.icon;
  if (bank?.icon && img.getAttribute('src') !== bank.icon) img.src = bank.icon;
  else if (!bank?.icon) img.removeAttribute('src');
 }

 function renderCandidates(choice = null) {
  $('asset-review-amount-label').textContent = { ASSET: '当前账户余额', LIABILITY: '当前欠款金额' }[type()] || '金额';
  const sameType = currentRow().candidates.map((candidate, i) => ({ candidate, i }))
   .filter(({ candidate }) => candidate.type === type());
  $('asset-review-candidates').hidden = sameType.length < 2;
  $('asset-review-amount-options').innerHTML = sameType.length < 2 ? '' : sameType.map(({ candidate, i }) => `
   <label class="asset-review-candidate">
    <input type="radio" name="amount-candidate" value="${i}" ${i === choice ? 'checked' : ''}/>
    <span class="asset-review-selection" aria-hidden="true"><i class="fa-solid fa-check"></i></span>
    <span>${escapeText(candidate.label)}</span><b>¥${money(candidate.amount)}</b>
   </label>`).join('');
 }

 function open(row) {
  if (page !== pageId) {
   listTop = listScroll().scrollTop;
   listItem = row.id;
  }
  entry = row.id;
  const rowType = row.type || 'ASSET';
  for (const option of form().elements['account-type']) option.checked = option.value === row.type;
  const ch = row.kind ? accountChannelFor(row.kind, rowType) : '';
  renderKinds(rowType, ch);
  populatePlatform(row.kind || '');
  $('asset-review-name').value = row.name;
  input().value = row.amount == null ? '' : money(row.amount);
  writeAccountError($('asset-review-error'));
  amountField = bindAccountAmount(input(), $('asset-review-amount-error'), syncSave);
  reviewFx = window.LedgerAccountFx?.bindFxConverter({
   toggle: $('review-fx-toggle'),
   panel: $('review-fx-panel'),
   currency: $('review-fx-currency'),
   qty: $('review-fx-qty'),
   rate: $('review-fx-rate'),
   hint: $('review-fx-hint'),
   amountInput: input(),
   amountField,
  });
  reviewFx?.reset();
  if (row.kind && row.amount == null) reviewFx?.autoSuggest(accountPreferredFx(row.kind));
  amountField.reset();
  $('asset-review-source').hidden = !row.hasImage;
  if (row.hasImage) $('asset-review-photo').src = handlers.imageUrl(row);
  else $('asset-review-photo').removeAttribute('src');
  renderCandidates(row.candidateChoice);
  sync();
  syncSave();
  baseline = JSON.stringify(fields());
  if (page !== pageId) go(pageId, null, false);
  form().querySelector('.account-add-body').scrollTop = 0;
  $('asset-review-title').focus({ preventScroll: true });
 }

 function clear() {
  entry = null;
  $('asset-review-photo').removeAttribute('src');
  $('asset-review-amount-options').replaceChildren();
  $('asset-review-name').value = '';
  input().value = '';
 }

 function returnToList() {
  clear();
  go(batchPage, null, false);
  listScroll().scrollTop = listTop;
  ($('shot-edit-' + listItem) || $('shot-title')).focus({ preventScroll: true });
 }

 function save() {
  const data = fields();
  const error = $('asset-review-error');
  writeAccountError(error);
  if (!data.type || !data.kind) {
   writeAccountError(error, data.type ? '请选择账户渠道' : '请选择资产或负债');
   form().elements[data.type ? 'account-kind' : 'account-type'][0].focus();
   return false;
  }
  const amount = amountField.validate();
  if (!amount) return false;
  return handlers.save({ ...data, id: entry, amount: amount.amount }, message => writeAccountError(error, message));
 }

 function beforeLeave(move, saveLabel) {
  const data = fields();
  if (JSON.stringify(data) === baseline) { move(); return; }
  const issue = !data.type ? '请选择资产或负债后再保存'
   : !data.kind ? '请选择账户渠道后再保存'
   : !data.amount ? (data.type === 'LIABILITY' ? '请填写欠款金额后再保存' : '请填写账户余额后再保存')
   : parseAccountAmount(data.amount).error;
  const actionId = issue ? 'asset-review-stay' : 'asset-review-save-leave';
  showSheet('有未保存的修改', `
   ${issue ? `<p id="asset-review-leave-message">${escapeText(issue)}</p>` : ''}
   <div class="sheet-actions">
    <button type="button" id="asset-review-discard">放弃修改</button>
    <button type="button" id="${actionId}" class="primary" autofocus${issue ? ' aria-describedby="asset-review-leave-message"' : ''}>${issue ? '继续编辑' : saveLabel}</button>
   </div>`, 'account-review');
  $('sheet-title').insertAdjacentHTML('afterbegin', '<span class="asset-review-leave-icon" aria-hidden="true"><i class="fa-solid fa-pencil"></i></span>');
  $('asset-review-discard').onclick = () => { closeSheet(false); move(); };
  $(actionId).onclick = () => {
   closeSheet(false);
   if (!issue && save()) move();
  };
 }

 function back() {
  beforeLeave(returnToList, '保存并返回');
  return true;
 }

 function bind(actions) {
  handlers = actions;
  $('asset-review-back').onclick = back;
  $('asset-review-source').onclick = () => handlers.showOriginal(currentRow());
  $('asset-review-next').onclick = () => {
   const next = nextPending();
   if (next) beforeLeave(() => open(next), '保存并继续');
  };
  form().oninput = event => {
   writeAccountError($('asset-review-error'));
   if (event.target === input()) {
    const checked = $('asset-review-amount-options').querySelector('input:checked');
    if (checked) checked.checked = false;
   }
   syncSave();
  };
  form().onchange = event => {
   const name = event.target.name;
   if (name === 'account-type') {
    const nextType = type();
    if (renderedType !== nextType) renderKinds(nextType, nextType === 'LIABILITY' ? 'credit' : 'bank');
    populatePlatform();
    renderCandidates();
   } else if (name === 'account-kind') {
    populatePlatform();
   } else if (name === 'bank') {
    syncBankLogo();
   }
   if (name === 'account-type' || name === 'account-kind' || name === 'bank') {
    const k = resolvedKind();
    if (k) reviewFx?.autoSuggest(accountPreferredFx(k));
   }
   if (name === 'amount-candidate') {
    input().value = money(currentRow().candidates[Number(event.target.value)].amount);
    amountField.reset();
   }
   syncSave();
  };
  form().onsubmit = event => { event.preventDefault(); if (save()) returnToList(); };
 }

 return { pageId, bind, open, back, sync, clear };
})();
