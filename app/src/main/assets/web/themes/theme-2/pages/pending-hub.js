'use strict';

function themeTwoPendingHubPage(assets) {
  const backSvg = `<svg class="budget-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>`;
  return `<section id="pending-hub" class="screen app pending-hub-page" aria-labelledby="ph-title" inert>
    <header class="ph-header">
      <button type="button" id="ph-back-btn" class="ph-back" aria-label="返回">${backSvg}</button>
      <h1 id="ph-title" class="ph-title" tabindex="-1">待处理事项</h1>
      <button type="button" id="ph-book-btn" class="ph-book-pill" aria-label="切换账本">
        <i class="ph-book-dot" id="ph-book-dot"></i>
        <span id="ph-book-name">日常账本</span>
      </button>
    </header>
    <div id="ph-body" class="ph-body"></div>
  </section>`;
}

window.ThemeTwoPendingHub = (() => {
  const VALID_FILTERS = new Set(['all', 'outflow', 'inflow', 'milestone']);
  const chevronSvg = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>';

  const ui = {
    returnPage: 'home',
    filter: 'all',
    bookKey: '',
    prevTaskMap: new Map(),
    sessionResolved: [],
    currentTasks: [],
  };
  let bound = false;

  function el(id) { return document.getElementById(id); }
  function assetsRoot() { return window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/'; }

  function esc(val) {
    if (typeof window.escapeText === 'function') return window.escapeText(val);
    return String(val ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function fmtMoney(cents) {
    const abs = Math.abs(Math.round(Number(cents || 0)));
    if (typeof window.money === 'function') return window.money(abs);
    return (abs / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function fmtCompact(cents) {
    const abs = Math.abs(Math.round(Number(cents || 0)));
    if (typeof window.planCurrency === 'function') return window.planCurrency(abs);
    const whole = Math.floor(abs / 100).toLocaleString('en-US');
    const rem = abs % 100;
    return rem ? `¥${whole}.${String(rem).padStart(2, '0')}` : `¥${whole}`;
  }

  function fmtSignedSmart(cents, sign) {
    const abs = Math.abs(Math.round(Number(cents || 0)));
    if (abs === 0) return '¥0';
    if (abs < 100000 || (abs % 100) !== 0) return `${sign}¥${fmtMoney(abs)}`;
    return `${sign}${fmtCompact(abs)}`;
  }

  function splitNetHtml(cents, signPrefix = '+', polarityCls = '') {
    const abs = Math.abs(Math.round(Number(cents || 0)));
    const intPart = Math.floor(abs / 100).toLocaleString('en-US');
    const decPart = String(abs % 100).padStart(2, '0');
    return `<span class="ph-net-sign${polarityCls ? ' ' + polarityCls : ''}">${signPrefix}¥</span><span class="ph-net-int">${intPart}</span><span class="ph-net-dec">.${decPart}</span>`;
  }

  function activeBookLabel() {
    try {
      if (window.LedgerBooks?.activeBookName) return window.LedgerBooks.activeBookName();
      if (window.__ledgerBookSnapshot?.activeBookName) return window.__ledgerBookSnapshot.activeBookName;
    } catch (_) {}
    return '日常账本';
  }

  function currentMonthIso() {
    if (typeof window.localMonth === 'function') return window.localMonth(Date.now());
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  function localDateIso(ms) {
    if (!ms) return '';
    if (typeof window.localTime === 'function') return window.localTime(Number(ms)).slice(0, 10);
    const d = new Date(Number(ms));
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function syncSessionTracking(plans, currentList) {
    const book = String(plans?.book || 'default');
    if (ui.bookKey && ui.bookKey !== book) {
      ui.prevTaskMap.clear();
      ui.sessionResolved = [];
    }
    ui.bookKey = book;

    if (ui.prevTaskMap.size > 0) {
      const currentKeys = new Set(currentList.map(t => t.key));
      for (const [key, prevItem] of ui.prevTaskMap.entries()) {
        if (!currentKeys.has(key) && !ui.sessionResolved.some(r => r.key === key)) {
          ui.sessionResolved.unshift({
            key,
            kind: prevItem.kind,
            group: prevItem.group,
            polarity: prevItem.polarity,
            title: prevItem.title,
            amountCents: prevItem.amountCents || 0,
            amountText: prevItem.amount || prevItem.amtNote || '已办结',
            statusLabel: prevItem.kind === 'payment' ? '已确认缴清'
              : prevItem.kind === 'reimburse' ? '已核销平账'
              : prevItem.kind === 'wish' ? '已圆梦归档'
              : prevItem.kind === 'cooling' ? '已完成决策'
              : prevItem.kind === 'review' ? '已核对入账'
              : '已结清消项',
          });
        }
      }
    }

    ui.prevTaskMap = new Map(currentList.map(t => [t.key, t]));
  }

  function collectMonthlyResolved(plans) {
    const monthIso = plans?.month || currentMonthIso();
    const out = [];
    const seenKeys = new Set();

    for (const s of ui.sessionResolved) {
      seenKeys.add(s.key);
      out.push(s);
    }

    // 1. Paid scheduled expense payments in current month
    const payments = Array.isArray(plans?.payments) ? plans.payments : [];
    for (const p of payments) {
      if (!p || !p.paid || p.planDirection !== 'EXPENSE') continue;
      const k = `payment:${p.id}:${p.periodKey || p.due}`;
      if (seenKeys.has(k)) continue;
      seenKeys.add(k);
      const amt = Math.max(0, Number(p.paidAmount || p.amount || 0));
      out.push({
        key: k,
        kind: 'payment',
        group: 'outflow',
        polarity: 'out',
        title: p.name || '缴费计划',
        amountCents: amt,
        amountText: fmtSignedSmart(amt, '-'),
        statusLabel: '本期已缴清',
      });
    }

    // 2. Settled reimbursements in current month
    if (window.LedgerNative?.reimbursementPoolScoped || window.LedgerNative?.reimbursementPool) {
      try {
        const raw = typeof window.LedgerNative.reimbursementPoolScoped === 'function'
          ? window.LedgerNative.reimbursementPoolScoped('current')
          : window.LedgerNative.reimbursementPool();
        const pool = JSON.parse(raw);
        const settled = Array.isArray(pool?.settledItems) ? pool.settledItems : [];
        for (const item of settled) {
          const dt = localDateIso(item.reimbursedAt || item.occurredAt);
          if (!dt.startsWith(monthIso)) continue;
          const k = `reimb-done:${item.id}`;
          if (seenKeys.has(k)) continue;
          seenKeys.add(k);
          const amt = Math.max(0, Number(item.amountCents || 0));
          out.push({
            key: k,
            kind: 'reimburse',
            group: 'inflow',
            polarity: 'in',
            title: item.merchant ? `${item.merchant}报销` : '报销垫付',
            amountCents: amt,
            amountText: fmtSignedSmart(amt, '+'),
            statusLabel: '已核销平账',
          });
        }
      } catch (_) {}
    }

    // 3. Settled IOUs in current month
    if (window.LedgerNative?.socialLedgerOverview) {
      try {
        const sl = JSON.parse(window.LedgerNative.socialLedgerOverview());
        const settledIous = Array.isArray(sl?.iou?.settledItems) ? sl.iou.settledItems : [];
        for (const item of settledIous) {
          const dt = localDateIso(item.settledAt || item.updatedAt);
          if (dt && !dt.startsWith(monthIso)) continue;
          const k = `iou:${item.uid}`;
          if (seenKeys.has(k)) continue;
          seenKeys.add(k);
          const lent = item.kind === 'LENT';
          const amt = Math.max(0, Number(item.principalCents || 0));
          out.push({
            key: k,
            kind: 'iou',
            group: lent ? 'inflow' : 'outflow',
            polarity: lent ? 'in' : 'out',
            title: item.note || `${item.counterparty || '往来'} · ${item.scene || ''}`,
            amountCents: amt,
            amountText: fmtSignedSmart(amt, lent ? '+' : '-'),
            statusLabel: item.scene === '押金待退' ? '已退还结清' : '已结清',
          });
        }
      } catch (_) {}
    }

    return out;
  }

  function readWalletPulse(plans) {
    const period = plans?.month || currentMonthIso();
    const monthNum = Number(period.slice(5, 7)) || (new Date().getMonth() + 1);
    const limit = plans?.budget ?? null;
    const used = Number(plans?.budgetSpent || 0);
    if (limit === null || !(Number(limit) > 0)) {
      return { configured: false, monthNum, leftCents: 0, todayCents: null };
    }
    const leftCents = Number(limit) - used;
    let todayCents = null;
    if (window.LedgerNative?.safeToSpendOverview) {
      try {
        const safe = JSON.parse(window.LedgerNative.safeToSpendOverview(period));
        if (safe?.ok) todayCents = Number(safe.todayRemainingCents);
      } catch (_) {}
    }
    return { configured: true, monthNum, leftCents, todayCents };
  }

  function renderAnchorHtml(t) {
    if (t.visualKind === 'calendar') {
      const isLav = t.pillTone === 'lavender';
      return `<span class="ph-cal-stamp${isLav ? ' is-lav' : ''}" aria-hidden="true">
        <span class="ph-cal-top">${esc(t.calMonth)}</span>
        <strong class="ph-cal-day">${esc(t.calDay)}</strong>
      </span>`;
    }
    if (t.visualKind === 'clay' && t.claySrc) {
      return `<span class="ph-ico-circle"><img alt="" src="${t.claySrc}" decoding="async" draggable="false"></span>`;
    }
    if (t.photoCover) {
      return `<span class="ph-thumb-box"><img alt="" src="${t.photoCover}" decoding="async" draggable="false"></span>`;
    }
    const artHtml = window.ThemeTwoHome?.art
      ? window.ThemeTwoHome.art(t.icon)
      : `<img alt="" src="${assetsRoot()}category-icons/${t.icon}.png" draggable="false">`;
    return `<span class="ph-ico-circle">${artHtml}</span>`;
  }

  function renderLedgerRowHtml(t, idx) {
    const amtCls = t.polarity === 'out' ? ' is-out'
      : t.polarity === 'in' ? ' is-in'
      : t.polarity === 'cool' ? ' is-sky'
      : (t.polarity === 'wish' || t.polarity === 'review') ? ' is-mint'
      : '';
    const pillTone = t.pillTone || t.tone || 'peach';
    const ctaTxt = t.kind === 'wish' && t.rowCta ? t.rowCta : t.cta;

    return `<div class="ph-ledger-row" role="listitem">
      <button type="button" class="ph-row-open" data-ph-open="${idx}">
        ${renderAnchorHtml(t)}
        <span class="ph-row-mid">
          <span class="ph-row-line1">
            <strong class="ph-row-name">${esc(t.title)}</strong>
            ${t.tag ? `<span class="ph-tag is-${t.tone}">${esc(t.tag)}</span>` : ''}
          </span>
          <span class="ph-row-sub">${esc(t.sub)}</span>
        </span>
      </button>
      <div class="ph-row-right">
        <span class="ph-amt-col">
          ${t.amount ? `<strong class="ph-amt${amtCls}">${esc(t.amount)}</strong>` : ''}
          ${t.amtNote ? `<span class="ph-amt-note">${esc(t.amtNote)}</span>` : ''}
        </span>
        <button type="button" class="ph-act-hit" data-ph-act="${idx}" aria-label="${esc(t.title)}，${esc(ctaTxt)}">
          <span class="ph-micro-pill is-${pillTone}">${esc(ctaTxt)}${chevronSvg}</span>
        </button>
      </div>
    </div>`;
  }

  function renderWishStampHtml(t, idx) {
    const iconHtml = t.photoCover
      ? `<img class="ph-ws-thumb" src="${t.photoCover}" alt="" decoding="async" draggable="false">`
      : `<span class="ph-ws-ico">${window.ThemeTwoHome?.art ? window.ThemeTwoHome.art(t.icon) : `<img src="${assetsRoot()}category-icons/${t.icon}.png" alt="">`}</span>`;

    return `<article class="ph-wish-stamp">
      <button type="button" class="ph-ws-open" data-ph-open="${idx}">
        <span class="ph-ws-top">
          ${iconHtml}
          <span class="ph-ws-head-copy">
            <strong class="ph-ws-name">${esc(t.title)}</strong>
            <span class="ph-ws-badge">${esc(t.wishBadge || '● 100% 满额备齐')}</span>
          </span>
        </span>
        <span class="ph-ws-prog-wrap">
          <span class="ph-ws-nums">
            <strong class="ph-ws-saved">${esc(t.amount)}</strong>
            <span class="ph-ws-target">目标 ${esc(fmtCompact(t.targetCents))}</span>
          </span>
          <span class="ph-ws-bar"><i style="width:100%"></i></span>
        </span>
      </button>
      <div class="ph-ws-foot">
        <span class="ph-ws-hint">${esc(t.wishFootHint || '随时可拔草')}</span>
        <button type="button" class="ph-act-hit" data-ph-act="${idx}" aria-label="解锁圆梦 ${esc(t.title)}">
          <span class="ph-micro-pill is-mint">${esc(t.cta)}${chevronSvg}</span>
        </button>
      </div>
    </article>`;
  }

  function buildHeroStageHtml(taskData, assets) {
    const {
      list,
      outflowItems,
      inflowItems,
      milestoneItems,
      wishItems,
      coolingItems,
      overdueCount,
      outflowCents,
      inflowCents,
      netCashflowCents,
      wishTotalCents,
      milestoneTotalCents,
    } = taskData;
    const total = list.length;

    let chipCls = 'is-mint', chipText = `✦ 共 ${total} 项期满待办`;
    if (overdueCount > 0) {
      chipCls = 'is-danger';
      chipText = `${overdueCount} 项逾期优先 · 共 ${total} 项待办`;
    } else if (outflowItems.length > 0) {
      chipCls = 'is-butter';
      chipText = `${outflowItems.length} 项临期优先 · 共 ${total} 项待办`;
    } else if (inflowItems.length > 0) {
      chipCls = 'is-peach';
      chipText = `${inflowItems.length} 项回款核对 · 共 ${total} 项待办`;
    }

    const sessionCount = ui.sessionResolved.length;
    const rightHint = sessionCount > 0 ? `本次已清 ${sessionCount} 项` : '消项实时回补月度余量';

    let heroCaption = '', heroFigHtml = '';
    const hasCash = inflowCents > 0 || outflowCents > 0;
    if (hasCash) {
      const subParts = [];
      if (inflowCents > 0) subParts.push(`回款 +${fmtCompact(inflowCents)}`);
      if (outflowCents > 0) subParts.push(`待付 -${fmtCompact(outflowCents)}`);
      const subNote = subParts.length ? ` <span>${esc(subParts.join(' · '))}</span>` : '';
      if (netCashflowCents >= 0) {
        heroCaption = `处理后预计净回笼${subNote}`;
        heroFigHtml = splitNetHtml(netCashflowCents, '+', 'is-in');
      } else {
        heroCaption = `近期净应支待备付${subNote}`;
        heroFigHtml = splitNetHtml(Math.abs(netCashflowCents), '-', 'is-out');
      }
    } else if (milestoneTotalCents > 0) {
      heroCaption = `期满可解锁总金额 <span>无逾期欠费 · 账面节奏清爽</span>`;
      heroFigHtml = splitNetHtml(milestoneTotalCents, '', 'is-wish');
    } else {
      heroCaption = `识屏账单待核对入账 <span>核对后同步校准本月收支</span>`;
      heroFigHtml = `<span class="ph-net-int">${inflowItems.length}</span><span class="ph-net-dec"> 笔待核</span>`;
    }

    // 3-Column Hairline Breakdown
    const col1Val = outflowItems.length > 0 ? fmtSignedSmart(outflowCents, '-') : '¥0';
    const col1Sub = overdueCount > 0
      ? `${overdueCount} 笔逾期${outflowItems.length > overdueCount ? ` · 共${outflowItems.length}笔` : '未缴'}`
      : outflowItems.length > 0 ? `${outflowItems.length} 笔临期应还` : '近期无欠费';

    let col2Val = '¥0', col2Sub = '暂无待核';
    if (inflowCents > 0) {
      col2Val = fmtSignedSmart(inflowCents, '+');
      col2Sub = taskData.reimbCount > 0 && taskData.reviewCount === 0 && inflowItems.length === 1
        ? '已隔离免占预算'
        : `${inflowItems.length} 项待回笼核对`;
    } else if (inflowItems.length > 0) {
      col2Val = `${taskData.reviewCount} 笔`;
      col2Sub = '识屏账单待入账';
    }

    let col3Lbl = coolingItems.length > 0 && wishItems.length === 0 ? '满期决策' : '期满可圆梦';
    let col3Val = '暂无满期', col3Sub = '继续稳步推进';
    if (wishItems.length > 0 && coolingItems.length === 0) {
      col3Val = `${wishItems.length} 个心愿`;
      col3Sub = `已备齐 ${fmtCompact(wishTotalCents)}`;
    } else if (coolingItems.length > 0 && wishItems.length === 0) {
      col3Val = `${coolingItems.length} 项满期`;
      col3Sub = `涉额 ${fmtCompact(milestoneTotalCents)}`;
    } else if (milestoneItems.length > 0) {
      col3Val = `${milestoneItems.length} 项满期`;
      col3Sub = `${coolingItems.length} 拔草 · ${wishItems.length} 圆梦`;
    }

    const segPieces = [];
    if (outflowItems.length > 0) segPieces.push(`<span class="ph-seg-piece is-out" style="flex:${outflowItems.length}"></span>`);
    if (inflowItems.length > 0) segPieces.push(`<span class="ph-seg-piece is-butter" style="flex:${inflowItems.length}"></span>`);
    if (milestoneItems.length > 0) segPieces.push(`<span class="ph-seg-piece is-mint" style="flex:${milestoneItems.length}"></span>`);
    if (!segPieces.length) segPieces.push(`<span class="ph-seg-piece is-mint" style="flex:1"></span>`);

    const filters = [
      ['all', '全部', total],
      ['outflow', total >= 6 ? '待付' : '紧急待付', outflowItems.length],
      ['inflow', '回款核对', inflowItems.length],
      ['milestone', coolingItems.length > 0 ? '决策圆梦' : '圆梦决策', milestoneItems.length],
    ];

    const filterHtml = filters.map(([key, label, cnt]) => {
      const active = ui.filter === key;
      return `<button type="button" class="ph-f-pill${active ? ' is-active' : ''}" data-ph-filter="${key}" aria-pressed="${active}">
        <span>${label}</span><i>${cnt}</i>
      </button>`;
    }).join('');

    return `<section class="ph-stage" aria-label="待办资金净流向总览">
      <div class="ph-stage-upper">
        <div class="ph-stage-eyebrow">
          <span class="ph-urgent-chip ${chipCls}"><i></i>${esc(chipText)}</span>
          <span class="ph-stage-hint">${esc(rightHint)}</span>
        </div>
        <div class="ph-stage-main">
          <div class="ph-net-block">
            <div class="ph-net-caption">${heroCaption}</div>
            <div class="ph-net-figure">${heroFigHtml}</div>
          </div>
          <img class="ph-clay-hero" src="${assets}assets-checkup-clay.webp" alt="" decoding="async" draggable="false">
        </div>
        <div class="ph-tri-ledger">
          <div class="ph-tri-col">
            <span class="ph-tri-lbl"><i class="ph-tri-dot is-out"></i>紧急待付</span>
            <strong class="ph-tri-val${outflowItems.length > 0 ? ' is-out' : ''}">${esc(col1Val)}</strong>
            <span class="ph-tri-sub">${esc(col1Sub)}</span>
          </div>
          <div class="ph-tri-col">
            <span class="ph-tri-lbl"><i class="ph-tri-dot is-butter"></i>待核销回款</span>
            <strong class="ph-tri-val${inflowItems.length > 0 ? ' is-butter' : ''}">${esc(col2Val)}</strong>
            <span class="ph-tri-sub">${esc(col2Sub)}</span>
          </div>
          <div class="ph-tri-col">
            <span class="ph-tri-lbl"><i class="ph-tri-dot is-mint"></i>${esc(col3Lbl)}</span>
            <strong class="ph-tri-val${milestoneItems.length > 0 ? ' is-mint' : ''}">${esc(col3Val)}</strong>
            <span class="ph-tri-sub">${esc(col3Sub)}</span>
          </div>
        </div>
        <div class="ph-seg-meter" aria-hidden="true">${segPieces.join('')}</div>
      </div>
      <div class="ph-ticket-seam" aria-hidden="true"><span class="ph-seam-dash"></span></div>
      <div class="ph-filter-dock" role="group" aria-label="筛选待处理事项">${filterHtml}</div>
    </section>`;
  }

  function buildMilestoneSectionHtml(milestoneItems, wishItems, coolingItems, allList) {
    if (!milestoneItems.length) return '';

    // Pure Ready Wishes (>= 2): Render Signature Twin Perforated Stamp Tickets!
    if (coolingItems.length === 0 && wishItems.length >= 2) {
      const stampsHtml = wishItems.map(item => renderWishStampHtml(item, allList.indexOf(item))).join('');
      return `<section class="ph-wish-showcase" id="ph-milestone-sec" aria-label="满额心愿圆梦匣">
        <header class="ph-wish-head">
          <h2 class="ph-wish-title">✦ 期满喜讯 · ${wishItems.length} 个心愿已 100% 攒满</h2>
          <button type="button" class="ph-wish-link" data-ph-nav="wishes">心愿馆 ›</button>
        </header>
        <div class="ph-wish-twins">${stampsHtml}</div>
      </section>`;
    }

    // Single Ready Wish or Mixed Cooling + Wish: Unified Mint-Cream Celebration Sheet
    const headTitle = coolingItems.length > 0 && wishItems.length > 0
      ? '期满决策与圆梦喜讯'
      : coolingItems.length > 0
        ? `理性决策 · ${coolingItems.length} 项商品冷静期已满`
        : '✦ 期满喜讯 · 心愿已 100% 攒满';
    const navAttr = coolingItems.length > 0 && wishItems.length === 0 ? 'cooling' : 'wishes';
    const navLabel = coolingItems.length > 0 && wishItems.length === 0 ? '冷静池 ›' : '心愿馆 ›';
    const rowsHtml = milestoneItems.map(item => renderLedgerRowHtml(item, allList.indexOf(item))).join('');

    return `<section class="ph-wish-showcase" id="ph-milestone-sec" aria-label="${esc(headTitle)}">
      <header class="ph-sec-head is-mint-line">
        <h2 class="ph-sec-title is-mint-ink"><i class="ph-sec-bar is-mint"></i>${esc(headTitle)}</h2>
        <button type="button" class="ph-wish-link" data-ph-nav="${navAttr}">${navLabel}</button>
      </header>
      <div class="ph-ledger-list" role="list">${rowsHtml}</div>
    </section>`;
  }

  function buildResolvedStripHtml(resolvedList) {
    if (!resolvedList.length) return '';
    const sampleNames = resolvedList.slice(0, 3).map(x => x.title).join('、');
    return `<button type="button" class="ph-resolved-strip" data-ph-open-receipt>
      <span class="ph-resolved-txt">✓ 本月已办结消项 <b>${resolvedList.length} 笔</b>${sampleNames ? `（${esc(sampleNames)}）` : ''}</span>
      <span class="ph-resolved-more">回执 ›</span>
    </button>`;
  }

  function buildAllClearHtml(plans, resolvedList, assets) {
    const pulse = readWalletPulse(plans);
    const paidOut = resolvedList.filter(r => r.group === 'outflow').reduce((s, r) => s + Number(r.amountCents || 0), 0);
    const recovIn = resolvedList.filter(r => r.group === 'inflow').reduce((s, r) => s + Number(r.amountCents || 0), 0);
    const wishDoneCount = resolvedList.filter(r => r.kind === 'wish' || r.group === 'milestone').length;

    const walletHtml = pulse.configured ? `<button type="button" class="ph-zero-wallet" data-ph-nav="budget">
      <span class="ph-zw-copy">
        <span class="ph-zw-lbl">联动更新 · ${pulse.monthNum}月钱袋余量</span>
        <strong class="ph-zw-val">${pulse.leftCents < 0 ? '超支 ' : '剩余可花 '}${esc(fmtSignedSmart(Math.abs(pulse.leftCents), pulse.leftCents < 0 ? '-' : ''))}${pulse.todayCents !== null && pulse.leftCents >= 0 ? ` <em>· 今日安心花 ¥${esc(fmtMoney(Math.max(0, pulse.todayCents)))}</em>` : ''}</strong>
      </span>
      <span class="ph-zw-link">预算 ›</span>
    </button>` : '';

    const recapHtml = resolvedList.length > 0 ? `<div class="ph-zero-recap">
      <div class="ph-zero-rc-col">
        <span>缴清待付</span>
        <strong class="${paidOut > 0 ? 'is-out' : ''}">${paidOut > 0 ? esc(fmtSignedSmart(paidOut, '-')) : '0 笔'}</strong>
      </div>
      <div class="ph-zero-rc-col">
        <span>核销回笼</span>
        <strong class="is-mint">${recovIn > 0 ? '+' + esc(fmtCompact(recovIn)) : '0 笔'}</strong>
      </div>
      <div class="ph-zero-rc-col">
        <span>圆梦决策</span>
        <strong class="is-mint">${wishDoneCount > 0 ? `${wishDoneCount} 项` : '清爽'}</strong>
      </div>
    </div>` : '';

    const recentCardHtml = resolvedList.length > 0 ? `<section class="ph-zero-recent" aria-label="近期已办结记录">
      <div class="ph-zero-recent-hd">近期已办结记录（${resolvedList.length}）</div>
      ${resolvedList.slice(0, 5).map(r => `<div class="ph-zero-done-row">
        <span>✓ ${esc(r.title)} · ${esc(r.statusLabel)}</span>
        <strong class="${r.polarity === 'out' ? 'is-out' : r.polarity === 'in' ? 'is-mint' : r.polarity === 'wish' ? 'is-mint' : r.polarity === 'cool' ? 'is-sky' : ''}">${esc(r.amountText)}</strong>
      </div>`).join('')}
    </section>` : '';

    return `<section class="ph-zero-stage" aria-label="全部待处理事项已清零">
      <div class="ph-zero-art-wrap">
        <img src="${assets}wish-dream-clay.webp" alt="" decoding="async" draggable="false">
      </div>
      <span class="ph-zero-pill">✦ 0 项待办 · 账目清清爽爽</span>
      <h2 class="ph-zero-title">本月待处理事项已全部清零</h2>
      <p class="ph-zero-sub">每一笔逾期账期、垫付回款与满额心愿均已妥善落袋，首页待办前哨已自动收起。</p>
      ${recapHtml}
      ${walletHtml}
      <button type="button" class="ph-zero-ret-btn" data-ph-back-home>返回首页 ›</button>
    </section>
    ${recentCardHtml}`;
  }

  function openResolvedReceiptSheet(resolvedList, trigger) {
    if (!resolvedList.length || typeof showSheet !== 'function') return;
    if (trigger && typeof lastControl !== 'undefined') lastControl = trigger;
    const rows = resolvedList.map(r => `<div class="ph-rcpt-row">
      <div class="ph-rcpt-left">
        <strong>✓ ${esc(r.title)}</strong>
        <span>${esc(r.statusLabel)}</span>
      </div>
      <strong class="ph-rcpt-amt${r.polarity === 'in' ? ' is-in' : r.polarity === 'out' ? ' is-out' : ''}">${esc(r.amountText)}</strong>
    </div>`).join('');
    showSheet(`本月已办结回执 (${resolvedList.length})`, `<div class="ph-rcpt-sheet">${rows}</div>`, 't2-book-pending-receipt');
  }

  function openIouSettleSheet(uid, trigger = null) {
    const b = window.LedgerNative;
    if (!b?.socialLedgerOverview || !b?.repaySocialIou) {
      window.PersonalFinanceSuite?.settleHomeIou?.(uid);
      return;
    }
    let data = null;
    try { data = JSON.parse(b.socialLedgerOverview()); } catch (_) { data = null; }
    const item = data?.ok ? (data.iou?.openItems || []).find(row => row.uid === uid) : null;
    if (!item) {
      window.ThemeTwoHome?.refresh?.();
      refreshHub();
      if (typeof notify === 'function') notify('该笔往来已结清或不存在');
      return;
    }
    if (trigger && typeof lastControl !== 'undefined') lastControl = trigger;
    const isDeposit = item.kind === 'LENT' && item.scene === '押金待退';
    const lent = item.kind === 'LENT';
    const actionLabel = isDeposit ? '退还' : lent ? '收回' : '归还';
    const remCents = Math.max(0, Number(item.remainingCents || 0));
    const defaultVal = (remCents / 100).toFixed(2).replace(/\.00$/, '');
    const title = isDeposit && item.note ? item.note : `${item.counterparty || '往来'} · ${item.scene || actionLabel}`;

    const html = `<div class="ph-iou-sheet">
      <div class="ph-iou-sheet-top">
        <span class="ph-tag is-${lent ? 'butter' : 'danger'}">${isDeposit ? '押金待退' : (lent ? '待收回' : '待归还')}</span>
        <button type="button" class="ph-iou-detail-link" id="ph-iou-jump-detail">往来详情 ›</button>
      </div>
      <form id="ph-iou-settle-form" class="ph-iou-form" novalidate>
        <label class="ph-iou-amt-box" for="ph-iou-amt-input">
          <span class="ph-iou-amt-lbl">本次${actionLabel}金额（待结 ¥${esc(fmtMoney(remCents))}）</span>
          <span class="ph-iou-amt-field">
            <i>¥</i>
            <input id="ph-iou-amt-input" name="amount" type="text" inputmode="decimal" autocomplete="off" value="${esc(defaultVal)}" required />
          </span>
        </label>
        <p id="ph-iou-settle-err" class="account-field-error" role="alert" hidden></p>
        <div class="ph-iou-actions">
          <button type="button" class="ph-iou-btn-sec" id="ph-iou-cancel">稍后</button>
          <button type="submit" class="ph-iou-btn-pri">确认${actionLabel}</button>
        </div>
      </form>
    </div>`;

    window.showSheet(`确认${actionLabel} · ${title}`, html, 't2-book-pending-iou');
    const cancelBtn = el('ph-iou-cancel');
    const jumpBtn = el('ph-iou-jump-detail');
    const form = el('ph-iou-settle-form');
    const errEl = el('ph-iou-settle-err');

    if (cancelBtn) cancelBtn.onclick = () => window.closeSheet?.();
    if (jumpBtn) {
      jumpBtn.onclick = () => {
        window.closeSheet?.(false);
        const ret = typeof page === 'string' ? page : 'pending-hub';
        window.ThemeTwoSocialLedger?.focusIou?.(uid, { returnPage: ret });
      };
    }
    if (form) {
      form.onsubmit = ev => {
        ev.preventDefault();
        const rawVal = String(form.elements.amount?.value || '').trim();
        const parsedCents = typeof savingsCents === 'function'
          ? savingsCents(rawVal)
          : (/^\d+(\.\d{1,2})?$/.test(rawVal) ? Math.round(Number(rawVal) * 100) : 0);
        if (!parsedCents || parsedCents <= 0 || parsedCents > remCents) {
          errEl.hidden = false;
          errEl.textContent = `请输入 ¥0.01 至 ¥${fmtMoney(remCents)} 之间的金额`;
          form.elements.amount?.focus();
          return;
        }
        errEl.hidden = true;
        let res = null;
        try { res = JSON.parse(b.repaySocialIou(JSON.stringify({ uid, amountCents: parsedCents }))); } catch (e) { res = { ok: false, error: e.message }; }
        if (!res?.ok) {
          errEl.hidden = false;
          errEl.textContent = res?.error || '操作失败，请重试';
          return;
        }
        if (typeof closeSheet === 'function') closeSheet(false);
        if (typeof window.refresh === 'function') window.refresh();
        window.ThemeTwoSocialLedger?.refresh?.();
        window.ThemeTwoHome?.refresh?.();
        refreshHub();
        if (typeof notify === 'function') {
          notify(res.isSettled ? `已全部结清「${title}」` : `已记录${actionLabel} ¥${fmtMoney(parsedCents)}`);
        }
      };
    }
  }

  function render(plansInput) {
    const body = el('ph-body');
    if (!body || !window.ThemeTwoHome?.collectPendingTasks) return false;
    bindChrome();

    const plans = plansInput || (typeof ledgerView !== 'undefined' && ledgerView?.summary?.plans) || {};
    const taskData = window.ThemeTwoHome.collectPendingTasks(plans);
    const { list, outflowItems, inflowItems, milestoneItems, wishItems, coolingItems } = taskData;
    ui.currentTasks = list;
    syncSessionTracking(plans, list);

    const bookLabel = activeBookLabel();
    const bookNameEl = el('ph-book-name');
    const bookDotEl = el('ph-book-dot');
    if (bookNameEl) bookNameEl.textContent = list.length === 0 ? '全部清零' : bookLabel;
    if (bookDotEl) bookDotEl.classList.toggle('is-clear', list.length === 0);

    const assets = assetsRoot();
    const resolvedList = collectMonthlyResolved(plans);

    if (list.length === 0) {
      const zeroHtml = buildAllClearHtml(plans, resolvedList, assets);
      if (typeof window.setPlanRows === 'function') window.setPlanRows(body, zeroHtml);
      else body.innerHTML = zeroHtml;
      return true;
    }

    if (!VALID_FILTERS.has(ui.filter)) ui.filter = 'all';

    const heroHtml = buildHeroStageHtml(taskData, assets);
    const sections = [];

    if (ui.filter === 'all') {
      const cashItems = [...outflowItems, ...inflowItems];
      const splitCashGroups = list.length >= 6 && outflowItems.length > 0 && inflowItems.length > 0;

      if (splitCashGroups) {
        sections.push(`<section class="ph-sheet-card" aria-label="紧急待付">
          <header class="ph-sec-head">
            <h2 class="ph-sec-title"><i class="ph-sec-bar"></i>紧急待付 · 守住信用免逾期</h2>
            <span class="ph-sec-meta">${outflowItems.length} 项</span>
          </header>
          <div class="ph-ledger-list" role="list">
            ${outflowItems.map(item => renderLedgerRowHtml(item, list.indexOf(item))).join('')}
          </div>
        </section>`);

        sections.push(`<section class="ph-sheet-card" aria-label="回款与核对">
          <header class="ph-sec-head">
            <h2 class="ph-sec-title"><i class="ph-sec-bar is-butter"></i>回款与核对 · 校准真实账面</h2>
            <span class="ph-sec-meta">${inflowItems.length} 项</span>
          </header>
          <div class="ph-ledger-list" role="list">
            ${inflowItems.map(item => renderLedgerRowHtml(item, list.indexOf(item))).join('')}
          </div>
        </section>`);
      } else if (cashItems.length > 0) {
        const secTitle = outflowItems.length > 0 && inflowItems.length > 0
          ? '资金清账 · 逾期与回款'
          : outflowItems.length > 0
            ? '紧急待付 · 守住账期信用'
            : '回款与核对 · 校准真实账面';
        sections.push(`<section class="ph-sheet-card" aria-label="${esc(secTitle)}">
          <header class="ph-sec-head">
            <h2 class="ph-sec-title"><i class="ph-sec-bar"></i>${esc(secTitle)}</h2>
            <span class="ph-sec-meta">点击原地快处 · 不断流</span>
          </header>
          <div class="ph-ledger-list" role="list">
            ${cashItems.map(item => renderLedgerRowHtml(item, list.indexOf(item))).join('')}
          </div>
        </section>`);
      }

      const milestoneHtml = buildMilestoneSectionHtml(milestoneItems, wishItems, coolingItems, list);
      if (milestoneHtml) sections.push(milestoneHtml);
    } else if (ui.filter === 'outflow') {
      if (outflowItems.length > 0) {
        sections.push(`<section class="ph-sheet-card" aria-label="紧急待付">
          <header class="ph-sec-head">
            <h2 class="ph-sec-title"><i class="ph-sec-bar"></i>紧急待付 · 守住信用免逾期</h2>
            <span class="ph-sec-meta">${outflowItems.length} 项</span>
          </header>
          <div class="ph-ledger-list" role="list">
            ${outflowItems.map(item => renderLedgerRowHtml(item, list.indexOf(item))).join('')}
          </div>
        </section>`);
      } else {
        sections.push(buildSubFilterEmptyHtml('当前没有逾期或临期应支账单', '所有固定缴费与信用卡账期均安全稳健'));
      }
    } else if (ui.filter === 'inflow') {
      if (inflowItems.length > 0) {
        sections.push(`<section class="ph-sheet-card" aria-label="回款与核对">
          <header class="ph-sec-head">
            <h2 class="ph-sec-title"><i class="ph-sec-bar is-butter"></i>回款与核对 · 校准真实账面</h2>
            <span class="ph-sec-meta">${inflowItems.length} 项</span>
          </header>
          <div class="ph-ledger-list" role="list">
            ${inflowItems.map(item => renderLedgerRowHtml(item, list.indexOf(item))).join('')}
          </div>
        </section>`);
      } else {
        sections.push(buildSubFilterEmptyHtml('当前没有待核销回款或待确认账单', '报销垫付、押金与识屏流水均已核对清爽'));
      }
    } else if (ui.filter === 'milestone') {
      const milestoneHtml = buildMilestoneSectionHtml(milestoneItems, wishItems, coolingItems, list);
      if (milestoneHtml) {
        sections.push(milestoneHtml);
      } else {
        sections.push(buildSubFilterEmptyHtml('当前暂无已攒满心愿或满期商品', '继续按节奏存钱，满额后将在此点亮喜讯'));
      }
    }

    const resolvedStrip = buildResolvedStripHtml(resolvedList);
    if (resolvedStrip) sections.push(resolvedStrip);
    sections.push(`<p class="ph-foot-whisper">按紧迫度与资金流向智能编排 · 处理完毕自动消项</p>`);

    const fullHtml = heroHtml + sections.join('');
    if (typeof window.setPlanRows === 'function') window.setPlanRows(body, fullHtml);
    else body.innerHTML = fullHtml;
    return true;
  }

  function buildSubFilterEmptyHtml(title, sub) {
    return `<section class="ph-sub-empty">
      <strong>${esc(title)}</strong>
      <p>${esc(sub)}</p>
      <button type="button" class="ph-sub-reset" data-ph-filter="all">查看全部待办 ›</button>
    </section>`;
  }

  function handleNav(dest, trigger) {
    if (dest === 'wishes') {
      if (window.ThemeTwoWishSavings?.open) window.ThemeTwoWishSavings.open({ tab: 'active', returnPage: 'pending-hub' }, trigger);
      else if (typeof window.go === 'function') window.go('plans', null, false);
    } else if (dest === 'cooling') {
      if (window.ThemeTwoCoolingPool?.open) window.ThemeTwoCoolingPool.open('active');
    } else if (dest === 'budget') {
      if (window.ThemeTwoBudget?.open) window.ThemeTwoBudget.open(currentMonthIso(), trigger);
    }
  }

  function bindChrome() {
    if (bound) return;
    const screen = el('pending-hub');
    if (!screen) return;
    bound = true;

    const backBtn = el('ph-back-btn');
    if (backBtn) backBtn.onclick = () => back();

    const bookBtn = el('ph-book-btn');
    if (bookBtn) {
      bookBtn.onclick = e => {
        if (window.ThemeTwoLedgerBooks?.open) {
          window.ThemeTwoLedgerBooks.open('pending-hub', '', e.currentTarget);
        } else if (window.LedgerBooks?.openSwitcher) {
          window.LedgerBooks.openSwitcher();
        }
      };
    }

    screen.addEventListener('click', e => {
      const btn = e.target.closest('button');
      if (!btn || btn.id === 'ph-back-btn' || btn.id === 'ph-book-btn') return;
      const d = btn.dataset;

      if (d.phFilter) {
        ui.filter = VALID_FILTERS.has(d.phFilter) ? d.phFilter : 'all';
        render();
        window.remember?.();
        return;
      }
      if ('phAct' in d) {
        const item = ui.currentTasks[Number(d.phAct)];
        if (item) {
          if (typeof lastControl !== 'undefined') lastControl = btn;
          item.run(btn);
        }
        return;
      }
      if ('phOpen' in d) {
        const item = ui.currentTasks[Number(d.phOpen)];
        if (item) {
          if (typeof lastControl !== 'undefined') lastControl = btn;
          if (typeof item.openDetail === 'function') item.openDetail(btn);
          else item.run(btn);
        }
        return;
      }
      if (d.phNav) {
        handleNav(d.phNav, btn);
        return;
      }
      if ('phOpenReceipt' in d) {
        const plans = (typeof ledgerView !== 'undefined' && ledgerView?.summary?.plans) || {};
        openResolvedReceiptSheet(collectMonthlyResolved(plans), btn);
        return;
      }
      if ('phBackHome' in d) {
        if (typeof window.go === 'function') window.go('home', null, false);
      }
    });
  }

  function open(opts = {}) {
    const screen = el('pending-hub');
    if (!screen) return false;
    const cur = typeof page === 'string' ? page : window.page;
    if (opts.returnPage && opts.returnPage !== 'pending-hub') ui.returnPage = opts.returnPage;
    else if (cur && cur !== 'pending-hub') ui.returnPage = cur;

    ui.filter = opts.filter && VALID_FILTERS.has(opts.filter) ? opts.filter : 'all';

    if (typeof window.go === 'function' && cur !== 'pending-hub') {
      window.go('pending-hub', null, false);
    }
    render();
    screen.scrollTop = 0;
    if (opts.focusSection === 'milestone') {
      const ms = el('ph-milestone-sec');
      if (ms) requestAnimationFrame(() => ms.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    }
    el('ph-title')?.focus({ preventScroll: true });
    window.remember?.();
    return true;
  }

  function back() {
    const dest = ui.returnPage && ui.returnPage !== 'pending-hub' ? ui.returnPage : 'home';
    if (typeof window.go === 'function') {
      window.go(dest, null, false);
      return true;
    }
    return false;
  }

  function refreshHub(plansInput) {
    if (typeof page === 'string' && page === 'pending-hub') {
      render(plansInput);
    }
  }

  function state() {
    return {
      returnPage: ui.returnPage,
      filter: ui.filter,
    };
  }

  function restore(saved) {
    if (!el('pending-hub')) return;
    ui.returnPage = saved?.returnPage && saved.returnPage !== 'pending-hub' ? saved.returnPage : 'home';
    ui.filter = saved?.filter && VALID_FILTERS.has(saved.filter) ? saved.filter : 'all';
    if (typeof window.go === 'function') window.go('pending-hub', null, false);
    render();
  }

  return {
    open,
    back,
    refresh: refreshHub,
    render,
    state,
    restore,
    openIouSettleSheet,
  };
})();
