'use strict';

const ThemeTwoProfilePages = {
  "settings": assets => `
   <section aria-label="我的" class="screen app screen-settings" id="settings" inert data-nav-tab="settings">
    <header class="v21-header profile-header">
     <h1>我的</h1>
     <button type="button" id="settings-help" onclick="settingsHelp()" aria-label="查看记账使用说明"><i class="fa-regular fa-circle-question" aria-hidden="true"></i></button>
    </header>
    <div class="profile-account-wrap">
     <button type="button" id="cloud-account" class="profile-account">
      <img class="profile-avatar" src="${assets}profile-avatar.webp" alt="" width="224" height="224" draggable="false"/>
      <span class="profile-identity"><strong id="profile-user">未登录</strong><span>账号与同步</span></span>
      <span class="profile-account-link"><span id="profile-account-action">去登录</span><svg class="budget-icon profile-chevron" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></span>
     </button>
     <button type="button" id="profile-vip" aria-label="查看 VIP" class="profile-membership-control">
      <span class="profile-membership"><span id="profile-vip-label">会员</span><b>VIP</b></span>
     </button>
    </div>
    <section class="profile-section profile-recognition" aria-labelledby="profile-recognition-title">
     <h2 id="profile-recognition-title">记账识别</h2>
     <div class="profile-recognition-row">
      <svg class="budget-icon profile-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#profile-wechat"/></svg>
      <label class="profile-name" for="profile-wechat">微信支付自动识别</label>
      <span class="profile-state" id="profile-wechat-status"></span>
      <button type="button" class="switch" id="profile-wechat" role="switch" aria-checked="false" aria-label="微信支付自动识别" aria-describedby="profile-wechat-status" data-payment-app="com.tencent.mm" disabled></button>
     </div>
     <div class="profile-recognition-row">
      <svg class="budget-icon profile-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#profile-alipay"/></svg>
      <label class="profile-name" for="profile-alipay">支付宝自动识别</label>
      <span class="profile-state" id="profile-alipay-status"></span>
      <button type="button" class="switch" id="profile-alipay" role="switch" aria-checked="false" aria-label="支付宝支付自动识别" aria-describedby="profile-alipay-status" data-payment-app="com.eg.android.AlipayGphone" disabled></button>
     </div>
     <div class="profile-recognition-row">
      <svg class="budget-icon profile-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#profile-wallet"/></svg>
      <label class="profile-name" for="profile-income-auto">收款与红包自动识别</label>
      <span class="profile-state" id="profile-income-auto-status"></span>
      <button type="button" class="switch" id="profile-income-auto" role="switch" aria-checked="true" aria-label="微信与支付宝收款及红包自动入账" aria-describedby="profile-income-auto-status"></button>
     </div>
     <details class="profile-more-apps">
      <summary class="profile-more-apps-summary">
       <svg class="budget-icon profile-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#profile-wallet"/></svg>
       <span>更多支付与电商应用（云闪付 / 京东 / 美团 / 拼多多）</span>
       <svg class="budget-icon profile-chevron" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-down"/></svg>
      </summary>
      <div class="profile-recognition-row">
       <svg class="budget-icon profile-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#profile-wallet"/></svg>
       <label class="profile-name" for="profile-unionpay">云闪付自动识别</label>
       <span class="profile-state" id="profile-unionpay-status"></span>
       <button type="button" class="switch" id="profile-unionpay" role="switch" aria-checked="false" aria-label="云闪付支付自动识别" aria-describedby="profile-unionpay-status" data-payment-app="com.unionpay" disabled></button>
      </div>
      <div class="profile-recognition-row">
       <svg class="budget-icon profile-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#profile-wallet"/></svg>
       <label class="profile-name" for="profile-jd">京东支付自动识别</label>
       <span class="profile-state" id="profile-jd-status"></span>
       <button type="button" class="switch" id="profile-jd" role="switch" aria-checked="false" aria-label="京东支付自动识别" aria-describedby="profile-jd-status" data-payment-app="com.jingdong.app.mall" disabled></button>
      </div>
      <div class="profile-recognition-row">
       <svg class="budget-icon profile-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#profile-wallet"/></svg>
       <label class="profile-name" for="profile-meituan">美团支付自动识别</label>
       <span class="profile-state" id="profile-meituan-status"></span>
       <button type="button" class="switch" id="profile-meituan" role="switch" aria-checked="false" aria-label="美团支付自动识别" aria-describedby="profile-meituan-status" data-payment-app="com.sankuai.meituan" disabled></button>
      </div>
      <div class="profile-recognition-row">
       <svg class="budget-icon profile-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#profile-wallet"/></svg>
       <label class="profile-name" for="profile-pinduoduo">拼多多支付自动识别</label>
       <span class="profile-state" id="profile-pinduoduo-status"></span>
       <button type="button" class="switch" id="profile-pinduoduo" role="switch" aria-checked="false" aria-label="拼多多支付自动识别" aria-describedby="profile-pinduoduo-status" data-payment-app="com.xunmeng.pinduoduo" disabled></button>
      </div>
     </details>
     <div class="profile-recognition-row profile-shake">
      <svg class="budget-icon profile-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#profile-shake"/></svg>
      <button type="button" class="profile-shake-copy" data-channel-info="ocr" aria-label="摇一摇记账状态">
       <span class="profile-name">摇一摇识别</span>
       <span class="permission" id="profile-shake-description"></span>
      </button>
      <span class="profile-state" id="profile-shake-status" aria-hidden="true"></span>
      <button type="button" class="switch" id="profile-shake" role="switch" aria-checked="false" aria-label="摇一摇记账" aria-describedby="profile-shake-description" data-channel="ocr"></button>
     </div>
     <button type="button" class="profile-tool" id="profile-sandbox-demo" onclick="window.runAutoCaptureSandboxDemo&&window.runAutoCaptureSandboxDemo(false)"><svg class="budget-icon profile-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#bill"/></svg><span>10秒体验无感记账（不写账本）</span><svg class="budget-icon profile-chevron" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
    </section>
    <section class="profile-section profile-tools" aria-labelledby="profile-tools-title">
     <h2 id="profile-tools-title">账本与应用</h2>
     <button type="button" class="profile-tool" id="profile-theme"><svg class="budget-icon profile-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#profile-theme"/></svg><span>主题</span><span id="profile-theme-name"></span><svg class="budget-icon profile-chevron" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
     <button type="button" class="profile-tool" onclick="go('assets')"><svg class="budget-icon profile-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#profile-wallet"/></svg><span>我的资产</span><svg class="budget-icon profile-chevron" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
     <button type="button" class="profile-tool" id="backup"><svg class="budget-icon profile-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#profile-folder"/></svg><span>账单与备份</span><svg class="budget-icon profile-chevron" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
     <button type="button" class="profile-tool" id="profile-feedback"><svg class="budget-icon profile-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#profile-support"/></svg><span>帮助与反馈</span><span class="profile-feedback-tail"><span class="profile-unread-badge" id="profile-feedback-badge" hidden></span><svg class="budget-icon profile-chevron" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></span></button>
     <button type="button" class="profile-tool" id="profile-app-lock" onclick="window.LedgerEnhancements?.openPrivacyLock?.()"><svg class="budget-icon profile-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="10.5" width="15" height="10" rx="2.4"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><circle cx="12" cy="15.5" r="1.2" fill="currentColor" stroke="none"/></svg><span>应用隐私锁</span><span class="profile-tool-meta" id="profile-app-lock-state">未开启</span><svg class="budget-icon profile-chevron" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
     <button type="button" class="profile-tool" id="profile-privacy" onclick="privacy()"><svg class="budget-icon profile-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#profile-shield"/></svg><span>数据与隐私</span><svg class="budget-icon profile-chevron" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
     <button type="button" class="profile-tool" id="profile-about" onclick="about()"><svg class="budget-icon profile-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#profile-info"/></svg><span>关于77记账</span><span class="profile-update-pill" id="profile-about-update" hidden></span><svg class="budget-icon profile-chevron" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
    </section>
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
       <path fill="#fffaf0" d="M20 1v19H1C12.5 16.2 16.2 12.5 20 1Z"/>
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
      <button type="button" id="hide-assets" aria-label="隐藏资产" aria-pressed="false"><i class="fa-regular fa-eye" aria-hidden="true"></i></button>
      <button type="button" id="start-asset-checkup" aria-label="极速盘点" hidden>盘点</button>
      <button type="button" id="add-account" aria-label="添加账户"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#plus"/></svg>添加</button>
     </div>
    </header>
    <section class="assets-overview" aria-label="资产概况">
     <div class="assets-overview-top">
      <div class="assets-overview-lead">
       <button type="button" id="assets-info" aria-label="净资产说明">净资产（元）<i class="fa-solid fa-info" aria-hidden="true"></i></button>
       <span class="assets-independent" id="assets-independent-tag">与账本收支独立</span>
      </div>
      <div class="assets-mode-switch" id="assets-mode-switch" role="group" aria-label="资产视图切换" hidden>
       <button type="button" data-assets-mode="overview" aria-pressed="true">概览</button>
       <button type="button" data-assets-mode="trend" aria-pressed="false">走势</button>
      </div>
     </div>
     <strong class="assets-net" id="net-amount"></strong>
     <div id="assets-chart-readout" class="assets-chart-readout" hidden>
      <span id="assets-chart-date" class="assets-chart-date"></span>
      <span id="assets-chart-delta" class="assets-chart-delta"></span>
      <span id="assets-chart-sub" class="assets-chart-sub"></span>
     </div>
     <div id="assets-overview-body">
      <div class="assets-ratio-slot"><meter id="assets-ratio" min="0" max="1" value="0" aria-label="净资产占总资产比例"></meter></div>
      <dl class="assets-totals">
       <div><dt>总资产</dt><dd id="assets-total"></dd></div>
       <div><dt>总负债</dt><dd id="assets-debt"></dd></div>
      </dl>
      <dl class="assets-totals assets-earmarks">
       <div><dt>心愿专款</dt><dd id="assets-earmarked"></dd></div>
       <div><dt>可用净资产</dt><dd id="assets-disposable"></dd></div>
      </dl>
      <div id="assets-runway" class="assets-runway-slot" hidden></div>
      <div id="assets-allocation" class="assets-allocation" hidden></div>
      <div id="assets-reminder-slot" class="assets-reminder-slot" hidden></div>
     </div>
     <div id="assets-trend-panel" class="assets-trend-panel" hidden></div>
    </section>
    ${LedgerThemes.picker("assets-filter")}
    <div id="accounts" class="assets-groups"></div>
   </section>`,
  "asset-checkup": assets => `
   <section aria-labelledby="asset-checkup-title" class="screen app screen-asset-checkup" id="asset-checkup">
    <header class="asset-checkup-header">
     <button type="button" id="asset-checkup-back" aria-label="退出盘点"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
     <div class="asset-checkup-progress-title">
      <h1 id="asset-checkup-title" tabindex="-1">资产盘点</h1>
      <span id="asset-checkup-step"></span>
     </div>
     <div class="asset-checkup-head-actions">
      <button type="button" id="asset-checkup-reminder-btn" class="asset-checkup-bell" aria-label="盘点提醒设置"><i class="fa-regular fa-bell" aria-hidden="true"></i><span>提醒</span></button>
      <button type="button" id="asset-checkup-finish-early" class="asset-checkup-early" hidden></button>
     </div>
    </header>
    <div class="asset-checkup-meter" aria-hidden="true"><span id="asset-checkup-bar"></span></div>
    <div id="asset-checkup-wizard" class="asset-checkup-wizard">
     <form id="asset-checkup-form" novalidate>
      <article class="asset-checkup-card" id="asset-checkup-card">
       <div class="asset-checkup-acct-head">
        <div id="asset-checkup-icon"></div>
        <div class="asset-checkup-acct-copy">
         <div class="asset-checkup-acct-title"><h2 id="asset-checkup-name"></h2><span id="asset-checkup-badge" class="asset-checkup-type-badge"></span></div>
         <p id="asset-checkup-last"></p>
        </div>
        <button type="button" id="asset-checkup-prev" class="asset-checkup-prev-btn" hidden>上一张</button>
       </div>
       <div class="asset-checkup-balance-box">
        <div class="account-balance-top">
         <label class="account-balance-label" for="asset-checkup-amount" id="asset-checkup-amount-label">当前实际余额</label>
         <button type="button" id="checkup-fx-toggle" class="account-fx-toggle" aria-pressed="false">外币/USDT折算</button>
        </div>
        <div id="checkup-fx-panel" class="account-fx-panel" hidden>
         <div class="account-fx-row">
          <span class="account-fx-currency-wrap"><select id="checkup-fx-currency" aria-label="计价币种"></select></span>
          <input type="text" id="checkup-fx-qty" inputmode="decimal" maxlength="20" placeholder="原币数量" autocomplete="off" aria-label="原币数量"/>
          <span class="account-fx-mul" aria-hidden="true">×</span>
          <input type="text" id="checkup-fx-rate" inputmode="decimal" maxlength="12" placeholder="汇率" autocomplete="off" aria-label="折算汇率"/>
         </div>
         <p id="checkup-fx-hint" class="account-fx-hint">输入数量与参考汇率，自动折算人民币并同步备注</p>
        </div>
        <div class="account-money-field"><span aria-hidden="true">¥</span><input id="asset-checkup-amount" type="text" inputmode="decimal" maxlength="32" required placeholder="0.00" autocomplete="off"/></div>
        <p id="asset-checkup-amount-error" class="account-edit-error" role="alert" hidden></p>
        <div class="account-balance-compare">
         <span>上次余额 <strong id="asset-checkup-original"></strong></span>
         <span>本次差额 <strong id="asset-checkup-difference"></strong></span>
        </div>
        <label class="asset-checkup-note-row"><span>备注</span><input type="text" id="asset-checkup-note" maxlength="80" placeholder="选填（如持仓说明）" autocomplete="off"/></label>
        <p id="asset-checkup-error" class="account-edit-error" role="alert" hidden></p>
       </div>
      </article>
      <footer class="asset-checkup-footer">
       <button type="button" id="asset-checkup-unchanged" class="asset-checkup-btn-secondary">无变化，下一个</button>
       <button type="submit" id="asset-checkup-confirm" class="asset-checkup-btn-primary">确认更新，下一个</button>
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
     <button type="button" id="account-photo-import">从图片导入</button>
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
       <div class="account-add-balance-head"><label for="account-add-amount" id="account-add-amount-label">当前账户余额</label><div class="account-balance-badges"><button type="button" id="account-fx-toggle" class="account-fx-toggle" aria-pressed="false">外币/USDT折算</button><span>余额独立核算</span></div></div>
       <div id="account-fx-panel" class="account-fx-panel" hidden>
        <div class="account-fx-row">
         <span class="account-fx-currency-wrap"><select id="account-fx-currency" aria-label="计价币种"></select></span>
         <input type="text" id="account-fx-qty" inputmode="decimal" maxlength="20" placeholder="原币数量" autocomplete="off" aria-label="原币数量"/>
         <span class="account-fx-mul" aria-hidden="true">×</span>
         <input type="text" id="account-fx-rate" inputmode="decimal" maxlength="12" placeholder="汇率" autocomplete="off" aria-label="折算汇率"/>
        </div>
        <p id="account-fx-hint" class="account-fx-hint">输入数量与参考汇率，自动折算人民币并同步备注</p>
       </div>
       <div class="account-money-field"><span aria-hidden="true">¥</span><input type="text" id="account-add-amount" name="amount" inputmode="decimal" maxlength="32" required placeholder="0.00" autocomplete="off"/></div>
       <p id="account-add-amount-error" class="account-edit-error" role="alert" hidden></p>
       <p class="account-add-balance-hint">余额手动维护，不随日常记账增减</p>
      </div>
      <button type="button" id="account-edit-delete" hidden>删除账户</button>
      <p id="account-add-error" class="account-edit-error" role="alert" hidden></p>
     </div>
     <footer class="account-add-footer"><button type="submit" class="account-edit-submit">保存账户</button></footer>
    </form>
   </section>`,
  "vip-benefits": assets => `
   <section aria-labelledby="vip-benefits-title" class="screen app vip-page" id="vip-benefits">
    <div class="vip-content">
     <header class="vip-header">
      <button type="button" class="vip-back" aria-label="返回"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
      <h1 id="vip-benefits-title" tabindex="-1">VIP 专属特权</h1>
     </header>
     <div class="vip-loading" role="status"></div>
     <div class="vip-error" hidden><p role="alert"></p><button type="button" class="vip-retry">重试</button></div>
     <div class="vip-body" hidden>
      <article class="vip-card" aria-label="VIP 会员卡">
       <div class="vip-card-plan" id="vip-current-plan"></div>
       <img src="${assets}profile-avatar.webp" class="vip-avatar" alt="" width="224" height="224"/>
       <div class="vip-card-user"><span>VIP</span><strong id="vip-card-username"></strong></div>
       <p id="vip-card-expiry"></p>
      </article>
      <div class="vip-trial-banner" id="vip-trial-banner" hidden>
       <span id="vip-trial-banner-text"></span>
       <button type="button" id="vip-trial-renew">续期</button>
      </div>
      <section class="vip-section" aria-labelledby="vip-perks-title">
       <h2 id="vip-perks-title">VIP 权益</h2>
       <ul class="vip-perks-grid">
        <li><article class="vip-panel vip-perk"><svg aria-hidden="true"><use href="${assets}vip-perks.svg#recognition"/></svg><h3>自动识别</h3><p>微信、支付宝<span>基础功能</span></p></article></li>
        <li><button type="button" id="vip-perk-books" class="vip-panel vip-perk is-interactive"><svg aria-hidden="true"><use href="${assets}vip-perks.svg#books"/></svg><h3>多账本管理</h3><p>独立隔离记账<span class="vip-perk-tag">VIP 专享 · 管理</span></p></button></li>
        <li><article class="vip-panel vip-perk"><svg aria-hidden="true"><use href="${assets}vip-perks.svg#ad-free"/></svg><h3>无广告打扰</h3><p>当前无广告<span>基础体验</span></p></article></li>
        <li><article class="vip-panel vip-perk"><svg aria-hidden="true"><use href="${assets}vip-perks.svg#sync"/></svg><h3>云端同步</h3><p>同步账单与截图<span>基础功能</span></p></article></li>
        <li><article class="vip-panel vip-perk"><svg aria-hidden="true"><use href="${assets}vip-perks.svg#export"/></svg><h3>数据导出</h3><p>导出 CSV 账单<span>基础功能</span></p></article></li>
        <li><article class="vip-panel vip-perk"><svg aria-hidden="true"><use href="${assets}vip-perks.svg#analysis"/></svg><h3>资产分析</h3><p>资产与收支趋势<span>基础功能</span></p></article></li>
        <li><button type="button" id="vip-perk-skins" class="vip-panel vip-perk is-interactive"><svg aria-hidden="true"><use href="${assets}vip-perks.svg#skins"/></svg><h3>专属皮肤</h3><p>主题二个性图标<span class="vip-perk-tag">VIP 专享 · 预览</span></p></button></li>
        <li><button type="button" id="vip-perk-support" class="vip-panel vip-perk is-interactive"><svg aria-hidden="true"><use href="${assets}vip-perks.svg#support"/></svg><h3>专属客服</h3><p>一对一支持<span class="vip-perk-tag">VIP 专享 · 优先响应</span></p></button></li>
       </ul>
      </section>
      <footer class="vip-page-footer vip-benefits-actions">
       <button class="vip-gold-button" id="vip-show-plans" type="button">查看套餐<svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
       <button class="vip-redeem-link" id="vip-benefits-redeem" type="button" hidden>使用兑换码续期 / 升级</button>
       <button class="vip-channel-guide-btn" id="vip-benefits-channel-guide" type="button" hidden>如何获取兑换码？</button>
      </footer>
     </div>
    </div>
   </section>`,
  "vip-plans": assets => `
   <section aria-labelledby="vip-plans-title" class="screen app vip-page" id="vip-plans">
    <div class="vip-content">
     <header class="vip-header">
      <button type="button" class="vip-back" aria-label="返回"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
      <h1 id="vip-plans-title" tabindex="-1">开通 VIP</h1>
     </header>
     <div class="vip-loading" role="status"></div>
     <div class="vip-error" hidden><p role="alert"></p><button type="button" class="vip-retry">重试</button></div>
     <div class="vip-body" hidden>
      <div class="vip-account-strip"><strong id="vip-plans-username"></strong><span id="vip-plans-status"></span><span class="vip-strip-caption">会员套餐</span></div>
      ${LedgerThemes.picker("vip-plan")}
      <section class="vip-section" aria-labelledby="vip-preview-title">
       <h2 id="vip-preview-title">特权速览</h2>
       <div class="vip-panel vip-preview">
        <h3>功能与权益</h3>
        <ul class="vip-preview-grid">
         <li><span class="vip-preview-mark" aria-hidden="true">✓</span>自动识别</li>
         <li><span class="vip-preview-mark" aria-hidden="true">✓</span>多账本管理</li>
         <li><span class="vip-preview-mark" aria-hidden="true">✓</span>专属皮肤</li>
         <li><span class="vip-preview-mark" aria-hidden="true">✓</span>专属客服</li>
        </ul>
       </div>
      </section>
      <footer class="vip-page-footer vip-purchase">
       <button class="vip-trial-button" id="vip-trial-claim" type="button" hidden>免费试用 7 天 VIP</button>
       <button class="vip-gold-button" id="vip-redeem-open" type="button" aria-describedby="vip-purchase-notice">使用兑换码开通</button>
       <button class="vip-channel-guide-btn" id="vip-channel-guide-btn" type="button" hidden>如何获取兑换码？</button>
       <p id="vip-purchase-notice">选中套餐参考价 <span id="vip-purchase-price"></span> · 持兑换码可立即激活</p>
      </footer>
     </div>
    </div>
   </section>`
};

