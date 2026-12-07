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
      <div id="record-sub-ribbon" class="manual-sub-ribbon record-inline-sub-ribbon" role="group" aria-label="二级分类" hidden=""></div>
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
   <section aria-label="手动记账" class="screen app screen-manual" id="manual" data-direction="expense">
    <div class="manual-toolbar">
     <div class="manual-topbar-left">
      <button type="button" class="manual-back" aria-label="返回"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg></button>
     </div>
     <div class="manual-topbar-pills">
      <button type="button" id="manual-book-chip" class="manual-ctx-pill" aria-label="切换账本" aria-haspopup="dialog">
       <span class="book-chip-icon manual-ctx-icon" aria-hidden="true"></span>
       <span id="manual-book-name">日常账本</span>
       <svg class="manual-ctx-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m3 5.8 5 4.8 5-4.8"/></svg>
      </button>
      <input type="hidden" id="manual-occurred-at" value=""/>
     </div>
    </div>
    <div class="manual-deck">
     <form id="manual-form" aria-label="手动记账" autocomplete="off" novalidate>
      <article class="manual-folder">
       <div class="manual-folder-edge">
        <div class="manual-folder-leaves" aria-hidden="true">
         <svg data-leaf="expense" class="manual-leaf" viewBox="0 0 360 53" preserveAspectRatio="none" focusable="false">
          <path d="M.5 75V18Q.5 1 18 1H66C84 1 80 37 99 37C162 37 274 37 343 37Q359.5 37 359.5 53V75"/>
         </svg>
         <svg data-leaf="income" class="manual-leaf" viewBox="0 0 360 53" preserveAspectRatio="none" focusable="false">
          <path d="M.5 75V52Q.5 37 17 37H67C85 37 83 1 102 1H142C160 1 155 37 173 37C230 37 290 37 343 37Q359.5 37 359.5 53V75"/>
         </svg>
        </div>
        <div class="manual-folder-tabs">
         ${LedgerThemes.picker("manual-flow")}
         <span class="manual-folder-pulse" id="manual-folder-pulse" hidden>
          <i class="manual-pulse-dot" id="manual-pulse-dot" aria-hidden="true"></i>
          <span id="manual-pulse-text"></span>
         </span>
        </div>
       </div>
       <div class="manual-card manual-folder-paper">
        <div class="manual-stage">
         <button type="button" id="manual-bill-picker" aria-haspopup="dialog" aria-controls="sheet">
          <span class="manual-hero-ring" aria-hidden="true">
           <span class="manual-object"></span>
           <span class="manual-hero-edit-badge"><svg viewBox="0 0 24 24"><path d="m16 4 4 4L7 21H3v-4z"/></svg></span>
          </span>
          <span class="manual-hero-meta">
           <span class="manual-hero-cat-line"><strong id="manual-hero-cat-name">餐饮</strong><span class="manual-hero-swap-chip">换贴纸 ›</span></span>
           <span class="manual-hero-sub">本笔贴纸：<span class="manual-bill-value">默认贴纸</span></span>
           <span id="manual-merchant-pill" class="manual-merchant-pill" role="button" tabindex="0" hidden aria-label="清除预填商户"><span id="manual-merchant-pill-text"></span><span aria-hidden="true">×</span></span>
          </span>
         </button>
         <label class="manual-figure" for="manual-amount">
          <span class="sr-only manual-field-label">金额</span>
          <span id="manual-expr-trail" class="manual-expr-trail" aria-live="polite" hidden></span>
          <span class="manual-amount-value">
           <span class="manual-yen" aria-hidden="true">¥</span>
           <span class="manual-amount-box">
            <span id="manual-amount-mirror" class="manual-amount-mirror" aria-hidden="true">0.00</span>
            <span id="manual-amount-pretty" class="manual-amount-pretty" aria-hidden="true"><span class="amt-int">0</span><span class="amt-dec">.00</span></span>
            <input type="text" name="amount" id="manual-amount" size="1" inputmode="none" enterkeyhint="done" maxlength="16" placeholder="0.00" autocapitalize="none" spellcheck="false"/>
           </span>
          </span>
         </label>
        </div>
        <div class="manual-receipt-tear" aria-hidden="true"><span class="manual-tear-line"></span></div>
        <div class="manual-shelf" id="category-grid" role="group" aria-label="选择分类">
         <div class="manual-heading">
          <span id="manual-shelf-title">选择分类</span>
          <button type="button" id="manual-manage-entry" aria-label="管理分类与商户规则" aria-haspopup="dialog">
           <span id="manual-manage-label">管理分类 · 规则</span>
           <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m5.5 3 5 5-5 5"/></svg>
          </button>
         </div>
         <div id="manual-choices">
          <button type="button" class="manual-option manual-all-option" id="manual-all" aria-label="全部分类" aria-haspopup="dialog">
           <span class="manual-object manual-all-orb" aria-hidden="true"><span class="manual-all-dots"><i></i><i></i><i></i><i></i></span></span>
           <span class="manual-caption">全部</span>
          </button>
         </div>
        </div>
        <div class="manual-memo-block">
         <label class="manual-memo" for="manual-note">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15.7 4.1 4.2 4.2M3 21l4.9-1 12.7-12.7a2.1 2.1 0 0 0 0-3l-.9-.9a2.1 2.1 0 0 0-3 0L4 16.1z"/></svg>
          <span class="sr-only manual-field-label">备注</span>
          <input type="text" name="note" id="manual-note" maxlength="500" placeholder="添加备注…" enterkeyhint="done"/>
          <span class="manual-memo-hint" aria-hidden="true">备注</span>
          <button type="button" id="manual-note-done" class="manual-note-done" hidden>完成</button>
         </label>
         <div class="manual-memo-divider" aria-hidden="true"></div>
         <div id="manual-tag-bar" class="quick-tag-bar manual-quick-tag-bar"></div>
        </div>
        <div id="manual-aa-bar" class="manual-aa-bar" hidden></div>
        <div class="manual-actions manual-meta-bar">
         <button type="button" id="manual-reimburse-toggle" class="manual-reimburse-toggle" aria-pressed="false">
          <span id="manual-reimburse-label">待报销</span>
          <span class="manual-switch" aria-hidden="true"></span>
         </button>
         <span id="manual-income-hint" class="manual-income-hint" hidden></span>
        </div>
       </div>
      </article>
     </form>
     <section class="manual-presets" aria-labelledby="manual-presets-title">
      <div class="manual-heading">
       <h2 id="manual-presets-title"><span class="manual-bolt" aria-hidden="true">⚡</span>一键秒入</h2>
       <button type="button" id="manual-quick-manage" aria-label="管理一键入账模板" aria-haspopup="dialog">管理模板 <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m5.5 3 5 5-5 5"/></svg></button>
      </div>
      <div id="manual-quick-capsules"></div>
     </section>
     <section class="manual-methods-wrap" aria-label="智能多模态速记">
      <div class="manual-ai-divider" aria-hidden="true"><span>智能多模态速记</span></div>
      <div class="manual-methods" role="group" aria-label="其他录入方式">
       <button type="button" id="manual-import" class="manual-ai-btn" aria-label="导入支付截图">
        <span class="manual-ai-orb is-sky" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="15.2" cy="9.2" r="1.2" fill="currentColor" stroke="none"/><path d="m4.5 16.5 4.8-4.8 3.8 3.8 2.4-2.4 4 3.9"/></svg></span>
        <span class="manual-ai-label">截图导入</span>
        <span class="manual-ai-sub" id="manual-import-sub">支付页自动识单</span>
       </button>
       <div id="manual-quick-bar">
        <button type="button" id="pf-manual-voice-btn" class="manual-ai-btn pf-voice-btn" aria-label="语音速记">
         <span class="manual-ai-orb is-peach" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="9" y="3.5" width="6" height="10.5" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3m-3 0h6"/></svg></span>
         <span class="manual-ai-label">语音速记</span>
         <span class="manual-ai-sub">离线按住说一笔</span>
        </button>
        <button type="button" id="manual-smart-trigger" class="manual-ai-btn" aria-label="一句话或外币速记">
         <span class="manual-ai-orb is-lavender" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M20 11.5a8 8 0 0 1-11.2 7.3L4 20.5l1.2-3.9A8 8 0 1 1 20 11.5Z"/><circle cx="9" cy="11.5" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="11.5" r="1" fill="currentColor" stroke="none"/><circle cx="15" cy="11.5" r="1" fill="currentColor" stroke="none"/></svg></span>
         <span class="manual-ai-label">一句话/外币</span>
         <span class="manual-ai-sub">语义·汇率自动算</span>
        </button>
       </div>
      </div>
     </section>
    </div>
    <div id="manual-keypad-dock" class="manual-keypad-dock" role="group" aria-label="记账算式键盘">
     <div class="manual-kp-ribbon">
      <div class="manual-kp-dates" role="group" aria-label="快捷日期">
       <button type="button" class="manual-kp-chip is-active" data-kp-date="today" aria-pressed="true">今天</button>
       <button type="button" class="manual-kp-chip" data-kp-date="yesterday" aria-pressed="false">昨天</button>
       <button type="button" class="manual-kp-chip" data-kp-date="pick" aria-pressed="false"><span id="manual-kp-pick-label">选日期</span></button>
      </div>
      <div class="manual-kp-actions">
       <button type="button" class="manual-kp-again" id="manual-save-again">再记一笔</button>
       <button type="button" class="manual-kp-collapse" id="manual-kp-collapse" aria-label="收起键盘"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 6 4.5 4.5L12.5 6"/></svg></button>
      </div>
     </div>
     <div class="manual-kp-grid">
      <button type="button" class="manual-kp-key" data-kp-digit="7">7</button>
      <button type="button" class="manual-kp-key" data-kp-digit="8">8</button>
      <button type="button" class="manual-kp-key" data-kp-digit="9">9</button>
      <button type="button" class="manual-kp-key is-op is-back" data-kp-action="backspace" aria-label="退格">⌫</button>
      <button type="button" class="manual-kp-key" data-kp-digit="4">4</button>
      <button type="button" class="manual-kp-key" data-kp-digit="5">5</button>
      <button type="button" class="manual-kp-key" data-kp-digit="6">6</button>
      <button type="button" class="manual-kp-key is-op" data-kp-op="+" aria-label="加">＋</button>
      <button type="button" class="manual-kp-key" data-kp-digit="1">1</button>
      <button type="button" class="manual-kp-key" data-kp-digit="2">2</button>
      <button type="button" class="manual-kp-key" data-kp-digit="3">3</button>
      <button type="button" class="manual-kp-key is-op" data-kp-op="-" aria-label="减">−</button>
      <button type="button" class="manual-kp-key is-dot" data-kp-digit="." aria-label="小数点">.</button>
      <button type="button" class="manual-kp-key" data-kp-digit="0">0</button>
      <button type="submit" form="manual-form" class="manual-save manual-kp-submit" id="manual-save-btn" data-kp-mode="save">
       <svg viewBox="0 0 24 24" aria-hidden="true" class="manual-save-check"><path d="m5 12.5 4.8 4.8L19 8"/></svg>
       <span id="manual-save-label">记一笔</span>
      </button>
     </div>
    </div>
   </section>`
};
