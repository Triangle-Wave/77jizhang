'use strict';

(() => {
  const esc = value => (typeof window.escapeText === 'function'
    ? window.escapeText(value)
    : String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;'));

  const fmtMoney = cents => (typeof window.money === 'function'
    ? window.money(cents)
    : (Number(cents || 0) / 100).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }));

  const fmtDate = ms => {
    if (!ms) return '';
    if (typeof window.localTime === 'function') {
      return window.localTime(Number(ms)).replace('T', ' ').slice(0, 16);
    }
    const d = new Date(Number(ms));
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  };

  function resolveFallbackName(raw) {
    let cur = String(raw || '').trim().replace(/\s+/g, ' ');
    if (!cur) return '未命名商户';
    const channels = [
      '美团外卖', '美团团购', '美团买菜', '美团闪购', '美团', '饿了么星选', '饿了么',
      '淘宝闪购', '淘宝', '京东到家', '京东秒送', '京东', '支付宝', '微信支付', '微信',
      '大众点评', '抖音生活服务', '抖音', '云闪付', '收钱吧',
    ];
    for (let pass = 0; pass < 2; pass++) {
      const hit = channels.find(p => cur.startsWith(p) && cur.length > p.length && /[-—–·•:：|/\s]/.test(cur[p.length]));
      if (!hit) break;
      const rest = cur.slice(hit.length).replace(/^[-—–·•:：|/\s]+/, '').trim();
      if (rest.length >= 2) cur = rest;
      else break;
    }
    cur = cur.replace(/\s*(?:\(([^()]{1,36})\)|（([^（）]{1,36})）|\[([^\[\]]{1,36})\])\s*$/, (full, g1, g2, g3) => {
      const inner = (g1 || g2 || g3 || '').trim();
      return /(?:店|分店|总店|支行|餐厅|校区|广场|大厦|科技园|中心|路|街|号|楼|区|站)/.test(inner) ? '' : full;
    }).trim();
    const lower = cur.toLowerCase();
    if (lower.startsWith('luckin') || cur.startsWith('瑞幸')) return '瑞幸咖啡';
    if (lower.startsWith('starbucks') || cur.startsWith('星巴克')) return '星巴克';
    if (lower.startsWith('霸王茶姬') || lower.startsWith('chagee')) return '霸王茶姬';
    if (lower.startsWith('麦当劳') || lower.startsWith('mcdonald')) return '麦当劳';
    if (lower.startsWith('肯德基') || lower === 'kfc') return '肯德基';
    return cur || '未命名商户';
  }

  function buildFallbackProfile({ merchant, brandKey, scope = 'current', direction = 'EXPENSE', offset = 0, limit = 30 }) {
    const pool = typeof records !== 'undefined' && Array.isArray(records) ? records : (Array.isArray(window.records) ? window.records : []);
    const targetName = resolveFallbackName(merchant || brandKey || '未命名商户');
    const targetKey = (brandKey || targetName).toLowerCase();
    const activeBook = (typeof ledgerView !== 'undefined' && ledgerView?.summary ? ledgerView.summary.activeBookUid : window.ledgerView?.summary?.activeBookUid) ?? null;

    const eligibleDir = pool.filter(r => {
      if (!r || r.state !== 'POSTED') return false;
      if (r.direction !== direction) return false;
      if (r.direction === 'EXPENSE' && r.reimburseStatus === 'REIMBURSED') return false;
      if (r.direction === 'INCOME' && r.reimburseOffsetBatchUid) return false;
      if (Number(r.amountCents || 0) <= 0) return false;
      if (scope !== 'all' && (r.bookUid || null) !== (activeBook || null)) return false;
      return true;
    });

    const catTotalsAll = new Map();
    for (const r of eligibleDir) {
      const c = r.category || '其他';
      catTotalsAll.set(c, (catTotalsAll.get(c) || 0) + Number(r.amountCents));
    }

    const matched = eligibleDir.filter(r => {
      const rm = String(r.merchant || '').trim();
      const rb = resolveFallbackName(rm).toLowerCase();
      return rb === targetKey || rm.toLowerCase() === String(merchant || '').trim().toLowerCase();
    }).sort((a, b) => Number(b.occurredAt) - Number(a.occurredAt) || Number(b.id) - Number(a.id));

    let totalNetCents = 0;
    let firstAt = null;
    let lastAt = null;
    const catStats = new Map();
    const variantsMap = new Map();

    for (const r of matched) {
      const amt = Number(r.amountCents);
      totalNetCents += amt;
      firstAt = firstAt === null ? r.occurredAt : Math.min(firstAt, r.occurredAt);
      lastAt = lastAt === null ? r.occurredAt : Math.max(lastAt, r.occurredAt);
      const c = r.category || '其他';
      catStats.set(c, (catStats.get(c) || 0) + amt);
      const rawM = String(r.merchant || '未命名商户');
      const v = variantsMap.get(rawM) || { rawMerchant: rawM, sourceKey: rawM.toLowerCase(), count: 0, amountCents: 0 };
      v.count += 1;
      v.amountCents += amt;
      variantsMap.set(rawM, v);
    }

    let primaryCategory = '其他';
    let bestCatAmt = -1;
    for (const [c, amt] of catStats.entries()) {
      if (amt > bestCatAmt) {
        bestCatAmt = amt;
        primaryCategory = c;
      }
    }
    const primaryMerchantCents = catStats.get(primaryCategory) || 0;
    const primaryTotalCents = catTotalsAll.get(primaryCategory) || 0;
    const categorySharePct = primaryTotalCents > 0 ? Math.round((primaryMerchantCents * 1000) / primaryTotalCents) / 10 : 0;

    const now = new Date();
    const monthlyTrend = [];
    const mIdx = new Map();
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const pt = { month: ym, label: `${d.getMonth() + 1}月`, count: 0, amountCents: 0 };
      mIdx.set(ym, pt);
      monthlyTrend.push(pt);
    }
    for (const r of matched) {
      const d = new Date(Number(r.occurredAt));
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const pt = mIdx.get(ym);
      if (pt) {
        pt.count += 1;
        pt.amountCents += Number(r.amountCents);
      }
    }

    const slice = matched.slice(offset, offset + limit);
    const cats = Array.isArray(window.categories) && window.categories.length
      ? window.categories
      : ['餐饮', '交通', '购物', '娱乐', '居住', '医疗', '教育', '服饰', '日用', '通讯', '人情', '其他'];

    return {
      ok: true,
      merchantName: targetName,
      brandKey: targetKey,
      primaryCategory,
      direction,
      scope,
      activeBookName: window.ledgerView?.summary?.activeBookName || '日常账本',
      booksCount: 1,
      canSwitchScope: false,
      canRememberRule: direction === 'EXPENSE',
      visitCount: matched.length,
      totalNetCents,
      avgNetCents: matched.length ? Math.round(totalNetCents / matched.length) : 0,
      categorySharePct,
      primaryCategoryMerchantCents: primaryMerchantCents,
      primaryCategoryTotalCents: primaryTotalCents,
      firstVisitAt: firstAt,
      firstVisitDate: firstAt ? fmtDate(firstAt).slice(0, 10) : null,
      lastVisitAt: lastAt,
      lastVisitDate: lastAt ? fmtDate(lastAt).slice(0, 10) : null,
      monthlyTrend,
      variants: [...variantsMap.values()],
      availableCategories: cats,
      timeline: {
        totalCount: matched.length,
        offset,
        hasMore: offset + slice.length < matched.length,
        records: slice,
      },
    };
  }

  function fetchProfile(state) {
    const bridge = window.LedgerNative;
    if (bridge && typeof bridge.merchantProfile === 'function') {
      try {
        const res = JSON.parse(bridge.merchantProfile(JSON.stringify({
          merchant: state.merchant || '',
          brandKey: state.brandKey || '',
          scope: state.scope,
          direction: state.direction,
          offset: state.offset,
          limit: state.limit,
        })));
        if (res && res.ok) return res;
        return res || { ok: false, error: '商家档案读取失败' };
      } catch (_) {
        return { ok: false, error: '商家档案读取失败，请重试' };
      }
    }
    return buildFallbackProfile(state);
  }

  function billIconHtml(rec) {
    if (typeof ThemeTwoCategoryIcons !== 'undefined' && typeof ThemeTwoCategoryIcons.billArt === 'function') {
      return `<span class="category-icon category-art" aria-hidden="true">${ThemeTwoCategoryIcons.billArt(rec)}</span>`;
    }
    if (typeof window.ledgerIcon === 'function') {
      return window.ledgerIcon(rec);
    }
    return `<span class="category-icon" aria-hidden="true"><span>${esc(String(rec.category || '他').slice(0, 1))}</span></span>`;
  }

  function renderTimelineRows(records, direction) {
    const sign = direction === 'INCOME' ? '+' : '−';
    const chevron = `${LedgerThemes.asset('budget-icons.svg')}#chevron-right`;
    return records.map(r => {
      const tags = Array.isArray(r.tags) ? r.tags.slice(0, 2) : [];
      const refundTag = r.refund && Number(r.refund.refundedCents || 0) > 0
        ? `<span class="mp-pill is-mint">部分退款已扣减 ¥${fmtMoney(r.refund.refundedCents)}</span>`
        : '';
      const rawNote = String(r.note || '').replace(/#[^\s#,，;；/、#]{1,20}/g, '').trim();
      const segs = [
        `<span class="mp-meta-seg">${esc(r.category || '其他')}</span>`,
        `<span class="mp-meta-seg">${esc(fmtDate(r.occurredAt))}</span>`,
      ];
      if (r.bookName) segs.push(`<span class="mp-meta-seg">${esc(r.bookName)}</span>`);
      if (rawNote) segs.push(`<span class="mp-meta-seg">${esc(rawNote)}</span>`);
      return `<button type="button" class="mp-bill-row" data-mp-record="${Number(r.id)}">
        ${billIconHtml(r)}
        <span class="mp-bill-copy">
          <strong>${esc(r.merchant || '未命名商户')}</strong>
          <small>${segs.join(' · ')}</small>
          ${(refundTag || tags.length) ? `<span class="mp-bill-tags">${refundTag}${tags.map(t => `<span class="mp-pill is-sky">#${esc(t)}</span>`).join('')}</span>` : ''}
        </span>
        <span class="mp-bill-amt">${sign}¥${fmtMoney(r.amountCents)}</span>
        <svg class="budget-icon mp-bill-arrow" aria-hidden="true"><use href="${chevron}"/></svg>
      </button>`;
    }).join('');
  }

  function renderTrendBars(trend, metric, activeIdx) {
    const peak = trend.reduce((max, pt) => Math.max(max, metric === 'count' ? pt.count : pt.amountCents), 0);
    return trend.map((pt, idx) => {
      const val = metric === 'count' ? pt.count : pt.amountCents;
      const pct = peak > 0 ? Math.max(val > 0 ? 12 : 0, Math.round((val * 100) / peak)) : 0;
      const active = idx === activeIdx;
      const empty = val <= 0;
      const axisText = (idx === 0 || idx === trend.length - 1 || active)
        ? pt.label
        : String(pt.label || '').replace(/月$/, '');
      return `<button type="button" class="mp-trend-col${active ? ' is-active' : ''}${empty ? ' is-empty' : ''}" data-mp-month-idx="${idx}" aria-pressed="${active}" aria-label="${esc(pt.month)}，${pt.count}次，¥${fmtMoney(pt.amountCents)}">
        <span class="mp-trend-track" aria-hidden="true"><span class="mp-trend-bar" style="--mp-h:${pct}%"></span></span>
        <span class="mp-trend-lbl" aria-hidden="true">${esc(axisText)}</span>
      </button>`;
    }).join('');
  }

  function renderRecategorizeBody(data) {
    const cats = Array.isArray(data.availableCategories) && data.availableCategories.length
      ? data.availableCategories
      : ['餐饮', '交通', '购物', '娱乐', '居住', '医疗', '教育', '服饰', '日用', '通讯', '人情', '其他'];
    const dir = data.direction || 'EXPENSE';
    return `<div class="mp-recat-sheet">
      <p class="sheet-copy">将当前档案中的 <b>${Number(data.timeline?.totalCount || 0)}</b> 笔「${esc(data.merchantName)}」历史账单统一修改为以下分类（仅修改分类，绝不改动金额与退款数据）：</p>
      <div class="mp-recat-grid" role="group" aria-label="选择目标分类">
        ${cats.map(cat => {
          const active = cat === data.primaryCategory;
          const icon = typeof ThemeTwoCategoryIcons !== 'undefined'
            ? ThemeTwoCategoryIcons.icon(cat, dir)
            : `<span>${esc(cat.slice(0, 1))}</span>`;
          return `<button type="button" class="mp-recat-chip${active ? ' is-selected' : ''}" data-mp-target-cat="${esc(cat)}" aria-pressed="${active}">
            <span class="mp-recat-icon category-art" aria-hidden="true">${icon}</span>
            <span>${esc(cat)}</span>
          </button>`;
        }).join('')}
      </div>
      <div id="mp-recat-subs" class="manual-sub-ribbon mp-recat-subs" hidden></div>
      ${data.canRememberRule ? `
        <label class="mp-remember-row">
          <input type="checkbox" id="mp-remember-rule" checked/>
          <span>同时记住规则：以后在「${esc(data.merchantName)}」消费自动归入所选分类</span>
        </label>
      ` : ''}
      <div class="sheet-actions">
        <button type="button" id="mp-recat-cancel">返回档案</button>
        <button type="button" class="primary" id="mp-recat-confirm">确认统一改分类</button>
      </div>
    </div>`;
  }

  const activeSession = {
    state: null,
    data: null,
  };

  function open(opts = {}) {
    const merchant = String(opts.merchant || '').trim();
    const brandKey = String(opts.brandKey || '').trim();
    if (!merchant && !brandKey) return;

    const state = {
      merchant,
      brandKey,
      scope: opts.scope === 'all' ? 'all' : 'current',
      direction: opts.direction === 'INCOME' ? 'INCOME' : 'EXPENSE',
      offset: 0,
      limit: 30,
      metric: opts.metric === 'count' ? 'count' : 'amount',
      scrubIdx: -1,
      recatMode: false,
      selectedCat: '',
      trigger: opts.trigger || null,
      records: [],
      hasMore: false,
      scrollTop: Number(opts.scrollTop || 0),
      focusId: opts.focusId || null,
    };
    if (opts.restoreCount && opts.restoreCount > 30) {
      state.limit = Math.min(100, opts.restoreCount);
    }

    const res = fetchProfile(state);
    if (!res?.ok) {
      if (typeof window.notify === 'function') window.notify(res?.error || '商家档案读取失败');
      return;
    }

    state.records = Array.isArray(res.timeline?.records) ? [...res.timeline.records] : [];
    state.hasMore = Boolean(res.timeline?.hasMore);
    state.selectedCat = res.primaryCategory || '其他';
    activeSession.state = state;
    activeSession.data = res;

    paintSheet(state, res);
  }

  function paintSheet(state, data) {
    const panel = document.getElementById('sheet');
    const content = document.getElementById('sheet-content');
    if (!panel || !content || typeof window.showSheet !== 'function') return;

    const spanText = data.firstVisitDate && data.lastVisitDate
      ? (data.firstVisitDate === data.lastVisitDate
        ? `仅 ${esc(data.lastVisitDate)} 光顾`
        : `首次 ${esc(data.firstVisitDate)} · 最近 ${esc(data.lastVisitDate)}`)
      : '当前范围内暂无已入账净实付记录';

    const variants = Array.isArray(data.variants) ? data.variants : [];
    const mergeHint = variants.length > 1
      ? `<span class="mp-merge-badge">已归并 ${variants.length} 个收款名/分店</span>`
      : '';

    const scopeHtml = data.canSwitchScope
      ? `<div class="mp-scope-switch" role="group" aria-label="查询账本范围">
          <button type="button" data-mp-scope="current" aria-pressed="${state.scope === 'current'}">当前账本</button>
          <button type="button" data-mp-scope="all" aria-pressed="${state.scope === 'all'}">全部账本</button>
        </div>`
      : `<span class="mp-scope-tag">${esc(data.activeBookName || '日常账本')}</span>`;

    const sharePct = Number(data.categorySharePct || 0);
    const bodyHtml = `<div class="mp-sheet-body" data-direction="${esc(data.direction)}">
      <div class="mp-sheet-scroll" id="mp-timeline-scroll">
        <div class="mp-top-meta">
          <div class="mp-meta-copy">
            <p class="mp-date-span">${spanText}</p>
            ${mergeHint}
          </div>
          ${scopeHtml}
        </div>

        <div class="mp-kpi-grid" aria-label="商家核心消费指标">
          <div class="mp-kpi-card is-peach">
            <small>累计光顾次数</small>
            <strong>${Number(data.visitCount || 0)}<small class="mp-unit">次</small></strong>
            <span class="mp-kpi-sub">${data.firstVisitDate ? `始于 ${esc(data.firstVisitDate)}` : '暂无消费记录'}</span>
          </div>
          <div class="mp-kpi-card is-coral">
            <small>累计净实付总额</small>
            <strong>¥${fmtMoney(data.totalNetCents)}</strong>
            <span class="mp-kpi-sub">${data.lastVisitDate ? `最近 ${esc(data.lastVisitDate)}` : '已剔除全额退款'}</span>
          </div>
          <div class="mp-kpi-card is-sky">
            <small>单次均价</small>
            <strong>¥${fmtMoney(data.avgNetCents)}</strong>
            <span class="mp-kpi-sub">主分类 · ${esc(data.primaryCategory || '其他')}</span>
          </div>
          <div class="mp-kpi-card is-mint">
            <small>占「${esc(data.primaryCategory || '其他')}」比重</small>
            <strong>${sharePct.toFixed(1)}%</strong>
            <span class="mp-share-track" aria-hidden="true"><span style="width:${Math.min(100, sharePct)}%"></span></span>
          </div>
        </div>

        <section class="mp-trend-card" aria-label="近 12 个月消费趋势">
          <div class="mp-trend-head">
            <div>
              <h3>近 12 个月趋势</h3>
              <p class="mp-trend-readout" id="mp-trend-readout">左右滑动查看各月冷热趋势</p>
            </div>
            <div class="mp-metric-switch" role="group" aria-label="柱图口径">
              <button type="button" data-mp-metric="amount" aria-pressed="${state.metric === 'amount'}">金额</button>
              <button type="button" data-mp-metric="count" aria-pressed="${state.metric === 'count'}">频次</button>
            </div>
          </div>
          <div class="mp-trend-plot" id="mp-trend-plot">
            <div class="mp-trend-guide" id="mp-trend-guide" hidden aria-hidden="true"></div>
            <div class="mp-trend-cols" id="mp-trend-cols">
              ${renderTrendBars(data.monthlyTrend || [], state.metric, state.scrubIdx)}
            </div>
          </div>
        </section>

        <div class="mp-timeline-head">
          <h3>历史账单时间轴</h3>
          <span>共 ${Number(data.timeline?.totalCount || 0)} 笔</span>
        </div>

        <div class="mp-timeline-list" id="mp-timeline-list">
          ${state.records.length ? renderTimelineRows(state.records, data.direction) : '<p class="mp-empty">当前范围内暂无有效净实付账单</p>'}
        </div>
        ${state.hasMore ? '<button type="button" class="mp-load-more" id="mp-load-more">展开更多历史账单</button>' : ''}
      </div>

      <footer class="mp-footer-bar">
        <span class="mp-footer-hint">✓ 历史归整 · 主分类「${esc(data.primaryCategory || '其他')}」</span>
        <button type="button" class="mp-recat-cta" id="mp-open-recat"${state.records.length ? '' : ' disabled'}>统一改分类 ›</button>
      </footer>
    </div>`;

    const title = `${data.merchantName || '商家'} · 消费档案`;
    window.showSheet(title, bodyHtml, 'theme-two-merchant-profile');
    panel._returnControl = state.trigger;
    panel._recordList = {
      kind: 'merchant-profile',
      merchant: state.merchant || data.merchantName,
      brandKey: state.brandKey || data.brandKey,
      scope: state.scope,
      direction: state.direction,
      count: state.records.length,
    };

    bindProfileEvents(state, data);
    const scroller = document.getElementById('mp-timeline-scroll');
    if (scroller && state.scrollTop) scroller.scrollTop = state.scrollTop;
    if (state.focusId) {
      content.querySelector(`[data-mp-record="${state.focusId}"]`)?.focus({ preventScroll: true });
    }
  }

  function updateTrendReadout(state, data, idx) {
    const trend = data.monthlyTrend || [];
    const readout = document.getElementById('mp-trend-readout');
    const colsWrap = document.getElementById('mp-trend-cols');
    const guide = document.getElementById('mp-trend-guide');
    if (!readout || !colsWrap) return;

    state.scrubIdx = idx;
    const cols = colsWrap.querySelectorAll('.mp-trend-col');
    cols.forEach((btn, i) => {
      const active = i === idx;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    if (idx < 0 || !trend[idx]) {
      readout.textContent = '左右滑动查看各月冷热趋势';
      readout.classList.remove('is-scrubbing');
      if (guide) guide.hidden = true;
      return;
    }

    const pt = trend[idx];
    const [y, m] = pt.month.split('-');
    readout.textContent = `${y}年${Number(m)}月 · ${pt.count} 次 · ¥${fmtMoney(pt.amountCents)}`;
    readout.classList.add('is-scrubbing');

    if (guide && cols[idx]) {
      const plotRect = colsWrap.getBoundingClientRect();
      const colRect = cols[idx].getBoundingClientRect();
      if (plotRect.width > 0) {
        const leftPx = colRect.left + colRect.width / 2 - plotRect.left;
        guide.style.left = `${leftPx}px`;
        guide.hidden = false;
      }
    }
  }

  function bindProfileEvents(state, data) {
    const content = document.getElementById('sheet-content');
    if (!content) return;

    content.querySelectorAll('[data-mp-scope]').forEach(btn => {
      btn.onclick = () => {
        const nextScope = btn.dataset.mpScope === 'all' ? 'all' : 'current';
        if (nextScope === state.scope) return;
        state.scope = nextScope;
        state.offset = 0;
        state.scrubIdx = -1;
        const res = fetchProfile(state);
        if (!res?.ok) {
          if (typeof window.notify === 'function') window.notify(res?.error || '切换账本范围失败');
          return;
        }
        state.records = Array.isArray(res.timeline?.records) ? [...res.timeline.records] : [];
        state.hasMore = Boolean(res.timeline?.hasMore);
        activeSession.data = res;
        paintSheet(state, res);
      };
    });

    content.querySelectorAll('[data-mp-metric]').forEach(btn => {
      btn.onclick = () => {
        const nextMetric = btn.dataset.mpMetric === 'count' ? 'count' : 'amount';
        if (nextMetric === state.metric) return;
        state.metric = nextMetric;
        content.querySelectorAll('[data-mp-metric]').forEach(b => {
          b.setAttribute('aria-pressed', String(b.dataset.mpMetric === nextMetric));
        });
        const colsWrap = document.getElementById('mp-trend-cols');
        if (colsWrap) {
          colsWrap.innerHTML = renderTrendBars(data.monthlyTrend || [], state.metric, state.scrubIdx);
        }
        if (state.scrubIdx >= 0) updateTrendReadout(state, data, state.scrubIdx);
      };
    });

    const colsWrap = document.getElementById('mp-trend-cols');
    if (colsWrap && window.LedgerChartScrub) {
      window.LedgerChartScrub.attach(colsWrap, {
        slotSelector: '.mp-trend-col',
        getCount: () => (data.monthlyTrend || []).length,
        getActiveIndex: () => state.scrubIdx,
        onScrub: idx => updateTrendReadout(state, data, idx),
        onCommit: idx => updateTrendReadout(state, data, idx),
        onReset: () => updateTrendReadout(state, data, -1),
      });
    }
    const trendCard = content.querySelector('.mp-trend-card');
    if (trendCard) {
      trendCard.addEventListener('click', event => {
        if (state.scrubIdx < 0) return;
        if (event.target.closest('#mp-trend-cols, .mp-metric-switch, button')) return;
        window.LedgerHaptics?.step?.();
        updateTrendReadout(state, data, -1);
      });
    }

    const bindRecordClicks = root => {
      root.querySelectorAll('[data-mp-record]').forEach(btn => {
        btn.onclick = () => {
          const rid = Number(btn.dataset.mpRecord);
          if (!rid || typeof window.openRecord !== 'function') return;
          const scroller = document.getElementById('mp-timeline-scroll');
          const returnState = {
            kind: 'merchant-profile',
            merchant: state.merchant || data.merchantName,
            brandKey: state.brandKey || data.brandKey,
            scope: state.scope,
            direction: state.direction,
            restoreCount: state.records.length,
            scrollTop: scroller ? scroller.scrollTop : 0,
            focusId: rid,
          };
          window.closeSheet?.(false);
          window.openRecord(rid, { trigger: btn, returnList: returnState });
        };
      });
    };
    bindRecordClicks(content);

    const loadMoreBtn = document.getElementById('mp-load-more');
    if (loadMoreBtn) {
      loadMoreBtn.onclick = () => {
        loadMoreBtn.disabled = true;
        const nextReq = { ...state, offset: state.records.length, limit: 30 };
        const res = fetchProfile(nextReq);
        if (!res?.ok) {
          loadMoreBtn.disabled = false;
          if (typeof window.notify === 'function') window.notify(res?.error || '加载失败');
          return;
        }
        const moreRows = Array.isArray(res.timeline?.records) ? res.timeline.records : [];
        state.records.push(...moreRows);
        state.hasMore = Boolean(res.timeline?.hasMore);
        const listEl = document.getElementById('mp-timeline-list');
        if (listEl && moreRows.length) {
          listEl.insertAdjacentHTML('beforeend', renderTimelineRows(moreRows, data.direction));
          bindRecordClicks(listEl);
        }
        if (!state.hasMore) loadMoreBtn.remove();
        else loadMoreBtn.disabled = false;
      };
    }

    const openRecatBtn = document.getElementById('mp-open-recat');
    if (openRecatBtn) {
      openRecatBtn.onclick = () => {
        openRecategorizeView(state, data);
      };
    }
  }

  function openRecategorizeView(state, data) {
    const content = document.getElementById('sheet-content');
    if (!content) return;
    let selectedCat = data.primaryCategory || (data.availableCategories && data.availableCategories[0]) || '其他';
    let selectedSubCat = '';
    content.innerHTML = renderRecategorizeBody(data);

    const paintRecatSubs = () => {
      const subHost = document.getElementById('mp-recat-subs');
      if (!subHost) return;
      const subs = typeof window.subcategoriesFor === 'function' ? (window.subcategoriesFor(selectedCat, state.direction) || []) : [];
      if (!subs.length) {
        subHost.hidden = true;
        subHost.innerHTML = '';
        return;
      }
      subHost.hidden = false;
      subHost.innerHTML = `<div class="manual-sub-scroll"><button type="button" class="manual-sub-pill${!selectedSubCat ? ' is-active' : ''}" data-mp-target-sub="">不选直入大类</button>${subs.map(s => `<button type="button" class="manual-sub-pill${selectedSubCat === s ? ' is-active' : ''}" data-mp-target-sub="${esc(s)}">${esc(s)}</button>`).join('')}</div>`;
    };
    paintRecatSubs();

    content.addEventListener('click', event => {
      const subBtn = event.target.closest('[data-mp-target-sub]');
      if (!subBtn) return;
      selectedSubCat = subBtn.dataset.mpTargetSub || '';
      paintRecatSubs();
    });

    content.querySelectorAll('[data-mp-target-cat]').forEach(btn => {
      btn.onclick = () => {
        selectedCat = btn.dataset.mpTargetCat;
        selectedSubCat = '';
        content.querySelectorAll('[data-mp-target-cat]').forEach(other => {
          const hit = other === btn;
          other.classList.toggle('is-selected', hit);
          other.setAttribute('aria-pressed', String(hit));
        });
        paintRecatSubs();
      };
    });

    document.getElementById('mp-recat-cancel')?.addEventListener('click', () => {
      paintSheet(state, data);
    });

    document.getElementById('mp-recat-confirm')?.addEventListener('click', () => {
      const rememberRule = Boolean(document.getElementById('mp-remember-rule')?.checked);
      const bridge = window.LedgerNative;
      const fullLabel = selectedSubCat ? `${selectedCat} · ${selectedSubCat}` : selectedCat;
      if (bridge && typeof bridge.recategorizeMerchantBills === 'function') {
        try {
          const res = JSON.parse(bridge.recategorizeMerchantBills(JSON.stringify({
            merchant: state.merchant || data.merchantName,
            brandKey: state.brandKey || data.brandKey,
            scope: state.scope,
            direction: state.direction,
            targetCategory: selectedCat,
            targetSubCategory: selectedSubCat,
            rememberRule,
          })));
          if (!res?.ok) {
            if (typeof window.notify === 'function') window.notify(res?.error || '改分类失败');
            return;
          }
          if (typeof window.notify === 'function') {
            window.notify(`已将 ${Number(res.updatedCount || 0)} 笔账单改归为「${fullLabel}」`);
          }
        } catch (_) {
          if (typeof window.notify === 'function') window.notify('改分类请求失败');
          return;
        }
      } else {
        // Pure browser preview fallback updates synthetic records in memory
        let changed = 0;
        const pool = Array.isArray(window.records) ? window.records : [];
        const ids = new Set(state.records.map(r => Number(r.id)));
        for (const r of pool) {
          if (ids.has(Number(r.id)) && (r.category !== selectedCat || String(r.subCategory || '') !== selectedSubCat)) {
            r.category = selectedCat;
            r.subCategory = selectedSubCat;
            changed += 1;
          }
        }
        if (typeof window.notify === 'function') {
          window.notify(`已将 ${changed} 笔账单改归为「${fullLabel}」`);
        }
      }

      if (typeof window.draft === 'object' && window.draft && state.records.some(r => Number(r.id) === Number(window.draft.id))) {
        window.draft.category = selectedCat;
        window.draft.subCategory = selectedSubCat;
        if (typeof window.renderRecordPage === 'function') window.renderRecordPage();
      }
      window.refresh?.(true);
      if (window.page === 'stats') window.ThemeTwoStats?.draw?.(false);

      state.offset = 0;
      const refreshed = fetchProfile(state);
      if (refreshed?.ok) {
        state.records = Array.isArray(refreshed.timeline?.records) ? [...refreshed.timeline.records] : [];
        state.hasMore = Boolean(refreshed.timeline?.hasMore);
        activeSession.data = refreshed;
        paintSheet(state, refreshed);
      } else {
        window.closeSheet?.();
      }
    });
  }

  // Trigger A: Delegated tap on "本店档案 ›" pill inside Record Detail view
  document.addEventListener('click', event => {
    const pill = event.target.closest('[data-open-merchant-profile]');
    if (!pill) return;
    if (!window.LedgerThemes?.isExtended?.()) return;
    const rec = typeof window.draft === 'object' && window.draft ? window.draft : null;
    const merchant = String(pill.dataset.merchant || rec?.merchant || '').trim();
    if (!merchant) return;
    const direction = String(pill.dataset.direction || rec?.direction || 'EXPENSE').toUpperCase();
    open({ merchant, direction, scope: 'current', trigger: pill });
  });

  window.ThemeTwoMerchantProfile = {
    open,
    restore(saved) {
      if (!saved) return;
      open(saved);
    },
  };
})();
