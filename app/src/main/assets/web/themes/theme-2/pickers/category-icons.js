'use strict';

const ThemeTwoCategoryIcons = (function () {
 const {groups, icons, defaults} = ThemeTwoCategoryIconCatalog;
 const normalize = text => String(text).normalize('NFKC').trim().toLowerCase();
 const catalog = icons.map(icon => ({...icon, search: [icon.label, ...icon.keywords].map(normalize).join(' ')}));
 const byId = new Map(catalog.map(icon => [icon.id, icon]));
 const newPhoto = 'new-photo';
 let book = '', choices = new Map(), orderMap = { expense: [], income: [] }, revision = 0, fingerprint = '', picker, billChoice = null;
 let featuredCategories = '';
 let expandedManageCat = '';
 let pendingAddSubParent = '';
 let pendingRenameSub = null;
 const subStickerMap = {
  '三餐': 'dining', '咖啡茶饮': 'coffee', '咖啡': 'coffee', '奶茶': 'milk-tea',
  '外卖零食': 'takeout', '外卖水果': 'takeout', '聚餐请客': 'hotpot', '聚餐': 'hotpot',
  '公共交通': 'metro', '地铁': 'metro', '打车': 'taxi', '高铁机票': 'train', '养车加油': 'fuel',
  '日用百货': 'household', '数码电器': 'appliances', '美妆护肤': 'beauty',
  '房租房贷': 'rent', '水电燃气': 'power-bill', '物业宽带': 'internet',
  '影音会员': 'membership', '游戏周边': 'entertainment', '运动演出': 'show',
  '日常穿搭': 'clothing', '鞋靴箱包': 'shoes',
  '门诊挂号': 'clinic', '常备药品': 'medicine', '体检齿科': 'dental',
  '商超采买': 'supermarket', '清洁纸品': 'household',
  '底薪绩效': 'salary', '年终奖金': 'bonus', '补贴津贴': 'subsidy',
  '理财收益': 'investing', '股票基金': 'investing'
 };

 function update(state) {
  if (!state) return;
  const next = JSON.stringify(state);
  if (next === fingerprint) return;
  fingerprint = next;
  if (book && state.book !== book) billChoice = null;
  book = state.book;
  choices = new Map(Object.entries(state.choices || {}));
  orderMap = {
   expense: Array.isArray(state.order?.expense) ? state.order.expense : [],
   income: Array.isArray(state.order?.income) ? state.order.income : [],
  };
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
 function subIconId(name, subName, type) {
  if (!subName || override(name, type)) return '';
  return subStickerMap[subName] || '';
 }
 function billArt(record, name = record.category, direction = record.direction) {
  if (record.billIconId) return picture(url(record.billIconId));
  const type = typeOf(direction);
  const subId = subIconId(name, record.subCategory, type);
  return subId ? picture(url(subId)) : icon(name, direction);
 }
 function billDraft(name, type) {
  return billChoice?.name === name && billChoice.type === type && billChoice.book === book ? billChoice : null;
 }
 function restoreBill(value) { billChoice = value && byId.has(value.id) ? value : null; }
 function resetBill() { billChoice = null; }
 const expenseHeroOrder = ['餐饮', '交通', '购物', '日用', '娱乐', '服饰', '居住', '医疗', '人情'];
 function orderedManualOptions(options, type) {
  const savedOrder = orderMap[type] || [];
  if (savedOrder.length) {
   const byName = new Map(options.map(option => [option[0], option]));
   const sorted = [];
   for (const cat of savedOrder) {
    const match = byName.get(cat);
    if (match && !sorted.includes(match)) sorted.push(match);
   }
   for (const option of options) {
    if (!sorted.includes(option)) sorted.push(option);
   }
   const limit = type === 'income' && options.length <= 5 ? 4 : 9;
   return sorted.slice(0, limit);
  }
  if (type === 'income') {
   const limit = options.length <= 5 ? 4 : 9;
   return options.slice(0, limit);
  }
  const byName = new Map(options.map(option => [option[0], option]));
  const picked = [];
  for (const cat of expenseHeroOrder) {
   const match = byName.get(cat);
   if (match) picked.push(match);
  }
  for (const option of options) {
   if (picked.length >= 9) break;
   if (!picked.includes(option)) picked.push(option);
  }
  return picked.slice(0, 9);
 }
 function syncManualSubRibbon(row, selectedName, type, activeIdx, totalFeatured) {
  const existing = $('manual-sub-ribbon');
  const subs = typeof window.subcategoriesFor === 'function' ? window.subcategoriesFor(selectedName, type) : [];
  if (!subs || !subs.length) {
   existing?.remove();
   return;
  }
  const curSub = typeof window.getManualSubCategory === 'function' ? window.getManualSubCategory() : '';
  const colIdx = Math.max(0, Math.min(4, activeIdx % 5));
  const caretPct = ((colIdx + 0.5) * 20).toFixed(1) + '%';
  const ribbon = existing || document.createElement('div');
  ribbon.id = 'manual-sub-ribbon';
  ribbon.className = 'manual-sub-ribbon';
  ribbon.setAttribute('role', 'group');
  ribbon.setAttribute('aria-label', `${selectedName}二级分类`);
  ribbon.style.setProperty('--sub-caret-pct', caretPct);
  ribbon.innerHTML = `<div class="manual-sub-scroll">${subs.map(s => `<button type="button" class="manual-sub-pill${curSub === s ? ' is-active' : ''}" data-manual-sub="${escapeText(s)}" aria-pressed="${curSub === s}">${escapeText(s)}</button>`).join('')}</div>`;
  const updateSubFade = scroller => {
   if (!scroller) return;
   const max = scroller.scrollWidth - scroller.clientWidth;
   if (max <= 2) { scroller.removeAttribute('data-scroll-fade'); return; }
   const left = scroller.scrollLeft > 3;
   const right = scroller.scrollLeft < max - 3;
   if (left && right) scroller.dataset.scrollFade = 'both';
   else if (right) scroller.dataset.scrollFade = 'right';
   else if (left) scroller.dataset.scrollFade = 'left';
   else scroller.removeAttribute('data-scroll-fade');
  };
  const scroller = ribbon.querySelector('.manual-sub-scroll');
  if (scroller) {
   scroller.onscroll = () => updateSubFade(scroller);
   requestAnimationFrame(() => updateSubFade(scroller));
  }
  const rowButtons = [...row.children].filter(el => el.tagName === 'BUTTON');
  if (activeIdx < 5 && totalFeatured >= 5 && rowButtons.length >= 5) {
   const anchorBtn = rowButtons[4];
   if (ribbon.previousElementSibling !== anchorBtn) anchorBtn.after(ribbon);
  } else if (row.lastElementChild !== ribbon) {
   row.appendChild(ribbon);
  }
 }
 function drawManualFields(name, type) {
  const options = categoryOptions(type), selected = options.find(option => option[0] === name) || options[0];
  const featured = orderedManualOptions(options, type);
  if (!featured.includes(selected)) featured[featured.length - 1] = selected;
  const key = JSON.stringify([type, revision, featured.map(option => option[0])]);
  const row = $('manual-choices');
  if (key !== featuredCategories) {
   const allButton = `<button type="button" class="manual-option manual-all-option" id="manual-all" aria-label="全部分类" aria-haspopup="dialog"><span class="manual-object manual-all-orb" aria-hidden="true"><span class="manual-all-dots"><i></i><i></i><i></i><i></i></span></span><span class="manual-caption">全部</span></button>`;
   row.innerHTML = featured.map(option => manualOption(option, selected[0], false, type)).join('') + allButton;
   featuredCategories = key;
  }
  for (const button of row.children) {
   if (!button.dataset.manualCategory) continue;
   const active = button.dataset.manualCategory === selected[0];
   button.classList.toggle('active', active);
   button.setAttribute('aria-pressed', String(active));
  }
  const activeIdx = Math.max(0, featured.findIndex(option => option[0] === selected[0]));
  syncManualSubRibbon(row, selected[0], type, activeIdx, featured.length);
  drawBillSummary(selected[0], type);
  return selected[0];
 }
 function drawBillSummary(name, type) {
  const selected = billDraft(name, type);
  const curSub = typeof window.getManualSubCategory === 'function' ? window.getManualSubCategory() : '';
  const button = $('manual-bill-picker');
  button?.classList.toggle('has-subcat', Boolean(curSub));
  const catName = $('manual-hero-cat-name');
  if (catName) {
   catName.innerHTML = curSub
    ? `${escapeText(name)} <span class="manual-hero-subcat">· ${escapeText(curSub)}</span>`
    : escapeText(name);
  }
  const subStickerId = !selected ? subIconId(name, curSub, type) : '';
  const heroArt = selected ? picture(url(selected.id)) : (subStickerId ? picture(url(subStickerId)) : icon(name, type));
  button.querySelector('.manual-object').innerHTML = heroArt;
  const resolvedId = selected ? selected.id : (subStickerId || override(name, type) || defaultId(name, type));
  const label = selected
   ? byId.get(selected.id)?.label
   : (resolvedId.startsWith('photo:') ? '自定义图片' : (resolvedId !== 'default' ? byId.get(resolvedId)?.label : ''));
  button.querySelector('.manual-bill-value').textContent = label || '默认贴纸';
 }
 function showBillPicker(name, type) {
  const base = defaultId(name, type), current = override(name, type) || base;
  // Built-in categories keep their group even if the user picked a different default.
  const group = byId.get(base === 'default' && current !== 'default' ? current : base)?.group;
  const related = base === 'default' && current === 'default' ? [] : catalog.filter(item => item.group === group && item.id !== current);
  const selected = billDraft(name, type)?.id || '';
  const options = [{id:'', label:'默认'}, ...related].map(({id, label}) => `
   <button type="button" class="manual-option manual-bill-option${id === selected ? ' active' : ''}" data-bill-icon="${id}" aria-pressed="${id === selected}">
    <span class="manual-object">${picture(url(id || current))}${id === selected ? '<i class="manual-check fa-solid fa-check" aria-hidden="true"></i>' : ''}</span>
    <span class="manual-caption">${escapeText(label)}</span>
   </button>`).join('');
  showSheet('本笔图标', `<div class="manual-catalog" role="group" aria-label="本笔图标">${options}</div>`, 'manual-bill-picker');
  const sheet = $('sheet');
  sheet.dataset.manual = 'bill-icons';
  sheet.querySelector('.manual-catalog').onclick = e => {
   const button = e.target.closest('[data-bill-icon]');
   if (!button) return;
   const id = button.dataset.billIcon;
   billChoice = id ? {name, type, book, id} : null;
   drawBillSummary(name, type);
   remember();
   closeSheet();
  };
 }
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
 function orderedManagerNames(type) {
  const rawNames = [...new Set(categoryOptions(type).map(([name]) => name))];
  const savedOrder = orderMap[type] || [];
  if (!savedOrder.length) return rawNames;
  const set = new Set(rawNames);
  const sorted = [];
  for (const name of savedOrder) {
   if (set.has(name) && !sorted.includes(name)) sorted.push(name);
  }
  for (const name of rawNames) {
   if (!sorted.includes(name)) sorted.push(name);
  }
  return sorted;
 }
 function applySubcategoryResponse(response) {
  if (response.subcategories) window.setSubcategoriesSnapshot?.(response.subcategories);
  if (response.categoryIcons) update(response.categoryIcons);
  viewKey = '';
  refresh();
  drawCategories();
 }
 function showManager(type, draft = {name:'', id:'', photo:''}, focus = '') {
  picker = null;
  if (!$('sheet').open || $('sheet').dataset.manual !== 'manage') {
   pendingAddSubParent = '';
   pendingRenameSub = null;
  }
  const expectedBook = book;
  const custom = new Set(customCategories[type]);
  const names = orderedManagerNames(type);
  if (!expandedManageCat || !names.includes(expandedManageCat)) {
   expandedManageCat = names.includes(type === 'income' ? '工资' : '餐饮') ? (type === 'income' ? '工资' : '餐饮') : (names[0] || '');
  }
  let ruleCount = 0;
  try {
   if (native?.merchantCategoryRules) {
    const mr = JSON.parse(native.merchantCategoryRules());
    if (mr?.ok && Array.isArray(mr.rules)) ruleCount = mr.rules.length;
   }
  } catch (_) {}
  const bookName = window.LedgerBooks?.activeBookName?.() || '日常账本';
  const subOf = typeof window.subcategoriesFor === 'function' ? window.subcategoriesFor : () => [];
  showSheet('分类管理', LedgerThemes.overlay('category-manager', {
   names, custom, draft, type, icon, draftPicture: picture(draftSource(draft)), escapeText,
   expandedParent: expandedManageCat, addSubParent: pendingAddSubParent, renameTarget: pendingRenameSub,
   ruleCount, bookName, subOf
  }), 'category-icon-manager');
  $('sheet').dataset.manual = 'manage';
  $('manual-catalog-back').onclick = () => {
   pendingAddSubParent = '';
   pendingRenameSub = null;
   closeSheet();
  };
  if ($('open-merchant-rules-shortcut')) {
   $('open-merchant-rules-shortcut').onclick = () => window.LedgerMerchantRules?.openSheet?.();
  }
  const sheet = $('sheet');
  sheet.querySelectorAll('[data-catmgr-type]').forEach(btn => {
   btn.onclick = () => {
    const nextType = btn.dataset.catmgrType === 'income' ? 'income' : 'expense';
    if (nextType === type) return;
    pendingAddSubParent = '';
    pendingRenameSub = null;
    expandedManageCat = '';
    showManager(nextType, {name:'', id:'', photo:''});
   };
  });
  const input = $('new-category-name');
  const createForm = $('manual-category-form');
  const captureDraft = () => { draft.name = input.value; };
  if ($('catmgr-toggle-create') && createForm) {
   $('catmgr-toggle-create').onclick = () => {
    createForm.hidden = !createForm.hidden;
    if (!createForm.hidden) requestAnimationFrame(() => input.focus({preventScroll:true}));
   };
  }
  if ($('catmgr-reset-presets')) {
   $('catmgr-reset-presets').onclick = () => {
    if (!native?.manageSubcategory || expectedBook !== book) { notify('请在 Android 应用中恢复默认预设'); return; }
    const response = JSON.parse(native.manageSubcategory(JSON.stringify({ action: 'reset', type, book })));
    if (!response?.ok) { notify(response?.error || '恢复预设失败'); return; }
    pendingAddSubParent = '';
    pendingRenameSub = null;
    applySubcategoryResponse(response);
    showManager(type, draft);
    notify('已恢复默认二级分类预设');
    remember();
   };
  }
  $('new-category-icon').onclick = () => {
   captureDraft();
   showPicker(type, draft.name.trim(), draft, true);
  };
  createForm.onsubmit = e => {
   e.preventDefault();
   const name = input.value.trim();
   if (!name) { notify('请输入分类名称'); input.focus(); return; }
   if (!commit({type, name, id:draft.id, photo:draft.photo, create:true}, expectedBook)) return;
   expandedManageCat = name;
   if (typeof selectManualCategory === 'function') selectManualCategory(name, '');
   closeSheet(false);
   $('manual-amount')?.focus({preventScroll:true});
  };
  const list = $('category-manager-list');
  list.onsubmit = e => {
   const addForm = e.target.closest('[data-add-sub-form]');
   if (addForm) {
    e.preventDefault();
    const parentCategory = addForm.dataset.addSubForm;
    const val = (addForm.querySelector('input[name="subName"]')?.value || '').trim();
    if (!val) { notify('请输入子类名称'); return; }
    if (!native?.manageSubcategory || expectedBook !== book) { notify('请在 Android 应用中管理子类'); return; }
    const response = JSON.parse(native.manageSubcategory(JSON.stringify({ action: 'add', type, parentCategory, name: val, book })));
    if (!response?.ok) { notify(response?.error || '新增子类失败'); return; }
    pendingAddSubParent = '';
    applySubcategoryResponse(response);
    showManager(type, draft);
    remember();
    return;
   }
   const renameForm = e.target.closest('[data-rename-sub-form]');
   if (renameForm) {
    e.preventDefault();
    const parentCategory = renameForm.dataset.renameSubForm;
    const oldName = renameForm.dataset.oldSub;
    const newName = (renameForm.querySelector('input[name="newName"]')?.value || '').trim();
    if (!newName) { notify('请输入子类名称'); return; }
    if (newName === oldName) {
     pendingRenameSub = null;
     showManager(type, draft);
     return;
    }
    if (!native?.manageSubcategory || expectedBook !== book) { notify('请在 Android 应用中重命名子类'); return; }
    const response = JSON.parse(native.manageSubcategory(JSON.stringify({ action: 'rename', type, parentCategory, oldName, newName, syncHistory: true, book })));
    if (!response?.ok) { notify(response?.error || '重命名失败'); return; }
    pendingRenameSub = null;
    applySubcategoryResponse(response);
    showManager(type, draft);
    notify(`已重命名为「${newName}」`);
    remember();
   }
  };
  list.onclick = e => {
   if (e.target.closest('.catmgr-sub-inline-form')) return;
   const edit = e.target.closest('[data-icon-category]');
   if (edit) {
    captureDraft();
    showPicker(type, edit.dataset.iconCategory, draft, false);
    return;
   }
   const remove = e.target.closest('[data-remove-category]');
   if (remove) {
    if (!native || expectedBook !== book) { notify('账本已切换，请重新打开'); return; }
    const result = JSON.parse(native.deleteCategory(remove.dataset.removeCategory, type));
    if (!result.ok) { notify(result.error); return; }
    if (expandedManageCat === remove.dataset.removeCategory) expandedManageCat = '';
    captureDraft();
    viewKey = '';
    refresh(); drawCategories(); showManager(type, draft); remember();
    return;
   }
   const moveParent = e.target.closest('[data-move-parent]');
   if (moveParent) {
    const targetName = moveParent.dataset.moveParent;
    const idx = names.indexOf(targetName);
    if (idx < 0 || names.length < 2 || !native?.manageSubcategory) return;
    const reordered = [...names];
    const swapIdx = idx === 0 ? 1 : idx - 1;
    [reordered[idx], reordered[swapIdx]] = [reordered[swapIdx], reordered[idx]];
    const response = JSON.parse(native.manageSubcategory(JSON.stringify({ action: 'reorder_parents', type, orderedNames: reordered, book })));
    if (!response?.ok) { notify(response?.error || '排序保存失败'); return; }
    window.LedgerHaptics?.light?.();
    applySubcategoryResponse(response);
    showManager(type, draft);
    remember();
    return;
   }
   const addTrigger = e.target.closest('[data-add-sub-trigger]');
   if (addTrigger) {
    pendingRenameSub = null;
    pendingAddSubParent = addTrigger.dataset.addSubTrigger;
    expandedManageCat = pendingAddSubParent;
    showManager(type, draft);
    requestAnimationFrame(() => $('category-manager-list')?.querySelector('[data-add-sub-form] input')?.focus({preventScroll:true}));
    return;
   }
   const renameBtn = e.target.closest('[data-rename-sub]');
   if (renameBtn) {
    pendingAddSubParent = '';
    pendingRenameSub = { parent: renameBtn.dataset.subParent, oldName: renameBtn.dataset.renameSub };
    showManager(type, draft);
    requestAnimationFrame(() => {
     const inp = $('category-manager-list')?.querySelector('[data-rename-sub-form] input');
     if (inp) { inp.focus({preventScroll:true}); inp.select(); }
    });
    return;
   }
   const delSub = e.target.closest('[data-delete-sub]');
   if (delSub) {
    const parentCategory = delSub.dataset.subParent;
    const subName = delSub.dataset.deleteSub;
    if (!native?.manageSubcategory || expectedBook !== book) { notify('请在 Android 应用中删除子类'); return; }
    const response = JSON.parse(native.manageSubcategory(JSON.stringify({ action: 'delete', type, parentCategory, name: subName, book })));
    if (!response?.ok) { notify(response?.error || '删除子类失败'); return; }
    window.LedgerHaptics?.light?.();
    applySubcategoryResponse(response);
    showManager(type, draft);
    remember();
    return;
   }
   const toggle = e.target.closest('[data-toggle-parent]');
   if (toggle) {
    const targetName = toggle.dataset.toggleParent;
    pendingAddSubParent = '';
    pendingRenameSub = null;
    expandedManageCat = expandedManageCat === targetName ? '' : targetName;
    window.LedgerHaptics?.step?.();
    showManager(type, draft);
   }
  };
  if (focus) {
   if (focus === '#new') {
    createForm.hidden = false;
    $('new-category-icon')?.focus({preventScroll:true});
   } else {
    const control = [...list.querySelectorAll('[data-icon-category],[data-toggle-parent]')].find(button => (button.dataset.iconCategory || button.dataset.toggleParent) === focus);
    control?.focus({preventScroll:true});
   }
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
 function showPicker(type, name, draft = {name:'', id:'', photo:''}, create = false, directSheet = false) {
  const initial = create ? draft.photo ? newPhoto : draft.id : override(name,type);
  picker = {type, name, draft, create, directSheet, initial, value:initial, photo:create?draft.photo:'', group:'', book, request:''};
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
  const {type, name, draft, create, directSheet} = picker;
  if (directSheet) {
   picker = null;
   closeSheet();
   window.LedgerLifecycle?.emit?.('categoryIconsChanged', {type, name});
   return true;
  }
  showManager(type, draft, create?'#new':name);
  return true;
 }
 function openStickerPicker(type = 'expense', name = '餐饮') {
  showPicker(type, name, {name:'', id:'', photo:''}, false, true);
 }
 return {update, revision:()=>revision, source, picture, icon, billArt, billDraft, drawManualFields, showBillPicker, resetBill, restoreBill, showManager, openStickerPicker, receivePhoto, back};
})();
