'use strict';

function themeTwoSharedAaPage() {
  const backIcon = '<svg class="aa-svg-back" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>';
  return `
  <section id="shared-aa" class="screen app shared-aa-page" aria-labelledby="shared-aa-title">
    <header class="aa-header">
      <button type="button" id="shared-aa-back" class="aa-back-btn" aria-label="返回">${backIcon}</button>
      <h1 id="shared-aa-title" tabindex="-1">多人AA</h1>
      <div class="aa-header-end">
        <button type="button" id="shared-aa-act" class="aa-head-pill" hidden></button>
      </div>
    </header>
    <div id="shared-aa-body" class="aa-body"></div>
  </section>`;
}

window.ThemeTwoSharedAA = (() => {
  const DEFAULT_BOOK_NAME = '日常账本';
  const BOOK_ICON_META = [
    { id: 'travel', label: '旅行', art: 'travel-route' },
    { id: 'home', label: '合租', art: 'housing' },
    { id: 'gift', label: '聚餐', art: 'hotpot' },
    { id: 'daily', label: '日常', art: 'split' },
    { id: 'work', label: '办公', art: 'office' },
    { id: 'wedding', label: '喜宴', art: 'party' },
    { id: 'baby', label: '家庭', art: 'family' },
    { id: 'car', label: '自驾', art: 'car' },
    { id: 'pet', label: '宠物', art: 'pet' },
    { id: 'study', label: '学习', art: 'education' },
  ];
  const BOOK_ART_MAP = new Map(BOOK_ICON_META.map(item => [item.id, item.art]));
  const EMPTY_SCENES = [
    { key: 'travel', icon: 'travel', art: 'travel-route', label: '结伴旅行', presetName: '川西结伴行' },
    { key: 'home', icon: 'home', art: 'housing', label: '合租生活', presetName: '合租公共账' },
    { key: 'gift', icon: 'gift', art: 'hotpot', label: '聚餐团建', presetName: '周末聚餐AA' },
    { key: 'baby', icon: 'baby', art: 'family', label: '家庭公账', presetName: '家庭共记本' },
  ];
  const CREATE_PRESETS = [
    { label: '结伴旅行', name: '结伴旅行AA', icon: 'travel' },
    { label: '合租生活', name: '合租水电生活', icon: 'home' },
    { label: '聚餐团建', name: '团队聚餐活动', icon: 'gift' },
    { label: '家庭公账', name: '家庭共记账本', icon: 'baby' },
  ];
  const MEMBER_TONES = ['peach', 'mint', 'sky', 'butter', 'lavender'];
  const ALLOWED_TABS = new Set(['bills', 'members', 'manage']);
  const ALLOWED_VIEWS = new Set(['hub', 'join', 'create', 'import', 'poster']);

  const ui = {
    view: 'hub',          // hub | join | create | import | poster
    tab: 'bills',         // bills | members | manage
    selectedBookUid: '',
    monthScope: '',       // '' | 'yyyy-MM'
    billFilter: '',       // '' | 'me' | '<member>'
    itemLimit: 120,
    expandedSplitUid: '',
    drawerDraft: null,    // { uid, direction, kind, payer, mode, members, shares, amountTexts }
    armedTransferKey: '',
    armedUndoId: 0,
    claimingMember: '',
    virtualDraftName: '',
    aliasEditing: false,
    aliasDraft: '',
    joinCodeDraft: '',
    createMode: 'auto',   // auto | local | cloud
    createNameDraft: '',
    createBudgetDraft: '',
    createIconDraft: 'travel',
    createSelfAliasDraft: '我',
    createVirtualList: [],
    createVirtualInput: '',
    importSelected: [],
    importPayer: '',
    posterConcise: false,
    armedAction: '',      // '' | 'rotate' | 'leave' | 'disableLocal'
    busy: false,
    returnPage: 'home',
    returnRecord: null,
  };

  let lastSettlement = null;

  function el(id) { return document.getElementById(id); }
  function assetsRoot() { return window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/'; }
  function esc(v) {
    if (typeof window.escapeText === 'function') return window.escapeText(v);
    return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function toast(msg) {
    if (typeof window.notify === 'function') window.notify(msg);
  }
  function currentMonthIso() {
    try {
      if (typeof window.localMonth === 'function') return window.localMonth(Date.now());
      if (typeof month === 'string' && /^\d{4}-\d{2}$/.test(month)) return month;
    } catch (_) {}
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }
  function fmtMoney(cents) {
    const abs = Math.abs(Number(cents || 0));
    if (typeof window.money === 'function') return window.money(abs);
    return (abs / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function fmtYuan(cents, showPlus = false) {
    const n = Number(cents || 0);
    const prefix = n < 0 ? '−' : (showPlus && n > 0 ? '+' : '');
    return `${prefix}¥${fmtMoney(n)}`;
  }
  function fmtSubYuan(cents, showPlus = false) {
    return fmtYuan(cents, showPlus).replace(/\.00$/, '');
  }
  function fmtSplitHtml(cents, forceSign = '') {
    const n = Number(cents || 0);
    const full = fmtMoney(Math.abs(n));
    const dot = full.indexOf('.');
    const intPart = dot >= 0 ? full.slice(0, dot) : full;
    const decPart = dot >= 0 ? full.slice(dot) : '';
    const prefix = forceSign || (n < 0 ? '−' : '');
    return `<span class="aa-fig-sym">${prefix}¥</span><span class="aa-fig-int">${esc(intPart)}</span>${decPart ? `<span class="aa-fig-dec">${esc(decPart)}</span>` : ''}`;
  }
  function fmtShortDate(ms) {
    if (!ms) return '';
    const str = typeof window.localTime === 'function' ? window.localTime(ms).slice(0, 10) : '';
    if (str && str.length >= 10) {
      return `${Number(str.slice(5, 7))}月${Number(str.slice(8, 10))}日`;
    }
    const d = new Date(Number(ms));
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getMonth() + 1}月${d.getDate()}日`;
  }
  function fmtTenths(tenths) {
    const n = Number(tenths || 0);
    if (n % 10 === 0) return `${n / 10}份`;
    return `${(n / 10).toFixed(1)}份`;
  }
  function parseCentsText(text) {
    const clean = String(text || '').trim();
    if (!clean) return 0;
    if (!/^\d+(?:\.\d{0,2})?$/.test(clean)) return -1;
    const num = Math.round(Number(clean) * 100);
    return Number.isFinite(num) && num >= 0 ? num : -1;
  }
  function centsToInputText(cents) {
    return (Math.max(0, Number(cents || 0)) / 100).toFixed(2);
  }
  function allocateWeightedCents(amountCents, weightedPairs) {
    const totalW = weightedPairs.reduce((acc, [, w]) => acc + Math.max(0, Number(w || 0)), 0);
    const out = {};
    if (totalW <= 0 || amountCents <= 0) {
      weightedPairs.forEach(([m]) => { out[m] = 0; });
      return out;
    }
    const parts = weightedPairs.map(([member, weight], order) => {
      const w = Math.max(0, Number(weight || 0));
      const num = amountCents * w;
      const base = Math.floor(num / totalW);
      const rem = num % totalW;
      return { member, order, base, rem };
    });
    const extraCount = Math.max(0, amountCents - parts.reduce((acc, p) => acc + p.base, 0));
    const winners = new Set(
      [...parts].sort((a, b) => (b.rem - a.rem) || (a.order - b.order)).slice(0, extraCount).map(p => p.order),
    );
    parts.forEach(p => { out[p.member] = p.base + (winners.has(p.order) ? 1 : 0); });
    return out;
  }
  function memberTone(name, index = 0) {
    if (typeof index === 'number' && index >= 0) return MEMBER_TONES[index % MEMBER_TONES.length];
    let sum = 0;
    for (const ch of String(name || '')) sum += ch.codePointAt(0) || 0;
    return MEMBER_TONES[sum % MEMBER_TONES.length];
  }
  function avatarChar(name) {
    const s = String(name || '').replace(/^@/, '').trim();
    return s ? Array.from(s)[0].toUpperCase() : '友';
  }
  function bookStickerUrl(iconId) {
    const art = BOOK_ART_MAP.get(iconId) || 'split';
    return `${assetsRoot()}category-icons/${art}.png`;
  }
  function billArtHtml(item) {
    if (typeof ThemeTwoCategoryIcons !== 'undefined' && ThemeTwoCategoryIcons?.billArt) {
      return ThemeTwoCategoryIcons.billArt(item, item.category || '其他', item.direction || 'EXPENSE');
    }
    return `<img class="category-image" src="${assetsRoot()}category-icons/split.png" alt="" draggable="false"/>`;
  }
  function glyph(name) {
    const paths = {
      plus: '<path d="M12 5v14M5 12h14"/>',
      check: '<path d="m5.5 12.5 4.2 4.2L18.5 8"/>',
      ticket: '<path d="M4 7.5A2.5 2.5 0 0 1 6.5 5h11A2.5 2.5 0 0 1 20 7.5v2.4a2.1 2.1 0 0 0 0 4.2v2.4a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5v-2.4a2.1 2.1 0 0 0 0-4.2V7.5Z"/><path d="M9 10h6M9 14h4"/>',
      users: '<circle cx="9.2" cy="8.5" r="3"/><path d="M3.5 19a5.7 5.7 0 0 1 11.4 0"/><path d="M16 10.5h5m-2.5-2.5v5"/>',
    };
    if (paths[name]) {
      return `<svg class="aa-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
    }
    return '';
  }
  function callJson(method, ...args) {
    const b = window.LedgerNative;
    if (!b || typeof b[method] !== 'function') {
      return { ok: false, error: '请在 Android 记账服务中查看多人 AA' };
    }
    try {
      return JSON.parse(b[method](...args));
    } catch (_) {
      return { ok: false, error: '数据读取失败，请重试' };
    }
  }
  function readCloud() {
    const b = window.LedgerNative;
    if (!b || typeof b.cloudState !== 'function') return { loggedIn: false };
    try { return JSON.parse(b.cloudState()) || { loggedIn: false }; }
    catch (_) { return { loggedIn: false }; }
  }
  function isAaBook(b) {
    return !!(b?.shared?.isShared || b?.aa?.enabled);
  }
  function normalizeMemberInput(raw) {
    const s = String(raw || '').trim().replace(/^@/, '').trim();
    if (!s || s.length > 20 || /[,"\n\r\\]/.test(s)) return '';
    return s;
  }
  function detectClipboardBookCode() {
    try {
      const code = String(window.LedgerNative?.detectClipboardRedeemCode?.() || '').trim().toUpperCase();
      return /^77BOOK-[A-HJ-NP-Z2-9]{6}$/.test(code) ? code : '';
    } catch (_) {
      return '';
    }
  }
  function copyInviteCode(book) {
    const code = book?.shared?.inviteCode || '';
    if (!code) { toast('请先同步以获取邀请码'); return; }
    const b = window.LedgerNative;
    const pwaUrl = String(b?.companionPwaUrl?.() || '').trim();
    const shareText = pwaUrl
      ? `邀请你加入「${book.name}」共享账本（邀请码：${code}）\n安卓端：在77记账输入邀请码加入\niPhone / 电脑浏览器直达：${pwaUrl}?join=${encodeURIComponent(code)}`
      : code;
    const noticeText = pwaUrl ? '已复制共享邀请文案（含跨端直达链接）' : `已复制邀请码 ${code}`;
    if (b?.copyText) {
      b.copyText('77记账共享邀请码', shareText);
      toast(noticeText);
    } else if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(shareText).then(() => toast(noticeText)).catch(() => toast('请长按邀请码手动复制'));
    } else {
      toast('请长按邀请码手动复制');
    }
  }

  function afterSharedMutation() {
    if (typeof window.refresh === 'function') window.refresh(true);
    window.ThemeTwoHome?.refresh?.();
  }

  function bindChrome() {
    const backBtn = el('shared-aa-back');
    if (backBtn && !backBtn._aaBound) {
      backBtn._aaBound = true;
      backBtn.onclick = () => back();
    }
  }

  function syncHeader(activeBook) {
    const titleEl = el('shared-aa-title');
    const actBtn = el('shared-aa-act');
    if (!titleEl || !actBtn) return;
    if (ui.view === 'join') {
      titleEl.textContent = '加入共享账本';
      actBtn.hidden = true;
      actBtn.onclick = null;
      return;
    }
    if (ui.view === 'create') {
      titleEl.textContent = '发起多人共享';
      actBtn.hidden = true;
      actBtn.onclick = null;
      return;
    }
    if (ui.view === 'import') {
      titleEl.textContent = '从日常账本挑单';
      actBtn.hidden = true;
      actBtn.onclick = null;
      return;
    }
    if (ui.view === 'poster') {
      titleEl.textContent = 'AA 结算单';
      actBtn.hidden = true;
      actBtn.onclick = null;
      return;
    }
    titleEl.textContent = '多人AA';
    if (activeBook) {
      actBtn.hidden = false;
      actBtn.innerHTML = `${glyph('plus')}<span>记一笔</span>`;
      actBtn.setAttribute('aria-label', `在「${activeBook.name}」记一笔`);
      actBtn.onclick = () => startBookManualRecord(activeBook);
    } else {
      actBtn.hidden = true;
      actBtn.onclick = null;
    }
  }

  function startBookManualRecord(book) {
    if (!book?.uid || !window.LedgerNative?.selectBook) return;
    const res = callJson('selectBook', book.uid);
    if (!res?.ok) {
      toast(res?.error || '切换至 AA 账本失败');
      return;
    }
    if (typeof window.refresh === 'function') window.refresh(true);
    if (typeof window.beginManual === 'function') {
      window.beginManual(true);
    }
  }

  function open(opts = {}) {
    if (!el('shared-aa')) return false;
    bindChrome();
    const prevPage = typeof page === 'string' ? page : 'home';
    if (opts && opts.returnRecord && opts.returnRecord.id != null) {
      ui.returnRecord = opts.returnRecord;
      ui.returnPage = opts.returnRecord.page && opts.returnRecord.page !== 'shared-aa'
        ? opts.returnRecord.page
        : 'ledger';
    } else if (prevPage && prevPage !== 'shared-aa') {
      ui.returnRecord = null;
      ui.returnPage = prevPage;
    }
    ui.view = ALLOWED_VIEWS.has(opts.view) ? opts.view : 'hub';
    ui.tab = ALLOWED_TABS.has(opts.tab) ? opts.tab : 'bills';
    if (typeof opts.bookUid === 'string') ui.selectedBookUid = opts.bookUid;
    if (typeof opts.month === 'string') ui.monthScope = /^\d{4}-\d{2}$/.test(opts.month) ? opts.month : '';
    if (typeof opts.joinCode === 'string') ui.joinCodeDraft = opts.joinCode.trim().toUpperCase();
    ui.expandedSplitUid = '';
    ui.drawerDraft = null;
    ui.armedTransferKey = '';
    ui.armedUndoId = 0;
    ui.claimingMember = '';
    ui.aliasEditing = false;
    ui.armedAction = '';
    ui.busy = false;
    if (typeof go === 'function' && prevPage !== 'shared-aa') {
      go('shared-aa', null, false);
    }
    render(true);
    const screen = el('shared-aa');
    if (screen) screen.scrollTop = 0;
    if (typeof remember === 'function') remember();
    return true;
  }

  function openJoin(prefillCode = '') {
    const clean = String(prefillCode || '').trim().toUpperCase();
    if (window.ThemeTwoInviteHub?.open && el('invite-hub')) {
      return window.ThemeTwoInviteHub.open({
        tab: 'book',
        prefillCode: clean,
        returnPage: typeof page === 'string' && page !== 'invite-hub' ? page : 'shared-aa',
      });
    }
    return open({ view: 'join', joinCode: clean });
  }

  function openCreate(preset = null) {
    if (preset && typeof preset === 'object') {
      if (preset.icon) ui.createIconDraft = preset.icon;
      if (preset.name) ui.createNameDraft = preset.name;
    }
    return open({ view: 'create' });
  }

  function openBook(bookUid = '') {
    return open({ view: 'hub', bookUid: String(bookUid || '') });
  }

  function back() {
    if (el('sheet')?.open) { window.closeSheet?.(); return true; }
    if (ui.view !== 'hub') {
      ui.view = 'hub';
      ui.armedAction = '';
      ui.busy = false;
      render(true);
      const screen = el('shared-aa');
      if (screen) screen.scrollTop = 0;
      if (typeof remember === 'function') remember();
      return true;
    }
    if (ui.returnRecord && ui.returnRecord.id != null) {
      const rr = ui.returnRecord;
      ui.returnRecord = null;
      const dest = rr.page && rr.page !== 'shared-aa' ? rr.page : 'ledger';
      if (typeof go === 'function') go(dest, rr.selection ?? null, false);
      const host = el(dest);
      if (host) host.scrollTop = rr.scroll || 0;
      window.openRecord?.(rr.id, { returnList: rr.returnList ?? null });
      return true;
    }
    const dest = ui.returnPage && ui.returnPage !== 'shared-aa' ? ui.returnPage : 'home';
    if (typeof go === 'function') go(dest, null, false);
    return true;
  }

  function state() {
    return {
      view: ui.view,
      tab: ui.tab,
      selectedBookUid: ui.selectedBookUid,
      monthScope: ui.monthScope,
      billFilter: ui.billFilter,
      joinCodeDraft: ui.joinCodeDraft,
      createMode: ui.createMode,
      createNameDraft: ui.createNameDraft,
      createBudgetDraft: ui.createBudgetDraft,
      createIconDraft: ui.createIconDraft,
      createSelfAliasDraft: ui.createSelfAliasDraft,
      createVirtualList: ui.createVirtualList,
      posterConcise: ui.posterConcise,
      returnPage: ui.returnPage,
      returnRecord: ui.returnRecord,
    };
  }

  function restore(saved) {
    if (!el('shared-aa')) return;
    bindChrome();
    ui.view = ALLOWED_VIEWS.has(saved?.view) ? saved.view : 'hub';
    ui.tab = ALLOWED_TABS.has(saved?.tab) ? saved.tab : 'bills';
    ui.selectedBookUid = typeof saved?.selectedBookUid === 'string' ? saved.selectedBookUid : '';
    ui.monthScope = /^\d{4}-\d{2}$/.test(saved?.monthScope || '') ? saved.monthScope : '';
    ui.billFilter = typeof saved?.billFilter === 'string' ? saved.billFilter : '';
    ui.joinCodeDraft = typeof saved?.joinCodeDraft === 'string' ? saved.joinCodeDraft : '';
    ui.createMode = ['auto', 'local', 'cloud'].includes(saved?.createMode) ? saved.createMode : 'auto';
    ui.createNameDraft = typeof saved?.createNameDraft === 'string' ? saved.createNameDraft : '';
    ui.createBudgetDraft = typeof saved?.createBudgetDraft === 'string' ? saved.createBudgetDraft : '';
    ui.createIconDraft = BOOK_ART_MAP.has(saved?.createIconDraft) ? saved.createIconDraft : 'travel';
    ui.createSelfAliasDraft = typeof saved?.createSelfAliasDraft === 'string' && saved.createSelfAliasDraft ? saved.createSelfAliasDraft : '我';
    ui.createVirtualList = Array.isArray(saved?.createVirtualList) ? saved.createVirtualList : [];
    ui.posterConcise = !!saved?.posterConcise;
    ui.returnPage = saved?.returnPage && saved.returnPage !== 'shared-aa' ? saved.returnPage : 'home';
    ui.returnRecord = saved?.returnRecord || null;
    if (typeof go === 'function') go('shared-aa', null, false);
    render();
  }

  function renderError(body, message) {
    syncHeader(null);
    body.innerHTML = `<section class="aa-error-card" role="alert">
      <div class="aa-error-art"><img src="${assetsRoot()}category-icons/split.png" alt="" draggable="false"></div>
      <h2>暂时无法打开多人AA</h2>
      <p>${esc(message || '服务连接失败，请重试')}</p>
      <button type="button" class="aa-slim-cta" id="aa-retry-btn">重新加载</button>
    </section>`;
    el('aa-retry-btn').onclick = () => render(true);
  }

  function renderEmptyHub(body) {
    syncHeader(null);
    const clipCode = detectClipboardBookCode();
    const assets = assetsRoot();
    body.innerHTML = `
      <section class="aa-stage-sheet" aria-label="开启多人 AA 账本">
        <div class="aa-stage-top">
          <div class="aa-ticket-stage" aria-hidden="true">
            <div class="aa-ticket-back"></div>
            <div class="aa-ticket-front">
              <div class="aa-ticket-head">
                <span class="aa-ticket-brand">
                  <img src="${assets}category-icons/split.png" alt="" draggable="false">
                  <b>川西结伴 · 3人共记</b>
                </span>
                <span class="aa-ticket-chip">实时算清</span>
              </div>
              <div class="aa-ticket-flow">
                <span class="aa-demo-user is-peach">小铭</span>
                <span class="aa-demo-bridge"><i>需付 ¥128.00</i></span>
                <span class="aa-demo-user is-mint">阿奇</span>
              </div>
              <div class="aa-ticket-foot">
                <span>均摊·按份·按额分摊</span>
                <span>一键平账结清</span>
              </div>
            </div>
          </div>
          <div class="aa-stage-copy">
            <h2>多人共记，自动算清谁该转给谁</h2>
            <p>支持云端邀好友共记，也可免登录本机添同伴算账；支持均摊、按份、按额及一键标记已结清。</p>
          </div>
          ${clipCode ? `<button type="button" class="aa-clip-pill" id="aa-empty-clip">剪贴板邀请码 <b>${esc(clipCode)}</b> · 加入 ›</button>` : ''}
        </div>
        <div class="aa-split-dock" role="group" aria-label="加入或发起 AA 账本">
          <button type="button" class="aa-dock-btn" id="aa-go-join">
            <span class="aa-dock-orb is-mint">${glyph('ticket')}</span>
            <span class="aa-dock-text"><strong>输入邀请码</strong><small>好友免费加入</small></span>
          </button>
          <button type="button" class="aa-dock-btn" id="aa-go-create">
            <span class="aa-dock-orb is-peach">${glyph('users')}</span>
            <span class="aa-dock-text"><strong>发起多人AA</strong><small>本机算账或云共记</small></span>
          </button>
        </div>
      </section>

      <section class="aa-scene-shelf" aria-label="场景快捷建账">
        <div class="aa-shelf-head">
          <h2>点选场景快速发起</h2>
          <span>日常场景一键开账</span>
        </div>
        <div class="aa-shelf-grid">
          ${EMPTY_SCENES.map(s => `<button type="button" class="aa-shelf-item" data-empty-scene="${esc(s.key)}">
            <span class="aa-shelf-orb"><img src="${assets}category-icons/${s.art}.png" alt="" draggable="false"></span>
            <span>${esc(s.label)}</span>
          </button>`).join('')}
        </div>
      </section>`;

    el('aa-go-join').onclick = () => openJoin('');
    el('aa-go-create').onclick = () => { ui.view = 'create'; render(true); };
    el('aa-empty-clip')?.addEventListener('click', () => {
      openJoin(clipCode);
    });
    body.querySelectorAll('[data-empty-scene]').forEach(btn => {
      btn.onclick = () => {
        const scene = EMPTY_SCENES.find(s => s.key === btn.dataset.emptyScene);
        if (scene) {
          ui.createIconDraft = scene.icon;
          ui.createNameDraft = scene.presetName;
        }
        ui.view = 'create';
        render(true);
      };
    });
  }

  function resolveSelfName(book, settlement) {
    if (settlement?.selfUsername && Array.isArray(settlement.members) && settlement.members.includes(settlement.selfUsername)) {
      return settlement.selfUsername;
    }
    if (settlement?.selfAlias) return settlement.selfAlias;
    if (book?.aa?.selfAlias) return book.aa.selfAlias;
    return '';
  }

  function renderHeroSection(book, settlement, curMonth) {
    const balances = Array.isArray(settlement.balances) ? settlement.balances : [];
    const transfers = Array.isArray(settlement.transfers) ? settlement.transfers : [];
    const members = Array.isArray(settlement.members) ? settlement.members : [];
    const selfName = resolveSelfName(book, settlement);
    const selfRow = selfName ? balances.find(b => b.member === selfName) : null;
    const shared = book.shared || {};
    const isCloud = !!settlement.isCloud || !!shared.isShared;
    const memberCount = members.length || Number(shared.memberCount || 1);
    const perCapita = members.length ? Math.round(Number(settlement.totalExpenseCents || 0) / members.length) : 0;

    let col1Label = '人均应摊';
    let col1Html = fmtSplitHtml(perCapita);
    let col1Sub = members.length ? `${members.length} 人分摊` : '等待入账';
    let col1Tone = '';
    if (selfRow) {
      const net = Number(selfRow.netCents || 0);
      col1Label = '我的净结算';
      if (net > 0) {
        col1Html = fmtSplitHtml(net, '+');
        col1Sub = `待收 · 垫付 ${fmtSubYuan(selfRow.paidCents)}`;
        col1Tone = 'is-mint';
      } else if (net < 0) {
        col1Html = fmtSplitHtml(-net, '−');
        col1Sub = `待付 · 垫付 ${fmtSubYuan(selfRow.paidCents)}`;
        col1Tone = 'is-accent';
      } else {
        col1Html = fmtSplitHtml(0);
        col1Sub = selfRow.paidCents > 0 ? `已平账 · 垫付 ${fmtSubYuan(selfRow.paidCents)}` : '暂未产生待结';
      }
    }

    const col2Sub = Number(settlement.refundTotalCents || 0) > 0
      ? `已扣退 −${fmtSubYuan(settlement.refundTotalCents)}`
      : `共 ${Number(settlement.billCount || 0)} 笔参与`;

    const hasBudget = !ui.monthScope && book.totalBudgetCents != null && Number(book.totalBudgetCents) > 0;
    const budgetLeft = hasBudget ? Number(book.totalBudgetCents) - Number(settlement.totalExpenseCents || 0) : 0;
    const col3Label = hasBudget ? (budgetLeft < 0 ? '超出总预算' : '剩余预算') : '协作人数';
    const col3Val = hasBudget
      ? fmtSplitHtml(Math.abs(budgetLeft), budgetLeft < 0 ? '−' : '')
      : `<span class="aa-fig-int">${memberCount}</span><span class="aa-fig-dec">${isCloud ? ' / 5 人' : ' 位成员'}</span>`;
    const col3Sub = hasBudget
      ? `总预算 ${fmtSubYuan(book.totalBudgetCents)}`
      : (isCloud ? (shared.inviteCode ? `码 ${shared.inviteCode}` : '云端协作') : '本机直算模式');
    const col3Tone = hasBudget && budgetLeft < 0 ? 'is-accent' : '';

    const avatarCluster = members.slice(0, 5).map((m, idx) =>
      `<span class="aa-mini-avatar is-${memberTone(m, idx)}" title="@${esc(m)}">${esc(avatarChar(m))}</span>`,
    ).join('');

    let transferBodyHtml = '';
    if (memberCount < 2 && Number(settlement.billCount || 0) === 0 && isCloud) {
      transferBodyHtml = `<div class="aa-invite-hint">
        <div class="aa-invite-copy">
          <strong>等待伙伴加入共享账本</strong>
          <small>分享邀请码 ${esc(shared.inviteCode || '同步后查看')}，或在「协作管理」直接添虚拟同伴先行算账</small>
        </div>
        ${shared.inviteCode ? '<button type="button" class="aa-soft-pill" id="aa-hero-copy-code">复制邀请</button>' : ''}
      </div>`;
    } else if (memberCount < 2 && Number(settlement.billCount || 0) === 0) {
      transferBodyHtml = `<div class="aa-invite-hint">
        <div class="aa-invite-copy">
          <strong>还没有同行伙伴</strong>
          <small>在下方「协作管理」输入伙伴名字，记一笔即可按人均、按份或按额自动算清</small>
        </div>
        <button type="button" class="aa-soft-pill" id="aa-hero-add-member">去加同伴</button>
      </div>`;
    } else if (transfers.length > 0) {
      transferBodyHtml = `<div class="aa-transfer-list" aria-label="最少转账结清方案">
        ${transfers.map(t => {
          const fromSelf = selfName && t.fromMember === selfName;
          const toSelf = selfName && t.toMember === selfName;
          const key = `${encodeURIComponent(t.fromMember)}|${encodeURIComponent(t.toMember)}`;
          const isArmed = ui.armedTransferKey === key;
          return `<div class="aa-transfer-row">
            <div class="aa-transfer-route">
              <span class="aa-name-tag${fromSelf ? ' is-me' : ''}">@${esc(t.fromMember)}${fromSelf ? '<em>我</em>' : ''}</span>
              <span class="aa-route-arrow" aria-hidden="true">→</span>
              <span class="aa-name-tag${toSelf ? ' is-me' : ''}">@${esc(t.toMember)}${toSelf ? '<em>我</em>' : ''}</span>
            </div>
            <div class="aa-transfer-end">
              <strong class="aa-transfer-amt">${fmtYuan(t.amountCents)}</strong>
              ${isArmed
                ? `<button type="button" class="aa-mini-pill is-coral" data-aa-settle-confirm="${esc(key)}" data-aa-from="${esc(t.fromMember)}" data-aa-to="${esc(t.toMember)}" data-aa-cents="${Number(t.amountCents)}"${ui.busy ? ' disabled' : ''}>确认</button>
                   <button type="button" class="aa-mini-pill" data-aa-settle-cancel>取消</button>`
                : `<button type="button" class="aa-mini-pill is-mint" data-aa-settle-arm="${esc(key)}"${ui.busy ? ' disabled' : ''}>记为已结</button>`}
            </div>
          </div>`;
        }).join('')}
      </div>`;
    } else {
      transferBodyHtml = `<div class="aa-balanced-row">
        <span class="aa-balanced-dot" aria-hidden="true"></span>
        <span>${Number(settlement.settledTotalCents || 0) > 0 ? `已全员结清（含已结 ${fmtSubYuan(settlement.settledTotalCents)}）` : '全员收支已平衡，当前无需互相转账'}</span>
      </div>`;
    }

    const settledTagHtml = Number(settlement.settledTotalCents || 0) > 0 && transfers.length > 0
      ? `<span class="aa-status-tag is-mint">已结 ${fmtSubYuan(settlement.settledTotalCents)}</span>`
      : '';
    const aaLocked = !!(isCloud && (settlement.aaLocked || shared.aaLocked));
    const lockTagHtml = aaLocked
      ? '<span class="aa-status-tag is-butter">已锁单 · 结算中</span>'
      : '';
    const pendingList = isCloud && Array.isArray(settlement.aaPendingSettlements)
      ? settlement.aaPendingSettlements
      : [];
    const pendingHtml = pendingList.length
      ? `<div class="aa-pending-list" aria-label="网页端待确认收款">
          ${pendingList.map(p => {
            const roundCents = Number(p.roundingCents || 0);
            const roundTip = roundCents !== 0
              ? `（${roundCents < 0 ? '抹零' : '凑整'} ${fmtSubYuan(Math.abs(roundCents))}）`
              : (p.settleMode === 'partial' ? '（部分还款）' : '');
            return `<div class="aa-pending-row">
              <div class="aa-pending-copy">
                <strong>${esc(p.fromMember)} 已在网页标为转出 ${fmtYuan(p.actualCents)}${esc(roundTip)}</strong>
                <small>收款人：${esc(p.toMember)}${p.note ? ` · ${esc(p.note)}` : ''}</small>
              </div>
              <button type="button" class="aa-mini-pill is-mint" data-aa-confirm-pending="${esc(p.id)}"${ui.busy ? ' disabled' : ''}>确认收款</button>
            </div>`;
          }).join('')}
        </div>`
      : '';

    return `<section class="aa-hero-sheet" aria-label="AA 结算总览">
      <div class="aa-hero-summary">
        <div class="aa-hero-top">
          <div class="aa-scope-pills" role="group" aria-label="统计周期">
            <button type="button" data-aa-scope="" aria-pressed="${!ui.monthScope}">全部累计</button>
            <button type="button" data-aa-scope="${esc(curMonth)}" aria-pressed="${ui.monthScope === curMonth}">本月</button>
          </div>
          <div class="aa-hero-right">
            <div class="aa-avatar-cluster" aria-hidden="true">${avatarCluster}</div>
            ${isCloud ? `<button type="button" class="aa-sync-chip" id="aa-hero-sync"${ui.busy ? ' disabled' : ''}>${ui.busy ? '同步中' : '同步'}</button>` : ''}
          </div>
        </div>
        <dl class="aa-metrics-row">
          <div class="aa-metric-col">
            <dt>${col1Label}</dt>
            <dd class="aa-metric-val ${col1Tone}">${col1Html}</dd>
            <small>${esc(col1Sub)}</small>
          </div>
          <div class="aa-metric-col">
            <dt>实付净支出</dt>
            <dd class="aa-metric-val">${fmtSplitHtml(settlement.totalExpenseCents)}</dd>
            <small>${esc(col2Sub)}</small>
          </div>
          <div class="aa-metric-col">
            <dt>${col3Label}</dt>
            <dd class="aa-metric-val ${col3Tone}">${col3Val}</dd>
            <small>${esc(col3Sub)}</small>
          </div>
        </dl>
      </div>
      <div class="aa-hero-transfers">
        <div class="aa-transfers-head">
          <div class="aa-transfers-title">
            <h2>最优结清方案</h2>
            <span class="aa-status-tag ${transfers.length ? 'is-peach' : 'is-mint'}">${transfers.length ? `${transfers.length} 笔转账` : '已平账'}</span>
            ${settledTagHtml}
            ${lockTagHtml}
          </div>
          <button type="button" class="aa-text-link" id="aa-open-poster">生成结算单 ›</button>
        </div>
        ${pendingHtml}
        ${transferBodyHtml}
      </div>
    </section>`;
  }

  function makeInitialDraft(item, members) {
    const kind = item.entryKind || (item.direction === 'INCOME' ? 'REFUND' : 'EXPENSE');
    const mode = item.splitMode || 'EQUAL';
    const splits = Array.isArray(item.splitMembers) ? item.splitMembers : [];
    const activeSet = splits.length ? new Set(splits) : new Set(members);
    const shares = {};
    const existingShares = item.shareWeights || {};
    const hasShares = Object.keys(existingShares).length > 0;
    members.forEach(m => {
      shares[m] = hasShares ? Number(existingShares[m] || 0) : (activeSet.has(m) ? 10 : 0);
    });

    const existingAmounts = item.exactAmounts || {};
    const hasAmounts = Object.keys(existingAmounts).length > 0;
    const eqAlloc = allocateWeightedCents(Number(item.amountCents || 0), members.filter(m => activeSet.has(m)).map(m => [m, 1]));
    const amountTexts = {};
    members.forEach(m => {
      const cents = hasAmounts ? Number(existingAmounts[m] || 0) : Number(eqAlloc[m] || 0);
      amountTexts[m] = cents > 0 ? centsToInputText(cents) : '0.00';
    });

    return {
      uid: item.uid,
      id: Number(item.id),
      direction: item.direction || 'EXPENSE',
      amountCents: Number(item.amountCents || 0),
      kind,
      payer: item.payer || members[0] || '我',
      mode: ['EQUAL', 'SHARES', 'AMOUNTS'].includes(mode) ? mode : 'EQUAL',
      members: [...splits],
      shares,
      amountTexts,
    };
  }

  function splitBadgeInfo(item) {
    const splits = Array.isArray(item.splitMembers) ? item.splitMembers : [];
    const kind = item.entryKind || (item.direction === 'INCOME' ? 'REFUND' : 'EXPENSE');
    const mode = item.splitMode || 'EQUAL';
    if (kind === 'EXCLUDED') return { label: '不参与AA', cls: 'is-muted' };
    if (kind === 'REFUND') {
      if (mode === 'SHARES') return { label: '退款·按份', cls: 'is-mint' };
      if (mode === 'AMOUNTS') return { label: '退款·按额', cls: 'is-mint' };
      return { label: splits.length ? `${splits.length}人抵扣` : '退款抵扣', cls: 'is-mint' };
    }
    if (mode === 'SHARES') return { label: '按份分摊', cls: 'is-custom' };
    if (mode === 'AMOUNTS') return { label: '按额分摊', cls: 'is-custom' };
    if (splits.length) return { label: `${splits.length}人均摊`, cls: 'is-custom' };
    return { label: '全员均摊', cls: '' };
  }

  function itemMatchesFilter(item, filterKey, selfName) {
    if (!filterKey) return true;
    const target = filterKey === 'me' ? selfName : filterKey;
    if (!target) return true;
    if (item.payer === target || item.settleTo === target) return true;
    if (item.entryKind === 'SETTLEMENT' || item.entryKind === 'EXCLUDED') return false;
    const splits = Array.isArray(item.splitMembers) ? item.splitMembers : [];
    if (!splits.length) return true;
    return splits.includes(target);
  }

  function renderSplitDrawerHtml(item, members, draft) {
    const isIncome = item.direction === 'INCOME';
    const payerTitle = isIncome ? '收款成员' : '垫付成员';
    const currentMode = draft.kind === 'EXCLUDED' ? 'EXCLUDED' : draft.mode;

    let bodyHtml = '';
    if (currentMode === 'EXCLUDED') {
      bodyHtml = `<p class="aa-split-hint">本笔账单保留在账本流水中，已标记为个人自费，不计入多人 AA 分摊与待结转账。</p>`;
    } else if (currentMode === 'SHARES') {
      const activePairs = members.map(m => [m, Number(draft.shares[m] || 0)]).filter(([, w]) => w > 0);
      const previewMap = allocateWeightedCents(draft.amountCents, activePairs);
      const totalTenths = activePairs.reduce((acc, [, w]) => acc + w, 0);
      bodyHtml = `<div class="aa-share-rows">
        ${members.map(m => {
          const w = Number(draft.shares[m] || 0);
          const pre = previewMap[m] || 0;
          return `<div class="aa-share-row">
            <span class="aa-share-name">@${esc(m)}</span>
            <small class="aa-share-preview">${fmtYuan(pre)}</small>
            <div class="aa-stepper" role="group" aria-label="${esc(m)}分摊份数">
              <button type="button" data-aa-step="${esc(m)}" data-aa-delta="-5" aria-label="减少份数"${w <= 0 ? ' disabled' : ''}>−</button>
              <span data-aa-share-val="${esc(m)}">${esc(fmtTenths(w))}</span>
              <button type="button" data-aa-step="${esc(m)}" data-aa-delta="5" aria-label="增加份数"${w >= 200 ? ' disabled' : ''}>＋</button>
            </div>
          </div>`;
        }).join('')}
      </div>
      <div class="aa-drawer-foot">
        <span class="aa-drawer-sum" id="aa-share-sum">合计 ${esc(fmtTenths(totalTenths))} · ${activePairs.length ? fmtYuan(draft.amountCents) : '请至少设 0.5 份'}</span>
        <button type="button" class="aa-mini-pill is-coral" id="aa-save-shares"${totalTenths <= 0 || ui.busy ? ' disabled' : ''}>保存分摊</button>
      </div>`;
    } else if (currentMode === 'AMOUNTS') {
      let sumCents = 0;
      let validAll = true;
      members.forEach(m => {
        const c = parseCentsText(draft.amountTexts[m]);
        if (c < 0) validAll = false;
        else sumCents += c;
      });
      const diff = draft.amountCents - sumCents;
      const diffTxt = !validAll
        ? '金额格式无效'
        : (diff === 0 ? `已对齐 ${fmtYuan(draft.amountCents)}` : (diff > 0 ? `待分配 ${fmtYuan(diff)}` : `已超出 ${fmtYuan(-diff)}`));
      bodyHtml = `<div class="aa-share-rows">
        ${members.map(m => `<div class="aa-share-row">
          <span class="aa-share-name">@${esc(m)}</span>
          <button type="button" class="aa-fill-rest" data-aa-fill-rest="${esc(m)}">余数</button>
          <label class="aa-amt-box">
            <span>¥</span>
            <input type="text" inputmode="decimal" maxlength="11" data-aa-amt-input="${esc(m)}" value="${esc(draft.amountTexts[m] ?? '0.00')}" aria-label="${esc(m)}分摊金额">
          </label>
        </div>`).join('')}
      </div>
      <div class="aa-drawer-foot">
        <span class="aa-drawer-sum${validAll && diff === 0 ? ' is-ok' : ' is-warn'}" id="aa-amt-diff">${esc(diffTxt)}</span>
        <button type="button" class="aa-mini-pill is-coral" id="aa-save-amounts"${!validAll || diff !== 0 || ui.busy ? ' disabled' : ''}>保存分摊</button>
      </div>`;
    } else {
      const isAll = draft.members.length === 0;
      bodyHtml = `<div class="aa-split-chips">
        <button type="button" class="aa-split-chip" data-aa-equal-mode="all" aria-pressed="${isAll}">${isIncome ? '全员按比例抵扣' : '全员均摊'}</button>
        ${members.map(m => {
          const on = !isAll && draft.members.includes(m);
          return `<button type="button" class="aa-split-chip" data-aa-equal-member="${esc(m)}" aria-pressed="${on}">@${esc(m)}</button>`;
        }).join('')}
      </div>`;
    }

    return `<div class="aa-split-drawer" role="group" aria-label="配置本笔分摊与垫付">
      <div class="aa-drawer-line">
        <span class="aa-drawer-label">${payerTitle}</span>
        <div class="aa-drawer-pills">
          ${members.map(m => `<button type="button" class="aa-mini-chip" data-aa-draft-payer="${esc(m)}" aria-pressed="${m === draft.payer}">@${esc(m)}</button>`).join('')}
        </div>
      </div>
      <div class="aa-drawer-line">
        <span class="aa-drawer-label">分摊方式</span>
        <div class="aa-mode-seg" role="group" aria-label="分摊方式">
          <button type="button" data-aa-mode="EQUAL" aria-pressed="${currentMode === 'EQUAL'}">均摊</button>
          <button type="button" data-aa-mode="SHARES" aria-pressed="${currentMode === 'SHARES'}">按份</button>
          <button type="button" data-aa-mode="AMOUNTS" aria-pressed="${currentMode === 'AMOUNTS'}">按额</button>
          <button type="button" data-aa-mode="EXCLUDED" aria-pressed="${currentMode === 'EXCLUDED'}">个人自费</button>
        </div>
      </div>
      ${bodyHtml}
    </div>`;
  }

  function renderBillsTab(book, settlement) {
    const items = Array.isArray(settlement.items) ? settlement.items : [];
    const members = Array.isArray(settlement.members) ? settlement.members : [];
    const selfName = resolveSelfName(book, settlement);
    const filtered = items.filter(it => itemMatchesFilter(it, ui.billFilter, selfName));

    const filterChipsHtml = [
      `<button type="button" data-aa-filter="" aria-pressed="${!ui.billFilter}">全部</button>`,
      selfName ? `<button type="button" data-aa-filter="me" aria-pressed="${ui.billFilter === 'me'}">与我有关</button>` : '',
      ...members.filter(m => m !== selfName).map(m =>
        `<button type="button" data-aa-filter="${esc(m)}" aria-pressed="${ui.billFilter === m}">@${esc(m)}</button>`,
      ),
    ].filter(Boolean).join('');

    const toolbarHtml = `<div class="aa-bill-toolbar">
      <div class="aa-filter-pills" role="group" aria-label="按成员筛选">${filterChipsHtml}</div>
      <button type="button" class="aa-text-link is-compact" id="aa-open-import">挑单转入 ›</button>
    </div>`;

    if (!items.length) {
      return `${toolbarHtml}<div class="aa-tab-empty">
        <img src="${assetsRoot()}category-icons/split.png" alt="" draggable="false">
        <strong>${ui.monthScope ? '本月暂无参与分摊的记录' : '还没有 AA 账单'}</strong>
        <p>点右上角「＋ 记一笔」直接记入，或从「日常账本」把已有的火锅、打车账单一键挑单转入。</p>
        <div class="aa-tab-empty-acts">
          <button type="button" class="aa-slim-cta" id="aa-empty-record-btn">＋ 记一笔</button>
          <button type="button" class="aa-soft-pill" id="aa-empty-import-btn">从日常账本挑单</button>
        </div>
      </div>`;
    }

    const listContent = !filtered.length
      ? `<div class="aa-tab-empty"><p>当前筛选下暂无记录，切换上方成员胶囊查看全部。</p></div>`
      : `<div class="aa-bill-list">${filtered.map(item => {
        const isSettlement = item.entryKind === 'SETTLEMENT';
        if (isSettlement) {
          const isUndoArmed = ui.armedUndoId === Number(item.id);
          return `<div class="aa-bill-item is-settlement">
            <div class="aa-bill-row">
              <button type="button" class="aa-bill-open" data-aa-record="${Number(item.id)}">
                <span class="aa-bill-art is-settle-orb">${glyph('check')}</span>
                <span class="aa-bill-copy">
                  <strong>@${esc(item.payer)} 已结清给 @${esc(item.settleTo)}</strong>
                  <small>${esc([fmtShortDate(item.occurredAt), item.note || 'AA 结清转账'].filter(Boolean).join(' · '))}</small>
                </span>
              </button>
              <div class="aa-bill-side">
                <b class="aa-bill-amt is-mint">${fmtYuan(item.amountCents)}</b>
                ${isUndoArmed
                  ? `<button type="button" class="aa-split-badge is-danger" data-aa-undo-confirm="${Number(item.id)}"${ui.busy ? ' disabled' : ''}>确认撤销</button>`
                  : `<button type="button" class="aa-split-badge is-mint" data-aa-undo-arm="${Number(item.id)}"${ui.busy ? ' disabled' : ''}>平账 · 撤销</button>`}
              </div>
            </div>
          </div>`;
        }

        const expanded = ui.expandedSplitUid === item.uid;
        const badge = splitBadgeInfo(item);
        const title = item.merchant || item.category || (item.direction === 'INCOME' ? '退款入账' : '消费支出');
        const payerVerb = item.direction === 'INCOME' ? '收款' : '垫付';
        const meta = [fmtShortDate(item.occurredAt), `@${item.payer || '成员'} ${payerVerb}`].filter(Boolean).join(' · ');
        const amtCls = item.entryKind === 'REFUND' ? ' is-mint' : (item.entryKind === 'EXCLUDED' ? ' is-excluded' : '');
        const amtText = item.entryKind === 'REFUND' ? `−${fmtYuan(item.amountCents)}` : fmtYuan(item.amountCents);
        const canEditSplit = members.length >= 1;
        let drawerHtml = '';
        if (expanded && canEditSplit) {
          if (!ui.drawerDraft || ui.drawerDraft.uid !== item.uid) {
            ui.drawerDraft = makeInitialDraft(item, members);
          }
          drawerHtml = renderSplitDrawerHtml(item, members, ui.drawerDraft);
        }

        return `<div class="aa-bill-item${item.entryKind === 'EXCLUDED' ? ' is-excluded' : ''}">
          <div class="aa-bill-row">
            <button type="button" class="aa-bill-open" data-aa-record="${Number(item.id)}">
              <span class="aa-bill-art">${billArtHtml(item)}</span>
              <span class="aa-bill-copy">
                <strong>${esc(title)}</strong>
                <small>${esc(meta)}</small>
              </span>
            </button>
            <div class="aa-bill-side">
              <b class="aa-bill-amt${amtCls}">${amtText}</b>
              ${canEditSplit
                ? `<button type="button" class="aa-split-badge${expanded ? ' is-open' : ''}${badge.cls ? ` ${badge.cls}` : ''}" data-aa-split-toggle="${esc(item.uid)}" aria-expanded="${expanded}">${esc(badge.label)} ▾</button>`
                : `<span class="aa-split-static">${esc(badge.label)}</span>`}
            </div>
          </div>
          ${drawerHtml}
        </div>`;
      }).join('')}</div>`;

    const remainingCount = Math.max(0, Number(settlement.totalItemCount || 0) - items.length);
    const loadMoreHtml = settlement.hasMore
      ? `<button type="button" class="aa-sheet-foot-link is-more" id="aa-load-more">
          <span>已展示最近 ${items.length} 笔（还有 ${remainingCount} 笔）</span>
          <b>加载更多 ▾</b>
        </button>`
      : '';

    return `${toolbarHtml}${listContent}${loadMoreHtml}
      <button type="button" class="aa-sheet-foot-link" id="aa-open-book-ledger">
        <span>查看「${esc(book.name)}」完整收支明细</span>
        <b>去账本 ›</b>
      </button>`;
  }

  function renderMembersTab(book, settlement) {
    const balances = Array.isArray(settlement.balances) ? settlement.balances : [];
    const sharedMembers = Array.isArray(book.shared?.members) ? book.shared.members : [];
    const ownerSet = new Set(sharedMembers.filter(m => m.role === 'owner').map(m => m.username));
    const virtualSet = new Set(settlement.virtualMembers || book.aa?.virtualMembers || []);
    const selfName = resolveSelfName(book, settlement);
    const maxVal = Math.max(1, ...balances.map(b => Math.max(Math.abs(Number(b.paidCents || 0)), Math.abs(Number(b.shouldPayCents || 0)))));

    if (!balances.length) {
      return '<div class="aa-tab-empty"><strong>暂无成员核算数据</strong><p>在「协作管理」添加同伴或同步云端成员后即可自动核算。</p></div>';
    }

    return `<div class="aa-member-list">
      ${balances.map((b, idx) => {
        const net = Number(b.netCents || 0);
        const paidPct = Math.min(100, Math.round((Math.max(0, Number(b.paidCents || 0)) * 100) / maxVal));
        const shouldPct = Math.min(100, Math.round((Math.max(0, Number(b.shouldPayCents || 0)) * 100) / maxVal));
        const netCls = net > 0 ? 'is-mint' : net < 0 ? 'is-peach' : 'is-neutral';
        const netTxt = net > 0 ? `应收 +${fmtYuan(net)}` : net < 0 ? `应付 ${fmtYuan(net)}` : '已平账';
        const isOwner = ownerSet.has(b.member);
        const isMe = selfName && b.member === selfName;
        const isVirtual = virtualSet.has(b.member);
        return `<div class="aa-member-row">
          <div class="aa-member-top">
            <span class="aa-avatar is-${memberTone(b.member, idx)}" aria-hidden="true">${esc(avatarChar(b.member))}</span>
            <div class="aa-member-copy">
              <div class="aa-member-name">
                <strong>@${esc(b.member)}</strong>
                ${isMe ? '<span class="aa-role-tag is-me">我</span>' : ''}
                ${isOwner ? '<span class="aa-role-tag">发起人</span>' : ''}
                ${isVirtual ? '<span class="aa-role-tag is-virtual">虚拟</span>' : ''}
              </div>
              <small>净付 ${fmtYuan(b.paidCents)} · 应摊 ${fmtYuan(b.shouldPayCents)}</small>
            </div>
            <span class="aa-net-badge ${netCls}">${esc(netTxt)}</span>
          </div>
          <div class="aa-member-bars" aria-hidden="true">
            <div class="aa-bar-line"><span>净付</span><i><em class="is-mint" style="width:${paidPct}%"></em></i></div>
            <div class="aa-bar-line"><span>应摊</span><i><em class="is-peach" style="width:${shouldPct}%"></em></i></div>
          </div>
        </div>`;
      }).join('')}
    </div>`;
  }

  function renderManageTab(book, settlement) {
    const shared = book.shared || {};
    const isCloud = !!shared.isShared;
    const cloudMembers = Array.isArray(shared.members) ? shared.members : [];
    const cloudNames = cloudMembers.map(m => m.username).filter(Boolean);
    const virtualMembers = Array.isArray(settlement?.virtualMembers)
      ? settlement.virtualMembers
      : (book.aa?.virtualMembers || []);
    const selfAlias = settlement?.selfAlias || book.aa?.selfAlias || '我';
    const allMembers = isCloud
      ? [...cloudNames, ...virtualMembers.filter(v => !cloudNames.includes(v))]
      : [selfAlias, ...virtualMembers.filter(v => v !== selfAlias)];
    const code = shared.inviteCode || '';
    const isOwner = !!shared.isOwner;
    const virtualSet = new Set(virtualMembers);
    const ownerSet = new Set(cloudMembers.filter(m => m.role === 'owner').map(m => m.username));

    const bannerHtml = isCloud
      ? `<div class="aa-code-banner">
          <div class="aa-code-info">
            <span>共享邀请码 · 好友免费加入</span>
            <strong>${esc(code || '同步后显示')}</strong>
          </div>
          ${code ? '<button type="button" class="aa-soft-pill is-accent" id="aa-manage-copy">复制口令</button>' : ''}
        </div>`
      : `<div class="aa-code-banner">
          <div class="aa-code-info">
            <span>本机直算 AA 模式 · 免登录添名记账</span>
            <strong class="is-local-title">随时可升级云同步邀好友共记</strong>
          </div>
          <button type="button" class="aa-soft-pill is-accent" id="aa-manage-upgrade-cloud"${ui.busy ? ' disabled' : ''}>升级云端</button>
        </div>`;

    const aliasEditorHtml = !isCloud
      ? (ui.aliasEditing
        ? `<div class="aa-inline-row">
            <input type="text" id="aa-alias-input" maxlength="20" value="${esc(ui.aliasDraft || selfAlias)}" placeholder="输入我的称呼">
            <button type="button" class="aa-mini-pill is-coral" id="aa-alias-save"${ui.busy ? ' disabled' : ''}>保存</button>
            <button type="button" class="aa-mini-pill" id="aa-alias-cancel">取消</button>
          </div>`
        : `<div class="aa-alias-bar">
            <span>我的记账称呼：<b>@${esc(selfAlias)}</b></span>
            <button type="button" class="aa-text-link is-compact" id="aa-alias-edit">修改称呼</button>
          </div>`)
      : '';

    const claimPanelHtml = ui.claimingMember && virtualSet.has(ui.claimingMember) && cloudNames.length
      ? `<div class="aa-claim-strip" role="group" aria-label="合并虚拟成员至实名好友">
          <span>将「@${esc(ui.claimingMember)}」的历史账单合并认领给：</span>
          <div class="aa-claim-targets">
            ${cloudNames.map(cn => `<button type="button" class="aa-mini-pill is-mint" data-aa-claim-target="${esc(cn)}"${ui.busy ? ' disabled' : ''}>@${esc(cn)}</button>`).join('')}
            <button type="button" class="aa-mini-pill" id="aa-claim-cancel">取消</button>
          </div>
        </div>`
      : '';

    return `<div class="aa-manage-body">
      ${bannerHtml}

      <div class="aa-manage-members">
        <div class="aa-manage-subhead">
          <span>协作与虚拟同伴</span>
          <small>${allMembers.length} 位成员${isCloud ? ` · 云实名 ${cloudNames.length}/5` : ''}</small>
        </div>
        ${aliasEditorHtml}
        <div class="aa-member-chips">
          ${allMembers.map((name, idx) => {
            const isVirtual = virtualSet.has(name);
            const isOwn = ownerSet.has(name);
            return `<span class="aa-member-chip${isVirtual ? ' is-virtual' : ''}">
              <i class="is-${memberTone(name, idx)}" aria-hidden="true">${esc(avatarChar(name))}</i>
              <b>@${esc(name)}</b>
              ${isOwn ? '<em>发起人</em>' : ''}
              ${isVirtual ? '<em>虚拟</em>' : ''}
              ${isVirtual && cloudNames.length ? `<button type="button" class="aa-chip-act" data-aa-claim-open="${esc(name)}" title="合并到实名好友">合并</button>` : ''}
              ${isVirtual ? `<button type="button" class="aa-chip-del" data-aa-remove-virtual="${esc(name)}" aria-label="移除${esc(name)}">×</button>` : ''}
            </span>`;
          }).join('')}
        </div>
        ${claimPanelHtml}
        <div class="aa-inline-row">
          <input type="text" id="aa-manage-vinput" maxlength="20" autocomplete="off" placeholder="添加未装 App 同伴名（如：小林）" value="${esc(ui.virtualDraftName)}">
          <button type="button" class="aa-soft-pill" id="aa-manage-vadd"${ui.busy ? ' disabled' : ''}>＋ 加同伴</button>
        </div>
      </div>

      <div class="aa-manage-actions">
        ${isCloud ? `<button type="button" class="aa-manage-row" id="aa-manage-sync"${ui.busy ? ' disabled' : ''}>
          <span>立即同步云端账单与成员</span>
          <b>${ui.busy ? '同步中…' : '立即同步 ›'}</b>
        </button>` : ''}
        ${isCloud && isOwner ? `<button type="button" class="aa-manage-row" id="aa-manage-lock"${ui.busy ? ' disabled' : ''}>
          <span>${(settlement?.aaLocked || shared.aaLocked) ? '已锁单（网页群友改账已冻结）' : '锁单进入结算（冻结网页群友改账）'}</span>
          <b class="${(settlement?.aaLocked || shared.aaLocked) ? 'is-mint' : 'is-warn'}">${(settlement?.aaLocked || shared.aaLocked) ? '解锁恢复记账 ›' : '立即锁单 ›'}</b>
        </button>` : ''}
        <button type="button" class="aa-manage-row" id="aa-manage-import">
          <span>从日常账本挑单转入 AA</span>
          <b>挑单转入 ›</b>
        </button>
        <button type="button" class="aa-manage-row" id="aa-manage-report">
          <span>查看项目结项单</span>
          <b>生成报告 ›</b>
        </button>
        ${(!isCloud || isOwner) ? `<button type="button" class="aa-manage-row" id="aa-manage-edit">
          <span>修改账本名称、图标与总预算</span>
          <b>编辑 ›</b>
        </button>` : ''}
        ${isCloud && isOwner ? `<button type="button" class="aa-manage-row" id="aa-manage-rotate"${ui.busy ? ' disabled' : ''}>
          <span>${ui.armedAction === 'rotate' ? '旧邀请码将立即作废' : '重置共享邀请码'}</span>
          <b class="${ui.armedAction === 'rotate' ? 'is-warn' : ''}">${ui.armedAction === 'rotate' ? '再次点击确认' : '重置 ›'}</b>
        </button>` : ''}
        ${isCloud ? `<button type="button" class="aa-manage-row is-danger" id="aa-manage-leave"${ui.busy ? ' disabled' : ''}>
          <span>${ui.armedAction === 'leave' ? (isOwner ? '本机已同步账单与预算均会保留' : '退出后本机已同步账单仍会保留') : (isOwner ? '关闭多人共享' : '退出当前协作')}</span>
          <b>${ui.armedAction === 'leave' ? (isOwner ? '再次点击关闭' : '再次点击退出') : (isOwner ? '关闭共享' : '退出协作')}</b>
        </button>` : `<button type="button" class="aa-manage-row is-danger" id="aa-manage-disable-local"${ui.busy ? ' disabled' : ''}>
          <span>${ui.armedAction === 'disableLocal' ? '关闭后保留账本与原有账单' : '关闭本机 AA 模式'}</span>
          <b>${ui.armedAction === 'disableLocal' ? '再次点击关闭' : '关闭 AA'}</b>
        </button>`}
      </div>
    </div>`;
  }

  function renderPopulatedHub(body, data, aaBooks) {
    let book = aaBooks.find(b => b.uid === ui.selectedBookUid);
    if (!book) {
      book = aaBooks.find(b => b.uid === data.activeBookUid) || aaBooks[0];
      ui.selectedBookUid = book.uid;
      ui.billFilter = '';
    }
    syncHeader(book);

    const curMonth = currentMonthIso();
    const settlement = callJson('sharedBookSettlement', JSON.stringify({
      bookUid: book.uid,
      month: ui.monthScope || null,
      limit: ui.itemLimit,
      offset: 0,
    }));
    if (!settlement?.ok) {
      renderError(body, settlement?.error || '无法计算 AA 分摊结算');
      return;
    }
    lastSettlement = settlement;

    const balances = Array.isArray(settlement.balances) ? settlement.balances : [];
    const tabHtml = ui.tab === 'members'
      ? renderMembersTab(book, settlement)
      : ui.tab === 'manage'
        ? renderManageTab(book, settlement)
        : renderBillsTab(book, settlement);

    body.innerHTML = `
      <div class="aa-book-bar">
        <div class="aa-book-rail${aaBooks.length > 1 ? ' has-fade' : ''}" role="group" aria-label="切换 AA 账本">
          ${aaBooks.map(b => {
            const countTxt = b.shared?.isShared
              ? `${Number(b.shared?.memberCount || 1)}人`
              : `本机`;
            return `<button type="button" class="aa-book-pill" data-aa-book="${esc(b.uid)}" aria-pressed="${b.uid === book.uid}">
              <img src="${bookStickerUrl(b.icon)}" alt="" draggable="false">
              <span class="aa-book-name">${esc(b.name)}</span>
              <em>${esc(countTxt)}</em>
            </button>`;
          }).join('')}
        </div>
        <div class="aa-book-utils">
          <button type="button" class="aa-book-util" id="aa-rail-create">＋ 发起</button>
          <button type="button" class="aa-book-util" id="aa-rail-join">邀请码</button>
        </div>
      </div>

      ${renderHeroSection(book, settlement, curMonth)}

      <div class="aa-tabs" role="tablist" aria-label="多人AA详情视图">
        <button type="button" role="tab" data-aa-tab="bills" aria-selected="${ui.tab === 'bills'}">分摊账单${Number(settlement.totalItemCount || 0) ? ` <em>${Number(settlement.totalItemCount)}</em>` : ''}</button>
        <button type="button" role="tab" data-aa-tab="members" aria-selected="${ui.tab === 'members'}">成员核算${balances.length ? ` <em>${balances.length}</em>` : ''}</button>
        <button type="button" role="tab" data-aa-tab="manage" aria-selected="${ui.tab === 'manage'}">协作管理</button>
      </div>

      <section class="aa-content-sheet" aria-label="当前页签内容">${tabHtml}</section>`;

    bindHubEvents(body, book, settlement);
  }

  function bindHubEvents(body, book, settlement) {
    const items = Array.isArray(settlement.items) ? settlement.items : [];
    const members = Array.isArray(settlement.members) ? settlement.members : [];
    const itemById = new Map(items.map(it => [Number(it.id), it]));

    body.querySelectorAll('[data-aa-book]').forEach(btn => {
      btn.onclick = () => {
        const nextUid = btn.dataset.aaBook || '';
        if (nextUid && nextUid !== ui.selectedBookUid) {
          ui.selectedBookUid = nextUid;
          ui.expandedSplitUid = '';
          ui.drawerDraft = null;
          ui.billFilter = '';
          ui.itemLimit = 120;
          ui.armedTransferKey = '';
          ui.armedUndoId = 0;
          ui.claimingMember = '';
          ui.aliasEditing = false;
          ui.armedAction = '';
          render();
          if (typeof remember === 'function') remember();
        }
      };
    });
    el('aa-rail-create').onclick = () => { ui.view = 'create'; render(true); };
    el('aa-rail-join').onclick = () => openJoin('');

    body.querySelectorAll('[data-aa-scope]').forEach(btn => {
      btn.onclick = () => {
        ui.monthScope = btn.dataset.aaScope || '';
        render();
        if (typeof remember === 'function') remember();
      };
    });
    el('aa-hero-copy-code')?.addEventListener('click', () => copyInviteCode(book));
    el('aa-hero-add-member')?.addEventListener('click', () => {
      ui.tab = 'manage';
      render();
      el('aa-manage-vinput')?.focus();
    });
    el('aa-open-poster')?.addEventListener('click', () => {
      ui.view = 'poster';
      render(true);
    });

    // Transfer settle-up handlers
    body.querySelectorAll('[data-aa-settle-arm]').forEach(btn => {
      btn.onclick = () => {
        ui.armedTransferKey = btn.dataset.aaSettleArm || '';
        render();
      };
    });
    body.querySelectorAll('[data-aa-settle-cancel]').forEach(btn => {
      btn.onclick = () => { ui.armedTransferKey = ''; render(); };
    });
    body.querySelectorAll('[data-aa-settle-confirm]').forEach(btn => {
      btn.onclick = () => {
        if (ui.busy) return;
        const fromMember = btn.dataset.aaFrom || '';
        const toMember = btn.dataset.aaTo || '';
        const amountCents = Number(btn.dataset.aaCents || 0);
        ui.busy = true;
        render();
        const res = callJson('recordAaSettlement', JSON.stringify({
          bookUid: book.uid,
          fromMember,
          toMember,
          amountCents,
          note: 'AA 结清转账',
        }));
        ui.busy = false;
        ui.armedTransferKey = '';
        if (!res?.ok) {
          toast(res?.error || '记录结清失败');
          render();
          return;
        }
        afterSharedMutation();
        render();
        toast(`已记清 @${fromMember} → @${toMember} ${fmtYuan(amountCents)}`);
      };
    });

    body.querySelectorAll('[data-aa-confirm-pending]').forEach(btn => {
      btn.onclick = async () => {
        if (ui.busy) return;
        const pid = btn.dataset.aaConfirmPending || '';
        const pending = (settlement.aaPendingSettlements || []).find(item => String(item.id) === pid);
        if (!pending) return;
        const legs = Array.isArray(pending.breakdown) && pending.breakdown.length > 0
          ? pending.breakdown
          : [{
            fromMember: pending.fromMember,
            toMember: pending.toMember,
            amountCents: pending.settleMode === 'partial' ? Number(pending.actualCents || 0) : Number(pending.debtCents || 0),
          }];
        const roundCents = Number(pending.roundingCents || 0);
        const defaultNote = roundCents !== 0
          ? `App确认收款（实收 ${fmtYuan(pending.actualCents)}，抹零差额 ${fmtYuan(Math.abs(roundCents))}）`
          : (pending.note || 'App确认网页转账结清');
        ui.busy = true;
        render();
        try {
          for (const leg of legs) {
            const amt = Number(leg.amountCents || 0);
            if (amt <= 0) continue;
            const res = callJson('recordAaSettlement', JSON.stringify({
              bookUid: book.uid,
              fromMember: leg.fromMember,
              toMember: leg.toMember,
              amountCents: amt,
              note: leg.note || defaultNote,
            }));
            if (!res?.ok) throw new Error(res?.error || '记录结清失败');
          }
          if (window.LedgerBooks?.sendSharedAction) {
            await LedgerBooks.sendSharedAction('sync', {});
          }
          afterSharedMutation();
          toast(`已确认收到 ${pending.fromMember} 的结清款`);
        } catch (err) {
          toast(err?.message || '确认收款失败，请重试');
        } finally {
          ui.busy = false;
          render();
        }
      };
    });

    const triggerSync = async () => {
      if (ui.busy) return;
      if (!window.LedgerBooks?.sendSharedAction) {
        toast('请在 Android 应用中同步共享账本');
        return;
      }
      ui.busy = true;
      render();
      try {
        await LedgerBooks.sendSharedAction('sync', {});
        afterSharedMutation();
        toast('共享账本已同步');
      } catch (err) {
        toast(err?.message || '同步失败，请稍后重试');
      } finally {
        ui.busy = false;
        render();
      }
    };
    el('aa-hero-sync')?.addEventListener('click', triggerSync);
    el('aa-manage-sync')?.addEventListener('click', triggerSync);
    el('aa-manage-lock')?.addEventListener('click', async () => {
      if (ui.busy || !window.LedgerBooks?.sendSharedAction) return;
      const nextLocked = !(settlement?.aaLocked || book.shared?.aaLocked);
      ui.busy = true;
      render();
      try {
        await LedgerBooks.sendSharedAction('setAaLock', { bookUid: book.uid, locked: nextLocked });
        afterSharedMutation();
        toast(nextLocked ? '已锁单进入结算阶段（群友改账已冻结）' : '已解锁账本，恢复自由记账');
      } catch (err) {
        toast(err?.message || '锁单状态切换失败，请重试');
      } finally {
        ui.busy = false;
        render();
      }
    });

    body.querySelectorAll('[data-aa-tab]').forEach(btn => {
      btn.onclick = () => {
        ui.tab = btn.dataset.aaTab;
        ui.armedAction = '';
        ui.claimingMember = '';
        ui.aliasEditing = false;
        render();
        if (typeof remember === 'function') remember();
      };
    });

    // Bills toolbar & empty actions
    body.querySelectorAll('[data-aa-filter]').forEach(btn => {
      btn.onclick = () => {
        ui.billFilter = btn.dataset.aaFilter || '';
        render();
      };
    });
    const openImportView = () => {
      ui.view = 'import';
      ui.importSelected = [];
      ui.importPayer = resolveSelfName(book, settlement) || members[0] || '';
      render(true);
    };
    el('aa-open-import')?.addEventListener('click', openImportView);
    el('aa-empty-import-btn')?.addEventListener('click', openImportView);
    el('aa-manage-import')?.addEventListener('click', openImportView);
    el('aa-empty-record-btn')?.addEventListener('click', () => startBookManualRecord(book));
    el('aa-load-more')?.addEventListener('click', () => {
      ui.itemLimit += 120;
      render();
    });
    el('aa-open-book-ledger')?.addEventListener('click', () => {
      window.LedgerBooks?.openLedgerForBook?.(book.uid);
    });

    body.querySelectorAll('[data-aa-record]').forEach(btn => {
      btn.onclick = () => {
        const recId = Number(btn.dataset.aaRecord);
        if (recId && typeof window.openRecord === 'function') {
          window.openRecord(recId, { trigger: btn });
        }
      };
    });

    // Undo settlement row handlers
    body.querySelectorAll('[data-aa-undo-arm]').forEach(btn => {
      btn.onclick = () => {
        ui.armedUndoId = Number(btn.dataset.aaUndoArm || 0);
        render();
      };
    });
    body.querySelectorAll('[data-aa-undo-confirm]').forEach(btn => {
      btn.onclick = () => {
        if (ui.busy) return;
        const id = Number(btn.dataset.aaUndoConfirm || 0);
        ui.busy = true;
        const res = callJson('undoAaSettlement', JSON.stringify({ id }));
        ui.busy = false;
        ui.armedUndoId = 0;
        if (!res?.ok) {
          toast(res?.error || '撤销平账失败');
          render();
          return;
        }
        afterSharedMutation();
        render();
        toast('已撤销该笔平账记录');
      };
    });

    // Inline 4-mode split drawer events
    const commitRecordConfig = (id, payload, msg) => {
      if (ui.busy) return;
      ui.busy = true;
      const res = callJson('saveRecordAaConfig', JSON.stringify({ id, ...payload }));
      ui.busy = false;
      if (!res?.ok) {
        toast(res?.error || '分摊配置保存失败');
        render();
        return;
      }
      ui.drawerDraft = null;
      afterSharedMutation();
      render();
      if (msg) toast(msg);
    };

    body.querySelectorAll('[data-aa-split-toggle]').forEach(btn => {
      btn.onclick = () => {
        const uid = btn.dataset.aaSplitToggle || '';
        if (ui.expandedSplitUid === uid) {
          ui.expandedSplitUid = '';
          ui.drawerDraft = null;
        } else {
          ui.expandedSplitUid = uid;
          const target = items.find(it => it.uid === uid);
          ui.drawerDraft = target ? makeInitialDraft(target, members) : null;
        }
        render();
      };
    });

    const draft = ui.drawerDraft;
    if (draft && itemById.has(draft.id)) {
      const target = itemById.get(draft.id);
      const baseKind = target.direction === 'INCOME' ? 'REFUND' : 'EXPENSE';

      body.querySelectorAll('[data-aa-draft-payer]').forEach(btn => {
        btn.onclick = () => {
          const nextPayer = btn.dataset.aaDraftPayer || '';
          if (!nextPayer) return;
          draft.payer = nextPayer;
          if (draft.mode === 'EQUAL' || draft.kind === 'EXCLUDED') {
            commitRecordConfig(draft.id, {
              kind: draft.kind === 'EXCLUDED' ? 'EXCLUDED' : baseKind,
              payer: nextPayer,
              mode: 'EQUAL',
              members: draft.kind === 'EXCLUDED' ? [] : draft.members,
            });
          } else {
            render();
          }
        };
      });

      body.querySelectorAll('[data-aa-mode]').forEach(btn => {
        btn.onclick = () => {
          const nextMode = btn.dataset.aaMode || 'EQUAL';
          if (nextMode === 'EXCLUDED') {
            draft.kind = 'EXCLUDED';
            commitRecordConfig(draft.id, {
              kind: 'EXCLUDED',
              payer: draft.payer,
              mode: 'EQUAL',
              members: [],
            });
          } else if (nextMode === 'EQUAL') {
            draft.kind = baseKind;
            draft.mode = 'EQUAL';
            if (draft.members.length >= members.length && members.every(m => draft.members.includes(m))) {
              draft.members = [];
            }
            commitRecordConfig(draft.id, {
              kind: baseKind,
              payer: draft.payer,
              mode: 'EQUAL',
              members: draft.members,
            });
          } else {
            draft.kind = baseKind;
            draft.mode = nextMode;
            render();
          }
        };
      });

      body.querySelectorAll('[data-aa-equal-mode]').forEach(btn => {
        btn.onclick = () => {
          draft.kind = baseKind;
          draft.mode = 'EQUAL';
          draft.members = [];
          commitRecordConfig(draft.id, {
            kind: baseKind,
            payer: draft.payer,
            mode: 'EQUAL',
            members: [],
          });
        };
      });

      body.querySelectorAll('[data-aa-equal-member]').forEach(btn => {
        btn.onclick = () => {
          const m = btn.dataset.aaEqualMember;
          const set = new Set(draft.members);
          if (set.has(m)) set.delete(m);
          else set.add(m);
          draft.kind = baseKind;
          draft.mode = 'EQUAL';
          draft.members = set.size >= members.length && members.every(k => set.has(k)) ? [] : Array.from(set);
          commitRecordConfig(draft.id, {
            kind: baseKind,
            payer: draft.payer,
            mode: 'EQUAL',
            members: draft.members,
          });
        };
      });

      body.querySelectorAll('[data-aa-step]').forEach(btn => {
        btn.onclick = () => {
          const m = btn.dataset.aaStep;
          const delta = Number(btn.dataset.aaDelta || 0);
          const cur = Number(draft.shares[m] || 0);
          draft.shares[m] = Math.max(0, Math.min(200, cur + delta));
          render();
        };
      });

      el('aa-save-shares')?.addEventListener('click', () => {
        const cleanShares = {};
        Object.entries(draft.shares).forEach(([k, v]) => {
          if (Number(v) > 0) cleanShares[k] = Number(v);
        });
        commitRecordConfig(draft.id, {
          kind: baseKind,
          payer: draft.payer,
          mode: 'SHARES',
          shares: cleanShares,
        }, '按份分摊已保存');
      });

      const refreshAmountFoot = () => {
        let sum = 0;
        let ok = true;
        members.forEach(m => {
          const c = parseCentsText(draft.amountTexts[m]);
          if (c < 0) ok = false;
          else sum += c;
        });
        const diff = draft.amountCents - sum;
        const diffEl = el('aa-amt-diff');
        const saveBtn = el('aa-save-amounts');
        if (diffEl) {
          diffEl.className = `aa-drawer-sum${ok && diff === 0 ? ' is-ok' : ' is-warn'}`;
          diffEl.textContent = !ok
            ? '金额格式无效'
            : (diff === 0 ? `已对齐 ${fmtYuan(draft.amountCents)}` : (diff > 0 ? `待分配 ${fmtYuan(diff)}` : `已超出 ${fmtYuan(-diff)}`));
        }
        if (saveBtn) saveBtn.disabled = !ok || diff !== 0 || ui.busy;
      };

      body.querySelectorAll('[data-aa-amt-input]').forEach(inp => {
        inp.oninput = () => {
          draft.amountTexts[inp.dataset.aaAmtInput] = inp.value;
          refreshAmountFoot();
        };
      });

      body.querySelectorAll('[data-aa-fill-rest]').forEach(btn => {
        btn.onclick = () => {
          const m = btn.dataset.aaFillRest;
          let others = 0;
          members.forEach(k => {
            if (k !== m) {
              const c = parseCentsText(draft.amountTexts[k]);
              others += Math.max(0, c);
            }
          });
          const rest = Math.max(0, draft.amountCents - others);
          draft.amountTexts[m] = centsToInputText(rest);
          render();
        };
      });

      el('aa-save-amounts')?.addEventListener('click', () => {
        const cleanAmounts = {};
        let sum = 0;
        for (const m of members) {
          const c = parseCentsText(draft.amountTexts[m]);
          if (c < 0) { toast('请输入有效两位小数金额'); return; }
          sum += c;
          if (c > 0) cleanAmounts[m] = c;
        }
        if (sum !== draft.amountCents) {
          toast('各成员金额合计须等于本笔账单金额');
          return;
        }
        commitRecordConfig(draft.id, {
          kind: baseKind,
          payer: draft.payer,
          mode: 'AMOUNTS',
          amounts: cleanAmounts,
        }, '按额分摊已保存');
      });
    }

    // Manage tab actions
    el('aa-manage-copy')?.addEventListener('click', () => copyInviteCode(book));
    el('aa-manage-report')?.addEventListener('click', () => {
      window.LedgerCfoGrowth?.openBookSummary?.(book.uid);
    });
    el('aa-manage-edit')?.addEventListener('click', () => {
      window.LedgerBooks?.openEditor?.(book);
    });

    el('aa-alias-edit')?.addEventListener('click', () => {
      ui.aliasEditing = true;
      ui.aliasDraft = settlement?.selfAlias || book.aa?.selfAlias || '我';
      render();
      el('aa-alias-input')?.focus();
    });
    el('aa-alias-cancel')?.addEventListener('click', () => {
      ui.aliasEditing = false;
      render();
    });
    el('aa-alias-save')?.addEventListener('click', () => {
      const val = normalizeMemberInput(el('aa-alias-input')?.value);
      if (!val) { toast('称呼需为 1–20 位字符，不含逗号和引号'); return; }
      const res = callJson('saveAaBookConfig', JSON.stringify({
        bookUid: book.uid,
        action: 'setSelfAlias',
        selfAlias: val,
      }));
      if (!res?.ok) { toast(res?.error || '修改称呼失败'); return; }
      ui.aliasEditing = false;
      afterSharedMutation();
      render();
      toast(`称呼已更新为 @${val}`);
    });

    el('aa-manage-vinput')?.addEventListener('input', e => {
      ui.virtualDraftName = e.target.value;
    });
    el('aa-manage-vadd')?.addEventListener('click', () => {
      const name = normalizeMemberInput(el('aa-manage-vinput')?.value);
      if (!name) {
        toast('请输入 1–20 位有效同伴名（不含逗号和引号）');
        el('aa-manage-vinput')?.focus();
        return;
      }
      const res = callJson('saveAaBookConfig', JSON.stringify({
        bookUid: book.uid,
        action: 'addVirtualMember',
        memberName: name,
      }));
      if (!res?.ok) {
        toast(res?.error || '添加同伴失败');
        return;
      }
      ui.virtualDraftName = '';
      afterSharedMutation();
      render();
      toast(`已添加同伴 @${name}`);
    });

    body.querySelectorAll('[data-aa-remove-virtual]').forEach(btn => {
      btn.onclick = () => {
        const name = btn.dataset.aaRemoveVirtual || '';
        const res = callJson('saveAaBookConfig', JSON.stringify({
          bookUid: book.uid,
          action: 'removeVirtualMember',
          memberName: name,
        }));
        if (!res?.ok) { toast(res?.error || '移除失败'); return; }
        if (ui.claimingMember === name) ui.claimingMember = '';
        afterSharedMutation();
        render();
        toast(`已移除虚拟同伴 @${name}`);
      };
    });

    body.querySelectorAll('[data-aa-claim-open]').forEach(btn => {
      btn.onclick = () => {
        const name = btn.dataset.aaClaimOpen || '';
        ui.claimingMember = ui.claimingMember === name ? '' : name;
        render();
      };
    });
    el('aa-claim-cancel')?.addEventListener('click', () => { ui.claimingMember = ''; render(); });
    body.querySelectorAll('[data-aa-claim-target]').forEach(btn => {
      btn.onclick = () => {
        const oldName = ui.claimingMember;
        const target = btn.dataset.aaClaimTarget || '';
        if (!oldName || !target) return;
        const res = callJson('saveAaBookConfig', JSON.stringify({
          bookUid: book.uid,
          action: 'claimVirtualMember',
          memberName: oldName,
          targetMember: target,
        }));
        if (!res?.ok) { toast(res?.error || '合并失败'); return; }
        ui.claimingMember = '';
        afterSharedMutation();
        render();
        toast(`已将 @${oldName} 的历史账单并入 @${target}`);
      };
    });

    el('aa-manage-upgrade-cloud')?.addEventListener('click', async () => {
      if (ui.busy) return;
      const cloud = readCloud();
      if (!cloud.loggedIn) {
        toast('请先登录账号后再升级云端协同');
        window.CloudAccount?.show?.();
        return;
      }
      if (!window.LedgerBooks?.sendSharedAction) return;
      ui.busy = true;
      render();
      try {
        await LedgerBooks.sendSharedAction('enable', { bookUid: book.uid });
        afterSharedMutation();
        toast('已升级为云端共享账本，邀请好友输入邀请码即可实时同步');
      } catch (err) {
        toast(err?.message || '升级云端共享失败，请重试');
      } finally {
        ui.busy = false;
        render();
      }
    });

    el('aa-manage-disable-local')?.addEventListener('click', () => {
      if (ui.busy) return;
      if (ui.armedAction !== 'disableLocal') {
        ui.armedAction = 'disableLocal';
        render();
        return;
      }
      const res = callJson('saveAaBookConfig', JSON.stringify({
        bookUid: book.uid,
        action: 'disableLocal',
      }));
      ui.armedAction = '';
      if (!res?.ok) { toast(res?.error || '操作失败'); render(); return; }
      ui.selectedBookUid = '';
      afterSharedMutation();
      render();
      toast('已关闭本机 AA 模式（账本与账单均保留）');
    });

    el('aa-manage-rotate')?.addEventListener('click', async () => {
      if (ui.busy) return;
      if (ui.armedAction !== 'rotate') {
        ui.armedAction = 'rotate';
        render();
        return;
      }
      if (!window.LedgerBooks?.sendSharedAction) return;
      ui.busy = true;
      ui.armedAction = '';
      render();
      try {
        await LedgerBooks.sendSharedAction('rotate', { bookUid: book.uid });
        afterSharedMutation();
        toast('邀请码已重置，旧码已作废');
      } catch (err) {
        toast(err?.message || '重置失败，请重试');
      } finally {
        ui.busy = false;
        render();
      }
    });
    el('aa-manage-leave')?.addEventListener('click', async () => {
      if (ui.busy) return;
      if (ui.armedAction !== 'leave') {
        ui.armedAction = 'leave';
        render();
        return;
      }
      if (!window.LedgerBooks?.sendSharedAction) return;
      ui.busy = true;
      ui.armedAction = '';
      render();
      try {
        await LedgerBooks.sendSharedAction('leave', { bookUid: book.uid });
        ui.selectedBookUid = '';
        afterSharedMutation();
        toast(book.shared?.isOwner ? '已关闭共享（本机账单与预算均已保留）' : '已退出协作（本机已同步账单保留）');
      } catch (err) {
        toast(err?.message || '操作失败，请重试');
      } finally {
        ui.busy = false;
        render();
      }
    });
  }

  function renderJoinView(body) {
    syncHeader(null);
    const detected = detectClipboardBookCode();
    const clipCode = detected && detected !== ui.joinCodeDraft ? detected : '';
    body.innerHTML = `
      <form id="aa-join-form" class="aa-form-sheet" novalidate>
        <div class="aa-form-hero">
          <img class="aa-form-sticker" src="${assetsRoot()}category-icons/split.png" alt="" draggable="false">
          <div class="aa-form-intro">
            <h2>输入 77BOOK- 邀请码加入</h2>
            <p>成员加入完全免费（上限 5 人），仅同步该账本的账单与预算。</p>
          </div>
        </div>
        ${clipCode ? `<button type="button" class="aa-clip-pill is-inline" id="aa-join-clip">检测到剪贴板邀请码 ${esc(clipCode)} · 点击填入</button>` : ''}
        <div class="aa-code-field">
          <label for="aa-join-input">共享邀请码</label>
          <input id="aa-join-input" type="text" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false"
            maxlength="20" placeholder="77BOOK-XXXXXX" value="${esc(ui.joinCodeDraft)}" required>
        </div>
        <div class="aa-privacy-pills" aria-label="隐私隔离说明">
          <span><i>✓</i>仅本账本互通</span>
          <span><i>✓</i>日常账本私密</span>
          <span><i>✓</i>个人资产隔离</span>
        </div>
        <p id="aa-join-error" class="aa-form-error" role="alert" hidden></p>
        <div class="aa-form-foot">
          <button type="submit" class="aa-slim-cta is-wide" id="aa-join-submit"${ui.busy ? ' disabled' : ''}>${ui.busy ? '加入中…' : '立即加入账本'}</button>
        </div>
      </form>`;

    const input = el('aa-join-input');
    const errEl = el('aa-join-error');
    const clipBtn = el('aa-join-clip');
    if (clipBtn) {
      clipBtn.onclick = () => {
        input.value = clipCode;
        ui.joinCodeDraft = clipCode;
        errEl.hidden = true;
        clipBtn.hidden = true;
        input.focus({ preventScroll: true });
      };
    }
    input.oninput = () => {
      const pos = input.selectionStart;
      const upper = input.value.toUpperCase();
      if (input.value !== upper) {
        input.value = upper;
        if (pos !== null) try { input.setSelectionRange(pos, pos); } catch (_) {}
      }
      ui.joinCodeDraft = upper;
      errEl.hidden = true;
    };
    el('aa-join-form').onsubmit = async e => {
      e.preventDefault();
      if (ui.busy) return;
      const cloud = readCloud();
      if (!cloud.loggedIn) {
        toast('请先登录或注册账号后再加入共享账本');
        window.CloudAccount?.show?.();
        return;
      }
      const inviteCode = input.value.trim().toUpperCase();
      if (!/^77BOOK-[A-HJ-NP-Z2-9]{6}$/.test(inviteCode)) {
        errEl.textContent = '请输入正确的共享邀请码（例如 77BOOK-XXXXXX）';
        errEl.hidden = false;
        input.focus();
        return;
      }
      if (!window.LedgerBooks?.sendSharedAction) {
        errEl.textContent = '请在 Android 应用中加入共享账本';
        errEl.hidden = false;
        return;
      }
      ui.busy = true;
      errEl.hidden = true;
      render();
      try {
        const res = await LedgerBooks.sendSharedAction('join', { inviteCode });
        ui.view = 'hub';
        ui.tab = 'bills';
        ui.joinCodeDraft = '';
        if (res.bookUid) ui.selectedBookUid = res.bookUid;
        afterSharedMutation();
        toast(`已加入共享账本「${res.name || '项目账本'}」`);
      } catch (err) {
        ui.busy = false;
        render();
        const nextErr = el('aa-join-error');
        if (nextErr) {
          nextErr.textContent = err?.message || '加入失败，请核对邀请码后重试';
          nextErr.hidden = false;
        }
        return;
      }
      ui.busy = false;
      render(true);
    };
  }

  function renderCreateView(body, data) {
    syncHeader(null);
    const books = Array.isArray(data?.books) ? data.books : [];
    const nonAaCustomBooks = books.filter(b => !b.isDefault && !isAaBook(b));
    const vip = !!data?.vipActive;
    const cloud = readCloud();
    const mode = (ui.createMode === 'local' || ui.createMode === 'cloud')
      ? ui.createMode
      : (vip && cloud.loggedIn ? 'cloud' : 'local');
    const isLocal = mode === 'local';

    const localMemberBlock = isLocal
      ? `<div class="aa-line-fields">
          <label class="aa-line-field">
            <span>我的称呼</span>
            <input type="text" id="aa-create-alias" maxlength="20" autocomplete="off" placeholder="默认：我" value="${esc(ui.createSelfAliasDraft)}">
          </label>
          <div class="aa-line-field is-add-member">
            <span>同行伙伴</span>
            <div class="aa-inline-input">
              <input type="text" id="aa-create-vinput" maxlength="20" autocomplete="off" placeholder="如：阿奇（回车或点添加）" value="${esc(ui.createVirtualInput)}">
              <button type="button" class="aa-mini-pill" id="aa-create-vadd">＋ 添加</button>
            </div>
          </div>
        </div>
        ${ui.createVirtualList.length ? `<div class="aa-member-chips">
          ${ui.createVirtualList.map((name, idx) => `<span class="aa-member-chip is-virtual">
            <i class="is-${memberTone(name, idx + 1)}" aria-hidden="true">${esc(avatarChar(name))}</i>
            <b>@${esc(name)}</b>
            <button type="button" class="aa-chip-del" data-aa-create-vdel="${idx}" aria-label="删除${esc(name)}">×</button>
          </span>`).join('')}
        </div>` : ''}`
      : '';

    const noteText = isLocal
      ? '无需队友下载或注册账号，填好名字即可在本机算清谁该转给谁，随时导出长图发群收款。'
      : (vip
        ? '创建后自动生成 77BOOK- 邀请码，好友免费加入（上限 5 人）；日常账本与资产严格隔离。'
        : '云端邀请好友共记需要 VIP 创建账本，或切换到左侧「本机直接算 AA」免费开账算账。');

    const submitLabel = ui.busy
      ? '创建中…'
      : (isLocal ? '创建并开启本机 AA' : (vip ? '创建并开启云共享' : 'VIP 开启云端共享'));

    body.innerHTML = `
      <form id="aa-create-form" class="aa-form-sheet" novalidate>
        <div class="aa-poster-switch" role="group" aria-label="AA 模式选择">
          <button type="button" data-aa-create-mode="local" aria-pressed="${isLocal}">本机直接算 AA</button>
          <button type="button" data-aa-create-mode="cloud" aria-pressed="${!isLocal}">云端邀请共记</button>
        </div>

        <div class="aa-preset-row" role="group" aria-label="常用共享场景">
          ${CREATE_PRESETS.map(p => `<button type="button" class="aa-preset-chip" data-aa-preset="${esc(p.name)}" data-aa-preset-icon="${esc(p.icon)}" aria-pressed="${ui.createNameDraft === p.name && ui.createIconDraft === p.icon}">${esc(p.label)}</button>`).join('')}
        </div>

        <div class="aa-icon-shelf" role="radiogroup" aria-label="选择账本图标">
          ${BOOK_ICON_META.map(item => `<button type="button" class="aa-icon-pick" role="radio" data-aa-icon="${item.id}" aria-checked="${ui.createIconDraft === item.id}">
            <span class="aa-icon-orb"><img src="${assetsRoot()}category-icons/${item.art}.png" alt="" draggable="false"></span>
            <small>${esc(item.label)}</small>
          </button>`).join('')}
        </div>

        <div class="aa-line-fields">
          <label class="aa-line-field">
            <span>账本名称</span>
            <input type="text" id="aa-create-name" maxlength="24" autocomplete="off" placeholder="如：川西旅行、合租账本" value="${esc(ui.createNameDraft)}" required>
          </label>
          <label class="aa-line-field">
            <span>项目总预算</span>
            <input type="text" id="aa-create-budget" inputmode="decimal" maxlength="14" autocomplete="off" placeholder="选填，如 5000" value="${esc(ui.createBudgetDraft)}">
          </label>
        </div>

        ${localMemberBlock}

        <p class="aa-create-note">${noteText}</p>
        <p id="aa-create-error" class="aa-form-error" role="alert" hidden></p>

        <div class="aa-form-foot">
          <button type="submit" class="aa-slim-cta is-wide" id="aa-create-submit"${ui.busy ? ' disabled' : ''}>${submitLabel}</button>
        </div>
      </form>

      ${nonAaCustomBooks.length ? `<section class="aa-content-sheet aa-private-books" aria-label="为已有专项账本开启多人AA">
        <div class="aa-private-head">
          <h2>或直接使用已有专项账本</h2>
          <span>保留原账单</span>
        </div>
        <div class="aa-private-list">
          ${nonAaCustomBooks.map(b => `<div class="aa-private-row">
            <img src="${bookStickerUrl(b.icon)}" alt="" draggable="false">
            <div class="aa-private-copy">
              <strong>${esc(b.name)}</strong>
              <small>${Number(b.allTimeRecordCount || 0)} 笔 · 累计 ${fmtYuan(b.allTimeExpenseCents || 0)}</small>
            </div>
            <button type="button" class="aa-soft-pill is-accent" data-aa-enable-existing="${esc(b.uid)}" data-aa-existing-mode="${isLocal ? 'local' : 'cloud'}"${ui.busy ? ' disabled' : ''}>${isLocal ? '开启本机AA' : '开启云共享'}</button>
          </div>`).join('')}
        </div>
      </section>` : ''}`;

    const nameInput = el('aa-create-name');
    const budgetInput = el('aa-create-budget');
    const errEl = el('aa-create-error');

    body.querySelectorAll('[data-aa-create-mode]').forEach(btn => {
      btn.onclick = () => {
        ui.createMode = btn.dataset.aaCreateMode || 'local';
        render();
      };
    });
    body.querySelectorAll('[data-aa-preset]').forEach(btn => {
      btn.onclick = () => {
        ui.createNameDraft = btn.dataset.aaPreset || '';
        ui.createIconDraft = btn.dataset.aaPresetIcon || 'travel';
        render();
      };
    });
    body.querySelectorAll('[data-aa-icon]').forEach(btn => {
      btn.onclick = () => {
        ui.createIconDraft = btn.dataset.aaIcon || 'travel';
        body.querySelectorAll('[data-aa-icon]').forEach(elBtn => elBtn.setAttribute('aria-checked', String(elBtn === btn)));
      };
    });
    nameInput.oninput = () => { ui.createNameDraft = nameInput.value; errEl.hidden = true; };
    budgetInput.oninput = () => { ui.createBudgetDraft = budgetInput.value; errEl.hidden = true; };

    el('aa-create-alias')?.addEventListener('input', e => {
      ui.createSelfAliasDraft = e.target.value;
    });
    el('aa-create-vinput')?.addEventListener('input', e => {
      ui.createVirtualInput = e.target.value;
    });
    const pushCreateVirtual = () => {
      const clean = normalizeMemberInput(el('aa-create-vinput')?.value);
      if (!clean) { toast('请输入 1–20 位有效同伴名'); el('aa-create-vinput')?.focus(); return; }
      const alias = normalizeMemberInput(ui.createSelfAliasDraft) || '我';
      if (clean === alias || ui.createVirtualList.includes(clean)) {
        toast('该伙伴名称已在列表中');
        return;
      }
      if (ui.createVirtualList.length >= 12) { toast('最多添加 12 位同伴'); return; }
      ui.createVirtualList.push(clean);
      ui.createVirtualInput = '';
      render();
      el('aa-create-vinput')?.focus();
    };
    el('aa-create-vadd')?.addEventListener('click', pushCreateVirtual);
    el('aa-create-vinput')?.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); pushCreateVirtual(); }
    });
    body.querySelectorAll('[data-aa-create-vdel]').forEach(btn => {
      btn.onclick = () => {
        const idx = Number(btn.dataset.aaCreateVdel);
        ui.createVirtualList.splice(idx, 1);
        render();
      };
    });

    const ensureSharePermission = () => {
      if (!cloud.loggedIn) {
        toast('请先登录账号后再发起云端共享账本');
        window.CloudAccount?.show?.();
        return false;
      }
      if (!vip) {
        window.LedgerBooks?.handleVipRequired?.({ error: '开通 VIP 可发起共享项目账本（好友加入免费）' });
        return false;
      }
      return true;
    };

    body.querySelectorAll('[data-aa-enable-existing]').forEach(btn => {
      btn.onclick = async () => {
        if (ui.busy) return;
        const targetUid = btn.dataset.aaEnableExisting;
        const targetMode = btn.dataset.aaExistingMode;
        const targetBook = nonAaCustomBooks.find(b => b.uid === targetUid);
        if (!targetUid) return;

        if (targetMode === 'local') {
          const alias = normalizeMemberInput(ui.createSelfAliasDraft) || '我';
          const res = callJson('saveAaBookConfig', JSON.stringify({
            bookUid: targetUid,
            action: 'enableLocal',
            selfAlias: alias,
            virtualMembers: ui.createVirtualList,
          }));
          if (!res?.ok) { toast(res?.error || '开启本机 AA 失败'); return; }
          ui.view = 'hub';
          ui.tab = ui.createVirtualList.length ? 'bills' : 'manage';
          ui.selectedBookUid = targetUid;
          afterSharedMutation();
          render(true);
          toast(`「${targetBook?.name || '账本'}」已开启本机 AA`);
          return;
        }

        if (!ensureSharePermission() || !window.LedgerBooks?.sendSharedAction) return;
        ui.busy = true;
        render();
        try {
          await LedgerBooks.sendSharedAction('enable', { bookUid: targetUid });
          ui.view = 'hub';
          ui.tab = 'bills';
          ui.selectedBookUid = targetUid;
          afterSharedMutation();
          toast(`「${targetBook?.name || '账本'}」已开启多人共享`);
        } catch (err) {
          toast(err?.message || '开启共享失败，请重试');
        } finally {
          ui.busy = false;
          render();
        }
      };
    });

    el('aa-create-form').onsubmit = async e => {
      e.preventDefault();
      if (ui.busy) return;
      if (!isLocal && !ensureSharePermission()) return;
      const name = nameInput.value.trim();
      if (!name || name.length > 24 || name === DEFAULT_BOOK_NAME) {
        errEl.textContent = '账本名称需为 1 至 24 个字符，且不能与日常账本重名';
        errEl.hidden = false;
        nameInput.focus();
        return;
      }
      const rawBudget = budgetInput.value.trim();
      if (rawBudget && (!/^\d+(?:\.\d{1,2})?$/.test(rawBudget) || Number(rawBudget) <= 0 || Number(rawBudget) > 999999999.99)) {
        errEl.textContent = '项目总预算需大于 0，最多两位小数';
        errEl.hidden = false;
        budgetInput.focus();
        return;
      }
      const b = window.LedgerNative;
      if (!b || (isLocal ? !b.saveAaBookConfig : !b.saveBook)) {
        errEl.textContent = '请在 Android 应用中创建 AA 账本';
        errEl.hidden = false;
        return;
      }
      ui.busy = true;
      errEl.hidden = true;
      render();
      try {
        let createdBook = null;
        if (isLocal) {
          const alias = normalizeMemberInput(ui.createSelfAliasDraft) || '我';
          const cfg = callJson('saveAaBookConfig', JSON.stringify({
            bookUid: '',
            action: 'createLocal',
            name,
            icon: ui.createIconDraft,
            totalBudget: rawBudget || null,
            select: true,
            selfAlias: alias,
            virtualMembers: ui.createVirtualList,
          }));
          if (!cfg?.ok || !cfg.book?.uid) throw Error(cfg?.error || '创建本机 AA 账本失败');
          createdBook = cfg.book;
          ui.tab = ui.createVirtualList.length ? 'bills' : 'manage';
          ui.createVirtualList = [];
          ui.createVirtualInput = '';
          toast(`「${createdBook.name}」已开启本机 AA`);
        } else {
          const saved = JSON.parse(b.saveBook(JSON.stringify({
            uid: null,
            name,
            icon: ui.createIconDraft,
            totalBudget: rawBudget || null,
            select: true,
          })));
          if (saved.vipRequired) {
            ui.busy = false;
            render();
            LedgerBooks.handleVipRequired(saved);
            return;
          }
          if (!saved?.ok || !saved.book?.uid) {
            throw Error(saved?.error || '创建账本失败');
          }
          createdBook = saved.book;
          if (!window.LedgerBooks?.sendSharedAction) throw Error('请在 Android 应用中发起共享');
          await LedgerBooks.sendSharedAction('enable', { bookUid: createdBook.uid });
          ui.tab = 'bills';
          toast(`「${createdBook.name}」已开启多人共享`);
        }
        ui.view = 'hub';
        ui.selectedBookUid = createdBook.uid;
        ui.createNameDraft = '';
        ui.createBudgetDraft = '';
        afterSharedMutation();
      } catch (err) {
        ui.busy = false;
        render();
        const nextErr = el('aa-create-error');
        if (nextErr) {
          nextErr.textContent = err?.message || '发起 AA 失败，请重试';
          nextErr.hidden = false;
        }
        return;
      }
      ui.busy = false;
      render(true);
    };
  }

  function renderImportView(body, data, aaBooks) {
    syncHeader(null);
    const book = aaBooks.find(b => b.uid === ui.selectedBookUid) || aaBooks[0];
    if (!book) {
      ui.view = 'hub';
      render(true);
      return;
    }
    const members = (book.aa?.allMembers?.length
      ? book.aa.allMembers
      : (book.shared?.members || []).map(m => m.username)).filter(Boolean);
    if (!ui.importPayer || (members.length && !members.includes(ui.importPayer))) {
      ui.importPayer = members[0] || resolveSelfName(book, lastSettlement) || '我';
    }
    const candRes = callJson('aaImportCandidates', JSON.stringify({ limit: 80 }));
    const candidates = candRes?.ok && Array.isArray(candRes.items) ? candRes.items : [];
    const selectedSet = new Set(ui.importSelected);
    const validIds = candidates.map(c => Number(c.id));
    const allChecked = validIds.length > 0 && validIds.every(id => selectedSet.has(id));
    const selectedCount = validIds.filter(id => selectedSet.has(id)).length;

    const sourceLabel = src => ({ OCR: '摇一摇', IMAGE: '导入', SMS: '短信', NOTIFICATION: '自动', MANUAL: '手动' }[src] || '记账');

    body.innerHTML = `
      <section class="aa-content-sheet aa-import-sheet" aria-label="从日常账本挑单转入 AA">
        <div class="aa-import-head">
          <div class="aa-import-payer">
            <span class="aa-drawer-label">转入后垫付人</span>
            <div class="aa-drawer-pills">
              ${members.map(m => `<button type="button" class="aa-mini-chip" data-aa-import-payer="${esc(m)}" aria-pressed="${m === ui.importPayer}">@${esc(m)}</button>`).join('')}
            </div>
          </div>
          ${candidates.length ? `<button type="button" class="aa-text-link is-compact" id="aa-import-all">${allChecked ? '清空全选' : '全选近期'}</button>` : ''}
        </div>

        ${candidates.length
          ? `<div class="aa-bill-list">
              ${candidates.map(item => {
                const id = Number(item.id);
                const checked = selectedSet.has(id);
                const title = item.merchant || item.category || '消费账单';
                const meta = [fmtShortDate(item.occurredAt), sourceLabel(item.source), item.note].filter(Boolean).join(' · ');
                const isInc = item.direction === 'INCOME';
                return `<button type="button" class="aa-import-row" data-aa-import-id="${id}" aria-pressed="${checked}">
                  <span class="aa-check-dot" aria-hidden="true">${checked ? '✓' : ''}</span>
                  <span class="aa-bill-art">${billArtHtml(item)}</span>
                  <span class="aa-bill-copy">
                    <strong>${esc(title)}</strong>
                    <small>${esc(meta)}</small>
                  </span>
                  <b class="aa-bill-amt${isInc ? ' is-mint' : ''}">${isInc ? '−' : ''}${fmtYuan(item.amountCents)}</b>
                </button>`;
              }).join('')}
            </div>`
          : `<div class="aa-tab-empty">
              <img src="${assetsRoot()}category-icons/split.png" alt="" draggable="false">
              <strong>日常账本暂无可转入的账单</strong>
              <p>日常账本中被自动识别或手动记入的消费与退款都会出现在这里，方便一键转入「${esc(book.name)}」算清 AA。</p>
            </div>`}
      </section>

      <div class="aa-form-foot">
        <button type="button" class="aa-slim-cta is-wide" id="aa-import-submit"${selectedCount === 0 || ui.busy ? ' disabled' : ''}>${ui.busy ? '转入中…' : `转入「${esc(book.name)}」（已选 ${selectedCount} 笔）`}</button>
      </div>`;

    body.querySelectorAll('[data-aa-import-payer]').forEach(btn => {
      btn.onclick = () => {
        ui.importPayer = btn.dataset.aaImportPayer || '';
        render();
      };
    });
    el('aa-import-all')?.addEventListener('click', () => {
      ui.importSelected = allChecked ? [] : [...validIds];
      render();
    });
    body.querySelectorAll('[data-aa-import-id]').forEach(btn => {
      btn.onclick = () => {
        const id = Number(btn.dataset.aaImportId);
        const set = new Set(ui.importSelected);
        if (set.has(id)) set.delete(id);
        else set.add(id);
        ui.importSelected = Array.from(set);
        render();
      };
    });
    el('aa-import-submit')?.addEventListener('click', () => {
      if (ui.busy || !selectedCount) return;
      ui.busy = true;
      render();
      const res = callJson('importRecordsToAaBook', JSON.stringify({
        ids: ui.importSelected.filter(id => validIds.includes(id)),
        targetBookUid: book.uid,
        payer: ui.importPayer || null,
      }));
      ui.busy = false;
      if (!res?.ok) {
        toast(res?.error || '转入 AA 账本失败');
        render();
        return;
      }
      ui.importSelected = [];
      ui.view = 'hub';
      ui.tab = 'bills';
      afterSharedMutation();
      render(true);
      toast(`已将 ${Number(res.movedCount || selectedCount)} 笔账单转入「${book.name}」`);
    });
  }

  function renderPosterView(body) {
    syncHeader(null);
    const data = lastSettlement;
    if (!data) {
      ui.view = 'hub';
      render(true);
      return;
    }
    const W = 1080;
    const FONT = '"PingFang SC", "Noto Sans CJK SC", "Microsoft YaHei", system-ui, sans-serif';
    const roundRectBox = (ctx, x, y, w, h, r, fill, stroke, lw = 2) => {
      const rr = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + rr, y);
      ctx.lineTo(x + w - rr, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
      ctx.lineTo(x + w, y + h - rr);
      ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
      ctx.lineTo(x + rr, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
      ctx.lineTo(x, y + rr);
      ctx.quadraticCurveTo(x, y, x + rr, y);
      ctx.closePath();
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lw;
        ctx.stroke();
      }
    };

    body.innerHTML = `
      <div class="aa-poster-sheet">
        <div class="aa-poster-switch" role="group" aria-label="结算明细显示">
          <button type="button" id="aa-poster-full" aria-pressed="${!ui.posterConcise}">完整明细</button>
          <button type="button" id="aa-poster-concise" aria-pressed="${ui.posterConcise}">仅转账方案</button>
        </div>
        <div class="aa-poster-stage">
          <canvas id="aa-poster-canvas" class="aa-poster-canvas" width="${W}" height="960" aria-label="共享账本 AA 结算单"></canvas>
        </div>
        <div class="aa-poster-actions">
          <button type="button" class="aa-soft-pill is-lg" id="aa-poster-save">保存到相册</button>
          <button type="button" class="aa-slim-cta" id="aa-poster-share">系统分享</button>
        </div>
      </div>`;

    const canvas = el('aa-poster-canvas');
    const draw = () => {
      const transfers = (Array.isArray(data.transfers) ? data.transfers : []).slice(0, 6);
      const balances = (Array.isArray(data.balances) ? data.balances : []).slice(0, 8);
      let H = 358 + (transfers.length ? transfers.length * 106 : 96);
      if (!ui.posterConcise) {
        H += 64 + (balances.length ? balances.length * 92 : 84);
      }
      H = Math.max(660, H + 150);
      canvas.width = W;
      canvas.height = H;

      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FFFBF7';
      ctx.fillRect(0, 0, W, H);
      roundRectBox(ctx, 44, 44, W - 88, H - 88, 36, '#FFFDFB', '#FFE4DE', 3);
      roundRectBox(ctx, 46, 46, W - 92, 232, 34, '#FFF3EE', null);

      ctx.fillStyle = '#EA5E44';
      ctx.font = `700 28px ${FONT}`;
      ctx.fillText('77记账 · SHARED AA SETTLEMENT', 92, 118);
      ctx.fillStyle = '#221B18';
      ctx.font = `800 52px ${FONT}`;
      ctx.fillText(`${data.bookName || 'AA 账本'} 结清清单`, 92, 188);
      ctx.fillStyle = '#5E534D';
      ctx.font = `600 29px ${FONT}`;
      const extraParts = [];
      if (Number(data.refundTotalCents || 0) > 0) extraParts.push(`已扣退 ${fmtSubYuan(data.refundTotalCents)}`);
      if (Number(data.settledTotalCents || 0) > 0) extraParts.push(`已平账 ${fmtSubYuan(data.settledTotalCents)}`);
      const subTail = extraParts.length ? ` · ${extraParts.join(' · ')}` : '';
      ctx.fillText(`${data.month ? `${data.month} 月度` : '累计全期'} · ${Number(data.billCount || 0)} 笔 · 共 ${fmtYuan(data.totalExpenseCents)}${subTail}`, 92, 240);

      let y = 336;
      ctx.fillStyle = '#221B18';
      ctx.font = `700 34px ${FONT}`;
      ctx.fillText('最少转账结清方案', 92, y);
      y += 30;
      if (!transfers.length) {
        roundRectBox(ctx, 92, y, W - 184, 78, 22, '#EDF7F2', '#CBE8D9', 1.5);
        ctx.fillStyle = '#237855';
        ctx.font = `700 31px ${FONT}`;
        ctx.fillText('成员收支已全部平账，无需转账', 124, y + 49);
        y += 96;
      } else {
        transfers.forEach(t => {
          roundRectBox(ctx, 92, y, W - 184, 90, 22, '#FFFFFF', '#F2EAE5', 2);
          ctx.fillStyle = '#221B18';
          ctx.font = `700 33px ${FONT}`;
          ctx.fillText(`@${t.fromMember}  →  @${t.toMember}`, 124, y + 56);
          ctx.fillStyle = '#EA5E44';
          ctx.textAlign = 'right';
          ctx.fillText(fmtYuan(t.amountCents), W - 124, y + 56);
          ctx.textAlign = 'left';
          y += 106;
        });
      }

      if (!ui.posterConcise) {
        y += 28;
        ctx.fillStyle = '#221B18';
        ctx.font = `700 34px ${FONT}`;
        ctx.fillText('成员垫付与分摊核算', 92, y);
        y += 30;
        balances.forEach(b => {
          const net = Number(b.netCents || 0);
          roundRectBox(ctx, 92, y, W - 184, 78, 20, '#FFFFFF', '#F2EAE5', 1.5);
          ctx.fillStyle = '#221B18';
          ctx.font = `600 30px ${FONT}`;
          ctx.fillText(`@${b.member}  净付 ${fmtYuan(b.paidCents)} / 应摊 ${fmtYuan(b.shouldPayCents)}`, 120, y + 49);
          ctx.textAlign = 'right';
          ctx.font = `700 30px ${FONT}`;
          ctx.fillStyle = net >= 0 ? '#237855' : '#EA5E44';
          ctx.fillText(net >= 0 ? `+${fmtYuan(net)}` : fmtYuan(net), W - 120, y + 49);
          ctx.textAlign = 'left';
          y += 92;
        });
      }

      ctx.fillStyle = '#8C8079';
      ctx.font = `600 26px ${FONT}`;
      ctx.fillText('77记账 · 把日子记在一起', 92, H - 84);
    };
    draw();

    el('aa-poster-full').onclick = () => {
      ui.posterConcise = false;
      el('aa-poster-full').setAttribute('aria-pressed', 'true');
      el('aa-poster-concise').setAttribute('aria-pressed', 'false');
      draw();
    };
    el('aa-poster-concise').onclick = () => {
      ui.posterConcise = true;
      el('aa-poster-full').setAttribute('aria-pressed', 'false');
      el('aa-poster-concise').setAttribute('aria-pressed', 'true');
      draw();
    };
    const exportCard = action => {
      const b = window.LedgerNative;
      if (!b?.exportPosterCard) {
        toast('请在 Android 应用中保存长图');
        return;
      }
      const res = callJson('exportPosterCard', JSON.stringify({
        action,
        tag: 'aa-settlement',
        base64Png: canvas.toDataURL('image/png'),
      }));
      if (!res?.ok) toast(res?.error || '导出失败');
      else if (action === 'save') toast('AA 结算长图已保存到相册');
    };
    el('aa-poster-save').onclick = () => exportCard('save');
    el('aa-poster-share').onclick = () => exportCard('share');
  }

  function render(focusTitle = false) {
    const body = el('shared-aa-body');
    if (!body) return false;
    bindChrome();

    if (ui.view === 'poster') {
      renderPosterView(body);
      if (focusTitle) el('shared-aa-title')?.focus({ preventScroll: true });
      return true;
    }

    const data = callJson('ledgerBooks', currentMonthIso());
    if (!data?.ok) {
      if (ui.view === 'join') {
        renderJoinView(body);
      } else if (ui.view === 'create') {
        renderCreateView(body, null);
      } else {
        renderError(body, data?.error || '无法连接多人AA服务');
      }
      if (focusTitle) el('shared-aa-title')?.focus({ preventScroll: true });
      return true;
    }

    const aaBooks = (data.books || []).filter(isAaBook);
    if (ui.view === 'join') {
      renderJoinView(body);
    } else if (ui.view === 'create') {
      renderCreateView(body, data);
    } else if (ui.view === 'import') {
      renderImportView(body, data, aaBooks);
    } else if (!aaBooks.length) {
      renderEmptyHub(body);
    } else {
      renderPopulatedHub(body, data, aaBooks);
    }

    if (focusTitle) el('shared-aa-title')?.focus({ preventScroll: true });
    return true;
  }

  function refresh() {
    if (typeof page === 'string' && page === 'shared-aa') {
      render();
    }
  }

  return {
    open,
    openJoin,
    openCreate,
    openBook,
    back,
    state,
    restore,
    refresh,
  };
})();

