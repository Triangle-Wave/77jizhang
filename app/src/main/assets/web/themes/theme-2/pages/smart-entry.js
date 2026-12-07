'use strict';

function themeTwoSmartEntryPage(assets) {
  const backSvg = '<svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12.5 4.5 7 10l5.5 5.5"/></svg>';
  const bookSvg = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" fill="currentColor"><path d="M2.5 2.8A1.8 1.8 0 0 1 4.3 1h3.2v13H4.3a1.8 1.8 0 0 1-1.8-1.8V2.8zm6 11.2V1h3.2a1.8 1.8 0 0 1 1.8 1.8v9.4a1.8 1.8 0 0 1-1.8 1.8H8.5z"/></svg>';
  const caretSvg = '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m3 4.5 3 3 3-3"/></svg>';
  const clearSvg = '<svg viewBox="0 0 12 12" width="9.5" height="9.5" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="m3 3 6 6M9 3 3 9"/></svg>';

  return `
  <section id="smart-entry" class="screen app smart-entry-page" aria-label="一句话快记与秒记胶囊" inert>
    <header class="se-topbar">
      <button type="button" id="se-back" class="se-back" aria-label="返回">${backSvg}</button>
      <div class="se-seg-wrap">
        <div class="se-seg" role="tablist" aria-label="智能速记分区">
          <button type="button" role="tab" id="se-tab-smart" class="se-seg-btn is-on" aria-selected="true" data-se-tab="smart">一句话快记</button>
          <button type="button" role="tab" id="se-tab-capsules" class="se-seg-btn" aria-selected="false" data-se-tab="capsules">秒记胶囊 <span id="se-cap-count" class="se-seg-count">0</span></button>
        </div>
      </div>
      <button type="button" id="se-book-pill" class="se-book-pill" aria-label="切换归属账本">
        <span class="se-book-icon">${bookSvg}</span>
        <span id="se-book-name" class="se-book-name">日常账本</span>
        <span class="se-book-caret">${caretSvg}</span>
      </button>
    </header>

    <div id="se-scroll" class="se-scroll">
      <div id="se-pane-smart" class="se-pane" role="tabpanel" aria-labelledby="se-tab-smart">
        <div class="se-ticket">
          <div class="se-ticket-top">
            <img id="se-clay-art" class="se-clay-art" src="${assets}smart-capsule-clay.webp" alt="" decoding="async" draggable="false"/>
            <div class="se-top-head">
              <span id="se-engine-badge" class="se-engine-badge"></span>
              <button type="button" id="se-clear-btn" class="se-clear-btn" aria-label="清空输入" hidden>${clearSvg}</button>
            </div>
            <div id="se-composer-well" class="se-composer-well">
              <div class="se-input-stage">
                <textarea id="smart-entry-input" class="is-empty-with-art" rows="2" maxlength="240" placeholder="直接说或写：昨天火锅二百三十八块五，或早饭包子8.5 地铁4块…"></textarea>
                <div id="se-token-mirror" class="se-token-mirror" hidden></div>
              </div>
              <div class="se-composer-bar">
                <div id="se-syntax-rail" class="se-syntax-rail" role="group" aria-label="快捷语法芯片"></div>
                <button type="button" id="pf-smart-voice-btn" class="se-voice-mini" aria-label="离线语音说一笔"></button>
              </div>
            </div>
          </div>

          <div class="se-seam" aria-hidden="true"></div>
          <div class="se-seam-pill-wrap">
            <span id="se-seam-pill" class="se-seam-pill">点选下方灵感 · 实时生成账单票根</span>
          </div>

          <div id="se-ticket-bottom" class="se-ticket-bottom" aria-live="polite"></div>
        </div>

        <div id="se-bare-context"></div>
      </div>

      <div id="se-pane-capsules" class="se-pane" role="tabpanel" aria-labelledby="se-tab-capsules" hidden>
        <form id="se-maker-form" class="se-maker-card" novalidate>
          <div class="se-maker-head">
            <span id="se-maker-title" class="se-maker-title"></span>
            <div class="se-maker-toggles">
              <div class="se-mini-dir" role="group" aria-label="胶囊收支方向">
                <button type="button" data-maker-dir="EXPENSE" class="is-on" aria-pressed="true">支出</button>
                <button type="button" data-maker-dir="INCOME" aria-pressed="false">收入</button>
              </div>
              <button type="button" id="se-maker-reimb" class="se-maker-reimb" aria-pressed="false">待报销</button>
            </div>
          </div>
          <div id="se-maker-stickers" class="se-maker-stickers" role="group" aria-label="选择胶囊分类贴纸"></div>
          <div id="se-maker-subs" class="se-subcat-row" hidden></div>
          <div class="se-maker-bar">
            <input type="text" id="se-maker-name" class="se-maker-name" maxlength="20" placeholder="胶囊名称（如：早地铁）" autocomplete="off"/>
            <span class="se-maker-sep" aria-hidden="true"></span>
            <span class="se-maker-yen" aria-hidden="true">¥</span>
            <input type="text" id="se-maker-amt" class="se-maker-amt" inputmode="decimal" maxlength="10" placeholder="0.00" autocomplete="off"/>
            <button type="submit" class="se-maker-submit">＋ 添加</button>
          </div>
        </form>

        <div id="se-capsules-sheet" class="se-paper-sheet"></div>
        <div id="se-capsules-whisper" class="se-whisper-bar"></div>
      </div>
    </div>

    <footer id="se-dock" class="se-dock">
      <div id="se-dock-left"></div>
      <button type="button" id="smart-submit" class="se-dock-cta" disabled>输入或点选后实时出票</button>
    </footer>
  </section>`;
}

