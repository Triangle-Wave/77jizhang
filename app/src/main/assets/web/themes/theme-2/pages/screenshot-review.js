'use strict';

const ThemeTwoScreenshotReviewPage = assets => `
 <section id="screenshot-review" class="screen" aria-labelledby="shot-title">
  <header class="shot-header">
   <button type="button" id="shot-back" aria-label="返回"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
   <h1 id="shot-title" tabindex="-1">截图识别确认</h1>
   <button type="button" id="shot-add"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#plus"/></svg>继续传图</button>
  </header>
  <form id="shot-form" method="post" aria-labelledby="shot-title">
   <div class="shot-scroll">
    <div class="shot-paper shot-evidence">
     <button id="shot-gallery" type="button">
      <span class="shot-thumbnail" aria-hidden="true"><img id="shot-cover" alt="" hidden/><i class="fa-regular fa-image" aria-hidden="true"></i></span>
      <span class="shot-summary"><strong id="shot-processed"></strong><span id="shot-counts" role="status"></span></span>
      <span class="shot-gallery-link">查看原图 <svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></span>
     </button>
     <label id="shot-keep-label" class="shot-keep-label" for="shot-keep">保留原图作为账单凭证
      <input id="shot-keep" name="keepScreenshot" type="checkbox" role="switch" checked/>
     </label>
    </div>
    <div class="shot-list-heading">
     <h2 id="shot-results-title">识别结果 <span id="shot-selected"></span></h2>
     <span id="shot-results-help">点击分类可快改</span>
    </div>
    <p id="shot-error" class="shot-error" role="alert" hidden></p>
    <ul id="shot-results" class="shot-paper" aria-labelledby="shot-results-title"></ul>
   </div>
   <footer class="shot-footer">
    <div class="shot-totals" role="status"><span id="shot-total-count"></span><strong id="shot-total"></strong></div>
    <button id="shot-commit" type="submit" disabled>确认导入</button>
   </footer>
  </form>
 </section>`;

