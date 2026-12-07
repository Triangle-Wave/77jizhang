'use strict';

function themeTwoLedgerBooksPage(assets) {
  const backIcon = '<svg class="budget-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.2 3.2 5.4 8l4.8 4.8"/></svg>';
  const plusIcon = '<svg class="budget-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3.2v9.6M3.2 8h9.6"/></svg>';
  return `
  <section id="ledger-books" class="screen app ledger-books-page" aria-labelledby="ledger-books-title" inert>
    <header class="lb-header">
      <button type="button" id="ledger-books-back" class="lb-back-btn" aria-label="返回">${backIcon}</button>
      <h1 id="ledger-books-title" tabindex="-1">账本空间</h1>
      <div class="lb-header-side">
        <button type="button" id="ledger-books-head-btn" class="lb-head-pill is-coral">${plusIcon}<span>新建</span></button>
        <button type="button" id="ledger-books-more-btn" class="lb-more-btn" aria-label="编辑与协作" hidden>
          <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><circle cx="4.5" cy="10" r="1.6"/><circle cx="10" cy="10" r="1.6"/><circle cx="15.5" cy="10" r="1.6"/></svg>
        </button>
      </div>
    </header>
    <div id="ledger-books-body" class="lb-body"></div>
  </section>`;
}

window.ThemeTwoLedgerBooks = (() => {
  const DEFAULT_BOOK_NAME = '日常账本';
  const TONE_STORAGE_KEY = 't2_book_cover_tones_v1';
  const COVER_TONES = [
    { id: 'peach', label: '蜜桃粉' },
    { id: 'mint', label: '薄荷绿' },
    { id: 'sky', label: '天空蓝' },
    { id: 'butter', label: '奶油黄' },
    { id: 'lavender', label: '香芋紫' },
  ];
  const BOOK_ICONS = [
    { id: 'travel', label: '旅行', sticker: 'flight.png', defaultTone: 'sky' },
    { id: 'home', label: '合租', sticker: 'housing.png', defaultTone: 'mint' },
    { id: 'decor', label: '装修', sticker: 'renovation.png', defaultTone: 'butter' },
    { id: 'work', label: '副业', sticker: 'business.png', defaultTone: 'butter' },
    { id: 'wedding', label: '婚礼', sticker: 'jewelry.png', defaultTone: 'lavender' },
    { id: 'car', label: '爱车', sticker: 'car.png', defaultTone: 'sky' },
    { id: 'study', label: '学习', sticker: 'education.png', defaultTone: 'butter' },
    { id: 'baby', label: '亲子', sticker: 'baby.png', defaultTone: 'mint' },
    { id: 'pet', label: '宠物', sticker: 'pet.png', defaultTone: 'peach' },
    { id: 'gift', label: '礼金', sticker: 'gift.png', defaultTone: 'lavender' },
    { id: 'daily', label: '日常', sticker: 'stationery.png', defaultTone: 'peach' },
  ];
  const ICON_META = new Map(BOOK_ICONS.map(item => [item.id, item]));
  const MEMBER_TONES = ['peach', 'mint', 'sky', 'butter', 'lavender'];

  const SVG = {
    plus: '<svg class="budget-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3.2v9.6M3.2 8h9.6"/></svg>',
    swap: '<svg class="budget-icon lb-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5.5h10m-2.6-2.5L13 5.5 10.4 8M13 11H3m2.6-2.5L3 11l2.6 2.5"/></svg>',
    ticket: '<svg class="budget-icon lb-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.2 5.2a1.2 1.2 0 0 1 1.2-1.2h9.2a1.2 1.2 0 0 1 1.2 1.2v1.4a1.4 1.4 0 0 0 0 2.8v1.4a1.2 1.2 0 0 1-1.2 1.2H3.4a1.2 1.2 0 0 1-1.2-1.2V9.4a1.4 1.4 0 0 0 0-2.8V5.2Z"/><path d="M6.3 4.4v7.2" stroke-dasharray="1.6 1.6"/></svg>',
    sparkle: '<svg class="budget-icon lb-ico-fill" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 2.2 9.4 6.6 13.8 8 9.4 9.4 8 13.8 6.6 9.4 2.2 8 6.6 6.6Z"/></svg>',
    check: '<svg class="budget-icon lb-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3.5 8.3 3 3 6-6.3"/></svg>',
    copy: '<svg class="budget-icon lb-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5.5" y="5.5" width="7.5" height="7.5" rx="1.8"/><path d="M10.5 5.5V4.2A1.7 1.7 0 0 0 8.8 2.5H4.2A1.7 1.7 0 0 0 2.5 4.2v4.6a1.7 1.7 0 0 0 1.7 1.7h1.3"/></svg>',
    chevron: '<svg class="budget-icon lb-chevron" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.2 2.4 7.8 6l-3.6 3.6"/></svg>',
    receipt: '<svg class="budget-icon lb-receipt-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.2 2.4h9.6v11.2l-1.6-1.1-1.6 1.1-1.6-1.1-1.6 1.1-1.6-1.1-1.6 1.1V2.4z"/><path d="M5.5 6h5M5.5 8.8h3.4"/></svg>',
  };

  const ui = {
    view: 'shelf', // shelf | detail | editor | share | join
    prevSubView: '', // '' | shelf | detail
    directSubEntry: false,
    filter: 'all', // all | custom | shared
    detailUid: '',
    shareUid: '',
    editorBookUid: '',
    editorIcon: 'travel',
    editorTone: 'sky',
    editorAfterCreate: null,
    joinPrefill: '',
    returnPage: 'home',
    returnTriggerSelector: '',
    returnManual: null,
    booksData: null,
    booksError: '',
    detailReport: null,
    detailError: '',
    detailToolsOpen: false,
  };

  function el(id) { return document.getElementById(id); }
  function assetsRoot() { return window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/'; }
  function esc(val) {
    if (typeof window.escapeText === 'function') return window.escapeText(val);
    return String(val ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function toast(msg) { if (typeof window.notify === 'function') window.notify(msg); }
  function fmtMoney(cents) {
    const abs = Math.abs(Number(cents || 0));
    if (typeof window.money === 'function') return window.money(abs);
    return (abs / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function fmtCompact(cents) {
    return fmtMoney(cents).replace(/\.00$/, '');
  }
  function currentMonthIso() {
    if (typeof window.localMonth === 'function') return window.localMonth(Date.now());
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }
  function currentMonthLabel() {
    return `${Number(currentMonthIso().slice(5, 7))}月`;
  }
  function fmtShortDate(ms) {
    if (!ms) return '';
    if (typeof window.localTime === 'function') {
      const iso = window.localTime(Number(ms));
      return `${Number(iso.slice(5, 7))}月${Number(iso.slice(8, 10))}日`;
    }
    const d = new Date(Number(ms));
    return `${d.getMonth() + 1}月${d.getDate()}日`;
  }
  function stickerSrc(iconId) {
    const entry = ICON_META.get(iconId) || ICON_META.get('daily');
    return `${assetsRoot()}category-icons/${entry.sticker}`;
  }
  function stickerImg(iconId, cls = 'ca-gb-sticker') {
    return `<img class="${cls}" src="${stickerSrc(iconId)}" alt="" decoding="async" draggable="false">`;
  }
  function rememberTriggerSelector(trigger) {
    if (!trigger || !(trigger instanceof Element)) return '';
    if (trigger.id) return `#${CSS.escape(trigger.id)}`;
    if (trigger.dataset?.service) return `[data-service="${CSS.escape(trigger.dataset.service)}"]`;
    return '';
  }

  function readToneStore() {
    try {
      const raw = localStorage.getItem(TONE_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      return {};
    }
  }
  function writeToneStore(uid, tone) {
    if (!uid || !COVER_TONES.some(t => t.id === tone)) return;
    try {
      const next = readToneStore();
      next[uid] = tone;
      localStorage.setItem(TONE_STORAGE_KEY, JSON.stringify(next));
    } catch (_) {}
  }
  function defaultToneForIcon(iconId) {
    return ICON_META.get(iconId)?.defaultTone || 'peach';
  }
  function resolveBookTone(book) {
    if (!book || book.isDefault || !book.uid) return 'peach';
    const stored = readToneStore()[book.uid];
    if (COVER_TONES.some(t => t.id === stored)) return stored;
    if (book.shared?.isShared) return 'mint';
    return defaultToneForIcon(book.icon);
  }

  function readBooks() {
    const b = window.LedgerNative;
    const curMonth = currentMonthIso();
    if (!b || typeof b.ledgerBooks !== 'function') {
      ui.booksData = {
        ok: true,
        vipActive: Boolean(window.LedgerVip?.isActive?.()),
        activeBookUid: window.LedgerBooks?.activeBookUid?.() ?? null,
        maxCustomBooks: 20,
        books: [{
          uid: null,
          name: DEFAULT_BOOK_NAME,
          icon: 'daily',
          isDefault: true,
          totalBudgetCents: null,
          expenseCents: 0,
          recordCount: 0,
          allTimeExpenseCents: 0,
          allTimeRecordCount: 0,
          shared: null,
          aa: null,
        }],
      };
      ui.booksError = '';
      return true;
    }
    try {
      const parsed = JSON.parse(b.ledgerBooks(curMonth));
      if (!parsed?.ok) {
        ui.booksData = null;
        ui.booksError = parsed?.error || '账本列表读取失败';
        return false;
      }
      ui.booksData = parsed;
      ui.booksError = '';
      return true;
    } catch (_) {
      ui.booksData = null;
      ui.booksError = '账本列表读取失败，请重试';
      return false;
    }
  }

  function readRuleCount() {
    const b = window.LedgerNative;
    if (!b || typeof b.merchantCategoryRules !== 'function') return null;
    try {
      const res = JSON.parse(b.merchantCategoryRules());
      if (!res?.ok || !Array.isArray(res.rules)) return null;
      return res.rules.filter(r => r && r.targetBookUid).length;
    } catch (_) {
      return null;
    }
  }

  function normalizeFlavorSlices(rawSlices) {
    if (!Array.isArray(rawSlices) || !rawSlices.length) return [];
    const items = rawSlices.map(s => ({
      name: String(s.name || '其他'),
      pct: Math.max(1, Math.round(Number(s.rawPct || 0))),
    }));
    const sum = items.reduce((acc, it) => acc + it.pct, 0);
    if (sum !== 100 && items.length > 0) {
      let maxIdx = 0;
      for (let i = 1; i < items.length; i++) {
        if (items[i].pct > items[maxIdx].pct) maxIdx = i;
      }
      items[maxIdx].pct = Math.max(1, items[maxIdx].pct + (100 - sum));
    }
    return items;
  }

  function readActiveBookFlavor(activeBook) {
    if (!activeBook) return [];
    const b = window.LedgerNative;
    if (activeBook.uid && b && typeof b.bookSummaryReport === 'function') {
      try {
        const res = JSON.parse(b.bookSummaryReport(activeBook.uid));
        if (res?.ok && Array.isArray(res.topCategories) && res.topCategories.length) {
          return normalizeFlavorSlices(res.topCategories.slice(0, 3).map(item => ({
            name: item.name,
            rawPct: Number(item.sharePct || 0),
          })));
        }
      } catch (_) {}
    }
    if (!activeBook.uid && typeof monthRecords === 'function' && typeof categoryTotals === 'function') {
      try {
        const sameBook = (typeof ledgerView === 'undefined' || (ledgerView?.summary?.activeBookUid ?? null) === null);
        if (sameBook) {
          const expList = monthRecords().filter(r => r && r.direction !== 'INCOME' && Number(r.amountCents || 0) > 0);
          const total = expList.reduce((sum, r) => sum + Number(r.amountCents || 0), 0);
          if (total > 0) {
            const grouped = categoryTotals(expList).slice(0, 3);
            return normalizeFlavorSlices(grouped.map(g => ({
              name: g.name,
              rawPct: (Number(g.amount || 0) * 100) / total,
            })));
          }
        }
      } catch (_) {}
    }
    return [];
  }

  function readDetailReport(book) {
    if (!book?.uid) {
      ui.detailReport = null;
      ui.detailError = '';
      return false;
    }
    const b = window.LedgerNative;
    if (!b || typeof b.bookSummaryReport !== 'function') {
      ui.detailReport = {
        ok: true,
        book: {
          uid: book.uid,
          name: book.name,
          icon: book.icon,
          totalBudgetCents: book.totalBudgetCents ?? null,
        },
        expenseCents: Number(book.allTimeExpenseCents || 0),
        incomeCents: 0,
        expenseCount: Number(book.allTimeRecordCount || 0),
        incomeCount: 0,
        spanDays: book.allTimeRecordCount > 0 ? 1 : 0,
        budgetUsedPct: book.totalBudgetCents > 0
          ? Math.round((Number(book.allTimeExpenseCents || 0) * 1000) / Number(book.totalBudgetCents)) / 10
          : null,
        topCategories: [],
        recentRecords: [],
      };
      ui.detailError = '';
      return true;
    }
    try {
      const res = JSON.parse(b.bookSummaryReport(book.uid));
      if (!res?.ok) {
        ui.detailReport = null;
        ui.detailError = res?.error || '项目详情读取失败';
        return false;
      }
      ui.detailReport = res;
      ui.detailError = '';
      return true;
    } catch (_) {
      ui.detailReport = null;
      ui.detailError = '项目详情读取失败，请重试';
      return false;
    }
  }

  function leaveModule() {
    const dest = ui.returnPage && ui.returnPage !== 'ledger-books' ? ui.returnPage : 'home';
    const sel = ui.returnTriggerSelector;
    const savedManual = ui.returnManual;
    ui.returnManual = null;
    ui.directSubEntry = false;
    if (typeof go === 'function') go(dest, null, false);
    if (savedManual && typeof beginManual === 'function') {
      try {
        if (typeof manualType !== 'undefined') manualType = savedManual.type === 'income' ? 'income' : 'expense';
        if (typeof manualCategory !== 'undefined') manualCategory = savedManual.category || '餐饮';
        if (typeof manualSubCategory !== 'undefined') manualSubCategory = savedManual.subCategory || '';
        if (typeof manualReimbursePending !== 'undefined') manualReimbursePending = Boolean(savedManual.reimbursePending);
        if (typeof manualPrefillMerchant !== 'undefined') manualPrefillMerchant = savedManual.merchant || '';
        if (typeof themeTwoIcons !== 'undefined' && themeTwoIcons?.restoreBill) {
          themeTwoIcons.restoreBill(savedManual.billIcon);
        }
        if (el('manual-amount')) el('manual-amount').value = savedManual.amount || '';
        window.ThemeTwoManualKeypad?.reset?.(savedManual.amount || '', { skipRemember: true });
        if (el('manual-note')) el('manual-note').value = savedManual.note || '';
        if (el('manual-occurred-at')) el('manual-occurred-at').value = savedManual.occurredAt || '';
        beginManual(false);
        if (savedManual.keypadOpen) {
          window.ThemeTwoManualKeypad?.setKeypadOpen?.(true, { focusAmount: false });
        }
        window.LedgerBooks?.paintBars?.();
        return true;
      } catch (_) {}
    }
    if (sel) {
      (el(dest)?.querySelector(sel) || document.querySelector(sel))?.focus?.({ preventScroll: true });
    } else if (dest === 'home') {
      document.querySelector('[data-service="books"]')?.focus?.({ preventScroll: true });
    }
    return true;
  }

  function activateBook(bookUid, bookName, openLedger = false) {
    const b = window.LedgerNative;
    const targetBook = ui.booksData?.books?.find(item => (item.uid || '') === (bookUid || ''));
    const vip = Boolean(ui.booksData?.vipActive || window.LedgerVip?.isActive?.());
    if (ui.returnManual && bookUid && !vip && !targetBook?.shared?.isShared) {
      window.LedgerBooks?.handleVipRequired?.({ error: '开通 VIP 后可将新账单记入自定义账本' });
      return false;
    }
    if (!b || typeof b.selectBook !== 'function') {
      if (openLedger) {
        toast('无法连接账本服务');
        return false;
      }
      readBooks();
      if (ui.returnManual) {
        leaveModule();
      } else {
        render();
      }
      toast(`已切换至「${bookName || DEFAULT_BOOK_NAME}」`);
      return true;
    }
    try {
      const res = JSON.parse(b.selectBook(bookUid || ''));
      if (!res?.ok) {
        toast(res?.error || '切换账本失败');
        return false;
      }
      window.refresh?.(true);
      if (openLedger) {
        ui.returnManual = null;
        if (typeof go === 'function') go('ledger', null, false);
      } else if (ui.returnManual) {
        toast(`已切换至「${bookName || DEFAULT_BOOK_NAME}」`);
        leaveModule();
      } else {
        readBooks();
        render();
        toast(`已切换至「${bookName || DEFAULT_BOOK_NAME}」`);
      }
      return true;
    } catch (_) {
      toast('切换账本失败，请重试');
      return false;
    }
  }

  function syncHeader(mode, meta = null) {
    const pageEl = el('ledger-books');
    const titleEl = el('ledger-books-title');
    const headBtn = el('ledger-books-head-btn');
    const moreBtn = el('ledger-books-more-btn');
    if (!pageEl || !titleEl || !headBtn || !moreBtn) return;

    pageEl.dataset.view = mode;
    moreBtn.hidden = true;
    headBtn.hidden = false;
    headBtn.disabled = false;

    if (mode === 'detail' && meta) {
      const tone = resolveBookTone(meta);
      const isActive = (meta.uid ?? null) === (ui.booksData?.activeBookUid ?? null);
      pageEl.dataset.tone = tone;
      titleEl.textContent = meta.name || '专项账本';
      moreBtn.hidden = false;
      moreBtn.setAttribute('aria-expanded', String(ui.detailToolsOpen));
      moreBtn.onclick = () => {
        ui.detailToolsOpen = !ui.detailToolsOpen;
        renderDetail();
      };
      headBtn.className = isActive ? 'lb-head-pill is-current' : 'lb-head-pill is-coral';
      headBtn.innerHTML = isActive ? `<span>当前使用</span>` : `<span>设为当前</span>`;
      headBtn.disabled = isActive;
      headBtn.onclick = () => {
        if (!isActive) activateBook(meta.uid, meta.name, false);
      };
      return;
    }

    if (mode === 'editor') {
      pageEl.dataset.tone = 'peach';
      const isEdit = Boolean(ui.editorBookUid);
      const vip = Boolean(ui.booksData?.vipActive || window.LedgerVip?.isActive?.());
      titleEl.textContent = isEdit ? '编辑专项账本' : '定制专项账本';
      headBtn.className = 'lb-head-pill is-coral';
      headBtn.innerHTML = `<span>${isEdit ? '保存修改' : (vip ? '保存启用' : 'VIP 启用')}</span>`;
      headBtn.onclick = () => {
        const form = el('book-editor-form');
        if (form) form.requestSubmit();
      };
      return;
    }

    if (mode === 'share') {
      pageEl.dataset.tone = 'mint';
      titleEl.textContent = '多人共享协作';
      headBtn.hidden = true;
      return;
    }

    if (mode === 'join') {
      pageEl.dataset.tone = 'mint';
      titleEl.textContent = '口令加入共享';
      headBtn.className = 'lb-head-pill is-mint';
      headBtn.innerHTML = '<span>免费加入</span>';
      headBtn.onclick = () => {
        const form = el('book-join-form');
        if (form) form.requestSubmit();
      };
      return;
    }

    const activeUid = ui.booksData?.activeBookUid ?? null;
    const activeBook = ui.booksData?.books?.find(b => (b.uid ?? null) === activeUid);
    pageEl.dataset.tone = resolveBookTone(activeBook);
    titleEl.textContent = '账本空间';
    headBtn.className = 'lb-head-pill is-coral';
    headBtn.innerHTML = `${SVG.plus}<span>新建</span>`;
    headBtn.onclick = () => handleCreateTrigger();
  }

  function handleCreateTrigger(presetIcon = 'travel') {
    if (!ui.booksData) readBooks();
    const data = ui.booksData;
    if (!data) return;
    const customCount = data.books.filter(b => !b.isDefault).length;
    if (customCount >= Number(data.maxCustomBooks || 20)) {
      toast(`自定义账本最多创建 ${data.maxCustomBooks || 20} 个`);
      return;
    }
    openEditor(null, null, presetIcon);
  }

  function renderGalleryBookCard(book, activeUid, vip) {
    const uid = book.uid || '';
    const isActive = (book.uid ?? null) === (activeUid ?? null);
    const tone = resolveBookTone(book);
    const isShared = Boolean(book.shared?.isShared);
    const memberCount = Number(book.shared?.memberCount || 1);
    const locked = !book.isDefault && !vip && !isShared;
    const totalBudget = book.totalBudgetCents != null ? Number(book.totalBudgetCents) : null;
    const hasBudget = totalBudget != null && totalBudget > 0;
    const cumExpense = Number(book.allTimeExpenseCents || 0);
    const monthExpense = Number(book.expenseCents || 0);
    const pct = hasBudget ? Math.max(0, Math.min(100, Math.round((cumExpense * 100) / totalBudget))) : 0;
    const over = hasBudget && cumExpense > totalBudget;

    let topBadgeHtml = '';
    if (isActive) {
      topBadgeHtml = '<span class="ca-gb-ribbon" aria-label="当前使用中">使用中</span>';
    } else if (isShared) {
      topBadgeHtml = `<span class="ca-gb-badge is-mint">${!vip ? '共享 · 免费记' : `${memberCount}人共享`}</span>`;
    } else if (locked) {
      topBadgeHtml = '<span class="ca-gb-badge is-muted">只读可查</span>';
    } else if (hasBudget) {
      topBadgeHtml = `<span class="ca-gb-badge is-tone">${over ? '已超支' : `预算 ${pct}%`}</span>`;
    }

    const numsHtml = hasBudget
      ? `<div class="ca-gb-nums-wrap">
           <div class="ca-gb-nums">¥${esc(fmtCompact(cumExpense))}<small> / ${esc(fmtCompact(totalBudget))}</small></div>
           <div class="ca-gb-meter" aria-hidden="true"><span class="${over ? 'is-over' : ''}" style="width:${pct}%"></span></div>
         </div>`
      : `<div class="ca-gb-nums">¥${esc(fmtMoney(monthExpense))}<small> · ${isShared ? '实时同步' : `${Number(book.recordCount || 0)} 笔`}</small></div>`;

    const rightActionHtml = book.isDefault
      ? `<button type="button" class="ca-more-link" data-open-ledger="">明细 ›</button>`
      : isShared
        ? `<button type="button" class="ca-more-link" data-open-share="${esc(uid)}">协作 ›</button>`
        : `<button type="button" class="ca-more-link" data-open-detail="${esc(uid)}">详情 ›</button>`;

    return `
      <article class="ca-gallery-book book-list-item${isActive ? ' is-current active' : ''}" data-tone="${esc(tone)}">
        <button type="button" class="ca-gb-cover" data-tone="${esc(tone)}" data-cover-book="${esc(uid)}"
          aria-label="${esc(book.name)}${book.isDefault ? '，查看账单流水' : '，查看账本详情'}">
          ${topBadgeHtml}
          ${stickerImg(book.icon, 'ca-gb-sticker')}
        </button>
        <div class="ca-gb-belly">
          <div class="ca-gb-title-row">
            <strong class="ca-gb-title">${esc(book.name)}</strong>
            ${book.isDefault ? '<span class="ca-gb-tag">默认</span>' : ''}
          </div>
          ${numsHtml}
          <div class="ca-gb-foot">
            <button type="button" class="ca-switch-pill ${isActive ? 'is-on' : 'is-idle'}"
              data-select-book="${esc(uid)}" aria-pressed="${isActive}">
              ${isActive ? `${SVG.check}<span>当前使用</span>` : '<span>设为当前</span>'}
            </button>
            ${rightActionHtml}
          </div>
        </div>
      </article>`;
  }

  function renderNewBookSlot(customCount, maxCustom, vip) {
    return `
      <div class="ca-dashed-book" id="book-create-slot">
        <button type="button" class="ca-dashed-main" id="book-create-btn">
          <div class="ca-db-top">
            <span class="ca-db-plus" aria-hidden="true">＋</span>
            ${vip
              ? `<span class="ca-count-micro">${customCount} / ${maxCustom}</span>`
              : `<span class="ca-vip-micro">${SVG.sparkle}<span>VIP 专属</span></span>`}
          </div>
          <div class="ca-db-copy">
            <strong>添置新账本</strong>
            <small>独立核算跨月预算</small>
          </div>
        </button>
        <div class="ca-db-tags" aria-label="快捷场景创本">
          <button type="button" data-quick-preset="travel">旅行</button>
          <button type="button" data-quick-preset="decor">装修</button>
          <button type="button" data-quick-preset="work">副业</button>
        </div>
      </div>`;
  }

  function renderCompanionJoinSlot() {
    return `
      <button type="button" class="ca-dashed-book is-mint-slot" id="lb-shelf-join-slot">
        <div class="ca-db-top">
          ${stickerImg('daily', 'ca-slot-sticker').replace('stationery.png', 'split.png')}
          <span class="ca-free-micro">好友免费</span>
        </div>
        <div class="ca-db-copy">
          <strong>口令加入账本</strong>
          <small>输入 77BOOK 码 · 最多 5 人</small>
        </div>
      </button>`;
  }

  function renderShelf() {
    const body = el('ledger-books-body');
    if (!body) return;
    syncHeader('shelf', null);

    if (ui.booksError) {
      body.innerHTML = `
        <div class="lb-error-card" role="alert">
          <p>${esc(ui.booksError)}</p>
          <button type="button" class="lb-retry-pill" id="lb-retry-btn">重试</button>
        </div>`;
      el('lb-retry-btn').onclick = () => { readBooks(); render(); };
      return;
    }

    const data = ui.booksData;
    const books = Array.isArray(data?.books) ? data.books : [];
    const vip = Boolean(data?.vipActive);
    const activeUid = data?.activeBookUid ?? null;
    const activeBook = books.find(b => (b.uid ?? null) === activeUid) || books[0] || {
      uid: null, name: DEFAULT_BOOK_NAME, icon: 'daily', isDefault: true, expenseCents: 0, recordCount: 0, allTimeExpenseCents: 0, allTimeRecordCount: 0,
    };

    const customCount = books.filter(b => !b.isDefault).length;
    const maxCustom = Number(data?.maxCustomBooks || 20);
    const curMonthStr = currentMonthLabel();
    const activeShared = activeBook.shared?.isShared ? activeBook.shared : null;
    const statusLabel = activeBook.isDefault
      ? '当前记账 · 默认主本'
      : activeShared
        ? `当前记账 · ${Number(activeShared.memberCount || 1)}人共享`
        : '当前记账 · 专项账本';

    const showAllTimeHero = !activeBook.isDefault && activeBook.totalBudgetCents != null && Number(activeBook.totalBudgetCents) > 0;
    const heroAmount = showAllTimeHero ? Number(activeBook.allTimeExpenseCents || 0) : Number(activeBook.expenseCents || 0);
    const heroPct = showAllTimeHero
      ? Math.min(999, Math.round((heroAmount * 100) / Number(activeBook.totalBudgetCents)))
      : 0;
    const heroSub = showAllTimeHero
      ? `累计已支 / 总预算 ¥${fmtCompact(activeBook.totalBudgetCents)} (${heroPct}%)`
      : `${curMonthStr}支出 · ${Number(activeBook.recordCount || 0)} 笔 · 资产全本互通`;

    const flavorSlices = readActiveBookFlavor(activeBook);
    const flavorHtml = flavorSlices.length > 0
      ? `<div class="ca-flavor-bar" aria-label="支出分类占比">
           <div class="ca-seg-bar" aria-hidden="true">
             ${flavorSlices.map((s, idx) => `<span class="seg-${idx + 1}" style="width:${Math.max(8, s.pct)}%"></span>`).join('')}
           </div>
           <p class="ca-seg-legend">${flavorSlices.map(s => `${esc(s.name)} ${s.pct}%`).join(' · ')}</p>
         </div>`
      : `<div class="ca-flavor-bar">
           <div class="ca-seg-bar is-empty" aria-hidden="true"><span></span></div>
           <p class="ca-seg-legend">${heroAmount > 0 ? '账单与预算按账本独立核算' : '暂无实付记录 · 账单与预算独立核算'}</p>
         </div>`;

    const filteredBooks = books.filter(b => {
      if (ui.filter === 'custom') return !b.isDefault;
      if (ui.filter === 'shared') return Boolean(b.shared?.isShared);
      return true;
    });

    const shelfItems = filteredBooks.map(b => renderGalleryBookCard(b, activeUid, vip));
    const showAddSlot = ui.filter !== 'shared' && customCount < maxCustom;
    if (showAddSlot) {
      shelfItems.push(renderNewBookSlot(customCount, maxCustom, vip));
    }
    const companionJoinRendered = shelfItems.length > 0 && shelfItems.length % 2 === 1 && ui.filter === 'all';
    if (companionJoinRendered) {
      shelfItems.push(renderCompanionJoinSlot());
    }

    const tiers = [];
    for (let i = 0; i < shelfItems.length; i += 2) {
      const pair = shelfItems.slice(i, i + 2).join('');
      tiers.push(`
        <div class="ca-shelf-tier">
          <div class="ca-books-row">${pair}</div>
          <div class="ca-shelf-ledge" aria-hidden="true"></div>
        </div>`);
    }

    const emptyHtml = !tiers.length ? `
      <div class="ca-empty-box">
        <p>${ui.filter === 'shared' ? '还没有加入或开启多人共享账本' : '暂无专项账本，可点击右上角新建'}</p>
        <div class="ca-empty-actions">
          ${ui.filter === 'shared'
            ? `<button type="button" class="ca-inline-pill" id="lb-empty-join">口令加入共享 ${SVG.chevron}</button>`
            : `<button type="button" class="ca-inline-pill" id="lb-empty-create">新建专项账本 ${SVG.chevron}</button>`}
        </div>
      </div>` : '';

    const ruleCount = readRuleCount();
    const ruleSub = ruleCount === null ? '按商户自动归本' : (ruleCount > 0 ? `已启用 ${ruleCount} 条规则` : '按商户自动归本');

    body.innerHTML = `
      <section class="ca-open-notebook" aria-label="当前使用账本">
        <div class="ca-spread-left">
          <span class="ca-live-tag"><i aria-hidden="true"></i><span>${esc(statusLabel)}</span></span>
          <h2 class="ca-book-title">${esc(activeBook.name)}</h2>
          <p class="ca-book-amt">¥${esc(fmtMoney(heroAmount))}</p>
          <p class="ca-book-sub">${esc(heroSub)}</p>
          ${flavorHtml}
        </div>
        <div class="ca-spread-right">
          <img class="ca-clay-img" src="${assetsRoot()}books-shelf-clay.webp" alt="" decoding="async" draggable="false">
          <div class="ca-quick-stack">
            <button type="button" class="ca-mini-pill" id="lb-hero-global"><span>全本总览</span>${SVG.chevron}</button>
            <button type="button" class="ca-mini-pill" id="lb-hero-batch">${SVG.swap}<span>批量迁单</span></button>
            <button type="button" class="ca-mini-pill" id="lb-hero-bills"><span>查看流水</span>${SVG.chevron}</button>
          </div>
        </div>
      </section>

      <div class="ca-sec-bar">
        <div class="ca-sec-left">
          <h3>架上藏书</h3>
          <span>${filteredBooks.length} 本 · 点按秒切</span>
        </div>
        <div class="ca-filter-seg" role="group" aria-label="筛选账本类型">
          <button type="button" data-lb-filter="all" aria-pressed="${ui.filter === 'all'}">全部</button>
          <button type="button" data-lb-filter="custom" aria-pressed="${ui.filter === 'custom'}">专项</button>
          <button type="button" data-lb-filter="shared" aria-pressed="${ui.filter === 'shared'}">共享</button>
        </div>
      </div>

      ${emptyHtml || `<div class="ca-racks" role="list">${tiers.join('')}</div>`}

      <section class="ca-dual-bar" aria-label="协作与自动规则">
        ${companionJoinRendered ? `
          <button type="button" class="ca-dual-cell" id="lb-util-batch">
            <span class="ca-dual-ico is-peach" aria-hidden="true">${SVG.swap}</span>
            <span class="ca-dual-copy">
              <strong>批量归类迁单</strong>
              <small>整理历史账单归本</small>
            </span>
          </button>
        ` : `
          <button type="button" class="ca-dual-cell" id="lb-util-join">
            <span class="ca-dual-ico is-mint" aria-hidden="true">${SVG.ticket}</span>
            <span class="ca-dual-copy">
              <strong>口令加入共享</strong>
              <small>好友免费 · 最多5人</small>
            </span>
          </button>
        `}
        <span class="ca-dual-sep" aria-hidden="true"></span>
        <button type="button" class="ca-dual-cell" id="lb-util-rules">
          <span class="ca-dual-ico is-lav" aria-hidden="true">${SVG.sparkle}</span>
          <span class="ca-dual-copy">
            <strong>自动分账规则</strong>
            <small>${esc(ruleSub)}</small>
          </span>
        </button>
      </section>`;

    el('lb-hero-global').onclick = () => {
      window.LedgerHaptics?.perform?.('light');
      window.LedgerVip?.openCrossBookOverview?.();
    };
    el('lb-hero-bills').onclick = () => {
      ui.returnManual = null;
      window.LedgerBooks?.openLedgerForBook?.(activeBook.uid || null);
    };
    el('lb-hero-batch').onclick = () => {
      ui.returnManual = null;
      if (typeof go === 'function') go('ledger');
      window.LedgerBooks?.enterBatchMode?.();
    };
    body.querySelectorAll('[data-lb-filter]').forEach(btn => {
      btn.onclick = () => {
        const next = btn.dataset.lbFilter;
        if (!next || next === ui.filter) return;
        ui.filter = next;
        renderShelf();
        window.remember?.();
      };
    });
    body.querySelectorAll('[data-select-book]').forEach(btn => {
      btn.onclick = () => {
        const uid = btn.dataset.selectBook || null;
        const found = books.find(b => (b.uid || null) === uid);
        const isCurrent = (uid ?? null) === (activeUid ?? null);
        if (isCurrent) {
          if (ui.returnManual) {
            leaveModule();
          } else {
            window.LedgerBooks?.openLedgerForBook?.(uid);
          }
          return;
        }
        activateBook(uid, found?.name || DEFAULT_BOOK_NAME, false);
      };
    });
    body.querySelectorAll('[data-cover-book]').forEach(btn => {
      btn.onclick = () => {
        const uid = btn.dataset.coverBook || null;
        if (!uid) {
          if (ui.returnManual) {
            activateBook(null, DEFAULT_BOOK_NAME, false);
          } else {
            window.LedgerBooks?.openLedgerForBook?.(null);
          }
          return;
        }
        openDetail(uid);
      };
    });
    body.querySelectorAll('[data-open-ledger]').forEach(btn => {
      btn.onclick = () => {
        ui.returnManual = null;
        window.LedgerBooks?.openLedgerForBook?.(null);
      };
    });
    body.querySelectorAll('[data-open-detail]').forEach(btn => {
      btn.onclick = () => openDetail(btn.dataset.openDetail);
    });
    body.querySelectorAll('[data-open-share]').forEach(btn => {
      btn.onclick = () => {
        const found = books.find(b => b.uid === btn.dataset.openShare);
        if (found) openShareSheet(found);
      };
    });
    if (el('book-create-btn')) {
      el('book-create-btn').onclick = () => handleCreateTrigger('travel');
    }
    body.querySelectorAll('[data-quick-preset]').forEach(btn => {
      btn.onclick = () => handleCreateTrigger(btn.dataset.quickPreset || 'travel');
    });
    if (el('lb-shelf-join-slot')) el('lb-shelf-join-slot').onclick = () => openJoinSheet();
    if (el('lb-empty-join')) el('lb-empty-join').onclick = () => openJoinSheet();
    if (el('lb-empty-create')) el('lb-empty-create').onclick = () => handleCreateTrigger('travel');
    if (el('lb-util-join')) el('lb-util-join').onclick = () => openJoinSheet();
    if (el('lb-util-batch')) {
      el('lb-util-batch').onclick = () => {
        ui.returnManual = null;
        if (typeof go === 'function') go('ledger');
        window.LedgerBooks?.enterBatchMode?.();
      };
    }
    el('lb-util-rules').onclick = () => {
      ui.returnManual = null;
      window.LedgerMerchantRules?.openSheet?.();
    };
  }

  function renderCategoryArt(record) {
    if (typeof ThemeTwoCategoryIcons !== 'undefined' && typeof ThemeTwoCategoryIcons.billArt === 'function') {
      return ThemeTwoCategoryIcons.billArt(record, record.category || '其他', record.direction || 'EXPENSE');
    }
    return `<img src="${assetsRoot()}category-icons/other.png" alt="" decoding="async" draggable="false">`;
  }

  function renderDetail() {
    const body = el('ledger-books-body');
    if (!body) return;

    const books = ui.booksData?.books || [];
    const book = books.find(b => b.uid === ui.detailUid);
    if (!book) {
      ui.view = 'shelf';
      ui.detailUid = '';
      renderShelf();
      return;
    }

    syncHeader('detail', book);

    if (ui.detailError && !ui.detailReport) {
      body.innerHTML = `
        <div class="lb-error-card" role="alert">
          <p>${esc(ui.detailError)}</p>
          <button type="button" class="lb-retry-pill" id="lb-detail-retry">重试</button>
        </div>`;
      el('lb-detail-retry').onclick = () => { readDetailReport(book); renderDetail(); };
      return;
    }

    const report = ui.detailReport || {};
    const cumExpense = Number(report.expenseCents ?? book.allTimeExpenseCents ?? 0);
    const totalBudget = book.totalBudgetCents != null ? Number(book.totalBudgetCents) : null;
    const hasBudget = totalBudget != null && totalBudget > 0;
    const pct = hasBudget ? Math.round((cumExpense * 1000) / totalBudget) / 10 : 0;
    const fill = hasBudget ? Math.max(0, Math.min(100, pct)) : 0;
    const over = hasBudget && cumExpense > totalBudget;
    const remaining = hasBudget ? totalBudget - cumExpense : 0;
    const spanDays = Number(report.spanDays || 0);
    const expenseCount = Number(report.expenseCount ?? book.allTimeRecordCount ?? 0);
    const spanText = expenseCount > 0 ? `跨 ${Math.max(1, spanDays)} 天 · ${expenseCount} 笔实付` : '暂无实付记录';

    const shared = book.shared?.isShared ? book.shared : null;
    const members = Array.isArray(shared?.members) ? shared.members : [];
    const canEditBudget = !shared || shared.isOwner;
    const collabPillText = shared
      ? (members.length >= 2
          ? `@${members[0].username || '成员'} @${members[1].username || '成员'} 等 ${Number(shared.memberCount || members.length)} 人`
          : `${Number(shared.memberCount || 1)} 人协作`)
      : '多人共享';

    const inlineToolsHtml = ui.detailToolsOpen ? `
      <div class="lb-inline-tools" role="group" aria-label="账本管理操作">
        ${canEditBudget ? '<button type="button" class="lb-tool-chip" id="lb-inline-edit">编辑书封与预算</button>' : ''}
        <button type="button" class="lb-tool-chip" id="lb-inline-share">${shared ? '口令与成员管理' : '开启多人共享'}</button>
        <button type="button" class="lb-tool-chip" id="lb-inline-ledger">全部账单流水</button>
      </div>` : '';

    const topCategories = Array.isArray(report.topCategories) ? report.topCategories : [];
    const catsHtml = topCategories.length
      ? `<ol class="lb-cat-list">${topCategories.map((cat, idx) => {
          const rankTone = ['peach', 'butter', 'mint', 'sky', 'lavender'][idx % 5];
          const w = Math.max(4, Math.min(100, Number(cat.sharePct || 0)));
          return `
            <li class="lb-cat-row">
              <div class="lb-cat-top">
                <span class="lb-cat-rank" data-tone="${rankTone}">0${idx + 1}</span>
                <strong class="lb-cat-name">${esc(cat.name)}</strong>
                <span class="lb-cat-val">¥${esc(fmtMoney(cat.amountCents))} · ${Number(cat.sharePct || 0).toFixed(1)}%</span>
              </div>
              <div class="lb-cat-bar" aria-hidden="true"><span data-tone="${rankTone}" style="width:${w.toFixed(1)}%"></span></div>
            </li>`;
        }).join('')}</ol>`
      : '<p class="lb-section-empty">该项目账本暂无实付支出，记一笔后自动统计分类占比。</p>';

    const recent = Array.isArray(report.recentRecords) ? report.recentRecords : [];
    const authorTones = ['lavender', 'sky', 'mint', 'peach'];
    const recentHtml = recent.length
      ? `<div class="lb-tx-list">${recent.map(r => {
          const isInc = r.direction === 'INCOME';
          const title = (r.merchant || '').trim() || (r.category || '未分类');
          const author = (r.authorName || '').trim();
          const aTone = author
            ? authorTones[Array.from(author).reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % authorTones.length]
            : 'lavender';
          const metaText = `${fmtShortDate(r.occurredAt)}${r.category ? ` · ${r.category}` : ''}`;
          return `
            <button type="button" class="lb-tx-row" data-detail-record="${Number(r.id)}">
              <span class="lb-tx-art" aria-hidden="true">${renderCategoryArt(r)}</span>
              <span class="lb-tx-copy">
                <strong><span class="lb-tx-title">${esc(title)}</span>${author ? `<small class="lb-tx-author" data-tone="${aTone}">@${esc(author)}</small>` : ''}</strong>
                <small class="lb-tx-meta">${esc(metaText)}</small>
              </span>
              <span class="lb-tx-amt${isInc ? ' is-income' : ''}">${isInc ? '+' : '-'}¥${esc(fmtMoney(r.amountCents))}</span>
            </button>`;
        }).join('')}</div>`
      : '<p class="lb-section-empty">还没有入账明细，点击右上方「设为当前」即可记账，或从账单页批量迁入。</p>';

    const hasAaOrShared = Boolean(shared || book.aa?.localEnabled);
    const totalCount = expenseCount + Number(report.incomeCount || 0);

    body.innerHTML = `
      ${inlineToolsHtml}
      <section class="lb-detail-hero-card" aria-label="项目账本概览">
        <div class="lb-detail-meta">
          <div class="lb-detail-meta-left">
            <span class="lb-detail-span">${esc(spanText)}</span>
            <button type="button" class="lb-collab-pill${shared ? ' is-shared' : ''}" id="lb-detail-collab">
              <span>${esc(collabPillText)}</span>${SVG.chevron}
            </button>
          </div>
          <div class="lb-detail-meta-actions">
            <button type="button" class="lb-memory-pill" id="lb-detail-memory-gallery">✦ 时光照片墙</button>
            <button type="button" class="lb-receipt-pill" id="lb-detail-receipt-pill">
              ${SVG.receipt}
              <span>结单小票</span>${SVG.chevron}
            </button>
          </div>
        </div>
        <div class="lb-detail-amounts">
          <div>
            <span class="lb-detail-amt-label">累计已支</span>
            <strong class="lb-detail-amt-val">¥${esc(fmtMoney(cumExpense))}</strong>
          </div>
          <div class="lb-detail-budget-side">
            ${hasBudget
              ? `<button type="button" class="lb-budget-tag-btn" id="lb-detail-edit-budget">总预算 ¥${esc(fmtMoney(totalBudget))} ›</button>`
              : (canEditBudget ? '<button type="button" class="lb-text-link is-primary-link" id="lb-detail-set-budget">设项目总预算 ›</button>' : '<span class="lb-muted-note">未设总预算</span>')}
          </div>
        </div>
        ${hasBudget ? `
          <div class="lb-detail-meter" aria-hidden="true">
            <span class="${over ? 'is-over' : ''}" style="width:${fill.toFixed(1)}%"></span>
          </div>
          <p class="lb-detail-progress-note${over ? ' is-over' : ''}">
            ${over
              ? `已用 ${pct.toFixed(1)}% · 超出预算 ¥${esc(fmtMoney(cumExpense - totalBudget))}`
              : `已用 ${pct.toFixed(1)}% · 预算剩余 ¥${esc(fmtMoney(Math.max(0, remaining)))}`}
          </p>
        ` : '<p class="lb-detail-progress-note">跨月累计核算实付，适合旅行、装修或合租专项预算。</p>'}
      </section>

      <div class="lb-detail-card">
        <section class="lb-detail-section" aria-label="支出构成">
          <div class="lb-section-head">
            <h2>支出构成</h2>
            ${expenseCount > 0 ? `<button type="button" class="lb-text-link" id="lb-detail-poster">生成结项晒单卡 ${SVG.chevron}</button>` : ''}
          </div>
          ${catsHtml}
        </section>

        <hr class="lb-divider">

        <section class="lb-detail-section" aria-label="近期入账明细">
          <div class="lb-section-head">
            <h2>近期入账明细</h2>
            ${hasAaOrShared
              ? `<button type="button" class="lb-text-link is-primary-link" id="lb-detail-aa">AA 分摊结算 ${SVG.chevron}</button>`
              : (totalCount > 0 ? `<button type="button" class="lb-text-link" id="lb-detail-all-top">全部明细 ${SVG.chevron}</button>` : '')}
          </div>
          ${recentHtml}
          ${totalCount > 0 ? `
            <div class="lb-detail-foot">
              <button type="button" class="lb-text-link" id="lb-detail-all-bills">查看全部 ${totalCount} 笔明细 ${SVG.chevron}</button>
            </div>` : ''}
        </section>
      </div>`;

    if (el('lb-inline-edit')) el('lb-inline-edit').onclick = () => { ui.detailToolsOpen = false; openEditor(book); };
    if (el('lb-inline-share')) el('lb-inline-share').onclick = () => { ui.detailToolsOpen = false; openShareSheet(book); };
    if (el('lb-inline-ledger')) el('lb-inline-ledger').onclick = () => { ui.detailToolsOpen = false; window.LedgerBooks?.openLedgerForBook?.(book.uid); };

    el('lb-detail-collab').onclick = () => openShareSheet(book);
    if (el('lb-detail-memory-gallery')) {
      el('lb-detail-memory-gallery').onclick = () => {
        window.ThemeTwoMemoryLane?.open?.({
          bookScope: book.uid,
          includeAllBookBills: true,
          returnPage: 'ledger-books',
        });
      };
    }
    if (el('lb-detail-set-budget')) el('lb-detail-set-budget').onclick = () => openEditor(book);
    if (el('lb-detail-edit-budget') && canEditBudget) el('lb-detail-edit-budget').onclick = () => openEditor(book);

    const openBookReceipt = () => {
      if (window.ThemeTwoSocialPosters?.openBookPoster) {
        window.ThemeTwoSocialPosters.openBookPoster(book, report);
      } else {
        window.LedgerCfoGrowth?.openBookSummary?.(book.uid);
      }
    };
    if (el('lb-detail-receipt-pill')) el('lb-detail-receipt-pill').onclick = openBookReceipt;
    if (el('lb-detail-poster')) el('lb-detail-poster').onclick = openBookReceipt;
    if (el('lb-detail-aa')) {
      el('lb-detail-aa').onclick = () => {
        if (window.OpsGrowthSuite?.openSharedSettlementSheet) {
          window.OpsGrowthSuite.openSharedSettlementSheet(book.uid, book.name);
        } else if (window.ThemeTwoSharedAA?.open) {
          window.ThemeTwoSharedAA.open(book.uid);
        }
      };
    }
    const openAllBills = () => window.LedgerBooks?.openLedgerForBook?.(book.uid);
    if (el('lb-detail-all-top')) el('lb-detail-all-top').onclick = openAllBills;
    if (el('lb-detail-all-bills')) el('lb-detail-all-bills').onclick = openAllBills;
    body.querySelectorAll('[data-detail-record]').forEach(btn => {
      btn.onclick = () => {
        const rid = Number(btn.dataset.detailRecord);
        if (rid > 0 && typeof window.openRecord === 'function') {
          window.openRecord(rid, { trigger: btn });
        }
      };
    });
  }

  function formatPreviewBudget(raw) {
    const clean = String(raw || '').trim();
    if (!clean) return '不限总额';
    const num = Number(clean);
    const pretty = /^\d+(?:\.\d{1,2})?$/.test(clean) && num > 0
      ? num.toLocaleString('en-US', { maximumFractionDigits: 2 })
      : clean;
    return `总预算 ¥${pretty}`;
  }

  function renderCollabEmbedMarkup(book, vip) {
    if (!book?.uid) return '';
    const shared = book.shared?.isShared ? book.shared : null;
    if (!shared) {
      return `
        <section class="s3-collab-panel" aria-label="多人共享与协作">
          <div class="s3-cp-head">
            <strong>多人共享与 AA 协作</strong>
            <span class="s3-cp-badge">好友免费加入 · 最多5人</span>
          </div>
          <p class="s3-cp-desc">开启后生成专属 77BOOK 口令，仅本账本账单与预算互通，个人日常账本与资产严格私密。</p>
          <div class="s3-cp-foot-end">
            <button type="button" class="s3-inline-action is-mint" id="lb-embed-enable-share">${vip ? '开启多人共享 ›' : 'VIP 开启共享 ›'}</button>
          </div>
        </section>`;
    }
    const code = shared.inviteCode || '';
    const members = Array.isArray(shared.members) ? shared.members : [];
    const chipsHtml = members.map((m, idx) => {
      const mTone = MEMBER_TONES[idx % MEMBER_TONES.length];
      const name = m.username || '成员';
      const initial = String(name).slice(0, 1).toUpperCase();
      return `<span class="s3-av" data-tone="${mTone}"><i aria-hidden="true">${esc(initial)}</i><span>@${esc(name)}</span></span>`;
    }).join('');
    return `
      <section class="s3-collab-panel" aria-label="多人共享与协作">
        <div class="s3-cp-head">
          <strong>多人共享与 AA 协作舱</strong>
          <span class="s3-cp-badge">${Number(shared.memberCount || members.length || 1)} / 5 人协作中</span>
        </div>
        <div class="s3-ticket">
          <div>
            <small>专属邀请口令 · 个人日常账本与资产严格私密</small>
            <code id="lb-embed-code-text">${esc(code || '同步后显示')}</code>
          </div>
          ${code ? `<button type="button" class="s3-copy-btn" id="lb-embed-copy-code">${SVG.copy}<span>复制口令</span></button>` : ''}
        </div>
        <div class="s3-members-row">
          <div class="s3-avs">${chipsHtml}</div>
          <button type="button" class="s3-aa-pill" id="lb-embed-open-share">管理与结算 ›</button>
        </div>
      </section>`;
  }

  function renderEditorView() {
    const body = el('ledger-books-body');
    if (!body) return;
    const books = ui.booksData?.books || [];
    const book = ui.editorBookUid ? books.find(b => b.uid === ui.editorBookUid) : null;
    const isEdit = Boolean(book);
    const vip = Boolean(ui.booksData?.vipActive || window.LedgerVip?.isActive?.());

    let selectedIcon = ui.editorIcon || book?.icon || 'travel';
    if (!ICON_META.has(selectedIcon)) selectedIcon = 'travel';
    let selectedTone = ui.editorTone || (isEdit ? resolveBookTone(book) : defaultToneForIcon(selectedIcon));
    let userPickedTone = isEdit;

    syncHeader('editor', book);

    const presetBudget = book?.totalBudgetCents
      ? (Number(book.totalBudgetCents) / 100).toFixed(2).replace(/\.00$/, '')
      : '';
    const initialTitle = book?.name || '';
    const placeholderName = ICON_META.get(selectedIcon)?.label === '装修'
      ? '新房软装日记'
      : ICON_META.get(selectedIcon)?.label === '合租'
        ? '合租公共账'
        : '川西秋日行';

    const colorDotsHtml = COVER_TONES.map(t => `
      <button type="button" class="s3-dot" data-tone="${t.id}" data-pick-book-tone="${t.id}"
        aria-label="${esc(t.label)}" aria-pressed="${t.id === selectedTone}"></button>
    `).join('');

    const stickerPillsHtml = BOOK_ICONS.filter(i => i.id !== 'daily').map(item => `
      <button type="button" class="s3-stk${item.id === selectedIcon ? ' active' : ''}"
        data-pick-book-icon="${item.id}" aria-pressed="${item.id === selectedIcon}">
        ${stickerImg(item.id, 's3-stk-img')}<span>${esc(item.label)}</span>
      </button>
    `).join('');

    const canDelete = isEdit && !book.shared?.isShared;

    body.innerHTML = `
      <div class="s3-page-stack">
        <section class="s3-cover-stage" id="lb-editor-stage">
          <div class="s3-book-3d" id="lb-editor-preview" data-tone="${esc(selectedTone)}">
            <div class="s3-book-art" id="lb-preview-art" data-tone="${esc(selectedTone)}">
              <img id="lb-preview-sticker" src="${stickerSrc(selectedIcon)}" alt="" decoding="async" draggable="false">
            </div>
            <div class="s3-book-belly">
              <strong id="lb-preview-name">${esc(initialTitle || placeholderName)}</strong>
              <small id="lb-preview-budget">${esc(formatPreviewBudget(presetBudget))}</small>
            </div>
          </div>
          <div class="s3-customizer">
            <span class="s3-c-label">马卡龙书封配色</span>
            <div class="s3-dots" role="group" aria-label="选择书封配色">${colorDotsHtml}</div>
            <p class="s3-c-note">改名、换色与选择贴纸实时同步至左侧书封；点击右上角胶囊即可保存。</p>
          </div>
        </section>

        <form id="book-editor-form" class="s3-form-sheet" novalidate>
          <div class="s3-sticker-grid" role="group" aria-label="选择账本贴纸">${stickerPillsHtml}</div>

          <label class="s3-field-row" for="book-name-input">
            <span class="s3-field-label">账本名称</span>
            <input id="book-name-input" class="s3-inline-input" type="text" maxlength="24"
              autocomplete="off" placeholder="如：${esc(placeholderName)}" value="${esc(initialTitle)}" required/>
          </label>

          <label class="s3-field-row" for="book-total-budget-input">
            <span class="s3-field-label">跨月预算</span>
            <input id="book-total-budget-input" class="s3-inline-input" type="text" inputmode="decimal"
              maxlength="14" autocomplete="off" placeholder="选填，如 50000" value="${esc(presetBudget)}"/>
          </label>

          <p class="account-field-error" id="book-editor-error" role="alert"></p>
        </form>

        ${isEdit ? renderCollabEmbedMarkup(book, vip) : ''}

        ${canDelete ? `
          <div class="s3-danger-strip" id="lb-delete-zone">
            <button type="button" class="s3-delete-trigger" id="book-delete-entry">删除此账本（账单自动安全归入日常账本）</button>
            <div class="s3-delete-confirm" id="lb-delete-confirm-bar" hidden>
              <span>账单不会丢失，确认删除「${esc(book.name)}」？</span>
              <div class="s3-delete-btns">
                <button type="button" class="s3-mini-cancel" id="book-delete-cancel">取消</button>
                <button type="button" class="s3-mini-danger" id="book-delete-confirm">确认删除</button>
              </div>
            </div>
            <p class="account-field-error" id="book-delete-error" role="alert"></p>
          </div>
        ` : ''}
      </div>`;

    const nameInput = el('book-name-input');
    const budgetInput = el('book-total-budget-input');
    const errorEl = el('book-editor-error');
    const previewCard = el('lb-editor-preview');
    const previewArt = el('lb-preview-art');
    const previewSticker = el('lb-preview-sticker');
    const previewName = el('lb-preview-name');
    const previewBudget = el('lb-preview-budget');

    function syncPreview() {
      ui.editorIcon = selectedIcon;
      ui.editorTone = selectedTone;
      if (previewCard) previewCard.dataset.tone = selectedTone;
      if (previewArt) previewArt.dataset.tone = selectedTone;
      if (previewSticker) previewSticker.src = stickerSrc(selectedIcon);
      if (previewName) previewName.textContent = (nameInput?.value || '').trim() || placeholderName;
      if (previewBudget) previewBudget.textContent = formatPreviewBudget(budgetInput?.value);
    }

    nameInput.oninput = () => { errorEl.textContent = ''; syncPreview(); };
    budgetInput.oninput = () => { errorEl.textContent = ''; syncPreview(); };

    body.querySelectorAll('[data-pick-book-tone]').forEach(btn => {
      btn.onclick = () => {
        userPickedTone = true;
        selectedTone = btn.dataset.pickBookTone;
        body.querySelectorAll('[data-pick-book-tone]').forEach(d => {
          d.setAttribute('aria-pressed', String(d.dataset.pickBookTone === selectedTone));
        });
        syncPreview();
      };
    });

    body.querySelectorAll('[data-pick-book-icon]').forEach(btn => {
      btn.onclick = () => {
        selectedIcon = btn.dataset.pickBookIcon;
        if (!userPickedTone) {
          selectedTone = defaultToneForIcon(selectedIcon);
          body.querySelectorAll('[data-pick-book-tone]').forEach(d => {
            d.setAttribute('aria-pressed', String(d.dataset.pickBookTone === selectedTone));
          });
        }
        body.querySelectorAll('[data-pick-book-icon]').forEach(p => {
          const on = p.dataset.pickBookIcon === selectedIcon;
          p.classList.toggle('active', on);
          p.setAttribute('aria-pressed', String(on));
        });
        syncPreview();
      };
    });

    if (el('lb-embed-enable-share') && book) {
      el('lb-embed-enable-share').onclick = () => openShareSheet(book);
    }
    if (el('lb-embed-open-share') && book) {
      el('lb-embed-open-share').onclick = () => openShareSheet(book);
    }
    if (el('lb-embed-copy-code') && book?.shared?.inviteCode) {
      el('lb-embed-copy-code').onclick = () => copyInviteForBook(book, book.shared.inviteCode);
    }

    if (canDelete) {
      const triggerBtn = el('book-delete-entry');
      const confirmBar = el('lb-delete-confirm-bar');
      const delErr = el('book-delete-error');
      triggerBtn.onclick = () => {
        triggerBtn.hidden = true;
        confirmBar.hidden = false;
      };
      el('book-delete-cancel').onclick = () => {
        confirmBar.hidden = true;
        triggerBtn.hidden = false;
        delErr.textContent = '';
      };
      el('book-delete-confirm').onclick = () => {
        const b = window.LedgerNative;
        if (!b?.deleteBook) return;
        const res = JSON.parse(b.deleteBook(book.uid));
        if (!res?.ok) {
          delErr.textContent = res?.error || '删除账本失败';
          return;
        }
        if (ui.detailUid === book.uid) ui.detailUid = '';
        ui.editorBookUid = '';
        ui.view = 'shelf';
        window.refresh?.(true);
        readBooks();
        render();
        toast(res.movedCount > 0 ? `已删除，${res.movedCount} 笔账单已归入日常账本` : `已删除账本「${book.name}」`);
      };
    }

    el('book-editor-form').onsubmit = event => {
      event.preventDefault();
      errorEl.textContent = '';
      const name = nameInput.value.trim();
      if (!name || name.length > 24 || name === DEFAULT_BOOK_NAME) {
        errorEl.textContent = '账本名称需为 1 至 24 个字符，且不能与日常账本重名';
        nameInput.focus();
        return;
      }
      const rawBudget = (budgetInput.value || '').trim();
      if (rawBudget && (!/^\d+(?:\.\d{1,2})?$/.test(rawBudget) || Number(rawBudget) <= 0 || Number(rawBudget) > 999999999.99)) {
        errorEl.textContent = '项目总预算需大于 0，最多两位小数';
        budgetInput.focus();
        return;
      }
      const b = window.LedgerNative;
      if (!b?.saveBook) {
        toast('请在 Android 应用中管理账本');
        return;
      }
      const res = JSON.parse(b.saveBook(JSON.stringify({
        uid: book?.uid || null,
        name,
        icon: selectedIcon,
        totalBudget: rawBudget || null,
        select: !isEdit,
      })));
      if (res.vipRequired) {
        window.LedgerBooks?.handleVipRequired?.(res);
        return;
      }
      if (!res.ok) {
        errorEl.textContent = res.error || '账本保存失败';
        return;
      }
      if (res.book?.uid) writeToneStore(res.book.uid, selectedTone);
      const cb = ui.editorAfterCreate;
      ui.editorAfterCreate = null;
      window.refresh?.(true);
      readBooks();
      toast(isEdit ? '账本已更新' : `已创建「${res.book.name}」`);
      if (!isEdit && cb) cb(res.book);
      if (ui.directSubEntry || (!isEdit && ui.returnManual)) {
        leaveModule();
        return;
      }
      if (ui.prevSubView === 'detail' && ui.detailUid) {
        const refreshed = ui.booksData?.books?.find(item => item.uid === ui.detailUid);
        if (refreshed) readDetailReport(refreshed);
        ui.view = 'detail';
      } else {
        ui.view = 'shelf';
      }
      render();
    };
  }

  function copyInviteForBook(book, code) {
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
    }
  }

  function renderShareView() {
    const body = el('ledger-books-body');
    if (!body) return;
    readBooks();
    const fresh = ui.booksData?.books?.find(item => item.uid === ui.shareUid);
    if (!fresh) {
      ui.view = 'shelf';
      renderShelf();
      return;
    }
    syncHeader('share', fresh);

    const b = window.LedgerNative;
    let cloud = null;
    try { cloud = b?.cloudState ? JSON.parse(b.cloudState()) : null; } catch (_) {}
    const shared = fresh.shared && fresh.shared.isShared ? fresh.shared : null;
    const vip = Boolean(ui.booksData?.vipActive || window.LedgerVip?.isActive?.());

    if (!shared) {
      body.innerHTML = `
        <div class="s3-page-stack">
          <section class="s3-cover-stage">
            <div class="s3-book-3d" data-tone="${esc(resolveBookTone(fresh))}">
              <div class="s3-book-art" data-tone="${esc(resolveBookTone(fresh))}">
                ${stickerImg(fresh.icon, '')}
              </div>
              <div class="s3-book-belly">
                <strong>${esc(fresh.name)}</strong>
                <small>待开启共享</small>
              </div>
            </div>
            <div class="s3-customizer">
              <span class="s3-c-label">多人协作权益</span>
              <div class="lb-join-badges">
                <span class="lb-badge is-mint">好友免费加入</span>
                <span class="lb-badge is-sky">最多 5 人同记</span>
                <span class="lb-badge is-peach">个人资产私密</span>
              </div>
              <p class="s3-c-note">仅同步本账本内的账单与预算；你的日常账本、资产账户与账单原图始终严格隔离。</p>
            </div>
          </section>

          <section class="s3-collab-panel">
            <div class="s3-cp-head">
              <strong>生成专属项目邀请口令</strong>
              <span class="s3-cp-badge">实时同步 · 支持 AA 结算</span>
            </div>
            <p class="s3-cp-desc">生成 77BOOK 口令后发送给家人、室友或旅伴，对方无需开通 VIP 即可免费加入共同记账。</p>
            <p class="account-field-error" id="book-share-error" role="alert"></p>
            <div class="s3-cp-foot-end">
              <button type="button" class="s3-inline-action is-coral" id="book-share-enable-btn">${vip ? '开启共享并生成口令' : 'VIP 开启多人共享'}</button>
            </div>
          </section>
        </div>`;

      const enableBtn = el('book-share-enable-btn');
      const errEl = el('book-share-error');
      let busy = false;
      enableBtn.onclick = async () => {
        if (busy) return;
        if (!cloud?.loggedIn) {
          toast('请先登录账号后再发起共享账本');
          window.CloudAccount?.show?.();
          return;
        }
        if (!vip) {
          window.LedgerBooks?.handleVipRequired?.({ error: '开通 VIP 可发起共享项目账本（好友加入免费）' });
          return;
        }
        busy = true;
        errEl.textContent = '';
        enableBtn.disabled = true;
        enableBtn.textContent = '开启中…';
        try {
          await window.LedgerBooks.sendSharedAction('enable', { bookUid: fresh.uid });
          window.refresh?.(true);
          readBooks();
          toast(`「${fresh.name}」已开启多人协作`);
          renderShareView();
        } catch (failure) {
          busy = false;
          enableBtn.disabled = false;
          enableBtn.textContent = '开启共享并生成口令';
          errEl.textContent = failure.message || '开启共享失败，请重试';
        }
      };
      return;
    }

    const members = Array.isArray(shared.members) ? shared.members : [];
    const memberHtml = members.map((m, idx) => {
      const mTone = MEMBER_TONES[idx % MEMBER_TONES.length];
      const name = m.username || '成员';
      const initial = String(name).slice(0, 1).toUpperCase();
      return `
        <span class="lb-member-pill" data-tone="${mTone}">
          <span class="lb-member-avatar" aria-hidden="true">${esc(initial)}</span>
          <span class="lb-member-copy">
            <b>@${esc(name)}</b>
            <small>${m.role === 'owner' ? '创建者' : '成员'}</small>
          </span>
        </span>`;
    }).join('');
    const code = shared.inviteCode || '';

    body.innerHTML = `
      <div class="s3-page-stack">
        <section class="s3-collab-panel">
          <div class="s3-cp-head">
            <strong>${esc(fresh.name)} · 协作票根</strong>
            <span class="s3-cp-badge">${Number(shared.memberCount || members.length || 1)} / 5 人免费同记</span>
          </div>

          <div class="s3-ticket">
            <div>
              <small>项目共享口令 · 个人日常账本与资产严格隔离</small>
              <code id="book-share-code-text">${esc(code || '同步后显示')}</code>
            </div>
            ${code ? `<button type="button" class="s3-copy-btn" id="book-share-copy-btn">${SVG.copy}<span>复制邀请</span></button>` : ''}
          </div>

          <div class="lb-members-block">
            <div class="lb-members-head">
              <span>协作成员</span>
              <small>账单自动带 @成员署名</small>
            </div>
            <div class="lb-members-row">${memberHtml || '<span class="lb-member-pill" data-tone="peach">加载中…</span>'}</div>
          </div>

          <p class="account-field-error" id="book-share-error" role="alert"></p>

          <div class="s3-share-actions-bar">
            <div class="s3-share-links">
              ${shared.isOwner ? '<button type="button" class="s3-text-btn" id="book-share-rotate-btn">重置口令</button>' : ''}
              <button type="button" class="s3-text-btn is-danger" id="book-share-leave-btn">${shared.isOwner ? '关闭共享' : '退出协作'}</button>
            </div>
            <div class="s3-share-pills">
              <button type="button" class="s3-inline-action is-light" id="book-share-aa-btn">AA 分摊结算</button>
              <button type="button" class="s3-inline-action is-coral" id="book-share-sync-btn">立即同步</button>
            </div>
          </div>
        </section>
      </div>`;

    const errEl = el('book-share-error');
    const syncBtn = el('book-share-sync-btn');
    const aaBtn = el('book-share-aa-btn');
    const rotateBtn = el('book-share-rotate-btn');
    const leaveBtn = el('book-share-leave-btn');
    const copyBtn = el('book-share-copy-btn');
    let busy = false;

    if (copyBtn && code) copyBtn.onclick = () => copyInviteForBook(fresh, code);
    if (aaBtn) {
      aaBtn.onclick = () => {
        if (window.OpsGrowthSuite?.openSharedSettlementSheet) {
          window.OpsGrowthSuite.openSharedSettlementSheet(fresh.uid, fresh.name);
        } else if (window.ThemeTwoSharedAA?.open) {
          window.ThemeTwoSharedAA.open(fresh.uid);
        }
      };
    }
    syncBtn.onclick = async () => {
      if (busy) return;
      busy = true;
      errEl.textContent = '';
      syncBtn.disabled = true;
      syncBtn.textContent = '同步中…';
      try {
        await window.LedgerBooks.sendSharedAction('sync', {});
        window.refresh?.(true);
        readBooks();
        toast('共享账本已同步');
        renderShareView();
      } catch (failure) {
        busy = false;
        syncBtn.disabled = false;
        syncBtn.textContent = '立即同步';
        errEl.textContent = failure.message || '同步失败，请稍后重试';
      }
    };
    if (rotateBtn) {
      rotateBtn.onclick = async () => {
        if (busy) return;
        busy = true;
        errEl.textContent = '';
        rotateBtn.disabled = true;
        rotateBtn.textContent = '重置中…';
        try {
          await window.LedgerBooks.sendSharedAction('rotate', { bookUid: fresh.uid });
          window.refresh?.(true);
          readBooks();
          toast('邀请码已重置，旧码已作废');
          renderShareView();
        } catch (failure) {
          busy = false;
          rotateBtn.disabled = false;
          rotateBtn.textContent = '重置口令';
          errEl.textContent = failure.message || '重置失败，请重试';
        }
      };
    }
    leaveBtn.onclick = async () => {
      if (busy) return;
      if (leaveBtn.dataset.armed !== '1') {
        leaveBtn.dataset.armed = '1';
        leaveBtn.textContent = shared.isOwner ? '再点确认关闭' : '再点确认退出';
        return;
      }
      busy = true;
      errEl.textContent = '';
      leaveBtn.disabled = true;
      try {
        await window.LedgerBooks.sendSharedAction('leave', { bookUid: fresh.uid });
        window.refresh?.(true);
        readBooks();
        toast(shared.isOwner ? '已关闭共享（本机账单与预算均保留）' : '已退出协作（本机已同步账单保留）');
        ui.view = 'shelf';
        render();
      } catch (failure) {
        busy = false;
        leaveBtn.disabled = false;
        leaveBtn.dataset.armed = '';
        leaveBtn.textContent = shared.isOwner ? '关闭共享' : '退出协作';
        errEl.textContent = failure.message || '操作失败，请重试';
      }
    };
  }

  function renderJoinView() {
    const body = el('ledger-books-body');
    if (!body) return;
    syncHeader('join', null);

    const cleanPrefill = typeof ui.joinPrefill === 'string' ? ui.joinPrefill.trim().toUpperCase() : '';
    const b = window.LedgerNative;
    const detected = String(b?.detectClipboardRedeemCode?.() || '').trim();
    const clipCode = detected.startsWith('77BOOK-') && detected !== cleanPrefill ? detected : '';

    body.innerHTML = `
      <div class="s3-page-stack">
        <section class="s3-collab-panel">
          <div class="s3-cp-head">
            <strong>输入口令免费加入协作</strong>
            <span class="s3-cp-badge">无需 VIP · 最多5人</span>
          </div>
          <p class="s3-cp-desc">输入发起人分享的 77BOOK 口令即可加入共同记账；你的日常账本、资产账户与账单原图完全独立私密。</p>

          ${clipCode ? `
            <button type="button" class="s3-clip-banner" id="book-share-clip-chip">
              <span>已识别剪贴板口令 <b>${esc(clipCode)}</b></span>
              <em>一键填入 ✓</em>
            </button>` : ''}

          <form id="book-join-form" class="s3-join-form" novalidate>
            <label class="s3-field-row is-code" for="book-join-code-input">
              <span class="s3-field-label">共享口令</span>
              <input id="book-join-code-input" class="s3-inline-input is-code" type="text"
                autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false"
                maxlength="20" placeholder="77BOOK-XXXXXX" value="${esc(cleanPrefill)}" required/>
            </label>

            <div class="lb-join-badges" aria-label="共享协作说明">
              <span class="lb-badge is-mint">成员免费协作</span>
              <span class="lb-badge is-sky">最多 5 人同记</span>
              <span class="lb-badge is-peach">个人资产私密</span>
            </div>

            <p class="account-field-error" id="book-join-error" role="alert"></p>
          </form>
        </section>
      </div>`;

    const input = el('book-join-code-input');
    const errEl = el('book-join-error');
    const headBtn = el('ledger-books-head-btn');
    const clipBtn = el('book-share-clip-chip');
    let busy = false;

    if (clipBtn) {
      clipBtn.onclick = () => {
        input.value = clipCode;
        errEl.textContent = '';
        clipBtn.disabled = true;
        clipBtn.querySelector('em').textContent = '已填入 ✓';
        input.focus({ preventScroll: true });
      };
    }
    input.oninput = () => {
      const pos = input.selectionStart;
      const upper = input.value.toUpperCase();
      if (input.value !== upper) {
        input.value = upper;
        if (pos !== null) input.setSelectionRange(pos, pos);
      }
      errEl.textContent = '';
    };

    el('book-join-form').onsubmit = async event => {
      event.preventDefault();
      if (busy) return;
      let latestCloud = null;
      try { latestCloud = b?.cloudState ? JSON.parse(b.cloudState()) : null; } catch (_) {}
      if (!latestCloud?.loggedIn) {
        toast('请先登录或注册账号后再加入共享账本');
        window.CloudAccount?.show?.();
        return;
      }
      const inviteCode = input.value.trim().toUpperCase();
      if (!/^77BOOK-[A-HJ-NP-Z2-9]{6}$/.test(inviteCode)) {
        errEl.textContent = '请输入正确的共享口令（例如 77BOOK-XXXXXX）';
        input.focus();
        return;
      }
      busy = true;
      errEl.textContent = '';
      if (headBtn) {
        headBtn.disabled = true;
        headBtn.innerHTML = '<span>加入中…</span>';
      }
      try {
        const res = await window.LedgerBooks.sendSharedAction('join', { inviteCode });
        window.refresh?.(true);
        readBooks();
        toast(`已加入共享账本「${res.name || '项目账本'}」`);
        if (ui.directSubEntry) {
          leaveModule();
        } else {
          ui.view = 'shelf';
          render();
        }
      } catch (failure) {
        busy = false;
        if (headBtn) {
          headBtn.disabled = false;
          headBtn.innerHTML = '<span>免费加入</span>';
        }
        errEl.textContent = failure.message || '加入失败，请核对口令后重试';
      }
    };
    requestAnimationFrame(() => input?.focus({ preventScroll: true }));
  }

  function render() {
    if (ui.view === 'detail' && ui.detailUid) renderDetail();
    else if (ui.view === 'editor') renderEditorView();
    else if (ui.view === 'share' && ui.shareUid) renderShareView();
    else if (ui.view === 'join') renderJoinView();
    else renderShelf();
  }

  function ensureScreenOpen() {
    const screen = el('ledger-books');
    if (!screen) return false;
    bindChrome();
    const prev = typeof page === 'string' ? page : 'home';
    if (prev !== 'ledger-books') {
      ui.returnPage = prev || 'home';
      ui.directSubEntry = true;
      if (typeof go === 'function') go('ledger-books', null, false);
    }
    return true;
  }

  function openEditor(book, afterCreate = null, presetIcon = 'travel') {
    readBooks();
    const alreadyInside = typeof page === 'string' && page === 'ledger-books';
    if (!alreadyInside && !ensureScreenOpen()) return;
    ui.prevSubView = alreadyInside && (ui.view === 'detail' || ui.view === 'shelf') ? ui.view : 'shelf';
    ui.editorBookUid = book?.uid || '';
    ui.editorIcon = book?.icon || presetIcon || 'travel';
    if (!ICON_META.has(ui.editorIcon)) ui.editorIcon = 'travel';
    ui.editorTone = book?.uid ? resolveBookTone(book) : defaultToneForIcon(ui.editorIcon);
    ui.editorAfterCreate = typeof afterCreate === 'function' ? afterCreate : null;
    ui.view = 'editor';
    render();
    const screen = el('ledger-books');
    if (screen) screen.scrollTop = 0;
    window.remember?.();
  }

  function openJoinSheet(prefillCode = '') {
    if (window.ThemeTwoInviteHub?.open && el('invite-hub')) {
      window.ThemeTwoInviteHub.open({
        tab: 'book',
        prefillCode,
        returnPage: typeof page === 'string' && page !== 'invite-hub' ? page : 'ledger-books',
      });
      return;
    }
    readBooks();
    const alreadyInside = typeof page === 'string' && page === 'ledger-books';
    if (!alreadyInside && !ensureScreenOpen()) return;
    ui.prevSubView = alreadyInside && ui.view === 'detail' ? 'detail' : 'shelf';
    ui.joinPrefill = prefillCode || '';
    ui.view = 'join';
    render();
    const screen = el('ledger-books');
    if (screen) screen.scrollTop = 0;
    window.remember?.();
  }

  function openShareSheet(book) {
    if (!book?.uid) return;
    readBooks();
    const alreadyInside = typeof page === 'string' && page === 'ledger-books';
    if (!alreadyInside && !ensureScreenOpen()) return;
    ui.prevSubView = alreadyInside && (ui.view === 'detail' || ui.view === 'editor') ? ui.view : 'shelf';
    ui.shareUid = book.uid;
    ui.view = 'share';
    render();
    const screen = el('ledger-books');
    if (screen) screen.scrollTop = 0;
    window.remember?.();
  }

  function bindChrome() {
    const backBtn = el('ledger-books-back');
    if (backBtn && !backBtn._lbBound) {
      backBtn._lbBound = true;
      backBtn.onclick = () => back();
    }
    ['home-book-chip', 'ledger-book-chip', 'manual-book-chip'].forEach(id => {
      const chip = el(id);
      if (chip && chip.hasAttribute('aria-haspopup')) chip.removeAttribute('aria-haspopup');
    });
  }

  function open(returnPage = 'home', detailUid = '', trigger = null, opts = {}) {
    const screen = el('ledger-books');
    if (!screen) return false;
    bindChrome();

    if (window.el?.('sheet')?.open || el('sheet')?.open) {
      window.closeSheet?.(false);
    }

    if (opts?.fromManual && typeof manualOpen !== 'undefined' && manualOpen) {
      const snap = window.LedgerUI?.getState?.();
      ui.returnManual = snap?.manual || null;
      if (typeof closeManual === 'function') closeManual(false);
    } else if (!opts?.keepManualReturn) {
      ui.returnManual = null;
    }

    const prev = typeof page === 'string' ? page : 'home';
    if (prev && prev !== 'ledger-books') {
      ui.returnPage = returnPage || prev;
      ui.returnTriggerSelector = rememberTriggerSelector(trigger);
    }
    ui.directSubEntry = false;
    ui.detailToolsOpen = false;

    readBooks();
    if (detailUid) {
      const target = ui.booksData?.books?.find(b => b.uid === detailUid);
      if (target) {
        ui.view = 'detail';
        ui.detailUid = detailUid;
        readDetailReport(target);
      } else {
        ui.view = 'shelf';
        ui.detailUid = '';
      }
    } else {
      ui.view = 'shelf';
      ui.detailUid = '';
    }

    if (typeof go === 'function' && prev !== 'ledger-books') {
      go('ledger-books', null, false);
    }
    render();
    screen.scrollTop = 0;
    el('ledger-books-title')?.focus({ preventScroll: true });
    window.remember?.();
    return true;
  }

  function openDetail(uid) {
    if (!uid) return;
    readBooks();
    const target = ui.booksData?.books?.find(b => b.uid === uid);
    if (!target) {
      toast('未找到该账本');
      return;
    }
    ui.detailToolsOpen = false;
    ui.view = 'detail';
    ui.detailUid = uid;
    readDetailReport(target);
    render();
    const screen = el('ledger-books');
    if (screen) screen.scrollTop = 0;
    window.remember?.();
  }

  function back() {
    if (!el('ledger-books')) return false;
    if (el('sheet')?.open) {
      window.closeSheet?.();
      return true;
    }
    if (ui.view === 'editor' || ui.view === 'share' || ui.view === 'join') {
      if (ui.directSubEntry) {
        return leaveModule();
      }
      const targetView = ui.prevSubView === 'detail' && ui.detailUid ? 'detail' : 'shelf';
      ui.prevSubView = '';
      ui.view = targetView;
      readBooks();
      if (targetView === 'detail') {
        const target = ui.booksData?.books?.find(b => b.uid === ui.detailUid);
        if (target) readDetailReport(target);
        else ui.view = 'shelf';
      }
      render();
      const screen = el('ledger-books');
      if (screen) screen.scrollTop = 0;
      window.remember?.();
      return true;
    }
    if (ui.view === 'detail') {
      ui.view = 'shelf';
      ui.detailUid = '';
      ui.detailToolsOpen = false;
      readBooks();
      render();
      const screen = el('ledger-books');
      if (screen) screen.scrollTop = 0;
      window.remember?.();
      return true;
    }
    return leaveModule();
  }

  function state() {
    return {
      view: ui.view,
      filter: ui.filter,
      detailUid: ui.detailUid,
      shareUid: ui.shareUid,
      editorBookUid: ui.editorBookUid,
      editorIcon: ui.editorIcon,
      editorTone: ui.editorTone,
      returnPage: ui.returnPage,
      returnTriggerSelector: ui.returnTriggerSelector,
    };
  }

  function restore(saved) {
    const screen = el('ledger-books');
    if (!screen) return;
    bindChrome();
    ui.filter = ['all', 'custom', 'shared'].includes(saved?.filter) ? saved.filter : 'all';
    ui.returnPage = saved?.returnPage && saved.returnPage !== 'ledger-books' ? saved.returnPage : 'home';
    ui.returnTriggerSelector = typeof saved?.returnTriggerSelector === 'string' ? saved.returnTriggerSelector : '';
    ui.detailUid = typeof saved?.detailUid === 'string' ? saved.detailUid : '';
    ui.shareUid = typeof saved?.shareUid === 'string' ? saved.shareUid : '';
    ui.editorBookUid = typeof saved?.editorBookUid === 'string' ? saved.editorBookUid : '';
    ui.editorIcon = typeof saved?.editorIcon === 'string' ? saved.editorIcon : 'travel';
    ui.editorTone = typeof saved?.editorTone === 'string' ? saved.editorTone : 'sky';
    const v = saved?.view;
    ui.view = ['shelf', 'detail', 'editor', 'share', 'join'].includes(v) ? v : 'shelf';

    readBooks();
    if (ui.view === 'detail') {
      const target = ui.booksData?.books?.find(b => b.uid === ui.detailUid);
      if (target) readDetailReport(target);
      else { ui.view = 'shelf'; ui.detailUid = ''; }
    }
    if (typeof go === 'function') go('ledger-books', null, false);
    render();
  }

  function refreshPage() {
    if (typeof page === 'string' && page === 'ledger-books') {
      readBooks();
      if (ui.view === 'detail' && ui.detailUid) {
        const target = ui.booksData?.books?.find(b => b.uid === ui.detailUid);
        if (target) readDetailReport(target);
      }
      render();
    }
  }

  requestAnimationFrame(bindChrome);

  return {
    open,
    openDetail,
    back,
    state,
    restore,
    refresh: refreshPage,
    openEditor,
    openJoinSheet,
    openShareSheet,
    resolveBookTone,
  };
})();
