'use strict';

function themeTwoBillSearchPage() {
  const backSvg = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>';
  const lensSvg = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg>';
  const clearSvg = '<svg viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7"/></svg>';
  const slidersSvg = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 6h16M7 12h10M10 18h4"/></svg>';

  return `
  <section id="bill-search" class="screen app bill-search-page" aria-label="账单搜索" data-bs-mode="hub" inert>
    <header class="bs-header">
      <div class="bs-title-row" id="bs-title-row">
        <div class="bs-nav-left">
          <button type="button" class="bs-icon-circle" id="bs-hub-back" aria-label="返回">${backSvg}</button>
          <h1 class="bs-page-title">账单搜索</h1>
        </div>
        <div class="bs-nav-right">
          <button type="button" class="bs-scope-pill is-active" id="bs-hub-scope" aria-pressed="true">
            <span class="bs-scope-dot" aria-hidden="true"></span>
            <span id="bs-hub-scope-text">跨全部账本</span>
            <svg viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m3 4.5 3 3 3-3"/></svg>
          </button>
        </div>
      </div>

      <form id="bs-form" class="bs-omnibox-row" role="search" novalidate>
        <button type="button" class="bs-icon-circle bs-res-back" id="bs-res-back" aria-label="返回" hidden>${backSvg}</button>
        <div class="bs-omnibox">
          <span class="bs-omni-lens" aria-hidden="true">${lensSvg}</span>
          <input id="bs-input" class="bs-input" type="search" maxlength="200" enterkeyhint="search" autocomplete="off" aria-label="搜索账单" placeholder="搜商户、分类或直接问账"/>
          <button type="button" id="bs-clear" class="bs-clear-btn" aria-label="清空搜索词" hidden>${clearSvg}</button>
          <button type="button" id="bs-hub-filter-btn" class="bs-omni-filter-btn" aria-label="打开多维筛选">
            ${slidersSvg}
            <span>筛选</span>
          </button>
        </div>
        <button type="button" id="bs-reset-top" class="bs-reset-link" hidden>重置</button>
      </form>

      <div id="bs-lens-bar" class="bs-lens-bar" role="group" aria-label="筛选条件" hidden></div>
    </header>

    <div id="bs-body" class="bs-body" aria-live="polite"></div>

    <div id="bs-sheet-backdrop" class="bs-sheet-backdrop" hidden>
      <div id="bs-filter-sheet" class="bs-filter-sheet" role="dialog" aria-modal="true" aria-labelledby="bs-sheet-title"></div>
    </div>
  </section>`;
}

