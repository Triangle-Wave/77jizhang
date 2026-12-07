'use strict';

window.LedgerVip = (() => {
  const offers = {
    monthly: { name: '月度 VIP', unit: '首月', duration: '1 个月' },
    yearly: { name: '年度 VIP', unit: '年', duration: '1 年' },
    lifetime: { name: '终身 VIP', unit: '', duration: '终身有效' },
  };
  const statusText = {
    guest: '未登录',
    ordinary: '免费版用户',
    expired: 'VIP 已到期',
    revoked: 'VIP 已撤销',
    active: 'VIP 有效',
  };

  const DEFAULT_MATRIX = [
    {
      code: 'multi_books',
      title: '独立多账本',
      freeValue: '3个AA本',
      vipValue: '20 个专项本',
      shortDesc: '旅行装修独立核算',
      summary: '旅行、装修、副业独立核算，含项目预算与结项报告；到期数据永久可读。',
      tone: 'peach',
    },
    {
      code: 'cross_book_overview',
      title: '跨账本总览',
      freeValue: '单本统计',
      vipValue: '全本合并总览',
      shortDesc: '个人家庭全本穿透',
      summary: '一键合并个人与家庭全部账本月度/累计收支、账本占比与分类排行。',
      tone: 'sky',
    },
    {
      code: 'shared_books',
      title: '多人共享账本',
      freeValue: '受邀加入',
      vipValue: '5 人云端共记',
      shortDesc: '口令免安装邀家人',
      summary: '生成 77BOOK 口令或免安装 H5 链接，伴侣与家人免开通免费共记。',
      tone: 'mint',
    },
    {
      code: 'cloud_media_quota',
      title: '云端原图存储',
      freeValue: '50 张',
      vipValue: '5,000 张原图',
      shortDesc: '票据小票无损备份',
      summary: '本机原图无限保存；免费超额账单照常同步，开通自动扩容并后台补传。',
      tone: 'butter',
    },
    {
      code: 'reimburse_pack',
      title: '报销交差包',
      freeValue: '传票记垫付',
      vipValue: 'ZIP+CSV 打包',
      shortDesc: '发票截图配对打包',
      summary: '付款截图与电子发票按序配对命名，一键导出财务交差压缩包。',
      tone: 'butter',
    },
    {
      code: 'poster_stationery',
      title: '限定画报信笺',
      freeValue: '基础小票',
      vipValue: '典藏杂志画报',
      shortDesc: '专享月刊杂志封面',
      summary: '免费实时预览全部版式；解锁月刊画报与年度杂志封面高清导出。',
      tone: 'lavender',
    },
    {
      code: 'widget_skins',
      title: '微件软陶皮肤',
      freeValue: '经典蜜桃',
      vipValue: '3 款限定色系',
      shortDesc: '薄荷香芋流金换肤',
      summary: '主界面奶油蜜桃主题全员免费；专享薄荷海盐、香芋奶冻、流金蜜桃换肤。',
      tone: 'mint',
    },
    {
      code: 'priority_support',
      title: '铭牌优先工单',
      freeValue: '标准反馈',
      vipValue: '工单置顶响应',
      shortDesc: '流金铭牌置顶队列',
      summary: '点亮流金蜜桃 VIP 铭牌，识别适配与账号工单进入优先处理队列。',
      tone: 'peach',
    },
  ];

  const COMPACT_FREE_LABELS = {
    multi_books: '3个AA本',
    cross_book_overview: '单本统计',
    shared_books: '受邀加入',
    cloud_media_quota: '50 张',
    reimburse_pack: '基础记垫付',
    poster_stationery: '标准小票',
    widget_skins: '经典蜜桃',
    priority_support: '标准反馈',
  };

  const PERK_ICONS = {
    multi_books: '<svg viewBox="0 0 24 24" fill="none"><rect x="5.2" y="3.6" width="13.8" height="16.8" rx="2.8" fill="currentColor" fill-opacity=".2" stroke="currentColor" stroke-width="1.9"/><path d="M8.8 8.2h6.6M8.8 12h4.8M5.2 8H3.6M5.2 12H3.6M5.2 16H3.6" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
    cross_book_overview: '<svg viewBox="0 0 24 24" fill="none"><path d="M11 4.4a7.6 7.6 0 1 0 8.6 8.6H11V4.4Z" fill="currentColor" fill-opacity=".18" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M14.2 3.6a7.2 7.2 0 0 1 6.2 6.2h-6.2V3.6Z" fill="currentColor" fill-opacity=".3" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>',
    shared_books: '<svg viewBox="0 0 24 24" fill="none"><circle cx="9.2" cy="8.2" r="3.1" fill="currentColor" fill-opacity=".2" stroke="currentColor" stroke-width="1.9"/><path d="M3.6 18.4c.5-2.8 2.8-4.6 5.6-4.6s5.1 1.8 5.6 4.6" fill="currentColor" fill-opacity=".16" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="16.8" cy="9.4" r="2.2" fill="currentColor" fill-opacity=".2" stroke="currentColor" stroke-width="1.8"/><path d="M15.8 18.2c.4-2.1 1.9-3.4 4.2-3.6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    cloud_media_quota: '<svg viewBox="0 0 24 24" fill="none"><path d="M6.6 18.4h10.9a4.1 4.1 0 0 0 .5-8.15A5.7 5.7 0 0 0 6.9 8.8a4.5 4.5 0 0 0-.3 9.6Z" fill="currentColor" fill-opacity=".22" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="m9.4 14.5 2-2.1 2.2 2.1 1.9-1.8" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    reimburse_pack: '<svg viewBox="0 0 24 24" fill="none"><path d="M6 3.8h12v16.4l-2.4-1.6-2.4 1.6-2.4-1.6-2.4 1.6L6 20.2Z" fill="currentColor" fill-opacity=".2" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M9.4 8.6h5.2M9.4 12.2h5.2M9.4 15.6h3" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
    poster_stationery: '<svg viewBox="0 0 24 24" fill="none"><rect x="4.8" y="3.6" width="14.4" height="16.8" rx="2.8" fill="currentColor" fill-opacity=".18" stroke="currentColor" stroke-width="1.9"/><path d="M8.5 8h7M8.4 16l2.4-2.8 2.1 2 2.6-3.2" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    widget_skins: '<svg viewBox="0 0 24 24" fill="none"><rect x="4.2" y="4.2" width="6.6" height="6.6" rx="2" fill="currentColor" fill-opacity=".22" stroke="currentColor" stroke-width="1.85"/><rect x="13.2" y="4.2" width="6.6" height="6.6" rx="2" stroke="currentColor" stroke-width="1.85"/><rect x="4.2" y="13.2" width="6.6" height="6.6" rx="2" stroke="currentColor" stroke-width="1.85"/><circle cx="16.5" cy="16.5" r="3.3" fill="currentColor" fill-opacity=".24" stroke="currentColor" stroke-width="1.85"/></svg>',
    priority_support: '<svg viewBox="0 0 24 24" fill="none"><path d="m4.4 17.2 1.5-8.2 4.3 3.3L12 7l1.8 5.3 4.3-3.3 1.5 8.2H4.4Z" fill="currentColor" fill-opacity=".22" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M5.6 20h12.8" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
  };

  const PERK_MAP = new Map(DEFAULT_MATRIX.map(item => [item.code, item]));
  const priceFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
  const track = $('vip-plan-track');
  const ribbon = $('profile-vip');

  let account = native ? JSON.parse(native.cloudState()) : null;
  let overview = null;
  let requestId = '';
  let sequence = 0;
  let fromBenefits = false;
  let selected = 'yearly';
  let entryPage = 'settings';
  let redeemRequestId = '';
  let redeeming = false;
  let trialRequestId = '';
  let claimingTrial = false;
  let pendingPostLogin = '';
  let pendingUnlockCallback = null;

  const isVipPage = id => id === 'vip-benefits' || id === 'vip-plans';
  const formatPrice = cents => priceFormat.format(cents / 100);
  const planUnit = plan => (plan.code === 'monthly' && plan.renewalPriceCents === null ? '月' : offers[plan.code].unit);
  const active = () => overview?.status === 'active';

  function esc(val) {
    if (typeof escapeText === 'function') return escapeText(String(val ?? ''));
    return String(val ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  function currentMonthIso() {
    if (typeof localMonth === 'function') {
      const m = localMonth(Date.now());
      if (/^\d{4}-\d{2}$/.test(m)) return m;
    }
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  function shiftMonthIso(ym, delta) {
    const [y, m] = String(ym || currentMonthIso()).split('-').map(Number);
    const total = (y || 2026) * 12 + ((m || 1) - 1) + delta;
    const ny = Math.floor(total / 12);
    const nm = (total % 12) + 1;
    return `${ny}-${String(nm).padStart(2, '0')}`;
  }

  function fmtYuan(cents) {
    const v = Math.abs(Number(cents || 0));
    if (typeof money === 'function') return money(v);
    return (v / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function remainingDaysCn(expiresOn) {
    if (!expiresOn) return null;
    const todayCn = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const endMs = Date.parse(expiresOn + 'T00:00:00Z');
    const nowMs = Date.parse(todayCn + 'T00:00:00Z');
    if (!Number.isFinite(endMs) || !Number.isFinite(nowMs)) return null;
    return Math.round((endMs - nowMs) / 86400000);
  }

  function isTrialEligibleNow() {
    if (active() || account?.vipActive) return false;
    if (!account?.loggedIn) return true;
    if (overview) return overview.trialEligible === true;
    return !account?.vipIsTrial;
  }

  function matrixItems() {
    if (Array.isArray(overview?.matrix) && overview.matrix.length >= 6) {
      return overview.matrix.map(item => ({
        ...(PERK_MAP.get(item.code) || {}),
        ...item,
      }));
    }
    return DEFAULT_MATRIX;
  }

  function entitlementsSnapshot() {
    const serverEnt = overview?.entitlements || {};
    const vipNow = active() || !!account?.vipActive;
    const mediaUsed = Number(serverEnt.cloudMediaUsed ?? account?.cloudMediaUsed ?? 0) || 0;
    const mediaLimit = Number(serverEnt.cloudMediaLimit ?? (vipNow ? 5000 : 50)) || (vipNow ? 5000 : 50);
    let localCustomBooks = 0;
    try {
      if (native?.ledgerBooks) {
        const res = JSON.parse(native.ledgerBooks(currentMonthIso()));
        if (res?.ok && Array.isArray(res.books)) {
          localCustomBooks = res.books.filter(b => !b.isDefault).length;
        }
      }
    } catch (_) {}
    const customBooksUsed = Math.max(Number(serverEnt.customBooksUsed || 0), localCustomBooks);
    const maxCustomBooks = Number(serverEnt.maxCustomBooks || 20);
    const sharedBooksOwned = Number(serverEnt.sharedBooksOwned || 0);
    return {
      vipNow,
      mediaUsed,
      mediaLimit,
      customBooksUsed,
      maxCustomBooks,
      sharedBooksOwned,
      quotaReached: Boolean(account?.cloudMediaQuotaReached) || (!vipNow && mediaUsed >= 50),
    };
  }

  function renderRibbon() {
    if (!ribbon) return;
    let label;
    if (overview?.status === 'active') {
      label = overview.membership?.isTrial ? '7 天体验会员' : '有效会员';
    } else if (overview?.status) {
      label = ({ expired: '已到期', revoked: '已撤销', ordinary: '免费版 · 8 项特权', guest: '免费领 7 天体验' })[overview.status] ?? '会员';
    } else if (account?.loggedIn) {
      label = account.vipActive ? (account.vipIsTrial ? '7 天体验会员' : '有效会员') : '会员权益';
    } else {
      label = '免费领 7 天体验';
    }
    const lblEl = $('profile-vip-label');
    if (lblEl) lblEl.textContent = label;
    ribbon.setAttribute('aria-label', active() ? '查看 VIP 专属特权' : '查看 VIP 权益矩阵');
  }

  function stateView(status, message = '') {
    if (!isVipPage(page)) return;
    const screen = $(page);
    if (!screen) return;
    screen.querySelector('.vip-loading').textContent = status === 'loading' ? '正在读取会员与配额信息…' : '';
    const error = screen.querySelector('.vip-error');
    error.hidden = status !== 'error';
    error.querySelector('p').textContent = message;
    screen.querySelector('.vip-body').hidden = status !== 'ready';
    screen.setAttribute('aria-busy', String(status === 'loading'));
  }

  function load() {
    stateView('loading');
    if (!native?.requestVipOverview) {
      stateView('error', '无法读取会员信息');
      return;
    }
    requestId = `${performance.timeOrigin}:${++sequence}`;
    native.requestVipOverview(requestId);
  }

  function snapMidpoint() {
    return (track.clientWidth + parseFloat(getComputedStyle(track).scrollPaddingInlineStart || '0')) / 2;
  }

  function centerSelected() {
    if (!track || track.scrollWidth <= track.clientWidth + 4) return;
    const checked = track.querySelector('input:checked');
    if (!checked) return;
    const choice = checked.parentElement;
    track.scrollTo({ left: choice.offsetLeft + choice.offsetWidth / 2 - snapMidpoint(), behavior: 'instant' });
  }

  function renderSelected() {
    if (!overview?.plans) return;
    const plan = overview.plans.find(candidate => candidate.code === selected) || overview.plans[0];
    if (!plan) return;
    const unit = planUnit(plan);
    const priceEl = $('vip-purchase-price');
    if (priceEl) priceEl.textContent = `¥${formatPrice(plan.priceCents)}${unit ? `/${unit}` : ''}`;
    const ctaLabelEl = $('vip-redeem-open-label');
    if (ctaLabelEl) {
      const offerName = offers[plan.code]?.name || 'VIP';
      ctaLabelEl.textContent = active() ? `立即续期${offerName}` : `立即开通${offerName}`;
    }
  }

  function selectVisiblePlan() {
    if (page !== 'vip-plans' || !track?.clientWidth || !track.children.length) return;
    if (track.scrollWidth <= track.clientWidth + 4) return;
    const middle = track.scrollLeft + snapMidpoint();
    const distance = card => Math.abs(card.offsetLeft + card.offsetWidth / 2 - middle);
    const closest = [...track.children].reduce((a, b) => (distance(b) < distance(a) ? b : a));
    const input = closest.querySelector('input');
    if (!input || input.value === selected) return;
    input.checked = true;
    selected = input.value;
    renderSelected();
  }

  const DEFAULT_COMMUNITY = {
    title: '加入 77记账开源交流群',
    body: '欢迎加入「77记账」开源社区交流群，反馈使用建议、排查自动记账问题或参与共建。\n请复制下方微信号添加维护者（备注：77记账）拉你进群，也可前往 GitHub Discussions 参与讨论。',
    copyLabel: '复制微信号',
    wechatId: 'gzs-47',
  };

  function readCommunityContact() {
    let fromNative = null;
    if (native?.communityContact) {
      try {
        fromNative = JSON.parse(native.communityContact());
      } catch (_) {}
    }
    const fromSnap = window.__ledgerBookSnapshot?.communityContact || null;
    const guide = overview?.channelGuide || null;
    const src = fromNative || fromSnap || {};
    const title = String(guide?.title || src.title || '').trim() || DEFAULT_COMMUNITY.title;
    const body = String(guide?.body || src.body || '').trim() || DEFAULT_COMMUNITY.body;
    const copyLabel = String(guide?.copyLabel || src.copyLabel || '').trim() || DEFAULT_COMMUNITY.copyLabel;
    const wechatId = String(guide?.copyValue || src.wechatId || '').trim() || DEFAULT_COMMUNITY.wechatId;
    const qrSrc = (native && src.hasRemoteQr && src.qrSrc) ? String(src.qrSrc) : '';
    return {
      title,
      body,
      copyLabel,
      wechatId,
      qrSrc,
      qrUrl: String(guide?.qrUrl || src.qrUrl || '').trim(),
      hasRemoteQr: Boolean(src.hasRemoteQr),
    };
  }

  function copyWechatValue(label, value) {
    const clean = String(value || '').trim();
    if (!clean) return;
    if (native?.copyText && native.copyText(label || '微信号', clean)) {
      notify(`已复制微信号 ${clean}，打开微信添加好友即可`);
    } else if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(clean)
        .then(() => notify(`已复制微信号 ${clean}，打开微信添加好友即可`))
        .catch(() => notify('请长按微信号复制'));
    } else {
      notify('请长按微信号复制');
    }
  }

  function saveCommunityQr(qrSrc) {
    if (native?.saveCommunityQrToGallery) {
      try {
        const res = JSON.parse(native.saveCommunityQrToGallery());
        if (res?.ok) {
          notify('群二维码已保存到相册，打开微信「扫一扫 → 相册」即可入群');
        } else {
          notify(res?.error || '保存失败，请截屏扫码或复制微信号 gzs-47');
        }
        return;
      } catch (_) {
        notify('保存失败，请截屏扫码或复制微信号 gzs-47');
        return;
      }
    }
    if (!qrSrc) {
      notify('当前未配置群二维码，请直接复制微信号 gzs-47 添加好友进群');
      return;
    }
    try {
      const a = document.createElement('a');
      a.href = qrSrc;
      a.download = '77jizhang-wechat-group-qr.webp';
      document.body.appendChild(a);
      a.click();
      a.remove();
      notify('已开始保存群聊二维码');
    } catch (_) {
      notify('请长按或截屏保存二维码，或复制微信号 gzs-47');
    }
  }

  function hasChannelGuide() {
    const guide = overview?.channelGuide;
    if (!guide || !guide.enabled) return false;
    return Boolean(
      String(guide.body || '').trim()
      || String(guide.copyValue || '').trim()
      || String(guide.qrUrl || '').trim(),
    );
  }

  function openCommunityQrSheet(options = {}) {
    const mode = options?.mode === 'vip' ? 'vip' : 'community';
    try { native?.refreshCommunityContact?.(); } catch (_) {}
    const info = readCommunityContact();
    const guide = overview?.channelGuide;
    const title = mode === 'vip'
      ? (String(guide?.title || '').trim() || info.title)
      : '加入 77记账开源交流群';
    const bodyText = mode === 'vip'
      ? (String(guide?.body || '').trim() || info.body)
      : '欢迎加入「77记账」开源社区交流群，反馈体验建议、排查自动记账问题或参与共建。请复制下方微信号添加维护者（备注 77记账）拉你进群，也可前往 GitHub Discussions 参与讨论。';
    const copyValue = mode === 'vip'
      ? (String(guide?.copyValue || '').trim() || info.wechatId)
      : info.wechatId;
    const copyLabel = mode === 'vip'
      ? (String(guide?.copyLabel || '').trim() || info.copyLabel)
      : '复制微信号';
    const qrSrc = info.qrSrc || '';
    const hasQr = Boolean(qrSrc);
    const variant = mode === 'vip' ? 'vip-channel' : 'community-qr';

    const actionsHtml = mode === 'vip'
      ? `${hasQr ? '<button type="button" id="vip-channel-save-qr">保存群二维码</button>' : '<button type="button" id="vip-channel-close">关闭</button>'}
         <button type="button" class="primary" id="vip-channel-go-redeem">去填兑换码</button>`
      : `<button type="button" class="${hasQr ? '' : 'primary'}" id="vip-channel-close">我知道了</button>${hasQr ? '\n         <button type="button" class="primary" id="vip-channel-save-qr">保存群二维码</button>' : ''}`;

    showSheet(title, `
      <div class="vip-channel-sheet">
        ${hasQr ? `<div class="vip-channel-qr-card" id="vip-channel-qr-card">
          <div class="vip-channel-qr-frame">
            <img id="vip-channel-qr-img" class="vip-channel-qr-img" src="${esc(qrSrc)}" alt="77记账交流微信群二维码" width="733" height="1024" draggable="false"/>
          </div>
          <p class="vip-channel-qr-hint">微信扫一扫进群 · 过期加下方微信号</p>
        </div>` : ''}
        ${bodyText ? `<p class="vip-channel-body">${esc(bodyText)}</p>` : ''}
        ${copyValue ? `<div class="vip-channel-copy-box">
          <div class="vip-channel-copy-meta">
            <span>维护者微信号</span>
            <code id="vip-channel-copy-code">${esc(copyValue)}</code>
          </div>
          <button type="button" class="vip-channel-copy-btn" id="vip-channel-copy-btn">${esc(copyLabel)}</button>
        </div>` : ''}
        <div class="sheet-actions">${actionsHtml}</div>
      </div>
    `, variant);

    const qrImg = $('vip-channel-qr-img');
    if (qrImg) {
      qrImg.onerror = () => {
        const card = $('vip-channel-qr-card');
        if (card) card.hidden = true;
        const saveBtn = $('vip-channel-save-qr');
        if (saveBtn) saveBtn.hidden = true;
      };
    }
    if (copyValue && $('vip-channel-copy-btn')) {
      $('vip-channel-copy-btn').onclick = () => {
        window.LedgerHaptics?.light?.();
        copyWechatValue(title, copyValue);
      };
    }
    if ($('vip-channel-save-qr')) {
      $('vip-channel-save-qr').onclick = () => {
        window.LedgerHaptics?.confirm?.();
        saveCommunityQr(qrImg?.getAttribute('src') || qrSrc);
      };
    }
    if ($('vip-channel-close')) {
      $('vip-channel-close').onclick = () => closeSheet();
    }
    if ($('vip-channel-go-redeem')) {
      $('vip-channel-go-redeem').onclick = () => { closeSheet(false); openRedeem(); };
    }
  }

  function openChannelGuide() {
    if (!hasChannelGuide()) {
      openCommunityQrSheet({ mode: 'vip' });
      return;
    }
    openCommunityQrSheet({ mode: 'vip' });
  }

  window.LedgerCommunity = {
    open: openCommunityQrSheet,
    snapshot: readCommunityContact,
    copyWechat: copyWechatValue,
    saveQr: saveCommunityQr,
  };

  window.LedgerLifecycle?.on?.('refresh', () => {
    const qrImg = $('vip-channel-qr-img');
    if (!qrImg) return;
    const info = readCommunityContact();
    if (info.qrSrc && qrImg.getAttribute('src') !== info.qrSrc) {
      delete qrImg.dataset.fallbackUsed;
      qrImg.src = info.qrSrc;
    }
    const codeEl = $('vip-channel-copy-code');
    if (codeEl && info.wechatId && codeEl.textContent !== info.wechatId) {
      codeEl.textContent = info.wechatId;
    }
  });

  function renderUsageMeters() {
    const host = $('vip-usage-meters');
    if (!host) return;
    const ent = entitlementsSnapshot();
    const mediaPct = Math.min(100, Math.round((ent.mediaUsed * 100) / Math.max(1, ent.mediaLimit)));
    const bookPct = Math.min(100, Math.round((ent.customBooksUsed * 100) / Math.max(1, ent.maxCustomBooks)));
    host.hidden = false;
    host.innerHTML = `
      <div class="vip-meter-item">
        <div class="vip-meter-top">
          <span>云端原图存储</span>
          <strong class="tabular-nums">${ent.mediaUsed} / ${ent.mediaLimit.toLocaleString('en-US')} 张</strong>
        </div>
        <div class="vip-meter-track" aria-hidden="true"><i style="width:${Math.max(12, mediaPct)}%"></i></div>
      </div>
      <div class="vip-meter-item">
        <div class="vip-meter-top">
          <span>专项独立账本</span>
          <strong class="tabular-nums">${ent.customBooksUsed} / ${ent.maxCustomBooks} 个${ent.sharedBooksOwned > 0 ? ` · 含 ${ent.sharedBooksOwned} 个共享` : ''}</strong>
        </div>
        <div class="vip-meter-track is-mint" aria-hidden="true"><i style="width:${Math.max(12, bookPct)}%"></i></div>
      </div>
    `;
  }

  function renderPlansComparisonMatrix() {
    const quotaEl = $('vip-plans-quota-pill');
    const isExt = Boolean(window.LedgerThemes?.isExtended?.());
    if (quotaEl) {
      const ent = entitlementsSnapshot();
      if (isExt) {
        quotaEl.hidden = false;
        if (account?.loggedIn) {
          const mPct = Math.min(100, Math.round((ent.mediaUsed * 100) / Math.max(1, ent.mediaLimit)));
          const bPct = Math.min(100, Math.round((ent.customBooksUsed * 100) / Math.max(1, ent.maxCustomBooks)));
          quotaEl.innerHTML = `
            <div class="vip-hero-meters">
              <div class="vip-hero-meter is-sky${ent.quotaReached ? ' is-warn' : ''}">
                <span class="vip-hm-ico" aria-hidden="true">${PERK_ICONS.cloud_media_quota}</span>
                <div class="vip-hm-body">
                  <div class="vip-hm-line"><span>云端原图</span><span class="vip-hm-num tabular-nums"><b>${ent.mediaUsed}</b><small> / ${ent.mediaLimit.toLocaleString('en-US')} 张</small></span></div>
                  <div class="vip-hm-bar" aria-hidden="true"><i style="width:${Math.max(12, mPct)}%"></i></div>
                </div>
              </div>
              <div class="vip-hero-meter is-mint">
                <span class="vip-hm-ico" aria-hidden="true">${PERK_ICONS.multi_books}</span>
                <div class="vip-hm-body">
                  <div class="vip-hm-line"><span>独立账本</span><span class="vip-hm-num tabular-nums"><b>${ent.customBooksUsed}</b><small> / ${ent.maxCustomBooks} 个</small></span></div>
                  <div class="vip-hm-bar" aria-hidden="true"><i style="width:${Math.max(12, bPct)}%"></i></div>
                </div>
              </div>
            </div>
            ${ent.quotaReached ? `<div class="vip-hero-quota-tip">本机原图无损保留 · 开通即扩容至 <b>5,000</b> 张</div>` : ''}
          `;
        } else {
          quotaEl.innerHTML = `<div class="vip-hero-guest-tip"><span class="vip-quota-badge">新客礼遇</span><span>注册即享 <b>7 天全功能 VIP 免费体验</b> · 到期数据永久可读</span></div>`;
        }
      } else if (account?.loggedIn) {
        quotaEl.hidden = false;
        quotaEl.innerHTML = ent.quotaReached
          ? `<span class="vip-quota-badge is-warn">配额已满</span><span>云端原图已用 <b>${ent.mediaUsed}/${ent.mediaLimit}</b>&nbsp;张（本机原图完整保留）· 开通即扩容至 <b>5,000</b>&nbsp;张</span>`
          : `<span class="vip-quota-badge">实时配额</span><span>
              <span class="vip-quota-entry">已用云端原图 <b>${ent.mediaUsed}/${ent.mediaLimit}</b>&nbsp;张</span> ·
              <span class="vip-quota-entry">独立账本 <b>${ent.customBooksUsed}/${ent.maxCustomBooks}</b>&nbsp;个</span>
            </span>`;
      } else {
        quotaEl.hidden = false;
        quotaEl.innerHTML = `<span class="vip-quota-badge">新客礼遇</span><span>注册即享 <b>7 天全功能 VIP 免费体验</b> · 到期历史数据 100% 保留可读</span>`;
      }
    }

    const host = $('vip-matrix-host');
    if (!host) return;
    const rows = matrixItems().map(item => {
      const tone = item.tone || PERK_MAP.get(item.code)?.tone || 'peach';
      const ico = PERK_ICONS[item.code] || PERK_ICONS.multi_books;
      const descText = isExt ? (item.shortDesc || PERK_MAP.get(item.code)?.shortDesc || item.summary) : item.summary;
      const freeLabel = isExt ? (COMPACT_FREE_LABELS[item.code] || item.freeValue) : item.freeValue;
      return `
      <button type="button" class="vip-matrix-row" data-matrix-perk="${esc(item.code)}" aria-label="${esc(item.title)}：免费版 ${esc(item.freeValue)}，VIP 会员 ${esc(item.vipValue)}">
        <span class="vip-mx-ico" data-tone="${esc(tone)}" aria-hidden="true">${ico}</span>
        <span class="vip-matrix-col-feature">
          <strong>${esc(item.title)}</strong>
          <small>${esc(descText)}</small>
        </span>
        <span class="vip-mx-tiers">
          <span class="vip-matrix-col-free" data-col-prefix="免费：">${esc(freeLabel)}</span>
          <span class="vip-matrix-col-vip" data-tone="${esc(tone)}"><b>${esc(item.vipValue)}</b></span>
        </span>
      </button>`;
    }).join('');

    host.innerHTML = `
      <div class="vip-matrix-head" aria-hidden="true">
        <span>8 大核心特权</span>
        <span>免费版 vs VIP 跃升</span>
      </div>
      <div class="vip-matrix-list">${rows}</div>
    `;

    host.querySelectorAll('[data-matrix-perk]').forEach(btn => {
      btn.onclick = () => {
        const code = btn.dataset.matrixPerk;
        window.LedgerHaptics?.perform?.('light');
        openPaywallSheet({ perk: code, origin: 'vip-plans' });
      };
    });
  }

  function hydrateBenefitsBento() {
    const booksPill = $('vip-live-books');
    const cbPill = $('vip-live-cross-book');
    if (!booksPill && !cbPill) return;
    const ent = entitlementsSnapshot();
    if (booksPill) {
      booksPill.textContent = `已启用 ${ent.customBooksUsed}/${ent.maxCustomBooks} 本`;
    }
    if (cbPill) {
      let label = '全本穿透汇总';
      try {
        if (native?.crossBookOverview) {
          const cb = JSON.parse(native.crossBookOverview(currentMonthIso()));
          if (cb?.ok && Number(cb.bookCount || 0) > 0) {
            const yuan = Math.round(Math.abs(Number(cb.monthExpenseCents || 0)) / 100).toLocaleString('en-US');
            label = `全${cb.bookCount}本 · ¥${yuan}`;
          }
        }
      } catch (_) {}
      cbPill.textContent = label;
    }
  }

  function render() {
    if (!isVipPage(page) || !overview) return;
    stateView('ready');
    const showGuide = hasChannelGuide();
    const isExt = Boolean(window.LedgerThemes?.isExtended?.());
    if (page === 'vip-benefits') {
      const member = overview.membership;
      const isTrial = Boolean(member?.isTrial);
      $('vip-current-plan').textContent = isTrial
        ? '7 天体验会员'
        : (isExt ? `${offers[member.planCode].name}会员` : offers[member.planCode].name);
      $('vip-card-username').textContent = account?.username || '';
      $('vip-card-expiry').textContent = member.expiresOn === null
        ? (isExt ? '终身有效 · 畅享 8 项特权' : '终身有效 · 畅享全部 8 项会员特权')
        : (isExt ? `${member.expiresOn} 到期` : `${member.expiresOn} 到期 · 到期后历史数据永久可读`);
      $('vip-benefits-redeem').hidden = member.expiresOn === null;
      if ($('vip-benefits-top-redeem')) $('vip-benefits-top-redeem').hidden = member.expiresOn === null;
      if ($('vip-benefits-channel-guide')) $('vip-benefits-channel-guide').hidden = !showGuide;
      renderUsageMeters();
      hydrateBenefitsBento();
      const trialBanner = $('vip-trial-banner');
      const trialBannerText = $('vip-trial-banner-text');
      if (trialBanner && trialBannerText) {
        const diffDays = isTrial ? remainingDaysCn(member.expiresOn) : null;
        if (isTrial && diffDays !== null && diffDays <= 3) {
          trialBanner.hidden = false;
          trialBannerText.textContent = `7 天体验剩余 ${Math.max(1, diffDays)} 天 · 到期后账本与云端原图完整保留可读，兑换可无缝转正`;
        } else {
          trialBanner.hidden = true;
          trialBannerText.textContent = '';
        }
      }
      return;
    }

    $('vip-plans-username').textContent = account?.loggedIn ? account.username : '未登录访客';
    $('vip-plans-username').hidden = false;
    $('vip-plans-status').textContent = overview.membership?.isTrial && overview.status === 'active'
      ? (isExt ? '7天体验中 · 享8大特权' : '7 天体验中')
      : overview.status === 'active'
        ? (isExt ? 'VIP 会员有效 · 享8大特权' : 'VIP 有效')
        : (isExt ? `${statusText[overview.status] || '免费版'} · 待解锁8项特权` : (statusText[overview.status] || '免费版'));
    if ($('vip-channel-guide-btn')) $('vip-channel-guide-btn').hidden = !showGuide;
    const trialBtn = $('vip-trial-claim');
    if (trialBtn) {
      const canTrial = overview.status === 'guest' || overview.trialEligible === true;
      trialBtn.hidden = !canTrial;
      trialBtn.disabled = claimingTrial;
      trialBtn.textContent = claimingTrial ? '正在开通 7 天体验…' : '✦ 新客礼遇：0 元免费试用 7 天全功能 VIP ›';
    }
    track.innerHTML = overview.plans.map(plan => {
      const offer = offers[plan.code];
      const unit = planUnit(plan);
      const detail = plan.code === 'monthly' && plan.renewalPriceCents !== null
        ? `次月起 ¥${formatPrice(plan.renewalPriceCents)}/月`
        : plan.code === 'yearly'
          ? `折合 ¥${formatPrice(plan.priceCents / 12)}/月`
          : offer.duration;
      return LedgerThemes.picker('vip-plan-option', { plan, selected, offer, formatPrice, unit, detail });
    }).join('');
    renderSelected();
    centerSelected();
    renderPlansComparisonMatrix();
  }

  function titleFocus() {
    $(page + '-title')?.focus?.({ preventScroll: true });
  }

  function runPendingUnlockIfAny() {
    const fn = pendingUnlockCallback;
    pendingUnlockCallback = null;
    if (typeof fn === 'function') {
      setTimeout(() => {
        try { fn(); } catch (_) {}
      }, 60);
      return true;
    }
    return false;
  }

  function receive(result) {
    if (result.requestId !== requestId) return;
    if (!result.ok) {
      overview = null;
      renderRibbon();
      stateView('error', result.error);
      return;
    }
    account = native ? JSON.parse(native.cloudState()) : account;
    if (result.userId !== (account?.accountId ?? null)) return;
    requestId = '';
    overview = result;
    if (!active()) fromBenefits = false;
    renderRibbon();
    if (page === 'vip-benefits' && !active()) {
      go('vip-plans', null, false);
      titleFocus();
    } else if (page === 'vip-plans' && active() && !fromBenefits) {
      go('vip-benefits', null, false);
      titleFocus();
    } else {
      render();
    }
  }

  function accountChanged(next) {
    const changed = (next.accountId ?? null) !== (account?.accountId ?? null);
    account = next;
    if (!changed) {
      renderRibbon();
      if (isVipPage(page) && overview) render();
      return;
    }
    overview = null;
    requestId = '';
    fromBenefits = false;
    selected = 'yearly';
    claimingTrial = false;
    trialRequestId = '';
    renderRibbon();
    if (page === 'settings' || isVipPage(page)) load();
    window.LedgerLifecycle?.emit('vip-account-changed', { account: next, changed });
  }

  function enter(origin) {
    fromBenefits = false;
    selected = 'yearly';
    entryPage = origin || 'settings';
    const unlocked = overview ? active() : !!account?.vipActive;
    go(unlocked ? 'vip-benefits' : 'vip-plans');
    titleFocus();
  }

  function showPlans() {
    fromBenefits = true;
    selected = 'yearly';
    go('vip-plans');
    titleFocus();
  }

  function returnPage() {
    if (!isVipPage(page)) return;
    return page === 'vip-plans' && fromBenefits ? 'vip-benefits' : entryPage;
  }

  function back() {
    const parent = returnPage();
    if (!parent) return false;
    fromBenefits = false;
    if (parent === 'first-use') {
      go('home', null, false);
      window.LedgerFirstUse?.resumeFromVip?.(active() || !!account?.vipActive);
      return true;
    }
    go(parent);
    if (parent === 'settings') ribbon?.focus?.({ preventScroll: true });
    else if (parent === 'account-profile' && page === parent) $('account-profile-vip')?.focus?.({ preventScroll: true });
    else if (isVipPage(page)) titleFocus();
    return true;
  }

  function pageChanged(next, previous) {
    if (isVipPage(next)) $(next).scrollTop = 0;
    if (next !== 'settings' && !isVipPage(next)) return;
    if (isVipPage(previous) && isVipPage(next) && overview && !(next === 'vip-plans' && fromBenefits)) {
      render();
      return;
    }
    load();
  }

  function claimTrial(fromSheet = false) {
    account = native ? JSON.parse(native.cloudState()) : account;
    if (!native?.claimVipTrial) {
      notify('请在 Android 应用中免费试用 VIP');
      return;
    }
    if (!account?.loggedIn) {
      pendingPostLogin = 'trial';
      notify('请先登录或注册账号，即可免费开通 7 天 VIP');
      window.CloudAccount?.show();
      return;
    }
    if (claimingTrial) return;
    claimingTrial = true;
    const trialBtn = $('vip-trial-claim');
    if (trialBtn) {
      trialBtn.disabled = true;
      trialBtn.textContent = '正在开通 7 天体验…';
    }
    const sheetTrialBtn = $('vip-paywall-claim-trial');
    if (sheetTrialBtn) {
      sheetTrialBtn.disabled = true;
      sheetTrialBtn.textContent = '正在为你解锁 7 天体验…';
    }
    if (!fromSheet) pendingUnlockCallback = null;
    trialRequestId = `${performance.timeOrigin}:${++sequence}`;
    native.claimVipTrial(trialRequestId);
  }

  function trialResult(result) {
    if (!result || result.requestId !== trialRequestId) return;
    claimingTrial = false;
    const trialBtn = $('vip-trial-claim');
    const sheetTrialBtn = $('vip-paywall-claim-trial');
    if (!result.ok) {
      pendingUnlockCallback = null;
      if (trialBtn) {
        trialBtn.disabled = false;
        trialBtn.textContent = '0 元免费试用 7 天 VIP（解锁全部 8 项特权）';
      }
      if (sheetTrialBtn) {
        sheetTrialBtn.disabled = false;
        sheetTrialBtn.textContent = '0 元开启 7 天体验立即用';
      }
      notify(result.error || '领取失败，请稍后重试');
      return;
    }
    account = native ? JSON.parse(native.cloudState()) : account;
    if (result.userId !== (account?.accountId ?? null)) return;
    requestId = '';
    overview = result;
    if (account) {
      account.vipActive = true;
      account.vipIsTrial = true;
    }
    fromBenefits = false;
    renderRibbon();
    window.LedgerHaptics?.confirm?.();
    if ($('sheet')?.open) closeSheet();
    notify('已开通 7 天 VIP 免费体验 · 全部 8 项特权已解锁');
    if (runPendingUnlockIfAny()) return;
    if (entryPage === 'first-use') {
      go('home', null, false);
      window.LedgerFirstUse?.resumeFromVip?.(true);
      return;
    }
    if (page === 'vip-benefits') render();
    else if (isVipPage(page)) {
      go('vip-benefits', null, false);
      titleFocus();
    }
  }

  function openRedeem(prefillCode = '', keepUnlockCallback = false) {
    const cleanPrefill = typeof prefillCode === 'string' ? prefillCode.trim().toUpperCase() : '';
    if (!keepUnlockCallback) pendingUnlockCallback = null;
    account = native ? JSON.parse(native.cloudState()) : account;
    if (!native?.redeemVipCode) {
      notify('请在 Android 应用中使用兑换码');
      return;
    }
    if (!account?.loggedIn) {
      pendingPostLogin = 'redeem';
      notify('请先登录账号后再兑换 VIP');
      window.CloudAccount?.show();
      return;
    }
    if (!keepUnlockCallback && LedgerThemes.current() === 'theme-2' && window.ThemeTwoInviteHub?.open && $('invite-hub')) {
      redeeming = false;
      redeemRequestId = '';
      window.ThemeTwoInviteHub.open({
        tab: 'vip',
        submode: 'redeem',
        prefillCode: cleanPrefill,
        returnPage: typeof page === 'string' && page !== 'invite-hub' ? page : 'vip-plans',
      });
      return;
    }
    redeeming = false;
    redeemRequestId = '';
    const detectedCode = String(native?.detectClipboardRedeemCode?.() || '').trim();
    const clipHintCode = detectedCode.startsWith('77VIP-') && detectedCode !== cleanPrefill ? detectedCode : '';
    const clipInvCode = detectedCode.startsWith('77INV-') ? detectedCode : '';
    showSheet('使用兑换码', `
      <form id="vip-redeem-form" class="vip-redeem-form" novalidate>
        <p class="sheet-copy">兑换账号：<strong>${esc(account.username || '')}</strong></p>
        ${clipHintCode ? `<button type="button" class="vip-clipboard-chip" id="vip-clipboard-chip">检测到剪贴板兑换码 ${esc(clipHintCode)} · 点击填入</button>` : ''}
        ${clipInvCode ? `<button type="button" class="vip-clipboard-chip vip-referral-clip-chip" id="vip-referral-clipboard-chip">检测到好友邀请码 ${esc(clipInvCode)} · 去互赠领 7 天 VIP ›</button>` : ''}
        <label for="vip-redeem-input">兑换码</label>
        <input class="month-input vip-redeem-input" id="vip-redeem-input" name="code" type="text"
          autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false"
          maxlength="32" placeholder="77VIP-XXXX-XXXX-XXXX" value="${esc(cleanPrefill)}" required/>
        <p class="account-field-error" id="vip-redeem-error" role="alert"></p>
        <div class="sheet-actions">
          <button type="button" id="vip-redeem-cancel">取消</button>
          <button type="submit" class="primary" id="vip-redeem-submit">立即兑换</button>
        </div>
      </form>
    `, 'vip-redeem');
    const input = $('vip-redeem-input');
    const errorEl = $('vip-redeem-error');
    const submitBtn = $('vip-redeem-submit');
    const cancelBtn = $('vip-redeem-cancel');
    const clipChip = $('vip-clipboard-chip');
    if (clipChip) {
      clipChip.onclick = () => {
        input.value = clipHintCode;
        input.removeAttribute('aria-invalid');
        errorEl.textContent = '';
        clipChip.hidden = true;
        input.focus({ preventScroll: true });
      };
    }
    const clipInvChip = $('vip-referral-clipboard-chip');
    if (clipInvChip) {
      clipInvChip.onclick = () => {
        closeSheet(false);
        window.LedgerEnhancements?.openReferralSheet?.(clipInvCode);
      };
    }
    input.oninput = () => {
      const pos = input.selectionStart;
      const upper = input.value.toUpperCase();
      if (input.value !== upper) {
        input.value = upper;
        if (pos !== null) input.setSelectionRange(pos, pos);
      }
      input.removeAttribute('aria-invalid');
      errorEl.textContent = '';
    };
    cancelBtn.onclick = () => {
      if (!redeeming) {
        pendingUnlockCallback = null;
        closeSheet();
      }
    };
    $('vip-redeem-form').onsubmit = event => {
      event.preventDefault();
      if (redeeming) return;
      const code = input.value.trim();
      if (!code) {
        input.setAttribute('aria-invalid', 'true');
        errorEl.textContent = '请输入兑换码';
        input.focus();
        return;
      }
      if (/^77INV/i.test(code.replace(/[\s-]+/g, ''))) {
        closeSheet(false);
        window.LedgerEnhancements?.openReferralSheet?.(code.toUpperCase());
        return;
      }
      redeeming = true;
      input.removeAttribute('aria-invalid');
      errorEl.textContent = '';
      submitBtn.disabled = true;
      submitBtn.textContent = '兑换中…';
      cancelBtn.disabled = true;
      redeemRequestId = `${performance.timeOrigin}:${++sequence}`;
      native.redeemVipCode(redeemRequestId, code);
    };
    requestAnimationFrame(() => input.focus({ preventScroll: true }));
  }

  function onAuthCompletedOnPlans() {
    const intent = pendingPostLogin;
    pendingPostLogin = '';
    if (intent === 'trial') {
      claimTrial(Boolean(pendingUnlockCallback));
    } else {
      openRedeem('', Boolean(pendingUnlockCallback));
    }
  }

  function submitRedeemFromHub(code) {
    account = native ? JSON.parse(native.cloudState()) : account;
    redeeming = true;
    redeemRequestId = `${performance.timeOrigin}:${++sequence}`;
    native.redeemVipCode(redeemRequestId, code);
    return redeemRequestId;
  }

  function redeemResult(result) {
    if (!result || result.requestId !== redeemRequestId) return;
    redeeming = false;
    const handledByHub = window.ThemeTwoInviteHub?.onVipRedeemResult?.(result);
    const input = $('vip-redeem-input');
    const submitBtn = $('vip-redeem-submit');
    const cancelBtn = $('vip-redeem-cancel');
    const errorEl = $('vip-redeem-error');
    if (!result.ok) {
      if (handledByHub) return;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = '立即兑换';
      }
      if (cancelBtn) cancelBtn.disabled = false;
      if (input) input.setAttribute('aria-invalid', 'true');
      if (errorEl) errorEl.textContent = result.error || '兑换失败，请重试';
      else notify(result.error || '兑换失败，请重试');
      return;
    }
    account = native ? JSON.parse(native.cloudState()) : account;
    if (result.userId !== (account?.accountId ?? null)) return;
    requestId = '';
    overview = result;
    if (account) {
      account.vipActive = true;
      account.vipIsTrial = false;
    }
    fromBenefits = false;
    renderRibbon();
    window.LedgerHaptics?.confirm?.();
    closeSheet();
    notify('VIP 已激活 · 全部 8 项专属特权已生效');
    if (runPendingUnlockIfAny()) return;
    if (entryPage === 'first-use') {
      go('home', null, false);
      window.LedgerFirstUse?.resumeFromVip?.(true);
      return;
    }
    if (page === 'vip-benefits') render();
    else {
      go('vip-benefits', null, false);
      titleFocus();
    }
  }

  function buildPaywallStageCards(perkCode) {
    if (perkCode === 'widget_skins') {
      return `
        <div class="vip-pw-mini-card is-mint">
          <span class="vip-pw-mc-tag">薄荷海盐</span>
          <div class="vip-pw-mc-screen">
            <strong class="tabular-nums">-¥18.5</strong>
            <small>瑞幸咖啡</small>
          </div>
        </div>
        <div class="vip-pw-mini-card is-lavender">
          <span class="vip-pw-mc-tag">香芋奶冻</span>
          <div class="vip-pw-mc-screen">
            <i class="vip-pw-mc-bar"></i>
            <small>预算 80%</small>
          </div>
        </div>
        <div class="vip-pw-mini-card is-butter">
          <span class="vip-pw-mc-tag">流金蜜桃</span>
          <div class="vip-pw-mc-screen">
            <strong class="tabular-nums">¥6,800</strong>
            <small>心愿金库</small>
          </div>
        </div>`;
    }
    if (perkCode === 'reimburse_pack') {
      return `
        <div class="vip-pw-mini-card is-peach">
          <span class="vip-pw-mc-tag">付款凭证</span>
          <div class="vip-pw-mc-screen">
            <strong class="tabular-nums">¥864</strong>
            <small>按序配对</small>
          </div>
        </div>
        <div class="vip-pw-mini-card is-sky">
          <span class="vip-pw-mc-tag">电子发票</span>
          <div class="vip-pw-mc-screen">
            <strong>PDF/图</strong>
            <small>自动命名</small>
          </div>
        </div>
        <div class="vip-pw-mini-card is-butter">
          <span class="vip-pw-mc-tag">一键交差</span>
          <div class="vip-pw-mc-screen">
            <strong>ZIP包</strong>
            <small>含CSV表</small>
          </div>
        </div>`;
    }
    return `
      <div class="vip-pw-mini-card is-peach">
        <span class="vip-pw-mc-tag">专项账本</span>
        <div class="vip-pw-mc-screen">
          <strong>20 本</strong>
          <small>独立核算</small>
        </div>
      </div>
      <div class="vip-pw-mini-card is-sky">
        <span class="vip-pw-mc-tag">全本穿透</span>
        <div class="vip-pw-mc-screen">
          <strong>合并看</strong>
          <small>家庭总览</small>
        </div>
      </div>
      <div class="vip-pw-mini-card is-mint">
        <span class="vip-pw-mc-tag">云端原图</span>
        <div class="vip-pw-mc-screen">
          <strong class="tabular-nums">5,000</strong>
          <small>无损云存</small>
        </div>
      </div>`;
  }

  function openPaywallSheet(options = {}) {
    if (typeof showSheet !== 'function') {
      enter(options.origin || page || 'home');
      return;
    }
    account = native ? JSON.parse(native.cloudState()) : account;
    if (!overview && native?.requestVipOverview) {
      requestId = `${performance.timeOrigin}:${++sequence}`;
      native.requestVipOverview(requestId);
    }

    const perkCode = options.perk && PERK_MAP.has(options.perk) ? options.perk : 'multi_books';
    const meta = PERK_MAP.get(perkCode) || DEFAULT_MATRIX[0];
    const isUnlocked = active() || !!account?.vipActive;
    const canTrial = isTrialEligibleNow();
    const previewNote = String(options.previewNote || '').trim();
    pendingUnlockCallback = typeof options.onUnlocked === 'function' ? options.onUnlocked : null;

    const chipCatalog = [
      { code: 'multi_books', label: '20个独立本', tone: 'mint' },
      { code: 'cross_book_overview', label: '跨账本总览', tone: 'lavender' },
      { code: 'cloud_media_quota', label: '5千张原图', tone: 'peach' },
      { code: 'reimburse_pack', label: '报销打包', tone: 'butter' },
      { code: 'shared_books', label: '5人共享本', tone: 'sky' },
    ];
    const otherPerks = chipCatalog
      .filter(item => item.code !== perkCode)
      .slice(0, 4)
      .map(item => `<span class="vip-pw-chip" data-tone="${item.tone}"><i class="vip-pw-dot" aria-hidden="true"></i>${esc(item.label)}</span>`)
      .join('');

    const headlineMap = {
      widget_skins: '限定马卡龙软陶桌面微件',
      multi_books: '解锁 20 个专项独立账本',
      cross_book_overview: '跨账本全局合并总览',
      shared_books: '发起 5 人云端共享账本',
      cloud_media_quota: '扩容 5,000 张云端无损原图',
      reimburse_pack: '一键导出报销交差压缩包',
      poster_stationery: '典藏月刊画报与杂志封面',
      priority_support: '点亮流金铭牌与置顶工单',
    };
    const stageHeading = headlineMap[perkCode] || meta.title;
    const freeShort = COMPACT_FREE_LABELS[perkCode] || meta.freeValue;

    const trialActionWord = perkCode === 'widget_skins' ? '立即换肤' : '立即使用';

    showSheet(options.title || `VIP 专享 · ${meta.title}`, `
      <div class="vip-paywall-sheet">
        <div class="vip-pw-stage is-${esc(meta.tone || 'peach')}">
          <div class="vip-pw-badges">
            <span class="vip-pw-tag-vip">${perkCode === 'widget_skins' ? 'VIP 专享装扮' : 'VIP 专享特权'}</span>
            <span class="vip-pw-tag-safe">到期历史数据永久可读</span>
          </div>
          <div class="vip-pw-stage-art" aria-hidden="true">
            <img class="vip-pw-crown" src="vip-art/crown-tilt.webp" alt="" width="88" height="88" decoding="async" draggable="false"/>
            <div class="vip-pw-mini-cards">${buildPaywallStageCards(perkCode)}</div>
          </div>
        </div>
        <div class="vip-pw-head">
          <h3 class="vip-pw-title">${esc(stageHeading)}</h3>
          <p class="vip-pw-desc">${esc(meta.summary)}</p>
          ${previewNote ? `<p class="vip-pw-preview-note">${esc(previewNote)}</p>` : ''}
        </div>
        <div class="vip-pw-compare">
          <div class="vip-pw-compare-cell">
            <small>当前免费版</small>
            <span>${esc(freeShort)}</span>
          </div>
          <span class="vip-pw-arrow" aria-hidden="true">→</span>
          <div class="vip-pw-compare-cell is-vip">
            <small>VIP 会员专享</small>
            <strong>${esc(meta.vipValue)} + 8大特权</strong>
          </div>
        </div>
        <div class="vip-pw-more">
          <span class="vip-pw-more-label">开通同时解锁全部 8 项会员特权：</span>
          <div class="vip-pw-chips">${otherPerks}</div>
        </div>
        <div class="vip-pw-actions">
          ${isUnlocked
            ? `<button type="button" class="primary vip-pw-primary" id="vip-paywall-use-now">已解锁 · 立即使用</button>`
            : canTrial
              ? `<button type="button" class="primary vip-pw-primary" id="vip-paywall-claim-trial">0 元开启 7 天体验 · ${trialActionWord}</button>
                 <div class="vip-pw-sub-actions">
                   <button type="button" id="vip-paywall-redeem">已有兑换码</button>
                   <button type="button" id="vip-paywall-all-plans">查看全部套餐 (¥6起) ›</button>
                 </div>`
              : `<button type="button" class="primary vip-pw-primary" id="vip-paywall-redeem">使用兑换码立即解锁</button>
                 <div class="vip-pw-sub-actions">
                   <button type="button" id="vip-paywall-all-plans">查看全部套餐 (¥6起) ›</button>
                   <button type="button" id="vip-paywall-close">稍后再说</button>
                 </div>`}
        </div>
      </div>
    `, 'vip-paywall');

    const useNowBtn = $('vip-paywall-use-now');
    if (useNowBtn) {
      useNowBtn.onclick = () => {
        closeSheet();
        if (!runPendingUnlockIfAny()) executePerkJump(perkCode);
      };
    }
    const claimBtn = $('vip-paywall-claim-trial');
    if (claimBtn) {
      claimBtn.onclick = () => claimTrial(true);
    }
    const redeemBtn = $('vip-paywall-redeem');
    if (redeemBtn) {
      redeemBtn.onclick = () => {
        closeSheet(false);
        openRedeem('', true);
      };
    }
    const allPlansBtn = $('vip-paywall-all-plans');
    if (allPlansBtn) {
      allPlansBtn.onclick = () => {
        pendingUnlockCallback = null;
        const originScreen = options.origin || (isVipPage(page) ? entryPage : page) || 'settings';
        closeSheet(false);
        if (page === 'vip-plans') return;
        entryPage = originScreen;
        fromBenefits = false;
        go('vip-plans');
        titleFocus();
      };
    }
    const closeBtn = $('vip-paywall-close');
    if (closeBtn) {
      closeBtn.onclick = () => {
        pendingUnlockCallback = null;
        closeSheet();
      };
    }
  }

  function openCrossBookOverview(targetMonth = '') {
    const ym = /^\d{4}-\d{2}$/.test(String(targetMonth || '')) ? targetMonth : currentMonthIso();
    if (!native?.crossBookOverview) {
      notify('请在 Android 应用中查看跨账本全局总览');
      return;
    }
    let res;
    try {
      res = JSON.parse(native.crossBookOverview(ym));
    } catch (_) {
      notify('读取跨账本汇总失败，请重试');
      return;
    }
    if (res?.vipRequired) {
      const pv = res.preview || {};
      const note = Number(pv.bookCount || 0) > 1
        ? `当前设备共有 ${pv.bookCount} 个账本、累计 ${pv.allTimeRecordCount || 0} 笔已入账流水，解锁即可穿透合并全部收支与分类占比。`
        : '支持将日常账本与旅行、家庭、副业等全部账本合并穿透统计，一眼掌握全局家庭现金流。';
      openPaywallSheet({
        perk: 'cross_book_overview',
        previewNote: note,
        onUnlocked: () => openCrossBookOverview(ym),
        origin: page || 'home',
      });
      return;
    }
    if (!res?.ok) {
      notify(res?.error || '跨账本汇总读取失败');
      return;
    }

    const books = Array.isArray(res.books) ? res.books : [];
    const cats = Array.isArray(res.topCategories) ? res.topCategories : [];
    const [yr, mo] = String(res.month || ym).split('-');
    const netPositive = Number(res.monthNetCents || 0) >= 0;

    const bookRowsHtml = books.map(b => {
      const pct = Math.max(0, Math.min(100, Number(b.sharePct || 0)));
      return `
        <button type="button" class="vip-cb-book-row" data-cb-select-book="${esc(b.uid || '')}" data-cb-book-name="${esc(b.name || '日常账本')}">
          <div class="vip-cb-book-top">
            <span class="vip-cb-book-name">
              <strong>${esc(b.name || '日常账本')}</strong>
              ${b.isDefault ? '<small class="vip-cb-badge">主账本</small>' : ''}
              ${b.isShared ? '<small class="vip-cb-badge is-mint">共享</small>' : ''}
            </span>
            <span class="vip-cb-book-amt tabular-nums">¥${esc(fmtYuan(b.monthExpenseCents || 0))} <small>(${pct.toFixed(1)}%)</small></span>
          </div>
          <div class="vip-cb-bar" aria-hidden="true"><i style="width:${res.monthExpenseCents > 0 ? Math.max(3, pct) : 0}%"></i></div>
          <div class="vip-cb-book-sub tabular-nums">
            <span>本月 ${Number(b.monthRecordCount ?? b.recordCount ?? 0)} 笔 · 收入 ¥${esc(fmtYuan(b.monthIncomeCents || 0))}</span>
            <span>累计已支 ¥${esc(fmtYuan(b.allTimeExpenseCents || 0))} ›</span>
          </div>
        </button>
      `;
    }).join('');

    const catHtml = cats.length
      ? `<div class="vip-cb-cats">${cats.map(c => `
          <span class="vip-cb-cat-pill tabular-nums">
            <b>${esc(c.category)}</b>
            <span>¥${esc(fmtYuan(c.amountCents))} · ${Number(c.sharePct || 0).toFixed(1)}%</span>
          </span>`).join('')}</div>`
      : '<p class="vip-cb-empty">当月各账本暂无支出记录，可切换上月查看</p>';

    const totalMonthRecords = Number(res.monthRecordCount ?? res.postedRecordCount ?? 0);
    showSheet('跨账本全局合并总览', `
      <div class="vip-cross-book-sheet">
        <div class="vip-cb-month-bar">
          <button type="button" class="vip-cb-nav" id="vip-cb-prev" aria-label="上个月">‹</button>
          <strong class="tabular-nums">${esc(yr)}年${Number(mo)}月 · 全 ${Number(res.bookCount || books.length || 1)} 本合并</strong>
          <button type="button" class="vip-cb-nav" id="vip-cb-next" aria-label="下个月">›</button>
        </div>
        <div class="vip-cb-hero">
          <div class="vip-cb-hero-main">
            <span>全账本合并实付支出（共 ${totalMonthRecords} 笔）</span>
            <strong class="tabular-nums">¥${esc(fmtYuan(res.monthExpenseCents || 0))}</strong>
          </div>
          <div class="vip-cb-hero-pair tabular-nums">
            <div><small>合并总收入</small><b>¥${esc(fmtYuan(res.monthIncomeCents || 0))}</b></div>
            <div><small>当月净结余</small><b class="${netPositive ? 'is-pos' : 'is-neg'}">${netPositive ? '+' : '-'}¥${esc(fmtYuan(Math.abs(Number(res.monthNetCents || 0))))}</b></div>
            <div><small>历史全本累计支出</small><b>¥${esc(fmtYuan(res.allTimeExpenseCents || 0))}</b></div>
          </div>
        </div>
        <section class="vip-cb-sec">
          <h4>各账本支出分布（点按可切入该账本）</h4>
          <div class="vip-cb-book-list">${bookRowsHtml}</div>
        </section>
        <section class="vip-cb-sec">
          <h4>全账本合并高频分类 Top 6</h4>
          ${catHtml}
        </section>
      </div>
    `, 'vip-cross-book');

    const prevBtn = $('vip-cb-prev');
    const nextBtn = $('vip-cb-next');
    if (prevBtn) prevBtn.onclick = () => openCrossBookOverview(shiftMonthIso(res.month, -1));
    if (nextBtn) nextBtn.onclick = () => openCrossBookOverview(shiftMonthIso(res.month, 1));
    $('sheet-content')?.querySelectorAll('[data-cb-select-book]').forEach(btn => {
      btn.onclick = () => {
        const uid = btn.dataset.cbSelectBook || null;
        closeSheet();
        window.LedgerBooks?.openLedgerForBook?.(uid);
      };
    });
  }

  function executePerkJump(perkCode) {
    switch (perkCode) {
      case 'multi_books':
        go('home');
        window.LedgerBooks?.openSwitcher?.();
        break;
      case 'cross_book_overview':
        openCrossBookOverview();
        break;
      case 'shared_books':
        if (LedgerThemes.current() === 'theme-2' && window.ThemeTwoLedgerBooks?.open) {
          window.ThemeTwoLedgerBooks.open(page || 'vip-benefits', 'shared');
        } else {
          go('home');
          window.LedgerBooks?.openSwitcher?.();
        }
        break;
      case 'cloud_media_quota':
        window.CloudAccount?.show?.();
        break;
      case 'reimburse_pack':
        if (LedgerThemes.current() === 'theme-2' && window.ThemeTwoReimbursements?.open) {
          window.ThemeTwoReimbursements.open('vip-benefits');
        } else {
          go('ledger');
        }
        break;
      case 'poster_stationery':
        if (window.LedgerAssetCfo?.openMonthlyReview) {
          window.LedgerAssetCfo.openMonthlyReview(null, 'vip-benefits');
        } else {
          go('stats');
        }
        break;
      case 'widget_skins':
        go('themes');
        window.ThemeTwoAppearanceStudio?.openTab?.('widgets');
        requestAnimationFrame(() => {
          document.getElementById('t2-widget-gallery')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
        break;
      case 'priority_support':
        window.LedgerSupport?.open?.('vip');
        break;
      default:
        break;
    }
  }

  if (ribbon) ribbon.onclick = () => enter('settings');
  if ($('vip-show-plans')) $('vip-show-plans').onclick = showPlans;
  if ($('vip-redeem-open')) $('vip-redeem-open').onclick = () => openRedeem();
  if ($('vip-plans-top-redeem')) $('vip-plans-top-redeem').onclick = () => openRedeem();
  if ($('vip-dock-redeem-code')) $('vip-dock-redeem-code').onclick = () => openRedeem();
  if ($('vip-benefits-redeem')) $('vip-benefits-redeem').onclick = () => openRedeem();
  if ($('vip-benefits-top-redeem')) $('vip-benefits-top-redeem').onclick = () => openRedeem();
  if ($('vip-channel-guide-btn')) $('vip-channel-guide-btn').onclick = openChannelGuide;
  if ($('vip-benefits-channel-guide')) $('vip-benefits-channel-guide').onclick = openChannelGuide;
  if ($('vip-trial-claim')) $('vip-trial-claim').onclick = () => claimTrial(false);
  if ($('vip-trial-renew')) $('vip-trial-renew').onclick = () => openRedeem();

  const perkButtonBindings = [
    ['vip-perk-books', 'multi_books'],
    ['vip-perk-cross-book', 'cross_book_overview'],
    ['vip-perk-shared', 'shared_books'],
    ['vip-perk-media', 'cloud_media_quota'],
    ['vip-perk-reimburse', 'reimburse_pack'],
    ['vip-perk-posters', 'poster_stationery'],
    ['vip-perk-skins', 'widget_skins'],
    ['vip-perk-support', 'priority_support'],
  ];
  for (const [btnId, code] of perkButtonBindings) {
    const btn = $(btnId);
    if (btn) btn.onclick = () => executePerkJump(code);
  }

  document.querySelectorAll('.vip-back').forEach(button => { button.onclick = back; });
  document.querySelectorAll('.vip-retry').forEach(button => { button.onclick = load; });
  if (track) {
    track.onchange = event => {
      selected = event.target.value;
      renderSelected();
      centerSelected();
    };
    if ('onscrollend' in track) {
      track.addEventListener('scrollend', selectVisiblePlan);
    } else {
      let settled;
      track.addEventListener('scroll', () => {
        clearTimeout(settled);
        settled = setTimeout(selectVisiblePlan, 140);
      }, { passive: true });
    }
  }

  renderRibbon();

    return {
    receive,
    redeemResult,
    trialResult,
    claimTrial: onUnlocked => {
      if (typeof onUnlocked === 'function') pendingUnlockCallback = onUnlocked;
      claimTrial(typeof onUnlocked === 'function');
    },
    isTrialEligible: isTrialEligibleNow,
    openRedeem: code => openRedeem(code, false),
    openChannelGuide,
    openPaywallSheet,
    openCrossBookOverview,
    onAuthCompletedOnPlans,
    accountChanged,
    pageChanged,
    back,
    submitRedeemFromHub,
    hasChannelGuide,
    overviewSnapshot: () => overview,
    matrixCatalog: () => matrixItems(),
    ensureLoaded: () => { if (!overview && native?.requestVipOverview) load(); },
    openFromAccountProfile: () => enter('account-profile'),
    enter,
    isActive: () => active() || !!account?.vipActive,
    returningFromBenefits: () => fromBenefits,
    entryPage: () => entryPage,
    restore: (from, entry) => {
      fromBenefits = !!from;
      entryPage = (entry === 'account-profile' || entry === 'ledger-books') ? entry : 'settings';
    },
  };
})();
