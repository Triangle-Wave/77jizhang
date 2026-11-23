'use strict';

const ThemeTwoEditorForms = {
  "import": assets => `
   <section aria-label="截图智能导入" class="screen screen-import" id="import">
    <header class="page-title">
     <button aria-label="返回" class="back" onclick="cancelEditor()">
      <i class="fa-solid fa-arrow-left">
      </i>
     </button>
     <h1>
      截图智能导入
     </h1>
    </header>
    <p class="subtitle">
     主动选择支付截图，交给 AI 识别后本地记账
    </p>
    <section id="capture-gallery" class="capture-gallery" aria-label="原始截图" hidden=""></section>
    <div aria-label="选择支付截图" class="scanner" onclick="viewOrPickImage()" role="button" tabindex="0">
     <img alt="本笔账单的识别截图" hidden="" id="capture-preview"/>
     <span class="capture-attachment-copy"><b>原始截图</b><small>点击查看大图</small></span><i class="fa-solid fa-expand capture-expand" aria-hidden="true"></i>
     <span class="corner tl">
     </span>
     <span class="corner tr">
     </span>
     <span class="corner bl">
     </span>
     <span class="corner br">
     </span>
     <div class="scan-line">
     </div>
     <span class="scan-placeholder">
      <i aria-hidden="true" class="fa-regular fa-image">
      </i>
      <b>
       选择单笔账单截图
      </b>
      <small>
       AI 识别成功自动入账
      </small>
     </span>
    </div>
    <div class="scanning" role="status">
     点击上方选择支付截图，或手动填写
    </div>
    <div class="dots">
     <span>
     </span>
     <span>
     </span>
     <span>
     </span>
    </div>
    <form class="record-form" id="import-form" novalidate="">
     <div class="confirm-card">
      <div class="record-check-summary">
       <div class="record-check-info">
        <div class="card-heading">
         <span id="editor-title">待完成记账信息</span>
         <span class="pending">待确认</span>
        </div>
        <div class="record-identity">
         <div class="record-hero" hidden=""></div>
         <div class="form-row merchant-row">
          <i class="fa-solid fa-store" aria-hidden="true"></i>
          <label for="merchant" id="record-merchant-label" hidden="">商户</label>
          <input aria-label="商户" id="merchant" maxlength="120" placeholder="商户名称"/>
          <label class="record-check-pencil" for="merchant" aria-hidden="true"><i class="fa-solid fa-pen"></i></label>
         </div>
        </div>
        <input data-value="EXPENSE" id="direction" type="hidden"/>
        <span hidden="" id="source-label"></span>
        <div class="form-row edit amount-row">
         <label class="sr-only" for="amount" id="record-amount-label">金额</label>
         <div class="amount-field">
          <span id="amount-sign">¥ -</span>
          <input id="amount" min="0.01" placeholder="请输入金额" required="" step="0.01" type="number"/>
          <label class="record-check-pencil" for="amount" aria-hidden="true"><i class="fa-solid fa-pen"></i></label>
         </div>
        </div>
       </div>
      </div>
      <div class="record-chips">
       <button aria-label="修改分类与收支方向" data-field="分类" id="category" type="button"><span id="record-category-value">餐饮</span></button>
       <button aria-label="修改交易时间" data-field="交易时间" id="time-label" type="button"><span id="record-time-value"></span></button>
       <button aria-label="修改所属账本" data-field="所属账本" id="record-book" type="button"><span id="record-book-value">日常账本</span></button>
       <input aria-label="交易时间" id="occurred-at" type="hidden"/>
      </div>
      <div id="record-reimburse-box" class="record-reimburse-box" hidden="">
       <div class="record-reimburse-pills" role="group" aria-label="报销状态">
        <button type="button" data-reimburse-status="NONE" aria-pressed="true">无需报销</button>
        <button type="button" data-reimburse-status="PENDING" aria-pressed="false">待报销</button>
        <button type="button" data-reimburse-status="REIMBURSED" aria-pressed="false">已报销</button>
       </div>
       <label id="record-exclude-budget-row" class="record-exclude-budget-row" hidden="">
        <input id="record-exclude-budget" type="checkbox"/>
        <span>不计入本月预算</span>
       </label>
      </div>
      <label id="same-merchant-sync-row" class="same-merchant-sync-row" hidden="">
       <input id="same-merchant-sync-check" type="checkbox"/>
       <span id="same-merchant-sync-label"></span>
      </label>
      <p id="refund-summary" class="refund-summary" hidden=""></p>
      <div class="form-row edit note-row">
       <i class="fa-regular fa-address-book">
       </i>
       <label for="note">
        备注
       </label>
       <div class="note-field">
        <input id="note" maxlength="500" placeholder="添加备注（可选）"/>
        <label class="record-check-pencil" for="note" aria-hidden="true"><i class="fa-solid fa-pen"></i></label>
       </div>
      </div>
     </div>
     <p class="review-reason" hidden="" id="review-reason">
     </p>
     <button id="refund-match" class="refund-match" type="button" hidden="">选择原账单并更新退款</button>
     <section class="standard-original" hidden="" id="original-message">
      <b>
       识别原文
      </b>
      <p>
      </p>
     </section>
     <div class="editor-tools">
      <button hidden="" id="raw-text-button" type="button">
       识别原文
      </button>
     </div>
     <div class="actions">
      <button hidden="" id="delete-record" class="delete-action" type="button">删除账单</button>
      <button class="primary" type="submit">
       完成记账
      </button>
     </div>
    </form>
   </section>`,
  "manual": assets => `
   <section aria-label="手动记账" class="screen app screen-manual" id="manual" data-scene="expense">
    <form id="manual-form" autocomplete="off" novalidate>
     <div class="manual-stage">
      <div class="manual-scenery" aria-hidden="true">
       <div class="manual-object-window">
        <div class="manual-art-page" data-manual-view="expense"><div class="manual-art-content"><img class="manual-dining-picture" alt="" draggable="false"/><img class="manual-hero-object" alt="" hidden/></div></div>
        <div class="manual-art-page" data-manual-view="income"><div class="manual-art-content"><img class="manual-hero-object" alt=""/></div></div>
       </div>
      </div>
      <div class="manual-toolbar">
       <button type="button" class="manual-back" aria-label="返回"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 3-9 9 9 9"/></svg></button>
       ${LedgerThemes.picker("manual-flow")}
       <button type="button" id="manual-import" aria-label="导入支付截图"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="3.5" width="19" height="17" rx="2.5"/><circle cx="15.8" cy="8.5" r="1" fill="currentColor" stroke="none"/><path d="m3 16 5.5-5.5 5 5 2.5-2.5 5 5"/></svg>截图导入</button>
      </div>
      <label class="manual-figure"><span aria-hidden="true">¥</span><input type="text" aria-label="金额" id="manual-amount" inputmode="decimal" enterkeyhint="done" maxlength="14" placeholder="0.00" spellcheck="false"/></label>
     </div>
     <div class="manual-deck">
      <div class="manual-shelf" id="category-grid" role="group" aria-label="选择分类">
       <div class="manual-shelf-window">
        <div class="manual-shelf-page" data-manual-view="expense" aria-hidden="true"><div class="manual-shelf-strip"></div></div>
        <div class="manual-shelf-page" data-manual-view="income" aria-hidden="true"><div class="manual-shelf-strip"></div></div>
        <div class="manual-shelf-hits">
         <button type="button"></button><button type="button"></button><button type="button"></button><button type="button"></button>
        </div>
       </div>
       <button type="button" class="manual-option" id="manual-all" aria-label="全部分类" aria-haspopup="dialog"><span class="manual-object"><span class="manual-dots" aria-hidden="true"></span></span><span class="manual-caption">全部</span></button>
      </div>
      <div id="manual-bill-icons" class="manual-bill-icons" role="group" aria-label="本笔图标"></div>
      <div class="manual-actions">
       <label class="manual-memo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15.7 4.1 4.2 4.2M3 21l4.9-1 12.7-12.7a2.1 2.1 0 0 0 0-3l-.9-.9a2.1 2.1 0 0 0-3 0L4 16.1z"/></svg><input type="text" aria-label="备注（可选）" id="manual-note" maxlength="500" placeholder="备注" enterkeyhint="done"/></label>
       <button type="button" id="manual-reimburse-toggle" class="manual-reimburse-toggle" aria-pressed="false">待报销</button>
       <button type="submit" class="manual-save" aria-label="保存">保存<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h17m-7.5-7.5L20 12l-7.5 7.5"/></svg></button>
      </div>
     </div>
    </form>
   </section>`
};
