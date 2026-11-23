'use strict';

const ThemeTwoCategoryIcons = (function () {
 const {groups, icons, defaults} = ThemeTwoCategoryIconCatalog;
 const normalize = text => String(text).normalize('NFKC').trim().toLowerCase();
 const catalog = icons.map(icon => ({...icon, search: [icon.label, ...icon.keywords].map(normalize).join(' ')}));
 const byId = new Map(catalog.map(icon => [icon.id, icon]));
 const heroTargets = new WeakMap();
 const billGrids = new Map();
 const newPhoto = 'new-photo';
 let book = '', choices = new Map(), revision = 0, fingerprint = '', picker, billChoice = null;
 let billGridTarget, billGridVisible;

 function update(state) {
  if (!state) return;
  const next = JSON.stringify(state);
  if (next === fingerprint) return;
  fingerprint = next;
  if (book && state.book !== book) billChoice = null;
  book = state.book;
  choices = new Map(Object.entries(state.choices));
  revision++;
 }
 const typeOf = direction => direction === 'INCOME' || direction === 'income' ? 'income' : 'expense';
 const defaultId = (name, type) => Object.prototype.hasOwnProperty.call(defaults[type],name) ? defaults[type][name] : 'default';
 const override = (name, type) => choices.get(`${type}:${name}`) || '';
 function url(reference) {
  return reference.startsWith('photo:')
   ? `https://appassets.androidplatform.net/category-icon/${reference.slice(6)}.png`
   : LedgerThemes.asset(`category-icons/${reference}.png`);
 }
 function source(name, direction) {
  const type = typeOf(direction);
  return url(override(name,type) || defaultId(name,type));
 }
 function picture(src, lazy = false) {
  return `<img class="category-image" src="${escapeText(src)}" alt="" decoding="async" ${lazy?'loading="lazy"':''} draggable="false"/>`;
 }
 function icon(name, direction) { return picture(source(name, direction)); }
 function billArt(record, name = record.category, direction = record.direction) {
  return record.billIconId ? picture(url(record.billIconId)) : icon(name, direction);
 }
 function billDraft(name, type) {
  return billChoice?.name === name && billChoice.type === type && billChoice.book === book ? billChoice : null;
 }
 function restoreBill(value) { billChoice = value && byId.has(value.id) ? value : null; }
 function resetBill() { billChoice = null; }
 function paintBillHero(page, src) {
  const art = page.firstElementChild, absolute = new URL(src, document.baseURI).href;
  const request = heroTargets.get(art);
  if (request?.src === absolute) return request.ready;
  const next = {src:absolute};
  heroTargets.set(art, next);
  const front = art.querySelector('.manual-hero-object:last-child');
  if (front?.src === absolute && !front.hidden && front.naturalWidth) return (next.ready = Promise.resolve());
  const image = new Image();
  image.alt = '';
  image.draggable = false;
  image.className = 'manual-hero-object';
  image.src = absolute;
  next.ready = image.decode().then(() => {
   if (heroTargets.get(art) !== next) return;
   art.querySelector('.manual-hero-object').replaceWith(image);
  }, error => {
   if (heroTargets.get(art) !== next) return;
   heroTargets.delete(art);
   console.error('分类图片加载失败', error);
   notify('分类图片加载失败');
  });
  return next.ready;
 }
 function prepareBillGrid(name, type) {
  const base = defaultId(name, type), current = override(name, type) || base;
  const scope = JSON.stringify([book, name, type, current]);
  const cached = billGrids.get(scope);
  if (cached) {
   billGrids.delete(scope);
   billGrids.set(scope, cached);
   return cached;
  }
  // Built-in categories keep their group even if the user picked a different default.
  const group = byId.get(base === 'default' && current !== 'default' ? current : base)?.group;
  const related = base === 'default' && current === 'default' ? [] : catalog.filter(item => item.group === group && item.id !== current);
  const grid = document.createElement('div');
  grid.className = 'manual-bill-icon-grid';
  grid.hidden = true;
  grid.innerHTML = [{id:'', label:'默认'}, ...related].map(item => `<button type="button" class="manual-option manual-bill-option" data-bill-icon="${item.id}" aria-pressed="false">
   <span class="manual-object">${picture(url(item.id || current))}<i class="manual-check fa-solid fa-check" aria-hidden="true"></i></span>
   <span class="manual-caption">${escapeText(item.label)}</span>
  </button>`).join('');
  const slot = {scope, grid, ready:false};
  $('manual-bill-icons').append(grid);
  slot.decode = Promise.allSettled([...grid.querySelectorAll('img')].map(image => image.decode()))
   .then(() => { slot.ready = true; });
  billGrids.set(scope, slot);
  if (billGrids.size > 6) {
   const oldest = billGrids.values().next().value;
   billGrids.delete(oldest.scope);
   if (oldest !== billGridVisible) oldest.grid.remove();
  }
  return slot;
 }
 function warmBillGroups(names, type) {
  let index = 0;
  const next = () => requestIdleCallback(() => {
   if (!manualOpen || manualType !== type || index >= names.length) return;
   prepareBillGrid(names[index++], type).decode.then(next);
  });
  next();
 }
 function markBillChoice(grid, selected) {
  for (const button of grid.children) {
   const active = button.dataset.billIcon === selected;
   if (button.getAttribute('aria-pressed') === String(active)) continue;
   button.classList.toggle('active', active);
   button.setAttribute('aria-pressed', String(active));
  }
 }
 function drawBillChoices(name, type, waitForIcons, onPick) {
  const region = $('manual-bill-icons');
  const slot = prepareBillGrid(name, type), {grid} = slot;
  if (!billDraft(name, type)) billChoice = null;
  markBillChoice(grid, billChoice?.id || '');
  grid.onclick = e => {
   const button = e.target.closest('[data-bill-icon]');
   if (!button) return;
   const id = button.dataset.billIcon;
   if (id === (billChoice?.id || '')) return;
   billChoice = id ? {name, type, book, id} : null;
   markBillChoice(grid, id);
   onPick();
  };
  if (billGridVisible === slot) {
   billGridTarget = slot;
   grid.inert = false;
   return;
  }
  const show = () => {
   if (billGridTarget !== slot || billGridVisible === slot) return;
   if (billGridVisible) {
    billGridVisible.grid.hidden = true;
    if (!billGrids.has(billGridVisible.scope)) billGridVisible.grid.remove();
   }
   billGridVisible = slot;
   if (!grid.isConnected) region.append(grid);
   grid.hidden = false;
   grid.inert = false;
   region.scrollTop = 0;
  };
  if (waitForIcons && !slot.ready && billGridVisible) {
   if (billGridTarget === slot) return;
   billGridTarget = slot;
   // A cold group must not replace the visible one with an empty row of undecoded images.
   billGridVisible.grid.inert = true;
   slot.decode.then(show);
  } else {
   billGridTarget = slot;
   show();
  }
 }
 function billPreview(name, direction, id) { return id ? url(id) : source(name, direction); }
 function draftSource(draft) {
  return draft.photo ? `data:image/png;base64,${draft.photo}` : url(draft.id || 'default');
 }
 function commit({type, name, id, photo, create}, expectedBook) {
  if (!native || !book || book !== expectedBook) {
   notify('账本已切换，请重新打开');
   return false;
  }
  const response = JSON.parse(native.saveThemeTwoCategory(JSON.stringify({book, type, name, id, photo, create})));
  if (!response.ok) { notify(response.error); return false; }
  update(response.state);
  viewKey = '';
  refresh();
  drawCategories();
  return true;
 }
 function showManager(type, draft = {name:'', id:'', photo:''}, focus = '') {
  picker = null;
  const expectedBook = book;
  const custom = new Set(customCategories[type]);
  const names = [...new Set(categoryOptions(type).map(([name]) => name))];
  showSheet('管理分类', LedgerThemes.overlay('category-manager', {
   names, custom, draft, type, icon, draftPicture: picture(draftSource(draft)), escapeText
  }), 'category-icon-manager');
  $('sheet').dataset.manual = 'manage';
  $('manual-catalog-back').onclick = showManualCategories;
  if ($('open-merchant-rules-shortcut')) {
    $('open-merchant-rules-shortcut').onclick = () => window.LedgerMerchantRules?.openSheet?.();
  }
  const input = $('new-category-name');
  const captureDraft = () => { draft.name = input.value; };
  $('new-category-icon').onclick = () => {
   captureDraft();
   showPicker(type, draft.name.trim(), draft, true);
  };
  $('manual-category-form').onsubmit = e => {
   e.preventDefault();
   const name = input.value.trim();
   if (!name) { notify('请输入分类名称'); input.focus(); return; }
   if (!commit({type, name, id:draft.id, photo:draft.photo, create:true}, expectedBook)) return;
   selectManualCategory(name);
   closeSheet(false);
   $('manual-amount').focus({preventScroll:true});
  };
  const list = $('category-manager-list');
  list.onclick = e => {
   const edit = e.target.closest('[data-icon-category]');
   if (edit) {
    captureDraft();
    showPicker(type, edit.dataset.iconCategory, draft, false);
    return;
   }
   const remove = e.target.closest('[data-remove-category]');
   if (!remove) return;
   if (!native || expectedBook !== book) { notify('账本已切换，请重新打开'); return; }
   const result = JSON.parse(native.deleteCategory(remove.dataset.removeCategory, type));
   if (!result.ok) { notify(result.error); return; }
   captureDraft();
   viewKey = '';
   refresh(); drawCategories(); showManager(type, draft); remember();
  };
  if (focus) {
   const control = focus === '#new' ? $('new-category-icon') :
    [...list.querySelectorAll('[data-icon-category]')].find(button => button.dataset.iconCategory === focus);
   control?.focus({preventScroll:true});
  }
 }

 function active() { return picker && $('sheet').open && $('sheet').dataset.sheetVariant === 'category-icon-picker'; }
 function currentValue() {
  return picker.value || (picker.create ? 'default' : defaultId(picker.name, picker.type));
 }
 function tile(id, label, src, matches) {
  return `<label class="manual-option category-icon-tile">
   <input class="sr-only" type="radio" name="theme-two-category-icon" value="${id}" ${id === matches?'checked':''}/>
   <span class="manual-object">${picture(src,true)}<i class="manual-check fa-solid fa-check" aria-hidden="true"></i></span>
   <span class="manual-caption">${escapeText(label)}</span>
  </label>`;
 }
 function drawPicker() {
  const query = normalize($('category-icon-search').value);
  const list = catalog.filter(item => (!picker.group || item.group === picker.group) && (!query || item.search.includes(query)));
  const selected = currentValue();
  const photoTile = picker.photo
   ? tile(newPhoto, '相册图片', `data:image/png;base64,${picker.photo}`, selected)
   : picker.initial.startsWith('photo:') ? tile(picker.initial,'相册图片',url(picker.initial),selected) : '';
  $('category-icon-options').innerHTML = photoTile + list.map(item => tile(item.id,item.label,url(item.id),selected)).join('');
  $('category-icon-empty').hidden = list.length > 0;
  $('category-icon-reset').hidden = !picker.initial && !picker.value;
 }
 function showPicker(type, name, draft, create) {
  const initial = create ? draft.photo ? newPhoto : draft.id : override(name,type);
  picker = {type, name, draft, create, initial, value:initial, photo:create?draft.photo:'', group:'', book, request:''};
  const current = picker;
  const groupLabels = [{id:'',label:'全部'}, ...groups];
  showSheet('选择图标', `<div class="category-icon-picker">
   <label class="category-icon-search">
    <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
    <input id="category-icon-search" type="search" aria-label="搜索图标" placeholder="搜索图标" autocomplete="off"/>
   </label>
   <div id="category-icon-groups" class="category-icon-groups" aria-label="图标分组">${groupLabels.map(item=>
    `<button type="button" data-icon-group="${item.id}" aria-pressed="${!item.id}">${escapeText(item.label)}</button>`).join('')}</div>
   <div id="category-icon-results" class="category-icon-results">
    <fieldset class="category-icon-field"><legend class="sr-only">可选图标</legend>
     <div id="category-icon-options" class="manual-catalog"></div>
    </fieldset>
    <p id="category-icon-empty" role="status" hidden>未找到图标</p>
   </div>
   <div class="category-icon-actions">
    <button type="button" id="category-icon-album"><i class="fa-regular fa-image" aria-hidden="true"></i> 相册选图</button>
    <button type="button" id="category-icon-reset">恢复默认</button>
    <button type="button" id="category-icon-save">确定</button>
   </div>
  </div>`, 'category-icon-picker');
  $('sheet').dataset.manual = 'icon';
  $('category-icon-search').oninput = () => { drawPicker(); $('category-icon-results').scrollTop = 0; };
  const groupBar = $('category-icon-groups');
  groupBar.onclick = e => {
   const button = e.target.closest('[data-icon-group]');
   if (!button) return;
   current.group = button.dataset.iconGroup;
   groupBar.querySelectorAll('button').forEach(item => item.setAttribute('aria-pressed', item === button));
   drawPicker(); $('category-icon-results').scrollTop = 0;
  };
  $('category-icon-options').onchange = e => {
   const input = e.target.closest('input[type=radio]');
   if (!input) return;
   current.value = input.value === (create ? 'default' : defaultId(name,type)) ? '' : input.value;
   $('category-icon-reset').hidden = !current.initial && !current.value;
  };
  $('category-icon-album').onclick = () => {
   if (!native || !current.book || current.book !== book) { notify('账本已切换，请重新打开'); return; }
   const request = crypto.randomUUID();
   if (!native.pickCategoryIconPhoto(current.book,request)) { notify('无法打开相册，请重试'); return; }
   current.request = request;
   $('category-icon-album').disabled = true;
   $('category-icon-save').disabled = true;
  };
  $('category-icon-reset').onclick = () => {
   current.value = '';
   current.photo = '';
   current.group = '';
   $('category-icon-search').value = '';
   groupBar.querySelectorAll('button').forEach(item => item.setAttribute('aria-pressed', !item.dataset.iconGroup));
   drawPicker();
   const checked = $('category-icon-options').querySelector('input:checked');
   checked?.parentElement.scrollIntoView({block:'nearest'});
  };
  $('category-icon-save').onclick = () => {
   const photo = current.value === newPhoto ? current.photo : '';
   const id = photo ? '' : current.value;
   if (create) {
    draft.id = id;
    draft.photo = photo;
   } else if (current.value !== current.initial || photo) {
    if (!commit({type, name, id, photo, create:false}, current.book)) return;
    notify('已保存');
   }
   back();
  };
  drawPicker();
  if (initial) $('category-icon-results').querySelector('input:checked')?.parentElement.scrollIntoView({block:'nearest'});
  $('sheet-title').tabIndex = -1;
  $('sheet-title').focus({preventScroll:true});
 }
 function receivePhoto(data) {
  if (!active() || data.requestId !== picker.request) return;
  picker.request = '';
  $('category-icon-album').disabled = false;
  $('category-icon-save').disabled = false;
  if (data.cancelled) return;
  if (data.error) { notify(data.error); return; }
  picker.photo = data.photo;
  picker.value = newPhoto;
  drawPicker();
  $('category-icon-results').scrollTop = 0;
 }
 function back() {
  if (!active()) return false;
  const {type, name, draft, create} = picker;
  showManager(type, draft, create?'#new':name);
  return true;
 }
 return {update, revision:()=>revision, source, picture, icon, billArt, billDraft, billPreview, paintBillHero, drawBillChoices, warmBillGroups, resetBill, restoreBill, showManager, receivePhoto, back};
})();
