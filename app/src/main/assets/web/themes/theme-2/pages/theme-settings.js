'use strict';

const ThemeTwoThemeSettingsPages = {
  themes: assets => `
   <section class="screen app theme-page" id="themes" aria-labelledby="themes-title" inert>
    <header class="account-add-header">
     <button type="button" class="theme-back" id="themes-back" aria-label="返回我的"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
     <h1 id="themes-title" tabindex="-1">主题</h1>
    </header>
    <div class="theme-list" id="theme-list"></div>
    <template id="theme-card-template">
     <button class="theme-card" type="button">
      <span class="theme-card-row">
       <strong data-theme-title></strong>
       <span class="theme-current" data-theme-current hidden><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8l3 3 7-7"/></svg>使用中</span>
       <span class="theme-vip-tag" data-theme-vip hidden>VIP 专属</span>
       <span class="theme-available" data-theme-available hidden>可用</span>
       <svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg>
      </span>
      <span class="theme-card-art" aria-hidden="true">
       <span class="theme-card-cover"><img data-cover="home" alt=""/><span>首页</span></span>
       <span class="theme-card-cover"><img data-cover="ledger" alt=""/><span>账单</span></span>
      </span>
     </button>
    </template>
   </section>`,
  'theme-preview': assets => `
   <section class="screen app theme-page" id="theme-preview" aria-labelledby="theme-preview-title" inert>
    <header class="account-add-header">
     <button type="button" class="theme-back" id="theme-preview-back" aria-label="返回主题"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
     <h1 id="theme-preview-title" tabindex="-1"></h1>
    </header>
    <div class="theme-preview-content">
     <div class="theme-preview-controls">
      <div class="theme-scenes account-add-type" id="theme-scenes" role="group" aria-label="主题画面">
       <button type="button" data-scene="home" aria-pressed="true">首页</button>
       <button type="button" data-scene="ledger" aria-pressed="false">账单</button>
       <button type="button" data-scene="manual" aria-pressed="false">＋记账</button>
       <button type="button" data-scene="plans" aria-pressed="false">计划</button>
       <button type="button" data-scene="settings" aria-pressed="false">我的</button>
      </div>
      <div class="theme-ledger-views account-add-type" id="theme-ledger-views" role="group" aria-label="账单画面" hidden>
       <button type="button" data-scene="ledger" aria-pressed="true">账单页</button>
       <button type="button" data-scene="picker" aria-pressed="false">月份选择</button>
      </div>
     </div>
     <div class="theme-preview-stage" id="theme-preview-stage">
      <img id="theme-preview-image" alt=""/>
      <div class="theme-image-error" id="theme-image-error" hidden>
       <p role="alert">图片加载失败</p>
       <button type="button" class="primary" id="theme-image-retry">重试</button>
      </div>
     </div>
     <footer class="theme-preview-footer">
      <span class="theme-current" id="theme-preview-current" hidden><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8l3 3 7-7"/></svg>使用中</span>
      <p id="theme-apply-error" role="alert" hidden></p>
      <button type="button" class="primary" id="apply-theme" hidden>应用主题</button>
     </footer>
    </div>
   </section>`
};