window.ThemeTwoBillSearch = (() => {
  const HISTORY_KEY = 'ledger.t2.billSearchHistory.v1';
  const MAX_HISTORY = 8;
  const PAGE_STEP = 80;

  const SVG = {
    chevDown: '<svg viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m3 4.5 3 3 3-3"/></svg>',
    close: '<svg viewBox="0 0 14 14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 3l8 8M11 3l-8 8"/></svg>',
    coffee: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v7a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/></svg>',
    moon: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg>',
    receipt: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2v20l3-2 2.5 2 2.5-2 2.5 2 2.5-2 3 2V2l-3 2-2.5-2-2.5 2-2.5-2-2.5 2Z"/><path d="M8 10h8M8 14h5"/></svg>',
    calendar: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
    photo: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="8.5" cy="10" r="1.5"/><path d="m21 15-5-5L5 19"/></svg>',
    undo: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
    gem: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12l4 6-10 12L2 9Z"/><path d="M2 9h20"/></svg>',
    books: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
    emptyLens: '<svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="21" cy="21" r="12"/><path d="m30 30 9 9"/><path d="M17 21h8"/></svg>',
    warn: '<svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="24" cy="24" r="17"/><path d="M24 15v11"/><circle cx="24" cy="32.5" r="1.4" fill="currentColor" stroke="none"/></svg>',
  };

  const ASK_PROMPTS = [
    { query: '今年咖啡花了多少', label: '今年咖啡花了多少', tone: 'peach', svg: SVG.coffee },
    { query: '近三个月深夜外卖', label: '近三月深夜外卖', tone: 'lavender', svg: SVG.moon },
    { query: '待报销账单汇总', label: '待报销账单汇总', tone: 'mint', svg: SVG.receipt },
    { query: '上个月周末开销', label: '上月周末日常开销', tone: 'butter', svg: SVG.calendar },
  ];

  const QUICK_CATS = [
    { name: '餐饮', label: '餐饮', icon: 'dining' },
    { name: '交通', label: '交通', icon: 'metro' },
    { name: '购物', label: '购物', icon: 'shopping' },
    { name: '咖啡茶饮', label: '咖啡茶饮', icon: 'coffee' },
    { name: '娱乐', label: '旅行娱乐', icon: 'luggage' },
    { name: '日用', label: '日用商超', icon: 'supermarket' },
    { name: '居住', label: '居家水电', icon: 'housing' },
    { name: '医疗', label: '医疗健康', icon: 'medical' },
    { name: '数码', label: '数码电器', icon: 'phone' },
    { name: '人情', label: '人情往来', icon: 'gift' },
  ];

  const DIST_TONES = ['tone-0', 'tone-1', 'tone-2', 'tone-3', 'tone-4'];

  const state = {
    bound: false,
    returnPage: 'ledger',
    mode: 'hub', // 'hub' | 'results'
    query: '',
    allBooks: true,
    direction: 'ALL', // 'ALL' | 'EXPENSE' | 'INCOME'
    range: 'all', // 'all' | 'year' | '3m' | 'custom'
    startDate: '',
    endDate: '',
    amtPreset: '', // '' | 'LTE_35' | 'BTW_35_300' | 'GTE_500'
    minYuan: '',
    maxYuan: '',
    onlyWithScreenshot: false,
    onlyRefunded: false,
    onlyReimbursePending: false,
    catFilter: '',
    sortOrder: 'TIME_DESC', // 'TIME_DESC' | 'AMOUNT_DESC'
    presetFilter: null,
    limit: PAGE_STEP,
    sheetOpen: false,
    draft: null,
    debounceTimer: null,
  };

  function el(id) { return document.getElementById(id); }
  function assetsRoot() { return window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/'; }
  function esc(v) {
    if (typeof window.escapeText === 'function') return window.escapeText(v);
    return String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
  function bridge() {
    return typeof native !== 'undefined' && native ? native : window.LedgerNative;
  }
  function callNative(method, arg) {
    const b = bridge();
    if (!b || typeof b[method] !== 'function') return null;
    try {
      const raw = arg === undefined ? b[method]() : b[method](arg);
      if (!raw) return null;
      return typeof raw === 'object' ? raw : JSON.parse(raw);
    } catch (_) {
      return null;
    }
  }
  function fmtMoney(cents) {
    const abs = Math.abs(Math.round(Number(cents || 0)));
    if (typeof window.money === 'function') return window.money(abs);
    return (abs / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function splitMoneyParts(cents) {
    const formatted = fmtMoney(cents);
    const dot = formatted.indexOf('.');
    if (dot < 0) return { intPart: formatted, decPart: '.00' };
    return { intPart: formatted.slice(0, dot), decPart: formatted.slice(dot) };
  }

  function loadHistory() {
    try {
      const parsed = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
      return Array.isArray(parsed) ? parsed.filter(x => typeof x === 'string' && x.trim()).slice(0, MAX_HISTORY) : [];
    } catch (_) {
      return [];
    }
  }
  function saveHistoryTerm(term) {
    const clean = String(term || '').trim();
    if (!clean || clean.length > 40) return;
    try {
      const next = [clean, ...loadHistory().filter(x => x !== clean)].slice(0, MAX_HISTORY);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    } catch (_) {}
  }
  function clearHistory() {
    try { localStorage.removeItem(HISTORY_KEY); } catch (_) {}
  }

  function hasActiveCriteria(s = state) {
    return Boolean(
      s.query.trim() ||
      s.direction !== 'ALL' ||
      s.range !== 'all' ||
      s.amtPreset ||
      String(s.minYuan).trim() !== '' ||
      String(s.maxYuan).trim() !== '' ||
      s.onlyWithScreenshot ||
      s.onlyRefunded ||
      s.onlyReimbursePending ||
      s.catFilter ||
      s.presetFilter
    );
  }

  function countExtraFilters(s = state) {
    let n = 0;
    if (s.onlyWithScreenshot) n++;
    if (s.onlyRefunded) n++;
    if (s.onlyReimbursePending) n++;
    if (s.catFilter) n++;
    return n;
  }

  function computeTimeBounds(s = state) {
    const now = new Date();
    let startTimeMs = null;
    let endTimeMs = null;
    if (s.range === 'year') {
      startTimeMs = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0).getTime();
    } else if (s.range === '3m') {
      startTimeMs = new Date(now.getFullYear(), now.getMonth() - 2, 1, 0, 0, 0, 0).getTime();
    } else if (s.range === 'custom') {
      if (s.startDate) startTimeMs = new Date(`${s.startDate}T00:00:00`).getTime();
      if (s.endDate) endTimeMs = new Date(`${s.endDate}T23:59:59.999`).getTime();
      if (startTimeMs !== null && endTimeMs !== null && startTimeMs > endTimeMs) {
        return { error: '开始日期不能晚于结束日期' };
      }
    }
    return { startTimeMs, endTimeMs, error: '' };
  }

  function computeAmountBounds(s = state) {
    let minAmountCents = null;
    let maxAmountCents = null;
    const minTrim = String(s.minYuan ?? '').trim();
    const maxTrim = String(s.maxYuan ?? '').trim();
    if (minTrim !== '' || maxTrim !== '') {
      if (minTrim !== '') {
        const v = Number(minTrim);
        if (!Number.isFinite(v) || v < 0) return { error: '请输入有效的最低金额' };
        minAmountCents = Math.round(v * 100);
      }
      if (maxTrim !== '') {
        const v = Number(maxTrim);
        if (!Number.isFinite(v) || v < 0) return { error: '请输入有效的最高金额' };
        maxAmountCents = Math.round(v * 100);
      }
    } else if (s.amtPreset === 'LTE_35') {
      maxAmountCents = 3500;
    } else if (s.amtPreset === 'BTW_35_300') {
      minAmountCents = 3500;
      maxAmountCents = 30000;
    } else if (s.amtPreset === 'GTE_500') {
      minAmountCents = 50000;
    }
    if (minAmountCents !== null && maxAmountCents !== null && minAmountCents > maxAmountCents) {
      return { error: '最低金额不能高于最高金额' };
    }
    return { minAmountCents, maxAmountCents, error: '' };
  }

  function resolveSourceLabel(r) {
    if (!r) return '手动';
    if (typeof window.captureName === 'function') {
      const n = window.captureName(r);
      if (n) return n;
    }
    const map = { OCR: '摇一摇', IMAGE: '图片导入', SMS: '自动 · 短信', NOTIFICATION: '自动 · 通知', MANUAL: '手动' };
    return map[r.source] || '自动记账';
  }

  function resolveBillStickerHtml(r) {
    const root = assetsRoot();
    const m = `${r?.merchant || ''} ${r?.subCategory || ''} ${r?.note || ''}`;
    let inferred = '';
    if (/地铁|公交|轨道|乘车/.test(m)) inferred = 'metro';
    else if (/打车|滴滴|出租|顺风车/.test(m)) inferred = 'taxi';
    else if (/高铁|火车|12306/.test(m)) inferred = 'train';
    else if (/机票|航空|航班/.test(m)) inferred = 'flight';
    else if (/旅行|度假|酒店|民宿|携程|景区/.test(m)) inferred = 'luggage';
    else if (/咖啡|瑞幸|星巴克|manner|库迪|coffee/i.test(m)) inferred = 'coffee';
    else if (/奶茶|茶姬|喜茶|奈雪|古茗/.test(m)) inferred = 'milk-tea';
    else if (/外卖|饿了么|美团外卖/.test(m)) inferred = 'takeout';
    else if (/山姆|超市|盒马|便利店/.test(m)) inferred = 'supermarket';

    if (inferred && !r?.billIconId) {
      return `<img class="bs-cat-sticker" src="${esc(root + 'category-icons/' + inferred + '.png')}" alt="" decoding="async" draggable="false"/>`;
    }
    if (typeof window.themeTwoIcons?.billArt === 'function') {
      return window.themeTwoIcons.billArt(r, r?.category || '其他', r?.direction || 'EXPENSE')
        .replace('class="category-image"', 'class="bs-cat-sticker"');
    }
    const fallbackMap = {
      '餐饮': 'dining', '交通': 'metro', '购物': 'shopping', '娱乐': 'luggage',
      '日用': 'supermarket', '居住': 'housing', '住房': 'housing', '医疗': 'medical',
      '服饰': 'clothing', '数码': 'phone', '人情': 'gift', '教育': 'education',
      '工资': 'salary', '奖金': 'bonus', '理财': 'investing',
    };
    const iconId = fallbackMap[r?.category] || 'default';
    return `<img class="bs-cat-sticker" src="${esc(root + 'category-icons/' + iconId + '.png')}" alt="" decoding="async" draggable="false"/>`;
  }

  function highlightKeyword(text, kw) {
    const safe = esc(text || '');
    const cleanKw = String(kw || '').replace(/花了多少|汇总|开销|账单/g, '').trim();
    if (!cleanKw || cleanKw.length > 24 || cleanKw.startsWith('#')) return safe;
    const escapedKw = esc(cleanKw).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (!escapedKw) return safe;
    try {
      return safe.replace(new RegExp(`(${escapedKw})`, 'gi'), '<mark>$1</mark>');
    } catch (_) {
      return safe;
    }
  }

  function formatNoteWithTags(note, kw) {
    if (!note) return '';
    const parts = String(note).split(/(#[^\s#]+)/g);
    return parts.map(part => {
      if (part.startsWith('#') && part.length > 1) {
        return `<span class="bs-inline-tag">${esc(part)}</span>`;
      }
      return highlightKeyword(part, kw);
    }).join('');
  }

  function fallbackExecuteSearch(criteria, timeBounds, amtBounds) {
    const poolRaw = Array.isArray(window.records) ? window.records : [];
    const q = criteria.query.trim().toLowerCase();
    const cleanKw = q.replace(/今年|上个月|上月|近三个月|近三月|周末|深夜|花了多少|汇总|日常|开销|账单/g, '').trim();

    const matched = poolRaw.filter(r => {
      if (!r || r.state !== 'POSTED' || r.amountCents == null) return false;
      if (!criteria.onlyRefunded && Number(r.amountCents) <= 0) return false;
      if (!criteria.allBooks && r.bookUid) return false;
      if (criteria.direction !== 'ALL' && r.direction !== criteria.direction) return false;
      if (timeBounds.startTimeMs !== null && Number(r.occurredAt) < timeBounds.startTimeMs) return false;
      if (timeBounds.endTimeMs !== null && Number(r.occurredAt) > timeBounds.endTimeMs) return false;
      if (amtBounds.minAmountCents !== null && Number(r.amountCents) < amtBounds.minAmountCents) return false;
      if (amtBounds.maxAmountCents !== null && Number(r.amountCents) > amtBounds.maxAmountCents) return false;
      const hasShot = Boolean(r.hasScreenshot || r.hasImage || r.screenshotPath || r.imageKey || (Array.isArray(r.images) && r.images.length));
      if (criteria.onlyWithScreenshot && !hasShot) return false;
      const refunded = Number(r.refund?.refundedCents || r.refundedCents || 0);
      if (criteria.onlyRefunded && refunded <= 0) return false;
      if (criteria.onlyReimbursePending && r.reimburseStatus !== 'PENDING') return false;
      if (criteria.catFilter) {
        const catHay = `${r.category || ''} ${r.subCategory || ''} ${r.merchant || ''}`;
        if (!catHay.includes(criteria.catFilter)) return false;
      }
      if (cleanKw) {
        const hay = `${r.merchant || ''} ${r.category || ''} ${r.subCategory || ''} ${r.note || ''}`.toLowerCase();
        if (!hay.includes(cleanKw)) {
          if (/^\d+(?:\.\d{1,2})?$/.test(cleanKw)) {
            const fixed = (Number(r.amountCents) / 100).toFixed(2);
            const numMatch = cleanKw.includes('.') ? fixed.startsWith(cleanKw) : fixed.split('.')[0] === cleanKw;
            if (!numMatch) return false;
          } else {
            return false;
          }
        }
      }
      return true;
    });

    const sorted = [...matched].sort((a, b) => {
      if (criteria.sortOrder === 'AMOUNT_DESC') return Number(b.amountCents) - Number(a.amountCents) || Number(b.occurredAt) - Number(a.occurredAt);
      return Number(b.occurredAt) - Number(a.occurredAt) || Number(b.id || 0) - Number(a.id || 0);
    });

    let expenseCount = 0;
    let incomeCount = 0;
    let totalExpenseCents = 0;
    let totalIncomeCents = 0;
    let totalRefundedCents = 0;
    for (const r of sorted) {
      if (r.direction === 'INCOME') {
        incomeCount++;
        totalIncomeCents += Number(r.amountCents || 0);
      } else {
        expenseCount++;
        totalExpenseCents += Number(r.amountCents || 0);
        totalRefundedCents += Number(r.refund?.refundedCents || r.refundedCents || 0);
      }
    }

    const slice = sorted.slice(0, criteria.limit);
    return {
      ok: true,
      summary: {
        matchedCount: sorted.length,
        expenseCount,
        incomeCount,
        totalExpenseCents,
        totalIncomeCents,
        totalRefundedCents,
        netOutflowCents: totalExpenseCents - totalIncomeCents,
      },
      hasMore: slice.length < sorted.length,
      items: slice.map(r => ({
        ...r,
        bookName: r.bookName || '日常账本',
        hasScreenshot: Boolean(r.hasScreenshot || r.hasImage || r.screenshotPath || r.imageKey || (Array.isArray(r.images) && r.images.length)),
      })),
    };
  }

  function queryHubMeta() {
    const popRes = callNative('askLedgerBills', JSON.stringify({
      query: '',
      allBooks: state.allBooks,
      limit: 1,
      includePopularTags: true,
    }));
    const popularTags = Array.isArray(popRes?.popularTags) && popRes.popularTags.length
      ? popRes.popularTags.slice(0, 5)
      : ['#报销', '#早八提神', '#日常采购'];

    const shotRes = callNative('advancedSearchBills', JSON.stringify({
      query: '',
      allBooks: state.allBooks,
      onlyWithScreenshot: true,
      limit: 1,
      offset: 0,
    }));
    const reimbRes = callNative('advancedSearchBills', JSON.stringify({
      query: '',
      allBooks: state.allBooks,
      onlyReimbursePending: true,
      limit: 1,
      offset: 0,
    }));
    const allRes = callNative('advancedSearchBills', JSON.stringify({
      query: '',
      allBooks: state.allBooks,
      limit: 1,
      offset: 0,
    }));

    const fallbackRows = Array.isArray(window.records) ? window.records.filter(r => r?.state === 'POSTED') : [];
    const shotCount = shotRes?.ok
      ? Number(shotRes.summary?.matchedCount || 0)
      : fallbackRows.filter(r => r.hasScreenshot || r.hasImage).length;
    const reimbCount = reimbRes?.ok
      ? Number(reimbRes.summary?.matchedCount || 0)
      : fallbackRows.filter(r => r.reimburseStatus === 'PENDING').length;
    const reimbCents = reimbRes?.ok
      ? Number(reimbRes.summary?.totalExpenseCents || 0)
      : fallbackRows.filter(r => r.reimburseStatus === 'PENDING').reduce((s, r) => s + Number(r.amountCents || 0), 0);
    const allCount = allRes?.ok
      ? Number(allRes.summary?.matchedCount || 0)
      : fallbackRows.length;

    return { popularTags, shotCount, reimbCount, reimbCents, allCount };
  }

  function executeCriteriaSearch(criteria, previewOnly = false) {
    const timeBounds = computeTimeBounds(criteria);
    if (timeBounds.error) return { ok: false, error: timeBounds.error };
    const amtBounds = computeAmountBounds(criteria);
    if (amtBounds.error) return { ok: false, error: amtBounds.error };

    const q = criteria.query.trim();
    const canTrySemanticAsk = (Boolean(q) || Boolean(criteria.presetFilter)) &&
      criteria.range === 'all' &&
      criteria.direction === 'ALL' &&
      !criteria.onlyRefunded;

    const reqLimit = previewOnly ? 1 : Math.min(200, Math.max(PAGE_STEP, criteria.limit));

    if (canTrySemanticAsk) {
      const askPayload = {
        query: q,
        allBooks: criteria.allBooks,
        limit: reqLimit,
        offset: 0,
        sortOrder: criteria.sortOrder,
        ...(criteria.catFilter ? { lensCategory: criteria.catFilter } : {}),
        ...(amtBounds.minAmountCents !== null ? { lensMinAmountCents: amtBounds.minAmountCents } : {}),
        ...(amtBounds.maxAmountCents !== null ? { lensMaxAmountCents: amtBounds.maxAmountCents } : {}),
        ...(criteria.onlyWithScreenshot ? { lensOnlyWithScreenshot: true } : {}),
        ...(criteria.onlyReimbursePending ? { lensOnlyReimbursePending: true } : {}),
        ...(criteria.presetFilter ? { presetFilter: criteria.presetFilter, forceStats: true } : {}),
      };
      const askRes = callNative('askLedgerBills', JSON.stringify(askPayload))
        || (window.AskLedgerUI?.askOfflineFallback?.(askPayload) || null);
      if (askRes?.ok && (askRes.isAskStats || askRes.hasTopicExpansion || criteria.presetFilter || criteria.catFilter)) {
        const s = askRes.summary || {};
        const totalExp = Number(s.totalExpenseCents || 0);
        const totalInc = Number(s.totalIncomeCents || 0);
        return {
          ...askRes,
          summary: {
            ...s,
            netOutflowCents: s.netOutflowCents !== undefined ? s.netOutflowCents : (totalExp - totalInc),
          },
        };
      }
    }

    const effectiveQuery = q || criteria.catFilter || '';
    const advPayload = {
      query: effectiveQuery,
      allBooks: criteria.allBooks,
      direction: criteria.direction || 'ALL',
      onlyWithScreenshot: criteria.onlyWithScreenshot,
      onlyRefunded: criteria.onlyRefunded,
      onlyReimbursePending: criteria.onlyReimbursePending,
      limit: reqLimit,
      offset: 0,
      ...(timeBounds.startTimeMs !== null ? { startTimeMs: timeBounds.startTimeMs } : {}),
      ...(timeBounds.endTimeMs !== null ? { endTimeMs: timeBounds.endTimeMs } : {}),
      ...(amtBounds.minAmountCents !== null ? { minAmountCents: amtBounds.minAmountCents } : {}),
      ...(amtBounds.maxAmountCents !== null ? { maxAmountCents: amtBounds.maxAmountCents } : {}),
    };

    const advRes = callNative('advancedSearchBills', JSON.stringify(advPayload))
      || fallbackExecuteSearch(criteria, timeBounds, amtBounds);

    if (!advRes?.ok) {
      return { ok: false, error: advRes?.error || '检索失败，请稍后重试' };
    }

    let items = Array.isArray(advRes.items) ? [...advRes.items] : [];
    if (q && criteria.catFilter) {
      items = items.filter(r => `${r.category || ''} ${r.subCategory || ''}`.includes(criteria.catFilter));
    }
    if (criteria.sortOrder === 'AMOUNT_DESC') {
      items.sort((a, b) => Number(b.amountCents || 0) - Number(a.amountCents || 0) || Number(b.occurredAt || 0) - Number(a.occurredAt || 0));
    }
    return { ...advRes, items };
  }

  function buildDistributionBuckets(res, items) {
    if (res?.distribution?.mode === 'CATEGORY_SHARE' && Array.isArray(res.distribution.buckets) && res.distribution.buckets.length) {
      const valid = res.distribution.buckets.filter(b => Number(b.amountCents || 0) > 0);
      if (valid.length) {
        const total = valid.reduce((s, b) => s + Number(b.amountCents || 0), 0) || 1;
        const capped = valid.length > 3
          ? [...valid.slice(0, 2), { label: '其他', key: '', amountCents: valid.slice(2).reduce((s, b) => s + Number(b.amountCents || 0), 0) }]
          : valid;
        return capped.map((b, idx) => ({
          label: b.label,
          catKey: b.label === '其他' ? '' : (b.key || b.label),
          pct: Math.max(1, Math.round((Number(b.amountCents || 0) * 100) / total)),
          tone: DIST_TONES[idx % DIST_TONES.length],
        }));
      }
    }
    const targetDir = state.direction === 'INCOME' ? 'INCOME' : 'EXPENSE';
    const map = new Map();
    let total = 0;
    for (const item of items) {
      if (!item || item.direction !== targetDir) continue;
      const amt = Number(item.amountCents || 0);
      if (amt <= 0) continue;
      const cat = item.category || '其他';
      map.set(cat, (map.get(cat) || 0) + amt);
      total += amt;
    }
    if (total <= 0 || !map.size) return [];
    const sorted = [...map.entries()].sort((a, b) => b[1] - a[1]);
    const top = sorted.length > 3
      ? [...sorted.slice(0, 2), ['其他', sorted.slice(2).reduce((s, [, v]) => s + v, 0)]]
      : sorted;
    return top.map(([label, amt], idx) => ({
      label,
      catKey: label === '其他' ? '' : label,
      pct: Math.max(1, Math.round((amt * 100) / total)),
      tone: DIST_TONES[idx % DIST_TONES.length],
    }));
  }

  function formatDayGroupHeader(ms) {
    const d = new Date(Number(ms));
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const diffDays = Math.round((todayStart - dayStart) / 86400000);
    const wkNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const sameYear = d.getFullYear() === now.getFullYear();
    const dateLabel = sameYear
      ? `${d.getMonth() + 1}月${d.getDate()}日`
      : `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
    const relTag = diffDays === 0 ? '今天' : diffDays === 1 ? '昨天' : '';
    return {
      key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
      dateLabel,
      weekLabel: wkNames[d.getDay()],
      relTag,
      isToday: diffDays === 0,
    };
  }

  function formatRowTime(item) {
    if (item.timeExplicit === false) return '';
    if (typeof window.localTime === 'function') {
      const t = window.localTime(item.occurredAt);
      if (t && t.length >= 16) {
        const hhmm = t.slice(11, 16);
        return hhmm === '00:00' && item.timeExplicit !== true ? '' : hhmm;
      }
    }
    const d = new Date(Number(item.occurredAt));
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    if (hh === '00' && mm === '00' && item.timeExplicit !== true) return '';
    return `${hh}:${mm}`;
  }

  function syncHeaderChrome() {
    const screen = el('bill-search');
    if (!screen) return;
    const isResults = state.mode === 'results';
    screen.dataset.bsMode = state.mode;

    const titleRow = el('bs-title-row');
    const resBack = el('bs-res-back');
    const hubFilterBtn = el('bs-hub-filter-btn');
    const resetTop = el('bs-reset-top');
    const lensBar = el('bs-lens-bar');
    const clearBtn = el('bs-clear');
    const input = el('bs-input');
    const hubScope = el('bs-hub-scope');
    const hubScopeText = el('bs-hub-scope-text');

    if (titleRow) titleRow.hidden = isResults;
    if (resBack) resBack.hidden = !isResults;
    if (hubFilterBtn) hubFilterBtn.hidden = isResults;
    if (lensBar) lensBar.hidden = !isResults;
    if (resetTop) resetTop.hidden = !isResults;
    if (input && input.value !== state.query) input.value = state.query;
    if (clearBtn) clearBtn.hidden = !state.query;

    const activeBookName = window.LedgerBooks?.activeBookName?.() || '日常账本';
    if (hubScope && hubScopeText) {
      hubScope.classList.toggle('is-active', state.allBooks);
      hubScope.setAttribute('aria-pressed', String(state.allBooks));
      hubScopeText.textContent = state.allBooks ? '跨全部账本' : activeBookName;
    }

    if (isResults && lensBar) {
      const rangeLabels = { all: '全部时间', year: '今年', '3m': '近 3 月', custom: '自定义' };
      const dirAmtActive = state.direction !== 'ALL' || Boolean(state.amtPreset) || String(state.minYuan).trim() !== '' || String(state.maxYuan).trim() !== '';
      let dirAmtLabel = '收支/金额';
      if (state.direction === 'EXPENSE') dirAmtLabel = '仅支出';
      else if (state.direction === 'INCOME') dirAmtLabel = '仅收入';
      if (String(state.minYuan).trim() !== '' || String(state.maxYuan).trim() !== '') {
        dirAmtLabel = state.minYuan && state.maxYuan
          ? `¥${state.minYuan}~${state.maxYuan}`
          : state.minYuan
            ? `≥¥${state.minYuan}`
            : `≤¥${state.maxYuan}`;
      } else if (state.amtPreset === 'LTE_35') dirAmtLabel = '≤¥35';
      else if (state.amtPreset === 'BTW_35_300') dirAmtLabel = '¥35-300';
      else if (state.amtPreset === 'GTE_500') dirAmtLabel = '≥¥500';

      const extraCount = countExtraFilters(state);
      const moreLabel = state.catFilter && extraCount === 1 ? state.catFilter : '更多筛选';

      lensBar.innerHTML = `
        <button type="button" class="bs-lens-pill ${state.allBooks ? 'is-active' : ''}" data-bs-lens="books">
          <span>${esc(state.allBooks ? '跨全部账本' : activeBookName)}</span>${SVG.chevDown}
        </button>
        <button type="button" class="bs-lens-pill ${state.range !== 'all' ? 'is-active' : ''}" data-bs-lens="time">
          <span>${esc(rangeLabels[state.range] || '全部时间')}</span>${SVG.chevDown}
        </button>
        <button type="button" class="bs-lens-pill ${dirAmtActive ? 'is-active' : ''}" data-bs-lens="amount">
          <span>${esc(dirAmtLabel)}</span>${SVG.chevDown}
        </button>
        <button type="button" class="bs-lens-pill ${extraCount > 0 ? 'is-active' : ''}" data-bs-lens="more">
          <span>${esc(moreLabel)}</span>${extraCount > 0 ? `<em class="bs-lens-count">${extraCount}</em>` : SVG.chevDown}
        </button>`;
    }
  }

  function renderHubView() {
    const body = el('bs-body');
    if (!body) return;
    const meta = queryHubMeta();
    const history = loadHistory();
    const root = assetsRoot();

    const chipsList = [
      ...meta.popularTags.map(t => `<button type="button" class="bs-tag-pill is-hash" data-bs-quick-query="${esc(t)}">${esc(t)}</button>`),
      ...history.map(h => `<button type="button" class="bs-tag-pill is-hist" data-bs-quick-query="${esc(h)}">${esc(h)}</button>`),
    ].join('');

    body.innerHTML = `
      <section class="bs-ask-hero" aria-label="本地语义问账">
        <div class="bs-ask-top">
          <div class="bs-ask-copy">
            <span class="bs-ask-eyebrow">✦ 本地语义问账</span>
            <h2>想查哪笔开销，直接问我</h2>
            <p>离线秒算跨月总额、笔均、最高单笔与分类占比</p>
          </div>
          <img class="bs-ask-clay" src="${esc(root + 'search-omnibox-clay.webp')}" alt="" decoding="async" draggable="false"/>
        </div>
        <div class="bs-ask-grid">
          ${ASK_PROMPTS.map(p => `
            <button type="button" class="bs-prompt-pill" data-bs-ask="${esc(p.query)}">
              <span class="bs-prompt-ico is-${p.tone}" aria-hidden="true">${p.svg}</span>
              <span class="bs-prompt-txt">${esc(p.label)}</span>
              <span class="bs-prompt-arr" aria-hidden="true">↗</span>
            </button>
          `).join('')}
        </div>
      </section>

      <section class="bs-matrix-card" aria-label="多维快速查账">
        <div class="bs-sec-head">
          <h3 class="bs-sec-title">按分类快速查账</h3>
          <button type="button" class="bs-sec-link" data-bs-view-all>全部账单汇总 (${meta.allCount}) ›</button>
        </div>
        <div class="bs-cat-grid">
          ${QUICK_CATS.map(c => `
            <button type="button" class="bs-cat-cell" data-bs-quick-cat="${esc(c.name)}">
              <img src="${esc(root + 'category-icons/' + c.icon + '.png')}" alt="" decoding="async" draggable="false"/>
              <span>${esc(c.label)}</span>
            </button>
          `).join('')}
        </div>

        <div class="bs-hairline" role="separator"></div>

        <div class="bs-sec-head">
          <h3 class="bs-sec-title">凭证与状态快筛</h3>
          <button type="button" class="bs-sec-link" data-bs-open-sheet="more">组合筛选 ›</button>
        </div>
        <div class="bs-feat-bento">
          <button type="button" class="bs-feat-tile" data-bs-quick-feat="screenshot">
            <span class="bs-feat-ico is-mint" aria-hidden="true">${SVG.photo}</span>
            <span class="bs-feat-info">
              <strong>有原图凭证</strong>
              <small>含小票/截图 · ${meta.shotCount} 笔</small>
            </span>
          </button>
          <button type="button" class="bs-feat-tile" data-bs-quick-feat="reimburse">
            <span class="bs-feat-ico is-butter" aria-hidden="true">${SVG.receipt}</span>
            <span class="bs-feat-info">
              <strong>待报销垫付</strong>
              <small>${meta.reimbCount > 0 ? `待核销 · ¥${fmtMoney(meta.reimbCents)}` : '跨月差旅与垫付'}</small>
            </span>
          </button>
          <button type="button" class="bs-feat-tile" data-bs-quick-feat="refund">
            <span class="bs-feat-ico is-peach" aria-hidden="true">${SVG.undo}</span>
            <span class="bs-feat-info">
              <strong>含退款记录</strong>
              <small>自动冲抵实付金额</small>
            </span>
          </button>
          <button type="button" class="bs-feat-tile" data-bs-quick-feat="large">
            <span class="bs-feat-ico is-sky" aria-hidden="true">${SVG.gem}</span>
            <span class="bs-feat-info">
              <strong>大额支出</strong>
              <small>单笔 ≥ ¥500.00</small>
            </span>
          </button>
        </div>
      </section>

      <section class="bs-foot-card" aria-label="热门标签与最近查找">
        <div class="bs-sec-head">
          <h3 class="bs-sec-title is-sm">热门标签与最近查找</h3>
          ${history.length ? '<button type="button" class="bs-sec-link is-sm" data-bs-clear-history>清空记录</button>' : ''}
        </div>
        <div class="bs-chip-flow">
          ${chipsList}
        </div>
      </section>`;
  }

  function renderResultsView() {
    const body = el('bs-body');
    if (!body) return;
    const res = executeCriteriaSearch(state, false);

    if (!res.ok) {
      body.innerHTML = `
        <div class="bs-state-card is-error" role="alert">
          <span class="bs-state-ico is-danger" aria-hidden="true">${SVG.warn}</span>
          <h3>检索未能完成</h3>
          <p>${esc(res.error || '请检查筛选条件后重试')}</p>
          <div class="bs-state-actions">
            <button type="button" class="bs-pill-secondary" data-bs-open-sheet="time">调整筛选</button>
            <button type="button" class="bs-pill-primary" data-bs-retry>重试</button>
          </div>
        </div>`;
      return;
    }

    const s = res.summary || {};
    const items = Array.isArray(res.items) ? res.items : [];
    const matchedCount = Number(s.matchedCount ?? items.length);
    const totalExp = Number(s.totalExpenseCents || 0);
    const totalInc = Number(s.totalIncomeCents || 0);
    const totalRef = Number(s.totalRefundedCents || 0);
    const expCount = Number(s.expenseCount || 0);
    const incCount = Number(s.incomeCount || 0);
    const netOutflow = s.netOutflowCents !== undefined ? Number(s.netOutflowCents) : (totalExp - totalInc);

    let heroTitle = '净支出汇总';
    let heroCents = netOutflow;
    let heroPrefix = '';
    let avgNote = expCount > 0 ? `笔均支出 ¥${fmtMoney(Math.round(totalExp / expCount))}` : `收入 ${incCount} 笔`;

    if (state.direction === 'INCOME' || (expCount === 0 && incCount > 0)) {
      heroTitle = '累计收入汇总';
      heroCents = totalInc;
      heroPrefix = '+';
      avgNote = incCount > 0 ? `笔均收入 ¥${fmtMoney(Math.round(totalInc / incCount))}` : '';
    } else if (state.direction === 'EXPENSE') {
      heroTitle = '累计支出汇总';
      heroCents = totalExp;
    } else if (netOutflow < 0) {
      heroTitle = '净结余汇总';
      heroCents = Math.abs(netOutflow);
      heroPrefix = '+';
    }

    const { intPart, decPart } = splitMoneyParts(heroCents);
    const distBuckets = buildDistributionBuckets(res, items);

    const activeChips = [];
    if (state.catFilter) {
      activeChips.push(`<button type="button" class="bs-active-chip" data-bs-clear-cat>${esc(state.catFilter)} <span aria-hidden="true">×</span></button>`);
    }
    if (Array.isArray(res.chips)) {
      for (const c of res.chips.slice(0, 3)) {
        if (c?.label && c.label !== state.catFilter) {
          activeChips.push(`<span class="bs-parsed-chip">${esc(c.label)}</span>`);
        }
      }
    }

    const distHtml = distBuckets.length ? `
      <div class="bs-sum-dist">
        <div class="bs-dist-bar" role="img" aria-label="分类金额占比">
          ${distBuckets.map(b => `<span class="bs-dist-seg is-${b.tone}" style="width:${b.pct}%"></span>`).join('')}
        </div>
        <div class="bs-dist-legend">
          <div class="bs-dist-items">
            ${distBuckets.map(b => b.catKey
              ? `<button type="button" class="bs-dist-btn ${state.catFilter === b.catKey ? 'is-selected' : ''}" data-bs-drill-cat="${esc(b.catKey)}"><i class="bs-dist-dot is-${b.tone}"></i>${esc(b.label)} ${b.pct}%</button>`
              : `<span class="bs-dist-static"><i class="bs-dist-dot is-${b.tone}"></i>${esc(b.label)} ${b.pct}%</span>`
            ).join('')}
          </div>
          ${state.catFilter ? '<span class="bs-dist-hint">点击还原</span>' : (distBuckets.length > 1 ? '<span class="bs-dist-hint">点击下钻 ›</span>' : '')}
        </div>
      </div>` : '';

    if (!items.length) {
      body.innerHTML = `
        <div class="bs-state-card">
          <span class="bs-state-ico" aria-hidden="true">${SVG.emptyLens}</span>
          <h3>未找到符合条件的账单</h3>
          <p>试试放宽时间、金额区间，或切换全部账本</p>
          <div class="bs-state-actions">
            <button type="button" class="bs-pill-secondary" data-bs-reset-all>清空全部筛选</button>
          </div>
        </div>`;
      return;
    }

    let listHtml = '';
    if (state.sortOrder === 'AMOUNT_DESC') {
      listHtml = `
        <section class="bs-bill-sheet" aria-label="按金额排序账单明细">
          <div class="bs-day-group">
            <div class="bs-day-header">
              <div class="bs-day-left"><span>按单笔金额从高到低</span></div>
              <span class="bs-day-right">当前展示 ${items.length} 笔</span>
            </div>
            ${items.map(item => renderBillRowHtml(item, true)).join('')}
          </div>
          ${res.hasMore ? `<button type="button" class="bs-more-btn" data-bs-load-more>加载更多账单 (已显示 ${items.length} / ${matchedCount} 笔)</button>` : ''}
        </section>`;
    } else {
      const groups = [];
      const groupMap = new Map();
      for (const item of items) {
        const gInfo = formatDayGroupHeader(item.occurredAt);
        let group = groupMap.get(gInfo.key);
        if (!group) {
          group = { ...gInfo, items: [], expCents: 0, incCents: 0 };
          groupMap.set(gInfo.key, group);
          groups.push(group);
        }
        group.items.push(item);
        if (item.direction === 'INCOME') group.incCents += Number(item.amountCents || 0);
        else group.expCents += Number(item.amountCents || 0);
      }

      listHtml = `
        <section class="bs-bill-sheet" aria-label="按日期分组账单明细">
          ${groups.map(g => {
            const subParts = [];
            if (g.items.length > 1) subParts.push(`${g.items.length} 笔`);
            if (g.incCents > 0) subParts.push(`收 +¥${fmtMoney(g.incCents)}`);
            if (g.expCents > 0) subParts.push(`支 ¥${fmtMoney(g.expCents)}`);
            return `
              <div class="bs-day-group">
                <div class="bs-day-header">
                  <div class="bs-day-left">
                    <span>${esc(g.dateLabel)}</span>
                    <span class="bs-wk">${esc(g.weekLabel)}</span>
                    ${g.relTag ? `<span class="bs-day-tag ${g.isToday ? '' : 'is-soft'}">${esc(g.relTag)}</span>` : ''}
                  </div>
                  <span class="bs-day-right">${esc(subParts.join(' · '))}</span>
                </div>
                ${g.items.map(item => renderBillRowHtml(item, false)).join('')}
              </div>`;
          }).join('')}
          ${res.hasMore ? `<button type="button" class="bs-more-btn" data-bs-load-more>加载更多账单 (已显示 ${items.length} / ${matchedCount} 笔)</button>` : ''}
        </section>`;
    }

    body.innerHTML = `
      <section class="bs-summary-card" aria-label="检索汇总">
        <div class="bs-sum-top">
          <div class="bs-sum-eyebrow">
            <span>${esc(heroTitle)}</span>
            <span class="bs-sum-count">共 ${matchedCount} 笔</span>
            ${activeChips.join('')}
          </div>
          <div class="bs-sort-seg" role="group" aria-label="结果排序">
            <button type="button" class="${state.sortOrder === 'TIME_DESC' ? 'is-active' : ''}" data-bs-sort="TIME_DESC">最新</button>
            <button type="button" class="${state.sortOrder === 'AMOUNT_DESC' ? 'is-active' : ''}" data-bs-sort="AMOUNT_DESC">最贵</button>
          </div>
        </div>

        <div class="bs-sum-hero-row">
          <div class="bs-sum-hero-amt ${heroPrefix === '+' ? 'is-positive' : ''}">
            ${heroPrefix ? `<span class="bs-sign">${heroPrefix}</span>` : ''}
            <span class="bs-yen">¥</span>
            <span class="bs-int">${esc(intPart)}</span>
            <span class="bs-dec">${esc(decPart)}</span>
          </div>
          ${avgNote ? `<span class="bs-sum-avg">${esc(avgNote)}</span>` : ''}
        </div>

        <div class="bs-kpi-strip">
          <div class="bs-kpi-col">
            <small>累计支出</small>
            <strong>¥${fmtMoney(totalExp)}</strong>
          </div>
          <div class="bs-kpi-col">
            <small>收入冲抵</small>
            <strong class="${totalInc > 0 ? 'is-mint' : 'is-muted'}">${totalInc > 0 ? '+' : ''}¥${fmtMoney(totalInc)}</strong>
          </div>
          <div class="bs-kpi-col">
            <small>已退金额</small>
            <strong class="${totalRef > 0 ? 'is-peach' : 'is-muted'}">¥${fmtMoney(totalRef)}</strong>
          </div>
        </div>

        ${distHtml}
      </section>

      ${listHtml}`;
  }

  function renderBillRowHtml(item, includeDateInMeta) {
    const income = item.direction === 'INCOME';
    const titleRaw = item.merchant || item.category || '未命名账单';
    const titleHtml = highlightKeyword(titleRaw, state.query);
    const catLabel = item.subCategory && item.subCategory !== item.category
      ? (item.note ? item.subCategory : `${item.category || '其他'} · ${item.subCategory}`)
      : (item.category || '其他');

    const timeParts = [];
    if (includeDateInMeta) {
      const d = new Date(Number(item.occurredAt));
      timeParts.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
    }
    const hhmm = formatRowTime(item);
    if (hhmm) timeParts.push(hhmm);
    timeParts.push(catLabel);
    if (!item.note) timeParts.push(resolveSourceLabel(item));

    const metaTextHtml = highlightKeyword(timeParts.join(' · '), state.query);
    const noteHtml = item.note ? ` · ${formatNoteWithTags(item.note, state.query)}` : '';

    const activeBookName = window.LedgerBooks?.activeBookName?.() || '日常账本';
    const showBookBadge = state.allBooks && item.bookName && item.bookName !== activeBookName;
    const refundedCents = Number(item.refund?.refundedCents || item.refundedCents || 0);

    const rightBadges = [
      item.hasScreenshot ? '<span class="bs-mbadge is-mint">原图</span>' : '',
      refundedCents > 0 ? `<span class="bs-mbadge is-peach">已退 ¥${fmtMoney(refundedCents)}</span>` : '',
      item.reimburseStatus === 'PENDING' ? '<span class="bs-mbadge is-butter">待报销</span>' : '',
    ].filter(Boolean).join('');

    return `
      <button type="button" class="bs-bill-row" data-bs-open-record="${item.id}">
        <span class="bs-bill-ico-wrap" aria-hidden="true">${resolveBillStickerHtml(item)}</span>
        <span class="bs-bill-main">
          <span class="bs-bill-line-1">
            <span class="bs-bill-title-wrap">
              <strong class="bs-bill-title">${titleHtml}</strong>
              ${showBookBadge ? `<span class="bs-mbadge is-sky">${esc(item.bookName)}</span>` : ''}
            </span>
            <span class="bs-bill-amt ${income ? 'is-income' : ''}">${income ? '+' : '-'}¥${fmtMoney(item.amountCents)}</span>
          </span>
          <span class="bs-bill-line-2">
            <span class="bs-bill-meta">${metaTextHtml}${noteHtml}</span>
            ${rightBadges ? `<span class="bs-micro-badges">${rightBadges}</span>` : ''}
          </span>
        </span>
      </button>`;
  }

  function openFilterSheet(focusSection = '') {
    state.sheetOpen = true;
    state.draft = {
      query: state.query,
      allBooks: state.allBooks,
      direction: state.direction,
      range: state.range,
      startDate: state.startDate,
      endDate: state.endDate,
      amtPreset: state.amtPreset,
      minYuan: state.minYuan,
      maxYuan: state.maxYuan,
      onlyWithScreenshot: state.onlyWithScreenshot,
      onlyRefunded: state.onlyRefunded,
      onlyReimbursePending: state.onlyReimbursePending,
      catFilter: state.catFilter,
      sortOrder: state.sortOrder,
      presetFilter: state.presetFilter,
      limit: PAGE_STEP,
    };
    const backdrop = el('bs-sheet-backdrop');
    if (backdrop) backdrop.hidden = false;
    renderFilterSheet(focusSection);
  }

  function closeFilterSheet() {
    state.sheetOpen = false;
    state.draft = null;
    const backdrop = el('bs-sheet-backdrop');
    if (backdrop) backdrop.hidden = true;
  }

  function updateFilterPreviewCTA() {
    const applyBtn = el('bs-sheet-apply');
    if (!applyBtn || !state.draft) return;
    const preview = executeCriteriaSearch(state.draft, true);
    if (!preview.ok) {
      applyBtn.textContent = preview.error || '请检查起止区间';
      applyBtn.disabled = true;
      return;
    }
    applyBtn.disabled = false;
    const s = preview.summary || {};
    const cnt = Number(s.matchedCount || 0);
    const totalExp = Number(s.totalExpenseCents || 0);
    const totalInc = Number(s.totalIncomeCents || 0);
    const primary = state.draft.direction === 'INCOME'
      ? totalInc
      : state.draft.direction === 'EXPENSE'
        ? totalExp
        : Math.abs(s.netOutflowCents !== undefined ? Number(s.netOutflowCents) : (totalExp - totalInc));
    const compactCta = document.body.classList.contains('large-text') || window.innerWidth < 360;
    applyBtn.textContent = cnt > 0
      ? (compactCta ? `查看 ${cnt} 笔 (¥${fmtMoney(primary)})` : `查看 ${cnt} 笔结果 (¥${fmtMoney(primary)})`)
      : '查看结果 (0 笔)';
  }

  function renderFilterSheet(focusSection = '') {
    const sheet = el('bs-filter-sheet');
    const d = state.draft;
    if (!sheet || !d) return;

    let selectedAttrCount = 0;
    if (d.allBooks) selectedAttrCount++;
    if (d.onlyWithScreenshot) selectedAttrCount++;
    if (d.onlyRefunded) selectedAttrCount++;
    if (d.onlyReimbursePending) selectedAttrCount++;

    sheet.innerHTML = `
      <div class="bs-sheet-grabber" aria-hidden="true"></div>
      <div class="bs-sheet-top">
        <h2 id="bs-sheet-title">多维精准筛选</h2>
        <button type="button" class="bs-sheet-close" id="bs-sheet-close" aria-label="关闭筛选">${SVG.close}</button>
      </div>

      <div class="bs-sheet-scroll">
        <div class="bs-f-group" data-bs-sec="amount">
          <div class="bs-f-label-row">
            <span class="bs-f-label">收支方向</span>
            <span class="bs-f-subhint">支持净支出自动冲抵</span>
          </div>
          <div class="bs-seg-3" role="group" aria-label="收支方向">
            <button type="button" class="${d.direction === 'ALL' ? 'is-active' : ''}" data-bs-d-dir="ALL">全部收支</button>
            <button type="button" class="${d.direction === 'EXPENSE' ? 'is-active' : ''}" data-bs-d-dir="EXPENSE">仅看支出</button>
            <button type="button" class="${d.direction === 'INCOME' ? 'is-active' : ''}" data-bs-d-dir="INCOME">仅看收入</button>
          </div>
        </div>

        <div class="bs-f-group" data-bs-sec="time">
          <div class="bs-f-label-row">
            <span class="bs-f-label">时间跨度</span>
            <span class="bs-f-subhint">跨月实时检索</span>
          </div>
          <div class="bs-pills-4" role="group" aria-label="时间跨度">
            <button type="button" class="bs-p-chip ${d.range === 'all' ? 'is-active' : ''}" data-bs-d-range="all">全部时间</button>
            <button type="button" class="bs-p-chip ${d.range === 'year' ? 'is-active' : ''}" data-bs-d-range="year">今年</button>
            <button type="button" class="bs-p-chip ${d.range === '3m' ? 'is-active' : ''}" data-bs-d-range="3m">近 3 月</button>
            <button type="button" class="bs-p-chip ${d.range === 'custom' ? 'is-active' : ''}" data-bs-d-range="custom">自定义</button>
          </div>
          <div class="bs-dual-slot-row" id="bs-d-dates-row" ${d.range === 'custom' ? '' : 'hidden'}>
            <label class="bs-slot-box">
              <span class="bs-slot-prefix">起</span>
              <input type="date" id="bs-d-start" value="${esc(d.startDate)}" aria-label="开始日期"/>
            </label>
            <span class="bs-slot-sep" aria-hidden="true">→</span>
            <label class="bs-slot-box">
              <span class="bs-slot-prefix">止</span>
              <input type="date" id="bs-d-end" value="${esc(d.endDate)}" aria-label="结束日期"/>
            </label>
          </div>
        </div>

        <div class="bs-f-group">
          <div class="bs-f-label-row">
            <span class="bs-f-label">金额区间 (元)</span>
            <span class="bs-f-subhint">快捷档位或手动输入</span>
          </div>
          <div class="bs-pills-4" role="group" aria-label="快捷金额档位">
            <button type="button" class="bs-p-chip ${!d.amtPreset && !d.minYuan && !d.maxYuan ? 'is-active' : ''}" data-bs-d-amt="">不限金额</button>
            <button type="button" class="bs-p-chip ${d.amtPreset === 'LTE_35' && !d.minYuan && !d.maxYuan ? 'is-active' : ''}" data-bs-d-amt="LTE_35">≤ ¥35</button>
            <button type="button" class="bs-p-chip ${d.amtPreset === 'BTW_35_300' && !d.minYuan && !d.maxYuan ? 'is-active' : ''}" data-bs-d-amt="BTW_35_300">¥35-300</button>
            <button type="button" class="bs-p-chip ${d.amtPreset === 'GTE_500' && !d.minYuan && !d.maxYuan ? 'is-active' : ''}" data-bs-d-amt="GTE_500">≥ ¥500</button>
          </div>
          <div class="bs-dual-slot-row">
            <label class="bs-slot-box">
              <span class="bs-slot-prefix">¥</span>
              <input type="number" id="bs-d-min" min="0" step="0.01" inputmode="decimal" placeholder="最低金额" value="${esc(d.minYuan)}" aria-label="最低金额"/>
            </label>
            <span class="bs-slot-sep" aria-hidden="true">～</span>
            <label class="bs-slot-box">
              <span class="bs-slot-prefix">¥</span>
              <input type="number" id="bs-d-max" min="0" step="0.01" inputmode="decimal" placeholder="最高金额" value="${esc(d.maxYuan)}" aria-label="最高金额"/>
            </label>
          </div>
        </div>

        <div class="bs-f-group" data-bs-sec="more">
          <div class="bs-f-label-row">
            <span class="bs-f-label">账本范围与凭证属性</span>
            <span class="bs-f-subhint">已选 ${selectedAttrCount} 项</span>
          </div>
          <div class="bs-check-pills-grid">
            <button type="button" class="bs-sel-pill ${d.allBooks ? 'is-checked' : ''}" data-bs-d-toggle="allBooks" aria-pressed="${d.allBooks}">
              <span class="bs-sel-left">
                <span class="bs-sel-mini-ico" aria-hidden="true">${SVG.books}</span>
                <span>跨全部账本</span>
              </span>
              <span class="bs-sel-dot-check" aria-hidden="true">✓</span>
            </button>
            <button type="button" class="bs-sel-pill ${d.onlyWithScreenshot ? 'is-checked' : ''}" data-bs-d-toggle="onlyWithScreenshot" aria-pressed="${d.onlyWithScreenshot}">
              <span class="bs-sel-left">
                <span class="bs-sel-mini-ico" aria-hidden="true">${SVG.photo}</span>
                <span>有原图凭证</span>
              </span>
              <span class="bs-sel-dot-check" aria-hidden="true">✓</span>
            </button>
            <button type="button" class="bs-sel-pill ${d.onlyRefunded ? 'is-checked' : ''}" data-bs-d-toggle="onlyRefunded" aria-pressed="${d.onlyRefunded}">
              <span class="bs-sel-left">
                <span class="bs-sel-mini-ico" aria-hidden="true">${SVG.undo}</span>
                <span>含退款记录</span>
              </span>
              <span class="bs-sel-dot-check" aria-hidden="true">✓</span>
            </button>
            <button type="button" class="bs-sel-pill ${d.onlyReimbursePending ? 'is-checked' : ''}" data-bs-d-toggle="onlyReimbursePending" aria-pressed="${d.onlyReimbursePending}">
              <span class="bs-sel-left">
                <span class="bs-sel-mini-ico" aria-hidden="true">${SVG.receipt}</span>
                <span>待报销账单</span>
              </span>
              <span class="bs-sel-dot-check" aria-hidden="true">✓</span>
            </button>
          </div>
        </div>
      </div>

      <div class="bs-sheet-footer">
        <button type="button" class="bs-btn-reset" id="bs-sheet-reset">重置</button>
        <button type="button" class="bs-btn-apply" id="bs-sheet-apply">查看结果</button>
      </div>`;

    updateFilterPreviewCTA();

    const startInput = el('bs-d-start');
    const endInput = el('bs-d-end');
    const minInput = el('bs-d-min');
    const maxInput = el('bs-d-max');

    if (startInput) {
      const syncStart = () => { d.startDate = startInput.value; updateFilterPreviewCTA(); };
      startInput.oninput = syncStart;
      startInput.onchange = syncStart;
    }
    if (endInput) {
      const syncEnd = () => { d.endDate = endInput.value; updateFilterPreviewCTA(); };
      endInput.oninput = syncEnd;
      endInput.onchange = syncEnd;
    }
    if (minInput) {
      minInput.oninput = () => {
        d.minYuan = minInput.value;
        if (d.minYuan || d.maxYuan) {
          d.amtPreset = '';
          sheet.querySelectorAll('[data-bs-d-amt]').forEach(b => b.classList.remove('is-active'));
        }
        updateFilterPreviewCTA();
      };
    }
    if (maxInput) {
      maxInput.oninput = () => {
        d.maxYuan = maxInput.value;
        if (d.minYuan || d.maxYuan) {
          d.amtPreset = '';
          sheet.querySelectorAll('[data-bs-d-amt]').forEach(b => b.classList.remove('is-active'));
        }
        updateFilterPreviewCTA();
      };
    }

    const scrollBox = sheet.querySelector('.bs-sheet-scroll');
    if (scrollBox) scrollBox.scrollTop = 0;
  }

  function resetAllFilters(stayInResults = false) {
    state.query = '';
    state.allBooks = true;
    state.direction = 'ALL';
    state.range = 'all';
    state.startDate = '';
    state.endDate = '';
    state.amtPreset = '';
    state.minYuan = '';
    state.maxYuan = '';
    state.onlyWithScreenshot = false;
    state.onlyRefunded = false;
    state.onlyReimbursePending = false;
    state.catFilter = '';
    state.sortOrder = 'TIME_DESC';
    state.presetFilter = null;
    state.limit = PAGE_STEP;
    state.mode = stayInResults ? 'results' : 'hub';
    render();
  }

  function render() {
    syncHeaderChrome();
    if (state.mode === 'results') {
      renderResultsView();
    } else {
      renderHubView();
    }
    if (typeof window.remember === 'function') window.remember();
  }

  function bindEvents() {
    if (state.bound) return;
    const screen = el('bill-search');
    if (!screen) return;
    state.bound = true;

    const input = el('bs-input');
    const form = el('bs-form');
    const clearBtn = el('bs-clear');
    const hubBack = el('bs-hub-back');
    const resBack = el('bs-res-back');
    const hubScope = el('bs-hub-scope');
    const hubFilterBtn = el('bs-hub-filter-btn');
    const resetTop = el('bs-reset-top');
    const backdrop = el('bs-sheet-backdrop');

    if (hubBack) hubBack.onclick = () => back();
    if (resBack) {
      resBack.onclick = () => {
        if (hasActiveCriteria()) {
          resetAllFilters(false);
        } else {
          state.mode = 'hub';
          render();
        }
      };
    }

    if (hubScope) {
      hubScope.onclick = () => {
        state.allBooks = !state.allBooks;
        window.LedgerHaptics?.tick?.();
        render();
      };
    }

    if (hubFilterBtn) {
      hubFilterBtn.onclick = () => openFilterSheet();
    }

    if (resetTop) {
      resetTop.onclick = () => {
        window.LedgerHaptics?.light?.();
        resetAllFilters(false);
      };
    }

    if (input) {
      input.oninput = () => {
        clearTimeout(state.debounceTimer);
        const val = input.value.slice(0, 200);
        state.query = val;
        state.presetFilter = null;
        if (clearBtn) clearBtn.hidden = !val;
        state.debounceTimer = setTimeout(() => {
          state.limit = PAGE_STEP;
          if (val.trim()) {
            state.mode = 'results';
          } else if (!hasActiveCriteria()) {
            state.mode = 'hub';
          }
          render();
        }, 160);
      };
    }

    if (form) {
      form.onsubmit = e => {
        e.preventDefault();
        clearTimeout(state.debounceTimer);
        state.query = (input?.value || '').slice(0, 200);
        if (state.query.trim()) saveHistoryTerm(state.query.trim());
        state.mode = 'results';
        state.limit = PAGE_STEP;
        input?.blur();
        render();
      };
    }

    if (clearBtn) {
      clearBtn.onclick = () => {
        clearTimeout(state.debounceTimer);
        state.query = '';
        state.presetFilter = null;
        if (input) {
          input.value = '';
          input.focus({ preventScroll: true });
        }
        clearBtn.hidden = true;
        if (!hasActiveCriteria()) state.mode = 'hub';
        render();
      };
    }

    screen.addEventListener('click', e => {
      const lensBtn = e.target.closest('[data-bs-lens]');
      if (lensBtn) {
        const kind = lensBtn.dataset.bsLens;
        if (kind === 'books') {
          state.allBooks = !state.allBooks;
          window.LedgerHaptics?.tick?.();
          render();
        } else {
          openFilterSheet(kind);
        }
        return;
      }

      const askBtn = e.target.closest('[data-bs-ask]');
      if (askBtn) {
        const q = askBtn.dataset.bsAsk || '';
        saveHistoryTerm(q);
        state.query = q;
        state.presetFilter = null;
        state.catFilter = '';
        state.mode = 'results';
        state.limit = PAGE_STEP;
        render();
        return;
      }

      const catBtn = e.target.closest('[data-bs-quick-cat]');
      if (catBtn) {
        state.catFilter = catBtn.dataset.bsQuickCat || '';
        state.mode = 'results';
        state.limit = PAGE_STEP;
        render();
        return;
      }

      const featBtn = e.target.closest('[data-bs-quick-feat]');
      if (featBtn) {
        const feat = featBtn.dataset.bsQuickFeat;
        state.onlyWithScreenshot = feat === 'screenshot';
        state.onlyReimbursePending = feat === 'reimburse';
        state.onlyRefunded = feat === 'refund';
        state.amtPreset = feat === 'large' ? 'GTE_500' : '';
        state.minYuan = '';
        state.maxYuan = '';
        state.mode = 'results';
        state.limit = PAGE_STEP;
        render();
        return;
      }

      const quickQueryBtn = e.target.closest('[data-bs-quick-query]');
      if (quickQueryBtn) {
        const q = quickQueryBtn.dataset.bsQuickQuery || '';
        saveHistoryTerm(q);
        state.query = q;
        state.presetFilter = null;
        state.mode = 'results';
        state.limit = PAGE_STEP;
        render();
        return;
      }

      if (e.target.closest('[data-bs-view-all]')) {
        state.mode = 'results';
        state.limit = PAGE_STEP;
        render();
        return;
      }

      const openSheetBtn = e.target.closest('[data-bs-open-sheet]');
      if (openSheetBtn) {
        openFilterSheet(openSheetBtn.dataset.bsOpenSheet || '');
        return;
      }

      if (e.target.closest('[data-bs-clear-history]')) {
        clearHistory();
        render();
        return;
      }

      const sortBtn = e.target.closest('[data-bs-sort]');
      if (sortBtn) {
        state.sortOrder = sortBtn.dataset.bsSort || 'TIME_DESC';
        window.LedgerHaptics?.tick?.();
        render();
        return;
      }

      const drillBtn = e.target.closest('[data-bs-drill-cat]');
      if (drillBtn) {
        const nextCat = drillBtn.dataset.bsDrillCat || '';
        state.catFilter = state.catFilter === nextCat ? '' : nextCat;
        state.limit = PAGE_STEP;
        render();
        return;
      }

      if (e.target.closest('[data-bs-clear-cat]')) {
        state.catFilter = '';
        state.limit = PAGE_STEP;
        render();
        return;
      }

      if (e.target.closest('[data-bs-reset-all]')) {
        resetAllFilters(false);
        return;
      }

      if (e.target.closest('[data-bs-retry]')) {
        render();
        return;
      }

      if (e.target.closest('[data-bs-load-more]')) {
        state.limit = Math.min(200, state.limit + PAGE_STEP);
        render();
        return;
      }

      const recBtn = e.target.closest('[data-bs-open-record]');
      if (recBtn) {
        const id = Number(recBtn.dataset.bsOpenRecord);
        if (id && typeof window.openRecord === 'function') {
          if (state.query.trim()) saveHistoryTerm(state.query.trim());
          window.openRecord(id, { trigger: recBtn });
        }
      }
    });

    if (backdrop) {
      backdrop.addEventListener('click', e => {
        if (e.target === backdrop || e.target.closest('#bs-sheet-close')) {
          closeFilterSheet();
          return;
        }
        const d = state.draft;
        if (!d) return;

        const dirBtn = e.target.closest('[data-bs-d-dir]');
        if (dirBtn) {
          d.direction = dirBtn.dataset.bsDDir || 'ALL';
          renderFilterSheet();
          return;
        }

        const rangeBtn = e.target.closest('[data-bs-d-range]');
        if (rangeBtn) {
          d.range = rangeBtn.dataset.bsDRange || 'all';
          if (d.range === 'custom' && !d.startDate && !d.endDate) {
            const now = new Date();
            const start = new Date(now.getFullYear(), now.getMonth() - 2, 1);
            const pad = n => String(n).padStart(2, '0');
            d.startDate = `${start.getFullYear()}-${pad(start.getMonth() + 1)}-01`;
            d.endDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
          }
          renderFilterSheet();
          return;
        }

        const amtBtn = e.target.closest('[data-bs-d-amt]');
        if (amtBtn) {
          d.amtPreset = amtBtn.dataset.bsDAmt || '';
          d.minYuan = '';
          d.maxYuan = '';
          renderFilterSheet();
          return;
        }

        const toggleBtn = e.target.closest('[data-bs-d-toggle]');
        if (toggleBtn) {
          const field = toggleBtn.dataset.bsDToggle;
          if (field && field in d) {
            d[field] = !d[field];
            window.LedgerHaptics?.tick?.();
            renderFilterSheet();
          }
          return;
        }

        if (e.target.closest('#bs-sheet-reset')) {
          d.direction = 'ALL';
          d.range = 'all';
          d.startDate = '';
          d.endDate = '';
          d.amtPreset = '';
          d.minYuan = '';
          d.maxYuan = '';
          d.allBooks = true;
          d.onlyWithScreenshot = false;
          d.onlyRefunded = false;
          d.onlyReimbursePending = false;
          d.catFilter = '';
          renderFilterSheet();
          return;
        }

        if (e.target.closest('#bs-sheet-apply')) {
          const check = executeCriteriaSearch(d, true);
          if (!check.ok) return;
          Object.assign(state, {
            direction: d.direction,
            range: d.range,
            startDate: d.startDate,
            endDate: d.endDate,
            amtPreset: d.amtPreset,
            minYuan: d.minYuan,
            maxYuan: d.maxYuan,
            allBooks: d.allBooks,
            onlyWithScreenshot: d.onlyWithScreenshot,
            onlyRefunded: d.onlyRefunded,
            onlyReimbursePending: d.onlyReimbursePending,
            catFilter: d.catFilter,
            presetFilter: null,
            mode: 'results',
            limit: PAGE_STEP,
          });
          closeFilterSheet();
          window.LedgerHaptics?.confirm?.();
          render();
        }
      });
    }
  }

  function open(opts = {}) {
    if (!el('bill-search')) return false;
    bindEvents();
    const curPage = typeof page === 'string' ? page : 'ledger';
    if (opts.returnPage && opts.returnPage !== 'bill-search') {
      state.returnPage = opts.returnPage;
    } else if (curPage && curPage !== 'bill-search') {
      state.returnPage = curPage;
    }

    const incomingQuery = typeof opts.query === 'string' ? opts.query.trim().slice(0, 200) : '';
    const hasPreset = Boolean(opts.presetFilter);
    if (opts.reset !== false) {
      state.direction = opts.direction || 'ALL';
      state.range = opts.range || 'all';
      state.startDate = '';
      state.endDate = '';
      state.amtPreset = '';
      state.minYuan = '';
      state.maxYuan = '';
      state.onlyWithScreenshot = Boolean(opts.onlyWithScreenshot);
      state.onlyRefunded = Boolean(opts.onlyRefunded);
      state.onlyReimbursePending = Boolean(opts.onlyReimbursePending);
      state.catFilter = opts.catFilter || '';
      state.sortOrder = 'TIME_DESC';
      state.allBooks = opts.allBooks !== undefined ? Boolean(opts.allBooks) : true;
    }
    state.query = incomingQuery;
    state.presetFilter = opts.presetFilter || null;
    state.limit = PAGE_STEP;
    closeFilterSheet();

    const forceResults = opts.mode === 'results' || Boolean(incomingQuery) || hasPreset || hasActiveCriteria();
    state.mode = forceResults ? 'results' : 'hub';

    if (typeof window.go === 'function' && curPage !== 'bill-search') {
      window.go('bill-search', null, opts.animate !== false);
    }
    const screen = el('bill-search');
    if (screen) screen.scrollTop = 0;
    render();

    if (opts.openSheet) {
      openFilterSheet(typeof opts.openSheet === 'string' ? opts.openSheet : '');
    } else if (opts.focusInput) {
      requestAnimationFrame(() => el('bs-input')?.focus({ preventScroll: true }));
    }
    return true;
  }

  function back() {
    if (state.sheetOpen) {
      closeFilterSheet();
      return true;
    }
    if (state.mode === 'results' && hasActiveCriteria()) {
      resetAllFilters(false);
      return true;
    }
    const dest = state.returnPage && state.returnPage !== 'bill-search' ? state.returnPage : 'ledger';
    if (typeof window.go === 'function') window.go(dest);
    return true;
  }

  function refresh() {
    if (!el('bill-search')) return;
    if (typeof page === 'string' && page === 'bill-search') {
      render();
      if (state.sheetOpen) updateFilterPreviewCTA();
    }
  }

  function getSavedState() {
    return {
      returnPage: state.returnPage,
      mode: state.mode,
      query: state.query,
      allBooks: state.allBooks,
      direction: state.direction,
      range: state.range,
      startDate: state.startDate,
      endDate: state.endDate,
      amtPreset: state.amtPreset,
      minYuan: state.minYuan,
      maxYuan: state.maxYuan,
      onlyWithScreenshot: state.onlyWithScreenshot,
      onlyRefunded: state.onlyRefunded,
      onlyReimbursePending: state.onlyReimbursePending,
      catFilter: state.catFilter,
      sortOrder: state.sortOrder,
    };
  }

  function restore(saved) {
    if (!el('bill-search')) return;
    bindEvents();
    if (saved && typeof saved === 'object') {
      state.returnPage = saved.returnPage && saved.returnPage !== 'bill-search' ? saved.returnPage : 'ledger';
      state.mode = saved.mode === 'results' ? 'results' : 'hub';
      state.query = String(saved.query || '').slice(0, 200);
      state.allBooks = saved.allBooks !== false;
      state.direction = ['ALL', 'EXPENSE', 'INCOME'].includes(saved.direction) ? saved.direction : 'ALL';
      state.range = ['all', 'year', '3m', 'custom'].includes(saved.range) ? saved.range : 'all';
      state.startDate = String(saved.startDate || '');
      state.endDate = String(saved.endDate || '');
      state.amtPreset = String(saved.amtPreset || '');
      state.minYuan = String(saved.minYuan || '');
      state.maxYuan = String(saved.maxYuan || '');
      state.onlyWithScreenshot = Boolean(saved.onlyWithScreenshot);
      state.onlyRefunded = Boolean(saved.onlyRefunded);
      state.onlyReimbursePending = Boolean(saved.onlyReimbursePending);
      state.catFilter = String(saved.catFilter || '');
      state.sortOrder = saved.sortOrder === 'AMOUNT_DESC' ? 'AMOUNT_DESC' : 'TIME_DESC';
    }
    closeFilterSheet();
    if (typeof window.go === 'function') window.go('bill-search', null, false);
    render();
  }

  return {
    open,
    back,
    refresh,
    openFilterSheet,
    closeFilterSheet,
    state: getSavedState,
    restore,
  };
})();
