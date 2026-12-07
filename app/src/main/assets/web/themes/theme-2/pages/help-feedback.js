'use strict';

(() => {
  let assetBase = window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/';
  let returnScreen = 'settings';
  let returnFocusId = 'profile-feedback';
  let openFaqId = 'capture';
  let pollFilter = 'all';
  let detailEnvExpanded = false;
  let boundHub = false;
  let boundDetail = false;

  const CATEGORIES = [
    { value: 'recognition', label: '账单识别', tone: 'peach', icon: 'scan' },
    { value: 'sync_vip', label: '同步与会员', tone: 'lavender', icon: 'cloud' },
    { value: 'suggestion', label: '功能建议', tone: 'butter', icon: 'bulb' },
    { value: 'other', label: '其他问题', tone: 'sky', icon: 'msg' },
  ];
  const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map(c => [c.value, c]));

  const POLL_STATUS_MAP = {
    in_progress: '打磨中',
    planned: '规划中',
    shipped: '已上线',
  };

  const RANK_TONES = ['peach', 'butter', 'sky', 'mint', 'lavender'];

  const GUIDE_ITEMS = [
    {
      id: 'capture',
      code: 'Q1',
      tone: 'peach',
      topic: '防漏记保活',
      icon: 'scan',
      q: '锁屏或切后台后，为什么偶尔漏记？',
      a: '系统省电可能回收无障碍识屏服务，完成两步即可稳定常驻守护：',
      steps: ['① 电池设为无限制', '② 后台卡片加锁'],
      cta: '去设置 ›',
    },
    {
      id: 'import',
      code: 'Q2',
      tone: 'sky',
      topic: '微信支导账',
      icon: 'doc',
      q: '如何导入微信、支付宝加密账单或钱迹表格？',
      a: '支持官方导出的 .xlsx / .csv 与加密 ZIP 内存流式直读，自动跳过已记账单并对齐跨期退款：',
      steps: ['① 导出个人对账单', '② 选账单输入 6 位码'],
      cta: '去导账 ›',
    },
    {
      id: 'backup',
      code: 'Q3',
      tone: 'mint',
      topic: '换机与备份',
      icon: 'shield',
      q: '不注册云端账号，换手机怎么防止账单丢失？',
      a: '77 记账默认纯本机运行，选定手机目录开启自动备份即可滚动保留最近 5 份完整加密包：',
      steps: ['① 开启本地自动备份', '② 新机一键恢复 ZIP'],
      cta: '去备份 ›',
    },
    {
      id: 'sync',
      code: 'Q4',
      tone: 'lavender',
      topic: '云同步恢复',
      icon: 'cloud',
      q: '多账本云同步与离线恢复码如何保护数据安全？',
      a: '仅在主动登录同步后按账本独立隔离加密同步；注册生成的离线恢复码可随时免客服找回：',
      steps: ['① 账本独立隔离同步', '② 截图默认仅留本机'],
      cta: '看隐私 ›',
    },
  ];

  const svg = {
    back: () => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>`,
    chevDown: `<svg class="hf-faq-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`,
    pen: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`,
    star4: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4L12 2z"/></svg>`,
    spark: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3z"/></svg>`,
    scan: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 12h10"/></svg>`,
    doc: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M12 18v-6m-3 3 3 3 3-3"/></svg>`,
    shield: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>`,
    cloud: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg>`,
    bulb: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6M10 22h4"/></svg>`,
    msg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>`,
    clip: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>`,
    bolt: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/></svg>`,
  };

  function bridge() {
    return typeof native !== 'undefined' && native ? native : window.LedgerNative;
  }

  function esc(val) {
    if (typeof escapeText === 'function') return escapeText(val);
    return String(val ?? '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    })[ch]);
  }

  function readDiag() {
    const b = bridge();
    if (!b?.supportDiagnostics) return null;
    try {
      return JSON.parse(b.supportDiagnostics());
    } catch (_) {
      return null;
    }
  }

  function formatStamp(iso) {
    if (!iso) return '';
    const dt = new Date(iso);
    if (!Number.isFinite(dt.getTime())) return '';
    if (typeof localTime === 'function') return localTime(dt.getTime()).replace('T', ' ');
    return dt.toLocaleString('zh-CN', { hour12: false });
  }

  function supportData() {
    return window.LedgerSupport?._internalState?.() || {
      loggedIn: false,
      vip: false,
      unreadCount: 0,
      items: [],
      loadingList: false,
      error: '',
      polls: [],
      localIntents: [],
      votingPollId: '',
      currentTicket: null,
      currentMessages: [],
      loadingDetail: false,
      submitting: false,
    };
  }

  function hubPageTemplate(assets = window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/') {
    assetBase = assets;
    return `
      <section class="screen app profile-page help-feedback-page" id="help-feedback" aria-labelledby="help-feedback-title" inert>
        <header class="hf-header">
          <button type="button" class="hf-header-back" id="hf-back-btn" aria-label="返回">${svg.back(assets)}</button>
          <h1 class="hf-header-title" id="help-feedback-title" tabindex="-1">帮助与反馈</h1>
          <button type="button" class="hf-header-action" id="hf-nav-action-btn" aria-label="工单或登录">
            <span class="hf-puff-face" id="hf-nav-action-face">工单</span>
          </button>
        </header>

        <div class="hf-stack">
          <article class="hf-hero-card" aria-labelledby="hf-hero-heading">
            <div class="hf-hero-top">
              <span class="hf-status-chip is-ok" id="hf-hero-status-chip">
                <i class="hf-status-dot" aria-hidden="true"></i>
                <span id="hf-hero-status-text">识屏与保活全绿正常</span>
              </span>
              <span class="hf-mode-tag" id="hf-hero-mode-tag">纯本机离线模式</span>
            </div>

            <div class="hf-hero-main">
              <div class="hf-hero-copy">
                <h2 id="hf-hero-heading">先自检，或随时留言</h2>
                <p id="hf-hero-sub">本机权限秒级排查，人工客服逐条跟进回复，不让任何疑问石沉大海。</p>
              </div>
              <div class="hf-hero-art" aria-hidden="true">
                <img src="${assets}help-feedback-clay.webp" alt="" width="128" height="128" draggable="false"/>
              </div>
            </div>

            <div class="hf-diag-tray" id="hf-diag-tray" role="region" aria-label="自动记账环境体检">
              <div class="hf-diag-head">
                <span class="hf-diag-title" id="hf-diag-title">自动记账环境体检 · 实时</span>
                <button type="button" class="hf-diag-btn is-ok" id="support-repair-capture-btn">✓ 重新检测</button>
              </div>
              <div class="hf-diag-metrics" id="hf-diag-metrics"></div>
            </div>

            <div class="hf-hero-foot">
              <div class="hf-cta-group">
                <button type="button" class="hf-jelly-cta" id="support-new-btn">
                  ${svg.pen}<span id="hf-primary-cta-text">提交反馈</span>
                </button>
                <span class="hf-cta-hint" id="hf-cta-hint">报错 · 咨询 · 建议</span>
              </div>
              <button type="button" class="hf-hero-link" id="hf-hero-right-link">排障指南直查 ▾</button>
            </div>
          </article>

          <section class="hf-sec-block" id="hf-community-section" aria-labelledby="hf-community-heading">
            <div class="hf-sec-head">
              <h2 class="hf-sec-title" id="hf-community-heading">内测微信交流群</h2>
              <span class="hf-sec-sub">直连开发者 · 优先响应</span>
            </div>
            <div class="hf-white-card" id="hf-community-card"></div>
          </section>

          <section class="hf-sec-block" id="hf-guide-section" aria-labelledby="hf-guide-heading">
            <div class="hf-sec-head">
              <h2 class="hf-sec-title" id="hf-guide-heading">自助排障与指南</h2>
              <span class="hf-sec-sub">90% 疑问 30 秒解决</span>
            </div>
            <div class="hf-white-card support-faq-card" id="hf-guide-card"></div>
          </section>

          <section class="hf-sec-block" id="hf-tickets-section" aria-labelledby="hf-tickets-heading" hidden>
            <div class="hf-sec-head">
              <h2 class="hf-sec-title" id="hf-tickets-heading">
                <span>我的反馈工单</span>
                <span class="hf-unread-dot" id="hf-tickets-unread-dot" hidden>0</span>
              </h2>
              <span class="hf-sec-sub" id="hf-tickets-sub">共 0 条</span>
            </div>
            <div class="hf-white-card" id="hf-tickets-card"></div>
          </section>

          <section class="hf-sec-block" id="hf-roadmap-section" aria-labelledby="hf-roadmap-heading">
            <div class="hf-sec-head">
              <h2 class="hf-sec-title" id="hf-roadmap-heading">77 共创实验室</h2>
              <span class="hf-sec-sub">真实票数透明排期</span>
            </div>
            <div class="hf-white-card" id="hf-roadmap-card"></div>
          </section>
        </div>
      </section>
    `;
  }

  function detailPageTemplate(assets = window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/') {
    assetBase = assets;
    return `
      <section class="screen app profile-page support-detail-page" id="support-ticket-detail" aria-labelledby="hf-detail-page-title" inert>
        <header class="hf-header">
          <button type="button" class="hf-header-back" id="support-detail-back" aria-label="返回帮助与反馈">${svg.back(assets)}</button>
          <h1 class="hf-header-title" id="hf-detail-page-title" tabindex="-1">工单详情</h1>
          <button type="button" class="hf-header-action" id="support-close-btn" aria-label="结单">
            <span class="hf-puff-face is-mint" id="hf-detail-close-face">✓ 结单</span>
          </button>
        </header>

        <div class="hf-detail-shell" id="hf-detail-shell">
          <div class="hf-detail-scroll" id="hf-detail-scroll">
            <section class="hf-detail-summary" id="hf-detail-summary"></section>
            <div class="hf-chat-stream" id="support-messages-box" role="log" aria-live="polite"></div>
          </div>
          <div class="hf-im-dock-wrap" id="hf-im-dock-wrap"></div>
        </div>
      </section>
    `;
  }

  function renderHeroAndDiag() {
    const data = supportData();
    const diag = readDiag();
    const accOk = diag ? Boolean(diag.accessibilityEnabled) : true;
    const batOk = diag ? Boolean(diag.batteryOptimizationIgnored) : true;
    const shakeOk = diag ? Boolean(diag.shakeEnabled) : true;

    const issueCount = (accOk ? 0 : 1) + (batOk ? 0 : 1);
    const statusChip = document.getElementById('hf-hero-status-chip');
    const statusText = document.getElementById('hf-hero-status-text');
    if (statusChip && statusText) {
      statusChip.className = `hf-status-chip ${issueCount > 0 ? 'is-warn' : 'is-ok'}`;
      statusText.textContent = issueCount > 0
        ? `${issueCount} 项保活待放行`
        : '识屏与保活全绿正常';
    }

    const modeTag = document.getElementById('hf-hero-mode-tag');
    if (modeTag) {
      if (!data.loggedIn) {
        modeTag.className = 'hf-mode-tag';
        modeTag.textContent = '纯本机离线模式';
      } else if (data.vip) {
        modeTag.className = 'hf-mode-tag is-vip';
        modeTag.innerHTML = `${svg.star4}<span>VIP 优先响应通道</span>`;
      } else {
        modeTag.className = 'hf-mode-tag';
        modeTag.textContent = '人工工单已就绪';
      }
    }

    const heading = document.getElementById('hf-hero-heading');
    const sub = document.getElementById('hf-hero-sub');
    if (heading && sub) {
      if (!data.loggedIn && issueCount === 0) {
        heading.textContent = '本机守护一切就绪';
        sub.textContent = '不绑账号也可查排障指南、暂存共创偏好；登录同步账号后可发起人工工单。';
      } else {
        heading.textContent = '先自检，或随时留言';
        sub.textContent = '本机权限秒级排查，人工客服逐条跟进回复，不让任何疑问石沉大海。';
      }
    }

    const diagTitle = document.getElementById('hf-diag-title');
    if (diagTitle) {
      diagTitle.textContent = issueCount === 0
        ? '自动记账体检 · 3/3 就绪'
        : '自动记账体检 · 实时';
    }

    const repairBtn = document.getElementById('support-repair-capture-btn');
    if (repairBtn) {
      if (issueCount > 0) {
        repairBtn.className = 'hf-diag-btn is-repair';
        repairBtn.textContent = '一键修复 ›';
        repairBtn.dataset.diagState = 'repair';
      } else {
        repairBtn.className = 'hf-diag-btn is-ok';
        repairBtn.textContent = '✓ 重新检测';
        repairBtn.dataset.diagState = 'ok';
      }
    }

    const metricsEl = document.getElementById('hf-diag-metrics');
    if (metricsEl) {
      metricsEl.innerHTML = `
        <div class="hf-diag-cell">
          <span class="hf-diag-label">无障碍识屏</span>
          <span class="hf-diag-val ${accOk ? 'is-ok' : 'is-warn'}"><i aria-hidden="true"></i>${accOk ? '已开启' : '未开启'}</span>
        </div>
        <div class="hf-diag-cell">
          <span class="hf-diag-label">省电白名单</span>
          <span class="hf-diag-val ${batOk ? 'is-ok' : 'is-warn'}"><i aria-hidden="true"></i>${batOk ? '已放行' : '未放行'}</span>
        </div>
        <div class="hf-diag-cell">
          <span class="hf-diag-label">摇一摇补录</span>
          <span class="hf-diag-val ${shakeOk ? 'is-ok' : 'is-muted'}"><i aria-hidden="true"></i>${shakeOk ? '已就绪' : '已关闭'}</span>
        </div>
      `;
    }

    const navFace = document.getElementById('hf-nav-action-face');
    if (navFace) {
      if (!data.loggedIn) {
        navFace.className = 'hf-puff-face';
        navFace.textContent = '去登录 ›';
      } else if (data.unreadCount > 0) {
        navFace.className = 'hf-puff-face';
        navFace.innerHTML = `<span>工单</span><span class="hf-unread-dot">${data.unreadCount > 99 ? '99+' : data.unreadCount}</span>`;
      } else if (data.items.length > 0) {
        navFace.className = 'hf-puff-face';
        navFace.textContent = `工单 ${data.items.length}`;
      } else {
        navFace.className = 'hf-puff-face is-accent';
        navFace.textContent = '+ 提反馈';
      }
    }

    const openCount = data.items.filter(i => i.status !== 'closed').length;
    const reachedCap = data.loggedIn && openCount >= 5;
    const newBtn = document.getElementById('support-new-btn');
    const ctaText = document.getElementById('hf-primary-cta-text');
    const ctaHint = document.getElementById('hf-cta-hint');
    if (newBtn && ctaText && ctaHint) {
      newBtn.disabled = reachedCap;
      if (!data.loggedIn) {
        ctaText.textContent = '登录并提反馈';
        ctaHint.textContent = '人工客服 · 进度提醒';
      } else if (reachedCap) {
        ctaText.textContent = '未结工单已满 5 条';
        ctaHint.textContent = '可在下方工单内追问';
      } else {
        ctaText.textContent = data.vip ? 'VIP 专属反馈' : '提交反馈';
        ctaHint.textContent = '报错 · 咨询 · 建议';
      }
    }

    const rightLink = document.getElementById('hf-hero-right-link');
    if (rightLink) {
      if (data.loggedIn && data.unreadCount > 0) {
        rightLink.className = 'hf-hero-link is-unread';
        rightLink.textContent = `${data.unreadCount} 条客服新回复 ›`;
      } else if (data.loggedIn && data.items.length > 0) {
        rightLink.className = 'hf-hero-link';
        rightLink.textContent = `我的工单 (${data.items.length}) ›`;
      } else {
        rightLink.className = 'hf-hero-link';
        rightLink.textContent = '排障指南直查 ▾';
      }
    }
  }

  function renderGuideCard() {
    const card = document.getElementById('hf-guide-card');
    if (!card) return;
    const topicsHtml = GUIDE_ITEMS.map(item => `
      <button type="button" class="hf-topic-btn" id="hf-topic-${item.id}" data-hf-topic="${item.id}" aria-expanded="${openFaqId === item.id ? 'true' : 'false'}">
        <span class="hf-macaron-icon" data-tone="${item.tone}">${svg[item.icon]}</span>
        <span class="hf-topic-label">${esc(item.topic)}</span>
      </button>
    `).join('');

    const faqsHtml = GUIDE_ITEMS.map(item => {
      const isOpen = openFaqId === item.id;
      return `
        <div class="hf-faq-item${isOpen ? ' is-open' : ''}">
          <button type="button" class="hf-faq-q" data-hf-faq="${item.id}" aria-expanded="${isOpen ? 'true' : 'false'}">
            <span class="hf-faq-q-main">
              <span class="hf-q-badge" data-tone="${item.tone}">${item.code}</span>
              <span>${esc(item.q)}</span>
            </span>
            ${svg.chevDown}
          </button>
          <div class="hf-faq-a" ${isOpen ? '' : 'hidden'}>
            <p>${esc(item.a)}</p>
            <div class="hf-faq-foot">
              <div class="hf-step-chips">
                ${item.steps.map(st => `<span class="hf-step-chip">${esc(st)}</span>`).join('')}
              </div>
              <button type="button" class="hf-mini-link-pill" data-hf-jump="${item.id}">${esc(item.cta)}</button>
            </div>
          </div>
        </div>
      `;
    }).join('');

    card.innerHTML = `
      <div class="hf-topic-grid">${topicsHtml}</div>
      <div class="hf-faq-list">${faqsHtml}</div>
    `;
  }

  function renderTicketsSection() {
    const data = supportData();
    const sec = document.getElementById('hf-tickets-section');
    const card = document.getElementById('hf-tickets-card');
    const sub = document.getElementById('hf-tickets-sub');
    const unreadDot = document.getElementById('hf-tickets-unread-dot');
    if (!sec || !card || !sub || !unreadDot) return;

    if (!data.loggedIn) {
      sec.hidden = true;
      return;
    }
    sec.hidden = false;

    if (data.unreadCount > 0) {
      unreadDot.hidden = false;
      unreadDot.textContent = data.unreadCount > 99 ? '99+' : String(data.unreadCount);
    } else {
      unreadDot.hidden = true;
    }

    sub.textContent = data.vip
      ? `VIP 优先队列 · 共 ${data.items.length} 条`
      : `共 ${data.items.length} 条`;

    if (data.loadingList && !data.items.length) {
      card.innerHTML = `<div class="hf-ticket-strip" role="status"><span>正在同步反馈工单进度…</span></div>`;
      return;
    }

    if (data.error) {
      card.innerHTML = `
        <div class="hf-ticket-strip" role="alert">
          <span>${esc(data.error)}</span>
          <button type="button" class="hf-mini-link-pill" id="support-retry-list">重试</button>
        </div>
      `;
      return;
    }

    if (!data.items.length) {
      card.innerHTML = `
        <div class="hf-ticket-strip">
          <span>暂无历史工单 · 遇到识别疑问或产品建议可随时留言</span>
          <button type="button" class="hf-mini-link-pill" data-hf-open-create="recognition">+ 新建反馈 ›</button>
        </div>
      `;
      return;
    }

    card.innerHTML = data.items.map(item => {
      const cat = CATEGORY_MAP[item.category] || CATEGORY_MAP.other;
      const statusKey = item.status === 'replied' || item.status === 'closed' ? item.status : 'open';
      const statusText = statusKey === 'replied'
        ? (item.unreadByUser ? '● 客服新回复' : '● 客服已回复')
        : statusKey === 'closed'
          ? '已结单'
          : '跟进处理中';
      const count = Number(item.messageCount || 1);
      return `
        <button type="button" class="hf-ticket-row${item.unreadByUser ? ' is-unread' : ''}" data-support-ticket="${esc(item.id)}">
          <span class="hf-macaron-icon hf-ticket-icon" data-tone="${cat.tone}">${svg[cat.icon]}</span>
          <span class="hf-ticket-body">
            <span class="hf-ticket-top">
              <strong class="hf-ticket-subject">${esc(item.subject)}</strong>
              <span class="hf-state-pill is-${statusKey}">${statusText}</span>
            </span>
            ${item.lastPreview ? `<span class="hf-ticket-snip">${esc(item.lastPreview)}</span>` : ''}
            <span class="hf-ticket-meta">
              <span>${esc(cat.label)}${item.vipPriority ? ' · VIP 优先响应' : ''} · ${esc(formatStamp(item.updatedAt))}</span>
              <span class="hf-ticket-go">${count} 条对话 ›</span>
            </span>
          </span>
        </button>
      `;
    }).join('');
  }

  function renderRoadmapSection() {
    const data = supportData();
    const card = document.getElementById('hf-roadmap-card');
    if (!card) return;

    const allPolls = data.polls || [];
    const counts = {
      all: allPolls.length,
      in_progress: allPolls.filter(p => p.status === 'in_progress').length,
      planned: allPolls.filter(p => p.status === 'planned').length,
      shipped: allPolls.filter(p => p.status === 'shipped').length,
    };

    const filtered = pollFilter === 'all'
      ? allPolls
      : allPolls.filter(p => (p.status in POLL_STATUS_MAP ? p.status : 'planned') === pollFilter);

    const maxHeat = Math.max(
      1,
      ...allPolls.map(p => {
        const localHit = !data.loggedIn && data.localIntents.includes(p.code);
        const serverVoted = Boolean(p.votedByMe ?? p.voted);
        return Number(p.votesCount || 0) + (localHit && !serverVoted ? 1 : 0);
      }),
    );

    const guestSavedCount = !data.loggedIn ? data.localIntents.length : 0;
    const guestBarHtml = !data.loggedIn && guestSavedCount > 0
      ? `
        <div class="hf-guest-intent-bar" role="status">
          <span>已暂存 ${guestSavedCount} 项期待偏好！登录同步账号即可计入正式票并点亮「早期共建者」徽章</span>
          <button type="button" class="hf-guest-sync-btn" id="t2-lab-go-login">去同步 ›</button>
        </div>
      `
      : '';

    const filters = [
      { key: 'all', label: `全部 ${counts.all}` },
      { key: 'in_progress', label: `打磨中 ${counts.in_progress}` },
      { key: 'planned', label: `规划中 ${counts.planned}` },
      { key: 'shipped', label: `已上线 ${counts.shipped}` },
    ];

    const filtersHtml = filters.map(f => `
      <button type="button" class="hf-rf-pill" role="tab" data-poll-filter="${f.key}" aria-selected="${pollFilter === f.key ? 'true' : 'false'}">${f.label}</button>
    `).join('');

    const rowsHtml = filtered.map((poll, idx) => {
      const statusKey = poll.status in POLL_STATUS_MAP ? poll.status : 'planned';
      const statusLabel = POLL_STATUS_MAP[statusKey];
      const isShipped = statusKey === 'shipped';
      const isLocalSelected = !data.loggedIn && data.localIntents.includes(poll.code);
      const serverVoted = Boolean(poll.votedByMe ?? poll.voted);
      const isVoted = data.loggedIn ? serverVoted : isLocalSelected;
      const heatCount = Number(poll.votesCount || 0) + (isLocalSelected && !serverVoted ? 1 : 0);
      const busy = data.votingPollId && data.votingPollId === poll.id;
      const rankNum = String(idx + 1).padStart(2, '0');
      const tone = isShipped ? 'mint' : RANK_TONES[idx % RANK_TONES.length];
      const barWidth = heatCount > 0 ? Math.max(16, Math.min(100, Math.round((heatCount / maxHeat) * 100))) : 10;

      const btnLabel = isShipped
        ? '✓ 已实装'
        : busy
          ? '投票中…'
          : isVoted
            ? '✓ 已期待'
            : '+ 期待';

      const heatHtml = isShipped
        ? ''
        : `
          <div class="hf-poll-heat">
            <span class="hf-heat-track" aria-hidden="true"><span class="hf-heat-fill" style="width:${barWidth}%"></span></span>
            <span class="hf-heat-text">${heatCount > 0 ? `${heatCount} 人期待` : '虚位以待 · 投出首票'}</span>
          </div>
        `;

      return `
        <article class="hf-poll-row">
          <span class="hf-poll-rank" data-tone="${tone}">${rankNum}</span>
          <div class="hf-poll-body">
            <div class="hf-poll-head">
              <h4 class="hf-poll-title">${esc(poll.title)}</h4>
              <span class="hf-poll-tag is-${statusKey}">${statusLabel}</span>
            </div>
            <p class="hf-poll-desc">${esc(poll.summary)}</p>
            ${heatHtml}
          </div>
          <button type="button"
            class="hf-vote-pill${isShipped ? ' is-shipped' : isVoted ? ' is-voted' : ''}"
            data-poll-id="${esc(poll.id)}"
            data-poll-code="${esc(poll.code)}"
            ${isShipped || busy ? 'disabled' : ''}>${btnLabel}</button>
        </article>
      `;
    }).join('');

    card.innerHTML = `
      <div class="hf-roadmap-banner">
        <div class="hf-roadmap-brand">
          <span class="hf-co-emblem">${svg.spark}</span>
          <div class="hf-roadmap-copy">
            <h3>新特性共创路线图</h3>
            <p>首次正式投票或提交反馈，即刻点亮「早期共建者」软陶勋章</p>
          </div>
        </div>
        ${guestBarHtml}
        <div class="hf-roadmap-filters" role="tablist" aria-label="路线图状态筛选">${filtersHtml}</div>
      </div>
      <div class="hf-poll-list">${rowsHtml}</div>
      <div class="hf-roadmap-foot">
        <span>有期待的新想法不在路线图里？</span>
        <button type="button" class="hf-roadmap-suggest-btn" data-hf-open-create="suggestion">去提功能建议 ›</button>
      </div>
    `;
  }

  function renderCommunityCard() {
    const card = document.getElementById('hf-community-card');
    if (!card) return;
    const info = window.LedgerCommunity?.snapshot?.() || {
      wechatId: 'gzs-47',
      qrSrc: '',
    };
    const qrSrc = info.qrSrc || '';
    const hasQr = Boolean(qrSrc);
    const thumbSrc = hasQr ? qrSrc : 'themes/theme-2/assets/help-feedback-clay.webp';
    const wechatId = info.wechatId || 'gzs-47';
    card.innerHTML = `
      <button type="button" class="hf-community-card" id="hf-open-community-btn">
        <span class="hf-community-thumb">
          <img src="${esc(thumbSrc)}" alt="" width="48" height="${hasQr ? '64' : '48'}"${hasQr ? '' : ' style="object-fit:contain"'} draggable="false"/>
        </span>
        <span class="hf-community-copy">
          <strong>77记账开源交流群</strong>
          <small>反馈问题与参与共建 · <span class="hf-wx-nowrap">微信 ${esc(wechatId)}</span></small>
        </span>
        <span class="hf-community-pill">${hasQr ? '扫码进群 ›' : '加入交流群 ›'}</span>
      </button>
    `;
    const img = card.querySelector('.hf-community-thumb img');
    if (img && hasQr) {
      img.onerror = () => {
        if (!img.dataset.fallbackUsed) {
          img.dataset.fallbackUsed = '1';
          img.style.objectFit = 'contain';
          img.src = 'themes/theme-2/assets/help-feedback-clay.webp';
        }
      };
    }
  }

  function renderAllHub() {
    renderHeroAndDiag();
    renderCommunityCard();
    renderGuideCard();
    renderTicketsSection();
    renderRoadmapSection();
  }

  function jumpFromGuide(topicId) {
    window.LedgerHaptics?.light?.();
    if (topicId === 'capture') {
      if (typeof openRecognitionSettings === 'function' && document.getElementById('recognition-settings')) {
        openRecognitionSettings('help-feedback', true);
      } else {
        try { bridge()?.repairCapture?.(); } catch (_) {}
      }
      return;
    }
    if (topicId === 'import' || topicId === 'backup') {
      if (window.ThemeTwoBackup?.setEntryReturn) {
        window.ThemeTwoBackup.setEntryReturn('help-feedback', `hf-topic-${topicId}`);
      }
      if (typeof showDataTools === 'function') {
        showDataTools();
      }
      return;
    }
    if (topicId === 'sync') {
      if (window.ThemeTwoDataPrivacy?.open) {
        window.ThemeTwoDataPrivacy.open({ returnPage: 'help-feedback', returnFocus: 'hf-topic-sync' });
      }
    }
  }

  function openCreateDrawer(defaultCategory = 'recognition') {
    const data = supportData();
    if (!data.loggedIn) {
      window.LedgerSupport?.requestLoginThenOpen?.(`create:${defaultCategory}`);
      return;
    }

    const diag = readDiag();
    const selectedInit = CATEGORIES.some(c => c.value === defaultCategory) ? defaultCategory : 'recognition';
    const catChipsHtml = CATEGORIES.map(cat => {
      const checked = cat.value === selectedInit;
      return `
        <button type="button" class="hf-cat-chip" role="radio" data-support-cat="${cat.value}" aria-checked="${checked ? 'true' : 'false'}">
          ${checked ? '<i aria-hidden="true"></i>' : ''}<span>${esc(cat.label)}</span>
        </button>
      `;
    }).join('');

    const envChips = [];
    if (diag) {
      if (diag.appVersion) envChips.push({ text: `v${diag.appVersion}`, warn: false });
      if (diag.sdkInt) envChips.push({ text: `API ${diag.sdkInt}`, warn: false });
      envChips.push({ text: '奶油蜜桃软糖', warn: false });
      envChips.push({ text: `无障碍:${diag.accessibilityEnabled ? '开' : '关'}`, warn: !diag.accessibilityEnabled });
      envChips.push({ text: `省电白名单:${diag.batteryOptimizationIgnored ? '已设' : '未设'}`, warn: !diag.batteryOptimizationIgnored });
    }

    const envHtml = envChips.length
      ? `<div class="hf-env-chips" id="support-diag-preview">${envChips.map(c => `<span class="hf-env-chip${c.warn ? ' is-warn' : ''}">${esc(c.text)}</span>`).join('')}</div>`
      : '';

    const noteText = data.vip
      ? 'VIP 工单自动置顶 · 优先响应跟进'
      : '首次提交反馈将点亮「早期共建者」勋章';

    showSheet(data.vip ? '发起 VIP 专属反馈' : '提交反馈与建议', `
      <form id="support-create-form" class="hf-create-form" novalidate>
        <input type="hidden" id="support-category" value="${esc(selectedInit)}"/>
        <div class="hf-cat-chips" role="radiogroup" aria-label="问题分类">${catChipsHtml}</div>

        <div class="hf-stationery-well">
          <div class="hf-st-subject-row">
            <input id="support-subject" type="text" maxlength="80" autocomplete="off"
              placeholder="问题简述（如：某支付成功页未触发识别）" aria-label="问题标题" required/>
            <span class="hf-char-count" id="hf-sub-count">0 / 80</span>
          </div>
          <div class="hf-st-body-wrap">
            <textarea id="support-body" maxlength="1000"
              placeholder="请描述具体现象、复现步骤或功能想法…" aria-label="详细说明" required></textarea>
            <div class="hf-st-foot">
              <span class="hf-st-safe-tip">${svg.shield}<span>请勿填写密码、验证码或完整卡号</span></span>
              <span class="hf-char-count" id="hf-body-count">0 / 1000</span>
            </div>
          </div>
        </div>

        <div class="hf-diag-switch-card">
          <div class="hf-diag-sw-row">
            <div class="hf-diag-sw-copy">
              <strong id="hf-diag-sw-label">附带脱敏运行环境摘要</strong>
              <span>仅含版本号与权限布尔开关，绝不上传账单文本与截图</span>
            </div>
            <button type="button" class="hf-switch" id="support-include-diag" role="switch" aria-checked="true" aria-labelledby="hf-diag-sw-label">
              <span class="hf-switch-thumb"></span>
            </button>
          </div>
          ${envHtml}
        </div>

        <p class="hf-form-error" id="support-create-error" role="alert" hidden></p>

        <div class="hf-sheet-bar">
          <span class="hf-sheet-bar-note">${svg.star4}<span>${esc(noteText)}</span></span>
          <button type="button" id="support-create-back" hidden>取消</button>
          <button type="submit" class="hf-submit-pill" id="support-create-submit">发送反馈 ›</button>
        </div>
      </form>
    `, 't2-book-support-create');

    const form = document.getElementById('support-create-form');
    const catInput = document.getElementById('support-category');
    const subEl = document.getElementById('support-subject');
    const bodyEl = document.getElementById('support-body');
    const subCount = document.getElementById('hf-sub-count');
    const bodyCount = document.getElementById('hf-body-count');
    const diagBtn = document.getElementById('support-include-diag');
    const diagPreview = document.getElementById('support-diag-preview');
    const errEl = document.getElementById('support-create-error');
    const backBtn = document.getElementById('support-create-back');
    const submitBtn = document.getElementById('support-create-submit');

    form?.querySelectorAll('[data-support-cat]').forEach(btn => {
      btn.onclick = () => {
        window.LedgerHaptics?.tick?.();
        const val = btn.dataset.supportCat || 'recognition';
        if (catInput) catInput.value = val;
        form.querySelectorAll('[data-support-cat]').forEach(peer => {
          const on = peer === btn;
          peer.setAttribute('aria-checked', on ? 'true' : 'false');
          const lbl = CATEGORY_MAP[peer.dataset.supportCat]?.label || '';
          peer.innerHTML = `${on ? '<i aria-hidden="true"></i>' : ''}<span>${esc(lbl)}</span>`;
        });
      };
    });

    if (subEl && subCount) {
      subEl.oninput = () => { subCount.textContent = `${subEl.value.length} / 80`; };
    }
    if (bodyEl && bodyCount) {
      bodyEl.oninput = () => { bodyCount.textContent = `${bodyEl.value.length} / 1000`; };
    }

    if (diagBtn) {
      diagBtn.onclick = () => {
        window.LedgerHaptics?.tick?.();
        const next = diagBtn.getAttribute('aria-checked') !== 'true';
        diagBtn.setAttribute('aria-checked', next ? 'true' : 'false');
        if (diagPreview) diagPreview.hidden = !next;
      };
    }

    if (backBtn) {
      backBtn.onclick = () => closeSheet();
    }

    if (form) {
      form.onsubmit = event => {
        event.preventDefault();
        if (supportData().submitting) return;
        const subject = (subEl?.value || '').trim();
        const body = (bodyEl?.value || '').trim();
        if (subject.length < 2 || subject.length > 80) {
          if (errEl) { errEl.hidden = false; errEl.textContent = '标题需为 2 至 80 个字符'; }
          subEl?.focus();
          return;
        }
        if (!body || body.length > 1000) {
          if (errEl) { errEl.hidden = false; errEl.textContent = '详细说明需为 1 至 1000 个字符'; }
          bodyEl?.focus();
          return;
        }
        if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
        const includeDiag = diagBtn?.getAttribute('aria-checked') === 'true';
        if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = '发送中…'; }
        window.LedgerSupport?.submitNewTicket?.({
          category: catInput?.value || 'recognition',
          subject,
          body,
          includeDiagnostics: includeDiag,
        });
      };
    }

    requestAnimationFrame(() => subEl?.focus({ preventScroll: true }));
  }

  function renderDetailPage() {
    const data = supportData();
    const ticket = data.currentTicket;
    const closeBtn = document.getElementById('support-close-btn');
    const summaryEl = document.getElementById('hf-detail-summary');
    const boxEl = document.getElementById('support-messages-box');
    const dockEl = document.getElementById('hf-im-dock-wrap');
    if (!summaryEl || !boxEl || !dockEl) return;

    if (data.loadingDetail || !ticket) {
      if (closeBtn) closeBtn.hidden = true;
      summaryEl.innerHTML = `<p style="margin:0;color:var(--t2-muted);font-size:.8rem;">${data.error ? esc(data.error) : '正在加载对话记录…'}</p>`;
      boxEl.innerHTML = '';
      dockEl.innerHTML = '';
      return;
    }

    const cat = CATEGORY_MAP[ticket.category] || CATEGORY_MAP.other;
    const statusKey = ticket.status === 'replied' || ticket.status === 'closed' ? ticket.status : 'open';
    const statusText = statusKey === 'replied' ? '● 客服已回复' : statusKey === 'closed' ? '已结单' : '● 待处理';

    if (closeBtn) {
      closeBtn.hidden = statusKey === 'closed';
      closeBtn.disabled = Boolean(data.submitting);
      const face = document.getElementById('hf-detail-close-face');
      if (face) face.textContent = data.submitting ? '处理中…' : '✓ 结单';
    }

    const diag = ticket.diagnostics && typeof ticket.diagnostics === 'object' ? ticket.diagnostics : null;
    let envSummaryHtml = '';
    if (diag) {
      const shortParts = [
        diag.appVersion ? `v${diag.appVersion}` : '',
        diag.sdkInt ? `API ${diag.sdkInt}` : '',
        `无障碍${diag.accessibilityEnabled ? '开' : '关'}`,
        `白名单${diag.batteryOptimizationIgnored ? '已设' : '未设'}`,
      ].filter(Boolean).join(' · ');
      envSummaryHtml = `
        <div class="hf-detail-env" id="hf-detail-env-toggle" role="button" tabindex="0">
          <span class="hf-detail-env-text">${svg.clip}<span>已附脱敏环境：${esc(shortParts)}</span></span>
          <span style="flex-shrink:0;font-weight:700;">${detailEnvExpanded ? '收起' : '详情 ›'}</span>
        </div>
        ${detailEnvExpanded ? `
          <div class="hf-env-chips">
            <span class="hf-env-chip">版本 ${esc(diag.appVersion || '-')}</span>
            <span class="hf-env-chip">主题 ${esc(diag.themeId || '-')}</span>
            <span class="hf-env-chip">Android API ${esc(diag.sdkInt ?? '-')}</span>
            <span class="hf-env-chip">摇一摇:${diag.shakeEnabled ? '开' : '关'}</span>
          </div>
        ` : ''}
      `;
    }

    summaryEl.innerHTML = `
      <div class="hf-detail-pills">
        <span class="hf-q-badge" data-tone="${cat.tone}">${esc(cat.label)}</span>
        ${ticket.vipPriority ? `<span class="hf-state-pill is-open">${svg.star4}<span>VIP 优先响应</span></span>` : ''}
        <span class="hf-state-pill is-${statusKey}">${statusText}</span>
      </div>
      <h2 class="hf-detail-subject">${esc(ticket.subject)}</h2>
      ${envSummaryHtml}
    `;

    const liveDiag = readDiag();
    const canSuggestRepair = ticket.category === 'recognition'
      && liveDiag
      && (!liveDiag.accessibilityEnabled || !liveDiag.batteryOptimizationIgnored);

    let lastAdminIndex = -1;
    data.currentMessages.forEach((m, idx) => {
      if (m.senderRole === 'admin') lastAdminIndex = idx;
    });

    boxEl.innerHTML = data.currentMessages.map((msg, idx) => {
      const isAdmin = msg.senderRole === 'admin';
      const stamp = formatStamp(msg.createdAt);
      const repairChip = isAdmin && idx === lastAdminIndex && canSuggestRepair
        ? `<div><button type="button" class="hf-bubble-repair" data-hf-bubble-repair="1">${svg.bolt}<span>一键修复识屏与省电白名单 ›</span></button></div>`
        : '';
      return `
        ${stamp ? `<div class="hf-chat-stamp">${esc(stamp)}</div>` : ''}
        <div class="hf-msg-row ${isAdmin ? 'is-admin' : 'is-user'}">
          ${isAdmin ? `<div class="hf-staff-head"><span class="hf-staff-avatar">77</span><span>专属客服回复</span></div>` : ''}
          <article class="support-msg${isAdmin ? ' is-admin' : ''}">
            <p class="support-msg-body">${esc(msg.body)}</p>
            ${repairChip}
          </article>
        </div>
      `;
    }).join('');

    if (statusKey === 'closed') {
      dockEl.innerHTML = `
        <div class="support-closed-tip">
          <span>该工单已结单 · 如遇新疑问可发起新反馈</span>
          <button type="button" class="hf-mini-link-pill" id="hf-closed-new-btn">+ 新反馈 ›</button>
        </div>
      `;
      const newAfterClose = document.getElementById('hf-closed-new-btn');
      if (newAfterClose) {
        newAfterClose.onclick = () => {
          backFromDetail();
          setTimeout(() => openCreateDrawer('recognition'), 60);
        };
      }
    } else {
      dockEl.innerHTML = `
        <p class="hf-form-error" id="support-detail-error" role="alert" style="margin-block-end:.38rem;" hidden></p>
        <form id="support-reply-form" class="hf-im-form" novalidate>
          <div class="hf-im-input-well">
            <textarea id="support-reply-body" rows="1" maxlength="1000" placeholder="继续补充说明或追问客服…" aria-label="补充说明" required></textarea>
          </div>
          <button type="submit" class="hf-submit-pill" id="support-reply-submit">${data.submitting ? '发送中…' : '发送'}</button>
        </form>
      `;

      const replyBody = document.getElementById('support-reply-body');
      const replyForm = document.getElementById('support-reply-form');
      const errEl = document.getElementById('support-detail-error');
      const submitBtn = document.getElementById('support-reply-submit');

      if (replyBody) {
        replyBody.oninput = () => {
          replyBody.style.height = 'auto';
          replyBody.style.height = `${Math.min(84, replyBody.scrollHeight)}px`;
        };
      }

      if (replyForm) {
        replyForm.onsubmit = ev => {
          ev.preventDefault();
          if (supportData().submitting) return;
          const body = (replyBody?.value || '').trim();
          if (!body || body.length > 1000) {
            if (errEl) { errEl.hidden = false; errEl.textContent = '请输入 1 至 1000 字的补充说明'; }
            replyBody?.focus();
            return;
          }
          if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
          if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = '发送中…'; }
          window.LedgerSupport?.submitTicketReply?.(ticket.id, body);
        };
      }
    }

    const envToggle = document.getElementById('hf-detail-env-toggle');
    if (envToggle) {
      envToggle.onclick = () => {
        detailEnvExpanded = !detailEnvExpanded;
        renderDetailPage();
      };
    }

    requestAnimationFrame(() => {
      const scroller = document.getElementById('support-ticket-detail');
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
    });
  }

  function bindHubEvents() {
    if (boundHub) return;
    const root = document.getElementById('help-feedback');
    if (!root) return;
    boundHub = true;

    document.getElementById('hf-back-btn')?.addEventListener('click', () => {
      window.LedgerHaptics?.light?.();
      closeHub();
    });

    document.getElementById('hf-nav-action-btn')?.addEventListener('click', () => {
      window.LedgerHaptics?.light?.();
      const data = supportData();
      if (!data.loggedIn) {
        window.LedgerSupport?.requestLoginThenOpen?.('general');
      } else if (data.items.length > 0) {
        document.getElementById('hf-tickets-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        openCreateDrawer('recognition');
      }
    });

    document.getElementById('support-repair-capture-btn')?.addEventListener('click', e => {
      const stateMode = e.currentTarget?.dataset?.diagState;
      if (stateMode === 'repair') {
        window.LedgerHaptics?.light?.();
        try { bridge()?.repairCapture?.(); } catch (_) {}
      } else {
        window.LedgerHaptics?.confirm?.();
        renderHeroAndDiag();
        if (typeof notify === 'function') notify('识屏与后台保活状态均正常');
      }
    });

    document.getElementById('support-new-btn')?.addEventListener('click', () => {
      window.LedgerHaptics?.light?.();
      const data = supportData();
      openCreateDrawer(data.vip ? 'sync_vip' : 'recognition');
    });

    document.getElementById('hf-hero-right-link')?.addEventListener('click', () => {
      window.LedgerHaptics?.light?.();
      const data = supportData();
      if (data.loggedIn && data.items.length > 0) {
        const unreadItem = data.items.find(i => i.unreadByUser);
        if (unreadItem) {
          openTicketPage(unreadItem.id);
        } else {
          document.getElementById('hf-tickets-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      } else {
        document.getElementById('hf-guide-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });

    root.addEventListener('click', event => {
      if (event.target.closest('#hf-open-community-btn')) {
        window.LedgerHaptics?.light?.();
        window.LedgerCommunity?.open?.({ mode: 'community' });
        return;
      }

      const topicBtn = event.target.closest('[data-hf-topic]');
      if (topicBtn) {
        window.LedgerHaptics?.tick?.();
        openFaqId = topicBtn.dataset.hfTopic;
        renderGuideCard();
        return;
      }

      const faqBtn = event.target.closest('[data-hf-faq]');
      if (faqBtn) {
        window.LedgerHaptics?.tick?.();
        const id = faqBtn.dataset.hfFaq;
        openFaqId = openFaqId === id ? '' : id;
        renderGuideCard();
        return;
      }

      const jumpBtn = event.target.closest('[data-hf-jump]');
      if (jumpBtn) {
        jumpFromGuide(jumpBtn.dataset.hfJump);
        return;
      }

      const openCreateBtn = event.target.closest('[data-hf-open-create]');
      if (openCreateBtn) {
        window.LedgerHaptics?.light?.();
        openCreateDrawer(openCreateBtn.dataset.hfOpenCreate || 'suggestion');
        return;
      }

      if (event.target.closest('#support-retry-list')) {
        window.LedgerHaptics?.light?.();
        window.LedgerSupport?.fetchTickets?.();
        return;
      }

      const ticketBtn = event.target.closest('[data-support-ticket]');
      if (ticketBtn) {
        window.LedgerHaptics?.light?.();
        openTicketPage(ticketBtn.dataset.supportTicket);
        return;
      }

      if (event.target.closest('#t2-lab-go-login')) {
        window.LedgerHaptics?.light?.();
        window.LedgerSupport?.requestLoginThenOpen?.('polls');
        return;
      }

      const filterBtn = event.target.closest('[data-poll-filter]');
      if (filterBtn) {
        window.LedgerHaptics?.tick?.();
        pollFilter = filterBtn.dataset.pollFilter || 'all';
        renderRoadmapSection();
        return;
      }

      const voteBtn = event.target.closest('[data-poll-code]');
      if (voteBtn && !voteBtn.disabled) {
        window.LedgerHaptics?.light?.();
        window.LedgerSupport?.votePoll?.(voteBtn.dataset.pollId, voteBtn.dataset.pollCode);
      }
    });
  }

  function bindDetailEvents() {
    if (boundDetail) return;
    const root = document.getElementById('support-ticket-detail');
    if (!root) return;
    boundDetail = true;

    document.getElementById('support-detail-back')?.addEventListener('click', () => {
      window.LedgerHaptics?.light?.();
      backFromDetail();
    });

    document.getElementById('support-close-btn')?.addEventListener('click', () => {
      const data = supportData();
      if (!data.currentTicket || data.submitting) return;
      window.LedgerHaptics?.light?.();
      window.LedgerSupport?.closeTicketById?.(data.currentTicket.id);
      renderDetailPage();
    });

    root.addEventListener('click', event => {
      if (event.target.closest('[data-hf-bubble-repair]')) {
        window.LedgerHaptics?.light?.();
        try { bridge()?.repairCapture?.(); } catch (_) {}
      }
    });
  }

  function inferReturnPage() {
    const cur = typeof page !== 'undefined' ? page : 'settings';
    if (cur && cur !== 'help-feedback' && cur !== 'support-ticket-detail') {
      return cur;
    }
    return returnScreen || 'settings';
  }

  function open(options = {}) {
    bindHubEvents();
    bindDetailEvents();
    const opts = typeof options === 'string' ? { mode: options } : (options || {});
    if (opts.returnPage) {
      returnScreen = opts.returnPage;
    } else {
      returnScreen = inferReturnPage();
    }
    if (opts.returnFocus) {
      returnFocusId = opts.returnFocus;
    } else if (returnScreen === 'vip-benefits') {
      returnFocusId = 'vip-perk-support';
    } else {
      returnFocusId = 'profile-feedback';
    }

    window.LedgerSupport?.syncAndFetch?.();
    renderAllHub();

    const animate = opts.animate !== false;
    if (typeof page === 'undefined' || page !== 'help-feedback') {
      go('help-feedback', null, animate);
    }

    const el = document.getElementById('help-feedback');
    if (opts.mode === 'polls' || opts.section === 'roadmap') {
      requestAnimationFrame(() => {
        document.getElementById('hf-roadmap-section')?.scrollIntoView({ behavior: 'instant', block: 'start' });
      });
    } else if (typeof opts.mode === 'string' && opts.mode.startsWith('create:')) {
      if (el) el.scrollTop = 0;
      const cat = opts.mode.slice(7) || 'recognition';
      setTimeout(() => openCreateDrawer(cat), 50);
    } else {
      if (el) el.scrollTop = 0;
      document.getElementById('help-feedback-title')?.focus({ preventScroll: true });
    }
  }

  function openTicketPage(ticketId, animate = true) {
    if (!ticketId) return;
    bindHubEvents();
    bindDetailEvents();
    detailEnvExpanded = false;
    window.LedgerSupport?.fetchTicketDetail?.(ticketId);
    renderDetailPage();
    if (typeof page === 'undefined' || page !== 'support-ticket-detail') {
      go('support-ticket-detail', null, animate);
    }
    document.getElementById('hf-detail-page-title')?.focus({ preventScroll: true });
  }

  function backFromDetail() {
    if (supportData().submitting) return true;
    window.LedgerSupport?.fetchTickets?.();
    renderAllHub();
    go('help-feedback');
    return true;
  }

  function closeHub() {
    const target = returnScreen && document.getElementById(returnScreen) ? returnScreen : 'settings';
    const focusId = returnFocusId;
    returnScreen = 'settings';
    returnFocusId = 'profile-feedback';
    go(target);
    if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
    return true;
  }

  function restore(saved) {
    const src = saved && typeof saved === 'object' ? saved : {};
    open({
      returnPage: src.returnPage || 'settings',
      returnFocus: src.returnFocus || 'profile-feedback',
      animate: false,
    });
  }

  function state() {
    return { returnPage: returnScreen, returnFocus: returnFocusId };
  }

  function onSupportUpdated(kind, payload) {
    if (typeof page !== 'undefined' && page === 'help-feedback') {
      renderAllHub();
    }
    if (kind === 'ticketCreated' && payload?.ticket?.id) {
      closeSheet(false);
      renderDetailPage();
      if (typeof page === 'undefined' || page !== 'support-ticket-detail') {
        go('support-ticket-detail');
      }
      return;
    }
    if (kind === 'createError') {
      const errEl = document.getElementById('support-create-error');
      const submitBtn = document.getElementById('support-create-submit');
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = '发送反馈 ›'; }
      if (errEl) { errEl.hidden = false; errEl.textContent = payload?.error || '提交失败，请稍后重试'; }
      return;
    }
    if (kind === 'replyError' || kind === 'closeError') {
      const errEl = document.getElementById('support-detail-error');
      const submitBtn = document.getElementById('support-reply-submit');
      const closeBtn = document.getElementById('support-close-btn');
      const closeFace = document.getElementById('hf-detail-close-face');
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = '发送'; }
      if (closeBtn) closeBtn.disabled = false;
      if (closeFace) closeFace.textContent = '✓ 结单';
      if (errEl) { errEl.hidden = false; errEl.textContent = payload?.error || '操作失败，请重试'; }
      return;
    }
    if (typeof page !== 'undefined' && page === 'support-ticket-detail') {
      renderDetailPage();
    }
  }

  window.themeTwoHelpFeedbackPage = hubPageTemplate;
  window.themeTwoSupportDetailPage = detailPageTemplate;
  window.ThemeTwoHelpFeedback = {
    open,
    openCreateDrawer,
    openTicketPage,
    back: closeHub,
    backFromDetail,
    refresh: renderAllHub,
    restore,
    state,
    onSupportUpdated,
  };
})();
