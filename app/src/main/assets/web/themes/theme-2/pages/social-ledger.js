'use strict';

function themeTwoSocialLedgerPage(assets) {
  const backIcon = `<svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg>`;
  return `
  <section id="social-ledger" class="screen app social-ledger-page" aria-labelledby="social-ledger-title">
    <header class="sl-header">
      <button type="button" id="social-ledger-back" class="sl-back-btn" aria-label="返回">${backIcon}</button>
      <h1 id="social-ledger-title" tabindex="-1">借还往来</h1>
      <button type="button" id="social-ledger-add" class="sl-head-action" data-style="pill">＋ 记一笔</button>
    </header>
    <div id="social-ledger-body" class="sl-body"></div>
  </section>`;
}

window.ThemeTwoSocialLedger = (() => {
  const IOU_SCENES = [
    { name: '帮人垫付', kind: 'LENT', art: 'loan', desc: '代付聚餐/购物' },
    { name: '现金外借', kind: 'LENT', art: 'cash', desc: '借给亲友周转' },
    { name: '押金待退', kind: 'LENT', art: 'deposit', desc: '租房/设备押金' },
    { name: '亲友周转', kind: 'BORROWED', art: 'repayment', desc: '向他人借入待还' },
  ];

  const IOU_SHELF_ITEMS = [
    { label: '帮人垫付', art: 'loan', scene: '帮人垫付', kind: 'LENT' },
    { label: '现金外借', art: 'cash', scene: '现金外借', kind: 'LENT' },
    { label: '押金待退', art: 'deposit', scene: '押金待退', kind: 'LENT' },
    { label: '亲友周转', art: 'repayment', scene: '亲友周转', kind: 'BORROWED' },
  ];

  const GIFT_EVENT_META = [
    { name: '结婚', art: 'jewelry' },
    { name: '满月周岁', art: 'baby' },
    { name: '乔迁', art: 'housing' },
    { name: '升学', art: 'education' },
    { name: '压岁红包', art: 'social' },
    { name: '祝寿探望', art: 'flowers' },
    { name: '其他礼金', art: 'gift' },
  ];
  const GIFT_EVENTS = GIFT_EVENT_META.map(item => item.name);

  const GIFT_SHELF_ITEMS = [
    { label: '结婚', art: 'jewelry', event: '结婚', dir: 'SENT' },
    { label: '满月周岁', art: 'baby', event: '满月周岁', dir: 'SENT' },
    { label: '乔迁', art: 'housing', event: '乔迁', dir: 'SENT' },
    { label: '压岁红包', art: 'social', event: '压岁红包', dir: 'SENT' },
    { label: '升学', art: 'education', event: '升学', dir: 'SENT' },
    { label: '祝寿探望', art: 'flowers', event: '祝寿探望', dir: 'SENT' },
    { label: '节日随礼', art: 'festival', event: '其他礼金', dir: 'SENT' },
    { label: '收到回礼', art: 'party', event: '结婚', dir: 'RECEIVED' },
  ];

  const GIFT_RELATION_GROUPS = ['亲戚', '朋友', '同事', '同学'];
  const GIFT_QUICK_AMOUNTS = [200, 500, 600, 800, 1000, 2000];
  const IOU_QUICK_AMOUNTS = [50, 100, 200, 500, 1000];
  const CEREMONY_PRESETS = ['新婚答谢', '宝宝满月', '乔迁新居', '春节拜年'];

  const ui = {
    mode: 'iou',               // iou | gift
    view: 'list',              // list | detail | iou-detail | create | bills
    iouFilter: 'open',         // open | LENT | BORROWED | settled
    iouSearchOpen: false,
    iouSearch: '',
    giftFilter: 'all',         // all | positive | negative | balanced
    giftRelationFilter: '',    // '' | 亲戚 | 朋友 | 同事 | 同学
    giftScope: { type: 'all', value: '' }, // all | year | ceremony
    giftSearchOpen: false,
    search: '',
    detailContact: '',
    detailIouUid: '',
    editorReturnView: 'list',  // list | detail | iou-detail
    billPickerTarget: 'gift',  // gift | iou
    billPickerDir: 'ALL',      // ALL | EXPENSE | INCOME
    billPickerQuery: '',
    directExternalCreate: false,
    returnPage: 'home',
    returnSelection: null,
    returnRecord: null,
    detailDirectReturn: false,
    prefillRecord: null,
    iouDraft: null,
    giftDraft: null,
    batchMode: false,
    batchCount: 0,
    batchSumCents: 0,
    highlightUid: '',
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
  function todayIso() {
    if (typeof window.localTime === 'function') return window.localTime(Date.now()).slice(0, 10);
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function fmtShortDate(ms) {
    if (!ms) return '';
    const str = typeof window.localTime === 'function' ? window.localTime(ms).slice(0, 10) : new Date(ms).toISOString().slice(0, 10);
    const todayYear = todayIso().slice(0, 4);
    const [y, m, d] = str.split('-');
    if (!m || !d) return str;
    return y === todayYear ? `${Number(m)}月${Number(d)}日` : `${y}年${Number(m)}月${Number(d)}日`;
  }
  function fmtIsoDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '').trim());
    if (!m) return String(iso || '');
    const todayYear = todayIso().slice(0, 4);
    return m[1] === todayYear ? `${Number(m[2])}月${Number(m[3])}日` : `${m[1]}年${Number(m[2])}月${Number(m[3])}日`;
  }
  function dateIsoToMs(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return Date.now();
    const [y, m, d] = iso.split('-').map(Number);
    const now = new Date();
    return new Date(y, m - 1, d, now.getHours(), now.getMinutes(), now.getSeconds()).getTime();
  }
  function msToIso(ms) {
    if (!ms) return todayIso();
    if (typeof window.localTime === 'function') return window.localTime(ms).slice(0, 10);
    const d = new Date(ms);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function stickerImg(art, cls = 'sl-sticker') {
    return `<img class="category-image ${cls}" src="${assetsRoot()}category-icons/${art}.png" alt="" draggable="false">`;
  }
  function giftEventMeta(eventType) {
    return GIFT_EVENT_META.find(item => item.name === eventType) || GIFT_EVENT_META[GIFT_EVENT_META.length - 1];
  }
  function iouSceneMeta(sceneName) {
    return IOU_SCENES.find(item => item.name === sceneName) || IOU_SCENES[0];
  }
  function inferGiftEvent(rec) {
    const s = `${rec?.merchant || ''} ${rec?.category || ''} ${rec?.note || ''}`;
    if (/婚|新婚|婚礼|喜酒|嫁/.test(s)) return '结婚';
    if (/满月|周岁|百天|百日|宝宝|添丁/.test(s)) return '满月周岁';
    if (/乔迁|搬家|新居|暖房/.test(s)) return '乔迁';
    if (/升学|高考|录取|毕业|谢师/.test(s)) return '升学';
    if (/压岁|过年|春节|新年|红包/.test(s)) return '压岁红包';
    if (/寿|生日|探望|慰问|看望/.test(s)) return '祝寿探望';
    return '其他礼金';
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

  function makeGiftDraft(opts = {}) {
    if (opts.record) {
      const r = opts.record;
      const srcUid = r.sourceRecordUid || '';
      return {
        uid: r.uid || '',
        amount: r.amountCents ? (Number(r.amountCents) / 100).toFixed(2) : '',
        who: r.contactName || '',
        direction: r.direction === 'RECEIVED' ? 'RECEIVED' : 'SENT',
        eventType: GIFT_EVENTS.includes(r.eventType) ? r.eventType : '其他礼金',
        occurredDate: r.occurredDate || todayIso(),
        relationGroup: r.relationGroup || '',
        relationTouched: Boolean(r.relationGroup),
        ceremonyTag: r.ceremonyTag || '',
        note: r.note || '',
        sourceRecordUid: srcUid,
        hadInitialSource: Boolean(srcUid),
        sourceTitle: srcUid ? '已关联原账单' : '',
        sourceAmountText: srcUid && r.amountCents ? fmtYuan(r.amountCents) : '',
        recordToLedger: false,
      };
    }
    const pre = opts.prefillRecord || null;
    const defDate = pre?.occurredAt ? msToIso(pre.occurredAt) : (opts.occurredDate || todayIso());
    const defDir = opts.dir || (pre?.direction === 'INCOME' ? 'RECEIVED' : 'SENT');
    const defEvent = opts.event || (pre ? inferGiftEvent(pre) : '结婚');
    const srcUid = pre?.uid || '';
    return {
      uid: '',
      amount: pre?.amountCents ? (pre.amountCents / 100).toFixed(2) : '',
      who: opts.who || '',
      direction: defDir,
      eventType: GIFT_EVENTS.includes(defEvent) ? defEvent : '结婚',
      occurredDate: defDate,
      relationGroup: opts.relationGroup || '',
      relationTouched: Boolean(opts.relationGroup),
      ceremonyTag: opts.ceremonyTag || '',
      note: pre?.note || '',
      sourceRecordUid: srcUid,
      hadInitialSource: Boolean(srcUid),
      sourceTitle: pre ? (pre.merchant || pre.category || '关联账单') : '',
      sourceAmountText: pre?.amountCents ? fmtYuan(pre.amountCents) : '',
      recordToLedger: Boolean(opts.recordToLedger),
    };
  }

  function makeIouDraft(opts = {}) {
    if (opts.item) {
      const item = opts.item;
      const srcUid = item.sourceRecordUid || '';
      return {
        uid: item.uid || '',
        amount: item.principalCents ? (Number(item.principalCents) / 100).toFixed(2) : '',
        who: item.counterparty || '',
        kind: item.kind === 'BORROWED' ? 'BORROWED' : 'LENT',
        scene: iouSceneMeta(item.scene).name,
        occurredDate: msToIso(item.occurredAt),
        note: item.note || '',
        sourceRecordUid: srcUid,
        hadInitialSource: Boolean(srcUid),
        sourceTitle: srcUid ? '已关联原账单' : '',
        sourceAmountText: srcUid && item.principalCents ? fmtYuan(item.principalCents) : '',
        excludeSourceFromBudget: true,
        repaidCents: Number(item.repaidCents || 0),
      };
    }
    const pre = opts.prefillRecord || null;
    const defKind = opts.kind || (pre?.direction === 'INCOME' ? 'BORROWED' : 'LENT');
    const defScene = opts.scene || (defKind === 'BORROWED' ? '亲友周转' : '帮人垫付');
    const defDate = pre?.occurredAt ? msToIso(pre.occurredAt) : todayIso();
    const defNote = pre ? `${pre.merchant || ''} ${pre.note || ''}`.trim() : '';
    const srcUid = pre?.uid || '';
    return {
      uid: '',
      amount: pre?.amountCents ? (pre.amountCents / 100).toFixed(2) : '',
      who: opts.who || '',
      kind: defKind,
      scene: iouSceneMeta(defScene).name,
      occurredDate: defDate,
      note: defNote,
      sourceRecordUid: srcUid,
      hadInitialSource: Boolean(srcUid),
      sourceTitle: pre ? (pre.merchant || pre.category || '消费账单') : '',
      sourceAmountText: pre?.amountCents ? fmtYuan(pre.amountCents) : '',
      excludeSourceFromBudget: true,
      repaidCents: 0,
    };
  }

  function giftScopeLabel(scope) {
    if (!scope || scope.type === 'all') return '全部时间';
    if (scope.type === 'year') return `${scope.value}年度`;
    if (scope.type === 'ceremony') return `专场 · ${scope.value}`;
    return '全部时间';
  }

  function filterGiftRecordsByScope(records, scope) {
    if (!scope || scope.type === 'all') return records;
    if (scope.type === 'year' && scope.value) {
      return records.filter(r => String(r.occurredDate || '').startsWith(`${scope.value}-`));
    }
    if (scope.type === 'ceremony' && scope.value) {
      return records.filter(r => String(r.ceremonyTag || '').trim() === scope.value);
    }
    return records;
  }

  function summarizeGiftSlice(records, fallbackContacts = []) {
    const contactRelFallback = new Map();
    for (const c of fallbackContacts) {
      if (c.contactName && c.relationGroup) contactRelFallback.set(c.contactName, c.relationGroup);
    }
    let sentTotalCents = 0;
    let receivedTotalCents = 0;
    const byContact = new Map();
    for (const r of records) {
      const amt = Number(r.amountCents || 0);
      const isRecv = r.direction === 'RECEIVED';
      if (isRecv) receivedTotalCents += amt;
      else sentTotalCents += amt;
      const name = String(r.contactName || '').trim();
      if (!name) continue;
      let entry = byContact.get(name);
      if (!entry) {
        entry = {
          contactName: name,
          sentTotalCents: 0,
          receivedTotalCents: 0,
          netBalanceCents: 0,
          sentCount: 0,
          receivedCount: 0,
          eventCount: 0,
          lastDate: '',
          relationGroup: r.relationGroup || contactRelFallback.get(name) || '',
          lastEventType: r.eventType || '',
          lastDirection: r.direction || 'SENT',
          lastAmountCents: amt,
        };
        byContact.set(name, entry);
      }
      if (!entry.relationGroup && r.relationGroup) entry.relationGroup = r.relationGroup;
      if (isRecv) {
        entry.receivedTotalCents += amt;
        entry.receivedCount += 1;
      } else {
        entry.sentTotalCents += amt;
        entry.sentCount += 1;
      }
      entry.eventCount += 1;
      entry.netBalanceCents = entry.sentTotalCents - entry.receivedTotalCents;
      if (String(r.occurredDate || '') > entry.lastDate) {
        entry.lastDate = r.occurredDate || '';
        entry.lastEventType = r.eventType || '';
        entry.lastDirection = r.direction || 'SENT';
        entry.lastAmountCents = amt;
      }
    }
    const contacts = Array.from(byContact.values()).sort((a, b) => {
      if (b.lastDate !== a.lastDate) return b.lastDate.localeCompare(a.lastDate);
      const diff = Math.abs(b.netBalanceCents) - Math.abs(a.netBalanceCents);
      if (diff !== 0) return diff;
      return a.contactName.localeCompare(b.contactName);
    });
    return {
      sentTotalCents,
      receivedTotalCents,
      netBalanceCents: sentTotalCents - receivedTotalCents,
      contacts,
    };
  }

  function syncHeader() {
    const titleEl = el('social-ledger-title');
    const addBtn = el('social-ledger-add');
    if (!titleEl || !addBtn) return;

    if (ui.view === 'bills') {
      titleEl.textContent = '选择关联账单';
      addBtn.hidden = true;
    } else if (ui.view === 'create') {
      if (ui.mode === 'gift') {
        titleEl.textContent = ui.giftDraft?.uid ? '编辑礼金' : (ui.batchMode ? '礼单连录' : '记一笔礼金');
      } else {
        titleEl.textContent = ui.iouDraft?.uid ? '编辑借还' : '记一笔借还';
      }
      addBtn.hidden = false;
      addBtn.dataset.style = 'text';
      addBtn.textContent = '保存';
      addBtn.setAttribute('aria-label', ui.mode === 'gift' ? '保存礼金记录' : '保存借还记录');
    } else if (ui.view === 'detail' && ui.mode === 'gift') {
      titleEl.textContent = '亲友往来详情';
      addBtn.hidden = false;
      addBtn.dataset.style = 'text';
      addBtn.textContent = '管理';
      addBtn.setAttribute('aria-label', '管理亲友姓名与分组');
    } else if (ui.view === 'iou-detail' && ui.mode === 'iou') {
      titleEl.textContent = '借还往来详情';
      addBtn.hidden = false;
      addBtn.dataset.style = 'text';
      addBtn.textContent = '编辑';
      addBtn.setAttribute('aria-label', '编辑借还记录');
    } else {
      titleEl.textContent = ui.mode === 'gift' ? '人情礼金' : '借还往来';
      addBtn.hidden = false;
      addBtn.dataset.style = 'pill';
      addBtn.textContent = ui.mode === 'gift' ? '＋ 记礼金' : '＋ 记一笔';
      addBtn.setAttribute('aria-label', ui.mode === 'gift' ? '记一笔礼金' : '记一笔借还');
    }
    document.title = titleEl.textContent;
    syncPageBodyFlag();
  }

  function syncPageBodyFlag() {
    const sec = el('social-ledger');
    const active = Boolean(sec && (sec.classList.contains('mobile-active') || (typeof page === 'string' && page === 'social-ledger')));
    document.body.classList.toggle('sl-active', active);
    document.body.classList.toggle('sl-creating', active && (ui.view === 'create' || ui.view === 'bills'));
  }

  function bindChrome() {
    const sec = el('social-ledger');
    if (sec && !sec._slClassObs && typeof MutationObserver === 'function') {
      sec._slClassObs = new MutationObserver(syncPageBodyFlag);
      sec._slClassObs.observe(sec, { attributes: true, attributeFilter: ['class', 'inert'] });
    }
    const backBtn = el('social-ledger-back');
    const addBtn = el('social-ledger-add');
    if (backBtn && !backBtn._slBound) {
      backBtn._slBound = true;
      backBtn.onclick = () => back();
    }
    if (addBtn && !addBtn._slBound) {
      addBtn._slBound = true;
      addBtn.onclick = () => {
        if (ui.view === 'create') {
          const form = el(ui.mode === 'gift' ? 'sl-gift-form' : 'sl-iou-form');
          if (form?.requestSubmit) form.requestSubmit();
          else form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        } else if (ui.view === 'detail' && ui.mode === 'gift') {
          openContactManageSheet();
        } else if (ui.view === 'iou-detail' && ui.mode === 'iou') {
          openIouEditByUid(ui.detailIouUid);
        } else {
          openEditor();
        }
      };
    }
  }

  function captureReturnRoute(opts = {}) {
    if (opts && opts.returnRecord && opts.returnRecord.id != null) {
      ui.returnRecord = opts.returnRecord;
      ui.returnPage = opts.returnRecord.page && opts.returnRecord.page !== 'social-ledger'
        ? opts.returnRecord.page
        : 'ledger';
      ui.returnSelection = opts.returnRecord.selection ?? null;
      return;
    }
    ui.returnRecord = null;
    ui.detailDirectReturn = false;
    const prevPage = typeof page === 'string' ? page : 'home';
    if (prevPage && prevPage !== 'social-ledger') {
      ui.returnPage = prevPage;
      ui.returnSelection = (prevPage === 'ledger' || prevPage === 'trend') && typeof expenseDetail !== 'undefined'
        ? expenseDetail
        : null;
    }
  }

  function leaveModule() {
    document.title = '77记账';
    document.body.classList.remove('sl-active', 'sl-creating');
    if (ui.returnRecord && ui.returnRecord.id != null) {
      const rr = ui.returnRecord;
      ui.returnRecord = null;
      ui.detailDirectReturn = false;
      const dest = rr.page && rr.page !== 'social-ledger' ? rr.page : 'ledger';
      if (typeof go === 'function') go(dest, rr.selection ?? null, false);
      const screen = el(dest);
      if (screen) screen.scrollTop = rr.scroll || 0;
      window.openRecord?.(rr.id, { returnList: rr.returnList ?? null });
      return;
    }
    const dest = ui.returnPage && ui.returnPage !== 'social-ledger' ? ui.returnPage : 'home';
    const sel = (dest === 'ledger' || dest === 'trend') ? ui.returnSelection : null;
    if (typeof go === 'function') go(dest, sel, false);
    if (dest === 'home') {
      const targetKey = ui.mode === 'gift' ? 'gift' : 'iou';
      document.querySelector(`[data-service="${targetKey}"]`)?.focus({ preventScroll: true });
    }
  }

  function open(tab = 'iou', prefillRecord = null, showForm = false, opts = {}) {
    if (!el('social-ledger')) return false;
    bindChrome();
    captureReturnRoute(opts);
    ui.detailDirectReturn = false;
    ui.mode = tab === 'gift' ? 'gift' : 'iou';
    ui.prefillRecord = prefillRecord || null;
    ui.directExternalCreate = Boolean(showForm || prefillRecord);
    ui.view = ui.directExternalCreate ? 'create' : 'list';
    ui.editorReturnView = 'list';
    ui.detailContact = '';
    ui.detailIouUid = '';
    ui.giftSearchOpen = false;
    ui.iouSearchOpen = false;
    ui.search = '';
    ui.iouSearch = '';
    ui.batchMode = false;
    ui.batchCount = 0;
    ui.batchSumCents = 0;
    ui.highlightUid = '';
    if (ui.mode === 'iou') {
      ui.iouDraft = ui.view === 'create' ? makeIouDraft({ prefillRecord }) : null;
      ui.giftDraft = null;
    } else {
      ui.giftDraft = ui.view === 'create' ? makeGiftDraft({ prefillRecord }) : null;
      ui.iouDraft = null;
    }
    if (typeof go === 'function' && (typeof page !== 'string' || page !== 'social-ledger')) {
      go('social-ledger', null, false);
    }
    const ok = render();
    const screen = el('social-ledger');
    if (screen) screen.scrollTop = 0;
    el('social-ledger-title')?.focus({ preventScroll: true });
    if (typeof remember === 'function') remember();
    return ok;
  }

  function openGiftDetail(contactName, opts = {}) {
    if (!el('social-ledger')) return false;
    if (opts && opts.returnRecord) {
      bindChrome();
      captureReturnRoute(opts);
      ui.detailDirectReturn = Boolean(opts.returnRecord.id != null);
    }
    ui.mode = 'gift';
    ui.detailContact = String(contactName || '').trim();
    ui.view = ui.detailContact ? 'detail' : 'list';
    if (typeof go === 'function' && (typeof page !== 'string' || page !== 'social-ledger')) {
      go('social-ledger', null, false);
    }
    render();
    const screen = el('social-ledger');
    if (screen) screen.scrollTop = 0;
    el('social-ledger-title')?.focus({ preventScroll: true });
    if (typeof remember === 'function') remember();
    return true;
  }

  function openIouDetail(uid) {
    if (!el('social-ledger')) return false;
    ui.mode = 'iou';
    ui.detailIouUid = String(uid || '').trim();
    ui.view = ui.detailIouUid ? 'iou-detail' : 'list';
    render();
    const screen = el('social-ledger');
    if (screen) screen.scrollTop = 0;
    el('social-ledger-title')?.focus({ preventScroll: true });
    if (typeof remember === 'function') remember();
    return true;
  }

  function openEditor(opts = {}) {
    const defaultRet = ui.mode === 'gift' && ui.view === 'detail' && ui.detailContact
      ? 'detail'
      : ui.mode === 'iou' && ui.view === 'iou-detail' && ui.detailIouUid
        ? 'iou-detail'
        : 'list';
    ui.editorReturnView = opts.returnView || defaultRet;
    ui.directExternalCreate = false;
    ui.view = 'create';
    if (!opts.keepPrefill) ui.prefillRecord = null;
    if (!opts.keepBatch) {
      ui.batchMode = Boolean(opts.batchMode);
      if (!ui.batchMode) {
        ui.batchCount = 0;
        ui.batchSumCents = 0;
      }
    }
    if (ui.mode === 'iou') {
      ui.iouDraft = makeIouDraft(opts);
      ui.giftDraft = null;
    } else {
      ui.giftDraft = makeGiftDraft(opts);
      ui.iouDraft = null;
    }
    render();
    const screen = el('social-ledger');
    if (screen) screen.scrollTop = 0;
    el('social-ledger-title')?.focus({ preventScroll: true });
    if (typeof remember === 'function') remember();
  }

  function openIouEditByUid(uid) {
    const data = callNative('socialLedgerOverview');
    const all = [...(data?.iou?.openItems || []), ...(data?.iou?.settledItems || [])];
    const item = all.find(row => row.uid === uid);
    if (!item) { toast('未找到该笔借还记录'); return; }
    openEditor({ item, returnView: 'iou-detail' });
  }

  function focusIou(uid, opts = {}) {
    if (!el('social-ledger')) return false;
    bindChrome();
    captureReturnRoute(opts);
    ui.detailDirectReturn = Boolean(opts?.returnRecord?.id != null);
    ui.mode = 'iou';
    ui.detailIouUid = String(uid || '').trim();
    const data = callNative('socialLedgerOverview');
    const all = [...(data?.iou?.openItems || []), ...(data?.iou?.settledItems || [])];
    const found = all.find(r => r.uid === ui.detailIouUid);
    if (found) {
      ui.view = 'iou-detail';
      if (typeof go === 'function' && (typeof page !== 'string' || page !== 'social-ledger')) {
        go('social-ledger', null, false);
      }
      render();
      const screen = el('social-ledger');
      if (screen) screen.scrollTop = 0;
      el('social-ledger-title')?.focus({ preventScroll: true });
      if (typeof remember === 'function') remember();
      return true;
    }
    ui.view = 'list';
    ui.iouFilter = 'open';
    const ok = open('iou', null, false, opts);
    toast('该笔往来已结清或不存在');
    return ok;
  }

  function switchMode(nextMode) {
    ui.mode = nextMode === 'gift' ? 'gift' : 'iou';
    ui.view = 'list';
    ui.detailContact = '';
    ui.detailIouUid = '';
    ui.giftSearchOpen = false;
    ui.iouSearchOpen = false;
    ui.search = '';
    ui.iouSearch = '';
    ui.prefillRecord = null;
    ui.giftDraft = null;
    ui.iouDraft = null;
    ui.batchMode = false;
    ui.batchCount = 0;
    ui.batchSumCents = 0;
    ui.directExternalCreate = false;
    render();
    const screen = el('social-ledger');
    if (screen) screen.scrollTop = 0;
    if (typeof remember === 'function') remember();
  }

  function back() {
    if (window.ThemeTwoFieldPicker?.back?.()) return true;
    if (el('sheet')?.open) { window.closeSheet?.(); return true; }
    if (ui.view === 'bills') {
      ui.view = 'create';
      render();
      el('social-ledger-title')?.focus({ preventScroll: true });
      if (typeof remember === 'function') remember();
      return true;
    }
    if (ui.view === 'create') {
      const leaveDirectly = ui.directExternalCreate;
      let target = 'list';
      if (ui.mode === 'gift' && ui.editorReturnView === 'detail' && ui.detailContact) target = 'detail';
      if (ui.mode === 'iou' && ui.editorReturnView === 'iou-detail' && ui.detailIouUid) target = 'iou-detail';
      ui.prefillRecord = null;
      ui.giftDraft = null;
      ui.iouDraft = null;
      ui.batchMode = false;
      ui.batchCount = 0;
      ui.batchSumCents = 0;
      ui.directExternalCreate = false;
      if (leaveDirectly) {
        leaveModule();
        return true;
      }
      ui.view = target;
      render();
      el('social-ledger-title')?.focus({ preventScroll: true });
      if (typeof remember === 'function') remember();
      return true;
    }
    if (ui.mode === 'gift' && ui.view === 'detail') {
      if (ui.detailDirectReturn && ui.returnRecord?.id != null) {
        leaveModule();
        return true;
      }
      ui.detailContact = '';
      ui.view = 'list';
      render();
      el('social-ledger-title')?.focus({ preventScroll: true });
      if (typeof remember === 'function') remember();
      return true;
    }
    if (ui.mode === 'iou' && ui.view === 'iou-detail') {
      if (ui.detailDirectReturn && ui.returnRecord?.id != null) {
        leaveModule();
        return true;
      }
      ui.detailIouUid = '';
      ui.view = 'list';
      render();
      el('social-ledger-title')?.focus({ preventScroll: true });
      if (typeof remember === 'function') remember();
      return true;
    }
    if (ui.mode === 'gift' && (ui.giftSearchOpen || ui.search)) {
      ui.giftSearchOpen = false;
      ui.search = '';
      render();
      return true;
    }
    if (ui.mode === 'iou' && (ui.iouSearchOpen || ui.iouSearch)) {
      ui.iouSearchOpen = false;
      ui.iouSearch = '';
      render();
      return true;
    }
    leaveModule();
    return true;
  }

  function state() {
    let safeView = 'list';
    if (ui.mode === 'gift' && ui.view === 'detail' && ui.detailContact) safeView = 'detail';
    if (ui.mode === 'iou' && ui.view === 'iou-detail' && ui.detailIouUid) safeView = 'iou-detail';
    return {
      mode: ui.mode,
      view: safeView,
      detailContact: safeView === 'detail' ? ui.detailContact : '',
      detailIouUid: safeView === 'iou-detail' ? ui.detailIouUid : '',
      iouFilter: ui.iouFilter,
      giftFilter: ui.giftFilter,
      giftRelationFilter: ui.giftRelationFilter,
      giftScope: ui.giftScope,
      returnPage: ui.returnPage,
      returnSelection: ui.returnSelection,
      returnRecord: ui.returnRecord,
      detailDirectReturn: Boolean(ui.detailDirectReturn),
    };
  }

  function restore(saved) {
    if (!el('social-ledger')) return;
    ui.mode = saved?.mode === 'gift' ? 'gift' : 'iou';
    ui.iouFilter = ['open', 'LENT', 'BORROWED', 'settled'].includes(saved?.iouFilter) ? saved.iouFilter : 'open';
    ui.giftFilter = ['all', 'positive', 'negative', 'balanced'].includes(saved?.giftFilter) ? saved.giftFilter : 'all';
    ui.giftRelationFilter = GIFT_RELATION_GROUPS.includes(saved?.giftRelationFilter) ? saved.giftRelationFilter : '';
    ui.giftScope = saved?.giftScope && ['all', 'year', 'ceremony'].includes(saved.giftScope.type)
      ? { type: saved.giftScope.type, value: String(saved.giftScope.value || '') }
      : { type: 'all', value: '' };
    ui.returnPage = saved?.returnPage && saved.returnPage !== 'social-ledger' ? saved.returnPage : 'home';
    ui.returnSelection = saved?.returnSelection ?? null;
    ui.returnRecord = saved?.returnRecord || null;
    ui.detailDirectReturn = Boolean(saved?.detailDirectReturn && ui.returnRecord?.id != null);
    ui.detailContact = ui.mode === 'gift' && saved?.view === 'detail' && saved?.detailContact ? String(saved.detailContact) : '';
    ui.detailIouUid = ui.mode === 'iou' && saved?.view === 'iou-detail' && saved?.detailIouUid ? String(saved.detailIouUid) : '';
    ui.view = ui.detailContact ? 'detail' : ui.detailIouUid ? 'iou-detail' : 'list';
    ui.giftSearchOpen = false;
    ui.iouSearchOpen = false;
    ui.search = '';
    ui.iouSearch = '';
    ui.prefillRecord = null;
    ui.giftDraft = null;
    ui.iouDraft = null;
    ui.batchMode = false;
    ui.batchCount = 0;
    ui.batchSumCents = 0;
    ui.directExternalCreate = false;
    bindChrome();
    render();
  }

  /* =========================================================================
   * Shared Modals (Delete / Settle / Partial Repay / Scope / Contact / Export)
   * ========================================================================= */
  function confirmDelete(title, message, onConfirm) {
    if (typeof window.showSheet !== 'function') { onConfirm(); return; }
    window.showSheet(title, `<div class="sl-confirm-sheet">
      <p class="sheet-copy">${esc(message)}</p>
      <div class="sheet-actions">
        <button type="button" id="sl-del-cancel">取消</button>
        <button type="button" class="danger" id="sl-del-ok">确认删除</button>
      </div>
    </div>`, 'sl-delete-confirm');
    el('sl-del-cancel').onclick = () => window.closeSheet();
    el('sl-del-ok').onclick = () => {
      window.closeSheet(false);
      onConfirm();
    };
  }

  function openIouRepaySheet(item) {
    if (!item || item.isSettled) return;
    const isDeposit = item.kind === 'LENT' && item.scene === '押金待退';
    const actionLabel = isDeposit ? '退还' : item.kind === 'LENT' ? '收回' : '还清';
    const maxText = (Number(item.remainingCents || 0) / 100).toFixed(2);
    if (typeof window.showSheet !== 'function') {
      const res = callNative('repaySocialIou', JSON.stringify({ uid: item.uid, settleAll: true }));
      if (res?.ok) { render(); afterMutation(); toast(`已全部${actionLabel}`); }
      return;
    }
    window.showSheet(`核销${actionLabel} · ${item.counterparty}`, `<form id="sl-repay-form" class="sl-sheet-form" novalidate>
      <div class="sl-sheet-summary">
        <span>当前待结</span>
        <strong>${fmtYuan(item.remainingCents)}</strong>
      </div>
      <label class="sl-sheet-field">
        <span>本次${actionLabel}金额（元）</span>
        <input type="text" inputmode="decimal" id="sl-repay-amt" value="${esc(maxText)}" autocomplete="off" required>
      </label>
      <p id="sl-repay-err" class="sl-sheet-err" hidden></p>
      <div class="sheet-actions">
        <button type="button" id="sl-repay-part">按输入核销</button>
        <button type="button" class="primary" id="sl-repay-all">全部${actionLabel}</button>
      </div>
    </form>`, 'sl-repay-sheet');

    const amtInput = el('sl-repay-amt');
    const errEl = el('sl-repay-err');
    const submitRepay = settleAll => {
      let amountCents = Number(item.remainingCents || 0);
      if (!settleAll) {
        amountCents = parseYuanToCents(amtInput.value);
        if (!amountCents || amountCents > Number(item.remainingCents || 0)) {
          errEl.textContent = `请输入 0.01 ~ ${maxText} 之间的有效金额`;
          errEl.hidden = false;
          amtInput.focus();
          return;
        }
      }
      errEl.hidden = true;
      const res = callNative('repaySocialIou', JSON.stringify({
        uid: item.uid,
        settleAll,
        amountCents,
      }));
      if (!res?.ok) {
        errEl.textContent = res?.error || '核销失败，请重试';
        errEl.hidden = false;
        return;
      }
      window.closeSheet(false);
      render();
      afterMutation();
      toast(res.isSettled ? `已全部${actionLabel} ${fmtYuan(amountCents)}` : `已${actionLabel} ${fmtYuan(amountCents)}`);
    };

    el('sl-repay-all').onclick = () => submitRepay(true);
    el('sl-repay-part').onclick = () => submitRepay(false);
    el('sl-repay-form').onsubmit = e => {
      e.preventDefault();
      submitRepay(false);
    };
  }

  function openScopeSheet(allRecords) {
    if (typeof window.showSheet !== 'function') return;
    const yearsSet = new Set();
    const ceremonySet = new Set();
    for (const r of allRecords) {
      const y = String(r.occurredDate || '').slice(0, 4);
      if (/^\d{4}$/.test(y)) yearsSet.add(y);
      const tag = String(r.ceremonyTag || '').trim();
      if (tag) ceremonySet.add(tag);
    }
    const years = Array.from(yearsSet).sort((a, b) => b.localeCompare(a));
    const ceremonies = Array.from(ceremonySet);

    const options = [
      { type: 'all', value: '', label: '全部时间', sub: `累计全部 ${allRecords.length} 笔往来` },
      ...years.map(y => ({
        type: 'year',
        value: y,
        label: `${y}年度`,
        sub: `${allRecords.filter(r => String(r.occurredDate || '').startsWith(`${y}-`)).length} 笔礼金记录`,
      })),
      ...ceremonies.map(c => ({
        type: 'ceremony',
        value: c,
        label: `专场 · ${c}`,
        sub: `${allRecords.filter(r => String(r.ceremonyTag || '').trim() === c).length} 笔专场往来`,
      })),
    ];

    window.showSheet('统计范围筛选', `<div class="sl-scope-sheet">
      ${options.map(opt => {
        const active = ui.giftScope.type === opt.type && ui.giftScope.value === opt.value;
        return `<button type="button" class="sl-scope-row${active ? ' is-active' : ''}" data-scope-type="${esc(opt.type)}" data-scope-val="${esc(opt.value)}">
          <span class="sl-scope-main">
            <strong>${esc(opt.label)}</strong>
            <small>${esc(opt.sub)}</small>
          </span>
          <span class="sl-scope-check" aria-hidden="true">${active ? '✓' : ''}</span>
        </button>`;
      }).join('')}
    </div>`, 'sl-scope-sheet');

    el('sheet')?.querySelectorAll('[data-scope-type]').forEach(btn => {
      btn.onclick = () => {
        ui.giftScope = {
          type: btn.dataset.scopeType || 'all',
          value: btn.dataset.scopeVal || '',
        };
        window.closeSheet(false);
        render();
        if (typeof remember === 'function') remember();
      };
    });
  }

  function openContactManageSheet(contactArg) {
    if (typeof window.showSheet !== 'function') return;
    const overview = callNative('socialLedgerOverview');
    const contact = contactArg || (overview?.gifts?.contacts || []).find(c => c.contactName === ui.detailContact);
    if (!contact) return;

    let selectedRel = contact.relationGroup || '';
    window.showSheet('亲友档案管理', `<form id="sl-cm-form" class="sl-sheet-form" novalidate>
      <label class="sl-sheet-field">
        <span>亲友姓名（改为已有姓名将自动合并记录）</span>
        <input type="text" id="sl-cm-name" maxlength="36" value="${esc(contact.contactName)}" autocomplete="off" required>
      </label>
      <div class="sl-sheet-group">
        <span class="sl-sheet-key">关系分组</span>
        <div class="sl-sheet-pills" id="sl-cm-rels">
          ${['', ...GIFT_RELATION_GROUPS].map(rel => `
            <button type="button" class="sl-sheet-pill" data-cm-rel="${esc(rel)}" aria-pressed="${selectedRel === rel}">${rel || '不设'}</button>`).join('')}
        </div>
      </div>
      <div class="sl-sheet-tools">
        <button type="button" class="sl-sheet-link" id="sl-cm-export">导出与「${esc(contact.contactName)}」的礼单长图 / CSV ›</button>
      </div>
      <p id="sl-cm-err" class="sl-sheet-err" hidden></p>
      <div class="sheet-actions">
        <button type="button" id="sl-cm-cancel">取消</button>
        <button type="submit" class="primary">保存设置</button>
      </div>
    </form>`, 'sl-contact-manage');

    const sheetEl = el('sheet');
    sheetEl?.querySelectorAll('[data-cm-rel]').forEach(btn => {
      btn.onclick = () => {
        selectedRel = btn.dataset.cmRel || '';
        sheetEl.querySelectorAll('[data-cm-rel]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      };
    });
    el('sl-cm-cancel').onclick = () => window.closeSheet();
    el('sl-cm-export').onclick = () => {
      const ov = callNative('socialLedgerOverview');
      const rows = (ov?.gifts?.records || []).filter(r => r.contactName === contact.contactName);
      window.closeSheet(false);
      openGiftExportSheet(rows, { type: 'contact', value: contact.contactName });
    };
    el('sl-cm-form').onsubmit = e => {
      e.preventDefault();
      const newName = (el('sl-cm-name')?.value || '').trim();
      const errEl = el('sl-cm-err');
      if (!newName) {
        errEl.textContent = '亲友姓名不能为空';
        errEl.hidden = false;
        el('sl-cm-name')?.focus();
        return;
      }
      errEl.hidden = true;
      const res = callNative('updateSocialGiftContact', JSON.stringify({
        oldName: contact.contactName,
        newName,
        relationGroup: selectedRel,
      }));
      if (!res?.ok) {
        errEl.textContent = res?.error || '保存失败，请重试';
        errEl.hidden = false;
        return;
      }
      ui.detailContact = res.contactName || newName;
      window.closeSheet(false);
      render();
      afterMutation();
      if (typeof remember === 'function') remember();
      toast(res.merged ? `已合并至「${ui.detailContact}」` : '已更新亲友档案');
    };
  }

  function renderGiftPosterDataUrl(records, scopeObj) {
    const cs = getComputedStyle(document.documentElement);
    const tok = (name, fallback) => cs.getPropertyValue(name).trim() || fallback;
    const W = 1080;
    const padX = 56;
    const innerW = W - padX * 2;
    const maxRows = 18;
    const shown = records.slice(0, maxRows);
    const extraCount = Math.max(0, records.length - shown.length);

    const rowH = 112;
    const headerH = 228;
    const summaryH = 212;
    const listTopGap = 32;
    const listHeadH = 82;
    const footerH = extraCount > 0 ? 154 : 112;
    const H = Math.min(3800, Math.max(820, 64 + headerH + summaryH + listTopGap + listHeadH + Math.max(1, shown.length) * rowH + footerH + 48));

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    const FONT = '"PingFang SC", "Noto Sans CJK SC", "Microsoft YaHei", system-ui, sans-serif';
    const roundRect = (x, y, w, h, r) => {
      const rad = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + rad, y);
      ctx.lineTo(x + w - rad, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
      ctx.lineTo(x + w, y + h - rad);
      ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
      ctx.lineTo(x + rad, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
      ctx.lineTo(x, y + rad);
      ctx.quadraticCurveTo(x, y, x + rad, y);
      ctx.closePath();
    };

    const fitText = (text, maxW) => {
      const s = String(text ?? '');
      if (ctx.measureText(s).width <= maxW) return s;
      let lo = 0;
      let hi = s.length;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (ctx.measureText(`${s.slice(0, mid)}…`).width <= maxW) lo = mid;
        else hi = mid - 1;
      }
      return lo > 0 ? `${s.slice(0, lo)}…` : '…';
    };

    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, '#FFFBF7');
    bgGrad.addColorStop(0.52, '#FFF5EE');
    bgGrad.addColorStop(1, '#FFEBE7');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    const glow = ctx.createRadialGradient(W * 0.85, H * 0.08, 40, W * 0.85, H * 0.08, W * 0.72);
    glow.addColorStop(0, 'rgba(255, 224, 210, 0.52)');
    glow.addColorStop(1, 'rgba(255, 224, 210, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    const ink = tok('--t2-ink', '#2A221E');
    const ink2 = tok('--t2-ink-2', '#5A4D46');
    const muted = tok('--t2-muted', '#8B7D74');
    const line = '#F2E7E0';
    const accent = tok('--t2-accent', '#D85C42');
    const mint = tok('--t2-mint-ink', '#2E8B6B');
    const surface = '#FFFFFF';
    const peach = '#FFF3EC';

    let y = 64;
    // Brand Header (Theme-2 Peach-Coral CTA gradient pill)
    const ctaGrad = ctx.createLinearGradient(padX, y, padX + 184, y + 44);
    ctaGrad.addColorStop(0, '#FFA062');
    ctaGrad.addColorStop(1, '#FA6552');
    ctx.fillStyle = ctaGrad;
    roundRect(padX, y, 184, 44, 22);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 22px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('77记账 · 人情簿', padX + 92, y + 22);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = ink;
    ctx.font = `800 50px ${FONT}`;
    const titleLabel = scopeObj?.type === 'contact'
      ? `${scopeObj.value} · 往来礼单`
      : `人情往来礼单`;
    ctx.fillText(fitText(titleLabel, innerW), padX, y + 114);

    const subText = scopeObj?.type === 'contact'
      ? `累计往来 ${records.length} 笔 · 生成于 ${todayIso()}`
      : `范围：${giftScopeLabel(scopeObj)} · 共 ${records.length} 笔 · ${todayIso()}`;
    ctx.fillStyle = muted;
    ctx.font = `500 26px ${FONT}`;
    ctx.fillText(fitText(subText, innerW), padX, y + 162);
    y += headerH;

    // Peach 3-column summary panel
    roundRect(padX, y, innerW, summaryH, 32);
    ctx.fillStyle = peach;
    ctx.fill();
    ctx.strokeStyle = '#F2E7E0';
    ctx.lineWidth = 2;
    ctx.stroke();

    const sentTotal = records.filter(r => r.direction !== 'RECEIVED').reduce((s, r) => s + Number(r.amountCents || 0), 0);
    const recvTotal = records.filter(r => r.direction === 'RECEIVED').reduce((s, r) => s + Number(r.amountCents || 0), 0);
    const netTotal = sentTotal - recvTotal;
    const netText = netTotal > 0 ? `+${fmtCompactYuan(netTotal)}` : netTotal < 0 ? `-${fmtCompactYuan(Math.abs(netTotal))}` : '¥0';
    const cols = [
      { label: '累计随礼', val: fmtCompactYuan(sentTotal), sub: `${records.filter(r => r.direction !== 'RECEIVED').length} 笔`, color: accent },
      { label: '累计收礼', val: fmtCompactYuan(recvTotal), sub: `${records.filter(r => r.direction === 'RECEIVED').length} 笔`, color: mint },
      { label: '人情净差', val: netText, sub: netTotal > 0 ? '我净送出' : netTotal < 0 ? '待还人情' : '已两清', color: netTotal > 0 ? mint : netTotal < 0 ? accent : ink },
    ];
    const colW = innerW / 3;
    cols.forEach((col, idx) => {
      const cx = padX + colW * idx + 38;
      if (idx > 0) {
        ctx.strokeStyle = line;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(padX + colW * idx, y + 40);
        ctx.lineTo(padX + colW * idx, y + summaryH - 40);
        ctx.stroke();
      }
      ctx.fillStyle = muted;
      ctx.font = `500 24px ${FONT}`;
      ctx.fillText(col.label, cx, y + 66);
      ctx.fillStyle = col.color;
      ctx.font = `800 38px ${FONT}`;
      ctx.fillText(fitText(col.val, colW - 64), cx, y + 124);
      ctx.fillStyle = ink2;
      ctx.font = `500 22px ${FONT}`;
      ctx.fillText(col.sub, cx, y + 168);
    });
    y += summaryH + listTopGap;

    // Pure white hairline detail sheet
    const sheetH = listHeadH + Math.max(1, shown.length) * rowH + (extraCount > 0 ? 64 : 18);
    roundRect(padX, y, innerW, sheetH, 32);
    ctx.fillStyle = surface;
    ctx.fill();
    ctx.strokeStyle = '#F2E7E0';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = ink;
    ctx.font = `700 30px ${FONT}`;
    ctx.fillText('礼金明细清单', padX + 38, y + 52);
    ctx.textAlign = 'right';
    ctx.fillStyle = muted;
    ctx.font = `500 24px ${FONT}`;
    ctx.fillText('按日期倒序', padX + innerW - 38, y + 52);
    ctx.textAlign = 'left';

    let ry = y + listHeadH;
    const textMaxW = innerW - 320;
    shown.forEach((r) => {
      ctx.strokeStyle = line;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(padX + 36, ry);
      ctx.lineTo(padX + innerW - 36, ry);
      ctx.stroke();

      const isSent = r.direction !== 'RECEIVED';
      const title = scopeObj?.type === 'contact'
        ? `${r.eventType}${r.ceremonyTag ? ` · ${r.ceremonyTag}` : ''}`
        : `${r.contactName} · ${r.eventType}${r.ceremonyTag ? `（${r.ceremonyTag}）` : ''}`;
      const sub = `${r.occurredDate}${r.relationGroup ? ` · ${r.relationGroup}` : ''}${r.note ? ` · ${r.note}` : ''}`;

      ctx.fillStyle = ink;
      ctx.font = `700 28px ${FONT}`;
      ctx.fillText(fitText(title, textMaxW), padX + 38, ry + 48);

      ctx.fillStyle = muted;
      ctx.font = `500 22px ${FONT}`;
      ctx.fillText(fitText(sub, textMaxW), padX + 38, ry + 84);

      ctx.textAlign = 'right';
      ctx.fillStyle = isSent ? accent : mint;
      ctx.font = `800 30px ${FONT}`;
      ctx.fillText(`${isSent ? '-' : '+'}${fmtCompactYuan(r.amountCents)}`, padX + innerW - 38, ry + 56);
      ctx.fillStyle = muted;
      ctx.font = `500 21px ${FONT}`;
      ctx.fillText(isSent ? '送出随礼' : '收到回礼', padX + innerW - 38, ry + 86);
      ctx.textAlign = 'left';

      ry += rowH;
    });

    if (extraCount > 0) {
      ctx.textAlign = 'center';
      ctx.fillStyle = muted;
      ctx.font = `500 23px ${FONT}`;
      ctx.fillText(`另有 ${extraCount} 笔明细，请导出 CSV 表格查看完整记录`, W / 2, y + sheetH - 22);
      ctx.textAlign = 'left';
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = muted;
    ctx.font = `500 22px ${FONT}`;
    ctx.fillText('77记账 · 往来清晰，心意有数', W / 2, H - 36);

    return canvas.toDataURL('image/png');
  }

  function openGiftExportSheet(records, scopeObj = ui.giftScope) {
    if (!records || records.length === 0) {
      toast('当前范围内暂无礼金记录可导出');
      return;
    }
    if (typeof window.showSheet !== 'function') return;

    const dataUrl = renderGiftPosterDataUrl(records, scopeObj);
    const scopeLabel = scopeObj?.type === 'contact' ? `亲友 · ${scopeObj.value}` : giftScopeLabel(scopeObj);
    const csvPayloadBase = {
      year: scopeObj?.type === 'year' ? scopeObj.value : '',
      ceremonyTag: scopeObj?.type === 'ceremony' ? scopeObj.value : '',
      contactName: scopeObj?.type === 'contact' ? scopeObj.value : '',
    };

    window.showSheet('导出人情礼单', `<div class="sl-export-sheet">
      <div class="sl-export-meta">
        <span>导出范围：<strong>${esc(scopeLabel)}</strong></span>
        <b>共 ${records.length} 笔</b>
      </div>
      <div class="sl-poster-preview">
        ${dataUrl ? `<img id="sl-poster-img" src="${dataUrl}" alt="人情往来礼单长图预览">` : '<p>生成预览失败</p>'}
      </div>
      <div class="sl-export-grid">
        <button type="button" class="sl-pill-cta is-sm" id="sl-exp-png-save">保存长图</button>
        <button type="button" class="sl-pill-soft" id="sl-exp-png-share">分享长图</button>
        <button type="button" class="sl-pill-soft" id="sl-exp-csv-save">下载 CSV</button>
        <button type="button" class="sl-pill-soft" id="sl-exp-csv-share">分享 CSV</button>
      </div>
    </div>`, 'sl-export-sheet');

    el('sl-exp-png-save').onclick = () => {
      if (!dataUrl) { toast('图片生成失败'); return; }
      const res = callNative('exportPosterCard', JSON.stringify({ mode: 'save', tag: 'gift-ledger', base64Png: dataUrl }));
      if (res?.ok) toast(`已保存到系统相册（${res.fileName || 'Pictures/77记账'}）`);
      else toast(res?.error || '保存长图失败');
    };
    el('sl-exp-png-share').onclick = () => {
      if (!dataUrl) { toast('图片生成失败'); return; }
      const res = callNative('exportPosterCard', JSON.stringify({ mode: 'share', tag: 'gift-ledger', base64Png: dataUrl }));
      if (!res?.ok) toast(res?.error || '分享长图失败');
    };
    el('sl-exp-csv-save').onclick = () => {
      const res = callNative('exportSocialGiftCsv', JSON.stringify({ mode: 'save', ...csvPayloadBase }));
      if (res?.ok) toast(`已导出 CSV 至下载目录（共 ${res.count} 笔）`);
      else toast(res?.error || '导出 CSV 失败');
    };
    el('sl-exp-csv-share').onclick = () => {
      const res = callNative('exportSocialGiftCsv', JSON.stringify({ mode: 'share', ...csvPayloadBase }));
      if (!res?.ok) toast(res?.error || '分享 CSV 失败');
    };
  }

  function renderError(body, msg) {
    body.innerHTML = `<section class="sl-deck-sheet sl-error-sheet" role="alert">
      <div class="sl-empty-stage">
        ${stickerImg(ui.mode === 'gift' ? 'gift' : 'loan', 'sl-solo-sticker')}
        <h2>读取失败</h2>
        <p>${esc(msg)}</p>
        <div class="sl-inline-actions">
          <button type="button" class="sl-pill-cta" id="sl-retry-btn">重新加载</button>
        </div>
      </div>
    </section>`;
    el('sl-retry-btn').onclick = () => render();
  }

  /* =========================================================================
   * Shared Bill Picker Sub-View (for both Gift & IOU)
   * ========================================================================= */
  function queryBillsForPicker() {
    const dir = ui.billPickerDir || 'ALL';
    const query = ui.billPickerQuery.trim();
    const res = callNative('advancedSearchBills', JSON.stringify({
      query,
      allBooks: true,
      direction: dir,
      limit: 60,
      offset: 0,
    }));
    if (res?.ok && Array.isArray(res.items)) return res.items;
    const raw = Array.isArray(window.records) ? window.records : [];
    const q = query.toLowerCase();
    return raw.filter(r => {
      if (r.state !== 'POSTED' || !r.amountCents) return false;
      if (dir !== 'ALL' && r.direction !== dir) return false;
      if (!q) return true;
      return `${r.merchant || ''} ${r.category || ''} ${r.note || ''}`.toLowerCase().includes(q);
    }).slice(0, 60);
  }

  function bindBillRows(host, items) {
    const byUid = new Map(items.map(item => [String(item.uid || ''), item]));
    host.querySelectorAll('[data-pick-bill]').forEach(btn => {
      btn.onclick = () => {
        const bill = byUid.get(btn.dataset.pickBill || '');
        if (!bill) return;
        const amtText = bill.amountCents ? (Number(bill.amountCents) / 100).toFixed(2) : '';
        const dateIso = msToIso(bill.occurredAt);
        const title = bill.merchant || bill.category || '关联账单';
        if (ui.billPickerTarget === 'iou' && ui.iouDraft) {
          ui.iouDraft.sourceRecordUid = bill.uid || '';
          ui.iouDraft.sourceTitle = title;
          ui.iouDraft.sourceAmountText = fmtYuan(bill.amountCents);
          if (!ui.iouDraft.amount && amtText) ui.iouDraft.amount = amtText;
          if (!ui.iouDraft.uid) ui.iouDraft.occurredDate = dateIso;
          if (!ui.iouDraft.note && bill.note) ui.iouDraft.note = bill.note;
          if (bill.direction === 'INCOME' && !ui.iouDraft.uid) ui.iouDraft.kind = 'BORROWED';
          if (bill.direction === 'EXPENSE' && !ui.iouDraft.uid) ui.iouDraft.kind = 'LENT';
        } else if (ui.giftDraft) {
          ui.giftDraft.sourceRecordUid = bill.uid || '';
          ui.giftDraft.sourceTitle = title;
          ui.giftDraft.sourceAmountText = fmtYuan(bill.amountCents);
          if (!ui.giftDraft.amount && amtText) ui.giftDraft.amount = amtText;
          if (!ui.giftDraft.uid) {
            ui.giftDraft.occurredDate = dateIso;
            ui.giftDraft.direction = bill.direction === 'INCOME' ? 'RECEIVED' : 'SENT';
            ui.giftDraft.eventType = inferGiftEvent(bill);
          }
          if (!ui.giftDraft.note && bill.note) ui.giftDraft.note = bill.note;
          ui.giftDraft.recordToLedger = false;
        }
        ui.view = 'create';
        render();
        toast(`已关联「${title}」`);
      };
    });
  }

  function renderBillPicker(body) {
    const items = queryBillsForPicker();
    body.innerHTML = `
      <section class="sl-deck-sheet" aria-label="从历史账单选择">
        <div class="sl-sheet-bar">
          <div class="sl-tabs" role="tablist" aria-label="筛选账单收支方向">
            <button type="button" role="tab" data-bill-dir="ALL" aria-selected="${ui.billPickerDir === 'ALL'}">全部账单</button>
            <button type="button" role="tab" data-bill-dir="EXPENSE" aria-selected="${ui.billPickerDir === 'EXPENSE'}">支出账单</button>
            <button type="button" role="tab" data-bill-dir="INCOME" aria-selected="${ui.billPickerDir === 'INCOME'}">收入账单</button>
          </div>
        </div>
        <div class="sl-inline-search">
          <svg class="budget-icon" aria-hidden="true"><use href="${assetsRoot()}budget-icons.svg#search"/></svg>
          <input type="search" id="sl-bill-search" value="${esc(ui.billPickerQuery)}" placeholder="搜索商户、分类或备注" aria-label="搜索历史账单" autocomplete="off">
          <button type="button" class="sl-clear-btn" id="sl-bill-search-clear" aria-label="清空搜索" ${ui.billPickerQuery ? '' : 'hidden'}>×</button>
        </div>
        <div class="sl-list-host" id="sl-bill-host">
          ${renderBillRowsHtml(items)}
        </div>
      </section>`;

    const host = el('sl-bill-host');
    bindBillRows(host, items);

    body.querySelectorAll('[data-bill-dir]').forEach(btn => {
      btn.onclick = () => {
        ui.billPickerDir = btn.dataset.billDir || 'ALL';
        body.querySelectorAll('[data-bill-dir]').forEach(b => b.setAttribute('aria-selected', String(b === btn)));
        const nextItems = queryBillsForPicker();
        host.innerHTML = renderBillRowsHtml(nextItems);
        bindBillRows(host, nextItems);
      };
    });

    const searchEl = el('sl-bill-search');
    const clearBtn = el('sl-bill-search-clear');
    const updateResults = () => {
      ui.billPickerQuery = searchEl.value;
      clearBtn.hidden = !ui.billPickerQuery;
      const nextItems = queryBillsForPicker();
      host.innerHTML = renderBillRowsHtml(nextItems);
      bindBillRows(host, nextItems);
    };
    searchEl.addEventListener('input', updateResults);
    clearBtn.onclick = () => {
      searchEl.value = '';
      updateResults();
      searchEl.focus();
    };
  }

  function renderBillRowsHtml(items) {
    if (!items.length) {
      return `<div class="sl-tab-empty"><p>没有找到匹配的已入账账单</p></div>`;
    }
    return `<div class="sl-contact-list">${items.map(item => {
      const isIncome = item.direction === 'INCOME';
      const art = isIncome ? 'gift' : 'social';
      const title = item.merchant || item.category || '日常账单';
      const meta = `${fmtShortDate(item.occurredAt)}${item.category ? ` · ${item.category}` : ''}${item.note ? ` · ${item.note}` : ''}`;
      return `<button type="button" class="sl-contact-row sl-bill-pick-row" data-pick-bill="${esc(item.uid || '')}">
        <div class="sl-row-icon">${stickerImg(art)}</div>
        <div class="sl-row-copy">
          <div class="sl-row-name"><strong>${esc(title)}</strong></div>
          <p class="sl-row-meta">${esc(meta)}</p>
        </div>
        <div class="sl-row-side">
          <strong class="sl-row-net ${isIncome ? 'is-mint' : 'is-accent'}">${isIncome ? '+' : '-'}${fmtCompactYuan(item.amountCents)}</strong>
          <span class="sl-tag is-sky">选入 ›</span>
        </div>
      </button>`;
    }).join('')}</div>`;
  }

  /* =========================================================================
   * IOU Mode (Aligned with Theme-2 Cream-Peach Visual Grammar)
   * ========================================================================= */
  function buildIouRowsHtml(iou) {
    const openAll = iou.openItems || [];
    const settledAll = iou.settledItems || [];
    const lentOpen = openAll.filter(i => i.kind === 'LENT');
    const borrowedOpen = openAll.filter(i => i.kind === 'BORROWED');

    const sourceList = ui.iouFilter === 'settled'
      ? settledAll
      : ui.iouFilter === 'LENT'
        ? lentOpen
        : ui.iouFilter === 'BORROWED'
          ? borrowedOpen
          : openAll;

    const q = ui.iouSearch.trim().toLowerCase();
    const visibleList = sourceList.filter(item => !q
      || String(item.counterparty || '').toLowerCase().includes(q)
      || String(item.scene || '').toLowerCase().includes(q)
      || String(item.note || '').toLowerCase().includes(q));

    if (!visibleList.length) {
      const emptyMsg = q
        ? '没有匹配的借还记录，试试换个关键词'
        : ui.iouFilter === 'settled'
          ? '还没有已结清的历史借还记录'
          : ui.iouFilter === 'BORROWED'
            ? '当前没有待归还他人的款项'
            : ui.iouFilter === 'LENT'
              ? '别人欠我的款项已全部结清'
              : '当前没有待结清的借还往来';
      return `<div class="sl-tab-empty">
        <p>${emptyMsg}</p>
        ${q ? '<button type="button" class="sl-pill-soft" id="sl-iou-reset-filter">清空搜索</button>' : ''}
      </div>`;
    }

    return `<div class="sl-contact-list">${visibleList.map(item => {
      const isLent = item.kind === 'LENT';
      const isSettled = Boolean(item.isSettled);
      const sceneMeta = iouSceneMeta(item.scene);
      const isPartial = !isSettled && Number(item.repaidCents || 0) > 0;
      const statusText = isSettled
        ? '已结清'
        : isPartial
          ? `已结${Math.round((item.repaidCents / item.principalCents) * 100)}%`
          : (isLent ? '待收回' : '待归还');
      const amtText = fmtCompactYuan(isSettled ? item.principalCents : item.remainingCents);
      const amtCls = isSettled ? 'is-neutral' : (isLent ? 'is-mint' : 'is-accent');
      const metaText = `${isLent ? '别人欠我' : '我欠别人'} · ${fmtShortDate(item.occurredAt)}${isPartial ? ` · 已结${fmtCompactYuan(item.repaidCents)}` : ''}${item.note ? ` · ${item.note}` : ''}`;

      return `<div class="sl-iou-row${ui.highlightUid === item.uid ? ' is-highlighted' : ''}" data-iou-uid="${esc(item.uid)}">
        <button type="button" class="sl-iou-row-main" data-open-iou="${esc(item.uid)}">
          <div class="sl-row-icon">${stickerImg(sceneMeta.art)}</div>
          <div class="sl-row-copy">
            <div class="sl-row-name">
              <strong>${esc(item.counterparty)}</strong>
              <span class="sl-tag ${isSettled ? 'is-sky' : (isLent ? 'is-mint' : 'is-peach')}">${esc(item.scene)}</span>
            </div>
            <p class="sl-row-meta">${esc(metaText)}</p>
          </div>
          <div class="sl-row-side">
            <strong class="sl-row-net ${amtCls}">${amtText}</strong>
            <span class="sl-row-sub">${statusText}</span>
          </div>
        </button>
        ${!isSettled
          ? `<button type="button" class="sl-mini-repay" data-iou-repay="${esc(item.uid)}" aria-label="核销 ${esc(item.counterparty)}">核销</button>`
          : `<span class="sl-row-chev" aria-hidden="true">›</span>`}
      </div>`;
    }).join('')}</div>`;
  }

  function bindIouRows(host, iou) {
    const all = [...(iou.openItems || []), ...(iou.settledItems || [])];
    const byUid = new Map(all.map(r => [r.uid, r]));
    host.querySelectorAll('[data-open-iou]').forEach(btn => {
      btn.onclick = () => openIouDetail(btn.dataset.openIou);
    });
    host.querySelectorAll('[data-iou-repay]').forEach(btn => {
      btn.onclick = e => {
        e.stopPropagation();
        const item = byUid.get(btn.dataset.iouRepay);
        if (item) openIouRepaySheet(item);
      };
    });
    el('sl-iou-reset-filter')?.addEventListener('click', () => {
      ui.iouSearch = '';
      ui.iouSearchOpen = false;
      render();
    });
  }

  function renderIouList(body, iou) {
    const openAll = iou.openItems || [];
    const settledAll = iou.settledItems || [];
    const lentOpen = openAll.filter(i => i.kind === 'LENT');
    const borrowedOpen = openAll.filter(i => i.kind === 'BORROWED');
    const totalCount = openAll.length + settledAll.length;
    const recCents = Number(iou.receivableCents || 0);
    const payCents = Number(iou.payableCents || 0);
    const netCents = recCents - payCents;
    const netText = netCents > 0 ? `+${fmtCompactYuan(netCents)}` : netCents < 0 ? `-${fmtCompactYuan(Math.abs(netCents))}` : '¥0';
    const netCls = netCents > 0 ? 'is-mint' : netCents < 0 ? 'is-accent' : '';

    const summaryHtml = `
      <section class="sl-summary-panel" aria-label="借还总览">
        <div class="sl-summary-head">
          <div class="sl-summary-brand">
            <span class="sl-summary-pill">借还账本</span>
            <span class="sl-summary-info">未结 <b>${openAll.length}</b> 笔 · 已结 ${settledAll.length} 笔</span>
          </div>
          <button type="button" class="sl-text-link" id="sl-go-gift">人情礼金 ›</button>
        </div>
        <div class="sl-summary-metrics">
          <div class="sl-summary-col">
            <span class="sl-m-label">别人欠我</span>
            <strong class="sl-m-val is-mint">${fmtCompactYuan(recCents)}</strong>
            <span class="sl-m-sub">${lentOpen.length} 笔待收回</span>
          </div>
          <div class="sl-summary-col">
            <span class="sl-m-label">我欠别人</span>
            <strong class="sl-m-val is-accent">${fmtCompactYuan(payCents)}</strong>
            <span class="sl-m-sub">${borrowedOpen.length} 笔待归还</span>
          </div>
          <div class="sl-summary-col">
            <span class="sl-m-label">净应收差额</span>
            <strong class="sl-m-val ${netCls}">${netText}</strong>
            <span class="sl-m-sub">${netCents > 0 ? '净应收回' : netCents < 0 ? '净需归还' : '应收应付持平'}</span>
          </div>
        </div>
      </section>`;

    if (totalCount === 0) {
      body.innerHTML = `${summaryHtml}
        <section class="sl-deck-sheet" aria-label="空状态与快捷场景">
          <div class="sl-empty-stage">
            <div class="sl-sticker-cluster" aria-hidden="true">
              <div class="sl-cluster-side is-left">${stickerImg('reimbursement')}</div>
              <div class="sl-cluster-main">${stickerImg('loan')}</div>
              <div class="sl-cluster-side is-right">${stickerImg('repayment')}</div>
            </div>
            <h2>记清每一笔借垫往来</h2>
            <p>帮同事垫付、亲友临时周转或押金待退记在这里，核销清晰也不虚增日常预算</p>
            <div class="sl-inline-actions">
              <button type="button" class="sl-pill-cta" id="sl-iou-empty-lent">记一笔垫付 / 借出</button>
              <button type="button" class="sl-pill-soft" id="sl-iou-empty-borrowed">记一笔借入</button>
            </div>
          </div>

          <div class="sl-shelf-block">
            <div class="sl-shelf-head">
              <span>借垫常用场景</span>
              <small>点击即刻记一笔</small>
            </div>
            <div class="sl-sticker-shelf">
              ${IOU_SHELF_ITEMS.map(item => `
                <button type="button" class="sl-shelf-item" data-iou-shelf="${esc(item.scene)}" data-iou-kind="${item.kind}">
                  <div class="sl-shelf-icon">${stickerImg(item.art)}</div>
                  <span class="sl-shelf-label">${esc(item.label)}</span>
                </button>`).join('')}
            </div>
          </div>
        </section>`;

      el('sl-go-gift').onclick = () => switchMode('gift');
      el('sl-iou-empty-lent').onclick = () => openEditor({ kind: 'LENT', scene: '帮人垫付' });
      el('sl-iou-empty-borrowed').onclick = () => openEditor({ kind: 'BORROWED', scene: '亲友周转' });
      body.querySelectorAll('[data-iou-shelf]').forEach(btn => {
        btn.onclick = () => openEditor({ kind: btn.dataset.iouKind, scene: btn.dataset.iouShelf });
      });
      return;
    }

    const tabs = [
      { key: 'open', label: '待结清', count: openAll.length },
      { key: 'LENT', label: '别人欠我', count: lentOpen.length },
      { key: 'BORROWED', label: '我欠别人', count: borrowedOpen.length },
      { key: 'settled', label: '已结清', count: settledAll.length },
    ];

    body.innerHTML = `${summaryHtml}
      <section class="sl-deck-sheet" aria-label="借还往来明细">
        <div class="sl-sheet-bar">
          <div class="sl-tabs" role="tablist" aria-label="筛选往来状态">
            ${tabs.map(t => `
              <button type="button" role="tab" data-iou-filter="${t.key}" aria-selected="${ui.iouFilter === t.key}">
                <span>${t.label}</span>${t.count ? `<i>${t.count}</i>` : ''}
              </button>`).join('')}
          </div>
          <div class="sl-bar-tools">
            <button type="button" class="sl-icon-tool" id="sl-iou-search-toggle" aria-label="搜索往来对象" aria-pressed="${ui.iouSearchOpen || Boolean(ui.iouSearch)}">
              <svg class="budget-icon" aria-hidden="true"><use href="${assetsRoot()}budget-icons.svg#search"/></svg>
            </button>
          </div>
        </div>

        <div class="sl-inline-search" id="sl-iou-search-box" ${(ui.iouSearchOpen || ui.iouSearch) ? '' : 'hidden'}>
          <svg class="budget-icon" aria-hidden="true"><use href="${assetsRoot()}budget-icons.svg#search"/></svg>
          <input type="search" id="sl-iou-search-input" value="${esc(ui.iouSearch)}" placeholder="按对方姓名、场景或备注筛选" aria-label="搜索往来对象或备注" autocomplete="off">
          <button type="button" class="sl-clear-btn" id="sl-iou-search-clear" aria-label="清空搜索" ${ui.iouSearch ? '' : 'hidden'}>×</button>
        </div>

        <div class="sl-list-host" id="sl-iou-list-host">
          ${buildIouRowsHtml(iou)}
        </div>
      </section>`;

    const host = el('sl-iou-list-host');
    bindIouRows(host, iou);
    el('sl-go-gift').onclick = () => switchMode('gift');

    body.querySelectorAll('[data-iou-filter]').forEach(btn => {
      btn.onclick = () => {
        ui.iouFilter = btn.dataset.iouFilter || 'open';
        body.querySelectorAll('[data-iou-filter]').forEach(b => b.setAttribute('aria-selected', String(b === btn)));
        host.innerHTML = buildIouRowsHtml(iou);
        bindIouRows(host, iou);
        if (typeof remember === 'function') remember();
      };
    });

    const toggleBtn = el('sl-iou-search-toggle');
    const searchBox = el('sl-iou-search-box');
    const searchInput = el('sl-iou-search-input');
    const clearBtn = el('sl-iou-search-clear');

    toggleBtn.onclick = () => {
      ui.iouSearchOpen = !ui.iouSearchOpen;
      if (!ui.iouSearchOpen) {
        ui.iouSearch = '';
        searchInput.value = '';
      }
      searchBox.hidden = !(ui.iouSearchOpen || ui.iouSearch);
      toggleBtn.setAttribute('aria-pressed', String(!searchBox.hidden));
      clearBtn.hidden = !ui.iouSearch;
      host.innerHTML = buildIouRowsHtml(iou);
      bindIouRows(host, iou);
      if (ui.iouSearchOpen) searchInput.focus();
    };
    searchInput.addEventListener('input', () => {
      ui.iouSearch = searchInput.value;
      clearBtn.hidden = !ui.iouSearch;
      host.innerHTML = buildIouRowsHtml(iou);
      bindIouRows(host, iou);
    });
    clearBtn.onclick = () => {
      ui.iouSearch = '';
      searchInput.value = '';
      clearBtn.hidden = true;
      host.innerHTML = buildIouRowsHtml(iou);
      bindIouRows(host, iou);
      searchInput.focus();
    };
  }

  function renderIouDetail(body, iou) {
    const all = [...(iou.openItems || []), ...(iou.settledItems || [])];
    const item = all.find(r => r.uid === ui.detailIouUid);
    if (!item) {
      ui.detailIouUid = '';
      ui.view = 'list';
      renderIouList(body, iou);
      return;
    }

    const isLent = item.kind === 'LENT';
    const isSettled = Boolean(item.isSettled);
    const sceneMeta = iouSceneMeta(item.scene);
    const pct = item.principalCents > 0 ? Math.min(100, Math.round((item.repaidCents / item.principalCents) * 100)) : 0;
    const isDeposit = isLent && item.scene === '押金待退';
    const verb = isDeposit ? '退还' : isLent ? '收回' : '还款';

    body.innerHTML = `
      <section class="sl-summary-panel sl-detail-hero" aria-label="借还汇总">
        <div class="sl-detail-head">
          <div class="sl-detail-icon">${stickerImg(sceneMeta.art)}</div>
          <div class="sl-detail-copy">
            <div class="sl-detail-name-row">
              <h2>${esc(item.counterparty)}</h2>
              <span class="sl-tag ${isSettled ? 'is-sky' : (isLent ? 'is-mint' : 'is-peach')}">${isSettled ? '已结清' : (isLent ? '别人欠我' : '我欠别人')}</span>
            </div>
            <p class="sl-detail-sub">${esc(item.scene)} · <span class="sl-nowrap">${esc(fmtShortDate(item.occurredAt))}</span></p>
          </div>
          ${!isSettled ? `<button type="button" class="sl-pill-cta is-sm" id="sl-iou-detail-repay">${verb}核销</button>` : ''}
        </div>
        <div class="sl-summary-metrics">
          <div class="sl-summary-col">
            <span class="sl-m-label">往来本金</span>
            <strong class="sl-m-val">${fmtCompactYuan(item.principalCents)}</strong>
            <span class="sl-m-sub">${isLent ? '借出金额' : '借入金额'}</span>
          </div>
          <div class="sl-summary-col">
            <span class="sl-m-label">累计已结</span>
            <strong class="sl-m-val is-mint">${fmtCompactYuan(item.repaidCents)}</strong>
            <span class="sl-m-sub">进度 ${pct}%</span>
          </div>
          <div class="sl-summary-col">
            <span class="sl-m-label">当前待结</span>
            <strong class="sl-m-val ${isSettled ? '' : (isLent ? 'is-mint' : 'is-accent')}">${fmtCompactYuan(item.remainingCents)}</strong>
            <span class="sl-m-sub">${isSettled ? '已全部两清' : `待${verb}`}</span>
          </div>
        </div>
        ${!isSettled && item.repaidCents > 0 ? `
          <div class="sl-thin-progress" aria-label="核销进度">
            <div class="sl-thin-track"><span style="width:${pct}%"></span></div>
          </div>` : ''}
      </section>

      <section class="sl-deck-sheet sl-form-sheet" aria-label="往来详细信息">
        <div class="sl-kv-row"><span>往来对象</span><strong>${esc(item.counterparty)}</strong></div>
        <div class="sl-kv-row"><span>借垫场景</span><strong>${esc(item.scene)}（${isLent ? '别人欠我' : '我欠别人'}）</strong></div>
        <div class="sl-kv-row"><span>发生日期</span><strong>${esc(msToIso(item.occurredAt))}</strong></div>
        ${item.settledAt ? `<div class="sl-kv-row"><span>结清时间</span><strong>${esc(msToIso(item.settledAt))}</strong></div>` : ''}
        <div class="sl-kv-row"><span>备注说明</span><strong>${esc(item.note || '无')}</strong></div>
        ${item.sourceRecordUid ? `<div class="sl-kv-row">
          <span>关联账单</span>
          ${item.sourceRecordId
            ? `<button type="button" class="sl-text-link" data-open-bill="${Number(item.sourceRecordId)}">查看原账单 ›</button>`
            : '<strong>已关联记账记录</strong>'}
        </div>` : ''}
      </section>

      <div class="sl-detail-foot">
        <button type="button" class="sl-pill-soft is-danger" id="sl-iou-detail-del">删除该笔借还记录</button>
      </div>`;

    el('sl-iou-detail-repay')?.addEventListener('click', () => openIouRepaySheet(item));
    body.querySelectorAll('[data-open-bill]').forEach(btn => {
      btn.onclick = () => {
        const rid = Number(btn.dataset.openBill || 0);
        if (rid > 0 && typeof window.openRecord === 'function') window.openRecord(rid, { trigger: btn });
      };
    });
    el('sl-iou-detail-del').onclick = () => {
      confirmDelete('删除借还往来', `确定删除与「${item.counterparty}」的这笔${item.scene}（${fmtYuan(item.principalCents)}）？已关联的原消费账单不会被删除。`, () => {
        const res = callNative('deleteSocialIou', item.uid);
        if (!res?.ok) { toast(res?.error || '删除失败'); return; }
        ui.detailIouUid = '';
        ui.view = 'list';
        render();
        afterMutation();
        toast('已删除该笔借还记录');
      });
    };
  }

  function renderIouEditor(body, iou) {
    if (!ui.iouDraft) ui.iouDraft = makeIouDraft({ prefillRecord: ui.prefillRecord });
    const d = ui.iouDraft;
    const isEdit = Boolean(d.uid);

    const recentNames = [];
    for (const row of [...(iou.openItems || []), ...(iou.settledItems || [])]) {
      if (row.counterparty && !recentNames.includes(row.counterparty)) recentNames.push(row.counterparty);
      if (recentNames.length >= 6) break;
    }

    const activeSceneMeta = iouSceneMeta(d.scene);
    const activeAmtNum = parseYuanToCents(d.amount);

    body.innerHTML = `
      <form id="sl-iou-form" class="sl-editor-form" novalidate>
        <div class="sl-stage">
          <div class="sl-stage-figure">
            <span class="sl-stage-label">${isEdit ? '修改借垫金额（原已结 ' + fmtCompactYuan(d.repaidCents) + ' 将保留）' : '借垫金额'}</span>
            <div class="sl-stage-amount">
              <span>¥</span>
              <input type="text" inputmode="decimal" id="sl-iou-amt" value="${esc(d.amount)}" placeholder="0.00" autocomplete="off" required aria-label="借垫金额（元）">
            </div>
          </div>
          <div class="sl-stage-badge" id="sl-iou-stage-badge">
            ${stickerImg(activeSceneMeta.art, 'sl-stage-art')}
            <span>${esc(d.scene)}</span>
          </div>
          <div class="sl-amt-chips" aria-label="快捷金额">
            ${IOU_QUICK_AMOUNTS.map(v => `
              <button type="button" class="sl-amt-chip" data-iou-quick-amt="${v}" aria-pressed="${activeAmtNum === v * 100}">¥${v}</button>`).join('')}
          </div>
          ${d.sourceRecordUid ? `<div class="sl-stage-linked-banner">
            <span class="sl-linked-badge">关联原账单</span>
            <span class="sl-linked-copy">${esc(d.sourceTitle || '已关联消费')}${d.sourceAmountText ? ` · ${esc(d.sourceAmountText)}` : ''}</span>
            <button type="button" class="sl-banner-act" id="sl-iou-pick-bill-alt">更换</button>
            <button type="button" class="sl-banner-act" id="sl-iou-unlink-bill">解绑</button>
          </div>` : ''}
        </div>

        <section class="sl-deck-sheet sl-form-sheet" aria-label="借还信息填写">
          <div class="sl-picker-shelf" role="radiogroup" aria-label="选择借垫场景">
            ${IOU_SCENES.map(s => `
              <button type="button" class="sl-event-option" role="radio" data-iou-scene="${esc(s.name)}" aria-checked="${d.scene === s.name}">
                <span class="sl-event-art">${stickerImg(s.art)}</span>
                <span class="sl-event-name">${esc(s.name)}</span>
              </button>`).join('')}
          </div>

          <div class="sl-line-field">
            <span class="sl-field-key">往来类型</span>
            <div class="sl-seg-inline" role="radiogroup" aria-label="选择往来方向">
              <button type="button" role="radio" data-iou-dir="LENT" aria-checked="${d.kind === 'LENT'}">别人欠我</button>
              <button type="button" role="radio" data-iou-dir="BORROWED" aria-checked="${d.kind === 'BORROWED'}">我欠别人</button>
            </div>
          </div>

          <div class="sl-line-field is-who-block">
            <div class="sl-line-inner">
              <label class="sl-field-key" for="sl-iou-who">往来对象</label>
              <input type="text" id="sl-iou-who" maxlength="36" value="${esc(d.who)}" placeholder="例如：同事小李、房东王叔" autocomplete="off" required>
            </div>
            ${recentNames.length ? `<div class="sl-mini-tags" aria-label="历史往来对象">
              ${recentNames.map(n => `
                <button type="button" class="sl-mini-tag" data-iou-pick-who="${esc(n)}" aria-pressed="${d.who.trim() === n}">${esc(n)}</button>`).join('')}
            </div>` : ''}
          </div>

          <label class="sl-line-field sl-date-row">
            <span class="sl-field-key">发生日期</span>
            <input type="date" id="sl-iou-date" value="${esc(d.occurredDate)}" required>
          </label>

          <button type="button" class="sl-line-field sl-line-btn" id="sl-iou-bill-row">
            <span class="sl-field-key">关联账单</span>
            <span class="sl-line-val">${d.sourceRecordUid ? '已关联原账单 · 更换 ›' : '从历史账单选入 ›'}</span>
          </button>

          <div class="sl-line-field" id="sl-iou-excl-row" ${(d.sourceRecordUid && d.kind === 'LENT') ? '' : 'hidden'}>
            <span class="sl-field-key">不计入本月预算<small class="sl-field-sub">避免垫付款虚增个人消费</small></span>
            <button type="button" class="sl-switch" role="switch" id="sl-iou-excl-switch" aria-checked="${Boolean(d.excludeSourceFromBudget)}" aria-label="将关联支出设为不计入本人预算"></button>
          </div>

          <label class="sl-line-field">
            <span class="sl-field-key">备注说明</span>
            <input type="text" id="sl-iou-note" maxlength="160" value="${esc(d.note)}" placeholder="选填，如聚餐AA、租房押金" autocomplete="off">
          </label>
        </section>

        <p id="sl-form-error" class="sl-form-error" role="alert" hidden></p>

        <div class="sl-submit-wrap">
          ${isEdit
            ? `<button type="button" class="sl-pill-soft is-danger" id="sl-iou-edit-del">删除</button>
               <button type="submit" class="sl-pill-cta is-wide">保存修改</button>`
            : `<button type="submit" class="sl-pill-cta is-wide">保存借还记录</button>`}
        </div>
      </form>`;

    window.ThemeTwoFieldPicker?.scan?.(body);

    const amtEl = el('sl-iou-amt');
    const whoEl = el('sl-iou-who');
    const dateEl = el('sl-iou-date');
    const noteEl = el('sl-iou-note');
    const syncDraft = () => {
      d.amount = amtEl.value;
      d.who = whoEl.value;
      d.occurredDate = dateEl.value;
      d.note = noteEl.value;
    };
    const refreshQuickAmt = () => {
      const c = parseYuanToCents(amtEl.value);
      body.querySelectorAll('[data-iou-quick-amt]').forEach(b => {
        b.setAttribute('aria-pressed', String(c === Number(b.dataset.iouQuickAmt) * 100));
      });
    };
    const refreshWhoChips = () => {
      const cur = whoEl.value.trim();
      body.querySelectorAll('[data-iou-pick-who]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.iouPickWho === cur));
      });
    };

    body.querySelectorAll('[data-iou-quick-amt]').forEach(btn => {
      btn.onclick = () => {
        amtEl.value = Number(btn.dataset.iouQuickAmt).toFixed(2);
        syncDraft();
        refreshQuickAmt();
      };
    });
    body.querySelectorAll('[data-iou-scene]').forEach(btn => {
      btn.onclick = () => {
        d.scene = btn.dataset.iouScene;
        body.querySelectorAll('[data-iou-scene]').forEach(b => b.setAttribute('aria-checked', String(b === btn)));
        const meta = iouSceneMeta(d.scene);
        const badge = el('sl-iou-stage-badge');
        if (badge) badge.innerHTML = `${stickerImg(meta.art, 'sl-stage-art')}<span>${esc(d.scene)}</span>`;
      };
    });
    body.querySelectorAll('[data-iou-dir]').forEach(btn => {
      btn.onclick = () => {
        d.kind = btn.dataset.iouDir;
        body.querySelectorAll('[data-iou-dir]').forEach(b => b.setAttribute('aria-checked', String(b === btn)));
        if (d.kind === 'BORROWED' && d.scene === '帮人垫付') d.scene = '亲友周转';
        else if (d.kind === 'LENT' && d.scene === '亲友周转') d.scene = '帮人垫付';
        body.querySelectorAll('[data-iou-scene]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.iouScene === d.scene)));
        const meta = iouSceneMeta(d.scene);
        const badge = el('sl-iou-stage-badge');
        if (badge) badge.innerHTML = `${stickerImg(meta.art, 'sl-stage-art')}<span>${esc(d.scene)}</span>`;
        const exclRow = el('sl-iou-excl-row');
        if (exclRow) exclRow.hidden = !(d.sourceRecordUid && d.kind === 'LENT');
      };
    });
    body.querySelectorAll('[data-iou-pick-who]').forEach(btn => {
      btn.onclick = () => {
        whoEl.value = btn.dataset.iouPickWho;
        syncDraft();
        refreshWhoChips();
      };
    });
    const openPicker = () => {
      syncDraft();
      ui.billPickerTarget = 'iou';
      ui.billPickerDir = d.kind === 'BORROWED' ? 'INCOME' : 'ALL';
      ui.billPickerQuery = '';
      ui.view = 'bills';
      render();
    };
    el('sl-iou-bill-row').onclick = openPicker;
    el('sl-iou-pick-bill-alt')?.addEventListener('click', openPicker);
    el('sl-iou-unlink-bill')?.addEventListener('click', () => {
      syncDraft();
      d.sourceRecordUid = '';
      d.sourceTitle = '';
      d.sourceAmountText = '';
      render();
    });
    el('sl-iou-excl-switch')?.addEventListener('click', e => {
      d.excludeSourceFromBudget = !d.excludeSourceFromBudget;
      e.currentTarget.setAttribute('aria-checked', String(d.excludeSourceFromBudget));
    });
    el('sl-iou-edit-del')?.addEventListener('click', () => {
      confirmDelete('删除借还往来', `确定删除与「${d.who || '该亲友'}」的这条借还记录？`, () => {
        const res = callNative('deleteSocialIou', d.uid);
        if (!res?.ok) { toast(res?.error || '删除失败'); return; }
        ui.detailIouUid = '';
        ui.iouDraft = null;
        ui.view = 'list';
        render();
        afterMutation();
        toast('已删除借还记录');
      });
    });

    [amtEl, whoEl, dateEl, noteEl].forEach(ctrl => {
      ctrl.addEventListener('input', () => {
        syncDraft();
        if (ctrl === amtEl) refreshQuickAmt();
        if (ctrl === whoEl) refreshWhoChips();
      });
      ctrl.addEventListener('change', syncDraft);
    });

    el('sl-iou-form').onsubmit = e => {
      e.preventDefault();
      syncDraft();
      const errEl = el('sl-form-error');
      const principalCents = parseYuanToCents(d.amount);
      const counterparty = d.who.trim();
      if (!principalCents) {
        errEl.textContent = '请输入大于 0 的有效借垫金额';
        errEl.hidden = false;
        amtEl.focus();
        return;
      }
      if (!counterparty) {
        errEl.textContent = '请填写往来对象姓名或称呼';
        errEl.hidden = false;
        whoEl.focus();
        return;
      }
      errEl.hidden = true;

      const res = callNative('saveSocialIou', JSON.stringify({
        uid: d.uid || '',
        counterparty,
        kind: d.kind,
        scene: d.scene,
        principalCents,
        occurredAt: dateIsoToMs(d.occurredDate),
        sourceRecordUid: d.sourceRecordUid || '',
        clearSourceRecord: !d.sourceRecordUid && Boolean(d.hadInitialSource),
        excludeSourceFromBudget: Boolean(d.excludeSourceFromBudget),
        note: d.note.trim(),
      }));
      if (!res?.ok) {
        errEl.textContent = res?.error || '保存失败，请重试';
        errEl.hidden = false;
        return;
      }

      const targetView = ui.editorReturnView === 'iou-detail' && isEdit ? 'iou-detail' : 'list';
      if (targetView === 'iou-detail') ui.detailIouUid = res.uid || d.uid;
      else {
        ui.detailIouUid = '';
        ui.iouFilter = 'open';
      }
      ui.view = targetView;
      ui.prefillRecord = null;
      ui.iouDraft = null;
      ui.directExternalCreate = false;
      render();
      const screen = el('social-ledger');
      if (screen) screen.scrollTop = 0;
      afterMutation();
      if (typeof remember === 'function') remember();
      toast(isEdit ? '已更新借还记录' : `已记入 ${counterparty} 的往来记录`);
    };
  }

  /* =========================================================================
   * Gift Mode (Scope Switcher + Relation Filter + IME Search + Edit + Batch + Export)
   * ========================================================================= */
  function buildGiftContactListHtml(contacts, scopedRecords) {
    const q = ui.search.trim().toLowerCase();
    const visibleContacts = contacts.filter(c => {
      if (ui.giftFilter === 'positive' && !(c.netBalanceCents > 0)) return false;
      if (ui.giftFilter === 'negative' && !(c.netBalanceCents < 0)) return false;
      if (ui.giftFilter === 'balanced' && c.netBalanceCents !== 0) return false;
      if (ui.giftRelationFilter && c.relationGroup !== ui.giftRelationFilter) return false;
      if (!q) return true;
      if (String(c.contactName || '').toLowerCase().includes(q)) return true;
      return scopedRecords.some(r => r.contactName === c.contactName
        && (`${r.eventType} ${r.ceremonyTag || ''} ${r.note || ''}`).toLowerCase().includes(q));
    });

    if (!visibleContacts.length) {
      return `<div class="sl-tab-empty">
        <p>${q || ui.giftRelationFilter ? '当前筛选暂无往来亲友，换个条件试试' : '当前分类下还没有亲友往来'}</p>
        ${(q || ui.giftRelationFilter || ui.giftFilter !== 'all')
          ? '<button type="button" class="sl-pill-soft" id="sl-gift-reset-filter">查看全部亲友</button>'
          : ''}
      </div>`;
    }

    return `<div class="sl-contact-list">${visibleContacts.map(c => {
      const contactRows = scopedRecords.filter(r => r.contactName === c.contactName);
      const sentCount = contactRows.filter(r => r.direction === 'SENT').length;
      const recvCount = contactRows.filter(r => r.direction === 'RECEIVED').length;
      const latest = contactRows[0] || {};
      const art = giftEventMeta(latest.eventType || c.lastEventType).art;
      const net = Number(c.netBalanceCents || 0);
      const statusText = net > 0 ? '我净送出' : net < 0 ? '待还人情' : '已两清';
      const tone = net > 0 ? 'mint' : net < 0 ? 'peach' : 'sky';
      const netText = net > 0
        ? `+${fmtCompactYuan(net)}`
        : net < 0
          ? `-${fmtCompactYuan(Math.abs(net))}`
          : '¥0';
      const netCls = net > 0 ? 'is-mint' : net < 0 ? 'is-accent' : 'is-neutral';

      const countBits = [];
      if (sentCount) countBits.push(`送 ${sentCount} 笔`);
      if (recvCount) countBits.push(`收 ${recvCount} 笔`);
      if (c.lastDate) countBits.push(`最近 ${fmtIsoDate(c.lastDate)}`);

      return `<button type="button" class="sl-contact-row" data-gift-contact="${esc(c.contactName)}">
        <div class="sl-row-icon">${stickerImg(art)}</div>
        <div class="sl-row-copy">
          <div class="sl-row-name">
            <strong>${esc(c.contactName)}</strong>
            ${c.relationGroup ? `<span class="sl-rel-tag">${esc(c.relationGroup)}</span>` : ''}
          </div>
          <p class="sl-row-meta">${esc(countBits.join(' · ') || '点击查看明细')}</p>
        </div>
        <div class="sl-row-side">
          <strong class="sl-row-net ${netCls}">${netText}</strong>
          <span class="sl-tag is-${tone}">${statusText}</span>
        </div>
      </button>`;
    }).join('')}</div>`;
  }

  function bindGiftContactRows(host) {
    host.querySelectorAll('[data-gift-contact]').forEach(btn => {
      btn.onclick = () => openGiftDetail(btn.dataset.giftContact);
    });
    el('sl-gift-reset-filter')?.addEventListener('click', () => {
      ui.giftFilter = 'all';
      ui.giftRelationFilter = '';
      ui.search = '';
      ui.giftSearchOpen = false;
      render();
    });
  }

  function renderGiftList(body, gifts) {
    const allRecords = gifts.records || [];
    const baseContacts = gifts.contacts || [];
    const scopedRecords = filterGiftRecordsByScope(allRecords, ui.giftScope);
    const scopedSummary = ui.giftScope.type === 'all'
      ? {
          sentTotalCents: Number(gifts.sentTotalCents || 0),
          receivedTotalCents: Number(gifts.receivedTotalCents || 0),
          netBalanceCents: Number(gifts.netBalanceCents || 0),
          contacts: baseContacts,
        }
      : summarizeGiftSlice(scopedRecords, baseContacts);

    const contacts = scopedSummary.contacts || [];
    const sentTotal = Number(scopedSummary.sentTotalCents || 0);
    const receivedTotal = Number(scopedSummary.receivedTotalCents || 0);
    const netTotal = Number(scopedSummary.netBalanceCents || 0);

    const netText = netTotal > 0
      ? `+${fmtCompactYuan(netTotal)}`
      : netTotal < 0
        ? `-${fmtCompactYuan(Math.abs(netTotal))}`
        : '¥0';
    const netCls = netTotal > 0 ? 'is-mint' : netTotal < 0 ? 'is-accent' : '';

    const summaryHtml = `
      <section class="sl-summary-panel" aria-label="人情礼金总览">
        <div class="sl-summary-head">
          <div class="sl-summary-brand">
            <button type="button" class="sl-scope-chip" id="sl-gift-scope-btn" aria-label="切换统计范围">
              <span>${esc(giftScopeLabel(ui.giftScope))}</span>
              <span aria-hidden="true">▾</span>
            </button>
            <span class="sl-summary-info"><b>${contacts.length}</b> 位 · ${scopedRecords.length} 笔</span>
          </div>
          <div class="sl-head-links">
            ${scopedRecords.length > 0 ? '<button type="button" class="sl-text-link is-compact" id="sl-gift-export-btn">导出</button>' : ''}
            <button type="button" class="sl-text-link is-compact" id="sl-go-iou">借还往来 ›</button>
          </div>
        </div>
        <div class="sl-summary-metrics">
          <div class="sl-summary-col">
            <span class="sl-m-label">累计随礼</span>
            <strong class="sl-m-val is-accent">${fmtCompactYuan(sentTotal)}</strong>
            <span class="sl-m-sub">${scopedRecords.filter(r => r.direction === 'SENT').length} 笔送出</span>
          </div>
          <div class="sl-summary-col">
            <span class="sl-m-label">累计收礼</span>
            <strong class="sl-m-val is-mint">${fmtCompactYuan(receivedTotal)}</strong>
            <span class="sl-m-sub">${scopedRecords.filter(r => r.direction === 'RECEIVED').length} 笔收到</span>
          </div>
          <div class="sl-summary-col">
            <span class="sl-m-label">人情净差</span>
            <strong class="sl-m-val ${netCls}">${netText}</strong>
            <span class="sl-m-sub">${netTotal > 0 ? '我净送出' : netTotal < 0 ? '待还人情' : '收支两清'}</span>
          </div>
        </div>
      </section>`;

    if (allRecords.length === 0) {
      body.innerHTML = `${summaryHtml}
        <section class="sl-deck-sheet" aria-label="空状态与喜事货架">
          <div class="sl-empty-stage">
            <div class="sl-sticker-cluster" aria-hidden="true">
              <div class="sl-cluster-side is-left">${stickerImg('social')}</div>
              <div class="sl-cluster-main">${stickerImg('jewelry')}</div>
              <div class="sl-cluster-side is-right">${stickerImg('gift')}</div>
            </div>
            <h2>写下第一笔往来人情</h2>
            <p>婚礼份子、满月乔迁或节日红包记在一本里，多年往来一目了然</p>
            <div class="sl-inline-actions">
              <button type="button" class="sl-pill-cta" id="sl-gift-empty-sent">记一笔礼金</button>
              <button type="button" class="sl-pill-soft" id="sl-gift-empty-recv">收到回礼</button>
            </div>
          </div>

          <div class="sl-shelf-block">
            <div class="sl-shelf-head">
              <span>喜事常用事由</span>
              <small>点选直接记账</small>
            </div>
            <div class="sl-sticker-shelf">
              ${GIFT_SHELF_ITEMS.map(item => `
                <button type="button" class="sl-shelf-item" data-shelf-event="${esc(item.event)}" data-shelf-dir="${item.dir}">
                  <div class="sl-shelf-icon">${stickerImg(item.art)}</div>
                  <span class="sl-shelf-label">${esc(item.label)}</span>
                </button>`).join('')}
            </div>
          </div>
        </section>`;

      el('sl-go-iou').onclick = () => switchMode('iou');
      el('sl-gift-scope-btn').onclick = () => openScopeSheet(allRecords);
      el('sl-gift-empty-sent').onclick = () => openEditor({ dir: 'SENT', event: '结婚' });
      el('sl-gift-empty-recv').onclick = () => openEditor({ dir: 'RECEIVED', event: '结婚' });
      body.querySelectorAll('[data-shelf-event]').forEach(btn => {
        btn.onclick = () => openEditor({ event: btn.dataset.shelfEvent, dir: btn.dataset.shelfDir });
      });
      return;
    }

    const posContacts = contacts.filter(c => c.netBalanceCents > 0);
    const negContacts = contacts.filter(c => c.netBalanceCents < 0);
    const balContacts = contacts.filter(c => c.netBalanceCents === 0);
    const tabs = [
      { key: 'all', label: '全部', count: contacts.length },
      { key: 'positive', label: '我净送出', count: posContacts.length },
      { key: 'negative', label: '待还人情', count: negContacts.length },
      { key: 'balanced', label: '已两清', count: balContacts.length },
    ];

    body.innerHTML = `${summaryHtml}
      <section class="sl-deck-sheet" aria-label="亲友人情往来">
        <div class="sl-sheet-bar">
          <div class="sl-tabs" role="tablist" aria-label="筛选人情往来状态">
            ${tabs.map(t => `
              <button type="button" role="tab" data-gift-filter="${t.key}" aria-selected="${ui.giftFilter === t.key}">
                <span>${t.label}</span>${t.count ? `<i>${t.count}</i>` : ''}
              </button>`).join('')}
          </div>
          <div class="sl-bar-tools">
            <button type="button" class="sl-icon-tool" id="sl-gift-search-toggle" aria-label="搜索亲友或事由" aria-pressed="${ui.giftSearchOpen || Boolean(ui.search)}">
              <svg class="budget-icon" aria-hidden="true"><use href="${assetsRoot()}budget-icons.svg#search"/></svg>
            </button>
          </div>
        </div>

        <div class="sl-rel-bar" role="group" aria-label="按关系分组筛选">
          ${['', ...GIFT_RELATION_GROUPS].map(rel => `
            <button type="button" class="sl-rel-pill" data-rel-filter="${esc(rel)}" aria-pressed="${ui.giftRelationFilter === rel}">${rel || '全部关系'}</button>`).join('')}
        </div>

        <div class="sl-inline-search" id="sl-gift-search-box" ${(ui.giftSearchOpen || ui.search) ? '' : 'hidden'}>
          <svg class="budget-icon" aria-hidden="true"><use href="${assetsRoot()}budget-icons.svg#search"/></svg>
          <input type="search" id="sl-gift-search-input" value="${esc(ui.search)}" placeholder="搜索亲友姓名、事由、专场或备注" aria-label="搜索亲友或礼金事由" autocomplete="off">
          <button type="button" class="sl-clear-btn" id="sl-gift-search-clear" aria-label="清空搜索" ${ui.search ? '' : 'hidden'}>×</button>
        </div>

        <div class="sl-list-host" id="sl-gift-list-host">
          ${buildGiftContactListHtml(contacts, scopedRecords)}
        </div>
      </section>`;

    const host = el('sl-gift-list-host');
    bindGiftContactRows(host);
    el('sl-go-iou').onclick = () => switchMode('iou');
    el('sl-gift-scope-btn').onclick = () => openScopeSheet(allRecords);
    el('sl-gift-export-btn')?.addEventListener('click', () => openGiftExportSheet(scopedRecords, ui.giftScope));

    body.querySelectorAll('[data-gift-filter]').forEach(btn => {
      btn.onclick = () => {
        ui.giftFilter = btn.dataset.giftFilter || 'all';
        body.querySelectorAll('[data-gift-filter]').forEach(b => b.setAttribute('aria-selected', String(b === btn)));
        host.innerHTML = buildGiftContactListHtml(contacts, scopedRecords);
        bindGiftContactRows(host);
        if (typeof remember === 'function') remember();
      };
    });

    body.querySelectorAll('[data-rel-filter]').forEach(btn => {
      btn.onclick = () => {
        ui.giftRelationFilter = btn.dataset.relFilter || '';
        body.querySelectorAll('[data-rel-filter]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
        host.innerHTML = buildGiftContactListHtml(contacts, scopedRecords);
        bindGiftContactRows(host);
        if (typeof remember === 'function') remember();
      };
    });

    const toggleBtn = el('sl-gift-search-toggle');
    const searchBox = el('sl-gift-search-box');
    const searchInput = el('sl-gift-search-input');
    const clearBtn = el('sl-gift-search-clear');

    toggleBtn.onclick = () => {
      ui.giftSearchOpen = !ui.giftSearchOpen;
      if (!ui.giftSearchOpen) {
        ui.search = '';
        searchInput.value = '';
      }
      searchBox.hidden = !(ui.giftSearchOpen || ui.search);
      toggleBtn.setAttribute('aria-pressed', String(!searchBox.hidden));
      clearBtn.hidden = !ui.search;
      host.innerHTML = buildGiftContactListHtml(contacts, scopedRecords);
      bindGiftContactRows(host);
      if (ui.giftSearchOpen) searchInput.focus();
    };
    searchInput.addEventListener('input', () => {
      ui.search = searchInput.value;
      clearBtn.hidden = !ui.search;
      host.innerHTML = buildGiftContactListHtml(contacts, scopedRecords);
      bindGiftContactRows(host);
    });
    clearBtn.onclick = () => {
      ui.search = '';
      searchInput.value = '';
      clearBtn.hidden = true;
      host.innerHTML = buildGiftContactListHtml(contacts, scopedRecords);
      bindGiftContactRows(host);
      searchInput.focus();
    };
  }

  function renderGiftDetail(body, gifts) {
    const contacts = gifts.contacts || [];
    const allRows = gifts.records || [];
    const contact = contacts.find(c => c.contactName === ui.detailContact);
    const rows = allRows.filter(r => r.contactName === ui.detailContact);

    if (!contact || rows.length === 0) {
      ui.detailContact = '';
      ui.view = 'list';
      renderGiftList(body, gifts);
      return;
    }

    const net = Number(contact.netBalanceCents || 0);
    const tone = net > 0 ? 'mint' : net < 0 ? 'peach' : 'sky';
    const statusTxt = net > 0 ? '我净送出' : net < 0 ? '待还人情' : '往来已两清';
    const netText = net > 0 ? `+${fmtCompactYuan(net)}` : net < 0 ? `-${fmtCompactYuan(Math.abs(net))}` : '¥0';
    const netCls = net > 0 ? 'is-mint' : net < 0 ? 'is-accent' : '';
    const latestMeta = giftEventMeta(rows[0].eventType);

    body.innerHTML = `
      <section class="sl-summary-panel sl-detail-hero" aria-label="亲友人情汇总">
        <div class="sl-detail-head">
          <div class="sl-detail-icon">${stickerImg(latestMeta.art)}</div>
          <div class="sl-detail-copy">
            <div class="sl-detail-name-row">
              <h2>${esc(contact.contactName)}</h2>
              ${contact.relationGroup ? `<span class="sl-rel-tag">${esc(contact.relationGroup)}</span>` : ''}
              <span class="sl-tag is-${tone}">${statusTxt}</span>
            </div>
            <p class="sl-detail-sub">共 ${contact.eventCount} 次往来 · 最近 <span class="sl-nowrap">${esc(fmtIsoDate(contact.lastDate))}</span></p>
          </div>
          <button type="button" class="sl-pill-cta is-sm" id="sl-detail-add-btn">＋ 再记一笔</button>
        </div>
        <div class="sl-summary-metrics">
          <div class="sl-summary-col">
            <span class="sl-m-label">累计送出</span>
            <strong class="sl-m-val is-accent">${fmtCompactYuan(contact.sentTotalCents)}</strong>
            <span class="sl-m-sub">${rows.filter(r => r.direction === 'SENT').length} 笔随礼</span>
          </div>
          <div class="sl-summary-col">
            <span class="sl-m-label">累计收到</span>
            <strong class="sl-m-val is-mint">${fmtCompactYuan(contact.receivedTotalCents)}</strong>
            <span class="sl-m-sub">${rows.filter(r => r.direction === 'RECEIVED').length} 笔回礼</span>
          </div>
          <div class="sl-summary-col">
            <span class="sl-m-label">人情差额</span>
            <strong class="sl-m-val ${netCls}">${netText}</strong>
            <span class="sl-m-sub">${statusTxt}</span>
          </div>
        </div>
      </section>

      <section class="sl-deck-sheet sl-timeline-sheet" aria-label="往来时间线明细">
        <div class="sl-timeline-head">
          <h2>往来明细 <em>（点击条目可编辑）</em></h2>
          <button type="button" class="sl-text-link is-compact" id="sl-detail-export-btn">导出礼单</button>
        </div>
        <div class="sl-timeline-list">
          ${rows.map(r => {
            const isSent = r.direction === 'SENT';
            const evMeta = giftEventMeta(r.eventType);
            return `<div class="sl-timeline-row" data-gift-uid="${esc(r.uid)}">
              <div class="sl-tl-main" role="button" tabindex="0" data-gift-edit="${esc(r.uid)}" aria-label="编辑${esc(r.occurredDate)} ${esc(r.eventType)}">
                <div class="sl-tl-icon">${stickerImg(evMeta.art)}</div>
                <div class="sl-tl-copy">
                  <div class="sl-tl-title">
                    <strong>${esc(r.eventType)}</strong>
                    <span class="sl-tag ${isSent ? 'is-peach' : 'is-mint'}">${isSent ? '送出随礼' : '收到回礼'}</span>
                    ${r.ceremonyTag ? `<span class="sl-rel-tag">${esc(r.ceremonyTag)}</span>` : ''}
                  </div>
                  <p class="sl-tl-meta">${esc(fmtIsoDate(r.occurredDate))}${r.sourceRecordUid && !r.sourceRecordId ? ' · <span class="sl-linked-dot">来自账单</span>' : ''}</p>
                  ${r.note ? `<p class="sl-tl-note">${esc(r.note)}</p>` : ''}
                  ${r.sourceRecordId ? `<button type="button" class="sl-inline-bill-link" data-open-bill="${Number(r.sourceRecordId)}">关联原账单 · 查看详情 ›</button>` : ''}
                </div>
              </div>
              <div class="sl-tl-side">
                <strong class="sl-tl-amt ${isSent ? 'is-accent' : 'is-mint'}">${isSent ? '-' : '+'}${fmtYuan(r.amountCents)}</strong>
                <button type="button" class="sl-tl-del" data-gift-del="${esc(r.uid)}" aria-label="移除该条${esc(r.eventType)}记录">移除</button>
              </div>
            </div>`;
          }).join('')}
        </div>
      </section>`;

    el('sl-detail-add-btn').onclick = () => openEditor({
      who: contact.contactName,
      relationGroup: contact.relationGroup || '',
      returnView: 'detail',
    });
    el('sl-detail-export-btn').onclick = () => openGiftExportSheet(rows, { type: 'contact', value: contact.contactName });

    const byUid = new Map(rows.map(r => [r.uid, r]));
    body.querySelectorAll('[data-open-bill]').forEach(btn => {
      btn.onclick = e => {
        e.stopPropagation();
        const rid = Number(btn.dataset.openBill || 0);
        if (rid > 0 && typeof window.openRecord === 'function') window.openRecord(rid, { trigger: btn });
      };
    });
    body.querySelectorAll('[data-gift-edit]').forEach(tile => {
      const openEdit = () => {
        const rec = byUid.get(tile.dataset.giftEdit);
        if (rec) openEditor({ record: rec, returnView: 'detail' });
      };
      tile.onclick = openEdit;
      tile.onkeydown = e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openEdit();
        }
      };
    });
    body.querySelectorAll('[data-gift-del]').forEach(btn => {
      btn.onclick = e => {
        e.stopPropagation();
        const row = byUid.get(btn.dataset.giftDel);
        if (!row) return;
        confirmDelete('删除礼金记录', `确定删除「${row.contactName}」的 ${row.eventType} 记录（${fmtYuan(row.amountCents)}）？`, () => {
          const res = callNative('deleteSocialGift', row.uid);
          if (!res?.ok) { toast(res?.error || '删除失败'); return; }
          const nextOverview = callNative('socialLedgerOverview');
          const stillHasRows = (nextOverview?.gifts?.records || []).some(item => item.contactName === ui.detailContact);
          if (!stillHasRows) {
            ui.detailContact = '';
            ui.view = 'list';
          }
          render();
          afterMutation();
          toast('已删除该条礼金记录');
        });
      };
    });
  }

  function renderSmartReciprocationHtml(whoName, contacts) {
    const clean = String(whoName || '').trim();
    if (!clean) return '';
    const match = (contacts || []).find(c => c.contactName === clean);
    if (!match || !match.eventCount) return '';

    const net = Number(match.netBalanceCents || 0);
    if (net < 0) {
      const owed = Math.abs(net);
      const topUp = owed + 20000;
      return `<div class="sl-smart-hint">
        <span class="sl-smart-text">与「${esc(clean)}」往来 ${match.eventCount} 次 · 待还人情 <b>${fmtCompactYuan(owed)}</b></span>
        <div class="sl-smart-acts">
          <button type="button" class="sl-smart-chip" data-smart-amt="${owed}" data-smart-dir="SENT">平还 ${fmtCompactYuan(owed)}</button>
          <button type="button" class="sl-smart-chip" data-smart-amt="${topUp}" data-smart-dir="SENT">添彩 ${fmtCompactYuan(topUp)}</button>
        </div>
      </div>`;
    }
    if (net > 0) {
      return `<div class="sl-smart-hint">
        <span class="sl-smart-text">与「${esc(clean)}」往来 ${match.eventCount} 次 · 我净送出 <b>${fmtCompactYuan(net)}</b></span>
        <div class="sl-smart-acts">
          <button type="button" class="sl-smart-chip" data-smart-amt="${net}" data-smart-dir="RECEIVED">按对等回礼 ${fmtCompactYuan(net)}</button>
        </div>
      </div>`;
    }
    const lastAmt = Number(match.lastAmountCents || 0);
    return `<div class="sl-smart-hint">
      <span class="sl-smart-text">与「${esc(clean)}」往来 ${match.eventCount} 次 · 目前两清（上次 ${esc(match.lastEventType || '礼金')} ${fmtCompactYuan(lastAmt)}）</span>
      ${lastAmt > 0 ? `<div class="sl-smart-acts">
        <button type="button" class="sl-smart-chip" data-smart-amt="${lastAmt}" data-smart-dir="SAME">同额 ${fmtCompactYuan(lastAmt)}</button>
      </div>` : ''}
    </div>`;
  }

  function renderGiftEditor(body, gifts) {
    if (!ui.giftDraft) ui.giftDraft = makeGiftDraft({ prefillRecord: ui.prefillRecord });
    const d = ui.giftDraft;
    const isEdit = Boolean(d.uid);
    const contacts = gifts.contacts || [];
    const records = gifts.records || [];

    const recentNames = [];
    for (const c of contacts) {
      if (c.contactName && !recentNames.includes(c.contactName)) recentNames.push(c.contactName);
      if (recentNames.length >= 6) break;
    }

    const recentCeremonies = [];
    for (const r of records) {
      const t = String(r.ceremonyTag || '').trim();
      if (t && !recentCeremonies.includes(t)) recentCeremonies.push(t);
      if (recentCeremonies.length >= 3) break;
    }
    for (const p of CEREMONY_PRESETS) {
      if (!recentCeremonies.includes(p) && recentCeremonies.length < 3) recentCeremonies.push(p);
    }

    const activeMeta = giftEventMeta(d.eventType);
    const activeAmtCents = parseYuanToCents(d.amount);

    body.innerHTML = `
      <form id="sl-gift-form" class="sl-editor-form" novalidate>
        ${ui.batchMode && !isEdit ? `<div class="sl-batch-bar">
          <span class="sl-batch-copy">礼单连录 · 已存 <b>${ui.batchCount}</b> 笔 · 合计 <b>${fmtCompactYuan(ui.batchSumCents)}</b></span>
          <button type="button" class="sl-text-link is-compact" id="sl-batch-finish">结束连录</button>
        </div>` : ''}

        <div class="sl-stage">
          <div class="sl-stage-figure">
            <span class="sl-stage-label">${isEdit ? '修改礼金金额' : '礼金金额'}</span>
            <div class="sl-stage-amount">
              <span>¥</span>
              <input type="text" inputmode="decimal" id="sl-gift-amt" value="${esc(d.amount)}" placeholder="0.00" autocomplete="off" required aria-label="礼金金额（元）">
            </div>
          </div>
          <div class="sl-stage-badge" id="sl-stage-badge">
            ${stickerImg(activeMeta.art, 'sl-stage-art')}
            <span>${esc(d.eventType)}</span>
          </div>
          <div class="sl-amt-chips" aria-label="常用吉祥礼金">
            ${GIFT_QUICK_AMOUNTS.map(v => `
              <button type="button" class="sl-amt-chip" data-gift-quick-amt="${v}" aria-pressed="${activeAmtCents === v * 100}">¥${v}</button>`).join('')}
          </div>
          ${d.sourceRecordUid ? `<div class="sl-stage-linked-banner">
            <span class="sl-linked-badge">关联账单</span>
            <span class="sl-linked-copy">${esc(d.sourceTitle)}${d.sourceAmountText ? ` · ${esc(d.sourceAmountText)}` : ''}</span>
            <button type="button" class="sl-banner-act" id="sl-gift-pick-bill-alt">更换</button>
            <button type="button" class="sl-banner-act" id="sl-gift-unlink-bill">解绑</button>
          </div>` : ''}
          <div class="sl-smart-host" id="sl-gift-smart-host">
            ${renderSmartReciprocationHtml(d.who, contacts)}
          </div>
        </div>

        <section class="sl-deck-sheet sl-form-sheet" aria-label="礼金信息填写">
          <div class="sl-picker-shelf" role="radiogroup" aria-label="选择喜事或礼金事由">
            ${GIFT_EVENT_META.map(item => `
              <button type="button" class="sl-event-option" role="radio" data-gift-event="${esc(item.name)}" aria-checked="${d.eventType === item.name}">
                <span class="sl-event-art">${stickerImg(item.art)}</span>
                <span class="sl-event-name">${esc(item.name)}</span>
              </button>`).join('')}
          </div>

          <div class="sl-line-field">
            <span class="sl-field-key">往来类型</span>
            <div class="sl-seg-inline" role="radiogroup" aria-label="选择送出还是收到">
              <button type="button" role="radio" data-gift-dir="SENT" aria-checked="${d.direction === 'SENT'}">送出随礼</button>
              <button type="button" role="radio" data-gift-dir="RECEIVED" aria-checked="${d.direction === 'RECEIVED'}">收到回礼</button>
            </div>
          </div>

          <div class="sl-line-field is-who-block">
            <div class="sl-line-inner">
              <label class="sl-field-key" for="sl-gift-who">亲友姓名</label>
              <input type="text" id="sl-gift-who" maxlength="36" value="${esc(d.who)}" placeholder="如：表哥、张敏" autocomplete="off" required>
            </div>
            ${recentNames.length ? `<div class="sl-mini-tags" aria-label="历史往来亲友">
              ${recentNames.map(n => `
                <button type="button" class="sl-mini-tag" data-gift-pick-who="${esc(n)}" aria-pressed="${d.who.trim() === n}">${esc(n)}</button>`).join('')}
            </div>` : ''}
          </div>

          <div class="sl-line-field is-who-block">
            <div class="sl-line-inner">
              <span class="sl-field-key">关系分组</span>
              <span class="sl-field-hint" id="sl-gift-rel-label">${esc(d.relationGroup || '未分组')}</span>
            </div>
            <div class="sl-mini-tags" role="group" aria-label="设置亲友关系分组">
              ${['', ...GIFT_RELATION_GROUPS].map(rel => `
                <button type="button" class="sl-mini-tag" data-gift-rel="${esc(rel)}" aria-pressed="${d.relationGroup === rel}">${rel || '不设'}</button>`).join('')}
            </div>
          </div>

          <div class="sl-line-field is-who-block">
            <div class="sl-line-inner">
              <label class="sl-field-key" for="sl-gift-ceremony">专场标签</label>
              <input type="text" id="sl-gift-ceremony" maxlength="24" value="${esc(d.ceremonyTag)}" placeholder="选填，如 宝宝满月宴" autocomplete="off">
            </div>
            ${recentCeremonies.length ? `<div class="sl-mini-tags" aria-label="常用专场">
              ${recentCeremonies.map(tag => `
                <button type="button" class="sl-mini-tag" data-gift-pick-ceremony="${esc(tag)}" aria-pressed="${d.ceremonyTag.trim() === tag}">${esc(tag)}</button>`).join('')}
            </div>` : ''}
          </div>

          <label class="sl-line-field sl-date-row">
            <span class="sl-field-key">礼金日期</span>
            <input type="date" id="sl-gift-date" value="${esc(d.occurredDate)}" required>
          </label>

          <button type="button" class="sl-line-field sl-line-btn" id="sl-gift-bill-row">
            <span class="sl-field-key">关联账单</span>
            <span class="sl-line-val">${d.sourceRecordUid ? '已关联原账单 · 更换 ›' : '从历史账单选入 ›'}</span>
          </button>

          ${(!isEdit && !d.sourceRecordUid) ? `<div class="sl-line-field">
            <span class="sl-field-key">同步记入账本<small class="sl-field-sub">写入「${d.direction === 'RECEIVED' ? '礼物收入' : '人情支出'}」账单</small></span>
            <button type="button" class="sl-switch" role="switch" id="sl-gift-sync-ledger" aria-checked="${Boolean(d.recordToLedger)}" aria-label="保存礼金时同步生成记账账单"></button>
          </div>` : ''}

          <label class="sl-line-field">
            <span class="sl-field-key">备注</span>
            <input type="text" id="sl-gift-note" maxlength="160" value="${esc(d.note)}" placeholder="选填，如微信转出、婚礼祝福" autocomplete="off">
          </label>
        </section>

        <p id="sl-form-error" class="sl-form-error" role="alert" hidden></p>

        <div class="sl-submit-wrap">
          ${isEdit
            ? `<button type="button" class="sl-pill-soft is-danger" id="sl-gift-edit-del">删除</button>
               <button type="submit" class="sl-pill-cta is-wide">保存修改</button>`
            : `<button type="button" class="sl-pill-soft" id="sl-gift-save-next">保存并记下一位</button>
               <button type="submit" class="sl-pill-cta is-wide">保存礼金</button>`}
        </div>
      </form>`;

    window.ThemeTwoFieldPicker?.scan?.(body);

    const amtEl = el('sl-gift-amt');
    const whoEl = el('sl-gift-who');
    const ceremonyEl = el('sl-gift-ceremony');
    const dateEl = el('sl-gift-date');
    const noteEl = el('sl-gift-note');
    const smartHost = el('sl-gift-smart-host');

    const syncDraft = () => {
      d.amount = amtEl.value;
      d.who = whoEl.value;
      d.ceremonyTag = ceremonyEl.value;
      d.occurredDate = dateEl.value;
      d.note = noteEl.value;
    };
    const refreshQuickAmt = () => {
      const c = parseYuanToCents(amtEl.value);
      body.querySelectorAll('[data-gift-quick-amt]').forEach(b => {
        b.setAttribute('aria-pressed', String(c === Number(b.dataset.giftQuickAmt) * 100));
      });
    };
    const refreshRelUI = () => {
      const lbl = el('sl-gift-rel-label');
      if (lbl) lbl.textContent = d.relationGroup || '未分组';
      body.querySelectorAll('[data-gift-rel]').forEach(b => {
        b.setAttribute('aria-pressed', String(b.dataset.giftRel === d.relationGroup));
      });
    };
    const bindSmartHost = () => {
      smartHost.querySelectorAll('[data-smart-amt]').forEach(btn => {
        btn.onclick = () => {
          const cents = Number(btn.dataset.smartAmt || 0);
          const dir = btn.dataset.smartDir;
          if (cents > 0) amtEl.value = (cents / 100).toFixed(2);
          if (dir === 'SENT' || dir === 'RECEIVED') {
            d.direction = dir;
            body.querySelectorAll('[data-gift-dir]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.giftDir === dir)));
            const subHint = body.querySelector('#sl-gift-sync-ledger')?.closest('.sl-line-field')?.querySelector('.sl-field-sub');
            if (subHint) subHint.textContent = `写入「${dir === 'RECEIVED' ? '礼物收入' : '人情支出'}」账单`;
          }
          syncDraft();
          refreshQuickAmt();
        };
      });
    };
    const refreshWhoContext = () => {
      const cur = whoEl.value.trim();
      body.querySelectorAll('[data-gift-pick-who]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.giftPickWho === cur));
      });
      if (!d.relationTouched && !isEdit) {
        const match = contacts.find(c => c.contactName === cur);
        if (match && match.relationGroup !== undefined) {
          d.relationGroup = match.relationGroup || '';
          refreshRelUI();
        }
      }
      smartHost.innerHTML = renderSmartReciprocationHtml(cur, contacts);
      bindSmartHost();
    };
    const refreshCeremonyChips = () => {
      const cur = ceremonyEl.value.trim();
      body.querySelectorAll('[data-gift-pick-ceremony]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.giftPickCeremony === cur));
      });
    };

    bindSmartHost();

    body.querySelectorAll('[data-gift-quick-amt]').forEach(btn => {
      btn.onclick = () => {
        amtEl.value = Number(btn.dataset.giftQuickAmt).toFixed(2);
        syncDraft();
        refreshQuickAmt();
      };
    });
    body.querySelectorAll('[data-gift-event]').forEach(btn => {
      btn.onclick = () => {
        d.eventType = btn.dataset.giftEvent;
        body.querySelectorAll('[data-gift-event]').forEach(b => b.setAttribute('aria-checked', String(b === btn)));
        const meta = giftEventMeta(d.eventType);
        const badge = el('sl-stage-badge');
        if (badge) badge.innerHTML = `${stickerImg(meta.art, 'sl-stage-art')}<span>${esc(d.eventType)}</span>`;
      };
    });
    body.querySelectorAll('[data-gift-dir]').forEach(btn => {
      btn.onclick = () => {
        d.direction = btn.dataset.giftDir;
        body.querySelectorAll('[data-gift-dir]').forEach(b => b.setAttribute('aria-checked', String(b === btn)));
        const subHint = body.querySelector('#sl-gift-sync-ledger')?.closest('.sl-line-field')?.querySelector('.sl-field-sub');
        if (subHint) subHint.textContent = `写入「${d.direction === 'RECEIVED' ? '礼物收入' : '人情支出'}」账单`;
      };
    });
    body.querySelectorAll('[data-gift-pick-who]').forEach(btn => {
      btn.onclick = () => {
        whoEl.value = btn.dataset.giftPickWho;
        syncDraft();
        refreshWhoContext();
      };
    });
    body.querySelectorAll('[data-gift-rel]').forEach(btn => {
      btn.onclick = () => {
        d.relationGroup = btn.dataset.giftRel || '';
        d.relationTouched = true;
        refreshRelUI();
      };
    });
    body.querySelectorAll('[data-gift-pick-ceremony]').forEach(btn => {
      btn.onclick = () => {
        const val = btn.dataset.giftPickCeremony || '';
        ceremonyEl.value = ceremonyEl.value.trim() === val ? '' : val;
        syncDraft();
        refreshCeremonyChips();
      };
    });

    const openBillPicker = () => {
      syncDraft();
      ui.billPickerTarget = 'gift';
      ui.billPickerDir = d.direction === 'RECEIVED' ? 'INCOME' : 'ALL';
      ui.billPickerQuery = '';
      ui.view = 'bills';
      render();
    };
    el('sl-gift-bill-row').onclick = openBillPicker;
    el('sl-gift-pick-bill-alt')?.addEventListener('click', openBillPicker);
    el('sl-gift-unlink-bill')?.addEventListener('click', () => {
      syncDraft();
      d.sourceRecordUid = '';
      d.sourceTitle = '';
      d.sourceAmountText = '';
      render();
    });
    el('sl-gift-sync-ledger')?.addEventListener('click', e => {
      d.recordToLedger = !d.recordToLedger;
      e.currentTarget.setAttribute('aria-checked', String(d.recordToLedger));
    });
    el('sl-batch-finish')?.addEventListener('click', () => {
      ui.batchMode = false;
      ui.batchCount = 0;
      ui.batchSumCents = 0;
      ui.giftDraft = null;
      ui.view = 'list';
      render();
    });
    el('sl-gift-edit-del')?.addEventListener('click', () => {
      confirmDelete('删除礼金记录', `确定删除「${d.who || '该亲友'}」的这条 ${d.eventType} 记录？`, () => {
        const res = callNative('deleteSocialGift', d.uid);
        if (!res?.ok) { toast(res?.error || '删除失败'); return; }
        ui.giftDraft = null;
        const nextOv = callNative('socialLedgerOverview');
        const stillHas = (nextOv?.gifts?.records || []).some(r => r.contactName === ui.detailContact);
        if (!stillHas) {
          ui.detailContact = '';
          ui.view = 'list';
        } else {
          ui.view = ui.editorReturnView === 'detail' ? 'detail' : 'list';
        }
        render();
        afterMutation();
        toast('已删除礼金记录');
      });
    });

    [amtEl, whoEl, ceremonyEl, dateEl, noteEl].forEach(ctrl => {
      ctrl.addEventListener('input', () => {
        syncDraft();
        if (ctrl === amtEl) refreshQuickAmt();
        if (ctrl === whoEl) refreshWhoContext();
        if (ctrl === ceremonyEl) refreshCeremonyChips();
      });
      ctrl.addEventListener('change', syncDraft);
    });

    const submitGift = keepAdding => {
      syncDraft();
      const errEl = el('sl-form-error');
      const contactName = d.who.trim();
      const amountCents = parseYuanToCents(d.amount);
      if (!amountCents) {
        errEl.textContent = '请输入大于 0 的有效礼金金额';
        errEl.hidden = false;
        amtEl.focus();
        return;
      }
      if (!contactName) {
        errEl.textContent = '请填写亲友姓名';
        errEl.hidden = false;
        whoEl.focus();
        return;
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.occurredDate)) {
        errEl.textContent = '请选择有效的礼金日期';
        errEl.hidden = false;
        dateEl.focus();
        return;
      }
      errEl.hidden = true;

      const res = callNative('saveSocialGift', JSON.stringify({
        uid: d.uid || '',
        contactName,
        direction: d.direction,
        eventType: d.eventType,
        amountCents,
        occurredDate: d.occurredDate,
        relationGroup: d.relationGroup || '',
        ceremonyTag: d.ceremonyTag.trim(),
        note: d.note.trim(),
        sourceRecordUid: d.sourceRecordUid || '',
        clearSourceRecord: !d.sourceRecordUid && Boolean(d.hadInitialSource),
        recordToLedger: Boolean(!isEdit && !d.sourceRecordUid && d.recordToLedger),
      }));
      if (!res?.ok) {
        errEl.textContent = res?.error || '保存失败，请重试';
        errEl.hidden = false;
        return;
      }

      if (keepAdding && !isEdit) {
        ui.batchMode = true;
        ui.batchCount += 1;
        ui.batchSumCents += amountCents;
        ui.giftDraft = makeGiftDraft({
          dir: d.direction,
          event: d.eventType,
          occurredDate: d.occurredDate,
          relationGroup: d.relationGroup,
          ceremonyTag: d.ceremonyTag.trim(),
          recordToLedger: d.recordToLedger,
        });
        render();
        afterMutation();
        el('sl-gift-who')?.focus();
        toast(`已录第 ${ui.batchCount} 笔（${contactName}）`);
        return;
      }

      const nextView = ui.editorReturnView === 'detail' ? 'detail' : 'list';
      ui.detailContact = nextView === 'detail' ? contactName : '';
      ui.view = nextView;
      if (nextView === 'list') {
        ui.giftFilter = 'all';
        ui.search = '';
        ui.giftSearchOpen = false;
      }
      ui.prefillRecord = null;
      ui.giftDraft = null;
      ui.batchMode = false;
      ui.batchCount = 0;
      ui.batchSumCents = 0;
      ui.directExternalCreate = false;
      render();
      const screen = el('social-ledger');
      if (screen) screen.scrollTop = 0;
      afterMutation();
      if (typeof remember === 'function') remember();
      toast(isEdit
        ? '已更新礼金记录'
        : res.ledgerRecordId
          ? `已记入 ${contactName} 并同步生成账单`
          : `已归入 ${contactName} 的人情往来档案`);
    };

    el('sl-gift-save-next')?.addEventListener('click', () => submitGift(true));
    el('sl-gift-form').onsubmit = e => {
      e.preventDefault();
      submitGift(false);
    };
  }

  function render() {
    const body = el('social-ledger-body');
    if (!body) return false;
    bindChrome();
    syncHeader();
    if (ui.view === 'bills') {
      renderBillPicker(body);
      return true;
    }
    const data = callNative('socialLedgerOverview');
    if (!data?.ok) {
      renderError(body, data?.error || '读取借还与人情记录失败，请检查后重试');
      return false;
    }
    if (ui.mode === 'gift') {
      if (ui.view === 'create') renderGiftEditor(body, data.gifts || {});
      else if (ui.view === 'detail') renderGiftDetail(body, data.gifts || {});
      else renderGiftList(body, data.gifts || {});
    } else {
      if (ui.view === 'create') renderIouEditor(body, data.iou || {});
      else if (ui.view === 'iou-detail') renderIouDetail(body, data.iou || {});
      else renderIouList(body, data.iou || {});
    }
    return true;
  }

  function refresh() {
    if (typeof page === 'string' && page === 'social-ledger' && ['list', 'detail', 'iou-detail'].includes(ui.view)) {
      render();
    }
  }

  return { open, openGiftDetail, openIouDetail, openEditor, focusIou, render, refresh, back, state, restore };
})();
