'use strict';

const ThemeTwoThemeShell = (pages, assets) => `  <main class="workspace">
   <div class="tab-plane tab-live"><div class="tab-window home-window">
${pages["home"](assets)}
   </div></div>
   <div class="tab-plane" aria-hidden="true"><div class="tab-window plan-window">
${pages["plans"](assets)}
   </div></div>
${pages["goal-editor"](assets)}
${pages["payment-editor"](assets)}
${pages["goal-detail"](assets)}
${pages["wish-archive"](assets)}
   <div class="tab-plane" aria-hidden="true"><div class="tab-window ledger-window">
${pages["ledger"](assets)}
   </div></div>
${pages["expense-category"](assets)}
${pages["trend"](assets)}
${pages["import"](assets)}
${pages["screenshot-review"](assets)}
${pages["asset-review-editor"](assets)}
   <div class="tab-plane" aria-hidden="true"><div class="tab-window profile-window">
${pages["settings"](assets)}
   </div></div>
${pages["recognition-settings"](assets)}
${pages["backup-center"](assets)}
${pages["social-ledger"](assets)}
${pages["gear-studio"](assets)}
${pages["cooling-pool"](assets)}
${pages["installments"](assets)}
${pages["credit-cycles"](assets)}
${pages["cashflow-calendar"](assets)}
${pages["shared-aa"](assets)}
${pages["ledger-books"](assets)}
${pages["reimbursements"](assets)}
${pages["budget-center"](assets)}
${pages["annual-bill"](assets)}
${pages["payment-plans"](assets)}
${pages["wish-savings"](assets)}
${pages["milestones"](assets)}
${pages["invite-hub"](assets)}
${pages["memory-gallery"](assets)}
${pages["global-search"](assets)}
${pages["bill-search"](assets)}
${pages["smart-entry"](assets)}
${pages["active-hub"](assets)}
${pages["pending-hub"](assets)}
${pages["about-app"](assets)}
${pages["about-updates"](assets)}
${pages["about-licenses-page"](assets)}
${pages["privacy-lock"](assets)}
${pages["data-privacy"](assets)}
${pages["help-feedback"](assets)}
${pages["support-ticket-detail"](assets)}
${pages["account-profile"](assets)}
${pages["manual"](assets)}
   <div class="tab-plane" aria-hidden="true"><div class="tab-window stats-window">
${pages["stats"](assets)}
   </div></div>
${pages["assets"](assets)}
${pages["account-add"](assets)}
${pages["asset-checkup"](assets)}
${pages["monthly-review"](assets)}
${pages["vip-benefits"](assets)}
${pages["vip-plans"](assets)}
${pages["themes"](assets)}
${pages["theme-preview"](assets)}
   <nav id="primary-navigation" aria-label="主导航" class="bottom-nav budget-nav">
    <button type="button" data-tab="home" aria-label="首页" aria-current="page" class="nav-item" onclick="go('home')"><span class="nav-face"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#home"/></svg><span>首页</span></span></button>
    <button type="button" data-tab="ledger" aria-label="账单" class="nav-item" onclick="go('ledger')"><span class="nav-face"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#bill"/></svg><span>账单</span></span></button>
    <button type="button" id="manual-add" aria-label="添加记账" aria-haspopup="dialog" aria-controls="manual-panel" class="nav-item" onclick="beginManual()"><span class="nav-face"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#plus"/></svg></span></button>
    <button type="button" data-tab="plans" aria-label="计划" class="nav-item" onclick="go('plans')"><span class="nav-face"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#plan"/></svg><span>计划</span></span></button>
    <button type="button" data-tab="settings" aria-label="我的" class="nav-item" onclick="go('settings')"><span class="nav-face"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#user"/></svg><span>我的</span></span></button>
   </nav>
  </main>
${LedgerThemes.overlay("record-frame")}${LedgerThemes.overlay("sheet-frame", {assets})}${LedgerThemes.overlay("permissions-frame")}  <div class="toast" role="status">
  </div>
${LedgerThemes.overlay("manual-frame")}`;
