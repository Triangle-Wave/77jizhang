'use strict';

function themeTwoGearStudioPage(assets) {
  const backIcon = `<svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg>`;
  return `
  <section id="gear-studio" class="screen app gear-studio-page" aria-labelledby="gear-studio-title">
    <header class="gs-header">
      <button type="button" id="gear-studio-back" class="gs-back-btn" aria-label="返回">${backIcon}</button>
      <h1 id="gear-studio-title" tabindex="-1">装备成本</h1>
      <button type="button" id="gear-studio-action" class="gs-head-action" data-style="pill">＋ 添装备</button>
    </header>
    <div id="gear-studio-body" class="gs-body"></div>
  </section>`;
}

window.ThemeTwoGearStudio = (() => {
  const GEAR_TYPES = [
    { key: 'laptop', art: 'office', label: '电脑办公', defaultMode: 'DAILY' },
    { key: 'mobile', art: 'phone', label: '手机平板', defaultMode: 'DAILY' },
    { key: 'camera', art: 'photography', label: '影像音频', defaultMode: 'PER_USE' },
    { key: 'gamepad', art: 'entertainment', label: '游戏娱乐', defaultMode: 'PER_USE' },
    { key: 'dumbbell', art: 'fitness', label: '运动健身', defaultMode: 'PER_USE' },
    { key: 'home', art: 'appliances', label: '品质家电', defaultMode: 'DAILY' },
    { key: 'car', art: 'bicycle', label: '出行装备', defaultMode: 'DAILY' },
    { key: 'bag', art: 'shopping', label: '箱包穿搭', defaultMode: 'DAILY' },
    { key: 'sparkles', art: 'membership', label: '会员年卡', defaultMode: 'PER_USE' },
  ];

  const SHELF_TYPES = GEAR_TYPES.slice(0, 8);

  const DAILY_TARGETS = [
    { val: '1.00', label: '¥1/天' },
    { val: '3.00', label: '¥3/天' },
    { val: '5.00', label: '¥5/天' },
    { val: '10.00', label: '¥10/天' },
  ];

  const PER_USE_TARGETS = [
    { val: '5.00', label: '¥5/次' },
    { val: '15.00', label: '¥15/次' },
    { val: '30.00', label: '¥30/次' },
    { val: '50.00', label: '¥50/次' },
  ];

  const BILL_THRESHOLDS = [
    { cents: 0, label: '全部' },
    { cents: 10000, label: '¥100+' },
    { cents: 50000, label: '¥500+' },
    { cents: 100000, label: '¥1000+' },
  ];

  const ui = {
    view: 'list',          // list | detail | editor | pick-bill | retire
    filter: 'active',      // active | per-use | paid-off | retired
    searchOpen: false,
    search: '',
    returnPage: 'home',
    returnSelection: null,
    returnRecord: null,
    detailDirectReturn: false,
    directExternalCreate: false,
    detailUid: '',
    editingUid: '',
    editorReturnView: 'list',
    retiringUid: '',
    retireReturnView: 'detail',
    draft: null,
    billQuery: '',
    billMinCents: 0,
    billRows: [],
    billHasMore: false,
    billTimer: 0,
  };

  function el(id) { return document.getElementById(id); }
  function assetsRoot() { return window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/'; }
  function esc(v) {
    if (typeof window.escapeText === 'function') return window.escapeText(v);
    return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function fmtYuan(cents) {
    const n = Number(cents || 0);
    const abs = Math.abs(n);
    const body = typeof window.money === 'function'
      ? window.money(abs)
      : (abs / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `${n < 0 ? '-' : ''}¥${body}`;
  }
  function fmtCompactYuan(cents) {
    return fmtYuan(cents).replace(/\.00$/, '');
  }
  function parseYuanToCents(raw) {
    const cleaned = String(raw ?? '').trim().replace(/^¥/, '').replace(/,/g, '');
    if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) return null;
    const [y, f = ''] = cleaned.split('.');
    const total = Number(y) * 100 + Number(f.padEnd(2, '0'));
    return Number.isSafeInteger(total) && total > 0 ? total : null;
  }
  function parseNonNegYuanToCents(raw) {
    const cleaned = String(raw ?? '').trim().replace(/^¥/, '').replace(/,/g, '');
    if (!cleaned || cleaned === '0' || cleaned === '0.0' || cleaned === '0.00') return 0;
    return parseYuanToCents(cleaned);
  }
  function todayIso() {
    if (typeof window.localTime === 'function') return window.localTime(Date.now()).slice(0, 10);
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function holdingDaysBetween(startIso, endIso) {
    const a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(startIso || ''));
    const b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(endIso || ''));
    if (!a || !b) return 1;
    const startUtc = Date.UTC(Number(a[1]), Number(a[2]) - 1, Number(a[3]));
    const endUtc = Date.UTC(Number(b[1]), Number(b[2]) - 1, Number(b[3]));
    if (endUtc < startUtc) return 1;
    return Math.max(1, Math.floor((endUtc - startUtc) / 86400000) + 1);
  }
  function typeMeta(iconKey) {
    return GEAR_TYPES.find(g => g.key === iconKey) || GEAR_TYPES[0];
  }
  function inferGearKey(text) {
    const s = String(text || '');
    if (/iphone|ipad|华为|小米|红米|oppo|vivo|一加|荣耀|galaxy|pixel|手机|平板/i.test(s)) return 'mobile';
    if (/macbook|imac|mac mini|thinkpad|笔记本|电脑|显示器|键盘|鼠标|人体工学|工学椅|办公/i.test(s)) return 'laptop';
    if (/相机|镜头|索尼|佳能|富士|尼康|徕卡|大疆|pocket|airpods|耳机|音箱|音响|麦克风|摄影/i.test(s)) return 'camera';
    if (/switch|ps5|playstation|xbox|steam|游戏|手柄|显卡|掌机|娱乐/i.test(s)) return 'gamepad';
    if (/健身|游泳|瑜伽|普拉提|羽毛球|网球|球拍|跑步|哑铃|私教|运动/i.test(s)) return 'dumbbell';
    if (/戴森|冰箱|洗衣机|烘干机|空调|电视|洗碗机|扫地|洗地机|咖啡机|吹风机|投影|净水|家电|家具|床垫/i.test(s)) return 'home';
    if (/自行车|公路车|山地车|电瓶车|电动车|滑板|头盔|露营|帐篷|安全座椅|推车/i.test(s)) return 'car';
    if (/包|双肩包|行李箱|拉杆箱|登机箱|冲锋衣|羽绒服|外套|靴|运动鞋|手表|腕表|眼镜|首饰/i.test(s)) return 'bag';
    if (/年卡|会员|vip|plus|88vip|山姆|课程|培训|年费|订阅/i.test(s)) return 'sparkles';
    return 'laptop';
  }
  function stickerImg(iconKey, cls = 'gs-sticker') {
    const meta = typeMeta(iconKey);
    return `<img class="category-image ${cls}" src="${assetsRoot()}category-icons/${meta.art}.png" alt="" draggable="false">`;
  }
  function chevronSvg(cls = 'gs-chevron') {
    return `<svg class="budget-icon ${cls}" aria-hidden="true"><use href="${assetsRoot()}budget-icons.svg#chevron-right"/></svg>`;
  }
  function toast(msg) {
    if (typeof window.notify === 'function') window.notify(msg);
  }
  function callNative(method, ...args) {
    const b = window.LedgerNative;
    if (!b || typeof b[method] !== 'function') return null;
    try { return JSON.parse(b[method](...args)); }
    catch (_) { return { ok: false, error: '操作读取失败，请重试' }; }
  }
  function afterMutation() {
    window.PersonalFinanceSuite?.syncAll?.();
    window.ThemeTwoHome?.refresh?.();
    if (typeof window.refresh === 'function') window.refresh(true);
  }

  function makeDraftFromItem(item) {
    return {
      uid: item.uid,
      name: item.name || '',
      icon: typeMeta(item.icon).key,
      price: item.purchaseCents ? (item.purchaseCents / 100).toFixed(2) : '',
      purchasedDate: item.purchasedDate || todayIso(),
      mode: item.mode === 'PER_USE' ? 'PER_USE' : 'DAILY',
      target: item.targetUnitCents ? (item.targetUnitCents / 100).toFixed(2) : '',
      useCount: Number(item.useCount || 0),
      note: item.note || '',
      sourceRecordUid: item.sourceRecordUid || '',
      sourceTitle: item.sourceRecordUid ? (item.name || '原消费账单') : '',
      sourceAmountText: item.sourceRecordUid && item.purchaseCents ? fmtYuan(item.purchaseCents) : '',
    };
  }

  function makeDraftFromPrefill(rec, presetKey) {
    const inferredKey = presetKey || (rec ? inferGearKey(`${rec.merchant || ''} ${rec.category || ''} ${rec.note || ''}`) : 'laptop');
    const meta = typeMeta(inferredKey);
    const defDate = rec?.occurredAt && typeof window.localTime === 'function'
      ? window.localTime(rec.occurredAt).slice(0, 10)
      : todayIso();
    return {
      uid: '',
      name: rec?.merchant || '',
      icon: meta.key,
      price: rec?.amountCents ? (rec.amountCents / 100).toFixed(2) : '',
      purchasedDate: defDate,
      mode: meta.defaultMode,
      target: '',
      useCount: 0,
      note: rec?.note || '',
      sourceRecordUid: rec?.uid || '',
      sourceTitle: rec ? (rec.merchant || rec.category || '消费账单') : '',
      sourceAmountText: rec?.amountCents ? fmtYuan(rec.amountCents) : '',
    };
  }

  function syncHeader() {
    const titleEl = el('gear-studio-title');
    const actBtn = el('gear-studio-action');
    if (!titleEl || !actBtn) return;

    if (ui.view === 'detail') {
      titleEl.textContent = '装备详情';
      actBtn.hidden = false;
      actBtn.dataset.style = 'text';
      actBtn.textContent = '编辑';
      actBtn.setAttribute('aria-label', '编辑装备');
    } else if (ui.view === 'editor') {
      titleEl.textContent = ui.editingUid ? '编辑装备' : '添置装备';
      actBtn.hidden = false;
      actBtn.dataset.style = 'text';
      actBtn.textContent = '保存';
      actBtn.setAttribute('aria-label', '保存装备');
    } else if (ui.view === 'pick-bill') {
      titleEl.textContent = '选择消费账单';
      actBtn.hidden = true;
    } else if (ui.view === 'retire') {
      titleEl.textContent = '退役与回血';
      actBtn.hidden = true;
    } else {
      titleEl.textContent = '装备成本';
      actBtn.hidden = false;
      actBtn.dataset.style = 'pill';
      actBtn.textContent = '＋ 添装备';
      actBtn.setAttribute('aria-label', '添置新装备');
    }
    document.title = titleEl.textContent;
  }

  function bindChrome() {
    const backBtn = el('gear-studio-back');
    const actBtn = el('gear-studio-action');
    if (backBtn && !backBtn._gsBound) {
      backBtn._gsBound = true;
      backBtn.onclick = () => back();
    }
    if (actBtn && !actBtn._gsBound) {
      actBtn._gsBound = true;
      actBtn.onclick = () => {
        if (ui.view === 'list') openEditor();
        else if (ui.view === 'detail') {
          const data = callNative('gearOverview');
          const all = [...(data?.activeItems || []), ...(data?.retiredItems || [])];
          const item = all.find(i => i.uid === ui.detailUid);
          if (item) openEditor({ item, returnView: 'detail' });
        } else if (ui.view === 'editor') {
          el('gs-editor-form')?.requestSubmit();
        }
      };
    }
  }

  function captureReturnRoute(opts = {}) {
    if (opts && opts.returnRecord && opts.returnRecord.id != null) {
      ui.returnRecord = opts.returnRecord;
      ui.returnPage = opts.returnRecord.page && opts.returnRecord.page !== 'gear-studio'
        ? opts.returnRecord.page
        : 'ledger';
      ui.returnSelection = opts.returnRecord.selection ?? null;
      return;
    }
    ui.returnRecord = null;
    ui.detailDirectReturn = false;
    const prevPage = typeof page === 'string' ? page : 'home';
    if (prevPage && prevPage !== 'gear-studio') {
      ui.returnPage = prevPage;
      ui.returnSelection = (prevPage === 'ledger' || prevPage === 'trend') && typeof expenseDetail !== 'undefined'
        ? expenseDetail
        : null;
    }
  }

  function leaveModule() {
    clearTimeout(ui.billTimer);
    document.title = '77记账';
    if (ui.returnRecord && ui.returnRecord.id != null) {
      const rr = ui.returnRecord;
      ui.returnRecord = null;
      ui.detailDirectReturn = false;
      const dest = rr.page && rr.page !== 'gear-studio' ? rr.page : 'ledger';
      if (typeof go === 'function') go(dest, rr.selection ?? null, false);
      const screen = el(dest);
      if (screen) screen.scrollTop = rr.scroll || 0;
      window.openRecord?.(rr.id, { returnList: rr.returnList ?? null });
      return;
    }
    const dest = ui.returnPage && ui.returnPage !== 'gear-studio' ? ui.returnPage : 'home';
    const sel = (dest === 'ledger' || dest === 'trend') ? ui.returnSelection : null;
    if (typeof go === 'function') go(dest, sel, false);
    if (dest === 'home') {
      document.querySelector('[data-service="gear"]')?.focus({ preventScroll: true });
    }
  }

  function open(initialTab = 'active', prefillRecord = null, opts = {}) {
    if (!el('gear-studio')) return false;
    bindChrome();
    captureReturnRoute(opts);
    ui.detailDirectReturn = false;
    ui.search = '';
    ui.searchOpen = false;
    ui.detailUid = '';
    ui.editingUid = '';
    ui.retiringUid = '';

    if (initialTab === 'create' || prefillRecord) {
      ui.view = 'editor';
      ui.editorReturnView = 'list';
      ui.directExternalCreate = Boolean(prefillRecord);
      ui.draft = makeDraftFromPrefill(prefillRecord, null);
    } else {
      ui.view = 'list';
      ui.directExternalCreate = false;
      ui.filter = initialTab === 'retired' ? 'retired' : 'active';
      ui.draft = null;
    }

    if (typeof go === 'function' && page !== 'gear-studio') {
      go('gear-studio', null, false);
    }
    const ok = render();
    const screen = el('gear-studio');
    if (screen) screen.scrollTop = 0;
    el('gear-studio-title')?.focus({ preventScroll: true });
    if (typeof remember === 'function') remember();
    return ok;
  }

  function openDetail(uid) {
    ui.detailUid = uid;
    ui.view = 'detail';
    render();
    const screen = el('gear-studio');
    if (screen) screen.scrollTop = 0;
    el('gear-studio-title')?.focus({ preventScroll: true });
    if (typeof remember === 'function') remember();
  }

  function openEditor(opts = {}) {
    ui.editingUid = opts.item?.uid || '';
    ui.editorReturnView = opts.returnView || (ui.view === 'detail' ? 'detail' : 'list');
    ui.directExternalCreate = false;
    if (opts.item) {
      ui.draft = makeDraftFromItem(opts.item);
    } else {
      ui.draft = makeDraftFromPrefill(opts.prefillRecord || null, opts.presetKey || null);
    }
    ui.view = 'editor';
    render();
    const screen = el('gear-studio');
    if (screen) screen.scrollTop = 0;
    el('gear-studio-title')?.focus({ preventScroll: true });
    if (typeof remember === 'function') remember();
  }

  function openBillPicker() {
    clearTimeout(ui.billTimer);
    ui.view = 'pick-bill';
    ui.billQuery = '';
    ui.billMinCents = 0;
    ui.billRows = [];
    ui.billHasMore = false;
    render();
    const screen = el('gear-studio');
    if (screen) screen.scrollTop = 0;
    el('gear-studio-title')?.focus({ preventScroll: true });
    if (typeof remember === 'function') remember();
  }

  function openRetireView(uid, fromView = 'detail') {
    ui.retiringUid = uid;
    ui.retireReturnView = fromView;
    ui.view = 'retire';
    render();
    const screen = el('gear-studio');
    if (screen) screen.scrollTop = 0;
    el('gear-studio-title')?.focus({ preventScroll: true });
    if (typeof remember === 'function') remember();
  }

  function focusGear(uid, opts = {}) {
    if (!el('gear-studio')) return false;
    bindChrome();
    captureReturnRoute(opts);
    ui.detailDirectReturn = Boolean(opts?.returnRecord?.id);
    const data = callNative('gearOverview');
    const all = [...(data?.activeItems || []), ...(data?.retiredItems || [])];
    const found = all.find(i => i.uid === uid);
    if (!found) {
      open('active', null, opts);
      toast('该装备已不在列表中');
      return true;
    }
    if (typeof go === 'function' && page !== 'gear-studio') {
      go('gear-studio', null, false);
    }
    openDetail(uid);
    return true;
  }

  function back() {
    if (window.ThemeTwoFieldPicker?.back?.()) return true;
    if (el('sheet')?.open) { window.closeSheet?.(); return true; }

    if (ui.view === 'pick-bill') {
      ui.view = ui.draft ? 'editor' : 'list';
      render();
      el('gear-studio-title')?.focus({ preventScroll: true });
      if (typeof remember === 'function') remember();
      return true;
    }

    if (ui.view === 'retire') {
      const target = ui.retireReturnView === 'detail' && ui.detailUid ? 'detail' : 'list';
      ui.retiringUid = '';
      ui.view = target;
      render();
      el('gear-studio-title')?.focus({ preventScroll: true });
      if (typeof remember === 'function') remember();
      return true;
    }

    if (ui.view === 'editor') {
      const leaveDirectly = ui.directExternalCreate;
      const target = ui.editorReturnView === 'detail' && ui.detailUid ? 'detail' : 'list';
      ui.editingUid = '';
      ui.draft = null;
      ui.directExternalCreate = false;
      if (leaveDirectly) {
        leaveModule();
        return true;
      }
      ui.view = target;
      render();
      el('gear-studio-title')?.focus({ preventScroll: true });
      if (typeof remember === 'function') remember();
      return true;
    }

    if (ui.view === 'detail') {
      if (ui.detailDirectReturn && ui.returnRecord?.id != null) {
        leaveModule();
        return true;
      }
      ui.detailUid = '';
      ui.view = 'list';
      render();
      el('gear-studio-title')?.focus({ preventScroll: true });
      if (typeof remember === 'function') remember();
      return true;
    }

    if (ui.searchOpen || ui.search) {
      ui.searchOpen = false;
      ui.search = '';
      render();
      return true;
    }

    leaveModule();
    return true;
  }

  function state() {
    return {
      view: ui.view === 'detail' ? 'detail' : 'list',
      detailUid: ui.view === 'detail' ? ui.detailUid : '',
      filter: ui.filter,
      returnPage: ui.returnPage,
      returnSelection: ui.returnSelection,
      returnRecord: ui.returnRecord,
      detailDirectReturn: Boolean(ui.detailDirectReturn),
    };
  }

  function restore(saved) {
    if (!el('gear-studio')) return;
    ui.filter = ['active', 'per-use', 'paid-off', 'retired'].includes(saved?.filter) ? saved.filter : 'active';
    ui.returnPage = saved?.returnPage && saved.returnPage !== 'gear-studio' ? saved.returnPage : 'home';
    ui.returnSelection = saved?.returnSelection ?? null;
    ui.returnRecord = saved?.returnRecord || null;
    ui.detailDirectReturn = Boolean(saved?.detailDirectReturn && ui.returnRecord?.id != null);
    ui.detailUid = saved?.view === 'detail' && saved?.detailUid ? saved.detailUid : '';
    ui.view = ui.detailUid ? 'detail' : 'list';
    ui.editingUid = '';
    ui.retiringUid = '';
    ui.draft = null;
    ui.directExternalCreate = false;
    bindChrome();
    if (typeof go === 'function') go('gear-studio', null, false);
    render();
  }

  function confirmDelete(item, onDeleted) {
    const runDelete = () => {
      const res = callNative('deleteGearItem', item.uid);
      if (!res?.ok) { toast(res?.error || '删除失败'); return; }
      afterMutation();
      onDeleted();
      toast(`已移除装备：${item.name}`);
    };
    if (typeof window.showSheet !== 'function') { runDelete(); return; }
    window.showSheet('移除装备档案', `<div class="gs-confirm-sheet">
      <p class="sheet-copy">确定将「<strong>${esc(item.name)}</strong>」（购入 ${fmtYuan(item.purchaseCents)}）从装备库移除？原记账账单会完整保留。</p>
      <div class="sheet-actions">
        <button type="button" id="gs-del-cancel">取消</button>
        <button type="button" class="danger" id="gs-del-ok">确认移除</button>
      </div>
    </div>`, 'gs-delete-confirm');
    el('gs-del-cancel').onclick = () => window.closeSheet();
    el('gs-del-ok').onclick = () => {
      window.closeSheet(false);
      runDelete();
    };
  }

  function renderError(body, msg) {
    body.innerHTML = `<section class="gs-deck-sheet gs-error-sheet" role="alert">
      <div class="gs-empty-stage">
        ${stickerImg('camera', 'gs-solo-sticker')}
        <h2>装备库暂时无法读取</h2>
        <p>${esc(msg)}</p>
        <div class="gs-inline-actions">
          <button type="button" class="gs-pill-cta" id="gs-retry-btn">重新加载</button>
        </div>
      </div>
    </section>`;
    el('gs-retry-btn').onclick = () => render();
  }

  /* =========================================================================
   * View 1: Unified Equipment Cost Ledger (Top 3-Col Summary + Single Sheet)
   * ========================================================================= */
  function renderListView(body, data) {
    const activeItems = data.activeItems || [];
    const retiredItems = data.retiredItems || [];
    const allItems = [...activeItems, ...retiredItems];
    const totalCount = allItems.length;
    const activeCount = activeItems.length;
    const retiredCount = retiredItems.length;
    const perUseActive = activeItems.filter(i => i.mode === 'PER_USE');
    const paidOffAll = allItems.filter(i => i.isPaidOffTarget);
    const paidOffCount = Number(data.paidOffCount || paidOffAll.length);
    const totalResaleCents = allItems.reduce((sum, i) => sum + Number(i.resaleCents || 0), 0);

    const summaryHeadRight = totalCount > 0
      ? `<span class="gs-summary-right">${paidOffCount > 0 ? `<span class="gs-summary-info">已回本 <b>${paidOffCount}</b> 件</span><span class="gs-dot">·</span>` : ''}<button type="button" class="gs-text-link" id="gs-summary-import">账单选入 ›</button></span>`
      : `<span class="gs-summary-info">按天陪伴 · 按次打卡</span>`;

    const summaryHtml = `
      <section class="gs-summary-panel" aria-label="装备回本总览">
        <div class="gs-summary-head">
          <span class="gs-summary-pill">日均回本账</span>
          ${summaryHeadRight}
        </div>
        <div class="gs-summary-metrics">
          <div class="gs-summary-col">
            <span class="gs-m-label">在役日均</span>
            <strong class="gs-m-val is-accent">${activeCount > 0 ? fmtYuan(data.activeDailyCostCents) : '—'}</strong>
            <span class="gs-m-sub">${activeCount > 0 ? '每天合计摊薄' : '按天自动折算'}</span>
          </div>
          <div class="gs-summary-col">
            <span class="gs-m-label">在役净值</span>
            <strong class="gs-m-val">${activeCount > 0 ? fmtCompactYuan(data.activeNetCostCents) : '—'}</strong>
            <span class="gs-m-sub">${activeCount > 0 ? `共 ${activeCount} 件服役` : '扣除回血净额'}</span>
          </div>
          <div class="gs-summary-col">
            <span class="gs-m-label">二手回血</span>
            <strong class="gs-m-val ${totalResaleCents > 0 ? 'is-mint' : ''}">${totalCount > 0 ? fmtCompactYuan(totalResaleCents) : '—'}</strong>
            <span class="gs-m-sub">${retiredCount > 0 ? `退役 ${retiredCount} 件` : '闲置转卖冲减'}</span>
          </div>
        </div>
      </section>`;

    // Empty State: Unified Sheet with Trio Sticker Stage + Borderless Sticker Shelf
    if (totalCount === 0) {
      body.innerHTML = `${summaryHtml}
        <section class="gs-deck-sheet" aria-label="开始登记装备">
          <div class="gs-empty-stage">
            <div class="gs-sticker-cluster" aria-hidden="true">
              ${stickerImg('laptop', 'gs-cluster-side is-left')}
              ${stickerImg('camera', 'gs-cluster-main')}
              ${stickerImg('dumbbell', 'gs-cluster-side is-right')}
            </div>
            <h2>把大件交给时间慢慢回本</h2>
            <p>登记数码、家电或年卡，每天见证持有成本变薄</p>
            <div class="gs-inline-actions">
              <button type="button" class="gs-pill-cta" id="gs-empty-create">＋ 手动登记</button>
              <button type="button" class="gs-pill-soft" id="gs-empty-import">从账单选入</button>
            </div>
          </div>
          <div class="gs-shelf-block">
            <div class="gs-shelf-head">
              <span>常见品类</span>
              <small>点图标直接登记</small>
            </div>
            <div class="gs-sticker-shelf">
              ${SHELF_TYPES.map(g => `
                <button type="button" class="gs-shelf-item" data-preset-key="${g.key}">
                  <span class="gs-shelf-icon">${stickerImg(g.key)}</span>
                  <span class="gs-shelf-label">${esc(g.label)}</span>
                </button>`).join('')}
            </div>
          </div>
        </section>`;

      el('gs-summary-import')?.addEventListener('click', () => openBillPicker());
      el('gs-empty-create').onclick = () => openEditor();
      el('gs-empty-import').onclick = () => openBillPicker();
      body.querySelectorAll('[data-preset-key]').forEach(btn => {
        btn.onclick = () => openEditor({ presetKey: btn.dataset.presetKey });
      });
      return;
    }

    // Populated State: Unified Sheet with Underline Tabs + Hairline Equipment Rows
    const q = ui.search.trim().toLowerCase();
    const matchesSearch = item => !q
      || String(item.name || '').toLowerCase().includes(q)
      || String(item.category || '').toLowerCase().includes(q)
      || String(item.note || '').toLowerCase().includes(q);

    const sourceList = ui.filter === 'retired'
      ? retiredItems
      : ui.filter === 'per-use'
        ? perUseActive
        : ui.filter === 'paid-off'
          ? paidOffAll
          : activeItems;
    const visibleList = sourceList.filter(matchesSearch);

    const emptyTabCopy = {
      active: '当前没有服役中的装备，可点右上角添置或从账单选入',
      'per-use': '暂无按次打卡的装备，健身年卡、相机或露营器材适合按次摊算',
      'paid-off': '还没有达到目标回本线的装备，陪伴越久成本越薄',
      retired: '暂无已退役归档或二手回血记录',
    }[ui.filter];

    const rowsHtml = visibleList.length
      ? `<div class="gs-row-list">${visibleList.map(renderGearRow).join('')}</div>`
      : `<div class="gs-tab-empty">
          <p>${q ? '没有找到匹配的装备记录' : emptyTabCopy}</p>
          <div class="gs-inline-actions">
            ${q
              ? '<button type="button" class="gs-pill-soft" id="gs-clear-q">清空筛选</button>'
              : ui.filter === 'per-use'
                ? '<button type="button" class="gs-pill-soft" id="gs-add-peruse">＋ 登记按次装备</button>'
                : '<button type="button" class="gs-pill-soft" id="gs-tab-import">从账单选入</button>'}
          </div>
        </div>`;

    const showSearchRow = ui.searchOpen || Boolean(q);

    body.innerHTML = `${summaryHtml}
      <section class="gs-deck-sheet" aria-label="装备明细">
        <div class="gs-sheet-bar">
          <div class="gs-tabs" role="tablist" aria-label="装备状态筛选">
            <button type="button" role="tab" data-gs-filter="active" aria-selected="${ui.filter === 'active'}">服役中${activeCount ? ` <i>${activeCount}</i>` : ''}</button>
            <button type="button" role="tab" data-gs-filter="per-use" aria-selected="${ui.filter === 'per-use'}">按次${perUseActive.length ? ` <i>${perUseActive.length}</i>` : ''}</button>
            <button type="button" role="tab" data-gs-filter="paid-off" aria-selected="${ui.filter === 'paid-off'}">已回本${paidOffAll.length ? ` <i>${paidOffAll.length}</i>` : ''}</button>
            <button type="button" role="tab" data-gs-filter="retired" aria-selected="${ui.filter === 'retired'}">已退役${retiredCount ? ` <i>${retiredCount}</i>` : ''}</button>
          </div>
          <div class="gs-bar-tools">
            ${totalCount >= 2 ? `<button type="button" class="gs-icon-tool" id="gs-toggle-search" aria-label="搜索装备" aria-pressed="${showSearchRow}">
              <svg class="budget-icon" aria-hidden="true"><use href="${assetsRoot()}budget-icons.svg#search"/></svg>
            </button>` : ''}
          </div>
        </div>

        ${showSearchRow ? `
          <div class="gs-inline-search">
            <svg class="budget-icon" aria-hidden="true"><use href="${assetsRoot()}budget-icons.svg#search"/></svg>
            <input type="search" id="gs-search-input" value="${esc(ui.search)}" placeholder="搜索装备名称、品类或备注" aria-label="搜索装备" autocomplete="off">
            ${q ? '<button type="button" class="gs-clear-btn" id="gs-search-clear" aria-label="清空搜索">×</button>' : ''}
          </div>` : ''}

        ${rowsHtml}
      </section>`;

    el('gs-summary-import')?.addEventListener('click', () => openBillPicker());
    el('gs-toggle-search')?.addEventListener('click', () => {
      ui.searchOpen = !ui.searchOpen;
      if (!ui.searchOpen) ui.search = '';
      render();
      if (ui.searchOpen) el('gs-search-input')?.focus();
    });
    el('gs-clear-q')?.addEventListener('click', () => { ui.search = ''; render(); });
    el('gs-add-peruse')?.addEventListener('click', () => openEditor({ presetKey: 'dumbbell' }));
    el('gs-tab-import')?.addEventListener('click', () => openBillPicker());

    body.querySelectorAll('[data-gs-filter]').forEach(btn => {
      btn.onclick = () => {
        ui.filter = btn.dataset.gsFilter;
        render();
        if (typeof remember === 'function') remember();
      };
    });

    const searchInput = el('gs-search-input');
    if (searchInput) {
      searchInput.oninput = () => {
        const pos = searchInput.selectionStart;
        ui.search = searchInput.value;
        render();
        const nextInput = el('gs-search-input');
        if (nextInput) { nextInput.focus(); try { nextInput.setSelectionRange(pos, pos); } catch (_) {} }
      };
    }
    el('gs-search-clear')?.addEventListener('click', () => { ui.search = ''; render(); });

    body.querySelectorAll('[data-open-gear]').forEach(btn => {
      btn.onclick = () => openDetail(btn.dataset.openGear);
    });

    body.querySelectorAll('[data-quick-checkin]').forEach(btn => {
      btn.onclick = e => {
        e.stopPropagation();
        const uid = btn.dataset.quickCheckin;
        const res = callNative('incrementGearUse', uid, 1);
        if (!res?.ok) { toast(res?.error || '打卡失败'); return; }
        render();
        afterMutation();
        toast(`已打卡 · 累计使用 ${res.useCount} 次`);
      };
    });
  }

  function renderGearRow(item) {
    const isRetired = item.status === 'RETIRED';
    const byUse = item.mode === 'PER_USE';
    const surplus = Number(item.recoupSurplusCents || 0);
    const resale = Number(item.resaleCents || 0);
    const useCount = Number(item.useCount || 0);
    const pct = item.targetProgressPct != null ? Number(item.targetProgressPct) : null;
    const unitWaiting = byUse && useCount === 0 && Number(item.netCostCents || 0) > 0;

    let tagHtml = '';
    if (surplus > 0) tagHtml = `<span class="gs-tag is-mint">净赚 +${fmtCompactYuan(surplus)}</span>`;
    else if (item.isPaidOffTarget) tagHtml = `<span class="gs-tag is-mint">已回本</span>`;
    else if (isRetired) tagHtml = `<span class="gs-tag is-butter">已退役</span>`;
    else if (byUse) tagHtml = `<span class="gs-tag is-lavender">按次</span>`;

    const metaSegs = [`购入 ${fmtCompactYuan(item.purchaseCents)}`];
    if (resale > 0) metaSegs.push(`回血 ${fmtCompactYuan(resale)}`);
    metaSegs.push(`${isRetired ? '服役' : '陪伴'} ${item.holdingDays}天`);
    if (useCount > 0 || byUse) metaSegs.push(`${useCount}次`);
    const metaHtml = metaSegs.map(s => `<span class="gs-nowrap">${esc(s)}</span>`).join(' · ');

    const meterHtml = pct != null && item.targetUnitCents != null ? `
      <span class="gs-row-meter">
        <span class="gs-thin-track"><i class="${item.isPaidOffTarget ? 'is-mint' : ''}" style="width:${Math.max(5, Math.min(100, pct))}%"></i></span>
        <small>${pct}%</small>
      </span>` : '';

    const toneCls = item.isPaidOffTarget || surplus > 0 ? 'is-mint' : isRetired ? 'is-muted' : 'is-accent';

    const rightTrail = !isRetired && byUse
      ? `<div class="gs-row-side">
          ${unitWaiting
            ? `<span class="gs-row-wait">待打卡</span>`
            : `<span class="gs-row-price ${toneCls}"><strong>${fmtYuan(item.primaryUnitCostCents)}</strong><small>${esc(item.unitSuffix)}</small></span>`}
          <button type="button" class="gs-mini-checkin" data-quick-checkin="${esc(item.uid)}" aria-label="打卡一次：${esc(item.name)}">＋打卡</button>
        </div>`
      : `<div class="gs-row-side is-link-only">
          <span class="gs-row-price ${toneCls}"><strong>${fmtYuan(item.primaryUnitCostCents)}</strong><small>${esc(item.unitSuffix)}</small></span>
          <span class="gs-row-sub">${resale > 0 ? `净花 ${fmtCompactYuan(item.netCostCents)}` : (useCount > 0 && item.perUseCostCents != null ? `${fmtYuan(item.perUseCostCents)}/次` : '查看详情')} ›</span>
        </div>`;

    return `<article class="gs-item-row${isRetired ? ' is-retired' : ''}" data-gear-uid="${esc(item.uid)}">
      <button type="button" class="gs-item-open" data-open-gear="${esc(item.uid)}">
        <span class="gs-row-icon">${stickerImg(item.icon)}</span>
        <span class="gs-row-copy">
          <span class="gs-row-title"><strong>${esc(item.name)}</strong>${tagHtml}</span>
          ${meterHtml}
          <span class="gs-row-meta">${metaHtml}</span>
        </span>
      </button>
      ${rightTrail}
    </article>`;
  }

  /* =========================================================================
   * View 2: Dedicated Equipment Detail Page (Modeled on #goal-detail)
   * ========================================================================= */
  function renderDetailView(body, data) {
    const allItems = [...(data.activeItems || []), ...(data.retiredItems || [])];
    const item = allItems.find(i => i.uid === ui.detailUid);
    if (!item) {
      ui.detailUid = '';
      ui.view = 'list';
      renderListView(body, data);
      return;
    }

    const isRetired = item.status === 'RETIRED';
    const byUse = item.mode === 'PER_USE';
    const surplus = Number(item.recoupSurplusCents || 0);
    const resale = Number(item.resaleCents || 0);
    const useCount = Number(item.useCount || 0);
    const pct = item.targetProgressPct != null ? Number(item.targetProgressPct) : null;
    const unitWaiting = byUse && useCount === 0 && Number(item.netCostCents || 0) > 0;
    const meta = typeMeta(item.icon);

    const statusBadge = surplus > 0
      ? `<span class="gs-tag is-mint">二手溢价净赚 +${fmtYuan(surplus)}</span>`
      : item.isPaidOffTarget
        ? `<span class="gs-tag is-mint">已达成回本目标</span>`
        : isRetired
          ? `<span class="gs-tag is-butter">已退役归档</span>`
          : `<span class="gs-tag ${byUse ? 'is-lavender' : 'is-peach'}">${esc(meta.label)} · ${byUse ? '按次打卡' : '按天陪伴'}</span>`;

    const thirdColLabel = resale > 0 || isRetired ? '二手回血' : '累计打卡';
    const thirdColVal = resale > 0 || isRetired ? fmtYuan(resale) : `${useCount} 次`;
    const thirdColSub = resale > 0 ? `净成本 ${fmtCompactYuan(item.netCostCents)}` : (byUse ? '每次打卡立减单价' : (useCount > 0 && item.perUseCostCents != null ? `折合 ${fmtYuan(item.perUseCostCents)}/次` : '可顺手记录次数'));

    const isPaidOff = Boolean(item.isPaidOffTarget || surplus > 0);
    const diplomaBadgeIcon = isPaidOff
      ? '<svg class="gs-diploma-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.4 1.8 5.6 8 8.8l6.2-3.2L8 2.4z"/><path d="M4.2 7v3.6c0 1.3 1.7 2.4 3.8 2.4s3.8-1.1 3.8-2.4V7"/><path d="M13.8 6.2v4.1"/></svg>'
      : '<svg class="gs-diploma-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.3" y="3.2" width="11.4" height="9.6" rx="2.4"/><path d="M5.2 6.8h5.6M5.2 9.4h3.6"/></svg>';
    const diplomaBadgeLabel = isPaidOff ? '领毕业证' : (isRetired ? '退役纪念' : '服役打卡');

    body.innerHTML = `
      <section class="gs-deck-sheet gs-detail-card" aria-label="装备详情总览">
        <div class="gs-detail-head">
          <div class="gs-detail-icon">${stickerImg(item.icon)}</div>
          <div class="gs-detail-title">
            <h2>${esc(item.name)}</h2>
            ${statusBadge}
          </div>
          <button type="button" class="gs-diploma-pill${isPaidOff ? ' is-mint' : ''}" id="gs-det-poster">
            ${diplomaBadgeIcon}
            <span>${diplomaBadgeLabel} ›</span>
          </button>
        </div>

        <div class="gs-detail-Readout">
          <div class="gs-detail-figure">
            <span class="gs-m-label">${unitWaiting ? '待首次打卡激活单次成本' : '当前摊薄成本'}</span>
            <div class="gs-detail-big ${item.isPaidOffTarget || surplus > 0 ? 'is-mint' : ''}">
              ${unitWaiting
                ? `<strong>${fmtYuan(item.netCostCents)}</strong><small>待摊净值</small>`
                : `<strong>${fmtYuan(item.primaryUnitCostCents)}</strong><small>${esc(item.unitSuffix)}</small>`}
            </div>
          </div>
          ${item.targetUnitCents != null ? `
            <span class="gs-detail-target">目标 ≤ ${fmtYuan(item.targetUnitCents)}${esc(item.unitSuffix)}${pct != null ? ` · ${pct}%` : ''}</span>
          ` : `
            <span class="gs-detail-target">日均 ${fmtYuan(item.dailyCostCents)}/天</span>
          `}
        </div>

        ${pct != null ? `
          <div class="gs-detail-bar">
            <span class="gs-thin-track is-tall"><i class="${item.isPaidOffTarget ? 'is-mint' : ''}" style="width:${Math.max(4, Math.min(100, pct))}%"></i></span>
          </div>` : ''}

        <dl class="gs-detail-metrics">
          <div>
            <dt>购入实付</dt>
            <dd>${fmtCompactYuan(item.purchaseCents)}</dd>
            <small>${esc(item.purchasedDate)}</small>
          </div>
          <div>
            <dt>${isRetired ? '服役时长' : '已陪伴'}</dt>
            <dd>${item.holdingDays} 天</dd>
            <small>${isRetired && item.retiredDate ? `${esc(item.retiredDate)} 退役` : `日均 ${fmtYuan(item.dailyCostCents)}`}</small>
          </div>
          <div>
            <dt>${thirdColLabel}</dt>
            <dd>${thirdColVal}</dd>
            <small>${esc(thirdColSub)}</small>
          </div>
        </dl>

        ${item.note || item.sourceRecordUid ? `
          <div class="gs-detail-notes">
            ${item.note ? `<p>${esc(item.note)}</p>` : ''}
            ${item.sourceRecordUid ? `<small class="gs-linked-hint">关联自账本消费记录</small>` : ''}
          </div>` : ''}

        <div class="gs-detail-actions">
          ${isRetired ? `
            <button type="button" class="gs-pill-cta" id="gs-det-reactivate">恢复服役</button>
            <button type="button" class="gs-pill-soft is-danger" id="gs-det-delete">移除档案</button>
          ` : `
            <button type="button" class="gs-pill-cta" id="gs-det-checkin">＋ 打卡一次${useCount > 0 ? `（已 ${useCount} 次）` : ''}</button>
            <button type="button" class="gs-pill-soft" id="gs-det-retire">退役 / 回血</button>
          `}
        </div>
      </section>

      ${!isRetired ? `
        <div class="gs-detail-foot">
          ${useCount > 0 ? `<button type="button" class="gs-subtle-btn" id="gs-det-undo-use">撤销 1 次误打卡</button><span>·</span>` : ''}
          <button type="button" class="gs-subtle-btn is-danger" id="gs-det-delete">移除装备档案</button>
        </div>` : ''}`;

    el('gs-det-checkin')?.addEventListener('click', () => {
      const res = callNative('incrementGearUse', item.uid, 1);
      if (!res?.ok) { toast(res?.error || '打卡失败'); return; }
      render();
      afterMutation();
      toast(`打卡成功 · 累计 ${res.useCount} 次`);
    });

    el('gs-det-undo-use')?.addEventListener('click', () => {
      const res = callNative('incrementGearUse', item.uid, -1);
      if (!res?.ok) { toast(res?.error || '调整失败'); return; }
      render();
      afterMutation();
      toast(`已撤回 · 当前累计 ${res.useCount} 次`);
    });

    el('gs-det-retire')?.addEventListener('click', () => openRetireView(item.uid, 'detail'));

    el('gs-det-reactivate')?.addEventListener('click', () => {
      const res = callNative('retireGearItem', JSON.stringify({ uid: item.uid, action: 'REACTIVATE' }));
      if (!res?.ok) { toast(res?.error || '恢复失败'); return; }
      render();
      afterMutation();
      toast('已恢复为服役中');
    });

    el('gs-det-delete')?.addEventListener('click', () => {
      confirmDelete(item, () => {
        ui.detailUid = '';
        ui.view = 'list';
        render();
      });
    });

    el('gs-det-poster')?.addEventListener('click', () => {
      window.ThemeTwoSocialPosters?.openGearPoster?.(item);
    });
  }

  /* =========================================================================
   * View 3: Editor View (Canvas Stage + Single Hairline Sheet — Like #manual)
   * ========================================================================= */
  function renderEditorView(body, data) {
    const allItems = [...(data.activeItems || []), ...(data.retiredItems || [])];
    const editingItem = ui.editingUid ? allItems.find(i => i.uid === ui.editingUid) : null;
    if (ui.editingUid && !editingItem) {
      ui.editingUid = '';
      ui.view = 'list';
      renderListView(body, data);
      return;
    }
    if (!ui.draft) {
      ui.draft = editingItem ? makeDraftFromItem(editingItem) : makeDraftFromPrefill(null, null);
    }
    const d = ui.draft;
    const curMeta = typeMeta(d.icon);

    const stageLinkHtml = !ui.editingUid
      ? (d.sourceRecordUid
        ? `<div class="gs-stage-linked">
            <span class="gs-linked-title">${esc(d.sourceTitle || '已关联账单')}</span>
            ${d.sourceAmountText ? `<b class="gs-linked-amt">${esc(d.sourceAmountText)}</b>` : ''}
            <button type="button" class="gs-stage-repick" id="gs-repick-bill">重选 ›</button>
          </div>`
        : `<button type="button" class="gs-stage-import" id="gs-open-bill-picker">从历史消费账单选入 ›</button>`)
      : '';

    body.innerHTML = `
      <form id="gs-editor-form" class="gs-editor-form" novalidate>
        <div class="gs-stage">
          <div class="gs-stage-figure">
            <label class="gs-stage-label" for="gs-price">购入实付</label>
            <div class="gs-stage-amount">
              <span>¥</span>
              <input type="text" inputmode="decimal" id="gs-price" value="${esc(d.price)}" placeholder="0.00" autocomplete="off" required>
            </div>
            ${stageLinkHtml}
          </div>
          <div class="gs-stage-badge" id="gs-stage-badge" aria-hidden="true">
            ${stickerImg(d.icon, 'gs-stage-art')}
            <span id="gs-stage-cat">${esc(curMeta.label)}</span>
          </div>
        </div>

        <section class="gs-deck-sheet gs-form-sheet">
          <div class="gs-picker-shelf" role="radiogroup" aria-label="选择装备品类">
            ${GEAR_TYPES.map(g => `
              <button type="button" class="gs-type-option" role="radio" data-pick-icon="${g.key}" aria-checked="${d.icon === g.key}">
                <span class="gs-type-art">${stickerImg(g.key)}</span>
                <span class="gs-type-name">${esc(g.label)}</span>
              </button>`).join('')}
          </div>

          <label class="gs-line-field" for="gs-name">
            <span class="gs-field-key">装备名称</span>
            <input type="text" id="gs-name" maxlength="48" value="${esc(d.name)}" placeholder="如：iPhone 16 Pro、工学椅" autocomplete="off" required>
          </label>

          <label class="gs-line-field gs-date-row" for="gs-date">
            <span class="gs-field-key">购入日期</span>
            <input type="date" id="gs-date" value="${esc(d.purchasedDate)}" required>
          </label>

          <div class="gs-line-field">
            <span class="gs-field-key">摊算方式</span>
            <div class="gs-seg-inline" role="radiogroup" aria-label="选择回本摊算方式">
              <button type="button" role="radio" data-pick-mode="DAILY" aria-checked="${d.mode === 'DAILY'}">按天陪伴</button>
              <button type="button" role="radio" data-pick-mode="PER_USE" aria-checked="${d.mode === 'PER_USE'}">按次打卡</button>
            </div>
          </div>

          <div class="gs-line-field is-target-block">
            <label class="gs-line-inner" for="gs-target">
              <span class="gs-field-key" id="gs-target-key">目标回本线</span>
              <input type="text" inputmode="decimal" id="gs-target" value="${esc(d.target)}" placeholder="${d.mode === 'PER_USE' ? '选填，如 20 元/次' : '选填，如 5 元/天'}" autocomplete="off">
            </label>
            <div class="gs-mini-tags" id="gs-target-chips" role="group" aria-label="快捷目标线"></div>
          </div>

          <div class="gs-line-field">
            <span class="gs-field-key">已用次数</span>
            <div class="gs-mini-stepper" role="group" aria-label="调整使用次数">
              <button type="button" id="gs-use-dec" aria-label="减少 1 次">−</button>
              <input type="number" id="gs-uses" min="0" max="1000000" step="1" inputmode="numeric" value="${Number(d.useCount || 0)}" aria-label="累计使用次数">
              <button type="button" id="gs-use-inc" aria-label="增加 1 次">＋</button>
            </div>
          </div>

          <label class="gs-line-field" for="gs-note">
            <span class="gs-field-key">备注</span>
            <input type="text" id="gs-note" maxlength="200" value="${esc(d.note)}" placeholder="选填，如配置、入手渠道或保修" autocomplete="off">
          </label>
        </section>

        <p class="gs-forecast-pill" id="gs-live-preview" aria-live="polite"></p>
        <p id="gs-form-error" class="gs-form-error" role="alert" hidden></p>

        <div class="gs-submit-wrap">
          <button type="submit" class="gs-pill-cta is-wide">${ui.editingUid ? '保存修改' : '加入装备库'}</button>
        </div>
      </form>`;

    window.ThemeTwoFieldPicker?.scan?.(body);

    const nameEl = el('gs-name');
    const priceEl = el('gs-price');
    const dateEl = el('gs-date');
    const targetEl = el('gs-target');
    const usesEl = el('gs-uses');
    const noteEl = el('gs-note');
    const previewEl = el('gs-live-preview');

    function syncDraft() {
      d.name = nameEl.value;
      d.price = priceEl.value;
      d.purchasedDate = dateEl.value || todayIso();
      d.target = targetEl.value;
      d.useCount = Math.max(0, Math.min(1000000, parseInt(usesEl.value || '0', 10) || 0));
      d.note = noteEl.value;
    }

    function refreshTargetTags() {
      const presets = d.mode === 'PER_USE' ? PER_USE_TARGETS : DAILY_TARGETS;
      targetEl.placeholder = d.mode === 'PER_USE' ? '选填，如 20 元/次' : '选填，如 5 元/天';
      const host = el('gs-target-chips');
      if (!host) return;
      host.innerHTML = presets.map(p => `<button type="button" class="gs-mini-tag" data-target-val="${p.val}" aria-pressed="${targetEl.value.trim() === p.val}">${p.label}</button>`).join('');
      host.querySelectorAll('[data-target-val]').forEach(chip => {
        chip.onclick = () => {
          const val = chip.dataset.targetVal;
          targetEl.value = targetEl.value.trim() === val ? '' : val;
          syncDraft();
          refreshTargetTags();
          refreshForecast();
        };
      });
    }

    function refreshForecast() {
      syncDraft();
      const cents = parseYuanToCents(d.price);
      if (!cents) {
        previewEl.textContent = d.mode === 'PER_USE' ? '输入购入金额后，自动测算单次打卡回本进度' : '输入购入金额后，自动测算持有日均成本';
        return;
      }
      const resale = editingItem ? Number(editingItem.resaleCents || 0) : 0;
      const net = Math.max(0, cents - resale);
      const endIso = editingItem?.status === 'RETIRED' && editingItem.retiredDate ? editingItem.retiredDate : todayIso();
      const days = holdingDaysBetween(d.purchasedDate, endIso);
      const daily = Math.round(net / days);
      const targetCents = parseYuanToCents(d.target);

      if (d.mode === 'PER_USE') {
        const perUse = d.useCount > 0 ? Math.round(net / d.useCount) : null;
        const needUses = targetCents ? Math.max(1, Math.ceil(net / targetCents)) : null;
        const head = perUse != null ? `当前 ${fmtYuan(perUse)}/次` : `净投入 ${fmtYuan(net)}`;
        const tail = needUses
          ? (d.useCount >= needUses ? '已达成目标回本线' : `累计打卡 ${needUses} 次即回本`)
          : `已陪伴 ${days} 天（日均 ${fmtYuan(daily)}）`;
        previewEl.textContent = `${head} · ${tail}`;
      } else {
        const needDays = targetCents ? Math.max(1, Math.ceil(net / targetCents)) : null;
        const tail = needDays
          ? (days >= needDays ? '已达成目标回本线' : `再陪伴 ${needDays - days} 天即达标`)
          : `已持有 ${days} 天`;
        previewEl.textContent = `当前约 ${fmtYuan(daily)}/天 · ${tail}`;
      }
    }

    el('gs-open-bill-picker')?.addEventListener('click', () => { syncDraft(); openBillPicker(); });
    el('gs-repick-bill')?.addEventListener('click', () => { syncDraft(); openBillPicker(); });

    body.querySelectorAll('[data-pick-icon]').forEach(btn => {
      btn.onclick = () => {
        const prevMeta = typeMeta(d.icon);
        d.icon = btn.dataset.pickIcon;
        const nextMeta = typeMeta(d.icon);
        body.querySelectorAll('[data-pick-icon]').forEach(b => b.setAttribute('aria-checked', String(b === btn)));
        const badgeBox = el('gs-stage-badge');
        if (badgeBox) badgeBox.innerHTML = `${stickerImg(d.icon, 'gs-stage-art')}<span id="gs-stage-cat">${esc(nextMeta.label)}</span>`;
        if (!ui.editingUid && !d.target && d.useCount === 0 && d.mode === prevMeta.defaultMode && nextMeta.defaultMode !== d.mode) {
          d.mode = nextMeta.defaultMode;
          body.querySelectorAll('[data-pick-mode]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.pickMode === d.mode)));
          refreshTargetTags();
        }
        refreshForecast();
      };
    });

    body.querySelectorAll('[data-pick-mode]').forEach(btn => {
      btn.onclick = () => {
        d.mode = btn.dataset.pickMode;
        body.querySelectorAll('[data-pick-mode]').forEach(b => b.setAttribute('aria-checked', String(b === btn)));
        refreshTargetTags();
        refreshForecast();
      };
    });

    el('gs-use-dec').onclick = () => {
      usesEl.value = String(Math.max(0, (parseInt(usesEl.value || '0', 10) || 0) - 1));
      refreshForecast();
    };
    el('gs-use-inc').onclick = () => {
      usesEl.value = String(Math.min(1000000, (parseInt(usesEl.value || '0', 10) || 0) + 1));
      refreshForecast();
    };

    [nameEl, priceEl, dateEl, targetEl, usesEl, noteEl].forEach(ctrl => {
      ctrl.addEventListener('input', () => {
        if (ctrl === targetEl) refreshTargetTags();
        refreshForecast();
      });
      ctrl.addEventListener('change', refreshForecast);
    });

    refreshTargetTags();
    refreshForecast();

    el('gs-editor-form').onsubmit = e => {
      e.preventDefault();
      syncDraft();
      const errEl = el('gs-form-error');
      const cleanName = d.name.trim();
      const purchaseCents = parseYuanToCents(d.price);
      const rawTarget = d.target.trim();
      const targetUnitCents = rawTarget ? parseYuanToCents(rawTarget) : null;

      if (!purchaseCents) {
        errEl.textContent = '请填写大于 0 的购入实付金额';
        errEl.hidden = false;
        priceEl.focus();
        return;
      }
      if (!cleanName) {
        errEl.textContent = '请填写装备名称';
        errEl.hidden = false;
        nameEl.focus();
        return;
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.purchasedDate)) {
        errEl.textContent = '请选择有效的购入日期';
        errEl.hidden = false;
        dateEl.focus();
        return;
      }
      if (rawTarget && !targetUnitCents) {
        errEl.textContent = '目标回本线请输入大于 0 的金额，或留空';
        errEl.hidden = false;
        targetEl.focus();
        return;
      }
      errEl.hidden = true;

      const meta = typeMeta(d.icon);
      const payload = {
        name: cleanName,
        icon: meta.key,
        category: meta.label,
        purchaseCents,
        purchasedDate: d.purchasedDate,
        mode: d.mode,
        useCount: d.useCount,
        targetUnitCents,
        sourceRecordUid: d.sourceRecordUid || '',
        note: d.note.trim(),
      };
      if (ui.editingUid) payload.uid = ui.editingUid;

      const res = callNative('saveGearItem', JSON.stringify(payload));
      if (!res?.ok) {
        errEl.textContent = res?.error || '保存失败，请重试';
        errEl.hidden = false;
        return;
      }

      const wasEditing = Boolean(ui.editingUid);
      const nextView = wasEditing && ui.editorReturnView === 'detail' && ui.detailUid ? 'detail' : 'list';
      ui.editingUid = '';
      ui.draft = null;
      ui.directExternalCreate = false;
      ui.view = nextView;
      if (!wasEditing) ui.filter = 'active';
      render();
      const screen = el('gear-studio');
      if (screen) screen.scrollTop = 0;
      afterMutation();
      toast(wasEditing ? `已更新：${cleanName}` : `已加入装备库：${cleanName}`);
    };
  }

  /* =========================================================================
   * View 4: Bill Picker View (Compact Search + Monthly Hairline Sheet)
   * ========================================================================= */
  function renderBillPickerView(body) {
    body.innerHTML = `
      <div class="gs-picker-top">
        <form id="gs-bill-search-form" class="gs-search-pill" role="search">
          <svg class="budget-icon" aria-hidden="true"><use href="${assetsRoot()}budget-icons.svg#search"/></svg>
          <input type="search" id="gs-bill-query" value="${esc(ui.billQuery)}" placeholder="搜商户、分类或备注" aria-label="搜索消费账单" enterkeyhint="search" autocomplete="off">
          <button type="button" class="gs-clear-btn" id="gs-bill-clear" aria-label="清空搜索" ${ui.billQuery ? '' : 'hidden'}>×</button>
        </form>
        <div class="gs-mini-tags is-thresholds" role="group" aria-label="金额筛选">
          ${BILL_THRESHOLDS.map(t => `<button type="button" class="gs-mini-tag" data-min-cents="${t.cents}" aria-pressed="${ui.billMinCents === t.cents}">${t.label}</button>`).join('')}
        </div>
      </div>
      <div id="gs-bill-results" class="gs-bill-groups"></div>
      <div class="gs-submit-wrap" id="gs-bill-more-wrap" hidden>
        <button type="button" class="gs-pill-soft" id="gs-bill-more">加载更多</button>
      </div>`;

    const qInput = el('gs-bill-query');
    const clearBtn = el('gs-bill-clear');
    const moreWrap = el('gs-bill-more-wrap');

    const runSearch = () => {
      clearTimeout(ui.billTimer);
      ui.billQuery = qInput.value.trim();
      clearBtn.hidden = !ui.billQuery;
      ui.billRows = [];
      ui.billHasMore = false;
      loadMoreBills();
    };

    qInput.oninput = e => {
      clearBtn.hidden = !qInput.value;
      clearTimeout(ui.billTimer);
      if (!e.isComposing) ui.billTimer = setTimeout(runSearch, 180);
    };
    qInput.addEventListener('compositionend', () => {
      clearTimeout(ui.billTimer);
      ui.billTimer = setTimeout(runSearch, 180);
    });
    el('gs-bill-search-form').onsubmit = e => {
      e.preventDefault();
      runSearch();
      qInput.blur();
    };
    clearBtn.onclick = () => {
      qInput.value = '';
      runSearch();
      qInput.focus();
    };

    body.querySelectorAll('[data-min-cents]').forEach(btn => {
      btn.onclick = () => {
        ui.billMinCents = Number(btn.dataset.minCents || 0);
        body.querySelectorAll('[data-min-cents]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
        ui.billRows = [];
        ui.billHasMore = false;
        loadMoreBills();
      };
    });

    el('gs-bill-more').onclick = () => loadMoreBills();
    if (moreWrap) moreWrap.hidden = true;

    if (ui.billRows.length) drawBillRows();
    else loadMoreBills();
  }

  function loadMoreBills() {
    const host = el('gs-bill-results');
    const moreWrap = el('gs-bill-more-wrap');
    if (!host) return;
    const filter = {
      query: ui.billQuery,
      allBooks: true,
      direction: 'EXPENSE',
      limit: 40,
      offset: ui.billRows.length,
    };
    if (ui.billMinCents > 0) filter.minAmountCents = ui.billMinCents;
    const res = callNative('advancedSearchBills', JSON.stringify(filter));
    if (!res?.ok) {
      host.innerHTML = `<section class="gs-deck-sheet"><div class="gs-tab-empty"><p>${esc(res?.error || '账单读取失败')}</p>
        <div class="gs-inline-actions"><button type="button" class="gs-pill-soft" id="gs-bill-retry">重试</button></div></div></section>`;
      el('gs-bill-retry')?.addEventListener('click', () => loadMoreBills());
      if (moreWrap) moreWrap.hidden = true;
      return;
    }
    const items = (res.items || []).filter(r => Number(r.amountCents || 0) > 0 && !r.refund);
    ui.billRows.push(...items);
    ui.billHasMore = Boolean(res.hasMore);
    drawBillRows();
  }

  function drawBillRows() {
    const host = el('gs-bill-results');
    const moreWrap = el('gs-bill-more-wrap');
    if (!host) return;
    if (!ui.billRows.length) {
      host.innerHTML = `<section class="gs-deck-sheet"><div class="gs-tab-empty">
        <p>${ui.billMinCents > 0 || ui.billQuery ? '未找到符合筛选条件的支出账单' : '当前账本暂无支出账单'}</p>
        <div class="gs-inline-actions"><button type="button" class="gs-pill-soft" id="gs-manual-instead">改为手动填写</button></div>
      </div></section>`;
      el('gs-manual-instead').onclick = () => openEditor();
      if (moreWrap) moreWrap.hidden = true;
      return;
    }

    const groups = new Map();
    const byUid = new Map();
    for (const r of ui.billRows) {
      byUid.set(r.uid, r);
      const ym = typeof window.localMonth === 'function' ? window.localMonth(r.occurredAt) : todayIso().slice(0, 7);
      if (!groups.has(ym)) groups.set(ym, []);
      groups.get(ym).push(r);
    }

    let html = '';
    for (const [ym, rows] of groups) {
      html += `<section class="gs-month-group">
        <h2 class="gs-month-label">${esc(ym.slice(0, 4))}年${Number(ym.slice(5))}月</h2>
        <div class="gs-deck-sheet gs-bill-sheet">
          ${rows.map(r => {
            const d = new Date(r.occurredAt);
            const dateStr = `${d.getMonth() + 1}月${d.getDate()}日`;
            const artHtml = window.ThemeTwoCategoryIcons?.billArt
              ? window.ThemeTwoCategoryIcons.billArt(r, r.category, 'EXPENSE')
              : stickerImg(inferGearKey(`${r.merchant || ''} ${r.category || ''}`));
            const title = r.merchant || r.category || '消费支出';
            return `<button type="button" class="gs-bill-line" data-pick-bill-uid="${esc(r.uid)}">
              <span class="gs-bill-art">${artHtml}</span>
              <span class="gs-bill-info">
                <strong>${esc(title)}</strong>
                <small>${esc(dateStr)}${r.category ? ` · ${esc(r.category)}` : ''}${r.bookName ? ` · ${esc(r.bookName)}` : ''}</small>
              </span>
              <b class="gs-bill-price">${fmtYuan(r.amountCents)}</b>
            </button>`;
          }).join('')}
        </div>
      </section>`;
    }
    host.innerHTML = html;
    if (moreWrap) moreWrap.hidden = !ui.billHasMore;

    host.querySelectorAll('[data-pick-bill-uid]').forEach(btn => {
      btn.onclick = () => {
        const rec = byUid.get(btn.dataset.pickBillUid);
        if (rec) openEditor({ prefillRecord: rec, returnView: 'list' });
      };
    });
  }

  /* =========================================================================
   * View 5: Retire & Resale View (Canvas Stage + Single Hairline Sheet)
   * ========================================================================= */
  function renderRetireView(body, data) {
    const activeItems = data.activeItems || [];
    const item = activeItems.find(i => i.uid === ui.retiringUid);
    if (!item) {
      ui.retiringUid = '';
      ui.view = 'list';
      renderListView(body, data);
      return;
    }

    const p50 = ((Math.round(item.purchaseCents * 0.5)) / 100).toFixed(2);
    const p70 = ((Math.round(item.purchaseCents * 0.7)) / 100).toFixed(2);

    body.innerHTML = `
      <form id="gs-retire-form" class="gs-editor-form" novalidate>
        <div class="gs-stage">
          <div class="gs-stage-figure">
            <label class="gs-stage-label" for="gs-retire-resale">二手卖出回血（无回血填 0）</label>
            <div class="gs-stage-amount">
              <span>¥</span>
              <input type="text" inputmode="decimal" id="gs-retire-resale" value="0.00" placeholder="0.00" autocomplete="off">
            </div>
            <div class="gs-mini-tags is-retire-presets" role="group" aria-label="回血快捷估值">
              <button type="button" class="gs-mini-tag" data-resale-val="0.00" aria-pressed="true">无回血</button>
              <button type="button" class="gs-mini-tag" data-resale-val="${p50}" aria-pressed="false">5折估值</button>
              <button type="button" class="gs-mini-tag" data-resale-val="${p70}" aria-pressed="false">7折估值</button>
            </div>
          </div>
          <div class="gs-stage-badge" aria-hidden="true">
            ${stickerImg(item.icon, 'gs-stage-art')}
            <span>${esc(item.name)}</span>
          </div>
        </div>

        <section class="gs-deck-sheet gs-form-sheet">
          <div class="gs-line-field">
            <span class="gs-field-key">原购入实付</span>
            <span class="gs-field-static">${fmtYuan(item.purchaseCents)}</span>
          </div>

          <label class="gs-line-field gs-date-row" for="gs-retire-date">
            <span class="gs-field-key">退役日期</span>
            <input type="date" id="gs-retire-date" value="${esc(todayIso())}" required>
          </label>

          <div class="gs-line-field">
            <span class="gs-field-key">最终净花费</span>
            <strong class="gs-field-static" id="gs-retire-net-readout"></strong>
          </div>

          <button type="button" class="gs-line-field gs-switch-row" id="gs-retire-inc-toggle" role="switch" aria-checked="true">
            <span class="gs-switch-copy">
              <span class="gs-field-key">记入「二手回血」收入账单</span>
              <small id="gs-retire-inc-hint">当回血金额大于 0 时自动在当前账本生成收入</small>
            </span>
            <span class="gs-switch-track" aria-hidden="true"></span>
          </button>
        </section>

        <p class="gs-forecast-pill" id="gs-retire-forecast" aria-live="polite"></p>
        <p id="gs-retire-error" class="gs-form-error" role="alert" hidden></p>

        <div class="gs-submit-wrap">
          <button type="submit" class="gs-pill-cta is-wide">确认退役归档</button>
        </div>
      </form>`;

    window.ThemeTwoFieldPicker?.scan?.(body);

    const resaleInput = el('gs-retire-resale');
    const dateInput = el('gs-retire-date');
    const netReadout = el('gs-retire-net-readout');
    const forecastEl = el('gs-retire-forecast');
    const incToggle = el('gs-retire-inc-toggle');
    const incHint = el('gs-retire-inc-hint');
    let recordIncome = true;

    function syncRetire() {
      const resaleCents = parseNonNegYuanToCents(resaleInput.value);
      body.querySelectorAll('[data-resale-val]').forEach(chip => {
        chip.setAttribute('aria-pressed', String(resaleInput.value.trim() === chip.dataset.resaleVal));
      });
      if (resaleCents === null) {
        netReadout.textContent = '—';
        forecastEl.textContent = '请输入有效的非负回血金额';
        return;
      }
      const days = holdingDaysBetween(item.purchasedDate, dateInput.value || todayIso());
      const net = Math.max(0, item.purchaseCents - resaleCents);
      const surplus = Math.max(0, resaleCents - item.purchaseCents);
      const finalDaily = Math.round(net / days);

      if (resaleCents > 0) {
        incToggle.disabled = false;
        incToggle.setAttribute('aria-checked', String(recordIncome));
        incHint.textContent = recordIncome ? `将在当前账本记一笔 ${fmtYuan(resaleCents)} 收入` : '仅归档退役状态，不记账单';
      } else {
        incToggle.disabled = true;
        incToggle.setAttribute('aria-checked', 'false');
        incHint.textContent = '当前回血为 ¥0.00，不生成收入账单';
      }

      if (surplus > 0) {
        netReadout.textContent = `净赚 +${fmtYuan(surplus)}`;
        netReadout.className = 'gs-field-static is-mint';
        forecastEl.textContent = `免费陪伴了 ${days} 天，二手转卖还溢价回血 ${fmtYuan(surplus)}`;
      } else {
        netReadout.textContent = fmtYuan(net);
        netReadout.className = 'gs-field-static';
        forecastEl.textContent = `共服役 ${days} 天 · 最终折合 ${fmtYuan(finalDaily)}/天${item.useCount > 0 ? ` · ${fmtYuan(Math.round(net / item.useCount))}/次` : ''}`;
      }
    }

    incToggle.onclick = () => {
      if (incToggle.disabled) return;
      recordIncome = !recordIncome;
      syncRetire();
    };

    body.querySelectorAll('[data-resale-val]').forEach(chip => {
      chip.onclick = () => {
        resaleInput.value = chip.dataset.resaleVal;
        syncRetire();
      };
    });
    resaleInput.addEventListener('input', syncRetire);
    dateInput.addEventListener('input', syncRetire);
    dateInput.addEventListener('change', syncRetire);
    syncRetire();

    el('gs-retire-form').onsubmit = e => {
      e.preventDefault();
      const errEl = el('gs-retire-error');
      const resaleCents = parseNonNegYuanToCents(resaleInput.value);
      if (resaleCents === null) {
        errEl.textContent = '请输入有效的回血金额（无回血请填 0）';
        errEl.hidden = false;
        resaleInput.focus();
        return;
      }
      errEl.hidden = true;
      const res = callNative('retireGearItem', JSON.stringify({
        uid: item.uid,
        action: 'RETIRE',
        resaleCents,
        retiredDate: dateInput.value || todayIso(),
        recordIncome: resaleCents > 0 && recordIncome,
      }));
      if (!res?.ok) {
        errEl.textContent = res?.error || '退役归档失败，请重试';
        errEl.hidden = false;
        return;
      }
      ui.retiringUid = '';
      ui.detailUid = item.uid;
      ui.view = 'detail';
      ui.filter = 'retired';
      render();
      const screen = el('gear-studio');
      if (screen) screen.scrollTop = 0;
      afterMutation();
      toast(resaleCents > 0 ? `已退役并冲减回血 ${fmtYuan(resaleCents)}` : `已将「${item.name}」归档为退役`);
      const refreshed = callNative('gearOverview');
      const retiredItem = [...(refreshed?.retiredItems || []), ...(refreshed?.activeItems || [])].find(i => i.uid === item.uid);
      if (retiredItem && window.ThemeTwoSocialPosters?.openGearPoster) {
        window.ThemeTwoSocialPosters.openGearPoster(retiredItem, { fromRetire: true });
      }
    };
  }

  function render() {
    const body = el('gear-studio-body');
    if (!body) return false;
    bindChrome();
    syncHeader();

    if (ui.view === 'pick-bill') {
      renderBillPickerView(body);
      return true;
    }

    const data = callNative('gearOverview');
    if (!data?.ok) {
      renderError(body, data?.error || '读取装备成本记录失败，请重试');
      return false;
    }

    if (ui.view === 'detail') renderDetailView(body, data);
    else if (ui.view === 'editor') renderEditorView(body, data);
    else if (ui.view === 'retire') renderRetireView(body, data);
    else renderListView(body, data);
    return true;
  }

  function refresh() {
    if (typeof page === 'string' && page === 'gear-studio' && (ui.view === 'list' || ui.view === 'detail')) render();
  }

  return {
    open,
    openDetail,
    openEditor,
    openBillPicker,
    focusGear,
    render,
    refresh,
    back,
    state,
    restore,
  };
})();
