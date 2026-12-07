'use strict';

function themeTwoActiveHubPage(assets) {
  const backSvg = `<svg class="budget-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m5.3 2.5 5.3 5.5-5.3 5.5" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  return `<section id="active-hub" class="screen app active-hub-page" aria-labelledby="ah-title" inert>
    <header class="ah-header">
      <button type="button" id="ah-back-btn" class="ah-back" aria-label="返回">${backSvg}</button>
      <h1 id="ah-title" class="ah-title" tabindex="-1">进行中账务总览</h1>
      <button type="button" id="ah-add-btn" class="ah-add"><span class="hub-pill-face is-peach">＋ 新建</span></button>
    </header>
    <div id="ah-body" class="ah-body"></div>
  </section>`;
}

window.ThemeTwoActiveHub = (() => {
  const ui = {
    returnPage: 'home',
  };
  let bound = false;
  let cardMap = new Map();

  function el(id) { return document.getElementById(id); }
  function assetsRoot() { return window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/'; }
  function esc(v) {
    return typeof window.escapeText === 'function'
      ? window.escapeText(v)
      : String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function fmtCompact(cents) {
    const abs = Math.abs(Number(cents || 0));
    if (typeof planCurrency === 'function') return planCurrency(abs);
    if (typeof window.planCurrency === 'function') return window.planCurrency(abs);
    const whole = Math.floor(abs / 100).toLocaleString('en-US');
    const rem = abs % 100;
    return rem ? `¥${whole}.${String(rem).padStart(2, '0')}` : `¥${whole}`;
  }
  function fmtExact(cents) {
    const abs = Math.abs(Number(cents || 0));
    if (typeof fullPlanMoney === 'function') return fullPlanMoney(abs);
    if (typeof window.fullPlanMoney === 'function') return window.fullPlanMoney(abs);
    return `¥${Math.floor(abs / 100).toLocaleString('en-US')}.${String(abs % 100).padStart(2, '0')}`;
  }

  function render() {
    const body = el('ah-body');
    if (!body || !window.ThemeTwoHome?.collectSnapshot) return false;
    bindChrome();

    const plans = (typeof ledgerView !== 'undefined' && ledgerView?.summary?.plans) || {};
    const snap = window.ThemeTwoHome.collectSnapshot(plans);
    cardMap = snap.cards;
    const assets = assetsRoot();

    const ws = snap.wishSummary;
    const ps = snap.paymentSummary;
    const is = snap.iouSummary;
    const cg = snap.coolGearSummary;
    const netSign = is.netCents >= 0 ? '+' : '−';

    const statusBadge = snap.totalCount > 0
      ? `<span class="hub-tag is-mint is-glass">● 共 ${snap.totalCount} 项进行中${ws.readyCount ? ` · ${ws.readyCount} 可圆梦` : ''}</span>`
      : `<span class="hub-tag is-peach is-glass">当前暂无活跃事项</span>`;

    const heroHtml = `<section class="ah-pano-hero" aria-label="五大账务维度总览">
      <img class="ah-pano-clay" src="${assets}wish-dream-clay.webp" alt="" decoding="async" draggable="false">
      <div class="ah-pano-head">
        ${statusBadge}
        <p class="ah-pano-title">五大生活账务动态一屏总控</p>
      </div>
      <div class="ah-pano-grid">
        <button type="button" class="ah-quad" data-ah-nav="wish">
          <span class="ah-quad-top"><span>心愿已攒</span><span class="hub-chev">›</span></span>
          <strong class="ah-quad-val">${esc(fmtCompact(ws.savedCents))}</strong>
          <span class="ah-quad-sub">${snap.wishes.length ? `${snap.wishes.length} 个目标 · 达成 ${ws.overallPct}%` : '定目标攒钱圆梦'}</span>
        </button>
        <button type="button" class="ah-quad" data-ah-nav="payment">
          <span class="ah-quad-top"><span>近30天待缴</span><span class="hub-chev">›</span></span>
          <strong class="ah-quad-val is-coral">${esc(fmtExact(ps.totalCents))}</strong>
          <span class="ah-quad-sub">${ps.nearest ? `${ps.nearest.dueChip} · 共 ${snap.payments.length} 笔` : '近期无待扣账期'}</span>
        </button>
        <button type="button" class="ah-quad" data-ah-nav="iou">
          <span class="ah-quad-top"><span>借还净回流</span><span class="hub-chev">›</span></span>
          <strong class="ah-quad-val ${is.netCents >= 0 ? 'is-mint' : 'is-coral'}">${netSign}${esc(fmtCompact(Math.abs(is.netCents)))}</strong>
          <span class="ah-quad-sub">待收 ${esc(fmtCompact(is.receivableCents))} · 待还 ${esc(fmtCompact(is.payableCents))}</span>
        </button>
        <button type="button" class="ah-quad" data-ah-nav="coolgear">
          <span class="ah-quad-top"><span>冷静池 · 装备</span><span class="hub-chev">›</span></span>
          <strong class="ah-quad-val is-lav">${cg.frozenCents > 0 ? `${esc(fmtCompact(cg.frozenCents))} 暂缓` : `${esc(fmtCompact(cg.dailyBurnCents))}/天`}</strong>
          <span class="ah-quad-sub">冷静 ${snap.coolings.length} 项 · 装备 ${snap.gears.length} 件</span>
        </button>
      </div>
    </section>`;

    const groups = [];
    if (snap.wishes.length) {
      groups.push(`<section class="ah-group">
        <header class="ah-group-head">
          <h2>心愿储蓄 · ${snap.wishes.length}</h2>
          <button type="button" class="ah-group-link" data-ah-nav="wish-archive">圆梦馆与归档 ›</button>
        </header>
        <div class="hub-ed-sheet"><div class="hub-ed-list">${snap.wishes.map(window.ThemeTwoHome.renderWishRow).join('')}</div></div>
      </section>`);
    }
    if (snap.payments.length) {
      groups.push(`<section class="ah-group">
        <header class="ah-group-head">
          <h2>近期缴费与订阅 · ${snap.payments.length}</h2>
          <button type="button" class="ah-group-link" data-ah-nav="payment">全部计划与已缴 ›</button>
        </header>
        <div class="hub-ed-sheet"><div class="hub-ed-list">${snap.payments.map(window.ThemeTwoHome.renderPaymentRow).join('')}</div></div>
      </section>`);
    }
    if (snap.ious.length) {
      groups.push(`<section class="ah-group">
        <header class="ah-group-head">
          <h2>借还与押金往来 · ${snap.ious.length}</h2>
          <button type="button" class="ah-group-link" data-ah-nav="iou">往来与人情簿 ›</button>
        </header>
        <div class="hub-ed-sheet"><div class="hub-ed-list">${snap.ious.map(window.ThemeTwoHome.renderIouRow).join('')}</div></div>
      </section>`);
    }
    if (snap.coolings.length) {
      groups.push(`<section class="ah-group">
        <header class="ah-group-head">
          <h2>购物冷静池 · ${snap.coolings.length}</h2>
          <button type="button" class="ah-group-link" data-ah-nav="cooling">冷静池与省钱榜 ›</button>
        </header>
        <div class="hub-ed-sheet"><div class="hub-ed-list">${snap.coolings.map(window.ThemeTwoHome.renderCoolingRow).join('')}</div></div>
      </section>`);
    }
    if (snap.gears.length) {
      groups.push(`<section class="ah-group">
        <header class="ah-group-head">
          <h2>在役装备回本 · ${snap.gears.length}</h2>
          <button type="button" class="ah-group-link" data-ah-nav="gear">在役与退役库 ›</button>
        </header>
        <div class="hub-ed-sheet"><div class="hub-ed-list">${snap.gears.map(window.ThemeTwoHome.renderGearRow).join('')}</div></div>
      </section>`);
    }

    if (!groups.length) {
      groups.push(`<div class="hub-empty-stage">
        <img class="hub-empty-clay" src="${assets}wish-jar-clay.webp" alt="" decoding="async">
        <div class="hub-empty-copy">
          <h3>当前没有任何进行中事项</h3>
          <p>点击右上角「＋ 新建」即可创建心愿储蓄、周期缴费、借还押金或冷静期商品。</p>
        </div>
      </div>`);
    }

    if (typeof window.setPlanRows === 'function') {
      window.setPlanRows(body, heroHtml + groups.join(''));
    } else {
      body.innerHTML = heroHtml + groups.join('');
    }
    return true;
  }

  function navigateHub(dest, trigger) {
    if (dest === 'wish') {
      window.ThemeTwoWishSavings?.open?.({ tab: 'active', returnPage: 'active-hub' }, trigger);
    } else if (dest === 'wish-archive') {
      window.ThemeTwoWishSavings?.open?.({ tab: 'archive', returnPage: 'active-hub' }, trigger);
    } else if (dest === 'payment') {
      window.ThemeTwoPaymentPlans?.open?.({ returnPage: 'active-hub', trigger });
    } else if (dest === 'iou') {
      window.ThemeTwoSocialLedger?.open?.('iou', null, false, { returnPage: 'active-hub' });
    } else if (dest === 'cooling') {
      window.ThemeTwoCoolingPool?.open?.('active');
    } else if (dest === 'gear' || dest === 'coolgear') {
      window.ThemeTwoGearStudio?.open?.('active', null, { returnPage: 'active-hub' });
    }
  }

  function bindChrome() {
    if (bound) return;
    const screen = el('active-hub');
    if (!screen) return;
    bound = true;

    el('ah-back-btn').onclick = () => back();
    el('ah-add-btn').onclick = e => window.ThemeTwoHome?.openQuickCreateSheet?.(e.currentTarget, 'active-hub');

    screen.addEventListener('click', e => {
      const btn = e.target.closest('button');
      if (!btn || btn.id === 'ah-back-btn' || btn.id === 'ah-add-btn') return;
      const d = btn.dataset;
      if (d.ahNav) {
        navigateHub(d.ahNav, btn);
      } else if (d.card) {
        const c = cardMap.get(d.card);
        if (c) ('cardAction' in d && c.act ? c.act() : c.open('active-hub'));
      }
    });
  }

  function open(opts = {}) {
    if (!el('active-hub')) return false;
    const cur = typeof page === 'string' ? page : window.page;
    if (opts.returnPage && opts.returnPage !== 'active-hub') ui.returnPage = opts.returnPage;
    else if (cur && cur !== 'active-hub') ui.returnPage = cur;
    if (typeof window.go === 'function' && cur !== 'active-hub') {
      window.go('active-hub', null, false);
    }
    render();
    const screen = el('active-hub');
    if (screen) screen.scrollTop = 0;
    el('ah-title')?.focus({ preventScroll: true });
    window.remember?.();
    return true;
  }

  function back() {
    const dest = ui.returnPage && ui.returnPage !== 'active-hub' ? ui.returnPage : 'home';
    if (typeof window.go === 'function') {
      window.go(dest, null, false);
      return true;
    }
    return false;
  }

  function refresh() {
    if (typeof page === 'string' && page === 'active-hub') render();
  }

  function state() {
    return { returnPage: ui.returnPage };
  }

  function restore(saved) {
    if (!el('active-hub')) return;
    ui.returnPage = saved?.returnPage && saved.returnPage !== 'active-hub' ? saved.returnPage : 'home';
    if (typeof window.go === 'function') window.go('active-hub', null, false);
    render();
  }

  return { open, back, refresh, render, state, restore };
})();
