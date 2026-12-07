'use strict';

function themeTwoAnnualBillPage(assets) {
  const backIcon = `<svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg>`;
  const sparkleIcon = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 1.8l1.35 3.65L13 6.8l-3.65 1.35L8 11.8 6.65 8.15 3 6.8l3.65-1.35L8 1.8z"/><path d="M12.6 10.6l.65 1.75 1.75.65-1.75.65-.65 1.75-.65-1.75-1.75-.65 1.75-.65.65-1.75z" stroke-width="1.3"/></svg>`;
  return `
  <section id="annual-bill" class="screen app annual-bill-page" aria-labelledby="annual-bill-title">
    <header class="ab-header">
      <button type="button" id="annual-bill-back" class="ab-back-btn" aria-label="返回">${backIcon}</button>
      <h1 id="annual-bill-title" tabindex="-1">年度账单</h1>
      <div class="ab-header-side">
        <button type="button" id="annual-bill-poster-btn" class="ab-head-pill" hidden>${sparkleIcon}<span>晒单长图</span></button>
      </div>
    </header>
    <div id="annual-bill-body" class="ab-body"></div>
  </section>`;
}

window.ThemeTwoAnnualBill = (() => {
  const POSTER_W = 1080;
  const POSTER_H = 1440;
  const POSTER_FONT = '"PingFang SC", "Noto Sans CJK SC", "MiSans", "Microsoft YaHei", system-ui, -apple-system, sans-serif';
  const TONE_PALETTE = ['#fa7a5c', '#f2b43c', '#5b95df', '#45b889', '#b48ce2'];
  const PLAT_COLORS = {
    wechat: '#36be7c',
    alipay: '#3c8ce7',
    unionpay_other: '#f2b43c',
    manual_import: '#fa7a5c',
  };
  const POSTER_STYLES = [
    { key: 'persona', label: '人设画报' },
    { key: 'receipt', label: '生活小票' },
    { key: 'magazine', label: '节律封面' },
  ];
  const POSTER_ART_MAP = {
    night: { file: 'annual-clay-night.webp', bg: '#EDE5F2' },
    bloom: { file: 'annual-clay-bloom.webp', bg: '#FCECD7' },
    feast: { file: 'annual-clay-feast.webp', bg: '#FCF1D5' },
  };
  const posterArtCache = new Map();
  let posterRepaintHook = null;

  const ui = {
    year: new Date().getFullYear(),
    allBooks: true,
    privacy: false,
    inviteWatermark: false,
    posterStyle: 'persona',
    selectedMonth: 0,
    returnPage: 'stats',
    returnTriggerSelector: '',
    data: null,
    error: '',
  };

  function el(id) { return document.getElementById(id); }
  function assetsRoot() { return window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/'; }

  function ensurePosterArtLoaded(onLoaded) {
    if (typeof onLoaded === 'function') posterRepaintHook = onLoaded;
    if (typeof Image === 'undefined' || window.location?.protocol === 'file:') return;
    const root = assetsRoot();
    Object.entries(POSTER_ART_MAP).forEach(([key, meta]) => {
      if (posterArtCache.has(key)) return;
      const entry = { img: null, ready: false, failed: false };
      posterArtCache.set(key, entry);
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        entry.img = img;
        entry.ready = true;
        if (typeof posterRepaintHook === 'function') posterRepaintHook();
      };
      img.onerror = () => {
        entry.failed = true;
      };
      img.src = `${root}${meta.file}`;
    });
  }

  function esc(v) {
    if (typeof window.escapeText === 'function') return window.escapeText(v);
    return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function fmtMoney(cents) {
    const abs = Math.abs(Number(cents || 0));
    if (typeof window.money === 'function') return window.money(abs);
    return (abs / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function fmtYuan(cents) {
    const n = Number(cents || 0);
    return `${n < 0 ? '−' : ''}¥${fmtMoney(n)}`;
  }

  function fmtSignedYuan(cents) {
    const n = Number(cents || 0);
    return `${n < 0 ? '−' : n > 0 ? '+' : ''}¥${fmtMoney(n)}`;
  }

  function maskedText(cents, signed = false) {
    if (ui.privacy) return '¥ ***.**';
    return signed ? fmtSignedYuan(cents) : fmtYuan(cents);
  }

  function splitYuanHtml(cents, { signed = false, masked = ui.privacy } = {}) {
    if (masked) {
      return '<span class="ab-fig-sym">¥</span><span class="ab-fig-int">***</span><span class="ab-fig-dec">.**</span>';
    }
    const n = Number(cents || 0);
    const full = fmtMoney(n);
    const dot = full.indexOf('.');
    const intPart = dot >= 0 ? full.slice(0, dot) : full;
    const decPart = dot >= 0 ? full.slice(dot) : '';
    const prefix = n < 0 ? '−' : (signed && n > 0 ? '+' : '');
    return `<span class="ab-fig-sym">${prefix}¥</span><span class="ab-fig-int">${esc(intPart)}</span>${decPart ? `<span class="ab-fig-dec">${esc(decPart)}</span>` : ''}`;
  }

  function toast(msg) {
    if (typeof window.notify === 'function') window.notify(msg);
  }

  function nativeBridge() {
    return (typeof native !== 'undefined' && native) || window.LedgerNative || null;
  }

  function isCloudLoggedIn() {
    try {
      const raw = nativeBridge()?.cloudState?.();
      const parsed = raw ? JSON.parse(raw) : null;
      return Boolean(parsed && parsed.loggedIn);
    } catch (_) {
      return false;
    }
  }

  function currentRealYear() {
    if (typeof window.localMonth === 'function') {
      return Number(window.localMonth(Date.now()).slice(0, 4)) || new Date().getFullYear();
    }
    return new Date().getFullYear();
  }

  function rememberTriggerSelector(trigger) {
    if (!trigger || !(trigger instanceof Element)) return '';
    if (trigger.id) return `#${CSS.escape(trigger.id)}`;
    if (trigger.dataset?.service) return `[data-service="${CSS.escape(trigger.dataset.service)}"]`;
    return '';
  }

  function bindChrome() {
    const backBtn = el('annual-bill-back');
    const posterBtn = el('annual-bill-poster-btn');
    if (backBtn && !backBtn._abBound) {
      backBtn._abBound = true;
      backBtn.onclick = () => back();
    }
    if (posterBtn && !posterBtn._abBound) {
      posterBtn._abBound = true;
      posterBtn.onclick = () => openPosterSheet();
    }
  }

  function syncPosterButton() {
    const btn = el('annual-bill-poster-btn');
    if (!btn) return;
    btn.hidden = Boolean(ui.error || !ui.data?.hasRecords);
  }

  function eyeIconSvg(hiddenMode) {
    if (hiddenMode) {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.1 10.1 0 0 1 12 19c-6 0-9.5-7-9.5-7a18.2 18.2 0 0 1 4.11-5.11M9.9 4.24A9.1 9.1 0 0 1 12 4c6 0 9.5 7 9.5 7a18.5 18.5 0 0 1-2.16 3.19"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><path d="M2 2l20 20"/></svg>';
    }
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/></svg>';
  }

  function scopeSwapSvg() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 18V6a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v12"/><path d="M4 18a2 2 0 0 1 2-2h13v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M9 8h6"/></svg>';
  }

  function momentIconSvg(kind) {
    if (kind === 'morning') {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v2M5.6 5.6l1.4 1.4M18.4 5.6l-1.4 1.4M4 15h16M7 15a5 5 0 0 1 10 0M6 19h12"/></svg>';
    }
    if (kind === 'night') {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.2 14.5A8.2 8.2 0 0 1 9.5 3.8a8.5 8.5 0 1 0 10.7 10.7z"/><path d="M16.5 5.5l.5 1.4 1.4.5-1.4.5-.5 1.4-.5-1.4-1.4-.5 1.4-.5z"/></svg>';
    }
    if (kind === 'busiest') {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 4.5 13.5H12l-1 8.5 8.5-11.5H12z"/></svg>';
    }
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 17 2-9 6 4 6-4 2 9H4z"/><path d="M5 20h14"/></svg>';
  }

  function personaVisual(persona) {
    const title = persona?.title || '';
    const assets = assetsRoot();
    if (title.includes('深夜')) {
      return {
        tone: 'lavender',
        art: `<svg viewBox="0 0 64 64" aria-hidden="true">
          <path d="M40.5 13.5a15.5 15.5 0 1 0 11.5 23.2A12.6 12.6 0 0 1 40.5 13.5z" fill="#7c5bc4"/>
          <circle cx="44" cy="18" r="2.3" fill="#f7b84f"/>
          <circle cx="49" cy="25" r="1.5" fill="#fff0c7"/>
          <path d="M18 35.5 31 26l13 9.5v13a3 3 0 0 1-3 3H21a3 3 0 0 1-3-3v-13z" fill="#ffffff" stroke="#6c48a3" stroke-width="2" stroke-linejoin="round"/>
          <rect x="24.5" y="38.5" width="5.5" height="5.5" rx="1.4" fill="#ffd466"/>
          <rect x="32.5" y="38.5" width="5.5" height="5.5" rx="1.4" fill="#ffd466"/>
        </svg>`,
      };
    }
    if (title.includes('储蓄')) {
      return {
        tone: 'mint',
        art: `<img src="${assets}category-icons/savings.png" alt="" draggable="false">`,
      };
    }
    if (title.includes('美食')) {
      return {
        tone: 'peach',
        art: `<img src="${assets}category-icons/breakfast.png" alt="" draggable="false">`,
      };
    }
    if (title.includes('极客')) {
      return {
        tone: 'sky',
        art: `<svg viewBox="0 0 64 64" aria-hidden="true">
          <circle cx="32" cy="32" r="21" fill="#ffffff" opacity=".65"/>
          <path d="M35 14 20 35h11l-2 15 15-21H33z" fill="#3b82d6" stroke="#2f69a6" stroke-width="2" stroke-linejoin="round"/>
        </svg>`,
      };
    }
    if (title.includes('蓄力')) {
      return {
        tone: 'peach',
        art: `<img src="${assets}first-use-purse.webp" alt="" draggable="false">`,
      };
    }
    return {
      tone: 'butter',
      art: `<svg viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="20" fill="#ffffff" stroke="#d49526" stroke-width="2.2"/>
        <path d="m32 18 4.4 9.6L46 32l-9.6 4.4L32 46l-4.4-9.6L18 32l9.6-4.4z" fill="#f5b236"/>
        <circle cx="32" cy="32" r="3.4" fill="#fff"/>
      </svg>`,
    };
  }

  function categoryStickerHtml(name) {
    if (typeof ThemeTwoCategoryIcons !== 'undefined' && typeof ThemeTwoCategoryIcons.icon === 'function') {
      return ThemeTwoCategoryIcons.icon(name || '其他', 'expense');
    }
    return `<img class="category-image" src="${assetsRoot()}category-icons/other.png" alt="" decoding="async" draggable="false"/>`;
  }

  function posterStyleIconSvg(key) {
    if (key === 'receipt') {
      return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.2 2.4h9.6v11.2l-1.6-1.1-1.6 1.1-1.6-1.1-1.6 1.1-1.6-1.1-1.6 1.1V2.4z"/><path d="M5.5 6h5M5.5 8.8h3.4"/></svg>';
    }
    if (key === 'magazine') {
      return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.6" y="2.4" width="10.8" height="11.2" rx="2.4"/><path d="M5.5 10.6V8.4M8 10.6V5.6M10.5 10.6V7.2"/></svg>';
    }
    return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2l1.2 3.1L12.3 6.3 9.2 7.5 8 10.6 6.8 7.5 3.7 6.3l3.1-1.2L8 2z"/><path d="M12.3 10.6l.55 1.4 1.4.55-1.4.55-.55 1.4-.55-1.4-1.4-.55 1.4-.55z" stroke-width="1.3"/></svg>';
  }

  function platformIconHtml(key) {
    const assets = assetsRoot();
    if (key === 'wechat') return `<svg aria-hidden="true"><use href="${assets}budget-icons.svg#profile-wechat"/></svg>`;
    if (key === 'alipay') return `<svg aria-hidden="true"><use href="${assets}budget-icons.svg#profile-alipay"/></svg>`;
    if (key === 'unionpay_other') return `<svg aria-hidden="true"><use href="${assets}payment-app-icons.svg#unionpay"/></svg>`;
    return `<svg aria-hidden="true"><use href="${assets}budget-icons.svg#bill"/></svg>`;
  }

  function readAnnualWrapped(year, allBooks) {
    const b = nativeBridge();
    if (!b || typeof b.annualWrapped !== 'function') {
      return { ok: false, error: '需要 Android 记账服务读取年度账单' };
    }
    try {
      const parsed = JSON.parse(b.annualWrapped(year, Boolean(allBooks)));
      return parsed && typeof parsed === 'object' ? parsed : { ok: false, error: '年度账单数据格式异常' };
    } catch (_) {
      return { ok: false, error: '读取年度账单失败，请重试' };
    }
  }

  function renderControlBarHtml(data) {
    const years = Array.isArray(data.availableYears) && data.availableYears.length
      ? [...new Set(data.availableYears.map(Number).filter(Number.isFinite))].sort((a, b) => b - a)
      : [Number(data.year) || ui.year];
    const idx = years.indexOf(Number(data.year));
    const canPrev = idx >= 0 && idx < years.length - 1;
    const canNext = idx > 0;
    const multiYears = years.length > 1;
    const chevronDown = `<svg class="budget-icon" aria-hidden="true"><use href="${assetsRoot()}budget-icons.svg#chevron-down"/></svg>`;
    const scopeLabel = data.allBooks ? '全部账本' : (data.scopeLabel || '当前账本');

    return `
      <div class="ab-control-bar">
        <div class="ab-year-stepper" role="group" aria-label="切换统计年份">
          <button type="button" class="ab-nav-arrow" id="ab-year-prev" aria-label="上一年"${canPrev ? '' : ' disabled'}>‹</button>
          <button type="button" class="ab-year-btn" id="ab-year-pick"${multiYears ? ' aria-haspopup="dialog"' : ' disabled'} aria-label="选择年份，当前${esc(data.year)}年">
            <span>${esc(data.year)}年</span>
            ${multiYears ? chevronDown : ''}
          </button>
          <button type="button" class="ab-nav-arrow" id="ab-year-next" aria-label="下一年"${canNext ? '' : ' disabled'}>›</button>
        </div>
        <div class="ab-ctrl-pills">
          <button type="button" class="ab-micro-pill is-scope" id="ab-scope-toggle" aria-pressed="${data.allBooks ? 'true' : 'false'}" aria-label="切换账本范围">
            ${scopeSwapSvg()}
            <span>${esc(scopeLabel)}</span>
          </button>
          <button type="button" class="ab-micro-pill is-privacy" id="ab-privacy-toggle" aria-pressed="${ui.privacy ? 'true' : 'false'}" aria-label="${ui.privacy ? '关闭金额脱敏' : '开启金额脱敏'}">
            ${eyeIconSvg(ui.privacy)}
            <span>${ui.privacy ? '已脱敏' : '脱敏'}</span>
          </button>
        </div>
      </div>`;
  }

  function bindControlBar(years) {
    const prevBtn = el('ab-year-prev');
    const nextBtn = el('ab-year-next');
    const pickBtn = el('ab-year-pick');
    const scopeBtn = el('ab-scope-toggle');
    const privBtn = el('ab-privacy-toggle');

    const sortedYears = [...new Set((years || []).map(Number).filter(Number.isFinite))].sort((a, b) => b - a);
    const curIdx = sortedYears.indexOf(Number(ui.year));

    if (prevBtn) {
      prevBtn.onclick = () => {
        if (curIdx >= 0 && curIdx < sortedYears.length - 1) {
          ui.year = sortedYears[curIdx + 1];
          ui.selectedMonth = 0;
          loadAndRender();
        }
      };
    }
    if (nextBtn) {
      nextBtn.onclick = () => {
        if (curIdx > 0) {
          ui.year = sortedYears[curIdx - 1];
          ui.selectedMonth = 0;
          loadAndRender();
        }
      };
    }
    if (pickBtn && sortedYears.length > 1) {
      pickBtn.onclick = () => openYearPickerSheet(sortedYears);
    }
    if (scopeBtn) {
      scopeBtn.onclick = () => {
        ui.allBooks = !ui.allBooks;
        ui.selectedMonth = 0;
        loadAndRender();
      };
    }
    if (privBtn) {
      privBtn.onclick = () => {
        ui.privacy = !ui.privacy;
        renderPage();
        if (typeof remember === 'function') remember();
      };
    }
  }

  function openYearPickerSheet(years) {
    if (typeof window.showSheet !== 'function' || !window.LedgerThemes?.picker) return;
    window.showSheet(
      '选择年度账单年份',
      window.LedgerThemes.picker('stats-year', {
        year: ui.year,
        scene: 'annual',
        availableYears: years,
        allowModeSwitch: false,
      })
    );
    const yearInput = el('stats-year-picker');
    const yearApply = el('stats-year-apply');
    if (yearApply && yearInput) {
      yearApply.onclick = () => {
        const nextYear = Number(yearInput.value);
        window.closeSheet?.();
        if (Number.isFinite(nextYear) && nextYear !== ui.year) {
          ui.year = nextYear;
          ui.selectedMonth = 0;
          loadAndRender();
        }
      };
    }
  }

  function renderError(body, message) {
    ui.error = message;
    ui.data = null;
    syncPosterButton();
    body.innerHTML = `
      <section class="ab-state-card" role="alert">
        <div class="ab-state-body">
          <img class="ab-state-art" src="${assetsRoot()}first-use-purse.webp" alt="" draggable="false">
          <h2>年度账单读取失败</h2>
          <p>${esc(message)}</p>
          <div class="ab-state-actions">
            <button type="button" class="ab-btn-cta" id="ab-retry-btn">重新加载</button>
          </div>
        </div>
      </section>`;
    el('ab-retry-btn').onclick = () => loadAndRender();
  }

  function renderEmpty(body, data) {
    syncPosterButton();
    body.innerHTML = `
      <section class="ab-state-card">
        <div class="ab-state-top">
          ${renderControlBarHtml(data)}
        </div>
        <div class="ab-state-body">
          <img class="ab-state-art" src="${assetsRoot()}first-use-purse.webp" alt="" draggable="false">
          <h2>${esc(data.year)} 年还没有已入账记录</h2>
          <p>导入微信或支付宝对账单，或随手记下一笔，即刻为你生成「${esc(data.year)}」全平台消费画像与年度故事卡。</p>
          <div class="ab-state-actions">
            <button type="button" class="ab-btn-well" id="ab-empty-manual">记一笔</button>
            <button type="button" class="ab-btn-cta" id="ab-empty-import">导入对账单</button>
          </div>
        </div>
      </section>`;
    bindControlBar(data.availableYears);
    const manualBtn = el('ab-empty-manual');
    if (manualBtn) {
      manualBtn.onclick = () => {
        if (typeof window.beginManual === 'function') window.beginManual(true);
      };
    }
    const importBtn = el('ab-empty-import');
    if (importBtn) {
      importBtn.onclick = () => {
        if (window.ThemeTwoBackup?.open && el('backup-center')) {
          window.ThemeTwoBackup.open('annual-bill', 'ab-empty-import');
        } else if (typeof window.showDataTools === 'function') {
          window.showDataTools();
        } else if (typeof window.go === 'function') {
          window.go('settings');
        }
      };
    }
  }

  function buildMonthInspectLabel(data, series, activeMonth) {
    const item = series.find(s => Number(s.month) === Number(activeMonth));
    if (!item) return `${data.year}年`;
    const totalExp = Number(data.health?.expenseCents || 0);
    const exp = Number(item.expenseCents || 0);
    const isPeak = data.moments?.peakMonth?.month === item.month && exp > 0;
    const isFrugal = data.moments?.frugalMonth?.month === item.month && !isPeak && exp > 0;
    const roleTag = isPeak ? '峰值' : isFrugal ? '最省' : '';
    const prefix = `${item.month}月${roleTag}`;
    if (ui.privacy) {
      const pct = totalExp > 0 ? Math.round((exp * 1000) / totalExp) / 10 : 0;
      return exp > 0 ? `${prefix} · 占全年 ${pct}%` : `${item.month}月 · 无支出`;
    }
    if (exp > 0) return `${prefix} · 支 ${fmtYuan(exp)}`;
    if (Number(item.incomeCents || 0) > 0) return `${item.month}月 · 收 ${fmtYuan(item.incomeCents)}`;
    return `${item.month}月 · 无支出`;
  }

  function renderMonthlyAndPlatforms(data) {
    const series = Array.isArray(data.monthlySeries) && data.monthlySeries.length
      ? data.monthlySeries
      : Array.from({ length: 12 }, (_, idx) => ({ month: idx + 1, expenseCents: 0, incomeCents: 0 }));
    const maxExp = Math.max(1, ...series.map(s => Number(s.expenseCents || 0)));
    const hasYearExpense = series.some(s => Number(s.expenseCents || 0) > 0);
    const m = data.moments || {};
    const peakM = m.peakMonth?.month || 0;
    const frugalM = m.frugalMonth?.month || 0;

    if (!ui.selectedMonth || ui.selectedMonth < 1 || ui.selectedMonth > 12) {
      const firstActive = series.find(s => Number(s.expenseCents || 0) > 0)?.month || new Date().getMonth() + 1;
      ui.selectedMonth = peakM || firstActive;
    }

    const barsHtml = hasYearExpense ? `
      <div class="ab-bars-grid" id="ab-bars-grid" role="group" aria-label="${esc(data.year)}年1至12月消费分布">
        ${series.map(point => {
          const exp = Number(point.expenseCents || 0);
          const hPct = exp <= 0 ? 5 : Math.max(14, Math.round((exp * 100) / maxExp));
          const kind = exp > 0 && point.month === peakM ? 'peak'
            : (exp > 0 && point.month === frugalM && frugalM !== peakM ? 'frugal' : 'normal');
          const selected = Number(point.month) === Number(ui.selectedMonth);
          return `<button type="button" class="ab-bar-col" data-ab-month="${point.month}" data-kind="${kind}" data-empty="${exp <= 0 ? 'true' : 'false'}" aria-pressed="${selected}" aria-label="${point.month}月支出${ui.privacy ? '已脱敏' : fmtYuan(exp)}">
            <span class="ab-bar-track"><span class="ab-bar-fill"${exp > 0 ? ` style="height:${hPct}%"` : ''}></span></span>
            <span class="ab-bar-num">${point.month}</span>
          </button>`;
        }).join('')}
      </div>` : `<p class="ab-calm-note">当年暂未记录支出，已收录 ${Number(data.health?.incomeCount || 0)} 笔入账。</p>`;

    const rhythmTags = [];
    if (m.peakMonth) rhythmTags.push(`<span class="ab-tag-chip is-peach"><i></i>峰值 ${m.peakMonth.month}月</span>`);
    if (m.frugalMonth && m.frugalMonth.month !== peakM) rhythmTags.push(`<span class="ab-tag-chip is-mint"><i></i>最省 ${m.frugalMonth.month}月</span>`);
    rhythmTags.push(`<span class="ab-tag-chip is-sky"><i></i>零消费清醒 ${m.zeroSpendDays || 0} 天</span>`);

    const platforms = Array.isArray(data.platforms) ? data.platforms : [];
    const activePlats = platforms.filter(pl => Number(pl.count || 0) > 0);
    const platSegmentsHtml = activePlats.length
      ? activePlats.map(pl => `<span class="ab-plat-seg" data-key="${esc(pl.key)}" style="flex:${Math.max(4, Number(pl.sharePct || 0))} 1 0%"></span>`).join('')
      : '<span class="ab-plat-seg" data-key="manual_import" style="flex:1 1 0%;opacity:.25"></span>';

    const platGridHtml = platforms.map(pl => {
      const cnt = Number(pl.count || 0);
      const pct = Number(pl.sharePct || 0);
      return `<div class="ab-plat-cell${cnt === 0 ? ' is-zero' : ''}">
        <span class="ab-plat-orb" data-key="${esc(pl.key)}">${platformIconHtml(pl.key)}</span>
        <div class="ab-plat-info">
          <span class="ab-plat-name">${esc(pl.label)}</span>
          <span class="ab-plat-stat">${cnt > 0 ? `<b>${cnt} 笔</b> · ${pct}%` : '0 笔'}</span>
        </div>
      </div>`;
    }).join('');

    return `
      <section class="ab-sheet-card" aria-label="全年消费节律与来源">
        <div class="ab-sec-head">
          <h2>全年消费节律</h2>
          <span class="ab-inspect-pill" id="ab-month-inspect">${esc(buildMonthInspectLabel(data, series, ui.selectedMonth))}</span>
        </div>
        ${barsHtml}
        <div class="ab-rhythm-tags">${rhythmTags.join('')}</div>
        <div class="ab-divider"></div>
        <div class="ab-sec-head">
          <h3>全平台账单来源</h3>
          <span class="ab-sec-meta">自动记账 ${data.autoCapturePct || 0}%</span>
        </div>
        <div class="ab-platform-bar" aria-hidden="true">${platSegmentsHtml}</div>
        <div class="ab-platform-grid">${platGridHtml}</div>
      </section>`;
  }

  function renderMomentsTimeline(data) {
    const m = data.moments || {};
    const f = data.favorites || {};
    const nodes = [];
    if (m.earliestMorning) {
      nodes.push({
        tone: 'butter',
        icon: 'morning',
        kicker: '清晨最早烟火',
        time: `${m.earliestMorning.dateText} ${m.earliestMorning.timeText}`,
        title: m.earliestMorning.merchant,
        amount: maskedText(m.earliestMorning.amountCents),
        sub: `${m.earliestMorning.category || '日常'} · 迎着晨光的第一笔记录`,
      });
    }
    if (m.latestNight) {
      nodes.push({
        tone: 'lavender',
        icon: 'night',
        kicker: '深夜最晚时刻',
        time: `${m.latestNight.dateText} ${m.latestNight.timeText}`,
        title: m.latestNight.merchant,
        amount: maskedText(m.latestNight.amountCents),
        sub: `${m.latestNight.category || '日常'} · 城市灯火阑珊时仍在记录`,
      });
    }
    if (m.busiestDay) {
      nodes.push({
        tone: 'sky',
        icon: 'busiest',
        kicker: '最忙碌消费日',
        time: m.busiestDay.dateText,
        title: `单日高频 ${m.busiestDay.count} 笔`,
        amount: maskedText(m.busiestDay.expenseCents),
        sub: '全年单日账单笔数最多的一天',
      });
    }
    if (f.maxSingleExpense) {
      nodes.push({
        tone: 'peach',
        icon: 'max',
        kicker: '年度最大单笔',
        time: `${f.maxSingleExpense.dateText} ${f.maxSingleExpense.timeText}`,
        title: f.maxSingleExpense.merchant,
        amount: maskedText(f.maxSingleExpense.amountCents),
        sub: `${f.maxSingleExpense.category || '消费'} · 全年最有分量的一次出手`,
      });
    }

    const timelineHtml = nodes.length ? `<div class="ab-timeline">${nodes.map(node => `
      <div class="ab-moment-row">
        <div class="ab-moment-rail">
          <span class="ab-moment-orb" data-tone="${node.tone}">${momentIconSvg(node.icon)}</span>
        </div>
        <div class="ab-moment-content">
          <div class="ab-moment-top">
            <span class="ab-moment-kicker">${esc(node.kicker)}</span>
            <span class="ab-moment-time">${esc(node.time)}</span>
          </div>
          <div class="ab-moment-main">
            <strong class="ab-moment-title">${esc(node.title)}</strong>
            <span class="ab-moment-amount">${esc(node.amount)}</span>
          </div>
          <span class="ab-moment-sub">${esc(node.sub)}</span>
        </div>
      </div>`).join('')}</div>`
      : `<p class="ab-calm-note">本年度记录跨度 ${m.elapsedDays || 0} 天，共有 ${m.zeroSpendDays || 0} 天保持零消费清醒。</p>`;

    return `
      <section class="ab-sheet-card" aria-label="生活高光时刻">
        <div class="ab-sec-head">
          <h2>时间印记 · 生活高光</h2>
          <span class="ab-sec-meta">${nodes.length ? `${nodes.length} 个年度时刻` : '从容日常'}</span>
        </div>
        ${timelineHtml}
      </section>`;
  }

  function renderFavorites(data) {
    const f = data.favorites || {};
    const cats = Array.isArray(f.topCategories) ? f.topCategories : [];
    const merchants = Array.isArray(f.topMerchants) ? f.topMerchants : [];
    if (!cats.length && !merchants.length) return '';

    const catsHtml = cats.length ? `
      <div class="ab-sec-head">
        <h2>年度消费结构 Top ${cats.length}</h2>
        <span class="ab-sec-meta">共 ${data.health?.expenseCount || 0} 笔支出</span>
      </div>
      <ol class="ab-cat-list">
        ${cats.map((cat, idx) => `
          <li class="ab-cat-row">
            <span class="ab-cat-art category-art" aria-hidden="true">${categoryStickerHtml(cat.name)}</span>
            <div class="ab-cat-info">
              <div class="ab-cat-top">
                <strong class="ab-cat-name">${esc(cat.name)}</strong>
                <span class="ab-cat-count">${cat.count} 笔</span>
                <span class="ab-cat-right">
                  ${ui.privacy ? '' : `<span class="ab-cat-amt">${esc(fmtYuan(cat.amountCents))}</span>`}
                  <b class="ab-cat-pct">${cat.sharePct}%</b>
                </span>
              </div>
              <div class="ab-cat-track" aria-hidden="true"><span data-rank="${idx % 5}" style="width:${Math.max(4, Math.min(100, Number(cat.sharePct || 0)))}%"></span></div>
            </div>
          </li>`).join('')}
      </ol>` : '';

    const merchantsHtml = merchants.length ? `
      ${cats.length ? '<div class="ab-divider"></div>' : ''}
      <div class="ab-sec-head">
        <h3>相伴最久品牌 Top ${merchants.length}</h3>
        <span class="ab-sec-meta">按频次排序</span>
      </div>
      <ol class="ab-rank-list">
        ${merchants.map((item, idx) => `
          <li class="ab-rank-row">
            <span class="ab-rank-medal" data-rank="${idx}">0${idx + 1}</span>
            <span class="ab-rank-name">${esc(item.merchant)}</span>
            <span class="ab-rank-freq">${item.count} 次</span>
            <span class="ab-rank-meta">${ui.privacy ? `${item.sharePct}%` : esc(fmtYuan(item.amountCents))}</span>
          </li>`).join('')}
      </ol>` : '';

    return `<section class="ab-sheet-card" aria-label="年度消费结构与挚爱品牌">${catsHtml}${merchantsHtml}</section>`;
  }

  function renderGrowthAndShare(data) {
    const h = data.health || {};
    const m = data.moments || {};
    const wishes = Array.isArray(h.activeWishes) ? h.activeWishes : [];
    const loggedIn = isCloudLoggedIn();
    const assets = assetsRoot();

    let netWorthBar = '';
    if (h.hasAssetSnapshots) {
      const deltaCents = Number(h.netWorthDeltaCents || 0);
      const deltaClass = deltaCents > 0 ? 'is-up' : deltaCents < 0 ? 'is-down' : 'is-flat';
      const deltaTxt = ui.privacy ? '变化已脱敏' : (deltaCents === 0 ? '年内持平' : `年内 ${fmtSignedYuan(deltaCents)}`);
      netWorthBar = `
        <div class="ab-networth-bar">
          <div class="ab-nw-left">
            <span>年末净资产</span>
            <strong>${esc(maskedText(h.endNetWorthCents))}</strong>
          </div>
          <span class="ab-nw-delta ${deltaClass}">${esc(deltaTxt)}</span>
        </div>`;
    }

    const wishesHtml = wishes.length ? wishes.map(w => `
      <div class="ab-wish-row">
        <img src="${assets}category-icons/savings.png" alt="" draggable="false">
        <div class="ab-wish-info">
          <div class="ab-wish-top">
            <span>${esc(w.name)}</span>
            <b>${w.pct}%${ui.privacy ? '' : ` · 已攒 ${esc(fmtYuan(w.savedCents))}`}</b>
          </div>
          <div class="ab-wish-track" aria-hidden="true"><span style="width:${Math.max(4, Math.min(100, Number(w.pct || 0)))}%"></span></div>
        </div>
      </div>`).join('') : `
      <div class="ab-wish-empty">
        <div class="ab-wish-empty-copy">
          <img src="${assets}category-icons/savings.png" alt="" draggable="false">
          <p>在「计划」立下新年储蓄心愿，明年的此时一起见证达成。</p>
        </div>
        <button type="button" class="ab-petite-soft" id="ab-go-plans">去立心愿 ›</button>
      </div>`;

    const coolAb = Number(h.coolingAbandonedCount || 0);
    const coolBlock = coolAb > 0
      ? `<strong class="ab-res-val is-mint">${esc(maskedText(h.coolingSavedCents))}</strong><span class="ab-res-sub">理性放弃冲动 ${coolAb} 次</span>`
      : `<strong class="ab-res-val">0 次</strong><button type="button" class="ab-inline-link" id="ab-go-cooling">体验购物冷静期 ›</button>`;

    const invitePill = loggedIn
      ? `<button type="button" class="ab-micro-pill is-privacy" id="ab-invite-toggle" aria-pressed="${ui.inviteWatermark ? 'true' : 'false'}"><span>${ui.inviteWatermark ? '已附邀请码' : '附带邀请码'}</span></button>`
      : '';
    const positiveSavings = h.savingsRatePct != null && Number(h.savingsRatePct) >= 0;
    const styleChipsHtml = POSTER_STYLES.map(st => `
      <button type="button" class="ab-style-chip" data-ab-open-style="${st.key}" aria-pressed="${ui.posterStyle === st.key ? 'true' : 'false'}">
        ${posterStyleIconSvg(st.key)}
        <span>${st.label}</span>
      </button>`).join('');

    return `
      <section class="ab-sheet-card" aria-label="财务自律与新年心愿">
        <div class="ab-sec-head">
          <h2>克制自律与新年展望</h2>
          <span class="ab-sec-meta">${positiveSavings ? `储蓄率 ${h.savingsRatePct}%` : `${data.totalCount} 份真实记录`}</span>
        </div>
        <div class="ab-restraint-strip">
          <div class="ab-restraint-col">
            <span class="ab-res-label">零消费清醒日</span>
            <strong class="ab-res-val is-mint">${m.zeroSpendDays || 0} 天</strong>
            <span class="ab-res-sub">占统计跨度 ${m.elapsedDays || 0} 天</span>
          </div>
          <div class="ab-restraint-col">
            <span class="ab-res-label">冷静期拔草省下</span>
            ${coolBlock}
          </div>
        </div>
        ${netWorthBar}
        <div class="ab-wishes-block">
          <div class="ab-wishes-head">
            <h3>正在推进的心愿清单</h3>
            ${wishes.length ? `<button type="button" class="ab-inline-link" id="ab-go-plans">管理心愿 ›</button>` : ''}
          </div>
          ${wishesHtml}
        </div>
      </section>

      <section class="ab-share-card" aria-label="导出与分享年度故事卡">
        <div class="ab-share-top">
          <div class="ab-share-copy">
            <h3>挑选 ${esc(data.year)} 专属年度故事卡</h3>
            <p>3 款高颜值晒单卡 · 支持一键隐去金额</p>
          </div>
          ${invitePill}
        </div>
        <div class="ab-share-styles" role="group" aria-label="选择故事卡模板">${styleChipsHtml}</div>
        <div class="ab-share-actions">
          <button type="button" class="ab-micro-pill is-privacy" id="ab-share-privacy-chip" aria-pressed="${ui.privacy ? 'true' : 'false'}">
            ${eyeIconSvg(ui.privacy)}
            <span>${ui.privacy ? '已隐藏金额' : '包含金额'}</span>
          </button>
          <div class="ab-share-btns">
            <button type="button" class="ab-btn-well" id="ab-preview-poster">预览长图</button>
            <button type="button" class="ab-btn-cta" id="ab-share-poster">分享故事卡</button>
          </div>
        </div>
      </section>`;
  }

  function renderPage() {
    const body = el('annual-bill-body');
    if (!body) return;
    if (ui.error) {
      renderError(body, ui.error);
      return;
    }
    const data = ui.data;
    if (!data) return;
    if (!data.hasRecords) {
      renderEmpty(body, data);
      return;
    }

    syncPosterButton();
    const h = data.health || {};
    const p = data.persona || {};
    const visual = personaVisual(p);
    const hasIncome = Number(h.incomeCents || 0) > 0;
    const surplus = Number(h.surplusCents || 0);

    let col3Label = '聚合流水';
    let col3ValHtml = `<span class="ab-fig-int">${Number(data.totalCount || 0)}</span><span class="ab-fig-dec"> 笔</span>`;
    let col3Class = '';
    let col3Sub = `自动记账 ${data.autoCapturePct || 0}%`;
    let col3SubClass = '';

    if (hasIncome) {
      if (surplus >= 0) {
        col3Label = '年度结余';
        col3ValHtml = splitYuanHtml(surplus, { signed: true });
        col3Class = 'is-mint';
        col3Sub = h.savingsRatePct != null ? `储蓄率 ${h.savingsRatePct}%` : `共 ${data.totalCount || 0} 笔`;
        col3SubClass = 'is-mint';
      } else {
        col3Label = '收支净差';
        col3ValHtml = splitYuanHtml(surplus, { signed: true });
        col3Sub = `共 ${data.totalCount || 0} 笔记录`;
      }
    }

    const expText = ui.privacy ? '***' : fmtMoney(h.expenseCents);
    const incText = ui.privacy ? '***' : fmtMoney(h.incomeCents);
    const col3Long = !ui.privacy && hasIncome && fmtMoney(surplus).length >= 9;

    body.innerHTML = `
      <article class="ab-hero-sheet" aria-label="年度消费画像与收支总览">
        <div class="ab-hero-stage">
          ${renderControlBarHtml(data)}
          <div class="ab-persona-row">
            <div class="ab-persona-copy">
              <div class="ab-badge-line">
                <span class="ab-persona-badge" data-tone="${visual.tone}">✦ ${esc(p.badge || '年度消费画像')}</span>
                ${ui.privacy ? '<span class="ab-privacy-tag">脱敏晒单中</span>' : ''}
              </div>
              <h2 class="ab-persona-title">「${esc(p.title || '稳健长期主义者')}」</h2>
              <p class="ab-persona-desc">${esc(p.description || '')}</p>
            </div>
            <div class="ab-persona-emblem" data-tone="${visual.tone}" aria-hidden="true">${visual.art}</div>
          </div>
        </div>
        <div class="ab-cashflow-strip">
          <div class="ab-cashflow-col">
            <span class="ab-cf-label">全年支出</span>
            <strong class="ab-cf-val is-expense${expText.length >= 9 ? ' is-long' : ''}">${splitYuanHtml(h.expenseCents)}</strong>
            <span class="ab-cf-sub">共 ${h.expenseCount || 0} 笔实付</span>
          </div>
          <div class="ab-cashflow-col">
            <span class="ab-cf-label">全年收入</span>
            <strong class="ab-cf-val ${hasIncome ? 'is-income' : ''}${incText.length >= 9 ? ' is-long' : ''}">${splitYuanHtml(h.incomeCents)}</strong>
            <span class="ab-cf-sub">共 ${h.incomeCount || 0} 笔入账</span>
          </div>
          <div class="ab-cashflow-col">
            <span class="ab-cf-label">${col3Label}</span>
            <strong class="ab-cf-val ${col3Class}${col3Long ? ' is-long' : ''}">${col3ValHtml}</strong>
            <span class="ab-cf-sub ${col3SubClass}">${esc(col3Sub)}</span>
          </div>
        </div>
      </article>

      ${renderMonthlyAndPlatforms(data)}
      ${renderMomentsTimeline(data)}
      ${renderFavorites(data)}
      ${renderGrowthAndShare(data)}`;

    bindControlBar(data.availableYears);

    const barsGrid = el('ab-bars-grid');
    if (barsGrid) {
      barsGrid.onclick = e => {
        const btn = e.target.closest('[data-ab-month]');
        if (!btn) return;
        const m = Number(btn.dataset.abMonth);
        if (!Number.isFinite(m) || m === ui.selectedMonth) return;
        ui.selectedMonth = m;
        barsGrid.querySelectorAll('[data-ab-month]').forEach(col => {
          col.setAttribute('aria-pressed', String(Number(col.dataset.abMonth) === m));
        });
        const inspect = el('ab-month-inspect');
        if (inspect) inspect.textContent = buildMonthInspectLabel(data, data.monthlySeries || [], m);
      };
    }

    const goCooling = el('ab-go-cooling');
    if (goCooling) {
      goCooling.onclick = () => {
        if (window.ThemeTwoCoolingPool && el('cooling-pool')) {
          window.ThemeTwoCoolingPool.open('active');
        } else if (typeof window.go === 'function') {
          window.go('plans');
        }
      };
    }

    const goPlans = el('ab-go-plans');
    if (goPlans) {
      goPlans.onclick = () => {
        if (typeof window.go === 'function') window.go('plans');
      };
    }

    const inviteBtn = el('ab-invite-toggle');
    if (inviteBtn) {
      inviteBtn.onclick = () => {
        ui.inviteWatermark = !ui.inviteWatermark;
        inviteBtn.setAttribute('aria-pressed', String(ui.inviteWatermark));
        const span = inviteBtn.querySelector('span');
        if (span) span.textContent = ui.inviteWatermark ? '已附邀请码' : '附带邀请码';
      };
    }

    const sharePriv = el('ab-share-privacy-chip');
    if (sharePriv) {
      sharePriv.onclick = () => {
        ui.privacy = !ui.privacy;
        renderPage();
        if (typeof remember === 'function') remember();
      };
    }

    document.querySelectorAll('[data-ab-open-style]').forEach(btn => {
      btn.onclick = () => openPosterSheet(btn.dataset.abOpenStyle || ui.posterStyle);
    });
    const previewBtn = el('ab-preview-poster');
    if (previewBtn) previewBtn.onclick = () => openPosterSheet(ui.posterStyle);
    const shareBtn = el('ab-share-poster');
    if (shareBtn) shareBtn.onclick = () => openPosterSheet(ui.posterStyle);
  }

  function loadAndRender() {
    const body = el('annual-bill-body');
    if (!body) return false;
    const res = readAnnualWrapped(ui.year, ui.allBooks);
    if (!res.ok) {
      renderError(body, res.error || '年度账单读取失败');
      return false;
    }
    ui.error = '';
    ui.data = res;
    ui.year = Number(res.year) || ui.year;
    renderPage();
    if (typeof remember === 'function') remember();
    return true;
  }

  /* ==================== Collectible 3-Style <canvas> Story Card Engine ==================== */
  function roundRectPath(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function fillRoundRect(ctx, x, y, w, h, r, fillStyle, strokeStyle = null, lineWidth = 1) {
    roundRectPath(ctx, x, y, w, h, r);
    if (fillStyle) {
      ctx.fillStyle = fillStyle;
      ctx.fill();
    }
    if (strokeStyle) {
      ctx.lineWidth = lineWidth;
      ctx.strokeStyle = strokeStyle;
      ctx.stroke();
    }
  }

  function fillShadowRoundRect(ctx, x, y, w, h, r, fillStyle, shadowColor = 'rgba(150, 96, 76, 0.14)', blur = 36, offsetY = 14) {
    ctx.save();
    ctx.shadowColor = shadowColor;
    ctx.shadowBlur = blur;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = offsetY;
    fillRoundRect(ctx, x, y, w, h, r, fillStyle);
    ctx.restore();
  }

  function truncateCanvasText(ctx, text, maxWidth) {
    const str = String(text || '');
    if (ctx.measureText(str).width <= maxWidth) return str;
    let out = str;
    while (out.length > 1 && ctx.measureText(out + '…').width > maxWidth) {
      out = out.slice(0, -1);
    }
    return out + '…';
  }

  function wrapCanvasText(ctx, text, maxWidth, maxLines = 2) {
    const chars = Array.from(String(text || ''));
    const lines = [];
    let current = '';
    for (const ch of chars) {
      const next = current + ch;
      if (ctx.measureText(next).width > maxWidth && current) {
        lines.push(current);
        current = ch;
        if (lines.length >= maxLines) break;
      } else {
        current = next;
      }
    }
    if (current && lines.length < maxLines) lines.push(current);
    if (lines.length === maxLines && chars.length > lines.join('').length) {
      lines[maxLines - 1] = truncateCanvasText(ctx, lines[maxLines - 1], maxWidth);
    }
    return lines;
  }

  function drawSparkle(ctx, cx, cy, r, fillStyle) {
    ctx.save();
    ctx.fillStyle = fillStyle;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.quadraticCurveTo(cx + r * 0.18, cy - r * 0.18, cx + r, cy);
    ctx.quadraticCurveTo(cx + r * 0.18, cy + r * 0.18, cx, cy + r);
    ctx.quadraticCurveTo(cx - r * 0.18, cy + r * 0.18, cx - r, cy);
    ctx.quadraticCurveTo(cx - r * 0.18, cy - r * 0.18, cx, cy - r);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawMiniBadgeGlyph(ctx, kind, cx, cy, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    if (kind === 'moon') {
      ctx.beginPath();
      ctx.arc(cx - 1, cy, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.beginPath();
      ctx.arc(cx + 4, cy - 3, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.globalAlpha = 0.85;
      ctx.fill();
    } else if (kind === 'sun') {
      ctx.beginPath();
      ctx.arc(cx, cy, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI * 2 * i) / 6;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 7.2, cy + Math.sin(a) * 7.2);
        ctx.lineTo(cx + Math.cos(a) * 10, cy + Math.sin(a) * 10);
        ctx.stroke();
      }
    } else if (kind === 'heart') {
      ctx.beginPath();
      ctx.moveTo(cx, cy + 7);
      ctx.bezierCurveTo(cx - 11, cy - 1, cx - 7, cy - 10, cx, cy - 4);
      ctx.bezierCurveTo(cx + 7, cy - 10, cx + 11, cy - 1, cx, cy + 7);
      ctx.fill();
    } else if (kind === 'leaf') {
      ctx.beginPath();
      ctx.ellipse(cx - 2, cy, 7.5, 4.5, -0.55, 0, Math.PI * 2);
      ctx.fill();
    } else {
      drawSparkle(ctx, cx, cy, 8.5, color);
    }
    ctx.restore();
  }

  function buildPositiveHighlights(data, hideAmounts) {
    const h = data.health || {};
    const m = data.moments || {};
    const topCat = (data.favorites?.topCategories || [])[0] || null;
    const chips = [];
    const sr = h.savingsRatePct != null ? Number(h.savingsRatePct) : null;

    if (sr !== null && Number.isFinite(sr) && sr >= 15) {
      chips.push({ kind: 'leaf', text: `年度蓄能 ${sr}%`, bg: '#DCF5EA', ink: '#237855' });
    } else if (Number(m.zeroSpendDays || 0) > 0) {
      chips.push({ kind: 'leaf', text: `${m.zeroSpendDays} 天零消费清醒`, bg: '#DCF5EA', ink: '#237855' });
    } else {
      chips.push({ kind: 'leaf', text: `记录 ${data.totalCount || 0} 笔日常`, bg: '#DCF5EA', ink: '#237855' });
    }

    if (topCat) {
      const catLabel = truncateCanvasTextSimple(topCat.name, 7);
      chips.push({ kind: 'heart', text: `偏爱「${catLabel}」${topCat.sharePct}%`, bg: '#FFE4DE', ink: '#C84B36' });
    } else {
      chips.push({ kind: 'heart', text: '好好经营每一天', bg: '#FFE4DE', ink: '#C84B36' });
    }

    if (m.latestNight) {
      chips.push({ kind: 'moon', text: `深夜 ${m.latestNight.timeText} 仍在热爱`, bg: '#EFE6FF', ink: '#6C48A3' });
    } else if (m.earliestMorning) {
      chips.push({ kind: 'sun', text: `清晨 ${m.earliestMorning.timeText} 迎接烟火`, bg: '#FFF0C7', ink: '#965F14' });
    } else if (m.peakMonth) {
      chips.push({ kind: 'star', text: `${m.peakMonth.month}月热忱最高涨`, bg: '#E0EFFF', ink: '#2F69A6' });
    } else if (!hideAmounts && Number(h.coolingAbandonedCount || 0) > 0) {
      chips.push({ kind: 'star', text: `冷静守住 ${h.coolingAbandonedCount} 次心动`, bg: '#FFF0C7', ink: '#965F14' });
    } else {
      chips.push({ kind: 'star', text: '四季步履清醒从容', bg: '#E0EFFF', ink: '#2F69A6' });
    }
    return chips;
  }

  function truncateCanvasTextSimple(str, maxChars) {
    const arr = Array.from(String(str || ''));
    return arr.length > maxChars ? `${arr.slice(0, maxChars - 1).join('')}…` : str;
  }

  function resolvePosterTheme(persona) {
    const title = persona?.title || '';
    if (title.includes('深夜')) {
      return {
        artKey: 'night',
        bgStops: ['#FFF9F8', '#F4EEFF', '#FFEAE5'],
        showcaseBg: POSTER_ART_MAP.night.bg,
        badgeBg: '#EFE6FF',
        badgeInk: '#6C48A3',
        swipeFill: '#EFE6FF',
      };
    }
    if (title.includes('美食')) {
      return {
        artKey: 'feast',
        bgStops: ['#FFFDF8', '#FFF4DC', '#FFEBE3'],
        showcaseBg: POSTER_ART_MAP.feast.bg,
        badgeBg: '#FFF0C7',
        badgeInk: '#965F14',
        swipeFill: '#FFF0C7',
      };
    }
    if (title.includes('储蓄')) {
      return {
        artKey: 'bloom',
        bgStops: ['#FFFDF9', '#EEF9F2', '#FFEFE8'],
        showcaseBg: POSTER_ART_MAP.bloom.bg,
        badgeBg: '#DCF5EA',
        badgeInk: '#237855',
        swipeFill: '#DCF5EA',
      };
    }
    return {
      artKey: 'bloom',
      bgStops: ['#FFFBF7', '#FFF1E6', '#FFE6DF'],
      showcaseBg: POSTER_ART_MAP.bloom.bg,
      badgeBg: '#FFE4DE',
      badgeInk: '#C84B36',
      swipeFill: '#FFE8DE',
    };
  }

  function drawClayFallbackScene(ctx, artKey, cx, cy) {
    ctx.save();
    if (artKey === 'night') {
      // Soft clouds
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(cx - 175, cy + 52, 34, 0, Math.PI * 2);
      ctx.arc(cx - 140, cy + 44, 42, 0, Math.PI * 2);
      ctx.arc(cx - 102, cy + 56, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx + 128, cy - 58, 32, 0, Math.PI * 2);
      ctx.arc(cx + 164, cy - 64, 38, 0, Math.PI * 2);
      ctx.arc(cx + 198, cy - 52, 26, 0, Math.PI * 2);
      ctx.fill();
      // Lavender Moon
      ctx.fillStyle = '#C9B1EC';
      ctx.beginPath();
      ctx.arc(cx - 10, cy, 138, 0.38, Math.PI * 1.72);
      ctx.quadraticCurveTo(cx - 65, cy + 30, cx - 10 + Math.cos(0.38) * 138, cy + Math.sin(0.38) * 138);
      ctx.fill();
      // Cozy cream-peach cottage
      fillRoundRect(ctx, cx - 42, cy - 16, 132, 102, 22, '#FFF9F2', '#F2DFC9', 2);
      ctx.fillStyle = '#FFA488';
      ctx.beginPath();
      ctx.moveTo(cx - 56, cy - 8);
      ctx.lineTo(cx + 24, cy - 72);
      ctx.lineTo(cx + 104, cy - 8);
      ctx.closePath();
      ctx.fill();
      fillRoundRect(ctx, cx - 14, cy + 10, 24, 24, 6, '#FFE074');
      fillRoundRect(ctx, cx + 18, cy + 10, 24, 24, 6, '#FFE074');
      fillRoundRect(ctx, cx + 48, cy + 36, 26, 48, 12, '#FA7A5C');
      drawSparkle(ctx, cx - 150, cy - 76, 18, '#FFE07D');
      drawSparkle(ctx, cx + 124, cy - 118, 14, '#FFE07D');
    } else if (artKey === 'feast') {
      fillShadowRoundRect(ctx, cx - 140, cy - 12, 146, 122, 26, '#FFF2DF', 'rgba(180,110,70,0.12)', 20, 10);
      fillRoundRect(ctx, cx - 140, cy - 12, 146, 38, 18, '#FFFFFF');
      ctx.fillStyle = '#FA7A5C';
      ctx.beginPath();
      ctx.arc(cx - 66, cy - 28, 32, 0, Math.PI * 2);
      ctx.fill();
      fillShadowRoundRect(ctx, cx + 18, cy - 42, 128, 148, 30, '#FFF8EE', 'rgba(180,110,70,0.12)', 20, 10);
      ctx.fillStyle = '#E8C5A2';
      ctx.beginPath();
      ctx.ellipse(cx + 82, cy - 32, 48, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      drawMiniBadgeGlyph(ctx, 'heart', cx + 82, cy - 32, '#FA7A5C');
      drawSparkle(ctx, cx - 165, cy - 80, 16, '#F7B84F');
      drawSparkle(ctx, cx + 170, cy - 68, 14, '#FA7A5C');
    } else {
      fillShadowRoundRect(ctx, cx - 102, cy - 72, 184, 200, 56, '#FFFFFF', 'rgba(180,110,70,0.12)', 22, 12);
      fillRoundRect(ctx, cx - 64, cy - 106, 108, 44, 20, '#FFB592');
      const coinCols = ['#9EE5C6', '#9ECAFF', '#FFE28A', '#FFA896'];
      [[cx - 32, cy + 4], [cx + 22, cy + 16], [cx - 8, cy + 62], [cx + 36, cy + 72], [cx - 46, cy + 68]].forEach(([x, y], i) => {
        ctx.fillStyle = coinCols[i % coinCols.length];
        ctx.beginPath();
        ctx.arc(x, y, 28, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.fillStyle = '#FFDCC9';
      ctx.beginPath();
      ctx.arc(cx + 88, cy + 72, 54, 0, Math.PI * 2);
      ctx.fill();
      drawSparkle(ctx, cx - 148, cy - 34, 18, '#FA7A5C');
      drawSparkle(ctx, cx + 132, cy - 64, 16, '#F7B84F');
    }
    ctx.restore();
  }

  const maskedArtCache = new Map();

  function getFeatheredClayArt(artKey, img) {
    if (maskedArtCache.has(artKey)) return maskedArtCache.get(artKey);
    try {
      const sz = 476;
      const off = document.createElement('canvas');
      off.width = sz;
      off.height = sz;
      const octx = off.getContext('2d');
      if (!octx) return img;
      octx.imageSmoothingEnabled = true;
      octx.imageSmoothingQuality = 'high';
      octx.drawImage(img, 0, 0, sz, sz);

      octx.globalCompositeOperation = 'destination-in';
      const mask = octx.createRadialGradient(sz / 2, sz / 2, sz * 0.34, sz / 2, sz / 2, sz * 0.495);
      mask.addColorStop(0, 'rgba(255,255,255,1)');
      mask.addColorStop(0.75, 'rgba(255,255,255,0.92)');
      mask.addColorStop(1, 'rgba(255,255,255,0)');
      octx.fillStyle = mask;
      octx.fillRect(0, 0, sz, sz);
      maskedArtCache.set(artKey, off);
      return off;
    } catch (_) {
      return img;
    }
  }

  function drawClayArtwork(ctx, theme, x, y, w, h) {
    const entry = posterArtCache.get(theme.artKey);
    const size = Math.min(h, w);
    const dx = x + (w - size) / 2;
    const dy = y + (h - size) / 2;

    if (entry?.ready && entry.img) {
      const feathered = getFeatheredClayArt(theme.artKey, entry.img);
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(feathered, dx, dy, size, size);
      ctx.restore();
    } else {
      drawClayFallbackScene(ctx, theme.artKey, x + w / 2, y + h / 2 + 8);
    }
  }

  function drawWaxSeal(ctx, cx, cy, r, topText, subText) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.14);
    fillRoundRect(ctx, -r, -r, r * 2, r * 2, r, 'rgba(255, 240, 234, 0.92)', '#EA5E44', 3.5);
    fillRoundRect(ctx, -(r - 10), -(r - 10), (r - 10) * 2, (r - 10) * 2, r - 10, null, 'rgba(234, 94, 68, 0.45)', 1.6);
    ctx.fillStyle = '#EA5E44';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 26px ${POSTER_FONT}`;
    ctx.fillText(topText, 0, -14);
    ctx.font = `700 20px ${POSTER_FONT}`;
    ctx.fillText(subText, 0, 17);
    ctx.restore();
  }

  function drawBrandFooter(ctx, y, inviteCode) {
    fillRoundRect(ctx, 84, y - 22, 46, 46, 15, '#FA6552');
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 22px ${POSTER_FONT}`;
    ctx.fillText('77', 107, y + 2);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#221B18';
    ctx.font = `800 26px ${POSTER_FONT}`;
    ctx.fillText('77记账 · 把日子记在一起', 146, y + 1);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#8C8079';
    ctx.font = `600 22px ${POSTER_FONT}`;
    const rightTxt = ui.inviteWatermark && inviteCode
      ? `邀请码 ${inviteCode} · 互赠 7 天 VIP`
      : '每一笔日常都值得珍藏';
    ctx.fillText(rightTxt, POSTER_W - 84, y + 1);
  }

  /* Style 1: 「人设画报」 Polaroid 3D Clay Collector Card (1080 × 1440) */
  function drawPersonaPoster(ctx, data, hideAmounts) {
    const theme = resolvePosterTheme(data.persona);
    const bg = ctx.createLinearGradient(0, 0, POSTER_W, POSTER_H);
    bg.addColorStop(0, theme.bgStops[0]);
    bg.addColorStop(0.55, theme.bgStops[1]);
    bg.addColorStop(1, theme.bgStops[2]);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, POSTER_W, POSTER_H);

    const orb1 = ctx.createRadialGradient(930, 130, 10, 930, 130, 360);
    orb1.addColorStop(0, 'rgba(255, 160, 98, 0.24)');
    orb1.addColorStop(1, 'rgba(255, 160, 98, 0)');
    ctx.fillStyle = orb1;
    ctx.fillRect(540, 0, 540, 500);

    // Top Header Row
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    const pillLabel = `77记账 · ${data.year} ANNUAL STORY`;
    ctx.font = `700 22px ${POSTER_FONT}`;
    const pillW = ctx.measureText(pillLabel).width + 44;
    fillRoundRect(ctx, 82, 54, pillW, 44, 22, 'rgba(255,255,255,0.88)', 'rgba(234,94,68,0.18)', 1.5);
    ctx.fillStyle = '#EA5E44';
    ctx.fillText(pillLabel, 82 + pillW / 2, 77);

    ctx.textAlign = 'right';
    ctx.font = `900 84px ${POSTER_FONT}`;
    ctx.fillStyle = 'rgba(234, 94, 68, 0.14)';
    ctx.fillText(String(data.year), POSTER_W - 82, 78);

    // Polaroid Hero Sheet (76, 128, 928, 1152)
    const cxCard = 76;
    const cyCard = 128;
    const cwCard = POSTER_W - 152;
    const chCard = 1152;
    fillShadowRoundRect(ctx, cxCard, cyCard, cwCard, chCard, 48, '#FFFFFF', 'rgba(150, 96, 76, 0.16)', 42, 16);
    fillRoundRect(ctx, cxCard, cyCard, cwCard, chCard, 48, null, 'rgba(245, 226, 214, 0.9)', 2);

    // Inner Clay Art Showcase (114, 166, 852, 476)
    const sx = 114;
    const sy = 166;
    const sw = cwCard - 76;
    const sh = 476;
    ctx.save();
    roundRectPath(ctx, sx, sy, sw, sh, 36);
    ctx.fillStyle = theme.showcaseBg;
    ctx.fill();
    ctx.clip();

    const halo = ctx.createRadialGradient(sx + sw / 2, sy + sh / 2, 20, sx + sw / 2, sy + sh / 2, 340);
    halo.addColorStop(0, 'rgba(255,255,255,0.52)');
    halo.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sx, sy, sw, sh);

    drawClayArtwork(ctx, theme, sx, sy, sw, sh);

    drawSparkle(ctx, sx + 64, sy + 148, 14, 'rgba(255,255,255,0.88)');
    drawSparkle(ctx, sx + sw - 74, sy + 368, 16, 'rgba(255,255,255,0.9)');
    drawSparkle(ctx, sx + sw - 118, sy + 132, 10, 'rgba(250, 122, 92, 0.42)');
    ctx.restore();

    fillRoundRect(ctx, sx, sy, sw, sh, 36, null, 'rgba(255,255,255,0.75)', 2);

    // Frosted Badge & Serial Pills over Showcase Top Corners
    const p = data.persona || {};
    const badgeTxt = `✦ ${p.badge || '年度生活画像'}`;
    ctx.font = `700 22px ${POSTER_FONT}`;
    const bW = ctx.measureText(badgeTxt).width + 36;
    fillRoundRect(ctx, sx + 22, sy + 22, bW, 44, 22, 'rgba(255,255,255,0.90)');
    ctx.fillStyle = theme.badgeInk;
    ctx.textAlign = 'center';
    ctx.fillText(badgeTxt, sx + 22 + bW / 2, sy + 45);

    const memTxt = `${data.scopeLabel === '全部账本合并' ? '全平台' : truncateCanvasTextSimple(data.scopeLabel, 6)} · ${data.totalCount || 0} 笔记忆`;
    ctx.font = `600 21px ${POSTER_FONT}`;
    const mW = ctx.measureText(memTxt).width + 34;
    fillRoundRect(ctx, sx + sw - 22 - mW, sy + 22, mW, 44, 22, 'rgba(255,255,255,0.86)');
    ctx.fillStyle = '#5E534D';
    ctx.fillText(memTxt, sx + sw - 22 - mW / 2, sy + 45);

    // Editorial Persona Title with Marker Swipe
    const titleStr = String(p.title || '稳健长期主义者');
    ctx.font = `900 58px ${POSTER_FONT}`;
    const cleanTitle = truncateCanvasText(ctx, titleStr, sw - 90);
    const tW = ctx.measureText(cleanTitle).width;
    fillRoundRect(ctx, POSTER_W / 2 - tW / 2 - 22, 712, tW + 44, 24, 12, theme.swipeFill);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#221B18';
    ctx.fillText(cleanTitle, POSTER_W / 2, 712);
    drawSparkle(ctx, POSTER_W / 2 - tW / 2 - 36, 704, 13, '#FA7A5C');
    drawSparkle(ctx, POSTER_W / 2 + tW / 2 + 34, 718, 10, '#F2B43C');

    // Poetic Description
    ctx.font = `500 25px ${POSTER_FONT}`;
    ctx.fillStyle = '#5E534D';
    const descLines = wrapCanvasText(ctx, p.description || '在细碎日常里把生活过成自己喜欢的节奏。', sw - 40, 2);
    descLines.forEach((line, i) => ctx.fillText(line, POSTER_W / 2, (descLines.length === 1 ? 788 : 776) + i * 38));

    // 3 Macaron Lifestyle Sticker Pills
    const highlights = buildPositiveHighlights(data, hideAmounts);
    ctx.font = `700 22px ${POSTER_FONT}`;
    const pillSpecs = highlights.map(item => ({
      ...item,
      w: Math.ceil(ctx.measureText(item.text).width) + 64,
    }));
    const gap = 14;
    const totalRowW = pillSpecs.reduce((s, x) => s + x.w, 0) + gap * (pillSpecs.length - 1);

    const drawChip = (spec, x, y) => {
      fillRoundRect(ctx, x, y, spec.w, 48, 24, spec.bg);
      drawMiniBadgeGlyph(ctx, spec.kind, x + 24, y + 24, spec.ink);
      ctx.textAlign = 'left';
      ctx.font = `700 22px ${POSTER_FONT}`;
      ctx.fillStyle = spec.ink;
      ctx.fillText(spec.text, x + 42, y + 25);
    };

    if (totalRowW <= sw - 20) {
      let curX = POSTER_W / 2 - totalRowW / 2;
      pillSpecs.forEach(spec => {
        drawChip(spec, curX, 876);
        curX += spec.w + gap;
      });
    } else {
      const topW = pillSpecs[0].w + gap + pillSpecs[1].w;
      drawChip(pillSpecs[0], POSTER_W / 2 - topW / 2, 858);
      drawChip(pillSpecs[1], POSTER_W / 2 - topW / 2 + pillSpecs[0].w + gap, 858);
      drawChip(pillSpecs[2], POSTER_W / 2 - pillSpecs[2].w / 2, 918);
    }

    // Polaroid Perforation Divider with Side Dimples
    const divY = 994;
    ctx.save();
    ctx.setLineDash([10, 10]);
    ctx.strokeStyle = 'rgba(140, 128, 121, 0.24)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cxCard + 36, divY);
    ctx.lineTo(cxCard + cwCard - 36, divY);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.fillStyle = theme.bgStops[1];
    ctx.beginPath();
    ctx.arc(cxCard, divY, 18, -Math.PI / 2, Math.PI / 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cxCard + cwCard, divY, 18, Math.PI / 2, Math.PI * 1.5);
    ctx.fill();
    ctx.restore();

    // Bottom Signature Row
    const h = data.health || {};
    const topMerchant = (data.favorites?.topMerchants || [])[0] || null;
    ctx.textAlign = 'left';
    ctx.font = `600 23px ${POSTER_FONT}`;
    ctx.fillStyle = '#8C8079';
    ctx.fillText(hideAmounts ? '年度温柔足迹' : '年度美好投入', 124, 1058);

    const heroMetric = hideAmounts ? `${data.totalCount || 0} 笔生活印记` : fmtYuan(h.expenseCents);
    ctx.font = `900 54px ${POSTER_FONT}`;
    ctx.fillStyle = '#EA5E44';
    ctx.fillText(truncateCanvasText(ctx, heroMetric, 560), 124, 1120);

    const favSub = topMerchant
      ? `最常光顾 · ${truncateCanvasTextSimple(topMerchant.merchant, 11)}（${topMerchant.count}次）`
      : `温柔记录 · 共 ${data.totalCount || 0} 笔生活瞬间`;
    ctx.font = `600 24px ${POSTER_FONT}`;
    ctx.fillStyle = '#5E534D';
    ctx.fillText(truncateCanvasText(ctx, favSub, 560), 124, 1184);

    drawWaxSeal(ctx, 862, 1126, 68, String(data.year), '好好生活');

    // Bottom Poster Brand Footer
    drawBrandFooter(ctx, 1362, window.__ledgerReferralCode || '');
  }

  /* Style 2: 「生活小票」 Viral Scalloped Boutique Receipt (1080 × 1440) */
  function fillScallopedReceipt(ctx, x, y, w, h, teeth, notchY) {
    const step = w / teeth;
    const rTooth = step * 0.44;
    const notchR = 22;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let i = 0; i < teeth; i++) {
      const mx = x + (i + 0.5) * step;
      const ex = x + (i + 1) * step;
      ctx.quadraticCurveTo(mx, y - rTooth * 1.15, ex, y);
    }
    ctx.lineTo(x + w, notchY - notchR);
    ctx.arc(x + w, notchY, notchR, -Math.PI / 2, Math.PI / 2, true);
    ctx.lineTo(x + w, y + h);
    for (let i = teeth - 1; i >= 0; i--) {
      const mx = x + (i + 0.5) * step;
      const sx = x + i * step;
      ctx.quadraticCurveTo(mx, y + h + rTooth * 1.15, sx, y + h);
    }
    ctx.lineTo(x, notchY + notchR);
    ctx.arc(x, notchY, notchR, Math.PI / 2, -Math.PI / 2, true);
    ctx.closePath();

    ctx.shadowColor = 'rgba(148, 86, 66, 0.16)';
    ctx.shadowBlur = 40;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 14;
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.restore();
  }

  function drawReceiptCategoryGlyph(ctx, idx, cx, cy, color) {
    drawMiniBadgeGlyph(ctx, ['heart', 'star', 'leaf', 'sun'][idx % 4], cx, cy, color);
  }

  function drawReceiptPoster(ctx, data, hideAmounts) {
    const bg = ctx.createRadialGradient(540, 320, 80, 540, 680, 900);
    bg.addColorStop(0, '#FFF6EE');
    bg.addColorStop(0.55, '#FFEBE3');
    bg.addColorStop(1, '#FFE1D9');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, POSTER_W, POSTER_H);

    drawSparkle(ctx, 72, 190, 14, 'rgba(255,255,255,0.92)');
    drawSparkle(ctx, POSTER_W - 64, 340, 18, 'rgba(255,255,255,0.92)');
    drawSparkle(ctx, 58, 1080, 12, 'rgba(250,122,92,0.34)');

    const rx = 92;
    const ry = 82;
    const rw = POSTER_W - 184;
    const rh = 1236;
    const tearY = 1018;
    fillScallopedReceipt(ctx, rx, ry, rw, rh, 28, tearY);

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';

    // Receipt Masthead
    const shopTag = '77 LIFE MART · 年度生活便利店';
    ctx.font = `700 22px ${POSTER_FONT}`;
    const stW = ctx.measureText(shopTag).width + 44;
    fillRoundRect(ctx, POSTER_W / 2 - stW / 2, 134, stW, 42, 21, '#FFF0EA', 'rgba(250,118,92,0.28)', 1.2);
    ctx.fillStyle = '#D94F35';
    ctx.fillText(shopTag, POSTER_W / 2, 156);

    ctx.font = `900 48px ${POSTER_FONT}`;
    ctx.fillStyle = '#221B18';
    ctx.fillText(`${data.year} 年度快乐结账单`, POSTER_W / 2, 224);

    const p = data.persona || {};
    ctx.font = `600 22px ${POSTER_FONT}`;
    ctx.fillStyle = '#8C8079';
    ctx.fillText(`NO.${data.year}077   ·   持票人：${truncateCanvasTextSimple(p.title || '生活收藏家', 10)}`, POSTER_W / 2, 272);

    // Double Dashed Header Rule
    ctx.save();
    ctx.setLineDash([8, 8]);
    ctx.strokeStyle = 'rgba(140, 128, 121, 0.25)';
    ctx.lineWidth = 2;
    [308, 317].forEach(yy => {
      ctx.beginPath();
      ctx.moveTo(140, yy);
      ctx.lineTo(POSTER_W - 140, yy);
      ctx.stroke();
    });
    ctx.restore();

    // Itemized List Header
    ctx.font = `700 20px ${POSTER_FONT}`;
    ctx.fillStyle = '#8C8079';
    ctx.textAlign = 'left';
    ctx.fillText('ITEM · 美好去向', 142, 356);
    ctx.textAlign = 'right';
    ctx.fillText(hideAmounts ? 'SHARE · 偏爱占比' : 'AMOUNT · 心意投入', POSTER_W - 142, 356);

    // Prepare up to 4 item rows (topCategories, or fallback to topMerchants)
    const rawCats = Array.isArray(data.favorites?.topCategories) ? data.favorites.topCategories : [];
    const rawMerch = Array.isArray(data.favorites?.topMerchants) ? data.favorites.topMerchants : [];
    const items = (rawCats.length ? rawCats : rawMerch.map(x => ({
      name: x.merchant,
      count: x.count,
      amountCents: x.amountCents,
      sharePct: x.sharePct,
    }))).slice(0, 4);

    const orbBgs = ['#FFE4DE', '#FFF0C7', '#E0EFFF', '#DCF5EA'];
    const orbInks = ['#C84B36', '#965F14', '#2F69A6', '#237855'];

    if (items.length) {
      items.forEach((item, idx) => {
        const rowY = 424 + idx * 78;
        fillRoundRect(ctx, 142, rowY - 22, 44, 44, 22, orbBgs[idx % orbBgs.length]);
        drawReceiptCategoryGlyph(ctx, idx, 164, rowY, orbInks[idx % orbInks.length]);

        ctx.textAlign = 'left';
        ctx.font = `700 28px ${POSTER_FONT}`;
        ctx.fillStyle = '#221B18';
        const nameTxt = truncateCanvasText(ctx, item.name || '日常消费', 250);
        ctx.fillText(nameTxt, 202, rowY);
        const nameW = ctx.measureText(nameTxt).width;

        const cntTxt = `×${item.count || 1}`;
        ctx.font = `700 20px ${POSTER_FONT}`;
        const cntW = ctx.measureText(cntTxt).width + 22;
        fillRoundRect(ctx, 214 + nameW, rowY - 15, cntW, 30, 15, '#F7F4F1');
        ctx.fillStyle = '#8C8079';
        ctx.textAlign = 'center';
        ctx.fillText(cntTxt, 214 + nameW + cntW / 2, rowY);

        const rightTxt = hideAmounts ? `${item.sharePct}%` : fmtYuan(item.amountCents);
        ctx.textAlign = 'right';
        ctx.font = `800 28px ${POSTER_FONT}`;
        ctx.fillStyle = idx === 0 ? '#EA5E44' : '#221B18';
        ctx.fillText(rightTxt, POSTER_W - 142, rowY);
        const rightW = ctx.measureText(rightTxt).width;

        // Crisp dotted leader between left badge and right value
        const dotStart = 214 + nameW + cntW + 18;
        const dotEnd = POSTER_W - 142 - rightW - 18;
        if (dotEnd - dotStart > 28) {
          ctx.fillStyle = 'rgba(140, 128, 121, 0.35)';
          for (let dx = dotStart; dx < dotEnd; dx += 14) {
            ctx.beginPath();
            ctx.arc(dx, rowY + 1, 2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      });
    } else {
      ctx.textAlign = 'center';
      ctx.font = `600 26px ${POSTER_FONT}`;
      ctx.fillStyle = '#8C8079';
      ctx.fillText(`今年共留下 ${data.totalCount || 0} 份日常收支回忆`, POSTER_W / 2, 520);
    }

    // Curated Warm Memory Note Box (y = 752..972)
    fillRoundRect(ctx, 140, 752, POSTER_W - 280, 222, 26, '#FFF7F3', 'rgba(250, 118, 92, 0.16)', 1.5);
    const h = data.health || {};
    const m = data.moments || {};
    const topMerch = rawMerch[0] || null;
    const sr = h.savingsRatePct != null ? Number(h.savingsRatePct) : null;

    const noteRows = [
      {
        tag: '年度常驻',
        bg: '#FFE4DE',
        ink: '#C84B36',
        text: topMerch
          ? `${truncateCanvasTextSimple(topMerch.merchant, 10)} · 全年打卡 ${topMerch.count} 次`
          : `${data.scopeLabel} · 共收支 ${data.totalCount || 0} 笔`,
      },
      {
        tag: '心动时刻',
        bg: '#EFE6FF',
        ink: '#6C48A3',
        text: m.latestNight
          ? `深夜 ${m.latestNight.dateText} ${m.latestNight.timeText} · ${truncateCanvasTextSimple(m.latestNight.merchant, 10)}`
          : (m.earliestMorning
            ? `清晨 ${m.earliestMorning.dateText} ${m.earliestMorning.timeText} · ${truncateCanvasTextSimple(m.earliestMorning.merchant, 10)}`
            : (m.peakMonth ? `${m.peakMonth.month}月最热忱 · 热爱生活不停步` : '平凡的每一天都在发光')),
      },
      {
        tag: '清醒勋章',
        bg: '#DCF5EA',
        ink: '#237855',
        text: Number(h.coolingAbandonedCount || 0) > 0
          ? `冷静期理性拔草 ${h.coolingAbandonedCount} 次 · 守住本心`
          : (sr !== null && sr >= 15
            ? `年度储蓄率达 ${sr}% · 稳稳掌控生活节奏`
            : `全年共有 ${m.zeroSpendDays || 0} 天保持零消费清醒`),
      },
    ];

    noteRows.forEach((row, idx) => {
      const ny = 804 + idx * 60;
      fillRoundRect(ctx, 170, ny - 18, 114, 36, 18, row.bg);
      ctx.textAlign = 'center';
      ctx.font = `700 20px ${POSTER_FONT}`;
      ctx.fillStyle = row.ink;
      ctx.fillText(row.tag, 227, ny);

      ctx.textAlign = 'left';
      ctx.font = `600 24px ${POSTER_FONT}`;
      ctx.fillStyle = '#3C322D';
      ctx.fillText(truncateCanvasText(ctx, row.text, POSTER_W - 470), 302, ny);
    });

    // Tear-off Perforation Line with Scissors Icon
    ctx.save();
    ctx.setLineDash([10, 10]);
    ctx.strokeStyle = 'rgba(140, 128, 121, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(132, tearY);
    ctx.lineTo(POSTER_W - 132, tearY);
    ctx.stroke();
    ctx.restore();

    // Stub Totals
    ctx.textAlign = 'left';
    ctx.font = `800 26px ${POSTER_FONT}`;
    ctx.fillStyle = '#221B18';
    ctx.fillText('TOTAL · 年度快乐总额', 142, 1072);
    ctx.font = `500 22px ${POSTER_FONT}`;
    ctx.fillStyle = '#8C8079';
    ctx.fillText(`共 ${data.totalCount || 0} 笔热气腾腾的日常`, 142, 1112);

    ctx.textAlign = 'right';
    ctx.font = `900 54px ${POSTER_FONT}`;
    ctx.fillStyle = '#EA5E44';
    const stubAmt = hideAmounts ? `${data.totalCount || 0} 笔满载` : fmtYuan(h.expenseCents);
    ctx.fillText(truncateCanvasText(ctx, stubAmt, 390), POSTER_W - 142, 1090);

    // Deterministic Vector Barcode
    const barSeed = [3, 1, 2, 1, 4, 2, 1, 3, 2, 1, 1, 3, 2, 4, 1, 2, 1, 3, 1, 2, 3, 1, 2, 1, 4, 2, 1, 2, 3, 1, 2, 1, 3, 2];
    let bx = 144;
    const by = 1158;
    ctx.fillStyle = '#362A25';
    barSeed.forEach((w, idx) => {
      if (bx > 640) return;
      const drawW = w * 3.8;
      if (idx % 2 === 0) ctx.fillRect(bx, by, drawW, 56);
      bx += drawW + (idx % 3 === 0 ? 6 : 4.5);
    });
    ctx.textAlign = 'left';
    ctx.font = `600 18px ${POSTER_FONT}`;
    ctx.fillStyle = '#8C8079';
    ctx.fillText(`* 77-LEDGER-${data.year}-GOOD-VIBES *`, 144, 1240);

    // Overlapping Rubber Approval Stamp
    ctx.save();
    ctx.translate(824, 1206);
    ctx.rotate(-0.14);
    fillRoundRect(ctx, -96, -42, 192, 84, 18, 'rgba(255, 240, 234, 0.90)', '#EA5E44', 3);
    fillRoundRect(ctx, -88, -34, 176, 68, 12, null, 'rgba(234, 94, 68, 0.45)', 1.4);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#EA5E44';
    ctx.font = `800 22px ${POSTER_FONT}`;
    ctx.fillText('准予快乐', 0, -10);
    ctx.font = `700 18px ${POSTER_FONT}`;
    ctx.fillText('万事顺遂', 0, 16);
    ctx.restore();

    // Receipt Outer Margin Footer
    ctx.textAlign = 'center';
    ctx.font = `600 23px ${POSTER_FONT}`;
    ctx.fillStyle = '#78665E';
    const inviteCode = window.__ledgerReferralCode || '';
    const footNote = ui.inviteWatermark && inviteCode
      ? `77记账 · 邀请码 ${inviteCode}（互赠 7 天 VIP）`
      : '77记账 · 把喜欢的日子，一笔一笔攒起来';
    ctx.fillText(footNote, POSTER_W / 2, 1384);
  }

  /* Style 3: 「节律封面」 Cream-Peach Editorial Cover & Skyline Art (1080 × 1440) */
  function drawMagazinePoster(ctx, data, hideAmounts) {
    const bg = ctx.createLinearGradient(0, 0, POSTER_W, POSTER_H);
    bg.addColorStop(0, '#FFFDF9');
    bg.addColorStop(0.55, '#FFF5EE');
    bg.addColorStop(1, '#FFEBE4');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, POSTER_W, POSTER_H);

    const glowTR = ctx.createRadialGradient(920, 140, 20, 920, 140, 400);
    glowTR.addColorStop(0, 'rgba(255, 160, 98, 0.22)');
    glowTR.addColorStop(1, 'rgba(255, 160, 98, 0)');
    ctx.fillStyle = glowTR;
    ctx.fillRect(520, 0, 560, 540);

    fillRoundRect(ctx, 36, 36, POSTER_W - 72, POSTER_H - 72, 42, null, 'rgba(250, 122, 92, 0.16)', 2);

    ctx.textBaseline = 'middle';

    // Top Masthead Bar
    ctx.textAlign = 'left';
    ctx.font = `800 24px ${POSTER_FONT}`;
    ctx.fillStyle = '#EA5E44';
    ctx.fillText(`ISSUE ${data.year} · 年度生活志`, 82, 96);

    const scopeLabel = data.scopeLabel === '全部账本合并' ? '全平台生活轨迹' : (data.scopeLabel || '当前账本');
    ctx.font = `700 21px ${POSTER_FONT}`;
    const sW = ctx.measureText(scopeLabel).width + 38;
    fillRoundRect(ctx, POSTER_W - 82 - sW, 74, sW, 42, 21, '#FFF0EA', 'rgba(250,118,92,0.24)', 1.2);
    ctx.fillStyle = '#C84B36';
    ctx.textAlign = 'center';
    ctx.fillText(scopeLabel, POSTER_W - 82 - sW / 2, 96);

    // Giant Coral Year + Right Editorial Persona Lockup
    const yearGrad = ctx.createLinearGradient(82, 150, 380, 290);
    yearGrad.addColorStop(0, '#FFA062');
    yearGrad.addColorStop(1, '#FA6552');
    ctx.textAlign = 'left';
    ctx.font = `900 124px ${POSTER_FONT}`;
    ctx.fillStyle = yearGrad;
    ctx.fillText(String(data.year), 80, 218);

    const p = data.persona || {};
    const theme = resolvePosterTheme(p);
    const pBadge = `✦ ${p.badge || '年度生活节律'}`;
    ctx.font = `700 21px ${POSTER_FONT}`;
    const pbW = ctx.measureText(pBadge).width + 34;
    fillRoundRect(ctx, 418, 150, pbW, 40, 20, theme.badgeBg);
    ctx.fillStyle = theme.badgeInk;
    ctx.textAlign = 'center';
    ctx.fillText(pBadge, 418 + pbW / 2, 171);

    ctx.textAlign = 'left';
    ctx.font = `900 46px ${POSTER_FONT}`;
    ctx.fillStyle = '#221B18';
    ctx.fillText(truncateCanvasText(ctx, p.title || '稳健长期主义者', 575), 418, 224);

    ctx.font = `500 25px ${POSTER_FONT}`;
    ctx.fillStyle = '#5E534D';
    const deckLines = wrapCanvasText(ctx, p.description || '在日升月落里，记录属于自己的生活节奏。', POSTER_W - 168, 2);
    deckLines.forEach((line, i) => ctx.fillText(line, 82, 310 + i * 36));

    // Sculptural 12-Month Skyline Card (80, 388, 920, 376)
    fillShadowRoundRect(ctx, 80, 388, POSTER_W - 160, 376, 36, '#FFFFFF', 'rgba(150, 96, 76, 0.12)', 30, 10);
    ctx.textAlign = 'left';
    ctx.font = `800 30px ${POSTER_FONT}`;
    ctx.fillStyle = '#221B18';
    ctx.fillText('四季生活温度计', 120, 442);

    const m = data.moments || {};
    const peakM = m.peakMonth?.month || 0;
    const frugalM = m.frugalMonth?.month || 0;
    const skyTag = peakM ? `${peakM}月最尽兴` : `全年 ${data.totalCount || 0} 笔`;
    ctx.font = `700 22px ${POSTER_FONT}`;
    const skyW = ctx.measureText(skyTag).width + 36;
    fillRoundRect(ctx, POSTER_W - 120 - skyW, 422, skyW, 40, 20, '#FFF0EA');
    ctx.fillStyle = '#EA5E44';
    ctx.textAlign = 'center';
    ctx.fillText(skyTag, POSTER_W - 120 - skyW / 2, 443);

    const series = Array.isArray(data.monthlySeries) ? data.monthlySeries : [];
    const maxExp = Math.max(1, ...series.map(s => Number(s.expenseCents || 0)));
    const barGap = 16;
    const barsTotalW = POSTER_W - 240;
    const barW = (barsTotalW - barGap * 11) / 12;

    for (let i = 0; i < 12; i++) {
      const point = series[i] || { month: i + 1, expenseCents: 0 };
      const exp = Number(point.expenseCents || 0);
      const bx = 120 + i * (barW + barGap);
      fillRoundRect(ctx, bx, 492, barW, 192, barW / 2, '#F5EFEA');

      if (exp > 0) {
        const fh = Math.max(barW, Math.round((exp * 182) / maxExp));
        let fillStyle = '#FFB69A';
        if (point.month === peakM) {
          const gBar = ctx.createLinearGradient(bx, 680 - fh, bx, 680);
          gBar.addColorStop(0, '#FFA062');
          gBar.addColorStop(1, '#FA6552');
          fillStyle = gBar;
        } else if (point.month === frugalM && frugalM !== peakM) {
          fillStyle = '#45B889';
        }
        fillRoundRect(ctx, bx + 4, 680 - fh, barW - 8, fh, (barW - 8) / 2, fillStyle);
      } else {
        ctx.fillStyle = '#DED5CD';
        ctx.beginPath();
        ctx.arc(bx + barW / 2, 660, 6, 0, Math.PI * 2);
        ctx.fill();
      }

      if (point.month === peakM) {
        fillRoundRect(ctx, bx + barW / 2 - 18, 704, 36, 32, 16, '#EA5E44');
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 20px ${POSTER_FONT}`;
      } else {
        ctx.fillStyle = '#8C8079';
        ctx.font = `600 20px ${POSTER_FONT}`;
      }
      ctx.textAlign = 'center';
      ctx.fillText(String(point.month), bx + barW / 2, 720);
    }

    // Asymmetric Bento Duo (y = 794..1270)
    const cats = (data.favorites?.topCategories || []).slice(0, 3);
    const merch = (data.favorites?.topMerchants || []).slice(0, 3);
    const bList = cats.length ? cats : merch.map(x => ({ name: x.merchant, amountCents: x.amountCents, sharePct: x.sharePct }));

    // Left Card: Top Passions (x=80, y=794, w=446, h=476)
    fillShadowRoundRect(ctx, 80, 794, 446, 476, 36, '#FFFFFF', 'rgba(150, 96, 76, 0.12)', 30, 10);
    ctx.textAlign = 'left';
    ctx.font = `800 21px ${POSTER_FONT}`;
    ctx.fillStyle = '#EA5E44';
    ctx.fillText('TOP PASSIONS · 头号偏爱', 118, 846);

    const top1 = bList[0] || null;
    ctx.font = `900 48px ${POSTER_FONT}`;
    ctx.fillStyle = '#221B18';
    ctx.fillText(truncateCanvasText(ctx, top1 ? top1.name : '从容日常', 370), 118, 912);

    ctx.font = `600 23px ${POSTER_FONT}`;
    ctx.fillStyle = '#8C8079';
    ctx.fillText(top1 ? `占据全年支出的 ${top1.sharePct}%` : `共记下 ${data.totalCount || 0} 份点滴`, 118, 960);

    // Stacked Proportion Pill Bar
    const barTotalW = 370;
    fillRoundRect(ctx, 118, 1004, barTotalW, 18, 9, '#F2ECE7');
    if (bList.length) {
      let curX = 118;
      const sumShare = bList.reduce((acc, item) => acc + Math.max(10, Number(item.sharePct || 0)), 0);
      bList.forEach((item, idx) => {
        const segW = idx === bList.length - 1
          ? Math.max(18, 118 + barTotalW - curX)
          : Math.round((Math.max(10, Number(item.sharePct || 0)) / sumShare) * barTotalW);
        fillRoundRect(ctx, curX, 1004, Math.max(14, segW - 4), 18, 9, TONE_PALETTE[idx % TONE_PALETTE.length]);
        curX += segW;
      });
    }

    bList.forEach((item, idx) => {
      const ly = 1074 + idx * 64;
      ctx.fillStyle = TONE_PALETTE[idx % TONE_PALETTE.length];
      ctx.beginPath();
      ctx.arc(128, ly, 8, 0, Math.PI * 2);
      ctx.fill();

      ctx.textAlign = 'left';
      ctx.font = `700 25px ${POSTER_FONT}`;
      ctx.fillStyle = '#221B18';
      ctx.fillText(truncateCanvasText(ctx, item.name, 165), 150, ly);

      ctx.textAlign = 'right';
      ctx.font = `600 23px ${POSTER_FONT}`;
      ctx.fillStyle = '#5E534D';
      const rightTxt = hideAmounts ? `${item.sharePct}%` : fmtYuan(item.amountCents);
      ctx.fillText(rightTxt, 488, ly);
    });

    // Right Top Card: Annual Joy (x=554, y=794, w=446, h=226)
    const peachGrad = ctx.createLinearGradient(554, 794, 1000, 1020);
    peachGrad.addColorStop(0, '#FFF3EB');
    peachGrad.addColorStop(1, '#FFE6DF');
    fillShadowRoundRect(ctx, 554, 794, 446, 226, 34, peachGrad, 'rgba(234, 94, 68, 0.12)', 24, 8);
    ctx.textAlign = 'left';
    ctx.font = `800 21px ${POSTER_FONT}`;
    ctx.fillStyle = '#C84B36';
    ctx.fillText(hideAmounts ? 'ANNUAL FOOTPRINT · 足迹' : 'ANNUAL JOY · 美好投入', 592, 846);

    const h = data.health || {};
    const topMerch = (data.favorites?.topMerchants || [])[0] || null;
    ctx.font = `900 50px ${POSTER_FONT}`;
    ctx.fillStyle = '#EA5E44';
    ctx.fillText(truncateCanvasText(ctx, hideAmounts ? `${data.totalCount || 0} 笔印记` : fmtYuan(h.expenseCents), 372), 592, 912);

    ctx.font = `600 23px ${POSTER_FONT}`;
    ctx.fillStyle = '#5E534D';
    const joySub = topMerch ? `最常前往 ${truncateCanvasTextSimple(topMerch.merchant, 10)}` : `每一笔都有迹可循`;
    ctx.fillText(joySub, 592, 972);

    // Right Bottom Card: Positive Rhythm / Savings (x=554, y=1044, w=446, h=226)
    fillShadowRoundRect(ctx, 554, 1044, 446, 226, 34, '#EBF9F2', 'rgba(35, 120, 85, 0.10)', 24, 8);
    const sr = h.savingsRatePct != null ? Number(h.savingsRatePct) : null;
    const useSavings = sr !== null && Number.isFinite(sr) && sr >= 15;
    ctx.font = `800 21px ${POSTER_FONT}`;
    ctx.fillStyle = '#237855';
    ctx.fillText(useSavings ? 'SAVINGS RATE · 年度蓄能' : 'SELF RHYTHM · 自在留白', 592, 1096);

    ctx.font = `900 52px ${POSTER_FONT}`;
    ctx.fillStyle = '#1E6E4C';
    ctx.fillText(useSavings ? `${sr}%` : `${m.zeroSpendDays || 0} 天`, 592, 1162);

    ctx.font = `600 23px ${POSTER_FONT}`;
    ctx.fillStyle = '#3A7D60';
    ctx.fillText(useSavings ? '理性储蓄，底气愈发充盈' : '全年零消费清醒自在日', 592, 1220);

    drawBrandFooter(ctx, 1346, window.__ledgerReferralCode || '');
  }

  function drawAnnualPosterCanvas(canvas, data, hideAmounts, styleKey = ui.posterStyle) {
    canvas.width = POSTER_W;
    canvas.height = POSTER_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (styleKey === 'receipt') {
      drawReceiptPoster(ctx, data, hideAmounts);
    } else if (styleKey === 'magazine') {
      drawMagazinePoster(ctx, data, hideAmounts);
    } else {
      drawPersonaPoster(ctx, data, hideAmounts);
    }
  }

  function openPosterSheet(initialStyle) {
    const data = ui.data;
    if (!data || !data.hasRecords || typeof window.showSheet !== 'function') return;
    if (POSTER_STYLES.some(s => s.key === initialStyle)) {
      ui.posterStyle = initialStyle;
    }
    let hideAmounts = ui.privacy;

    const styleTabsHtml = POSTER_STYLES.map(st => `
      <button type="button" data-ab-poster-style="${st.key}" aria-pressed="${ui.posterStyle === st.key ? 'true' : 'false'}">
        ${posterStyleIconSvg(st.key)}
        <span>${st.label}${st.key === 'magazine' && !window.LedgerVip?.isActive?.() ? '<i class="ab-vip-micro">VIP</i>' : ''}</span>
      </button>`).join('');

    window.showSheet(
      '年度账单故事卡',
      `<div class="ab-poster-body">
        <div class="ab-poster-styles" role="group" aria-label="选择故事卡风格">${styleTabsHtml}</div>
        <div class="ab-poster-stage" id="ab-poster-stage">
          <canvas id="ab-poster-canvas" class="ab-poster-canvas" width="${POSTER_W}" height="${POSTER_H}" aria-label="${esc(data.year)}年度账单故事卡预览"></canvas>
        </div>
        <div class="ab-poster-priv-bar">
          <div class="ab-poster-switch" role="group" aria-label="晒单金额隐私模式">
            <button type="button" data-ab-poster-priv="hide" aria-pressed="${hideAmounts ? 'true' : 'false'}">隐去金额 · 推荐</button>
            <button type="button" data-ab-poster-priv="show" aria-pressed="${!hideAmounts ? 'true' : 'false'}">展示金额</button>
          </div>
          <p class="ab-poster-tip" id="ab-poster-tip"></p>
        </div>
        <div class="ab-poster-actions">
          <button type="button" class="ab-poster-btn-sec" id="ab-poster-save">保存到相册</button>
          <button type="button" class="ab-poster-btn-pri" id="ab-poster-share">分享故事卡</button>
        </div>
      </div>`,
      'cfo-poster'
    );

    const canvas = el('ab-poster-canvas');
    const tip = el('ab-poster-tip');
    const stage = el('ab-poster-stage');

    const repaint = () => {
      if (canvas) drawAnnualPosterCanvas(canvas, data, hideAmounts, ui.posterStyle);
      document.querySelectorAll('[data-ab-poster-style]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.abPosterStyle === ui.posterStyle));
      });
      document.querySelectorAll('[data-ab-open-style]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.abOpenStyle === ui.posterStyle));
      });
      document.querySelectorAll('[data-ab-poster-priv]').forEach(btn => {
        btn.setAttribute('aria-pressed', String((btn.dataset.abPosterPriv === 'hide') === hideAmounts));
      });
      if (tip) {
        tip.textContent = hideAmounts ? '已隐去金额 · 可安心晒单' : '含真实金额 · 适合留档';
      }
    };

    ensurePosterArtLoaded(repaint);
    repaint();

    document.querySelectorAll('[data-ab-poster-style]').forEach(btn => {
      btn.onclick = () => {
        const nextStyle = btn.dataset.abPosterStyle;
        if (!nextStyle || nextStyle === ui.posterStyle) return;
        ui.posterStyle = nextStyle;
        if (typeof remember === 'function') remember();
        repaint();
      };
    });

    if (stage) {
      let touchX = 0;
      stage.addEventListener('touchstart', e => {
        touchX = e.changedTouches?.[0]?.clientX || 0;
      }, { passive: true });
      stage.addEventListener('touchend', e => {
        const endX = e.changedTouches?.[0]?.clientX || 0;
        const delta = endX - touchX;
        if (Math.abs(delta) < 36) return;
        const idx = POSTER_STYLES.findIndex(s => s.key === ui.posterStyle);
        const nextIdx = (idx + (delta < 0 ? 1 : POSTER_STYLES.length - 1)) % POSTER_STYLES.length;
        ui.posterStyle = POSTER_STYLES[nextIdx].key;
        if (typeof remember === 'function') remember();
        repaint();
      }, { passive: true });
    }

    document.querySelectorAll('[data-ab-poster-priv]').forEach(btn => {
      btn.onclick = () => {
        const nextHide = btn.dataset.abPosterPriv === 'hide';
        if (nextHide === hideAmounts) return;
        hideAmounts = nextHide;
        ui.privacy = nextHide;
        renderPage();
        if (typeof remember === 'function') remember();
        repaint();
      };
    });

    const exportAction = mode => {
      let dataUrl = '';
      try {
        dataUrl = canvas.toDataURL('image/png');
      } catch (_) {
        toast('生成海报图片失败，请重试');
        return;
      }
      const b = nativeBridge();
      if (!b || typeof b.exportPosterCard !== 'function') {
        toast('请在 Android 应用中保存或分享海报');
        return;
      }
      try {
        const res = JSON.parse(b.exportPosterCard(JSON.stringify({
          mode,
          tag: `wrapped-${data.year}-${ui.posterStyle}-${hideAmounts ? 'safe' : 'full'}`,
          vipStationery: ui.posterStyle === 'magazine',
          base64Png: dataUrl,
        })));
        if (res?.vipRequired) {
          window.LedgerVip?.openPaywallSheet?.({
            perk: 'poster_stationery',
            previewNote: '「人设画报」与「生活小票」全员免费；解锁 VIP 即可导出当前「节律封面」年度典藏杂志版信笺。',
            onUnlocked: () => exportAction(mode),
            origin: 'annual-bill',
          });
          return;
        }
        if (res?.ok) {
          toast(mode === 'save' ? '已保存到系统相册 · 77记账' : '正在调起系统分享');
        } else {
          toast(res?.error || '海报导出失败');
        }
      } catch (_) {
        toast('海报导出失败，请稍后重试');
      }
    };

    const saveBtn = el('ab-poster-save');
    const shareBtn = el('ab-poster-share');
    if (saveBtn) saveBtn.onclick = () => exportAction('save');
    if (shareBtn) shareBtn.onclick = () => exportAction('share');
  }

  /* ==================== Page Lifecycle (Open / Back / Refresh / Restore) ==================== */
  function open(targetYear = null, trigger = null) {
    const screen = el('annual-bill');
    if (!screen) return false;
    bindChrome();
    ensurePosterArtLoaded();

    const prevPage = typeof page === 'string' ? page : 'home';
    if (prevPage && prevPage !== 'annual-bill') {
      ui.returnPage = prevPage;
      ui.returnTriggerSelector = rememberTriggerSelector(trigger);
    }

    const parsedYear = Number(targetYear);
    if (Number.isInteger(parsedYear) && parsedYear >= 2000 && parsedYear <= 2100) {
      ui.year = parsedYear;
    } else if (typeof window.month === 'string' && /^\d{4}-\d{2}$/.test(window.month)) {
      ui.year = Number(window.month.slice(0, 4)) || currentRealYear();
    } else {
      ui.year = currentRealYear();
    }
    ui.selectedMonth = 0;

    if (typeof go === 'function' && prevPage !== 'annual-bill') {
      go('annual-bill', null, false);
    }
    const ok = loadAndRender();
    screen.scrollTop = 0;
    el('annual-bill-title')?.focus({ preventScroll: true });
    if (typeof remember === 'function') remember();
    return ok;
  }

  function back() {
    if (el('sheet')?.open) {
      window.closeSheet?.();
      return true;
    }
    const dest = ui.returnPage && ui.returnPage !== 'annual-bill' ? ui.returnPage : 'stats';
    const sel = ui.returnTriggerSelector;
    if (typeof go === 'function') go(dest, null, false);
    if (sel) {
      const target = el(dest)?.querySelector(sel) || document.querySelector(sel);
      target?.focus?.({ preventScroll: true });
    }
    return true;
  }

  function refresh() {
    if (typeof page === 'string' && page === 'annual-bill' && el('annual-bill')) {
      return loadAndRender();
    }
    return false;
  }

  function state() {
    return {
      year: ui.year,
      allBooks: ui.allBooks,
      privacy: ui.privacy,
      inviteWatermark: ui.inviteWatermark,
      posterStyle: ui.posterStyle,
      selectedMonth: ui.selectedMonth,
      returnPage: ui.returnPage,
      returnTriggerSelector: ui.returnTriggerSelector,
    };
  }

  function restore(saved) {
    if (!el('annual-bill')) return;
    bindChrome();
    ensurePosterArtLoaded();
    const y = Number(saved?.year);
    ui.year = Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : currentRealYear();
    ui.allBooks = saved?.allBooks !== undefined ? Boolean(saved.allBooks) : true;
    ui.privacy = Boolean(saved?.privacy);
    ui.inviteWatermark = Boolean(saved?.inviteWatermark);
    ui.posterStyle = POSTER_STYLES.some(s => s.key === saved?.posterStyle) ? saved.posterStyle : 'persona';
    ui.selectedMonth = Number(saved?.selectedMonth || 0);
    ui.returnPage = saved?.returnPage && saved.returnPage !== 'annual-bill' ? saved.returnPage : 'stats';
    ui.returnTriggerSelector = typeof saved?.returnTriggerSelector === 'string' ? saved.returnTriggerSelector : '';
    if (typeof go === 'function') go('annual-bill', null, false);
    loadAndRender();
  }

  return {
    open,
    back,
    refresh,
    state,
    restore,
    openPosterSheet,
  };
})();