window.ThemeTwoSmartEntry = (() => {
  const FX_STORAGE_KEY = 'ledger.fxOverrides.v2';
  const QUICK_FX_LIST = ['USD', 'HKD', 'JPY', 'EUR', 'GBP', 'SGD', 'USDT'];
  const SUPPORTED_FX = ['USDT', 'USDC', 'BTC', 'ETH', 'BNB', 'SOL', 'TRX', 'DOGE', 'TON', 'XRP', 'USD', 'HKD', 'JPY', 'EUR', 'GBP', 'SGD', 'AUD', 'CAD'];
  const DEFAULT_FX_RATES = {
    USDT: 7.24, USDC: 7.24, BTC: 420000, ETH: 13500, BNB: 3800, SOL: 650, TRX: 1.60, DOGE: 1.25, TON: 28, XRP: 12,
    USD: 7.24, HKD: 0.93, JPY: 0.048, EUR: 7.85, GBP: 9.15, SGD: 5.4, AUD: 4.7, CAD: 5.15,
  };

  const INSPO_SAMPLES = [
    { tag: '口语 + 相对时间', phrase: '昨晚火锅二百三十八块', full: '昨天晚饭火锅二百三十八块五', cat: '餐饮', dir: 'EXPENSE' },
    { tag: '单句连拆多笔', phrase: '早饭包子8.5，地铁4块', full: '早饭包子八块五，地铁四块 #通勤', cat: '交通', dir: 'EXPENSE' },
    { tag: '外币 / USDT 折算', phrase: 'ChatGPT 20 USD #AI', full: 'ChatGPT Plus 20 USD #AI', cat: '娱乐', sub: '数码电器', iconRef: 'software', dir: 'EXPENSE' },
    { tag: '自动标待报销', phrase: '虹桥打车68块 待报销', full: '虹桥打车六十八块 待报销', cat: '交通', sub: '打车', dir: 'EXPENSE' },
  ];

  const SVG = {
    spark: '<svg viewBox="0 0 16 16" width="11.5" height="11.5" aria-hidden="true" fill="currentColor"><path d="m8 1.2 1.6 4.4 4.4 1.6-4.4 1.6L8 13.2 6.4 8.8 2 7.2l4.4-1.6L8 1.2z"/></svg>',
    mic: '<svg viewBox="0 0 16 16" width="12.5" height="12.5" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="5.5" y="1.6" width="5" height="7.8" rx="2.5"/><path d="M3.2 7.2a4.8 4.8 0 0 0 9.6 0M8 12.2v2.2M5.8 14.4h4.4"/></svg>',
    upRight: '<svg viewBox="0 0 12 12" width="10.5" height="10.5" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m3.5 8.5 5-5M4.5 3.5h4v4"/></svg>',
    bolt: '<svg viewBox="0 0 14 14" width="12" height="12" aria-hidden="true" fill="currentColor"><path d="M7.8 1.2 3.2 7.6h3.4l-.8 5.2 4.8-6.4H7.2l.6-5.2z"/></svg>',
    pin: '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="m9.8 2.2 4 4-1.8 1.8-.6 3.2-5.4-5.4 3.2-.6 1.8-1.8zM6 10l-3.5 3.5"/></svg>',
    check: '<svg viewBox="0 0 12 12" width="9.5" height="9.5" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m2.3 6.2 2.4 2.4 5-5"/></svg>',
    pen: '<svg viewBox="0 0 14 14" width="10.5" height="10.5" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m9.6 2.2 2.2 2.2-6.8 6.8-2.8.6.6-2.8 6.8-6.8z"/></svg>',
    globe: '<svg viewBox="0 0 14 14" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="7" cy="7" r="5.4"/><path d="M1.8 7h10.4M7 1.6c1.6 1.6 1.6 9.2 0 10.8M7 1.6c-1.6 1.6-1.6 9.2 0 10.8"/></svg>',
    cal: '<svg viewBox="0 0 14 14" width="11.5" height="11.5" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><rect x="1.8" y="2.6" width="10.4" height="9.6" rx="2"/><path d="M4.5 1.5v2M9.5 1.5v2M1.8 5.6h10.4"/></svg>',
    caret: '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m3 4.5 3 3 3-3"/></svg>',
    caretUp: '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m3 7.5 3-3 3 3"/></svg>',
    closeSm: '<svg viewBox="0 0 12 12" width="9" height="9" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m3 3 6 6M9 3 3 9"/></svg>',
    widget: '<svg viewBox="0 0 14 14" width="12.5" height="12.5" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="1.8" y="1.8" width="4.4" height="4.4" rx="1.2"/><rect x="7.8" y="1.8" width="4.4" height="4.4" rx="1.2"/><rect x="1.8" y="7.8" width="4.4" height="4.4" rx="1.2"/><path d="M10 7.8v4.4M7.8 10h4.4"/></svg>',
    shieldMint: '<svg viewBox="0 0 14 14" width="12.5" height="12.5" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m7 1.6 4.6 1.8v3.3c0 2.9-1.9 4.8-4.6 5.8-2.7-1-4.6-2.9-4.6-5.8V3.4L7 1.6z"/><path d="m4.9 7 1.5 1.5 2.8-2.9"/></svg>',
  };

  const ui = {
    bound: false,
    returnPage: 'home',
    returnToManual: false,
    tab: 'smart', // 'smart' | 'capsules'
    rawText: '',
    fromVoice: false,
    inputFocused: false,
    showFxRailForce: false,
    debounceTimer: 0,
    lastParse: null,
    lastParsedKey: '',
    overrides: {}, // idx -> { merchant, category, subCategory, direction, reimbursePending, occurredAt, timeLabel, tags, composedNote }
    batchSelected: new Set(),
    openCatIdx: -1,
    expandAllCats: false,
    editingMerchant: false,
    editingFxRate: false,
    editingNoteMode: '', // '' | 'tag' | 'note'
    maker: {
      direction: 'EXPENSE',
      category: '交通',
      subCategory: '',
      reimbursePending: false,
      expandAll: false,
    },
    templatesData: null,
  };

  function el(id) {
    return document.getElementById(id);
  }

  function bridge() {
    return (typeof native !== 'undefined' && native) ? native : (window.LedgerNative || null);
  }

  function callBridgeJson(method, ...args) {
    const b = bridge();
    if (!b || typeof b[method] !== 'function') return null;
    try {
      const raw = b[method](...args);
      if (!raw) return null;
      return typeof raw === 'object' ? raw : JSON.parse(raw);
    } catch (_) {
      return null;
    }
  }

  function esc(v) {
    if (typeof window.escapeText === 'function') return window.escapeText(v);
    return String(v ?? '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[ch]);
  }

  function toast(msg) {
    if (typeof window.notify === 'function') window.notify(msg);
  }

  function fmtMoney(cents) {
    const abs = Math.abs(Number(cents || 0));
    if (typeof window.money === 'function') return window.money(abs);
    return (abs / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function fmtSignedYuan(cents, direction) {
    const sign = direction === 'INCOME' ? '+' : '-';
    return `${sign}¥${fmtMoney(cents)}`;
  }

  function splitPriceHtml(cents, direction) {
    const sign = direction === 'INCOME' ? '+' : '-';
    const full = `${sign}¥${fmtMoney(cents)}`;
    const dot = full.lastIndexOf('.');
    const cls = direction === 'INCOME' ? 'se-price-split is-income' : 'se-price-split';
    if (dot <= 0) return `<div class="${cls}"><span class="se-price-int">${esc(full)}</span></div>`;
    return `<div class="${cls}"><span class="se-price-int">${esc(full.slice(0, dot))}</span><span class="se-price-dec">${esc(full.slice(dot))}</span></div>`;
  }

  function assetsBase() {
    return window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/';
  }

  function stickerImgHtml(category, direction = 'EXPENSE', subCategory = '', iconRef = '') {
    if (iconRef) {
      return `<img src="${esc(assetsBase())}category-icons/${esc(iconRef)}.png" alt="" decoding="async" draggable="false"/>`;
    }
    if (typeof ThemeTwoCategoryIcons !== 'undefined' && ThemeTwoCategoryIcons?.billArt) {
      return ThemeTwoCategoryIcons.billArt({ category, direction, subCategory }, category, direction);
    }
    return `<img src="${esc(assetsBase())}category-icons/default.png" alt="" decoding="async" draggable="false"/>`;
  }

  function categoryNamesFor(direction) {
    const type = direction === 'INCOME' ? 'income' : 'expense';
    const defaults = type === 'income'
      ? ['工资', '奖金', '理财', '兼职', '红包', '退款', '其他收入']
      : ['餐饮', '交通', '购物', '日用', '娱乐', '服饰', '居住', '医疗', '人情', '学习', '数码', '其他'];
    if (typeof window.categoryOptions === 'function') {
      try {
        const opts = window.categoryOptions(type);
        if (Array.isArray(opts) && opts.length) {
          return opts.map(o => Array.isArray(o) ? o[0] : String(o)).filter(Boolean);
        }
      } catch (_) {}
    }
    return defaults;
  }

  function subcategoriesList(cat, direction) {
    const type = direction === 'INCOME' ? 'income' : 'expense';
    if (typeof window.subcategoriesFor === 'function') {
      try {
        const list = window.subcategoriesFor(cat, type);
        if (Array.isArray(list)) return list;
      } catch (_) {}
    }
    return [];
  }

  function loadFxRates() {
    if (window.LedgerLiveFx?.effectiveRates) {
      return window.LedgerLiveFx.effectiveRates();
    }
    const out = { ...DEFAULT_FX_RATES };
    try {
      const saved = JSON.parse(localStorage.getItem(FX_STORAGE_KEY) || '{}');
      for (const k of SUPPORTED_FX) {
        const num = Number(saved[k]);
        if (Number.isFinite(num) && num > 0 && num <= 100000000) out[k] = num;
      }
    } catch (_) {}
    return out;
  }

  function saveFxRate(code, rate) {
    const upper = String(code || '').trim().toUpperCase();
    const num = Number(rate);
    if (!SUPPORTED_FX.includes(upper) || !Number.isFinite(num) || num <= 0 || num > 100000000) return false;
    if (window.LedgerLiveFx?.setOverride) {
      window.LedgerLiveFx.setOverride(upper, num);
      return true;
    }
    try {
      const cur = JSON.parse(localStorage.getItem(FX_STORAGE_KEY) || '{}');
      cur[upper] = num;
      localStorage.setItem(FX_STORAGE_KEY, JSON.stringify(cur));
      return true;
    } catch (_) {
      return false;
    }
  }

  function readTemplates() {
    const res = callBridgeJson('quickEntryTemplates');
    if (res && res.ok) {
      ui.templatesData = res;
      return res;
    }
    if (!ui.templatesData) {
      ui.templatesData = {
        ok: true,
        templates: [],
        suggestions: [
          { title: '地铁通勤', merchant: '地铁', amountCents: 400, direction: 'EXPENSE', category: '交通', subCategory: '公共交通', note: '', reimbursePending: false, useCount: 0 },
          { title: '工作简餐', merchant: '工作简餐', amountCents: 1800, direction: 'EXPENSE', category: '餐饮', subCategory: '三餐', note: '', reimbursePending: false, useCount: 0 },
          { title: '瑞幸生椰', merchant: '瑞幸咖啡', amountCents: 990, direction: 'EXPENSE', category: '餐饮', subCategory: '咖啡茶饮', note: '', reimbursePending: false, useCount: 0 },
          { title: '加班打车', merchant: '加班打车', amountCents: 3600, direction: 'EXPENSE', category: '交通', subCategory: '打车', note: '', reimbursePending: true, useCount: 0 },
        ],
      };
    }
    return ui.templatesData;
  }

  /* Pure-JS fallback parser used ONLY when running standalone browser preview without native.parseQuickEntry */
  function fallbackBrowserParse(rawText, rates) {
    const trimmed = String(rawText || '').trim();
    if (!trimmed) return { ok: false, error: '请输入内容' };
    const globalTags = [];
    trimmed.replace(/#([^\s#，,。；;]+)/g, (_, t) => {
      if (t && !globalTags.includes(t)) globalTags.push(t);
      return '';
    });
    const hasReimb = /待报销|可报销/.test(trimmed);
    const hasYesterday = /昨天|昨晚/.test(trimmed);
    const segments = trimmed.split(/[，,；;、\n]+/).map(s => s.trim()).filter(Boolean);
    const cnMap = { '二百三十八块五': 238.5, '八块五': 8.5, '四块': 4, '九块九': 9.9, '六十八块': 68, '六十八': 68 };
    const entries = [];

    for (const seg of segments) {
      let clean = seg.replace(/#([^\s#，,。；;]+)/g, '').replace(/待报销|可报销|昨天晚饭|昨天|昨晚/g, '').trim();
      let currency = null;
      let origAmt = null;
      let rate = null;
      let yuan = NaN;

      const fxMatch = clean.match(/(\d+(?:\.\d+)?)\s*(USDT|USDC|USD|HKD|JPY|EUR|GBP|SGD|AUD|CAD)/i);
      if (fxMatch) {
        origAmt = fxMatch[1];
        currency = fxMatch[2].toUpperCase();
        rate = Number(rates[currency] || DEFAULT_FX_RATES[currency] || 1);
        yuan = Number(origAmt) * rate;
        clean = clean.replace(fxMatch[0], '').trim();
      } else {
        for (const [k, v] of Object.entries(cnMap)) {
          if (seg.includes(k)) {
            yuan = v;
            clean = clean.replace(k, '').trim();
            break;
          }
        }
        if (!Number.isFinite(yuan)) {
          const numM = clean.match(/(\d+(?:\.\d+)?)\s*(?:块|元)?/);
          if (numM) {
            yuan = Number(numM[1]);
            clean = clean.replace(numM[0], '').trim();
          }
        }
      }

      if (!Number.isFinite(yuan) || yuan <= 0) continue;
      const merchant = clean || '日常消费';
      const cat = /地铁|打车|公交|虹桥/.test(merchant) ? '交通'
        : /ChatGPT|Claude|会员|游戏/i.test(merchant) ? '娱乐'
        : '餐饮';
      const sub = /打车/.test(merchant) ? '打车'
        : /地铁/.test(merchant) ? '公共交通'
        : /瑞幸|咖啡/.test(merchant) ? '咖啡茶饮'
        : /火锅/.test(merchant) ? '聚餐请客'
        : cat === '餐饮' ? '三餐' : '';
      const noteParts = [];
      if (currency) noteParts.push(`原币 ${origAmt} ${currency} (汇率 ${rate})`);
      globalTags.forEach(t => noteParts.push(`#${t}`));
      entries.push({
        merchant,
        amountCents: Math.round(yuan * 100),
        direction: /工资|收入|回血|报销到账/.test(merchant) ? 'INCOME' : 'EXPENSE',
        category: cat,
        subCategory: sub,
        originalCurrency: currency,
        originalAmountText: origAmt,
        appliedRate: rate,
        tags: [...globalTags],
        reimbursePending: hasReimb,
        composedNote: noteParts.join(' '),
        occurredAt: hasYesterday ? Date.now() - 86400000 : Date.now(),
        timeLabel: hasYesterday ? '昨天' : '今天',
      });
    }

    if (!entries.length) return { ok: false, error: '继续输入金额即可出票（如：38.5、二百三十八块五 或 20 USD）' };
    return {
      ok: true,
      ...entries[0],
      isBatch: entries.length > 1,
      entryCount: entries.length,
      entries,
    };
  }

  function parseInputNow(rawText) {
    const rates = loadFxRates();
    const nativeRes = callBridgeJson('parseQuickEntry', JSON.stringify({ text: rawText, rates }));
    if (nativeRes) return nativeRes;
    return fallbackBrowserParse(rawText, rates);
  }

  function rawEntriesFrom(parseRes) {
    if (!parseRes || !parseRes.ok) return [];
    if (Array.isArray(parseRes.entries) && parseRes.entries.length) return parseRes.entries;
    return [parseRes];
  }

  function effectiveEntries() {
    const base = rawEntriesFrom(ui.lastParse);
    return base.map((item, idx) => {
      const ov = ui.overrides[idx] || {};
      const tags = Array.isArray(ov.tags)
        ? ov.tags
        : (Array.isArray(item.tags) ? [...item.tags] : []);
      const direction = ov.direction || item.direction || 'EXPENSE';
      const category = ov.category || item.category || (direction === 'INCOME' ? '工资' : '餐饮');
      const subCategory = ov.subCategory !== undefined ? ov.subCategory : (item.subCategory || '');
      const merchant = ov.merchant !== undefined && String(ov.merchant).trim()
        ? String(ov.merchant).trim()
        : (item.merchant || category);
      const reimbursePending = ov.reimbursePending !== undefined
        ? Boolean(ov.reimbursePending)
        : Boolean(item.reimbursePending);
      const occurredAt = ov.occurredAt !== undefined ? ov.occurredAt : item.occurredAt;
      const timeLabel = ov.timeLabel !== undefined
        ? ov.timeLabel
        : (item.timeLabel && item.timeLabel !== 'null' ? item.timeLabel : '');
      let composedNote = ov.composedNote !== undefined ? ov.composedNote : (item.composedNote || '');
      if (ov.tags !== undefined && ov.composedNote === undefined) {
        const baseWithoutTags = String(item.composedNote || '').replace(/#[^\s#]+/g, '').trim();
        composedNote = [baseWithoutTags, ...tags.map(t => `#${t}`)].filter(Boolean).join(' ').trim();
      }
      return {
        ...item,
        idx,
        merchant,
        direction,
        category,
        subCategory,
        reimbursePending,
        occurredAt,
        timeLabel,
        tags,
        composedNote,
        originalCurrency: item.originalCurrency && item.originalCurrency !== 'null' ? item.originalCurrency : '',
        originalAmountText: item.originalAmountText && item.originalAmountText !== 'null' ? item.originalAmountText : '',
        appliedRate: typeof item.appliedRate === 'number' ? item.appliedRate : null,
      };
    });
  }

  function buildTokenMirrorHtml(text) {
    const tokenRe = /(#[^\s#，,。；;]+|待报销|可报销|(?:昨天|前天|今天|今晚|今早|昨晚)(?:晚饭|早饭|午饭|晚上|早上|中午|下午)?|上周[一二三四五六日天]?|\d{1,2}月\d{1,2}[日号]|(?:US\$|HK\$|\$|€|£)\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*(?:USDT|USDC|BTC|ETH|USD|HKD|JPY|EUR|GBP|SGD|AUD|CAD|美元|美金|港币|日元|欧元|英镑)|[零〇一二两三四五六七八九十百千万点\d]+\s*(?:块|元|毛|角)(?:[一二三四五六七八九\d]+(?:毛|角|分)?|半)?)/gi;
    let out = '';
    let last = 0;
    let m;
    while ((m = tokenRe.exec(text)) !== null) {
      if (m.index > last) out += esc(text.slice(last, m.index));
      const tok = m[0];
      let cls = 'is-peach';
      if (tok.startsWith('#')) cls = 'is-lav';
      else if (/报销/.test(tok)) cls = 'is-mint';
      else if (/昨天|前天|今天|今晚|今早|昨晚|上周|月.*(?=[日号])|[日号]$/.test(tok)) cls = 'is-sky';
      else if (/USD|HKD|JPY|EUR|GBP|SGD|AUD|CAD|BTC|ETH|\$|€|£|美元|美金|港币|日元|欧元|英镑/i.test(tok)) cls = 'is-butter';
      out += `<span class="se-tok ${cls}">${esc(tok)}</span>`;
      last = m.index + tok.length;
    }
    if (last < text.length) out += esc(text.slice(last));
    return out;
  }

  function syncInputSize() {
    const ta = el('smart-entry-input');
    if (!ta) return;
    if (!ta.value.trim()) {
      ta.style.height = '';
      return;
    }
    ta.style.height = 'auto';
    const nextH = Math.min(120, Math.max(52, ta.scrollHeight));
    ta.style.height = `${nextH}px`;
  }

  function syncTopChrome() {
    const bookNameEl = el('se-book-name');
    if (bookNameEl) {
      bookNameEl.textContent = window.LedgerBooks?.activeBookName?.() || '日常账本';
    }
    const tplRes = readTemplates();
    const capCount = (tplRes?.templates || []).length;
    const countBadge = el('se-cap-count');
    if (countBadge) countBadge.textContent = String(capCount);

    const isSmart = ui.tab !== 'capsules';
    const tabSmart = el('se-tab-smart');
    const tabCap = el('se-tab-capsules');
    if (tabSmart && tabCap) {
      tabSmart.classList.toggle('is-on', isSmart);
      tabSmart.setAttribute('aria-selected', String(isSmart));
      tabCap.classList.toggle('is-on', !isSmart);
      tabCap.setAttribute('aria-selected', String(!isSmart));
    }
    const paneSmart = el('se-pane-smart');
    const paneCap = el('se-pane-capsules');
    if (paneSmart) paneSmart.hidden = !isSmart;
    if (paneCap) paneCap.hidden = isSmart;

    const dock = el('se-dock');
    if (dock) dock.hidden = !isSmart;
  }

  function renderComposerChrome(entries) {
    const raw = ui.rawText.trim();
    const clay = el('se-clay-art');
    if (clay) clay.hidden = Boolean(raw);

    const ta = el('smart-entry-input');
    const mirror = el('se-token-mirror');
    const well = el('se-composer-well');
    if (well) well.classList.toggle('is-focused', ui.inputFocused);
    if (ta) {
      ta.classList.toggle('is-empty-with-art', !raw);
      const showMirror = !ui.inputFocused && Boolean(raw) && entries.length > 0;
      ta.classList.toggle('is-hidden-for-tokens', showMirror);
      if (mirror) {
        mirror.hidden = !showMirror;
        if (showMirror) mirror.innerHTML = buildTokenMirrorHtml(ui.rawText);
      }
    }

    const badge = el('se-engine-badge');
    if (badge) {
      if (!raw) {
        badge.className = 'se-engine-badge';
        badge.innerHTML = `${SVG.spark}<span>离线语义引擎 · 多币种实时算</span>`;
      } else if (ui.fromVoice) {
        badge.className = 'se-engine-badge is-voice';
        badge.innerHTML = `${SVG.mic}<span>离线语音转写 · ${ui.rawText.length} / 240</span>`;
      } else {
        badge.className = 'se-engine-badge';
        badge.innerHTML = `${SVG.spark}<span>词法实时解析中 · ${ui.rawText.length} / 240</span>`;
      }
    }

    const clearBtn = el('se-clear-btn');
    if (clearBtn) clearBtn.hidden = !raw;

    const hasTime = entries.some(e => Boolean(e.timeLabel)) || /昨天|前天|上周|\d+月\d+[日号]/.test(raw);
    const fxItem = entries.find(e => Boolean(e.originalCurrency));
    const firstTag = entries.flatMap(e => e.tags || [])[0] || '';
    const hasReimb = entries.length > 0 && entries.some(e => e.reimbursePending);

    const rail = el('se-syntax-rail');
    if (rail) {
      const shortTag = firstTag.length > 3 ? `${firstTag.slice(0, 3)}…` : firstTag;
      rail.innerHTML = `
        <button type="button" class="se-syn-chip${hasTime ? ' is-sky' : ''}" data-se-syn="yesterday">${hasTime ? '✓ ' : ''}昨天</button>
        <button type="button" class="se-syn-chip${fxItem || ui.showFxRailForce ? ' is-butter' : ''}" data-se-syn="fx">${fxItem ? `✓ ${esc(fxItem.originalCurrency)}` : '$ 外币'}</button>
        <button type="button" class="se-syn-chip${firstTag ? ' is-lav' : ''}" data-se-syn="tag">${firstTag ? `✓ #${esc(shortTag)}` : '#标签'}</button>
        <button type="button" class="se-syn-chip${hasReimb ? ' is-mint' : ''}" data-se-syn="reimburse">${hasReimb ? '✓ 报销' : '待报销'}</button>`;
      requestAnimationFrame(() => {
        rail.classList.toggle('is-scrollable', rail.scrollWidth > rail.clientWidth + 2);
      });
    }

    const voiceBtn = el('pf-smart-voice-btn');
    if (voiceBtn) {
      const label = !raw ? '按住说一笔' : (entries.length > 1 ? '补说一笔' : '续说');
      voiceBtn.innerHTML = `${SVG.mic}<span>${label}</span>`;
    }
  }

  function renderInlineCategoryDrawer(targetIdx, item) {
    const allCats = categoryNamesFor(item.direction);
    const shownCats = ui.expandAllCats ? allCats : allCats.slice(0, 5);
    if (!shownCats.includes(item.category)) {
      shownCats[shownCats.length - 1] = item.category;
    }
    const subs = subcategoriesList(item.category, item.direction);

    return `
      <div class="se-inline-drawer" role="region" aria-label="切换分类与二级分类">
        <div class="se-id-head">
          <span>切换一级分类贴纸</span>
          ${allCats.length > 5 ? `<button type="button" class="se-id-more" data-se-expand-cats="1">${ui.expandAllCats ? '收起 ▴' : `全部 ${allCats.length} 类 ›`}</button>` : ''}
        </div>
        <div class="se-sticker-grid">
          ${shownCats.map(catName => {
            const on = catName === item.category;
            return `<button type="button" class="se-st-tile${on ? ' is-on' : ''}" data-se-pick-cat="${esc(catName)}" data-se-target="${targetIdx}" aria-pressed="${on}">
              ${stickerImgHtml(catName, item.direction)}
              <span>${esc(catName)}</span>
            </button>`;
          }).join('')}
        </div>
        ${subs.length ? `
          <div class="se-subcat-row" role="group" aria-label="二级子分类">
            ${subs.map(sub => {
              const on = sub === item.subCategory;
              return `<button type="button" class="se-sub-pill${on ? ' is-on' : ''}" data-se-pick-sub="${esc(sub)}" data-se-target="${targetIdx}" aria-pressed="${on}">${on ? '✓ ' : ''}${esc(sub)}</button>`;
            }).join('')}
          </div>` : ''}
      </div>`;
  }

  function renderSingleTicketHtml(item) {
    const catLabel = item.subCategory ? `${item.category} · ${item.subCategory}` : item.category;
    const drawerOpen = ui.openCatIdx === 0;
    const catCls = `se-cat-pill${drawerOpen ? ' is-open' : ''}${item.direction === 'INCOME' ? ' is-income' : ''}`;

    const fxHtml = item.originalCurrency ? `
      <div class="se-fx-ribbon">
        <span class="se-fx-orig">${SVG.globe}<span>原币 ${esc(item.originalAmountText)} ${esc(item.originalCurrency)}</span></span>
        ${ui.editingFxRate ? `
          <span class="se-fx-edit-wrap">
            <span>1 ${esc(item.originalCurrency)} =</span>
            <input type="number" id="se-fx-rate-input" class="se-fx-rate-input" step="0.0001" min="0.0001" value="${esc(item.appliedRate)}"/>
            <button type="button" id="se-fx-rate-save" class="se-fx-save-mini">确定</button>
          </span>
        ` : `
          <button type="button" id="se-fx-rate-trigger" class="se-fx-rate-btn">
            <span>1 ${esc(item.originalCurrency)} = ${esc(item.appliedRate)} CNY</span>
            ${SVG.pen}
          </button>
        `}
      </div>` : '';

    const timeDisplay = item.timeLabel || '今天';
    const tagsHtml = (item.tags || []).map(tag => `
      <button type="button" class="se-attr-pill is-lav" data-se-remove-tag="${esc(tag)}" aria-label="移除标签 ${esc(tag)}">
        <span>#${esc(tag)}</span>${SVG.closeSm}
      </button>`).join('');

    const reimbHtml = item.direction !== 'INCOME'
      ? (item.reimbursePending
        ? `<button type="button" class="se-attr-pill is-mint" data-se-toggle-reimb="0" aria-pressed="true">${SVG.check}<span>待报销 · 不计预算</span></button>`
        : `<button type="button" class="se-attr-pill is-ghost" data-se-toggle-reimb="0" aria-pressed="false">标为待报销</button>`)
      : '';

    const noteEditorHtml = ui.editingNoteMode ? `
      <form id="se-note-form" class="se-note-inline-editor">
        <input type="text" id="se-note-input" maxlength="120" placeholder="${ui.editingNoteMode === 'tag' ? '输入标签名（如：聚餐、差旅）' : '补充账单备注…'}" value="${ui.editingNoteMode === 'note' ? esc(item.composedNote) : ''}"/>
        <button type="submit">保存</button>
      </form>` : '';

    return `
      <div class="se-parsed-hero">
        <button type="button" class="se-avatar-btn" data-se-toggle-cat="0" aria-label="切换分类贴纸">
          ${stickerImgHtml(item.category, item.direction, item.subCategory)}
          <span class="se-avatar-pen">${SVG.pen}</span>
        </button>
        <div class="se-parsed-main">
          ${ui.editingMerchant ? `
            <input type="text" id="se-merch-input" class="se-merch-edit-input" maxlength="60" value="${esc(item.merchant)}"/>
          ` : `
            <button type="button" id="se-merch-trigger" class="se-merch-btn" aria-label="修改商户名称">
              <span class="se-merch-name">${esc(item.merchant)}</span>
              <span class="se-merch-pen">${SVG.pen}</span>
            </button>
          `}
          <div>
            <button type="button" class="${catCls}" data-se-toggle-cat="0" aria-expanded="${drawerOpen}">
              <span>${esc(catLabel)}</span>
              ${drawerOpen ? SVG.caretUp : SVG.caret}
            </button>
          </div>
        </div>
        <div class="se-price-col">
          ${splitPriceHtml(item.amountCents, item.direction)}
          <button type="button" class="se-dir-toggle" data-se-flip-dir="0">${item.direction === 'INCOME' ? '收入 ⇄ 支出' : '支出 ⇄ 收入'}</button>
        </div>
      </div>
      ${fxHtml}
      ${drawerOpen ? renderInlineCategoryDrawer(0, item) : ''}
      <div class="se-attr-row">
        <button type="button" class="se-attr-pill is-sky" data-se-pick-time="0">${SVG.cal}<span>${esc(timeDisplay)}</span>${SVG.caret}</button>
        ${reimbHtml}
        ${tagsHtml}
        <button type="button" class="se-attr-pill is-ghost" data-se-add-tag="1">＋ 标签</button>
      </div>
      ${noteEditorHtml}
      ${item.composedNote && !ui.editingNoteMode ? `
        <div class="se-note-trace">
          <span>备注留痕：${esc(item.composedNote)}</span>
          <button type="button" class="se-note-edit-btn" data-se-edit-note="1">编辑</button>
        </div>` : (!ui.editingNoteMode ? `
        <div class="se-note-trace">
          <span>未填写额外备注</span>
          <button type="button" class="se-note-edit-btn" data-se-edit-note="1">＋ 备注</button>
        </div>` : '')}`;
  }

  function renderBatchTicketHtml(entries) {
    const selectedCount = entries.filter((_, idx) => ui.batchSelected.has(idx)).length;
    const allSelected = selectedCount === entries.length;
    const allReimb = entries.length > 0 && entries.every(e => e.reimbursePending);

    return `
      <div class="se-batch-head">
        <span>已勾选 <b>${selectedCount}</b> / ${entries.length} 笔账单</span>
        <button type="button" id="se-batch-select-all" class="se-batch-toggle-all">${allSelected ? '取消全选' : '全选'}</button>
      </div>
      <div class="se-batch-list">
        ${entries.map((item, idx) => {
          const checked = ui.batchSelected.has(idx);
          const drawerOpen = ui.openCatIdx === idx;
          const catLabel = item.subCategory ? `${item.category} · ${item.subCategory}` : item.category;
          const metaParts = [
            item.timeLabel || '今天',
            item.reimbursePending ? '待报销' : '',
            ...(item.tags || []).map(t => `#${t}`),
            item.originalCurrency ? `原币 ${item.originalAmountText} ${item.originalCurrency}` : '',
          ].filter(Boolean);
          return `
            <div class="se-b-item${checked ? '' : ' is-unchecked'}">
              <div class="se-b-row">
                <button type="button" class="se-b-check${checked ? ' is-on' : ''}" data-se-batch-check="${idx}" role="checkbox" aria-checked="${checked}" aria-label="勾选 ${esc(item.merchant)}">
                  ${SVG.check}
                </button>
                <button type="button" class="se-b-ico" data-se-toggle-cat="${idx}" aria-label="修改 ${esc(item.merchant)} 分类">
                  ${stickerImgHtml(item.category, item.direction, item.subCategory)}
                </button>
                <div class="se-b-mid">
                  <div class="se-b-title-row">
                    <span class="se-b-title">${esc(item.merchant)}</span>
                    <button type="button" class="se-b-cat${drawerOpen ? ' is-open' : ''}" data-se-toggle-cat="${idx}" aria-expanded="${drawerOpen}">
                      <span>${esc(catLabel)}</span>${drawerOpen ? SVG.caretUp : SVG.caret}
                    </button>
                  </div>
                  <div class="se-b-sub">${esc(metaParts.join(' · '))}</div>
                </div>
                <span class="se-b-amt${item.direction === 'INCOME' ? ' is-income' : ''}">${fmtSignedYuan(item.amountCents, item.direction)}</span>
              </div>
              ${drawerOpen ? renderInlineCategoryDrawer(idx, item) : ''}
            </div>`;
        }).join('')}
      </div>
      <div class="se-batch-strip">
        <span>整批快设</span>
        <div class="se-bq-pills">
          <button type="button" class="se-bq-pill" id="se-batch-time">${SVG.cal}<span>统一改日期</span></button>
          <button type="button" class="se-bq-pill${allReimb ? ' is-on' : ''}" id="se-batch-reimb" aria-pressed="${allReimb}">${allReimb ? '✓ 已标待报销' : '标为待报销'}</button>
        </div>
      </div>`;
  }

  function renderIdleTicketHtml() {
    return `
      <div class="se-inspo-head">
        <span>四大速记超能力 · 免看说明书</span>
        <b>点按即试</b>
      </div>
      <div class="se-crosshair-grid">
        ${INSPO_SAMPLES.map((s, idx) => `
          <button type="button" class="se-ch-cell" data-se-sample="${idx}">
            <span class="se-ch-icon">${stickerImgHtml(s.cat, s.dir, s.sub || '', s.iconRef || '')}</span>
            <span class="se-ch-copy">
              <span class="se-ch-tag"><span>${esc(s.tag)}</span>${SVG.upRight}</span>
              <span class="se-ch-phrase">${esc(s.phrase)}</span>
            </span>
          </button>`).join('')}
      </div>`;
  }

  function readSafeBudgetToday() {
    const period = typeof window.localMonth === 'function' ? window.localMonth(Date.now()) : '';
    const res = period ? callBridgeJson('safeToSpendOverview', period) : null;
    if (res && res.ok && typeof res.todayRemainingCents === 'number') {
      return res.todayRemainingCents;
    }
    return null;
  }

  function renderBareContext(entries) {
    const box = el('se-bare-context');
    if (!box) return;
    const raw = ui.rawText.trim();

    if (!raw) {
      const tplRes = readTemplates();
      const rawItems = (tplRes.templates && tplRes.templates.length) ? tplRes.templates : (tplRes.suggestions || []);
      const top4 = rawItems.slice(0, 4);
      if (!top4.length && !ui.showFxRailForce) {
        box.innerHTML = '';
        return;
      }
      if (ui.showFxRailForce) {
        box.innerHTML = renderFxQuickRailHtml('');
        return;
      }
      box.innerHTML = `
        <div class="se-bare-head">
          <span class="se-bare-title">${SVG.bolt}<span>常用秒记 · 一触即入账</span></span>
          <button type="button" class="se-bare-link" id="se-jump-capsules">管理胶囊 ›</button>
        </div>
        <div class="se-cap-grid" style="margin-top:.45rem">
          ${top4.map((tpl, idx) => `
            <button type="button" class="se-cap-tile" data-se-quick-fire="${idx}">
              <span class="se-cap-tile-ico">${stickerImgHtml(tpl.category, tpl.direction || 'EXPENSE', tpl.subCategory || '')}</span>
              <span class="se-cap-tile-name">${esc(tpl.title)}</span>
              <span class="se-cap-tile-amt${tpl.direction === 'INCOME' ? ' is-income' : ''}">${fmtSignedYuan(tpl.amountCents, tpl.direction || 'EXPENSE')}</span>
            </button>`).join('')}
        </div>`;
      return;
    }

    const fxItem = entries.find(e => Boolean(e.originalCurrency));
    if (fxItem || ui.showFxRailForce) {
      box.innerHTML = renderFxQuickRailHtml(fxItem?.originalCurrency || '');
      return;
    }

    if (entries.length > 0) {
      const selected = entries.length === 1
        ? entries
        : entries.filter((_, idx) => ui.batchSelected.has(idx));
      const netExpenseDelta = selected
        .filter(e => e.direction !== 'INCOME' && !e.reimbursePending)
        .reduce((s, e) => s + Number(e.amountCents || 0), 0);
      const todaySafe = readSafeBudgetToday();
      if (todaySafe !== null && netExpenseDelta > 0) {
        const afterSafe = todaySafe - netExpenseDelta;
        box.innerHTML = `
          <div class="se-whisper-bar">
            <span style="display:inline-flex;align-items:center;gap:.32rem;color:var(--t2-mint-ink)">${SVG.shieldMint}<span>入账后今日安心花余</span></span>
            <span>¥${fmtMoney(todaySafe)} → <b class="${afterSafe >= 0 ? 'is-mint' : ''}">${afterSafe < 0 ? '-' : ''}¥${fmtMoney(afterSafe)}</b></span>
          </div>`;
        return;
      }
      if (entries.length === 1 && entries[0].subCategory) {
        box.innerHTML = `
          <div class="se-whisper-bar">
            <span>✦ 已智能归类：<b>${esc(entries[0].merchant)}</b> → <b>${esc(entries[0].category)} · ${esc(entries[0].subCategory)}</b></span>
            <button type="button" class="se-bare-link" id="se-open-rules">规则 ›</button>
          </div>`;
        return;
      }
    }

    box.innerHTML = '';
  }

  function renderFxQuickRailHtml(activeCode) {
    const rates = loadFxRates();
    return `
      <div class="se-fx-bare">
        <div class="se-fx-bare-head">
          <span>实时汇率速切 · 点选即换算币种</span>
          <span>支持法币与加密资产</span>
        </div>
        <div class="se-fx-pills">
          ${QUICK_FX_LIST.map(code => {
            const on = code === activeCode;
            const r = Number(rates[code] || DEFAULT_FX_RATES[code] || 1);
            const rStr = r >= 10 ? r.toFixed(2) : (r < 0.1 ? r.toFixed(3) : r.toFixed(2));
            return `<button type="button" class="se-fx-chip${on ? ' is-on' : ''}" data-se-fx-code="${code}">${on ? '✓ ' : ''}${code} ${rStr}</button>`;
          }).join('')}
        </div>
      </div>`;
  }

  function renderDock(entries) {
    const left = el('se-dock-left');
    const cta = el('smart-submit');
    if (!left || !cta) return;
    const raw = ui.rawText.trim();

    if (!raw || !entries.length) {
      left.innerHTML = `<button type="button" class="se-dock-sec" id="se-dock-voice">${SVG.mic}<span>离线语音速记</span></button>`;
      cta.disabled = true;
      cta.textContent = !raw ? '输入或点选后实时出票' : '等待识别金额…';
      return;
    }

    if (entries.length === 1) {
      const item = entries[0];
      left.innerHTML = `<button type="button" class="se-dock-sec" id="smart-save-capsule">${SVG.pin}<span>存为胶囊</span></button>`;
      cta.disabled = false;
      cta.textContent = `确认入账 · ¥${fmtMoney(item.amountCents)}`;
      return;
    }

    const selected = entries.filter((_, idx) => ui.batchSelected.has(idx));
    if (!selected.length) {
      left.innerHTML = `<div class="se-dock-totals"><small>暂未勾选账单</small><strong>¥0.00</strong></div>`;
      cta.disabled = true;
      cta.textContent = '请至少勾选 1 笔';
      return;
    }

    const allIncome = selected.every(e => e.direction === 'INCOME');
    const allExpense = selected.every(e => e.direction !== 'INCOME');
    const sumCents = selected.reduce((s, e) => s + Number(e.amountCents || 0), 0);
    const totalLabel = allIncome ? `合计入账 ${selected.length} 笔收入`
      : allExpense ? `合计入账 ${selected.length} 笔支出`
      : `已勾选 ${selected.length} 笔收支混合`;
    const amtText = allIncome ? `+¥${fmtMoney(sumCents)}` : allExpense ? `-¥${fmtMoney(sumCents)}` : `${selected.length} 笔明细`;
    left.innerHTML = `<div class="se-dock-totals"><small>${esc(totalLabel)}</small><strong>${esc(amtText)}</strong></div>`;
    cta.disabled = false;
    cta.textContent = `批量入账 (${selected.length})`;
  }

  function renderSmartPane() {
    const raw = ui.rawText.trim();
    if (!raw) {
      ui.lastParse = null;
      ui.lastParsedKey = '';
      ui.batchSelected.clear();
    } else {
      const res = parseInputNow(raw);
      ui.lastParse = res;
      if (res && res.ok) {
        const rawList = rawEntriesFrom(res);
        const key = `${rawList.length}:${raw}`;
        if (ui.lastParsedKey !== key) {
          const prevLen = ui.lastParsedKey ? Number(ui.lastParsedKey.split(':')[0]) : 0;
          if (!ui.lastParsedKey || prevLen !== rawList.length || ui.batchSelected.size === 0) {
            ui.batchSelected = new Set(rawList.map((_, i) => i));
          } else {
            ui.batchSelected = new Set([...ui.batchSelected].filter(i => i >= 0 && i < rawList.length));
            if (!ui.batchSelected.size) ui.batchSelected = new Set(rawList.map((_, i) => i));
          }
          ui.lastParsedKey = key;
        }
      }
    }

    const entries = effectiveEntries();
    renderComposerChrome(entries);

    const seamPill = el('se-seam-pill');
    const bottom = el('se-ticket-bottom');
    if (!seamPill || !bottom) return;

    if (!raw) {
      seamPill.className = 'se-seam-pill';
      seamPill.innerHTML = '点选下方灵感 · 实时生成账单票根';
      bottom.innerHTML = renderIdleTicketHtml();
    } else if (!ui.lastParse?.ok || !entries.length) {
      seamPill.className = 'se-seam-pill';
      seamPill.innerHTML = '继续输入金额即可自动生成票根';
      bottom.innerHTML = `
        <div class="se-parse-guide">
          <span class="se-guide-orb">${SVG.spark}</span>
          <div class="se-guide-copy">
            <strong>${esc(ui.lastParse?.error || '尚未识别到消费金额')}</strong>
            <span>试试补充口语或数字金额，如「38.5」「二百三十八块五」或「20 USD」</span>
          </div>
        </div>`;
    } else if (entries.length === 1) {
      seamPill.className = 'se-seam-pill is-live';
      seamPill.innerHTML = ui.openCatIdx === 0
        ? '正在微调票根分类 · 点选后自动收起'
        : '<span class="se-live-dot"></span><span>已生成 1 笔账单回执 · 点任意项可微调</span>';
      bottom.innerHTML = renderSingleTicketHtml(entries[0]);
    } else {
      seamPill.className = 'se-seam-pill is-live';
      seamPill.innerHTML = `<span class="se-live-dot"></span><span>单句自动拆出 ${entries.length} 笔 · 点分类可逐笔快改</span>`;
      bottom.innerHTML = renderBatchTicketHtml(entries);
    }

    renderBareContext(entries);
    renderDock(entries);
  }

  function renderCapsulesPane() {
    const mTitle = el('se-maker-title');
    if (mTitle) mTitle.innerHTML = `${SVG.bolt}<span>新建高频秒记胶囊</span>`;

    const screen = el('smart-entry');
    if (screen) {
      screen.querySelectorAll('[data-maker-dir]').forEach(btn => {
        const on = btn.dataset.makerDir === ui.maker.direction;
        btn.classList.toggle('is-on', on);
        btn.setAttribute('aria-pressed', String(on));
      });
    }
    const reimbBtn = el('se-maker-reimb');
    if (reimbBtn) {
      reimbBtn.hidden = ui.maker.direction === 'INCOME';
      reimbBtn.classList.toggle('is-on', ui.maker.reimbursePending);
      reimbBtn.setAttribute('aria-pressed', String(ui.maker.reimbursePending));
    }

    const cats = categoryNamesFor(ui.maker.direction);
    if (!cats.includes(ui.maker.category)) {
      ui.maker.category = cats[0] || (ui.maker.direction === 'INCOME' ? '工资' : '餐饮');
      ui.maker.subCategory = '';
    }
    const shown = ui.maker.expandAll ? cats : cats.slice(0, 5);
    if (!shown.includes(ui.maker.category) && shown.length) {
      shown[shown.length - 1] = ui.maker.category;
    }

    const stickersEl = el('se-maker-stickers');
    if (stickersEl) {
      const moreTile = cats.length > 5 ? `
        <button type="button" class="se-st-tile" data-maker-more="1">
          ${stickerImgHtml('其他', ui.maker.direction)}
          <span>${ui.maker.expandAll ? '收起▴' : '更多▾'}</span>
        </button>` : '';
      stickersEl.innerHTML = shown.map(c => {
        const on = c === ui.maker.category;
        return `<button type="button" class="se-st-tile${on ? ' is-on' : ''}" data-maker-cat="${esc(c)}" aria-pressed="${on}">
          ${stickerImgHtml(c, ui.maker.direction)}
          <span>${esc(c)}</span>
        </button>`;
      }).join('') + moreTile;
    }

    const subs = subcategoriesList(ui.maker.category, ui.maker.direction);
    const subsEl = el('se-maker-subs');
    if (subsEl) {
      subsEl.hidden = !subs.length;
      if (subs.length) {
        subsEl.innerHTML = subs.map(sub => {
          const on = sub === ui.maker.subCategory;
          return `<button type="button" class="se-sub-pill${on ? ' is-on' : ''}" data-maker-sub="${esc(sub)}" aria-pressed="${on}">${on ? '✓ ' : ''}${esc(sub)}</button>`;
        }).join('');
      }
    }

    const tplRes = readTemplates();
    const savedList = tplRes.templates || [];
    const suggestList = tplRes.suggestions || [];
    const displayList = savedList.length ? savedList : suggestList;
    const isUsingSuggestions = !savedList.length && suggestList.length > 0;

    const sheetEl = el('se-capsules-sheet');
    if (sheetEl) {
      const headRight = isUsingSuggestions ? '默认推荐模板 · 点秒记即入账' : '点「秒记」0.2 秒直接入账';
      const rowsHtml = displayList.length ? displayList.map((tpl, idx) => {
        const dir = tpl.direction || 'EXPENSE';
        const catMeta = tpl.subCategory ? `${tpl.category} · ${tpl.subCategory}` : tpl.category;
        const useCount = Number(tpl.useCount || 0);
        const tailMeta = dir === 'INCOME'
          ? '收入胶囊'
          : (useCount > 0 ? `已记${useCount}次` : (tpl.reimbursePending ? '不计入预算' : '一键秒记'));
        return `
          <div class="se-cap-row">
            <span class="se-cri-ico">${stickerImgHtml(tpl.category, dir, tpl.subCategory || '')}</span>
            <div class="se-cri-body">
              <div class="se-cri-title">
                <span>${esc(tpl.title)}</span>
                ${tpl.reimbursePending ? '<span class="se-cri-badge">待报销</span>' : ''}
              </div>
              <div class="se-cri-sub">${esc(catMeta)} · ${esc(tailMeta)}</div>
            </div>
            <span class="se-cri-amt${dir === 'INCOME' ? ' is-income' : ''}">${fmtSignedYuan(tpl.amountCents, dir)}</span>
            <div class="se-cri-actions">
              <button type="button" class="se-cri-fire${dir === 'INCOME' ? ' is-income' : ''}" data-cap-fire="${idx}">${SVG.bolt}<span>秒记</span></button>
              ${tpl.id ? `<button type="button" class="se-cri-del" data-cap-del="${tpl.id}" aria-label="删除胶囊 ${esc(tpl.title)}">${SVG.closeSm}</button>` : ''}
            </div>
          </div>`;
      }).join('') : `<div class="se-empty-caps">暂无秒记胶囊，在上方选一枚贴纸即可快速创建。</div>`;

      sheetEl.innerHTML = `
        <div class="se-ps-head">
          <strong>我的秒记胶囊 (${savedList.length} / 24)</strong>
          <span>${esc(headRight)}</span>
        </div>
        <div>${rowsHtml}</div>`;
    }

    const whisperEl = el('se-capsules-whisper');
    if (whisperEl) {
      whisperEl.innerHTML = `<span style="display:inline-flex;align-items:center;gap:.36rem"><span style="color:var(--t2-accent);display:inline-flex">${SVG.widget}</span><span>前 4 枚高频胶囊自动同步至<b>「记一笔」</b>与<b>桌面小组件</b></span></span>`;
    }
  }

  function renderAll() {
    syncTopChrome();
    if (ui.tab === 'capsules') {
      renderCapsulesPane();
    } else {
      renderSmartPane();
    }
  }

  function setRawInput(nextText, opts = {}) {
    ui.rawText = String(nextText || '').slice(0, 240);
    if (opts.fromVoice !== undefined) ui.fromVoice = Boolean(opts.fromVoice);
    if (!ui.rawText.trim()) {
      ui.overrides = {};
      ui.openCatIdx = -1;
      ui.editingMerchant = false;
      ui.editingFxRate = false;
      ui.editingNoteMode = '';
      ui.fromVoice = false;
    }
    const ta = el('smart-entry-input');
    if (ta && ta.value !== ui.rawText) {
      ta.value = ui.rawText;
    }
    syncInputSize();
    renderAll();
  }

  function focusInputAtEnd() {
    const ta = el('smart-entry-input');
    if (!ta) return;
    ui.inputFocused = true;
    ta.classList.remove('is-hidden-for-tokens');
    const mirror = el('se-token-mirror');
    if (mirror) mirror.hidden = true;
    ta.focus({ preventScroll: true });
    const len = ta.value.length;
    try { ta.setSelectionRange(len, len); } catch (_) {}
    el('se-composer-well')?.classList.add('is-focused');
  }

  function handleSyntaxChip(kind) {
    window.LedgerHaptics?.light?.();
    const cur = ui.rawText;
    if (kind === 'yesterday') {
      if (/^(昨天|昨晚)\s*/.test(cur)) {
        setRawInput(cur.replace(/^(昨天|昨晚)\s*/, ''));
      } else {
        setRawInput(`昨天 ${cur}`.trim());
      }
      return;
    }
    if (kind === 'fx') {
      ui.showFxRailForce = !ui.showFxRailForce;
      if (cur.trim() && !/(USDT|USDC|USD|HKD|JPY|EUR|GBP|SGD|AUD|CAD)/i.test(cur)) {
        setRawInput(`${cur.trim()} USD`);
      } else {
        renderAll();
      }
      return;
    }
    if (kind === 'tag') {
      const entries = effectiveEntries();
      if (entries.length === 1) {
        ui.editingNoteMode = ui.editingNoteMode === 'tag' ? '' : 'tag';
        renderAll();
        setTimeout(() => el('se-note-input')?.focus(), 20);
        return;
      }
      const next = cur.endsWith('#') ? cur : `${cur.trim()} #`.trimStart();
      setRawInput(next);
      focusInputAtEnd();
      return;
    }
    if (kind === 'reimburse') {
      const entries = effectiveEntries();
      if (entries.length === 1) {
        const nextVal = !entries[0].reimbursePending;
        ui.overrides[0] = { ...(ui.overrides[0] || {}), reimbursePending: nextVal };
        renderAll();
        return;
      }
      if (/待报销/.test(cur)) {
        setRawInput(cur.replace(/\s*待报销/g, '').trim());
      } else {
        setRawInput(`${cur.trim()} 待报销`.trim());
      }
    }
  }

  function applyCurrencyCode(code) {
    window.LedgerHaptics?.light?.();
    const cur = ui.rawText.trim();
    if (!cur) {
      setRawInput(`20 ${code} `);
      focusInputAtEnd();
      return;
    }
    const fxRe = /\b(USDT|USDC|BTC|ETH|BNB|SOL|TRX|DOGE|TON|XRP|USD|HKD|JPY|EUR|GBP|SGD|AUD|CAD)\b/i;
    if (fxRe.test(cur)) {
      setRawInput(cur.replace(fxRe, code));
    } else {
      setRawInput(`${cur} ${code}`);
    }
  }

  function openDateTimeSheetFor(targetIdx) {
    if (!window.ThemeTwoFieldPicker?.renderSheetDateTime || typeof window.showSheet !== 'function') return;
    const entries = effectiveEntries();
    const refItem = targetIdx >= 0 ? entries[targetIdx] : entries[0];
    const baseMs = (refItem && typeof refItem.occurredAt === 'number' && refItem.occurredAt > 0)
      ? refItem.occurredAt
      : Date.now();
    const currentStr = typeof window.localTime === 'function' ? window.localTime(baseMs) : '';
    window.showSheet('选择记账时间', window.ThemeTwoFieldPicker.renderSheetDateTime(currentStr), 'manual-time');
    const applyBtn = el('time-apply');
    if (applyBtn) {
      applyBtn.onclick = () => {
        const val = el('time-picker')?.value;
        if (val) {
          const parsedMs = new Date(val).getTime();
          if (Number.isFinite(parsedMs) && parsedMs > 0) {
            const label = val.slice(5, 16).replace('-', '月').replace('T', '日 ');
            if (targetIdx === -1) {
              entries.forEach((_, idx) => {
                ui.overrides[idx] = { ...(ui.overrides[idx] || {}), occurredAt: parsedMs, timeLabel: label };
              });
            } else {
              ui.overrides[targetIdx] = { ...(ui.overrides[targetIdx] || {}), occurredAt: parsedMs, timeLabel: label };
            }
          }
        }
        window.closeSheet?.();
        renderAll();
      };
    }
  }

  function commitSingleOrBatch() {
    const entries = effectiveEntries();
    if (!entries.length) return;

    if (entries.length === 1) {
      const item = entries[0];
      const payload = {
        merchant: item.merchant,
        amountCents: item.amountCents,
        direction: item.direction,
        category: item.category,
        subCategory: item.subCategory || '',
        note: item.composedNote || '',
        reimbursePending: Boolean(item.reimbursePending),
      };
      if (typeof item.occurredAt === 'number' && Number.isFinite(item.occurredAt) && item.occurredAt > 0) {
        payload.occurredAt = Math.round(item.occurredAt);
      }
      const res = callBridgeJson('submitQuickEntry', JSON.stringify(payload));
      if (!res) {
        toast('请在 Android 应用中完成快记入账');
        return;
      }
      if (!res.ok) {
        window.LedgerHaptics?.reject?.();
        toast(res.error || '快记入账失败');
        return;
      }
      window.LedgerHaptics?.confirm?.();
      finishAfterCommit(`已记一笔：${item.merchant} ¥${fmtMoney(item.amountCents)}`);
      return;
    }

    const selected = entries.filter((_, idx) => ui.batchSelected.has(idx));
    if (!selected.length) {
      toast('请至少勾选 1 笔账单');
      return;
    }
    const batchPayload = selected.map(item => {
      const entry = {
        merchant: item.merchant,
        amountCents: item.amountCents,
        direction: item.direction,
        category: item.category,
        subCategory: item.subCategory || '',
        note: item.composedNote || '',
        reimbursePending: Boolean(item.reimbursePending),
      };
      if (typeof item.occurredAt === 'number' && Number.isFinite(item.occurredAt) && item.occurredAt > 0) {
        entry.occurredAt = Math.round(item.occurredAt);
      }
      return entry;
    });
    const res = callBridgeJson('submitQuickEntryBatch', JSON.stringify({ entries: batchPayload }));
    if (!res) {
      toast('请在 Android 应用中完成批量入账');
      return;
    }
    if (!res.ok) {
      window.LedgerHaptics?.reject?.();
      toast(res.error || '批量入账失败');
      return;
    }
    window.LedgerHaptics?.confirm?.();
    finishAfterCommit(`已批量记入 ${res.count || selected.length} 笔账单`);
  }

  function fireQuickCapsule(tpl) {
    if (!tpl) return;
    const res = callBridgeJson('submitQuickEntry', JSON.stringify({
      merchant: tpl.merchant || tpl.title,
      amountCents: tpl.amountCents,
      direction: tpl.direction || 'EXPENSE',
      category: tpl.category || '餐饮',
      subCategory: tpl.subCategory || '',
      note: tpl.note || '',
      reimbursePending: Boolean(tpl.reimbursePending),
      templateId: tpl.id || 0,
    }));
    if (!res) {
      toast('请在 Android 应用中完成秒记入账');
      return;
    }
    if (!res.ok) {
      window.LedgerHaptics?.reject?.();
      toast(res.error || '秒记入账失败');
      return;
    }
    window.LedgerHaptics?.confirm?.();
    finishAfterCommit(`已秒记：${tpl.title} ¥${fmtMoney(tpl.amountCents)}`);
  }

  function saveParsedAsCapsule() {
    const entries = effectiveEntries();
    if (entries.length !== 1) return;
    const item = entries[0];
    const res = callBridgeJson('saveQuickEntryTemplate', JSON.stringify({
      id: 0,
      title: String(item.merchant || item.category).slice(0, 14),
      merchant: item.merchant,
      amountCents: item.amountCents,
      direction: item.direction,
      category: item.category,
      subCategory: item.subCategory || '',
      note: item.composedNote || '',
      reimbursePending: Boolean(item.reimbursePending),
    }));
    if (!res) {
      toast('请在 Android 应用中保存秒记胶囊');
      return;
    }
    if (!res.ok) {
      window.LedgerHaptics?.reject?.();
      toast(res.error || '胶囊保存失败');
      return;
    }
    window.LedgerHaptics?.confirm?.();
    ui.templatesData = null;
    window.syncManualQuickBar?.();
    syncTopChrome();
    toast(`已存为秒记胶囊：${String(item.merchant).slice(0, 14)}`);
  }

  function finishAfterCommit(message) {
    ui.rawText = '';
    ui.overrides = {};
    ui.openCatIdx = -1;
    ui.templatesData = null;
    const ta = el('smart-entry-input');
    if (ta) ta.value = '';
    window.syncManualQuickBar?.();
    window.refresh?.(true);
    const dest = ui.returnPage && ui.returnPage !== 'smart-entry' ? ui.returnPage : 'home';
    ui.returnToManual = false;
    if (typeof window.go === 'function') window.go(dest, null, false);
    toast(message);
  }

  function bindOnce() {
    const root = el('smart-entry');
    if (!root || ui.bound) return;
    ui.bound = true;

    el('se-back').onclick = () => back();
    el('se-book-pill').onclick = () => {
      window.LedgerHaptics?.light?.();
      window.LedgerBooks?.openSwitcher?.();
    };

    root.querySelectorAll('[data-se-tab]').forEach(btn => {
      btn.onclick = () => {
        const nextTab = btn.dataset.seTab === 'capsules' ? 'capsules' : 'smart';
        if (ui.tab === nextTab) return;
        window.LedgerHaptics?.light?.();
        ui.tab = nextTab;
        renderAll();
        el('se-scroll').scrollTop = 0;
        window.remember?.();
      };
    });

    const ta = el('smart-entry-input');
    if (ta) {
      ta.addEventListener('focus', () => {
        ui.inputFocused = true;
        ta.classList.remove('is-hidden-for-tokens');
        const mirror = el('se-token-mirror');
        if (mirror) mirror.hidden = true;
        el('se-composer-well')?.classList.add('is-focused');
      });
      ta.addEventListener('blur', () => {
        ui.inputFocused = false;
        el('se-composer-well')?.classList.remove('is-focused');
        renderComposerChrome(effectiveEntries());
      });
      ta.addEventListener('input', () => {
        ui.rawText = ta.value.slice(0, 240);
        ui.fromVoice = false;
        syncInputSize();
        clearTimeout(ui.debounceTimer);
        ui.debounceTimer = setTimeout(() => {
          renderAll();
          window.remember?.();
        }, 90);
      });
    }

    el('se-token-mirror').onclick = () => focusInputAtEnd();

    el('se-clear-btn').onclick = () => {
      window.LedgerHaptics?.light?.();
      setRawInput('');
      focusInputAtEnd();
    };

    el('pf-smart-voice-btn').onclick = () => {
      window.LedgerHaptics?.light?.();
      if (window.PersonalFinanceSuite?.triggerOfflineVoice) {
        window.PersonalFinanceSuite.triggerOfflineVoice('smart');
      } else {
        toast('请在 Android 手机端调用离线语音速记');
      }
    };

    el('smart-submit').onclick = () => commitSingleOrBatch();

    /* Delegated clicks inside Smart Pane + Dock */
    root.addEventListener('click', e => {
      const synBtn = e.target.closest('[data-se-syn]');
      if (synBtn) {
        handleSyntaxChip(synBtn.dataset.seSyn);
        return;
      }

      const sampleBtn = e.target.closest('[data-se-sample]');
      if (sampleBtn) {
        const sample = INSPO_SAMPLES[Number(sampleBtn.dataset.seSample)];
        if (sample) {
          window.LedgerHaptics?.light?.();
          ui.inputFocused = false;
          el('smart-entry-input')?.blur();
          setRawInput(sample.full);
        }
        return;
      }

      const fxChip = e.target.closest('[data-se-fx-code]');
      if (fxChip) {
        applyCurrencyCode(fxChip.dataset.seFxCode);
        return;
      }

      const quickFire = e.target.closest('[data-se-quick-fire]');
      if (quickFire) {
        const tplRes = readTemplates();
        const list = (tplRes.templates && tplRes.templates.length) ? tplRes.templates : (tplRes.suggestions || []);
        fireQuickCapsule(list[Number(quickFire.dataset.seQuickFire)]);
        return;
      }

      if (e.target.closest('#se-jump-capsules')) {
        window.LedgerHaptics?.light?.();
        ui.tab = 'capsules';
        renderAll();
        return;
      }

      if (e.target.closest('#se-open-rules')) {
        window.LedgerMerchantRules?.openSheet?.();
        return;
      }

      if (e.target.closest('#se-dock-voice')) {
        window.PersonalFinanceSuite?.triggerOfflineVoice?.('smart');
        return;
      }

      if (e.target.closest('#smart-save-capsule')) {
        saveParsedAsCapsule();
        return;
      }

      const toggleCat = e.target.closest('[data-se-toggle-cat]');
      if (toggleCat) {
        const idx = Number(toggleCat.dataset.seToggleCat);
        ui.openCatIdx = ui.openCatIdx === idx ? -1 : idx;
        ui.expandAllCats = false;
        renderAll();
        return;
      }

      if (e.target.closest('[data-se-expand-cats]')) {
        ui.expandAllCats = !ui.expandAllCats;
        renderAll();
        return;
      }

      const pickCat = e.target.closest('[data-se-pick-cat]');
      if (pickCat) {
        const idx = Number(pickCat.dataset.seTarget || 0);
        const cat = pickCat.dataset.sePickCat;
        const curItem = effectiveEntries()[idx];
        const subs = subcategoriesList(cat, curItem?.direction || 'EXPENSE');
        ui.overrides[idx] = {
          ...(ui.overrides[idx] || {}),
          category: cat,
          subCategory: subs[0] || '',
        };
        if (!subs.length) ui.openCatIdx = -1;
        window.LedgerHaptics?.light?.();
        renderAll();
        return;
      }

      const pickSub = e.target.closest('[data-se-pick-sub]');
      if (pickSub) {
        const idx = Number(pickSub.dataset.seTarget || 0);
        const sub = pickSub.dataset.sePickSub;
        const curSub = effectiveEntries()[idx]?.subCategory || '';
        ui.overrides[idx] = {
          ...(ui.overrides[idx] || {}),
          subCategory: curSub === sub ? '' : sub,
        };
        ui.openCatIdx = -1;
        window.LedgerHaptics?.light?.();
        renderAll();
        return;
      }

      const flipDir = e.target.closest('[data-se-flip-dir]');
      if (flipDir) {
        const idx = Number(flipDir.dataset.seFlipDir || 0);
        const cur = effectiveEntries()[idx];
        const nextDir = cur?.direction === 'INCOME' ? 'EXPENSE' : 'INCOME';
        const nextCats = categoryNamesFor(nextDir);
        ui.overrides[idx] = {
          ...(ui.overrides[idx] || {}),
          direction: nextDir,
          category: nextCats[0] || (nextDir === 'INCOME' ? '工资' : '餐饮'),
          subCategory: '',
          reimbursePending: nextDir === 'INCOME' ? false : cur?.reimbursePending,
        };
        window.LedgerHaptics?.light?.();
        renderAll();
        return;
      }

      if (e.target.closest('#se-merch-trigger')) {
        ui.editingMerchant = true;
        renderAll();
        setTimeout(() => {
          const inp = el('se-merch-input');
          inp?.focus();
          inp?.select();
        }, 20);
        return;
      }

      if (e.target.closest('#se-fx-rate-trigger')) {
        ui.editingFxRate = true;
        renderAll();
        setTimeout(() => {
          const inp = el('se-fx-rate-input');
          inp?.focus();
          inp?.select();
        }, 20);
        return;
      }

      if (e.target.closest('#se-fx-rate-save')) {
        const entries = effectiveEntries();
        const fxCode = entries[0]?.originalCurrency;
        const rateVal = Number(el('se-fx-rate-input')?.value);
        if (fxCode && saveFxRate(fxCode, rateVal)) {
          ui.editingFxRate = false;
          renderAll();
        } else {
          toast('请输入有效汇率数字');
        }
        return;
      }

      const toggleReimb = e.target.closest('[data-se-toggle-reimb]');
      if (toggleReimb) {
        const idx = Number(toggleReimb.dataset.seToggleReimb || 0);
        const cur = effectiveEntries()[idx];
        ui.overrides[idx] = { ...(ui.overrides[idx] || {}), reimbursePending: !cur?.reimbursePending };
        window.LedgerHaptics?.light?.();
        renderAll();
        return;
      }

      const removeTag = e.target.closest('[data-se-remove-tag]');
      if (removeTag) {
        const tag = removeTag.dataset.seRemoveTag;
        const cur = effectiveEntries()[0];
        if (cur) {
          ui.overrides[0] = {
            ...(ui.overrides[0] || {}),
            tags: (cur.tags || []).filter(t => t !== tag),
          };
          renderAll();
        }
        return;
      }

      if (e.target.closest('[data-se-add-tag]')) {
        ui.editingNoteMode = ui.editingNoteMode === 'tag' ? '' : 'tag';
        renderAll();
        setTimeout(() => el('se-note-input')?.focus(), 20);
        return;
      }

      if (e.target.closest('[data-se-edit-note]')) {
        ui.editingNoteMode = ui.editingNoteMode === 'note' ? '' : 'note';
        renderAll();
        setTimeout(() => el('se-note-input')?.focus(), 20);
        return;
      }

      const pickTime = e.target.closest('[data-se-pick-time]');
      if (pickTime) {
        openDateTimeSheetFor(Number(pickTime.dataset.sePickTime || 0));
        return;
      }

      const batchCheck = e.target.closest('[data-se-batch-check]');
      if (batchCheck) {
        const idx = Number(batchCheck.dataset.seBatchCheck);
        if (ui.batchSelected.has(idx)) ui.batchSelected.delete(idx);
        else ui.batchSelected.add(idx);
        window.LedgerHaptics?.light?.();
        renderAll();
        return;
      }

      if (e.target.closest('#se-batch-select-all')) {
        const entries = effectiveEntries();
        if (ui.batchSelected.size === entries.length) ui.batchSelected.clear();
        else ui.batchSelected = new Set(entries.map((_, i) => i));
        renderAll();
        return;
      }

      if (e.target.closest('#se-batch-time')) {
        openDateTimeSheetFor(-1);
        return;
      }

      if (e.target.closest('#se-batch-reimb')) {
        const entries = effectiveEntries();
        const nextReimb = !entries.every(it => it.reimbursePending);
        entries.forEach((_, i) => {
          ui.overrides[i] = { ...(ui.overrides[i] || {}), reimbursePending: nextReimb };
        });
        window.LedgerHaptics?.light?.();
        renderAll();
        return;
      }

      /* Capsules Pane Delegated Actions */
      const makerDir = e.target.closest('[data-maker-dir]');
      if (makerDir) {
        ui.maker.direction = makerDir.dataset.makerDir === 'INCOME' ? 'INCOME' : 'EXPENSE';
        if (ui.maker.direction === 'INCOME') ui.maker.reimbursePending = false;
        ui.maker.category = categoryNamesFor(ui.maker.direction)[0] || '餐饮';
        ui.maker.subCategory = '';
        renderCapsulesPane();
        return;
      }

      if (e.target.closest('#se-maker-reimb')) {
        ui.maker.reimbursePending = !ui.maker.reimbursePending;
        renderCapsulesPane();
        return;
      }

      const makerCat = e.target.closest('[data-maker-cat]');
      if (makerCat) {
        ui.maker.category = makerCat.dataset.makerCat;
        const subs = subcategoriesList(ui.maker.category, ui.maker.direction);
        ui.maker.subCategory = subs[0] || '';
        window.LedgerHaptics?.light?.();
        renderCapsulesPane();
        return;
      }

      if (e.target.closest('[data-maker-more]')) {
        ui.maker.expandAll = !ui.maker.expandAll;
        renderCapsulesPane();
        return;
      }

      const makerSub = e.target.closest('[data-maker-sub]');
      if (makerSub) {
        const sub = makerSub.dataset.makerSub;
        ui.maker.subCategory = ui.maker.subCategory === sub ? '' : sub;
        renderCapsulesPane();
        return;
      }

      const capFire = e.target.closest('[data-cap-fire]');
      if (capFire) {
        const tplRes = readTemplates();
        const list = (tplRes.templates && tplRes.templates.length) ? tplRes.templates : (tplRes.suggestions || []);
        fireQuickCapsule(list[Number(capFire.dataset.capFire)]);
        return;
      }

      const capDel = e.target.closest('[data-cap-del]');
      if (capDel) {
        const delId = Number(capDel.dataset.capDel);
        const resDel = callBridgeJson('deleteQuickEntryTemplate', delId);
        if (resDel?.ok) {
          ui.templatesData = null;
          window.syncManualQuickBar?.();
          renderAll();
          toast('已移除秒记胶囊');
        }
      }
    });

    /* Inline Merchant / Note Form Submissions */
    root.addEventListener('focusout', e => {
      if (e.target?.id === 'se-merch-input') {
        const v = e.target.value.trim();
        if (v) ui.overrides[0] = { ...(ui.overrides[0] || {}), merchant: v };
        ui.editingMerchant = false;
        renderAll();
      }
    });

    root.addEventListener('keydown', e => {
      if (e.target?.id === 'se-merch-input' && e.key === 'Enter') {
        e.preventDefault();
        e.target.blur();
      }
      if (e.target?.id === 'se-fx-rate-input' && e.key === 'Enter') {
        e.preventDefault();
        el('se-fx-rate-save')?.click();
      }
    });

    root.addEventListener('submit', e => {
      if (e.target?.id === 'se-note-form') {
        e.preventDefault();
        const val = (el('se-note-input')?.value || '').trim();
        const cur = effectiveEntries()[0];
        if (cur) {
          if (ui.editingNoteMode === 'tag') {
            const cleanTag = val.replace(/^#+/, '').trim();
            if (cleanTag) {
              const nextTags = [...new Set([...(cur.tags || []), cleanTag])];
              ui.overrides[0] = { ...(ui.overrides[0] || {}), tags: nextTags };
            }
          } else {
            ui.overrides[0] = { ...(ui.overrides[0] || {}), composedNote: val };
          }
        }
        ui.editingNoteMode = '';
        renderAll();
        return;
      }

      if (e.target?.id === 'se-maker-form') {
        e.preventDefault();
        const title = (el('se-maker-name')?.value || '').trim();
        const amtRaw = (el('se-maker-amt')?.value || '').trim();
        const amtYuan = Number(amtRaw);
        if (!title || !/^\d+(\.\d{1,2})?$/.test(amtRaw) || !Number.isFinite(amtYuan) || amtYuan <= 0) {
          window.LedgerHaptics?.reject?.();
          toast('请填写胶囊名称与有效金额');
          return;
        }
        const res = callBridgeJson('saveQuickEntryTemplate', JSON.stringify({
          id: 0,
          title,
          merchant: title,
          amountCents: Math.round(amtYuan * 100),
          direction: ui.maker.direction,
          category: ui.maker.category,
          subCategory: ui.maker.subCategory || '',
          note: '',
          reimbursePending: ui.maker.direction === 'INCOME' ? false : Boolean(ui.maker.reimbursePending),
        }));
        if (!res) {
          toast('请在 Android 应用中添加秒记胶囊');
          return;
        }
        if (!res.ok) {
          window.LedgerHaptics?.reject?.();
          toast(res.error || '胶囊保存失败');
          return;
        }
        window.LedgerHaptics?.confirm?.();
        if (el('se-maker-name')) el('se-maker-name').value = '';
        if (el('se-maker-amt')) el('se-maker-amt').value = '';
        ui.templatesData = null;
        window.syncManualQuickBar?.();
        renderAll();
        toast(`已添加秒记胶囊：${title}`);
      }
    });

    window.LedgerLifecycle?.on?.('refresh', () => {
      if (typeof page === 'string' && page === 'smart-entry') {
        ui.templatesData = null;
        renderAll();
      }
    });

    window.LedgerLifecycle?.on?.('bars', () => {
      if (typeof page === 'string' && page === 'smart-entry') {
        renderAll();
      }
    });
  }

  function open(options = {}) {
    if (!el('smart-entry')) return false;
    bindOnce();

    const wasInSmart = typeof page === 'string' && page === 'smart-entry';
    if (!wasInSmart) {
      const curPage = (typeof page === 'string' && page) ? page : 'home';
      ui.returnPage = curPage !== 'smart-entry' ? curPage : 'home';
      ui.returnToManual = Boolean(document.body.classList.contains('manual-sheet-open'));
    }

    ui.tab = options.tab === 'capsules' || options.tab === 'templates' ? 'capsules' : 'smart';
    ui.openCatIdx = -1;
    ui.editingMerchant = false;
    ui.editingFxRate = false;
    ui.editingNoteMode = '';
    ui.templatesData = null;

    if (typeof options.prefillText === 'string' && options.prefillText.trim()) {
      ui.rawText = options.prefillText.trim().slice(0, 240);
      ui.fromVoice = Boolean(options.fromVoice);
      ui.overrides = {};
      ui.lastParsedKey = '';
      ui.batchSelected = new Set();
      ui.inputFocused = false;
    } else if (options.clear) {
      ui.rawText = '';
      ui.fromVoice = false;
      ui.overrides = {};
      ui.lastParsedKey = '';
      ui.batchSelected = new Set();
    }

    if (typeof window.go === 'function' && !wasInSmart) {
      window.go('smart-entry', null, false);
    }

    const ta = el('smart-entry-input');
    if (ta) ta.value = ui.rawText;
    syncInputSize();
    renderAll();

    const scrollEl = el('se-scroll');
    if (scrollEl) scrollEl.scrollTop = 0;

    if (ui.tab === 'smart' && !ui.rawText && !options.noAutoFocus && !options.fromVoice) {
      setTimeout(() => {
        if (typeof page === 'string' && page === 'smart-entry' && !ui.rawText) {
          focusInputAtEnd();
        }
      }, 45);
    }

    window.remember?.();
    return true;
  }

  function closeSection() {
    el('smart-entry-input')?.blur();
    const dest = ui.returnPage && ui.returnPage !== 'smart-entry' ? ui.returnPage : 'home';
    const reopenManual = ui.returnToManual;
    ui.returnToManual = false;
    if (typeof window.go === 'function') {
      window.go(dest, null, false);
    }
    if (reopenManual && typeof window.beginManual === 'function') {
      window.beginManual(false);
    }
    return true;
  }

  function back() {
    if (el('sheet')?.open) {
      window.closeSheet?.();
      return true;
    }
    if (ui.openCatIdx !== -1 || ui.editingMerchant || ui.editingFxRate || ui.editingNoteMode) {
      ui.openCatIdx = -1;
      ui.editingMerchant = false;
      ui.editingFxRate = false;
      ui.editingNoteMode = '';
      renderAll();
      return true;
    }
    return closeSection();
  }

  function state() {
    return {
      returnPage: ui.returnPage,
      returnToManual: ui.returnToManual,
      tab: ui.tab,
      rawText: ui.rawText,
      fromVoice: ui.fromVoice,
    };
  }

  function restore(saved) {
    if (!el('smart-entry')) return;
    bindOnce();
    ui.returnPage = saved?.returnPage && saved.returnPage !== 'smart-entry' ? saved.returnPage : 'home';
    ui.returnToManual = Boolean(saved?.returnToManual);
    ui.tab = saved?.tab === 'capsules' ? 'capsules' : 'smart';
    ui.rawText = String(saved?.rawText || '').slice(0, 240);
    ui.fromVoice = Boolean(saved?.fromVoice);
    if (typeof window.go === 'function') window.go('smart-entry', null, false);
    const ta = el('smart-entry-input');
    if (ta) ta.value = ui.rawText;
    syncInputSize();
    renderAll();
  }

  function refresh() {
    ui.templatesData = null;
    if (typeof page === 'string' && page === 'smart-entry') {
      renderAll();
    }
  }

  return {
    open,
    back,
    close: closeSection,
    state,
    restore,
    refresh,
  };
})();
