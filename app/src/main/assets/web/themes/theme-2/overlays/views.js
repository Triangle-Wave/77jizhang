'use strict';

function themeTwoActionConfirm(illustration, copy, actions) {
  return `<svg class="action-confirm-art" viewBox="0 0 112 112" aria-hidden="true"><use href="${LedgerThemes.asset('action-confirm.svg')}#${illustration}"/></svg>
    <div class="action-confirm-copy">${copy}</div>
    <div class="sheet-actions action-confirm-actions">${actions}</div>`;
}

const ThemeTwoThemeOverlays = {
  "help": () => (`<div class="settings-help"><h3>支付成功，自动记支出</h3><p>开启微信或支付宝开关，按步骤开启页面识别权限。看到支付成功页面时会自动截图，识别成功后直接入账。</p><h3>没抓到，摇一摇补录</h3><p>打开单笔支付结果或账单详情，摇动手机补录。红包、快速返回等没有停留在成功页的交易，也可以用这个方式记录。</p><h3>收入由你主动记录</h3><p>自动识别只记录支出；收入可手动记账、导入截图或摇一摇记录。</p><h3>记录保存在本机</h3><p>识别始终在本机完成。未连接账号时，账单和截图只保存在本机；主动连接账号后，账单、退款记录、账户、分类和图片会同步到该账号。截图由应用自动压缩和定期清理，清理截图不会删除账单。</p></div>`
  ),
  "capture-history": ({history, escapeText, historyKind}) => (`<div id="capture-pages" class="capture-pages" tabindex="0" aria-label="左右滑动切换截图">${history.map(item=>`<figure class="capture-page">${item.hasScreenshot?`<img class="capture-full" loading="lazy" src="https://appassets.androidplatform.net${escapeText(item.screenshotUrl)}" alt="${historyKind(item)}，第 ${item.sequence} 张"/>`:'<p class="sheet-copy">本次截图未保存或已清理。</p>'}</figure>`).join('')}</div><div class="capture-navigation"><button type="button" id="capture-previous" aria-label="上一张截图">‹</button><span id="capture-position" role="status" aria-live="polite"></span><button type="button" id="capture-next" aria-label="下一张截图">›</button></div><div id="capture-description"></div>`
  ),
  "refund-confirm": ({escapeText, target, localTime, money, draft}) => themeTwoActionConfirm('refund',
    `<p class="sheet-copy">${escapeText(target.merchant)} · ${localTime(target.occurredAt).replace('T',' ')}<br>原付 <span class="action-confirm-amount">¥${money(draft.refund.originalAmountCents)}</span>，${draft.refund.mode==='single'?'本次':'累计'}退款 <span class="action-confirm-amount">¥${money(draft.refund.refundedCents)}</span>。<br>按原账单已记录的退款核算实付金额，重复退款不再扣减，保留原分类和备注。</p>`,
    '<button type="button" id="refund-back" autofocus>返回选择</button><button type="button" id="confirm-refund" class="primary">确认更新</button>'
  ),
  "screenshot-refund-confirm": ({escapeText, target, money, refund}) => themeTwoActionConfirm('refund',
    `<p class="sheet-copy">${escapeText(target.merchant)} · ${refund.mode==='single'?'本次':'累计'}退款 <span class="action-confirm-amount">¥${money(refund.refunded)}</span></p>`,
    '<button type="button" id="shot-refund-back" autofocus>返回选择</button><button type="button" id="shot-refund-confirm" class="primary">确认更新</button>'
  ),
  "capture-image": ({escapeText, previewUrl}) => (`<img class="capture-full" src="${escapeText(previewUrl)}" alt="本笔账单的原始截图"/><p class="sheet-copy">仅供查看，原始截图不可替换。</p>`
  ),
  "discard-record": () => ('<p class="sheet-copy">账单内容已修改，还没有保存。</p><div class="sheet-actions"><button type="button" id="keep-editing">继续编辑</button><button type="button" id="discard-edits">放弃修改</button></div>'
  ),
  "privacy-web": () => ('<p class="sheet-copy">账单、账户、分类和备注，以及新增、修改、删除操作，均在本机完成和保存。</p><p class="sheet-copy">开启自动识别后，仅在所选应用能明确读取付款成功状态和金额、通过隐私检查后截图记录支出；密码、验证和无法确认的页面跳过。摇一摇也须通过隐私检查。识别在本机完成，截图和账本不上传。</p><p class="sheet-copy">你可随时移除允许识别的应用、暂停识别，或撤销系统授权。</p>'
  ),
  "about-web": () => ('<p class="sheet-copy">77记账 · 把日子记在一起</p>'
  ),
  "duplicate-record": () => themeTwoActionConfirm('duplicate',
    '<p class="sheet-copy">这笔账单可能已从其他渠道记录，请核对后再确认。</p>',
    '<button type="button" autofocus onclick="closeSheet()">返回核对</button><button type="button" class="primary" id="confirm-duplicate">仍然保存</button>'
  ),
  "file-progress": ({escapeText, data}) => (`<div class="export-progress" role="status"><span class="recognition-spinner" aria-hidden="true"></span><p>${escapeText(data)}…</p></div>`
  ),
  "raw-text": ({status, escapeText, draft}) => (`${status?`<p class="sheet-copy">商家图标：${escapeText(status)}</p>`:''}<div class="raw-text">${escapeText(draft?.rawText||'')}</div>`
  ),
  "delete-record": ({task, escapeText, record, money}) => themeTwoActionConfirm('delete',
    `<p class="sheet-copy">${task?'删除这次未入账的识别记录及本机截图，不影响其他账单。':`${escapeText(record?.merchant||'这笔账单')}${record?` <span class="action-confirm-amount">· ¥ ${money(record.amountCents)}</span>`:''}<br>删除后将重新计算收支汇总。`}</p>`,
    '<button type="button" autofocus onclick="closeSheet()">取消</button><button type="button" class="danger" id="confirm-delete">确认删除</button>'
  ),
  "backup-tools": () => (`<button class="sheet-row" id="open-merchant-rules"><span><b>智能自动记账规则</b><small>关键词/金额/时段匹配 · 自动归类、打标与待报销</small></span><span aria-hidden="true">›</span></button><button class="sheet-row" id="open-auto-backup"><span><b>本地自动备份守护</b><small id="auto-backup-row-sub">定时导出完整 ZIP · 滚动保留最近 5 份</small></span><span class="backup-status-pill" id="auto-backup-row-pill" hidden></span><span aria-hidden="true">›</span></button><button class="sheet-row" id="import-bills"><span><b>导入账单</b><small>微信 / 支付宝账单 · 通用 CSV / 钱迹模板</small></span><span aria-hidden="true">›</span></button><button class="sheet-row" id="export-bills"><span><b>导出全部账单</b><small>CSV 表格 · 含待报销财务清单及归档列</small></span><span aria-hidden="true">›</span></button><button class="sheet-row" id="export-backup"><span><b>账本备份</b><small>账单、截图、账户、心愿和缴费计划</small></span><span aria-hidden="true">›</span></button><button class="sheet-row" id="restore-backup"><span><b>恢复备份</b><small>支持 ZIP 与旧版 JSON，保留已有编辑</small></span><span aria-hidden="true">›</span></button>`
  ),
  "category-manager": ({names, custom, draft, type, icon, draftPicture, escapeText}) => (
    `<div class="manual-sheet">
     <div class="manual-sheet-tools"><button type="button" id="open-merchant-rules-shortcut">商户规则</button><button type="button" id="manual-catalog-back">返回全部分类</button></div>
     <form class="manual-category-edit" id="manual-category-form">
      <button type="button" id="new-category-icon" aria-label="为新分类选择图标">${draftPicture}</button>
      <label class="sr-only" for="new-category-name">分类名称</label>
      <input id="new-category-name" placeholder="分类名称" value="${escapeText(draft.name)}" maxlength="20" autocomplete="off"/>
      <button type="submit" id="save-category">添加</button>
     </form>
     <div class="manual-custom-list" id="category-manager-list">${names.map(name=>`<div>
      <button type="button" class="category-manager-row" data-icon-category="${escapeText(name)}" aria-label="${escapeText(name)}：换图标">
       <span class="category-manager-thumb">${icon(name,type)}</span><span>${escapeText(name)}</span><span class="category-manager-change" aria-hidden="true">换图标</span>
      </button>${custom.has(name)?`<button type="button" data-remove-category="${escapeText(name)}" aria-label="删除${escapeText(name)}">删除</button>`:''}
     </div>`).join('')}</div>
    </div>`
  ),
  "stats-category": ({period, month, summary, list, money, ledgerIcon, escapeText, localTime, signedMoney, type, more}) => {
    const scopeLabel = period || (month ? `${month.slice(0, 4)}年${Number(month.slice(5))}月` : '');
    const count = summary?.count ?? list.length;
    const totalCents = summary?.amount ?? list.reduce((sum, r) => sum + r.amountCents, 0);
    const chevron = `${LedgerThemes.asset('budget-icons.svg')}#chevron-right`;
    const legacyCall = !period && Boolean(month);
    const rows = list.map(r => {
      const amount = legacyCall
        ? signedMoney(r.amountCents, type === 'income')
        : `${type === 'income' ? '+' : '−'}¥${money(r.amountCents)}`;
      const iconHtml = !legacyCall && typeof ThemeTwoCategoryIcons !== 'undefined'
        ? `<span class="category-icon category-art" aria-hidden="true">${ThemeTwoCategoryIcons.billArt(r)}</span>`
        : ledgerIcon(r);
      return `<button type="button" class="category-detail-row stats-detail-row" data-category-record="${r.id}">
        ${iconHtml}
        <span class="stats-detail-copy"><b>${escapeText(r.merchant || '待补全商户')}</b><small>${escapeText(localTime(r.occurredAt).replace('T', ' '))}</small></span>
        <strong class="stats-detail-amount">${amount}</strong>
        <svg class="budget-icon stats-detail-arrow" aria-hidden="true"><use href="${chevron}"/></svg>
      </button>`;
    }).join('');
    return `<div class="stats-detail-panel" data-type="${type}">
      <div class="stats-detail-summary">
        <span class="stats-detail-period">${escapeText(scopeLabel)} · 共 ${count} 笔</span>
        <span class="stats-detail-total">合计 <b>¥${money(totalCents)}</b></span>
      </div>
      <div class="stats-detail-scroll">
        ${rows ? `<div class="category-detail-list stats-detail-list">${rows}</div>` : '<div class="stats-detail-empty" role="status"><p class="sheet-copy">暂无记录</p></div>'}
        ${more ? '<button type="button" id="category-more" class="stats-detail-more">加载更多</button>' : ''}
      </div>
    </div>`;
  },
  "delete-account": () => themeTwoActionConfirm('delete',
    '<p class="sheet-copy">删除账户后，已有账单会保留。</p>',
    '<button type="button" id="cancel-account-delete" autofocus>取消</button><button type="button" class="danger" id="confirm-delete-account">删除账户</button>'
  ),
  "account-balance": ({debt, money, previous}) => (`<form id="account-balance-form" novalidate>
  <div class="account-balance-top"><label class="account-balance-label" for="account-balance-amount">输入当前实际${debt?'欠款':'余额'}</label><button type="button" id="balance-fx-toggle" class="account-fx-toggle" aria-pressed="false">外币/USDT折算</button></div>
  <div id="balance-fx-panel" class="account-fx-panel" hidden>
   <div class="account-fx-row">
    <span class="account-fx-currency-wrap"><select id="balance-fx-currency" aria-label="计价币种"></select></span>
    <input type="text" id="balance-fx-qty" inputmode="decimal" maxlength="20" placeholder="原币数量" autocomplete="off" aria-label="原币数量"/>
    <span class="account-fx-mul" aria-hidden="true">×</span>
    <input type="text" id="balance-fx-rate" inputmode="decimal" maxlength="12" placeholder="汇率" autocomplete="off" aria-label="折算汇率"/>
   </div>
  </div>
  <div class="account-money-field"><span aria-hidden="true">¥</span><input id="account-balance-amount" type="text" inputmode="decimal" maxlength="32" required placeholder="0.00" autocomplete="off" value="${money(previous)}"/></div>
  <p id="account-balance-amount-error" class="account-edit-error" role="alert" hidden></p>
  <div class="account-balance-compare">
   <span>${debt?'原欠款':'原余额'} <strong id="account-balance-original"></strong></span>
   <span>${debt?'欠款变化':'差额'} <strong id="account-balance-difference"></strong><small>（不计收支）</small></span>
  </div>
  <p id="account-balance-error" class="account-edit-error" role="alert" hidden></p>
  <button type="submit" class="account-edit-submit">确认更新余额</button>
 </form>
 <section class="account-history-section" id="account-history-section" aria-label="近期变动记录" hidden></section>`
  ),
  "login-register": ({register}) => (`<form id="account-form" aria-labelledby="sheet-title" method="post"><label for="cloud-username">用户名</label><input class="month-input" id="cloud-username" name="username" type="text" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="next" minlength="3" maxlength="32" pattern="[A-Za-z0-9_]{3,32}" placeholder="字母、数字或下划线" required/><label for="cloud-password">密码${register?'（至少 7 位）':''}</label><input class="month-input" id="cloud-password" name="password" type="password" autocomplete="${register?'new-password':'current-password'}" minlength="7" maxlength="128" enterkeyhint="done" required/><p class="account-field-error" id="cloud-error" role="alert"></p><div class="sheet-actions"><button type="button" id="cloud-show-password" aria-pressed="false">显示密码</button><button type="submit" class="primary" id="cloud-submit">${register?'注册':'登录'}</button></div><button class="sheet-row" type="button" id="cloud-auth-switch"><span>${register?'已有账号，去登录':'没有账号，去注册'}</span><span aria-hidden="true">›</span></button>${register?'':'<button class="sheet-row" type="button" id="cloud-forgot-password"><span>忘记密码？用恢复码重设</span><span aria-hidden="true">›</span></button>'}</form>`
  ),
  "attach-book": ({escapeText, state}) => (`<p class="sheet-copy">${escapeText(state.username)}</p><p class="sheet-copy">同步账单、资产、分类、心愿和缴费计划。月预算只保留在原账本。</p><p class="account-field-error" id="cloud-error" role="alert"></p><div class="sheet-actions"><button type="button" id="cloud-download">使用云端账本</button><button type="button" class="primary" id="cloud-connect">同步当前账本</button></div>`
  ),
  "conflict-list": ({conflicts}) => (`<p class="account-field-error" id="cloud-error" role="alert"></p>${conflicts}`
  ),
  "logout": () => themeTwoActionConfirm('logout',
    '<p class="sheet-copy">未同步的数据会保留在此设备。连接过账号的账本需登录才能存取或确认缴费。</p><p class="account-field-error" id="cloud-error" role="alert"></p>',
    '<button type="button" id="cloud-cancel" autofocus>取消</button><button type="button" class="danger" id="cloud-logout">退出登录</button>'
  ),
  "conflict-resolution": ({details, item}) => (`<p class="sheet-copy"><b>本机</b><br/>${details(item.localData)}</p><p class="sheet-copy"><b>云端</b><br/>${details(item.remoteData)}</p><p class="account-field-error" id="cloud-error" role="alert"></p><div class="sheet-actions"><button type="button" id="cloud-remote">使用云端</button><button type="button" class="primary" id="cloud-local">保留本机</button></div><button type="button" class="sheet-row" id="cloud-back"><span>返回</span><span aria-hidden="true">›</span></button>`
  ),
  "monthly-budget": ({fields, label}) => (`<form class="plan-form">${fields}<p class="account-field-error" role="alert" hidden></p><div class="sheet-actions"><button type="button" onclick="closeSheet()">取消</button><button type="submit" class="primary">${label}</button></div></form>`
  ),
  "plan-read-error": ({escapeText, message}) => (`<p class="sheet-copy" role="alert">${escapeText(message)}</p><div class="sheet-actions"><button type="button" id="plan-read-retry">重试</button></div>`
  ),
  "pending-bills": ({list}) => (list||'<p class="sheet-copy">暂无记录</p>'
  ),
  "payment-paid": ({shortPlanDate, localTime, p, fullPlanMoney, escapeText}) => (`<p class="sheet-copy">${shortPlanDate(localTime(p.paidAt))}${p.recorded?'已入账':(p.planDirection==='INCOME'?'已收':'已缴')} · ${fullPlanMoney(p.paidAmount)}
   ${p.accountName?' · '+escapeText(p.accountName):''}</p>`
  ),
  "payment-confirm": ({shortPlanDate, p, fullPlanMoney, planField, planInputMoney, planChevron}) => {
   const isIncome = p.planDirection === 'INCOME';
   return `<form id="payment-confirm-form" class="plan-form" novalidate>
  <p class="sheet-copy">${shortPlanDate(p.due)}${isIncome?'应收':'应缴'} · ${fullPlanMoney(p.amount)}</p>
  ${planField('amount',isIncome?'实收金额（元）':'实缴金额（元）',planInputMoney(p.amount))}
  <label class="payment-record-choice"><input type="checkbox" id="payment-confirm-record" name="record"${p.autoRecord?' checked':''}/>本期记入账单</label>
  ${LedgerThemes.picker("payment-confirm-account")}
  <p class="account-field-error" role="alert" hidden></p>
  <button type="button" class="sheet-row" id="payment-edit"><span>编辑固定计划</span>${planChevron}</button>
  <div class="sheet-actions"><button type="button" id="payment-confirm-cancel">取消</button><button type="submit" class="primary">${isIncome?'确认已收':'确认已缴'}</button></div>
 </form>`;
  },
  "wish-actions": ({menu, planChevron}) => (menu.map(([key,label])=>'<button type="button" id="goal-'+key+'" class="sheet-row"><span>'+label+'</span>'+planChevron+'</button>').join('')
  ),
  "delete-wish": () => ('<form class="wish-flow-form" id="wish-flow-form"><p class="wish-error" role="alert" hidden></p></form>'
  ),
  "wish-movement": ({withdrawal, unlinked, canUnlink, eligible, escapeText, planCurrency, balanceFor, keys}) => (`<form class="wish-deposit-form${withdrawal?' wish-withdrawal':''}" id="wish-deposit-form" novalidate>
  <label class="wish-deposit-figure"><span aria-hidden="true">¥</span>
   <span class="wish-figure-value"><span id="wish-deposit-mirror" aria-hidden="true">0.00</span>
    <input type="text" name="amount" id="wish-deposit-amount" inputmode="none" aria-label="${withdrawal?'转出金额':'存入金额'}" placeholder="0.00" maxlength="12" autocomplete="off" autofocus/>
   </span>
  </label>
  <div class="wish-presets" aria-label="快捷金额">
   <button type="button" data-wish-preset="5000" aria-pressed="false">¥50</button>
   <button type="button" data-wish-preset="10000" aria-pressed="false">¥100</button>
   <button type="button" data-wish-preset="20000" aria-pressed="false">¥200</button>
   <button type="button" data-wish-preset="fill" aria-pressed="false">补齐</button>
  </div>
  ${LedgerThemes.picker("wish-movement-asset", {withdrawal, unlinked, canUnlink, eligible, escapeText, planCurrency, balanceFor})}  <label class="wish-field"><span>备注</span><input name="note" id="wish-deposit-note" type="text" placeholder="${withdrawal?'填写备注':'攒钱打卡'}" maxlength="120" enterkeyhint="done" autocomplete="off"/></label>
  <p class="wish-error" id="wish-deposit-error" role="alert" hidden></p>
  <div class="wish-deposit-action"><button type="submit" class="wish-primary">${withdrawal?'确认转出':'确认存入'}</button></div>
  <div class="wish-keypad" aria-label="数字键盘">${keys.map(key=>key==='delete'
   ?'<button type="button" data-wish-key="delete" aria-label="删除"><svg viewBox="0 0 26 20" aria-hidden="true"><path d="M9 2h15v16H9L2 10zM12 7l6 6m0-6-6 6"/></svg></button>'
   :`<button type="button" data-wish-key="${key}"${key==='.'?' aria-label="小数点"':''}>${key}</button>`).join('')}</div>
 </form>`
  ),
  "wish-fulfill": ({options, escapeText, today}) => (`<form id="wish-flow-form" class="wish-flow-form">
  <div class="wish-flow-photo"><span><b>拔草留念照（选填）</b><small>上传照片，留住圆梦这一刻</small></span><button type="button" id="wish-photo-pick">＋ 照片</button></div>
  <div class="wish-flow-card">
   <label class="wish-flow-field wish-sync-row"><b>同步记一笔支出账单</b><input type="checkbox" name="sync" role="switch" checked /></label>
   <label class="wish-flow-field wish-actual"><b>实际消费金额</b><span>¥ <input aria-label="实际消费金额" type="text" name="amount" inputmode="decimal" maxlength="12" placeholder="0.00" required autocomplete="off"/></span></label>
   <p class="wish-flow-hint">支持折后实付入账，差额自动释放</p>
  </div>
  <div class="wish-flow-card wish-ledger-fields">
   ${LedgerThemes.picker("wish-fulfill-category", {options, escapeText})}
   ${LedgerThemes.picker("wish-fulfill-date", {today})}
   <label class="wish-flow-field"><span>备注</span><input type="text" name="remark" maxlength="500" placeholder="选填" autocomplete="off" /></label>
  </div>
  <p class="wish-flow-release">确认后移入「历史心愿」，解除专款标记</p>
  <p class="wish-error" role="alert" hidden></p>
 </form>`
  ),
  "wish-terminate": ({fullPlanMoney, goal, targets, escapeText}) => (`<form id="wish-flow-form" class="wish-flow-form">
  <p class="wish-terminate-saved">当前已存 ${fullPlanMoney(goal.saved)}，请选择专款去向：</p>
  ${LedgerThemes.picker("wish-end-target", {targets, fullPlanMoney, goal, escapeText})}<p class="wish-error" role="alert" hidden></p>
 </form>`
  ),
  "wish-movement-edit-delete": ({remove, planInputMoney, row}) => (`<form id="wish-flow-form" class="wish-flow-form">
  ${remove?`<p>删除后将重新计算已存金额和账户专款。</p>`:`<div class="wish-flow-card">
   <label class="wish-flow-field"><span>金额</span><input name="amount" inputmode="decimal" maxlength="12" required value="${planInputMoney(row.amount)}" /></label>
   ${LedgerThemes.picker("wish-movement-account")}
  </div>`}
  <p class="wish-error" role="alert" hidden></p>
 </form>`
  )
};