(() => {
  const walletIllustration = `<svg class="assets-empty-art" viewBox="0 0 104 86" aria-hidden="true">
    <ellipse cx="52" cy="76" rx="34" ry="5.5" fill="#eadbc7" opacity=".72"/>
    <g transform="rotate(-8 48 34)">
      <rect x="24" y="12" width="46" height="30" rx="7" fill="#e87958" stroke="#8a3d28" stroke-width="1.6"/>
      <rect x="24" y="19" width="46" height="5.5" fill="#b94d33" opacity=".68"/>
      <rect x="30" y="29" width="14" height="4" rx="2" fill="#ffe9dc" opacity=".88"/>
    </g>
    <rect x="18" y="26" width="64" height="44" rx="12" fill="#fbf0de" stroke="#7d5338" stroke-width="1.75"/>
    <path d="M18 37h64" stroke="#ebd8be" stroke-width="1.4"/>
    <rect x="24" y="33" width="24" height="4" rx="2" fill="#e5cfb2"/>
    <path d="M63 42h21a5 5 0 0 1 5 5v8a5 5 0 0 1-5 5H63a9 9 0 0 1 0-18Z" fill="#f3dfc3" stroke="#7d5338" stroke-width="1.75"/>
    <circle cx="67.5" cy="51" r="3.1" fill="#b94d33"/>
    <g transform="translate(68 12)">
      <circle cx="13" cy="13" r="12" fill="#f9d889" stroke="#966322" stroke-width="1.6"/>
      <circle cx="13" cy="13" r="8.8" fill="none" stroke="#e4b352" stroke-width="1.1"/>
      <path d="M9.8 9.2 13 13l3.2-3.8M9.5 13.2h7M9.5 15.8h7M13 13v5.4" fill="none" stroke="#8d5718" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/>
    </g>
  </svg>`;

  function enhanceAssetsEmptyState() {
    if (document.documentElement.dataset.ledgerTheme !== 'theme-2') return;
    const host = document.getElementById('accounts');
    const plainEmpty = host?.querySelector(':scope > p.empty-state');
    if (!plainEmpty) return;
    const title = plainEmpty.textContent.trim() || '暂无账户';
    const isAllEmpty = title === '暂无账户';
    const subtitle = isAllEmpty
      ? '添加常用银行卡、微信或支付宝，独立记录并随时掌握可用净资产'
      : '当前筛选分类下还没有记录账户';
    const card = document.createElement('article');
    card.className = `assets-empty-card empty-state${isAllEmpty ? '' : ' is-filtered'}`;
    card.innerHTML = `${walletIllustration}
      <h3 class="assets-empty-title">${title}</h3>
      <p class="assets-empty-copy">${subtitle}</p>
      <div class="assets-empty-actions">
        <button type="button" class="assets-empty-primary" data-assets-empty-add>＋ 添加账户</button>
        ${isAllEmpty ? '<button type="button" class="assets-empty-secondary" data-assets-empty-import>从图片导入</button>' : ''}
      </div>`;
    card.querySelector('[data-assets-empty-add]').onclick = () => document.getElementById('add-account')?.click();
    const importBtn = card.querySelector('[data-assets-empty-import]');
    if (importBtn) {
      importBtn.onclick = () => document.getElementById('account-photo-import')?.click();
    }
    plainEmpty.replaceWith(card);
  }

  function bootAssetsEnhancer() {
    if (document.documentElement.dataset.ledgerTheme !== 'theme-2') return;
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
