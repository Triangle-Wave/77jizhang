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
      <button id="record-page-back" type="button" aria-label="返回"><i class="fa-solid fa-arrow-left" aria-hidden="true"></i></button>
      <h1 id="record-page-title">账单详情</h1>
      <button id="record-page-edit" type="button" hidden="">编辑</button>
      <button id="record-page-save" type="submit" form="import-form" hidden="">保存</button>
     </div>
    </header>
    <article id="record-page-summary" class="record-paper" hidden=""></article>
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
