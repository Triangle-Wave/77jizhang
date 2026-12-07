'use strict';

const themeTwoProfileGlyph = (assets, name, classes = 'budget-icon') =>
  `<svg class="${classes}" aria-hidden="true"><use href="${assets}budget-icons.svg#${name}"/></svg>`;
const themeTwoProfileIcon = (assets, name, tone = '') =>
  `<span class="profile-icon" data-tone="${tone}">${themeTwoProfileGlyph(assets, name)}</span>`;
const themeTwoProfileTail = (assets, detail = '') =>
  `<span class="profile-tool-tail">${detail}${themeTwoProfileGlyph(assets, 'chevron-right', 'budget-icon profile-chevron')}</span>`;

const ThemeTwoProfilePages = {
  "settings": assets => `
   <section aria-label="我的" class="screen app screen-settings profile-page" id="settings" inert data-nav-tab="settings">
    <div class="profile-account-wrap">
     <button type="button" id="cloud-account" class="profile-account">
      <img class="profile-avatar" src="${assets}profile-avatar.webp" alt="" width="224" height="224" draggable="false"/>
      <span class="profile-identity"><strong id="profile-user">未登录</strong><span>账号与同步</span></span>
      <span class="profile-account-link"><span id="profile-account-action">去登录</span>${themeTwoProfileGlyph(assets, 'chevron-right', 'budget-icon profile-chevron')}</span>
     </button>
     <button type="button" id="profile-vip" aria-label="查看 VIP" aria-describedby="profile-vip-label" class="profile-membership-control">
      <b class="profile-membership">VIP</b><span id="profile-vip-label" class="sr-only">会员</span>
     </button>
    </div>
    <div id="profile-milestone-shelf" class="t2-milestone-shelf-host"></div>
    <div class="profile-section">
     <button type="button" class="profile-tool" id="profile-recognition-entry" onclick="openRecognitionSettings()">${themeTwoProfileIcon(assets, 'scan-line', 'peach')}<span>自动记账 · 灵动胶囊</span>${themeTwoProfileTail(assets, '<span class="profile-tool-meta" id="profile-recognition-meta"></span>')}</button>
     <button type="button" class="profile-tool" id="profile-invite-entry" onclick="window.ThemeTwoInviteHub?.open?.({ tab: 'vip', submode: 'referral', returnPage: 'settings' })"><span class="profile-icon" data-tone="butter"><svg class="budget-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5h11A2.5 2.5 0 0 1 20 7.5v2.2a2.3 2.3 0 0 0 0 4.6v2.2a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5v-2.2a2.3 2.3 0 0 0 0-4.6V7.5Z"/><path d="M9.5 5v14" stroke-dasharray="2.2 2.2"/><path d="m14.8 9.6.8 1.7 1.8.8-1.8.8-.8 1.7-.8-1.7-1.8-.8 1.8-.8Z"/></svg></span><span>邀请与礼遇</span>${themeTwoProfileTail(assets, '<span class="profile-tool-meta">互赠7天VIP · 口令</span>')}</button>
    </div>
    <div class="profile-section">
     <button type="button" class="profile-tool profile-assets-showcase" id="profile-assets-entry" onclick="go('assets')">
      <span class="profile-icon profile-sticker-icon" data-tone="butter"><img src="${assets}category-icons/savings.png" alt="" decoding="async" draggable="false"/></span>
      <span class="profile-assets-copy">
       <span class="profile-assets-title-line"><strong>我的资产</strong><em id="profile-assets-badge" class="profile-assets-badge" hidden></em></span>
       <small id="profile-assets-sub" class="profile-assets-sub">银行卡 · 理财 · 自由生活跑道</small>
      </span>
      ${themeTwoProfileTail(assets, '<strong id="profile-assets-net" class="profile-assets-net"></strong>')}
     </button>
     <button type="button" class="profile-tool" id="profile-memory-lane" onclick="window.ThemeTwoMemoryLane?.open?.({ returnPage: 'settings' })">${themeTwoProfileIcon(assets, 'book-open', 'peach')}<span>时光手账</span>${themeTwoProfileTail(assets, '<span class="profile-tool-meta">票据画廊</span>')}</button>
     <button type="button" class="profile-tool" id="backup">${themeTwoProfileIcon(assets, 'cloud-upload', 'lavender')}<span>账单与备份</span>${themeTwoProfileTail(assets)}</button>
    </div>
    <div class="profile-section">
     <button type="button" class="profile-tool" id="profile-theme">${themeTwoProfileIcon(assets, 'palette-line', 'lavender')}<span>主题与装扮</span>${themeTwoProfileTail(assets, '<span id="profile-theme-name" class="profile-tool-meta"></span>')}</button>
     <div class="profile-recognition-row profile-haptics-row">
      <span class="profile-icon" data-tone="peach"><svg class="budget-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="4" width="10" height="16" rx="2.6"/><path d="M11 17h2M3.8 9.2a5.2 5.2 0 0 0 0 5.6M20.2 9.2a5.2 5.2 0 0 1 0 5.6"/></svg></span>
      <div class="profile-haptics-copy">
       <span id="profile-haptics-label" class="profile-haptics-title">触感反馈</span>
       <small class="profile-haptics-desc">键盘、切换与左滑提供微振反馈</small>
      </div>
      <button id="profile-haptics-switch" class="switch" type="button" role="switch" aria-checked="true" aria-labelledby="profile-haptics-label"><span class="switch-thumb"></span></button>
     </div>
     <button type="button" class="profile-tool" id="profile-app-lock" onclick="window.LedgerEnhancements?.openPrivacyLock?.()">${themeTwoProfileIcon(assets, 'lock-line', 'mint')}<span>应用隐私锁</span>${themeTwoProfileTail(assets, '<span class="profile-tool-meta" id="profile-app-lock-state">未开启</span>')}</button>
     <button type="button" class="profile-tool" id="profile-privacy" onclick="privacy()">${themeTwoProfileIcon(assets, 'shield-check', 'sky')}<span>数据与隐私</span>${themeTwoProfileTail(assets)}</button>
     <button type="button" class="profile-tool" id="profile-feedback">${themeTwoProfileIcon(assets, 'message-line', 'peach')}<span>帮助与反馈</span>${themeTwoProfileTail(assets, '<span class="profile-unread-badge" id="profile-feedback-badge" hidden></span>')}</button>
     <button type="button" class="profile-tool" id="profile-about" onclick="about()">${themeTwoProfileIcon(assets, 'info-circle', 'lavender')}<span>关于77记账</span>${themeTwoProfileTail(assets, '<span class="profile-tool-meta" id="profile-about-version"></span><span class="profile-update-pill" id="profile-about-update" hidden></span>')}</button>
    </div>
   </section>`,
  "recognition-settings": assets => window.themeTwoSmartCapsulePage(assets),
  "about-app": assets => window.themeTwoAboutMainPage(assets),
  "privacy-lock": assets => `
   <section class="screen app profile-page privacy-lock-page" id="privacy-lock" aria-labelledby="privacy-lock-title">
    <header class="privacy-lock-header">
     <button type="button" id="privacy-lock-back" onclick="closePrivacyLockPage()" aria-label="返回我的">${themeTwoProfileGlyph(assets, 'chevron-right')}</button>
     <h1 id="privacy-lock-title" tabindex="-1">应用隐私锁</h1>
     <span class="privacy-header-spacer" aria-hidden="true"></span>
    </header>
    <div class="privacy-lock-body">
     <article class="privacy-hero-card" id="privacy-hero-card" aria-label="隐私保护状态">
      <img class="privacy-hero-art" src="${assets}privacy-shield.webp" alt="" width="160" height="160" draggable="false"/>
      <div class="privacy-hero-title-row">
       <h2 id="privacy-hero-heading">隐私保护未开启</h2>
       <span class="privacy-status-pill" id="privacy-status-pill">未开启</span>
      </div>
      <p class="privacy-hero-sub" id="privacy-hero-sub">仅通过本机指纹、面容或锁屏密码解锁</p>
      <div class="privacy-scope-pills" aria-label="受保护内容">
       <span class="privacy-scope-pill">账单明细</span>
       <span class="privacy-scope-pill">净资产</span>
       <span class="privacy-scope-pill">原始截图</span>
      </div>
     </article>
     <article class="privacy-card" aria-labelledby="privacy-lock-toggle-label">
      <div class="privacy-setting-row">
       ${themeTwoProfileIcon(assets, 'fingerprint-lock', 'peach')}
       <label class="privacy-setting-copy" for="privacy-lock-toggle">
        <strong id="privacy-lock-toggle-label">验证解锁</strong>
        <span id="privacy-lock-toggle-desc">启动或切回应用时需验证身份</span>
       </label>
       <button type="button" class="switch" id="privacy-lock-toggle" role="switch" aria-checked="false" aria-labelledby="privacy-lock-toggle-label" aria-describedby="privacy-lock-toggle-desc"></button>
      </div>
      <div class="privacy-timeout-block" id="privacy-timeout-block">
       <div class="privacy-timeout-head">
        <span id="privacy-timeout-title">切到后台后锁定</span>
        <span class="privacy-timeout-hint" id="privacy-timeout-hint">开启验证解锁后生效</span>
       </div>
       <div class="privacy-segment" id="privacy-timeout-segment" role="radiogroup" aria-labelledby="privacy-timeout-title">
        <button type="button" role="radio" data-lock-timeout="IMMEDIATE" aria-checked="true">离开即锁</button>
        <button type="button" role="radio" data-lock-timeout="AFTER_1M" aria-checked="false">1分钟后</button>
        <button type="button" role="radio" data-lock-timeout="AFTER_5M" aria-checked="false">5分钟后</button>
       </div>
      </div>
     </article>
     <article class="privacy-card" aria-labelledby="privacy-shield-toggle-label">
      <div class="privacy-setting-row">
       ${themeTwoProfileIcon(assets, 'eye-line', 'sky')}
       <label class="privacy-setting-copy" for="privacy-shield-toggle">
        <strong id="privacy-shield-toggle-label">多任务界面防窥</strong>
        <span id="privacy-shield-toggle-desc">切换后台卡片时自动遮挡敏感金额与截图</span>
       </label>
       <button type="button" class="switch" id="privacy-shield-toggle" role="switch" aria-checked="false" aria-labelledby="privacy-shield-toggle-label" aria-describedby="privacy-shield-toggle-desc"></button>
      </div>
     </article>
     <p class="privacy-footnote">验证全程由系统本地完成 · 不上传生物特征与密码</p>
    </div>
   </section>`,
  "account-profile": assets => `
   <section class="screen app" id="account-profile" aria-labelledby="account-profile-title">
    <header class="account-profile-header">
     <button type="button" id="account-profile-back" aria-label="返回我的"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m9.8 2.5-5.3 5.5 5.3 5.5"/></svg></button>
     <h1 id="account-profile-title" class="sr-only" tabindex="-1">个人页</h1>
    </header>
    <div class="account-profile-identity">
     <img src="${assets}profile-avatar.webp" alt="" width="224" height="224" draggable="false"/>
     <p id="account-profile-name"></p>
     <p id="account-profile-age" hidden></p>
    </div>
    <div class="account-profile-cards">
     <article class="account-profile-membership" aria-labelledby="account-profile-vip-title">
      <svg class="account-profile-star" viewBox="0 0 40 40" aria-hidden="true">
       <path fill="#eee9dd" d="M20 1c3.8 11.5 7.5 15.2 19 19-11.5 3.8-15.2 7.5-19 19C16.2 27.5 12.5 23.8 1 20 12.5 16.2 16.2 12.5 20 1Z"/>
       <path fill="#fffdf9" d="M20 1v19H1C12.5 16.2 16.2 12.5 20 1Z"/>
       <path fill="#ada79d" d="M20 20h19c-11.5 3.8-15.2 7.5-19 19Z"/>
       <path fill="#cfc8ba" d="M20 20v19C16.2 27.5 12.5 23.8 1 20Z"/>
      </svg>
      <hgroup><h2 id="account-profile-vip-title">77记账 VIP</h2><p>会员权益与套餐</p></hgroup>
      <footer><button type="button" id="account-profile-vip"><span class="account-profile-pill">查看 VIP<svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></span></button></footer>
     </article>
     <article class="account-profile-sync" aria-labelledby="account-profile-sync-title">
      <header>
       <span class="account-profile-cloud" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6.2 19a4.7 4.7 0 0 1-1.15-9.26 6.55 6.55 0 0 1 12.7-.72A5 5 0 0 1 17.65 19Z"/><path id="account-profile-cloud-check" d="m8.7 13.65 2.35 2.35 4.55-4.6"/></svg></span>
       <div class="account-profile-sync-copy">
        <h2 id="account-profile-sync-title">云端数据同步</h2>
        <p id="account-profile-sync-status" role="status"></p>
       </div>
       <button type="button" id="account-profile-sync" aria-label="同步"><span class="account-profile-pill">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10a8 8 0 0 1 13.4-4.5L20 8M20 3v5h-5m5 6a8 8 0 0 1-13.4 4.5L4 16m0 5v-5h5"/></svg><span id="account-profile-action-label">同步</span>
       </span></button>
      </header>
      <p id="account-profile-sync-error" role="alert" hidden></p>
      <div class="account-profile-stat" id="account-profile-stat" hidden>
       <p id="account-profile-count-line" hidden><strong id="account-profile-count"></strong><span>笔云端账单</span></p>
       <p id="account-profile-count-loading" role="status" hidden>正在读取云端账单…</p>
       <p id="account-profile-count-error" role="alert" hidden></p>
      </div>
     </article>
     <article class="account-profile-recovery" aria-labelledby="account-recovery-title">
      <header>
       <span class="account-profile-shield" aria-hidden="true"><i class="fa-solid fa-key"></i></span>
       <div class="account-profile-sync-copy">
        <h2 id="account-recovery-title">离线恢复码</h2>
        <p id="account-recovery-status" role="status">尚未检查</p>
       </div>
       <button type="button" id="account-recovery-btn" aria-label="管理离线恢复码"><span class="account-profile-pill">
        <i class="fa-solid fa-shield-halved" aria-hidden="true"></i><span id="account-recovery-btn-label">生成</span>
       </span></button>
      </header>
      <p id="account-recovery-error" role="alert" hidden></p>
     </article>
     <dl class="account-profile-device"><dt>当前设备</dt><dd id="account-profile-device"></dd></dl>
    </div>
    <button type="button" id="account-profile-logout">退出登录</button>
   </section>`,
  "assets": assets => `
   <section aria-labelledby="assets-title" class="screen app screen-assets" id="assets">
    <header class="assets-header">
     <button type="button" id="assets-back" aria-label="返回我的"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
     <h1 id="assets-title">我的资产</h1>
     <div class="assets-header-actions">
      <button type="button" id="start-asset-checkup" aria-label="极速盘点" hidden><i class="assets-checkup-dot" id="assets-checkup-dot" hidden aria-hidden="true"></i><span>极速盘点</span></button>
      <button type="button" id="add-account" aria-label="添加账户"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#plus"/></svg><span>添账户</span></button>
     </div>
    </header>
    <section class="assets-overview assets-cockpit" aria-label="资产概况" data-view="overview">
     <div class="assets-stage-upper">
      <div class="assets-overview-top">
       <div class="assets-overview-lead">
        <span class="assets-overview-label">可用净资产</span><span class="assets-trend-label">净资产动态轨迹</span>
        <button type="button" id="hide-assets" aria-label="隐藏资产" aria-pressed="false"><i class="fa-regular fa-eye" aria-hidden="true"></i></button>
        <span id="assets-stage-delta" class="assets-stage-delta" hidden></span>
       </div>
       <div id="assets-mode-switch" class="assets-mode-switch" aria-label="资产视图切换" role="group" hidden>
        <button type="button" data-assets-mode="overview" aria-pressed="true">概览</button>
        <button type="button" data-assets-mode="trend" aria-pressed="false">走势</button>
       </div>
      </div>
      <div id="assets-overview-body" class="assets-stage-body">
       <div class="assets-hero-grid">
        <div class="assets-hero-main">
         <strong class="assets-net" id="assets-disposable"></strong>
         <p class="assets-hero-sub" id="assets-hero-sub">已扣心愿专款 · 余额独立核算</p>
        </div>
        <div class="assets-art-cluster">
         <img class="assets-vault-art" src="${assets}assets-vault-clay.webp" alt="" width="128" height="128" decoding="async" draggable="false"/>
         <button type="button" class="assets-pulse-plinth" id="assets-pulse-plinth" hidden>
          <span class="assets-pulse-label" id="assets-pulse-label"></span>
          <span class="assets-pulse-cta" id="assets-pulse-cta"></span>
         </button>
        </div>
       </div>
       <dl class="assets-summary-pair assets-metrics-strip">
        <div><dt><button type="button" id="assets-info" aria-label="查看净资产说明" aria-haspopup="dialog">净资产总额 <svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#info-circle"/></svg></button></dt><dd id="assets-summary-net"></dd></div>
        <div><dt>心愿专款冻结</dt><dd id="assets-earmarked"></dd></div>
        <div><dt>当前总负债</dt><dd id="assets-summary-debt">¥0.00</dd></div>
       </dl>
      </div>
      <div id="assets-chart-readout" class="assets-chart-readout" hidden>
       <strong class="assets-net" id="net-amount"></strong>
       <div class="assets-chart-meta">
        <div class="assets-chart-meta-top">
         <span id="assets-chart-date" class="assets-chart-date"></span>
         <span id="assets-chart-delta" class="assets-chart-delta"></span>
        </div>
        <span id="assets-chart-sub" class="assets-chart-sub"></span>
       </div>
      </div>
      <div id="assets-trend-panel" class="assets-trend-panel" hidden></div>
     </div>
     <div id="assets-analysis" class="assets-cockpit-dock-wrap" aria-label="资产配置与自由生活跑道" hidden>
      <div class="assets-cockpit-seam" aria-hidden="true"><span class="assets-seam-line"></span></div>
      <div class="assets-analysis-panel assets-cockpit-dock">
       <div id="assets-allocation" class="assets-allocation" hidden></div>
       <div class="assets-dock-foot" id="assets-dock-foot">
        <div id="assets-runway" class="assets-runway-slot" hidden></div>
        <div id="assets-reminder-slot" class="assets-reminder-slot" hidden></div>
       </div>
      </div>
     </div>
    </section>
    <section class="assets-accounts-sec" aria-labelledby="assets-accounts-title">
     <header class="assets-section-head">
      <div class="assets-sec-title-wrap">
       <h2 id="assets-accounts-title" tabindex="-1">我的账户</h2>
       <span id="assets-count-pill" class="assets-count-pill" hidden></span>
      </div>
      <button type="button" id="assets-type-picker" aria-haspopup="dialog"><span>全部类型</span><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-down"/></svg></button>
     </header>
     <div id="assets-quick-rail" class="assets-quick-rail" role="group" aria-label="快捷分层筛选" hidden></div>
     <div id="accounts" class="assets-groups"></div>
    </section>
    <nav id="assets-tool-links" class="assets-pan-showcase" aria-label="泛资产延伸台账">
     <button type="button" id="pf-open-gear-card" class="assets-pan-cell">
      <span class="assets-pan-sticker" aria-hidden="true"><img src="${assets}category-icons/photography.png" alt="" decoding="async" draggable="false"/></span>
      <span class="assets-pan-copy">
       <strong><span>我的装备库</span><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></strong>
       <small id="pf-gear-card-sub">大件数码/年卡按天回本</small>
      </span>
     </button>
     <button type="button" id="pf-open-social-card" class="assets-pan-cell">
      <span class="assets-pan-sticker" aria-hidden="true"><img src="${assets}category-icons/loan.png" alt="" decoding="async" draggable="false"/></span>
      <span class="assets-pan-copy">
       <strong><span>借垫与人情簿</span><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></strong>
       <small id="pf-social-card-sub">亲友垫付核销 · 人情往来</small>
      </span>
     </button>
    </nav>
   </section>`,
  "asset-checkup": assets => `
   <section aria-labelledby="asset-checkup-title" class="screen app screen-asset-checkup" id="asset-checkup">
    <header class="asset-checkup-header">
     <button type="button" id="asset-checkup-back" aria-label="退出盘点"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
     <div class="asset-checkup-progress-title">
      <h1 id="asset-checkup-title" tabindex="-1">极速盘点</h1>
      <span id="asset-checkup-step"></span>
     </div>
     <div class="asset-checkup-head-actions">
      <button type="button" id="asset-checkup-reminder-btn" class="asset-checkup-bell" aria-label="盘点提醒设置"><i class="fa-regular fa-bell" aria-hidden="true"></i><span>提醒</span></button>
      <button type="button" id="asset-checkup-finish-early" class="asset-checkup-early" hidden></button>
     </div>
    </header>
    <div class="asset-checkup-meter" aria-hidden="true"><span id="asset-checkup-bar"></span></div>
    <div id="asset-checkup-lamps" class="asset-checkup-lamps" aria-hidden="true"></div>
    <div id="asset-checkup-wizard" class="asset-checkup-wizard">
     <form id="asset-checkup-form" novalidate>
      <div class="asset-checkup-scroll">
       <div id="asset-checkup-live-ribbon" class="asset-checkup-live-ribbon"></div>
       <div class="asset-checkup-deck-stage">
        <div id="asset-checkup-ghost-2" class="asset-checkup-ghost-2" hidden aria-hidden="true"></div>
        <div id="asset-checkup-ghost-1" class="asset-checkup-ghost-1" hidden aria-hidden="true"></div>
        <article class="asset-checkup-card" id="asset-checkup-card">
         <div class="asset-checkup-acct-head">
          <div id="asset-checkup-icon"></div>
          <div class="asset-checkup-acct-copy">
           <div class="asset-checkup-acct-title"><h2 id="asset-checkup-name"></h2><span id="asset-checkup-badge" class="asset-checkup-type-badge"></span></div>
           <p id="asset-checkup-last"></p>
          </div>
         </div>
         <div class="asset-checkup-balance-box">
          <div class="account-balance-top">
           <label class="account-balance-label" for="asset-checkup-amount" id="asset-checkup-amount-label">当前实际余额</label>
           <button type="button" id="checkup-fx-toggle" class="account-fx-toggle" aria-pressed="false">实时汇率/币价</button>
          </div>
          <div id="checkup-crypto-sync-bar" class="account-crypto-sync-bar" hidden></div>
          <div id="checkup-fx-panel" class="account-fx-panel" hidden>
           <div class="account-fx-row is-live-fx">
            <span class="account-fx-currency-wrap"><select id="checkup-fx-currency" aria-label="计价币种"></select></span>
            <input type="text" id="checkup-fx-qty" inputmode="decimal" maxlength="24" placeholder="输入持仓数量，自动折算 ¥" autocomplete="off" aria-label="原币数量"/>
           </div>
           <div class="account-fx-live-bar" id="checkup-fx-live-bar">
            <span class="account-fx-quote" id="checkup-fx-quote"><i class="account-fx-dot" aria-hidden="true"></i><span>实时行情准备就绪</span></span>
            <div class="account-fx-actions">
             <button type="button" class="account-fx-refresh" id="checkup-fx-refresh" aria-label="刷新实时行情">↻ 刷新</button>
             <button type="button" class="account-fx-adjust-btn" id="checkup-fx-adjust-btn" aria-expanded="false">微调单价</button>
            </div>
           </div>
           <div class="account-fx-override-row" id="checkup-fx-override-row" hidden>
            <label for="checkup-fx-rate">自定义单价 (¥)</label>
            <input type="text" id="checkup-fx-rate" inputmode="decimal" maxlength="16" placeholder="汇率/单价" autocomplete="off" aria-label="折算汇率"/>
            <button type="button" class="account-fx-reset-live" id="checkup-fx-reset-live" hidden>恢复实时</button>
           </div>
           <p id="checkup-fx-hint" class="account-fx-hint">只填数量即可按实时汇率/币价自动折算人民币</p>
          </div>
          <div class="checkup-rmb-stage">
           <div class="checkup-rmb-main">
            <span class="checkup-rmb-caption">核对当前实际金额（人民币）</span>
            <div class="account-money-field"><span aria-hidden="true">¥</span><input id="asset-checkup-amount" type="text" inputmode="decimal" maxlength="32" required placeholder="0.00" autocomplete="off"/></div>
           </div>
           <div class="checkup-rmb-side">
            <strong id="asset-checkup-difference" class="checkup-diff-pill">无变化</strong>
            <span class="checkup-orig-line">上次 <strong id="asset-checkup-original"></strong></span>
           </div>
          </div>
          <p id="asset-checkup-amount-error" class="account-edit-error" role="alert" hidden></p>
          <div id="asset-checkup-quick-chips" class="checkup-quick-chips" role="group" aria-label="快捷微调"></div>
          <label class="asset-checkup-note-row"><span>持仓备注</span><input type="text" id="asset-checkup-note" maxlength="80" placeholder="选填（如持仓说明）" autocomplete="off"/></label>
          <p id="asset-checkup-error" class="account-edit-error" role="alert" hidden></p>
         </div>
        </article>
       </div>
       <div id="asset-checkup-queue-card" class="asset-checkup-queue-card"></div>
      </div>
      <footer class="asset-checkup-footer">
       <button type="button" id="asset-checkup-prev" class="asset-checkup-prev-orb" aria-label="返回上一张" hidden>‹</button>
       <button type="button" id="asset-checkup-unchanged" class="asset-checkup-btn-secondary">✓ 无变化，下一张</button>
       <button type="submit" id="asset-checkup-confirm" class="asset-checkup-btn-primary">更新余额，下一张 ›</button>
      </footer>
     </form>
    </div>
    <div id="asset-checkup-report" class="asset-checkup-report" hidden></div>
   </section>`,
  "account-add": assets => `
   <section class="screen app" id="account-add" aria-labelledby="account-add-title">
    <header class="account-add-header">
     <button type="button" id="account-add-back" aria-label="返回我的资产"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
     <h1 id="account-add-title" tabindex="-1">添加账户</h1>
     <button type="button" id="account-photo-import"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="9" cy="10.5" r="1.6" fill="currentColor"/><path d="m21 15-4.5-4.5L9 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>截图导资产</span></button>
    </header>
    <form id="account-add-form" aria-labelledby="account-add-title" novalidate>
     <div class="account-add-body">
      ${LedgerThemes.picker("account-asset-kind")}
      <div class="account-add-card">
       ${LedgerThemes.picker("account-kind")}
       ${LedgerThemes.picker("account-bank", {assets})}
       <div class="account-bucket-row" id="account-bucket-row" role="group" aria-label="资金分层">
        <div class="account-bucket-head">
         <span class="account-bucket-title">资金分层</span>
         <small id="account-bucket-desc" class="account-bucket-desc">随用随取 · 日常与应急</small>
        </div>
        <div class="account-bucket-pills" id="account-bucket-pills">
         <button type="button" data-bucket="LIQUID" aria-pressed="true">活钱日常</button>
         <button type="button" data-bucket="STEADY" aria-pressed="false">稳健储蓄</button>
         <button type="button" data-bucket="GROWTH" aria-pressed="false">生钱投资</button>
         <button type="button" data-bucket="RESERVE" aria-pressed="false">保障固产</button>
        </div>
       </div>
       <label class="account-add-row"><span>账户名称</span><input type="text" id="account-add-name" name="account-name" maxlength="40" autocomplete="off" placeholder="选填"/></label>
       <label class="account-add-row"><span>备注</span><input type="text" id="account-add-note" name="description" maxlength="80" autocomplete="off" placeholder="选填"/></label>
      </div>
      <div class="account-add-card account-add-balance-card">
       <div class="account-add-balance-head"><label for="account-add-amount" id="account-add-amount-label">当前账户余额</label><div class="account-balance-badges"><button type="button" id="account-fx-toggle" class="account-fx-toggle" aria-pressed="false">实时汇率/币价</button><span>余额独立核算</span></div></div>
       <div id="account-crypto-sync-bar" class="account-crypto-sync-bar" hidden></div>
       <div id="account-fx-panel" class="account-fx-panel" hidden>
        <div class="account-fx-row is-live-fx">
         <span class="account-fx-currency-wrap"><select id="account-fx-currency" aria-label="计价币种"></select></span>
         <input type="text" id="account-fx-qty" inputmode="decimal" maxlength="24" placeholder="输入持仓数量，自动折算 ¥" autocomplete="off" aria-label="原币数量"/>
        </div>
        <div class="account-fx-live-bar" id="account-fx-live-bar">
         <span class="account-fx-quote" id="account-fx-quote"><i class="account-fx-dot" aria-hidden="true"></i><span>实时行情准备就绪</span></span>
         <div class="account-fx-actions">
          <button type="button" class="account-fx-refresh" id="account-fx-refresh" aria-label="刷新实时行情">↻ 刷新</button>
          <button type="button" class="account-fx-adjust-btn" id="account-fx-adjust-btn" aria-expanded="false">微调单价</button>
         </div>
        </div>
        <div class="account-fx-override-row" id="account-fx-override-row" hidden>
         <label for="account-fx-rate">自定义单价 (¥)</label>
         <input type="text" id="account-fx-rate" inputmode="decimal" maxlength="16" placeholder="汇率/单价" autocomplete="off" aria-label="折算汇率"/>
         <button type="button" class="account-fx-reset-live" id="account-fx-reset-live" hidden>恢复实时</button>
        </div>
        <p id="account-fx-hint" class="account-fx-hint">只填数量即可按实时汇率/币价自动折算人民币</p>
       </div>
       <div class="account-money-field"><span aria-hidden="true">¥</span><input type="text" id="account-add-amount" name="amount" inputmode="decimal" maxlength="32" required placeholder="0.00" autocomplete="off"/></div>
       <p id="account-add-amount-error" class="account-edit-error" role="alert" hidden></p>
       <p class="account-add-balance-hint">余额手动维护，不随日常记账增减</p>
      </div>
      <button type="button" id="account-edit-delete" hidden>删除此账户</button>
      <p id="account-add-error" class="account-edit-error" role="alert" hidden></p>
     </div>
     <footer class="account-add-footer account-add-summary-dock">
      <div class="account-add-dock-card">
       <div class="account-add-dock-meta">
        <span id="account-add-dock-bucket">归入：资产 · 活钱日常</span>
        <strong id="account-add-dock-amt">初始基线 ¥0.00</strong>
       </div>
       <button type="submit" class="account-edit-submit">保存账户 ✓</button>
      </div>
     </footer>
    </form>
   </section>`,
  "vip-benefits": assets => `
   <section aria-labelledby="vip-benefits-title" class="screen app vip-page" id="vip-benefits">
    <div class="vip-content">
     <header class="vip-header">
      <button type="button" class="vip-back" aria-label="返回"><svg class="budget-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m9.8 3-5 5 5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <h1 id="vip-benefits-title" tabindex="-1">VIP 权益中心</h1>
      <button type="button" class="vip-head-pill" id="vip-benefits-top-redeem">续期/兑换</button>
     </header>
     <div class="vip-loading" role="status"></div>
     <div class="vip-error" hidden><p role="alert"></p><button type="button" class="vip-retry">重试</button></div>
     <div class="vip-body" hidden>
      <div class="vip-collector-shell">
       <article class="vip-card vip-collector-pass" aria-label="VIP 会员卡">
        <div class="vip-pass-bg-deco" aria-hidden="true">
         <svg class="vip-pass-waves" viewBox="0 0 360 150" preserveAspectRatio="none" fill="none">
          <path d="M120 148C178 96 248 76 360 84" stroke="#ffffff" stroke-opacity=".55" stroke-width="1.4"/>
          <path d="M142 152C196 106 262 88 360 96" stroke="#ffffff" stroke-opacity=".42" stroke-width="1.2"/>
          <path d="M166 155C216 116 276 100 360 108" stroke="#ffffff" stroke-opacity=".3" stroke-width="1.1"/>
          <path d="M192 158C236 126 290 112 360 120" stroke="#ffffff" stroke-opacity=".22" stroke-width="1"/>
         </svg>
         <span class="vip-pass-sparkles">✦</span>
         <span class="vip-pass-sparkles is-sm">✦</span>
        </div>
        <img src="vip-art/crown-tilt.webp" class="vip-pass-crown" alt="" width="110" height="110" decoding="async" draggable="false"/>
        <div class="vip-card-plan" id="vip-current-plan"></div>
        <div class="vip-pass-main">
         <img src="${assets}profile-avatar.webp" class="vip-avatar" alt="" width="224" height="224" draggable="false"/>
         <div class="vip-card-user"><span>VIP 尊享铭牌</span><strong id="vip-card-username"></strong></div>
        </div>
        <div class="vip-pass-foot">
         <p id="vip-card-expiry"></p>
         <span class="vip-pass-safe-seal">到期数据永久可读</span>
        </div>
       </article>
       <div class="vip-usage-meters vip-pass-meters" id="vip-usage-meters" hidden aria-label="当前会员配额用量"></div>
      </div>
      <div class="vip-trial-banner" id="vip-trial-banner" hidden>
       <span id="vip-trial-banner-text"></span>
       <button type="button" id="vip-trial-renew">转正</button>
      </div>
      <section class="vip-section" aria-labelledby="vip-perks-title">
       <h2 id="vip-perks-title">已解锁 8 大专属特权 · 点按直达</h2>
       <ul class="vip-perks-grid is-bento">
        <li class="is-bento-wide"><button type="button" id="vip-perk-cross-book" class="vip-panel vip-perk is-interactive is-bento-hero" data-tone="sky"><img class="vip-bento-clay" src="${assets}assets-checkup-clay.webp" alt="" width="112" height="112" decoding="async" draggable="false"/><div class="vip-bento-copy"><h3>跨账本总览</h3><p><span class="vip-bento-pill tabular-nums" id="vip-live-cross-book">全本穿透汇总</span><span class="vip-perk-tag">立即穿透 ›</span></p></div></button></li>
        <li class="is-bento-wide"><button type="button" id="vip-perk-books" class="vip-panel vip-perk is-interactive is-bento-hero" data-tone="peach"><img class="vip-bento-clay" src="${assets}books-shelf-clay.webp" alt="" width="112" height="112" decoding="async" draggable="false"/><div class="vip-bento-copy"><h3>独立多账本</h3><p><span class="vip-bento-pill tabular-nums" id="vip-live-books">20 个专项本</span><span class="vip-perk-tag">去管理 ›</span></p></div></button></li>
        <li><button type="button" id="vip-perk-shared" class="vip-panel vip-perk is-interactive" data-tone="mint"><span class="vip-perk-ico" data-tone="mint" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><circle cx="9.2" cy="8.2" r="3.2" fill="currentColor" fill-opacity=".22" stroke="currentColor" stroke-width="1.9"/><path d="M3.6 18.4c.5-2.9 2.8-4.7 5.6-4.7s5.1 1.8 5.6 4.7" fill="currentColor" fill-opacity=".16" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="16.8" cy="9.4" r="2.3" fill="currentColor" fill-opacity=".22" stroke="currentColor" stroke-width="1.8"/><path d="M15.8 18.2c.4-2.1 1.9-3.5 4.2-3.7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></span><h3>多人共享本</h3><p><span class="vip-perk-sub">5人共记</span><i class="vip-perk-dot" aria-hidden="true">·</i><em class="vip-perk-tag">去开启 ›</em></p></button></li>
        <li><button type="button" id="vip-perk-media" class="vip-panel vip-perk is-interactive" data-tone="sky"><span class="vip-perk-ico" data-tone="sky" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M6.6 18.4h10.9a4.1 4.1 0 0 0 .5-8.15A5.7 5.7 0 0 0 6.9 8.8a4.5 4.5 0 0 0-.3 9.6Z" fill="currentColor" fill-opacity=".2" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="m9.4 14.5 2-2.1 2.2 2.1 1.9-1.8" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg></span><h3>云端原图库</h3><p><span class="vip-perk-sub">5千张云存</span><i class="vip-perk-dot" aria-hidden="true">·</i><em class="vip-perk-tag">看同步 ›</em></p></button></li>
        <li><button type="button" id="vip-perk-reimburse" class="vip-panel vip-perk is-interactive" data-tone="butter"><span class="vip-perk-ico" data-tone="butter" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M6 3.8h12v16.4l-2.4-1.6-2.4 1.6-2.4-1.6-2.4 1.6L6 20.2Z" fill="currentColor" fill-opacity=".2" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M9.4 8.6h5.2M9.4 12.2h5.2M9.4 15.6h3" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg></span><h3>报销交差包</h3><p><span class="vip-perk-sub">配对ZIP</span><i class="vip-perk-dot" aria-hidden="true">·</i><em class="vip-perk-tag">去导出 ›</em></p></button></li>
        <li><button type="button" id="vip-perk-posters" class="vip-panel vip-perk is-interactive" data-tone="lavender"><span class="vip-perk-ico" data-tone="lavender" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><rect x="4.8" y="3.6" width="14.4" height="16.8" rx="2.8" fill="currentColor" fill-opacity=".18" stroke="currentColor" stroke-width="1.9"/><path d="M8.5 8h7M8.4 16l2.4-2.8 2.1 2 2.6-3.2" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg></span><h3>限定画报卡</h3><p><span class="vip-perk-sub">月刊封面</span><i class="vip-perk-dot" aria-hidden="true">·</i><em class="vip-perk-tag">去制卡 ›</em></p></button></li>
        <li><button type="button" id="vip-perk-skins" class="vip-panel vip-perk is-interactive" data-tone="mint"><span class="vip-perk-ico" data-tone="mint" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><rect x="4.2" y="4.2" width="6.6" height="6.6" rx="2" fill="currentColor" fill-opacity=".22" stroke="currentColor" stroke-width="1.85"/><rect x="13.2" y="4.2" width="6.6" height="6.6" rx="2" stroke="currentColor" stroke-width="1.85"/><rect x="4.2" y="13.2" width="6.6" height="6.6" rx="2" stroke="currentColor" stroke-width="1.85"/><circle cx="16.5" cy="16.5" r="3.3" fill="currentColor" fill-opacity=".24" stroke="currentColor" stroke-width="1.85"/></svg></span><h3>微件换新装</h3><p><span class="vip-perk-sub">限定三色</span><i class="vip-perk-dot" aria-hidden="true">·</i><em class="vip-perk-tag">去换肤 ›</em></p></button></li>
        <li><button type="button" id="vip-perk-support" class="vip-panel vip-perk is-interactive" data-tone="peach"><span class="vip-perk-ico" data-tone="peach" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="m4.4 17.2 1.5-8.2 4.3 3.3L12 7l1.8 5.3 4.3-3.3 1.5 8.2H4.4Z" fill="currentColor" fill-opacity=".22" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M5.6 20h12.8" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg></span><h3>优先工单道</h3><p><span class="vip-perk-sub">置顶响应</span><i class="vip-perk-dot" aria-hidden="true">·</i><em class="vip-perk-tag">一对一 ›</em></p></button></li>
       </ul>
      </section>
      <button type="button" class="t2-vip-invite-strip" onclick="window.ThemeTwoInviteHub?.open?.({ tab: 'vip', submode: 'referral', returnPage: 'vip-benefits' })">
       <span class="t2-vip-invite-left">
        <img class="t2-vip-invite-art" src="${assets}invite-vip-clay.webp" alt="" decoding="async" draggable="false"/>
        <span class="t2-vip-invite-copy">
         <strong>好友互赠 7 天 VIP</strong>
         <small>邀新友记一笔双方同享 · 口令通兑</small>
        </span>
       </span>
       <span class="t2-vip-invite-pill">去领礼 ›</span>
      </button>
      <p class="vip-free-promise" id="vip-free-promise">离线记账、无障碍识别、奶油蜜桃主界面与本地完整备份对全员永久免费。</p>
      <footer class="vip-page-footer vip-benefits-actions">
       <div class="vip-benefits-btn-row">
        <button class="vip-redeem-link" id="vip-show-plans" type="button">套餐与对比矩阵 ›</button>
        <button class="vip-redeem-link is-accent" id="vip-benefits-redeem" type="button" hidden>兑换码续期 / 升级</button>
       </div>
       <button class="vip-channel-guide-btn" id="vip-benefits-channel-guide" type="button" hidden>如何获取兑换码？</button>
      </footer>
     </div>
    </div>
   </section>`,
  "vip-plans": assets => `
   <section aria-labelledby="vip-plans-title" class="screen app vip-page" id="vip-plans">
    <div class="vip-content">
     <header class="vip-header">
      <button type="button" class="vip-back" aria-label="返回"><svg class="budget-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m9.8 3-5 5 5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <h1 id="vip-plans-title" tabindex="-1">开通 VIP</h1>
      <button type="button" class="vip-head-pill" id="vip-plans-top-redeem">兑换码</button>
     </header>
     <div class="vip-loading" role="status"></div>
     <div class="vip-error" hidden><p role="alert"></p><button type="button" class="vip-retry">重试</button></div>
     <div class="vip-body" hidden>
      <article class="vip-plans-hero" aria-label="会员状态与实时配额">
       <span class="vip-hero-sparkle is-one" aria-hidden="true">✦</span>
       <span class="vip-hero-sparkle is-two" aria-hidden="true">✦</span>
       <div class="vip-plans-hero-top">
        <img src="${assets}profile-avatar.webp" class="vip-plans-avatar" alt="" width="160" height="160" draggable="false"/>
        <div class="vip-plans-identity">
         <strong id="vip-plans-username"></strong>
         <span class="vip-plans-badge" id="vip-plans-status"></span>
        </div>
        <img src="vip-art/crown-plinth.webp" class="vip-plans-crown-art" alt="" width="160" height="160" decoding="async" draggable="false"/>
       </div>
       <div class="vip-plans-quota-pill" id="vip-plans-quota-pill" hidden></div>
       <button class="vip-trial-button" id="vip-trial-claim" type="button" hidden>0 元免费试用 7 天全功能 VIP ›</button>
      </article>
      <section class="vip-plans-tier-sec" aria-label="选择会员方案">
       <div class="vip-tier-head">
        <h2 class="vip-sec-heading">选择会员方案</h2>
        <span class="vip-safe-tag">到期数据永久可读</span>
       </div>
       ${LedgerThemes.picker("vip-plan")}
      </section>
      <section class="vip-section" aria-labelledby="vip-preview-title">
       <h2 id="vip-preview-title">免费版 vs VIP · 8 大核心特权</h2>
       <div class="vip-panel vip-matrix-card" id="vip-matrix-host"></div>
       <p class="vip-free-promise">承诺：离线记账、无障碍 OCR、奶油蜜桃主题、本地备份永久免费；会员到期后历史账本与云端原图 100% 保留可读。</p>
      </section>
      <button type="button" class="t2-vip-invite-strip" onclick="window.ThemeTwoInviteHub?.open?.({ tab: 'vip', submode: 'referral', returnPage: 'vip-plans' })">
       <span class="t2-vip-invite-left">
        <img class="t2-vip-invite-art" src="${assets}invite-vip-clay.webp" alt="" decoding="async" draggable="false"/>
        <span class="t2-vip-invite-copy">
         <strong>好友互赠 7 天 VIP</strong>
         <small>邀新友记一笔双方同享 · 或填好友邀请码</small>
        </span>
       </span>
       <span class="t2-vip-invite-pill">去互赠 ›</span>
      </button>
      <footer class="vip-page-footer vip-purchase vip-sticky-dock">
       <button class="vip-gold-button" id="vip-redeem-open" type="button" aria-describedby="vip-purchase-notice"><span id="vip-redeem-open-label">立即开通年度 VIP</span><span class="vip-cta-sep" aria-hidden="true">·</span><span id="vip-purchase-price">¥68/年</span></button>
       <div class="vip-dock-links">
        <button type="button" class="vip-dock-link" id="vip-dock-redeem-code">使用兑换码激活</button>
        <span class="vip-dock-dot" aria-hidden="true">·</span>
        <button type="button" class="vip-dock-link is-accent" onclick="window.ThemeTwoInviteHub?.open?.({ tab: 'vip', submode: 'referral', returnPage: 'vip-plans' })">好友互赠领 7 天 VIP ›</button>
        <button class="vip-channel-guide-btn" id="vip-channel-guide-btn" type="button" hidden>· 获取指引</button>
       </div>
       <p id="vip-purchase-notice" class="sr-only">选中套餐参考价，持兑换码可立即激活</p>
      </footer>
     </div>
    </div>
   </section>`
};

