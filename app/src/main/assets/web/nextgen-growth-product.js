'use strict';

(() => {
  const FX_STORAGE_KEY = 'ledger.fxOverrides.v2';
  const SUPPORTED_FX = ['USDT', 'USDC', 'BTC', 'ETH', 'BNB', 'SOL', 'TRX', 'DOGE', 'TON', 'XRP', 'USD', 'HKD', 'JPY', 'EUR', 'GBP', 'SGD', 'AUD', 'CAD'];
  const DEFAULT_FX_RATES = {
    USDT: 7.24,
    USDC: 7.24,
    BTC: 420000,
    ETH: 13500,
    BNB: 3800,
    SOL: 650,
    TRX: 1.60,
    DOGE: 1.25,
    TON: 28,
    XRP: 12,
    USD: 7.24,
    HKD: 0.93,
    JPY: 0.048,
    EUR: 7.85,
    GBP: 9.15,
    SGD: 5.4,
    AUD: 4.7,
    CAD: 5.15,
  };

  const state = {
    rafId: 0,
    pending: new Set(),
    wrappedData: null,
    wrappedScene: 0,
    wrappedPrivacy: false,
    wrappedInviteWatermark: false,
    wrappedYear: new Date().getFullYear(),
    wrappedAllBooks: true,
    advSearchInitQuery: '',
    merchantBaseline: '',
    smartDebounce: 0,
    lastSmartPreview: null,
    smartBatchSelected: new Set(),
    smartLastRawText: '',
    coolingItems: [],
    templatesCache: null,
  };

  function el(id) {
    return document.getElementById(id);
  }

  function nativeBridge() {
    return window.LedgerNative || null;
  }

  function esc(val) {
    if (typeof window.escapeText === 'function') return window.escapeText(val);
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtMoney(cents) {
    if (typeof window.money === 'function') return window.money(cents);
    return (Number(cents || 0) / 100).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  function fmtYuan(cents) {
    const num = Number(cents || 0);
    return `${num < 0 ? '-' : ''}¥${fmtMoney(Math.abs(num))}`;
  }

  function toast(msg) {
    if (typeof window.notify === 'function') {
      window.notify(msg);
    }
  }

  function loadCustomFxRates() {
    if (window.LedgerLiveFx?.effectiveRates) {
      return window.LedgerLiveFx.effectiveRates();
    }
    const out = { ...DEFAULT_FX_RATES };
    try {
      const saved = JSON.parse(localStorage.getItem(FX_STORAGE_KEY) || '{}');
      for (const k of SUPPORTED_FX) {
        const num = Number(saved[k]);
        if (Number.isFinite(num) && num > 0 && num <= 100_000_000) out[k] = num;
      }
    } catch (_) {}
    return out;
  }

  function saveCustomFxRate(code, rate) {
    const num = Number(rate);
    if (!SUPPORTED_FX.includes(code) || !Number.isFinite(num) || num <= 0 || num > 100_000_000) return;
    if (window.LedgerLiveFx?.setOverride) {
      window.LedgerLiveFx.setOverride(code, num);
      return;
    }
    try {
      const current = JSON.parse(localStorage.getItem(FX_STORAGE_KEY) || '{}');
      current[code] = num;
      localStorage.setItem(FX_STORAGE_KEY, JSON.stringify(current));
    } catch (_) {}
  }

  function activeYearMonth() {
    for (const selector of ['#plan-month-value', '#month-label', '.home-month']) {
      const txt = (document.querySelector(selector)?.textContent || '').trim();
      const m = txt.match(/(\d{4})\D+(\d{1,2})/);
      if (m) return `${m[1]}-${String(Number(m[2])).padStart(2, '0')}`;
    }
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  function scheduleSync(flag) {
    state.pending.add(flag);
    if (state.rafId) return;
    state.rafId = requestAnimationFrame(() => {
      const flags = new Set(state.pending);
      state.pending.clear();
      state.rafId = 0;
      if (flags.has('all') || flags.has('search')) mountSearchFilterTrigger();
      if (flags.has('all') || flags.has('stats') || flags.has('review')) mountWrappedEntries();
      if (flags.has('all') || flags.has('manual')) syncManualQuickBar();
      if (flags.has('all') || flags.has('plans')) syncPlansSentinelAndCooling();
      if (flags.has('all') || flags.has('vip')) syncVipValueReportCards();
      if (flags.has('all') || flags.has('record')) syncPayeeAliasOptIn();
      if (flags.has('all') || flags.has('rules')) injectAliasTabInRulesSheet();
    });
  }

  function callNativeJson(method, ...args) {
    const bridge = nativeBridge();
    if (!bridge || typeof bridge[method] !== 'function') return null;
    try {
      return JSON.parse(bridge[method](...args));
    } catch (_) {
      return { ok: false, error: '操作读取失败，请重试' };
    }
  }

  // ---------------------------------------------------------------------------
  // 1. 2026 全平台合并年度账单 (Wrapped 故事卡 + 隐私脱敏 + 长图海报)
  // ---------------------------------------------------------------------------
  function mountWrappedEntries() {
    const statsScreen = el('stats');
    const isThemeTwo = Boolean(window.LedgerThemes?.isExtended?.());
    if (isThemeTwo) {
      el('stats-wrapped-banner')?.remove();
      el('stats-quick-tools')?.remove();
      el('review-wrapped-btn')?.remove();
      return;
    }
    if (statsScreen) {
      const statsPaper = el('stats-paper');
      const statsData = el('stats-data');
      const statsStatus = el('stats-status');
      const hostAnchor = statsPaper?.querySelector('.stats-summary')
        || statsData?.firstElementChild
        || statsStatus
        || statsScreen?.querySelector('.stats-filters');
      if (statsScreen && hostAnchor && !el('stats-wrapped-banner')) {
        const banner = document.createElement('div');
        banner.id = 'stats-wrapped-banner';
        banner.className = 'ng-stats-wrapped-banner';
        banner.innerHTML = `
          <div class="ng-stats-wrapped-copy">
            <strong>全平台合并年度账单</strong>
            <small>微信 · 支付宝 · 银行卡一键汇总结算</small>
          </div>
          <button type="button" class="ng-wrapped-pill" id="stats-wrapped-btn">年度故事卡 ›</button>`;
        if (hostAnchor.classList.contains('stats-filters')) {
          hostAnchor.after(banner);
        } else {
          hostAnchor.before(banner);
        }
        el('stats-wrapped-btn').onclick = () => openWrappedDialog(el('stats-wrapped-btn'));
      }
    }
    const reviewSubbar = document.querySelector('#monthly-review .monthly-review-subbar');
    if (reviewSubbar && !el('review-wrapped-btn')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'review-wrapped-btn';
      btn.className = 'ng-wrapped-pill';
      btn.textContent = '年度账单';
      btn.setAttribute('aria-label', '查看跨平台年度账单故事卡');
      btn.onclick = () => openWrappedDialog(btn);
      reviewSubbar.appendChild(btn);
    }
  }

  function ensureWrappedDialog() {
    let dlg = el('annual-wrapped-dialog');
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.id = 'annual-wrapped-dialog';
    dlg.className = 'ng-dialog ng-wrapped-dialog';
    dlg.setAttribute('aria-labelledby', 'wrapped-dlg-title');
    dlg.innerHTML = `
      <header class="ng-dlg-header ng-wrapped-header">
        <button type="button" class="ng-icon-btn" id="wrapped-close" aria-label="关闭"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
        <div class="ng-wrapped-title-wrap">
          <h2 id="wrapped-dlg-title">年度账单</h2>
          <select id="wrapped-year-select" aria-label="选择年份" class="ng-compact-select"></select>
        </div>
        <button type="button" class="ng-pill-btn" id="wrapped-scope-toggle" aria-pressed="true">全部账本</button>
      </header>
      <div class="ng-wrapped-controls">
        <label class="ng-toggle-chip">
          <input type="checkbox" id="wrapped-privacy-toggle"/>
          <span>金额脱敏晒单</span>
        </label>
        <label class="ng-toggle-chip" id="wrapped-invite-wrap" hidden>
          <input type="checkbox" id="wrapped-invite-toggle"/>
          <span>附带邀请码水印</span>
        </label>
      </div>
      <div class="ng-scene-tabs" id="wrapped-scene-tabs" role="tablist" aria-label="年度故事章节">
        <button type="button" role="tab" data-wrapped-tab="0" aria-selected="true">全平台</button>
        <button type="button" role="tab" data-wrapped-tab="1" aria-selected="false">生活印记</button>
        <button type="button" role="tab" data-wrapped-tab="2" aria-selected="false">克制储蓄</button>
        <button type="button" role="tab" data-wrapped-tab="3" aria-selected="false">新年展望</button>
      </div>
      <div class="ng-wrapped-stage" id="wrapped-stage"></div>
      <footer class="ng-dlg-footer ng-wrapped-footer">
        <button type="button" class="ng-btn-secondary" id="wrapped-save-img">存相册</button>
        <button type="button" class="ng-btn-primary" id="wrapped-share-img">分享年度故事卡</button>
      </footer>`;
    document.body.appendChild(dlg);

    el('wrapped-close').onclick = () => dlg.close();
    el('wrapped-year-select').onchange = e => {
      state.wrappedYear = Number(e.target.value) || new Date().getFullYear();
      loadWrappedData();
    };
    el('wrapped-scope-toggle').onclick = () => {
      state.wrappedAllBooks = !state.wrappedAllBooks;
      loadWrappedData();
    };
    el('wrapped-privacy-toggle').onchange = e => {
      state.wrappedPrivacy = Boolean(e.target.checked);
      renderWrappedStage();
    };
    el('wrapped-invite-toggle').onchange = e => {
      state.wrappedInviteWatermark = Boolean(e.target.checked);
      renderWrappedStage();
    };
    el('wrapped-scene-tabs').onclick = e => {
      const btn = e.target.closest('[data-wrapped-tab]');
      if (!btn) return;
      state.wrappedScene = Number(btn.dataset.wrappedTab || 0);
      renderWrappedStage();
    };
    el('wrapped-save-img').onclick = () => exportWrappedCard('save');
    el('wrapped-share-img').onclick = () => exportWrappedCard('share');
    return dlg;
  }

  function openWrappedDialog(trigger = null) {
    if (Boolean(window.LedgerThemes?.isExtended?.()) && window.ThemeTwoAnnualBill && el('annual-bill')) {
      const legacyDlg = el('annual-wrapped-dialog');
      if (legacyDlg?.open) legacyDlg.close();
      const reviewYearText = document.body.contains(el('monthly-review')) && el('monthly-review')?.classList.contains('mobile-active')
        ? (el('monthly-review-month')?.textContent || '')
        : '';
      const reviewMatch = reviewYearText.match(/(\d{4})/);
      const statsYear = window.ThemeTwoStats?.year?.();
      const targetYear = Number(reviewMatch?.[1])
        || Number(statsYear)
        || Number(activeYearMonth().slice(0, 4))
        || new Date().getFullYear();
      return window.ThemeTwoAnnualBill.open(targetYear, trigger || document.activeElement);
    }
    const dlg = ensureWrappedDialog();
    const curYear = Number(activeYearMonth().slice(0, 4)) || new Date().getFullYear();
    state.wrappedYear = curYear;
    state.wrappedScene = 0;
    const cloud = (() => {
      try { return nativeBridge()?.cloudState ? JSON.parse(nativeBridge().cloudState()) : null; } catch (_) { return null; }
    })();
    const inviteWrap = el('wrapped-invite-wrap');
    if (inviteWrap) inviteWrap.hidden = !(cloud && cloud.loggedIn);
    if (!dlg.open) dlg.showModal();
    loadWrappedData();
  }

  function fallbackWrappedClientData(year, allBooks) {
    const rows = (Array.isArray(window.records) ? window.records : []).filter(r => {
      if (r.state !== 'POSTED' || !r.amountCents) return false;
      const d = new Date(r.occurredAt);
      return d.getFullYear() === year;
    });
    let exp = 0, inc = 0, expCnt = 0, incCnt = 0;
    const mMap = new Map(), cMap = new Map();
    for (const r of rows) {
      if (r.direction === 'INCOME') { inc += r.amountCents; incCnt++; continue; }
      exp += r.amountCents; expCnt++;
      const m = r.merchant || '日常消费';
      mMap.set(m, { merchant: m, count: (mMap.get(m)?.count || 0) + 1, amountCents: (mMap.get(m)?.amountCents || 0) + r.amountCents });
      const c = r.category || '其他';
      cMap.set(c, { name: c, count: (cMap.get(c)?.count || 0) + 1, amountCents: (cMap.get(c)?.amountCents || 0) + r.amountCents });
    }
    const topMerchants = [...mMap.values()].sort((a, b) => b.count - a.count || b.amountCents - a.amountCents).slice(0, 5)
      .map(x => ({ ...x, sharePct: exp ? Math.round(x.amountCents * 1000 / exp) / 10 : 0 }));
    const topCategories = [...cMap.values()].sort((a, b) => b.amountCents - a.amountCents).slice(0, 5)
      .map(x => ({ ...x, sharePct: exp ? Math.round(x.amountCents * 1000 / exp) / 10 : 0 }));
    return {
      ok: true, year, allBooks, scopeLabel: allBooks ? '全部账本合并' : '当前账本',
      availableYears: [year], hasRecords: rows.length > 0, totalCount: rows.length,
      autoCaptureCount: 0, autoCapturePct: 0,
      platforms: [{ key: 'manual_import', label: '手动与导入', count: rows.length, sharePct: rows.length ? 100 : 0 }],
      moments: { earliestMorning: null, latestNight: null, busiestDay: null, zeroSpendDays: 0, elapsedDays: 30, peakMonth: null, frugalMonth: null },
      favorites: { topMerchants, topCategories, maxSingleExpense: null },
      health: {
        incomeCents: inc, expenseCents: exp, surplusCents: inc - exp, incomeCount: incCnt, expenseCount: expCnt,
        savingsRatePct: inc > 0 ? Math.round((inc - exp) * 1000 / inc) / 10 : null,
        hasAssetSnapshots: false, coolingAbandonedCount: 0, coolingSavedCents: 0, activeWishes: [],
      },
      persona: { title: rows.length ? '稳健长期主义者' : '账本蓄力官', badge: rows.length ? '步履稳健' : '整装待发', description: '每一笔收支记录都在勾勒真实的生活秩序。' },
    };
  }

  function loadWrappedData() {
    const res = callNativeJson('annualWrapped', state.wrappedYear, state.wrappedAllBooks)
      || fallbackWrappedClientData(state.wrappedYear, state.wrappedAllBooks);
    if (!res.ok) {
      toast(res.error || '年度账单读取失败');
      return;
    }
    state.wrappedData = res;
    const scopeBtn = el('wrapped-scope-toggle');
    if (scopeBtn) {
      scopeBtn.textContent = res.allBooks ? '全部账本' : (res.scopeLabel || '当前账本');
      scopeBtn.setAttribute('aria-pressed', String(res.allBooks));
    }
    const yearSelect = el('wrapped-year-select');
    if (yearSelect) {
      const years = Array.isArray(res.availableYears) && res.availableYears.length ? res.availableYears : [state.wrappedYear];
      yearSelect.innerHTML = years.map(y => `<option value="${y}"${Number(y) === Number(res.year) ? ' selected' : ''}>${y}年</option>`).join('');
    }
    renderWrappedStage();
  }

  function maskedMoney(cents) {
    if (state.wrappedPrivacy) return '¥ ***.**';
    return fmtYuan(cents);
  }

  function renderWrappedStage() {
    const stage = el('wrapped-stage');
    const data = state.wrappedData;
    if (!stage || !data) return;
    document.querySelectorAll('[data-wrapped-tab]').forEach(btn => {
      btn.setAttribute('aria-selected', String(Number(btn.dataset.wrappedTab) === state.wrappedScene));
    });
    if (!data.hasRecords) {
      stage.innerHTML = `
        <article class="ng-wrapped-card ng-wrapped-empty">
          <div class="ng-persona-badge">${esc(data.year)} · 跨平台年度账单</div>
          <h3>${esc(data.year)} 年还没有已入账记录</h3>
          <p>导入微信或支付宝全年对账单，3 秒生成你的全平台合并年度消费故事，支持一键金额脱敏晒单。</p>
          <button type="button" class="ng-btn-primary" id="wrapped-go-import">去导入微信 / 支付宝账单</button>
        </article>`;
      const imp = el('wrapped-go-import');
      if (imp) {
        imp.onclick = () => {
          el('annual-wrapped-dialog')?.close();
          if (typeof window.showBackupSheet === 'function') window.showBackupSheet();
          else if (typeof window.go === 'function') window.go('settings');
        };
      }
      return;
    }
    const h = data.health || {};
    const m = data.moments || {};
    const f = data.favorites || {};
    const p = data.persona || {};
    const privTag = state.wrappedPrivacy ? '<span class="ng-privacy-pill">隐私脱敏已开启</span>' : '';

    if (state.wrappedScene === 0) {
      const platformsHtml = (data.platforms || []).map(pl => `
        <div class="ng-platform-row">
          <div class="ng-platform-head"><span>${esc(pl.label)}</span><b>${pl.count} 笔 · ${pl.sharePct}%</b></div>
          <div class="ng-bar-track"><span style="inline-size:${Math.min(100, pl.sharePct)}%"></span></div>
        </div>`).join('');
      stage.innerHTML = `
        <article class="ng-wrapped-card">
          <div class="ng-card-top-row"><span class="ng-persona-badge">${esc(data.year)} · ${esc(data.scopeLabel)}</span>${privTag}</div>
          <div class="ng-persona-hero">
            <small>${esc(p.badge || '年度消费画像')}</small>
            <h3>「${esc(p.title || '稳健记录者')}」</h3>
            <p>${esc(p.description || '')}</p>
          </div>
          <div class="ng-kpi-grid">
            <div><small>全年总支出（${h.expenseCount || 0} 笔）</small><strong>${maskedMoney(h.expenseCents)}</strong></div>
            <div><small>全年总收入（${h.incomeCount || 0} 笔）</small><strong>${maskedMoney(h.incomeCents)}</strong></div>
            <div><small>无感/自动记账占比</small><strong>${data.autoCapturePct || 0}%</strong></div>
            <div><small>共聚合记录</small><strong>${data.totalCount || 0} 笔</strong></div>
          </div>
          <div class="ng-wrapped-subbox">
            <h4>全平台来源分布</h4>
            ${platformsHtml}
          </div>
        </article>`;
      return;
    }

    if (state.wrappedScene === 1) {
      const early = m.earliestMorning
        ? `<div class="ng-moment-item"><span>清晨最早烟火</span><strong>${esc(m.earliestMorning.dateText)} ${esc(m.earliestMorning.timeText)}</strong><small>${esc(m.earliestMorning.merchant)} · ${maskedMoney(m.earliestMorning.amountCents)}</small></div>`
        : '';
      const late = m.latestNight
        ? `<div class="ng-moment-item"><span>深夜最晚时刻</span><strong>${esc(m.latestNight.dateText)} ${esc(m.latestNight.timeText)}</strong><small>${esc(m.latestNight.merchant)} · ${maskedMoney(m.latestNight.amountCents)}</small></div>`
        : '';
      const maxExp = f.maxSingleExpense
        ? `<div class="ng-moment-item"><span>年度最大单笔</span><strong>${maskedMoney(f.maxSingleExpense.amountCents)}</strong><small>${esc(f.maxSingleExpense.dateText)} · ${esc(f.maxSingleExpense.merchant)} (${esc(f.maxSingleExpense.category)})</small></div>`
        : '';
      const topMerchantsHtml = (f.topMerchants || []).map((item, idx) => `
        <li>
          <span class="ng-rank-num">${idx + 1}</span>
          <span class="ng-rank-name">${esc(item.merchant)}</span>
          <span class="ng-rank-meta">${item.count} 次 · ${item.sharePct}%${state.wrappedPrivacy ? '' : ' · ' + fmtYuan(item.amountCents)}</span>
        </li>`).join('') || '<li class="ng-muted-line">暂无商户统计</li>';
      stage.innerHTML = `
        <article class="ng-wrapped-card">
          <div class="ng-card-top-row"><span class="ng-persona-badge">时间印记与挚爱品牌</span>${privTag}</div>
          <div class="ng-moment-grid">
            ${early}${late}${maxExp}
            ${m.busiestDay ? `<div class="ng-moment-item"><span>最忙碌消费日</span><strong>${esc(m.busiestDay.dateText)} · ${m.busiestDay.count} 笔</strong><small>当天消费 ${maskedMoney(m.busiestDay.expenseCents)}</small></div>` : ''}
          </div>
          <div class="ng-wrapped-subbox">
            <h4>年度相伴 Top 5 品牌</h4>
            <ol class="ng-rank-ol">${topMerchantsHtml}</ol>
          </div>
        </article>`;
      return;
    }

    if (state.wrappedScene === 2) {
      const rateText = h.savingsRatePct === null || h.savingsRatePct === undefined ? '—' : `${h.savingsRatePct}%`;
      const topCatsHtml = (f.topCategories || []).map(cat => `
        <div class="ng-platform-row">
          <div class="ng-platform-head"><span>${esc(cat.name)}</span><b>${cat.sharePct}%${state.wrappedPrivacy ? `（${cat.count}笔）` : ` · ${fmtYuan(cat.amountCents)}`}</b></div>
          <div class="ng-bar-track"><span style="inline-size:${Math.min(100, cat.sharePct)}%"></span></div>
        </div>`).join('');
      stage.innerHTML = `
        <article class="ng-wrapped-card">
          <div class="ng-card-top-row"><span class="ng-persona-badge">财务健康与克制战绩</span>${privTag}</div>
          <div class="ng-kpi-grid">
            <div><small>年度储蓄率</small><strong>${esc(rateText)}</strong></div>
            <div><small>零消费清醒日</small><strong>${m.zeroSpendDays || 0} 天</strong></div>
            <div><small>冲动拔草省下</small><strong>${maskedMoney(h.coolingSavedCents || 0)}</strong></div>
            <div><small>理性放弃冲动</small><strong>${h.coolingAbandonedCount || 0} 次</strong></div>
          </div>
          <div class="ng-wrapped-subbox">
            <h4>月度节律与支出结构</h4>
            <p class="ng-sub-line">
              ${m.peakMonth ? `最高支出月：<b>${m.peakMonth.month}月</b> (${maskedMoney(m.peakMonth.expenseCents)})` : '暂无峰值月'}
              ${m.frugalMonth ? ` · 最省月：<b>${m.frugalMonth.month}月</b> (${maskedMoney(m.frugalMonth.expenseCents)})` : ''}
            </p>
            ${topCatsHtml}
          </div>
        </article>`;
      return;
    }

    const wishesHtml = (h.activeWishes || []).map(w => `
      <div class="ng-platform-row">
        <div class="ng-platform-head"><span>${esc(w.name)}</span><b>${w.pct}%${state.wrappedPrivacy ? '' : ` · 已攒 ${fmtYuan(w.savedCents)}`}</b></div>
        <div class="ng-bar-track"><span style="inline-size:${Math.min(100, w.pct)}%"></span></div>
      </div>`).join('') || '<p class="ng-muted-line">在「计划」页立下新年储蓄心愿，明年的此时一起见证达成。</p>';
    stage.innerHTML = `
      <article class="ng-wrapped-card">
        <div class="ng-card-top-row"><span class="ng-persona-badge">新年 Flag 与下一站</span>${privTag}</div>
        <div class="ng-persona-hero">
          <h3>保持记录，就是掌握主动权</h3>
          <p>${data.year} 年你共积累了 <b>${data.totalCount}</b> 份真实生活账单，在消费与储蓄之间留下清醒刻度。</p>
        </div>
        <div class="ng-wrapped-subbox">
          <h4>正在推进的心愿清单</h4>
          ${wishesHtml}
        </div>
        ${state.wrappedInviteWatermark ? '<p class="ng-watermark-preview">长图底部将附带你的专属 77INV 邀请码（互赠 7 天 VIP）</p>' : ''}
      </article>`;
  }

  function exportWrappedCard(mode) {
    const data = state.wrappedData;
    if (!data) return;
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1520;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isT2 = Boolean(window.LedgerThemes?.isExtended?.());
    const pal = isT2
      ? {
          bg0: '#FFF6F0', bg1: '#FFECE1', bg2: '#FFE4D6',
          orb: 'rgba(234, 94, 68, 0.10)',
          accent: '#EA5E44',
          ink: '#221B18',
          muted: '#7E6760',
          boxFill: 'rgba(255, 255, 255, 0.92)',
          boxBorder: '#F2EAE5',
          momentFill: 'rgba(255, 255, 255, 0.88)',
          footer: '#8C7A72',
        }
      : {
          bg0: '#1f1916', bg1: '#2e221b', bg2: '#3c251c',
          orb: 'rgba(229, 178, 102, 0.14)',
          accent: '#e7b974',
          ink: '#f8efe2',
          muted: '#cbb9a4',
          boxFill: 'rgba(255, 248, 238, 0.08)',
          boxBorder: '',
          momentFill: 'rgba(229, 178, 102, 0.12)',
          footer: '#b9a691',
        };

    const grad = ctx.createLinearGradient(0, 0, 1080, 1520);
    grad.addColorStop(0, pal.bg0);
    grad.addColorStop(0.55, pal.bg1);
    grad.addColorStop(1, pal.bg2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1080, 1520);

    ctx.fillStyle = pal.orb;
    ctx.beginPath();
    ctx.arc(920, 180, 260, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = pal.accent;
    ctx.font = 'bold 34px "PingFang SC","Noto Sans SC",sans-serif';
    ctx.fillText(`77记账 · ${data.year} 全平台年度账单`, 76, 118);

    ctx.fillStyle = pal.ink;
    ctx.font = 'bold 64px "PingFang SC","Noto Sans SC",sans-serif';
    ctx.fillText(`「${data.persona?.title || '稳健记录者'}」`, 76, 224);

    ctx.fillStyle = pal.muted;
    ctx.font = '28px "PingFang SC","Noto Sans SC",sans-serif';
    ctx.fillText(`${data.scopeLabel} · 共 ${data.totalCount} 笔${state.wrappedPrivacy ? ' · 隐私脱敏模式' : ''}`, 76, 282);

    // Draw 4 summary boxes
    const h = data.health || {};
    const m = data.moments || {};
    const boxes = [
      ['全年总支出', state.wrappedPrivacy ? `共 ${h.expenseCount || 0} 笔（已脱敏）` : fmtYuan(h.expenseCents)],
      ['年度储蓄率', h.savingsRatePct == null ? '—' : `${h.savingsRatePct}%`],
      ['零消费清醒日', `${m.zeroSpendDays || 0} 天`],
      ['无感自动占比', `${data.autoCapturePct || 0}%`],
    ];
    boxes.forEach(([label, val], idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = 76 + col * 476;
      const by = 344 + row * 176;
      ctx.fillStyle = pal.boxFill;
      ctx.beginPath();
      ctx.roundRect(bx, by, 452, 150, 24);
      ctx.fill();
      if (pal.boxBorder) {
        ctx.strokeStyle = pal.boxBorder;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.fillStyle = pal.muted;
      ctx.font = '26px "PingFang SC","Noto Sans SC",sans-serif';
      ctx.fillText(label, bx + 28, by + 54);
      ctx.fillStyle = isT2 ? '#221B18' : '#fff5e4';
      ctx.font = 'bold 40px "PingFang SC","Noto Sans SC",sans-serif';
      ctx.fillText(val, bx + 28, by + 114);
    });

    // Top brands section
    ctx.fillStyle = pal.accent;
    ctx.font = 'bold 32px "PingFang SC","Noto Sans SC",sans-serif';
    ctx.fillText('年度相伴最久品牌 Top 5', 76, 760);

    const merchants = data.favorites?.topMerchants || [];
    merchants.forEach((item, i) => {
      const y = 830 + i * 76;
      ctx.fillStyle = isT2 ? '#221B18' : '#fff5e4';
      ctx.font = '30px "PingFang SC","Noto Sans SC",sans-serif';
      ctx.fillText(`${i + 1}. ${item.merchant}`, 76, y);
      ctx.fillStyle = isT2 ? '#7E6760' : '#d4c3ae';
      ctx.textAlign = 'right';
      const rightTxt = state.wrappedPrivacy ? `${item.count} 次 · ${item.sharePct}%` : `${item.count} 次 · ${fmtYuan(item.amountCents)}`;
      ctx.fillText(rightTxt, 1004, y);
      ctx.textAlign = 'left';
    });

    // Moments & cooling
    ctx.fillStyle = pal.momentFill;
    ctx.beginPath();
    ctx.roundRect(76, 1218, 928, 160, 24);
    ctx.fill();
    if (pal.boxBorder) {
      ctx.strokeStyle = pal.boxBorder;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.fillStyle = pal.accent;
    ctx.font = 'bold 28px "PingFang SC","Noto Sans SC",sans-serif';
    ctx.fillText('年度生活与冷静瞬间', 106, 1268);
    ctx.fillStyle = pal.ink;
    ctx.font = '26px "PingFang SC","Noto Sans SC",sans-serif';
    const momentLine = m.latestNight
      ? `深夜最晚一笔：${m.latestNight.dateText} ${m.latestNight.timeText} · ${m.latestNight.merchant}`
      : (m.earliestMorning ? `清晨最早一笔：${m.earliestMorning.dateText} ${m.earliestMorning.timeText} · ${m.earliestMorning.merchant}` : '每一笔日常都值得被清晰留存');
    ctx.fillText(momentLine, 106, 1316);
    const coolLine = h.coolingAbandonedCount > 0
      ? `冲动冷静池理性拔草 ${h.coolingAbandonedCount} 次，省下 ${state.wrappedPrivacy ? '***' : fmtYuan(h.coolingSavedCents)}`
      : '使用 77记账 本地离线加密留存，数据主权归你所有';
    ctx.fillText(coolLine, 106, 1356);

    // Footer
    ctx.fillStyle = pal.footer;
    ctx.font = '24px "PingFang SC","Noto Sans SC",sans-serif';
    const inviteCode = window.__ledgerReferralCode || '';
    const footerTxt = state.wrappedInviteWatermark && inviteCode
      ? `77记账 · 支付后自动记一笔  |  邀请码 ${inviteCode}（互赠 7 天 VIP）`
      : '77记账 · 支付后自动记一笔，漏记时摇一摇';
    ctx.fillText(footerTxt, 76, 1456);

    const dataUrl = canvas.toDataURL('image/png');
    const bridge = nativeBridge();
    if (bridge && typeof bridge.exportPosterCard === 'function') {
      const res = callNativeJson('exportPosterCard', JSON.stringify({
        mode,
        tag: `wrapped-${data.year}`,
        base64Png: dataUrl,
      }));
      if (res?.ok) {
        toast(mode === 'save' ? '已保存到系统相册 · 77记账' : '正在调起系统分享');
      } else {
        toast(res?.error || '海报导出失败');
      }
    } else {
      toast('年度账单长图已生成');
    }
  }

  // ---------------------------------------------------------------------------
  // 2. 跨月全局高级检索 & 多维筛选汇总 (严守 search-box 零高度变化)
  // ---------------------------------------------------------------------------
  function mountSearchFilterTrigger() {
    const field = document.querySelector('#ledger .search-field');
    if (!field || el('search-adv-trigger')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'search-adv-trigger';
    btn.className = 'ng-search-adv-btn';
    btn.textContent = '筛选';
    btn.setAttribute('aria-label', '跨月高级筛选与汇总');
    btn.onclick = event => {
      event.preventDefault();
      event.stopPropagation();
      openAdvancedSearchDialog();
    };
    field.appendChild(btn);
  }

  function ensureAdvancedSearchDialog() {
    let dlg = el('advanced-search-dialog');
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.id = 'advanced-search-dialog';
    dlg.className = 'ng-dialog ng-adv-search-dialog';
    dlg.setAttribute('aria-labelledby', 'adv-search-title');
    dlg.innerHTML = `
      <header class="ng-dlg-header">
        <button type="button" class="ng-icon-btn" id="adv-search-close" aria-label="关闭"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
        <h2 id="adv-search-title">全局高级搜索与汇总</h2>
        <button type="button" class="ng-link-btn" id="adv-search-reset">重置</button>
      </header>
      <form id="adv-search-form" class="ng-adv-form" novalidate>
        <div class="ng-adv-query-row">
          <input type="search" id="adv-search-query" maxlength="200" placeholder="搜商户 / 分类 / #标签 / 或直接问账" autocomplete="off"/>
          <button type="submit" class="ng-btn-primary">查询</button>
        </div>
        <div class="ng-adv-ask-hints" role="group" aria-label="自然语言问账示例">
          <button type="button" data-adv-ask="今年咖啡花了多少">今年咖啡</button>
          <button type="button" data-adv-ask="上个月周末开销">上月周末</button>
          <button type="button" data-adv-ask="近三个月深夜外卖">深夜外卖</button>
          <button type="button" data-adv-ask="待报销账单汇总">待报销</button>
        </div>
        <div class="ng-adv-chips" role="group" aria-label="时间跨度">
          <button type="button" data-adv-range="all" aria-pressed="true">全部时间</button>
          <button type="button" data-adv-range="year" aria-pressed="false">今年</button>
          <button type="button" data-adv-range="3m" aria-pressed="false">近 3 月</button>
          <button type="button" data-adv-range="custom" aria-pressed="false">自定义日期</button>
        </div>
        <div class="ng-adv-dates" id="adv-search-dates" hidden>
          <input type="date" id="adv-start-date" aria-label="开始日期"/>
          <span>至</span>
          <input type="date" id="adv-end-date" aria-label="结束日期"/>
        </div>
        <div class="ng-adv-amount-row">
          <input type="number" id="adv-min-yuan" min="0" step="0.01" placeholder="最低 ¥" aria-label="最低金额"/>
          <span class="ng-range-sep">～</span>
          <input type="number" id="adv-max-yuan" min="0" step="0.01" placeholder="最高 ¥" aria-label="最高金额"/>
          <select id="adv-direction" aria-label="收支方向">
            <option value="ALL">全部收支</option>
            <option value="EXPENSE">仅支出</option>
            <option value="INCOME">仅收入</option>
          </select>
        </div>
        <div class="ng-adv-toggles">
          <label class="ng-toggle-chip"><input type="checkbox" id="adv-all-books" checked/><span>跨全部账本</span></label>
          <label class="ng-toggle-chip"><input type="checkbox" id="adv-only-shot"/><span>有原图凭证</span></label>
          <label class="ng-toggle-chip"><input type="checkbox" id="adv-only-refund"/><span>含退款</span></label>
          <label class="ng-toggle-chip"><input type="checkbox" id="adv-only-reimburse"/><span>待报销</span></label>
        </div>
      </form>
      <div class="ng-adv-summary" id="adv-search-summary" role="status"></div>
      <div class="ng-adv-results" id="adv-search-results"></div>`;
    document.body.appendChild(dlg);

    el('adv-search-close').onclick = () => dlg.close();
    el('adv-search-reset').onclick = () => {
      el('adv-search-query').value = '';
      el('adv-min-yuan').value = '';
      el('adv-max-yuan').value = '';
      el('adv-direction').value = 'ALL';
      el('adv-all-books').checked = true;
      el('adv-only-shot').checked = false;
      el('adv-only-refund').checked = false;
      el('adv-only-reimburse').checked = false;
      setAdvRange('all');
      runAdvancedSearch();
    };
    dlg.querySelectorAll('[data-adv-range]').forEach(btn => {
      btn.onclick = () => {
        setAdvRange(btn.dataset.advRange);
        if (btn.dataset.advRange !== 'custom') runAdvancedSearch();
      };
    });
    dlg.querySelectorAll('[data-adv-ask]').forEach(btn => {
      btn.onclick = () => {
        el('adv-search-query').value = btn.dataset.advAsk || '';
        el('adv-min-yuan').value = '';
        el('adv-max-yuan').value = '';
        el('adv-direction').value = 'ALL';
        el('adv-only-shot').checked = false;
        el('adv-only-refund').checked = false;
        el('adv-only-reimburse').checked = false;
        setAdvRange('all');
        runAdvancedSearch();
      };
    });
    el('adv-search-form').onsubmit = e => {
      e.preventDefault();
      runAdvancedSearch();
    };
    ['adv-direction', 'adv-all-books', 'adv-only-shot', 'adv-only-refund', 'adv-only-reimburse', 'adv-start-date', 'adv-end-date'].forEach(id => {
      el(id).onchange = () => runAdvancedSearch();
    });
    return dlg;
  }

  function setAdvRange(range) {
    const dlg = el('advanced-search-dialog');
    if (!dlg) return;
    dlg.dataset.range = range;
    dlg.querySelectorAll('[data-adv-range]').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.advRange === range));
    });
    el('adv-search-dates').hidden = range !== 'custom';
  }

  function openAdvancedSearchDialog() {
    const curQuery = el('ledger-search')?.value?.trim() || '';
    if (Boolean(window.LedgerThemes?.isExtended?.()) && el('bill-search') && window.ThemeTwoBillSearch?.open) {
      if (typeof window.setSearchOpen === 'function' && typeof searching !== 'undefined' && searching) {
        window.setSearchOpen(false, false);
      }
      window.ThemeTwoBillSearch.open({
        returnPage: typeof page === 'string' && page !== 'bill-search' ? page : 'ledger',
        query: curQuery,
        mode: 'results',
      });
      return;
    }
    const dlg = ensureAdvancedSearchDialog();
    if (curQuery) el('adv-search-query').value = curQuery;
    if (!dlg.dataset.range) setAdvRange('all');
    if (!dlg.open) dlg.showModal();
    runAdvancedSearch();
  }

  function runAdvancedSearch() {
    const dlg = el('advanced-search-dialog');
    const summaryEl = el('adv-search-summary');
    const resultsEl = el('adv-search-results');
    if (!dlg || !summaryEl || !resultsEl) return;

    const query = (el('adv-search-query')?.value || '').trim();
    const range = dlg.dataset.range || 'all';
    const now = new Date();
    let startTimeMs = null;
    let endTimeMs = null;
    if (range === 'year') {
      startTimeMs = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0).getTime();
    } else if (range === '3m') {
      startTimeMs = new Date(now.getFullYear(), now.getMonth() - 2, 1, 0, 0, 0, 0).getTime();
    } else if (range === 'custom') {
      const sd = el('adv-start-date').value;
      const ed = el('adv-end-date').value;
      if (sd) startTimeMs = new Date(`${sd}T00:00:00`).getTime();
      if (ed) endTimeMs = new Date(`${ed}T23:59:59.999`).getTime();
    }

    const minVal = parseFloat(el('adv-min-yuan').value);
    const maxVal = parseFloat(el('adv-max-yuan').value);
    const minAmountCents = Number.isFinite(minVal) && minVal >= 0 ? Math.round(minVal * 100) : null;
    const maxAmountCents = Number.isFinite(maxVal) && maxVal >= 0 ? Math.round(maxVal * 100) : null;

    const payload = {
      query,
      allBooks: el('adv-all-books').checked,
      direction: el('adv-direction').value || 'ALL',
      onlyWithScreenshot: el('adv-only-shot').checked,
      onlyRefunded: el('adv-only-refund').checked,
      onlyReimbursePending: el('adv-only-reimburse').checked,
      limit: 120,
      offset: 0,
      ...(startTimeMs !== null ? { startTimeMs } : {}),
      ...(endTimeMs !== null ? { endTimeMs } : {}),
      ...(minAmountCents !== null ? { minAmountCents } : {}),
      ...(maxAmountCents !== null ? { maxAmountCents } : {}),
    };

    const canUseAsk = Boolean(query) &&
      range === 'all' &&
      minAmountCents === null &&
      maxAmountCents === null &&
      payload.direction === 'ALL' &&
      !payload.onlyWithScreenshot &&
      !payload.onlyRefunded &&
      !payload.onlyReimbursePending;

    const askRes = canUseAsk
      ? (callNativeJson('askLedgerBills', JSON.stringify({ query, allBooks: payload.allBooks, limit: 120 }))
        || (window.AskLedgerUI?.askOfflineFallback?.({ query, allBooks: payload.allBooks, limit: 120 }) || null))
      : null;

    const useAskResult = Boolean(askRes?.ok && (askRes.isAskStats || askRes.hasTopicExpansion));
    const res = useAskResult
      ? askRes
      : (callNativeJson('advancedSearchBills', JSON.stringify(payload)) || fallbackAdvancedSearch(payload));

    if (!res.ok) {
      summaryEl.innerHTML = `<span class="ng-err-text">${esc(res.error || '检索失败')}</span>`;
      resultsEl.innerHTML = '';
      return;
    }

    const s = res.summary || {};
    const askChipsHtml = useAskResult && Array.isArray(res.chips) && res.chips.length
      ? `<div class="ng-adv-ask-chips">${res.chips.map(c => `<span class="ng-mini-badge">${esc(c.label)}</span>`).join('')}</div>`
      : '';
    const netOutflow = s.netOutflowCents !== undefined ? s.netOutflowCents : (s.primaryTotalCents || 0);
    summaryEl.innerHTML = `
      <div class="ng-summary-main">共 <b>${s.matchedCount || 0}</b> 笔${askChipsHtml}</div>
      <div class="ng-summary-nums">
        <span>累计支出 <b>${fmtYuan(s.totalExpenseCents || 0)}</b></span>
        <span>已退 <b>${fmtYuan(s.totalRefundedCents || 0)}</b></span>
        <span>${res.direction === 'INCOME' ? '实收' : '净支出'} <b>${fmtYuan(netOutflow)}</b></span>
      </div>`;

    const items = Array.isArray(res.items) ? res.items : [];
    if (!items.length) {
      resultsEl.innerHTML = '<p class="ng-empty-box">未找到符合条件的账单，试试放宽日期或金额条件。</p>';
      return;
    }
    resultsEl.innerHTML = items.map(item => {
      const dateStr = typeof window.localTime === 'function'
        ? window.localTime(item.occurredAt).slice(0, 16).replace('T', ' ')
        : new Date(item.occurredAt).toLocaleDateString();
      const sign = item.direction === 'INCOME' ? '+' : '-';
      const badges = [
        item.bookName && item.bookName !== '日常账本' ? `<span class="ng-mini-badge">${esc(item.bookName)}</span>` : '',
        item.hasScreenshot ? '<span class="ng-mini-badge">原图</span>' : '',
        item.refund ? '<span class="ng-mini-badge is-warn">含退款</span>' : '',
        item.reimburseStatus === 'PENDING' ? '<span class="ng-mini-badge is-amber">待报销</span>' : '',
      ].filter(Boolean).join('');
      return `
        <button type="button" class="ng-search-row" data-adv-record="${item.id}">
          <div class="ng-search-row-main">
            <div class="ng-search-row-top"><strong>${esc(item.merchant || item.category)}</strong><span class="ng-search-amt ${item.direction === 'INCOME' ? 'is-income' : ''}">${sign}${fmtYuan(item.amountCents)}</span></div>
            <div class="ng-search-row-meta"><span>${esc(item.category)} · ${esc(dateStr)}</span><span class="ng-mini-badges">${badges}</span></div>
            ${item.note ? `<div class="ng-search-row-note">${esc(item.note)}</div>` : ''}
          </div>
        </button>`;
    }).join('');
    resultsEl.querySelectorAll('[data-adv-record]').forEach(btn => {
      btn.onclick = () => {
        const id = Number(btn.dataset.advRecord);
        dlg.close();
        if (typeof window.openRecord === 'function') window.openRecord(id);
      };
    });
  }

  function fallbackAdvancedSearch(payload) {
    const q = (payload.query || '').toLowerCase();
    const list = (Array.isArray(window.records) ? window.records : []).filter(r => {
      if (r.state !== 'POSTED' || !r.amountCents) return false;
      if (payload.direction !== 'ALL' && r.direction !== payload.direction) return false;
      if (payload.minAmountCents != null && r.amountCents < payload.minAmountCents) return false;
      if (payload.maxAmountCents != null && r.amountCents > payload.maxAmountCents) return false;
      if (q && !`${r.merchant} ${r.category} ${r.note}`.toLowerCase().includes(q)) return false;
      return true;
    });
    let totalExpenseCents = 0, totalIncomeCents = 0, totalRefundedCents = 0;
    for (const r of list) {
      if (r.direction === 'INCOME') totalIncomeCents += r.amountCents;
      else {
        totalExpenseCents += r.amountCents;
        totalRefundedCents += r.refund?.refundedCents || 0;
      }
    }
    return {
      ok: true,
      summary: {
        matchedCount: list.length,
        totalExpenseCents,
        totalRefundedCents,
        totalIncomeCents,
        netOutflowCents: totalExpenseCents - totalIncomeCents,
      },
      items: list.slice(0, 80).map(r => ({ ...r, bookName: '日常账本' })),
    };
  }

  // ---------------------------------------------------------------------------
  // 3. 一句话快记语义解析 + 外币折算 + 秒记胶囊
  // ---------------------------------------------------------------------------
  function syncManualQuickBar() {
    const deck = document.querySelector('#manual .manual-deck');
    const actions = deck?.querySelector('.manual-actions');
    if (!deck || !actions) return;

    let bar = el('manual-quick-bar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'manual-quick-bar';
      bar.className = 'ng-manual-quick-bar';
      bar.innerHTML = `
        <button type="button" class="ng-smart-entry-trigger" id="manual-smart-trigger">一句话/外币</button>
        <div class="ng-quick-capsules" id="manual-quick-capsules"></div>
        <button type="button" class="ng-quick-manage-btn" id="manual-quick-manage" aria-label="管理秒记胶囊">＋</button>`;
      const anchor = el('manual-tag-bar') || actions;
      anchor.before(bar);
    }

    el('manual-smart-trigger').onclick = () => openSmartEntryDialog('smart');
    el('manual-quick-manage').onclick = () => openSmartEntryDialog('templates');
    const list = el('manual-quick-capsules');
    const res = callNativeJson('quickEntryTemplates') || (!themeTwoIcons && {
      ok: true,
      templates: [],
      suggestions: [
        { title: '地铁通勤', merchant: '地铁', amountCents: 400, direction: 'EXPENSE', category: '交通', note: '', reimbursePending: false },
        { title: '工作简餐', merchant: '食堂午餐', amountCents: 1800, direction: 'EXPENSE', category: '餐饮', note: '', reimbursePending: false },
      ],
    });
    state.templatesCache = res;
    if (themeTwoIcons && !res?.ok) {
      list.innerHTML = `<div class="manual-presets-error" role="status"><span>${esc(res?.error || '一键入账模板读取失败')}</span><button type="button">重试</button></div>`;
      list.querySelector('button').onclick = syncManualQuickBar;
      return;
    }
    const rawItems = (res.templates && res.templates.length ? res.templates : res.suggestions || []);
    const activeDir = document.getElementById('manual')?.getAttribute('data-direction') === 'income' ? 'INCOME' : 'EXPENSE';
    const matchingDir = rawItems.filter(tpl => (tpl.direction || 'EXPENSE') === activeDir);
    const items = (themeTwoIcons && matchingDir.length
      ? [...matchingDir, ...rawItems.filter(tpl => (tpl.direction || 'EXPENSE') !== activeDir)]
      : rawItems).slice(0, 5);
    window.syncManualQuickBar = syncManualQuickBar;
    if (themeTwoIcons && !items.length) {
      list.innerHTML = '<button type="button" class="ng-quick-capsule manual-preset-add-pill" id="manual-quick-empty-add">＋ 添加常用秒记模板</button>';
      el('manual-quick-empty-add').onclick = () => openSmartEntryDialog('templates');
      return;
    }
    list.innerHTML = items.map((tpl, idx) => `
      <button type="button" class="ng-quick-capsule${tpl.direction === 'INCOME' ? ' is-income' : ''}" data-quick-idx="${idx}">
        ${themeTwoIcons ? `<span class="manual-preset-icon" aria-hidden="true">${themeTwoIcons.icon(tpl.category, tpl.direction)}</span>` : ''}
        <span>${esc(tpl.title)}</span><b>${tpl.direction === 'INCOME' ? '+' : ''}${fmtYuan(tpl.amountCents)}</b>
      </button>`).join('');

    list.querySelectorAll('[data-quick-idx]').forEach(btn => {
      btn.onclick = () => {
        const tpl = items[Number(btn.dataset.quickIdx)];
        if (!tpl) return;
        const submitRes = callNativeJson('submitQuickEntry', JSON.stringify({
          merchant: tpl.merchant,
          amountCents: tpl.amountCents,
          direction: tpl.direction || 'EXPENSE',
          category: tpl.category,
          subCategory: tpl.subCategory || '',
          note: tpl.note || '',
          reimbursePending: Boolean(tpl.reimbursePending),
          templateId: tpl.id || 0,
        }));
        if (!submitRes) {
          toast('请在 Android 应用中完成秒记入账');
          return;
        }
        if (!submitRes.ok) {
          toast(submitRes.error || '秒记入账失败');
          return;
        }
        window.refresh?.(true);
        if (typeof window.closeManual === 'function') window.closeManual(false);
        toast(`已秒记：${tpl.title} ${fmtYuan(tpl.amountCents)}`);
      };
    });
  }

  function getSmartEntries(res) {
    if (!res || !res.ok) return [];
    if (Array.isArray(res.entries) && res.entries.length) return res.entries;
    return [res];
  }

  function ensureSmartEntryDialog() {
    let dlg = el('smart-entry-dialog');
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.id = 'smart-entry-dialog';
    dlg.className = 'ng-dialog ng-smart-dialog';
    dlg.setAttribute('aria-labelledby', 'smart-dlg-title');
    dlg.innerHTML = `
      <header class="ng-dlg-header">
        <button type="button" class="ng-icon-btn" id="smart-close" aria-label="关闭"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
        <h2 id="smart-dlg-title">一句话快记</h2>
        <button type="button" class="ng-link-btn" id="smart-mode-toggle">秒记胶囊</button>
      </header>
      <div id="smart-entry-pane">
        <div class="ng-smart-examples">
          <button type="button" class="pf-voice-btn" id="pf-smart-voice-btn"><i class="fa-solid fa-microphone" aria-hidden="true"></i><span>离线语音说一笔</span></button>
          <button type="button" data-smart-sample="昨天晚饭火锅二百三十八块五">昨天晚饭火锅二百三十八块五</button>
          <button type="button" data-smart-sample="早饭包子八块五，地铁四块 #通勤">早饭包子八块五，地铁四块</button>
          <button type="button" data-smart-sample="ChatGPT 20 USD #AI">ChatGPT 20 USD #AI</button>
        </div>
        <textarea id="smart-entry-input" rows="2" maxlength="240" placeholder="说说或输入：昨天晚饭火锅二百三十八块五、早饭包子八块五 地铁四块 或 ChatGPT 20 USD #AI"></textarea>
        <div id="smart-fx-rate-row" class="ng-smart-fx-row" hidden>
          <div class="ng-fx-eq">
            <span id="smart-fx-label">1 USD =</span>
            <input type="number" id="smart-fx-rate-input" step="0.0001" min="0.0001" max="100000000"/>
            <span>CNY</span>
          </div>
          <span id="smart-fx-orig" class="ng-fx-orig"></span>
        </div>
        <div id="smart-entry-preview" class="ng-smart-preview"></div>
        <div class="ng-dlg-actions">
          <button type="button" class="ng-btn-secondary" id="smart-save-capsule" disabled>存为秒记胶囊</button>
          <button type="button" class="ng-btn-primary" id="smart-submit" disabled>立即入账</button>
        </div>
      </div>
      <div id="smart-templates-pane" hidden>
        <form id="smart-tpl-form" class="ng-tpl-form" novalidate>
          <input type="text" id="tpl-title" maxlength="20" placeholder="胶囊短名称（如：地铁通勤）" required/>
          <div class="ng-tpl-grid">
            <input type="text" id="tpl-merchant" maxlength="60" placeholder="商户/摘要" required/>
            <input type="number" id="tpl-amount" step="0.01" min="0.01" placeholder="金额 ¥" required/>
          </div>
          <div class="ng-tpl-grid">
            <input type="text" id="tpl-category" maxlength="40" placeholder="分类（如：交通）" value="餐饮" required/>
            <button type="submit" class="ng-btn-primary">添加胶囊</button>
          </div>
        </form>
        <div id="smart-tpl-list" class="ng-tpl-list"></div>
      </div>`;
    document.body.appendChild(dlg);

    el('smart-close').onclick = () => dlg.close();
    el('smart-mode-toggle').onclick = () => {
      const showTpl = el('smart-templates-pane').hidden;
      el('smart-entry-pane').hidden = showTpl;
      el('smart-templates-pane').hidden = !showTpl;
      el('smart-mode-toggle').textContent = showTpl ? '返回快记' : '秒记胶囊';
      if (showTpl) renderTemplatesManagerList();
    };
    if (el('pf-smart-voice-btn')) {
      el('pf-smart-voice-btn').onclick = () => window.PersonalFinanceSuite?.triggerOfflineVoice?.('smart');
    }
    dlg.querySelectorAll('[data-smart-sample]').forEach(btn => {
      btn.onclick = () => {
        el('smart-entry-input').value = btn.dataset.smartSample;
        updateSmartPreview();
      };
    });
    el('smart-entry-input').oninput = () => {
      clearTimeout(state.smartDebounce);
      state.smartDebounce = setTimeout(updateSmartPreview, 120);
    };
    el('smart-fx-rate-input').onchange = () => {
      const entries = getSmartEntries(state.lastSmartPreview);
      const code = entries.find(e => e.originalCurrency)?.originalCurrency || state.lastSmartPreview?.originalCurrency;
      const rate = Number(el('smart-fx-rate-input').value);
      if (code && Number.isFinite(rate) && rate > 0) {
        saveCustomFxRate(code, rate);
        updateSmartPreview();
      }
    };
    el('smart-submit').onclick = () => {
      const p = state.lastSmartPreview;
      if (!p || !p.ok) return;
      const entries = getSmartEntries(p);
      if (entries.length <= 1) {
        const item = entries[0] || p;
        const payload = {
          merchant: item.merchant,
          amountCents: item.amountCents,
          direction: item.direction,
          category: item.category,
          subCategory: item.subCategory || '',
          note: item.composedNote,
          reimbursePending: Boolean(item.reimbursePending),
        };
        if (typeof item.occurredAt === 'number' && Number.isFinite(item.occurredAt) && item.occurredAt > 0) {
          payload.occurredAt = Math.round(item.occurredAt);
        }
        const res = callNativeJson('submitQuickEntry', JSON.stringify(payload));
        if (!res?.ok) {
          toast(res?.error || '快记入账失败');
          return;
        }
        dlg.close();
        if (typeof window.closeManual === 'function') window.closeManual(false);
        window.refresh?.(true);
        toast(`已记一笔：${item.merchant} ${fmtYuan(item.amountCents)}`);
        return;
      }

      const selected = entries.filter((_, idx) => state.smartBatchSelected.has(idx));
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
      const res = callNativeJson('submitQuickEntryBatch', JSON.stringify({ entries: batchPayload }));
      if (!res?.ok) {
        toast(res?.error || '批量入账失败');
        return;
      }
      dlg.close();
      if (typeof window.closeManual === 'function') window.closeManual(false);
      window.refresh?.(true);
      toast(`已批量记入 ${res.count || selected.length} 笔账单`);
    };
    el('smart-save-capsule').onclick = () => {
      const p = state.lastSmartPreview;
      const entries = getSmartEntries(p);
      if (!p || !p.ok || entries.length !== 1) return;
      const item = entries[0];
      const res = callNativeJson('saveQuickEntryTemplate', JSON.stringify({
        id: 0,
        title: String(item.merchant).slice(0, 12),
        merchant: item.merchant,
        amountCents: item.amountCents,
        direction: item.direction,
        category: item.category,
        subCategory: item.subCategory || '',
        note: item.composedNote,
        reimbursePending: Boolean(item.reimbursePending),
      }));
      if (!res?.ok) {
        toast(res?.error || '胶囊保存失败');
        return;
      }
      syncManualQuickBar();
      toast('已保存为秒记胶囊');
    };
    el('smart-tpl-form').onsubmit = e => {
      e.preventDefault();
      const title = el('tpl-title').value.trim();
      const merchant = el('tpl-merchant').value.trim() || title;
      const amtYuan = Number(el('tpl-amount').value);
      const category = el('tpl-category').value.trim() || '其他';
      if (!title || !Number.isFinite(amtYuan) || amtYuan <= 0) {
        toast('请填写胶囊名称与有效金额');
        return;
      }
      const res = callNativeJson('saveQuickEntryTemplate', JSON.stringify({
        id: 0,
        title,
        merchant,
        amountCents: Math.round(amtYuan * 100),
        direction: 'EXPENSE',
        category,
        note: '',
        reimbursePending: false,
      }));
      if (!res?.ok) {
        toast(res?.error || '保存失败');
        return;
      }
      el('smart-tpl-form').reset();
      el('tpl-category').value = '餐饮';
      renderTemplatesManagerList();
      syncManualQuickBar();
      toast('已添加秒记胶囊');
    };
    return dlg;
  }

  function openSmartEntryDialog(tab = 'smart', prefillText = '', opts = {}) {
    if (Boolean(window.LedgerThemes?.isExtended?.()) && window.ThemeTwoSmartEntry?.open && el('smart-entry')) {
      window.ThemeTwoSmartEntry.open({ tab, prefillText, ...(opts && typeof opts === 'object' ? opts : {}) });
      return;
    }
    const dlg = ensureSmartEntryDialog();
    const showTpl = tab === 'templates';
    el('smart-entry-pane').hidden = showTpl;
    el('smart-templates-pane').hidden = !showTpl;
    el('smart-mode-toggle').textContent = showTpl ? '返回快记' : '秒记胶囊';
    if (!showTpl && typeof prefillText === 'string' && prefillText.trim()) {
      el('smart-entry-input').value = prefillText.trim().slice(0, 240);
    }
    if (showTpl) renderTemplatesManagerList();
    else updateSmartPreview();
    if (!dlg.open) dlg.showModal();
  }

  function renderSmartBadgesHtml(item) {
    return `
      ${item.timeLabel ? `<span class="ng-mini-badge is-time">${esc(item.timeLabel)}</span>` : ''}
      <span class="ng-mini-badge">${item.direction === 'INCOME' ? '收入' : '支出'} · ${esc(item.category)}</span>
      ${item.reimbursePending ? '<span class="ng-mini-badge is-amber">待报销（不计入预算）</span>' : ''}
      ${(item.tags || []).map(t => `<span class="ng-mini-badge">#${esc(t)}</span>`).join('')}`;
  }

  function updateBatchSubmitButton(submitBtn, entries) {
    const selected = entries.filter((_, idx) => state.smartBatchSelected.has(idx));
    const countEl = el('smart-batch-selected-count');
    if (countEl) countEl.textContent = String(selected.length);
    const toggleAllBtn = el('smart-batch-select-all');
    if (toggleAllBtn) toggleAllBtn.textContent = selected.length === entries.length ? '取消全选' : '全选';
    if (!selected.length) {
      submitBtn.disabled = true;
      submitBtn.textContent = '请至少勾选 1 笔';
      return;
    }
    submitBtn.disabled = false;
    const allExp = selected.every(item => item.direction !== 'INCOME');
    const allInc = selected.every(item => item.direction === 'INCOME');
    if (allExp || allInc) {
      const totalCents = selected.reduce((sum, item) => sum + Number(item.amountCents || 0), 0);
      submitBtn.textContent = `批量入账 ${selected.length} 笔（${fmtYuan(totalCents)}）`;
    } else {
      submitBtn.textContent = `批量入账 ${selected.length} 笔`;
    }
  }

  function renderBatchSmartPreview(previewEl, submitBtn, entries) {
    const selectedCount = entries.filter((_, idx) => state.smartBatchSelected.has(idx)).length;
    const allSelected = selectedCount === entries.length;
    previewEl.innerHTML = `
      <div class="ng-batch-summary">
        <span>已识别 ${entries.length} 笔 · 已选 <strong id="smart-batch-selected-count">${selectedCount}</strong> 笔</span>
        <button type="button" class="ng-link-btn" id="smart-batch-select-all">${allSelected ? '取消全选' : '全选'}</button>
      </div>
      <div class="ng-batch-list">
        ${entries.map((item, idx) => {
          const checked = state.smartBatchSelected.has(idx);
          return `
            <label class="ng-preview-card ng-batch-item${checked ? ' is-checked' : ''}" data-batch-idx="${idx}">
              <input type="checkbox" class="ng-batch-check" data-batch-check="${idx}" ${checked ? 'checked' : ''}/>
              <div class="ng-batch-body">
                <div class="ng-preview-head">
                  <strong>${esc(item.merchant)}</strong>
                  <b class="${item.direction === 'INCOME' ? 'is-income' : ''}">${item.direction === 'INCOME' ? '+' : '-'}${fmtYuan(item.amountCents)}</b>
                </div>
                <div class="ng-preview-meta">${renderSmartBadgesHtml(item)}</div>
                ${item.composedNote ? `<div class="ng-preview-note">备注留痕：${esc(item.composedNote)}</div>` : ''}
              </div>
            </label>`;
        }).join('')}
      </div>`;

    previewEl.querySelectorAll('[data-batch-check]').forEach(box => {
      box.onchange = () => {
        const idx = Number(box.dataset.batchCheck);
        const card = box.closest('.ng-batch-item');
        if (box.checked) {
          state.smartBatchSelected.add(idx);
          card?.classList.add('is-checked');
        } else {
          state.smartBatchSelected.delete(idx);
          card?.classList.remove('is-checked');
        }
        updateBatchSubmitButton(submitBtn, entries);
      };
    });

    const toggleAllBtn = el('smart-batch-select-all');
    if (toggleAllBtn) {
      toggleAllBtn.onclick = () => {
        const nextAll = state.smartBatchSelected.size !== entries.length;
        state.smartBatchSelected = nextAll ? new Set(entries.map((_, idx) => idx)) : new Set();
        previewEl.querySelectorAll('[data-batch-check]').forEach(box => {
          box.checked = nextAll;
          box.closest('.ng-batch-item')?.classList.toggle('is-checked', nextAll);
        });
        updateBatchSubmitButton(submitBtn, entries);
      };
    }

    updateBatchSubmitButton(submitBtn, entries);
  }

  function updateSmartPreview() {
    const raw = (el('smart-entry-input')?.value || '').trim();
    const previewEl = el('smart-entry-preview');
    const fxRow = el('smart-fx-rate-row');
    const submitBtn = el('smart-submit');
    const capBtn = el('smart-save-capsule');
    if (!previewEl) return;
    if (!raw) {
      state.lastSmartPreview = null;
      state.smartLastRawText = '';
      state.smartBatchSelected = new Set();
      fxRow.hidden = true;
      submitBtn.disabled = true;
      submitBtn.textContent = '立即入账';
      capBtn.disabled = true;
      previewEl.innerHTML = '<p class="ng-muted-line">支持中文口语金额、昨天/上周/几号相对时间、单句多笔、外币（USD / HKD / JPY / EUR / GBP / SGD / USDT）、#标签 与 待报销</p>';
      return;
    }
    const rates = loadCustomFxRates();
    const res = callNativeJson('parseQuickEntry', JSON.stringify({ text: raw, rates }));
    if (!res) {
      previewEl.innerHTML = '<p class="ng-muted-line">请在 Android 应用内体验实时解析入账</p>';
      submitBtn.disabled = true;
      submitBtn.textContent = '立即入账';
      capBtn.disabled = true;
      return;
    }
    state.lastSmartPreview = res;
    if (!res.ok) {
      fxRow.hidden = true;
      submitBtn.disabled = true;
      submitBtn.textContent = '立即入账';
      capBtn.disabled = true;
      previewEl.innerHTML = `<p class="ng-err-text">${esc(res.error || '未能识别金额')}</p>`;
      return;
    }
    const entries = getSmartEntries(res);
    const fxEntry = entries.find(e => e.originalCurrency);
    if (fxEntry) {
      fxRow.hidden = false;
      el('smart-fx-label').textContent = `1 ${fxEntry.originalCurrency} =`;
      el('smart-fx-rate-input').value = String(fxEntry.appliedRate);
      el('smart-fx-orig').textContent = `原币 ${fxEntry.originalAmountText} ${fxEntry.originalCurrency}`;
    } else {
      fxRow.hidden = true;
    }

    if (entries.length <= 1) {
      const item = entries[0] || res;
      state.smartLastRawText = raw;
      state.smartBatchSelected = new Set([0]);
      submitBtn.disabled = false;
      submitBtn.textContent = '立即入账';
      capBtn.disabled = false;
      previewEl.innerHTML = `
        <div class="ng-preview-card">
          <div class="ng-preview-head"><strong>${esc(item.merchant)}</strong><b class="${item.direction === 'INCOME' ? 'is-income' : ''}">${item.direction === 'INCOME' ? '+' : '-'}${fmtYuan(item.amountCents)}</b></div>
          <div class="ng-preview-meta">${renderSmartBadgesHtml(item)}</div>
          ${item.composedNote ? `<div class="ng-preview-note">备注留痕：${esc(item.composedNote)}</div>` : ''}
        </div>`;
      return;
    }

    if (state.smartLastRawText !== raw) {
      state.smartLastRawText = raw;
      state.smartBatchSelected = new Set(entries.map((_, idx) => idx));
    } else {
      state.smartBatchSelected = new Set([...state.smartBatchSelected].filter(idx => idx >= 0 && idx < entries.length));
    }
    capBtn.disabled = true;
    renderBatchSmartPreview(previewEl, submitBtn, entries);
  }

  function renderTemplatesManagerList() {
    const listEl = el('smart-tpl-list');
    if (!listEl) return;
    const res = callNativeJson('quickEntryTemplates');
    const items = res?.templates || [];
    if (!items.length) {
      listEl.innerHTML = '<p class="ng-empty-box">暂无自定义秒记胶囊，可在上方快速添加。</p>';
      return;
    }
    listEl.innerHTML = items.map(tpl => `
      <div class="ng-tpl-row">
        <div><strong>${esc(tpl.title)}</strong><small>${esc(tpl.merchant)} · ${esc(tpl.category)} · ${fmtYuan(tpl.amountCents)}</small></div>
        <button type="button" class="ng-del-mini" data-del-tpl="${tpl.id}">删除</button>
      </div>`).join('');
    listEl.querySelectorAll('[data-del-tpl]').forEach(btn => {
      btn.onclick = () => {
        const resDel = callNativeJson('deleteQuickEntryTemplate', Number(btn.dataset.delTpl));
        if (resDel?.ok) {
          renderTemplatesManagerList();
          syncManualQuickBar();
        }
      };
    });
  }

  // ---------------------------------------------------------------------------
  // 4. 订阅扣款哨兵 + 72h 冲动消费冷静池
  // ---------------------------------------------------------------------------
  function syncPlansSentinelAndCooling() {
    const isThemeTwo = Boolean(window.LedgerThemes?.isExtended?.());
    if (isThemeTwo) {
      el('plan-cooling-section')?.remove();
      el('plan-sentinel-banner')?.remove();
      return;
    }
    const details = el('plan-details');
    if (!details) return;
    const wishesSection = el('plan-wishes');
    const paymentsList = el('plan-payments');

    // A. Cooling Pool Section (Classic injects inline; Theme-2 routes to ThemeTwoCoolingPool)
    let coolingSection = el('plan-cooling-section');
    if (!coolingSection && wishesSection) {
      coolingSection = document.createElement('section');
      coolingSection.id = 'plan-cooling-section';
      coolingSection.className = 'plan-section ng-cooling-section';
      coolingSection.tabIndex = -1;
      coolingSection.setAttribute('aria-labelledby', 'plan-cooling-title');
      wishesSection.after(coolingSection);
    }

    // B. Subscription Sentinel Banner
    let sentinelBanner = el('plan-sentinel-banner');
    if (!sentinelBanner && paymentsList) {
      sentinelBanner = document.createElement('div');
      sentinelBanner.id = 'plan-sentinel-banner';
      sentinelBanner.className = 'ng-sentinel-banner';
      sentinelBanner.hidden = true;
      paymentsList.before(sentinelBanner);
    }

    const activeMonth = activeYearMonth();
    const data = callNativeJson('subscriptionSentinelOverview', activeMonth);
    if (!data || !data.ok) {
      if (sentinelBanner) sentinelBanner.hidden = true;
      if (coolingSection) renderCoolingSection(coolingSection, { activeItems: [], historyItems: [], totalSavedCents: 0, abandonedCount: 0 });
      if (isThemeTwo) window.ThemeTwoPlansToolbox?.sync?.({ cooling: { activeItems: [], historyItems: [], totalSavedCents: 0, abandonedCount: 0 } });
      return;
    }

    if (sentinelBanner) {
      const alerts = data.alerts || [];
      const renewals = data.upcomingRenewals || [];
      if (!alerts.length && !renewals.length) {
        sentinelBanner.hidden = true;
        sentinelBanner.innerHTML = '';
      } else {
        sentinelBanner.hidden = false;
        const alertsHtml = alerts.map(a => {
          const isHike = a.alertType === 'PRICE_HIKE';
          return `
            <div class="ng-sentinel-item ${isHike ? 'is-hike' : 'is-matched'}">
              <div>
                <strong>${isHike ? '订阅扣款涨价预警' : '订阅已自动核销防重记'} · ${esc(a.planName)}</strong>
                <small>${isHike ? `原定 ${fmtYuan(a.expectedCents)}，实扣 ${fmtYuan(a.actualCents)}` : `已关联本期账单 ${fmtYuan(a.actualCents)}`}</small>
              </div>
              <button type="button" class="ng-mini-dismiss" data-dismiss-alert="${a.id}">知道了</button>
            </div>`;
        }).join('');
        const renewalsHtml = renewals.map(r => `
          <div class="ng-sentinel-item is-upcoming">
            <div>
              <strong>续费评估 · ${esc(r.name)} (${r.daysLeft === 0 ? '今日到期' : `${r.daysLeft} 天后扣款`})</strong>
              <small>预计支出 ${fmtYuan(r.amountCents)}，如不再使用建议及时关闭自动续费</small>
            </div>
          </div>`).join('');
        sentinelBanner.innerHTML = alertsHtml + renewalsHtml;
        sentinelBanner.querySelectorAll('[data-dismiss-alert]').forEach(btn => {
          btn.onclick = () => {
            callNativeJson('dismissSentinelAlert', Number(btn.dataset.dismissAlert));
            syncPlansSentinelAndCooling();
          };
        });
      }
    }

    const coolingOverview = data.cooling || { activeItems: [], historyItems: [], totalSavedCents: 0, abandonedCount: 0 };
    if (coolingSection) {
      renderCoolingSection(coolingSection, coolingOverview);
    }
    if (isThemeTwo) {
      window.ThemeTwoPlansToolbox?.sync?.({ cooling: coolingOverview });
    }
  }

  function formatRemainingHours(ms) {
    if (ms <= 0) return '冷静期已满 · 请做理性决策';
    const hrs = Math.ceil(ms / 3600000);
    if (hrs >= 24) {
      const d = Math.floor(hrs / 24);
      const h = hrs % 24;
      return `还需冷静 ${d} 天${h ? ` ${h} 小时` : ''}`;
    }
    return `还需冷静 ${hrs} 小时`;
  }

  function renderCoolingSection(section, cooling) {
    const active = cooling.activeItems || [];
    const savedCents = cooling.totalSavedCents || 0;
    const abandoned = cooling.abandonedCount || 0;

    const activeHtml = active.map(item => `
      <article class="card ng-cooling-card" data-cooling-id="${item.id}" data-cooling-uid="${esc(item.uid)}" tabindex="-1">
        <div class="ng-cooling-head">
          <div>
            <h3>${esc(item.name)}</h3>
            <small>${esc(item.category)} · ${formatRemainingHours(item.remainingMs)}</small>
          </div>
          <strong>${fmtYuan(item.amountCents)}</strong>
        </div>
        <div class="ng-bar-track"><span style="inline-size:${Math.min(100, item.progressPct || 0)}%"></span></div>
        ${item.reason ? `<p class="ng-cooling-reason">想买理由：${esc(item.reason)}</p>` : ''}
        <div class="ng-cooling-actions">
          <button type="button" class="ng-btn-secondary" data-cool-abandon="${item.id}">不买了 · 省下</button>
          <button type="button" class="ng-btn-outline" data-cool-buy="${item.id}">确认入手</button>
        </div>
      </article>`).join('');

    section.innerHTML = `
      <div class="budget-heading">
        <h2 id="plan-cooling-title">${window.ThemeTwoCoolingPool && el('cooling-pool') ? '购物冷静期' : '冲动冷静池'}</h2>
        <div class="plan-heading-actions">
          ${window.ThemeTwoCoolingPool && el('cooling-pool')
            ? `<button type="button" class="ng-saved-badge" id="plan-cooling-open-hub">拔草已省 ${fmtYuan(savedCents)}${abandoned ? ` (${abandoned}次)` : ''} ›</button>`
            : `<span class="ng-saved-badge">已拔草省下 ${fmtYuan(savedCents)}${abandoned ? ` (${abandoned}次)` : ''}</span>`}
          <button type="button" id="plan-cooling-add">＋ 放冷静池</button>
        </div>
      </div>
      ${activeHtml || '<p class="card ng-cooling-empty">先别急着下单，把想买的东西放进 72 小时冷静池，让理性帮你省钱。</p>'}`;

    el('plan-cooling-add').onclick = () => openAddCoolingDialog();
    el('plan-cooling-open-hub')?.addEventListener('click', () => window.ThemeTwoCoolingPool?.open('active'));
    section.querySelectorAll('[data-cool-abandon]').forEach(btn => {
      btn.onclick = () => {
        const res = callNativeJson('resolveCoolingItem', JSON.stringify({
          id: Number(btn.dataset.coolAbandon),
          resolution: 'ABANDONED',
          syncToLedger: false,
        }));
        if (res?.ok) {
          syncPlansSentinelAndCooling();
          window.ThemeTwoHome?.refresh();
          window.ThemeTwoCoolingPool?.refresh?.();
          toast('理性拔草成功！已计入累计省钱战绩');
        } else toast(res?.error || '未能更新冷静项目');
      };
    });
    section.querySelectorAll('[data-cool-buy]').forEach(btn => {
      btn.onclick = () => {
        if (window.ThemeTwoCoolingPool && el('cooling-pool')) {
          window.ThemeTwoCoolingPool.openDecision(Number(btn.dataset.coolBuy));
          return;
        }
        const res = callNativeJson('resolveCoolingItem', JSON.stringify({
          id: Number(btn.dataset.coolBuy),
          resolution: 'PURCHASED',
          syncToLedger: true,
        }));
        if (res?.ok) {
          syncPlansSentinelAndCooling();
          window.refresh?.(true);
          toast('已确认入手并为你记入账单');
        } else toast(res?.error || '未能确认入手');
      };
    });
  }

  function openCoolingList(uid) {
    if (window.ThemeTwoCoolingPool && el('cooling-pool')) {
      if (uid) window.ThemeTwoCoolingPool.focusItem(uid);
      else window.ThemeTwoCoolingPool.open('active');
      return;
    }
    const data = callNativeJson('coolingPoolOverview');
    if (!data?.ok) { toast(data?.error || '读取冷静池失败'); return; }
    if (uid && !data.activeItems.some(item => item.uid === uid)) {
      window.ThemeTwoHome?.refresh();
      toast('该项目已不在冷静池');
      return;
    }
    if (!data.activeItems.length) { openAddCoolingDialog(); return; }
    window.go('plans', null, false);
    scheduleSync('plans');
    requestAnimationFrame(() => {
      const section = el('plan-cooling-section');
      const target = uid ? section?.querySelector(`[data-cooling-uid="${CSS.escape(uid)}"]`) : section;
      if (!target) { toast('未能显示冷静项目'); return; }
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: uid ? 'center' : 'start' });
    });
  }

  function openAddCoolingDialog() {
    if (window.ThemeTwoCoolingPool && el('cooling-pool')) {
      window.ThemeTwoCoolingPool.open('create');
      return;
    }
    let dlg = el('add-cooling-dialog');
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'add-cooling-dialog';
      dlg.className = 'ng-dialog';
      dlg.setAttribute('aria-labelledby', 'cool-dlg-title');
      dlg.innerHTML = `
        <header class="ng-dlg-header">
          <button type="button" class="ng-icon-btn" id="cool-close" aria-label="关闭"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
          <h2 id="cool-dlg-title">放入冲动冷静池</h2>
          <span></span>
        </header>
        <form id="cool-add-form" class="ng-cool-form" novalidate>
          <label>想买什么<input type="text" id="cool-name" maxlength="60" placeholder="如：降噪耳机 / 机械键盘" required/></label>
          <label>预计花费（元）<input type="number" id="cool-amount" step="0.01" min="0.01" placeholder="0.00" required/></label>
          <label>冷静倒计时
            <select id="cool-hours">
              <option value="24">24 小时（小额试水）</option>
              <option value="72" selected>72 小时（经典 3 天冷静）</option>
              <option value="168">7 天（大额决策）</option>
              <option value="336">14 天（重度种草防吃灰）</option>
            </select>
          </label>
          <label>想买理由（选填）<input type="text" id="cool-reason" maxlength="120" placeholder="写下原因，冷静期满再看还值不值得"/></label>
          <div class="ng-dlg-actions">
            <button type="button" class="ng-btn-secondary" id="cool-cancel">取消</button>
            <button type="submit" class="ng-btn-primary">开始冷静倒计时</button>
          </div>
        </form>`;
      document.body.appendChild(dlg);
      el('cool-close').onclick = () => dlg.close();
      el('cool-cancel').onclick = () => dlg.close();
      el('cool-add-form').onsubmit = e => {
        e.preventDefault();
        const name = el('cool-name').value.trim();
        const amt = Number(el('cool-amount').value);
        const coolingHours = Number(el('cool-hours').value) || 72;
        const reason = el('cool-reason').value.trim();
        if (!name || !Number.isFinite(amt) || amt <= 0) {
          toast('请输入名称与大于 0 的金额');
          return;
        }
        const res = callNativeJson('addCoolingItem', JSON.stringify({
          name,
          amountCents: Math.round(amt * 100),
          category: '购物',
          reason,
          coolingHours,
        }));
        if (!res?.ok) {
          toast(res?.error || '添加失败');
          return;
        }
        el('cool-add-form').reset();
        dlg.close();
        syncPlansSentinelAndCooling();
        window.ThemeTwoHome?.refresh();
        toast('已放入冷静池，祝你理性消费');
      };
    }
    if (!dlg.open) dlg.showModal();
  }

  // ---------------------------------------------------------------------------
  // 5. 7 天体验 VIP 个人价值成绩单
  // ---------------------------------------------------------------------------
  function syncVipValueReportCards() {
    if (Boolean(window.LedgerThemes?.isExtended?.())) {
      el('vip-quick-paste-bar')?.remove();
      el('vip-value-report-benefits')?.remove();
      el('vip-value-report-plans')?.remove();
      return;
    }
    const bridge = nativeBridge();
    const plansFooter = document.querySelector('#vip-plans .vip-purchase');
    const redeemBtn = el('vip-redeem-open');
    if (plansFooter && redeemBtn && !el('vip-quick-paste-bar')) {
      const quickBar = document.createElement('button');
      quickBar.type = 'button';
      quickBar.id = 'vip-quick-paste-bar';
      quickBar.className = 'vip-quick-paste-bar';
      quickBar.innerHTML = '<span><i class="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i> 粘贴口令 / 兑换码一键激活</span><span>点击识别 ›</span>';
      redeemBtn.before(quickBar);
      quickBar.onclick = () => {
        const detected = String(bridge?.detectClipboardRedeemCode?.() || '').trim().toUpperCase();
        if (detected.startsWith('77VIP-')) {
          window.LedgerVip?.openRedeem?.(detected);
        } else if (detected.startsWith('77INV-')) {
          window.LedgerEnhancements?.openReferralSheet?.(detected);
        } else if (detected.startsWith('77BOOK-')) {
          window.LedgerBooks?.openJoinSharedBookSheet?.(detected);
        } else {
          toast('请先复制 77VIP / 77INV 口令，或直接输入兑换码');
          window.LedgerVip?.openRedeem?.('');
        }
      };
    }

    const report = callNativeJson('vipValueReport');
    if (!report || !report.ok) return;

    let cloud = null;
    try { cloud = bridge?.cloudState ? JSON.parse(bridge.cloudState()) : null; } catch (_) {}
    const trialPitch = cloud?.vipIsTrial
      ? `体验期效率战报：已为你节省约 ${report.savedMinutesEstimate || 0} 分钟手动记账`
      : '持续守护你的每一笔收支';

    const targets = [
      { pageId: 'vip-benefits', anchor: document.querySelector('#vip-benefits .vip-section'), id: 'vip-value-report-benefits' },
      { pageId: 'vip-plans', anchor: document.querySelector('#vip-plans .vip-section'), id: 'vip-value-report-plans' },
    ];
    for (const t of targets) {
      if (!t.anchor) continue;
      let card = el(t.id);
      if (!card) {
        card = document.createElement('section');
        card.id = t.id;
        card.className = 'vip-section ng-vip-value-card';
        t.anchor.before(card);
      }
      card.innerHTML = `
        <div class="ng-vip-value-inner">
          <div class="ng-vip-value-head">
            <strong>77记账 · 个人使用价值成绩单</strong>
            <span>${esc(trialPitch)}</span>
          </div>
          <div class="ng-vip-value-grid">
            <div><b>${report.autoAndImportCount || 0} 笔</b><small>无感/智能导入</small></div>
            <div><b>${report.savedMinutesEstimate || 0} 分钟</b><small>预估节省记账时间</small></div>
            <div><b>${report.evidenceCount || 0} 份</b><small>留存账单凭证</small></div>
            <div><b>${report.customBooksCount || 0} 个</b><small>已建专项账本</small></div>
          </div>
          <p class="ng-vip-value-foot">已配置 ${report.aliasRulesCount || 0} 条智能归类/店名记忆 · 冷静池已省 ${fmtYuan(report.coolingSavedCents || 0)}</p>
        </div>`;
    }
  }

  // ---------------------------------------------------------------------------
  // 6. 收款方店名纠错记忆 (Payee Alias - 严格不动初始 editorDirty 状态)
  // ---------------------------------------------------------------------------
  function syncPayeeAliasOptIn() {
    const panel = el('record-panel');
    const merchantInput = el('merchant');
    const identityBox = document.querySelector('#import-form .record-identity');
    if (!panel || !merchantInput || !identityBox) return;

    if (!panel.open) {
      state.merchantBaseline = '';
      const opt = el('payee-alias-optin');
      if (opt) opt.hidden = true;
      return;
    }

    const viewing = panel.classList.contains('record-viewing');
    const loadedMerchant = String(merchantInput.value || '').trim();
    if (viewing) {
      if (loadedMerchant) state.merchantBaseline = loadedMerchant;
    } else if (!state.merchantBaseline && loadedMerchant) {
      state.merchantBaseline = loadedMerchant;
    }

    let opt = el('payee-alias-optin');
    if (!opt) {
      opt = document.createElement('div');
      opt.id = 'payee-alias-optin';
      opt.className = 'ng-alias-optin';
      opt.hidden = true;
      opt.innerHTML = `
        <label class="ng-alias-check">
          <input type="checkbox" id="payee-alias-remember" checked/>
          <span id="payee-alias-remember-label"></span>
        </label>
        <div class="ng-alias-subrow">
          <label class="ng-alias-history-check">
            <input type="checkbox" id="payee-alias-apply-history" checked/>
            <span>同步更新历史同名账单</span>
          </label>
          <button type="button" class="ng-link-btn" id="payee-alias-manage-btn">店名词典</button>
        </div>`;
      identityBox.after(opt);

      merchantInput.addEventListener('input', refreshPayeeAliasOptIn);
      el('payee-alias-manage-btn').onclick = () => openPayeeAliasesDialog();
      const form = el('import-form');
      if (form && !form._ngAliasBound) {
        form._ngAliasBound = true;
        form.addEventListener('submit', () => {
          const box = el('payee-alias-optin');
          const rem = el('payee-alias-remember');
          const raw = state.merchantBaseline.trim();
          const next = merchantInput.value.trim();
          const isRefund = Boolean(el('refund-summary') && !el('refund-summary').hidden);
          if (box && !box.hidden && !isRefund && rem?.checked && raw && next && raw !== next) {
            callNativeJson('savePayeeAlias', JSON.stringify({
              rawPayee: raw,
              displayName: next,
              applyHistory: Boolean(el('payee-alias-apply-history')?.checked),
            }));
          }
        }, true);
      }
    }
    refreshPayeeAliasOptIn();
  }

  function refreshPayeeAliasOptIn() {
    const panel = el('record-panel');
    const opt = el('payee-alias-optin');
    const merchantInput = el('merchant');
    if (!panel || !opt || !merchantInput) return;

    const isRefund = Boolean(el('refund-summary') && !el('refund-summary').hidden);
    const editable = panel.open && !panel.classList.contains('record-viewing') && !isRefund;
    const raw = state.merchantBaseline.trim();
    const cur = merchantInput.value.trim();
    const changed = editable && raw.length > 0 && cur.length > 0 && raw !== cur;
    opt.hidden = !changed;
    if (changed) {
      el('payee-alias-remember-label').textContent = `记住店名：以后「${raw}」自动显示为「${cur}」`;
    }
  }

  function openPayeeAliasesDialog(opts = {}) {
    const returnToRules = Boolean(opts && opts.returnToRules);
    if (typeof window.showSheet === 'function') {
      const backRow = returnToRules
        ? '<div class="ng-sheet-back-row"><button type="button" class="hub-pill-link" id="ng-alias-back-rules">‹ 返回归类规则</button></div>'
        : '';
      window.showSheet(
        '收款方店名记忆词典',
        `<div class="ng-sheet-aliases">
          ${backRow}
          <form id="alias-add-form" class="ng-tpl-form" novalidate>
            <div class="ng-tpl-grid">
              <input type="text" id="alias-raw-input" maxlength="80" placeholder="原始工商全称" required/>
              <input type="text" id="alias-display-input" maxlength="80" placeholder="展示店名（如瑞幸）" required/>
            </div>
            <div class="ng-dlg-actions">
              <label class="ng-alias-history-check"><input type="checkbox" id="alias-form-apply-history" checked/><span>回溯历史账单</span></label>
              <button type="submit" class="ng-btn-primary">保存映射</button>
            </div>
          </form>
          <div id="payee-aliases-list" class="ng-tpl-list"></div>
        </div>`,
        'payee-aliases',
      );
      if (returnToRules) {
        el('ng-alias-back-rules')?.addEventListener('click', () => {
          if (el('backup-center')?.dataset?.step === 'merchant-rules') {
            window.closeSheet?.();
          } else {
            window.LedgerMerchantRules?.openSheet?.();
          }
        });
      }
      el('alias-add-form')?.addEventListener('submit', e => {
        e.preventDefault();
        const rawPayee = el('alias-raw-input').value.trim();
        const displayName = el('alias-display-input').value.trim();
        if (!rawPayee || !displayName || rawPayee === displayName) {
          toast('请填写不同的原始收款方与展示店名');
          return;
        }
        const res = callNativeJson('savePayeeAlias', JSON.stringify({
          rawPayee,
          displayName,
          applyHistory: Boolean(el('alias-form-apply-history').checked),
        }));
        if (!res?.ok) {
          toast(res?.error || '保存失败');
          return;
        }
        el('alias-add-form').reset();
        renderPayeeAliasesList();
        window.refresh?.(true);
        toast(`已记住映射${res.updatedRecordsCount ? `并更新 ${res.updatedRecordsCount} 笔历史账单` : ''}`);
      });
      renderPayeeAliasesList();
      return;
    }

    let dlg = el('payee-aliases-dialog');
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'payee-aliases-dialog';
      dlg.className = 'ng-dialog';
      dlg.setAttribute('aria-labelledby', 'alias-dlg-title');
      dlg.innerHTML = `
        <header class="ng-dlg-header">
          <button type="button" class="ng-icon-btn" id="alias-close" aria-label="关闭"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
          <h2 id="alias-dlg-title">收款方店名记忆词典</h2>
          <span></span>
        </header>
        <form id="alias-add-form" class="ng-tpl-form" novalidate>
          <div class="ng-tpl-grid">
            <input type="text" id="alias-raw-input" maxlength="80" placeholder="原始工商全称" required/>
            <input type="text" id="alias-display-input" maxlength="80" placeholder="展示店名（如瑞幸）" required/>
          </div>
          <div class="ng-dlg-actions">
            <label class="ng-alias-history-check"><input type="checkbox" id="alias-form-apply-history" checked/><span>回溯历史账单</span></label>
            <button type="submit" class="ng-btn-primary">保存映射</button>
          </div>
        </form>
        <div id="payee-aliases-list" class="ng-tpl-list"></div>`;
      document.body.appendChild(dlg);
      el('alias-close').onclick = () => dlg.close();
      el('alias-add-form').onsubmit = e => {
        e.preventDefault();
        const rawPayee = el('alias-raw-input').value.trim();
        const displayName = el('alias-display-input').value.trim();
        if (!rawPayee || !displayName || rawPayee === displayName) {
          toast('请填写不同的原始收款方与展示店名');
          return;
        }
        const res = callNativeJson('savePayeeAlias', JSON.stringify({
          rawPayee,
          displayName,
          applyHistory: Boolean(el('alias-form-apply-history').checked),
        }));
        if (!res?.ok) {
          toast(res?.error || '保存失败');
          return;
        }
        el('alias-add-form').reset();
        renderPayeeAliasesList();
        window.refresh?.(true);
        toast(`已记住映射${res.updatedRecordsCount ? `并更新 ${res.updatedRecordsCount} 笔历史账单` : ''}`);
      };
    }
    renderPayeeAliasesList();
    if (!dlg.open) dlg.showModal();
  }

  function renderPayeeAliasesList() {
    const listEl = el('payee-aliases-list');
    if (!listEl) return;
    const res = callNativeJson('payeeAliases');
    const items = res?.items || [];
    if (!items.length) {
      listEl.innerHTML = '<p class="ng-empty-box">暂无店名记忆，在账单编辑页修改商户名称即可快捷记住，或在此直接添加。</p>';
      return;
    }
    listEl.innerHTML = items.map(item => `
      <div class="ng-tpl-row">
        <div><strong>${esc(item.rawPayee)} → ${esc(item.displayName)}</strong><small>已自动命中 ${item.hitCount || 0} 次</small></div>
        <button type="button" class="ng-del-mini" data-del-alias="${esc(item.rawPayee)}">删除</button>
      </div>`).join('');
    listEl.querySelectorAll('[data-del-alias]').forEach(btn => {
      btn.onclick = () => {
        const resDel = callNativeJson('deletePayeeAlias', btn.dataset.delAlias);
        if (resDel?.ok) renderPayeeAliasesList();
      };
    });
  }

  function injectAliasTabInRulesSheet() {
    if (Boolean(window.LedgerThemes?.isExtended?.())) {
      document.querySelectorAll('.ng-rules-alias-bar').forEach(node => node.remove());
      return;
    }
    const backup = el('backup-center');
    const sheet = el('sheet');
    let container = null;
    if (backup && backup.classList.contains('mobile-active') && backup.dataset?.step === 'merchant-rules') {
      container = el('backup-page-body')?.querySelector('.merchant-rules-sheet') || el('backup-page-body');
    } else if (sheet?.open) {
      const title = el('sheet-title')?.textContent || '';
      const variant = sheet.dataset?.sheetVariant || '';
      if (variant === 'merchant-rules' || title.includes('规则') || title.includes('商户')) {
        container = el('sheet-content')?.querySelector('.merchant-rules-sheet') || el('sheet-content');
      }
    }
    if (!container || el('ng-open-alias-from-rules')) return;
    const bar = document.createElement('div');
    bar.className = 'ng-rules-alias-bar';
    bar.innerHTML = `<span>想要把“上海某某餐饮有限公司”自动美化成清爽店名？</span><button type="button" class="ng-link-btn" id="ng-open-alias-from-rules">店名纠错词典</button>`;
    container.prepend(bar);
    el('ng-open-alias-from-rules').onclick = () => openPayeeAliasesDialog({ returnToRules: true });
  }

  // ---------------------------------------------------------------------------
  // 7. Boot & Event-Driven Lifecycle (Zero Monkey-Patches)
  // ---------------------------------------------------------------------------
  function boot() {
    const bus = window.LedgerLifecycle;
    if (bus) {
      bus.on('page', ({ id } = {}) => {
        if (id === 'ledger') scheduleSync('search');
        else if (id === 'stats') scheduleSync('stats');
        else if (id === 'monthly-review') scheduleSync('review');
        else if (id === 'plans') scheduleSync('plans');
        else if (id === 'manual') scheduleSync('manual');
        else if (id === 'backup-center') scheduleSync('rules');
        else if (id === 'vip-benefits' || id === 'vip-plans') scheduleSync('vip');
      });
      bus.on('backup-render', ({ step } = {}) => {
        if (step === 'merchant-rules') scheduleSync('rules');
      });
      bus.on('render', ({ page: p } = {}) => {
        scheduleSync('plans', 'vip');
        if (p === 'ledger') scheduleSync('search');
        if (p === 'monthly-review') scheduleSync('review');
      });
      bus.on('stats', () => scheduleSync('stats'));
      bus.on('manual', () => scheduleSync('manual'));
      bus.on('record', () => scheduleSync('record'));
      bus.on('sheet', ({ action } = {}) => {
        if (action === 'open') scheduleSync('rules');
      });
      bus.on('bars', () => {
        scheduleSync('plans');
        scheduleSync('vip');
      });
      bus.on('refresh', () => scheduleSync('all'));
    }

    scheduleSync('all');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    queueMicrotask(boot);
  }

  window.NextGenGrowth = {
    openWrappedDialog,
    openAdvancedSearchDialog,
    openSmartEntryDialog,
    openPayeeAliasesDialog,
    openCoolingList,
    syncAll: () => scheduleSync('all'),
  };
})();