window.ThemeTwoScreenshotReview = (() => {
 const screen = () => $('screenshot-review');
 const pageId = 'screenshot-review';
 let state = null, origin = null, images = [], imageIndex = 0;
 const assetMode = () => state?.mode === 'asset';
 const icon = id => `<svg class="budget-icon" aria-hidden="true"><use href="${LedgerThemes.asset('budget-icons.svg')}#${id}"/></svg>`;
 const imageUrl = row => `https://appassets.androidplatform.net/${assetMode() ? 'asset-image-review' : 'screenshot-review'}/${state.batch}/${row.id}.jpg`;
 const shortDate = at => {
  const value = localTime(at);
  return `${Number(value.slice(5, 7))}月${Number(value.slice(8, 10))}日 ${value.slice(11)}`;
 };
 const amountText = row => row.amount == null ? '—' :
  `${row.direction === 'INCOME' ? '+' : row.direction === 'EXPENSE' ? '-' : ''}¥${money(row.amount)}`;
 const mainLabel = row => row.merchant || (row.status === 'failed' ? '未识别到有效账单' : row.status === 'skipped' ? '已跳过' :
  row.status === 'working' ? '正在识别…' : row.status === 'queued' ? '等待识别' : '待补全商户');
 const sourceNames = { MANUAL: '手动记账', IMAGE: '截图导入', OCR: '截图识别', SMS: '短信记账', NOTIFICATION: '通知记账' };
 const matchText = comparison => [
  comparison.at == null ? '' : shortDate(comparison.at),
  sourceNames[comparison.source] || '',
  comparison.merchant,
  comparison.amount == null ? '' : amountText(comparison),
 ].filter(Boolean).join(' · ');

 function bridge(action, data = {}, asset = assetMode()) {
  const payload = JSON.stringify({ batch: state?.batch, ...data });
  const reply = JSON.parse(asset ? native.assetImageReview(action, payload) : native.screenshotReview(action, payload));
  if (!reply.ok) throw Error(reply.error);
  return reply;
 }
 function apply(action, data, showError = notify) {
  try { receive(bridge(action, data)); return true; }
  catch (error) { showError(error.message); return false; }
 }

 function rowChoice(row, label) {
  return `<label class="shot-check" for="shot-check-${row.id}">
   <input id="shot-check-${row.id}" name="selected" value="${row.id}" type="checkbox" data-shot-select="${row.id}" ${row.selected ? 'checked' : ''} ${!row.selectable || state.committing ? 'disabled' : ''}/>
   <span aria-hidden="true"></span><span class="sr-only">选择${label}</span>
  </label>`;
 }

 function rowHtml(row) {
  const label = escapeText(mainLabel(row));
  const category = escapeText(row.category || '分类');
  const dark = row.status === 'possible' && !row.selected || ['duplicate','skipped','failed'].includes(row.status);
  const stateCopy = {
   duplicate: '确切重复 · 已跳过', possible: row.selected ? '疑似重复 · 已核对' : '疑似重复 · 待核对',
   failed: '识别失败', skipped: '已跳过', review: '待核对', refund: '退款', refunded: '退款已更新',
  }[row.status];
  const glyph = row.category ? ThemeTwoCategoryIcons.icon(row.category, row.direction)
   : '<i class="fa-solid fa-receipt" aria-hidden="true"></i>';
  const tone = /咖啡|茶饮/.test(row.category + row.merchant) ? 'sand' : /教育|书/.test(row.category + row.merchant) ? 'blue' : 'peach';
  const categoryControl = row.editable && row.status !== 'possible' ?
   `<button id="shot-category-${row.id}" class="shot-category" type="button" data-shot-category="${row.id}" aria-label="修改${label}的分类">${category}${icon('chevron-down')}</button>` : '';
  let meta = escapeText(row.reason || (row.at == null ? row.source : `${shortDate(row.at)} · ${row.source}`));
  if (dark && row.comparison) {
   const match = row.comparison;
   const parts = [match.at == null ? '' : '与 ' + shortDate(match.at), sourceNames[match.source],
    match.amount == null ? '' : '（' + amountText(match) + '）', row.status === 'possible' ? '相近' : ''];
   meta = parts.filter(Boolean).map(piece => `<span class="shot-meta-piece">${escapeText(piece)}</span>`).join(' ');
  }
  const amount = row.editable && (row.status !== 'possible' || row.selected)
   ? `<button id="shot-edit-${row.id}" type="button" class="shot-amount" data-shot-edit="${row.id}" aria-label="编辑${label}">${amountText(row)} <i class="fa-solid fa-pencil" aria-hidden="true"></i></button>`
   : row.status === 'refund'
     ? `<button type="button" class="shot-refund" data-shot-refund="${row.id}">核对退款${icon('chevron-right')}</button>`
     : `<span class="shot-amount">${row.hasBill ? amountText(row) : ''}</span>`;
  return `<li class="shot-row${dark ? ' is-muted' : ''}" data-shot-row="${row.id}" data-shot-status="${row.status}">
    ${rowChoice(row, label)}<span class="shot-icon${row.category?' category-art':''}" data-tone="${tone}" aria-hidden="true">${glyph}</span>
    <div class="shot-row-copy"><div class="shot-row-title"><b>${label}</b>${categoryControl}${stateCopy ? `<span class="shot-state">${escapeText(stateCopy)}</span>` : ''}</div>
     <div class="shot-meta">${meta}</div></div>${amount}
   </li>`;
 }

 const channelLabel = kind => accountBank(kind)?.label || addAccountKinds[kind] || '';

 function accountRowHtml(row) {
  const channel = channelLabel(row.kind);
  const label = escapeText(row.name || channel || `图片 ${row.id}`);
  const type = row.type === 'LIABILITY' ? '负债' : row.type === 'ASSET' ? '资产' : '';
  const badge = { review: '待补全', failed: '读取失败', skipped: '已跳过' }[row.status] || type;
  const statusText = { working: '正在识别…', queued: '等待识别' }[row.status];
  const meta = [channel, row.reason || statusText].filter(Boolean).join(' · ');
  const amount = row.amount == null ? '—' : `¥${money(row.amount)}`;
  const edit = row.editable
   ? `<button id="shot-edit-${row.id}" type="button" class="shot-amount" data-shot-edit="${row.id}" aria-label="编辑${label}" ${state.committing ? 'disabled' : ''}>${amount} <i class="fa-solid fa-pencil" aria-hidden="true"></i></button>`
   : '';
  return `<li class="shot-row${['failed','skipped'].includes(row.status) ? ' is-muted' : ''}" data-shot-row="${row.id}" data-shot-status="${row.status}">
    ${rowChoice(row, label)}<span class="shot-icon" data-tone="${row.type === 'LIABILITY' ? 'sand' : 'blue'}" aria-hidden="true">${accountSymbol(row.kind)}</span>
    <div class="shot-row-copy"><div class="shot-row-title"><b>${label}</b>${badge ? `<span class="${row.selectable ? 'shot-category' : 'shot-state'}">${badge}</span>` : ''}</div>
     <div class="shot-meta">${escapeText(meta)}</div></div>${edit}
   </li>`;
 }

 function render() {
  const asset = assetMode();
  const rows = state.items;
  const parsed = rows.filter(row => asset ? row.selectable : row.hasBill).length;
  const selected = rows.filter(row => row.selected);
  const duplicate = rows.filter(row => row.status === 'possible').length;
  const skipped = rows.filter(row => row.status === 'duplicate' || row.status === 'skipped').length;
  const failed = rows.filter(row => row.status === 'failed').length;
  const first = rows.find(row => row.hasImage);
  const cover = $('shot-cover');
  cover.hidden = !first;
  if (first && cover.getAttribute('src') !== imageUrl(first)) cover.src = imageUrl(first);
  $('shot-gallery').disabled = !first;
  screen().dataset.reviewMode = asset ? 'asset' : 'bill';
  $('shot-title').textContent = asset ? '资产识别确认' : '截图识别确认';
  $('shot-results-help').textContent = asset ? '点击金额可编辑' : '点击分类可快改';
  $('shot-processed').textContent = asset
   ? (state.working ? `正在识别 ${rows.length} 张图片` : `已处理 ${rows.length} 张图片`)
   : (state.working ? `正在识别 ${rows.length} 张截图` : `已解析 ${parsed} 张支付截图`);
  const needsEdit = rows.filter(row => row.status === 'review').length;
  $('shot-counts').textContent = (asset ? [
   `${parsed} 个可导入`,
   needsEdit ? `${needsEdit} 个待补全` : '',
   skipped ? `跳过 ${skipped} 张` : '',
   failed ? `${failed} 张读取失败` : '',
  ] : [
   `共识别 ${parsed} 笔`,
   duplicate ? `${duplicate} 笔疑似重复` : '',
   skipped ? `跳过 ${skipped} 项` : '',
   failed ? `${failed} 张识别失败` : '',
  ]).filter(Boolean).join(' · ');
  $('shot-keep-label').hidden = asset;
  $('shot-keep').checked = !asset && state.keep;
  $('shot-keep').disabled = state.committing;
  $('shot-add').disabled = state.committing;
  $('shot-selected').textContent = `（已选 ${selected.length} ${asset ? '个' : '笔'}）`;
  $('shot-error').textContent = state.error;
  $('shot-error').hidden = !state.error;
  const list = $('shot-results'), focus = list.contains(document.activeElement) ? document.activeElement.id : '';
  list.innerHTML = rows.map(asset ? accountRowHtml : rowHtml).join('');
  if (focus) $(focus)?.focus({ preventScroll: true });
  const expense = selected.filter(row => row.direction === 'EXPENSE');
  const income = selected.filter(row => row.direction === 'INCOME');
  const sum = group => group.reduce((total, row) => total + row.amount, 0);
  $('shot-total-count').textContent = `合计导入 ${selected.length} ${asset ? '个账户' : '笔'}`;
  if (asset) {
   $('shot-total').innerHTML = [['ASSET', '资产'], ['LIABILITY', '负债']].map(([type, label]) => {
    const group = selected.filter(row => row.type === type);
    return group.length ? `<span>${label} ¥${money(sum(group))}</span>` : '';
   }).join('') || '—';
  } else {
   $('shot-total').innerHTML = expense.length && income.length
    ? `<span>支出 ¥${money(sum(expense))}</span><span>收入 ¥${money(sum(income))}</span>`
    : '¥ ' + money(sum(selected));
  }
  $('shot-commit').disabled = state.working || state.committing || !selected.length;
  $('shot-commit').textContent = state.committing ? '正在导入…' : `确认导入 (${selected.length})`;
 }

 function exit(saved = false) {
  const target = origin;
  origin = null;
  if (target?.asset) {
   go(saved ? 'assets' : 'account-add');
   $(saved ? 'add-account' : 'account-photo-import').focus({ preventScroll: true });
   return;
  }
  go(target?.page === pageId || !$(target?.page) ? 'ledger' : target.page, target?.detail ?? null);
 }
 function receive(next) {
  const asset = next.mode === 'asset';
  const modeChanged = state && asset !== assetMode();
  if (!screen() || (modeChanged && (state.active || !next.active)) ||
      (state && !modeChanged && next.revision <= state.revision)) return;
  const opening = next.active && (modeChanged || !state?.active || state.batch !== next.batch);
  const recentNotice = next.notice && next.notice !== state?.notice;
  state = next;
  const moveFocus = opening && page !== pageId;
  if (moveFocus) {
   if (!origin) origin = asset ? { page: 'account-add', asset: true } : { page, detail: expenseDetail };
   go(pageId);
   screen().querySelector('.shot-scroll').scrollTop = 0;
  }
  const editingAccount = page === window.ThemeTwoAssetReview.pageId;
  if (page !== pageId && !editingAccount) return;
  if (!next.active && !next.committing) {
   if (editingAccount) window.ThemeTwoAssetReview.clear();
   if (next.completed.length) { refresh(); notify(`已导入 ${next.completed.length} ${asset ? '个账户' : '笔'}`); }
   else if (recentNotice) notify(next.notice);
   exit(next.completed.length > 0);
   return;
  }
  render();
  if (editingAccount) window.ThemeTwoAssetReview.sync();
  if (moveFocus) $('shot-title').focus({ preventScroll: true });
  if (recentNotice) notify(next.notice);
 }
 function restore(value) {
  origin = value;
  const asset = value?.asset === true;
  const next = bridge('snapshot', {}, asset);
  if (next.active) {
   go(pageId, null, false);
   receive(next);
  } else {
   if (next.completed.length) notify(`已导入 ${next.completed.length} ${asset ? '个账户' : '笔'}`);
   exit(next.completed.length > 0);
  }
 }
 function back() {
  if (!state?.active) { exit(); return true; }
  if (state.committing) { notify('正在导入，请稍候'); return true; }
  showSheet('放弃本次导入？', '<div class="sheet-actions"><button type="button" id="shot-stay">继续核对</button><button type="button" id="shot-discard" class="danger">放弃本批</button></div>', pageId);
  $('shot-stay').onclick = () => closeSheet();
  $('shot-discard').onclick = () => apply('discard');
  return true;
 }

 function gallery(row = null) {
  images = row ? [row] : state.items.filter(row => row.hasImage);
  if (!images.length) return;
  imageIndex = 0;
  showSheet(assetMode() ? '原图' : '原始截图', `<img id="shot-original" class="capture-full" alt="${assetMode() ? '待核对的账户图片' : '待核对的支付截图'}"/>
   <p id="shot-original-error" class="sheet-copy" role="alert" hidden>无法读取这张截图</p>
   <div class="sheet-actions shot-gallery-controls" ${images.length === 1 ? 'hidden' : ''}>
    <button type="button" id="shot-before">上一张</button><span id="shot-image-position" role="status"></span>
    <button type="button" id="shot-after">下一张</button></div>`, pageId);
  $('sheet').classList.add('capture-viewer');
  const paint = () => {
   $('shot-original-error').hidden = true;
   $('shot-original').hidden = false;
   $('shot-original').src = imageUrl(images[imageIndex]);
   $('shot-image-position').textContent = `${imageIndex + 1} / ${images.length}`;
   $('shot-before').disabled = imageIndex === 0;
   $('shot-after').disabled = imageIndex === images.length - 1;
  };
  $('shot-original').onerror = () => { $('shot-original').hidden = true; $('shot-original-error').hidden = false; };
  $('shot-before').onclick = () => { imageIndex--; paint(); };
  $('shot-after').onclick = () => { imageIndex++; paint(); };
  paint();
 }

 function select(row, yes, confirmed = false) {
  apply('select', { id: row.id, selected: yes, ack: confirmed ? row.match : undefined });
 }
 function reviewPossible(row) {
  const details = row.comparison ? `<p class="sheet-copy">${escapeText(matchText(row.comparison))}</p>` : '';
  showSheet('疑似重复', `${details}<div class="sheet-actions"><button type="button" id="shot-duplicate-cancel">不导入</button>
   <button type="button" id="shot-duplicate-allow" class="primary">仍选中导入</button></div>`, pageId);
  $('shot-duplicate-cancel').onclick = () => closeSheet();
  $('shot-duplicate-allow').onclick = () => { closeSheet(); select(row, true, true); };
 }
 const names = dir => categoryOptions(dir === 'INCOME' ? 'income' : 'expense').map(([label]) => label);
 function categoriesFor(row) {
  return [...new Set(row.direction ? names(row.direction) : [...names('EXPENSE'), ...names('INCOME')])];
 }
 function editCategory(row) {
  showSheet('选择分类', categoriesFor(row).map(name => `<button type="button" class="sheet-row" data-shot-option="${escapeText(name)}">
   <span>${escapeText(name)}</span><span aria-hidden="true">${row.category === name ? '✓' : ''}</span></button>`).join(''), pageId);
  for (const option of $('sheet-content').querySelectorAll('[data-shot-option]')) option.onclick = () => {
   if (apply('edit', { id: row.id, kind: 'category', category: option.dataset.shotOption })) closeSheet();
  };
 }
 function editFields(row) {
  showSheet('核对账单', `<form id="shot-edit-form" method="post" aria-label="核对账单">
   <label for="shot-edit-amount">金额</label><input id="shot-edit-amount" class="month-input" name="amount" required type="text" inputmode="decimal" maxlength="32" value="${row.amount == null ? '' : (row.amount / 100).toFixed(2)}"/>
   <label for="shot-edit-merchant">商户</label><input id="shot-edit-merchant" class="month-input" name="merchant" required maxlength="120" value="${escapeText(row.merchant)}"/>
   <label for="shot-edit-dir">收支</label><select id="shot-edit-dir" class="month-input" name="direction" required>
    <option value="">请选择</option><option value="EXPENSE" ${row.direction === 'EXPENSE' ? 'selected' : ''}>支出</option>
    <option value="INCOME" ${row.direction === 'INCOME' ? 'selected' : ''}>收入</option></select>
   <label for="shot-edit-class">分类</label><select id="shot-edit-class" class="month-input" name="category" required></select>
   <label for="shot-edit-date">交易时间</label><input id="shot-edit-date" class="month-input" name="at" type="datetime-local" required value="${row.at == null ? '' : localTime(row.at)}"/>
   <label for="shot-edit-note">备注</label><input id="shot-edit-note" class="month-input" name="note" maxlength="500" value="${escapeText(row.note)}"/>
   <p id="shot-edit-error" class="shot-error" role="alert" hidden></p>
   <div class="sheet-actions"><button type="button" id="shot-edit-cancel">取消</button><button class="primary" type="submit">保存修改</button></div>
  </form>`, pageId);
  const category = $('shot-edit-class'), direction = $('shot-edit-dir'), initial = row.category;
  const fill = selected => {
   const options = categoriesFor({ direction: direction.value });
   if (direction.value === row.direction && initial && !options.includes(initial)) options.unshift(initial);
   category.replaceChildren(new Option('请选择', ''));
   for (const value of options) category.add(new Option(value, value));
   if (options.includes(selected)) category.value = selected;
  };
  fill(initial);
  direction.onchange = () => fill(category.value);
  $('shot-edit-cancel').onclick = () => closeSheet();
  const form = $('shot-edit-form'), errorBox = $('shot-edit-error');
  form.oninput = () => { errorBox.hidden = true; };
  form.onsubmit = event => {
   event.preventDefault();
   const fields = Object.fromEntries(new FormData(form));
   const at = row.at != null && fields.at === localTime(row.at) ? row.at : new Date(fields.at).getTime();
   if (apply('edit', { ...fields, id: row.id, kind: 'fields', at }, message => {
    errorBox.textContent = message;
    errorBox.hidden = false;
   })) closeSheet();
  };
 }

 function refund(row) {
  let candidates;
  try { candidates = bridge('refundTargets', { id: row.id }).candidates; }
  catch (error) { notify(error.message); return; }
  showSheet('选择退款对应的原账单', LedgerThemes.picker('screenshot-refund-original', {
   candidates, refund: row.refund, escapeText, shortDate, sourceNames, money, amountText,
  }), pageId);
  for (const option of $('sheet-content').querySelectorAll('[data-shot-target]')) option.onclick = () => {
   const target = candidates.find(item => item.id === Number(option.dataset.shotTarget));
   showSheet('确认更新原账单？', LedgerThemes.overlay('screenshot-refund-confirm', {
    escapeText, target, money, refund: row.refund,
   }), pageId);
   $('shot-refund-back').onclick = () => refund(row);
   $('shot-refund-confirm').onclick = () => { if (apply('refund', { id: row.id, target: target.id })) closeSheet(); };
  };
 }

 function bind() {
  if (!screen()) return;
  window.ThemeTwoAssetReview.bind({
   state: () => state,
   save: (data, showError) => apply('edit', data, showError),
   showOriginal: gallery,
   imageUrl,
  });
  $('shot-back').onclick = back;
  $('shot-add').onclick = () => assetMode() ? native.importAssetImages() : native.importImage();
  $('shot-gallery').onclick = () => gallery();
  $('shot-keep').onchange = event => {
   if (!apply('keep', { keep: event.target.checked })) event.target.checked = state.keep;
  };
  $('shot-form').onsubmit = event => { event.preventDefault(); apply('commit', {}); };
  $('shot-results').onchange = event => {
   const control = event.target;
   if (!control.hasAttribute('data-shot-select')) return;
   const row = state.items.find(row => row.id === Number(control.dataset.shotSelect));
   const yes = control.checked;
   control.checked = row.selected;
   if (yes && row.status === 'possible') reviewPossible(row);
   else select(row, yes);
  };
  $('shot-results').onclick = event => {
   const button = event.target.closest('button');
   if (!button) return;
   const row = state.items.find(row => row.id === Number(button.dataset.shotCategory || button.dataset.shotEdit || button.dataset.shotRefund));
   if (button.dataset.shotCategory) editCategory(row);
   else if (button.dataset.shotEdit) assetMode() ? window.ThemeTwoAssetReview.open(row) : editFields(row);
   else if (button.dataset.shotRefund) refund(row);
  };
 }
 return { bind, back, receive, restore, origin: () => origin };
})();
