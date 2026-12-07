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
  "app-ledger-record-row": ({expenseDetail, category, rawCategory, merchant, escapeText}) => (expenseDetail||(rawCategory||category)!==merchant||String(category||'').includes(' · ')?`<span class="record-category">${escapeText(category)}</span>`:''
  ),
  "app-ledger-record-row-2": ({pending, r, escapeText, merchant, income, money, category, source, ledgerIcon, localTime, categoryMeta, tone, amount}) => {
   const chevron = `${LedgerThemes.asset('')}budget-icons.svg#chevron-right`;
   const pendingStamp = `<span class="category-icon is-pending-stamp" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z"/><path d="M18.5 15.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9.9-2.1z"/></svg></span>`;
   const rowIcon = pending
    ? pendingStamp
    : (typeof ThemeTwoCategoryIcons !== 'undefined'
       ? `<span class="category-icon category-art${String(r.billIconId || '').startsWith('photo:') ? ' is-photo' : ''}" aria-hidden="true">${ThemeTwoCategoryIcons.billArt(r)}</span>`
       : ledgerIcon(r, false));
   const reimburseTag = r.reimburseStatus === 'PENDING' ? '<span class="tag reimburse-pending">待报销</span>' : r.reimburseStatus === 'REIMBURSED' ? '<span class="tag reimburse-done">已报销</span>' : (r.direction === 'INCOME' && r.reimburseOffsetBatchUid ? '<span class="tag reimburse-done">报销冲抵</span>' : '');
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
  "app-timeline-markup-2": ({key, d, query, label, mmdd, weekday, relTag, pending, hasPosted, caption, dayExpense, dayIncome, filter, money, escapeText, entries}) => {
   const showIncome = dayIncome > 0 || (filter === 'income' && hasPosted);
   const showExpense = dayExpense > 0 || (filter !== 'income' && hasPosted);
   const dateText = mmdd || `${String(d.getMonth() + 1).padStart(2, '0')}月${String(d.getDate()).padStart(2, '0')}日`;
   const weekText = weekday || ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
   const safeCaption = escapeText ? escapeText(caption) : caption;
   return `<section class="ledger-day" data-day="${key}" aria-labelledby="day-${key}">
    <header class="ledger-day-header">
     <h2 id="day-${key}" class="ledger-day-title">
      <time datetime="${key}" aria-label="${d.getFullYear()}年${d.getMonth()+1}月${d.getDate()}日">${dateText}</time>
      <span class="ledger-day-week">${weekText}</span>
      ${relTag ? `<span class="ledger-day-rel${relTag === '今天' ? ' is-today' : ''}">${relTag}</span>` : ''}
     </h2>
     <div class="ledger-day-totals">
      ${pending ? `<span class="ledger-day-pending">${pending}笔待确认</span>` : ''}
      ${showIncome ? `<span class="ledger-day-sum is-income">收 <b>¥${money ? money(dayIncome) : '0.00'}</b></span>` : ''}
      ${showExpense ? `<span class="ledger-day-sum is-expense">支 <b>¥${money ? money(dayExpense) : '0.00'}</b></span>` : ''}
      ${!hasPosted && !pending ? `<span class="ledger-day-sum is-state">${safeCaption}</span>` : ''}
     </div>
    </header>
    <div class="transactions">${entries}</div>
   </section>`;
  },
  "app-recognition-row": ({running, t, escapeText, captureName, label, localTime}) => (`<button class="entry recognition-entry ${running?'is-recognizing':'is-failed'}" data-task="${t.id}" aria-label="${escapeText(captureName(t)||'图片识别')}，${label}"><span class="category-icon">${running?'<span class="recognition-spinner" aria-hidden="true"></span>':'<i class="fa-regular fa-image" aria-hidden="true"></i>'}</span><span class="entry-text"><span class="entry-title">${label}</span><span class="entry-subtitle">${localTime(t.createdAt).slice(11)} · ${escapeText(captureName(t)||'图片识别')}</span></span><span class="recognition-state">${running?'处理中':'未入账'}</span><span class="chevron" aria-hidden="true">›</span></button>`
  ),
  "app-swipe-row": ({task, id, escapeText, label, busy, content, record}) => {
   if (!task && record && record.state === 'POSTED') {
    const isIncome = record.direction === 'INCOME';
    const isPending = record.reimburseStatus === 'PENDING';
    const isDone = record.reimburseStatus === 'REIMBURSED';
    const reimbText = isIncome ? '免报' : isPending ? '已标' : isDone ? '已报' : '报销';
    return `<div class="swipe-row has-quick-actions" data-swipe-key="record:${id}"><div class="swipe-actions" role="group" aria-label="快捷操作" aria-hidden="true">` +
     `<button class="swipe-action-btn is-category" type="button" tabindex="-1" aria-hidden="true" aria-label="修改分类" data-swipe-action="category" data-record-id="${id}"><span class="swipe-icon-circle is-sky" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><circle cx="17" cy="17" r="3.5"/></svg></span><span>分类</span></button>` +
     `<button class="swipe-action-btn is-reimburse${isPending ? ' is-active' : ''}${isIncome || isDone ? ' is-muted' : ''}" type="button" tabindex="-1" aria-hidden="true" aria-label="${isPending ? '取消待报销' : '标记待报销'}" data-swipe-action="reimburse" data-record-id="${id}"><span class="swipe-icon-circle is-butter" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 3h12a1 1 0 0 1 1 1v17l-3.5-2-3.5 2-3.5-2L5 21V4a1 1 0 0 1 1-1z"/><path d="m9 11 2 2 4-4"/></svg></span><span>${reimbText}</span></button>` +
     `<button class="swipe-action-btn is-repeat" type="button" tabindex="-1" aria-hidden="true" aria-label="再记一笔" data-swipe-action="repeat" data-record-id="${id}"><span class="swipe-icon-circle is-mint" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="3"/><path d="M4 16V6a2 2 0 0 1 2-2h10"/><path d="M14 11v6M11 14h6"/></svg></span><span>再记</span></button>` +
     `<button class="swipe-action-btn is-delete swipe-delete" type="button" tabindex="-1" aria-hidden="true" aria-label="删除${escapeText(label)}" data-swipe-action="delete" data-delete-id="${id}" data-delete-task="false"><span class="swipe-icon-circle is-danger" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3"/></svg></span><span>删除</span></button>` +
     `</div>${content}</div>`;
   }
   return `<div class="swipe-row" data-swipe-key="${task?'task':'record'}:${id}"><div class="swipe-actions is-single" aria-hidden="true"><button class="swipe-action-btn is-delete swipe-delete" type="button" tabindex="-1" aria-hidden="true" aria-label="删除${escapeText(label)}" data-swipe-action="delete" data-delete-id="${id}" data-delete-task="${task}" ${busy?'disabled':''}><span class="swipe-icon-circle is-danger" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3"/></svg></span><span>${busy?'识别中':'删除'}</span></button></div>${content}</div>`;
  },
  "app-row": ({label, escapeText, value}) => (`<div><dt>${label}</dt><dd>${escapeText(value)}</dd></div>`
  ),
  "app-render-record-page": ({ledgerIcon, draft, escapeText, name, income, money, localTime, captureName}) => {
   const rawMerchant = String(draft.merchant || '').trim();
   const genericMerchants = new Set(['', '未知', '其他', '未知商户', '未知商家', '未填写商户', '未填写商家', '待补全商户', '未命名商户', '商家', '商户', '收款方', '付款方']);
   const hasMerchantProfile = Boolean(rawMerchant && !genericMerchants.has(rawMerchant));

   const provider = String(draft.paymentProvider || '').toLowerCase();
   const sourceBadge = provider === 'wechat'
     ? '<span class="voucher-source-badge is-mint" aria-hidden="true">微</span>'
     : provider === 'alipay'
       ? '<span class="voucher-source-badge is-sky" aria-hidden="true">支</span>'
       : ['OCR', 'IMAGE'].includes(draft.source)
         ? '<span class="voucher-source-badge is-peach" aria-hidden="true">识</span>'
         : ['SMS', 'NOTIFICATION'].includes(draft.source)
           ? '<span class="voucher-source-badge is-sky" aria-hidden="true">信</span>'
           : '<span class="voucher-source-badge is-butter" aria-hidden="true">✎</span>';

   const sourceText = captureName(draft) || '手动记账';
   const subMetaExtra = draft.authorName
     ? `@${escapeText(draft.authorName)} 记录`
     : `凭证 #${String(draft.id || 1).padStart(4, '0')}`;

   const rf = draft.refund || null;
   const isReimbOffset = income && Boolean(draft.reimburseOffsetBatchUid);
   const statusStamp = rf
     ? `<span class="voucher-status-stamp is-mint">↺ ${rf.refundedCents === rf.originalAmountCents ? '已全额退' : '含部分退款'}</span>`
     : isReimbOffset
       ? '<span class="voucher-status-stamp is-mint">✓ 报销冲抵</span>'
       : draft.reimburseStatus === 'REIMBURSED'
         ? '<span class="voucher-status-stamp is-mint">✓ 已报销</span>'
         : '<span class="voucher-status-stamp is-mint">✓ 已入账</span>';

   const amtFormatted = money(draft.amountCents);
   const dotIdx = amtFormatted.indexOf('.');
   const wholePart = dotIdx >= 0 ? amtFormatted.slice(0, dotIdx) : amtFormatted;
   const decPart = dotIdx >= 0 ? amtFormatted.slice(dotIdx) : '';

   const rightFlagPill = draft.excludeFromBudget
     ? '<span class="voucher-flag-pill is-peach">● 免计本月预算</span>'
     : isReimbOffset
       ? '<span class="voucher-flag-pill is-mint">● 免计个人收入</span>'
       : rf
         ? '<span class="voucher-flag-pill is-mint">净实付入账</span>'
         : `<span class="voucher-flag-pill is-neutral">${income ? '收入入账' : '日常支出'}</span>`;

   const refundBarHtml = rf
     ? `<div class="voucher-refund-bar record-page-refund" role="region" aria-label="退款冲抵明细">
        <span>${rf.refundedCents === rf.originalAmountCents ? '已全额退款 · ' : ''}原单 ¥${money(rf.originalAmountCents)}</span>
        <span class="voucher-refund-arrow" aria-hidden="true">→</span>
        <span>已退 <b>−¥${money(rf.refundedCents)}</b></span>
        <span class="voucher-refund-arrow" aria-hidden="true">→</span>
        <span>实付 <b>¥${money(draft.amountCents)}</b></span>
       </div>`
     : '';

   const catText = draft.subCategory
     ? `${draft.category || '其他'} · ${draft.subCategory}`
     : (draft.category || '其他');
   const bookText = draft.bookName || '日常账本';
   const fullTime = localTime(draft.occurredAt).replace('T', ' ').replace(/-/g, '/');
   const curYearPrefix = `${new Date().getFullYear()}/`;
   const compactTime = fullTime.startsWith(curYearPrefix) ? fullTime.slice(curYearPrefix.length) : fullTime;

   const rawNote = String(draft.note || '');
   const tagMatches = [...rawNote.matchAll(/#([^\s#,，;；/、#]{1,20})/g)].map(m => m[1]);
   const uniqueTags = [...new Set(tagMatches)];
   const cleanNote = rawNote.replace(/#[^\s#,，;；/、#]{1,20}/g, '').replace(/\s+/g, ' ').trim();

   const tagChipsHtml = uniqueTags.length
     ? `<span class="voucher-tag-group">${uniqueTags.map(tag => `<button type="button" class="record-tag-jump voucher-tag-chip" data-jump-tag="${escapeText(tag)}">#${escapeText(tag)} <span aria-hidden="true">›</span></button>`).join('')}</span>`
     : '';

   const noteRowHtml = (cleanNote || uniqueTags.length)
     ? `<div class="voucher-note-row">
        <div class="voucher-note-copy">
         <span class="voucher-quote-mark" aria-hidden="true">“</span>
         <span>${escapeText(cleanNote || '标签归档留痕')}</span>
        </div>
        ${tagChipsHtml}
       </div>`
     : `<button type="button" class="voucher-note-empty" data-quick-edit-note aria-label="补充备注或标签">
        <span class="voucher-quote-mark" aria-hidden="true">✎</span>
        <span>补一句当时的小记或 #标签…</span>
       </button>`;

   const history = Array.isArray(draft.history) ? draft.history : [];
   const galleryHandlesHistory = history.length > 0 && draft.source !== 'MANUAL';
   const hasDirectShot = !galleryHandlesHistory && Boolean(draft.hasScreenshot);
   const hasRawText = !galleryHandlesHistory && Boolean(draft.rawText);
   let evidenceHtml = '';
   if (hasDirectShot) {
     evidenceHtml = `<button type="button" class="voucher-evidence-strip" data-voucher-preview-shot="1">
       <span class="voucher-evidence-thumb"><img loading="lazy" src="https://appassets.androidplatform.net/record-capture/${Number(draft.id)}.jpg" alt=""/></span>
       <span class="voucher-evidence-copy">
        <strong>原始付款截图 · 1 张</strong>
        <small>${draft.rawText ? '含本机 OCR 识别原文，点按查看' : '轻触放大核对原始付款图'}</small>
       </span>
       <span class="voucher-evidence-pill">查看 ›</span>
      </button>`;
   } else if (hasRawText) {
     evidenceHtml = `<button type="button" class="voucher-evidence-strip" data-voucher-raw-text="1">
       <span class="voucher-evidence-thumb is-text-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z"/><path d="M9 8.5h6M9 12.5h6M9 16.5h3.5"/></svg></span>
       <span class="voucher-evidence-copy">
        <strong>本机识别原文留档</strong>
        <small>未保存原图，可展开核对识别文本</small>
       </span>
       <span class="voucher-evidence-pill">原文 ›</span>
      </button>`;
   }

   const recordPool = typeof records !== 'undefined' && Array.isArray(records) ? records : (Array.isArray(window.records) ? window.records : []);
   let pulseCopyHtml = '<span class="voucher-pulse-prefix">查看本店历史频次与月度轨迹</span>';
   if (hasMerchantProfile && recordPool.length) {
     const normTarget = rawMerchant.toLowerCase();
     const activeBook = draft.bookUid ?? (typeof ledgerView !== 'undefined' && ledgerView?.summary ? ledgerView.summary.activeBookUid : (window.ledgerView?.summary?.activeBookUid ?? null));
     const matched = recordPool.filter(r =>
       r && r.state === 'POSTED' &&
       r.direction === draft.direction &&
       !(r.direction === 'EXPENSE' && r.reimburseStatus === 'REIMBURSED') &&
       !(r.direction === 'INCOME' && r.reimburseOffsetBatchUid) &&
       Number(r.amountCents || 0) > 0 &&
       (r.bookUid || null) === (activeBook || null) &&
       String(r.merchant || '').trim().toLowerCase() === normTarget
     );
     if (matched.length >= 2) {
       const sumCents = matched.reduce((acc, r) => acc + Number(r.amountCents || 0), 0);
       pulseCopyHtml = `<span class="voucher-pulse-prefix">累计 <b>${matched.length} 笔</b></span><span class="voucher-pulse-amt">· 共 <b>¥${money(sumCents)}</b></span>`;
     } else if (matched.length === 1) {
       pulseCopyHtml = `<span class="voucher-pulse-prefix">首次留痕</span><span class="voucher-pulse-amt">· 净${income ? '入' : '支'} <b>¥${money(matched[0].amountCents)}</b></span>`;
     }
   }
   const merchantPulseHtml = hasMerchantProfile
     ? `<button type="button" class="record-merchant-profile-pill voucher-merchant-pulse" data-open-merchant-profile data-merchant="${escapeText(rawMerchant)}" data-direction="${escapeText(draft.direction || 'EXPENSE')}">
        <span class="voucher-pulse-left">
         <svg viewBox="0 0 24 24" width="13.5" height="13.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9l1.5-5h15L21 9"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9"/><path d="M9 19v-5h6v5"/></svg>
         ${pulseCopyHtml}
        </span>
        <span class="voucher-pulse-cta">本店档案 <span aria-hidden="true">›</span></span>
       </button>`
     : '';

   return `<div class="voucher-upper${income ? ' is-income' : ''}">
    <div class="voucher-watermark" aria-hidden="true">77 LEDGER<br/>VOUCHER</div>
    <div class="record-page-identity voucher-id-row">
     <div class="voucher-medallion">${ledgerIcon(draft)}${sourceBadge}</div>
     <div class="record-merchant-wrap voucher-title-wrap">
      <h2>${escapeText(name)}</h2>
      <div class="voucher-submeta"><span>${escapeText(sourceText)}</span><span aria-hidden="true">·</span><span>${subMetaExtra}</span></div>
     </div>
     ${statusStamp}
    </div>
    <div class="voucher-amount-stage">
     <p class="record-page-total${income ? ' is-income' : ''}"><span class="record-page-sign">${income ? '+' : '−'}</span><span class="record-page-yen">¥</span><span class="record-page-whole">${wholePart}</span>${decPart ? `<span class="record-page-dec">${decPart}</span>` : ''}</p>
     ${rightFlagPill}
    </div>
    ${refundBarHtml}
    <dl class="record-page-facts voucher-meta-dock">
     <div class="voucher-meta-cell"><dt>${income ? '收入分类' : '支出分类'}</dt><dd>${escapeText(catText)}</dd></div>
     <div class="voucher-meta-cell"><dt>所属账本</dt><dd>${escapeText(bookText)}</dd></div>
     <div class="voucher-meta-cell"><dt>交易时间</dt><dd>${escapeText(compactTime)}</dd></div>
    </dl>
   </div>
   <div class="voucher-tear" aria-hidden="true"><div class="voucher-tear-line"></div></div>
   <div class="voucher-lower">
    ${noteRowHtml}
    ${evidenceHtml}
    ${merchantPulseHtml}
   </div>`;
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
  "assets-net-breakdown": ({assets, debt, net}) => `<div class="cfo-sheet-body"><dl class="runway-formula-list">
    <div><dt>总资产</dt><dd>${assets}</dd></div><div><dt>总负债</dt><dd>${debt}</dd></div>
    <div class="is-total"><dt>净资产</dt><dd>${net}</dd></div></dl><p class="cfo-sheet-note">净资产已扣除负债，资产余额与账本收支独立。</p></div>`,
  "app-accounts": ({assetGroupTitles, group, share, assetAmount, rows, signed, escapeText, accountSymbol, assetsHidden}) => {
   const lockSvg = '<svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="3"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
   const bucketMap = {LIQUID:['活钱日常','peach'],STEADY:['稳健储蓄','mint'],GROWTH:['生钱投资','sky'],RESERVE:['保障固产','lavender']};
   const headTitle = group === 'debt'
    ? `信用与负债<small class="assets-group-share"> · ${rows.length} 户</small>`
    : `${assetGroupTitles[group]}${share?`<small class="assets-group-share"> · ${share}</small>`:''}`;
   return `<section class="assets-group"><header class="assets-group-header"><h3>${headTitle}</h3>${group==='debt'?`<span class="assets-debt-head-trail">${rows.length>1?`<span class="assets-group-sum">${assetAmount(rows.reduce((sum,account)=>sum+signed(account),0))}</span>`:''}<button type="button" class="assets-credit-hub-link" data-open-credit-hub>账期管家 ›</button></span>`:(rows.length>1?`<span class="assets-group-sum">${assetAmount(rows.reduce((sum,account)=>sum+signed(account),0))}</span>`:'')}</header>
   <ul class="assets-group-rows">${rows.map(account=>{
    const fxHelper = window.LedgerAccountFx;
    const parsed = fxHelper?.parseFxNote ? fxHelper.parseFxNote(account.description || '') : {userNote: account.description || '', fx: null};
    const bKey = account.type === 'LIABILITY' ? 'DEBT' : (['LIQUID','STEADY','GROWTH','RESERVE'].includes(account.bucket) ? account.bucket : (fxHelper?.defaultAccountBucket?.(account.kind, account.type) || 'LIQUID'));
    const [bLabel, bTone] = bucketMap[bKey] || ['活钱日常', 'peach'];
    const hasEarmark = group !== 'debt' && Number(account.earmarkedCents || 0) > 0;
    const shortfallAmt = hasEarmark && account.isEarmarkExceeded && !assetsHidden
      ? assetAmount(Math.max(0, Number(account.earmarkedCents || 0) - Number(account.amountCents || 0)))
      : '';
    const fxChipHtml = parsed.fx
      ? `<span class="assets-micro-tag is-butter">${assetsHidden ? `${escapeText(parsed.fx.code)} 持仓` : `${escapeText(fxHelper.formatFxQty ? fxHelper.formatFxQty(parsed.fx.qty) : parsed.fx.qty)} ${escapeText(parsed.fx.code)} · @${escapeText(parsed.fx.rate)}`}</span>`
      : '';
    let metaHtml = '';
    if (group === 'debt') {
      const creditMeta = window.ThemeTwoCreditCycles?.assetsRowMetaHtml?.(account, assetsHidden) || '';
      const cleanNote = parsed.userNote ? `<span class="assets-row-note-inline">${escapeText(parsed.userNote)}</span>` : '';
      metaHtml = `${creditMeta}${fxChipHtml}${cleanNote ? `<span class="assets-sub-cluster">${cleanNote}</span>` : ''}`;
    } else if (hasEarmark) {
      metaHtml = `<span class="assets-earmark-row">
        <span class="assets-micro-tag is-${bTone === 'mint' ? 'mint' : 'peach'}">${lockSvg}<span>专款 ${assetAmount(account.earmarkedCents)}</span></span>
        <span class="assets-avail-txt">可用 <strong${account.isEarmarkExceeded && !assetsHidden ? ' class="is-short"' : ''}>${assetAmount(account.disposableCents)}</strong></span>
        ${shortfallAmt ? `<b class="assets-shortfall">差 ${shortfallAmt} 待补足</b>` : ''}
      </span>
      ${fxChipHtml || parsed.userNote ? `<span class="assets-sub-cluster">${fxChipHtml}${parsed.userNote ? `<span class="assets-row-note-inline">${escapeText(parsed.userNote)}</span>` : ''}</span>` : ''}`;
    } else {
      metaHtml = `<span class="assets-sub-cluster">
        ${fxChipHtml || `<span class="assets-micro-tag is-${bTone}">${bLabel}</span>`}
        ${parsed.userNote ? `<span class="assets-row-note-inline">${escapeText(parsed.userNote)}</span>` : (!parsed.fx ? `<span class="assets-row-note-inline">余额独立核算</span>` : '')}
      </span>`;
    }
    return `<li><button type="button" class="assets-row" data-account="${account.id}">
    <span class="circle account-symbol assets-row-icon" data-kind="${escapeText(account.kind)}" data-group="${group}" aria-hidden="true">${accountSymbol(account.kind)}</span>
    <span class="assets-row-name">${escapeText(account.name)}</span>
    <span class="assets-row-amount${group==='debt'&&Math.abs(account.amountCents||0)===0&&!assetsHidden?' is-zero-debt':''}">${assetAmount(signed(account))}</span>
    <svg class="budget-icon assets-row-chevron" aria-hidden="true"><use href="${LedgerThemes.asset("")}budget-icons.svg#chevron-right"/></svg>
    ${metaHtml}
   </button></li>`;
   }).join('')}</ul></section>`;
  },
  "app-draw-assets": ({assetsHidden}) => (`<i class="fa-regular fa-${assetsHidden?'eye-slash':'eye'}" aria-hidden="true"></i>`
  ),
  "asset-account-editor-open-account-balance": ({escapeText, account, group, accountSymbol}) => {
   const fxHelper = window.LedgerAccountFx;
   const bKey = account.type === 'LIABILITY' ? 'DEBT' : (['LIQUID','STEADY','GROWTH','RESERVE'].includes(account.bucket) ? account.bucket : (fxHelper?.defaultAccountBucket?.(account.kind, account.type) || 'LIQUID'));
   const bMeta = {LIQUID:['活钱日常','peach'],STEADY:['稳健储蓄','mint'],GROWTH:['生钱投资','sky'],RESERVE:['保障固产','lavender'],DEBT:['信用负债','lavender']}[bKey] || ['账户','peach'];
   const parsed = fxHelper?.parseFxNote ? fxHelper.parseFxNote(account.description || '') : {userNote: account.description || ''};
   return `<span class="circle account-symbol assets-row-icon" data-kind="${escapeText(account.kind)}" data-group="${group}" aria-hidden="true">${accountSymbol(account.kind)}</span><span class="account-balance-identity"><span class="account-balance-title-line"><strong>${escapeText(account.name)}</strong><em class="assets-micro-tag is-${bMeta[1]}">${bMeta[0]}</em></span><small>${escapeText(parsed.userNote || (account.type === 'LIABILITY' ? '负债独立核算' : '余额周期盘点维护'))}</small></span>`;
  },
  "cloud-conflicts": ({escapeText, item}) => {
   const kindLabel={record:'账单',account:'资产账户',category:'分类',subcategory:'二级分类',savings_goal:'存钱心愿',payment_plan:'固定计划',ledger_book:'账本',merchant_rule:'商户规则',monthly_budget:'月度预算',installment_plan:'分期计划',credit_card_cycle:'还款提醒'}[item.kind]||'数据';
   return `<button class="sheet-row" type="button" data-cloud-conflict="${escapeText(item.id)}"><span><b>${escapeText(item.name||'账单')}</b><small>${escapeText(kindLabel)} · ${item.remoteDeleted?'云端已删除':'两端均有修改'}</small></span><span aria-hidden="true">›</span></button>`;
  },
  "cloud-details": ({escapeText, data, money}) => (`${escapeText(data.name)} · ${data.type==='LIABILITY'?'负债':'资产'} ¥ ${money(data.amountCents)}<br/>${escapeText(data.description||'无备注')}`
  ),
  "cloud-details-2": ({escapeText, data, money, icon, mode}) => (`${escapeText(data.name)} · 目标 ¥${money(data.target)}<br/>${icon} · ${mode}<br/>目标日：${escapeText(data.targetDate||'未设置')} · ${data.remind?'提醒开启':'不提醒'}`
  ),
  "cloud-details-3": ({escapeText, data, money, paymentKinds, cycle, reminder, account}) => (`${escapeText(data.name)} · ${data.planDirection==='INCOME'?'应收':'应缴'} ¥${money(data.amount)}<br/>${escapeText(paymentKinds[data.kind]||'其他')} · ${cycle}<br/>${reminder} · ${data.autoRecord?'默认记账':'默认不记账'} · ${escapeText(account)}`
  ),
  "cloud-details-4": ({escapeText, r, money, localTime, data}) => (`${escapeText(r.merchant||'未填写商户')} · ${r.direction==='INCOME'?'收入':'支出'} ¥ ${money(r.amount)}<br/>${escapeText(r.category)}${r.subCategory?' · '+escapeText(r.subCategory):''} · ${escapeText(localTime(r.occurredAt).replace('T',' '))}<br/>备注：${escapeText(r.note||'无')}${r.transactionId?`<br/>订单号：${escapeText(r.transactionId)}`:''}${r.refund?`<br/>原付 ¥ ${money(r.refund.originalAmountCents)} · 已退 ¥ ${money(r.refund.refundedCents)}`:''}<br/>截图 ${(data.history||[]).filter(h=>h.asset).length} 张`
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
  <span class="expense-category-record-copy"><strong>${merchant}</strong><small>${time}${record.subCategory?' · '+escapeText(record.subCategory):''}${source?' · '+escapeText(source):''}</small></span>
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
  "life-home-list": ({r, escapeText, localTime, planCurrency}) => (`<button type="button" class="sheet-row" data-review="${r.id}"><span><b>${escapeText(r.merchant||'待补全商户')}</b><small>${localTime(r.occurredAt).replace('T',' ')} · ${escapeText(r.category)}${r.subCategory?' · '+escapeText(r.subCategory):''}</small></span><strong>${r.amountCents===null?'待补全金额':planCurrency(r.amountCents)}</strong></button>`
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
  "plan-savings-wish-card-icon": () => (`<img class="plan-jar" src="${LedgerThemes.asset("")}category-icons/savings.png" alt="" decoding="async"/>`
  ),
  "plan-savings-wish-card-icon-2": ({kind}) => {
   const map={pig:'savings',travel:'travel-route',camera:'photography',gift:'gift',laptop:'office'};
   const sticker=map[kind]||'savings';
   return `<span class="plan-jar wish-card-icon" data-wish-icon="${kind}" aria-hidden="true"><img src="${LedgerThemes.asset("")}category-icons/${sticker}.png" alt="" decoding="async"/></span>`;
  },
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
