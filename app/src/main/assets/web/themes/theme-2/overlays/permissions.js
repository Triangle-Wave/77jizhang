'use strict';

const ThemeTwoThemePermissionViews = {
  "permission-icon": ({name}) => (`<i class="fa-solid fa-${name}" aria-hidden="true"></i>`
  ),
  "permission-button": ({id, secondary, value, text}) => (`<button id="${id}" class="${secondary?'system-secondary':'primary permission-cta'}" data-setup-action="${value}">${text}</button>`
  ),
  "permission-link": ({value, text}) => (`<button class="flow-back" data-setup-action="${value}">${text}</button>`
  ),
  "permission-note": ({icon, text}) => (`<div class="system-note">${icon('circle-info')}<span>${text}</span></div>`
  ),
  "permission-hero": ({icon, ic, title, desc}) => (`<div class="system-hero"><div class="system-hero-icon">${icon(ic)}</div><h2 id="setup-title">${title}</h2><p>${desc}</p></div>`
  ),
  "permission-progress": ({step}) => (`<div class="flow-progress" aria-label="设置进度">${['开启权限','完成设置'].map((label,index)=>{const i=index+1;return `<span class="${i<step?'done':i===step?'active':''}"><b>${i<step?'✓':i}</b>${label}</span>`}).join('<i></i>')}</div>`
  ),
  "permission-hint": ({state, key, icon, esc}) => (state.guide?.[key]?`<div class="system-note" data-permission-hint="${key}">${icon('circle-info')}<span>${esc(state.guide[key])}</span></div>`:''
  ),
  "permission-close-button": () => ('<button class="sms-sheet-close" aria-label="关闭设置引导" data-setup-action="close">×</button>'
  ),
  "permission-accessibility": ({esc, state, icon}) => `
    <div class="recognition-guide">
      <header class="recognition-guide-header">
        <button type="button" class="recognition-guide-back" data-setup-action="close" aria-label="返回">${icon('angle-left')}</button>
        <h2 id="setup-title">权限开启指引</h2>
        <button type="button" class="recognition-guide-help" data-setup-action="restricted">帮助 ${icon('chevron-right')}</button>
      </header>
      <div class="recognition-guide-body">
        <section class="recognition-guide-card recognition-guide-intro" aria-labelledby="recognition-guide-purpose">
          <span class="recognition-guide-icon is-purpose">${icon('mobile-screen-button')}</span>
          <div class="recognition-guide-copy">
            <h3 id="recognition-guide-purpose">自动记账与摇一摇</h3>
            <p>用于识别支付成功页，也可用于摇一摇补录</p>
            <small>正在设置：${esc(state.target)}</small>
          </div>
        </section>
        <section class="recognition-guide-card recognition-guide-rows" aria-label="权限与后台运行">
          <div class="recognition-guide-row">
            <span class="recognition-guide-icon is-access">${icon('universal-access')}</span>
            <div class="recognition-guide-copy"><h3>页面识别</h3><p>在 Android 无障碍中开启</p></div>
            <span class="recognition-guide-state is-access">${state.permitted ? '连接中' : '未开启'}</span>
          </div>
          <div class="recognition-guide-row">
            <span class="recognition-guide-icon is-background">${icon('gear')}</span>
            <div class="recognition-guide-copy"><h3>后台运行检查</h3><p>电池优化、自启动、最近任务加锁</p></div>
            <span class="recognition-guide-state">${state.permitted ? '连接后检查' : '授权后检查'}</span>
          </div>
        </section>
        <p id="setupMessage" class="setup-message recognition-guide-message" role="status">${esc(state.message)}</p>
        <div id="sandbox-demo-inline" hidden></div>
      </div>
      <footer class="recognition-guide-footer">
        <button type="button" class="recognition-guide-check" data-sandbox-demo>体验 10 秒无感记账</button>
        <button id="setup-check" type="button" class="recognition-guide-check" data-setup-action="check">检查权限</button>
        <button id="setup-primary" type="button" class="recognition-guide-open" data-setup-action="open" autofocus>${state.permitted ? '打开无障碍设置' : '去开启页面识别'}</button>
      </footer>
    </div>`,
  "permission-restricted": ({hero, state, hint, note, button}) => (`${hero('shield-halved','先解除系统限制','按当前系统提示解除开启限制')}<div class="restriction-steps">${[['进入77记账的应用信息','点击下方按钮前往'],[state.guide?.sdk>=33?'检查“允许受限设置”':'检查系统提示的权限限制','入口与选项以当前系统为准'],['按系统提示验证后返回','锁屏密码仅在系统页面输入']].map(([t,d],i)=>`<div><em>${i+1}</em><span><b>${t}</b><small>${d}</small></span></div>`).join('')}</div>${hint('restricted')}${note('没有此选项且未受限，可返回继续。')}${button('setup-primary','打开应用信息')}${button('setup-check','已处理，返回识别授权','check',true)}<p class="flow-tiny center">此项由你确认，应用无法自动检测解除结果</p>`
  ),
  "permission-background-detail": ({icon, hint, note, state, key, link}) => (`<div class="recent-task-art"><div class="recent-phone"><small>最近任务</small><div class="recent-app">${icon('book')}<b>77记账</b><span>保留后台运行</span></div><span class="recent-lock">${icon('lock')}</span></div></div>${hint('task_lock')}${note('此项无法自动检测。若已取消加锁，请标为待检查，再打开最近任务核对。')}${state.rows.find(r=>r.key===key)?.done?link('已取消设置，标为待检查','reset:'+key):''}`
  ),
  "permission-background-detail-2": ({icon, labels, key, state, hint, link}) => (`<div class="background-detail"><div class="background-symbol">${icon(labels[key][1])}</div><div>${key==='battery'?`<p>Android 电池优化：${state.batteryExempt?'已允许后台运行':'尚未允许后台运行'}</p>${hint('battery')}<button class="flow-back" data-setup-action="open:battery_oem">打开应用信息 ›</button><small>返回应用后自动更新；厂商省电策略仍需在系统中核对</small>`:`${hint('autostart')}<p>此项无法自动检测，当前开关以系统设置为准。</p><ol><li>打开系统设置，找到77记账</li><li>检查自启动开关；无此项可跳过</li><li>返回后确认本次检查</li></ol>${state.rows.find(r=>r.key===key)?.done?link('已取消设置，标为待检查','reset:'+key):''}`}</div></div>`
  ),
  "permission-background": ({key, state, labels, backgroundDetail, note, button, link}) => (`<div class="system-chips"><span>✓ 页面识别已开启</span><small>后台选项按需设置</small></div><div class="background-heading"><h2 id="setup-title">检查后台运行设置</h2><p>${key==='battery'?'电池状态由系统读取，返回应用后自动更新':key==='autostart'?'检查自启动，帮助更新或重启后恢复识别':'检查最近任务加锁，减少清理后台时被关闭'}</p></div><div class="background-accordion">${state.rows.map((r,i)=>`<section class="background-item ${r.key===key?'expanded':''}"><button class="background-toggle" data-setup-action="view:${r.key}" data-setup-step="${r.key}" aria-expanded="${r.key===key}"><em>${i+1}</em><b>${labels[r.key][0]}</b><span class="background-badge ${r.done?'confirmed':r.skipped?'skipped':''}">${r.key==='battery'?(r.done?'已允许':'待允许'):r.done?'上次已确认':r.skipped?'未确认':'待检查'}</span><span>${r.key===key?'⌃':'›'}</span></button>${r.key===key?backgroundDetail(r.key):''}</section>`).join('')}</div>${note(key==='battery'?'电池优化与厂商后台策略分别检查；暂时无法设置也可继续使用记账':key==='autostart'?'系统没有自启动开关时可以跳过；上次确认不代表当前仍已开启':'点击下方打开最近任务，按本机指引检查加锁选项')}${button('setup-primary',key==='battery'?(state.batteryExempt?'查看电池优化设置':'去允许后台运行'):key==='task_lock'?'打开最近任务':state.guide?.family==='xiaomi'?'打开自启动设置':'打开应用信息')}${button('setup-check',key==='battery'?(state.batteryExempt?'已允许，继续检查':'重新检查权限'):key==='task_lock'?'我已核对，完成检查':'我已核对，下一项','check',true)}${link('暂时跳过，继续','skip')}${state.next?'':link('返回设置汇总','back')}<p class="flow-tiny center">自启动和任务加锁由你确认，应用无法可靠读取其开关</p>`
  ),
  "permission-privilege": ({hero, state, esc, note, button, link}) => (`${hero('key','启用特权识别','使用 Shizuku 授权，无需开启系统无障碍')}<div class="system-target">当前状态：${esc(state.privilege?.state || '未知')}</div>${note(esc(state.privilege?.message || state.message || '请在 Shizuku 中授权 77记账'))}${button('setup-primary','授权 77记账','privilege:request')}${button('setup-secondary','打开 Shizuku','privilege:manager',true)}${link('暂时跳过，继续','skip')}`
  ),
  "permission-summary": ({hero, done, state, esc, icon, button}) => (`${hero(done?'check':'list-check',done?(state.enableAfter?esc(state.target)+'已开启':'运行设置已检查'):'设置已就绪',done?'识别成功直接记账，可随时编辑和删除':'确认后开启识别，已有共用配置无需重复设置')}<div class="recognition-summary"><div>${icon('file-lines')}<span>页面识别服务</span><b>${state.permitted?'已开启':'待开启'}</b></div><button class="background-summary" data-setup-action="view:battery" aria-label="检查后台运行设置">${icon('gear')}<span>后台运行设置</span><b class="${state.batteryExempt?'':'needs-check'}">${state.batteryExempt?'电池已允许':'电池待允许'}</b>${icon('chevron-right')}</button></div><p class="flow-tiny center">电池状态自动更新；自启动和任务加锁需手动核对</p><div class="flow-sample">${icon('mobile-screen-button')}<div><b>没有抓到？摇一摇补录</b><small>打开单笔账单详情，摇动手机补录。摇一摇可在我的页面单独开启。</small></div></div>${button('setup-check',done?'完成，返回我的':state.enableAfter?'开启'+esc(state.target):'完成检查','check')}`
  ),
  "permission-render": ({closeButton, state, esc, progress, restricted, accessibility, background, summary, privilege}) => (state.stage==='accessibility'?accessibility():closeButton+(state.guide?`<p id="setup-device" class="setup-device" data-device-family="${esc(state.guide.family)}">${esc(state.guide.device)}</p>`:'')+progress(['background','review','done'].includes(state.stage)?2:1)+(state.stage==='restricted'?restricted():state.stage==='privilege'?privilege():state.stage==='background'?background():summary())+`<p id="setupMessage" class="setup-message" role="status">${esc(state.message)}</p>`
  )
};