(() => {
  const camSvg = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h3l2-2h6l2 2h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="3.5"/></svg>';

  function enhanceAssetsEmptyState() {
    if (document.documentElement.dataset.extendedTheme !== 'true') return;
    const host = document.getElementById('accounts');
    const plainEmpty = host?.querySelector(':scope > p.empty-state');
    if (!plainEmpty) return;
    const rawTitle = plainEmpty.textContent.trim() || '暂无账户';
    const isAllEmpty = rawTitle === '暂无账户';
    const heading = isAllEmpty ? (window.LedgerThemes?.isThemeThree?.() ? '建立你的个人资产总台' : '建好你的私人奶油小金库') : rawTitle;
    const subtitle = isAllEmpty
      ? '记录银行卡、稳健理财与外币持仓。余额周期盘点，不随日常流水乱跳。'
      : '当前筛选分层或渠道下还没有记录账户，可切换筛选或新增账户。';
    const vaultSrc = `${window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/'}assets-vault-clay.webp`;
    const card = document.createElement('article');
    card.className = `assets-empty-card empty-state${isAllEmpty ? ' is-welcome-stage' : ' is-filtered'}`;
    card.innerHTML = `<img class="assets-empty-clay" src="${vaultSrc}" alt="" width="144" height="144" decoding="async" draggable="false"/>
      <div class="assets-empty-body">
        <h3 class="assets-empty-title">${heading}</h3>
        <p class="assets-empty-copy">${subtitle}</p>
        <div class="assets-empty-actions">
          <button type="button" class="assets-empty-primary" data-assets-empty-add>${isAllEmpty ? '＋ 添加首个账户' : '＋ 添加账户'}</button>
          ${isAllEmpty ? `<button type="button" class="assets-empty-secondary" data-assets-empty-import>${camSvg}<span>截图识单建户</span></button>` : '<button type="button" class="assets-empty-secondary" data-assets-empty-reset>查看全部账户</button>'}
        </div>
      </div>`;
    card.querySelector('[data-assets-empty-add]').onclick = () => document.getElementById('add-account')?.click();
    const importBtn = card.querySelector('[data-assets-empty-import]');
    if (importBtn) {
      importBtn.onclick = () => document.getElementById('account-photo-import')?.click();
    }
    const resetBtn = card.querySelector('[data-assets-empty-reset]');
    if (resetBtn) {
      resetBtn.onclick = () => {
        window.LedgerAssetCfo?.clearBucketFilter?.();
        if (typeof filterAssetAccounts === 'function') filterAssetAccounts('all');
      };
    }
    plainEmpty.replaceWith(card);
  }

  function bootAssetsEnhancer() {
    if (document.documentElement.dataset.extendedTheme !== 'true') return;
    const host = document.getElementById('accounts');
    if (!host || host._t2AssetsObserved) return;
    host._t2AssetsObserved = true;
    enhanceAssetsEmptyState();
    new MutationObserver(enhanceAssetsEmptyState).observe(host, { childList: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootAssetsEnhancer, { once: true });
  } else {
    queueMicrotask(bootAssetsEnhancer);
  }
})();
