'use strict';

function themeTwoReimbursementsPage(assets) {
  const backIcon = `<svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg>`;
  const plusIcon = `<svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#plus"/></svg>`;
  return `
  <section id="reimbursements" class="screen app reimbursements-page" aria-labelledby="reimbursements-title">
    <header class="rb-header">
      <button type="button" id="reimbursements-back" class="rb-back-btn" aria-label="返回">${backIcon}</button>
      <h1 id="reimbursements-title" tabindex="-1">报销垫付</h1>
      <div class="rb-header-side">
        <button type="button" id="reimbursements-quick-add" class="rb-add-pill">${plusIcon}<span>记垫付</span></button>
      </div>
    </header>
    <div id="reimbursements-body" class="rb-body"></div>
    <div id="reimbursements-undo" class="rb-undo-toast" hidden></div>
    <div id="reimbursements-dock" class="rb-dock" hidden></div>
  </section>`;
}

window.ThemeTwoReimbursements = (() => {
  const PICK_FILTERS = [
    { id: 'all', label: '全部支出', pattern: null },
    { id: 'screenshot', label: '仅含原图', pattern: null },
    { id: 'transit', label: '交通', pattern: /交通|打车|地铁|高铁|火车|出行|停车|高速|飞机|滴滴|网约车|公交/ },
    { id: 'food', label: '餐饮', pattern: /餐饮|外卖|咖啡|奶茶|招待|聚餐|饭店|火锅|早餐|午餐|晚餐/ },
    { id: 'travel', label: '差旅', pattern: /住宿|酒店|宾馆|民宿|机票|景点|旅行|出差|差旅|门票|签证/ },
  ];
  const NOTE_PRESETS = ['差旅报销到账', '日常办公报销', '项目垫付结清', '本月统一报销'];
  const TAG_REGEX = /#([^\s#,，;；/、#]{1,20})/g;

  const ui = {
    tab: 'pending', // pending | settled | pick
    bookScope: 'all', // all | current
    sortMode: 'time', // time | tag | amount
    missingProofOnly: false,
    pickQuery: '',
    pickFilter: 'all',
    selectedIds: new Set(),
    selectionInitialized: false,
    returnPage: 'home',
    returnTriggerSelector: '',
    returnRecord: null,
    poolData: null,
    poolError: '',
    pickData: null,
    pickError: '',
    lastExportIds: [],
    lastSettleUndo: null, // { settlementUid, count, actualCents, expiresAt }
    attachmentRev: 0,
  };

  let pickSearchTimer = 0;
  let pickComposing = false;
  let settleUndoTimer = 0;
  let attachReqSeq = 0;

  function el(id) { return document.getElementById(id); }
  function assetsRoot() { return window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/'; }

  function esc(val) {
    if (typeof window.escapeText === 'function') return window.escapeText(val);
    return String(val ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function fmtMoney(cents) {
    const abs = Math.abs(Number(cents || 0));
    if (typeof window.money === 'function') return window.money(abs);
    return (abs / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function fmtSplitYuanHtml(cents) {
    const full = fmtMoney(cents);
    const dot = full.indexOf('.');
    const intPart = dot >= 0 ? full.slice(0, dot) : full;
    const decPart = dot >= 0 ? full.slice(dot) : '';
    return `<span class="rb-fig-sym">¥</span><span class="rb-fig-int">${esc(intPart)}</span>${decPart ? `<span class="rb-fig-dec">${esc(decPart)}</span>` : ''}`;
  }

  function fmtLocalDate(ms) {
    if (!ms) return '';
    if (typeof window.localTime === 'function') return window.localTime(Number(ms)).slice(0, 10);
    const d = new Date(Number(ms));
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function fmtRowDate(ms) {
    const full = fmtLocalDate(ms);
    if (!full) return '';
    const thisYear = currentMonthKey().slice(0, 4);
    return full.startsWith(thisYear + '-') ? full.slice(5) : full;
  }

  function currentMonthKey() {
    if (typeof window.localMonth === 'function') return window.localMonth(Date.now());
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  function monthHeading(ym) {
    if (!/^\d{4}-\d{2}$/.test(ym)) return '近期账单';
    return `${Number(ym.slice(0, 4))}年${Number(ym.slice(5, 7))}月`;
  }

  function extractItemTags(item) {
    if (Array.isArray(item?.tags) && item.tags.length) {
      return item.tags.map(t => String(t || '').trim()).filter(Boolean);
    }
    const note = String(item?.note || '');
    const out = [];
    const seen = new Set();
    TAG_REGEX.lastIndex = 0;
    let m;
    while ((m = TAG_REGEX.exec(note)) !== null) {
      const clean = m[1].trim();
      const key = clean.toLowerCase();
      if (clean && !seen.has(key)) {
        seen.add(key);
        out.push(clean);
      }
    }
    return out;
  }

  function hasAnyPendingTags(items) {
    return (items || []).some(i => extractItemTags(i).length > 0);
  }

  function waitDaysSince(ms) {
    const t = Number(ms || 0);
    if (!(t > 0)) return 0;
    const d1 = new Date(t);
    const d2 = new Date();
    const day1 = Date.UTC(d1.getFullYear(), d1.getMonth(), d1.getDate());
    const day2 = Date.UTC(d2.getFullYear(), d2.getMonth(), d2.getDate());
    return Math.max(0, Math.round((day2 - day1) / 86_400_000));
  }

  function categorySticker(item) {
    if (typeof ThemeTwoCategoryIcons !== 'undefined' && typeof ThemeTwoCategoryIcons.billArt === 'function') {
      return ThemeTwoCategoryIcons.billArt(item, item.category || '其他', 'EXPENSE');
    }
    return `<img class="category-image" src="${assetsRoot()}category-icons/other.png" alt="" decoding="async" draggable="false">`;
  }

  function chevronSvg() {
    return `<svg class="budget-icon rb-row-chevron" aria-hidden="true"><use href="${assetsRoot()}budget-icons.svg#chevron-right"/></svg>`;
  }

  function checkMarkSvg() {
    return `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.2 8.4 6.5 11.6 12.8 4.7"/></svg>`;
  }

  function rememberTriggerSelector(trigger) {
    if (!trigger || !(trigger instanceof Element)) return '';
    if (trigger.id) return `#${CSS.escape(trigger.id)}`;
    if (trigger.dataset?.service) return `[data-service="${CSS.escape(trigger.dataset.service)}"]`;
    if (trigger.dataset?.hubTask) return `[data-hub-task="${CSS.escape(trigger.dataset.hubTask)}"]`;
    return '';
  }

  function bindChrome() {
    const backBtn = el('reimbursements-back');
    const addBtn = el('reimbursements-quick-add');
    if (backBtn && !backBtn._rbBound) {
      backBtn._rbBound = true;
      backBtn.onclick = () => back();
    }
    if (addBtn && !addBtn._rbBound) {
      addBtn._rbBound = true;
      addBtn.onclick = () => openQuickReimburseManual();
    }
  }

  function openQuickReimburseManual() {
    if (typeof window.beginManual !== 'function') {
      window.notify?.('请在主页使用快速记账');
      return;
    }
    window.beginManual(true);
    const toggle = el('manual-reimburse-toggle');
    if (toggle && toggle.getAttribute('aria-pressed') !== 'true') {
      toggle.click();
    }
  }

  function chooseDefaultSelection(items) {
    const unsubmitted = items.filter(i => !i.submittedAt);
    if (unsubmitted.length > 0) {
      return new Set(unsubmitted.map(i => Number(i.id)));
    }
    return new Set(items.map(i => Number(i.id)));
  }

  function readPool(resetSelection = false) {
    const b = window.LedgerNative;
    if (!b || (typeof b.reimbursementPoolScoped !== 'function' && typeof b.reimbursementPool !== 'function')) {
      ui.poolData = null;
      ui.poolError = '请在 Android 应用中使用待报销服务';
      return false;
    }
    try {
      const raw = typeof b.reimbursementPoolScoped === 'function'
        ? b.reimbursementPoolScoped(ui.bookScope)
        : b.reimbursementPool();
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.ok) {
        ui.poolData = null;
        ui.poolError = parsed?.error || '待报销数据读取失败';
        return false;
      }
      const prevIds = Array.isArray(ui.poolData?.items)
        ? new Set(ui.poolData.items.map(i => Number(i.id)))
        : null;
      ui.poolData = parsed;
      ui.poolError = '';
      const items = Array.isArray(parsed.items) ? parsed.items : [];
      const validIds = new Set(items.map(i => Number(i.id)));
      if (resetSelection || !ui.selectionInitialized) {
        ui.selectedIds = chooseDefaultSelection(items);
        ui.selectionInitialized = true;
      } else {
        for (const id of [...ui.selectedIds]) {
          if (!validIds.has(id)) ui.selectedIds.delete(id);
        }
        if (prevIds) {
          for (const item of items) {
            const id = Number(item.id);
            if (!prevIds.has(id) && !item.submittedAt) ui.selectedIds.add(id);
          }
        }
      }
      if (ui.sortMode === 'tag' && !hasAnyPendingTags(items)) {
        ui.sortMode = 'time';
      }
      return true;
    } catch (_) {
      ui.poolData = null;
      ui.poolError = '待报销数据读取失败，请重试';
      return false;
    }
  }

  function readAutoReimburseRules() {
    const b = window.LedgerNative;
    if (!b || typeof b.merchantCategoryRules !== 'function') return [];
    try {
      const res = JSON.parse(b.merchantCategoryRules());
      if (!res?.ok || !Array.isArray(res.rules)) return [];
      return res.rules.filter(r => r && r.autoReimburse);
    } catch (_) {
      return [];
    }
  }

  function loadPickCandidates() {
    const b = window.LedgerNative;
    if (!b || typeof b.advancedSearchBills !== 'function') {
      ui.pickData = null;
      ui.pickError = '请在 Android 应用中检索可挑入账单';
      return;
    }
    try {
      const payload = {
        query: ui.pickQuery.trim(),
        allBooks: ui.bookScope !== 'current',
        direction: 'EXPENSE',
        onlyWithScreenshot: ui.pickFilter === 'screenshot',
        limit: 120,
        offset: 0,
      };
      const parsed = JSON.parse(b.advancedSearchBills(JSON.stringify(payload)));
      if (!parsed?.ok) {
        ui.pickData = null;
        ui.pickError = parsed?.error || '账单检索失败';
        return;
      }
      const chip = PICK_FILTERS.find(f => f.id === ui.pickFilter);
      const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
      const filtered = rawItems.filter(item => {
        if (!item || item.reimburseStatus !== 'NONE' || Number(item.amountCents || 0) <= 0) return false;
        if (chip?.pattern) {
          const hay = `${item.category || ''} ${item.merchant || ''} ${item.note || ''}`;
          return chip.pattern.test(hay);
        }
        return true;
      });
      ui.pickData = filtered;
      ui.pickError = '';
    } catch (_) {
      ui.pickData = null;
      ui.pickError = '账单检索失败，请重试';
    }
  }

  function findItemById(id) {
    const target = Number(id);
    const pending = Array.isArray(ui.poolData?.items) ? ui.poolData.items : [];
    const settled = Array.isArray(ui.poolData?.settledItems) ? ui.poolData.settledItems : [];
    const picked = Array.isArray(ui.pickData) ? ui.pickData : [];
    return pending.find(i => Number(i.id) === target)
      || settled.find(i => Number(i.id) === target)
      || picked.find(i => Number(i.id) === target)
      || null;
  }

  function openBillDetail(id, trigger) {
    const rid = Number(id);
    if (!(rid > 0) || typeof window.openRecord !== 'function') return;
    const item = findItemById(rid);
    const summary = item ? {
      ...item,
      direction: 'EXPENSE',
      state: 'POSTED',
      reimburseStatus: item.reimburseStatus || (ui.tab === 'settled' ? 'REIMBURSED' : ui.tab === 'pick' ? 'NONE' : 'PENDING'),
    } : undefined;
    window.openRecord(rid, { trigger, summary });
  }

  function sortItems(list) {
    const copy = [...list];
    if (ui.sortMode === 'amount') {
      copy.sort((a, b) => Number(b.amountCents || 0) - Number(a.amountCents || 0) || Number(b.occurredAt || 0) - Number(a.occurredAt || 0));
    } else {
      copy.sort((a, b) => Number(b.occurredAt || 0) - Number(a.occurredAt || 0) || Number(b.id || 0) - Number(a.id || 0));
    }
    return copy;
  }

  function visiblePendingItems() {
    const all = Array.isArray(ui.poolData?.items) ? [...ui.poolData.items] : [];
    const filtered = ui.missingProofOnly ? all.filter(i => !i.hasScreenshot) : all;
    return sortItems(filtered);
  }

  function buildFolioHtml(data) {
    const assets = assetsRoot();
    const pendingItems = Array.isArray(data.items) ? data.items : [];
    const pendingCount = Number(data.pendingCount ?? pendingItems.length);
    const pendingCents = Number(data.pendingAmountCents || 0);
    const submittedCount = Number(data.submittedCount ?? pendingItems.filter(i => i.submittedAt).length);
    const settledMonthCount = Number(data.settledMonthCount || 0);
    const settledMonthCents = Number(data.settledMonthAmountCents || 0);
    const settledTotalCount = Number(data.settledTotalCount ?? settledMonthCount);
    const settledTotalCents = Number(data.settledTotalAmountCents ?? settledMonthCents);

    const nowYm = currentMonthKey();
    const crossMonthCount = pendingItems.filter(i => fmtLocalDate(i.occurredAt).slice(0, 7) !== nowYm).length;
    const missingCount = pendingItems.filter(i => !i.hasScreenshot).length;
    const withProofCount = pendingItems.length - missingCount;
    const bookCount = Number(data.bookCount || 1);
    const activeBookName = data.activeBookName || '日常账本';

    const scopeHtml = bookCount > 1
      ? `<button type="button" id="rb-scope-toggle" class="rb-scope-chip" aria-label="切换账本范围">
          <span>${ui.bookScope === 'current' ? `仅「${esc(activeBookName)}」` : '全部账本'}</span>
          <svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-down"/></svg>
        </button>`
      : `<span class="rb-folio-sub">默认隔离月预算</span>`;

    let proofBadgeHtml = `<span class="rb-proof-badge is-mint"><i></i>垫付已结清</span>`;
    if (pendingCount > 0 && missingCount === 0) {
      proofBadgeHtml = `<span class="rb-proof-badge is-mint"><i></i>凭证 ${withProofCount}/${pendingCount} 齐</span>`;
    } else if (pendingCount > 0 && missingCount > 0) {
      proofBadgeHtml = `<button type="button" id="rb-missing-filter" class="rb-proof-badge is-butter${ui.missingProofOnly ? ' is-active' : ''}" aria-pressed="${ui.missingProofOnly}"><i></i>${missingCount}笔缺原图</button>`;
    }

    let pendingFoot = `共 ${pendingCount} 笔`;
    let pendingFootWarn = false;
    if (submittedCount > 0 && crossMonthCount > 0) {
      pendingFoot = `含已提单 ${submittedCount} 笔`;
      pendingFootWarn = true;
    } else if (submittedCount > 0) {
      pendingFoot = `已提单 ${submittedCount} 笔待打款`;
      pendingFootWarn = true;
    } else if (crossMonthCount > 0) {
      pendingFoot = `含跨月 ${crossMonthCount} 笔`;
      pendingFootWarn = true;
    }

    const autoRules = readAutoReimburseRules();
    const ruleText = autoRules.length
      ? `自动待报销：${autoRules[0].merchantName}${autoRules.length > 1 ? ` 等 ${autoRules.length} 条规则生效中` : ' 规则生效中'}`
      : '支持按滴滴、12306 等商户自动标为待报销';

    return `
      <section class="rb-folio" aria-label="垫付账夹概览">
        <div class="rb-folio-top">
          <div class="rb-folio-head">
            <div class="rb-folio-head-left">
              <span class="rb-folio-pill">垫付账夹</span>
              ${scopeHtml}
            </div>
            ${proofBadgeHtml}
          </div>
          <div class="rb-folio-metrics">
            <div class="rb-metric">
              <span class="rb-metric-label">待报销垫付</span>
              <strong class="rb-metric-val${pendingCents > 0 ? ' is-accent' : ''}">${fmtSplitYuanHtml(pendingCents)}</strong>
              <span class="rb-metric-foot${pendingFootWarn ? ' is-warn' : ''}">${esc(pendingFoot)}</span>
            </div>
            <div class="rb-metric">
              <span class="rb-metric-label">本月已核销</span>
              <strong class="rb-metric-val${settledMonthCents > 0 ? ' is-mint' : ''}">${fmtSplitYuanHtml(settledMonthCents)}</strong>
              <span class="rb-metric-foot">本月 ${settledMonthCount} 笔</span>
            </div>
            <div class="rb-metric">
              <span class="rb-metric-label">累计已回款</span>
              <strong class="rb-metric-val${settledTotalCents > 0 ? ' is-mint' : ''}">${fmtSplitYuanHtml(settledTotalCents)}</strong>
              <span class="rb-metric-foot">共 ${settledTotalCount} 笔</span>
            </div>
          </div>
        </div>
        <div class="rb-folio-foot">
          <span class="rb-rule-summary">${esc(ruleText)}</span>
          <button type="button" id="rb-open-rules" class="rb-rule-link">
            <span>自动规则</span>
            <svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg>
          </button>
        </div>
      </section>`;
  }

  function buildToolbarHtml(data, pendingShown) {
    const assets = assetsRoot();
    const pendingCount = Number(data?.pendingCount ?? (Array.isArray(data?.items) ? data.items.length : 0));
    const settledCount = Number(data?.settledTotalCount ?? (Array.isArray(data?.settledItems) ? data.settledItems.length : 0));
    const hasTags = hasAnyPendingTags(data?.items);

    let ctxHtml = '';
    if (ui.tab === 'pending' && ui.missingProofOnly) {
      ctxHtml = `<button type="button" id="rb-clear-missing" class="rb-ctx-pill is-butter">仅缺原图 ×</button>`;
    } else if (ui.tab === 'pending' && (pendingShown.length >= 2 || hasTags)) {
      const sortLabel = ui.sortMode === 'tag'
        ? '按#标签'
        : ui.sortMode === 'amount'
          ? '金额序'
          : '按月份';
      const toneClass = ui.sortMode === 'tag' ? ' is-lavender' : '';
      ctxHtml = `<button type="button" id="rb-sort-toggle" class="rb-ctx-pill${toneClass}" aria-label="切换分组与排序方式"><span>${sortLabel}</span><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-down"/></svg></button>`;
    }

    return `
      <div class="rb-toolbar${ctxHtml ? '' : ' is-solo'}">
        <div class="rb-seg" role="tablist" aria-label="报销视图切换">
          <button type="button" class="rb-seg-btn" role="tab" data-rb-tab="pending" aria-selected="${ui.tab === 'pending'}">待报销<span>${pendingCount}</span></button>
          <button type="button" class="rb-seg-btn" role="tab" data-rb-tab="settled" aria-selected="${ui.tab === 'settled'}">已核销<span>${settledCount}</span></button>
          <button type="button" class="rb-seg-btn" role="tab" data-rb-tab="pick" aria-selected="${ui.tab === 'pick'}">挑入账单</button>
        </div>
        ${ctxHtml}
      </div>`;
  }

  function buildPendingSheetHtml(data, shown) {
    const assets = assetsRoot();
    const allPending = Array.isArray(data.items) ? data.items : [];
    if (!allPending.length) {
      const settledTotal = Number(data.settledTotalCount || 0);
      return `
        <section class="rb-sheet" aria-label="待报销账单列表">
          <div class="rb-empty-stage">
            <div class="rb-sticker-cluster" aria-hidden="true">
              <img class="rb-cluster-side is-left" src="${assets}category-icons/train.png" alt="">
              <img class="rb-cluster-main" src="${assets}category-icons/reimbursement.png" alt="">
              <img class="rb-cluster-side is-right" src="${assets}category-icons/documents.png" alt="">
            </div>
            <h2>${settledTotal > 0 ? '待报销垫付已全部结清' : '暂无待报销的垫付账单'}</h2>
            <p>垫付账单默认隔离个人月预算，可随时汇总付款原图与电子发票打包导出或核销冲抵。</p>
            <div class="rb-empty-actions">
              <button type="button" id="rb-empty-add" class="rb-petite-cta">记一笔垫付</button>
              <button type="button" id="rb-empty-pick" class="rb-petite-soft">从已有账单挑入</button>
            </div>
          </div>
        </section>`;
    }

    if (!shown.length && ui.missingProofOnly) {
      return `
        <section class="rb-sheet" aria-label="待报销账单列表">
          <div class="rb-empty-stage">
            <img class="rb-solo-sticker" src="${assets}category-icons/reimbursement.png" alt="" aria-hidden="true">
            <h2>待报销账单都有凭证原图了</h2>
            <p>当前 ${allPending.length} 笔垫付账单均已关联付款截图，可直接生成报销凭证包。</p>
            <div class="rb-empty-actions">
              <button type="button" id="rb-reset-missing" class="rb-petite-soft">查看全部待报销</button>
            </div>
          </div>
        </section>`;
    }

    const nowYm = currentMonthKey();
    const distinctBooks = new Set(shown.map(i => String(i.bookName || i.bookUid || '').trim()).filter(Boolean)).size;
    const showBookName = Number(data.bookCount || 1) > 1 && ui.bookScope !== 'current' && distinctBooks > 1;

    const unsubmitted = shown.filter(i => !i.submittedAt);
    const submitted = shown.filter(i => Boolean(i.submittedAt));

    let html = '';

    if (unsubmitted.length) {
      if (submitted.length) {
        const unsubSum = unsubmitted.reduce((s, i) => s + Number(i.amountCents || 0), 0);
        html += `
          <div class="rb-stage-head">
            <span class="rb-stage-left"><span class="rb-stage-dot is-peach" aria-hidden="true"></span><strong>待提单</strong></span>
            <span class="rb-stage-sum">${unsubmitted.length} 笔 · ¥${fmtMoney(unsubSum)}</span>
          </div>`;
      }
      html += buildUnsubmittedGroupsHtml(unsubmitted, showBookName, nowYm);
    }

    if (submitted.length) {
      const subSum = submitted.reduce((s, i) => s + Number(i.amountCents || 0), 0);
      const maxWait = submitted.reduce((max, i) => Math.max(max, waitDaysSince(i.submittedAt)), 0);
      const waitTone = maxWait >= 7 ? 'is-butter' : 'is-lavender';
      const waitLabel = maxWait === 0 ? '今日提单' : `已等 ${maxWait} 天`;
      const allSubSelected = submitted.every(i => ui.selectedIds.has(Number(i.id)));
      const firstNote = submitted.map(i => String(i.submitNote || '').trim()).find(Boolean) || '';
      const subSubText = firstNote ? `${firstNote} · 等待公司打款` : '已提交报销单，等待财务打款';

      html += `
        <div class="rb-stage-section${unsubmitted.length ? ' has-top-divider' : ''}">
          <div class="rb-submitted-head">
            <div class="rb-submitted-top">
              <button type="button" class="rb-submitted-pick" data-rb-group="__submitted__">
                <span class="rb-stage-dot is-lavender" aria-hidden="true"></span>
                <strong>已提单待打款</strong>
                <span class="rb-wait-pill ${waitTone}">${esc(waitLabel)}</span>
                <span class="rb-group-toggle">${allSubSelected ? '取消' : '全选'}</span>
              </button>
              <span class="rb-stage-sum">${submitted.length} 笔 · ¥${fmtMoney(subSum)}</span>
            </div>
            <div class="rb-submitted-foot">
              <span class="rb-submitted-note">${esc(subSubText)}</span>
              <div class="rb-submitted-actions">
                <button type="button" class="rb-mini-pill" id="rb-unsubmit-all">撤回待提</button>
                <button type="button" class="rb-mini-pill is-accent" id="rb-settle-submitted">整批核销</button>
              </div>
            </div>
          </div>
          <ul class="rb-list">${submitted.map(i => buildPendingRowHtml(i, showBookName, nowYm, true)).join('')}</ul>
        </div>`;
    }

    return `<section class="rb-sheet" aria-label="待报销账单列表">${html}</section>`;
  }

  function buildUnsubmittedGroupsHtml(items, showBookName, nowYm) {
    if (ui.sortMode === 'amount') {
      const allSelected = items.every(i => ui.selectedIds.has(Number(i.id)));
      const totalCents = items.reduce((s, i) => s + Number(i.amountCents || 0), 0);
      return `
        <div class="rb-group">
          <button type="button" class="rb-group-head" data-rb-group="__unsub_all__">
            <span class="rb-group-left"><strong>按金额由高到低</strong></span>
            <span class="rb-group-right"><span>${items.length} 笔 · ¥${fmtMoney(totalCents)}</span><span class="rb-group-toggle">${allSelected ? '取消全选' : '全选'}</span></span>
          </button>
          <ul class="rb-list">${items.map(i => buildPendingRowHtml(i, showBookName, nowYm, false)).join('')}</ul>
        </div>`;
    }

    if (ui.sortMode === 'tag') {
      const groups = new Map();
      const displayNames = new Map();
      for (const item of items) {
        const tags = extractItemTags(item);
        const primary = tags[0] || '';
        const key = primary ? `tag:${primary.toLowerCase()}` : 'tag:__none__';
        if (!groups.has(key)) {
          groups.set(key, []);
          displayNames.set(key, primary ? `#${primary}` : '未标记行程');
        }
        groups.get(key).push(item);
      }
      const orderedKeys = [...groups.keys()].sort((a, b) => {
        if (a === 'tag:__none__') return 1;
        if (b === 'tag:__none__') return -1;
        const aSum = groups.get(a).reduce((s, i) => s + Number(i.amountCents || 0), 0);
        const bSum = groups.get(b).reduce((s, i) => s + Number(i.amountCents || 0), 0);
        return bSum - aSum;
      });
      let html = '';
      for (const key of orderedKeys) {
        const groupItems = groups.get(key);
        const label = displayNames.get(key);
        const sumCents = groupItems.reduce((s, i) => s + Number(i.amountCents || 0), 0);
        const allSelected = groupItems.every(i => ui.selectedIds.has(Number(i.id)));
        const months = new Set(groupItems.map(i => fmtLocalDate(i.occurredAt).slice(0, 7)).filter(Boolean));
        const isCross = months.size > 1 || [...months].some(m => m !== nowYm);
        html += `
          <div class="rb-group">
            <button type="button" class="rb-group-head" data-rb-group="${esc(key)}">
              <span class="rb-group-left">
                <strong class="${key === 'tag:__none__' ? '' : 'is-lavender-text'}">${esc(label)}</strong>
                ${isCross ? '<span class="rb-cross-pill">跨月</span>' : ''}
              </span>
              <span class="rb-group-right">
                <span>${groupItems.length} 笔 · ¥${fmtMoney(sumCents)}</span>
                <span class="rb-group-toggle">${allSelected ? '取消全选' : '全选'}</span>
              </span>
            </button>
            <ul class="rb-list">${groupItems.map(i => buildPendingRowHtml(i, showBookName, nowYm, false)).join('')}</ul>
          </div>`;
      }
      return html;
    }

    const groups = new Map();
    for (const item of items) {
      const ym = fmtLocalDate(item.occurredAt).slice(0, 7) || 'unknown';
      const key = `ym:${ym}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    }
    let html = '';
    for (const [key, groupItems] of groups.entries()) {
      const ym = key.slice(3);
      const isCross = ym !== nowYm;
      const sumCents = groupItems.reduce((s, i) => s + Number(i.amountCents || 0), 0);
      const allSelected = groupItems.every(i => ui.selectedIds.has(Number(i.id)));
      html += `
        <div class="rb-group">
          <button type="button" class="rb-group-head" data-rb-group="${esc(key)}">
            <span class="rb-group-left">
              <strong>${esc(monthHeading(ym))}</strong>
              ${isCross ? '<span class="rb-cross-pill">跨月</span>' : ''}
            </span>
            <span class="rb-group-right">
              <span>${groupItems.length} 笔 · ¥${fmtMoney(sumCents)}</span>
              <span class="rb-group-toggle">${allSelected ? '取消全选' : '全选'}</span>
            </span>
          </button>
          <ul class="rb-list">${groupItems.map(i => buildPendingRowHtml(i, showBookName, nowYm, false)).join('')}</ul>
        </div>`;
    }
    return html;
  }

  function buildPendingRowHtml(item, showBookName, nowYm, isSubmittedRow) {
    const id = Number(item.id);
    const checked = ui.selectedIds.has(id);
    const merchant = String(item.merchant || '').trim() || '未填写商户';
    const rowDate = fmtRowDate(item.occurredAt);
    const tags = extractItemTags(item);
    const metaParts = [];
    if (rowDate) metaParts.push(rowDate);
    if (item.category) metaParts.push(item.category);
    if (tags.length && ui.sortMode !== 'tag') metaParts.push(`#${tags[0]}`);
    if (item.excludeFromBudget === false) metaParts.push('含入预算');
    if (showBookName && item.bookName) metaParts.push(item.bookName);

    const shotBtn = item.hasScreenshot
      ? `<button type="button" class="rb-micro-btn is-sky" data-rb-shot="${id}" aria-label="查看或更换 ${esc(merchant)} 的付款截图">含原图</button>`
      : `<button type="button" class="rb-micro-btn is-butter" data-rb-shot="${id}" aria-label="补传 ${esc(merchant)} 的付款截图">缺原图</button>`;

    const invLabel = item.hasInvoice ? (item.invoiceIsPdf ? 'PDF发票' : '含发票') : '+发票';
    const invTone = item.hasInvoice ? 'is-mint' : 'is-well';
    const invBtn = `<button type="button" class="rb-micro-btn ${invTone}" data-rb-inv="${id}" aria-label="${item.hasInvoice ? '查看或更换电子发票' : '附加电子发票'}">${invLabel}</button>`;

    let waitTag = '';
    if (isSubmittedRow) {
      const days = waitDaysSince(item.submittedAt);
      waitTag = `<span class="rb-micro-tag ${days >= 7 ? 'is-butter' : 'is-lavender'}">${days === 0 ? '今日提单' : `已等${days}天`}</span>`;
    }

    const metaHtml = metaParts
      .map((part, idx) => `<span class="rb-meta-seg">${idx > 0 ? '· ' : ''}${esc(part)}</span>`)
      .join(' ');

    return `
      <li class="rb-row${checked ? ' is-selected' : ''}${isSubmittedRow ? ' is-submitted' : ''}">
        <button type="button" class="rb-check-btn" data-rb-pick="${id}" role="checkbox" aria-checked="${checked}" aria-label="${checked ? '取消选择' : '选择'} ${esc(merchant)}">
          <span class="rb-check-orb">${checkMarkSvg()}</span>
        </button>
        <div class="rb-row-main">
          <button type="button" class="rb-row-hit" data-record="${id}" aria-label="查看或编辑 ${esc(merchant)}，${esc(rowDate)}，${fmtMoney(item.amountCents)}元">
            <span class="rb-row-icon" aria-hidden="true">${categorySticker(item)}</span>
            <span class="rb-row-title-block">
              <span class="rb-row-title-line"><b>${esc(merchant)}</b></span>
              <span class="rb-row-meta-line">${metaHtml}</span>
            </span>
            <span class="rb-row-right">
              <strong class="rb-row-amt">¥${fmtMoney(item.amountCents)}</strong>
              ${chevronSvg()}
            </span>
          </button>
          <div class="rb-row-proofs">
            ${shotBtn}${invBtn}${waitTag}
          </div>
        </div>
      </li>`;
  }

  function buildSettledSheetHtml(data) {
    const assets = assetsRoot();
    const settled = Array.isArray(data.settledItems) ? data.settledItems : [];
    const pendingCount = Number(data.pendingCount ?? (Array.isArray(data.items) ? data.items.length : 0));

    if (!settled.length) {
      return `
        <section class="rb-sheet" aria-label="已核销报销批次">
          <div class="rb-empty-stage">
            <div class="rb-sticker-cluster" aria-hidden="true">
              <img class="rb-cluster-side is-left" src="${assets}category-icons/savings.png" alt="">
              <img class="rb-cluster-main" src="${assets}category-icons/reimbursement.png" alt="">
              <img class="rb-cluster-side is-right" src="${assets}category-icons/documents.png" alt="">
            </div>
            <h2>暂无已核销记录</h2>
            <p>完成核销的垫付账单会按回款批次归档在这里，支持修改核销说明、溯源到账冲抵及退回重报。</p>
            <div class="rb-empty-actions">
              <button type="button" id="rb-settled-empty-btn" class="rb-petite-soft">${pendingCount > 0 ? '去处理待报销' : '去挑入账单'}</button>
            </div>
          </div>
        </section>`;
    }

    const distinctBooks = new Set(settled.map(i => String(i.bookName || i.bookUid || '').trim()).filter(Boolean)).size;
    const showBookName = Number(data.bookCount || 1) > 1 && ui.bookScope !== 'current' && distinctBooks > 1;
    const batches = new Map();
    for (const item of settled) {
      const settledDate = fmtLocalDate(item.reimbursedAt || item.occurredAt);
      const note = String(item.reimbursedNote || '').trim();
      const key = item.settlementUid ? `uid:${item.settlementUid}` : `legacy:${settledDate}|${note}`;
      if (!batches.has(key)) {
        batches.set(key, {
          key,
          settlementUid: item.settlementUid || '',
          date: settledDate,
          note,
          actualCents: item.batchActualCents != null ? Number(item.batchActualCents) : null,
          shortfallCents: item.batchShortfallCents != null ? Number(item.batchShortfallCents) : null,
          splitExpenseId: item.batchSplitExpenseId != null ? Number(item.batchSplitExpenseId) : null,
          offsetIncomeId: item.batchOffsetIncomeId != null ? Number(item.batchOffsetIncomeId) : null,
          replenishAccountName: item.batchReplenishAccountName || '',
          items: [],
        });
      }
      batches.get(key).items.push(item);
    }

    let html = '';
    for (const batch of batches.values()) {
      const batchSum = batch.items.reduce((s, i) => s + Number(i.amountCents || 0), 0);
      const dateLabel = batch.date ? `${Number(batch.date.slice(5, 7))}月${Number(batch.date.slice(8, 10))}日` : '已核销';
      const noteText = batch.note || '报销到账';
      const idsAttr = batch.items.map(i => Number(i.id)).join(',');

      const batchTags = [];
      if (batch.shortfallCents > 0) {
        batchTags.push(`<span class="rb-micro-tag is-butter">${batch.splitExpenseId ? `差额转自费 ¥${fmtMoney(batch.shortfallCents)}` : `实收差额 ¥${fmtMoney(batch.shortfallCents)}`}</span>`);
      }
      if (batch.offsetIncomeId) {
        batchTags.push(`<span class="rb-micro-tag is-sky">已冲抵到账流水</span>`);
      } else if (batch.replenishAccountName) {
        batchTags.push(`<span class="rb-micro-tag is-mint">已回补 ${esc(batch.replenishAccountName)}</span>`);
      }

      const rowsHtml = batch.items.map(item => {
        const id = Number(item.id);
        const merchant = String(item.merchant || '').trim() || '未填写商户';
        const rowDate = fmtRowDate(item.occurredAt);
        const metaParts = [];
        if (rowDate) metaParts.push(rowDate);
        if (item.category) metaParts.push(item.category);
        if (showBookName && item.bookName) metaParts.push(item.bookName);
        const proofTags = [
          item.hasScreenshot ? '<span class="rb-micro-tag is-sky">含原图</span>' : '<span class="rb-micro-tag is-mint">已核销</span>',
          item.hasInvoice ? `<span class="rb-micro-tag is-mint">${item.invoiceIsPdf ? 'PDF发票' : '含发票'}</span>` : '',
        ].filter(Boolean).join('');

        return `
          <li class="rb-row is-settled-row">
            <div class="rb-row-main">
              <button type="button" class="rb-row-hit is-plain" data-record="${id}">
                <span class="rb-row-icon" aria-hidden="true">${categorySticker(item)}</span>
                <span class="rb-row-title-block">
                  <span class="rb-row-title-line"><b>${esc(merchant)}</b></span>
                  <span class="rb-row-meta-line">${esc(metaParts.join(' · '))}</span>
                </span>
                <span class="rb-row-right">
                  <strong class="rb-row-amt is-mint">¥${fmtMoney(item.amountCents)}</strong>
                  ${chevronSvg()}
                </span>
              </button>
              <div class="rb-row-proofs is-plain">
                <div class="rb-row-proof-tags">${proofTags}</div>
                <button type="button" class="rb-mini-pill is-settled-revert" data-rb-revert-one="${id}" aria-label="将 ${esc(merchant)} 退回待报销">退回待报</button>
              </div>
            </div>
          </li>`;
      }).join('');

      html += `
        <div class="rb-batch">
          <div class="rb-batch-head">
            <div class="rb-batch-top">
              <span class="rb-batch-left">
                <span class="rb-batch-dot" aria-hidden="true"></span>
                <strong>${esc(dateLabel)}</strong>
                <span class="rb-batch-sum">${batch.items.length} 笔 · ¥${fmtMoney(batchSum)}</span>
              </span>
              <div class="rb-batch-actions">
                <button type="button" class="rb-mini-pill" data-rb-edit-note="${esc(batch.settlementUid)}" data-rb-batch-ids="${esc(idsAttr)}" data-rb-note-val="${esc(batch.note)}">改说明</button>
                <button type="button" class="rb-mini-pill is-warn" data-rb-revert-batch="${esc(batch.settlementUid)}" data-rb-batch-ids="${esc(idsAttr)}">整批退回</button>
              </div>
            </div>
            <div class="rb-batch-meta">
              <span class="rb-batch-note-full">${esc(noteText)}</span>
              ${batchTags.length ? `<div class="rb-batch-tags">${batchTags.join('')}</div>` : ''}
            </div>
          </div>
          <ul class="rb-list">${rowsHtml}</ul>
        </div>`;
    }

    return `<section class="rb-sheet" aria-label="已核销报销批次">${html}</section>`;
  }

  function buildPickListHtml(data) {
    const assets = assetsRoot();
    if (ui.pickError) {
      return `
        <div class="rb-empty-stage">
          <img class="rb-solo-sticker" src="${assets}category-icons/reimbursement.png" alt="" aria-hidden="true">
          <h2>账单读取失败</h2>
          <p>${esc(ui.pickError)}</p>
          <div class="rb-empty-actions">
            <button type="button" id="rb-pick-retry" class="rb-petite-cta">重试</button>
          </div>
        </div>`;
    }
    const items = Array.isArray(ui.pickData) ? ui.pickData : [];
    if (!items.length) {
      const hasCondition = Boolean(ui.pickQuery.trim() || ui.pickFilter !== 'all');
      return `
        <div class="rb-empty-stage">
          <img class="rb-solo-sticker" src="${assets}category-icons/reimbursement.png" alt="" aria-hidden="true">
          <h2>${hasCondition ? '没有找到匹配的普通支出' : '暂无可挑入的普通支出'}</h2>
          <p>${hasCondition ? '试试更换关键词或切换筛选胶囊。' : '已入账且尚未标为待报销的支出会显示在这里，方便随时补入报销池。'}</p>
          <div class="rb-empty-actions">
            ${hasCondition
              ? '<button type="button" id="rb-pick-reset" class="rb-petite-soft">清空筛选条件</button>'
              : '<button type="button" id="rb-pick-add-new" class="rb-petite-cta">记一笔垫付</button>'}
          </div>
        </div>`;
    }

    const rowsHtml = items.map(item => {
      const id = Number(item.id);
      const merchant = String(item.merchant || '').trim() || '未填写商户';
      const rowDate = fmtRowDate(item.occurredAt);
      const metaParts = [rowDate, item.category || '其他'].filter(Boolean);
      return `
        <li class="rb-pick-row">
          <button type="button" class="rb-row-hit is-pick" data-record="${id}">
            <span class="rb-row-icon" aria-hidden="true">${categorySticker(item)}</span>
            <span class="rb-row-title-block">
              <span class="rb-row-title-line"><b>${esc(merchant)}</b></span>
              <span class="rb-row-meta-line">${item.hasScreenshot ? '<span class="rb-micro-tag is-sky">含原图</span> ' : ''}${esc(metaParts.join(' · '))}</span>
            </span>
            <span class="rb-row-right">
              <strong class="rb-row-amt">¥${fmtMoney(item.amountCents)}</strong>
            </span>
          </button>
          <button type="button" class="rb-pick-mark" data-rb-mark="${id}" aria-label="将 ${esc(merchant)} 设为待报销">设为待报</button>
        </li>`;
    }).join('');

    return `<ul class="rb-list">${rowsHtml}</ul>`;
  }

  function buildPickSheetHtml(data) {
    const assets = assetsRoot();
    const searchIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="${assets}budget-icons.svg#search"/></svg>`;
    const chipsHtml = PICK_FILTERS.map(f =>
      `<button type="button" class="rb-pick-chip" data-rb-pick-filter="${f.id}" aria-pressed="${ui.pickFilter === f.id}">${esc(f.label)}</button>`
    ).join('');

    return `
      <section class="rb-sheet" aria-label="从已有账单挑入报销池">
        <div class="rb-pick-head">
          <div class="rb-pick-search">
            ${searchIcon}
            <input type="search" id="rb-pick-input" value="${esc(ui.pickQuery)}" placeholder="搜商户、打车、高铁或备注" maxlength="100" enterkeyhint="search" autocomplete="off" aria-label="搜索普通支出账单">
            <button type="button" id="rb-pick-clear" class="rb-pick-clear" aria-label="清空搜索" ${ui.pickQuery ? '' : 'hidden'}>×</button>
          </div>
          <div class="rb-pick-chips" role="group" aria-label="快捷筛选">${chipsHtml}</div>
        </div>
        <div id="rb-pick-list">${buildPickListHtml(data)}</div>
      </section>`;
  }

  function renderPickList() {
    const host = el('rb-pick-list');
    if (!host) return;
    loadPickCandidates();
    host.innerHTML = buildPickListHtml(ui.poolData);
    bindPickListEvents(host);
  }

  function bindPickListEvents(host) {
    host.querySelectorAll('[data-record]').forEach(btn => {
      btn.onclick = () => openBillDetail(btn.dataset.record, btn);
    });
    host.querySelectorAll('[data-rb-mark]').forEach(btn => {
      btn.onclick = () => markRecordPending(Number(btn.dataset.rbMark));
    });
    const retryBtn = el('rb-pick-retry');
    if (retryBtn) retryBtn.onclick = () => renderPickList();
    const resetBtn = el('rb-pick-reset');
    if (resetBtn) {
      resetBtn.onclick = () => {
        ui.pickQuery = '';
        ui.pickFilter = 'all';
        const input = el('rb-pick-input');
        if (input) input.value = '';
        const clr = el('rb-pick-clear');
        if (clr) clr.hidden = true;
        document.querySelectorAll('[data-rb-pick-filter]').forEach(b => {
          b.setAttribute('aria-pressed', String(b.dataset.rbPickFilter === 'all'));
        });
        renderPickList();
      };
    }
    const addNewBtn = el('rb-pick-add-new');
    if (addNewBtn) addNewBtn.onclick = () => openQuickReimburseManual();
  }

  function markRecordPending(id) {
    const b = window.LedgerNative;
    if (!b || typeof b.batchUpdateRecords !== 'function') {
      window.notify?.('请在 Android 应用中标记待报销');
      return;
    }
    try {
      const res = JSON.parse(b.batchUpdateRecords(JSON.stringify({ ids: [id], reimburseAction: 'MARK_PENDING' })));
      if (!res?.ok) {
        window.notify?.(res?.error || '设为待报销失败');
        return;
      }
      const screen = el('reimbursements');
      const prevTop = screen ? screen.scrollTop : 0;
      ui.selectedIds.add(id);
      window.refresh?.(true);
      readPool(false);
      render();
      if (screen) screen.scrollTop = prevTop;
      window.notify?.('已加入待报销池（不占个人月预算）');
    } catch (_) {
      window.notify?.('设为待报销失败，请重试');
    }
  }

  function selectedPendingItems() {
    const all = Array.isArray(ui.poolData?.items) ? ui.poolData.items : [];
    return all.filter(i => ui.selectedIds.has(Number(i.id)));
  }

  function syncUndoBanner() {
    const screen = el('reimbursements');
    const box = el('reimbursements-undo');
    if (!box) return;
    clearTimeout(settleUndoTimer);
    const info = ui.lastSettleUndo;
    if (!info || info.expiresAt <= Date.now()) {
      ui.lastSettleUndo = null;
      screen?.classList.remove('has-undo');
      box.hidden = true;
      box.innerHTML = '';
      return;
    }
    screen?.classList.add('has-undo');
    box.hidden = false;
    box.innerHTML = `
      <div class="rb-undo-pill" role="status">
        <span>已核销 ${Number(info.count || 0)} 笔 · ¥${fmtMoney(info.actualCents)}</span>
        <button type="button" id="rb-undo-settle-btn" class="rb-undo-btn">撤销</button>
      </div>`;
    el('rb-undo-settle-btn').onclick = () => {
      const b = window.LedgerNative;
      if (!b?.revertReimbursements) {
        window.notify?.('请在 Android 应用中撤销核销');
        return;
      }
      try {
        const res = JSON.parse(b.revertReimbursements(JSON.stringify({
          settlementUid: info.settlementUid,
          ids: info.ids || [],
          restoreSubmitted: true,
        })));
        if (!res?.ok) {
          window.notify?.(res?.error || '撤销核销失败');
          return;
        }
        ui.lastSettleUndo = null;
        if (Array.isArray(info.ids)) {
          info.ids.forEach(id => ui.selectedIds.add(Number(id)));
        }
        window.refresh?.(true);
        readPool(false);
        render();
        window.notify?.('已撤销核销，账单已退回待报销');
      } catch (_) {
        window.notify?.('撤销核销失败，请重试');
      }
    };
    settleUndoTimer = setTimeout(() => {
      ui.lastSettleUndo = null;
      syncUndoBanner();
    }, Math.max(0, info.expiresAt - Date.now()));
  }

  function syncDock(shown) {
    const screen = el('reimbursements');
    const dock = el('reimbursements-dock');
    if (!screen || !dock) return;

    const active = ui.tab === 'pending' && shown.length > 0 && !ui.poolError;
    screen.classList.toggle('has-dock', active);
    dock.hidden = !active;
    if (!active) {
      dock.innerHTML = '';
      return;
    }

    const picked = selectedPendingItems();
    const selectedCount = picked.length;
    const totalCents = picked.reduce((s, i) => s + Number(i.amountCents || 0), 0);
    const shotCount = picked.filter(i => i.hasScreenshot).length;
    const invCount = picked.filter(i => i.hasInvoice).length;
    const allShownSelected = shown.every(i => ui.selectedIds.has(Number(i.id)));

    dock.innerHTML = `
      <div class="rb-dock-bar">
        <div class="rb-dock-left">
          <button type="button" id="rb-select-all" class="rb-dock-all" role="checkbox" aria-checked="${allShownSelected}" aria-label="${allShownSelected ? '取消全选' : '全选当前列表'}">
            <span class="rb-check-orb">${checkMarkSvg()}</span>
            <span>全选</span>
          </button>
          <div class="rb-dock-summary">
            <small>已选${selectedCount}笔 · 图${shotCount}/票${invCount}</small>
            <strong class="${selectedCount ? '' : 'is-empty'}">¥${fmtMoney(totalCents)}</strong>
          </div>
        </div>
        <div class="rb-dock-actions">
          <button type="button" id="rb-open-export" class="rb-dock-pack"${selectedCount ? '' : ' disabled'}>凭证包</button>
          <button type="button" id="rb-open-settle" class="rb-dock-settle"${selectedCount ? '' : ' disabled'}>核销 (${selectedCount})</button>
        </div>
      </div>`;

    el('rb-select-all').onclick = () => {
      if (allShownSelected) {
        shown.forEach(i => ui.selectedIds.delete(Number(i.id)));
      } else {
        shown.forEach(i => ui.selectedIds.add(Number(i.id)));
      }
      render();
    };
    el('rb-open-export').onclick = () => openExportSheet();
    el('rb-open-settle').onclick = () => openSettleSheet();
  }

  function markBatchSubmitted(ids, submitNote = '') {
    const b = window.LedgerNative;
    if (!b?.batchUpdateRecords) {
      window.notify?.('请在 Android 应用中标记已提单');
      return false;
    }
    try {
      const res = JSON.parse(b.batchUpdateRecords(JSON.stringify({
        ids,
        reimburseAction: 'MARK_SUBMITTED',
        submitNote: submitNote.trim(),
      })));
      if (!res?.ok) {
        window.notify?.(res?.error || '标记已提单失败');
        return false;
      }
      ids.forEach(id => ui.selectedIds.delete(Number(id)));
      window.closeSheet?.();
      window.refresh?.(true);
      readPool(false);
      render();
      window.notify?.(`已将 ${Number(res.updatedCount || ids.length)} 笔标为「已提单待打款」`);
      return true;
    } catch (_) {
      window.notify?.('标记已提单失败，请重试');
      return false;
    }
  }

  function markBatchUnsubmitted(ids) {
    const b = window.LedgerNative;
    if (!b?.batchUpdateRecords) {
      window.notify?.('请在 Android 应用中撤回提单');
      return;
    }
    try {
      const res = JSON.parse(b.batchUpdateRecords(JSON.stringify({
        ids,
        reimburseAction: 'UNMARK_SUBMITTED',
      })));
      if (!res?.ok) {
        window.notify?.(res?.error || '撤回待提单失败');
        return;
      }
      ids.forEach(id => ui.selectedIds.add(Number(id)));
      window.refresh?.(true);
      readPool(false);
      render();
      window.notify?.(`已撤回 ${Number(res.updatedCount || ids.length)} 笔至「待提单」`);
    } catch (_) {
      window.notify?.('撤回待提单失败，请重试');
    }
  }

  function openExportSheet(exportedContext = null) {
    const picked = exportedContext?.ids?.length
      ? exportedContext.ids.map(id => findItemById(id)).filter(Boolean)
      : selectedPendingItems();
    if (!picked.length || typeof window.showSheet !== 'function') return;
    const ids = picked.map(i => Number(i.id));
    const totalCents = picked.reduce((s, i) => s + Number(i.amountCents || 0), 0);
    const shotCount = picked.filter(i => i.hasScreenshot).length;
    const invCount = picked.filter(i => i.hasInvoice).length;
    const missingCount = picked.length - shotCount;
    const unsubmittedCount = picked.filter(i => !i.submittedAt).length;
    const afterExport = Boolean(exportedContext?.exported);

    window.showSheet(afterExport ? '凭证包已导出' : '导出报销凭证包', `
      <div class="rb-sheet-body">
        <div class="rb-sheet-summary">
          <strong>已选 ${picked.length} 笔垫付 · 合计 ¥${fmtMoney(totalCents)}</strong>
          <small>含 ${shotCount} 张付款原图、${invCount} 份电子发票，将同序号配对打包为规范命名 ZIP 与明细 CSV。</small>
        </div>
        ${missingCount > 0 ? `<p class="rb-sheet-hint">其中 ${missingCount} 笔暂缺付款截图，导出后将标为「无截图」，可在列表点击「缺原图」一键补传。</p>` : ''}
        <div id="rb-export-after-guide" class="rb-after-guide"${afterExport ? '' : ' hidden'}>
          <strong>凭证包已生成，是否顺手标为「已提单待打款」？</strong>
          <small>标记后将与未提单账单分层展示并自动记录等待天数，防止重复提报。</small>
        </div>
        <label for="rb-submit-note" class="rb-sheet-label">提单备注 / OA单号（选填，标记已提单时写入）</label>
        <input class="month-input" id="rb-submit-note" type="text" maxlength="120" placeholder="如：OA单 BX-202611-08" autocomplete="off"/>
        <p class="account-field-error" id="rb-export-error" role="alert"></p>
        <div class="sheet-actions">
          <button type="button" id="rb-pack-save">保存 ZIP</button>
          <button type="button" class="${afterExport ? '' : 'primary'}" id="rb-pack-share">分享凭证包</button>
        </div>
        ${unsubmittedCount > 0 ? `<button type="button" id="rb-mark-submitted" class="rb-sheet-submit-pill${afterExport ? ' is-highlighted' : ''}">将本批已选 ${ids.length} 笔标为已提单待打款</button>` : ''}
        <button type="button" id="rb-clear-pending" class="rb-sheet-text-danger">标错了？将已选 ${picked.length} 笔移出待报销池</button>
      </div>`, 'reimburse-export');

    const errEl = el('rb-export-error');
    const b = window.LedgerNative;
    const submitNoteEl = el('rb-submit-note');

    el('rb-pack-share').onclick = () => {
      errEl.textContent = '';
      if (!b?.shareReimbursementPack) {
        errEl.textContent = '请在 Android 应用中分享凭证包';
        return;
      }
      try {
        const res = JSON.parse(b.shareReimbursementPack(JSON.stringify({ ids })));
        if (res?.vipRequired) {
          window.LedgerVip?.openPaywallSheet?.({
            perk: 'reimburse_pack',
            previewNote: `已选 ${picked.length} 笔待报销账单（合计 ¥${fmtMoney(totalCents)}，含 ${shotCount} 张原图、${invCount} 份发票），解锁即可一键生成配对命名 ZIP 交差包。`,
            onUnlocked: () => {
              openExportSheet({ ids });
              setTimeout(() => el('rb-pack-share')?.click(), 60);
            },
            origin: 'reimbursements',
          });
          return;
        }
        if (!res?.ok) {
          errEl.textContent = res?.error || '凭证包生成失败';
          return;
        }
        el('rb-export-after-guide')?.removeAttribute('hidden');
        el('rb-mark-submitted')?.classList.add('is-highlighted');
        const invHint = Number(res.invoiceCount || 0) > 0 ? `、${res.invoiceCount} 份发票` : '';
        window.notify?.(`已准备 ${res.recordCount} 笔报销单（含 ${res.screenshotCount} 张截图${invHint}）`);
      } catch (_) {
        errEl.textContent = '凭证包生成失败，请重试';
      }
    };

    el('rb-pack-save').onclick = () => {
      errEl.textContent = '';
      if (!b?.saveReimbursementPack) {
        errEl.textContent = '请在 Android 应用中保存凭证包';
        return;
      }
      ui.lastExportIds = [...ids];
      try {
        const res = JSON.parse(b.saveReimbursementPack(JSON.stringify({ ids })));
        if (res?.vipRequired) {
          window.LedgerVip?.openPaywallSheet?.({
            perk: 'reimburse_pack',
            previewNote: `已选 ${picked.length} 笔待报销账单（合计 ¥${fmtMoney(totalCents)}，含 ${shotCount} 张原图、${invCount} 份发票），解锁即可保存标准 ZIP 交差包。`,
            onUnlocked: () => {
              openExportSheet({ ids });
              setTimeout(() => el('rb-pack-save')?.click(), 60);
            },
            origin: 'reimbursements',
          });
          return;
        }
        if (!res?.ok) {
          errEl.textContent = res?.error || '凭证包导出失败';
        }
      } catch (_) {
        errEl.textContent = '凭证包导出失败，请重试';
      }
    };

    el('rb-mark-submitted')?.addEventListener('click', () => {
      errEl.textContent = '';
      const ok = markBatchSubmitted(ids, submitNoteEl?.value || '');
      if (!ok) errEl.textContent = '标记已提单失败，请重试';
    });

    el('rb-clear-pending').onclick = () => {
      errEl.textContent = '';
      if (!b?.batchUpdateRecords) {
        errEl.textContent = '请在 Android 应用中操作待报销状态';
        return;
      }
      try {
        const res = JSON.parse(b.batchUpdateRecords(JSON.stringify({ ids, reimburseAction: 'CLEAR' })));
        if (!res?.ok) {
          errEl.textContent = res?.error || '移出待报销池失败';
          return;
        }
        ids.forEach(id => ui.selectedIds.delete(id));
        window.closeSheet?.();
        window.refresh?.(true);
        readPool(false);
        render();
        window.notify?.(`已移出 ${Number(res.updatedCount || ids.length)} 笔待报销账单`);
      } catch (_) {
        errEl.textContent = '移出待报销池失败，请重试';
      }
    };
  }

  function parseYuanInputToCents(raw) {
    const clean = String(raw ?? '').trim();
    if (!/^\d+(?:\.\d{1,2})?$/.test(clean)) return null;
    const [whole, frac = ''] = clean.split('.');
    const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
    return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
  }

  function openSettleSheet(explicitIds = null) {
    const picked = explicitIds?.length
      ? explicitIds.map(id => findItemById(id)).filter(Boolean)
      : selectedPendingItems();
    if (!picked.length || typeof window.showSheet !== 'function') return;
    const ids = picked.map(i => Number(i.id));
    const totalCents = picked.reduce((s, i) => s + Number(i.amountCents || 0), 0);

    const b = window.LedgerNative;
    let incomeCandidates = [];
    let assetAccounts = [];
    if (b?.reimbursementSettleOptions) {
      try {
        const opt = JSON.parse(b.reimbursementSettleOptions(JSON.stringify({ expectedCents: totalCents })));
        if (opt?.ok) {
          incomeCandidates = Array.isArray(opt.incomeCandidates) ? opt.incomeCandidates : [];
          assetAccounts = Array.isArray(opt.assetAccounts) ? opt.assetAccounts : [];
        }
      } catch (_) {}
    }

    const defaultExactIncome = incomeCandidates.find(c => Number(c.amountCents) === totalCents);
    let selectedIncomeId = defaultExactIncome ? Number(defaultExactIncome.id) : 0;
    let selectedAccountUid = '';

    window.showSheet('确认核销入账', `
      <div class="rb-sheet-body">
        <div class="rb-sheet-summary">
          <strong>即将核销 ${picked.length} 笔垫付 · 垫付总额 ¥${fmtMoney(totalCents)}</strong>
          <small>支持按实际到账拆分差额自费，并关联冲抵银行到账收入（防虚增个人收入）。</small>
        </div>

        <div class="rb-field-head">
          <label for="rb-settle-actual" class="rb-sheet-label">实际到账金额（元）</label>
          <button type="button" id="rb-settle-reset-amt" class="rb-inline-link" hidden>恢复全额 ¥${fmtMoney(totalCents)}</button>
        </div>
        <div class="rb-amount-input-wrap">
          <span>¥</span>
          <input class="month-input" id="rb-settle-actual" type="number" inputmode="decimal" step="0.01" min="0.01" value="${(totalCents / 100).toFixed(2)}" aria-label="实际到账金额">
        </div>

        <div id="rb-diff-box" class="rb-diff-box" hidden>
          <div class="rb-diff-head">
            <strong id="rb-diff-title">少报销差额 ¥0.00</strong>
            <small>公司报销上限低于实际垫付</small>
          </div>
          <label class="rb-diff-toggle">
            <input type="checkbox" id="rb-diff-split-check" checked>
            <span id="rb-diff-toggle-text">将差额记为个人日常支出（计入本月预算）</span>
          </label>
        </div>

        <div id="rb-reconcile-box" class="rb-reconcile-box">
          <div id="rb-income-section"${incomeCandidates.length ? '' : ' hidden'}>
            <span class="rb-sheet-label">关联近期到账收入流水（冲抵不虚增个人收入）</span>
            <div id="rb-income-list" class="rb-cand-list"></div>
          </div>
          <div id="rb-replenish-section"${selectedIncomeId ? ' hidden' : ''}>
            <span class="rb-sheet-label">无对应收入流水时 · 回补回款资产账户（选填）</span>
            <div id="rb-acc-chips" class="rb-acc-chips"></div>
          </div>
        </div>

        <label for="rb-settle-note" class="rb-sheet-label">核销说明（选填）</label>
        <input class="month-input" id="rb-settle-note" type="text" maxlength="120" placeholder="如：11月差旅报销到账" autocomplete="off"/>
        <div class="rb-note-chips" role="group" aria-label="快捷核销说明">
          ${NOTE_PRESETS.map(p => `<button type="button" class="rb-note-chip" data-rb-note-preset="${esc(p)}" aria-pressed="false">${esc(p)}</button>`).join('')}
        </div>
        <p class="account-field-error" id="rb-settle-error" role="alert"></p>
        <div class="sheet-actions">
          <button type="button" id="rb-settle-cancel">取消</button>
          <button type="button" class="primary" id="rb-settle-submit">确认核销 (${picked.length})</button>
        </div>
      </div>`, 'reimburse-settle');

    const actualEl = el('rb-settle-actual');
    const resetAmtBtn = el('rb-settle-reset-amt');
    const diffBox = el('rb-diff-box');
    const diffTitle = el('rb-diff-title');
    const diffToggleText = el('rb-diff-toggle-text');
    const diffCheck = el('rb-diff-split-check');
    const incomeListEl = el('rb-income-list');
    const replenishSec = el('rb-replenish-section');
    const accChipsEl = el('rb-acc-chips');
    const noteEl = el('rb-settle-note');
    const errEl = el('rb-settle-error');
    const presetButtons = [...(el('sheet-content')?.querySelectorAll('[data-rb-note-preset]') || [])];

    const renderIncomeCandidates = (targetCents) => {
      if (!incomeListEl || !incomeCandidates.length) return;
      const sorted = [...incomeCandidates].sort((a, b) => {
        const da = targetCents ? Math.abs(Number(a.amountCents) - targetCents) : 0;
        const db = targetCents ? Math.abs(Number(b.amountCents) - targetCents) : 0;
        return da - db || Number(b.occurredAt || 0) - Number(a.occurredAt || 0);
      });
      const topRows = sorted.slice(0, 4);
      const rowsHtml = topRows.map(c => {
        const cid = Number(c.id);
        const amt = Number(c.amountCents || 0);
        const exact = targetCents && amt === targetCents;
        const near = targetCents && !exact && Math.abs(amt - targetCents) <= Math.max(500, Math.round(targetCents * 0.1));
        const badge = exact
          ? '<span class="rb-micro-tag is-mint">金额一致</span>'
          : near
            ? '<span class="rb-micro-tag is-sky">金额相近</span>'
            : '';
        const selected = selectedIncomeId === cid;
        return `
          <button type="button" class="rb-cand-row${selected ? ' is-active' : ''}" data-rb-income-id="${cid}" aria-pressed="${selected}">
            <span class="rb-cand-orb" aria-hidden="true">${checkMarkSvg()}</span>
            <span class="rb-cand-copy">
              <b>${esc(c.merchant || c.category || '收入流水')}${badge}</b>
              <small>${esc(fmtRowDate(c.occurredAt))} · ${esc(c.category || '收入')}${c.note ? ` · ${esc(c.note)}` : ''}</small>
            </span>
            <strong class="rb-cand-amt">+¥${fmtMoney(amt)}</strong>
          </button>`;
      }).join('');
      const noneBtn = `
        <button type="button" class="rb-cand-row is-none${selectedIncomeId === 0 ? ' is-active' : ''}" data-rb-income-id="0" aria-pressed="${selectedIncomeId === 0}">
          <span class="rb-cand-orb" aria-hidden="true">${checkMarkSvg()}</span>
          <span class="rb-cand-copy"><b>暂不关联收入流水</b><small>${assetAccounts.length ? '可选下方资产账户直接回补余额' : '仅更新报销状态'}</small></span>
        </button>`;
      incomeListEl.innerHTML = rowsHtml + noneBtn;
      incomeListEl.querySelectorAll('[data-rb-income-id]').forEach(btn => {
        btn.onclick = () => {
          selectedIncomeId = Number(btn.dataset.rbIncomeId || 0);
          if (selectedIncomeId > 0) selectedAccountUid = '';
          renderIncomeCandidates(parseYuanInputToCents(actualEl?.value) || totalCents);
          syncReplenishVisibility();
        };
      });
    };

    const renderAccountChips = () => {
      if (!accChipsEl) return;
      if (!assetAccounts.length) {
        if (replenishSec) replenishSec.hidden = true;
        return;
      }
      const chips = [
        `<button type="button" class="rb-acc-chip${!selectedAccountUid ? ' is-active' : ''}" data-rb-acc-uid="" aria-pressed="${!selectedAccountUid}">暂不回补</button>`,
        ...assetAccounts.map(acc => {
          const active = selectedAccountUid === acc.uid;
          return `<button type="button" class="rb-acc-chip${active ? ' is-active' : ''}" data-rb-acc-uid="${esc(acc.uid)}" aria-pressed="${active}">${esc(acc.name)}</button>`;
        }),
      ].join('');
      accChipsEl.innerHTML = chips;
      accChipsEl.querySelectorAll('[data-rb-acc-uid]').forEach(btn => {
        btn.onclick = () => {
          selectedAccountUid = btn.dataset.rbAccUid || '';
          renderAccountChips();
        };
      });
    };

    const syncReplenishVisibility = () => {
      if (!replenishSec) return;
      replenishSec.hidden = selectedIncomeId > 0 || !assetAccounts.length;
    };

    const syncAmountState = (autoPickExact = false) => {
      const actualCents = parseYuanInputToCents(actualEl?.value);
      const valid = actualCents !== null;
      if (resetAmtBtn) resetAmtBtn.hidden = !valid || actualCents === totalCents;
      if (valid && actualCents < totalCents) {
        const diff = totalCents - actualCents;
        if (diffBox) diffBox.hidden = false;
        if (diffTitle) diffTitle.textContent = `少报销差额 ¥${fmtMoney(diff)}（垫付 ¥${fmtMoney(totalCents)} − 实收 ¥${fmtMoney(actualCents)}）`;
        if (diffToggleText) diffToggleText.textContent = `将差额 ¥${fmtMoney(diff)} 记为个人日常支出（计入本月预算）`;
      } else if (diffBox) {
        diffBox.hidden = true;
      }
      if (autoPickExact && valid && incomeCandidates.length) {
        const exact = incomeCandidates.find(c => Number(c.amountCents) === actualCents);
        if (exact) {
          selectedIncomeId = Number(exact.id);
          selectedAccountUid = '';
        }
      }
      renderIncomeCandidates(valid ? actualCents : totalCents);
      syncReplenishVisibility();
    };

    renderAccountChips();
    syncAmountState(false);

    actualEl?.addEventListener('input', () => {
      errEl.textContent = '';
      syncAmountState(true);
    });
    if (resetAmtBtn) {
      resetAmtBtn.onclick = () => {
        if (actualEl) actualEl.value = (totalCents / 100).toFixed(2);
        syncAmountState(true);
      };
    }

    const syncPresetState = () => {
      const current = (noteEl?.value || '').trim();
      presetButtons.forEach(btn => {
        btn.setAttribute('aria-pressed', String(current && btn.dataset.rbNotePreset === current));
      });
    };

    noteEl?.addEventListener('input', syncPresetState);
    presetButtons.forEach(btn => {
      btn.onclick = () => {
        if (noteEl) {
          noteEl.value = btn.dataset.rbNotePreset || '';
          syncPresetState();
          noteEl.focus({ preventScroll: true });
        }
      };
    });

    el('rb-settle-cancel').onclick = () => window.closeSheet?.();
    el('rb-settle-submit').onclick = () => {
      errEl.textContent = '';
      if (!b?.batchSettleReimbursements) {
        errEl.textContent = '请在 Android 应用中完成报销核销';
        return;
      }
      const actualCents = parseYuanInputToCents(actualEl?.value);
      if (actualCents === null) {
        errEl.textContent = '请输入大于 0、最多两位小数的实际到账金额';
        actualEl?.focus();
        return;
      }
      const note = (noteEl?.value || '').trim();
      const recordDiff = actualCents < totalCents && Boolean(diffCheck?.checked);
      try {
        const payload = {
          ids,
          note,
          actualReceivedCents: actualCents,
          recordDiffAsPersonalExpense: recordDiff,
          offsetIncomeRecordId: selectedIncomeId > 0 ? selectedIncomeId : null,
          replenishAccountUid: selectedIncomeId === 0 && selectedAccountUid ? selectedAccountUid : null,
        };
        const res = JSON.parse(b.batchSettleReimbursements(JSON.stringify(payload)));
        if (!res?.ok) {
          errEl.textContent = res?.error || '核销失败';
          return;
        }
        ids.forEach(id => ui.selectedIds.delete(id));
        ui.lastSettleUndo = res.settlementUid ? {
          settlementUid: res.settlementUid,
          ids: [...ids],
          count: Number(res.settledCount || ids.length),
          actualCents: Number(res.actualReceivedCents || actualCents),
          expiresAt: Date.now() + 8000,
        } : null;
        window.closeSheet?.();
        window.refresh?.(true);
        readPool(false);
        render();
        if (!ui.lastSettleUndo) {
          window.notify?.(`已核销 ${Number(res.settledCount || ids.length)} 笔报销单`);
        }
      } catch (_) {
        errEl.textContent = '核销失败，请重试';
      }
    };
  }

  function openEditBatchNoteSheet(settlementUid, ids, currentNote) {
    if (typeof window.showSheet !== 'function') return;
    window.showSheet('修改核销说明', `
      <div class="rb-sheet-body">
        <label for="rb-edit-batch-note" class="rb-sheet-label">核销批次备注</label>
        <input class="month-input" id="rb-edit-batch-note" type="text" maxlength="120" value="${esc(currentNote || '')}" placeholder="如：11月差旅报销到账" autocomplete="off"/>
        <div class="rb-note-chips" role="group" aria-label="快捷核销说明">
          ${NOTE_PRESETS.map(p => `<button type="button" class="rb-note-chip" data-rb-note-preset="${esc(p)}" aria-pressed="${currentNote === p}">${esc(p)}</button>`).join('')}
        </div>
        <p class="account-field-error" id="rb-edit-note-error" role="alert"></p>
        <div class="sheet-actions">
          <button type="button" id="rb-edit-note-cancel">取消</button>
          <button type="button" class="primary" id="rb-edit-note-save">保存说明</button>
        </div>
      </div>`, 'reimburse-batch-note');

    const inputEl = el('rb-edit-batch-note');
    const errEl = el('rb-edit-note-error');
    const presetButtons = [...(el('sheet-content')?.querySelectorAll('[data-rb-note-preset]') || [])];
    presetButtons.forEach(btn => {
      btn.onclick = () => {
        if (inputEl) inputEl.value = btn.dataset.rbNotePreset || '';
        presetButtons.forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      };
    });
    el('rb-edit-note-cancel').onclick = () => window.closeSheet?.();
    el('rb-edit-note-save').onclick = () => {
      errEl.textContent = '';
      const b = window.LedgerNative;
      if (!b?.updateReimbursedBatchNote) {
        errEl.textContent = '请在 Android 应用中修改核销说明';
        return;
      }
      try {
        const res = JSON.parse(b.updateReimbursedBatchNote(JSON.stringify({
          settlementUid: settlementUid || null,
          ids,
          note: (inputEl?.value || '').trim(),
        })));
        if (!res?.ok) {
          errEl.textContent = res?.error || '保存核销说明失败';
          return;
        }
        window.closeSheet?.();
        window.refresh?.(true);
        readPool(false);
        render();
        window.notify?.('已更新核销说明');
      } catch (_) {
        errEl.textContent = '保存核销说明失败，请重试';
      }
    };
  }

  function openRevertConfirmSheet(opts) {
    if (typeof window.showSheet !== 'function') return;
    const isBatch = Boolean(opts.isBatch);
    const ids = opts.ids || [];
    const settlementUid = opts.settlementUid || '';
    const items = ids.map(id => findItemById(id)).filter(Boolean);
    const totalCents = items.reduce((s, i) => s + Number(i.amountCents || 0), 0);
    const hasSideEffects = items.some(i => i.batchSplitExpenseId || i.batchOffsetIncomeId || i.batchReplenishAccountName);

    window.showSheet(isBatch ? '整批退回待报销' : '退回待报销', `
      <div class="rb-sheet-body">
        <div class="rb-sheet-summary">
          <strong>即将退回 ${items.length || ids.length} 笔已核销账单 · ¥${fmtMoney(totalCents)}</strong>
          <small>退回后将回到「待报销」池并继续保持「不计入本月预算」，绝不会误计为个人日常支出。</small>
        </div>
        ${hasSideEffects ? `<p class="rb-sheet-hint">若本批次曾拆分差额自费、关联到账收入或回补账户余额，退回整批时将一并自动撤回还原。</p>` : ''}
        <p class="account-field-error" id="rb-revert-error" role="alert"></p>
        <div class="sheet-actions">
          <button type="button" id="rb-revert-cancel">取消</button>
          <button type="button" class="primary" id="rb-revert-confirm">确认退回 (${items.length || ids.length})</button>
        </div>
      </div>`, 'reimburse-revert');

    const errEl = el('rb-revert-error');
    el('rb-revert-cancel').onclick = () => window.closeSheet?.();
    el('rb-revert-confirm').onclick = () => {
      errEl.textContent = '';
      const b = window.LedgerNative;
      if (!b?.revertReimbursements) {
        errEl.textContent = '请在 Android 应用中退回待报销';
        return;
      }
      try {
        const payload = isBatch && settlementUid
          ? { settlementUid, ids, restoreSubmitted: false }
          : { ids, restoreSubmitted: false };
        const res = JSON.parse(b.revertReimbursements(JSON.stringify(payload)));
        if (!res?.ok) {
          errEl.textContent = res?.error || '退回待报销失败';
          return;
        }
        ids.forEach(id => ui.selectedIds.add(Number(id)));
        window.closeSheet?.();
        window.refresh?.(true);
        readPool(false);
        render();
        window.notify?.(`已将 ${Number(res.revertedCount || ids.length)} 笔退回「待报销」（保持隔离月预算）`);
      } catch (_) {
        errEl.textContent = '退回待报销失败，请重试';
      }
    };
  }

  function triggerPickScreenshot(id) {
    const b = window.LedgerNative;
    if (!b?.pickReimbursementScreenshot) {
      window.notify?.('请在 Android 应用中补传付款截图');
      return;
    }
    const reqId = `shot-${++attachReqSeq}`;
    b.pickReimbursementScreenshot(Number(id), reqId);
  }

  function triggerPickInvoice(id) {
    const b = window.LedgerNative;
    if (!b?.pickReimbursementInvoice) {
      window.notify?.('请在 Android 应用中上传电子发票');
      return;
    }
    const reqId = `inv-${++attachReqSeq}`;
    b.pickReimbursementInvoice(Number(id), reqId);
  }

  function openProofSheet(id, mode) {
    const item = findItemById(id);
    if (!item || typeof window.showSheet !== 'function') return;
    const merchant = String(item.merchant || '').trim() || '未填写商户';

    if (mode === 'screenshot') {
      const imgUrl = `https://appassets.androidplatform.net/record-capture/${Number(item.id)}.jpg?v=${ui.attachmentRev}`;
      window.showSheet('付款凭证原图', `
        <div class="rb-sheet-body">
          <div class="rb-sheet-summary">
            <strong>${esc(merchant)} · ¥${fmtMoney(item.amountCents)}</strong>
            <small>${esc(fmtLocalDate(item.occurredAt))} · 已关联付款原图，导出凭证包时会自动配对命名。</small>
          </div>
          <div class="rb-proof-preview">
            <img src="${imgUrl}" alt="付款截图预览" onerror="this.style.display='none'">
          </div>
          <div class="sheet-actions">
            <button type="button" id="rb-proof-detail">账单详情</button>
            <button type="button" class="primary" id="rb-proof-replace">更换付款截图</button>
          </div>
        </div>`, 'reimburse-proof');
      el('rb-proof-detail').onclick = () => {
        window.closeSheet?.();
        openBillDetail(item.id);
      };
      el('rb-proof-replace').onclick = () => {
        window.closeSheet?.();
        triggerPickScreenshot(item.id);
      };
      return;
    }

    const invName = item.invoiceName || (item.invoiceIsPdf ? '电子发票.pdf' : '电子发票.jpg');
    const previewHtml = item.invoiceIsPdf
      ? `<div class="rb-pdf-card"><span class="rb-pdf-badge">PDF</span><div><strong>${esc(invName)}</strong><small>电子发票 PDF 附件 · 导出凭证包时同序号配对打包</small></div></div>`
      : `<div class="rb-proof-preview"><img src="https://appassets.androidplatform.net/reimburse-invoice/${esc(item.invoiceKey)}?v=${ui.attachmentRev}" alt="电子发票预览" onerror="this.style.display='none'"></div>`;

    window.showSheet('电子发票附件', `
      <div class="rb-sheet-body">
        <div class="rb-sheet-summary">
          <strong>${esc(merchant)} · ¥${fmtMoney(item.amountCents)}</strong>
          <small>${esc(invName)}</small>
        </div>
        ${previewHtml}
        <p class="account-field-error" id="rb-inv-error" role="alert"></p>
        <div class="sheet-actions">
          <button type="button" id="rb-inv-replace">更换发票</button>
          <button type="button" class="primary" id="rb-inv-open">打开查看</button>
        </div>
        <button type="button" id="rb-inv-remove" class="rb-sheet-text-danger">移除此电子发票附件</button>
      </div>`, 'reimburse-proof');

    const errEl = el('rb-inv-error');
    const b = window.LedgerNative;
    el('rb-inv-replace').onclick = () => {
      window.closeSheet?.();
      triggerPickInvoice(item.id);
    };
    el('rb-inv-open').onclick = () => {
      errEl.textContent = '';
      if (!b?.openReimbursementInvoice) {
        errEl.textContent = '请在 Android 应用中查看附件';
        return;
      }
      try {
        const res = JSON.parse(b.openReimbursementInvoice(Number(item.id)));
        if (!res?.ok) errEl.textContent = res?.error || '无法打开电子发票';
      } catch (_) {
        errEl.textContent = '无法打开电子发票';
      }
    };
    el('rb-inv-remove').onclick = () => {
      errEl.textContent = '';
      if (!b?.removeReimbursementInvoice) {
        errEl.textContent = '请在 Android 应用中移除发票';
        return;
      }
      try {
        const res = JSON.parse(b.removeReimbursementInvoice(Number(item.id)));
        if (!res?.ok) {
          errEl.textContent = res?.error || '移除电子发票失败';
          return;
        }
        window.closeSheet?.();
        window.refresh?.(true);
        readPool(false);
        render();
        window.notify?.('已移除电子发票');
      } catch (_) {
        errEl.textContent = '移除电子发票失败，请重试';
      }
    };
  }

  function render() {
    const body = el('reimbursements-body');
    if (!body) return;
    const assets = assetsRoot();

    if (ui.poolError || !ui.poolData) {
      syncDock([]);
      syncUndoBanner();
      body.innerHTML = `
        <section class="rb-sheet" role="alert">
          <div class="rb-empty-stage">
            <img class="rb-solo-sticker" src="${assets}category-icons/reimbursement.png" alt="" aria-hidden="true">
            <h2>无法读取待报销数据</h2>
            <p>${esc(ui.poolError || '请稍后重试')}</p>
            <div class="rb-empty-actions">
              <button type="button" id="rb-pool-retry" class="rb-petite-cta">重新加载</button>
            </div>
          </div>
        </section>`;
      el('rb-pool-retry').onclick = () => {
        readPool(false);
        render();
      };
      return;
    }

    const data = ui.poolData;
    const pendingShown = visiblePendingItems();
    if (ui.tab === 'pick') loadPickCandidates();

    const sheetHtml = ui.tab === 'settled'
      ? buildSettledSheetHtml(data)
      : ui.tab === 'pick'
        ? buildPickSheetHtml(data)
        : buildPendingSheetHtml(data, pendingShown);

    body.innerHTML = `${buildFolioHtml(data)}${buildToolbarHtml(data, pendingShown)}${sheetHtml}`;
    syncDock(pendingShown);
    syncUndoBanner();

    el('rb-scope-toggle')?.addEventListener('click', () => {
      ui.bookScope = ui.bookScope === 'current' ? 'all' : 'current';
      ui.missingProofOnly = false;
      readPool(true);
      render();
      if (typeof remember === 'function') remember();
    });

    el('rb-missing-filter')?.addEventListener('click', () => {
      ui.missingProofOnly = !ui.missingProofOnly;
      ui.tab = 'pending';
      render();
    });

    el('rb-clear-missing')?.addEventListener('click', () => {
      ui.missingProofOnly = false;
      render();
    });

    el('rb-reset-missing')?.addEventListener('click', () => {
      ui.missingProofOnly = false;
      render();
    });

    el('rb-sort-toggle')?.addEventListener('click', () => {
      const hasTags = hasAnyPendingTags(data.items);
      const order = hasTags ? ['time', 'tag', 'amount'] : ['time', 'amount'];
      const idx = order.indexOf(ui.sortMode);
      ui.sortMode = order[(idx + 1) % order.length];
      render();
      if (typeof remember === 'function') remember();
    });

    el('rb-open-rules')?.addEventListener('click', () => {
      if (window.LedgerMerchantRules?.openSheet) {
        window.LedgerMerchantRules.openSheet();
      } else {
        window.notify?.('请在「我的 → 账单与备份」中管理记账规则');
      }
    });

    body.querySelectorAll('[data-rb-tab]').forEach(btn => {
      btn.onclick = () => {
        const nextTab = btn.dataset.rbTab;
        if (!['pending', 'settled', 'pick'].includes(nextTab) || nextTab === ui.tab) return;
        ui.tab = nextTab;
        render();
        if (typeof remember === 'function') remember();
      };
    });

    body.querySelectorAll('[data-rb-group]').forEach(btn => {
      btn.onclick = () => {
        const screen = el('reimbursements');
        const prevTop = screen ? screen.scrollTop : 0;
        const key = btn.dataset.rbGroup || '';
        const unsubmitted = pendingShown.filter(i => !i.submittedAt);
        const submitted = pendingShown.filter(i => Boolean(i.submittedAt));
        let groupItems = [];
        if (key === '__unsub_all__') {
          groupItems = unsubmitted;
        } else if (key === '__submitted__') {
          groupItems = submitted;
        } else if (key.startsWith('tag:')) {
          groupItems = unsubmitted.filter(i => {
            const p = extractItemTags(i)[0] || '';
            const k = p ? `tag:${p.toLowerCase()}` : 'tag:__none__';
            return k === key;
          });
        } else if (key.startsWith('ym:')) {
          const ym = key.slice(3);
          groupItems = unsubmitted.filter(i => (fmtLocalDate(i.occurredAt).slice(0, 7) || 'unknown') === ym);
        }
        const allSelected = groupItems.length > 0 && groupItems.every(i => ui.selectedIds.has(Number(i.id)));
        if (allSelected) {
          groupItems.forEach(i => ui.selectedIds.delete(Number(i.id)));
        } else {
          groupItems.forEach(i => ui.selectedIds.add(Number(i.id)));
        }
        render();
        if (screen) screen.scrollTop = prevTop;
      };
    });

    el('rb-unsubmit-all')?.addEventListener('click', () => {
      const submittedIds = pendingShown.filter(i => Boolean(i.submittedAt)).map(i => Number(i.id));
      if (submittedIds.length) markBatchUnsubmitted(submittedIds);
    });

    el('rb-settle-submitted')?.addEventListener('click', () => {
      const submittedIds = pendingShown.filter(i => Boolean(i.submittedAt)).map(i => Number(i.id));
      if (submittedIds.length) openSettleSheet(submittedIds);
    });

    body.querySelectorAll('[data-rb-pick]').forEach(btn => {
      btn.onclick = () => {
        const screen = el('reimbursements');
        const prevTop = screen ? screen.scrollTop : 0;
        const id = Number(btn.dataset.rbPick);
        if (ui.selectedIds.has(id)) ui.selectedIds.delete(id);
        else ui.selectedIds.add(id);
        render();
        if (screen) screen.scrollTop = prevTop;
      };
    });

    body.querySelectorAll('[data-rb-shot]').forEach(btn => {
      btn.onclick = e => {
        e.stopPropagation();
        const id = Number(btn.dataset.rbShot);
        const item = findItemById(id);
        if (!item) return;
        if (item.hasScreenshot) openProofSheet(id, 'screenshot');
        else triggerPickScreenshot(id);
      };
    });

    body.querySelectorAll('[data-rb-inv]').forEach(btn => {
      btn.onclick = e => {
        e.stopPropagation();
        const id = Number(btn.dataset.rbInv);
        const item = findItemById(id);
        if (!item) return;
        if (item.hasInvoice) openProofSheet(id, 'invoice');
        else triggerPickInvoice(id);
      };
    });

    body.querySelectorAll('[data-rb-edit-note]').forEach(btn => {
      btn.onclick = () => {
        const sUid = btn.dataset.rbEditNote || '';
        const ids = String(btn.dataset.rbBatchIds || '').split(',').map(Number).filter(n => n > 0);
        openEditBatchNoteSheet(sUid, ids, btn.dataset.rbNoteVal || '');
      };
    });

    body.querySelectorAll('[data-rb-revert-batch]').forEach(btn => {
      btn.onclick = () => {
        const sUid = btn.dataset.rbRevertBatch || '';
        const ids = String(btn.dataset.rbBatchIds || '').split(',').map(Number).filter(n => n > 0);
        openRevertConfirmSheet({ isBatch: true, settlementUid: sUid, ids });
      };
    });

    body.querySelectorAll('[data-rb-revert-one]').forEach(btn => {
      btn.onclick = e => {
        e.stopPropagation();
        const id = Number(btn.dataset.rbRevertOne);
        if (id > 0) openRevertConfirmSheet({ isBatch: false, ids: [id] });
      };
    });

    el('rb-empty-add')?.addEventListener('click', () => openQuickReimburseManual());
    el('rb-empty-pick')?.addEventListener('click', () => {
      ui.tab = 'pick';
      render();
      if (typeof remember === 'function') remember();
    });
    el('rb-settled-empty-btn')?.addEventListener('click', () => {
      const hasPending = Number(data.pendingCount || 0) > 0;
      ui.tab = hasPending ? 'pending' : 'pick';
      render();
      if (typeof remember === 'function') remember();
    });

    if (ui.tab === 'pick') {
      const input = el('rb-pick-input');
      const clearBtn = el('rb-pick-clear');
      if (input) {
        input.addEventListener('compositionstart', () => { pickComposing = true; });
        input.addEventListener('compositionend', () => {
          pickComposing = false;
          ui.pickQuery = input.value;
          if (clearBtn) clearBtn.hidden = !ui.pickQuery;
          clearTimeout(pickSearchTimer);
          renderPickList();
        });
        input.addEventListener('input', () => {
          ui.pickQuery = input.value;
          if (clearBtn) clearBtn.hidden = !ui.pickQuery;
          if (pickComposing) return;
          clearTimeout(pickSearchTimer);
          pickSearchTimer = setTimeout(() => renderPickList(), 140);
        });
        input.addEventListener('search', () => {
          ui.pickQuery = input.value;
          if (clearBtn) clearBtn.hidden = !ui.pickQuery;
          clearTimeout(pickSearchTimer);
          renderPickList();
        });
      }
      if (clearBtn) {
        clearBtn.onclick = () => {
          ui.pickQuery = '';
          if (input) {
            input.value = '';
            input.focus({ preventScroll: true });
          }
          clearBtn.hidden = true;
          clearTimeout(pickSearchTimer);
          renderPickList();
        };
      }
      body.querySelectorAll('[data-rb-pick-filter]').forEach(btn => {
        btn.onclick = () => {
          const next = btn.dataset.rbPickFilter;
          if (!next || next === ui.pickFilter) return;
          ui.pickFilter = next;
          body.querySelectorAll('[data-rb-pick-filter]').forEach(b => {
            b.setAttribute('aria-pressed', String(b.dataset.rbPickFilter === ui.pickFilter));
          });
          renderPickList();
        };
      });
      bindPickListEvents(el('rb-pick-list'));
    } else {
      body.querySelectorAll('[data-record]').forEach(btn => {
        btn.onclick = () => openBillDetail(btn.dataset.record, btn);
      });
    }
  }

  function receiveAttachment(data) {
    if (!data || data.cancelled) return;
    if (!data.ok) {
      window.notify?.(data.error || '凭证上传失败');
      return;
    }
    ui.attachmentRev++;
    const screen = el('reimbursements');
    const prevTop = screen ? screen.scrollTop : 0;
    window.refresh?.(true);
    readPool(false);
    render();
    if (screen) screen.scrollTop = prevTop;
    window.notify?.(data.kind === 'screenshot' ? '已补传付款原图' : '已附加电子发票');
  }

  function onPackExported(data) {
    const ids = Array.isArray(data?.ids) && data.ids.length
      ? data.ids.map(Number).filter(n => n > 0)
      : [...ui.lastExportIds];
    ui.lastExportIds = [];
    if (!ids.length) return;
    const stillUnsubmitted = ids.filter(id => {
      const item = findItemById(id);
      return item && !item.submittedAt;
    });
    if (stillUnsubmitted.length && typeof page === 'string' && page === 'reimbursements') {
      openExportSheet({ ids: stillUnsubmitted, exported: true });
    }
  }

  function open(initialTab = 'pending', trigger = null, opts = {}) {
    const screen = el('reimbursements');
    if (!screen) return false;
    bindChrome();

    const prevPage = typeof page === 'string' ? page : 'home';
    if (opts && opts.returnRecord && opts.returnRecord.id != null) {
      ui.returnRecord = opts.returnRecord;
      ui.returnPage = opts.returnRecord.page && opts.returnRecord.page !== 'reimbursements'
        ? opts.returnRecord.page
        : 'ledger';
      ui.returnTriggerSelector = '';
      ui.selectionInitialized = false;
      ui.missingProofOnly = false;
    } else {
      ui.returnRecord = null;
      if (prevPage && prevPage !== 'reimbursements') {
        ui.returnPage = prevPage;
        ui.returnTriggerSelector = rememberTriggerSelector(trigger);
        ui.selectionInitialized = false;
        ui.missingProofOnly = false;
      }
    }

    ui.tab = ['pending', 'settled', 'pick'].includes(initialTab) ? initialTab : 'pending';
    readPool(!ui.selectionInitialized);

    if (typeof go === 'function' && prevPage !== 'reimbursements') {
      go('reimbursements', null, false);
    }
    render();
    screen.scrollTop = 0;
    el('reimbursements-title')?.focus({ preventScroll: true });
    if (typeof remember === 'function') remember();
    return true;
  }

  function back() {
    if (!el('reimbursements')) return false;
    if (el('sheet')?.open) {
      window.closeSheet?.();
      return true;
    }
    if (ui.returnRecord && ui.returnRecord.id != null) {
      const rr = ui.returnRecord;
      ui.returnRecord = null;
      const dest = rr.page && rr.page !== 'reimbursements' ? rr.page : 'ledger';
      if (typeof go === 'function') go(dest, rr.selection ?? null, false);
      const host = el(dest);
      if (host) host.scrollTop = rr.scroll || 0;
      window.openRecord?.(rr.id, { returnList: rr.returnList ?? null });
      return true;
    }
    const dest = ui.returnPage && ui.returnPage !== 'reimbursements' ? ui.returnPage : 'home';
    const sel = ui.returnTriggerSelector;
    if (typeof go === 'function') go(dest, null, false);
    if (sel) {
      const target = el(dest)?.querySelector(sel) || document.querySelector(sel);
      target?.focus?.({ preventScroll: true });
    } else if (dest === 'home') {
      document.querySelector('[data-service="reimburse"]')?.focus?.({ preventScroll: true });
    }
    return true;
  }

  function state() {
    return {
      tab: ui.tab,
      bookScope: ui.bookScope,
      sortMode: ui.sortMode,
      missingProofOnly: ui.missingProofOnly,
      pickQuery: ui.pickQuery,
      pickFilter: ui.pickFilter,
      selectedIds: [...ui.selectedIds],
      returnPage: ui.returnPage,
      returnTriggerSelector: ui.returnTriggerSelector,
      returnRecord: ui.returnRecord,
    };
  }

  function restore(saved) {
    const screen = el('reimbursements');
    if (!screen) return;
    bindChrome();
    ui.tab = ['pending', 'settled', 'pick'].includes(saved?.tab) ? saved.tab : 'pending';
    ui.bookScope = saved?.bookScope === 'current' ? 'current' : 'all';
    ui.sortMode = ['time', 'tag', 'amount'].includes(saved?.sortMode) ? saved.sortMode : 'time';
    ui.missingProofOnly = Boolean(saved?.missingProofOnly);
    ui.pickQuery = typeof saved?.pickQuery === 'string' ? saved.pickQuery : '';
    ui.pickFilter = PICK_FILTERS.some(f => f.id === saved?.pickFilter) ? saved.pickFilter : 'all';
    ui.returnPage = saved?.returnPage && saved.returnPage !== 'reimbursements' ? saved.returnPage : 'home';
    ui.returnTriggerSelector = typeof saved?.returnTriggerSelector === 'string' ? saved.returnTriggerSelector : '';
    ui.returnRecord = saved?.returnRecord || null;

    const savedIds = Array.isArray(saved?.selectedIds) ? saved.selectedIds.map(Number).filter(n => n > 0) : null;
    if (savedIds) {
      ui.selectedIds = new Set(savedIds);
      ui.selectionInitialized = true;
    } else {
      ui.selectionInitialized = false;
    }

    readPool(!ui.selectionInitialized);
    if (typeof go === 'function') go('reimbursements', null, false);
    render();
    el('reimbursements-title')?.focus({ preventScroll: true });
  }

  function refreshPage() {
    if (typeof page === 'string' && page === 'reimbursements') {
      readPool(false);
      render();
    }
  }

  return {
    open,
    back,
    state,
    restore,
    refresh: refreshPage,
    receiveAttachment,
    onPackExported,
    openSettleSheet,
    openExportSheet,
  };
})();
