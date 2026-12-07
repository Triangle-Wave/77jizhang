'use strict';

function themeTwoWishSavingsPage(assets) {
  const backIcon = `<svg class="budget-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m5.3 2.5 5.3 5.5-5.3 5.5" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  return `
  <section id="wish-savings" class="screen app wish-savings-page" aria-labelledby="ws-title">
    <header class="ws-header">
      <button type="button" id="ws-back-btn" class="ws-back-btn" aria-label="返回">${backIcon}</button>
      <h1 id="ws-title" tabindex="-1">心愿储蓄</h1>
      <div class="ws-head-actions" id="ws-head-actions"></div>
    </header>
    <div id="ws-body" class="ws-body"></div>
  </section>`;
}

window.ThemeTwoWishSavings = (() => {
  const ICON_META = {
    pig: { label: '存钱罐', sticker: 'savings', tone: 'butter', coverImg: '', baseIcon: 'pig' },
    travel: { label: '旅行', sticker: 'travel-route', tone: 'sky', baseIcon: 'travel' },
    camera: { label: '影像', sticker: 'photography', tone: 'mint', coverImg: 'wish-camera-cover.webp', baseIcon: 'camera' },
    gift: { label: '礼物', sticker: 'gift', tone: 'peach', baseIcon: 'gift' },
    laptop: { label: '数码', sticker: 'office', tone: 'lavender', baseIcon: 'laptop' },
    camping: { label: '露营', sticker: 'camping', tone: 'mint', baseIcon: 'travel' },
    pet: { label: '萌宠', sticker: 'pet', tone: 'butter', baseIcon: 'gift' },
    beauty: { label: '美妆', sticker: 'beauty', tone: 'peach', baseIcon: 'gift' },
    housing: { label: '小家', sticker: 'housing', tone: 'butter', baseIcon: 'pig' },
    bicycle: { label: '骑行', sticker: 'bicycle', tone: 'mint', baseIcon: 'travel' },
  };

  const WISH_STYLE_STORAGE_KEY = 't2.wishStyle.v1';

  function readWishStyleStore() {
    try {
      const raw = localStorage.getItem(WISH_STYLE_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function writeWishStyleStore(store) {
    try {
      localStorage.setItem(WISH_STYLE_STORAGE_KEY, JSON.stringify(store));
    } catch (_) {}
  }

  function wishStyleKey(book, goalId) {
    return `${book || 'default'}::${Number(goalId || 0)}`;
  }

  function getSavedWishStyle(book, goalId) {
    if (!goalId) return null;
    const store = readWishStyleStore();
    return store[wishStyleKey(book, goalId)] || null;
  }

  function saveWishStyle(book, goalId, style) {
    if (!goalId) return;
    const store = readWishStyleStore();
    store[wishStyleKey(book, goalId)] = style;
    writeWishStyleStore(store);
  }

  function resolveGoalVisual(book, goal) {
    const base = ICON_META[goal?.icon] || ICON_META.pig;
    const custom = goal?.id ? getSavedWishStyle(book, goal.id) : null;
    if (!custom) {
      return {
        stickerKey: ICON_META[goal?.icon] ? goal.icon : 'pig',
        label: base.label,
        sticker: base.sticker,
        tone: base.tone,
        coverSrc: base.coverImg ? `${assetsRoot()}${base.coverImg}` : '',
        motto: '',
        preferredAccountId: 0,
      };
    }
    const sm = ICON_META[custom.stickerKey] || base;
    let coverSrc = '';
    if (custom.coverKind === 'album' && custom.coverVal) {
      coverSrc = `https://appassets.androidplatform.net/wish-photo/${custom.coverVal}`;
    } else if (custom.coverKind === 'preset' && custom.coverVal) {
      coverSrc = `${assetsRoot()}${custom.coverVal}`;
    }
    return {
      stickerKey: ICON_META[custom.stickerKey] ? custom.stickerKey : (ICON_META[goal?.icon] ? goal.icon : 'pig'),
      label: sm.label,
      sticker: sm.sticker,
      tone: ['butter', 'sky', 'mint', 'peach', 'lavender'].includes(custom.tone) ? custom.tone : sm.tone,
      coverSrc,
      motto: String(custom.motto || '').trim(),
      preferredAccountId: Number(custom.preferredAccountId || 0),
    };
  }

  const INSPIRATION_PRESETS = [
    { icon: 'travel', name: '秋日旅行基金', tag: '旅行基金' },
    { icon: 'camera', name: '相机镜头基金', tag: '影像装备' },
    { icon: 'gift', name: '纪念日礼物', tag: '纪念礼物' },
    { icon: 'pig', name: '安心应急金罐', tag: '安心小金库' },
  ];

  const RECORD_META = {
    DEPOSIT: { title: '存入一笔', mark: '+', tone: 'peach' },
    WITHDRAW: { title: '应急转出', mark: '−', tone: 'neutral' },
    TRANSFER_IN: { title: '结转并入', mark: '⇄', tone: 'lavender' },
    TRANSFER_OUT: { title: '终止结转', mark: '⇄', tone: 'neutral' },
  };

  const ui = {
    view: 'overview',      // overview | detail
    tab: 'active',         // active | archive
    activeFilter: 'all',   // all | ready | fixed
    archiveFilter: 'ALL',  // ALL | FULFILLED | TERMINATED
    goalId: 0,
    returnPage: 'home',
    enteredFromOverview: false,
    book: '',
    detailUpdatedAt: null,
    movements: [],
    movementsHasMore: false,
    movementsOffset: 0,
    movementsLoading: false,
    movementsError: '',
    archiveData: null,
    archiveRows: [],
    archiveHasMore: false,
    archiveCursor: null,
    archiveError: '',
    archiveLoading: false,
  };

  let eventsBound = false;

  function el(id) { return document.getElementById(id); }
  function assetsRoot() { return window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/'; }

  function currentPageId() {
    if (typeof page !== 'undefined') return page;
    return window.page || '';
  }

  function nativeBridge() {
    if (typeof native !== 'undefined' && native) return native;
    return window.LedgerNative;
  }

  function getStatsError() {
    if (typeof statsSnapshotError === 'string') return statsSnapshotError;
    return typeof window.statsSnapshotError === 'string' ? window.statsSnapshotError : '';
  }

  function esc(val) {
    const fn = typeof escapeText === 'function' ? escapeText : window.escapeText;
    if (typeof fn === 'function') return fn(val);
    return String(val ?? '').replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function fmtMoney(cents) {
    const abs = Math.abs(Number(cents || 0));
    const fn = typeof money === 'function' ? money : window.money;
    if (typeof fn === 'function') return fn(abs);
    return (abs / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function fmtCompact(cents) {
    const n = Number(cents || 0);
    const prefix = n < 0 ? '−' : '';
    const fn = typeof planCurrency === 'function' ? planCurrency : window.planCurrency;
    if (typeof fn === 'function') {
      return prefix + fn(Math.abs(n));
    }
    return `${prefix}¥${fmtMoney(n).replace(/\.00$/, '')}`;
  }

  function fmtFull(cents) {
    const n = Number(cents || 0);
    return `${n < 0 ? '−' : ''}¥${fmtMoney(n)}`;
  }

  function fmtSplitHtml(cents) {
    const abs = Math.abs(Number(cents || 0));
    const full = fmtMoney(abs);
    const dot = full.indexOf('.');
    const intPart = dot >= 0 ? full.slice(0, dot) : full;
    const decPart = dot >= 0 ? full.slice(dot) : '';
    const sign = Number(cents || 0) < 0 ? '−' : '';
    return `<span class="ws-fig-sym">${sign}¥</span><span class="ws-fig-int">${esc(intPart)}</span>${decPart ? `<span class="ws-fig-dec">${esc(decPart)}</span>` : ''}`;
  }

  function formatDate(ms) {
    if (!ms) return '';
    const fn = typeof localTime === 'function' ? localTime : window.localTime;
    if (typeof fn === 'function') return fn(Number(ms)).slice(0, 10);
    const d = new Date(Number(ms));
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function chevronSvg(cls = '') {
    return `<svg class="budget-icon${cls ? ' ' + cls : ''}" viewBox="0 0 16 16" aria-hidden="true"><path d="m5.3 2.5 5.3 5.5-5.3 5.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }

  function iconMeta(icon) {
    return ICON_META[icon] || ICON_META.pig;
  }

  function stickerImg(icon, extraClass = '') {
    const meta = iconMeta(icon);
    return `<img class="ws-sticker${extraClass ? ' ' + extraClass : ''}" src="${assetsRoot()}category-icons/${meta.sticker}.png" alt="" decoding="async" draggable="false">`;
  }

  function getPlansSafe() {
    try {
      if (getStatsError()) return null;
      const po = typeof planOverview === 'function' ? planOverview : window.planOverview;
      const lv = typeof ledgerView !== 'undefined' ? ledgerView : window.ledgerView;
      const plans = typeof po === 'function' ? po() : lv?.summary?.plans;
      return plans && Array.isArray(plans.goals) ? plans : null;
    } catch (_) {
      return null;
    }
  }

  function getBookName() {
    try {
      if (window.LedgerBooks?.activeBookName) return window.LedgerBooks.activeBookName();
      return window.__ledgerBookSnapshot?.activeBookName || '日常账本';
    } catch (_) {
      return '日常账本';
    }
  }

  function getAccountsSafe() {
    try {
      const list = typeof accounts !== 'undefined' ? accounts : window.accounts;
      return Array.isArray(list) ? list : [];
    } catch (_) {
      return [];
    }
  }

  function bucketSavedCents(bucket) {
    return Number(bucket?.saved ?? bucket?.amountCents ?? 0);
  }

  function summarizeEarmarks(plans) {
    const goals = plans?.goals || [];
    const accountList = getAccountsSafe();
    const assetByUid = new Map(
      accountList.filter(a => a.type === 'ASSET').map(a => [a.uid, a])
    );
    const byUid = new Map();
    let totalLockedCents = 0;
    let totalUnlinkedCents = 0;

    for (const g of goals) {
      for (const b of (g.buckets || [])) {
        const cents = bucketSavedCents(b);
        if (cents <= 0) continue;
        if (!b.accountUid) {
          totalUnlinkedCents += cents;
          continue;
        }
        totalLockedCents += cents;
        const acc = assetByUid.get(b.accountUid);
        const prev = byUid.get(b.accountUid) || {
          uid: b.accountUid,
          name: b.accountName || acc?.name || '已关联资产',
          kind: acc?.kind || 'bank',
          balanceCents: acc ? Number(acc.amountCents || 0) : null,
          earmarkedCents: acc ? Number(acc.earmarkedCents ?? 0) : 0,
          wishTotalCents: 0,
          wishes: [],
        };
        prev.wishTotalCents += cents;
        prev.wishes.push({ id: g.id, name: g.name, icon: g.icon, cents });
        byUid.set(b.accountUid, prev);
      }
    }

    const items = Array.from(byUid.values()).sort((a, b) => b.wishTotalCents - a.wishTotalCents);
    const deficitCount = items.filter(it => it.balanceCents !== null && it.balanceCents < Math.max(it.wishTotalCents, it.earmarkedCents)).length;
    return {
      items,
      totalLockedCents,
      totalUnlinkedCents,
      accountCount: items.length,
      deficitCount,
    };
  }

  function findNextFixedGoal(plans) {
    const pendingFixed = (plans?.goals || []).filter(
      g => g.mode === 'FIXED' && Number(g.saved || 0) < Number(g.target || 0) && Number(g.installmentAmount || 0) > 0
    );
    if (!pendingFixed.length) return null;
    const todayDay = new Date().getDate();
    return [...pendingFixed].sort((a, b) => {
      const da = Number(a.installmentDay || 1);
      const db = Number(b.installmentDay || 1);
      const distA = da >= todayDay ? da - todayDay : da + 31 - todayDay;
      const distB = db >= todayDay ? db - todayDay : db + 31 - todayDay;
      return distA - distB;
    })[0];
  }

  function wishForecastText(goal) {
    const remaining = Math.max(0, Number(goal.target || 0) - Number(goal.saved || 0));
    if (remaining === 0) return '已满额';
    if (goal.mode === 'FIXED' && Number(goal.installmentAmount || 0) > 0) {
      return `约 ${Math.ceil(remaining / Number(goal.installmentAmount))} 个月`;
    }
    if (goal.targetDate) return goal.targetDate;
    return '自由节奏';
  }

  function resetBookData(book) {
    ui.book = book;
    ui.activeFilter = 'all';
    ui.archiveFilter = 'ALL';
    ui.detailUpdatedAt = null;
    ui.movements = [];
    ui.movementsHasMore = false;
    ui.movementsOffset = 0;
    ui.movementsError = '';
    ui.archiveData = null;
    ui.archiveRows = [];
    ui.archiveHasMore = false;
    ui.archiveCursor = null;
    ui.archiveError = '';
  }

  function loadMovements(reset = true) {
    if (!ui.goalId || !ui.book) return;
    const bridge = nativeBridge();
    if (!bridge?.planMovements) {
      ui.movementsError = '请在 Android 应用内查看存取流水';
      render();
      return;
    }
    const offset = reset ? 0 : ui.movementsOffset;
    try {
      const res = JSON.parse(bridge.planMovements(ui.book, ui.goalId, offset));
      if (!res?.ok) throw Error(res?.error || '存取记录读取失败');
      const rows = Array.isArray(res.rows) ? res.rows : [];
      ui.movementsError = '';
      ui.movements = reset ? rows : [...ui.movements, ...rows];
      ui.movementsOffset = ui.movements.length;
      ui.movementsHasMore = Boolean(res.hasMore);
    } catch (err) {
      ui.movementsError = err?.message || '存取记录读取失败';
    }
    render();
  }

  function loadArchive(reset = true) {
    if (!ui.book) return;
    const bridge = nativeBridge();
    if (!bridge?.wishArchive) {
      ui.archiveError = '请在 Android 应用内查看圆梦记录';
      render();
      return;
    }
    const cursor = reset ? null : ui.archiveCursor;
    if (reset) {
      ui.archiveRows = [];
      ui.archiveCursor = null;
    }
    try {
      const res = JSON.parse(bridge.wishArchive(ui.book, ui.archiveFilter, cursor?.at || 0, cursor?.id || 0));
      if (!res?.ok) throw Error(res?.error || '历史心愿读取失败');
      const rows = Array.isArray(res.rows) ? res.rows : [];
      ui.archiveError = '';
      ui.archiveData = res;
      ui.archiveRows = reset ? rows : [...ui.archiveRows, ...rows];
      ui.archiveHasMore = Boolean(res.hasMore);
      if (rows.length) ui.archiveCursor = rows[rows.length - 1];
    } catch (err) {
      ui.archiveError = err?.message || '历史心愿读取失败';
    }
    render();
  }

  function openPhotoViewer(src, title) {
    if (typeof window.showSheet !== 'function') return;
    window.showSheet(title || '圆梦留念照', `
      <img class="capture-full" src="${esc(src)}" alt="圆梦留念照" decoding="async">
      <p class="sheet-copy" style="margin-top:.55rem;">留住圆梦那一刻的美好记忆。</p>
    `, 'wish-photo-view');
    const sheet = el('sheet');
    if (sheet) sheet.classList.add('capture-viewer');
  }

  function openEarmarkSheet(plans) {
    if (typeof window.showSheet !== 'function') return;
    const earmarks = summarizeEarmarks(plans);
    const body = earmarks.items.length ? `
      <div class="ws-vault-sheet">
        <div class="ws-vault-summary">
          <div><span>专款锁卡总额</span><strong class="is-accent">${esc(fmtFull(earmarks.totalLockedCents))}</strong></div>
          <div><span>未绑卡进度</span><strong>${esc(fmtFull(earmarks.totalUnlinkedCents))}</strong></div>
        </div>
        <div class="ws-vault-list">
          ${earmarks.items.map(item => {
            const short = item.balanceCents !== null && item.balanceCents < Math.max(item.wishTotalCents, item.earmarkedCents);
            const free = item.balanceCents !== null ? item.balanceCents - Math.max(item.wishTotalCents, item.earmarkedCents) : null;
            return `
              <div class="ws-vault-row">
                <div class="ws-vault-row-head">
                  <strong>${esc(item.name)}</strong>
                  <span class="ws-vault-locked">专款 ${esc(fmtFull(item.wishTotalCents))}</span>
                </div>
                <div class="ws-vault-row-meta">
                  <span>${item.balanceCents !== null ? `账户余额 ${esc(fmtFull(item.balanceCents))} · 可支配 ${esc(fmtFull(free))}` : '余额以资产页为准'}</span>
                  ${short ? '<span class="ws-tag is-danger">余额低于专款</span>' : ''}
                </div>
                <div class="ws-vault-wishes">
                  ${item.wishes.map(w => `<span class="ws-vault-chip">${esc(w.name)} · ${esc(fmtCompact(w.cents))}</span>`).join('')}
                </div>
              </div>`;
          }).join('')}
        </div>
        <div class="sheet-actions">
          <button type="button" onclick="closeSheet()">关闭</button>
          <button type="button" class="primary" id="ws-vault-go-assets">查看我的资产</button>
        </div>
      </div>
    ` : `
      <div class="ws-vault-sheet">
        <p class="sheet-copy">当前心愿储蓄尚未关联具体银行卡或钱包账户（仅记录攒钱进度）。在「存入一笔」时选择资产账户，即可自动锁定专款、防止误花。</p>
        <div class="sheet-actions">
          <button type="button" class="primary" onclick="closeSheet()">知道了</button>
        </div>
      </div>
    `;
    window.showSheet('专款锁卡分布', body, 'wish-vault');
    el('ws-vault-go-assets')?.addEventListener('click', () => {
      window.closeSheet?.(false);
      window.go?.('assets');
    });
  }

  function openGoalMenu(goal) {
    if (!goal || typeof window.showSheet !== 'function') return;
    const ready = Number(goal.saved || 0) >= Number(goal.target || 0);
    const menu = [
      ['edit', '编辑心愿', () => window.editGoal?.(goal)],
      ['pin', goal.isPinned ? '取消置顶' : '置顶心愿', () => window.pinWish?.(goal)],
      [ready ? 'deposit' : 'fulfill', ready ? '继续存钱' : '提前达成拔草', () => ready ? window.depositToGoal?.(goal) : window.fulfillWish?.(goal)],
      ['end', '终止心愿', () => window.terminateWish?.(goal)],
    ];
    window.showSheet('心愿操作', window.LedgerThemes.overlay('wish-actions', {
      menu,
      planChevron: chevronSvg(),
    }), 'wish-actions-menu');
    const sheet = el('sheet');
    if (sheet && ui.book) sheet.dataset.planBook = ui.book;
    for (const [key, , invoke] of menu) {
      const btn = el('goal-' + key);
      if (btn) btn.onclick = invoke;
    }
  }

  function renderHeader(plans) {
    const titleEl = el('ws-title');
    const actsEl = el('ws-head-actions');
    if (!titleEl || !actsEl) return;

    const goal = ui.view === 'detail' ? (plans?.goals || []).find(g => g.id === ui.goalId) : null;
    if (ui.view === 'detail' && goal) {
      titleEl.textContent = '心愿详情';
      actsEl.innerHTML = `
        <button type="button" class="ws-head-pill is-soft" data-ws-action="edit-goal">编辑</button>
        <button type="button" class="ws-head-icon" data-ws-action="goal-menu" aria-label="更多操作" aria-haspopup="dialog"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="3.5" cy="8" r="1.25" fill="currentColor"/><circle cx="8" cy="8" r="1.25" fill="currentColor"/><circle cx="12.5" cy="8" r="1.25" fill="currentColor"/></svg></button>
      `;
    } else {
      titleEl.textContent = titleEl.dataset.listTitle || '心愿储蓄';
      actsEl.innerHTML = `
        <button type="button" class="ws-head-pill" data-ws-action="new-wish">＋ 许愿</button>
      `;
    }
  }

  function renderOverviewActive(plans) {
    const goals = plans.goals || [];
    const totalSaved = Number(plans.totalActiveSavedCents || 0);
    const totalTarget = goals.reduce((s, g) => s + Number(g.target || 0), 0);
    const overallPct = totalTarget > 0 ? Math.min(100, LedgerThemes.roundWishPercent(totalSaved * 100 / totalTarget)) : 0;
    const readyGoals = goals.filter(g => Number(g.saved || 0) >= Number(g.target || 0));
    const fixedGoals = goals.filter(g => g.mode === 'FIXED');
    const monthlyFixed = fixedGoals.reduce((s, g) => s + Number(g.installmentAmount || 0), 0);
    const earmarks = summarizeEarmarks(plans);
    const archivedCount = Number(plans.archivedCount || 0);

    let filter = ui.activeFilter;
    if (filter === 'ready' && !readyGoals.length) filter = 'all';
    if (filter === 'fixed' && !fixedGoals.length) filter = 'all';
    ui.activeFilter = filter;

    const visibleGoals = goals.filter(g => {
      if (filter === 'ready') return Number(g.saved || 0) >= Number(g.target || 0);
      if (filter === 'fixed') return g.mode === 'FIXED';
      return true;
    });

    const showFilters = goals.length >= 2 && (readyGoals.length > 0 || fixedGoals.length > 0);
    const nextFixed = findNextFixedGoal(plans);
    const bookLabel = getBookName();
    const isLongAmt = fmtFull(totalSaved).length >= 10;

    let footRightHtml = '';
    if (monthlyFixed > 0) {
      footRightHtml = `
        <button type="button" class="ws-foot-cell" data-ws-action="filter-fixed">
          <span class="ws-foot-label">定额计划</span>
          <strong class="ws-foot-val">${esc(fmtCompact(monthlyFixed))}/月 ${chevronSvg('ws-foot-arrow')}</strong>
        </button>`;
    } else if (readyGoals.length > 0) {
      footRightHtml = `
        <button type="button" class="ws-foot-cell" data-ws-action="filter-ready">
          <span class="ws-foot-label">可圆梦心愿</span>
          <strong class="ws-foot-val is-mint">${readyGoals.length} 个待拔草 ${chevronSvg('ws-foot-arrow')}</strong>
        </button>`;
    } else {
      footRightHtml = `
        <button type="button" class="ws-foot-cell" data-ws-action="tab-archive">
          <span class="ws-foot-label">圆梦纪念馆</span>
          <strong class="ws-foot-val">${archivedCount} 个记录 ${chevronSvg('ws-foot-arrow')}</strong>
        </button>`;
    }

    let galleryHtml = '';
    if (!goals.length) {
      galleryHtml = `
        <div class="ws-empty">
          <div class="ws-empty-emblem">${stickerImg('pig')}</div>
          <h3>种下第一个小心愿</h3>
          <p>把期待的好物与计划放进心愿罐，每份克制都会温柔回响</p>
          <div class="ws-inspire-chips">
            ${INSPIRATION_PRESETS.map((p, idx) => `
              <button type="button" class="ws-inspire-chip" data-ws-preset="${idx}">${stickerImg(p.icon, 'ws-chip-icon')}<span>${esc(p.tag)}</span></button>
            `).join('')}
          </div>
          <button type="button" class="ws-empty-cta" data-ws-action="new-wish">许下第一个心愿</button>
        </div>`;
    } else if (visibleGoals.length === 1) {
      const g = visibleGoals[0];
      const saved = Number(g.saved || 0);
      const target = Math.max(1, Number(g.target || 1));
      const ready = saved >= target;
      const pct = ready ? 100 : Math.min(99, Math.floor(saved * 100 / target));
      const vis = resolveGoalVisual(ui.book, g);
      const linked = (g.buckets || []).filter(b => b.accountUid && bucketSavedCents(b) > 0);
      const subText = g.mode === 'FIXED'
        ? `每月 ${g.installmentDay} 日 · 定额 ${fmtCompact(g.installmentAmount)}`
        : (linked.length === 1 && linked[0].accountName ? `存放于 ${linked[0].accountName}` : (vis.motto || `已坚持 ${g.activeDays} 天`));

      galleryHtml = `
        <article class="ws-spotlight" data-tone="${vis.tone}">
          <button type="button" class="ws-spotlight-open" data-ws-goal="${g.id}">
            <div class="ws-spotlight-art${vis.coverSrc ? ' is-photo' : ''}" data-tone="${vis.tone}">
              ${vis.coverSrc
                ? `<img src="${esc(vis.coverSrc)}" alt="" decoding="async" draggable="false">`
                : stickerImg(vis.stickerKey)}
            </div>
            <div class="ws-spotlight-copy">
              <div class="ws-spotlight-title">
                <h3>${esc(g.name)}</h3>
                ${ready ? '<span class="ws-badge is-mint">可圆梦 ✓</span>' : (g.isPinned ? '<span class="ws-badge is-peach">置顶</span>' : (g.mode === 'FIXED' ? '<span class="ws-badge is-sky">定额</span>' : ''))}
              </div>
              <div class="ws-spotlight-amt">
                <strong>${esc(fmtCompact(saved))}</strong>
                <span>/ ${esc(fmtCompact(target))}</span>
              </div>
              <div class="ws-bar-row">
                <span class="ws-track" aria-hidden="true"><i class="ws-fill${ready ? ' is-mint' : ''}" style="width:${pct}%"></i></span>
                <b class="ws-pct${ready ? ' is-mint' : ''}">${pct}%</b>
              </div>
              <p class="ws-spotlight-meta">${esc(subText)}</p>
            </div>
          </button>
          <button type="button" class="ws-card-cta${ready ? ' is-mint' : ''}" data-ws-cta="${ready ? 'fulfill' : 'deposit'}" data-ws-goal-id="${g.id}">
            ${ready ? '去圆梦' : '存一笔'}
          </button>
        </article>`;
    } else {
      galleryHtml = `
        <div class="ws-gallery">
          ${visibleGoals.map(g => {
            const saved = Number(g.saved || 0);
            const target = Math.max(1, Number(g.target || 1));
            const ready = saved >= target;
            const pct = ready ? 100 : Math.min(99, Math.floor(saved * 100 / target));
            const vis = resolveGoalVisual(ui.book, g);
            const linked = (g.buckets || []).filter(b => b.accountUid && bucketSavedCents(b) > 0);
            const badge = ready
              ? '<span class="ws-cover-tag is-mint">可圆梦</span>'
              : g.isPinned
                ? '<span class="ws-cover-tag is-peach">置顶</span>'
                : g.mode === 'FIXED'
                  ? '<span class="ws-cover-tag is-sky">定额</span>'
                  : '';
            const inlineBadge = ready
              ? '<span class="ws-card-inline-tag is-mint">可圆梦</span>'
              : g.isPinned
                ? '<span class="ws-card-inline-tag is-peach">置顶</span>'
                : g.mode === 'FIXED'
                  ? '<span class="ws-card-inline-tag is-sky">定额</span>'
                  : '';
            const detailLine = ready
              ? `历时 ${g.activeDays} 天 · 可拔草`
              : g.mode === 'FIXED'
                ? `每月${g.installmentDay}日 ${fmtCompact(g.installmentAmount)}`
                : (linked.length === 1 && linked[0].accountName ? linked[0].accountName : (vis.motto || `已坚持 ${g.activeDays} 天`));

            return `
              <article class="ws-wish-card">
                <button type="button" class="ws-wish-open" data-ws-goal="${g.id}">
                  <div class="ws-card-cover${vis.coverSrc ? ' is-photo' : ''}" data-tone="${vis.tone}">
                    ${vis.coverSrc
                      ? `<img class="ws-cover-photo" src="${esc(vis.coverSrc)}" alt="" decoding="async" draggable="false">`
                      : `<span class="ws-cover-orb">${stickerImg(vis.stickerKey)}</span>`}
                    ${badge}
                  </div>
                  <div class="ws-card-body">
                    <div class="ws-card-head-row"><h3>${esc(g.name)}</h3>${inlineBadge}</div>
                    <p class="ws-card-amt"><strong>${esc(fmtCompact(saved))}</strong> <span>/ ${esc(fmtCompact(target))}</span></p>
                    <div class="ws-bar-row">
                      <span class="ws-track" aria-hidden="true"><i class="ws-fill${ready ? ' is-mint' : ''}" style="width:${pct}%"></i></span>
                      <b class="ws-pct${ready ? ' is-mint' : ''}">${pct}%</b>
                    </div>
                    <p class="ws-card-meta">${esc(detailLine)}</p>
                  </div>
                </button>
                <div class="ws-card-foot">
                  <button type="button" class="ws-card-cta${ready ? ' is-mint' : ''}" data-ws-cta="${ready ? 'fulfill' : 'deposit'}" data-ws-goal-id="${g.id}">
                    ${ready ? '去圆梦' : '存一笔'}
                  </button>
                </div>
              </article>`;
          }).join('')}
        </div>`;
    }

    const editorialRows = [];
    if (nextFixed) {
      editorialRows.push(`
        <button type="button" class="ws-ed-row" data-ws-checkin="${nextFixed.id}">
          <span class="ws-ed-dot is-sky" aria-hidden="true"></span>
          <span class="ws-ed-copy">
            <b>定额打卡 · ${esc(nextFixed.name)}</b>
            <small>每月 ${nextFixed.installmentDay} 日定存 ${esc(fmtCompact(nextFixed.installmentAmount))}</small>
          </span>
          <span class="ws-ed-link">去打卡 ${chevronSvg()}</span>
        </button>`);
    }
    if (goals.length > 0) {
      editorialRows.push(`
        <button type="button" class="ws-ed-row" data-ws-action="earmarks">
          <span class="ws-ed-dot is-peach" aria-hidden="true"></span>
          <span class="ws-ed-copy">
            <b>专款锁卡分布${earmarks.deficitCount > 0 ? '<i class="ws-inline-warn">余额不足</i>' : ''}</b>
            <small>${earmarks.accountCount > 0 ? `已锁定 ${earmarks.accountCount} 个资产账户 · 共 ${esc(fmtFull(earmarks.totalLockedCents))}` : '当前仅记录攒钱进度，未锁定资产卡'}</small>
          </span>
          <span class="ws-ed-link">明细 ${chevronSvg()}</span>
        </button>`);
    }
    if (archivedCount > 0) {
      editorialRows.push(`
        <button type="button" class="ws-ed-row" data-ws-action="tab-archive">
          <span class="ws-ed-dot is-mint" aria-hidden="true"></span>
          <span class="ws-ed-copy">
            <b>圆梦纪念馆</b>
            <small>查看已达成和历史心愿（共 ${archivedCount} 个）</small>
          </span>
          <span class="ws-ed-link">回顾 ${chevronSvg()}</span>
        </button>`);
    }

    return `
      <section class="ws-stage">
        <div class="ws-stage-bar">
          <span class="ws-book-pill">${esc(bookLabel)} · ${goals.length ? `${goals.length} 个心愿` : '待开启'}</span>
          <div class="ws-seg" role="tablist" aria-label="心愿储蓄视图">
            <button type="button" role="tab" aria-selected="true" data-ws-tab="active">攒钱中</button>
            <button type="button" role="tab" aria-selected="false" data-ws-tab="archive">圆梦馆${archivedCount > 0 ? ` ${archivedCount}` : ''}</button>
          </div>
        </div>
        <div class="ws-hero-main">
          <div class="ws-hero-copy">
            <div class="ws-hero-kicker">
              <span>累计心愿储蓄</span>
              ${readyGoals.length > 0 ? `<em class="ws-status-dot is-mint"><i></i>${readyGoals.length} 个可圆梦</em>` : ''}
            </div>
            <div class="ws-hero-amount${isLongAmt ? ' is-long' : ''}">${fmtSplitHtml(totalSaved)}</div>
            <p class="ws-hero-sub">
              ${goals.length
                ? `总目标 ${esc(fmtCompact(totalTarget))} · 整体进度 ${overallPct}%`
                : '把想买的好物放进来，按节奏稳步攒齐'}
            </p>
          </div>
          <div class="ws-hero-art">
            <img src="${assetsRoot()}wish-jar-clay.webp" alt="" decoding="async" draggable="false">
          </div>
        </div>
        <div class="ws-hero-foot">
          <button type="button" class="ws-foot-cell" data-ws-action="earmarks">
            <span class="ws-foot-label">专款锁卡${earmarks.deficitCount > 0 ? '<i class="ws-warn-dot" aria-label="余额不足"></i>' : ''}</span>
            <strong class="ws-foot-val">${earmarks.totalLockedCents > 0 ? esc(fmtCompact(earmarks.totalLockedCents)) : '未锁卡'} ${chevronSvg('ws-foot-arrow')}</strong>
          </button>
          ${footRightHtml}
        </div>
      </section>
      <section class="ws-sheet">
        ${goals.length ? `
          <div class="ws-sheet-head">
            <h2>我的心愿单</h2>
          </div>
          ${showFilters ? `
            <div class="ws-underline-tabs" role="group" aria-label="筛选心愿">
              <button type="button" data-ws-filter="all" aria-pressed="${filter === 'all'}">全部 ${goals.length}</button>
              ${readyGoals.length ? `<button type="button" data-ws-filter="ready" aria-pressed="${filter === 'ready'}">可圆梦 ${readyGoals.length}</button>` : ''}
              ${fixedGoals.length ? `<button type="button" data-ws-filter="fixed" aria-pressed="${filter === 'fixed'}">定额攒 ${fixedGoals.length}</button>` : ''}
            </div>
          ` : ''}
        ` : ''}
        ${galleryHtml}
        ${editorialRows.length ? `
          <div class="ws-editorial-section">
            <div class="ws-sheet-head is-sub"><h2>节律与专款</h2></div>
            <div class="ws-ed-list">${editorialRows.join('')}</div>
          </div>
        ` : ''}
      </section>`;
  }

  function renderOverviewArchive(plans) {
    const data = ui.archiveData;
    const totalSpend = Number(data?.totalSpendCents || 0);
    const fulfilledCount = Number(data?.fulfilledCount || 0);
    const terminatedCount = Number(data?.terminatedCount || 0);
    const totalCount = fulfilledCount + terminatedCount;
    const avgDays = fulfilledCount > 0 ? `${Math.round(Number(data?.averageDays || 0))} 天` : '—';
    const isLongAmt = fmtFull(totalSpend).length >= 10;
    const bookLabel = getBookName();

    let bodyContent = '';
    if (ui.archiveError) {
      bodyContent = `
        <div class="ws-error-box" role="alert">
          <p>${esc(ui.archiveError)}</p>
          <button type="button" class="ws-retry-pill" data-ws-action="retry-archive">重试</button>
        </div>`;
    } else if (!ui.archiveRows.length) {
      bodyContent = `
        <div class="ws-empty is-compact">
          <div class="ws-empty-emblem">${stickerImg('gift')}</div>
          <h3>还没有历史心愿</h3>
          <p>当你攒满并「达成拔草」后，心愿会带着你的留念照片沉淀到这里</p>
          <button type="button" class="ws-empty-cta is-soft" data-ws-tab="active">返回攒钱中</button>
        </div>`;
    } else {
      bodyContent = `
        <div class="ws-archive-list">
          ${ui.archiveRows.map(w => {
            const done = w.status === 'FULFILLED';
            const early = done && Number(w.actualSpendCents || 0) < Number(w.target || 0) && Number(w.saved || 0) < Number(w.target || 0);
            const savedDiff = done && Number(w.target || 0) > Number(w.actualSpendCents || 0)
              ? Number(w.target || 0) - Number(w.actualSpendCents || 0)
              : 0;
            const date = formatDate(w.at);
            const photoUrl = w.memorialPhotoKey ? `https://appassets.androidplatform.net/wish-photo/${w.memorialPhotoKey}` : '';
            if (!done) {
              const dest = w.transferTargetWishName
                ? `已无损结转至「${w.transferTargetWishName}」`
                : '已解除专款标记';
              return `
                <article class="ws-arch-row is-terminated">
                  <div class="ws-arch-icon">${stickerImg(w.icon)}</div>
                  <div class="ws-arch-copy">
                    <div class="ws-arch-title">
                      <h3>${esc(w.name)}</h3>
                      <span class="ws-badge is-neutral">已终止</span>
                    </div>
                    <p class="ws-arch-sub">终止时已存 ${esc(fmtFull(w.terminatedSavedCents || 0))}</p>
                    <p class="ws-arch-note">${esc(dest)} · ${esc(date)}</p>
                  </div>
                </article>`;
            }
            return `
              <article class="ws-arch-row${photoUrl ? ' has-photo' : ''}">
                <div class="ws-arch-icon">${stickerImg(w.icon)}</div>
                <div class="ws-arch-copy">
                  <div class="ws-arch-title">
                    <h3>${esc(w.name)}</h3>
                    <span class="ws-badge is-mint">已圆梦 ✓</span>
                    ${w.recorded ? '<span class="ws-badge is-sky">已入账</span>' : ''}
                    ${early || savedDiff > 0 ? `<span class="ws-badge is-butter">省 ${esc(fmtCompact(savedDiff))}</span>` : ''}
                  </div>
                  <strong class="ws-arch-amount">${esc(fmtFull(w.actualSpendCents || 0))}</strong>
                  <p class="ws-arch-meta">${esc(date)} 达成 · 历时 ${w.durationDays} 天 · <span class="ws-nowrap">打卡 ${w.checkinCount} 笔</span></p>
                </div>
                ${photoUrl ? `
                  <button type="button" class="ws-arch-photo" data-ws-photo="${esc(photoUrl)}" data-ws-photo-title="${esc(w.name)}" aria-label="查看 ${esc(w.name)} 留念照">
                    <img src="${esc(photoUrl)}" alt="" loading="lazy">
                  </button>` : ''}
              </article>`;
          }).join('')}
        </div>
        ${ui.archiveHasMore ? '<button type="button" class="ws-load-more" data-ws-action="more-archive">加载更多</button>' : ''}`;
    }

    return `
      <section class="ws-stage is-archive">
        <div class="ws-stage-bar">
          <span class="ws-book-pill">${esc(bookLabel)} · 纪念馆</span>
          <div class="ws-seg" role="tablist" aria-label="心愿储蓄视图">
            <button type="button" role="tab" aria-selected="false" data-ws-tab="active">攒钱中</button>
            <button type="button" role="tab" aria-selected="true" data-ws-tab="archive">圆梦馆${totalCount > 0 ? ` ${totalCount}` : (plans?.archivedCount ? ` ${plans.archivedCount}` : '')}</button>
          </div>
        </div>
        <div class="ws-hero-main">
          <div class="ws-hero-copy">
            <div class="ws-hero-kicker">
              <span>累计圆梦总额</span>
              ${fulfilledCount > 0 ? `<em class="ws-status-dot is-peach"><i></i>已达成 ${fulfilledCount} 个</em>` : ''}
            </div>
            <div class="ws-hero-amount${isLongAmt ? ' is-long' : ''}">${fmtSplitHtml(totalSpend)}</div>
            <p class="ws-hero-sub">平均历时 ${esc(avgDays)} · 让每份期待都有回响</p>
          </div>
          <div class="ws-hero-art">
            <img src="${assetsRoot()}wish-dream-clay.webp" alt="" decoding="async" draggable="false">
          </div>
        </div>
        <div class="ws-hero-foot is-triple">
          <div class="ws-foot-stat"><span>已圆梦</span><strong>${fulfilledCount} 个</strong></div>
          <div class="ws-foot-stat"><span>平均历时</span><strong>${esc(avgDays)}</strong></div>
          <div class="ws-foot-stat"><span>已终止</span><strong>${terminatedCount} 个</strong></div>
        </div>
      </section>
      <section class="ws-sheet">
        <div class="ws-sheet-head">
          <h2>纪念清单</h2>
        </div>
        <div class="ws-underline-tabs" role="group" aria-label="筛选历史心愿">
          <button type="button" data-ws-arch-filter="ALL" aria-pressed="${ui.archiveFilter === 'ALL'}">全部 ${totalCount}</button>
          <button type="button" data-ws-arch-filter="FULFILLED" aria-pressed="${ui.archiveFilter === 'FULFILLED'}">已圆梦 ${fulfilledCount}</button>
          <button type="button" data-ws-arch-filter="TERMINATED" aria-pressed="${ui.archiveFilter === 'TERMINATED'}">已终止 ${terminatedCount}</button>
        </div>
        ${bodyContent}
      </section>`;
  }

  function renderDetail(plans, goal) {
    const saved = Number(goal.saved || 0);
    const target = Math.max(1, Number(goal.target || 1));
    const remaining = Math.max(0, target - saved);
    const ready = saved >= target;
    const rawPct = saved * 100 / target;
    const pctText = `${ready ? Math.floor(rawPct) : Math.min(99, Math.floor(rawPct))}%`;
    const barWidth = Math.min(100, rawPct);
    const fixed = goal.mode === 'FIXED';
    const vis = resolveGoalVisual(ui.book, goal);
    const buckets = (goal.buckets || []).filter(b => bucketSavedCents(b) > 0);
    const isLongAmt = fmtFull(saved).length >= 11;

    let historyHtml = '';
    if (ui.movementsError) {
      historyHtml = `
        <div class="ws-error-box" role="alert">
          <p>${esc(ui.movementsError)}</p>
          <button type="button" class="ws-retry-pill" data-ws-action="retry-movements">重试</button>
        </div>`;
    } else if (!ui.movements.length) {
      historyHtml = `
        <div class="ws-history-empty">
          <p>还没有攒钱打卡记录，先存入一笔开启进度吧</p>
          <div class="ws-quick-pills">
            <button type="button" data-ws-quick-deposit="5000">＋ ¥50</button>
            <button type="button" data-ws-quick-deposit="10000">＋ ¥100</button>
            <button type="button" data-ws-quick-deposit="20000">＋ ¥200</button>
          </div>
        </div>`;
    } else {
      historyHtml = `
        <div id="ws-goal-history" class="ws-history-list">
          ${ui.movements.map(row => {
            const rm = RECORD_META[row.recordType] || RECORD_META.DEPOSIT;
            const title = row.note || rm.title;
            const date = formatDate(row.at);
            const acc = row.accountName || '不关联资产';
            const inner = `
              <div class="wish-movement ws-movement${row.withdrawal ? ' wish-removed' : ''}">
                <span class="ws-mv-dot is-${rm.tone}" aria-hidden="true">${rm.mark}</span>
                <span class="ws-mv-copy">
                  <b>${esc(title)}</b>
                  <small><span class="ws-nowrap"><time>${esc(date)}</time> ·</span> <span class="wish-movement-account ws-nowrap">${esc(acc)}</span></small>
                </span>
                <strong class="ws-mv-amt">${row.withdrawal ? '−' : '+'}${esc(fmtFull(row.amount))}</strong>
                ${row.editable ? `<button type="button" class="wish-record-toggle" aria-label="操作${esc(title)}" aria-expanded="false" aria-controls="wish-actions-${row.id}">⋯</button>` : ''}
              </div>`;
            if (!row.editable) return inner;
            return `
              <div class="wish-swipe-row" data-wish-record="${row.id}">
                <div id="wish-actions-${row.id}" class="wish-record-actions" inert>
                  <button type="button" data-wish-act="edit">修改</button>
                  <button type="button" data-wish-act="delete">删除</button>
                </div>
                ${inner}
              </div>`;
          }).join('')}
        </div>
        ${ui.movementsHasMore ? '<button type="button" class="ws-load-more" data-ws-action="more-movements">加载更多</button>' : ''}`;
    }

    return `
      <section class="ws-stage is-detail">
        <div class="ws-detail-top">
          <div class="ws-detail-chips">
            <span class="ws-badge is-peach">${fixed ? `每月${goal.installmentDay}日定存 ${esc(fmtCompact(goal.installmentAmount))}` : '自由攒钱'}</span>
            ${goal.isPinned ? '<span class="ws-badge is-butter">置顶</span>' : ''}
            ${goal.remind && goal.targetDate ? `<span class="ws-badge is-sky">提醒 ${esc(goal.targetDate)}</span>` : ''}
          </div>
          <div class="ws-detail-orb" data-tone="${vis.tone}">
            ${stickerImg(vis.stickerKey)}
          </div>
        </div>
        <h2 class="ws-detail-name">${esc(goal.name)}</h2>
        ${vis.motto ? `<p style="margin:.18rem 0 .1rem;color:var(--t2-muted);font-size:.78rem;">${esc(vis.motto)}</p>` : ''}
        <div class="ws-detail-figures">
          <div class="ws-hero-amount${isLongAmt ? ' is-long' : ''}${ready ? ' is-mint' : ''}">${fmtSplitHtml(saved)}</div>
          <span class="ws-detail-target">/ 目标 ${esc(fmtFull(target))}</span>
        </div>
        <div class="ws-milestone">
          <div class="ws-milestone-rail" aria-label="储蓄进度 ${pctText}">
            <span class="ws-milestone-fill${ready ? ' is-mint' : ''}" style="width:${barWidth}%"></span>
            <i class="ws-m-tick${rawPct >= 25 ? ' is-hit' : ''}" style="left:25%"></i>
            <i class="ws-m-tick${rawPct >= 50 ? ' is-hit' : ''}" style="left:50%"></i>
            <i class="ws-m-tick${rawPct >= 75 ? ' is-hit' : ''}" style="left:75%"></i>
          </div>
          <strong class="ws-milestone-pct${ready ? ' is-mint' : ''}">${pctText}</strong>
        </div>
        <dl class="ws-detail-kpis">
          <div><dt>距离目标</dt><dd>${ready ? '已攒满 ✨' : esc(fmtCompact(remaining))}</dd></div>
          <div><dt>已坚持</dt><dd>${goal.activeDays} 天</dd></div>
          <div><dt>预计达成</dt><dd>${esc(wishForecastText(goal))}</dd></div>
        </dl>
        <div class="ws-detail-actions">
          <button type="button" class="ws-btn-soft" id="ws-detail-withdraw" ${saved === 0 ? 'disabled' : ''} aria-haspopup="dialog">转出</button>
          <button type="button" class="${ready ? 'ws-btn-mint' : 'ws-btn-primary'}" id="ws-detail-deposit" aria-haspopup="dialog">${ready ? '达成圆梦 ✨' : '存入一笔'}</button>
        </div>
      </section>
      <section class="ws-sheet">
        ${buckets.length ? `
          <div class="ws-sheet-head is-sub">
            <h2>专款存放账户</h2>
            <button type="button" class="ws-sheet-link" data-ws-action="earmarks">总览 ${chevronSvg()}</button>
          </div>
          <div class="ws-ed-list is-compact">
            ${buckets.map(b => `
              <div class="ws-ed-row is-static">
                <span class="ws-ed-dot ${b.accountUid ? 'is-mint' : 'is-neutral'}" aria-hidden="true"></span>
                <span class="ws-ed-copy">
                  <b>${esc(b.accountName || '未关联资产（仅记进度）')}</b>
                </span>
                <strong class="ws-ed-amt">${esc(fmtFull(bucketSavedCents(b)))}</strong>
              </div>
            `).join('')}
          </div>
        ` : ''}
        <div class="ws-sheet-head${buckets.length ? ' is-spaced' : ''}">
          <h2>打卡记录</h2>
          ${ui.movements.some(r => r.editable) ? '<span class="ws-sheet-hint">左滑或点 ⋯ 可修改</span>' : ''}
        </div>
        ${historyHtml}
      </section>`;
  }

  function render() {
    const pageEl = el('wish-savings');
    const bodyEl = el('ws-body');
    if (!pageEl || !bodyEl) return;
    bindEvents();

    const plans = getPlansSafe();
    if (!plans) {
      renderHeader(null);
      bodyEl.innerHTML = `
        <section class="ws-stage">
          <div class="ws-error-box" role="alert">
            <p>${esc(getStatsError() || '未能读取心愿数据')}</p>
            <button type="button" class="ws-retry-pill" data-ws-action="retry-global">重试</button>
          </div>
        </section>
        <section class="ws-sheet"></section>`;
      return;
    }

    if (ui.book !== plans.book) {
      resetBookData(plans.book);
    }

    if (ui.view === 'detail') {
      const goal = plans.goals.find(g => g.id === ui.goalId);
      if (!goal) {
        ui.view = 'overview';
        ui.goalId = 0;
      } else {
        if (ui.detailUpdatedAt !== goal.updatedAt) {
          ui.detailUpdatedAt = goal.updatedAt;
          loadMovements(true);
          return;
        }
        renderHeader(plans);
        bodyEl.innerHTML = renderDetail(plans, goal);
        const histEl = el('ws-goal-history');
        if (histEl && typeof window.bindWishRecords === 'function') {
          window.bindWishRecords(histEl, goal, ui.movements);
        }
        return;
      }
    }

    if (ui.tab === 'archive' && !ui.archiveData && !ui.archiveError && !ui.archiveLoading) {
      ui.archiveLoading = true;
      loadArchive(true);
      ui.archiveLoading = false;
      return;
    }

    renderHeader(plans);
    bodyEl.innerHTML = ui.tab === 'archive'
      ? renderOverviewArchive(plans)
      : renderOverviewActive(plans);
    if (ui.tab === 'archive') {
      bodyEl.querySelectorAll('.ws-arch-photo img').forEach(img => {
        img.onerror = () => {
          const btn = img.closest('.ws-arch-photo');
          if (!btn) return;
          btn.closest('.ws-arch-row')?.classList.remove('has-photo');
          btn.remove();
        };
      });
    }
  }

  function bindEvents() {
    if (eventsBound) return;
    const root = el('wish-savings');
    if (!root) return;
    eventsBound = true;

    root.addEventListener('click', event => {
      const btn = event.target.closest('button');
      if (!btn) return;
      const plans = getPlansSafe();
      const d = btn.dataset;

      if (btn.id === 'ws-back-btn') {
        back();
        return;
      }
      if (btn.id === 'ws-detail-withdraw' && plans) {
        const goal = plans.goals.find(g => g.id === ui.goalId);
        if (goal) window.withdrawFromGoal?.(goal);
        return;
      }
      if (btn.id === 'ws-detail-deposit' && plans) {
        const goal = plans.goals.find(g => g.id === ui.goalId);
        if (goal) {
          if (Number(goal.saved || 0) >= Number(goal.target || 0)) window.fulfillWish?.(goal);
          else window.depositToGoal?.(goal);
        }
        return;
      }

      if (d.wsTab) {
        if (ui.tab !== d.wsTab) {
          ui.tab = d.wsTab;
          if (ui.tab === 'archive') loadArchive(true);
          else render();
          root.scrollTop = 0;
          window.remember?.();
        }
        return;
      }

      if (d.wsFilter) {
        ui.activeFilter = d.wsFilter;
        render();
        return;
      }

      if (d.wsArchFilter) {
        if (ui.archiveFilter !== d.wsArchFilter) {
          ui.archiveFilter = d.wsArchFilter;
          loadArchive(true);
        }
        return;
      }

      if (d.wsCta && d.wsGoalId && plans) {
        const goal = plans.goals.find(g => g.id === Number(d.wsGoalId));
        if (!goal) return;
        if (d.wsCta === 'fulfill') window.fulfillWish?.(goal);
        else window.depositToGoal?.(goal);
        return;
      }

      if (d.wsGoal) {
        openGoal(Number(d.wsGoal));
        return;
      }

      if (d.wsCheckin && plans) {
        const goal = plans.goals.find(g => g.id === Number(d.wsCheckin));
        if (goal) window.depositToGoal?.(goal, Number(goal.installmentAmount || 0), '定额攒钱打卡');
        return;
      }

      if (d.wsPreset !== undefined) {
        const preset = INSPIRATION_PRESETS[Number(d.wsPreset)];
        if (preset) window.editGoal?.(null, preset);
        return;
      }

      if (d.wsQuickDeposit && plans) {
        const goal = plans.goals.find(g => g.id === ui.goalId);
        if (goal) window.depositToGoal?.(goal, Number(d.wsQuickDeposit));
        return;
      }

      if (d.wsPhoto) {
        openPhotoViewer(d.wsPhoto, d.wsPhotoTitle);
        return;
      }

      switch (d.wsAction) {
        case 'new-wish':
          window.editGoal?.();
          break;
        case 'edit-goal':
          if (plans) {
            const goal = plans.goals.find(g => g.id === ui.goalId);
            if (goal) window.editGoal?.(goal);
          }
          break;
        case 'goal-menu':
          if (plans) {
            const goal = plans.goals.find(g => g.id === ui.goalId);
            if (goal) openGoalMenu(goal);
          }
          break;
        case 'earmarks':
          if (plans) openEarmarkSheet(plans);
          break;
        case 'filter-fixed':
          ui.activeFilter = 'fixed';
          render();
          root.querySelector('.ws-sheet')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          break;
        case 'filter-ready':
          ui.activeFilter = 'ready';
          render();
          root.querySelector('.ws-sheet')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          break;
        case 'tab-archive':
          ui.tab = 'archive';
          loadArchive(true);
          root.scrollTop = 0;
          break;
        case 'more-archive':
          loadArchive(false);
          break;
        case 'retry-archive':
          loadArchive(true);
          break;
        case 'more-movements':
          loadMovements(false);
          break;
        case 'retry-movements':
          loadMovements(true);
          break;
        case 'retry-global':
          window.retryPlans?.();
          break;
        default:
          break;
      }
    });
  }

  function open(opts = {}) {
    const current = currentPageId();
    if (current && current !== 'wish-savings' && current !== 'goal-editor') {
      ui.returnPage = opts.returnPage || current;
    } else if (opts.returnPage) {
      ui.returnPage = opts.returnPage;
    }
    ui.view = 'overview';
    ui.tab = opts.tab === 'archive' ? 'archive' : 'active';
    ui.enteredFromOverview = false;
    const plans = getPlansSafe();
    if (plans && ui.book !== plans.book) resetBookData(plans.book);
    if (ui.tab === 'archive') ui.archiveData = null;

    if (typeof window.go === 'function' && currentPageId() !== 'wish-savings') {
      window.go('wish-savings', null, false);
    }
    render();
    const pageEl = el('wish-savings');
    if (pageEl) pageEl.scrollTop = 0;
    el('ws-title')?.focus({ preventScroll: true });
    window.remember?.();
  }

  function openGoal(goalId, opts = {}) {
    const id = Number(goalId || 0);
    if (!id) return;
    const current = currentPageId();
    const fromOverview = current === 'wish-savings' && ui.view === 'overview';
    if (fromOverview) {
      ui.enteredFromOverview = true;
    } else {
      ui.enteredFromOverview = false;
      if (current && current !== 'wish-savings' && current !== 'goal-editor') {
        ui.returnPage = opts.returnPage || current;
      } else if (opts.returnPage) {
        ui.returnPage = opts.returnPage;
      }
    }
    ui.view = 'detail';
    ui.goalId = id;
    ui.detailUpdatedAt = null;
    ui.movements = [];
    ui.movementsOffset = 0;
    ui.movementsHasMore = false;
    ui.movementsError = '';

    if (typeof window.go === 'function' && currentPageId() !== 'wish-savings') {
      window.go('wish-savings', null, false);
    }
    render();
    const pageEl = el('wish-savings');
    if (pageEl) pageEl.scrollTop = 0;
    el('ws-title')?.focus({ preventScroll: true });
    window.remember?.();
  }

  function back() {
    if (ui.view === 'detail' && ui.enteredFromOverview) {
      ui.view = 'overview';
      ui.enteredFromOverview = false;
      render();
      const pageEl = el('wish-savings');
      if (pageEl) pageEl.scrollTop = 0;
      el('ws-title')?.focus({ preventScroll: true });
      window.remember?.();
      return true;
    }
    const target = ui.returnPage && ui.returnPage !== 'wish-savings' ? ui.returnPage : 'home';
    ui.view = 'overview';
    ui.enteredFromOverview = false;
    if (typeof window.go === 'function') {
      window.go(target, null, false);
      return true;
    }
    return false;
  }

  function refresh() {
    if (currentPageId() !== 'wish-savings') return;
    const plans = getPlansSafe();
    if (plans && ui.view === 'detail' && !plans.goals.some(g => g.id === ui.goalId)) {
      ui.view = 'overview';
      ui.enteredFromOverview = false;
      ui.goalId = 0;
    }
    if (plans && ui.tab === 'archive' && ui.archiveData) {
      loadArchive(true);
      return;
    }
    if (plans && ui.view === 'detail') {
      const g = plans.goals.find(item => item.id === ui.goalId);
      if (g && ui.detailUpdatedAt === g.updatedAt) {
        loadMovements(true);
        return;
      }
    }
    render();
  }

  function state() {
    return {
      view: ui.view,
      tab: ui.tab,
      activeFilter: ui.activeFilter,
      archiveFilter: ui.archiveFilter,
      goalId: ui.goalId,
      returnPage: ui.returnPage,
      enteredFromOverview: ui.enteredFromOverview,
    };
  }

  function restore(saved) {
    if (!saved || typeof saved !== 'object') {
      open();
      return;
    }
    ui.view = saved.view === 'detail' ? 'detail' : 'overview';
    ui.tab = saved.tab === 'archive' ? 'archive' : 'active';
    ui.activeFilter = ['all', 'ready', 'fixed'].includes(saved.activeFilter) ? saved.activeFilter : 'all';
    ui.archiveFilter = ['ALL', 'FULFILLED', 'TERMINATED'].includes(saved.archiveFilter) ? saved.archiveFilter : 'ALL';
    ui.goalId = Number(saved.goalId || 0);
    ui.returnPage = saved.returnPage && saved.returnPage !== 'wish-savings' ? saved.returnPage : 'home';
    ui.enteredFromOverview = Boolean(saved.enteredFromOverview);
    ui.detailUpdatedAt = null;
    ui.archiveData = null;

    if (typeof window.go === 'function') {
      window.go('wish-savings', null, false);
    }
    render();
  }

  return {
    open,
    openGoal,
    back,
    refresh,
    render,
    state,
    restore,
    openPhotoViewer,
    resolveGoalVisual,
    saveWishStyle,
    getSavedWishStyle,
  };
})();

window.ThemeTwoWishEditor = (() => {
  const STICKER_LIST = [
    { key: 'pig', label: '存钱罐', sticker: 'savings', tone: 'butter', baseIcon: 'pig' },
    { key: 'travel', label: '旅行', sticker: 'travel-route', tone: 'sky', baseIcon: 'travel' },
    { key: 'camera', label: '影像', sticker: 'photography', tone: 'mint', baseIcon: 'camera' },
    { key: 'gift', label: '礼物', sticker: 'gift', tone: 'peach', baseIcon: 'gift' },
    { key: 'laptop', label: '数码', sticker: 'office', tone: 'lavender', baseIcon: 'laptop' },
    { key: 'camping', label: '露营', sticker: 'camping', tone: 'mint', baseIcon: 'travel' },
    { key: 'pet', label: '萌宠', sticker: 'pet', tone: 'butter', baseIcon: 'gift' },
    { key: 'beauty', label: '美妆', sticker: 'beauty', tone: 'peach', baseIcon: 'gift' },
    { key: 'housing', label: '小家', sticker: 'housing', tone: 'butter', baseIcon: 'pig' },
    { key: 'bicycle', label: '骑行', sticker: 'bicycle', tone: 'mint', baseIcon: 'travel' },
  ];

  const STICKER_MAP = Object.fromEntries(STICKER_LIST.map(s => [s.key, s]));

  const GALLERY_TEMPLATES = [
    { id: 'kyoto', cat: 'travel', tag: '热门', name: '秋日京都红叶行', amount: '6000', mode: 'FIXED', day: 15, inst: '1000', pace: '¥1,000/月 · 6期', stickerKey: 'travel', tone: 'sky', coverKind: 'none', coverVal: '' },
    { id: 'camera', cat: 'tech', tag: '实拍', name: '街拍微单与镜头', amount: '8500', mode: 'FREE', day: 15, inst: '', pace: '自由随心', stickerKey: 'camera', tone: 'mint', coverKind: 'preset', coverVal: 'wish-camera-cover.webp' },
    { id: 'camping', cat: 'travel', tag: '', name: '周末旷野露营装', amount: '2400', mode: 'FIXED', day: 10, inst: '600', pace: '¥600/月 · 4期', stickerKey: 'camping', tone: 'mint', coverKind: 'none', coverVal: '' },
    { id: 'pet', cat: 'life', tag: '', name: '毛孩子健康基金', amount: '3000', mode: 'FIXED', day: 5, inst: '300', pace: '¥300/月 · 10期', stickerKey: 'pet', tone: 'butter', coverKind: 'none', coverVal: '' },
    { id: 'gift', cat: 'life', tag: '', name: '纪念日心意好礼', amount: '1200', mode: 'FREE', day: 15, inst: '', pace: '自由随心', stickerKey: 'gift', tone: 'peach', coverKind: 'none', coverVal: '' },
    { id: 'emergency', cat: 'safe', tag: '', name: '三月生活安心金', amount: '15000', mode: 'FIXED', day: 15, inst: '1500', pace: '¥1,500/月 · 10期', stickerKey: 'pig', tone: 'lavender', coverKind: 'none', coverVal: '' },
    { id: 'island', cat: 'travel', tag: '', name: '海岛吹风慢度假', amount: '4500', mode: 'FIXED', day: 15, inst: '900', pace: '¥900/月 · 5期', stickerKey: 'travel', tone: 'sky', coverKind: 'preset', coverVal: 'budget-coast.webp' },
    { id: 'laptop', cat: 'tech', tag: '', name: '生产力装备焕新', amount: '7200', mode: 'FIXED', day: 15, inst: '1200', pace: '¥1,200/月 · 6期', stickerKey: 'laptop', tone: 'lavender', coverKind: 'none', coverVal: '' },
    { id: 'beauty', cat: 'life', tag: '', name: '换季护肤与穿搭', amount: '1800', mode: 'FREE', day: 15, inst: '', pace: '自由随心', stickerKey: 'beauty', tone: 'peach', coverKind: 'none', coverVal: '' },
    { id: 'home', cat: 'life', tag: '', name: '理想小家角落改造', amount: '3600', mode: 'FIXED', day: 20, inst: '600', pace: '¥600/月 · 6期', stickerKey: 'housing', tone: 'butter', coverKind: 'none', coverVal: '' },
    { id: 'cycling', cat: 'travel', tag: '', name: '城市公路车骑行', amount: '3800', mode: 'FIXED', day: 15, inst: '760', pace: '¥760/月 · 5期', stickerKey: 'bicycle', tone: 'mint', coverKind: 'none', coverVal: '' },
    { id: 'parents', cat: 'safe', tag: '', name: '父母体检孝心金', amount: '4000', mode: 'FIXED', day: 10, inst: '500', pace: '¥500/月 · 8期', stickerKey: 'pig', tone: 'butter', coverKind: 'none', coverVal: '' },
  ];

  const QUICK_PRESET_MAP = {
    kyoto: GALLERY_TEMPLATES[0],
    camera: { ...GALLERY_TEMPLATES[1], name: '镜头装备升级', amount: '3200' },
    gift: { ...GALLERY_TEMPLATES[4], name: '纪念日心意礼物', amount: '800' },
    emergency: { ...GALLERY_TEMPLATES[5], name: '安心应急金罐', amount: '10000', inst: '1000' },
  };

  let bound = false;
  let dressSnapshot = null;
  let photoPickReq = 0;

  const st = {
    view: 'studio',       // studio | gallery
    galleryCat: 'all',
    book: '',
    goalId: 0,
    isEdit: false,
    savedCents: 0,
    stickerKey: 'pig',
    tone: 'butter',
    coverKind: 'none',    // none | preset | album
    coverVal: '',
    albumKey: '',
    motto: '',
    kickoffMode: '0',     // '0' | '5200' | '20000' | 'custom'
    preferredAccountId: 0,
  };

  function el(id) { return document.getElementById(id); }
  function isThemeTwo() { return Boolean(window.LedgerThemes?.isExtended?.()); }
  function assetsRoot() { return window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/'; }
  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function parseCents(val) {
    if (typeof savingsCents === 'function') return savingsCents(String(val || ''));
    const text = String(val || '').trim().replace(/,/g, '');
    if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(text)) return null;
    const [w, f = ''] = text.split('.');
    return Number(w) * 100 + Number((f + '00').slice(0, 2));
  }

  function fmtCompact(cents) {
    const n = Math.abs(Number(cents || 0));
    if (typeof planCurrency === 'function') return planCurrency(n);
    const yuan = n / 100;
    return '¥' + (n % 100 === 0 ? yuan.toLocaleString('en-US') : yuan.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  }

  function getBookLabel() {
    try {
      return window.LedgerBooks?.activeBookName?.() || window.__ledgerBookSnapshot?.activeBookName || '日常账本';
    } catch (_) {
      return '日常账本';
    }
  }

  function getAssetAccounts() {
    try {
      const list = typeof accounts !== 'undefined' ? accounts : window.accounts;
      return Array.isArray(list) ? list.filter(a => a.type === 'ASSET') : [];
    } catch (_) {
      return [];
    }
  }

  function resolveCoverUrl(kind, val) {
    if (kind === 'album' && val) return `https://appassets.androidplatform.net/wish-photo/${val}`;
    if (kind === 'preset' && val) return `${assetsRoot()}${val}`;
    return '';
  }

  function estimateCompletionYm(monthsAhead) {
    const d = new Date();
    d.setMonth(d.getMonth() + Math.max(1, Number(monthsAhead || 1)));
    return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  function estimateCompletionIso(monthsAhead, dayNum) {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() + Math.max(1, Number(monthsAhead || 1)));
    const maxD = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    const targetD = Math.max(1, Math.min(maxD, Number(dayNum || 15)));
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(targetD).padStart(2, '0')}`;
  }

  function currentKickoffCents() {
    if (st.isEdit) return 0;
    const form = el('goal-editor-form');
    if (!form || form.elements.mode?.value !== 'FREE') return 0;
    if (st.kickoffMode === '0') return 0;
    if (st.kickoffMode === 'custom') {
      const c = parseCents(el('goal-kickoff-custom')?.value || '');
      return c && c > 0 ? c : 0;
    }
    return Number(st.kickoffMode) || 0;
  }

  function populateAccountSelect(selectedId) {
    const sel = el('goal-earmark-account');
    if (!sel) return;
    const assets = getAssetAccounts();
    sel.innerHTML = `<option value="0">不关联账户</option>` + assets.map(a =>
      `<option value="${a.id}">${esc(a.name)}</option>`
    ).join('');
    const valid = assets.some(a => Number(a.id) === Number(selectedId));
    sel.value = valid ? String(selectedId) : '0';
  }

  function normalizeInstallmentDayOptions() {
    const daySel = el('goal-installment-day');
    if (!daySel) return;
    for (const opt of daySel.options) {
      if (!opt.textContent.startsWith('每月')) {
        opt.textContent = `每月 ${opt.value} 日`;
      }
    }
    const curVal = daySel.value;
    daySel.value = curVal;
  }

  function syncBaseIconRadio() {
    const form = el('goal-editor-form');
    if (!form?.elements?.icon) return;
    const meta = STICKER_MAP[st.stickerKey] || STICKER_MAP.pig;
    form.elements.icon.value = meta.baseIcon;
  }

  function setStudioView(nextView) {
    st.view = nextView === 'gallery' ? 'gallery' : 'studio';
    const root = el('goal-editor');
    const main = el('goal-studio-main');
    const gal = el('goal-gallery-view');
    const title = el('goal-editor-title');
    const headBtn = el('goal-head-action');
    if (!root || !main || !gal) return;

    root.dataset.studioView = st.view;
    main.hidden = st.view !== 'studio';
    gal.hidden = st.view !== 'gallery';

    if (st.view === 'gallery') {
      if (title) title.textContent = '心愿灵感库';
      if (headBtn) {
        headBtn.textContent = '空白自建';
        headBtn.classList.add('is-neutral');
      }
      renderGallery();
    } else {
      if (title) title.textContent = st.isEdit ? '编辑心愿' : '新建心愿';
      if (headBtn) {
        headBtn.textContent = st.isEdit ? '装扮卡面' : '✦ 灵感库';
        headBtn.classList.toggle('is-neutral', st.isEdit);
      }
    }
    root.scrollTop = 0;
  }

  function renderGallery() {
    const grid = el('goal-gallery-grid');
    const tabs = el('goal-gallery-tabs');
    if (!grid) return;
    if (tabs) {
      tabs.querySelectorAll('[data-gal-cat]').forEach(b => {
        b.setAttribute('aria-selected', String(b.dataset.galCat === st.galleryCat));
      });
    }
    const list = st.galleryCat === 'all'
      ? GALLERY_TEMPLATES
      : GALLERY_TEMPLATES.filter(t => t.cat === st.galleryCat);

    grid.innerHTML = list.map(t => {
      const sm = STICKER_MAP[t.stickerKey] || STICKER_MAP.pig;
      const coverUrl = resolveCoverUrl(t.coverKind, t.coverVal);
      const amtLabel = fmtCompact(Number(t.amount) * 100);
      return `
        <button type="button" class="wish-gal-card" data-gal-template="${esc(t.id)}">
          <span class="wish-gc-cover" data-tone="${esc(t.tone)}">
            ${coverUrl
              ? `<img class="is-photo" src="${esc(coverUrl)}" alt="" decoding="async"/>`
              : `<span class="wish-gc-orb"><img src="${assetsRoot()}category-icons/${sm.sticker}.png" alt="" decoding="async"/></span>`}
            ${t.tag ? `<span class="wish-gc-tag">${esc(t.tag)}</span>` : ''}
          </span>
          <span class="wish-gc-body">
            <strong class="wish-gc-title">${esc(t.name)}</strong>
            <span class="wish-gc-amt-row">
              <strong class="wish-gc-amt">${esc(amtLabel)}</strong>
              <span class="wish-gc-use">选用</span>
            </span>
            <span class="wish-gc-pace">${esc(t.pace)}</span>
          </span>
        </button>`;
    }).join('');
  }

  function applyTemplate(tpl) {
    if (!tpl) return;
    const form = el('goal-editor-form');
    if (!form) return;
    st.stickerKey = tpl.stickerKey || 'pig';
    st.tone = tpl.tone || (STICKER_MAP[st.stickerKey]?.tone || 'butter');
    st.coverKind = tpl.coverKind || 'none';
    st.coverVal = tpl.coverVal || '';
    st.motto = tpl.motto || '';
    syncBaseIconRadio();

    if (el('goal-name')) el('goal-name').value = tpl.name || '';
    if (el('goal-motto')) el('goal-motto').value = st.motto;
    if (el('goal-amount')) {
      const cents = Number(tpl.amount || 0) * 100;
      el('goal-amount').value = cents > 0 && typeof planMoney === 'function' ? planMoney(cents) : String(tpl.amount || '');
      if (el('goal-amount-mirror')) el('goal-amount-mirror').textContent = el('goal-amount').value || '0';
    }
    if (form.elements.mode) {
      form.elements.mode.value = tpl.mode || 'FREE';
    }
    if (tpl.day && el('goal-installment-day')) {
      el('goal-installment-day').value = String(tpl.day);
    }
    if (el('goal-installment-amount')) {
      const instCents = Number(tpl.inst || 0) * 100;
      el('goal-installment-amount').value = instCents > 0 && typeof planMoney === 'function' ? planMoney(instCents) : (tpl.inst || '');
    }
    if (typeof wishEditorError === 'function') wishEditorError('');
    setStudioView('studio');
    sync();
  }

  function sync() {
    if (!isThemeTwo()) return;
    const root = el('goal-editor');
    const form = el('goal-editor-form');
    if (!root || !form || !el('goal-postcard-cover')) return;

    const name = (el('goal-name')?.value || '').trim();
    const rawAmt = el('goal-amount')?.value || '';
    const targetCents = parseCents(rawAmt) || 0;
    const fixed = form.elements.mode?.value === 'FIXED';
    const day = Number(el('goal-installment-day')?.value || 15);
    const instCents = parseCents(el('goal-installment-amount')?.value || '') || 0;
    const dateVal = el('goal-date')?.value || '';
    const kickoffCents = currentKickoffCents();
    const sm = STICKER_MAP[st.stickerKey] || STICKER_MAP.pig;
    const coverUrl = resolveCoverUrl(st.coverKind, st.coverVal);

    const isUnawakened = !st.isEdit && !name && !targetCents && st.coverKind === 'none' && st.stickerKey === 'pig';
    const hasStarted = st.isEdit || Boolean(name) || targetCents > 0 || st.coverKind !== 'none';

    if (el('goal-forecast')) el('goal-forecast').hidden = true;

    const presetsBlock = el('goal-quick-presets');
    if (presetsBlock) {
      presetsBlock.hidden = st.isEdit || Boolean(name) || targetCents > 0 || st.coverKind !== 'none';
    }

    // 1. Dynamic Canvas Aura
    root.dataset.wishAura = isUnawakened ? 'peach' : st.tone;

    // 2. Postcard Stage
    const coverEl = el('goal-postcard-cover');
    const photoEl = el('goal-cover-photo');
    const badgeEl = el('goal-cover-badge');
    const dressBtn = el('goal-open-dressup');
    const orbEl = el('goal-preview-orb');
    const orbImg = el('goal-preview-img');
    const etaEl = el('goal-cover-eta');
    const pcName = el('goal-preview-name');
    const pcTarget = el('goal-preview-target');
    const pcFill = el('goal-preview-fill');
    const pcMeta = el('goal-preview-meta');

    coverEl.dataset.tone = st.tone;
    if (coverUrl) {
      coverEl.classList.add('is-photo');
      photoEl.src = coverUrl;
      photoEl.hidden = false;
      badgeEl.dataset.tone = 'mint';
      badgeEl.textContent = '实拍封面';
      dressBtn.textContent = '换封面 ›';
    } else {
      coverEl.classList.remove('is-photo');
      photoEl.hidden = true;
      badgeEl.dataset.tone = st.tone;
      if (isUnawakened) {
        badgeEl.textContent = getBookLabel();
        dressBtn.textContent = '换封面 ›';
        orbEl.classList.add('is-jar');
        orbImg.src = `${assetsRoot()}wish-jar-clay.webp`;
      } else {
        badgeEl.textContent = `${sm.label} · ${fixed ? '定额' : '自由攒'}`;
        dressBtn.textContent = '换封面 ›';
        orbEl.classList.remove('is-jar');
        orbImg.src = `${assetsRoot()}category-icons/${sm.sticker}.png`;
      }
    }

    const remaining = Math.max(0, targetCents - st.savedCents);
    let etaText = '';
    if (fixed && instCents > 0 && remaining > 0) {
      const periods = Math.ceil(remaining / instCents);
      etaText = `预计 ${estimateCompletionYm(periods)}`;
    } else if (!st.isEdit && !fixed && kickoffCents > 0 && targetCents > 0) {
      etaText = `首存 ${fmtCompact(kickoffCents)}`;
    } else if (dateVal) {
      etaText = dateVal.slice(0, 7).replace('-', '.');
    }
    if (etaEl) {
      etaEl.hidden = !etaText;
      etaEl.textContent = etaText;
    }

    if (pcName) {
      pcName.textContent = name || '未命名心愿';
      pcName.classList.toggle('is-placeholder', !name);
    }
    if (pcTarget) {
      if (targetCents > 0) {
        pcTarget.classList.remove('is-muted');
        pcTarget.innerHTML = `<small>目标</small>${esc(fmtCompact(targetCents))}`;
      } else {
        pcTarget.classList.add('is-muted');
        pcTarget.textContent = '¥0';
      }
    }

    let barPct = 0;
    let metaCopy = '0%';
    let metaAccent = false;
    if (st.isEdit && targetCents > 0) {
      barPct = Math.min(100, LedgerThemes.roundWishPercent((st.savedCents * 100) / targetCents));
      metaCopy = fixed && instCents > 0
        ? `每月${day}日 · ${fmtCompact(instCents)}`
        : `已攒 ${fmtCompact(st.savedCents)}`;
    } else if (fixed && instCents > 0) {
      barPct = targetCents > 0 ? 8 : 0;
      metaCopy = `每月${day}日 · ${fmtCompact(instCents)}`;
    } else if (!fixed && kickoffCents > 0) {
      barPct = targetCents > 0 ? Math.max(9, Math.min(100, LedgerThemes.roundWishPercent((kickoffCents * 100) / targetCents))) : 10;
      metaCopy = targetCents > 0
        ? `起步 ${((kickoffCents * 100) / targetCents).toFixed(1).replace(/\.0$/, '')}%`
        : `首存 ${fmtCompact(kickoffCents)}`;
      metaAccent = true;
    }
    if (pcFill) pcFill.style.width = `${barPct}%`;
    if (pcMeta) {
      pcMeta.textContent = metaCopy;
      pcMeta.classList.toggle('is-accent', metaAccent);
    }

    // 4. 6-Slot Quick Strip
    const stripBar = root.querySelector('.wish-strip-bar');
    const customSlot = el('goal-custom-slot');
    const customImg = el('goal-custom-slot-img');
    const customLbl = el('goal-custom-slot-label');
    const isExtraSticker = !['pig', 'travel', 'camera', 'gift', 'laptop'].includes(st.stickerKey);
    const showCustomSlot = Boolean(coverUrl) || isExtraSticker;
    if (stripBar && customSlot && customImg && customLbl) {
      stripBar.classList.toggle('has-custom', showCustomSlot);
      customSlot.hidden = !showCustomSlot;
      customSlot.classList.toggle('is-active', showCustomSlot);
      if (coverUrl) {
        customImg.src = coverUrl;
        customImg.className = 'is-photo';
        customLbl.textContent = '封面';
      } else if (isExtraSticker) {
        customImg.src = `${assetsRoot()}category-icons/${sm.sticker}.png`;
        customImg.className = 'is-sticker';
        customLbl.textContent = sm.label;
      }
    }

    // 5. Target Figure & Quick Amount Chips
    const targetFig = el('goal-target-figure');
    if (targetFig) targetFig.classList.toggle('is-empty', targetCents <= 0 && !rawAmt.trim());
    const qBox = el('goal-quick-amounts');
    if (qBox) {
      qBox.querySelectorAll('[data-quick-target]').forEach(btn => {
        const match = targetCents === Number(btn.dataset.quickTarget) * 100;
        btn.classList.toggle('is-active', match);
      });
    }

    // 6. Mode Wells (Fixed Timeline vs Free Kickoff)
    const instWell = el('goal-installment-fields');
    const instDisclosure = el('goal-installment');
    const freeWell = el('goal-free-kickoff');
    if (instDisclosure) instDisclosure.hidden = true;
    if (instWell) instWell.hidden = !fixed;
    if (freeWell) freeWell.hidden = fixed || st.isEdit || !hasStarted;

    if (fixed) {
      const tlWrap = el('goal-rhythm-timeline');
      const midEl = el('goal-tl-mid');
      const endEl = el('goal-tl-end');
      if (instCents > 0 && remaining > 0) {
        if (tlWrap) tlWrap.hidden = false;
        const periods = Math.max(1, Math.ceil(remaining / instCents));
        const halfP = Math.max(1, Math.ceil(periods / 2));
        const halfAmt = Math.min(targetCents, st.savedCents + halfP * instCents);
        const daily = Math.max(1, Math.round(instCents / 30 / 100));
        if (midEl) midEl.textContent = periods > 1 ? `${halfP}期 ${fmtCompact(halfAmt)}` : '单期满额';
        if (endEl) endEl.textContent = `共 ${periods} 期 · 日均 ¥${daily}`;
      } else {
        if (tlWrap) tlWrap.hidden = true;
      }
    } else if (!st.isEdit && freeWell) {
      freeWell.querySelectorAll('[data-kickoff-cents]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.kickoffCents === st.kickoffMode));
      });
      const customWrap = el('goal-kickoff-custom-wrap');
      if (customWrap) customWrap.hidden = st.kickoffMode !== 'custom';
    }

    // 7. Earmark Account Summary
    const accSel = el('goal-earmark-account');
    const accSum = el('goal-earmark-summary');
    if (accSel && accSum) {
      const aid = Number(accSel.value || 0);
      st.preferredAccountId = aid;
      const found = getAssetAccounts().find(a => Number(a.id) === aid);
      if (found) {
        accSum.innerHTML = `<i class="wish-earmark-dot"></i>${esc(found.name)}`;
      } else {
        accSum.textContent = '不关联';
      }
    }

    // 8. Date & Reminder Labels
    const dateRow = el('goal-date-row');
    const dateSummary = el('goal-date-summary');
    const remindLbl = el('goal-remind-label');
    if (dateSummary) dateSummary.textContent = dateVal || '未设置';
    if (dateRow) dateRow.hidden = fixed;
    if (remindLbl) remindLbl.textContent = fixed ? '定存提醒' : '到期提醒';

    // 9. Bottom Commit Dock (Single crisp summary line, zero filler subtitle)
    const dockTitle = el('goal-dock-title');
    const submitBtn = el('goal-submit-btn');
    if (submitBtn) {
      submitBtn.textContent = st.isEdit ? '保存修改' : '种下心愿';
      submitBtn.classList.toggle('is-quiet', !name || targetCents <= 0);
    }
    if (dockTitle) {
      if (!name || targetCents <= 0) {
        dockTitle.textContent = name ? '请输入目标金额' : '待填写目标';
        dockTitle.classList.add('is-muted');
      } else {
        dockTitle.classList.remove('is-muted');
        if (fixed && instCents > 0 && remaining > 0) {
          const periods = Math.ceil(remaining / instCents);
          dockTitle.textContent = `${periods} 期 · ${estimateCompletionYm(periods).replace('.', '年')}月达成`;
        } else if (!st.isEdit && !fixed && kickoffCents > 0) {
          dockTitle.textContent = `目标 ${fmtCompact(targetCents)} · 首存 ${fmtCompact(kickoffCents)}`;
        } else {
          dockTitle.textContent = `目标 ${fmtCompact(targetCents)}`;
        }
      }
    }
  }

  function renderDressupSheetHtml() {
    const albumUrl = st.albumKey ? resolveCoverUrl('album', st.albumKey) : '';
    const camSel = st.coverKind === 'preset' && st.coverVal === 'wish-camera-cover.webp';
    const coastSel = st.coverKind === 'preset' && st.coverVal === 'budget-coast.webp';
    const albumSel = st.coverKind === 'album' && Boolean(st.albumKey);

    const tones = [
      ['butter', '奶油'],
      ['sky', '晴空'],
      ['mint', '薄荷'],
      ['peach', '蜜桃'],
      ['lavender', '香芋'],
    ];

    return `
      <div class="wcs-body" id="wcs-root">
        <div>
          <div class="wcs-sec-head">
            <strong>封面图</strong>
          </div>
          <div class="wcs-photo-slots">
            <button type="button" class="wcs-photo-slot${albumUrl ? '' : ' is-upload'}" data-wcs-photo="album" aria-pressed="${albumSel}">
              ${albumUrl
                ? `<img src="${esc(albumUrl)}" alt="" decoding="async"/><span class="wcs-slot-cap">${albumSel ? '相册 ✓' : '相册'}</span>`
                : `<b>＋ 相册选图</b>`}
            </button>
            <button type="button" class="wcs-photo-slot" data-wcs-photo="wish-camera-cover.webp" aria-pressed="${camSel}">
              <img src="${assetsRoot()}wish-camera-cover.webp" alt="" decoding="async"/>
              <span class="wcs-slot-cap">${camSel ? '街拍光影 ✓' : '街拍光影'}</span>
            </button>
            <button type="button" class="wcs-photo-slot" data-wcs-photo="budget-coast.webp" aria-pressed="${coastSel}">
              <img src="${assetsRoot()}budget-coast.webp" alt="" decoding="async"/>
              <span class="wcs-slot-cap">${coastSel ? '海风假日 ✓' : '海风假日'}</span>
            </button>
          </div>
        </div>

        <div>
          <div class="wcs-sec-head">
            <strong>卡面气色</strong>
          </div>
          <div class="wcs-swatches">
            ${tones.map(([k, lbl]) => `
              <button type="button" class="wcs-swatch" data-tone="${k}" data-wcs-tone="${k}" aria-pressed="${st.coverKind === 'none' && st.tone === k}">
                <i></i><span>${lbl}</span>
              </button>
            `).join('')}
          </div>
        </div>

        <div>
          <div class="wcs-sec-head">
            <strong>心愿贴纸</strong>
          </div>
          <div class="wcs-stickers">
            ${STICKER_LIST.map(item => `
              <button type="button" class="wcs-st-btn" data-wcs-sticker="${item.key}" aria-pressed="${st.coverKind === 'none' && st.stickerKey === item.key}">
                <span class="wcs-st-orb"><img src="${assetsRoot()}category-icons/${item.sticker}.png" alt="" decoding="async"/></span>
                <span>${item.label}</span>
              </button>
            `).join('')}
          </div>
        </div>

        <div class="wcs-actions">
          <button type="button" class="wcs-btn-sec" data-wcs-act="reset">恢复默认</button>
          <button type="button" class="wcs-btn-pri" data-wcs-act="apply">确定</button>
        </div>
      </div>`;
  }

  function refreshDressupSheetDom() {
    const content = el('sheet-content');
    if (!content || el('sheet')?.dataset.sheetVariant !== 'wish-cover-studio') return;
    content.innerHTML = renderDressupSheetHtml();
  }

  function openDressupSheet() {
    if (typeof window.showSheet !== 'function') return;
    dressSnapshot = {
      stickerKey: st.stickerKey,
      tone: st.tone,
      coverKind: st.coverKind,
      coverVal: st.coverVal,
      albumKey: st.albumKey,
    };
    window.showSheet('装扮心愿卡面', renderDressupSheetHtml(), 'wish-cover-studio');
    const sheet = el('sheet');
    if (!sheet) return;

    const onCloseRestore = () => {
      sheet.removeEventListener('close', onCloseRestore);
      if (dressSnapshot) {
        Object.assign(st, dressSnapshot);
        dressSnapshot = null;
        syncBaseIconRadio();
        sync();
      }
    };
    sheet.addEventListener('close', onCloseRestore);

    sheet.onclick = ev => {
      const btn = ev.target.closest('button');
      if (!btn || !sheet.open || sheet.dataset.sheetVariant !== 'wish-cover-studio') return;

      if (btn.dataset.wcsPhoto) {
        const kind = btn.dataset.wcsPhoto;
        if (kind === 'album') {
          const bridge = typeof native !== 'undefined' ? native : window.LedgerNative;
          if (bridge?.pickWishPhoto && bridge?.newPlanRequest) {
            photoPickReq = bridge.newPlanRequest();
            btn.disabled = true;
            bridge.pickWishPhoto(st.book || 'default', photoPickReq);
            return;
          }
          if (st.albumKey) {
            st.coverKind = 'album';
            st.coverVal = st.albumKey;
          }
        } else {
          if (st.coverKind === 'preset' && st.coverVal === kind) {
            st.coverKind = 'none';
            st.coverVal = '';
          } else {
            st.coverKind = 'preset';
            st.coverVal = kind;
          }
        }
        sync();
        refreshDressupSheetDom();
        return;
      }

      if (btn.dataset.wcsTone) {
        st.tone = btn.dataset.wcsTone;
        st.coverKind = 'none';
        st.coverVal = '';
        sync();
        refreshDressupSheetDom();
        return;
      }

      if (btn.dataset.wcsSticker) {
        const nextKey = btn.dataset.wcsSticker;
        const meta = STICKER_MAP[nextKey] || STICKER_MAP.pig;
        st.stickerKey = nextKey;
        st.tone = meta.tone;
        st.coverKind = 'none';
        st.coverVal = '';
        syncBaseIconRadio();
        sync();
        refreshDressupSheetDom();
        return;
      }

      if (btn.dataset.wcsAct === 'reset') {
        st.stickerKey = 'pig';
        st.tone = 'butter';
        st.coverKind = 'none';
        st.coverVal = '';
        syncBaseIconRadio();
        sync();
        refreshDressupSheetDom();
        return;
      }

      if (btn.dataset.wcsAct === 'apply') {
        dressSnapshot = null;
        window.closeSheet?.(false);
        sync();
      }
    };
  }

  function receivePhoto(data) {
    if (!photoPickReq || !data || data.requestId !== photoPickReq) return false;
    photoPickReq = 0;
    if (data.cancelled) {
      refreshDressupSheetDom();
      return true;
    }
    if (data.error) {
      if (typeof notify === 'function') notify(data.error);
      refreshDressupSheetDom();
      return true;
    }
    if (data.key) {
      st.albumKey = data.key;
      st.coverKind = 'album';
      st.coverVal = data.key;
      sync();
      refreshDressupSheetDom();
    }
    return true;
  }

  function bindOnce() {
    if (bound) return;
    const root = el('goal-editor');
    if (!root) return;
    bound = true;

    root.addEventListener('click', event => {
      if (!isThemeTwo()) return;
      const btn = event.target.closest('button');
      if (!btn) return;

      if (btn.id === 'goal-head-action') {
        if (st.view === 'gallery') {
          setStudioView('studio');
        } else if (st.isEdit) {
          openDressupSheet();
        } else {
          setStudioView('gallery');
        }
        return;
      }

      if (btn.id === 'goal-open-dressup' || btn.id === 'goal-more-dressup' || btn.id === 'goal-custom-slot') {
        openDressupSheet();
        return;
      }

      if (btn.id === 'goal-open-gallery-inline') {
        setStudioView('gallery');
        return;
      }

      if (btn.dataset.goalPresetId) {
        applyTemplate(QUICK_PRESET_MAP[btn.dataset.goalPresetId]);
        return;
      }

      if (btn.dataset.quickTarget) {
        const cents = Number(btn.dataset.quickTarget) * 100;
        const amtInput = el('goal-amount');
        if (amtInput) {
          amtInput.value = typeof planMoney === 'function' ? planMoney(cents) : String(btn.dataset.quickTarget);
          if (el('goal-amount-mirror')) el('goal-amount-mirror').textContent = amtInput.value;
        }
        if (typeof wishEditorError === 'function') wishEditorError('');
        sync();
        return;
      }

      if (btn.dataset.kickoffCents !== undefined) {
        st.kickoffMode = btn.dataset.kickoffCents;
        sync();
        if (st.kickoffMode === 'custom') {
          el('goal-kickoff-custom')?.focus();
        }
        return;
      }

      if (btn.dataset.galCat) {
        st.galleryCat = btn.dataset.galCat;
        renderGallery();
        return;
      }

      if (btn.dataset.galTemplate) {
        const tpl = GALLERY_TEMPLATES.find(t => t.id === btn.dataset.galTemplate);
        if (tpl) applyTemplate(tpl);
      }
    });

    root.addEventListener('change', event => {
      if (!isThemeTwo()) return;
      const t = event.target;
      if (t?.name === 'icon' && STICKER_MAP[t.value]) {
        st.stickerKey = t.value;
        st.tone = STICKER_MAP[t.value].tone;
        st.coverKind = 'none';
        st.coverVal = '';
        sync();
        return;
      }
      if (t?.id === 'goal-earmark-account' || t?.name === 'mode' || t?.id === 'goal-installment-day' || t?.id === 'goal-date') {
        sync();
      }
    });

    root.addEventListener('input', event => {
      if (!isThemeTwo()) return;
      if (event.target?.id === 'goal-kickoff-custom' || event.target?.id === 'goal-motto') {
        sync();
      }
    });
  }

  function init(ctx, goal, preset) {
    if (!isThemeTwo() || !el('goal-postcard-cover')) return;
    bindOnce();
    normalizeInstallmentDayOptions();

    st.book = ctx?.book || 'default';
    st.goalId = Number(goal?.id || 0);
    st.isEdit = Boolean(st.goalId);
    st.savedCents = Number(goal?.saved || 0);
    st.galleryCat = 'all';
    st.kickoffMode = '0';
    if (el('goal-kickoff-custom')) el('goal-kickoff-custom').value = '';

    let preferredAcc = 0;
    if (goal?.id) {
      const savedStyle = window.ThemeTwoWishSavings?.getSavedWishStyle?.(st.book, goal.id);
      if (savedStyle) {
        st.stickerKey = STICKER_MAP[savedStyle.stickerKey] ? savedStyle.stickerKey : (goal.icon || 'pig');
        st.tone = savedStyle.tone || (STICKER_MAP[st.stickerKey]?.tone || 'butter');
        st.coverKind = savedStyle.coverKind || 'none';
        st.coverVal = savedStyle.coverVal || '';
        st.albumKey = savedStyle.coverKind === 'album' ? savedStyle.coverVal : '';
        st.motto = savedStyle.motto || '';
        preferredAcc = Number(savedStyle.preferredAccountId || 0);
      } else {
        st.stickerKey = STICKER_MAP[goal.icon] ? goal.icon : 'pig';
        st.tone = STICKER_MAP[st.stickerKey]?.tone || 'butter';
        st.coverKind = goal.icon === 'camera' ? 'preset' : 'none';
        st.coverVal = goal.icon === 'camera' ? 'wish-camera-cover.webp' : '';
        st.albumKey = '';
        st.motto = '';
      }
      if (!preferredAcc && Array.isArray(goal.buckets)) {
        const linked = goal.buckets.filter(b => b.accountUid && Number(b.saved ?? b.amountCents ?? 0) > 0);
        if (linked.length === 1) {
          const matchAcc = getAssetAccounts().find(a => a.uid === linked[0].accountUid);
          if (matchAcc) preferredAcc = Number(matchAcc.id);
        }
      }
    } else if (preset) {
      const foundTpl = GALLERY_TEMPLATES.find(t => t.icon === preset.icon || t.stickerKey === preset.icon);
      st.stickerKey = STICKER_MAP[preset.icon] ? preset.icon : 'pig';
      st.tone = STICKER_MAP[st.stickerKey]?.tone || 'butter';
      st.coverKind = preset.icon === 'camera' ? 'preset' : 'none';
      st.coverVal = preset.icon === 'camera' ? 'wish-camera-cover.webp' : '';
      st.albumKey = '';
      st.motto = foundTpl?.motto || '';
    } else {
      st.stickerKey = 'pig';
      st.tone = 'butter';
      st.coverKind = 'none';
      st.coverVal = '';
      st.albumKey = '';
      st.motto = '';
    }

    if (el('goal-motto')) el('goal-motto').value = st.motto;
    populateAccountSelect(preferredAcc);
    syncBaseIconRadio();
    setStudioView('studio');
    sync();
  }

  function ensureReminderDateForFixed() {
    if (!isThemeTwo()) return;
    const form = el('goal-editor-form');
    const dateInput = el('goal-date');
    if (!form || !dateInput || dateInput.value) return;
    if (form.elements.mode?.value === 'FIXED') {
      const targetCents = parseCents(el('goal-amount')?.value || '') || 0;
      const instCents = parseCents(el('goal-installment-amount')?.value || '') || 0;
      const remaining = Math.max(0, targetCents - st.savedCents);
      const months = instCents > 0 && remaining > 0 ? Math.ceil(remaining / instCents) : 6;
      const day = Number(el('goal-installment-day')?.value || 15);
      dateInput.value = estimateCompletionIso(months, day);
    }
  }

  function validateExtra() {
    if (!isThemeTwo() || st.isEdit) return '';
    const form = el('goal-editor-form');
    if (form?.elements?.mode?.value === 'FREE' && st.kickoffMode === 'custom') {
      const raw = (el('goal-kickoff-custom')?.value || '').trim();
      if (!raw) return '请输入首笔开张金额，或切换为「暂不存」';
      const cents = parseCents(raw);
      if (!cents || cents <= 0) return '首笔金额需大于零、最多两位小数';
    }
    return '';
  }

  function afterSave(ctx, savedPayload) {
    if (!isThemeTwo()) return { goalId: ctx?.id || 0, kickoffCents: 0, accountId: 0 };
    let resolvedId = Number(ctx?.id || 0);
    if (!resolvedId) {
      try {
        const po = typeof planOverview === 'function' ? planOverview() : window.ledgerView?.summary?.plans;
        const candidates = (po?.goals || []).filter(g => g.name === savedPayload.name);
        if (candidates.length) {
          resolvedId = Math.max(...candidates.map(g => Number(g.id || 0)));
        }
      } catch (_) {}
    }
    if (resolvedId > 0) {
      window.ThemeTwoWishSavings?.saveWishStyle?.(ctx.book, resolvedId, {
        stickerKey: st.stickerKey,
        tone: st.tone,
        coverKind: st.coverKind,
        coverVal: st.coverVal,
        motto: (el('goal-motto')?.value || '').trim(),
        preferredAccountId: Number(el('goal-earmark-account')?.value || 0),
      });
    }
    return {
      goalId: resolvedId,
      kickoffCents: currentKickoffCents(),
      accountId: Number(el('goal-earmark-account')?.value || 0),
    };
  }

  function preferredAccountFor(book, goalId) {
    const saved = window.ThemeTwoWishSavings?.getSavedWishStyle?.(book, goalId);
    return Number(saved?.preferredAccountId || 0);
  }

  function backFromSubView() {
    if (isThemeTwo() && st.view === 'gallery') {
      setStudioView('studio');
      return true;
    }
    return false;
  }

  function handleBack() {
    if (backFromSubView()) return true;
    if (typeof closeGoalEditor === 'function') closeGoalEditor(true);
    return true;
  }

  return {
    init,
    sync,
    ensureReminderDateForFixed,
    validateExtra,
    afterSave,
    preferredAccountFor,
    receivePhoto,
    backFromSubView,
    handleBack,
  };
})();
