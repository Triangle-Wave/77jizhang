'use strict';

function themeTwoActionConfirm(illustration, copy, actions) {
  return `<svg class="action-confirm-art" viewBox="0 0 112 112" aria-hidden="true"><use href="${LedgerThemes.asset('action-confirm.svg')}#${illustration}"/></svg>
    <div class="action-confirm-copy">${copy}</div>
    <div class="sheet-actions action-confirm-actions">${actions}</div>`;
}

const ThemeTwoThemeOverlays = {
  "help": () => (`<div class="settings-help"><h3>支付成功，自动记支出</h3><p>开启微信或支付宝开关，按步骤开启页面识别权限。看到支付成功页面时会自动截图，识别成功后直接入账。</p><h3>没抓到，摇一摇补录</h3><p>打开单笔支付结果或账单详情，摇动手机补录。红包、快速返回等没有停留在成功页的交易，也可以用这个方式记录。</p><h3>收款与红包</h3><p>开启相应应用的自动识别后，可用「收款与红包」开关控制是否自动识别收入。没识别到的收入可以手动补记。</p><h3>记录保存在本机</h3><p>识别始终在本机完成。未连接账号时，账单和截图只保存在本机；主动连接账号后，账单、退款记录、账户、分类和图片会同步到该账号。截图由应用自动压缩和定期清理，清理截图不会删除账单。</p></div>`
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
  "about-web": () => ('<p class="sheet-copy"><b>77记账 · 把日子记在一起</b></p><p class="sheet-copy">无需配置，识别在本机完成，截图与账本默认保存在本机，支持多账本、资产盘点与本地备份。</p><div class="sheet-actions"><button type="button" class="primary" onclick="closeSheet()">知道了</button></div>'
  ),
  "licenses-web": () => ('<p class="sheet-copy">77记账采用 <b>GNU GPL v3.0</b> 开源许可，允许使用、研究、修改与合规再分发。内置本机识别组件与字体图标保留各自开源许可与署名。</p><p class="sheet-copy">完整 GPL v3.0 许可文本与第三方依赖清单可在 Android 应用内离线查看。</p><div class="sheet-actions"><button type="button" class="primary" onclick="closeSheet()">返回关于77记账</button></div>'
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
  "backup-tools": themeTwoBackupTools,
  "category-manager": ({names, custom, draft, type, icon, draftPicture, escapeText, expandedParent = '', addSubParent = '', renameTarget = null, ruleCount = 0, bookName = '日常账本', subOf = () => []}) => {
    const subsFor = typeof subOf === 'function' ? subOf : () => [];
    const totalSubCount = names.reduce((sum, n) => sum + (subsFor(n, type)?.length || 0), 0);
    const dirLabel = type === 'income' ? '收入' : '支出';
    const itemsHtml = names.map((name, idx) => {
      const subs = subsFor(name, type) || [];
      const open = name === expandedParent;
      const eName = escapeText(name);
      const preview = subs.length ? subs.slice(0, 4).join(' · ') + (subs.length > 4 ? ' …' : '') : `直入${name}`;
      const subPills = subs.map(sub => {
        const eSub = escapeText(sub);
        const renaming = renameTarget && renameTarget.parent === name && renameTarget.oldName === sub;
        if (renaming) {
          return `<form class="catmgr-sub-inline-form" data-rename-sub-form="${eName}" data-old-sub="${eSub}">
            <input class="catmgr-sub-inline-input" name="newName" value="${eSub}" maxlength="12" autocomplete="off" aria-label="重命名${eSub}"/>
            <button type="submit" class="catmgr-sub-inline-ok">✓</button>
          </form>`;
        }
        return `<span class="catmgr-sub-chip">
          <button type="button" class="catmgr-sub-label" data-rename-sub="${eSub}" data-sub-parent="${eName}" aria-label="重命名${eSub}">${eSub}</button>
          <button type="button" class="catmgr-sub-x" data-delete-sub="${eSub}" data-sub-parent="${eName}" aria-label="删除${eSub}">×</button>
        </span>`;
      }).join('');
      const addControl = addSubParent === name
        ? `<form class="catmgr-sub-inline-form" data-add-sub-form="${eName}">
            <input class="catmgr-sub-inline-input" name="subName" placeholder="子类名称" maxlength="12" autocomplete="off" aria-label="新子类名称"/>
            <button type="submit" class="catmgr-sub-inline-ok">添加</button>
          </form>`
        : `<button type="button" class="catmgr-sub-add" data-add-sub-trigger="${eName}">+ 新增子类</button>`;
      return `<div class="catmgr-item${open ? ' is-open' : ''}">
        <div class="catmgr-row-head">
          <button type="button" class="catmgr-grip" data-move-parent="${eName}" aria-label="${idx === 0 ? `下移${eName}` : `上移${eName}`}">
            <svg viewBox="0 0 12 18" aria-hidden="true"><circle cx="3" cy="3" r="1.3"/><circle cx="9" cy="3" r="1.3"/><circle cx="3" cy="9" r="1.3"/><circle cx="9" cy="9" r="1.3"/><circle cx="3" cy="15" r="1.3"/><circle cx="9" cy="15" r="1.3"/></svg>
          </button>
          <button type="button" class="catmgr-toggle" data-toggle-parent="${eName}" aria-expanded="${open}">
            <span class="category-manager-thumb category-art">${icon(name, type)}</span>
            <span class="catmgr-row-copy">
              <span class="catmgr-row-title"><b>${eName}</b>${open || subs.length ? `<em class="catmgr-count${subs.length ? '' : ' is-zero'}">${subs.length}</em>` : ''}</span>
              ${!open ? `<small class="catmgr-row-sub">${escapeText(preview)}</small>` : ''}
            </span>
          </button>
          <div class="catmgr-row-actions">
            ${open ? `<button type="button" class="category-manager-row catmgr-sticker-pill" data-icon-category="${eName}" aria-label="${eName}：换贴纸"><span class="sr-only">${eName}</span>换贴纸</button>` : ''}
            ${open && custom.has(name) ? `<button type="button" class="catmgr-del-parent" data-remove-category="${eName}" aria-label="删除${eName}">删除</button>` : ''}
            <button type="button" class="catmgr-chevron-btn" data-toggle-parent="${eName}" aria-label="${open ? '收起' : '展开'}${eName}" aria-expanded="${open}">
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>
            </button>
          </div>
        </div>
        ${open ? `<div class="catmgr-cloud" role="region" aria-label="${eName}子类标签">${subPills}${addControl}</div>` : ''}
      </div>`;
    }).join('');
    return `<div class="manual-sheet catmgr-shell" data-dir="${type}">
      <div class="catmgr-head-stage">
        <div class="catmgr-topbar">
          <button type="button" id="manual-catalog-back" class="catmgr-back" aria-label="返回"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg></button>
          <h2 class="catmgr-title">分类管理</h2>
          <button type="button" id="open-merchant-rules-shortcut" class="catmgr-rules-pill">商户规则${ruleCount ? ' · ' + ruleCount : ''} <span aria-hidden="true">›</span></button>
        </div>
        <div class="catmgr-kpi-row">
          <div class="catmgr-kpi-copy">
            <div class="catmgr-kpi"><strong>${names.length}</strong><span>大类</span><i>·</i><strong class="is-accent">${totalSubCount}</strong><span>${dirLabel}子类</span></div>
            <p class="catmgr-meta">${escapeText(bookName)}${ruleCount ? ` · ${ruleCount} 条商户自动规则` : ''}</p>
          </div>
          <div class="catmgr-dir-switch" role="group" aria-label="收支方向">
            <button type="button" data-catmgr-type="expense" aria-pressed="${type==='expense'}">支出</button>
            <button type="button" data-catmgr-type="income" aria-pressed="${type==='income'}">收入</button>
          </div>
        </div>
      </div>
      <div class="catmgr-surface">
        <div class="catmgr-scroll">
          <form class="manual-category-edit catmgr-create-form" id="manual-category-form" hidden>
            <button type="button" id="new-category-icon" aria-label="为新分类选择贴纸">${draftPicture}</button>
            <label class="sr-only" for="new-category-name">分类名称</label>
            <input id="new-category-name" placeholder="输入一级分类名称" value="${escapeText(draft.name)}" maxlength="20" autocomplete="off"/>
            <button type="submit" id="save-category">添加</button>
          </form>
          <div class="manual-custom-list catmgr-list" id="category-manager-list">${itemsHtml}</div>
        </div>
        <div class="catmgr-footer">
          <button type="button" id="catmgr-reset-presets" class="catmgr-btn-secondary">恢复默认预设</button>
          <button type="button" id="catmgr-toggle-create" class="catmgr-btn-primary">+ 新建一级分类</button>
        </div>
      </div>
    </div>`;
  },
  "stats-category": ({period, month, summary, list, money, ledgerIcon, escapeText, localTime, signedMoney, type, showCategory, more}) => {
    const scopeLabel = period || (month ? `${month.slice(0, 4)}年${Number(month.slice(5))}月` : '');
    const count = summary?.count ?? list.length;
    const totalCents = summary?.amount ?? list.reduce((sum, r) => sum + r.amountCents, 0);
    const chevron = `${LedgerThemes.asset('budget-icons.svg')}#chevron-right`;
    const legacyCall = !period && Boolean(month);
    const rows = list.map(r => {
      const rowIsIncome = type === 'all' ? r.direction === 'INCOME' : type === 'income';
      const amount = legacyCall
        ? signedMoney(r.amountCents, rowIsIncome)
        : `${rowIsIncome ? '+' : '−'}¥${money(r.amountCents)}`;
      const iconHtml = !legacyCall && typeof ThemeTwoCategoryIcons !== 'undefined'
        ? `<span class="category-icon category-art" aria-hidden="true">${ThemeTwoCategoryIcons.billArt(r)}</span>`
        : ledgerIcon(r);
      const timeText = localTime(r.occurredAt).replace('T', ' ');
      const catLabel = showCategory && r.category ? (r.subCategory ? `${r.category} · ${r.subCategory}` : r.category) : (r.subCategory || '');
      const subHtml = `${catLabel ? `${escapeText(catLabel)} · ` : ''}<span class="stats-detail-time">${escapeText(timeText)}</span>`;
      return `<button type="button" class="category-detail-row stats-detail-row" data-category-record="${r.id}">
        ${iconHtml}
        <span class="stats-detail-copy"><b>${escapeText(r.merchant || '待补全商户')}</b><small>${subHtml}</small></span>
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
  "account-balance": ({debt, money, previous, account, assetAmount, assetsHidden}) => {
   const fmt = typeof assetAmount === 'function' ? assetAmount : (c => assetsHidden ? '••••' : '¥' + money(c));
   const earmarkedCents = !debt && account ? Math.max(0, Number(account.earmarkedCents || 0)) : 0;
   let waterlineHtml = '';
   if (earmarkedCents > 0 && account) {
    const totalCents = Math.max(0, Number(account.amountCents || 0));
    const disposableCents = account.disposableCents !== undefined ? Number(account.disposableCents) : (totalCents - earmarkedCents);
    const denom = Math.max(1, totalCents, earmarkedCents);
    const lockPct = Math.min(100, Math.max(8, Math.round((earmarkedCents / denom) * 100)));
    const freePct = Math.max(0, 100 - lockPct);
    const freeNote = assetsHidden ? '' : (account.isEarmarkExceeded ? ' · 待补足' : ` (${freePct}%)`);
    const lockNote = assetsHidden ? '' : ` (${lockPct}%)`;
    waterlineHtml = `<div class="account-waterline-card${account.isEarmarkExceeded && !assetsHidden ? ' is-shortfall' : ''}">
     <div class="account-waterline-head">
      <span class="is-free">自由可用 <strong>${fmt(disposableCents)}</strong><small>${freeNote}</small></span>
      <span class="is-lock">心愿冻结 <strong>${fmt(earmarkedCents)}</strong><small>${lockNote}</small></span>
     </div>
     <div class="account-waterline-track" aria-hidden="true">
      <span class="is-free" style="flex:${Math.max(freePct, 0.01)}"></span>
      <span class="is-lock" style="flex:${Math.max(lockPct, 0.08)}"></span>
     </div>
    </div>`;
   }
   return `${waterlineHtml}<form id="account-balance-form" class="account-inline-pod" novalidate>
   <div class="account-balance-top"><label class="account-balance-label" for="account-balance-amount">快速核对 / 更新实际${debt?'欠款':'余额'}</label><button type="button" id="balance-fx-toggle" class="account-fx-toggle" aria-pressed="false">实时汇率/币价</button></div>
   <div id="balance-crypto-sync-bar" class="account-crypto-sync-bar" hidden></div>
   <div id="balance-fx-panel" class="account-fx-panel" hidden>
    <div class="account-fx-row is-live-fx">
     <span class="account-fx-currency-wrap"><select id="balance-fx-currency" aria-label="计价币种"></select></span>
     <input type="text" id="balance-fx-qty" inputmode="decimal" maxlength="24" placeholder="输入持仓数量，自动折算 ¥" autocomplete="off" aria-label="原币数量"/>
    </div>
    <div class="account-fx-live-bar" id="balance-fx-live-bar">
     <span class="account-fx-quote" id="balance-fx-quote"><i class="account-fx-dot" aria-hidden="true"></i><span>实时行情准备就绪</span></span>
     <div class="account-fx-actions">
      <button type="button" class="account-fx-refresh" id="balance-fx-refresh" aria-label="刷新实时行情">↻ 刷新</button>
      <button type="button" class="account-fx-adjust-btn" id="balance-fx-adjust-btn" aria-expanded="false">微调单价</button>
     </div>
    </div>
    <div class="account-fx-override-row" id="balance-fx-override-row" hidden>
     <label for="balance-fx-rate">自定义单价 (¥)</label>
     <input type="text" id="balance-fx-rate" inputmode="decimal" maxlength="16" placeholder="汇率/单价" autocomplete="off" aria-label="折算汇率"/>
     <button type="button" class="account-fx-reset-live" id="balance-fx-reset-live" hidden>恢复实时</button>
    </div>
    <p id="balance-fx-hint" class="account-fx-hint">只填数量即可按实时汇率/币价自动折算人民币</p>
   </div>
   <div class="account-inline-field-row">
    <div class="account-money-field"><span aria-hidden="true">¥</span><input id="account-balance-amount" type="text" inputmode="decimal" maxlength="32" required placeholder="0.00" autocomplete="off" value="${money(previous)}"/></div>
    <button type="submit" class="account-inline-submit">保存调账 ✓</button>
   </div>
   <p id="account-balance-amount-error" class="account-edit-error" role="alert" hidden></p>
   <div class="account-balance-compare">
    <span>${debt?'原欠款':'原余额'} <strong id="account-balance-original"></strong></span>
    <span>${debt?'欠款变化':'差额'} <strong id="account-balance-difference"></strong><small> · 不计收支</small></span>
   </div>
   <p id="account-balance-error" class="account-edit-error" role="alert" hidden></p>
  </form>
  <section class="account-history-section" id="account-history-section" aria-label="近期变动记录" hidden></section>`;
  },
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