window.ThemeTwoManualAA = (() => {
  const mState = {
    bookUid: '',
    direction: 'expense',
    payer: '',
    excluded: false,
    splitMembers: [],
  };

  function el(id) { return document.getElementById(id); }
  function esc(v) {
    if (typeof window.escapeText === 'function') return window.escapeText(v);
    return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function currentMonthIso() {
    try {
      if (typeof window.localMonth === 'function') return window.localMonth(Date.now());
      if (typeof month === 'string' && /^\d{4}-\d{2}$/.test(month)) return month;
    } catch (_) {}
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }
  function readBooks() {
    const b = window.LedgerNative;
    if (!b || typeof b.ledgerBooks !== 'function') return null;
    try { return JSON.parse(b.ledgerBooks(currentMonthIso())); } catch (_) { return null; }
  }
  function readSelf() {
    try { return JSON.parse(window.LedgerNative?.cloudState?.() || '{}')?.username || ''; } catch (_) { return ''; }
  }

  function sync(direction = 'expense', reset = false) {
    const bar = el('manual-aa-bar');
    if (!bar) return;
    const data = readBooks();
    const book = data?.ok && Array.isArray(data.books)
      ? data.books.find(b => b.uid && b.uid === data.activeBookUid)
      : null;
    const isAa = !!(book?.shared?.isShared || book?.aa?.enabled);
    if (!isAa) {
      bar.hidden = true;
      bar.innerHTML = '';
      mState.bookUid = '';
      return;
    }
    const members = (book.aa?.allMembers?.length
      ? book.aa.allMembers
      : (book.shared?.members || []).map(m => m.username)).filter(Boolean);
    if (!members.length) {
      bar.hidden = true;
      bar.innerHTML = '';
      mState.bookUid = '';
      return;
    }
    const cloudUser = readSelf();
    const defaultPayer = (cloudUser && members.includes(cloudUser))
      ? cloudUser
      : (book.aa?.selfAlias && members.includes(book.aa.selfAlias) ? book.aa.selfAlias : members[0]);

    if (reset || mState.bookUid !== book.uid) {
      mState.bookUid = book.uid;
      mState.payer = defaultPayer;
      mState.excluded = false;
      mState.splitMembers = [];
    } else {
      if (!members.includes(mState.payer)) mState.payer = defaultPayer;
      mState.splitMembers = mState.splitMembers.filter(m => members.includes(m));
    }
    mState.direction = direction === 'income' ? 'income' : 'expense';
    if (mState.direction === 'income') mState.excluded = false;

    const isInc = mState.direction === 'income';
    const isAll = !mState.excluded && mState.splitMembers.length === 0;
    bar.hidden = false;
    bar.innerHTML = `
      <div class="manual-aa-row">
        <span class="manual-aa-label">${isInc ? '收款' : '垫付'}</span>
        <div class="manual-aa-pills" role="group" aria-label="${isInc ? '收款成员' : '垫付成员'}">
          ${members.map(m => `<button type="button" class="manual-aa-pill" data-manual-aa-payer="${esc(m)}" aria-pressed="${m === mState.payer}">@${esc(m)}</button>`).join('')}
        </div>
      </div>
      <div class="manual-aa-row">
        <span class="manual-aa-label">${isInc ? '冲抵' : '分摊'}</span>
        <div class="manual-aa-pills" role="group" aria-label="参与分摊对象">
          <button type="button" class="manual-aa-pill" data-manual-aa-split="all" aria-pressed="${isAll}">全员均摊</button>
          ${members.map(m => `<button type="button" class="manual-aa-pill" data-manual-aa-split="member" data-aa-member="${esc(m)}" aria-pressed="${!mState.excluded && mState.splitMembers.includes(m)}">@${esc(m)}</button>`).join('')}
          ${!isInc ? `<button type="button" class="manual-aa-pill is-muted" data-manual-aa-split="excluded" aria-pressed="${mState.excluded}">个人自费</button>` : ''}
        </div>
      </div>`;

    bar.querySelectorAll('[data-manual-aa-payer]').forEach(btn => {
      btn.onclick = () => {
        mState.payer = btn.dataset.manualAaPayer || defaultPayer;
        sync(mState.direction, false);
      };
    });
    bar.querySelectorAll('[data-manual-aa-split]').forEach(btn => {
      btn.onclick = () => {
        const kind = btn.dataset.manualAaSplit;
        if (kind === 'all') {
          mState.excluded = false;
          mState.splitMembers = [];
        } else if (kind === 'excluded') {
          mState.excluded = true;
        } else {
          const m = btn.dataset.aaMember;
          const set = new Set(mState.splitMembers);
          if (set.has(m)) set.delete(m);
          else set.add(m);
          mState.excluded = false;
          mState.splitMembers = Array.from(set);
        }
        sync(mState.direction, false);
      };
    });
    window.syncManualThemeTwoChrome?.();
  }

  function draft(direction = 'expense') {
    const bar = el('manual-aa-bar');
    if (!mState.bookUid || !bar || bar.hidden) return null;
    if (direction === 'income') {
      return {
        kind: 'REFUND',
        payer: mState.payer || null,
        mode: 'EQUAL',
        members: [...mState.splitMembers],
      };
    }
    if (mState.excluded) {
      return {
        kind: 'EXCLUDED',
        payer: mState.payer || null,
        mode: 'EQUAL',
        members: [],
      };
    }
    return {
      kind: 'EXPENSE',
      payer: mState.payer || null,
      mode: 'EQUAL',
      members: [...mState.splitMembers],
    };
  }

  return { sync, draft };
})();
