'use strict';

const ThemeTwoThemeComponents = {
  "app-show-undo": () => ('<span>已删除</span><button type="button">撤销</button>'
  ),
  "app-ledger-icon": ({icon, wechat, escapeText, r, categoryArt}) => (categoryArt || (icon?`<i class="${wechat?'fa-brands':'fa-solid'} fa-${icon}" aria-hidden="true"></i>`:`<span class="category-initial" aria-hidden="true">${escapeText(Array.from(r.category||'其他')[0])}</span>`)
  ),
  "app-ledger-icon-2": ({color, fallback, categoryArt}) => (`<span class="category-icon ${color}${categoryArt?' category-art':''}">${fallback}</span>`
  ),
  "app-ledger-icon-3": ({color, r, fallback, categoryArt}) => (`<span class="category-icon ${color} merchant-icon${categoryArt?' category-art':''}"><img src="https://appassets.androidplatform.net/merchant-icon/${r.merchantIconKey}.img?v=${r.merchantIconRevision||0}" alt="" decoding="async"/>${fallback}</span>`
  ),
  "app-ledger-record-row": ({expenseDetail, category, merchant, escapeText}) => (expenseDetail||category!==merchant?`<span class="record-category">${escapeText(category)}</span>`:''
  ),
  "app-ledger-record-row-2": ({pending, r, escapeText, merchant, income, money, category, source, ledgerIcon, localTime, categoryMeta, tone, amount}) => {
   const chevron = `${LedgerThemes.asset('')}budget-icons.svg#chevron-right`;
   const pendingStamp = `<span class="category-icon is-pending-stamp" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z"/><path d="M18.5 15.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9.9-2.1z"/></svg></span>`;
   const rowIcon = pending
    ? pendingStamp
    : (typeof ThemeTwoCategoryIcons !== 'undefined'
       ? `<span class="category-icon category-art${String(r.billIconId || '').startsWith('photo:') ? ' is-photo' : ''}" aria-hidden="true">${ThemeTwoCategoryIcons.billArt(r)}</span>`
       : ledgerIcon(r, false));
   const reimburseTag = r.reimburseStatus === 'PENDING' ? '<span class="tag reimburse-pending">待报销</span>' : r.reimburseStatus === 'REIMBURSED' ? '<span class="tag reimburse-done">已报销</span>' : '';
   const authorTag = r.authorName ? `<span class="tag member-tag">@${escapeText(r.authorName)}</span>` : '';
   return `<button type="button" class="transaction entry ${pending?'ai-pending-entry':''}" ${pending?'data-pending':'data-record'}="${r.id}" aria-label="${pending?'':'查看'}${escapeText(merchant)}，${pending?'待确认记账':(income?'收入':'支出')+money(r.amountCents)+'元'}，${escapeText(category)}，${escapeText(source)}">
  ${rowIcon}<span class="record-main entry-text"><span class="record-name entry-title">${escapeText(merchant)}</span><span class="record-meta entry-subtitle"><span class="record-time">${localTime(r.occurredAt).slice(11)}</span>${categoryMeta}<span class="tag ${tone}">${escapeText(source)}</span>${reimburseTag}${authorTag}</span></span>
  ${pending?`<span class="pending tag"><span>待确认</span><svg class="budget-icon pending-arrow" aria-hidden="true"><use href="${chevron}"/></svg></span>`:`<span class="amount entry-amount ${income?'positive':''}">${amount}</span>`}<span class="chevron" aria-hidden="true">›</span></button>`;
  },
  "app-render": ({money, entryTotal}) => {
   const formatted = money(entryTotal), dot = formatted.indexOf('.');
   return dot < 0
    ? `<small class="balance-yen">¥</small><span class="balance-whole">${formatted}</span>`
    : `<small class="balance-yen">¥</small><span class="balance-whole">${formatted.slice(0, dot)}</span><span class="balance-decimal">${formatted.slice(dot)}</span>`;
  },
  "app-render-2": ({money, total}) => (`<div>收入 ¥ ${money(total.income)}</div><div>支出 ¥ ${money(total.expense)}</div>`
  ),
  "app-timeline-markup": ({d, label, caption, entries}) => (`<div class="date-line day-header"><span>${d.getMonth()+1}月${d.getDate()}日　${label}</span><span>${caption}</span></div><section class="card transactions">${entries}</section>`
  ),
  "app-timeline-markup-2": ({key, d, query, label, pending, hasPosted, caption, entries}) => (`<section class="ledger-day" aria-labelledby="day-${key}"><div class="ledger-date">
   <h2 id="day-${key}"><time datetime="${key}" aria-label="${d.getFullYear()}年${d.getMonth()+1}月${d.getDate()}日">${query?`<span class="ledger-date-month">${d.getFullYear()}年${d.getMonth()+1}月</span>`:''}<span class="ledger-date-number">${d.getDate()}</span></time></h2>
   <span class="ledger-date-label${label==='今天'?' is-today':''}">${label}</span><span class="ledger-date-sum${pending?' is-pending-state is-state':!hasPosted?' is-state':''}">${pending?caption.replace(/\s+/g,''):caption}</span>
   </div><div class="transactions">${entries}</div></section>`
  ),
  "app-recognition-row": ({running, t, escapeText, captureName, label, localTime}) => (`<button class="entry recognition-entry ${running?'is-recognizing':'is-failed'}" data-task="${t.id}" aria-label="${escapeText(captureName(t)||'图片识别')}，${label}"><span class="category-icon">${running?'<span class="recognition-spinner" aria-hidden="true"></span>':'<i class="fa-regular fa-image" aria-hidden="true"></i>'}</span><span class="entry-text"><span class="entry-title">${label}</span><span class="entry-subtitle">${localTime(t.createdAt).slice(11)} · ${escapeText(captureName(t)||'图片识别')}</span></span><span class="recognition-state">${running?'处理中':'未入账'}</span><span class="chevron" aria-hidden="true">›</span></button>`
  ),
  "app-swipe-row": ({task, id, escapeText, label, busy, content}) => (`<div class="swipe-row" data-swipe-key="${task?'task':'record'}:${id}"><button class="swipe-delete" type="button" tabindex="-1" aria-hidden="true" aria-label="删除${escapeText(label)}" data-delete-id="${id}" data-delete-task="${task}" ${busy?'disabled':''}><i class="fa-regular fa-trash-can" aria-hidden="true"></i><span>${busy?'识别中':'删除'}</span></button>${content}</div>`
  ),
  "app-row": ({label, escapeText, value}) => (`<div><dt>${label}</dt><dd>${escapeText(value)}</dd></div>`
  ),
  "app-render-record-page": ({ledgerIcon, draft, escapeText, name, income, money, row, localTime, captureName, $}) => {
   const reimburseLabel = draft.reimburseStatus === 'PENDING' ? `待报销${draft.excludeFromBudget ? '（不计入月预算）' : ''}` : draft.reimburseStatus === 'REIMBURSED' ? `已报销${draft.reimbursedNote ? ' · ' + draft.reimbursedNote : ''}` : '';
   return `<div class="record-page-identity">${ledgerIcon(draft)}<h2>${escapeText(name)}</h2><span class="record-page-status">已入账</span></div>
  <p class="record-page-total"><span class="record-page-sign">${income?'+':'−'}</span>¥${money(draft.amountCents)}</p>
  <p class="record-page-kind">${income?'收入':'支出'}</p>
  <dl class="record-page-facts">
   ${row('所属账本',draft.bookName||'日常账本')}
   ${draft.authorName?row('记录成员',draft.authorName):''}
   ${draft.category!==name?row('分类',draft.category):''}
   ${row('交易时间',localTime(draft.occurredAt).replace('T',' ').replace(/-/g,'/'))}
   ${row('记账来源',captureName(draft)||'手动记账')}
   ${reimburseLabel?row('报销状态',reimburseLabel):''}
   ${draft.note?row('备注',draft.note):''}
  </dl>${draft.refund?`<p class="record-page-refund">${escapeText($('refund-summary').textContent)}</p>`:''}`;
  },
  "app-render-capture-gallery": ({available, history, historyKind, escapeText}) => (`<div class="capture-gallery-heading"><b>原始截图 <span>${available} 张</span></b><small>${history.length>2?'左右滑动 · 点击放大':'点击放大'}</small></div><div class="capture-thumbnails" tabindex="0" aria-label="账单截图，可左右滑动">${history.map(item=>`<button type="button" class="history-image${item.hasScreenshot?'':' missing-image'}" data-history-sequence="${item.sequence}" aria-label="查看${historyKind(item)}，第 ${item.sequence} 张">${item.hasScreenshot?`<img loading="lazy" src="https://appassets.androidplatform.net${escapeText(item.screenshotUrl)}" alt="${historyKind(item)}"/>`:'<i class="fa-regular fa-image" aria-hidden="true"></i>'}<span><b>${historyKind(item)}</b><small>${item.hasScreenshot?'点击查看':'未保存或已清理'}</small></span></button>`).join('')}</div>`
  ),
  "app-record-check-empty-capture": ({additionalText}) =>
    `<div class="record-check-evidence"><span>原始截图</span><small>暂无截图</small></div>${additionalText?`<button class="record-check-evidence" type="button" data-history-sequence="${additionalText.sequence}">补充识别原文<i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button>`:''}`,
  "app-capture-description": ({localTime, item, money, escapeText}) => (`<p class="capture-caption">${localTime(item.at).replace('T',' ')}${item.refundedCents?` · 已退 ¥${money(item.refundedCents)} · 实付 ¥${money(item.amountCents)}`:''}</p>${item.rawText?`<details class="capture-original"><summary>查看识别原文</summary><div class="raw-text">${escapeText(item.rawText)}</div></details>`:''}`
  ),
  "app-manual-option": ({tag, action, selected, categoryArt, escapeText, name}) => (`<${tag}${action} class="manual-option${selected?' active':''}"><span class="manual-object">${categoryArt}${selected||tag==='span'?'<i class="manual-check fa-solid fa-check" aria-hidden="true"></i>':''}</span><span class="manual-caption">${escapeText(name)}</span></${tag}>`
  ),
  "app-category-badge": ({categoryArt}) => (`<span class="circle category-icon category-art">${categoryArt}</span>`
  ),
  "app-stats-read-failure": ({escapeText, error}) => ('<span role="alert">'+escapeText(error)+'</span><button type="button" class="load-more-records" data-retry-stats>重试</button>'
  ),
  "app-entries": ({r, merchant, dir, money, group, width}) => ('<li class="stats-entry"><button type="button" data-stats-record="'+r.id+'" aria-label="查看'+merchant+'，'+dir+' '+money(r.amountCents)+' 元的账单"><span class="stats-entry-line">'+(group.count>1?'<span class="stats-entry-name">'+merchant+'</span>':'')+'<span class="stats-entry-amount">¥'+money(r.amountCents)+'</span></span><span aria-hidden="true" class="stats-bar'+(width?'':' is-zero')+'" style="--share:'+width.toFixed(3)+'%"></span></button></li>'
  ),
  "app-stats-group": ({category, label, icon, share, group, needsSubtotal, money, entries, rows}) => ('<tr class="stats-group"><th scope="row"><button type="button" class="stats-category" data-ranking-category="'+category+'" aria-label="'+label+'"><span class="stats-category-name">'+(icon?'<i class="fa-solid fa-'+icon+'" aria-hidden="true"></i>':'')+'<b>'+category+`</b><svg aria-hidden="true" class="budget-icon"><use href="${LedgerThemes.asset("")}budget-icons.svg#chevron-right"/></svg></span><span class="stats-share">`+share+'%</span><span class="stats-count">'+group.count+' 笔</span>'+(needsSubtotal?'<span class="stats-category-amount">¥'+money(group.amount)+'</span>':'')+'</button></th><td><div class="stats-samples"><ul>'+entries+'</ul>'+(rows.length<group.count?'<button type="button" class="stats-see-all" data-ranking-category="'+category+'">查看全部 '+group.count+' 笔 ›</button>':'')+'</div></td></tr>'
  ),
  "app-draw-stats": ({money, statsType, totals}) => ('<small>¥</small>'+money(statsType==='all'?totals.income+totals.expense:totals[statsType])
  ),
  "app-draw-stats-2": () => ('<span class="empty-state">暂无记录</span>'
  ),
  "app-draw-stats-3": () => ('<span role="status">读取中…</span>'
  ),
  "app-account-symbol": ({escapeText, bank}) => (`<img class="account-bank-logo" src="${escapeText(bank.icon)}" alt="" width="36" height="36"/>`
  ),
  "app-account-symbol-2": ({kind, icon, color, brand, svg}) => (svg
   ? svg
   : `<i class="${brand?'fa-brands':'fa-solid'} fa-${icon}" style="color:var(--account-symbol-ink,${color})" aria-hidden="true"></i>`
  ),
  "app-accounts": ({assetGroupTitles, group, share, assetAmount, rows, signed, escapeText, accountSymbol}) => (`<section class="assets-group"><header class="assets-group-header"><h2>${assetGroupTitles[group]}${share?`<small class="assets-group-share">${share}</small>`:''}</h2><span>${assetAmount(rows.reduce((sum,account)=>sum+signed(account),0))}</span></header>
   <ul class="assets-group-rows">${rows.map(account=>`<li><button type="button" class="assets-row" data-account="${account.id}">
    <span class="circle account-symbol assets-row-icon" data-kind="${escapeText(account.kind)}" data-group="${group}" aria-hidden="true">${accountSymbol(account.kind)}</span>
    <span class="assets-row-copy"><span class="assets-row-name">${escapeText(account.name)}</span>${account.description?`<span class="assets-row-note">${escapeText(account.description)}</span>`:''}
     ${group!=='debt'?`<span class="assets-earmark-row"><span>专款 ${assetAmount(account.earmarkedCents)}</span><span>可用 ${assetAmount(account.disposableCents)}</span>${account.isEarmarkExceeded?'<b>余额低于专款</b>':''}</span>`:''}</span>
    <span class="assets-row-amount">${assetAmount(signed(account))}</span>
    <svg class="budget-icon assets-row-chevron" aria-hidden="true"><use href="${LedgerThemes.asset("")}budget-icons.svg#chevron-right"/></svg>
   </button></li>`).join('')}</ul></section>`
  ),
  "app-draw-assets": ({assetsHidden}) => (`<i class="fa-regular fa-${assetsHidden?'eye-slash':'eye'}" aria-hidden="true"></i>`
  ),
  "asset-account-editor-open-account-balance": ({escapeText, account, group, accountSymbol}) => (`<span class="circle account-symbol assets-row-icon" data-kind="${escapeText(account.kind)}" data-group="${group}" aria-hidden="true">${accountSymbol(account.kind)}</span><span class="account-balance-identity"><span>${escapeText(account.name)}</span>${account.description?`<small>${escapeText(account.description)}</small>`:''}</span>`
  ),
  "cloud-conflicts": ({escapeText, item}) => {
   const kindLabel={record:'账单',account:'资产账户',category:'分类',savings_goal:'存钱心愿',payment_plan:'固定计划',ledger_book:'账本',merchant_rule:'商户规则',monthly_budget:'月度预算',installment_plan:'分期计划',credit_card_cycle:'还款提醒'}[item.kind]||'数据';
   return `<button class="sheet-row" type="button" data-cloud-conflict="${escapeText(item.id)}"><span><b>${escapeText(item.name||'账单')}</b><small>${escapeText(kindLabel)} · ${item.remoteDeleted?'云端已删除':'两端均有修改'}</small></span><span aria-hidden="true">›</span></button>`;
  },
  "cloud-details": ({escapeText, data, money}) => (`${escapeText(data.name)} · ${data.type==='LIABILITY'?'负债':'资产'} ¥ ${money(data.amountCents)}<br/>${escapeText(data.description||'无备注')}`
  ),
  "cloud-details-2": ({escapeText, data, money, icon, mode}) => (`${escapeText(data.name)} · 目标 ¥${money(data.target)}<br/>${icon} · ${mode}<br/>目标日：${escapeText(data.targetDate||'未设置')} · ${data.remind?'提醒开启':'不提醒'}`
  ),
  "cloud-details-3": ({escapeText, data, money, paymentKinds, cycle, reminder, account}) => (`${escapeText(data.name)} · ${data.planDirection==='INCOME'?'应收':'应缴'} ¥${money(data.amount)}<br/>${escapeText(paymentKinds[data.kind]||'其他')} · ${cycle}<br/>${reminder} · ${data.autoRecord?'默认记账':'默认不记账'} · ${escapeText(account)}`
  ),
  "cloud-details-4": ({escapeText, r, money, localTime, data}) => (`${escapeText(r.merchant||'未填写商户')} · ${r.direction==='INCOME'?'收入':'支出'} ¥ ${money(r.amount)}<br/>${escapeText(r.category)} · ${escapeText(localTime(r.occurredAt).replace('T',' '))}<br/>备注：${escapeText(r.note||'无')}${r.transactionId?`<br/>订单号：${escapeText(r.transactionId)}`:''}${r.refund?`<br/>原付 ¥ ${money(r.refund.originalAmountCents)} · 已退 ¥ ${money(r.refund.refundedCents)}`:''}<br/>截图 ${(data.history||[]).filter(h=>h.asset).length} 张`
  ),
  "expense-category-render-expense-category-summary": ({whole, decimals}) => (`<span class="expense-category-unit">¥</span>${whole}<span class="expense-category-decimals">.${decimals}</span>`
  ),
  "expense-category-expense-category-share": ({segment, total}) => (`<span ${segment.coffee?'data-coffee':''} style="--expense-share:${total?100*segment.amount/total:0}%"></span>`
  ),
  "expense-category-expense-category-legend": ({segment, escapeText, money}) => (`<li ${segment.coffee?'data-coffee':''}><span>${escapeText(segment.label)} ¥${money(segment.amount)}</span></li>`
  ),
  "expense-category-expense-category-row": ({name, record}) => (
   ThemeTwoCategoryIcons.billArt(record, name, 'EXPENSE')
  ),
  "expense-category-expense-category-row-2": ({record, icon, merchant, time, source, escapeText, money}) => (`<li><button type="button" class="expense-category-row" data-record="${record.id}">
  <span class="expense-category-icon category-art" aria-hidden="true">${icon}</span>
  <span class="expense-category-record-copy"><strong>${merchant}</strong><small>${time}${source?' · '+escapeText(source):''}</small></span>
  <span class="expense-category-record-amount">−¥${money(record.amountCents)}</span>
  <svg class="budget-icon" aria-hidden="true"><use href="${LedgerThemes.asset("")}budget-icons.svg#chevron-right"/></svg>
 </button></li>`
  ),
  "expense-category-html": ({key, date, day, weekdays, money, days, records, expenseCategoryRow, name}) => (`<section class="expense-category-day"><header class="expense-category-day-head">
   <h2><time datetime="${key}">${date.getMonth()+1}月${day}日 星期${weekdays[date.getDay()]}</time></h2>
   <span>支出 ¥${money(days.get(day))}</span>
   </header><ul class="expense-category-records">${records.map(record=>expenseCategoryRow(record,name)).join('')}</ul></section>`
  ),
  "life-home-view": ({i, escapeText, row, planCurrency, planMoney}) => (`<button type="button" class="budget-category" data-budget-group="${i}" aria-label="${escapeText(row.name)} ${planCurrency(row.amount)}，查看支出明细"><span>${escapeText(row.name)}</span><strong><small>¥</small>${planMoney(row.amount)}</strong></button>`
  ),
  "life-home-plan-field": ({key, label, type, attr, escapeText, value}) => (`<label for="plan-${key}">${label}</label><input class="month-input" id="plan-${key}" name="${key}" type="${type}" ${attr} value="${escapeText(value)}" required/>`
  ),
  "life-home-list": ({r, escapeText, localTime, planCurrency}) => (`<button type="button" class="sheet-row" data-review="${r.id}"><span><b>${escapeText(r.merchant||'待补全商户')}</b><small>${localTime(r.occurredAt).replace('T',' ')} · ${escapeText(r.category)}</small></span><strong>${r.amountCents===null?'待补全金额':planCurrency(r.amountCents)}</strong></button>`
  ),
  "plan-details-plan-chevron": () => (`<svg class="budget-icon" aria-hidden="true"><use href="${LedgerThemes.asset("")}budget-icons.svg#chevron-right"/></svg>`
  ),
  "plan-details-payment-icon": ({kind, escapeText}) => (kind==='other'?`<svg class="budget-icon" aria-hidden="true"><use href="${LedgerThemes.asset("")}budget-icons.svg#bill"/></svg>`:
  `<svg aria-hidden="true"><use href="${LedgerThemes.asset("")}payment-icons.svg#${escapeText(kind)}"/></svg>`
  ),
  "plan-details-payment-icon-2": ({escapeText, kind, svg}) => (`<span class="payment-list-icon" data-payment-kind="${escapeText(kind)}">${svg}</span>`
  ),
  "plan-details-badge": ({confirm, p, today, due}) => (confirm && p.due <= new Date(Date.parse(today)+3*86400000).toISOString().slice(0,10)?
   `<span class="payment-list-urgent">${due}</span>`:''
  ),
  "plan-details-view": ({p, escapeText, paymentIcon, badge, line, fullPlanMoney, confirm, due}) => {
   const isIncome = p.planDirection === 'INCOME';
   const doneLabel = isIncome ? '本月已收 ✓' : '本月已缴 ✓';
   const actionLabel = p.paid ? doneLabel : confirm ? (isIncome ? '确认已收' : '确认已缴') : due;
   const periodAttr = escapeText(p.periodKey || String(p.due || '').slice(0, 7));
   return `<button class="payment-list-row${p.paid?' payment-done':''}${isIncome?' payment-income':''}" type="button" data-plan-id="${p.id}" data-plan-period="${periodAttr}"
   aria-label="${escapeText(p.name)}，${p.paid?(isIncome?'查看已收':'查看已缴'):(isIncome?'确认已收':'确认已缴')}" aria-haspopup="dialog">
   ${paymentIcon(p.kind)}
   <span class="payment-list-copy"><span class="payment-list-name"><strong>${escapeText(p.name)}</strong>${badge}</span><small>${line}</small></span>
   <span class="payment-list-side"><strong>${isIncome?'+':''}${fullPlanMoney(p.paid?p.paidAmount:p.amount)}</strong><span class="payment-list-status${confirm?' payment-confirm':''}">${actionLabel}</span></span>
  </button>`;
  },
  "plan-details-load-wish-movements": () => ('<p class="wish-empty-history">暂无记录</p>'
  ),
  "plan-savings-wish-card-icon": () => (`<img class="plan-jar" src="${LedgerThemes.asset("")}plan-jar.webp" alt="" decoding="async"/>`
  ),
  "plan-savings-wish-card-icon-2": ({kind}) => (`<span class="plan-jar wish-card-icon" data-wish-icon="${kind}" aria-hidden="true"><svg><use href="${LedgerThemes.asset("")}savings-icons.svg#${kind}"/></svg></span>`
  ),
  "trend-page-create-week": ({week, label, end, start}) => ('<button type="button" class="trend-week-hit" data-trend-week="' + week + '" aria-controls="trend-chart-' + week + '"></button>' +
   '<span class="trend-spine" aria-hidden="true"><b>' + label + '</b></span><div class="trend-content">' +
   '<div class="trend-range"></div><div class="trend-readout-wrap"><div class="trend-readout" role="status" aria-atomic="true">' +
   '<span class="trend-day-name"></span><strong class="trend-day-amount"></strong><span class="trend-month-sum"></span></div></div>' +
   '<div class="trend-graph" id="trend-chart-' + week + '"><span aria-hidden="true" class="trend-y-high"></span><span aria-hidden="true" class="trend-y-zero">0</span>' +
   '<div class="trend-plot"><svg viewBox="0 0 700 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
   '<path class="trend-axis" d="M7 100H700"/><path class="trend-y-axis" d="M16 -3.5V100 M8 0H24"/>' +
   '<path class="trend-daily-path"/><path class="trend-leader"/><path class="trend-peak-stem"/></svg><span class="trend-peak" aria-hidden="true"></span>' +
   '<div class="trend-columns">' + Array.from({length:end - start + 1}, (_, i) => {
    const day = start + i;
    return '<button type="button" class="trend-column" data-trend-day="' + day + '">' +
     '<span class="trend-point"></span><span class="trend-x-label">' + String(day).padStart(2, '0') + '</span></button>';
   }).join('') + '</div></div></div></div>'
  ),
  "trend-page-render-trend-error": () => ('<p role="alert"></p><button type="button" class="load-more-records" onclick="retryTrendPage()">重试</button>'
  ),
  "wish-lifecycle-wish-chevron": ({dir}) => ('<svg class="budget-icon wish-chevron-'+dir+`" aria-hidden="true"><use href="${LedgerThemes.asset("")}budget-icons.svg#chevron-right"/></svg>`
  ),
  "wish-lifecycle-view": ({wishCardIcon, goal, name, ready, state, planCurrency, percent, pct, escapeText, detail}) => (`<article class="card plan-goal">
   ${wishCardIcon(goal.icon)}
   <div class="wish-home-copy">
    <h3><button class="plan-goal-name" type="button" aria-label="${name}，查看心愿详情">${name}</button><span class="wish-state${ready?' ready':''}">${state}</span></h3>
    <p class="plan-goal-amount"><strong>${planCurrency(goal.saved)}</strong> <span>/ ${planCurrency(goal.target)}</span></p>
    <div class="plan-goal-progress"><progress max="100" value="${Math.min(percent,100)}" aria-label="储蓄进度" aria-valuetext="${pct}"></progress></div>
    <p class="wish-home-detail">${escapeText(detail)}</p>
   </div>
   <button class="plan-pill plan-deposit" type="button" data-wish-cta="${ready?'fulfill':'deposit'}" aria-label="${ready?'达成拔草':'去存钱'}：${name}" aria-haspopup="dialog">${ready?'达成拔草':'去存钱'}</button>
  </article>`
  ),
  "wish-lifecycle-wish-archive-card": ({escapeText, w}) => (`<h3>${escapeText(w.name)}</h3>`
  ),
  "wish-lifecycle-wish-archive-card-2": ({wishCardIcon, w, heading, fullPlanMoney, escapeText, destination, date}) => (`<article class="card wish-archive-card is-terminated">${wishCardIcon(w.icon)}<div class="wish-archive-copy">
   <div class="wish-archive-title">${heading}<span class="wish-state stopped">已终止</span></div>
   <p>终止时已存 ${fullPlanMoney(w.terminatedSavedCents)}</p>
   <p class="wish-archive-destination">资金去向：${escapeText(destination)} · <time datetime="${date}">${date}</time></p></div></article>`
  ),
  "wish-lifecycle-wish-archive-card-3": ({w, early}) => ((w.recorded?'<span class="wish-state ready">已拔草入账 ✓</span>':'')+(early?'<span class="wish-state">折后提前达成</span>':'')
  ),
  "wish-lifecycle-wish-archive-card-4": ({w, wishCardIcon, heading, status, fullPlanMoney, early, planCurrency, escapeText, wishPhotoUrl, date}) => (`<article class="card wish-archive-card${w.memorialPhotoKey?' has-photo':''}">${wishCardIcon(w.icon)}
  <div class="wish-archive-copy"><div class="wish-archive-title">${heading}${status}</div>
  <strong class="wish-archive-spend">${fullPlanMoney(w.actualSpendCents)}</strong>
  ${early?'<p>（原目标 '+planCurrency(w.target)+'）</p>':''}</div>
  ${w.memorialPhotoKey?'<img class="wish-memorial" data-memorial src="'+escapeText(wishPhotoUrl(w.memorialPhotoKey))+'" alt="留念照" loading="lazy"/>':''}
  <p class="wish-archive-meta">${date} 达成 · 历时 ${w.durationDays} 天 · 打卡 ${w.checkinCount} 笔</p>
 </article>`
  ),
  "wish-lifecycle-show-wish-form": ({label}) => (`<button class="wish-primary" type="submit" form="wish-flow-form">${label}</button>`
  ),
  "wish-lifecycle-fulfill-wish": ({wishCardIcon, goal, escapeText, title, fullPlanMoney}) => (`<span class="wish-fulfill-heading">${wishCardIcon(goal.icon)}<span>
  <span>${escapeText(title)}</span><small>${goal.saved>=goal.target?'已攒满':'已攒'} ${fullPlanMoney(goal.saved)} · 历时 ${goal.activeDays} 天</small>
 </span></span>`
  ),
  "wish-lifecycle-wish-record-row": ({row, escapeText, name, date, fullPlanMoney}) => (`<div class="wish-movement${row.withdrawal?' wish-removed':''}">
  <span><b>${escapeText(name)}</b><small><time>${date}</time> <span class="wish-movement-account">· ${escapeText(row.accountName||'不关联资产')}</span></small></span>
  <strong>${row.withdrawal?'−':'+'}${fullPlanMoney(row.amount)}</strong>
  ${row.editable?`<button type="button" class="wish-record-toggle" aria-label="操作${escapeText(name)}" aria-expanded="false" aria-controls="wish-actions-${row.id}">⋯</button>`:''}
 </div>`
  ),
  "wish-lifecycle-wish-record-row-2": ({row, record}) => (`<div class="wish-swipe-row" data-wish-record="${row.id}">
  <div id="wish-actions-${row.id}" class="wish-record-actions" inert><button type="button" data-wish-act="edit">修改</button><button type="button" data-wish-act="delete">删除</button></div>
  ${record}
 </div>`
  )
};
