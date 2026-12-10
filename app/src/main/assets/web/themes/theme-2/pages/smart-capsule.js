(() => {
  const STORAGE_KEY = 'ledger.t2.capsuleConfig.v1';
  const DEFAULT_CONFIG = Object.freeze({
    mode: 'ISLAND',
    durationMs: 5000,
    quickCategory: true,
    quickBook: true,
    quickReimburse: true,
    quickUndo: true,
  });

  const APPS = Object.freeze([
    { pkg: 'com.tencent.mm', key: 'wechat', label: '微信', bentoTitle: '微信支付', short: '支付完成即记', bento: true },
    { pkg: 'com.eg.android.AlipayGphone', key: 'alipay', label: '支付宝', bentoTitle: '支付宝', short: '收付款全识别', bento: true },
    { pkg: 'com.taobao.taobao', key: 'taobao', label: '淘宝', short: '适配测试中' },
    { pkg: 'com.sankuai.meituan', key: 'meituan', label: '美团', short: '已适配' },
    { pkg: 'com.jingdong.app.mall', key: 'jd', label: '京东', short: '已适配' },
    { pkg: 'com.xunmeng.pinduoduo', key: 'pinduoduo', label: '拼多多', short: '已适配' },
    { pkg: 'com.ss.android.ugc.aweme', key: 'douyin', label: '抖音', short: '已适配' },
    { pkg: 'com.unionpay', key: 'unionpay', label: '云闪付', short: '已适配' },
  ]);

  const DEMO_CATEGORIES = Object.freeze([
    { name: '餐饮', icon: 'coffee.png', merchant: '瑞幸咖啡', amount: '-¥18.50' },
    { name: '饮品', icon: 'milk-tea.png', merchant: '霸王茶姬', amount: '-¥22.00' },
    { name: '交通', icon: 'transit.png', merchant: '滴滴出行', amount: '-¥26.80' },
    { name: '购物', icon: 'shopping.png', merchant: '优衣库', amount: '-¥199.00' },
    { name: '日用', icon: 'household.png', merchant: '便利蜂', amount: '-¥14.20' },
  ]);

  let assetBase = window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/';
  let previewExpanded = false;
  let previewState = {
    category: '餐饮',
    book: '日常账本',
    reimburse: false,
    bookDrawerOpen: false,
    dirty: false,
  };
  let listenersBound = false;
  let rehearsalTimers = [];

  function bridge() {
    return typeof native !== 'undefined' && native ? native : window.LedgerNative;
  }

  function safeParse(raw) {
    if (!raw) return null;
    if (typeof raw === 'object') return raw;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  let backendPreferenceOverride = '';

  function captureSnapshot() {
    const health = (typeof captureHealth === 'object' && captureHealth) ? captureHealth : {};
    const privilege = (health.privilege && typeof health.privilege === 'object') ? health.privilege : {};
    return {
      health,
      privilege,
      backend: String(health.backend || 'none').toLowerCase(),
      preference: String(backendPreferenceOverride || health.backendPreference || 'auto').toUpperCase(),
    };
  }

  function privilegeStateText(state) {
    switch (String(state || '')) {
      case 'READY': return '已就绪';
      case 'NOT_INSTALLED': return '未安装 Shizuku';
      case 'NOT_RUNNING': return 'Shizuku 未运行';
      case 'NO_PERMISSION': return '未授权';
      case 'UNSUPPORTED': return '版本不支持';
      case 'CONNECTING': return '连接中';
      case 'FAILED': return '连接失败';
      default: return '状态未知';
    }
  }

  function podAction(action, fallbackMsg) {
    const b = bridge();
    if (b && typeof b.setupAction === 'function') b.setupAction(action);
    else if (typeof notify === 'function') notify(fallbackMsg);
  }

  function escapeHtml(value) {
    if (typeof escapeText === 'function') return escapeText(value);
    return String(value ?? '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    })[ch]);
  }

  function normalizeConfig(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const mode = String(src.mode || '').toUpperCase() === 'MINIMAL' ? 'MINIMAL' : 'ISLAND';
    const d = Number(src.durationMs);
    let durationMs = 5000;
    if (d > 0 && d <= 4000) durationMs = 3500;
    else if (d >= 7000) durationMs = 8000;
    return {
      mode,
      durationMs,
      quickCategory: src.quickCategory !== false,
      quickBook: src.quickBook !== false,
      quickReimburse: src.quickReimburse !== false,
      quickUndo: src.quickUndo !== false,
    };
  }

  function readConfig() {
    const b = bridge();
    if (typeof automatic === 'object' && automatic && automatic.capsuleConfig) {
      return normalizeConfig(automatic.capsuleConfig);
    }
    if (b && typeof b.capsuleConfig === 'function') {
      const parsed = safeParse(b.capsuleConfig());
      if (parsed && parsed.ok && parsed.config) {
        return normalizeConfig(parsed.config);
      }
    }
    try {
      const saved = safeParse(window.localStorage?.getItem(STORAGE_KEY));
      if (saved) return normalizeConfig(saved);
    } catch {
      // Ignore storage access failures inside restricted frames.
    }
    return { ...DEFAULT_CONFIG };
  }

  function writeConfig(nextConfig) {
    const normalized = normalizeConfig(nextConfig);
    if (typeof automatic === 'object' && automatic) {
      automatic.capsuleConfig = { ...normalized };
    }
    try {
      window.localStorage?.setItem(STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // Ignore storage write errors in WebView previews.
    }
    const b = bridge();
    if (b && typeof b.saveCapsuleConfig === 'function') {
      try {
        const res = safeParse(b.saveCapsuleConfig(JSON.stringify(normalized)));
        if (res && res.ok && res.config && typeof automatic === 'object' && automatic) {
          automatic.capsuleConfig = normalizeConfig(res.config);
        }
      } catch {
        // Keep optimistic UI state when native serialization fails.
      }
    }
    return normalized;
  }

  function availableBooks() {
    const names = [];
    const b = bridge();
    if (b && typeof b.ledgerBooks === 'function') {
      const m = typeof month === 'string' && month ? month : '';
      const res = safeParse(b.ledgerBooks(m));
      if (res && res.ok && Array.isArray(res.books)) {
        res.books.forEach(item => {
          if (item && item.name && !names.includes(item.name)) names.push(item.name);
        });
      }
    }
    if (names.length === 0) {
      const activeName = window.LedgerBooks?.activeBookName?.();
      if (activeName) names.push(activeName);
      ['日常账本', '家庭共用', '差旅报销'].forEach(item => {
        if (!names.includes(item)) names.push(item);
      });
    }
    if (!names.includes(previewState.book)) {
      previewState.book = names[0];
    }
    return names.slice(0, 4);
  }

  function formatDurationLabel(ms) {
    return `${(ms / 1000).toFixed(1)} 秒`;
  }

  function computeMonthlyAutoStats() {
    const targetMonth = typeof month === 'string' && month
      ? month
      : (typeof localMonth === 'function' ? localMonth(Date.now()) : '');
    const list = typeof records !== 'undefined' && Array.isArray(records) ? records : [];
    let postedTotal = 0;
    let autoCount = 0;
    for (let i = 0; i < list.length; i += 1) {
      const r = list[i];
      if (!r || r.state !== 'POSTED') continue;
      if (targetMonth && typeof localMonth === 'function' && localMonth(r.occurredAt) !== targetMonth) continue;
      postedTotal += 1;
      const src = typeof captureName === 'function' ? captureName(r) : '';
      if (src === '自动记账' || r.captureMode === 'page') autoCount += 1;
    }
    const rate = postedTotal > 0 ? Math.round((autoCount / postedTotal) * 100) : 0;
    return { autoCount, postedTotal, rate };
  }

  function countActiveRules() {
    if (typeof window.LedgerMerchantRules?.count === 'function') {
      return Number(window.LedgerMerchantRules.count()) || 0;
    }
    const b = bridge();
    let total = 0;
    if (b && typeof b.merchantCategoryRules === 'function') {
      const parsed = safeParse(b.merchantCategoryRules());
      if (parsed && Array.isArray(parsed.rules)) total += parsed.rules.length;
    }
    if (b && typeof b.payeeAliases === 'function') {
      const parsed = safeParse(b.payeeAliases());
      if (parsed && Array.isArray(parsed.items)) total += parsed.items.length;
    }
    return total;
  }

  function readDiagnostics() {
    const b = bridge();
    if (b && typeof b.supportDiagnostics === 'function') {
      return safeParse(b.supportDiagnostics()) || {};
    }
    return {};
  }

  function categoryMeta(catName) {
    return DEMO_CATEGORIES.find(c => c.name === catName) || DEMO_CATEGORIES[0];
  }

  function okBadgeSvg() {
    return '<span class="sc-fc-ok" aria-hidden="true"><svg viewBox="0 0 10 10" width="7" height="7"><path d="M2 5.2l2 2 4-4" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';
  }

  function buildCollapsedCapsuleHtml(config, sample, isInteractive, isRehearsal) {
    const pct = config.durationMs <= 4000 ? 45 : (config.durationMs >= 7000 ? 92 : 68);
    const pillClass = sample.reimburse ? 'sc-fc-cat is-reimburse' : 'sc-fc-cat';
    const pillText = sample.reimburse ? '✓ 待报销' : sample.cat.name;
    const tagAttr = isInteractive ? 'data-capsule-toggle="expand"' : '';
    const timerHtml = config.mode === 'MINIMAL'
      ? ''
      : `<span class="sc-fc-timer" aria-hidden="true"><span class="sc-fc-timer-bar" style="inline-size:${isRehearsal ? 100 : pct}%"></span></span>`;
    return `
      <button type="button" class="sc-float-capsule" ${tagAttr} aria-label="展开灵动胶囊详情">
        <span class="sc-fc-icon">
          <img src="${assetBase}category-icons/${sample.cat.icon}" alt="">
          ${okBadgeSvg()}
        </span>
        <span class="sc-fc-merchant">${escapeHtml(sample.cat.merchant)}</span>
        <span class="sc-fc-amt">${escapeHtml(sample.cat.amount)}</span>
        <span class="${pillClass}">${escapeHtml(pillText)}</span>
        ${timerHtml}
      </button>`;
  }

  function formatSplitAmountHtml(amountStr) {
    const text = String(amountStr || '-¥0.00');
    const dot = text.lastIndexOf('.');
    if (dot <= 0) return `<span class="sc-a-price-int">${escapeHtml(text)}</span>`;
    return `<span class="sc-a-price-int">${escapeHtml(text.slice(0, dot))}</span><span class="sc-a-price-dec">${escapeHtml(text.slice(dot))}</span>`;
  }

  function buildExpandedIslandHtml(config, state, options) {
    const opts = options || {};
    const cat = categoryMeta(state.category);
    const books = availableBooks();
    const stickerDockHtml = config.quickCategory
      ? `<div class="sc-a-sticker-dock" role="group" aria-label="快捷切换分类">
          ${DEMO_CATEGORIES.map(item => {
            const on = item.name === state.category;
            return `<button type="button" class="sc-a-sticker-tile ${on ? 'is-on' : ''}" data-demo-cat="${escapeHtml(item.name)}" aria-pressed="${on}">
              ${on ? '<span class="sc-a-tile-badge" aria-hidden="true">✓</span>' : ''}
              <img src="${assetBase}category-icons/${item.icon}" alt="" aria-hidden="true">
              <span>${escapeHtml(item.name)}</span>
            </button>`;
          }).join('')}
        </div>`
      : '';

    const stripCount = (config.quickBook ? 1 : 0) + (config.quickReimburse ? 1 : 0);
    const bookStripBtn = config.quickBook
      ? `<button type="button" class="sc-a-strip-btn sc-a-strip-sky ${state.bookDrawerOpen ? 'is-open' : ''}" data-book-drawer-toggle aria-expanded="${!!state.bookDrawerOpen}">
          <img src="${assetBase}category-icons/family.png" alt="" aria-hidden="true">
          <span class="sc-a-strip-label"><small>账本 · </small>${escapeHtml(state.book)}</span>
          <span class="sc-a-caret" aria-hidden="true">${state.bookDrawerOpen ? '▴' : '▾'}</span>
        </button>`
      : '';
    const reimbStripBtn = config.quickReimburse
      ? `<button type="button" class="sc-a-strip-btn sc-a-strip-reimburse ${state.reimburse ? 'is-on' : ''}" data-demo-reimburse aria-pressed="${state.reimburse}">
          <img src="${assetBase}category-icons/reimbursement.png" alt="" aria-hidden="true">
          <span>${state.reimburse ? '✓ <span class="sc-a-reimb-prefix">已标</span>待报销' : '#待报销'}</span>
        </button>`
      : '';
    const bentoStripHtml = stripCount > 0
      ? `<div class="sc-a-bento-strip ${stripCount === 1 ? 'is-single' : ''}">${bookStripBtn}${reimbStripBtn}</div>`
      : '';

    const bookDrawerHtml = config.quickBook && state.bookDrawerOpen
      ? `<div class="sc-a-book-drawer" role="group" aria-label="选择归属账本">
          ${books.map(name => `
            <button type="button" class="sc-book-chip ${name === state.book ? 'is-on' : ''}" data-demo-book="${escapeHtml(name)}" aria-pressed="${name === state.book}">${name === state.book ? '✓ ' : ''}${escapeHtml(name)}</button>`).join('')}
        </div>`
      : '';

    const undoHtml = config.quickUndo
      ? `<button type="button" class="sc-a-undo-pill" data-demo-undo>↶ 撤销入账</button>`
      : '';
    const statusText = state.dirty
      ? '已实时保存 · 轻触收起 ▴'
      : (opts.rehearsal ? '演示不写账本 · 点空白收起' : '点选即改 · 轻触收起 ▴');

    return `
      <div class="sc-expanded-island sc-ticket-island" data-expanded-island>
        <div class="sc-a-top">
          <span class="sc-a-avatar">
            <img src="${assetBase}category-icons/${cat.icon}" alt="">
            <span class="sc-a-wx-dot" aria-hidden="true"><svg class="budget-icon"><use href="${assetBase}budget-icons.svg#profile-wechat"/></svg></span>
          </span>
          <div class="sc-a-merch-col">
            <strong>${escapeHtml(cat.merchant)}</strong>
            <div class="sc-a-status-line">
              <span class="sc-a-mint-dot" aria-hidden="true"></span>
              <span class="sc-a-status-text">已入账 · 微信</span>
            </div>
          </div>
          <div class="sc-a-price-col">
            <div class="sc-a-price-main">${formatSplitAmountHtml(cat.amount)}</div>
            <button type="button" class="sc-a-detail-link" data-demo-detail>账单详情 ↗</button>
          </div>
        </div>
        <div class="sc-a-seam" aria-hidden="true"></div>
        <div class="sc-a-bottom">
          ${stickerDockHtml}
          ${bentoStripHtml}
          ${bookDrawerHtml}
          <div class="sc-a-whisper-foot">
            <button type="button" class="sc-a-whisper-collapse" data-demo-collapse>${escapeHtml(statusText)}</button>
            ${undoHtml}
          </div>
          <button type="button" class="sc-a-grabber-hit" data-demo-collapse aria-label="收起灵动浮岛">
            <span class="sc-a-grabber" aria-hidden="true"></span>
          </button>
        </div>
      </div>`;
  }

  function renderShowcase() {
    const stage = $('sc-showcase-stage');
    if (!stage) return;
    const config = readConfig();
    const effectiveExpanded = config.mode === 'MINIMAL' ? false : previewExpanded;
    const well = stage.closest('.sc-showcase-well');
    if (well) well.classList.toggle('is-expanded-well', effectiveExpanded);
    const tabCollapsed = $('sc-preview-tab-collapsed');
    const tabExpanded = $('sc-preview-tab-expanded');
    const hint = $('sc-showcase-hint');
    if (tabCollapsed && tabExpanded) {
      tabCollapsed.classList.toggle('is-on', !effectiveExpanded);
      tabCollapsed.setAttribute('aria-selected', String(!effectiveExpanded));
      tabExpanded.classList.toggle('is-on', effectiveExpanded);
      tabExpanded.setAttribute('aria-selected', String(effectiveExpanded));
      tabExpanded.disabled = config.mode === 'MINIMAL';
    }
    if (hint) {
      if (config.mode === 'MINIMAL') {
        hint.textContent = '极简轻条 · 2 秒自动轻退';
      } else if (effectiveExpanded) {
        hint.textContent = '点选贴纸、账本或标签即改';
      } else {
        hint.textContent = `点按胶囊展开 · 停 ${formatDurationLabel(config.durationMs)}`;
      }
    }
    const sample = { cat: categoryMeta(previewState.category), reimburse: previewState.reimburse };
    stage.innerHTML = effectiveExpanded
      ? buildExpandedIslandHtml(config, previewState, { rehearsal: false })
      : buildCollapsedCapsuleHtml(config, sample, config.mode !== 'MINIMAL', false);

    bindInteractiveCapsuleEvents(stage, config, {
      onExpand: () => {
        if (readConfig().mode === 'MINIMAL') {
          if (typeof notify === 'function') notify('当前为极简轻条模式，切换至「灵动交互浮岛」即可展开编辑');
          return;
        }
        previewExpanded = true;
        renderShowcase();
      },
      onCollapse: () => {
        previewState.bookDrawerOpen = false;
        previewExpanded = false;
        renderShowcase();
      },
      onStateChange: () => {
        renderShowcase();
      },
      onDetail: () => {
        if (typeof notify === 'function') notify('实际记账时点击「账单详情 ↗」可直接查看账单详情页');
      },
      onUndo: () => {
        previewState.reimburse = false;
        previewState.bookDrawerOpen = false;
        previewState.dirty = false;
        previewExpanded = false;
        renderShowcase();
        if (typeof notify === 'function') notify('演练效果：点击「撤销入账」将在 3 秒内撤回刚识别的记录');
      },
    });
  }

  function bindInteractiveCapsuleEvents(root, config, handlers) {
    const expandBtn = root.querySelector('[data-capsule-toggle="expand"]');
    if (expandBtn) expandBtn.onclick = handlers.onExpand;
    root.querySelectorAll('[data-demo-collapse]').forEach(btn => {
      btn.onclick = () => {
        previewState.bookDrawerOpen = false;
        handlers.onCollapse();
      };
    });
    const detailBtn = root.querySelector('[data-demo-detail]');
    if (detailBtn) detailBtn.onclick = handlers.onDetail;
    const undoBtn = root.querySelector('[data-demo-undo]');
    if (undoBtn) undoBtn.onclick = handlers.onUndo;
    const drawerBtn = root.querySelector('[data-book-drawer-toggle]');
    if (drawerBtn) {
      drawerBtn.onclick = () => {
        previewState.bookDrawerOpen = !previewState.bookDrawerOpen;
        handlers.onStateChange();
      };
    }
    const reimburseBtn = root.querySelector('[data-demo-reimburse]');
    if (reimburseBtn) {
      reimburseBtn.onclick = () => {
        previewState.reimburse = !previewState.reimburse;
        previewState.dirty = true;
        handlers.onStateChange();
      };
    }
    root.querySelectorAll('[data-demo-cat]').forEach(btn => {
      btn.onclick = () => {
        previewState.category = btn.getAttribute('data-demo-cat') || '餐饮';
        previewState.dirty = true;
        handlers.onStateChange();
      };
    });
    root.querySelectorAll('[data-demo-book]').forEach(btn => {
      btn.onclick = () => {
        previewState.book = btn.getAttribute('data-demo-book') || '日常账本';
        previewState.bookDrawerOpen = false;
        previewState.dirty = true;
        handlers.onStateChange();
      };
    });
  }

  function renderCustomizer() {
    const config = readConfig();
    document.querySelectorAll('#recognition-settings [data-capsule-mode]').forEach(btn => {
      const checked = btn.getAttribute('data-capsule-mode') === config.mode;
      btn.setAttribute('aria-checked', String(checked));
    });
    const durTrack = $('sc-duration-track');
    if (durTrack) durTrack.classList.toggle('is-muted', config.mode === 'MINIMAL');
    document.querySelectorAll('#recognition-settings [data-capsule-duration]').forEach(btn => {
      const ms = Number(btn.getAttribute('data-capsule-duration'));
      btn.setAttribute('aria-checked', String(ms === config.durationMs));
      btn.disabled = config.mode === 'MINIMAL';
    });
    const capRow = $('sc-cap-row');
    if (capRow) capRow.hidden = config.mode === 'MINIMAL';
    document.querySelectorAll('#recognition-settings [data-capsule-cap]').forEach(btn => {
      const key = btn.getAttribute('data-capsule-cap');
      if (key) btn.setAttribute('aria-pressed', String(!!config[key]));
    });
  }

  function syncHeroAndStats() {
    const stats = computeMonthlyAutoStats();
    const countEl = $('sc-auto-count');
    const rateEl = $('sc-auto-rate');
    const heroSub = $('sc-hero-sub');
    if (countEl) countEl.textContent = String(stats.autoCount);
    if (rateEl) {
      rateEl.textContent = stats.postedTotal > 0 ? `占本月 ${stats.rate}%` : '等待首笔自动识别';
      rateEl.classList.toggle('is-neutral', stats.postedTotal === 0);
    }
    if (heroSub) {
      heroSub.textContent = stats.autoCount > 0
        ? `本月累计记录 ${stats.postedTotal} 笔，自动捕获分担了 ${stats.autoCount} 笔`
        : '支持支付完成页自动抓取与摇一摇截图即时入账';
    }

    const snap = captureSnapshot();
    const health = snap.health;
    const statusBtn = $('sc-hero-status');
    const statusText = $('sc-hero-status-text');
    const list = typeof automatic === 'object' && Array.isArray(automatic?.applications) ? automatic.applications : [];
    const activeAppCount = (automatic?.enabled)
      ? list.filter(item => item.selected && item.installed).length
      : 0;
    const shakeOn = !!(typeof channels === 'object' && channels?.ocr?.enabled);

    if (statusBtn && statusText) {
      const needsRepair = !!((health.enabled || shakeOn) && !health.ready && snap.backend === 'accessibility');
      const isActive = snap.backend !== 'none' && health.ready && (activeAppCount > 0 || shakeOn);
      statusBtn.classList.toggle('is-warn', needsRepair || !isActive);
      if (needsRepair) {
        statusText.textContent = health.serviceDisconnectedWhilePermitted ? '服务需唤醒 · 点此一键修复' : '权限待完善 · 点此检查';
      } else if (snap.backend === 'privilege' && isActive) {
        statusText.textContent = '特权识别运行中 · 无需无障碍';
      } else if (snap.backend === 'accessibility' && isActive) {
        statusText.textContent = '无障碍识别运行中 · 守护正常';
      } else if (snap.backend === 'none') {
        const pState = String(snap.privilege?.state || '');
        if (pState === 'NOT_INSTALLED' && !health.permitted) statusText.textContent = '安装 Shizuku 或在下方开启无障碍识别';
        else if (pState === 'NOT_RUNNING') statusText.textContent = 'Shizuku 未运行 · 请在管理器中启动';
        else if (pState === 'NO_PERMISSION') statusText.textContent = 'Shizuku 未授权 · 请授权 77记账';
        else if (pState === 'READY') statusText.textContent = '特权就绪 · 请在下方选择识别方式';
        else if (!health.permitted) statusText.textContent = '尚未授权 · 请在下方开启无障碍识别';
        else statusText.textContent = '识别待连接 · 点此检查';
      } else {
        statusText.textContent = '未启用自动捕获 · 开启下方渠道即可';
      }
    }

    const metricChannels = $('sc-metric-channels');
    if (metricChannels) metricChannels.textContent = `${activeAppCount} / ${APPS.length} 已开`;

    const config = readConfig();
    const metricDuration = $('sc-metric-duration');
    if (metricDuration) {
      metricDuration.textContent = config.mode === 'MINIMAL' ? '2.0 秒轻条' : formatDurationLabel(config.durationMs);
    }

    const entryMeta = $('profile-recognition-meta');
    if (entryMeta) {
      if ((health.enabled || shakeOn) && !health.ready) entryMeta.textContent = '需修复';
      else if (activeAppCount > 0) entryMeta.textContent = `${activeAppCount} 项已开`;
      else if (shakeOn) entryMeta.textContent = '摇一摇';
      else entryMeta.textContent = '未开启';
    }

    const ruleCount = countActiveRules();
    const metricRules = $('sc-metric-rules');
    if (metricRules) metricRules.textContent = `${ruleCount} 条生效 ›`;
    const rulesBadge = $('sc-rules-badge');
    if (rulesBadge) rulesBadge.textContent = `${ruleCount} 条规则 ›`;
  }

  function syncChannelCards() {
    const appsMap = new Map();
    const list = typeof automatic === 'object' && Array.isArray(automatic?.applications) ? automatic.applications : [];
    list.forEach(item => { if (item?.packageName) appsMap.set(item.packageName, item); });
    const masterOn = !!(typeof automatic === 'object' && automatic?.enabled);

    APPS.forEach(app => {
      const item = appsMap.get(app.pkg);
      const installed = item ? !!item.installed : true;
      const selected = item ? !!item.selected : false;
      const running = masterOn && selected && installed;
      const pending = !masterOn && selected && installed;
      const testing = item?.coverage === 'testing';

      if (app.bento) {
        const card = $(`sc-bento-${app.key}`);
        const sub = $(`profile-${app.key}-status`);
        if (card) card.classList.toggle('is-off', !running);
        if (sub) {
          if (!installed) sub.textContent = '未安装此应用';
          else if (running) sub.textContent = app.short;
          else if (pending) sub.textContent = '已选中 · 待开启守护';
          else sub.textContent = '点击右侧开关开启';
        }
      } else {
        const tile = $(`profile-${app.key}`);
        const sub = $(`profile-${app.key}-status`);
        if (tile) {
          tile.classList.toggle('is-on', running);
          tile.classList.toggle('is-pending', pending || (testing && running));
          tile.classList.toggle('is-missing', !installed);
        }
        if (sub) {
          if (!installed) sub.textContent = '未安装';
          else if (running) sub.textContent = testing ? '测试适配中' : '已守护';
          else if (pending) sub.textContent = '待开启';
          else sub.textContent = testing ? '适配中' : '未开启';
        }
      }
    });

    const shakeDesc = $('profile-shake-description');
    if (shakeDesc) {
      const shake = typeof channels === 'object' ? channels?.ocr : null;
      const health = typeof captureHealth === 'object' && captureHealth ? captureHealth : {};
      if (shake?.enabled) {
        if (health.enabled && !health.ready) shakeDesc.textContent = '已开启 · 需检查后台守护权限';
        else if (!shake.permitted) shakeDesc.textContent = '已开启 · 等待系统授权';
        else shakeDesc.textContent = '守护就绪 · 支付页摇动手机即记';
      } else if (shake?.permitted) {
        shakeDesc.textContent = '已暂停 · 系统权限仍在，随开随用';
      } else {
        shakeDesc.textContent = '开启后摇动手机即可截取当前页';
      }
    }
  }

  function syncHealthPods() {
    const snap = captureSnapshot();
    const health = snap.health;
    const diag = readDiagnostics();
    const privilegeReady = String(snap.privilege?.state || '') === 'READY';
    const usePrivilege = snap.backend === 'privilege' || (snap.backend === 'none' && (snap.preference === 'PRIVILEGE' || (snap.preference === 'AUTO' && privilegeReady)));
    const accOk = !!(health.permitted || diag.accessibilityEnabled);
    const batOk = !!diag.batteryOptimizationIgnored;
    const lockCount = (diag.taskLockConfirmed ? 1 : 0) + (diag.autostartConfirmed ? 1 : 0);
    const lockOk = lockCount === 2;

    const accPod = $('sc-pod-accessibility');
    const accState = $('sc-pod-acc-state');
    const accLabel = $('sc-pod-acc-label');
    if (accPod && accState) {
      if (usePrivilege) {
        if (accLabel) accLabel.textContent = '特权识别';
        accPod.classList.toggle('is-warn', !privilegeReady);
        accState.textContent = privilegeStateText(snap.privilege?.state);
        accPod.onclick = () => podAction('open:privilege', '请在 Shizuku 管理器中完成授权');
      } else {
        if (accLabel) accLabel.textContent = '无障碍监听';
        accPod.classList.toggle('is-warn', !accOk);
        if (health.serviceDisconnectedWhilePermitted) accState.textContent = '服务待重连';
        else accState.textContent = accOk ? '已连接' : '待开启';
        accPod.onclick = () => podAction('open:accessibility', '无障碍监听需在 Android 系统设置中授权');
      }
    }

    const batPod = $('sc-pod-battery');
    const batState = $('sc-pod-bat-state');
    if (batPod && batState) {
      batPod.classList.toggle('is-warn', !batOk);
      batState.textContent = batOk ? '已放行' : '建议设无限制';
    }

    const lockPod = $('sc-pod-tasklock');
    const lockState = $('sc-pod-lock-state');
    if (lockPod && lockState) {
      lockPod.classList.toggle('is-warn', !lockOk);
      if (lockOk) lockState.textContent = '两项已确认';
      else if (lockCount === 1) lockState.textContent = '已完成 1 / 2';
      else lockState.textContent = '按需设置';
    }
  }

  function clearRehearsal() {
    rehearsalTimers.forEach(id => clearTimeout(id));
    rehearsalTimers = [];
    previewState.bookDrawerOpen = false;
    const existing = $('t2-capsule-rehearsal');
    if (existing) existing.remove();
    const screen = $('recognition-settings');
    if (screen) screen.classList.remove('is-rehearsal-active');
  }

  function renderRehearsalExpanded(slot, config) {
    clearTimeoutListOnly();
    const wrap = document.createElement('div');
    wrap.className = 'sc-rehearsal-island-wrap';
    wrap.innerHTML = buildExpandedIslandHtml(config, previewState, { rehearsal: true });
    slot.replaceChildren(wrap);
    bindInteractiveCapsuleEvents(wrap, config, {
      onExpand: () => {},
      onCollapse: () => {
        renderRehearsalCollapsed(slot, config);
      },
      onStateChange: () => {
        renderRehearsalExpanded(slot, config);
      },
      onDetail: () => {
        clearRehearsal();
        if (typeof notify === 'function') notify('演练已退出，真记账时此处将直达账单详情');
      },
      onUndo: () => {
        clearRehearsal();
        if (typeof notify === 'function') notify('已模拟撤销刚才的演练账单');
      },
    });
  }

  function clearTimeoutListOnly() {
    rehearsalTimers.forEach(id => clearTimeout(id));
    rehearsalTimers = [];
  }

  function renderRehearsalCollapsed(slot, config) {
    clearTimeoutListOnly();
    const stayMs = config.mode === 'MINIMAL' ? 2000 : config.durationMs;
    const sample = { cat: categoryMeta(previewState.category), reimburse: previewState.reimburse };
    slot.innerHTML = `${buildCollapsedCapsuleHtml(config, sample, true, true)}
      <span class="sc-rehearsal-tag">${config.mode === 'MINIMAL' ? '极简轻条 · 2 秒自动轻退（点空白结束）' : `轻触浮岛展开操作 · 停留 ${formatDurationLabel(stayMs)}`}</span>`;

    const bar = slot.querySelector('.sc-fc-timer-bar');
    if (bar) {
      bar.style.transition = `transform ${stayMs}ms linear`;
      requestAnimationFrame(() => {
        bar.style.transform = 'scaleX(0)';
      });
    }

    const capBtn = slot.querySelector('.sc-float-capsule');
    if (capBtn) {
      capBtn.onclick = () => {
        if (config.mode === 'MINIMAL') {
          clearRehearsal();
          if (typeof notify === 'function') notify('当前为极简静默轻条，仅作轻声提示');
          return;
        }
        renderRehearsalExpanded(slot, config);
      };
    }

    rehearsalTimers.push(setTimeout(() => {
      clearRehearsal();
      if (typeof notify === 'function') notify('胶囊已按设置超时温和收起');
    }, stayMs));
  }

  function startRehearsal() {
    clearRehearsal();
    const screen = $('recognition-settings');
    if (screen) screen.classList.add('is-rehearsal-active');
    const config = readConfig();
    const host = document.createElement('div');
    host.id = 't2-capsule-rehearsal';
    host.innerHTML = `
      <div class="sc-rehearsal-scrim" id="sc-rehearsal-scrim" aria-hidden="true"></div>
      <div class="sc-rehearsal-slot" id="sc-rehearsal-slot" role="region" aria-label="灵动胶囊实景演练">
        <div class="sc-rehearsal-stage-pill">
          <span class="sc-pulse-ring" aria-hidden="true"></span>
          <span>正在捕获微信支付账单</span>
          <span class="sc-pulse-app">自动识别中</span>
        </div>
        <span class="sc-rehearsal-tag">实景演练 · 不会写入真实账本（轻触空白可退出）</span>
      </div>`;
    document.body.appendChild(host);

    const scrim = $('sc-rehearsal-scrim');
    const slot = $('sc-rehearsal-slot');
    if (scrim) scrim.onclick = () => clearRehearsal();
    rehearsalTimers.push(setTimeout(() => {
      if (slot && document.body.contains(host)) {
        renderRehearsalCollapsed(slot, config);
      }
    }, 850));
  }

  function backendStatusText(snap, value) {
    if (value === 'AUTO') {
      if (snap.backend === 'privilege') return '当前走特权识别';
      if (snap.backend === 'accessibility') return '当前走无障碍';
      return '当前不可用';
    }
    if (value === 'PRIVILEGE') return privilegeStateText(snap.privilege?.state);
    return snap.health.permitted ? '系统服务已开启' : '系统服务未开启';
  }

  function syncBackendSelector() {
    const snap = captureSnapshot();
    document.querySelectorAll('#recognition-settings [data-capture-backend]').forEach(btn => {
      const value = String(btn.getAttribute('data-capture-backend') || '').toUpperCase();
      btn.setAttribute('aria-checked', String(value === snap.preference));
      const status = btn.querySelector('.sc-backend-state');
      if (status) status.textContent = backendStatusText(snap, value);
    });
    const actionSlot = $('sc-backend-action');
    if (actionSlot) {
      const privilegeSelected = snap.preference === 'PRIVILEGE';
      const state = String(snap.privilege?.state || '');
      const action = (privilegeSelected && state === 'NOT_INSTALLED') ? { text: '安装 Shizuku', bridge: 'openShizukuManager', fallback: '请在应用商店安装 Shizuku' }
        : (privilegeSelected && state === 'NOT_RUNNING') ? { text: '打开 Shizuku 启动', bridge: 'openShizukuManager', fallback: '请打开 Shizuku 管理器启动服务' }
        : (privilegeSelected && state === 'NO_PERMISSION') ? { text: '授权 77记账', bridge: 'requestPrivilegeAuth', fallback: '请在 Shizuku 中授权 77记账' }
        : null;
      actionSlot.hidden = !action;
      if (action) {
        actionSlot.textContent = action.text;
        actionSlot.setAttribute('data-backend-action', action.bridge);
        actionSlot.setAttribute('data-backend-fallback', action.fallback);
      }
    }
  }

  function bindEventsOnce() {
    if (listenersBound) return;
    const root = $('recognition-settings');
    if (!root) return;
    listenersBound = true;

    const tabCollapsed = $('sc-preview-tab-collapsed');
    const tabExpanded = $('sc-preview-tab-expanded');
    if (tabCollapsed) {
      tabCollapsed.onclick = () => {
        previewExpanded = false;
        renderShowcase();
      };
    }
    if (tabExpanded) {
      tabExpanded.onclick = () => {
        if (readConfig().mode === 'MINIMAL') {
          if (typeof notify === 'function') notify('极简轻条无展开态，请先切换为「灵动交互浮岛」');
          return;
        }
        previewExpanded = true;
        renderShowcase();
      };
    }

    root.querySelectorAll('[data-capture-backend]').forEach(btn => {
      btn.onclick = () => {
        const next = String(btn.getAttribute('data-capture-backend') || 'AUTO').toUpperCase();
        const b = bridge();
        if (b && typeof b.setCaptureBackend === 'function') {
          try {
            const res = safeParse(b.setCaptureBackend(next));
            if (!res || res.ok !== true) {
              if (typeof notify === 'function') notify(res?.message || '切换识别方式失败，请重试');
              return;
            }
          } catch {
            if (typeof notify === 'function') notify('切换识别方式失败，请重试');
            return;
          }
        }
        backendPreferenceOverride = next;
        syncBackendSelector();
      };
    });
    const backendAction = $('sc-backend-action');
    if (backendAction) {
      backendAction.onclick = () => {
        const method = backendAction.getAttribute('data-backend-action');
        const fallback = backendAction.getAttribute('data-backend-fallback') || '请在 Shizuku 中完成设置';
        const b = bridge();
        if (method && b && typeof b[method] === 'function') b[method]();
        else if (typeof notify === 'function') notify(fallback);
      };
    }

    root.querySelectorAll('[data-capsule-mode]').forEach(btn => {
      btn.onclick = () => {
        const nextMode = btn.getAttribute('data-capsule-mode') || 'ISLAND';
        const next = writeConfig({ ...readConfig(), mode: nextMode });
        if (next.mode === 'MINIMAL') previewExpanded = false;
        renderCustomizer();
        renderShowcase();
        syncHeroAndStats();
      };
    });

    root.querySelectorAll('[data-capsule-duration]').forEach(btn => {
      btn.onclick = () => {
        const durationMs = Number(btn.getAttribute('data-capsule-duration')) || 5000;
        writeConfig({ ...readConfig(), durationMs });
        renderCustomizer();
        renderShowcase();
        syncHeroAndStats();
      };
    });

    root.querySelectorAll('[data-capsule-cap]').forEach(btn => {
      btn.onclick = () => {
        const key = btn.getAttribute('data-capsule-cap');
        if (!key) return;
        const current = readConfig();
        writeConfig({ ...current, [key]: !current[key] });
        renderCustomizer();
        renderShowcase();
      };
    });

    const openRules = () => {
      if (window.ThemeTwoBackup?.setRulesReturn) {
        window.ThemeTwoBackup.setRulesReturn('recognition-settings', 'sc-rules-entry');
      }
      window.LedgerMerchantRules?.openSheet?.();
    };
    if ($('sc-rules-entry')) $('sc-rules-entry').onclick = openRules;
    if ($('sc-rules-pill')) $('sc-rules-pill').onclick = openRules;
    if ($('sc-metric-rules-btn')) $('sc-metric-rules-btn').onclick = openRules;

    const handleRepair = () => {
      const b = bridge();
      if (b && typeof b.repairCapture === 'function') {
        b.repairCapture();
      } else if (typeof notify === 'function') {
        notify('后台修复引导需要在 Android 真机中打开');
      }
    };
    if ($('sc-repair-btn')) $('sc-repair-btn').onclick = handleRepair;
    if ($('sc-hero-status')) {
      $('sc-hero-status').onclick = () => {
        const health = typeof captureHealth === 'object' && captureHealth ? captureHealth : {};
        if (health.enabled && !health.ready) handleRepair();
        else startRehearsal();
      };
    }

    if ($('sc-pod-battery')) {
      $('sc-pod-battery').onclick = () => podAction('open:battery', '请在 Android 系统电池设置中设为「无限制」');
    }
    if ($('sc-pod-tasklock')) {
      $('sc-pod-tasklock').onclick = () => podAction('open:task_lock', '请在系统最近任务中为本应用上锁');
    }
  }

  function syncSettings() {
    bindEventsOnce();
    syncHeroAndStats();
    syncBackendSelector();
    renderCustomizer();
    renderShowcase();
    syncChannelCards();
    syncHealthPods();
  }

  function onOpen() {
    clearRehearsal();
    syncSettings();
  }

  function template(assets) {
    assetBase = assets || 'themes/theme-2/assets/';
    const bentoCards = APPS.filter(a => a.bento).map(app => {
      const cls = app.key === 'wechat' ? 'sc-bento-wx' : 'sc-bento-ali';
      return `
        <div class="sc-bento-card ${cls}" id="sc-bento-${app.key}">
          <div class="sc-bento-top">
            <span class="sc-bento-ico"><svg class="budget-icon" aria-hidden="true"><use href="${assetBase}budget-icons.svg#profile-${app.key}"/></svg></span>
            <button type="button" class="switch" id="profile-${app.key}" data-payment-app="${app.pkg}" role="switch" aria-checked="false" aria-labelledby="profile-${app.key}-name" aria-describedby="profile-${app.key}-status"></button>
          </div>
          <div>
            <span class="sc-bento-name" id="profile-${app.key}-name">${app.bentoTitle || `${app.label}支付`}</span>
            <span class="sc-bento-sub" id="profile-${app.key}-status">${app.short}</span>
          </div>
        </div>`;
    }).join('');

    const brandTiles = APPS.filter(a => !a.bento).map(app => `
      <button type="button" class="sc-app-tile" id="profile-${app.key}" data-payment-app="${app.pkg}" role="switch" aria-checked="false" aria-labelledby="profile-${app.key}-name" aria-describedby="profile-${app.key}-status">
        <svg aria-hidden="true"><use href="${assetBase}payment-app-icons.svg#${app.key}"/></svg>
        <span class="sc-app-tile-name" id="profile-${app.key}-name">${app.label}</span>
        <span class="sc-app-tile-status" id="profile-${app.key}-status">未开启</span>
      </button>`).join('');

    return `
      <section class="screen app profile-page" id="recognition-settings" aria-labelledby="recognition-settings-title">
        <header class="sc-header">
          <button type="button" class="sc-header-back" onclick="closeRecognitionSettings()" aria-label="返回">
            <svg class="budget-icon" aria-hidden="true"><use href="${assetBase}budget-icons.svg#chevron-right"/></svg>
          </button>
          <h1 id="recognition-settings-title" tabindex="-1">自动记账 · 灵动胶囊</h1>
          <button type="button" class="sc-header-pill" id="profile-sandbox-demo" onclick="runAutoCaptureSandboxDemo()">
            <span class="sc-header-pill-face">✦ 实景演练</span>
          </button>
        </header>

        <div class="sc-stack">
          <article class="sc-hero-card">
            <div class="sc-hero-top">
              <button type="button" class="sc-hero-status" id="sc-hero-status">
                <span class="sc-hero-status-face">
                  <span class="sc-status-dot" aria-hidden="true"></span>
                  <span id="sc-hero-status-text">守护运行中</span>
                </span>
              </button>
              <span class="sc-hero-speed">无感捕获 · 1.2s 内入账</span>
            </div>

            <div class="sc-hero-main">
              <div class="sc-hero-kpi">
                <span class="sc-hero-kpi-label" id="sc-hero-month-label">本月自动入账</span>
                <div class="sc-hero-kpi-row">
                  <strong class="sc-hero-num" id="sc-auto-count">0</strong>
                  <span class="sc-hero-unit">笔</span>
                  <span class="sc-rate-chip" id="sc-auto-rate">等待首笔</span>
                </div>
                <p class="sc-hero-sub" id="sc-hero-sub">支持支付完成页自动抓取与摇一摇截图即时入账</p>
              </div>
              <img class="sc-hero-art" src="${assetBase}smart-capsule-clay.webp" alt="" aria-hidden="true">
            </div>

            <div class="sc-showcase-well">
              <div class="sc-showcase-head">
                <span class="sc-showcase-hint" id="sc-showcase-hint">点击下方胶囊，体验跨应用浮岛联动</span>
                <div class="sc-mini-seg" role="tablist" aria-label="切换预览状态">
                  <button type="button" class="sc-mini-opt is-on" id="sc-preview-tab-collapsed" role="tab" aria-selected="true">收起态</button>
                  <button type="button" class="sc-mini-opt" id="sc-preview-tab-expanded" role="tab" aria-selected="false">展开态</button>
                </div>
              </div>
              <div class="sc-showcase-stage" id="sc-showcase-stage"></div>
            </div>

            <div class="sc-hero-metrics">
              <div class="sc-hero-metric">
                <small>守护渠道</small>
                <strong id="sc-metric-channels">0 / 8 已开</strong>
              </div>
              <div class="sc-hero-metric">
                <small>收起停留</small>
                <strong id="sc-metric-duration">5.0 秒</strong>
              </div>
              <div class="sc-hero-metric">
                <button type="button" class="sc-metric-btn" id="sc-metric-rules-btn">
                  <small>智能规则</small>
                  <strong class="is-accent" id="sc-metric-rules">0 条生效 ›</strong>
                </button>
              </div>
            </div>
          </article>

          <article class="sc-white-card" aria-labelledby="sc-backend-title">
            <div class="sc-card-head">
              <h2 class="sc-card-title" id="sc-backend-title">识别方式</h2>
              <span class="sc-card-meta">按设备条件选择</span>
            </div>
            <div class="sc-backend-grid" role="radiogroup" aria-label="选择识别方式">
              <button type="button" class="sc-backend-tile" data-capture-backend="AUTO" role="radio" aria-checked="true">
                <span class="sc-mode-check" aria-hidden="true">✓</span>
                <strong>自动（推荐）</strong>
                <small>有 Shizuku 时用特权识别，否则回退系统无障碍</small>
                <span class="sc-backend-state">当前不可用</span>
              </button>
              <button type="button" class="sc-backend-tile" data-capture-backend="PRIVILEGE" role="radio" aria-checked="false">
                <span class="sc-mode-check" aria-hidden="true">✓</span>
                <strong>Shizuku 特权</strong>
                <small>不开启系统无障碍，需要安装 Shizuku 并授权</small>
                <span class="sc-backend-state">状态未知</span>
              </button>
              <button type="button" class="sc-backend-tile" data-capture-backend="ACCESSIBILITY" role="radio" aria-checked="false">
                <span class="sc-mode-check" aria-hidden="true">✓</span>
                <strong>系统无障碍</strong>
                <small>传统方式，需要在系统设置中开启页面识别服务</small>
                <span class="sc-backend-state">系统服务未开启</span>
              </button>
            </div>
            <button type="button" class="sc-backend-action" id="sc-backend-action" hidden></button>
          </article>

          <article class="sc-white-card" aria-labelledby="sc-customizer-title">
            <div class="sc-card-head">
              <h2 class="sc-card-title" id="sc-customizer-title">胶囊形态与交互</h2>
              <span class="sc-card-meta">即时同步全屏浮窗</span>
            </div>
            <div class="sc-mode-grid" role="radiogroup" aria-label="选择灵动胶囊模式">
              <button type="button" class="sc-mode-tile" data-capsule-mode="ISLAND" role="radio" aria-checked="true">
                <span class="sc-mode-check" aria-hidden="true">✓</span>
                <div class="sc-mode-wire" aria-hidden="true">
                  <div class="sc-wire-island">
                    <div class="sc-wire-row"><span class="sc-wire-dot"></span><span class="sc-wire-bar"></span><span class="sc-wire-pill"></span></div>
                    <div class="sc-wire-chips"><span class="sc-wire-chip-on"></span><span class="sc-wire-chip-off"></span><span class="sc-wire-chip-blue"></span></div>
                  </div>
                </div>
                <div>
                  <span class="sc-mode-name">灵动交互浮岛</span>
                  <span class="sc-mode-desc">可改分类、账本与报销</span>
                </div>
              </button>
              <button type="button" class="sc-mode-tile" data-capsule-mode="MINIMAL" role="radio" aria-checked="false">
                <span class="sc-mode-check" aria-hidden="true">✓</span>
                <div class="sc-mode-wire" aria-hidden="true">
                  <div class="sc-wire-minimal"><span class="sc-wire-minimal-dot"></span><span class="sc-wire-minimal-bar"></span><span class="sc-wire-pill"></span></div>
                </div>
                <div>
                  <span class="sc-mode-name">极简静默轻条</span>
                  <span class="sc-mode-desc">2s 轻声提示 · 零打扰</span>
                </div>
              </button>
            </div>
            <div class="sc-sub-row">
              <span class="sc-sub-label">收起后停留</span>
              <div class="sc-seg-track" id="sc-duration-track" role="radiogroup" aria-label="选择胶囊收起停留时长">
                <button type="button" class="sc-seg-opt" data-capsule-duration="3500" role="radio" aria-checked="false">3.5秒 · 快速</button>
                <button type="button" class="sc-seg-opt" data-capsule-duration="5000" role="radio" aria-checked="true">5秒 · 标准</button>
                <button type="button" class="sc-seg-opt" data-capsule-duration="8000" role="radio" aria-checked="false">8秒 · 从容</button>
              </div>
            </div>
            <div class="sc-sub-row" id="sc-cap-row">
              <span class="sc-sub-label">展开可改项</span>
              <div class="sc-cap-chips" role="group" aria-label="展开胶囊可快捷操作项">
                <button type="button" class="sc-micro-chip" data-capsule-cap="quickCategory" data-cap-tone="peach" aria-pressed="true">改分类</button>
                <button type="button" class="sc-micro-chip" data-capsule-cap="quickBook" data-cap-tone="sky" aria-pressed="true">切账本</button>
                <button type="button" class="sc-micro-chip" data-capsule-cap="quickReimburse" data-cap-tone="mint" aria-pressed="true">#待报销</button>
                <button type="button" class="sc-micro-chip" data-capsule-cap="quickUndo" data-cap-tone="well" aria-pressed="true">3s 撤销</button>
              </div>
            </div>
          </article>

          <article class="sc-white-card" aria-labelledby="sc-matrix-title">
            <div class="sc-card-head">
              <h2 class="sc-card-title" id="sc-matrix-title">监控渠道矩阵</h2>
              <div class="sc-matrix-head-right">
                <label for="profile-income-auto" id="profile-income-auto-name">收款同步入账</label>
                <button type="button" class="switch" id="profile-income-auto" role="switch" aria-checked="false" aria-labelledby="profile-income-auto-name" aria-describedby="profile-income-auto-status"></button>
                <span id="profile-income-auto-status" hidden>未开启</span>
              </div>
            </div>
            <div class="sc-bento-pair">${bentoCards}</div>
            <div class="sc-subgrid-head">
              <strong>常用消费平台</strong>
              <small id="sc-app-grid-summary">轻触卡片即可开启或关闭</small>
            </div>
            <div class="sc-app-grid">${brandTiles}</div>
          </article>

          <article class="sc-tool-card" aria-label="辅助识别与智能规则">
            <div class="sc-tool-row">
              <span class="profile-icon" data-tone="butter"><svg class="budget-icon" aria-hidden="true"><use href="${assetBase}budget-icons.svg#profile-shake"/></svg></span>
              <button type="button" class="sc-tool-copy" data-channel-info="ocr">
                <strong id="profile-shake-name">摇一摇截图补录</strong>
                <small id="profile-shake-description">开启后摇动手机即可截取当前页</small>
              </button>
              <button type="button" class="switch" id="profile-shake" data-channel="ocr" role="switch" aria-checked="false" aria-labelledby="profile-shake-name" aria-describedby="profile-shake-description"></button>
            </div>
            <div class="sc-tool-row">
              <span class="profile-icon" data-tone="lavender"><svg class="budget-icon" aria-hidden="true"><use href="${assetBase}budget-icons.svg#layers-line"/></svg></span>
              <button type="button" class="sc-tool-copy" id="sc-rules-entry">
                <strong>智能归类与店名美化</strong>
                <small id="sc-rules-sub">商户习惯记住分类，杂乱名称自动美化</small>
              </button>
              <button type="button" class="sc-dainty-pill" id="sc-rules-pill" aria-label="管理智能规则">
                <span class="sc-dainty-face" id="sc-rules-badge">0 条规则 ›</span>
              </button>
            </div>
          </article>

          <article class="sc-white-card" aria-labelledby="sc-health-title">
            <div class="sc-card-head">
              <h2 class="sc-card-title" id="sc-health-title">后台守护体检</h2>
              <button type="button" class="sc-dainty-pill is-peach" id="sc-repair-btn">
                <span class="sc-dainty-face">一键修复 ›</span>
              </button>
            </div>
            <div class="sc-health-pods">
              <button type="button" class="sc-health-pod" id="sc-pod-accessibility">
                <small id="sc-pod-acc-label">无障碍监听</small>
                <strong id="sc-pod-acc-state">待检查</strong>
              </button>
              <button type="button" class="sc-health-pod" id="sc-pod-battery">
                <small>后台省电</small>
                <strong id="sc-pod-bat-state">待检查</strong>
              </button>
              <button type="button" class="sc-health-pod" id="sc-pod-tasklock">
                <small>锁屏与自启</small>
                <strong id="sc-pod-lock-state">待检查</strong>
              </button>
            </div>
            <div class="sc-privacy-foot">
              <div class="sc-privacy-note">
                <svg class="budget-icon" aria-hidden="true"><use href="${assetBase}budget-icons.svg#shield-check"/></svg>
                <span>仅识别支付结果金额，全程本地解析不上传</span>
              </div>
              <button type="button" class="sc-help-link" id="recognition-settings-help" onclick="settingsHelp()">使用说明 ›</button>
            </div>
          </article>
        </div>
      </section>`;
  }

  window.themeTwoSmartCapsulePage = template;
  window.ThemeTwoSmartCapsule = Object.freeze({
    onOpen,
    syncSettings,
    startRehearsal,
    clearRehearsal,
    getConfig: readConfig,
  });
})();
