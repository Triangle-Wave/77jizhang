'use strict';

const ThemeTwoThemeOverlayFrames = {
  "record-frame": () => `  <div hidden="" id="record-shade">
  </div>
  <section aria-label="识别记录" role="dialog" aria-modal="true" tabindex="-1" hidden="" id="record-panel">
   <div aria-hidden="true" class="page-grip">
   </div>
   <div class="record-panel-content">
    <header class="record-page-header" hidden="">
     <div class="record-page-toolbar">
      <button id="record-page-back" type="button" aria-label="返回"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg></button>
      <h1 id="record-page-title">账单详情</h1>
      <div class="record-page-actions">
       <button id="record-page-keepsake" class="record-topbar-circle" type="button" aria-label="生成生活小票纪念卡" hidden=""><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z"/><path d="M9 8h6M9 12h4"/></svg></button>
       <button id="record-page-edit" class="record-topbar-pill" type="button" hidden=""><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg><span>编辑</span></button>
       <button id="record-page-save" class="record-topbar-save" type="submit" form="import-form" hidden="">保存</button>
      </div>
     </div>
    </header>
    <article id="record-page-summary" class="record-paper voucher-card" hidden=""></article>
    <section id="record-extensions-hub" class="record-extensions-hub" aria-label="延伸财务动作" hidden=""></section>
    <footer id="record-quiet-footer" class="record-quiet-footer" aria-label="更多账单操作" hidden=""></footer>
   </div>
  </section>
`,
  "sheet-frame": ({assets}) => `   <dialog id="sheet" aria-labelledby="sheet-title">
   <div class="sheet-heading">
    <h2 id="sheet-title">
    </h2>
    <button type="button" id="balance-account-settings">账户设置<svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
    <button class="sheet-close" type="button" aria-label="关闭" onclick="closeSheet()">
     ×
    </button>
   </div>
   <div id="sheet-content">
   </div>
   <footer id="wish-sheet-footer" hidden></footer>
  </dialog>
`,
  "permissions-frame": () => `  <dialog id="detailDialog" aria-labelledby="setup-title"><div id="detailContent"></div></dialog>
`,
  "manual-frame": () => `  <div hidden id="manual-shade"></div>
  <section hidden id="manual-panel" role="dialog" aria-modal="true" aria-label="手动记账" tabindex="-1"><div class="manual-panel-content"></div></section>
`
};
