'use strict';

(() => {
  const BUILTIN_EXPENSE_CATS = ['餐饮', '交通', '购物', '娱乐', '居住', '医疗', '教育', '服饰', '日用', '通讯', '人情', '其他'];
  const BUILTIN_INCOME_CATS = ['工资', '奖金', '礼物', '退款', '其他收入'];
  const GEAR_ICONS = [
    ['laptop', 'fa-laptop', '电脑生产力'],
    ['mobile', 'fa-mobile-screen-button', '手机平板'],
    ['camera', 'fa-camera', '影像耳机'],
    ['gamepad', 'fa-gamepad', '游戏娱乐'],
    ['dumbbell', 'fa-dumbbell', '运动健身'],
    ['home', 'fa-couch', '家电家居'],
    ['car', 'fa-bicycle', '出行装备'],
    ['bag', 'fa-bag-shopping', '服饰箱包'],
    ['sparkles', 'fa-wand-magic-sparkles', '长期年卡'],
  ];
  const GIFT_EVENTS = ['结婚', '满月周岁', '乔迁', '升学', '压岁红包', '祝寿探望', '其他礼金'];
  const IOU_SCENES = ['帮人垫付', '现金外借', '押金待退', '亲友周转'];

  const pfState = {
    rafId: 0,
    pending: new Set(),
    applying: false,
    activeRecordId: 0,
    calMonth: '',
    calSelectedDay: 0,
    calData: null,
    gearTab: 'active', // active | retired | create
    socialTab: 'iou',  // iou | gift
    expandedGiftContact: '',
    splitSession: null,
    hubMoreOpenRecordId: 0,
  };

  function el(id) {
    return document.getElementById(id);
  }

  function bridge() {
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
    if (typeof window.money === 'function') return window.money(Math.abs(Number(cents || 0)));
    return (Math.abs(Number(cents || 0)) / 100).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  function fmtYuan(cents) {
    const n = Number(cents || 0);
    return `${n < 0 ? '-' : ''}¥${fmtMoney(Math.abs(n))}`;
  }

  function compactCellMoney(cents) {
    const yuan = Math.abs(Number(cents || 0)) / 100;
    if (yuan === 0) return '';
    if (yuan >= 10000) return `${(yuan / 10000).toFixed(1).replace(/\.0$/, '')}w`;
    if (yuan >= 1000) return `${Math.round(yuan)}`;
    return Number.isInteger(yuan) ? String(yuan) : yuan.toFixed(1).replace(/\.0$/, '');
  }

  function toast(msg) {
    if (typeof window.notify === 'function') window.notify(msg);
  }

  function parseYuanToCents(raw) {
    const cleaned = String(raw ?? '').trim().replace(/^¥/, '').replace(/,/g, '');
    if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) return null;
    const parts = cleaned.split('.');
    const yuan = Number(parts[0]);
    const frac = Number((parts[1] || '').padEnd(2, '0'));
    const total = yuan * 100 + frac;
    return Number.isSafeInteger(total) && total > 0 ? total : null;
  }

  function todayIso() {
    if (typeof window.localTime === 'function') {
      return window.localTime(Date.now()).slice(0, 10);
    }
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function activeMonthIso() {
    try {
      if (typeof month === 'string' && /^20\d{2}-\d{2}$/.test(month)) return month;
    } catch (_) {}
    for (const sel of ['#month-label', '#stats-period', '#trend-period', '#plan-month-value']) {
      const txt = (document.querySelector(sel)?.textContent || '').trim();
      const m = txt.match(/(20\d{2})\D+(\d{1,2})/);
      if (m) return `${m[1]}-${String(Number(m[2])).padStart(2, '0')}`;
    }
    return todayIso().slice(0, 7);
  }

  function shiftYearMonth(ym, deltaMonths) {
    const [y, m] = String(ym || todayIso().slice(0, 7)).split('-').map(Number);
    const d = new Date(y, (m - 1) + deltaMonths, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  function callNative(method, ...args) {
    const b = bridge();
    if (!b || typeof b[method] !== 'function') return null;
    try {
      return JSON.parse(b[method](...args));
    } catch (_) {
      return { ok: false, error: '操作读取失败，请重试' };
    }
  }

  function availableCategories(direction) {
    const isIncome = direction === 'INCOME';
    const base = isIncome ? [...BUILTIN_INCOME_CATS] : [...BUILTIN_EXPENSE_CATS];
    try {
      const snapCats = window.customCategories?.[isIncome ? 'income' : 'expense'];
      if (Array.isArray(snapCats)) {
        for (const c of snapCats) {
          if (c && !base.includes(c)) base.push(c);
        }
      }
    } catch (_) {}
    return base;
  }


  function scheduleSync(flag) {
    pfState.pending.add(flag);
    if (pfState.rafId) return;
    pfState.rafId = requestAnimationFrame(() => {
      const flags = new Set(pfState.pending);
      pfState.pending.clear();
      pfState.rafId = 0;
      pfState.applying = true;
      try {
        if (flags.has('all') || flags.has('budget')) syncSafeToSpendCard();
        if (flags.has('all') || flags.has('record')) syncRecordToolkit();
        if (flags.has('all') || flags.has('stats')) mountCalendarEntries();
        if (flags.has('all') || flags.has('assets')) syncAssetsToolkitCards();
        if (flags.has('all') || flags.has('manual')) mountVoiceEntryButtons();
      } finally {
        pfState.applying = false;
      }
    });
  }

  // ===========================================================================
  // 1. Dynamic Safe-to-Spend Daily Allowance (动态今日安全可花额度)
  // ===========================================================================
  function fallbackSafeToSpend(targetMonth) {
    try {
      const summary = typeof ledgerView !== 'undefined' ? ledgerView?.summary : null;
      const plans = summary?.plans;
      const today = todayIso();
      if (!plans || plans.budget === null || plans.budget === undefined) return null;
      if (plans.month !== targetMonth || !today.startsWith(targetMonth)) return null;
      const [y, m] = targetMonth.split('-').map(Number);
      const daysInMonth = new Date(y, m, 0).getDate();
      const day = Number(today.slice(-2));
      const remDays = Math.max(1, daysInMonth - day + 1);
      const budgetCents = Number(plans.budget || 0);
      const totalSpent = Number(plans.budgetSpent ?? summary.totals?.expense ?? 0);
      const todayRow = Array.isArray(summary.days)
        ? summary.days.find(d => Number(d.day) === day && d.direction === 'EXPENSE')
        : null;
      const todaySpent = Number(todayRow?.amount || 0);
      const spentBeforeToday = Math.max(0, totalSpent - todaySpent);
      const unpaidFixed = Array.isArray(plans.payments)
        ? plans.payments
            .filter(p => !p.paid && p.planDirection !== 'INCOME')
            .reduce((s, p) => s + Math.max(0, Number(p.amount || 0)), 0)
        : 0;
      const poolStartOfToday = budgetCents - spentBeforeToday - unpaidFixed;
      const allowance = Math.max(0, Math.floor(poolStartOfToday / remDays));
      const todayRemaining = allowance - todaySpent;
      const poolAfterToday = poolStartOfToday - todaySpent;
      const nextDays = Math.max(1, remDays - 1);
      const tomorrowAllowance = Math.max(0, Math.floor(poolAfterToday / nextDays));
      let state = 'AMPLE';
      if (poolAfterToday <= 0) state = 'MONTH_EXHAUSTED';
      else if (todayRemaining < 0) state = 'TODAY_OVER';
      else if (allowance > 0 && todayRemaining <= allowance * 0.25) state = 'TIGHT';
      return {
        ok: true,
        configured: true,
        isCurrentMonth: true,
        todayRemainingCents: todayRemaining,
        todayAllowanceCents: allowance,
        unpaidFixedExpenseCents: unpaidFixed,
        tomorrowProjectedAllowanceCents: tomorrowAllowance,
        state,
      };
    } catch (_) {
      return null;
    }
  }

  function syncSafeToSpendCard() {
    if (Boolean(window.LedgerThemes?.isExtended?.())) {
      el('pf-safe-spend-card')?.remove();
      return;
    }
    const details = el('budget-details');
    if (!details) return;
    const month = activeMonthIso();
    const data = callNative('safeToSpendOverview', month) || fallbackSafeToSpend(month);
    let card = el('pf-safe-spend-card');
    if (!data?.ok || !data.configured || !data.isCurrentMonth) {
      if (card) card.hidden = true;
      return;
    }

    const isThemeTwo = document.documentElement.dataset.extendedTheme === 'true';
    const budgetCard = isThemeTwo ? el('theme-two-budget') : null;

    if (!card) {
      card = document.createElement('div');
      card.id = 'pf-safe-spend-card';
      card.className = 'pf-safe-spend-card';
      card.setAttribute('role', 'button');
      card.tabIndex = 0;
      card.onclick = e => {
        e.stopPropagation();
        openCalendarDialog(activeMonthIso(), card);
      };
      card.onkeydown = e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          openCalendarDialog(activeMonthIso(), card);
        }
      };
    }

    if (budgetCard) {
      if (card.parentElement !== budgetCard) {
        budgetCard.appendChild(card);
      }
    } else {
      const anchor = el('home-installment-hint') || el('home-reimburse-card') || details.firstElementChild;
      if (anchor && anchor.parentElement === details) {
        if (card.nextElementSibling !== anchor) anchor.before(card);
      } else if (card.parentElement !== details) {
        details.prepend(card);
      }
    }

    card.hidden = false;
    const remCents = Number(data.todayRemainingCents || 0);
    const allowCents = Number(data.todayAllowanceCents || 0);
    const fixedCents = Number(data.unpaidFixedExpenseCents || 0);
    const tomorrowCents = Number(data.tomorrowProjectedAllowanceCents || 0);
    const st = data.state;

    let badgeClass = 'pf-safe-badge';
    let badgeText = '充裕';
    let titleHtml = `今日还可安心花 <span>${fmtYuan(Math.max(0, remCents))}</span>`;
    let subText = `日基准 ${fmtYuan(allowCents)}${fixedCents > 0 ? ` · 已留待缴 ${fmtYuan(fixedCents)}` : ' · 省下滚入明日'}`;

    if (st === 'TIGHT') {
      badgeClass += ' is-tight';
      badgeText = '接近红线';
    } else if (st === 'TODAY_OVER') {
      badgeClass += ' is-over';
      badgeText = '今日超支';
      titleHtml = `今日已超日额度 <span>${fmtYuan(Math.abs(remCents))}</span>`;
      subText = `月预算仍有余量 · 明日安全线自动调整为 ${fmtYuan(tomorrowCents)}/天`;
    } else if (st === 'MONTH_EXHAUSTED') {
      badgeClass += ' is-over';
      badgeText = '预算见底';
      titleHtml = `本月可用预算池已耗尽`;
      subText = fixedCents > 0 ? `含待缴固定计划 ${fmtYuan(fixedCents)} · 点击查看现金流日历` : '点击查看本月收支日历复盘';
    }

    const nextHtml = `
      <div class="pf-safe-copy">
        <strong>${titleHtml}</strong>
        <small>${esc(subText)}</small>
      </div>
      <span class="${badgeClass}">${esc(badgeText)} ›</span>`;
    if (card._lastHtml !== nextHtml) {
      card.innerHTML = nextHtml;
      card._lastHtml = nextHtml;
    }
  }

  // ===========================================================================
  // 2. Split Bill & Record Quick Actions (合并付款拆单 / 合并还原 / 转装备 / 记往来)
  // ===========================================================================
  function readActiveRecordModel() {
    const panel = el('record-panel');
    if (!panel || panel.hidden || !panel.classList.contains('record-page')) return null;
    try {
      if (typeof draft !== 'undefined' && draft && Number(draft.id) > 0) {
        return draft;
      }
    } catch (_) {}
    const id = pfState.activeRecordId;
    if (!id) return null;
    try {
      if (typeof records !== 'undefined' && Array.isArray(records)) {
        const hit = records.find(r => Number(r.id) === id);
        if (hit) return hit;
      }
    } catch (_) {}
    return null;
  }

  function captureRecordReturnContext(rec) {
    const curPage = typeof page === 'string' && page ? page : 'ledger';
    let curSel = null;
    try {
      curSel = (curPage === 'ledger' || curPage === 'trend') && typeof expenseDetail !== 'undefined' ? expenseDetail : null;
    } catch (_) {}
    let curScroll = 0;
    let curRetList = null;
    try {
      if (typeof recordSource !== 'undefined' && recordSource) {
        curScroll = Number(recordSource.scrollTop || 0);
        curRetList = recordSource.returnList ?? null;
      }
    } catch (_) {}
    return { id: rec?.id ?? pfState.activeRecordId, page: curPage, selection: curSel, scroll: curScroll, returnList: curRetList };
  }

  function recordDateIso(rec) {
    if (rec?.occurredAt && typeof window.localTime === 'function') {
      try {
        return window.localTime(Number(rec.occurredAt)).slice(0, 10);
      } catch (_) {}
    }
    return todayIso();
  }

  function findLinkedEntities(rec) {
    const gearRes = rec.uid ? callNative('gearOverview') : null;
    const gearPool = [...(gearRes?.activeItems || []), ...(gearRes?.retiredItems || [])];
    const gears = rec.uid ? gearPool.filter(g => g.sourceRecordUid && g.sourceRecordUid === rec.uid) : [];

    const socialRes = (rec.uid || rec.id) ? callNative('socialLedgerOverview') : null;
    const iouPool = [...(socialRes?.iou?.openItems || []), ...(socialRes?.iou?.settledItems || [])];
    const ious = iouPool.filter(i => (rec.uid && i.sourceRecordUid === rec.uid) || (rec.id && Number(i.sourceRecordId) === Number(rec.id)));
    const giftPool = Array.isArray(socialRes?.gifts?.records) ? socialRes.gifts.records : [];
    const gifts = giftPool.filter(g => (rec.uid && g.sourceRecordUid === rec.uid) || (rec.id && Number(g.sourceRecordId) === Number(rec.id)));

    let sharedBook = null;
    if (rec.bookUid) {
      const booksRes = callNative('ledgerBooks', activeMonthIso());
      const foundBook = booksRes?.books?.find?.(b => b.uid === rec.bookUid);
      if (foundBook?.shared?.isShared) sharedBook = foundBook.shared;
    }
    return { gears, ious, gifts, sharedBook };
  }

  function openRecordGearSheet(rec) {
    const rr = captureRecordReturnContext(rec);
    if (Boolean(window.LedgerThemes?.isExtended?.()) && window.ThemeTwoGearStudio && el('gear-studio')) {
      return window.ThemeTwoGearStudio.open('create', rec, { returnRecord: rr });
    }
    if (typeof window.showSheet !== 'function') return openGearDialog('create', rec);
    const defaultName = rec.merchant || rec.category || '';
    const defaultPrice = rec.amountCents ? (Number(rec.amountCents) / 100).toFixed(2) : '';
    const defaultDate = recordDateIso(rec);
    window.showSheet(
      '转入大件装备库',
      `<form id="hub-gear-form" class="hub-sheet-form" novalidate>
        <div class="hub-sheet-scroll">
          <div class="hub-sheet-summary">
            <div class="hub-sheet-summary-copy">
              <strong>${esc(defaultName)}</strong>
              <span>${fmtYuan(rec.amountCents)}</span>
            </div>
            <button type="button" class="hub-pill-link is-accent" id="hub-gear-full-btn">完整页 ›</button>
          </div>
          <div class="pf-form-grid">
            <label>装备名称
              <input type="text" class="pf-input" id="hub-gear-name" maxlength="60" value="${esc(defaultName)}" required/>
            </label>
            <label>购入金额（元）
              <input type="number" step="0.01" min="0.01" class="pf-input" id="hub-gear-price" value="${esc(defaultPrice)}" required/>
            </label>
          </div>
          <div class="pf-form-grid">
            <label>核算方式
              <select class="pf-select" id="hub-gear-mode">
                <option value="DAILY">按天摊销（日均成本）</option>
                <option value="PER_USE">按次打卡（单次成本）</option>
              </select>
            </label>
            <label>购入日期
              <input type="date" class="pf-input" id="hub-gear-date" value="${esc(defaultDate)}" required/>
            </label>
          </div>
          <div class="hub-field-group">
            <span class="hub-field-label">装备图标</span>
            <div class="pf-icon-grid" id="hub-gear-icons">
              ${GEAR_ICONS.map(([key, fa, label], idx) => `
                <button type="button" class="pf-chip-btn" data-hub-gear-icon="${key}" aria-pressed="${idx === 0}">
                  <i class="fa-solid ${fa}" aria-hidden="true"></i> ${esc(label)}
                </button>`).join('')}
            </div>
          </div>
        </div>
        <div class="sheet-actions">
          <button type="button" onclick="closeSheet()">取消</button>
          <button type="submit" class="primary">保存并关联</button>
        </div>
      </form>`,
      'pf-gear-from-record',
    );
    let chosenIcon = 'laptop';
    el('sheet-content')?.querySelectorAll('[data-hub-gear-icon]').forEach(btn => {
      btn.onclick = () => {
        chosenIcon = btn.dataset.hubGearIcon;
        el('sheet-content')?.querySelectorAll('[data-hub-gear-icon]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      };
    });
    el('hub-gear-full-btn')?.addEventListener('click', () => {
      window.closeSheet?.(false);
      window.ThemeTwoGearStudio?.open?.('create', rec, { returnRecord: rr });
    });
    el('hub-gear-form')?.addEventListener('submit', e => {
      e.preventDefault();
      const name = el('hub-gear-name').value.trim();
      const purchaseCents = parseYuanToCents(el('hub-gear-price').value);
      const purchasedDate = el('hub-gear-date').value || defaultDate;
      const mode = el('hub-gear-mode').value || 'DAILY';
      if (!name || !purchaseCents) {
        toast('请填写装备名称与有效金额');
        return;
      }
      const res = callNative('saveGearItem', JSON.stringify({
        name,
        icon: chosenIcon,
        category: GEAR_ICONS.find(g => g[0] === chosenIcon)?.[2] || '数码装备',
        purchaseCents,
        purchasedDate,
        mode,
        useCount: 0,
        targetUnitCents: null,
        sourceRecordUid: rec.uid || '',
      }));
      if (!res?.ok) {
        toast(res?.error || '保存装备失败');
        return;
      }
      window.closeSheet?.();
      window.ThemeTwoHome?.refresh?.();
      scheduleSync('all');
      toast(`已关联装备「${name}」`);
    });
  }

  function openRecordIouSheet(rec) {
    const rr = captureRecordReturnContext(rec);
    if (Boolean(window.LedgerThemes?.isExtended?.()) && window.ThemeTwoSocialLedger && el('social-ledger')) {
      return window.ThemeTwoSocialLedger.open('iou', rec, true, { returnRecord: rr });
    }
    if (typeof window.showSheet !== 'function') return openSocialDialog('iou', rec);
    const defaultAmt = rec.amountCents ? (Number(rec.amountCents) / 100).toFixed(2) : '';
    window.showSheet(
      '记为帮人垫付 / 借还',
      `<form id="hub-iou-form" class="hub-sheet-form" novalidate>
        <div class="hub-sheet-scroll">
          <div class="hub-sheet-summary">
            <div class="hub-sheet-summary-copy">
              <strong>${esc(rec.merchant || rec.category)}</strong>
              <span>${fmtYuan(rec.amountCents)}</span>
            </div>
            <button type="button" class="hub-pill-link is-accent" id="hub-iou-full-btn">完整页 ›</button>
          </div>
          <div class="pf-form-grid">
            <label>对方称呼
              <input type="text" class="pf-input" id="hub-iou-counterparty" maxlength="40" placeholder="如：室友小李" required autofocus/>
            </label>
            <label>本金（元）
              <input type="number" step="0.01" min="0.01" class="pf-input" id="hub-iou-amount" value="${esc(defaultAmt)}" required/>
            </label>
          </div>
          <div class="pf-form-grid">
            <label>借贷方向
              <select class="pf-select" id="hub-iou-kind">
                <option value="LENT">借出 / 帮人垫付（应收）</option>
                <option value="BORROWED">借入 / 别人垫付（应付）</option>
              </select>
            </label>
            <label>场景说明
              <select class="pf-select" id="hub-iou-scene">
                ${IOU_SCENES.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('')}
              </select>
            </label>
          </div>
          <label>备注
            <input type="text" class="pf-input" id="hub-iou-note" maxlength="80" value="${esc(rec.note || rec.merchant || '')}"/>
          </label>
          <label class="pf-check-line">
            <input type="checkbox" id="hub-iou-excl" checked/>
            <span>原垫付账单不计入本月个人消费预算</span>
          </label>
        </div>
        <div class="sheet-actions">
          <button type="button" onclick="closeSheet()">取消</button>
          <button type="submit" class="primary">生成借据</button>
        </div>
      </form>`,
      'pf-iou-from-record',
    );
    el('hub-iou-full-btn')?.addEventListener('click', () => {
      window.closeSheet?.(false);
      window.ThemeTwoSocialLedger?.open?.('iou', rec, true, { returnRecord: rr });
    });
    el('hub-iou-form')?.addEventListener('submit', e => {
      e.preventDefault();
      const counterparty = el('hub-iou-counterparty').value.trim();
      const principalCents = parseYuanToCents(el('hub-iou-amount').value);
      if (!counterparty || !principalCents) {
        toast('请填写对方称呼与有效金额');
        return;
      }
      const res = callNative('saveSocialIou', JSON.stringify({
        counterparty,
        kind: el('hub-iou-kind').value,
        scene: el('hub-iou-scene').value,
        principalCents,
        note: el('hub-iou-note').value.trim(),
        sourceRecordUid: rec.uid || '',
        excludeSourceFromBudget: Boolean(el('hub-iou-excl')?.checked ?? true),
      }));
      if (!res?.ok) {
        toast(res?.error || '保存借据失败');
        return;
      }
      window.closeSheet?.();
      window.refresh?.(true);
      window.ThemeTwoHome?.refresh?.();
      scheduleSync('all');
      toast(`已生成与「${counterparty}」的往来借据`);
    });
  }

  function openRecordGiftSheet(rec) {
    const rr = captureRecordReturnContext(rec);
    if (Boolean(window.LedgerThemes?.isExtended?.()) && window.ThemeTwoSocialLedger && el('social-ledger')) {
      return window.ThemeTwoSocialLedger.open('gift', rec, true, { returnRecord: rr });
    }
    if (typeof window.showSheet !== 'function') return openSocialDialog('gift', rec);
    const defaultAmt = rec.amountCents ? (Number(rec.amountCents) / 100).toFixed(2) : '';
    const defaultDir = rec.direction === 'INCOME' ? 'RECEIVED' : 'SENT';
    window.showSheet(
      '归入人情礼簿',
      `<form id="hub-gift-form" class="hub-sheet-form" novalidate>
        <div class="hub-sheet-scroll">
          <div class="hub-sheet-summary">
            <div class="hub-sheet-summary-copy">
              <strong>${esc(rec.merchant || rec.category)}</strong>
              <span>${fmtYuan(rec.amountCents)}</span>
            </div>
            <button type="button" class="hub-pill-link is-accent" id="hub-gift-full-btn">完整页 ›</button>
          </div>
          <div class="pf-form-grid">
            <label>亲友姓名
              <input type="text" class="pf-input" id="hub-gift-name" maxlength="40" placeholder="如：表姐周婷" required autofocus/>
            </label>
            <label>金额（元）
              <input type="number" step="0.01" min="0.01" class="pf-input" id="hub-gift-amount" value="${esc(defaultAmt)}" required/>
            </label>
          </div>
          <div class="pf-form-grid">
            <label>收礼 / 随礼
              <select class="pf-select" id="hub-gift-dir">
                <option value="SENT"${defaultDir === 'SENT' ? ' selected' : ''}>随礼支出</option>
                <option value="RECEIVED"${defaultDir === 'RECEIVED' ? ' selected' : ''}>收到礼金</option>
              </select>
            </label>
            <label>事由类型
              <select class="pf-select" id="hub-gift-event">
                ${GIFT_EVENTS.map(ev => `<option value="${esc(ev)}">${esc(ev)}</option>`).join('')}
              </select>
            </label>
          </div>
          <div class="pf-form-grid">
            <label>往来日期
              <input type="date" class="pf-input" id="hub-gift-date" value="${esc(recordDateIso(rec))}"/>
            </label>
            <label>备注
              <input type="text" class="pf-input" id="hub-gift-note" maxlength="80" value="${esc(rec.note || rec.merchant || '')}"/>
            </label>
          </div>
        </div>
        <div class="sheet-actions">
          <button type="button" onclick="closeSheet()">取消</button>
          <button type="submit" class="primary">归入礼簿</button>
        </div>
      </form>`,
      'pf-gift-from-record',
    );
    el('hub-gift-full-btn')?.addEventListener('click', () => {
      window.closeSheet?.(false);
      window.ThemeTwoSocialLedger?.open?.('gift', rec, true, { returnRecord: rr });
    });
    el('hub-gift-form')?.addEventListener('submit', e => {
      e.preventDefault();
      const contactName = el('hub-gift-name').value.trim();
      const amountCents = parseYuanToCents(el('hub-gift-amount').value);
      if (!contactName || !amountCents) {
        toast('请填写亲友姓名与有效金额');
        return;
      }
      const res = callNative('saveSocialGift', JSON.stringify({
        contactName,
        direction: el('hub-gift-dir').value,
        eventType: el('hub-gift-event').value,
        amountCents,
        occurredDate: el('hub-gift-date').value || todayIso(),
        note: el('hub-gift-note').value.trim(),
        sourceRecordUid: rec.uid || '',
      }));
      if (!res?.ok) {
        toast(res?.error || '归入礼簿失败');
        return;
      }
      window.closeSheet?.();
      scheduleSync('all');
      toast(`已归入「${contactName}」的人情礼簿`);
    });
  }

  function openRecordAaSheet(rec, sharedBook) {
    const rr = captureRecordReturnContext(rec);
    if (!sharedBook || !Array.isArray(sharedBook.members) || sharedBook.members.length < 2) {
      window.ThemeTwoSharedAA?.open?.({ returnRecord: rr });
      return;
    }
    if (typeof window.showSheet !== 'function') return;
    let selected = Array.isArray(rec.splitMembers) ? [...rec.splitMembers] : [];
    const renderBody = () => {
      const allMode = selected.length === 0;
      return `<div class="hub-sheet-form">
        <div class="hub-sheet-scroll">
          <div class="hub-sheet-summary">
            <div class="hub-sheet-summary-copy">
              <strong>${esc(rec.merchant || rec.category)}</strong>
              <span>${fmtYuan(rec.amountCents)}</span>
            </div>
            <button type="button" class="hub-pill-link is-accent" id="hub-aa-full-btn">完整页 ›</button>
          </div>
          <p class="sheet-copy">选择本笔账单的 AA 分摊成员（不勾选个别成员时默认全员均摊）</p>
          <div class="record-split-chips" id="hub-aa-chips">
            <button type="button" class="record-split-chip" data-hub-aa-all aria-pressed="${allMode}">全员均摊</button>
            ${sharedBook.members.map(m => {
              const u = m.username;
              const on = !allMode && selected.includes(u);
              return `<button type="button" class="record-split-chip" data-hub-aa-member="${esc(u)}" aria-pressed="${on}">@${esc(u)}</button>`;
            }).join('')}
          </div>
        </div>
        <div class="sheet-actions">
          <button type="button" onclick="closeSheet()">取消</button>
          <button type="button" class="primary" id="hub-aa-save">保存分摊</button>
        </div>
      </div>`;
    };
    window.showSheet('多人 AA 分摊设置', renderBody(), 'pf-aa-from-record');
    const bindAaSheet = () => {
      const box = el('sheet-content');
      if (!box) return;
      box.querySelector('[data-hub-aa-all]')?.addEventListener('click', () => {
        selected = [];
        box.querySelector('[data-hub-aa-all]').setAttribute('aria-pressed', 'true');
        box.querySelectorAll('[data-hub-aa-member]').forEach(btn => btn.setAttribute('aria-pressed', 'false'));
      });
      box.querySelectorAll('[data-hub-aa-member]').forEach(btn => {
        btn.addEventListener('click', () => {
          const u = btn.dataset.hubAaMember;
          const set = new Set(selected);
          if (set.has(u)) set.delete(u);
          else set.add(u);
          selected = [...set];
          box.querySelector('[data-hub-aa-all]').setAttribute('aria-pressed', String(selected.length === 0));
          box.querySelectorAll('[data-hub-aa-member]').forEach(b => {
            b.setAttribute('aria-pressed', String(selected.length > 0 && selected.includes(b.dataset.hubAaMember)));
          });
        });
      });
      el('hub-aa-full-btn')?.addEventListener('click', () => {
        window.closeSheet?.(false);
        window.ThemeTwoSharedAA?.open?.({ bookUid: rec.bookUid, returnRecord: rr });
      });
      el('hub-aa-save')?.addEventListener('click', () => {
        const res = callNative('saveRecordSplitMembers', JSON.stringify({ id: rec.id, splitMembers: selected }));
        if (!res?.ok) {
          toast(res?.error || '分摊成员保存失败');
          return;
        }
        rec.splitMembers = res.splitMembers || selected;
        window.closeSheet?.();
        window.refresh?.(true);
        scheduleSync('all');
        toast(rec.splitMembers.length ? `已设为 ${rec.splitMembers.length} 人 AA 分摊` : '已恢复全员均摊');
      });
    };
    bindAaSheet();
  }

  function buildHubLinkedHtml(rec, splitInfo, linked) {
    const nodes = [];
    let splitBlockHtml = '';
    const reimb = rec.reimburseStatus && rec.reimburseStatus !== 'NONE' ? rec.reimburseStatus : '';
    if (reimb) {
      const pending = reimb === 'PENDING';
      const step2Class = !pending ? 'is-mint' : (rec.reimburseSubmittedAt ? 'is-on' : '');
      const step2Label = !pending ? '● 已提单' : (rec.reimburseSubmittedAt ? '● 已提单' : '○ 待提单');
      const stepperHtml = pending
        ? `<div class="t2-flow-stepper">
             <span class="is-on">● 已标记</span><i class="t2-step-line"></i>
             <span class="${step2Class}">${step2Label}</span><i class="t2-step-line"></i>
             <span>○ 待回款</span>
           </div>`
        : `<div class="t2-flow-stepper is-done">
             <span class="is-mint">● 已标记</span><i class="t2-step-line is-mint"></i>
             <span class="is-mint">● 已提单</span><i class="t2-step-line is-mint"></i>
             <span class="is-mint">✓ 已回款</span>
           </div>`;
      nodes.push(`
        <div class="t2-flow-node">
          <span class="t2-flow-icon ${pending ? 'is-peach' : 'is-mint'}" aria-hidden="true">${hubPillIcon('reimburse')}</span>
          <div class="t2-flow-body">
            <strong class="t2-flow-title">报销流转 <span class="pf-pill-tag ${pending ? 'pf-tag-peach' : 'pf-tag-mint'}">${pending ? '待报销' : '已报销'}</span></strong>
            ${stepperHtml}
          </div>
          <div class="t2-flow-actions">
            ${pending ? '<button type="button" class="t2-flow-quiet" id="hub-clear-reimburse">取消</button>' : ''}
            <button type="button" class="t2-flow-pill ${pending ? 'is-peach' : 'is-mint'}" id="hub-jump-reimburse">${pending ? '报销包 ›' : '查看 ›'}</button>
          </div>
        </div>`);
    } else if (rec.direction === 'INCOME' && rec.reimburseOffsetBatchUid) {
      nodes.push(`
        <div class="t2-flow-node">
          <span class="t2-flow-icon is-mint" aria-hidden="true">${hubPillIcon('reimburse')}</span>
          <div class="t2-flow-body">
            <strong class="t2-flow-title">报销回款冲抵 <span class="pf-pill-tag pf-tag-mint">已关联批次</span></strong>
            <small class="t2-flow-sub">已冲抵待报支出，不虚增个人收入</small>
          </div>
          <div class="t2-flow-actions">
            <button type="button" class="t2-flow-pill is-mint" id="hub-jump-reimburse">查看批次 ›</button>
          </div>
        </div>`);
    }

    if (splitInfo.isSplit && splitInfo.group) {
      const sibs = Array.isArray(splitInfo.siblings) ? splitInfo.siblings : [];
      const totalAmt = Math.max(1, sibs.reduce((acc, s) => acc + Math.max(0, Number(s.amountCents || 0)), 0));
      const palette = ['linear-gradient(90deg,#ffa062,#fa6552)', '#6cb2eb', '#9b7be6', '#4cc793', '#f2b43c'];
      splitBlockHtml = `
        <div class="t2-split-block">
          <div class="t2-split-head">
            <strong class="t2-flow-title">同源拆单组合 <span class="pf-pill-tag pf-tag-sky">${sibs.length} 笔同源</span></strong>
            <button type="button" class="t2-flow-quiet is-accent" id="pf-unsplit-btn">合并还原</button>
          </div>
          <small class="t2-flow-sub">原实付 ${fmtYuan(splitInfo.group.originalAmountCents)} 已按用途拆分为 ${sibs.length} 笔独立核算：</small>
          <div class="t2-split-ratio-bar" aria-hidden="true">
            ${sibs.map((s, idx) => {
              const pct = Math.max(8, Math.round((Math.max(0, Number(s.amountCents || 0)) / totalAmt) * 100));
              return `<i style="width:${pct}%;background:${palette[idx % palette.length]}"></i>`;
            }).join('')}
          </div>
          <div class="hub-split-siblings">
            ${sibs.map(s => `
              <button type="button" class="pf-split-sib-btn${s.isCurrent ? ' is-current' : ''}" data-pf-jump-rec="${Number(s.recordId || 0)}">
                <span class="t2-sib-main"><span class="t2-sib-text">${s.isCurrent ? '● ' : '○ '}#${Number(s.lineIndex)} ${esc(s.category)}${s.merchant ? ' · ' + esc(s.merchant) : ''}${!s.isCurrent && s.note ? ` (${esc(s.note)})` : ''}</span>${s.isCurrent ? '<em class="t2-sib-cur-tag">当前</em>' : ''}</span>
                <b>−${fmtYuan(s.amountCents)}${s.isCurrent ? '' : ' ›'}</b>
              </button>`).join('')}
          </div>
        </div>`;
    }

    if (rec.installment) {
      const inst = rec.installment;
      const periods = Math.max(1, Number(inst.periods || 1));
      const cur = Math.max(1, Math.min(periods, Number(inst.currentPeriod || inst.completedPeriods || 1)));
      const segTotal = Math.min(12, periods);
      const segDone = Math.max(1, Math.round((cur / periods) * segTotal));
      const segBars = Array.from({ length: segTotal }, (_, idx) => `<i class="${idx < segDone ? 'is-done' : ''}"></i>`).join('');
      nodes.push(`
        <div class="t2-flow-node">
          <span class="t2-flow-icon is-lavender" aria-hidden="true">${hubPillIcon('installment')}</span>
          <div class="t2-flow-body">
            <strong class="t2-flow-title">分期摊销 · ${periods} 期 <span class="pf-pill-tag pf-tag-lavender">第 ${cur}/${periods} 期</span></strong>
            <div class="t2-inst-progress">
              <span class="t2-inst-segs" style="grid-template-columns:repeat(${segTotal},1fr)" aria-hidden="true">${segBars}</span>
              <small>${fmtYuan(inst.laterPaymentCents)}/期</small>
            </div>
          </div>
          <div class="t2-flow-actions">
            <button type="button" class="t2-flow-pill is-lavender" id="hub-view-installment">进度 ›</button>
          </div>
        </div>`);
    }

    linked.gears.forEach((g, idx) => {
      nodes.push(`
        <div class="t2-flow-node">
          <span class="t2-flow-icon is-mint" aria-hidden="true">${hubPillIcon('gear')}</span>
          <div class="t2-flow-body">
            <strong class="t2-flow-title">关联装备 · ${esc(g.name)}</strong>
            <small class="t2-flow-sub">当前单位成本 ${fmtYuan(g.primaryUnitCostCents)}/${esc(g.unitSuffix || '天')}</small>
          </div>
          <div class="t2-flow-actions">
            <button type="button" class="t2-flow-pill is-mint" data-hub-gear-uid="${esc(g.uid)}" data-hub-idx="${idx}">装备 ›</button>
          </div>
        </div>`);
    });

    linked.ious.forEach(iou => {
      const isLent = iou.kind === 'LENT';
      nodes.push(`
        <div class="t2-flow-node">
          <span class="t2-flow-icon ${isLent ? 'is-peach' : 'is-sky'}" aria-hidden="true">${hubPillIcon('iou')}</span>
          <div class="t2-flow-body">
            <strong class="t2-flow-title">借还台账 · ${esc(iou.counterparty)} <span class="pf-pill-tag ${isLent ? 'pf-tag-peach' : 'pf-tag-sky'}">${isLent ? '应收' : '应付'}</span></strong>
            <small class="t2-flow-sub">未结余 ${fmtYuan(iou.remainingCents)} · ${esc(iou.scene || '往来垫付')}</small>
          </div>
          <div class="t2-flow-actions">
            <button type="button" class="t2-flow-pill ${isLent ? 'is-peach' : 'is-sky'}" data-hub-iou-uid="${esc(iou.uid)}">借据 ›</button>
          </div>
        </div>`);
    });

    linked.gifts.forEach(gift => {
      nodes.push(`
        <div class="t2-flow-node">
          <span class="t2-flow-icon is-butter" aria-hidden="true">${hubPillIcon('gift')}</span>
          <div class="t2-flow-body">
            <strong class="t2-flow-title">人情礼簿 · ${esc(gift.contactName)}</strong>
            <small class="t2-flow-sub">${gift.direction === 'RECEIVED' ? '收到' : '随礼'} ${fmtYuan(gift.amountCents)} · ${esc(gift.eventType || '人情往来')}</small>
          </div>
          <div class="t2-flow-actions">
            <button type="button" class="t2-flow-pill is-peach" data-hub-gift-contact="${esc(gift.contactName)}">往来 ›</button>
          </div>
        </div>`);
    });

    if (linked.sharedBook && rec.direction === 'EXPENSE') {
      const sel = Array.isArray(rec.splitMembers) ? rec.splitMembers : [];
      nodes.push(`
        <div class="t2-flow-node">
          <span class="t2-flow-icon is-lavender" aria-hidden="true">${hubPillIcon('aa')}</span>
          <div class="t2-flow-body">
            <strong class="t2-flow-title">多人 AA 分摊 <span class="pf-pill-tag pf-tag-lavender">${sel.length ? `已选 ${sel.length} 人` : '全员均摊'}</span></strong>
            <small class="t2-flow-sub">可直接调整本笔分摊参与成员</small>
          </div>
          <div class="t2-flow-actions">
            <button type="button" class="t2-flow-quiet" id="hub-edit-aa">调成员</button>
            <button type="button" class="t2-flow-pill is-lavender" id="hub-jump-aa">结算 ›</button>
          </div>
        </div>`);
    }

    const totalLinked = nodes.length + (splitBlockHtml ? 1 : 0);
    return { nodes, splitBlockHtml, totalLinked };
  }

  const HUB_PILL_SVG_PATHS = {
    reimburse: '<path d="M6 3h9l4 4v14H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M14 3v4h4M8.5 11.5h7M8.5 15.5h5"/>',
    split: '<path d="M4 7h7l3 5-3 5H4"/><path d="M20 7h-5M20 17h-5M14 12h6"/>',
    iou: '<rect x="3" y="6" width="18" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.2"/><path d="M7 10v4M17 10v4"/>',
    gear: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/>',
    receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z"/><path d="M9 8.5h6M9 12.5h6M9 16.5h3.5"/>',
    installment: '<path d="m12 4 8 4.2-8 4.2-8-4.2L12 4Z"/><path d="m4 12.2 8 4.2 8-4.2M4 16.2l8 4.2 8-4.2"/>',
    gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12h14v8H5zM12 8v12M12 8c-1.5 0-3-1.2-3-2.5S10.2 3.5 11.5 5 12 8 12 8Zm0 0c1.5 0 3-1.2 3-2.5S13.8 3.5 12.5 5 12 8 12 8Z"/>',
    aa: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><circle cx="16.5" cy="9.5" r="2.2"/><path d="M16 14.5a4.2 4.2 0 0 1 4.5 4.5"/>',
  };

  function hubPillIcon(name, size = 16) {
    const body = HUB_PILL_SVG_PATHS[name] || HUB_PILL_SVG_PATHS.installment;
    return `<svg class="hub-pill-icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  }

  function drawBillKeepsakeCanvas(rec, maskAmount) {
    const W = 1080, H = 1280;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const FONT = '"PingFang SC","Microsoft YaHei UI","Microsoft YaHei",system-ui,sans-serif';

    const rRect = (x, y, w, h, r) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    };

    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, '#FFEAE2');
    bgGrad.addColorStop(0.52, '#FFF5EE');
    bgGrad.addColorStop(1, '#FFF1EA');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Paper card with soft shadow
    const px = 88, py = 96, pw = W - 176, ph = 980;
    ctx.save();
    ctx.shadowColor = 'rgba(145, 102, 82, 0.18)';
    ctx.shadowBlur = 44;
    ctx.shadowOffsetY = 18;
    rRect(px, py, pw, ph, 44);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.restore();

    // Top blush header inside ticket
    ctx.save();
    rRect(px, py, pw, 220, 44);
    ctx.clip();
    const topGrad = ctx.createLinearGradient(px, py, px + pw, py + 220);
    topGrad.addColorStop(0, '#FFF5E8');
    topGrad.addColorStop(1, '#FFECE7');
    ctx.fillStyle = topGrad;
    ctx.fillRect(px, py, pw, 220);
    ctx.restore();

    // Kicker pill
    rRect(px + 58, py + 54, 268, 48, 24);
    ctx.fillStyle = '#FFE4DE';
    ctx.fill();
    ctx.fillStyle = '#C84B36';
    ctx.font = `800 22px ${FONT}`;
    ctx.fillText('77 LIFE VOUCHER', px + 88, py + 86);

    const dt = new Date(Number(rec.occurredAt || Date.now()));
    const pad2 = n => String(n).padStart(2, '0');
    const weekNames = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
    const dateStr = `${dt.getFullYear()}.${pad2(dt.getMonth() + 1)}.${pad2(dt.getDate())} · ${weekNames[dt.getDay()]}`;
    ctx.fillStyle = '#8C8079';
    ctx.font = `600 24px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(dateStr, px + pw - 58, py + 86);
    ctx.textAlign = 'left';

    // Category circle + Merchant
    ctx.beginPath();
    ctx.arc(px + 102, py + 178, 44, 0, Math.PI * 2);
    ctx.fillStyle = '#EFE6FF';
    ctx.fill();
    ctx.fillStyle = '#6C48A3';
    ctx.font = `800 34px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(String(rec.category || '账').slice(0, 1), px + 102, py + 190);
    ctx.textAlign = 'left';

    const title = String(rec.merchant || rec.category || '日常记录').slice(0, 18);
    ctx.fillStyle = '#221B18';
    ctx.font = `800 44px ${FONT}`;
    ctx.fillText(title, px + 168, py + 172);

    const sub = `${rec.direction === 'INCOME' ? '收入' : '支出'} · ${rec.subCategory ? `${rec.category} / ${rec.subCategory}` : (rec.category || '其他')}  ｜  ${rec.bookName || '日常账本'}`;
    ctx.fillStyle = '#8C8079';
    ctx.font = `600 26px ${FONT}`;
    ctx.fillText(sub, px + 168, py + 214);

    // Perforation tear line + notches
    const tearY = py + 286;
    ctx.beginPath();
    ctx.arc(px, tearY, 20, -Math.PI / 2, Math.PI / 2);
    ctx.fillStyle = '#FFF0EA';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px + pw, tearY, 20, Math.PI / 2, -Math.PI / 2);
    ctx.fill();

    ctx.save();
    ctx.setLineDash([12, 10]);
    ctx.strokeStyle = 'rgba(50, 35, 28, 0.14)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(px + 42, tearY);
    ctx.lineTo(px + pw - 42, tearY);
    ctx.stroke();
    ctx.restore();

    // Amount Leader Row
    const amtY = py + 416;
    ctx.fillStyle = '#8C8079';
    ctx.font = `700 28px ${FONT}`;
    ctx.fillText(rec.direction === 'INCOME' ? 'AMOUNT · 美好进账' : 'AMOUNT · 心意投入', px + 58, amtY);

    const amtDisplay = maskAmount
      ? '¥ ****.**'
      : `${rec.direction === 'INCOME' ? '+' : ''}¥${(Number(rec.amountCents || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    ctx.fillStyle = rec.direction === 'INCOME' ? '#237855' : '#EA5E44';
    ctx.font = `800 64px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(amtDisplay, px + pw - 58, amtY + 6);
    ctx.textAlign = 'left';

    // Dotted leader between label and amount
    ctx.save();
    ctx.setLineDash([5, 9]);
    ctx.strokeStyle = 'rgba(50, 35, 28, 0.20)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(px + 340, amtY - 8);
    ctx.lineTo(px + pw - 380, amtY - 8);
    ctx.stroke();
    ctx.restore();

    // Note box
    rRect(px + 58, py + 492, pw - 116, 156, 26);
    ctx.fillStyle = '#F9F6F3';
    ctx.fill();
    const noteStr = String(rec.note || '').trim() || '把认真生活的每一笔收支，留作有迹可循的日常印记。';
    ctx.fillStyle = '#5E534D';
    ctx.font = `600 30px ${FONT}`;
    ctx.fillText(`“ ${noteStr.slice(0, 22)}${noteStr.length > 22 ? '…' : ''} ”`, px + 90, py + 580);

    // Metadata strip
    ctx.fillStyle = '#8C8079';
    ctx.font = `600 25px ${FONT}`;
    ctx.fillText(`时间  ${pad2(dt.getMonth() + 1)}月${pad2(dt.getDate())}日 ${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`, px + 58, py + 748);
    ctx.fillText(`账本  ${rec.bookName || '日常账本'}`, px + 58, py + 798);

    // Rotated Coral Seal Stamp
    ctx.save();
    ctx.translate(px + pw - 168, py + 772);
    ctx.rotate(-0.12);
    rRect(-108, -44, 216, 88, 18);
    ctx.strokeStyle = 'rgba(234, 94, 68, 0.62)';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#D94F35';
    ctx.font = `800 28px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(Number(rec.amountCents || 0) >= 50000 ? '值得纪念' : '好日留痕', 0, -2);
    ctx.font = `700 19px ${FONT}`;
    ctx.fillText('77 VOUCHER', 0, 26);
    ctx.restore();

    // Barcode decoration at bottom of ticket
    const barY = py + 876;
    const weights = [4, 2, 6, 3, 2, 5, 2, 4, 6, 2, 3, 5, 2, 4, 3, 6, 2, 3, 5, 2, 4];
    let bx = px + 58;
    ctx.fillStyle = 'rgba(34, 27, 24, 0.72)';
    weights.forEach((w, idx) => {
      if (idx % 2 === 0) ctx.fillRect(bx, barY, w * 3, 46);
      bx += w * 3 + 6;
    });

    // Bottom slogan
    ctx.fillStyle = '#8C8079';
    ctx.font = `600 27px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('77记账 · 把喜欢的日子，一笔一笔攒起来', W / 2, H - 84);
    return canvas;
  }

  function openThemeTwoBillKeepsakeSheet(rec, triggerBtn = null) {
    if (!rec || typeof window.showSheet !== 'function') return;
    const dt = new Date(Number(rec.occurredAt || Date.now()));
    const pad2 = n => String(n).padStart(2, '0');
    const weekNames = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
    const dateBadge = `${dt.getFullYear()}.${pad2(dt.getMonth() + 1)}.${pad2(dt.getDate())} · ${weekNames[dt.getDay()]}`;
    const catLabel = rec.subCategory ? `${rec.category || '其他'} · ${rec.subCategory}` : (rec.category || '其他');
    const iconHtml = typeof window.ThemeTwoCategoryIcons !== 'undefined' && typeof window.ThemeTwoCategoryIcons.billArt === 'function'
      ? `<span class="category-icon category-art t2-ks-sticker" aria-hidden="true">${window.ThemeTwoCategoryIcons.billArt(rec)}</span>`
      : (typeof window.ledgerIcon === 'function' ? window.ledgerIcon(rec) : '');
    const realAmt = `${rec.direction === 'INCOME' ? '+' : ''}¥${(Number(rec.amountCents || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const noteText = String(rec.note || '').trim() || '把认真生活的每一笔收支，留作日常印记';
    const sealText = Number(rec.amountCents || 0) >= 50000 ? '值得纪念' : '好日留痕';

    const html = `<div class="t2-keepsake-sheet">
      <div class="t2-keepsake-stage">
        <article class="t2-keepsake-paper">
          <div class="t2-ks-top">
            <span class="pf-pill-tag pf-tag-peach">77 LIFE VOUCHER</span>
            <time class="t2-ks-date">${esc(dateBadge)}</time>
          </div>
          <div class="t2-ks-id">
            ${iconHtml}
            <div class="t2-ks-id-copy">
              <strong>${esc(rec.merchant || rec.category || '日常账单')}</strong>
              <small>${esc(catLabel)} ｜ ${esc(rec.bookName || '日常账本')}</small>
            </div>
          </div>
          <div class="t2-ks-leader">
            <span>${rec.direction === 'INCOME' ? 'AMOUNT · 美好进账' : 'AMOUNT · 心意投入'}</span>
            <i class="t2-ks-dots" aria-hidden="true"></i>
            <strong id="t2-ks-amt" class="${rec.direction === 'INCOME' ? 'is-income' : ''}">${esc(realAmt)}</strong>
          </div>
          <div class="t2-ks-note">
            <span>“ ${esc(noteText)} ”</span>
            <em class="t2-ks-seal">${sealText}</em>
          </div>
        </article>
      </div>
      <div class="t2-keepsake-controls">
        <div class="t2-ks-privacy-seg" role="group" aria-label="金额展示方式">
          <button type="button" id="t2-ks-show-amt" aria-pressed="true">展示金额</button>
          <button type="button" id="t2-ks-hide-amt" aria-pressed="false">隐去 ¥****</button>
        </div>
        <div class="t2-ks-export-btns">
          <button type="button" class="t2-ks-sec-btn" id="t2-ks-save">存相册</button>
          <button type="button" class="t2-ks-pri-btn" id="t2-ks-share">分享小票</button>
        </div>
      </div>
    </div>`;

    window.showSheet('77 生活小票纪念卡', html, 't2-bill-keepsake');
    const sheet = el('sheet');
    if (sheet && triggerBtn) sheet._returnControl = triggerBtn;

    let masked = false;
    const syncMask = next => {
      masked = next;
      el('t2-ks-show-amt')?.setAttribute('aria-pressed', String(!masked));
      el('t2-ks-hide-amt')?.setAttribute('aria-pressed', String(masked));
      const amtEl = el('t2-ks-amt');
      if (amtEl) amtEl.textContent = masked ? '¥ ****.**' : realAmt;
    };
    el('t2-ks-show-amt')?.addEventListener('click', () => syncMask(false));
    el('t2-ks-hide-amt')?.addEventListener('click', () => syncMask(true));

    const runExport = action => {
      const canvas = drawBillKeepsakeCanvas(rec, masked);
      const dataUrl = canvas.toDataURL('image/png');
      const b = bridge();
      if (b && typeof b.exportPosterCard === 'function') {
        try {
          const res = JSON.parse(b.exportPosterCard(JSON.stringify({
            action,
            tag: 'bill-voucher',
            base64Png: dataUrl,
          })));
          if (!res?.ok) toast(res?.error || '导出失败');
          else if (action === 'save') toast('生活小票已保存到系统相册');
        } catch (_) {
          toast('小票导出失败，请重试');
        }
        return;
      }
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `77-voucher-${rec.id || Date.now()}.png`;
      link.click();
      toast(action === 'save' ? '已生成高清生活小票图' : '已生成可分享生活小票图');
    };
    el('t2-ks-save')?.addEventListener('click', () => runExport('save'));
    el('t2-ks-share')?.addEventListener('click', () => runExport('share'));
  }

  function bindVoucherSummaryDelegation() {
    const summaryEl = el('record-page-summary');
    if (!summaryEl || summaryEl._t2VoucherBound) return;
    summaryEl._t2VoucherBound = true;
    summaryEl.addEventListener('click', event => {
      const editNoteBtn = event.target.closest('[data-quick-edit-note]');
      if (editNoteBtn) {
        window.editRecordPage?.();
        setTimeout(() => el('note')?.focus(), 40);
        return;
      }
      const previewShotBtn = event.target.closest('[data-voucher-preview-shot]');
      if (previewShotBtn) {
        window.viewOrPickImage?.();
        return;
      }
      const rawBtn = event.target.closest('[data-voucher-raw-text]');
      if (rawBtn) {
        el('raw-text-button')?.click();
      }
    });
  }

  let _t2AmtMeasureCtx = null;
  function syncThemeTwoAmountWidth() {
    const amt = el('amount');
    if (!amt) return;
    const raw = String(amt.value || amt.placeholder || '0.00');
    try {
      if (!_t2AmtMeasureCtx) {
        _t2AmtMeasureCtx = document.createElement('canvas').getContext('2d');
      }
      const cs = getComputedStyle(amt);
      const parsedPx = parseFloat(cs.fontSize) || 0;
      const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const effectivePx = Math.max(parsedPx, rootPx * 1.58);
      _t2AmtMeasureCtx.font = `800 ${effectivePx}px ${cs.fontFamily || 'sans-serif'}`;
      const px = Math.ceil(_t2AmtMeasureCtx.measureText(raw).width) + 10;
      amt.style.width = `${Math.max(40, px)}px`;
    } catch (_) {
      amt.style.width = `${Math.max(3, raw.length) * 0.64 + 0.35}em`;
    }
    if (!amt._t2WidthBound) {
      amt._t2WidthBound = true;
      amt.addEventListener('input', syncThemeTwoAmountWidth);
    }
    const editBtn = el('record-page-edit');
    if (editBtn && !editBtn._t2WidthBound) {
      editBtn._t2WidthBound = true;
      editBtn.addEventListener('click', () => {
        requestAnimationFrame(syncThemeTwoAmountWidth);
      });
    }
  }

  function syncThemeTwoRecordEditDock(rec) {
    const actionsEl = document.querySelector('#record-panel.record-page #import-form .actions');
    const saveTopBtn = el('record-page-save');
    const topActionsHost = document.querySelector('.record-page-actions');
    if (!actionsEl) return;
    let metaEl = el('t2-edit-dock-meta');
    const panel = el('record-panel');
    const isTheme2 = Boolean(window.LedgerThemes?.isExtended?.());
    const isEditingPosted = isTheme2 && panel && panel.classList.contains('record-page') && !panel.classList.contains('record-viewing') && !panel.classList.contains('record-awaiting') && rec && rec.state === 'POSTED';

    if (isTheme2 && panel && panel.classList.contains('record-page') && !panel.classList.contains('record-viewing')) {
      syncThemeTwoAmountWidth();
    }

    if (!isEditingPosted) {
      if (metaEl) metaEl.hidden = true;
      if (saveTopBtn && topActionsHost && saveTopBtn.parentElement !== topActionsHost) {
        saveTopBtn.textContent = '保存';
        topActionsHost.appendChild(saveTopBtn);
      }
      return;
    }
    if (!metaEl) {
      metaEl = document.createElement('div');
      metaEl.id = 't2-edit-dock-meta';
      metaEl.className = 't2-edit-dock-meta';
      const delBtn = el('delete-record');
      if (delBtn) delBtn.after(metaEl);
      else actionsEl.prepend(metaEl);
    }
    metaEl.hidden = false;
    if (saveTopBtn && saveTopBtn.parentElement !== actionsEl) {
      saveTopBtn.textContent = '保存修改 ✓';
      actionsEl.appendChild(saveTopBtn);
    }
    const dir = el('direction')?.dataset.value || rec.direction || 'EXPENSE';
    const bookName = el('record-book-value')?.textContent || rec.bookName || '日常账本';
    const reimbStatus = dir === 'EXPENSE' ? (el('record-reimburse-box')?.dataset.status || rec.reimburseStatus || 'NONE') : 'NONE';
    const excl = dir === 'EXPENSE' && Boolean(el('record-exclude-budget')?.checked ?? rec.excludeFromBudget);
    const statusLine = reimbStatus === 'PENDING'
      ? `待报销${excl ? ' · 免计月预算' : ''}`
      : reimbStatus === 'REIMBURSED'
        ? '已报销归档'
        : (excl ? '免计本月预算' : (dir === 'INCOME' ? '计入本月收入' : '计入本月常规支出'));
    metaEl.innerHTML = `<small>入账口径 · ${esc(bookName)}</small><strong>${esc(statusLine)}</strong>`;
  }

  function syncThemeTwoQuietChrome(rec, splitInfo, isViewing) {
    const keepsakeTop = el('record-page-keepsake');
    const quietFooter = el('record-quiet-footer');
    const activeViewing = Boolean(isViewing && rec && rec.state === 'POSTED' && Boolean(window.LedgerThemes?.isExtended?.()));

    if (keepsakeTop) {
      keepsakeTop.hidden = !activeViewing;
      if (activeViewing) {
        keepsakeTop.onclick = () => openThemeTwoBillKeepsakeSheet(rec, keepsakeTop);
      }
    }

    if (quietFooter) {
      quietFooter.hidden = !activeViewing;
      if (activeViewing) {
        quietFooter.innerHTML = `
          <button type="button" class="record-quiet-link" id="record-footer-repeat">再记同款</button>
          <span class="record-quiet-dot" aria-hidden="true">·</span>
          <button type="button" class="record-quiet-link" id="record-footer-keepsake">晒生活小票</button>
          <span class="record-quiet-dot" aria-hidden="true">·</span>
          <button type="button" class="record-quiet-link is-danger" id="record-footer-delete">${splitInfo?.isSplit ? '删除子单' : '删除账单'}</button>
        `;
        el('record-footer-repeat')?.addEventListener('click', () => {
          const snapshotRec = { ...rec };
          window.leaveRecordPage?.();
          window.repeatFromSwipeRecord?.(snapshotRec);
        });
        el('record-footer-keepsake')?.addEventListener('click', e => {
          openThemeTwoBillKeepsakeSheet(rec, e.currentTarget);
        });
        el('record-footer-delete')?.addEventListener('click', () => {
          el('delete-record')?.click();
        });
      }
    }
  }

  function renderThemeTwoRecordExtensionsHub(rec, splitInfo) {
    const hub = el('record-extensions-hub');
    if (!hub) return;
    bindVoucherSummaryDelegation();

    const rr = captureRecordReturnContext(rec);
    const linked = findLinkedEntities(rec);
    const { nodes: linkedNodes, splitBlockHtml, totalLinked } = buildHubLinkedHtml(rec, splitInfo, linked);
    const isExpense = rec.direction === 'EXPENSE';
    const hasAmount = Number(rec.amountCents || 0) > 0;
    const isPendingReimb = rec.reimburseStatus === 'PENDING';
    const isDoneReimb = rec.reimburseStatus && rec.reimburseStatus !== 'NONE' && !isPendingReimb;

    const extItems = [];
    if (splitInfo.canSplit) {
      extItems.push({ id: 'pf-open-split-btn', icon: 'split', tone: 'sky', label: '拆分子单' });
    }
    if (isExpense && !isPendingReimb && !isDoneReimb) {
      extItems.push({ id: 'hub-mark-reimburse', icon: 'reimburse', tone: 'peach', label: '设为待报' });
    }
    if (isExpense && hasAmount && !linked.sharedBook) {
      extItems.push({ id: 'hub-to-aa-btn', icon: 'aa', tone: 'lavender', label: '多人 AA' });
    }
    if (isExpense && hasAmount && !linked.ious.length) {
      extItems.push({ id: 'pf-to-iou-btn', icon: 'iou', tone: 'peach', label: '记笔垫付' });
    }
    if (isExpense && hasAmount && !linked.gears.length) {
      extItems.push({ id: 'pf-to-gear-btn', icon: 'gear', tone: 'mint', label: '转入装备' });
    }
    if (isExpense && !rec.refund && hasAmount && !rec.installment) {
      extItems.push({ id: 'hub-to-installment-btn', icon: 'installment', tone: 'lavender', label: '分期摊销' });
    }
    if (splitInfo.canSplit) {
      extItems.push({ id: 'pf-open-ocr-split-btn', icon: 'receipt', tone: 'butter', label: '识图拆单' });
    }
    if (hasAmount && !linked.gifts.length) {
      extItems.push({ id: 'pf-to-gift-btn', icon: 'gift', tone: 'butter', label: '归人情簿' });
    }

    if (!totalLinked && !extItems.length) {
      hub.hidden = true;
      return;
    }
    hub.hidden = false;

    const primaryExt = extItems.slice(0, 4);
    const moreExt = extItems.slice(4);
    const moreExpanded = pfState.hubMoreOpenRecordId === Number(rec.id);
    const renderExtItem = item => `
      <button type="button" class="t2-ext-item" id="${item.id}">
        <span class="t2-ext-squircle is-${item.tone}" aria-hidden="true">${hubPillIcon(item.icon, 17)}</span>
        <span class="t2-ext-label">${item.label}</span>
      </button>`;

    const budgetHint = rec.excludeFromBudget ? '预算已自动隔离' : (rec.installment?.budgetAmortized ? '按期摊入月预算' : '');

    hub.innerHTML = `
      ${totalLinked
        ? `<div class="hub-section-head">
             <h3>在途财务动线 <span class="t2-hub-count">${totalLinked} 项联动中</span></h3>
             ${budgetHint ? `<small>${budgetHint}</small>` : ''}
           </div>
           ${splitBlockHtml}
           ${linkedNodes.length ? `<div class="t2-flow-rail${linkedNodes.length > 1 ? ' has-spine' : ''}">${linkedNodes.join('')}</div>` : ''}`
        : ''}
      ${(totalLinked && primaryExt.length) ? '<div class="t2-hub-divider" aria-hidden="true"></div>' : ''}
      ${primaryExt.length
        ? `<div class="hub-section-head is-sub">
             <h3>延伸账务流转</h3>
             ${moreExt.length ? `<button type="button" class="t2-hub-more-btn" id="hub-more-toggle" aria-expanded="${String(moreExpanded)}">${moreExpanded ? '收起流转 ▴' : `更多流转 (${moreExt.length}) ›`}</button>` : ''}
           </div>
           <div class="t2-ext-grid${primaryExt.length <= 2 ? ' is-compact' : ''}">${primaryExt.map(renderExtItem).join('')}</div>
           ${moreExt.length ? `<div class="t2-ext-grid is-more" id="hub-more-panel"${moreExpanded ? '' : ' hidden'}>${moreExt.map(renderExtItem).join('')}</div>` : ''}`
        : ''}
    `;

    el('hub-clear-reimburse')?.addEventListener('click', () => {
      const res = callNative('batchUpdateRecords', JSON.stringify({ ids: [rec.id], reimburseAction: 'CLEAR' }));
      if (!res?.ok) { toast(res?.error || '取消待报销失败'); return; }
      rec.reimburseStatus = 'NONE';
      window.refresh?.(true);
      window.renderRecordPage?.();
      syncRecordToolkit();
      toast('已取消待报销标记');
    });

    const jumpReimburse = () => window.ThemeTwoReimbursements?.open?.((isDoneReimb || rec.direction === 'INCOME') ? 'settled' : 'pending', null, { returnRecord: rr });
    el('hub-jump-reimburse')?.addEventListener('click', jumpReimburse);
    el('hub-open-reimburse-pack')?.addEventListener('click', jumpReimburse);

    el('hub-mark-reimburse')?.addEventListener('click', () => {
      const res = callNative('batchUpdateRecords', JSON.stringify({ ids: [rec.id], reimburseAction: 'MARK_PENDING' }));
      if (!res?.ok) { toast(res?.error || '设置待报销失败'); return; }
      rec.reimburseStatus = 'PENDING';
      window.refresh?.(true);
      window.renderRecordPage?.();
      syncRecordToolkit();
      toast('已设为待报销');
    });

    el('pf-unsplit-btn')?.addEventListener('click', () => confirmUnsplitRecord(rec.id, splitInfo.group.originalAmountCents));
    hub.querySelectorAll('[data-pf-jump-rec]').forEach(btn => {
      btn.onclick = () => {
        const targetId = Number(btn.dataset.pfJumpRec);
        if (targetId > 0 && targetId !== rec.id && typeof window.openRecord === 'function') {
          pfState.activeRecordId = targetId;
          window.openRecord(targetId, { returnList: rr.returnList });
        }
      };
    });

    el('hub-view-installment')?.addEventListener('click', () => window.ThemeTwoInstallments?.fromRecord?.(rec));
    el('hub-to-installment-btn')?.addEventListener('click', () => {
      if (window.ThemeTwoInstallments?.fromRecord) {
        window.ThemeTwoInstallments.fromRecord(rec);
      } else {
        window.LedgerEnhancements?.openInstallmentSheet?.(rec);
      }
    });

    hub.querySelectorAll('[data-hub-gear-uid]').forEach(btn => {
      btn.onclick = () => window.ThemeTwoGearStudio?.focusGear?.(btn.dataset.hubGearUid, { returnRecord: rr });
    });
    hub.querySelectorAll('[data-hub-iou-uid]').forEach(btn => {
      btn.onclick = () => window.ThemeTwoSocialLedger?.focusIou?.(btn.dataset.hubIouUid, { returnRecord: rr });
    });
    hub.querySelectorAll('[data-hub-gift-contact]').forEach(btn => {
      btn.onclick = () => window.ThemeTwoSocialLedger?.openGiftDetail?.(btn.dataset.hubGiftContact, { returnRecord: rr });
    });

    el('hub-edit-aa')?.addEventListener('click', () => openRecordAaSheet(rec, linked.sharedBook));
    el('hub-jump-aa')?.addEventListener('click', () => window.ThemeTwoSharedAA?.open?.({ bookUid: rec.bookUid, returnRecord: rr }));
    el('hub-to-aa-btn')?.addEventListener('click', () => openRecordAaSheet(rec, linked.sharedBook));

    el('pf-open-split-btn')?.addEventListener('click', () => openSplitBillSheet(rec, 'manual'));
    el('pf-open-ocr-split-btn')?.addEventListener('click', () => openSplitBillSheet(rec, 'ocr'));
    el('pf-to-gear-btn')?.addEventListener('click', () => {
      if (window.ThemeTwoGearStudio && el('gear-studio')) window.ThemeTwoGearStudio.open('create', rec, { returnRecord: rr });
      else openRecordGearSheet(rec);
    });
    el('pf-to-iou-btn')?.addEventListener('click', () => {
      if (window.ThemeTwoSocialLedger && el('social-ledger')) window.ThemeTwoSocialLedger.open('iou', rec, true, { returnRecord: rr });
      else openRecordIouSheet(rec);
    });
    el('pf-to-gift-btn')?.addEventListener('click', () => {
      if (window.ThemeTwoSocialLedger && el('social-ledger')) window.ThemeTwoSocialLedger.open('gift', rec, true, { returnRecord: rr });
      else openRecordGiftSheet(rec);
    });

    el('hub-more-toggle')?.addEventListener('click', () => {
      const next = pfState.hubMoreOpenRecordId !== Number(rec.id);
      pfState.hubMoreOpenRecordId = next ? Number(rec.id) : 0;
      const panelEl = el('hub-more-panel');
      if (panelEl) panelEl.hidden = !next;
      const btn = el('hub-more-toggle');
      if (btn) {
        btn.setAttribute('aria-expanded', String(next));
        btn.textContent = next ? '收起流转 ▴' : `更多流转 (${moreExt.length}) ›`;
      }
    });
  }

  function syncRecordToolkit() {
    const panel = el('record-panel');
    const summaryHost = el('record-page-summary');
    const formHost = el('import-form');
    const hub = el('record-extensions-hub');
    const oldA = el('pf-record-split-box');
    const oldB = el('pf-record-actions-box');

    if (!panel || panel.hidden || !panel.classList.contains('record-page')) {
      if (oldA) oldA.hidden = true;
      if (oldB) oldB.hidden = true;
      if (hub) hub.hidden = true;
      syncThemeTwoQuietChrome(null, null, false);
      syncThemeTwoRecordEditDock(null);
      return;
    }

    const rec = readActiveRecordModel();
    if (!rec || rec.state !== 'POSTED') {
      if (oldA) oldA.hidden = true;
      if (oldB) oldB.hidden = true;
      if (hub) hub.hidden = true;
      if (Boolean(window.LedgerThemes?.isExtended?.())) syncThemeTwoAmountWidth();
      syncThemeTwoQuietChrome(null, null, false);
      syncThemeTwoRecordEditDock(null);
      return;
    }

    const b = bridge();
    const splitInfo = (b && typeof b.billSplitInfo === 'function')
      ? (callNative('billSplitInfo', rec.id) || { ok: true, isSplit: false, canSplit: false })
      : { ok: true, isSplit: false, canSplit: Number(rec.amountCents || 0) >= 2 && !rec.refund };
    const isViewing = panel.classList.contains('record-viewing');

    if (Boolean(window.LedgerThemes?.isExtended?.())) {
      if (oldA) oldA.hidden = true;
      if (oldB) oldB.hidden = true;
      syncThemeTwoQuietChrome(rec, splitInfo, isViewing);
      syncThemeTwoRecordEditDock(rec);
      if (formHost && !formHost._t2EditDockBound) {
        formHost._t2EditDockBound = true;
        formHost.addEventListener('click', () => setTimeout(() => syncThemeTwoRecordEditDock(readActiveRecordModel()), 20));
        formHost.addEventListener('change', () => setTimeout(() => syncThemeTwoRecordEditDock(readActiveRecordModel()), 20));
      }
      if (isViewing && hub) {
        renderThemeTwoRecordExtensionsHub(rec, splitInfo);
      } else if (hub) {
        hub.hidden = true;
      }
      return;
    }

    syncThemeTwoQuietChrome(null, null, false);
    syncThemeTwoRecordEditDock(null);
    if (hub) hub.hidden = true;
    const mountParent = isViewing && summaryHost ? summaryHost : formHost;
    if (!mountParent) return;

    let splitBox = el('pf-record-split-box');
    if (!splitBox) {
      splitBox = document.createElement('section');
      splitBox.id = 'pf-record-split-box';
      splitBox.className = 'pf-split-group-card';
    }
    if (splitBox.parentElement !== mountParent) {
      mountParent.appendChild(splitBox);
    }

    if (splitInfo.isSplit && splitInfo.group) {
      splitBox.hidden = false;
      const sibs = Array.isArray(splitInfo.siblings) ? splitInfo.siblings : [];
      const splitHtml = `
        <div class="pf-split-head">
          <strong>拆单组合（原实付 ${fmtYuan(splitInfo.group.originalAmountCents)} · 共 ${sibs.length} 笔）</strong>
          <button type="button" class="pf-chip-btn" id="pf-unsplit-btn">合并还原</button>
        </div>
        <div class="pf-split-siblings">
          ${sibs.map(s => `
            <button type="button" class="pf-split-sib-btn${s.isCurrent ? ' is-current' : ''}" data-pf-jump-rec="${Number(s.recordId || 0)}">
              <span>#${Number(s.lineIndex)} ${esc(s.category)} · ${esc(s.merchant || '')}${s.note ? ` (${esc(s.note)})` : ''}</span>
              <b>${fmtYuan(s.amountCents)}</b>
            </button>`).join('')}
        </div>`;
      if (splitBox._lastHtml !== splitHtml) {
        splitBox.innerHTML = splitHtml;
        splitBox._lastHtml = splitHtml;
        el('pf-unsplit-btn').onclick = () => confirmUnsplitRecord(rec.id, splitInfo.group.originalAmountCents);
        splitBox.querySelectorAll('[data-pf-jump-rec]').forEach(btn => {
          btn.onclick = () => {
            const targetId = Number(btn.dataset.pfJumpRec);
            if (targetId > 0 && targetId !== rec.id && typeof window.openRecord === 'function') {
              pfState.activeRecordId = targetId;
              window.openRecord(targetId);
            }
          };
        });
      }
    } else {
      splitBox.hidden = true;
    }

    let actionBox = el('pf-record-actions-box');
    if (!actionBox) {
      actionBox = document.createElement('section');
      actionBox.id = 'pf-record-actions-box';
      actionBox.className = 'pf-record-toolkit';
    }
    if (actionBox.parentElement !== mountParent) {
      mountParent.appendChild(actionBox);
    }

    const isExpense = rec.direction === 'EXPENSE';
    const buttons = [];
    if (splitInfo.canSplit) {
      buttons.push(`<button type="button" class="pf-chip-btn" id="pf-open-ocr-split-btn"><i class="fa-solid fa-receipt" aria-hidden="true"></i> 小票识图拆单</button>`);
      buttons.push(`<button type="button" class="pf-chip-btn" id="pf-open-split-btn"><i class="fa-solid fa-scissors" aria-hidden="true"></i> 拆分账单</button>`);
    }
    if (isExpense && Number(rec.amountCents || 0) > 0) {
      buttons.push(`<button type="button" class="pf-chip-btn" id="pf-to-gear-btn"><i class="fa-solid fa-box-open" aria-hidden="true"></i> 转入装备回本</button>`);
      buttons.push(`<button type="button" class="pf-chip-btn" id="pf-to-iou-btn"><i class="fa-solid fa-hand-holding-dollar" aria-hidden="true"></i> 记为帮人垫付</button>`);
    }
    if (Number(rec.amountCents || 0) > 0) {
      buttons.push(`<button type="button" class="pf-chip-btn" id="pf-to-gift-btn"><i class="fa-solid fa-gift" aria-hidden="true"></i> 归入人情簿</button>`);
    }

    if (!buttons.length) {
      actionBox.hidden = true;
      return;
    }
    actionBox.hidden = false;
    const actionKey = `${rec.id}:${rec.amountCents}:${rec.merchant}:${buttons.join('|')}`;
    if (actionBox._lastKey !== actionKey) {
      actionBox._lastKey = actionKey;
      actionBox.innerHTML = `<div class="pf-record-actions-row">${buttons.join('')}</div>`;
      el('pf-open-ocr-split-btn')?.addEventListener('click', () => openSplitBillSheet(rec, 'ocr'));
      el('pf-open-split-btn')?.addEventListener('click', () => openSplitBillSheet(rec, 'manual'));
      el('pf-to-gear-btn')?.addEventListener('click', () => openGearDialog('create', rec));
      el('pf-to-iou-btn')?.addEventListener('click', () => openSocialDialog('iou', rec));
      el('pf-to-gift-btn')?.addEventListener('click', () => openSocialDialog('gift', rec));
    }
  }

  function confirmUnsplitRecord(recordId, origCents) {
    if (typeof window.showSheet !== 'function') return;
    window.showSheet(
      '合并还原原账单？',
      `<div class="pf-split-sheet">
        <p class="sheet-copy">将该组拆单子账单无损合并回原始单笔账单（实付 ${fmtYuan(origCents)}），原交易单号与付款截图完整保留。</p>
        <div class="sheet-actions">
          <button type="button" onclick="closeSheet()">取消</button>
          <button type="button" class="primary" id="pf-confirm-unsplit">确认合并还原</button>
        </div>
      </div>`,
      'pf-unsplit-confirm',
    );
    el('pf-confirm-unsplit').onclick = () => {
      const res = callNative('unsplitBillRecord', recordId);
      if (!res?.ok) {
        toast(res?.error || '合并还原失败');
        return;
      }
      window.closeSheet?.(false);
      window.refresh?.(true);
      if (res.restoredRecordId && typeof window.reviewRecordPage === 'function') {
        pfState.activeRecordId = Number(res.restoredRecordId);
        try { window.reviewRecordPage(Number(res.restoredRecordId)); } catch (_) {}
      }
      scheduleSync('all');
      toast('已合并还原为单笔账单');
    };
  }

  function composeOcrBucketNote(items) {
    const names = [];
    for (const item of items) {
      const clean = String(item.name || '').trim().slice(0, 20);
      if (!clean) continue;
      const qty = Number(item.quantity || 1);
      if (qty > 1 && !clean.includes('×') && !clean.toLowerCase().includes('x')) {
        names.push(`${clean}×${qty}`);
      } else {
        names.push(clean);
      }
    }
    if (!names.length) return '';
    if (names.length === 1) return names[0].slice(0, 160);
    if (names.length <= 3) return names.join('、').slice(0, 160);
    return `${names.slice(0, 3).join('、')}等${names.length}件`.slice(0, 160);
  }

  function distributeProportionallyClient(targetTotalCents, weights) {
    const n = weights.length;
    const targetBig = BigInt(targetTotalCents);
    const weightBigs = weights.map(w => BigInt(w));
    const totalWeight = weightBigs.reduce((a, b) => a + b, 0n);

    let out = new Array(n).fill(0);
    let remainders = [];
    let sum = 0;
    let anyZero = false;

    for (let i = 0; i < n; i++) {
      const numer = targetBig * weightBigs[i];
      const q = Number(numer / totalWeight);
      const r = numer % totalWeight;
      out[i] = q;
      sum += q;
      if (q <= 0) anyZero = true;
      remainders.push({ idx: i, rem: r });
    }

    if (anyZero) {
      const distributable = BigInt(targetTotalCents - n);
      remainders = [];
      sum = 0;
      for (let i = 0; i < n; i++) {
        const numer = distributable * weightBigs[i];
        const q = 1 + Number(numer / totalWeight);
        const r = numer % totalWeight;
        out[i] = q;
        sum += q;
        remainders.push({ idx: i, rem: r });
      }
    }

    let shortfall = targetTotalCents - sum;
    if (shortfall > 0) {
      remainders.sort((a, b) => {
        if (b.rem !== a.rem) return b.rem > a.rem ? 1 : -1;
        if (weights[b.idx] !== weights[a.idx]) return weights[b.idx] - weights[a.idx];
        return a.idx - b.idx;
      });
      let p = 0;
      while (shortfall > 0) {
        out[remainders[p % n].idx] += 1;
        shortfall--;
        p++;
      }
    }
    return out;
  }

  function apportionItemsClient(parentAmountCents, primaryCategory, items, mode) {
    if (!Number.isSafeInteger(parentAmountCents) || parentAmountCents < 2) {
      return { ok: false, mode, lines: [], rawSelectedTotalCents: 0, error: '原账单金额不支持拆分' };
    }
    const valid = [];
    for (const raw of items) {
      const cents = parseYuanToCents(raw.amountText);
      if (cents == null) {
        return { ok: false, mode, lines: [], rawSelectedTotalCents: 0, error: `「${raw.name || '未命名商品'}」请填写有效的正数金额` };
      }
      valid.push({
        name: String(raw.name || '').trim(),
        amountCents: cents,
        quantity: Number(raw.quantity || 1),
        category: String(raw.category || primaryCategory || '').trim().slice(0, 24),
        standalone: Boolean(raw.standalone),
        reimbursePending: Boolean(raw.reimbursePending),
      });
    }
    if (!valid.length) {
      return { ok: false, mode, lines: [], rawSelectedTotalCents: 0, error: '请先导入小票或补录至少 2 个分类的商品明细' };
    }

    const cleanPrimary = String(primaryCategory || valid[0].category || '其他').trim().slice(0, 24);
    const rawSelectedTotal = valid.reduce((s, it) => s + it.amountCents, 0);

    const buckets = [];
    const grouped = new Map();
    for (const it of valid) {
      const cat = it.category || cleanPrimary;
      if (it.standalone) {
        buckets.push({ category: cat, items: [it], rawCents: it.amountCents, standalone: true });
      } else {
        let b = grouped.get(cat);
        if (!b) {
          b = { category: cat, items: [], rawCents: 0, standalone: false };
          grouped.set(cat, b);
          buckets.push(b);
        }
        b.items.push(it);
        b.rawCents += it.amountCents;
      }
    }

    const primaryIdx = buckets.findIndex(b => !b.standalone && b.category === cleanPrimary);
    if (primaryIdx > 0) {
      const [moved] = buckets.splice(primaryIdx, 1);
      buckets.unshift(moved);
    }

    if (mode === 'RESIDUAL_TO_PRIMARY') {
      const pIdx = buckets.findIndex(b => !b.standalone && b.category === cleanPrimary);
      if (pIdx >= 0) {
        if (buckets.length < 2) {
          return { ok: false, mode, lines: [], rawSelectedTotalCents: rawSelectedTotal, error: '请至少分配到 2 个不同分类（或将某件商品设为「单列」）' };
        }
        if (buckets.length > 12) {
          return { ok: false, mode, lines: [], rawSelectedTotalCents: rawSelectedTotal, error: `汇总后共 ${buckets.length} 笔拆单（上限 12 笔），请合并分类或取消部分「单列」` };
        }
        const othersRaw = buckets.reduce((s, b, idx) => (idx === pIdx ? s : s + b.rawCents), 0);
        const primaryFinal = parentAmountCents - othersRaw;
        if (primaryFinal < 1) {
          return {
            ok: false,
            mode,
            lines: [],
            rawSelectedTotalCents: rawSelectedTotal,
            error: `其他分类商品原价合计 ${fmtYuan(othersRaw)} 已达或超出原单实付 ${fmtYuan(parentAmountCents)}，请切回「按比例分摊配平」`,
          };
        }
        return {
          ok: true,
          mode,
          rawSelectedTotalCents: rawSelectedTotal,
          lines: buckets.map((b, idx) => ({
            category: b.category,
            rawCents: b.rawCents,
            amountCents: idx === pIdx ? primaryFinal : b.rawCents,
            note: composeOcrBucketNote(b.items),
            itemCount: b.items.length,
            standalone: b.standalone,
            reimbursePending: b.items.every(x => x.reimbursePending),
          })),
        };
      }

      const othersRaw = buckets.reduce((s, b) => s + b.rawCents, 0);
      if (othersRaw === parentAmountCents) {
        if (buckets.length < 2 || buckets.length > 12) {
          return {
            ok: false,
            mode,
            lines: [],
            rawSelectedTotalCents: rawSelectedTotal,
            error: buckets.length < 2 ? '请至少分配到 2 个不同分类（或将某件商品设为「单列」）' : `汇总后共 ${buckets.length} 笔拆单（上限 12 笔）`,
          };
        }
        return {
          ok: true,
          mode,
          rawSelectedTotalCents: rawSelectedTotal,
          lines: buckets.map(b => ({
            category: b.category,
            rawCents: b.rawCents,
            amountCents: b.rawCents,
            note: composeOcrBucketNote(b.items),
            itemCount: b.items.length,
            standalone: b.standalone,
            reimbursePending: b.items.every(x => x.reimbursePending),
          })),
        };
      }
      if (othersRaw < parentAmountCents) {
        if (buckets.length + 1 > 12) {
          return { ok: false, mode, lines: [], rawSelectedTotalCents: rawSelectedTotal, error: `加上主分类差额共 ${buckets.length + 1} 笔（上限 12 笔），请合并分类` };
        }
        const rem = parentAmountCents - othersRaw;
        return {
          ok: true,
          mode,
          rawSelectedTotalCents: rawSelectedTotal,
          lines: [
            {
              category: cleanPrimary,
              rawCents: 0,
              amountCents: rem,
              note: '其余商品及整单差额',
              itemCount: 0,
              standalone: false,
              reimbursePending: false,
            },
            ...buckets.map(b => ({
              category: b.category,
              rawCents: b.rawCents,
              amountCents: b.rawCents,
              note: composeOcrBucketNote(b.items),
              itemCount: b.items.length,
              standalone: b.standalone,
              reimbursePending: b.items.every(x => x.reimbursePending),
            })),
          ],
        };
      }
      return {
        ok: false,
        mode,
        lines: [],
        rawSelectedTotalCents: rawSelectedTotal,
        error: `已选商品原价合计 ${fmtYuan(othersRaw)} 超出原单实付 ${fmtYuan(parentAmountCents)}，请切回「按比例分摊配平」或调整金额`,
      };
    }

    if (buckets.length < 2) {
      return { ok: false, mode, lines: [], rawSelectedTotalCents: rawSelectedTotal, error: '请至少分配到 2 个不同分类（或将某件商品设为「单列」）' };
    }
    if (buckets.length > 12) {
      return { ok: false, mode, lines: [], rawSelectedTotalCents: rawSelectedTotal, error: `汇总后共 ${buckets.length} 笔拆单（上限 12 笔），请合并分类或取消部分「单列」` };
    }
    if (parentAmountCents < buckets.length) {
      return { ok: false, mode, lines: [], rawSelectedTotalCents: rawSelectedTotal, error: `原单实付过小，无法拆分为 ${buckets.length} 笔` };
    }

    const allocated = distributeProportionallyClient(parentAmountCents, buckets.map(b => b.rawCents));
    return {
      ok: true,
      mode,
      rawSelectedTotalCents: rawSelectedTotal,
      lines: buckets.map((b, idx) => ({
        category: b.category,
        rawCents: b.rawCents,
        amountCents: allocated[idx],
        note: composeOcrBucketNote(b.items),
        itemCount: b.items.length,
        standalone: b.standalone,
        reimbursePending: b.items.every(x => x.reimbursePending),
      })),
    };
  }

  function onSplitOcrResult(payload) {
    const sess = pfState.splitSession;
    const sheetEl = el('sheet');
    if (!sess || !payload || !sheetEl?.open || sheetEl.dataset.sheetVariant !== 'pf-split-bill') return;
    if (Number(payload.recordId) !== Number(sess.recordId)) return;
    if (sess.pendingRequestId && payload.requestId && payload.requestId !== sess.pendingRequestId) return;

    if (payload.recognizing) {
      sess.ocr.recognizing = true;
      sess.ocr.error = '';
      sess.ocr.notice = '';
      sess.setTab('ocr');
      return;
    }

    sess.ocr.recognizing = false;
    if (payload.cancelled) {
      sess.renderOcrPane();
      return;
    }
    if (!payload.ok) {
      sess.ocr.error = payload.error || '未能识别小票或订单明细，请换清晰截图重试或手动补录';
      sess.renderOcrPane();
      return;
    }

    const rawItems = Array.isArray(payload.items) ? payload.items : [];
    const mapped = rawItems.map((it, idx) => ({
      id: it.id || `ocr_${Date.now()}_${idx}`,
      name: String(it.name || '').trim(),
      amountText: (Math.max(1, Number(it.amountCents || 0)) / 100).toFixed(2),
      quantity: Math.max(1, Number(it.quantity || 1)),
      altAmountsCents: Array.isArray(it.altAmountsCents)
        ? it.altAmountsCents.map(Number).filter(v => Number.isFinite(v) && v > 0)
        : [],
      category: String(it.category || sess.defaultCategory),
      standalone: false,
      reimbursePending: sess.defaultReimbursePending,
      checked: false,
    }));

    sess.ocr.extraFeeCents = Math.max(0, Number(payload.extraFeeCents || 0));
    sess.ocr.discountCents = Math.max(0, Number(payload.discountCents || 0));
    sess.ocr.feeLabels = Array.isArray(payload.feeLabels) ? payload.feeLabels.map(String) : [];
    sess.ocr.discountLabels = Array.isArray(payload.discountLabels) ? payload.discountLabels.map(String) : [];
    sess.ocr.apportionMode = payload.suggestedMode === 'RESIDUAL_TO_PRIMARY' ? 'RESIDUAL_TO_PRIMARY' : 'PROPORTIONAL';

    if (!mapped.length) {
      sess.ocr.error = '未在图片中提取到清晰的商品与金额行，可点击「＋ 补录漏项」手录或更换清晰小票';
      sess.renderOcrPane();
      return;
    }

    sess.ocr.error = '';
    sess.ocr.items = mapped;
    sess.ocr.snapshotItems = mapped.map(x => ({ ...x, altAmountsCents: [...x.altAmountsCents] }));
    const pageCnt = Number(payload.pageCount || 1);
    const extraNotice = payload.notice ? ` · ${payload.notice}` : '';
    sess.ocr.notice = `已本地识别 ${pageCnt} 张图片，提取 ${mapped.length} 件商品${extraNotice}`;
    sess.setTab('ocr');
  }

  function openSplitBillSheet(record, initialMode = 'manual') {
    if (!record || typeof window.showSheet !== 'function') return;
    const totalCents = Number(record.amountCents || 0);
    const cats = availableCategories(record.direction);
    const primaryCat = record.category || cats[0];
    const halfA = Math.ceil(totalCents / 2);
    const halfB = totalCents - halfA;

    const splitInfo = bridge()?.billSplitInfo ? callNative('billSplitInfo', record.id) : null;
    const hasScreenshot = Boolean(record.hasScreenshot || splitInfo?.hasScreenshot);

    let lines = [
      { category: primaryCat, amountText: (halfA / 100).toFixed(2), note: record.note || '', reimbursePending: record.reimburseStatus === 'PENDING' },
      { category: cats.find(c => c !== primaryCat) || cats[0], amountText: (halfB / 100).toFixed(2), note: '', reimbursePending: record.reimburseStatus === 'PENDING' },
    ];

    let activeTab = initialMode === 'ocr' ? 'ocr' : 'manual';
    let nextManualItemSeq = 1;

    const ocr = {
      recognizing: false,
      error: '',
      notice: '',
      items: [],
      snapshotItems: [],
      extraFeeCents: 0,
      discountCents: 0,
      feeLabels: [],
      discountLabels: [],
      apportionMode: 'PROPORTIONAL',
    };

    window.showSheet(
      '合并付款一键拆单',
      `<div class="pf-split-sheet" id="pf-split-root">
        <p class="sheet-copy">${esc(record.merchant || primaryCat)} · 原单实付 <strong>${fmtYuan(totalCents)}</strong>（共享原交易单号防重与付款截图）</p>
        <div class="pf-seg-bar" role="tablist" aria-label="拆单方式">
          <button type="button" class="pf-seg-btn" role="tab" data-pf-split-tab="ocr" aria-selected="${activeTab === 'ocr'}">小票/截图点菜</button>
          <button type="button" class="pf-seg-btn" role="tab" data-pf-split-tab="manual" aria-selected="${activeTab === 'manual'}">手动拆单</button>
        </div>

        <section id="pf-split-ocr-pane"${activeTab === 'ocr' ? '' : ' hidden'}>
          <div class="pf-ocr-import-box">
            <div class="pf-record-actions-row">
              ${hasScreenshot ? `<button type="button" class="pf-chip-btn is-active" id="pf-ocr-from-record"><i class="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i> 识别本单附图</button>` : ''}
              <button type="button" class="pf-chip-btn${hasScreenshot ? '' : ' is-active'}" id="pf-ocr-from-gallery"><i class="fa-regular fa-images" aria-hidden="true"></i> ${hasScreenshot ? '相册选小票/长截图' : '相册选小票/订单截图（可多选）'}</button>
              <button type="button" class="pf-chip-btn" id="pf-ocr-add-top">＋ 手动补录商品</button>
            </div>
            <div id="pf-ocr-status-area"></div>
          </div>
          <div id="pf-ocr-batch-bar" class="pf-ocr-batch-bar" hidden></div>
          <div id="pf-ocr-items-list" class="pf-ocr-items-list"></div>
          <div id="pf-ocr-list-tools" class="pf-record-actions-row" hidden>
            <button type="button" class="pf-chip-btn" id="pf-ocr-add-item">＋ 补录漏项</button>
            <button type="button" class="pf-chip-btn" id="pf-ocr-reset-items" hidden>恢复识别结果</button>
          </div>
          <div id="pf-ocr-apportion-zone" class="pf-ocr-apportion-box" hidden></div>
          <div class="sheet-actions" id="pf-ocr-footer-actions">
            <button type="button" id="pf-ocr-to-manual">填入手动微调</button>
            <button type="button" class="primary" id="pf-ocr-submit">一键确认拆单</button>
          </div>
        </section>

        <section id="pf-split-manual-pane"${activeTab === 'manual' ? '' : ' hidden'}>
          <div class="pf-record-actions-row">
            <button type="button" class="pf-chip-btn" id="pf-split-goto-ocr"><i class="fa-solid fa-receipt" aria-hidden="true"></i> 小票/截图点菜拆单 ›</button>
            <button type="button" class="pf-chip-btn" id="pf-split-even-2">2 笔均分</button>
            <button type="button" class="pf-chip-btn" id="pf-split-even-3">3 笔均分</button>
            <button type="button" class="pf-chip-btn" id="pf-split-fill-last">尾差补齐末行</button>
            <button type="button" class="pf-chip-btn" id="pf-split-add-line">＋ 新增子项</button>
          </div>
          <div id="pf-split-balance" class="pf-split-balance-bar"></div>
          <div id="pf-split-lines" class="pf-list-stack"></div>
          <div class="sheet-actions">
            <button type="button" onclick="closeSheet()">取消</button>
            <button type="button" class="primary" id="pf-split-submit">确认拆单</button>
          </div>
        </section>
      </div>`,
      'pf-split-bill',
    );

    const ocrPane = el('pf-split-ocr-pane');
    const manualPane = el('pf-split-manual-pane');
    const statusArea = el('pf-ocr-status-area');
    const batchBar = el('pf-ocr-batch-bar');
    const ocrItemsHost = el('pf-ocr-items-list');
    const ocrListTools = el('pf-ocr-list-tools');
    const ocrResetBtn = el('pf-ocr-reset-items');
    const apportionZone = el('pf-ocr-apportion-zone');
    const ocrToManualBtn = el('pf-ocr-to-manual');
    const ocrSubmitBtn = el('pf-ocr-submit');

    const linesHost = el('pf-split-lines');
    const balEl = el('pf-split-balance');
    const submitBtn = el('pf-split-submit');

    function submitSplitPayload(payloadLines) {
      const res = callNative('splitBillRecord', JSON.stringify({
        recordId: record.id,
        lines: payloadLines,
      }));
      if (!res?.ok) {
        toast(res?.error || '拆分账单失败');
        return;
      }
      pfState.splitSession = null;
      window.closeSheet?.(false);
      window.refresh?.(true);
      if (res.primaryRecordId && typeof window.reviewRecordPage === 'function') {
        pfState.activeRecordId = Number(res.primaryRecordId);
        try { window.reviewRecordPage(Number(res.primaryRecordId)); } catch (_) {}
      }
      scheduleSync('all');
      toast(`已拆分为 ${res.splitCount} 笔独立明细`);
    }

    function makeReqId(prefix) {
      return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`.slice(0, 40);
    }

    function triggerOcrFromRecord() {
      const b = bridge();
      if (!b || typeof b.recognizeRecordSplitReceipt !== 'function') {
        toast('请在 Android App 中识别账单附图');
        return;
      }
      const reqId = makeReqId('rec');
      sess.pendingRequestId = reqId;
      const res = callNative('recognizeRecordSplitReceipt', record.id, reqId);
      if (!res?.ok) {
        toast(res?.error || '无法识别本单附图');
        return;
      }
      ocr.recognizing = true;
      ocr.error = '';
      renderOcrPane();
    }

    function triggerOcrFromGallery() {
      const b = bridge();
      if (!b || typeof b.pickSplitReceiptImages !== 'function') {
        toast('请在 Android App 中选择小票或订单截图');
        return;
      }
      const reqId = makeReqId('gal');
      sess.pendingRequestId = reqId;
      const res = callNative('pickSplitReceiptImages', record.id, reqId);
      if (!res?.ok) {
        toast(res?.error || '无法打开图片选择');
      }
    }

    function updateBatchSelectionBar() {
      if (!ocr.items.length) {
        batchBar.hidden = true;
        return;
      }
      batchBar.hidden = false;
      const checkedItems = ocr.items.filter(it => it.checked);
      const checkedSum = checkedItems.reduce((s, it) => s + (parseYuanToCents(it.amountText) || 0), 0);
      const allChecked = checkedItems.length === ocr.items.length;

      batchBar.innerHTML = `
        <div class="pf-ocr-batch-head">
          <button type="button" class="pf-chip-btn pf-ocr-mini-btn" id="pf-ocr-toggle-all" aria-pressed="${allChecked}">${allChecked ? '取消全选' : '全选'}</button>
          <span class="pf-ocr-sel-stat">${checkedItems.length ? `已勾 ${checkedItems.length} 件 · ${fmtYuan(checkedSum)} · 点下方分类批量归类` : `共 ${ocr.items.length} 件商品 · 可多选后一键归类`}</span>
        </div>
        <div class="pf-ocr-cat-strip" role="group" aria-label="批量指定分类">
          ${cats.map(c => `<button type="button" class="pf-chip-btn pf-ocr-cat-chip" data-ocr-batch-cat="${esc(c)}">${esc(c)}</button>`).join('')}
        </div>`;

      el('pf-ocr-toggle-all').onclick = () => {
        const nextVal = !allChecked;
        for (const it of ocr.items) it.checked = nextVal;
        renderOcrItemsAndSummary();
      };
      batchBar.querySelectorAll('[data-ocr-batch-cat]').forEach(btn => {
        btn.onclick = () => {
          const targetCat = btn.dataset.ocrBatchCat;
          const targets = ocr.items.filter(it => it.checked);
          if (!targets.length) {
            toast('请先勾选左侧商品行，再点击分类胶囊批量归类');
            return;
          }
          for (const it of targets) {
            it.category = targetCat;
            it.checked = false;
          }
          renderOcrItemsAndSummary();
          toast(`已将 ${targets.length} 件商品归入「${targetCat}」`);
        };
      });
    }

    function updateApportionZone() {
      if (!ocr.items.length) {
        apportionZone.hidden = true;
        ocrToManualBtn.disabled = true;
        ocrSubmitBtn.disabled = true;
        return null;
      }
      apportionZone.hidden = false;
      const result = apportionItemsClient(totalCents, primaryCat, ocr.items, ocr.apportionMode);
      const balClass = result.ok ? 'pf-split-balance-bar' : 'pf-split-balance-bar is-mismatch';
      const balLeft = result.ok
        ? `共聚合为 ${result.lines.length} 笔子账单`
        : `待调整 · 商品小计 ${fmtYuan(result.rawSelectedTotalCents || 0)}`;
      const balRight = result.ok
        ? `已配平实付 ${fmtYuan(totalCents)} ✓`
        : (result.error || '请调整商品分类或金额');

      const previewHtml = result.ok
        ? result.lines.map((line, idx) => `
            <div class="pf-ocr-preview-row">
              <div class="pf-ocr-preview-main">
                <strong>#${idx + 1} ${esc(line.category)}${line.standalone ? ' · 单列' : ''}</strong>
                <small>${esc(line.note || '未填商品名')}${line.rawCents > 0 && line.rawCents !== line.amountCents ? ` · 原价 ${fmtYuan(line.rawCents)}` : ''}</small>
              </div>
              <span class="pf-ocr-preview-amt">${fmtYuan(line.amountCents)}</span>
            </div>`).join('')
        : '';

      apportionZone.innerHTML = `
        <div class="pf-ocr-mode-row" role="group" aria-label="优惠与运费配平方式">
          <button type="button" class="pf-chip-btn" data-ocr-mode="PROPORTIONAL" aria-pressed="${ocr.apportionMode === 'PROPORTIONAL'}">按比例分摊配平</button>
          <button type="button" class="pf-chip-btn" data-ocr-mode="RESIDUAL_TO_PRIMARY" aria-pressed="${ocr.apportionMode === 'RESIDUAL_TO_PRIMARY'}">差额/运费归主分类</button>
        </div>
        <div class="${balClass}" id="pf-ocr-balance">
          <span>${esc(balLeft)}</span>
          <span>${esc(balRight)}</span>
        </div>
        <div id="pf-ocr-preview" class="pf-list-stack">${previewHtml}</div>`;

      apportionZone.querySelectorAll('[data-ocr-mode]').forEach(btn => {
        btn.onclick = () => {
          ocr.apportionMode = btn.dataset.ocrMode;
          updateApportionZone();
        };
      });

      ocrToManualBtn.disabled = !result.ok;
      ocrSubmitBtn.disabled = !result.ok;
      return result;
    }

    function renderOcrItemsAndSummary() {
      updateBatchSelectionBar();
      ocrListTools.hidden = !(ocr.items.length > 0 || ocr.snapshotItems.length > 0);
      ocrResetBtn.hidden = !ocr.snapshotItems.length;

      ocrItemsHost.innerHTML = ocr.items.map(item => `
        <div class="pf-ocr-item-card${item.checked ? ' is-checked' : ''}" data-ocr-item-id="${esc(item.id)}">
          <div class="pf-ocr-item-top">
            <label class="pf-ocr-check-wrap">
              <input type="checkbox" data-ocr-check="${esc(item.id)}"${item.checked ? ' checked' : ''} aria-label="勾选 ${esc(item.name || '商品')}"/>
            </label>
            <input type="text" class="pf-input pf-ocr-name-inp" data-ocr-name="${esc(item.id)}" maxlength="48" value="${esc(item.name)}" placeholder="商品名称" aria-label="商品名称"/>
            <input type="text" inputmode="decimal" class="pf-input pf-ocr-amt-inp" data-ocr-amt="${esc(item.id)}" value="${esc(item.amountText)}" placeholder="0.00" aria-label="商品金额"/>
            <button type="button" class="pf-split-del-btn" data-ocr-del="${esc(item.id)}" aria-label="剔除此行">×</button>
          </div>
          <div class="pf-ocr-item-meta">
            <select class="pf-select pf-ocr-cat-sel" data-ocr-cat="${esc(item.id)}" aria-label="商品分类">
              ${cats.map(c => `<option value="${esc(c)}"${c === item.category ? ' selected' : ''}>${esc(c)}</option>`).join('')}
            </select>
            <button type="button" class="pf-chip-btn pf-ocr-mini-btn" data-ocr-standalone="${esc(item.id)}" aria-pressed="${item.standalone ? 'true' : 'false'}">${item.standalone ? '已单列' : '单列'}</button>
            ${(item.altAmountsCents || []).slice(0, 3).map(alt => {
              const curCents = parseYuanToCents(item.amountText);
              const isMultLabel = item.quantity > 1 && curCents && alt === curCents * item.quantity;
              return `<button type="button" class="pf-chip-btn pf-ocr-alt-pill" data-ocr-alt="${esc(item.id)}" data-alt-cents="${alt}">${isMultLabel ? `×${item.quantity} ` : '备选 '}¥${fmtMoney(alt)}</button>`;
            }).join('')}
          </div>
        </div>`).join('');

      ocrItemsHost.querySelectorAll('[data-ocr-check]').forEach(chk => {
        chk.onchange = () => {
          const item = ocr.items.find(x => x.id === chk.dataset.ocrCheck);
          if (!item) return;
          item.checked = chk.checked;
          chk.closest('.pf-ocr-item-card')?.classList.toggle('is-checked', item.checked);
          updateBatchSelectionBar();
        };
      });
      ocrItemsHost.querySelectorAll('[data-ocr-name]').forEach(inp => {
        inp.oninput = () => {
          const item = ocr.items.find(x => x.id === inp.dataset.ocrName);
          if (!item) return;
          item.name = inp.value;
          updateApportionZone();
        };
      });
      ocrItemsHost.querySelectorAll('[data-ocr-amt]').forEach(inp => {
        inp.oninput = () => {
          const item = ocr.items.find(x => x.id === inp.dataset.ocrAmt);
          if (!item) return;
          item.amountText = inp.value;
          updateBatchSelectionBar();
          updateApportionZone();
        };
      });
      ocrItemsHost.querySelectorAll('[data-ocr-cat]').forEach(sel => {
        sel.onchange = () => {
          const item = ocr.items.find(x => x.id === sel.dataset.ocrCat);
          if (!item) return;
          item.category = sel.value;
          updateApportionZone();
        };
      });
      ocrItemsHost.querySelectorAll('[data-ocr-standalone]').forEach(btn => {
        btn.onclick = () => {
          const item = ocr.items.find(x => x.id === btn.dataset.ocrStandalone);
          if (!item) return;
          item.standalone = !item.standalone;
          btn.setAttribute('aria-pressed', String(item.standalone));
          btn.textContent = item.standalone ? '已单列' : '单列';
          updateApportionZone();
        };
      });
      ocrItemsHost.querySelectorAll('[data-ocr-alt]').forEach(btn => {
        btn.onclick = () => {
          const item = ocr.items.find(x => x.id === btn.dataset.ocrAlt);
          if (!item) return;
          const nextCents = Number(btn.dataset.altCents || 0);
          if (!nextCents) return;
          const prevCents = parseYuanToCents(item.amountText);
          item.altAmountsCents = item.altAmountsCents.filter(x => x !== nextCents);
          if (prevCents && prevCents !== nextCents) {
            item.altAmountsCents.unshift(prevCents);
          }
          item.amountText = (nextCents / 100).toFixed(2);
          renderOcrItemsAndSummary();
        };
      });
      ocrItemsHost.querySelectorAll('[data-ocr-del]').forEach(btn => {
        btn.onclick = () => {
          const idx = ocr.items.findIndex(x => x.id === btn.dataset.ocrDel);
          if (idx >= 0) {
            ocr.items.splice(idx, 1);
            renderOcrItemsAndSummary();
          }
        };
      });

      updateApportionZone();
    }

    function renderOcrPane() {
      const parts = [];
      if (ocr.recognizing) {
        parts.push(`<div class="pf-ocr-loading"><i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i><span>正在本地识别商品与金额，识别结束即刻释放模型与内存…</span></div>`);
      }
      if (ocr.error) {
        parts.push(`<div class="pf-ocr-notice is-error">${esc(ocr.error)}</div>`);
      }
      if (ocr.notice) {
        parts.push(`<div class="pf-ocr-notice">${esc(ocr.notice)}</div>`);
      }
      if (ocr.extraFeeCents > 0 || ocr.discountCents > 0) {
        const metaParts = [];
        if (ocr.discountLabels.length) metaParts.push(`优惠：${ocr.discountLabels.join('、')}`);
        else if (ocr.discountCents > 0) metaParts.push(`优惠 -${fmtYuan(ocr.discountCents)}`);
        if (ocr.feeLabels.length) metaParts.push(`附加费：${ocr.feeLabels.join('、')}`);
        else if (ocr.extraFeeCents > 0) metaParts.push(`配送/打包 +${fmtYuan(ocr.extraFeeCents)}`);
        parts.push(`<div class="pf-ocr-notice is-meta">${esc(metaParts.join(' · '))}</div>`);
      }
      if (!ocr.recognizing && !ocr.items.length && !ocr.error) {
        parts.push(`<p class="sheet-copy" style="font-size:12px">导入超市小票或电商订单长截图后，像点菜一样多选商品指定分类，自动分摊优惠与运费并严格平账。</p>`);
      }
      statusArea.innerHTML = parts.join('');
      renderOcrItemsAndSummary();
    }

    function addEmptyOcrItem() {
      const idx = nextManualItemSeq++;
      const fallbackCat = ocr.items.length === 0
        ? primaryCat
        : (cats.find(c => c !== primaryCat) || primaryCat);
      ocr.items.push({
        id: `manual_${Date.now()}_${idx}`,
        name: `补录商品 ${idx}`,
        amountText: '',
        quantity: 1,
        altAmountsCents: [],
        category: fallbackCat,
        standalone: false,
        reimbursePending: record.reimburseStatus === 'PENDING',
        checked: false,
      });
      renderOcrPane();
    }

    function updateBalanceStatus() {
      let sum = 0;
      let allValid = true;
      for (const l of lines) {
        const c = parseYuanToCents(l.amountText);
        if (c == null) allValid = false;
        else sum += c;
      }
      const diff = totalCents - sum;
      if (allValid && diff === 0) {
        balEl.className = 'pf-split-balance-bar';
        balEl.innerHTML = `<span>共拆为 ${lines.length} 笔明细</span><span>已完全平账 ${fmtYuan(totalCents)} ✓</span>`;
        submitBtn.disabled = false;
      } else {
        balEl.className = 'pf-split-balance-bar is-mismatch';
        const msg = !allValid
          ? '请填写有效的正数金额'
          : diff > 0
            ? `还剩 ${fmtYuan(diff)} 待分配`
            : `已超出原单 ${fmtYuan(Math.abs(diff))}`;
        balEl.innerHTML = `<span>当前合计 ${fmtYuan(sum)}</span><span>${esc(msg)}</span>`;
        submitBtn.disabled = true;
      }
    }

    function renderLines() {
      linesHost.innerHTML = lines.map((line, idx) => `
        <div class="pf-split-line-card" data-split-idx="${idx}">
          <div class="pf-split-line-row">
            <select class="pf-select" data-split-cat="${idx}" aria-label="第 ${idx + 1} 笔分类">
              ${cats.map(c => `<option value="${esc(c)}"${c === line.category ? ' selected' : ''}>${esc(c)}</option>`).join('')}
            </select>
            <input type="text" inputmode="decimal" class="pf-input" data-split-amt="${idx}" value="${esc(line.amountText)}" placeholder="金额 ¥" aria-label="第 ${idx + 1} 笔金额"/>
            <button type="button" class="pf-split-del-btn" data-split-del="${idx}" ${lines.length <= 2 ? 'disabled' : ''} aria-label="删除第 ${idx + 1} 笔">×</button>
          </div>
          <input type="text" class="pf-input" data-split-note="${idx}" maxlength="160" value="${esc(line.note)}" placeholder="子项备注或 #标签（选填）"/>
        </div>`).join('');

      linesHost.querySelectorAll('[data-split-cat]').forEach(sel => {
        sel.onchange = () => { lines[Number(sel.dataset.splitCat)].category = sel.value; };
      });
      linesHost.querySelectorAll('[data-split-amt]').forEach(inp => {
        inp.oninput = () => {
          lines[Number(inp.dataset.splitAmt)].amountText = inp.value;
          updateBalanceStatus();
        };
      });
      linesHost.querySelectorAll('[data-split-note]').forEach(inp => {
        inp.oninput = () => { lines[Number(inp.dataset.splitNote)].note = inp.value; };
      });
      linesHost.querySelectorAll('[data-split-del]').forEach(btn => {
        btn.onclick = () => {
          if (lines.length <= 2) return;
          lines.splice(Number(btn.dataset.splitDel), 1);
          renderLines();
        };
      });
      updateBalanceStatus();
    }

    function applyEven(n) {
      if (totalCents < n) return;
      const base = Math.floor(totalCents / n);
      const rem = totalCents % n;
      while (lines.length < n) {
        lines.push({ category: cats[lines.length % cats.length], amountText: '0.00', note: '', reimbursePending: false });
      }
      lines.length = n;
      for (let i = 0; i < n; i++) {
        lines[i].amountText = ((base + (i < rem ? 1 : 0)) / 100).toFixed(2);
      }
      renderLines();
    }

    function setTab(nextTab) {
      activeTab = nextTab === 'ocr' ? 'ocr' : 'manual';
      el('pf-split-root')?.querySelectorAll('[data-pf-split-tab]').forEach(btn => {
        btn.setAttribute('aria-selected', String(btn.dataset.pfSplitTab === activeTab));
      });
      ocrPane.hidden = activeTab !== 'ocr';
      manualPane.hidden = activeTab !== 'manual';
      if (activeTab === 'ocr') renderOcrPane();
      else renderLines();
    }

    const sess = {
      recordId: record.id,
      defaultCategory: primaryCat,
      defaultReimbursePending: record.reimburseStatus === 'PENDING',
      pendingRequestId: '',
      ocr,
      setTab,
      renderOcrPane,
    };
    pfState.splitSession = sess;

    el('pf-split-root')?.querySelectorAll('[data-pf-split-tab]').forEach(btn => {
      btn.onclick = () => setTab(btn.dataset.pfSplitTab);
    });
    el('pf-split-goto-ocr').onclick = () => setTab('ocr');

    el('pf-ocr-from-record')?.addEventListener('click', triggerOcrFromRecord);
    el('pf-ocr-from-gallery').onclick = triggerOcrFromGallery;
    el('pf-ocr-add-top').onclick = addEmptyOcrItem;
    el('pf-ocr-add-item').onclick = addEmptyOcrItem;
    ocrResetBtn.onclick = () => {
      if (!ocr.snapshotItems.length) return;
      ocr.items = ocr.snapshotItems.map(x => ({ ...x, altAmountsCents: [...x.altAmountsCents], checked: false }));
      renderOcrPane();
      toast('已恢复识别出的商品明细');
    };

    ocrToManualBtn.onclick = () => {
      const res = apportionItemsClient(totalCents, primaryCat, ocr.items, ocr.apportionMode);
      if (!res.ok) {
        toast(res.error || '当前明细尚未满足拆单条件');
        return;
      }
      lines = res.lines.map(l => ({
        category: l.category,
        amountText: (l.amountCents / 100).toFixed(2),
        note: l.note || '',
        reimbursePending: Boolean(l.reimbursePending),
      }));
      setTab('manual');
      toast('已填入拆单明细，可继续微调备注或 #标签');
    };

    ocrSubmitBtn.onclick = () => {
      const res = apportionItemsClient(totalCents, primaryCat, ocr.items, ocr.apportionMode);
      if (!res.ok) {
        toast(res.error || '当前明细尚未满足拆单条件');
        return;
      }
      submitSplitPayload(
        res.lines.map(l => ({
          category: l.category,
          amountCents: l.amountCents,
          merchant: record.merchant,
          note: l.note || '',
          reimbursePending: Boolean(l.reimbursePending),
        })),
      );
    };

    el('pf-split-even-2').onclick = () => applyEven(2);
    el('pf-split-even-3').onclick = () => applyEven(3);
    el('pf-split-fill-last').onclick = () => {
      if (lines.length < 2) return;
      let headSum = 0;
      for (let i = 0; i < lines.length - 1; i++) {
        headSum += parseYuanToCents(lines[i].amountText) || 0;
      }
      const rest = totalCents - headSum;
      if (rest <= 0) {
        toast('前面几笔金额已超过或等于原账单总额');
        return;
      }
      lines[lines.length - 1].amountText = (rest / 100).toFixed(2);
      renderLines();
    };
    el('pf-split-add-line').onclick = () => {
      if (lines.length >= 12) {
        toast('单笔最多拆分为 12 条明细');
        return;
      }
      let currentSum = 0;
      for (const l of lines) currentSum += parseYuanToCents(l.amountText) || 0;
      const rest = Math.max(0, totalCents - currentSum);
      lines.push({
        category: cats[lines.length % cats.length],
        amountText: rest > 0 ? (rest / 100).toFixed(2) : '',
        note: '',
        reimbursePending: record.reimburseStatus === 'PENDING',
      });
      renderLines();
    };

    submitBtn.onclick = () => {
      submitSplitPayload(
        lines.map(l => ({
          category: l.category,
          amountCents: parseYuanToCents(l.amountText) || 0,
          merchant: record.merchant,
          note: l.note || '',
          reimbursePending: Boolean(l.reimbursePending),
        })),
      );
    };

    setTab(activeTab);
  }

  // ===========================================================================
  // 3. Monthly Cashflow Calendar & Heatmap (月度收支日历 & 现金流热力图)
  // ===========================================================================
  function mountCalendarEntries() {
    const statsScreen = el('stats');
    const isThemeTwo = Boolean(window.LedgerThemes?.isExtended?.());
    if (isThemeTwo) {
      el('pf-stats-cal-banner')?.remove();
      el('stats-quick-tools')?.remove();
      el('pf-trend-cal-btn')?.remove();
      return;
    }
    const anchor = el('stats-wrapped-banner') || statsScreen?.querySelector('.stats-summary') || el('stats-data')?.firstElementChild;
    if (statsScreen && anchor && !el('pf-stats-cal-banner')) {
      const banner = document.createElement('div');
      banner.id = 'pf-stats-cal-banner';
      banner.className = 'pf-stats-cal-banner';
      banner.innerHTML = `
        <div class="pf-stats-cal-copy">
          <strong>月度收支日历 & 现金流热力图</strong>
          <small>零消费日打卡印记 · 待扣订阅与还款日同屏透视</small>
        </div>
        <button type="button" class="pf-chip-btn is-active" id="pf-open-cal-btn">查看月历 ›</button>`;
      anchor.after(banner);
      const openBtn = el('pf-open-cal-btn');
      openBtn.onclick = () => openCalendarDialog(activeMonthIso(), openBtn);
    }

    const trendBar = document.querySelector('#trend header, #trend .page-bar, #trend .subbar');
    if (trendBar && !el('pf-trend-cal-btn')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'pf-trend-cal-btn';
      btn.className = 'pf-chip-btn';
      btn.textContent = '收支日历';
      btn.onclick = () => openCalendarDialog(activeMonthIso(), btn);
      trendBar.appendChild(btn);
    }
  }

  function ensureCalendarDialog() {
    let dlg = el('pf-calendar-dialog');
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.id = 'pf-calendar-dialog';
    dlg.className = 'pf-dialog';
    dlg.setAttribute('aria-labelledby', 'pf-cal-dlg-title');
    dlg.innerHTML = `
      <header class="pf-dlg-header">
        <button type="button" class="pf-close-btn" id="pf-cal-close" aria-label="关闭"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
        <h2 id="pf-cal-dlg-title">收支日历与现金流热力图</h2>
        <button type="button" class="pf-chip-btn" id="pf-cal-today-btn">本月</button>
      </header>
      <div class="pf-cal-month-nav">
        <button type="button" class="pf-btn-secondary" id="pf-cal-prev" aria-label="上个月">‹ 上月</button>
        <strong id="pf-cal-month-label"></strong>
        <button type="button" class="pf-btn-secondary" id="pf-cal-next" aria-label="下个月">下月 ›</button>
      </div>
      <div id="pf-cal-kpis" class="pf-cal-kpis"></div>
      <div class="pf-cal-weekdays" aria-hidden="true">
        <span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span>
      </div>
      <div id="pf-cal-grid" class="pf-cal-grid" role="grid"></div>
      <div id="pf-cal-detail" class="pf-cal-day-detail"></div>`;
    document.body.appendChild(dlg);

    el('pf-cal-close').onclick = () => dlg.close();
    el('pf-cal-prev').onclick = () => {
      pfState.calMonth = shiftYearMonth(pfState.calMonth, -1);
      pfState.calSelectedDay = 1;
      renderCalendarDialog();
    };
    el('pf-cal-next').onclick = () => {
      pfState.calMonth = shiftYearMonth(pfState.calMonth, 1);
      pfState.calSelectedDay = 1;
      renderCalendarDialog();
    };
    el('pf-cal-today-btn').onclick = () => {
      pfState.calMonth = todayIso().slice(0, 7);
      pfState.calSelectedDay = Number(todayIso().slice(8, 10));
      renderCalendarDialog();
    };
    return dlg;
  }

  function openCalendarDialog(month, trigger = null) {
    if (window.ThemeTwoCalendar && el('cashflow-calendar')) {
      return window.ThemeTwoCalendar.open(month || activeMonthIso(), trigger);
    }
    const dlg = ensureCalendarDialog();
    pfState.calMonth = month || activeMonthIso();
    const today = todayIso();
    pfState.calSelectedDay = today.startsWith(pfState.calMonth) ? Number(today.slice(8, 10)) : 1;
    renderCalendarDialog();
    if (!dlg.open) dlg.showModal();
    return true;
  }

  function renderCalendarDialog() {
    const ym = pfState.calMonth || activeMonthIso();
    const [y, m] = ym.split('-');
    el('pf-cal-month-label').textContent = `${y} 年 ${Number(m)} 月`;

    const data = callNative('calendarCashflowHeatmap', ym) || buildFallbackCalendar(ym);
    pfState.calData = data;
    const cells = Array.isArray(data.cells) ? data.cells : [];
    if (!pfState.calSelectedDay || pfState.calSelectedDay > cells.length) {
      pfState.calSelectedDay = cells.find(c => c.isToday)?.day || 1;
    }

    el('pf-cal-kpis').innerHTML = `
      <div class="pf-cal-kpi is-mint">
        <small>零消费清醒日</small>
        <strong>${Number(data.zeroSpendDays || 0)} / ${Number(data.elapsedDays || 0)} 天</strong>
      </div>
      <div class="pf-cal-kpi">
        <small>本月已入账支出</small>
        <strong>${fmtYuan(data.totalExpenseCents || 0)}</strong>
      </div>
      <div class="pf-cal-kpi is-sky">
        <small>待扣计划/还款</small>
        <strong>${Number(data.upcomingEventCount || 0) ? `${data.upcomingEventCount}笔 · ${fmtYuan(data.upcomingScheduledExpenseCents)}` : '暂无待扣'}</strong>
      </div>`;

    const offset = Number(data.mondayFirstOffset || 0);
    let gridHtml = '';
    for (let i = 0; i < offset; i++) {
      gridHtml += `<div aria-hidden="true"></div>`;
    }
    for (const c of cells) {
      const selected = c.day === pfState.calSelectedDay;
      const amtLabel = c.expenseCents > 0
        ? `-${compactCellMoney(c.expenseCents)}`
        : c.incomeCents > 0
          ? `+${compactCellMoney(c.incomeCents)}`
          : c.isZeroSpendDay
            ? '零消'
            : c.scheduledExpenseCents > 0
              ? `待${compactCellMoney(c.scheduledExpenseCents)}`
              : '';
      const hasSched = Array.isArray(c.scheduledEvents) && c.scheduledEvents.length > 0;
      gridHtml += `
        <button type="button"
          class="pf-cal-cell${c.isZeroSpendDay ? ' is-zero' : ''}${selected ? ' is-selected' : ''}"
          data-heat="${Number(c.heatLevel || 0)}"
          data-cal-day="${c.day}"
          aria-pressed="${selected}"
          aria-label="${c.day}日 支出${fmtYuan(c.expenseCents)}">
          ${hasSched ? '<span class="pf-cal-sched-dot" title="含待扣计划或还款日"></span>' : ''}
          <span class="pf-cal-day-num">${c.isToday ? '今' : c.day}</span>
          <span class="pf-cal-amt">${esc(amtLabel)}</span>
        </button>`;
    }

    const gridEl = el('pf-cal-grid');
    gridEl.innerHTML = gridHtml;
    gridEl.querySelectorAll('[data-cal-day]').forEach(btn => {
      btn.onclick = () => {
        pfState.calSelectedDay = Number(btn.dataset.calDay);
        renderCalendarDialog();
      };
    });

    renderCalendarSelectedDay(ym, cells.find(c => c.day === pfState.calSelectedDay));
  }

  function renderCalendarSelectedDay(ym, cell) {
    const host = el('pf-cal-detail');
    if (!host || !cell) return;
    const dateStr = cell.date || `${ym}-${String(cell.day).padStart(2, '0')}`;
    const events = Array.isArray(cell.scheduledEvents) ? cell.scheduledEvents : [];
    const [dy, dm, dd] = dateStr.split('-').map(Number);
    const startTimeMs = new Date(dy, dm - 1, dd, 0, 0, 0, 0).getTime();
    const endTimeMs = new Date(dy, dm - 1, dd + 1, 0, 0, 0, 0).getTime() - 1;

    const dayBillsRes = callNative('advancedSearchBills', JSON.stringify({
      query: '',
      startTimeMs,
      endTimeMs,
      allBooks: false,
    }));
    const readFailed = Boolean(dayBillsRes && !dayBillsRes.ok);
    const bills = Array.isArray(dayBillsRes?.items) ? dayBillsRes.items : [];

    const schedHtml = events.map(ev => `
      <div class="pf-social-card">
        <div class="pf-card-top">
          <div class="pf-card-title">
            <span class="pf-pill-tag pf-tag-sky">${ev.kind === 'CREDIT_DUE' ? '还款日' : ev.kind === 'INSTALLMENT' ? '分期应计' : '周期计划'}</span>
            <strong>${esc(ev.title)}</strong>
          </div>
          <strong>${ev.direction === 'INCOME' ? '+' : '-'}${fmtYuan(ev.amountCents)}</strong>
        </div>
      </div>`).join('');

    const billsHtml = bills.map(b => `
      <button type="button" class="pf-split-sib-btn" data-cal-open-bill="${Number(b.id)}">
        <span>${esc(b.category)} · ${esc(b.merchant || b.category)}${b.note ? ` · ${esc(b.note)}` : ''}</span>
        <b>${b.direction === 'INCOME' ? '+' : '-'}${fmtYuan(b.amountCents)}</b>
      </button>`).join('');

    const fallbackHtml = readFailed
      ? `<div class="pf-card-top" role="alert"><span class="pf-err-inline">${esc(dayBillsRes.error || '读取当日账单失败')}</span><button type="button" class="pf-chip-btn" id="pf-cal-day-retry">重试</button></div>`
      : (!schedHtml ? '<p class="sheet-copy" style="margin:4px 0">当日暂无收支与待扣计划</p>' : '');

    host.innerHTML = `
      <div class="pf-card-top">
        <strong>${esc(dateStr)}${cell.isZeroSpendDay ? ' · 零消费清醒日' : ''}</strong>
        <span>支 ${fmtYuan(cell.expenseCents)} · 收 ${fmtYuan(cell.incomeCents)}</span>
      </div>
      ${schedHtml}
      ${billsHtml || fallbackHtml}`;

    el('pf-cal-day-retry')?.addEventListener('click', () => renderCalendarSelectedDay(ym, cell));
    host.querySelectorAll('[data-cal-open-bill]').forEach(btn => {
      btn.onclick = () => {
        const rid = Number(btn.dataset.calOpenBill);
        if (rid > 0 && typeof window.openRecord === 'function') {
          el('pf-calendar-dialog')?.close();
          pfState.activeRecordId = rid;
          window.openRecord(rid);
        }
      };
    });
  }

  function buildFallbackCalendar(ym) {
    const [y, m] = ym.split('-').map(Number);
    const days = new Date(y, m, 0).getDate();
    const firstDow = new Date(y, m - 1, 1).getDay();
    const offset = firstDow === 0 ? 6 : firstDow - 1;
    const cells = [];
    for (let d = 1; d <= days; d++) {
      cells.push({
        day: d,
        date: `${ym}-${String(d).padStart(2, '0')}`,
        expenseCents: 0,
        incomeCents: 0,
        heatLevel: 0,
        isZeroSpendDay: false,
        isToday: false,
        scheduledExpenseCents: 0,
        scheduledEvents: [],
      });
    }
    return { ok: true, month: ym, mondayFirstOffset: offset, daysInMonth: days, cells };
  }

  // ===========================================================================
  // 4. Assets Hub: Durable Gear Studio & Social IOU / Gift Ledger
  // ===========================================================================
  function syncAssetsToolkitCards() {
    if (el('assets-tool-links')) {
      const gearBtn = el('pf-open-gear-card');
      const socialBtn = el('pf-open-social-card');
      if (gearBtn) gearBtn.onclick = () => window.ThemeTwoGearStudio && el('gear-studio') ? window.ThemeTwoGearStudio.open('active', null, { returnPage: 'assets' }) : openGearDialog('active');
      if (socialBtn) socialBtn.onclick = () => window.ThemeTwoSocialLedger && el('social-ledger') ? window.ThemeTwoSocialLedger.open('iou', null, false, { returnPage: 'assets' }) : openSocialDialog('iou');
      const gearSubEl = el('pf-gear-card-sub');
      const socialSubEl = el('pf-social-card-sub');
      if (gearSubEl || socialSubEl) {
        const masked = typeof assetsHidden !== 'undefined' && !!assetsHidden;
        const fmtSubYuan = cents => {
          const v = Math.abs(Number(cents || 0)) / 100;
          if (v >= 10000) return `¥${(v / 10000).toFixed(1).replace(/\.0$/, '')}万`;
          const str = v.toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
          return `¥${str}`;
        };
        const gear = callNative('gearOverview') || { activeCount: 0, activeDailyCostCents: 0, paidOffCount: 0 };
        const social = callNative('socialLedgerOverview') || { iou: { receivableCents: 0, payableCents: 0, openCount: 0 }, gifts: { contactCount: 0 } };
        if (gearSubEl) {
          const activeCnt = Number(gear.activeCount || 0);
          gearSubEl.textContent = activeCnt > 0
            ? (masked ? `服役 ${activeCnt} 件 · 日均 ••••` : `服役 ${activeCnt} 件 · ${fmtSubYuan(gear.activeDailyCostCents)}/天`)
            : '数码年卡 · 按天算回本';
        }
        if (socialSubEl) {
          const iouOpen = Number(social.iou?.openCount || 0);
          const giftCnt = Number(social.gifts?.contactCount || 0);
          socialSubEl.textContent = iouOpen > 0
            ? (masked ? `${iouOpen} 笔未结 · 待收 ••••` : `待收 ${fmtSubYuan(social.iou.receivableCents)} · ${iouOpen} 笔未结`)
            : giftCnt > 0
              ? `已归档 ${giftCnt} 位人情往来`
              : '亲友借垫 · 人情往来';
        }
      }
      el('pf-assets-toolkit-grid')?.remove();
      return;
    }
    if (Boolean(window.LedgerThemes?.isExtended?.())) {
      el('pf-assets-toolkit-grid')?.remove();
      return;
    }
    const overviewBody = el('assets-overview-body') || el('assets');
    if (!overviewBody) return;

    let grid = el('pf-assets-toolkit-grid');
    if (!grid) {
      grid = document.createElement('section');
      grid.id = 'pf-assets-toolkit-grid';
      grid.className = 'pf-assets-toolkit-grid';
      grid.setAttribute('aria-label', '装备回本与往来人情工具箱');
      const anchor = el('assets-reminder-slot') || el('assets-runway');
      if (anchor && anchor.parentElement) anchor.after(grid);
      else overviewBody.appendChild(grid);
    }

    const gear = callNative('gearOverview') || { activeCount: 0, activeDailyCostCents: 0, paidOffCount: 0 };
    const social = callNative('socialLedgerOverview') || { iou: { receivableCents: 0, payableCents: 0, openCount: 0 }, gifts: { contactCount: 0 } };

    const gearSub = Number(gear.activeCount || 0) > 0
      ? `服役 ${gear.activeCount} 件 · 日均 ${fmtYuan(gear.activeDailyCostCents)}/天`
      : '大件数码/年卡按天或按次回本';

    const iouOpen = Number(social.iou?.openCount || 0);
    const giftContacts = Number(social.gifts?.contactCount || 0);
    const socialSub = iouOpen > 0
      ? `待收 ${fmtYuan(social.iou.receivableCents)} · ${iouOpen} 笔未结`
      : giftContacts > 0
        ? `已归档 ${giftContacts} 位亲友人情往来`
        : '亲友垫付核销 · 份子钱还礼簿';

    const nextHtml = `
      <button type="button" class="pf-asset-tool-card" id="pf-open-gear-card">
        <span class="pf-pill-tag pf-tag-peach">回本追踪</span>
        <strong>我的装备库 ›</strong>
        <small>${esc(gearSub)}</small>
      </button>
      <button type="button" class="pf-asset-tool-card" id="pf-open-social-card">
        <span class="pf-pill-tag pf-tag-lavender">往来台账</span>
        <strong>借垫与人情簿 ›</strong>
        <small>${esc(socialSub)}</small>
      </button>`;
    if (grid._lastHtml !== nextHtml) {
      grid.innerHTML = nextHtml;
      grid._lastHtml = nextHtml;
      el('pf-open-gear-card').onclick = () => openGearDialog('active');
      el('pf-open-social-card').onclick = () => openSocialDialog('iou');
    }
  }

  // ---------------------------------------------------------------------------
  // 4A. Durable Gear Cost-Per-Use Dialog (大件装备库 & 回本追踪)
  // ---------------------------------------------------------------------------
  function ensureGearDialog() {
    let dlg = el('pf-gear-dialog');
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.id = 'pf-gear-dialog';
    dlg.className = 'pf-dialog';
    dlg.setAttribute('aria-labelledby', 'pf-gear-title');
    dlg.innerHTML = `
      <header class="pf-dlg-header">
        <button type="button" class="pf-close-btn" id="pf-gear-close" aria-label="关闭"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
        <h2 id="pf-gear-title">大件装备库 · 回本追踪</h2>
        <button type="button" class="pf-chip-btn is-active" id="pf-gear-new-btn">＋ 添装备</button>
      </header>
      <div id="pf-gear-hero" class="pf-hero-summary"></div>
      <div class="pf-seg-bar" role="tablist">
        <button type="button" class="pf-seg-btn" role="tab" data-gear-tab="active" aria-selected="true">服役中</button>
        <button type="button" class="pf-seg-btn" role="tab" data-gear-tab="retired" aria-selected="false">已退役回血</button>
        <button type="button" class="pf-seg-btn" role="tab" data-gear-tab="create" aria-selected="false">登记装备</button>
      </div>
      <div id="pf-gear-body"></div>`;
    document.body.appendChild(dlg);

    el('pf-gear-close').onclick = () => dlg.close();
    el('pf-gear-new-btn').onclick = () => {
      pfState.gearTab = 'create';
      renderGearDialog(null);
    };
    dlg.querySelectorAll('[data-gear-tab]').forEach(btn => {
      btn.onclick = () => {
        pfState.gearTab = btn.dataset.gearTab;
        renderGearDialog(null);
      };
    });
    return dlg;
  }

  function openGearDialog(initialTab = 'active', prefillRecord = null) {
    if (window.ThemeTwoGearStudio && el('gear-studio')) {
      return window.ThemeTwoGearStudio.open(initialTab, prefillRecord);
    }
    const dlg = ensureGearDialog();
    pfState.gearTab = initialTab;
    if (renderGearDialog(prefillRecord) === false) return false;
    if (!dlg.open) dlg.showModal();
    return true;
  }

  function focusHomeObject(dialog, selector, missing) {
    const item = dialog.querySelector(selector);
    if (!item) {
      dialog.close();
      window.ThemeTwoHome?.refresh();
      toast(missing);
      return;
    }
    item.focus({ preventScroll: true });
    item.scrollIntoView({ block: 'center' });
  }

  function openHomeGear(uid) {
    if (window.ThemeTwoGearStudio && el('gear-studio')) {
      return window.ThemeTwoGearStudio.focusGear(uid);
    }
    if (!openGearDialog('active')) return;
    focusHomeObject(el('pf-gear-dialog'), `[data-gear-uid="${CSS.escape(uid)}"]`, '该装备已不在使用中');
  }

  function checkInGear(uid) {
    const res = callNative('incrementGearUse', uid, 1);
    if (!res?.ok) { toast(res?.error || '装备打卡失败'); return; }
    if (el('pf-gear-dialog')?.open) renderGearDialog(null);
    window.ThemeTwoGearStudio?.refresh?.();
    scheduleSync('assets');
    window.ThemeTwoHome?.refresh();
    toast(`打卡成功 · 累计使用 ${res.useCount} 次`);
  }

  function renderGearDialog(prefillRecord) {
    const dlg = el('pf-gear-dialog');
    if (!dlg) return;
    dlg.querySelectorAll('[data-gear-tab]').forEach(btn => {
      btn.setAttribute('aria-selected', String(btn.dataset.gearTab === pfState.gearTab));
    });

    const data = callNative('gearOverview');
    if (!data?.ok) { toast(data?.error || '读取装备库失败'); return false; }

    el('pf-gear-hero').innerHTML = `
      <div>
        <small>服役总净值 ${fmtYuan(data.activeNetCostCents)} · 共 ${Number(data.activeCount || 0)} 件</small>
        <div style="font-size:18px;font-weight:780;margin-top:3px">合计日均 ${fmtYuan(data.activeDailyCostCents)}/天</div>
      </div>
      <span class="pf-pill-tag pf-tag-mint">已回本 ${Number(data.paidOffCount || 0)} 件</span>`;

    const body = el('pf-gear-body');
    if (pfState.gearTab === 'create') {
      const defDate = prefillRecord?.occurredAt && typeof window.localTime === 'function'
        ? window.localTime(prefillRecord.occurredAt).slice(0, 10)
        : todayIso();
      const defName = prefillRecord?.merchant || '';
      const defAmt = prefillRecord?.amountCents ? (prefillRecord.amountCents / 100).toFixed(2) : '';

      body.innerHTML = `
        <form id="pf-gear-form" class="pf-form-stack" novalidate>
          <label>装备名称
            <input type="text" class="pf-input" id="pf-gear-name" maxlength="48" value="${esc(defName)}" placeholder="如：iPhone 16 Pro / 人体工学椅 / 健身年卡" required/>
          </label>
          <div class="pf-form-grid">
            <label>购入实付（元）
              <input type="text" inputmode="decimal" class="pf-input" id="pf-gear-price" value="${esc(defAmt)}" placeholder="0.00" required/>
            </label>
            <label>购入日期
              <input type="date" class="pf-input" id="pf-gear-date" value="${esc(defDate)}" required/>
            </label>
          </div>
          <label>回本核算方式
            <select class="pf-select" id="pf-gear-mode">
              <option value="DAILY">按持有天数自动摊算（元/天）</option>
              <option value="PER_USE">按打卡使用次数摊算（元/次）</option>
            </select>
          </label>
          <div class="pf-form-grid">
            <label>目标回本线（选填，元/天或次）
              <input type="text" inputmode="decimal" class="pf-input" id="pf-gear-target" placeholder="如：5.00"/>
            </label>
            <label>初始已用次数（按次模式）
              <input type="number" class="pf-input" id="pf-gear-uses" min="0" value="0"/>
            </label>
          </div>
          <label>装备图标类型
            <div class="pf-icon-grid" id="pf-gear-icons">
              ${GEAR_ICONS.map(([key, fa, label], idx) => `
                <button type="button" class="pf-chip-btn" data-gear-icon="${key}" aria-pressed="${idx === 0}">
                  <i class="fa-solid ${fa}" aria-hidden="true"></i> ${esc(label)}
                </button>`).join('')}
            </div>
          </label>
          <input type="hidden" id="pf-gear-src-uid" value="${esc(prefillRecord?.uid || '')}"/>
          <button type="submit" class="pf-btn-primary">保存并开始回本追踪</button>
        </form>`;

      let chosenIcon = 'laptop';
      body.querySelectorAll('[data-gear-icon]').forEach(btn => {
        btn.onclick = () => {
          chosenIcon = btn.dataset.gearIcon;
          body.querySelectorAll('[data-gear-icon]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
        };
      });

      el('pf-gear-form').onsubmit = e => {
        e.preventDefault();
        const name = el('pf-gear-name').value.trim();
        const purchaseCents = parseYuanToCents(el('pf-gear-price').value);
        const purchasedDate = el('pf-gear-date').value;
        const mode = el('pf-gear-mode').value;
        const targetRaw = el('pf-gear-target').value.trim();
        const targetUnitCents = targetRaw ? parseYuanToCents(targetRaw) : null;
        const useCount = Math.max(0, parseInt(el('pf-gear-uses').value || '0', 10) || 0);
        if (!name || !purchaseCents || !purchasedDate) {
          toast('请完整填写装备名称、购入价格与日期');
          return;
        }
        const res = callNative('saveGearItem', JSON.stringify({
          name,
          icon: chosenIcon,
          category: GEAR_ICONS.find(g => g[0] === chosenIcon)?.[2] || '数码装备',
          purchaseCents,
          purchasedDate,
          mode,
          useCount,
          targetUnitCents,
          sourceRecordUid: el('pf-gear-src-uid').value || '',
        }));
        if (!res?.ok) {
          toast(res?.error || '保存装备失败');
          return;
        }
        pfState.gearTab = 'active';
        renderGearDialog(null);
        scheduleSync('assets');
        window.ThemeTwoHome?.refresh();
        toast(`已加入装备库：${name}`);
      };
      return;
    }

    const list = pfState.gearTab === 'active' ? (data.activeItems || []) : (data.retiredItems || []);
    if (!list.length) {
      body.innerHTML = `<p class="sheet-copy" style="text-align:center;padding:24px 10px">${pfState.gearTab === 'active' ? '还没有服役中的大件装备，点右上角「＋ 添装备」消除买大件的当月负罪感吧' : '暂无已退役或二手回血的装备'}</p>`;
      return;
    }

    body.innerHTML = `<div class="pf-list-stack">${list.map(item => {
      const iconMeta = GEAR_ICONS.find(g => g[0] === item.icon) || GEAR_ICONS[0];
      const pct = item.targetProgressPct != null ? Number(item.targetProgressPct) : null;
      return `
        <article class="pf-gear-card" data-gear-uid="${esc(item.uid)}" tabindex="-1">
          <div class="pf-card-top">
            <div class="pf-card-title">
              <i class="fa-solid ${iconMeta[1]}" aria-hidden="true"></i>
              <div>
                <strong>${esc(item.name)}</strong>
                <div style="font-size:11.5px;opacity:0.74">购入 ${fmtYuan(item.purchaseCents)}${item.resaleCents > 0 ? ` · 回血 ${fmtYuan(item.resaleCents)}` : ''} · 已陪伴 ${item.holdingDays} 天${item.useCount > 0 ? ` · 用过 ${item.useCount} 次` : ''}</div>
              </div>
            </div>
            <span class="pf-pill-tag ${item.isPaidOffTarget ? 'pf-tag-mint' : 'pf-tag-peach'}">
              ${fmtYuan(item.primaryUnitCostCents)}${esc(item.unitSuffix)}${item.isPaidOffTarget ? ' · 已回本' : ''}
            </span>
          </div>
          ${pct != null ? `
            <div class="pf-progress-track" title="目标回本进度 ${pct}%">
              <div class="pf-progress-fill" style="width:${pct}%"></div>
            </div>` : ''}
          <div class="pf-record-actions-row">
            ${item.status === 'ACTIVE' ? `
              <button type="button" class="pf-chip-btn" data-gear-use="${esc(item.uid)}">＋ 用过 1 次</button>
              <button type="button" class="pf-chip-btn" data-gear-retire="${esc(item.uid)}" data-gear-name="${esc(item.name)}">退役 / 二手回血</button>
            ` : `
              <button type="button" class="pf-chip-btn" data-gear-reactivate="${esc(item.uid)}">恢复服役</button>
            `}
            <button type="button" class="pf-chip-btn" data-gear-del="${esc(item.uid)}">删除</button>
          </div>
        </article>`;
    }).join('')}</div>`;

    body.querySelectorAll('[data-gear-use]').forEach(btn => {
      btn.onclick = () => checkInGear(btn.dataset.gearUse);
    });

    body.querySelectorAll('[data-gear-retire]').forEach(btn => {
      btn.onclick = () => openGearRetireSheet(btn.dataset.gearRetire, btn.dataset.gearName);
    });

    body.querySelectorAll('[data-gear-reactivate]').forEach(btn => {
      btn.onclick = () => {
        const res = callNative('retireGearItem', JSON.stringify({ uid: btn.dataset.gearReactivate, action: 'REACTIVATE' }));
        if (res?.ok) {
          pfState.gearTab = 'active';
          renderGearDialog(null);
          scheduleSync('assets');
          window.ThemeTwoHome?.refresh();
        }
      };
    });

    body.querySelectorAll('[data-gear-del]').forEach(btn => {
      btn.onclick = () => {
        const res = callNative('deleteGearItem', btn.dataset.gearDel);
        if (res?.ok) {
          renderGearDialog(null);
          scheduleSync('assets');
          window.ThemeTwoHome?.refresh();
          toast('已移除该装备');
        }
      };
    });
  }

  function openGearRetireSheet(uid, name) {
    if (typeof window.showSheet !== 'function') return;
    const dlg = el('pf-gear-dialog');
    if (dlg?.open) dlg.close();

    window.showSheet(
      `退役或二手回血 · ${name}`,
      `<form id="pf-retire-form" class="pf-form-stack" novalidate>
        <label>二手卖出回血金额（元，无回血填 0）
          <input type="text" inputmode="decimal" class="pf-input" id="pf-retire-resale" value="0.00"/>
        </label>
        <label>退役日期
          <input type="date" class="pf-input" id="pf-retire-date" value="${esc(todayIso())}"/>
        </label>
        <label style="flex-direction:row;align-items:center;gap:8px">
          <input type="checkbox" id="pf-retire-record-inc" checked/>
          <span>若有回血金额，同步在账本生成一笔「二手回血」收入账单</span>
        </label>
        <div class="sheet-actions">
          <button type="button" onclick="closeSheet()">取消</button>
          <button type="submit" class="primary">确认退役归档</button>
        </div>
      </form>`,
      'pf-gear-retire',
    );

    el('pf-retire-form').onsubmit = e => {
      e.preventDefault();
      const raw = el('pf-retire-resale').value.trim();
      const resaleCents = (!raw || raw === '0' || raw === '0.0' || raw === '0.00') ? 0 : (parseYuanToCents(raw) ?? -1);
      if (resaleCents < 0) {
        toast('请输入有效的回血金额');
        return;
      }
      const res = callNative('retireGearItem', JSON.stringify({
        uid,
        action: 'RETIRE',
        resaleCents,
        retiredDate: el('pf-retire-date').value || todayIso(),
        recordIncome: Boolean(el('pf-retire-record-inc').checked),
      }));
      if (!res?.ok) {
        toast(res?.error || '归档失败');
        return;
      }
      window.closeSheet?.(false);
      window.refresh?.(true);
      openGearDialog('retired');
      scheduleSync('assets');
      toast(resaleCents > 0 ? `已退役并冲减回血 ${fmtYuan(resaleCents)}` : '已标记退役归档');
    };
  }

  // ---------------------------------------------------------------------------
  // 4B. Social IOU & Chinese Gift Ledger Dialog (借垫款 & 人情份子钱往来簿)
  // ---------------------------------------------------------------------------
  function ensureSocialDialog() {
    let dlg = el('pf-social-dialog');
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.id = 'pf-social-dialog';
    dlg.className = 'pf-dialog';
    dlg.setAttribute('aria-labelledby', 'pf-social-title');
    dlg.innerHTML = `
      <header class="pf-dlg-header">
        <button type="button" class="pf-close-btn" id="pf-social-close" aria-label="关闭"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
        <h2 id="pf-social-title">亲友借垫款 & 人情往来簿</h2>
        <button type="button" class="pf-chip-btn is-active" id="pf-social-add-btn">＋ 记一笔</button>
      </header>
      <div class="pf-seg-bar" role="tablist">
        <button type="button" class="pf-seg-btn" role="tab" data-social-tab="iou" aria-selected="true">借垫款核销池</button>
        <button type="button" class="pf-seg-btn" role="tab" data-social-tab="gift" aria-selected="false">人情份子钱簿</button>
      </div>
      <div id="pf-social-body"></div>`;
    document.body.appendChild(dlg);

    el('pf-social-close').onclick = () => dlg.close();
    dlg.querySelectorAll('[data-social-tab]').forEach(btn => {
      btn.onclick = () => {
        pfState.socialTab = btn.dataset.socialTab;
        renderSocialDialog(false, null);
      };
    });
    el('pf-social-add-btn').onclick = () => renderSocialDialog(true, null);
    return dlg;
  }

  function openSocialDialog(tab = 'iou', prefillRecord = null, showForm = false) {
    if (window.ThemeTwoSocialLedger && el('social-ledger')) {
      return window.ThemeTwoSocialLedger.open(tab, prefillRecord, showForm);
    }
    const dlg = ensureSocialDialog();
    pfState.socialTab = tab;
    if (renderSocialDialog(showForm || Boolean(prefillRecord), prefillRecord) === false) return false;
    if (!dlg.open) dlg.showModal();
    return true;
  }

  function openHomeIou(uid) {
    if (window.ThemeTwoSocialLedger && el('social-ledger')) {
      return window.ThemeTwoSocialLedger.focusIou(uid);
    }
    if (!openSocialDialog('iou')) return;
    focusHomeObject(el('pf-social-dialog'), `[data-iou-uid="${CSS.escape(uid)}"]`, '该笔往来已结清或不存在');
  }

  function settleHomeIou(uid) {
    if (Boolean(window.LedgerThemes?.isExtended?.()) && window.ThemeTwoSocialLedger && el('social-ledger')) {
      return window.ThemeTwoSocialLedger.focusIou(uid);
    }
    const data = callNative('socialLedgerOverview');
    if (!data?.ok) { toast(data?.error || '读取借还记录失败'); return; }
    const item = data.iou.openItems.find(row => row.uid === uid);
    if (!item) { window.ThemeTwoHome?.refresh(); window.ThemeTwoSocialLedger?.refresh?.(); toast('该笔往来已结清或不存在'); return; }
    const action = item.kind === 'LENT' && item.scene === '押金待退' ? '退还' : item.kind === 'LENT' ? '收回' : '还款';
    window.showSheet(`确认${action}`, `<form id="pf-iou-repay-form" class="pf-form-stack" novalidate>
      <p class="sheet-copy">${esc(item.counterparty)} · ${esc(item.scene)} · 待结 ${fmtYuan(item.remainingCents)}</p>
      <label>本次${action}金额（元）<input class="pf-input" name="amount" type="text" inputmode="decimal" autocomplete="off" value="${(item.remainingCents / 100).toFixed(2)}" required/></label>
      <p id="pf-iou-repay-error" class="account-field-error" role="alert"></p>
      <div class="sheet-actions"><button type="button" id="pf-iou-repay-cancel">取消</button><button type="submit" class="primary">确认${action}</button></div>
    </form>`, 'pf-iou-repay');
    el('pf-iou-repay-cancel').onclick = () => window.closeSheet();
    el('pf-iou-repay-form').onsubmit = event => {
      event.preventDefault();
      const field = event.currentTarget.elements.amount;
      const amountCents = parseYuanToCents(field.value);
      const error = el('pf-iou-repay-error');
      if (!amountCents || amountCents > item.remainingCents) {
        error.textContent = `金额须在 ¥0.01 至 ${fmtYuan(item.remainingCents)} 之间`;
        field.focus();
        return;
      }
      const res = callNative('repaySocialIou', JSON.stringify({ uid, amountCents }));
      if (!res?.ok) { error.textContent = res?.error || '核销失败'; return; }
      window.closeSheet(false);
      if (el('pf-social-dialog')?.open) renderSocialDialog(false, null);
      window.ThemeTwoSocialLedger?.refresh?.();
      scheduleSync('assets');
      window.ThemeTwoHome?.refresh();
      toast(res.isSettled ? '已全部结清' : `已核销 ${fmtYuan(amountCents)}，剩余 ${fmtYuan(res.remainingCents)}`);
    };
  }

  function renderSocialDialog(showForm = false, prefillRecord = null) {
    const dlg = el('pf-social-dialog');
    if (!dlg) return;
    dlg.querySelectorAll('[data-social-tab]').forEach(btn => {
      btn.setAttribute('aria-selected', String(btn.dataset.socialTab === pfState.socialTab));
    });

    const data = callNative('socialLedgerOverview');
    if (!data?.ok) { toast(data?.error || '读取借还与礼金失败'); return false; }
    const body = el('pf-social-body');

    if (pfState.socialTab === 'iou') {
      const iou = data.iou || {};
      const defAmt = prefillRecord?.amountCents ? (prefillRecord.amountCents / 100).toFixed(2) : '';
      const defNote = prefillRecord ? `${prefillRecord.merchant || ''} ${prefillRecord.note || ''}`.trim() : '';

      const formHtml = showForm ? `
        <form id="pf-iou-form" class="pf-gear-card" novalidate>
          <strong>登记亲友借垫往来</strong>
          <div class="pf-form-grid">
            <label>对方姓名/称呼
              <input type="text" class="pf-input" id="pf-iou-who" maxlength="36" placeholder="如：同事小李" required/>
            </label>
            <label>金额（元）
              <input type="text" inputmode="decimal" class="pf-input" id="pf-iou-amt" value="${esc(defAmt)}" placeholder="0.00" required/>
            </label>
          </div>
          <div class="pf-form-grid">
            <label>往来方向
              <select class="pf-select" id="pf-iou-kind">
                <option value="LENT">别人欠我（垫付/借出）</option>
                <option value="BORROWED">我欠别人（借入/待还）</option>
              </select>
            </label>
            <label>场景标签
              <select class="pf-select" id="pf-iou-scene">
                ${IOU_SCENES.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('')}
              </select>
            </label>
          </div>
          <label>备注说明
            <input type="text" class="pf-input" id="pf-iou-note" maxlength="160" value="${esc(defNote)}" placeholder="如：帮忙代买咖啡 / 周转"/>
          </label>
          ${prefillRecord ? `
            <label style="flex-direction:row;align-items:center;gap:8px;font-size:12.5px">
              <input type="checkbox" id="pf-iou-excl-budget" checked/>
              <span>将该笔原支出设为「不计入本人月度预算」（避免虚增本人消费）</span>
            </label>` : ''}
          <div class="pf-record-actions-row">
            <button type="button" class="pf-btn-secondary" id="pf-iou-cancel">收起</button>
            <button type="submit" class="pf-btn-primary">保存往来</button>
          </div>
        </form>` : '';

      const openList = iou.openItems || [];
      const settledList = (iou.settledItems || []).slice(0, 6);

      body.innerHTML = `
        <div class="pf-hero-summary">
          <div>
            <small>待他人归还（应收）</small>
            <div style="font-size:18px;font-weight:780;margin-top:2px">${fmtYuan(iou.receivableCents || 0)}</div>
          </div>
          <div style="text-align:right">
            <small>待归还他人（应付）</small>
            <div style="font-size:16px;font-weight:740;margin-top:2px">${fmtYuan(iou.payableCents || 0)}</div>
          </div>
        </div>
        <div class="pf-list-stack">
          ${formHtml}
          ${openList.map(item => `
            <article class="pf-social-card" data-iou-uid="${esc(item.uid)}" tabindex="-1">
              <div class="pf-card-top">
                <div>
                  <span class="pf-pill-tag ${item.kind === 'LENT' ? 'pf-tag-mint' : 'pf-tag-butter'}">${item.kind === 'LENT' ? '应收' : '应付'} · ${esc(item.scene)}</span>
                  <strong style="margin-left:6px">${esc(item.counterparty)}</strong>
                  ${item.note ? `<div style="font-size:12px;opacity:0.75;margin-top:4px">${esc(item.note)}</div>` : ''}
                </div>
                <div style="text-align:right">
                  <strong>待结 ${fmtYuan(item.remainingCents)}</strong>
                  ${item.repaidCents > 0 ? `<div style="font-size:11px;opacity:0.72">本金 ${fmtYuan(item.principalCents)} · 已结 ${fmtYuan(item.repaidCents)}</div>` : ''}
                </div>
              </div>
              <div class="pf-record-actions-row">
                <button type="button" class="pf-chip-btn is-active" data-iou-settle-all="${esc(item.uid)}">一键结清</button>
                <button type="button" class="pf-chip-btn" data-iou-part="${esc(item.uid)}">部分收回/还款</button>
                <button type="button" class="pf-chip-btn" data-iou-del="${esc(item.uid)}">删除</button>
              </div>
            </article>`).join('')}
          ${!openList.length && !showForm ? '<p class="sheet-copy" style="text-align:center;padding:20px 8px">当前没有未结清的亲友垫付或借款</p>' : ''}
          ${settledList.length ? `<small style="opacity:0.7;margin-top:6px">最近已结清（${settledList.length} 笔）</small>` : ''}
          ${settledList.map(item => `
            <div class="pf-split-sib-btn">
              <span>✓ ${esc(item.counterparty)} · ${esc(item.scene)}</span>
              <span>已结清 ${fmtYuan(item.principalCents)}</span>
            </div>`).join('')}
        </div>`;

      el('pf-iou-cancel')?.addEventListener('click', () => renderSocialDialog(false, null));
      el('pf-iou-form')?.addEventListener('submit', e => {
        e.preventDefault();
        const counterparty = el('pf-iou-who').value.trim();
        const principalCents = parseYuanToCents(el('pf-iou-amt').value);
        if (!counterparty || !principalCents) {
          toast('请填写对方称呼与有效金额');
          return;
        }
        const res = callNative('saveSocialIou', JSON.stringify({
          counterparty,
          kind: el('pf-iou-kind').value,
          scene: el('pf-iou-scene').value,
          principalCents,
          note: el('pf-iou-note').value.trim(),
          sourceRecordUid: prefillRecord?.uid || '',
          excludeSourceFromBudget: Boolean(el('pf-iou-excl-budget')?.checked ?? true),
        }));
        if (!res?.ok) {
          toast(res?.error || '保存失败');
          return;
        }
        window.refresh?.(true);
        renderSocialDialog(false, null);
        scheduleSync('all');
        toast(`已记入往来：${counterparty} ${fmtYuan(principalCents)}`);
      });

      body.querySelectorAll('[data-iou-settle-all]').forEach(btn => {
        btn.onclick = () => {
          const res = callNative('repaySocialIou', JSON.stringify({ uid: btn.dataset.iouSettleAll, settleAll: true }));
          if (res?.ok) {
            renderSocialDialog(false, null);
            scheduleSync('assets');
            window.ThemeTwoHome?.refresh();
            toast('该笔借垫已全额结清');
          }
        };
      });

      body.querySelectorAll('[data-iou-part]').forEach(btn => {
        btn.onclick = () => settleHomeIou(btn.dataset.iouPart);
      });

      body.querySelectorAll('[data-iou-del]').forEach(btn => {
        btn.onclick = () => {
          if (callNative('deleteSocialIou', btn.dataset.iouDel)?.ok) {
            renderSocialDialog(false, null);
            scheduleSync('assets');
            window.ThemeTwoHome?.refresh();
          }
        };
      });
      return;
    }

    // Gift Ledger Tab (人情份子钱往来簿)
    const gifts = data.gifts || {};
    const defGiftAmt = prefillRecord?.amountCents ? (prefillRecord.amountCents / 100).toFixed(2) : '';
    const defGiftDir = prefillRecord?.direction === 'INCOME' ? 'RECEIVED' : 'SENT';
    const defGiftDate = prefillRecord?.occurredAt && typeof window.localTime === 'function'
      ? window.localTime(prefillRecord.occurredAt).slice(0, 10)
      : todayIso();

    const giftFormHtml = showForm ? `
      <form id="pf-gift-form" class="pf-gear-card" novalidate>
        <strong>登记人情份子钱往来</strong>
        <div class="pf-form-grid">
          <label>亲友姓名
            <input type="text" class="pf-input" id="pf-gift-who" maxlength="36" placeholder="如：张伟 / 表姐" required/>
          </label>
          <label>礼金金额（元）
            <input type="text" inputmode="decimal" class="pf-input" id="pf-gift-amt" value="${esc(defGiftAmt)}" placeholder="800" required/>
          </label>
        </div>
        <div class="pf-form-grid">
          <label>送礼 / 收礼
            <select class="pf-select" id="pf-gift-dir">
              <option value="SENT"${defGiftDir === 'SENT' ? ' selected' : ''}>送出随礼（我去随份子）</option>
              <option value="RECEIVED"${defGiftDir === 'RECEIVED' ? ' selected' : ''}>收到回礼（亲友随礼给我）</option>
            </select>
          </label>
          <label>喜事/事由
            <select class="pf-select" id="pf-gift-event">
              ${GIFT_EVENTS.map(ev => `<option value="${esc(ev)}">${esc(ev)}</option>`).join('')}
            </select>
          </label>
        </div>
        <div class="pf-form-grid">
          <label>日期
            <input type="date" class="pf-input" id="pf-gift-date" value="${esc(defGiftDate)}" required/>
          </label>
          <label>备注（选填）
            <input type="text" class="pf-input" id="pf-gift-note" maxlength="120" value="${esc(prefillRecord?.note || '')}" placeholder="如：万豪酒店婚宴"/>
          </label>
        </div>
        <div class="pf-record-actions-row">
          <button type="button" class="pf-btn-secondary" id="pf-gift-cancel">收起</button>
          <button type="submit" class="pf-btn-primary">保存人情档案</button>
        </div>
      </form>` : '';

    const contacts = gifts.contacts || [];
    const allGiftRows = gifts.records || [];

    body.innerHTML = `
      <div class="pf-hero-summary">
        <div>
          <small>累计随礼送出 ${fmtYuan(gifts.sentTotalCents || 0)}</small>
          <div style="font-size:17px;font-weight:780;margin-top:2px">累计收到回礼 ${fmtYuan(gifts.receivedTotalCents || 0)}</div>
        </div>
        <span class="pf-pill-tag pf-tag-peach">共 ${contacts.length} 位亲友</span>
      </div>
      <div class="pf-list-stack">
        ${giftFormHtml}
        ${contacts.map(c => {
          const net = Number(c.netBalanceCents || 0);
          const badgeCls = net > 0 ? 'pf-tag-mint' : net < 0 ? 'pf-tag-peach' : 'pf-tag-sky';
          const badgeTxt = net > 0 ? `我净送出 ${fmtYuan(net)}` : net < 0 ? `待还人情 ${fmtYuan(Math.abs(net))}` : '礼尚往来两清';
          const expanded = pfState.expandedGiftContact === c.contactName;
          const historyRows = expanded ? allGiftRows.filter(r => r.contactName === c.contactName) : [];
          return `
            <article class="pf-social-card">
              <div class="pf-card-top" style="cursor:pointer" data-gift-toggle="${esc(c.contactName)}">
                <div>
                  <strong>${esc(c.contactName)}</strong>
                  <div style="font-size:11.5px;opacity:0.75;margin-top:2px">送出 ${fmtYuan(c.sentTotalCents)} · 收回 ${fmtYuan(c.receivedTotalCents)} · 共 ${c.eventCount} 次</div>
                </div>
                <span class="pf-pill-tag ${badgeCls}">${esc(badgeTxt)} ${expanded ? '▴' : '▾'}</span>
              </div>
              ${expanded ? `
                <div class="pf-split-siblings">
                  ${historyRows.map(r => `
                    <div class="pf-split-sib-btn">
                      <span>${esc(r.occurredDate)} · ${r.direction === 'SENT' ? '送礼' : '收礼'} · ${esc(r.eventType)}${r.note ? ` (${esc(r.note)})` : ''}</span>
                      <span>
                        <b>${r.direction === 'SENT' ? '-' : '+'}${fmtYuan(r.amountCents)}</b>
                        <button type="button" class="pf-split-del-btn" style="margin-left:6px;width:26px;height:26px;min-width:26px" data-gift-del="${esc(r.uid)}" title="删除">×</button>
                      </span>
                    </div>`).join('')}
                </div>` : ''}
            </article>`;
        }).join('')}
        ${!contacts.length && !showForm ? '<p class="sheet-copy" style="text-align:center;padding:20px 8px">还没有人情往来档案，结婚/满月/乔迁随礼记一笔，日后还礼心里有数</p>' : ''}
      </div>`;

    el('pf-gift-cancel')?.addEventListener('click', () => renderSocialDialog(false, null));
    el('pf-gift-form')?.addEventListener('submit', e => {
      e.preventDefault();
      const contactName = el('pf-gift-who').value.trim();
      const amountCents = parseYuanToCents(el('pf-gift-amt').value);
      if (!contactName || !amountCents) {
        toast('请填写亲友姓名与有效礼金金额');
        return;
      }
      const res = callNative('saveSocialGift', JSON.stringify({
        contactName,
        direction: el('pf-gift-dir').value,
        eventType: el('pf-gift-event').value,
        amountCents,
        occurredDate: el('pf-gift-date').value || todayIso(),
        note: el('pf-gift-note').value.trim(),
        sourceRecordUid: prefillRecord?.uid || '',
      }));
      if (!res?.ok) {
        toast(res?.error || '保存失败');
        return;
      }
      pfState.expandedGiftContact = contactName;
      renderSocialDialog(false, null);
      scheduleSync('assets');
      toast(`已归入 ${contactName} 的人情往来档案`);
    });

    body.querySelectorAll('[data-gift-toggle]').forEach(row => {
      row.onclick = () => {
        const who = row.dataset.giftToggle;
        pfState.expandedGiftContact = pfState.expandedGiftContact === who ? '' : who;
        renderSocialDialog(false, null);
      };
    });

    body.querySelectorAll('[data-gift-del]').forEach(btn => {
      btn.onclick = e => {
        e.stopPropagation();
        if (callNative('deleteSocialGift', btn.dataset.giftDel)?.ok) {
          renderSocialDialog(false, null);
          scheduleSync('assets');
        }
      };
    });
  }

  // ===========================================================================
  // 5. Offline System Voice Quick Entry (系统离线语音按住说速记)
  // ===========================================================================
  function mountVoiceEntryButtons() {
    const existingVoiceBtn = el('pf-manual-voice-btn');
    if (existingVoiceBtn) {
      if (!existingVoiceBtn._pfBound) {
        existingVoiceBtn._pfBound = true;
        existingVoiceBtn.onclick = () => triggerOfflineVoice('manual');
      }
    } else {
      const manualPanel = el('manual-panel');
      const quickBar = el('manual-quick-bar');
      if (manualPanel && !manualPanel.hidden && quickBar && !el('pf-manual-voice-btn')) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'pf-manual-voice-btn';
        btn.className = 'pf-voice-btn';
        btn.innerHTML = `<i class="fa-solid fa-microphone" aria-hidden="true"></i><span>语音速记</span>`;
        btn.onclick = () => triggerOfflineVoice('manual');
        quickBar.prepend(btn);
      }
    }

    const smartBtn = el('pf-smart-voice-btn');
    if (smartBtn && !smartBtn._pfBound) {
      smartBtn._pfBound = true;
      smartBtn.onclick = () => triggerOfflineVoice('smart');
    }
  }

  function triggerOfflineVoice(target) {
    const isThemeTwo = Boolean(window.LedgerThemes?.isExtended?.());
    if (isThemeTwo && target === 'manual' && window.ThemeTwoSmartEntry?.open && el('smart-entry')) {
      window.ThemeTwoSmartEntry.open({ tab: 'smart', noAutoFocus: true });
      target = 'smart';
    }
    const b = bridge();
    if (!b || typeof b.startOfflineVoiceEntry !== 'function') {
      window.NextGenGrowth?.openSmartEntryDialog?.('smart', '', { noAutoFocus: false });
      toast('请在 Android 手机端调用系统离线语音速记');
      return;
    }
    const res = callNative('startOfflineVoiceEntry', target);
    if (!res?.ok) {
      window.NextGenGrowth?.openSmartEntryDialog?.('smart', '', { noAutoFocus: false });
      toast(res?.error || '无法启动系统离线语音识别');
    }
  }

  function onVoiceResult(payload) {
    if (!payload || payload.cancelled) return;
    if (!payload.ok) {
      toast(payload.error || '未识别到语音内容');
      return;
    }
    const transcript = String(payload.transcript || '').trim();
    if (!transcript) return;

    const isThemeTwo = Boolean(window.LedgerThemes?.isExtended?.());
    if (isThemeTwo && window.ThemeTwoSmartEntry?.open && el('smart-entry')) {
      window.ThemeTwoSmartEntry.open({ tab: 'smart', prefillText: transcript, fromVoice: true, noAutoFocus: true });
      const count = Number(payload.parsed?.entryCount || 0);
      toast(count > 1 ? `已语音识别 ${count} 笔：「${transcript}」` : `已语音识别：「${transcript}」`);
      return;
    }

    window.NextGenGrowth?.openSmartEntryDialog?.('smart', transcript);
    setTimeout(() => {
      mountVoiceEntryButtons();
      const input = el('smart-entry-input');
      if (input) {
        if (input.value !== transcript) {
          input.value = transcript;
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
        input.focus();
      }
      const count = Number(payload.parsed?.entryCount || 0);
      toast(count > 1 ? `已语音识别 ${count} 笔：「${transcript}」` : `已语音识别：「${transcript}」`);
    }, 40);
  }

  // ===========================================================================
  // 6. Boot & Event-Driven Lifecycle (Zero Monkey-Patches)
  // ===========================================================================
  function boot() {
    document.addEventListener(
      'click',
      e => {
        const recTrigger = e.target.closest?.('[data-record], [data-pending], [data-home-bill], [data-category-record], [data-stats-record]');
        if (recTrigger) {
          const rid = Number(
            recTrigger.dataset.record ||
              recTrigger.dataset.pending ||
              recTrigger.dataset.homeBill ||
              recTrigger.dataset.categoryRecord ||
              recTrigger.dataset.statsRecord,
          );
          if (rid > 0) pfState.activeRecordId = rid;
        }
      },
      true,
    );

    const bus = window.LedgerLifecycle;
    if (bus) {
      bus.on('page', ({ id } = {}) => {
        if (id === 'home') scheduleSync('budget');
        else if (id === 'stats' || id === 'trend') scheduleSync('stats');
        else if (id === 'assets') scheduleSync('assets');
        else if (id === 'manual') scheduleSync('manual');
      });
      bus.on('render', ({ page: p } = {}) => {
        scheduleSync('budget');
        if (p === 'assets') scheduleSync('assets');
      });
      bus.on('stats', () => scheduleSync('stats'));
      bus.on('assets', () => scheduleSync('assets'));
      bus.on('record', () => scheduleSync('record'));
      bus.on('manual', () => scheduleSync('manual'));
      bus.on('bars', () => {
        scheduleSync('budget');
        scheduleSync('assets');
      });
      bus.on('sheet', ({ action } = {}) => {
        if (action === 'close') scheduleSync('record');
      });
      bus.on('refresh', () => scheduleSync('all'));
    }

    const recPanel = el('record-panel');
    if (recPanel) {
      new MutationObserver(() => {
        if (!pfState.applying) scheduleSync('record');
      }).observe(recPanel, { attributes: true, attributeFilter: ['class', 'hidden'] });
    }

    scheduleSync('all');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    queueMicrotask(boot);
  }

  window.PersonalFinanceSuite = {
    openSplitBillSheet,
    onSplitOcrResult,
    openCalendarDialog,
    openGearDialog,
    openSocialDialog,
    openHomeGear,
    checkInGear,
    openHomeIou,
    settleHomeIou,
    triggerOfflineVoice,
    onVoiceResult,
    syncAll: () => scheduleSync('all'),
  };
})();
