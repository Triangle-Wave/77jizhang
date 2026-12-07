'use strict';

window.LedgerSupport = (() => {
  const CATEGORIES = [
    { value: 'recognition', label: '账单识别' },
    { value: 'sync_vip', label: '同步与会员' },
    { value: 'suggestion', label: '功能建议' },
    { value: 'other', label: '其他问题' },
  ];
  const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map(item => [item.value, item.label]));
  const STATUS_MAP = {
    open: '待处理',
    replied: '已回复',
    closed: '已结单',
  };

  const POLL_STATUS_MAP = {
    in_progress: '打磨中',
    planned: '规划中',
    shipped: '已上线',
  };
  const FALLBACK_POLLS = [
    {
      id: 'seed-1',
      code: 'bank-sms-local-parse',
      title: '银行动账短信与邮箱账单本机解析',
      summary: '纯端侧离线识别主流银行动账通知与月结账单，无需上传任何财务明细',
      status: 'in_progress',
      votesCount: 0,
      voted: false,
    },
    {
      id: 'seed-2',
      code: 'widget-soft-clay-skin',
      title: '奶油蜜桃桌面微件皮肤',
      summary: '为桌面快捷记账与今日安全可花微件换上马卡龙软陶配色与圆润质感',
      status: 'in_progress',
      votesCount: 0,
      voted: false,
    },
    {
      id: 'seed-3',
      code: 'shared-book-budget-sync',
      title: '共享账本联合月预算与提醒',
      summary: '支持双人或家庭共享账本独立绑定月度预算，实时协同掌控公共开支',
      status: 'planned',
      votesCount: 0,
      voted: false,
    },
    {
      id: 'seed-4',
      code: 'annual-clay-poster-theme',
      title: '年度回忆与人生账单主题信笺',
      summary: '提供多款可一键隐藏具体金额的年终纪念长图与软陶手账信纸模板',
      status: 'planned',
      votesCount: 0,
      voted: false,
    },
    {
      id: 'seed-5',
      code: 'milestone-vault-companion',
      title: '软陶里程碑勋章馆',
      summary: '零焦虑、只增不减的正向陪伴成就体系，记录每一段清醒自律的财务旅程',
      status: 'shipped',
      votesCount: 0,
      voted: false,
    },
  ];
  const LOCAL_INTENTS_STORAGE_KEY = 'ledger.coCreation.localIntents.v1';

  const state = {
    seq: 0,
    listReqId: '',
    detailReqId: '',
    createReqId: '',
    replyReqId: '',
    closeReqId: '',
    pollListReqId: '',
    pollVoteReqId: '',
    mode: 'general',
    activeTab: 'polls',
    pendingOpenAfterLogin: null,
    cloud: native?.cloudState ? JSON.parse(native.cloudState()) : null,
    unreadCount: 0,
    items: [],
    currentTicket: null,
    currentMessages: [],
    polls: FALLBACK_POLLS.map(p => ({ ...p })),
    pollsLoadedLive: false,
    pollsOfflineFallback: false,
    loadingPolls: false,
    votingPollId: '',
    guestNoticeVisible: false,
    loadingList: false,
    loadingDetail: false,
    submitting: false,
    error: '',
  };

  function isThemeTwo() {
    return Boolean(window.LedgerThemes?.isExtended?.());
  }

  function isSheetActive(prefix = 'support-') {
    const panel = $('sheet');
    return Boolean(panel?.open && (panel.dataset.sheetVariant || '').startsWith(prefix));
  }

  function readLocalPollIntents() {
    if (native?.localPollIntents) {
      try {
        const res = JSON.parse(native.localPollIntents());
        if (res?.ok && Array.isArray(res.codes)) return res.codes;
      } catch (_) {}
    }
    try {
      const raw = localStorage.getItem(LOCAL_INTENTS_STORAGE_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function toggleLocalPollIntentCode(code) {
    if (native?.toggleLocalPollIntent) {
      try {
        const res = JSON.parse(native.toggleLocalPollIntent(code));
        if (res?.ok) return { selected: Boolean(res.selected), codes: res.codes || [] };
      } catch (_) {}
    }
    const current = new Set(readLocalPollIntents());
    const selected = !current.has(code);
    if (selected) current.add(code); else current.delete(code);
    const next = Array.from(current);
    try { localStorage.setItem(LOCAL_INTENTS_STORAGE_KEY, JSON.stringify(next)); } catch (_) {}
    return { selected, codes: next };
  }

  function isVipUser() {
    if (window.LedgerVip?.isActive?.()) return true;
    return Boolean(state.cloud?.vipActive);
  }

  function formatStamp(iso) {
    if (!iso) return '';
    const dt = new Date(iso);
    if (!Number.isFinite(dt.getTime())) return '';
    return localTime(dt.getTime()).replace('T', ' ');
  }

  function renderEntryBadge() {
    const badge = $('profile-feedback-badge');
    if (!badge) return;
    const count = state.cloud?.loggedIn ? Number(state.unreadCount || 0) : 0;
    if (count > 0) {
      badge.hidden = false;
      badge.textContent = count > 99 ? '99+' : `${count} 条新回复`;
    } else {
      badge.hidden = true;
      badge.textContent = '';
    }
  }

  function readDiagnosticsObj() {
    if (!native?.supportDiagnostics) return null;
    try {
      return JSON.parse(native.supportDiagnostics());
    } catch (_) {
      return null;
    }
  }

  function readDiagnosticsPreview() {
    const diag = readDiagnosticsObj();
    if (!diag) return '';
    const parts = [
      `版本 ${diag.appVersion || '-'}`,
      `主题 ${diag.themeId || '-'}`,
      `API ${diag.sdkInt ?? '-'}`,
      `无障碍:${diag.accessibilityEnabled ? '开' : '关'}`,
      `省电白名单:${diag.batteryOptimizationIgnored ? '已设' : '未设'}`,
      `摇一摇:${diag.shakeEnabled ? '开' : '关'}`,
      diag.bookScope === 'custom' ? '自定义账本' : '日常账本',
    ];
    return parts.join(' · ');
  }

  function buildSelfCheckHtml(diag) {
    if (!diag) return '';
    const issues = [];
    if (!diag.accessibilityEnabled) issues.push('无障碍辅助尚未开启');
    if (!diag.batteryOptimizationIgnored) issues.push('电池后台白名单未放行');
    if (!issues.length) {
      return '<p class="support-diag-ok"><i class="fa-solid fa-circle-check" aria-hidden="true"></i><span>识别环境自检正常（无障碍与后台保活已就绪）</span></p>';
    }
    return `
      <div class="support-self-check-card" role="status">
        <div class="support-self-check-copy">
          <strong>发现可能影响自动记账的权限状态</strong>
          <small>${escapeText(issues.join(' · '))}。建议先一键修复再测试，90% 的漏记问题可直接恢复。</small>
        </div>
        <button type="button" class="support-repair-btn" id="support-repair-capture-btn">一键修复</button>
      </div>
    `;
  }

  function buildFaqHtml() {
    return `
      <div class="support-faq-card" aria-label="常见问题自助排查">
        <strong class="support-faq-title">常见问题自助排查</strong>
        <details class="support-faq-item">
          <summary>为什么锁屏或切换后台后没有自动记账？</summary>
          <p>Android 省电策略会回收无障碍服务。请点上方「一键修复」将 77 记账加入电池优化白名单，并在多任务界面锁定应用。</p>
        </details>
        <details class="support-faq-item">
          <summary>如何导入微信、支付宝或钱迹历史账单？</summary>
          <p>前往「我的 → 账单与备份 → 导入账单」，直接选择官方导出的 .xlsx/.csv 或钱迹/一木/鲨鱼表格，支持自定义列映射与自动去重。</p>
        </details>
        <details class="support-faq-item">
          <summary>不登录云端账号，换手机怎么防止账单丢失？</summary>
          <p>在「账单与备份 → 本地自动备份守护」选定手机文件夹开启每周/每日自动备份，系统会滚动保留最近 5 份完整 ZIP。</p>
        </details>
      </div>
    `;
  }

  function showLoginPrompt(mode) {
    const title = mode === 'vip' ? '专属客服' : '帮助与反馈';
    showSheet(title, `
      <div class="support-sheet">
        <p class="sheet-copy">登录账号后即可提交问题反馈、查看工单处理进度并接收客服回复提醒；VIP 会员提问将自动进入优先响应队列。</p>
        <div class="sheet-actions">
          <button type="button" id="support-login-cancel">稍后再说</button>
          <button type="button" class="primary" id="support-login-go">去登录 / 注册</button>
        </div>
      </div>
    `, 'support-auth');
    $('support-login-cancel').onclick = () => closeSheet();
    $('support-login-go').onclick = () => {
      state.pendingOpenAfterLogin = mode;
      closeSheet(false);
      window.CloudAccount?.show?.();
    };
  }

  function buildLabTabsHtml() {
    if (!isThemeTwo()) return '';
    const unreadDot = state.cloud?.loggedIn && state.unreadCount > 0
      ? `<span class="t2-lab-tab-dot">${state.unreadCount > 99 ? '99+' : state.unreadCount}</span>`
      : '';
    return `
      <div class="t2-lab-tabs" role="tablist" aria-label="77共创实验室切换">
        <button type="button" class="t2-lab-tab" role="tab" data-lab-tab="polls" aria-selected="${state.activeTab === 'polls' ? 'true' : 'false'}">
          <span>共创投票</span>
        </button>
        <button type="button" class="t2-lab-tab" role="tab" data-lab-tab="feedback" aria-selected="${state.activeTab === 'feedback' ? 'true' : 'false'}">
          <span>意见反馈</span>${unreadDot}
        </button>
      </div>
    `;
  }

  function bindLabTabs() {
    $('sheet-content')?.querySelectorAll('[data-lab-tab]').forEach(btn => {
      btn.onclick = () => {
        const next = btn.dataset.labTab === 'feedback' ? 'feedback' : 'polls';
        if (next === state.activeTab) return;
        state.activeTab = next;
        if (next === 'polls') openPollsTab();
        else openFeedbackTab();
      };
    });
  }

  function renderPollsSheet() {
    const loggedIn = Boolean(state.cloud?.loggedIn);
    const localIntents = readLocalPollIntents();
    const list = (state.polls && state.polls.length ? state.polls : FALLBACK_POLLS);

    const loginBannerHtml = !loggedIn
      ? `
        <div class="t2-lab-login-banner" role="status">
          <span>${state.guestNoticeVisible
            ? '已暂存你的偏好！登录同步账号即可投出正式票并点亮「早期共建者」徽章。'
            : '当前为离线浏览 · 登录同步账号即可投出正式票并点亮「早期共建者」徽章。'}</span>
          <button type="button" class="t2-lab-login-btn" id="t2-lab-go-login">去登录同步</button>
        </div>`
      : (state.pollsOfflineFallback
        ? `<div class="t2-lab-login-banner"><span>当前离线展示内置候选清单，联网后将自动与云端社区票数同步。</span><button type="button" class="t2-lab-login-btn" id="t2-lab-retry-polls">刷新票数</button></div>`
        : '');

    const cardsHtml = list.map(poll => {
      const statusKey = poll.status in POLL_STATUS_MAP ? poll.status : 'planned';
      const statusLabel = POLL_STATUS_MAP[statusKey];
      const isShipped = statusKey === 'shipped';
      const isLocalSelected = !loggedIn && localIntents.includes(poll.code);
      const serverVoted = Boolean(poll.votedByMe ?? poll.voted);
      const isVoted = loggedIn ? serverVoted : isLocalSelected;
      const heatCount = Number(poll.votesCount || 0) + (!loggedIn && isLocalSelected && !serverVoted ? 1 : 0);
      const busy = state.votingPollId && state.votingPollId === poll.id;

      const btnLabel = isShipped
        ? '已上线 ✓'
        : busy
          ? '投票中…'
          : isVoted
            ? '已期待 ✓'
            : '期待 +1';

      return `
        <article class="t2-lab-poll-card">
          <div class="t2-lab-poll-top">
            <span class="t2-lab-status-pill is-${statusKey}">${statusLabel}</span>
          </div>
          <h3 class="t2-lab-poll-title">${escapeText(poll.title)}</h3>
          <p class="t2-lab-poll-summary">${escapeText(poll.summary)}</p>
          <div class="t2-lab-poll-foot">
            <span class="t2-lab-heat">${heatCount} 位记账伙伴期待</span>
            <button type="button"
              class="t2-lab-vote-btn${isShipped ? ' is-shipped' : isVoted ? ' is-voted' : ''}"
              data-poll-id="${escapeText(poll.id)}"
              data-poll-code="${escapeText(poll.code)}"
              ${isShipped || busy ? 'disabled' : ''}>
              ${btnLabel}
            </button>
          </div>
        </article>
      `;
    }).join('');

    showSheet('77共创实验室', `
      <div class="support-sheet">
        ${buildLabTabsHtml()}
        <p class="t2-lab-intro"><span>不画空饼，每一条候选特性都来自真实需求；首次投出正式票或提交反馈即刻点亮「早期共建者」徽章。</span></p>
        ${loginBannerHtml}
        <div class="t2-lab-polls">${cardsHtml}</div>
      </div>
    `, 'support-polls');

    bindLabTabs();
    const goLoginBtn = $('t2-lab-go-login');
    if (goLoginBtn) {
      goLoginBtn.onclick = () => {
        state.pendingOpenAfterLogin = 'polls';
        closeSheet(false);
        window.CloudAccount?.show?.();
      };
    }
    const retryPollsBtn = $('t2-lab-retry-polls');
    if (retryPollsBtn) {
      retryPollsBtn.onclick = () => fetchPolls();
    }

    $('sheet-content')?.querySelectorAll('[data-poll-code]').forEach(btn => {
      btn.onclick = () => {
        if (btn.disabled) return;
        const pollId = btn.dataset.pollId;
        const code = btn.dataset.pollCode;
        if (!loggedIn || !native?.toggleFeaturePollVote || state.pollsOfflineFallback || String(pollId).startsWith('seed-')) {
          const toggled = toggleLocalPollIntentCode(code);
          state.guestNoticeVisible = true;
          renderPollsSheet();
          if (toggled.selected) {
            notify('登录同步账号即可投出正式票并点亮『早期共建者』徽章');
          } else {
            notify('已取消本地期待意向');
          }
          return;
        }
        state.votingPollId = pollId;
        renderPollsSheet();
        state.pollVoteReqId = `${performance.timeOrigin}:${++state.seq}`;
        try {
          const res = JSON.parse(native.toggleFeaturePollVote(state.pollVoteReqId, JSON.stringify({ pollId })));
          if (!res?.ok) {
            state.votingPollId = '';
            renderPollsSheet();
            notify(res?.error || '投票操作失败，请重试');
          }
        } catch (_) {
          state.votingPollId = '';
          renderPollsSheet();
          notify('投票请求发起失败');
        }
      };
    });
  }

  function fetchPolls() {
    renderPollsSheet();
    if (!native?.listFeaturePolls) return;
    state.loadingPolls = true;
    state.pollListReqId = `${performance.timeOrigin}:${++state.seq}`;
    native.listFeaturePolls(state.pollListReqId);
  }

  function openPollsTab() {
    state.activeTab = 'polls';
    fetchPolls();
  }

  function renderGuestFeedbackSheet() {
    const diagHtml = buildSelfCheckHtml(readDiagnosticsObj());
    const faqHtml = buildFaqHtml();
    showSheet('77共创实验室', `
      <div class="support-sheet">
        ${buildLabTabsHtml()}
        <div class="t2-lab-login-banner">
          <span>登录同步账号后可提交追踪工单、接收回复提醒，并在首次反馈后即刻点亮「早期共建者」徽章。</span>
          <button type="button" class="t2-lab-login-btn" id="support-login-go">去登录 / 注册</button>
        </div>
        ${diagHtml}
        ${faqHtml}
      </div>
    `, 'support-auth');

    bindLabTabs();
    const repairBtn = $('support-repair-capture-btn');
    if (repairBtn) {
      repairBtn.onclick = () => {
        try { native?.repairCapture?.(); } catch (_) {}
      };
    }
    const loginGo = $('support-login-go');
    if (loginGo) {
      loginGo.onclick = () => {
        state.pendingOpenAfterLogin = 'feedback';
        closeSheet(false);
        window.CloudAccount?.show?.();
      };
    }
  }

  function renderListSheet() {
    if (!state.cloud?.loggedIn && isThemeTwo()) {
      renderGuestFeedbackSheet();
      return;
    }
    const vip = isVipUser();
    const openCount = state.items.filter(item => item.status !== 'closed').length;
    const reachedCap = openCount >= 5;
    const banner = vip
      ? '<p class="support-vip-banner"><i class="fa-solid fa-crown" aria-hidden="true"></i><span>VIP 专属通道已开启 · 工单自动置顶优先响应</span></p>'
      : '<p class="support-calm-note">遇到识别疑问、同步问题或功能建议可随时留言，首次提交还将点亮「早期共建者」徽章。</p>';

    let bodyHtml = '';
    if (state.loadingList) {
      bodyHtml = '<p class="support-empty" role="status">正在加载反馈记录…</p>';
    } else if (state.error) {
      bodyHtml = `
        <div class="support-empty" role="alert">
          <p>${escapeText(state.error)}</p>
          <button type="button" id="support-retry-list">重试</button>
        </div>
      `;
    } else if (!state.items.length) {
      bodyHtml = '<p class="support-empty">暂无反馈记录，点击上方按钮即可提交咨询或建议。</p>';
    } else {
      const rows = state.items.map(item => {
        const statusKey = item.status in STATUS_MAP ? item.status : 'open';
        return `
          <button type="button" class="support-ticket-item" data-support-ticket="${escapeText(item.id)}">
            <span class="support-ticket-top">
              <span class="support-pill">${escapeText(CATEGORY_MAP[item.category] || '其他')}</span>
              ${item.vipPriority ? '<span class="support-pill support-pill-vip">VIP 优先</span>' : ''}
              ${item.unreadByUser ? '<span class="support-pill support-pill-unread">新回复</span>' : ''}
              <span class="support-pill support-pill-status-${statusKey}">${STATUS_MAP[statusKey]}</span>
            </span>
            <strong class="support-ticket-subject">${escapeText(item.subject)}</strong>
            ${item.lastPreview ? `<span class="support-ticket-preview">${escapeText(item.lastPreview)}</span>` : ''}
            <span class="support-ticket-meta">更新于 ${escapeText(formatStamp(item.updatedAt))} · ${Number(item.messageCount || 1)} 条对话</span>
          </button>
        `;
      }).join('');
      bodyHtml = `<div class="support-ticket-list" role="list">${rows}</div>`;
    }

    const title = isThemeTwo()
      ? '77共创实验室'
      : (state.mode === 'vip' || vip ? '专属客服与反馈' : '帮助与反馈');
    const diagHtml = buildSelfCheckHtml(readDiagnosticsObj());
    const faqHtml = buildFaqHtml();
    showSheet(title, `
      <div class="support-sheet">
        ${buildLabTabsHtml()}
        ${banner}
        ${diagHtml}
        ${faqHtml}
        <button type="button" class="primary support-new-btn" id="support-new-btn" ${reachedCap ? 'disabled' : ''}>
          <span>${reachedCap ? '未结单工单已满 5 条（请在下方追问或结单）' : (vip ? '＋ 发起 VIP 专属咨询 / 反馈' : '＋ 提交新反馈 / 建议')}</span>
        </button>
        ${bodyHtml}
      </div>
    `, 'support-list');

    bindLabTabs();
    const repairBtn = $('support-repair-capture-btn');
    if (repairBtn) {
      repairBtn.onclick = () => {
        try { native?.repairCapture?.(); } catch (_) {}
      };
    }
    const newBtn = $('support-new-btn');
    if (newBtn && !reachedCap) {
      newBtn.onclick = () => renderCreateSheet();
    }
    const retryBtn = $('support-retry-list');
    if (retryBtn) {
      retryBtn.onclick = () => fetchList();
    }
    $('sheet-content').querySelectorAll('[data-support-ticket]').forEach(btn => {
      btn.onclick = () => openTicketDetail(btn.dataset.supportTicket);
    });
  }

  function renderCreateSheet() {
    const vip = isVipUser();
    const defaultCategory = state.mode === 'vip' ? 'sync_vip' : 'recognition';
    const options = CATEGORIES.map(item =>
      `<option value="${item.value}"${item.value === defaultCategory ? ' selected' : ''}>${item.label}</option>`
    ).join('');
    const diagPreview = readDiagnosticsPreview();
    const diagAlert = buildSelfCheckHtml(readDiagnosticsObj());

    showSheet(vip ? '发起 VIP 专属咨询' : '提交问题反馈', `
      <form id="support-create-form" class="support-sheet support-form" novalidate>
        ${vip ? '<p class="support-vip-banner"><i class="fa-solid fa-crown" aria-hidden="true"></i><span>VIP 优先响应标识将随工单自动附带</span></p>' : ''}
        ${diagAlert}
        <label class="support-field-label" for="support-category">问题分类</label>
        <select class="support-select" id="support-category">${options}</select>
        <label class="support-field-label" for="support-subject">问题标题（2 至 80 字）</label>
        <input class="month-input" id="support-subject" type="text" maxlength="80" autocomplete="off"
          placeholder="如：某类支付成功页未触发识别 / 同步咨询" required/>
        <label class="support-field-label" for="support-body">详细说明（1 至 1000 字）</label>
        <textarea class="support-textarea" id="support-body" maxlength="1000"
          placeholder="请描述具体现象或建议。为保护隐私，请勿输入密码或个人敏感信息…" required></textarea>
        <div class="support-diag-box">
          <label class="support-diag-check" for="support-include-diag">
            <input type="checkbox" id="support-include-diag" checked/>
            <span>附带脱敏环境摘要（仅含版本号、主题、系统 API 与权限开关，绝不上传账单文本、商户或截图）</span>
          </label>
          ${diagPreview ? `<p class="support-diag-preview" id="support-diag-preview">${escapeText(diagPreview)}</p>` : ''}
        </div>
        <p class="account-field-error" id="support-create-error" role="alert"></p>
        <div class="sheet-actions">
          <button type="button" id="support-create-back">返回列表</button>
          <button type="submit" class="primary" id="support-create-submit">提交工单</button>
        </div>
      </form>
    `, 'support-create');

    const catEl = $('support-category');
    const subEl = $('support-subject');
    const bodyEl = $('support-body');
    const diagCheck = $('support-include-diag');
    const diagText = $('support-diag-preview');
    const errEl = $('support-create-error');
    const backBtn = $('support-create-back');
    const submitBtn = $('support-create-submit');
    if ($('support-repair-capture-btn')) {
      $('support-repair-capture-btn').onclick = () => {
        try { native?.repairCapture?.(); } catch (_) {}
      };
    }

    if (diagCheck && diagText) {
      diagCheck.onchange = () => {
        diagText.hidden = !diagCheck.checked;
      };
    }

    backBtn.onclick = () => {
      if (!state.submitting) renderListSheet();
    };

    $('support-create-form').onsubmit = event => {
      event.preventDefault();
      if (state.submitting) return;
      const subject = subEl.value.trim();
      const body = bodyEl.value.trim();
      if (subject.length < 2 || subject.length > 80) {
        errEl.textContent = '标题需为 2 至 80 个字符';
        subEl.focus();
        return;
      }
      if (!body || body.length > 1000) {
        errEl.textContent = '详细说明需为 1 至 1000 个字符';
        bodyEl.focus();
        return;
      }
      errEl.textContent = '';
      state.submitting = true;
      submitBtn.disabled = true;
      submitBtn.textContent = '提交中…';
      backBtn.disabled = true;
      state.createReqId = `${performance.timeOrigin}:${++state.seq}`;
      const callRes = JSON.parse(native.createSupportTicket(
        state.createReqId,
        JSON.stringify({
          category: catEl.value,
          subject,
          body,
          includeDiagnostics: Boolean(diagCheck?.checked),
        }),
      ));
      if (!callRes.ok) {
        state.submitting = false;
        submitBtn.disabled = false;
        submitBtn.textContent = '提交工单';
        backBtn.disabled = false;
        errEl.textContent = callRes.error || '提交失败，请重试';
      }
    };

    requestAnimationFrame(() => subEl?.focus({ preventScroll: true }));
  }

  function renderDetailSheet() {
    const ticket = state.currentTicket;
    if (state.loadingDetail || !ticket) {
      showSheet('工单详情', `
        <div class="support-sheet">
          <p class="support-empty" role="status">${state.error ? escapeText(state.error) : '正在加载对话记录…'}</p>
          <div class="sheet-actions">
            <button type="button" id="support-detail-back">返回列表</button>
          </div>
        </div>
      `, 'support-detail');
      $('support-detail-back').onclick = () => fetchList();
      return;
    }

    const statusKey = ticket.status in STATUS_MAP ? ticket.status : 'open';
    const messagesHtml = state.currentMessages.map(msg => {
      const isAdmin = msg.senderRole === 'admin';
      return `
        <article class="support-msg${isAdmin ? ' is-admin' : ''}">
          <div class="support-msg-meta">
            <span class="support-msg-role">${isAdmin ? '专属客服回复' : '我的留言'}</span>
            <span>${escapeText(formatStamp(msg.createdAt))}</span>
          </div>
          <p class="support-msg-body">${escapeText(msg.body)}</p>
        </article>
      `;
    }).join('');

    const replyControls = ticket.status === 'closed'
      ? `
        <p class="support-closed-tip">该工单已结单。如有其他问题，可返回列表新建反馈。</p>
        <div class="sheet-actions">
          <button type="button" class="primary" id="support-detail-back">返回工单列表</button>
        </div>
      `
      : `
        <form id="support-reply-form" class="support-form" novalidate>
          <label class="support-field-label" for="support-reply-body">补充说明 / 继续追问</label>
          <textarea class="support-textarea" id="support-reply-body" maxlength="1000"
            placeholder="输入补充信息发送给客服…" required></textarea>
          <p class="account-field-error" id="support-detail-error" role="alert"></p>
          <div class="sheet-actions support-detail-actions">
            <button type="button" id="support-detail-back">返回列表</button>
            <button type="button" id="support-close-btn">已解决·结单</button>
            <button type="submit" class="primary" id="support-reply-submit">发送追问</button>
          </div>
        </form>
      `;

    showSheet('工单详情', `
      <div class="support-sheet">
        <div class="support-detail-head">
          <div class="support-ticket-top">
            <span class="support-pill">${escapeText(CATEGORY_MAP[ticket.category] || '其他')}</span>
            ${ticket.vipPriority ? '<span class="support-pill support-pill-vip">VIP 优先响应</span>' : ''}
            <span class="support-pill support-pill-status-${statusKey}">${STATUS_MAP[statusKey]}</span>
          </div>
          <h3 class="support-detail-title">${escapeText(ticket.subject)}</h3>
        </div>
        <div class="support-messages" id="support-messages-box">${messagesHtml}</div>
        ${replyControls}
      </div>
    `, 'support-detail');

    const msgBox = $('support-messages-box');
    if (msgBox) msgBox.scrollTop = msgBox.scrollHeight;

    $('support-detail-back').onclick = () => {
      if (!state.submitting) fetchList();
    };

    const closeBtn = $('support-close-btn');
    if (closeBtn) {
      closeBtn.onclick = () => {
        if (state.submitting) return;
        state.submitting = true;
        closeBtn.disabled = true;
        closeBtn.textContent = '结单中…';
        const submitBtn = $('support-reply-submit');
        const backBtn = $('support-detail-back');
        if (submitBtn) submitBtn.disabled = true;
        if (backBtn) backBtn.disabled = true;
        state.closeReqId = `${performance.timeOrigin}:${++state.seq}`;
        native.closeSupportTicket(state.closeReqId, ticket.id);
      };
    }

    const replyForm = $('support-reply-form');
    if (replyForm) {
      replyForm.onsubmit = event => {
        event.preventDefault();
        if (state.submitting) return;
        const bodyEl = $('support-reply-body');
        const errEl = $('support-detail-error');
        const submitBtn = $('support-reply-submit');
        const backBtn = $('support-detail-back');
        const body = bodyEl.value.trim();
        if (!body || body.length > 1000) {
          errEl.textContent = '请输入 1 至 1000 字的补充说明';
          bodyEl.focus();
          return;
        }
        errEl.textContent = '';
        state.submitting = true;
        submitBtn.disabled = true;
        submitBtn.textContent = '发送中…';
        if (closeBtn) closeBtn.disabled = true;
        if (backBtn) backBtn.disabled = true;
        state.replyReqId = `${performance.timeOrigin}:${++state.seq}`;
        const callRes = JSON.parse(native.replySupportTicket(
          state.replyReqId,
          JSON.stringify({ ticketId: ticket.id, body }),
        ));
        if (!callRes.ok) {
          state.submitting = false;
          submitBtn.disabled = false;
          submitBtn.textContent = '发送追问';
          if (closeBtn) closeBtn.disabled = false;
          if (backBtn) backBtn.disabled = false;
          errEl.textContent = callRes.error || '发送失败，请重试';
        }
      };
    }
  }

  function fetchList() {
    if (!native?.listSupportTickets) return;
    state.loadingList = true;
    state.error = '';
    state.listReqId = `${performance.timeOrigin}:${++state.seq}`;
    renderListSheet();
    native.listSupportTickets(state.listReqId);
  }

  function openTicketDetail(ticketId) {
    if (!native?.getSupportTicket || !ticketId) return;
    state.loadingDetail = true;
    state.error = '';
    state.currentTicket = null;
    state.currentMessages = [];
    state.detailReqId = `${performance.timeOrigin}:${++state.seq}`;
    renderDetailSheet();
    native.getSupportTicket(state.detailReqId, ticketId);
  }

  function openFeedbackTab() {
    state.activeTab = 'feedback';
    if (!state.cloud?.loggedIn) {
      renderGuestFeedbackSheet();
      return;
    }
    fetchList();
  }

  function syncAndFetch() {
    if (native?.cloudState) {
      try {
        state.cloud = JSON.parse(native.cloudState());
      } catch (_) {}
    }
    if (native?.listFeaturePolls) {
      state.loadingPolls = true;
      state.pollListReqId = `${performance.timeOrigin}:${++state.seq}`;
      native.listFeaturePolls(state.pollListReqId);
    }
    if (state.cloud?.loggedIn && native?.listSupportTickets) {
      state.loadingList = true;
      state.error = '';
      state.listReqId = `${performance.timeOrigin}:${++state.seq}`;
      native.listSupportTickets(state.listReqId);
    }
  }

  function fetchTickets() {
    if (!native?.listSupportTickets || !state.cloud?.loggedIn) return;
    state.loadingList = true;
    state.error = '';
    state.listReqId = `${performance.timeOrigin}:${++state.seq}`;
    window.ThemeTwoHelpFeedback?.onSupportUpdated?.('loadingList');
    native.listSupportTickets(state.listReqId);
  }

  function fetchTicketDetail(ticketId) {
    if (!native?.getSupportTicket || !ticketId) return;
    state.loadingDetail = true;
    state.error = '';
    state.currentTicket = null;
    state.currentMessages = [];
    state.detailReqId = `${performance.timeOrigin}:${++state.seq}`;
    native.getSupportTicket(state.detailReqId, ticketId);
  }

  function submitNewTicket(payload) {
    if (!native?.createSupportTicket || state.submitting) return;
    state.submitting = true;
    state.createReqId = `${performance.timeOrigin}:${++state.seq}`;
    try {
      const callRes = JSON.parse(native.createSupportTicket(
        state.createReqId,
        JSON.stringify({
          category: payload.category || 'recognition',
          subject: payload.subject || '',
          body: payload.body || '',
          includeDiagnostics: Boolean(payload.includeDiagnostics),
        }),
      ));
      if (!callRes?.ok) {
        state.submitting = false;
        window.ThemeTwoHelpFeedback?.onSupportUpdated?.('createError', { error: callRes?.error || '提交失败，请重试' });
      }
    } catch (_) {
      state.submitting = false;
      window.ThemeTwoHelpFeedback?.onSupportUpdated?.('createError', { error: '提交请求发起失败' });
    }
  }

  function submitTicketReply(ticketId, body) {
    if (!native?.replySupportTicket || state.submitting || !ticketId) return;
    state.submitting = true;
    state.replyReqId = `${performance.timeOrigin}:${++state.seq}`;
    try {
      const callRes = JSON.parse(native.replySupportTicket(
        state.replyReqId,
        JSON.stringify({ ticketId, body }),
      ));
      if (!callRes?.ok) {
        state.submitting = false;
        window.ThemeTwoHelpFeedback?.onSupportUpdated?.('replyError', { error: callRes?.error || '发送失败，请重试' });
      }
    } catch (_) {
      state.submitting = false;
      window.ThemeTwoHelpFeedback?.onSupportUpdated?.('replyError', { error: '发送请求发起失败' });
    }
  }

  function closeTicketById(ticketId) {
    if (!native?.closeSupportTicket || state.submitting || !ticketId) return;
    state.submitting = true;
    state.closeReqId = `${performance.timeOrigin}:${++state.seq}`;
    native.closeSupportTicket(state.closeReqId, ticketId);
  }

  function votePoll(pollId, code) {
    const loggedIn = Boolean(state.cloud?.loggedIn);
    if (!loggedIn || !native?.toggleFeaturePollVote || state.pollsOfflineFallback || String(pollId).startsWith('seed-')) {
      const toggled = toggleLocalPollIntentCode(code);
      state.guestNoticeVisible = true;
      window.ThemeTwoHelpFeedback?.onSupportUpdated?.('pollLocalToggled');
      if (toggled.selected) {
        notify('已暂存期待偏好！登录同步账号即可计入正式票并点亮『早期共建者』徽章');
      } else {
        notify('已取消本地期待意向');
      }
      return;
    }
    state.votingPollId = pollId;
    window.ThemeTwoHelpFeedback?.onSupportUpdated?.('pollVoting');
    state.pollVoteReqId = `${performance.timeOrigin}:${++state.seq}`;
    try {
      const res = JSON.parse(native.toggleFeaturePollVote(state.pollVoteReqId, JSON.stringify({ pollId })));
      if (!res?.ok) {
        state.votingPollId = '';
        window.ThemeTwoHelpFeedback?.onSupportUpdated?.('pollVoteError');
        notify(res?.error || '投票操作失败，请重试');
      }
    } catch (_) {
      state.votingPollId = '';
      window.ThemeTwoHelpFeedback?.onSupportUpdated?.('pollVoteError');
      notify('投票请求发起失败');
    }
  }

  function requestLoginThenOpen(targetMode = 'general') {
    state.pendingOpenAfterLogin = targetMode;
    closeSheet(false);
    window.CloudAccount?.show?.();
  }

  function _internalState() {
    return {
      loggedIn: Boolean(state.cloud?.loggedIn),
      vip: isVipUser(),
      unreadCount: state.cloud?.loggedIn ? Number(state.unreadCount || 0) : 0,
      items: state.items,
      loadingList: state.loadingList,
      error: state.error,
      polls: state.polls && state.polls.length ? state.polls : FALLBACK_POLLS,
      localIntents: readLocalPollIntents(),
      votingPollId: state.votingPollId,
      currentTicket: state.currentTicket,
      currentMessages: state.currentMessages,
      loadingDetail: state.loadingDetail,
      submitting: state.submitting,
    };
  }

  function open(mode = 'general') {
    if (native?.cloudState) {
      try {
        state.cloud = JSON.parse(native.cloudState());
      } catch (_) {}
    }

    if (isThemeTwo() && window.ThemeTwoHelpFeedback && document.getElementById('help-feedback')) {
      state.mode = mode === 'vip' ? 'vip' : 'general';
      window.ThemeTwoHelpFeedback.open({ mode });
      return;
    }

    if (isThemeTwo()) {
      state.mode = mode === 'vip' ? 'vip' : 'general';
      if (mode === 'vip' || mode === 'feedback') {
        openFeedbackTab();
      } else {
        openPollsTab();
      }
      return;
    }

    state.mode = mode === 'vip' ? 'vip' : 'general';
    if (!native?.listSupportTickets) {
      notify('请在 Android 应用中使用帮助与反馈');
      return;
    }
    if (!state.cloud?.loggedIn) {
      showLoginPrompt(state.mode);
      return;
    }
    fetchList();
  }

  function onPollResult(result) {
    if (!result) return;
    if (result.action === 'list' && result.requestId === state.pollListReqId) {
      state.loadingPolls = false;
      if (result.ok && Array.isArray(result.items)) {
        state.polls = result.items;
        state.pollsLoadedLive = true;
        state.pollsOfflineFallback = false;
      } else {
        state.pollsOfflineFallback = true;
      }
      if (isSheetActive('support-polls')) renderPollsSheet();
      window.ThemeTwoHelpFeedback?.onSupportUpdated?.('pollsLoaded');
      return;
    }

    if (result.action === 'vote' && result.requestId === state.pollVoteReqId) {
      state.votingPollId = '';
      if (!result.ok) {
        if (isSheetActive('support-polls')) renderPollsSheet();
        window.ThemeTwoHelpFeedback?.onSupportUpdated?.('pollVoteError');
        notify(result.error || '投票失败，请稍后重试');
        return;
      }
      const target = state.polls.find(p => p.id === result.pollId || p.code === result.code);
      if (target) {
        target.voted = Boolean(result.voted);
        target.votedByMe = Boolean(result.voted);
        if (typeof result.votesCount === 'number') target.votesCount = result.votesCount;
      }
      if (isSheetActive('support-polls')) renderPollsSheet();
      window.ThemeTwoHelpFeedback?.onSupportUpdated?.('pollVoted');
      notify(result.voted ? '已投出期待 +1，感谢共建同行' : '已取消期待投票');
      if (result.newlyUnlockedMilestone) {
        window.ThemeTwoMilestones?.presentNewlyUnlocked?.([result.newlyUnlockedMilestone]);
      }
    }
  }

  function onResult(result) {
    if (!result) return;
    if (result.action === 'list' && result.requestId === state.listReqId) {
      state.loadingList = false;
      if (result.ok) {
        state.unreadCount = Number(result.unreadCount || 0);
        state.items = Array.isArray(result.items) ? result.items : [];
        state.error = '';
        renderEntryBadge();
      } else {
        state.error = result.error || '无法加载反馈记录';
      }
      if (isSheetActive('support-list')) renderListSheet();
      window.ThemeTwoHelpFeedback?.onSupportUpdated?.('ticketsLoaded');
      return;
    }

    if (result.action === 'get' && result.requestId === state.detailReqId) {
      state.loadingDetail = false;
      if (result.ok) {
        const prevItem = state.items.find(i => i.id === result.ticket?.id);
        if (prevItem && prevItem.unreadByUser) {
          prevItem.unreadByUser = false;
          state.unreadCount = Math.max(0, state.unreadCount - 1);
          renderEntryBadge();
        }
        state.currentTicket = result.ticket;
        state.currentMessages = Array.isArray(result.messages) ? result.messages : [];
        state.error = '';
      } else {
        state.error = result.error || '无法加载工单详情';
      }
      if (isSheetActive('support-detail')) renderDetailSheet();
      window.ThemeTwoHelpFeedback?.onSupportUpdated?.('ticketDetailLoaded');
      return;
    }

    if (result.action === 'create' && result.requestId === state.createReqId) {
      state.submitting = false;
      if (!result.ok) {
        if (isThemeTwo() && document.getElementById('help-feedback')) {
          window.ThemeTwoHelpFeedback?.onSupportUpdated?.('createError', { error: result.error || '提交失败，请稍后重试' });
          return;
        }
        const errEl = $('support-create-error');
        const submitBtn = $('support-create-submit');
        const backBtn = $('support-create-back');
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = '提交工单'; }
        if (backBtn) backBtn.disabled = false;
        if (errEl) errEl.textContent = result.error || '提交失败，请稍后重试';
        else notify(result.error || '提交失败');
        return;
      }
      state.currentTicket = result.ticket;
      state.currentMessages = Array.isArray(result.messages) ? result.messages : [];
      state.loadingDetail = false;
      if (result.ticket) {
        state.items = [result.ticket, ...state.items.filter(i => i.id !== result.ticket.id)];
      }
      if (isThemeTwo() && document.getElementById('support-ticket-detail')) {
        window.ThemeTwoHelpFeedback?.onSupportUpdated?.('ticketCreated', result);
      } else {
        renderDetailSheet();
      }
      notify('反馈已提交，感谢支持');
      if (result.newlyUnlockedMilestone) {
        window.ThemeTwoMilestones?.presentNewlyUnlocked?.([result.newlyUnlockedMilestone]);
      }
      return;
    }

    if (result.action === 'reply' && result.requestId === state.replyReqId) {
      state.submitting = false;
      if (!result.ok) {
        if (isThemeTwo() && document.getElementById('support-ticket-detail')) {
          window.ThemeTwoHelpFeedback?.onSupportUpdated?.('replyError', { error: result.error || '发送失败，请重试' });
          return;
        }
        const errEl = $('support-detail-error');
        const submitBtn = $('support-reply-submit');
        const closeBtn = $('support-close-btn');
        const backBtn = $('support-detail-back');
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = '发送追问'; }
        if (closeBtn) closeBtn.disabled = false;
        if (backBtn) backBtn.disabled = false;
        if (errEl) errEl.textContent = result.error || '发送失败，请重试';
        else notify(result.error || '发送失败');
        return;
      }
      state.currentTicket = result.ticket;
      state.currentMessages = Array.isArray(result.messages) ? result.messages : [];
      if (isThemeTwo() && document.getElementById('support-ticket-detail')) {
        window.ThemeTwoHelpFeedback?.onSupportUpdated?.('ticketReplied');
      } else {
        renderDetailSheet();
      }
      notify('补充说明已发送');
      return;
    }

    if (result.action === 'close' && result.requestId === state.closeReqId) {
      state.submitting = false;
      if (!result.ok) {
        if (isThemeTwo() && document.getElementById('support-ticket-detail')) {
          window.ThemeTwoHelpFeedback?.onSupportUpdated?.('closeError', { error: result.error || '结单失败' });
          return;
        }
        const errEl = $('support-detail-error');
        const closeBtn = $('support-close-btn');
        const submitBtn = $('support-reply-submit');
        const backBtn = $('support-detail-back');
        if (closeBtn) { closeBtn.disabled = false; closeBtn.textContent = '已解决·结单'; }
        if (submitBtn) submitBtn.disabled = false;
        if (backBtn) backBtn.disabled = false;
        if (errEl) errEl.textContent = result.error || '结单失败';
        else notify(result.error || '结单失败');
        return;
      }
      state.currentTicket = result.ticket;
      state.currentMessages = Array.isArray(result.messages) ? result.messages : [];
      if (isThemeTwo() && document.getElementById('support-ticket-detail')) {
        window.ThemeTwoHelpFeedback?.onSupportUpdated?.('ticketClosed');
      } else {
        renderDetailSheet();
      }
      notify('工单已结单');
    }
  }

  function syncSnapshot(snapshot) {
    if (!snapshot) return;
    if (typeof snapshot.unreadSupportCount === 'number' && state.cloud?.loggedIn) {
      state.unreadCount = snapshot.unreadSupportCount;
      renderEntryBadge();
      window.ThemeTwoHelpFeedback?.onSupportUpdated?.('snapshotSynced');
    }
  }

  function onCloudState(next) {
    const wasLoggedIn = Boolean(state.cloud?.loggedIn);
    state.cloud = next;
    if (!next?.loggedIn) {
      state.unreadCount = 0;
      state.items = [];
      state.currentTicket = null;
      state.currentMessages = [];
      state.pollsOfflineFallback = false;
      state.pollsLoadedLive = false;
      state.guestNoticeVisible = false;
      renderEntryBadge();
      window.ThemeTwoHelpFeedback?.onSupportUpdated?.('cloudLoggedOut');
      return;
    }
    if (!wasLoggedIn && next.loggedIn) {
      state.pollsOfflineFallback = false;
      state.guestNoticeVisible = false;
    }
    if (typeof next.unreadSupportCount === 'number') {
      state.unreadCount = next.unreadSupportCount;
    }
    renderEntryBadge();
    window.ThemeTwoHelpFeedback?.onSupportUpdated?.('cloudUpdated');
    if (!wasLoggedIn && next.loggedIn && !next.busy && state.pendingOpenAfterLogin) {
      const targetMode = state.pendingOpenAfterLogin;
      state.pendingOpenAfterLogin = null;
      setTimeout(() => {
        if (!$('sheet')?.open || ($('sheet')?.dataset?.sheetVariant || '') !== 'recovery-issued') {
          open(targetMode);
        }
      }, 80);
    }
  }

  const feedbackBtn = $('profile-feedback');
  if (feedbackBtn) {
    feedbackBtn.onclick = () => open('general');
  }
  renderEntryBadge();

  return {
    open,
    onResult,
    onPollResult,
    onCloudState,
    syncSnapshot,
    renderEntryBadge,
    syncAndFetch,
    fetchTickets,
    fetchTicketDetail,
    submitNewTicket,
    submitTicketReply,
    closeTicketById,
    votePoll,
    requestLoginThenOpen,
    _internalState,
  };
})();
