'use strict';

function themeTwoInviteHubPage(assets = 'themes/theme-2/assets/') {
  const safeAssets = String(assets || 'themes/theme-2/assets/').replace(/"/g, '&quot;');
  const backIcon = '<svg class="budget-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.2 3.2 5.4 8l4.8 4.8"/></svg>';
  return `
  <section id="invite-hub" class="screen app t2-invite-hub-screen" data-assets="${safeAssets}" aria-labelledby="ih-title" inert>
    <header class="ih-header">
      <button type="button" id="ih-back-btn" class="ih-back-btn" aria-label="返回">${backIcon}</button>
      <h1 id="ih-title" tabindex="-1">邀请与礼遇</h1>
      <button type="button" id="ih-head-action" class="ih-head-pill">活动规则</button>
    </header>
    <div class="ih-seg-wrap">
      <div class="ih-seg" role="tablist" aria-label="邀请与兑换场景切换">
        <button type="button" role="tab" id="ih-tab-vip" class="ih-seg-btn" data-ih-tab="vip" aria-selected="true"><i class="ih-seg-dot" aria-hidden="true"></i><span>VIP 邀请与兑换</span></button>
        <button type="button" role="tab" id="ih-tab-book" class="ih-seg-btn" data-ih-tab="book" aria-selected="false"><span>共享账本口令</span></button>
      </div>
    </div>
    <div id="ih-body" class="ih-body"></div>
  </section>`;
}

window.ThemeTwoInviteHub = (() => {
  const BOOK_STICKERS = {
    travel: 'flight.png',
    home: 'housing.png',
    decor: 'renovation.png',
    work: 'business.png',
    wedding: 'jewelry.png',
    car: 'car.png',
    study: 'education.png',
    baby: 'baby.png',
    pet: 'pet.png',
    gift: 'gift.png',
    daily: 'stationery.png',
  };

  const QUICK_SHARE_SCENES = [
    { key: 'trip', label: '结伴出游', icon: 'travel', presetName: '出游共记' },
    { key: 'home', label: '室友合租', icon: 'home', presetName: '合租公摊' },
    { key: 'family', label: '家庭公摊', icon: 'daily', presetName: '小家公摊' },
  ];

  const SVG = {
    spark: '<svg class="ih-ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.4 5.2L20 10.6l-5.6 2.4L12 18.2l-2.4-5.2L4 10.6l5.6-2.4Z" fill="currentColor" stroke="none"/></svg>',
    crown: '<svg class="ih-ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="m3 18 2-11 5 4 2-6 2 6 5-4 2 11H3Z"/></svg>',
    users: '<svg class="ih-ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    clip: '<svg class="ih-ico-xs" viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="4" width="8" height="4" rx="1.5"/><path d="M8 6H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-2"/></svg>',
    swap: '<svg class="ih-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10h14l-4-4M17 14H3l4 4"/></svg>',
    lock: '<svg class="ih-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
    shield: '<svg class="ih-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 4 7v5c0 5 3.5 8.5 8 9.8 4.5-1.3 8-4.8 8-9.8V7l-8-4Z"/><path d="m9 12 2 2 4-4"/></svg>',
    bolt: '<svg class="ih-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"/></svg>',
    book: '<svg class="ih-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/></svg>',
    palette: '<svg class="ih-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="13.5" cy="6.5" r=".6" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".6" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".6" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".6" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.9 0 1.6-.7 1.6-1.6 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6H16c3.3 0 6-2.7 6-6 0-4.9-4.5-8.6-10-8.6Z"/></svg>',
    chat: '<svg class="ih-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
    refresh: '<svg class="ih-ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.5-4.6L4 8m0-5v5h5m-5 5a8 8 0 0 0 14.5 4.6L20 16m0 5v-5h-5"/></svg>',
  };

  const ui = {
    tab: 'vip',          // 'vip' | 'book'
    submode: 'referral', // 'referral' | 'redeem'
    returnPage: 'settings',
    refDraft: '',
    vipDraft: '',
    bookDraft: '',
    refError: '',
    vipError: '',
    bookError: '',
    refBusy: false,
    vipBusy: false,
    bookBusy: false,
    rotatingBookUid: '',
  };

  const referralData = {
    accountId: null,
    loading: false,
    error: '',
    overview: null,
    requestId: '',
    redeemRequestId: '',
    seq: 0,
  };

  const vipRedeemState = {
    requestId: '',
    seq: 0,
  };

  function el(id) { return document.getElementById(id); }
  function bridge() { return window.LedgerNative || (typeof native !== 'undefined' ? native : null); }
  function assetsRoot() {
    const host = el('invite-hub');
    return host?.dataset?.assets || window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/';
  }
  function esc(v) {
    if (typeof window.escapeText === 'function') return window.escapeText(v);
    return String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
  function toast(msg) {
    if (typeof window.notify === 'function') window.notify(msg);
  }
  function isActiveScreen() {
    return typeof page === 'string' && page === 'invite-hub';
  }

  function readCloud() {
    const b = bridge();
    if (!b || typeof b.cloudState !== 'function') return { loggedIn: false };
    try {
      return JSON.parse(b.cloudState()) || { loggedIn: false };
    } catch (_) {
      return { loggedIn: false };
    }
  }

  function detectClipboardToken() {
    try {
      const b = bridge();
      return String(b?.detectClipboardRedeemCode?.() || '').trim().toUpperCase();
    } catch (_) {
      return '';
    }
  }

  function extractTokenType(raw) {
    const cleaned = String(raw || '').trim().toUpperCase();
    if (!cleaned) return null;
    const compact = cleaned.replace(/[\s-]+/g, '');
    const bookMatch = /77BOOK([A-HJ-NP-Z2-9]{6})/.exec(compact);
    if (bookMatch) return { kind: 'book', suffix: bookMatch[1], full: `77BOOK-${bookMatch[1]}` };
    const invMatch = /77INV([A-HJ-NP-Z2-9]{6})/.exec(compact);
    if (invMatch) return { kind: 'referral', suffix: invMatch[1], full: `77INV-${invMatch[1]}` };
    const vipMatch = /77VIP([A-HJ-NP-Z2-9]{12})/.exec(compact);
    if (vipMatch) {
      const s = vipMatch[1];
      const grouped = `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
      return { kind: 'redeem', suffix: grouped, full: `77VIP-${grouped}` };
    }
    return null;
  }

  function formatVipSuffix(raw) {
    const compact = String(raw || '').toUpperCase().replace(/^77VIP[-\s]*/i, '').replace(/[^A-Z0-9]/g, '').slice(0, 12);
    const parts = [];
    for (let i = 0; i < compact.length; i += 4) parts.push(compact.slice(i, i + 4));
    return parts.join('-');
  }

  function formatShortDate(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) {
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoStr));
      return m ? `${Number(m[2])}月${Number(m[3])}日` : String(isoStr).slice(0, 10);
    }
    return `${d.getMonth() + 1}月${d.getDate()}日`;
  }

  function copyPlainOrShare(label, text, okToast) {
    const b = bridge();
    if (b?.copyText) {
      if (b.copyText(label, text)) toast(okToast);
      else toast('复制失败，请长按口令手动复制');
      return;
    }
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(() => toast(okToast)).catch(() => toast('请长按口令手动复制'));
    } else {
      toast(okToast);
    }
  }

  function requestReferralOverviewIfNeeded(force = false) {
    const acc = readCloud();
    if (!acc?.loggedIn) {
      referralData.accountId = null;
      referralData.overview = null;
      referralData.error = '';
      referralData.loading = false;
      return;
    }
    const b = bridge();
    if (!b?.requestReferralOverview) {
      referralData.loading = false;
      referralData.error = '请在 Android 应用中读取邀请礼遇信息';
      return;
    }
    if (!force && referralData.accountId === acc.accountId && (referralData.overview || referralData.loading)) {
      return;
    }
    referralData.accountId = acc.accountId;
    referralData.loading = true;
    referralData.error = '';
    referralData.requestId = `ih-ref:${Date.now()}:${++referralData.seq}`;
    b.requestReferralOverview(referralData.requestId);
  }

  function readSharedBooks() {
    const b = bridge();
    if (!b || typeof b.ledgerBooks !== 'function') return { ok: true, books: [], vipActive: false };
    const curMonth = typeof month === 'string' && /^\d{4}-\d{2}$/.test(month)
      ? month
      : new Date().toISOString().slice(0, 7);
    try {
      const parsed = JSON.parse(b.ledgerBooks(curMonth));
      if (!parsed?.ok) return { ok: false, error: parsed?.error || '账本读取失败', books: [] };
      const all = Array.isArray(parsed.books) ? parsed.books : [];
      return {
        ok: true,
        vipActive: !!parsed.vipActive,
        books: all.filter(item => item?.shared?.isShared),
      };
    } catch (_) {
      return { ok: false, error: '账本读取失败，请重试', books: [] };
    }
  }

  function copyBookInvite(book, codeOnly = false) {
    const code = book?.shared?.inviteCode || '';
    if (!code) {
      toast('请先完成一次云同步以获取共享口令');
      return;
    }
    if (codeOnly) {
      copyPlainOrShare('77记账共享口令', code, `已复制共享口令 ${code}`);
      return;
    }
    const b = bridge();
    const pwaUrl = String(b?.companionPwaUrl?.() || '').trim();
    const shareText = pwaUrl
      ? `邀请你加入「${book.name}」共享账本（邀请码：${code}）\n安卓端：在77记账输入邀请码加入\niPhone / 电脑浏览器直达：${pwaUrl}?join=${encodeURIComponent(code)}`
      : `邀请你加入「${book.name}」共享账本，打开 77记账输入口令 ${code} 即可免费共记！`;
    const okMsg = pwaUrl ? '已复制共享邀请文案（含跨端直达链接）' : `已复制共享邀请口令 ${code}`;
    copyPlainOrShare('77记账共享邀请码', shareText, okMsg);
  }

  function openRulesSheet() {
    if (typeof window.showSheet !== 'function') return;
    window.showSheet('邀请与兑换说明', `
      <div class="vip-channel-sheet">
        <p class="sheet-copy"><strong>1. 好友互赠 VIP（77INV）</strong><br/>每位登录用户拥有专属 <code>77INV-</code> 邀请码。新注册 30 天内的好友记下至少 1 笔账单并完成云端同步后填入你的邀请码，你与好友各得 <strong>7 天 VIP</strong>（邀请人数无上限，时长自动顺延）。</p>
        <p class="sheet-copy"><strong>2. 共享账本口令（77BOOK）</strong><br/>发起共享账本后生成 <code>77BOOK-</code> 口令，受邀亲友无需开通 VIP 即可免费加入协作（每本上限 5 人）。仅该共享账本的流水与预算互通，你的日常账本、个人资产与票据原图严格隔离。</p>
        <p class="sheet-copy"><strong>3. 官方会员卡密（77VIP）</strong><br/>持月卡、年卡或终身 <code>77VIP-</code> 兑换码可直接激活或顺延现有会员有效期。</p>
        <div class="sheet-actions">
          <button type="button" class="primary" id="ih-rules-ok">我知道了</button>
        </div>
      </div>
    `, 'invite-rules');
    el('ih-rules-ok')?.addEventListener('click', () => window.closeSheet?.());
  }

  function syncChrome() {
    const tabVip = el('ih-tab-vip');
    const tabBook = el('ih-tab-book');
    const headAct = el('ih-head-action');
    const isBook = ui.tab === 'book';

    if (tabVip) {
      tabVip.setAttribute('aria-selected', isBook ? 'false' : 'true');
      tabVip.innerHTML = `${isBook ? '' : '<i class="ih-seg-dot" aria-hidden="true"></i>'}<span>VIP 邀请与兑换</span>`;
    }
    if (tabBook) {
      tabBook.setAttribute('aria-selected', isBook ? 'true' : 'false');
      tabBook.innerHTML = `${isBook ? '<i class="ih-seg-dot" aria-hidden="true"></i>' : ''}<span>共享账本口令</span>`;
    }
    if (headAct) {
      if (isBook) {
        headAct.textContent = '＋ 新建共记';
        headAct.onclick = () => {
          if (window.ThemeTwoSharedAA?.openCreate) window.ThemeTwoSharedAA.openCreate();
          else if (window.ThemeTwoSharedAA?.open) window.ThemeTwoSharedAA.open();
        };
      } else if (ui.submode === 'redeem') {
        headAct.textContent = '查看套餐 ›';
        headAct.onclick = () => {
          if (window.LedgerVip?.showPlans) window.LedgerVip.showPlans();
          else if (typeof window.go === 'function') window.go('vip-plans');
        };
      } else {
        headAct.textContent = '活动规则';
        headAct.onclick = () => openRulesSheet();
      }
    }
  }

  function bindHeaderOnce() {
    const backBtn = el('ih-back-btn');
    if (backBtn && !backBtn._ihBound) {
      backBtn._ihBound = true;
      backBtn.onclick = () => back();
    }
    const tabVip = el('ih-tab-vip');
    if (tabVip && !tabVip._ihBound) {
      tabVip._ihBound = true;
      tabVip.onclick = () => {
        if (ui.tab === 'vip') return;
        ui.tab = 'vip';
        render();
      };
    }
    const tabBook = el('ih-tab-book');
    if (tabBook && !tabBook._ihBound) {
      tabBook._ihBound = true;
      tabBook.onclick = () => {
        if (ui.tab === 'book') return;
        ui.tab = 'book';
        render();
      };
    }
  }

  function renderVipReferralBody(body, assets) {
    const acc = readCloud();
    const ov = referralData.overview;
    if (acc.loggedIn && !ov && !referralData.loading && !referralData.error) {
      requestReferralOverviewIfNeeded(false);
    }
    if (ov?.inviteCode) {
      window.__ledgerReferralCode = ov.inviteCode;
    }

    const invitedCount = Number(ov?.invitedCount || 0);
    const rewardDays = Number(ov?.totalRewardDays || 0);
    const redeemed = ov?.redeemedByMe || null;
    const detected = detectClipboardToken();
    const parsedClip = extractTokenType(detected);

    let clipBannerHtml = '';
    if (parsedClip?.kind === 'referral' && parsedClip.full !== ov?.inviteCode && parsedClip.suffix !== ui.refDraft && !redeemed) {
      clipBannerHtml = `<button type="button" class="ih-clip-strip" id="ih-ref-clip-btn">
        <span class="ih-clip-left">${SVG.clip}<span>识别到剪贴板好友码 <b>${esc(parsedClip.full)}</b></span></span>
        <span class="ih-clip-cta">点此填入 ›</span>
      </button>`;
    } else if (parsedClip?.kind === 'redeem') {
      clipBannerHtml = `<button type="button" class="ih-clip-strip" id="ih-jump-redeem-clip">
        <span class="ih-clip-left">${SVG.clip}<span>识别到 VIP 兑换码 <b>${esc(parsedClip.full)}</b></span></span>
        <span class="ih-clip-cta">去激活 ›</span>
      </button>`;
    } else if (parsedClip?.kind === 'book') {
      clipBannerHtml = `<button type="button" class="ih-clip-strip" id="ih-jump-book-clip">
        <span class="ih-clip-left">${SVG.clip}<span>识别到共享账本口令 <b>${esc(parsedClip.full)}</b></span></span>
        <span class="ih-clip-cta">去加入 ›</span>
      </button>`;
    }

    let myCodeBoxHtml = '';
    if (!acc.loggedIn) {
      myCodeBoxHtml = `
        <div class="ih-my-code-box">
          <div class="ih-code-meta">
            <span class="ih-code-caption">我的专属 VIP 邀请码</span>
            <strong class="ih-code-val is-muted">登录后生成专属 77INV 口令</strong>
          </div>
          <div class="ih-code-actions">
            <button type="button" class="ih-btn-jelly" id="ih-login-btn">登录领码</button>
          </div>
        </div>`;
    } else if (referralData.loading && !ov) {
      myCodeBoxHtml = `
        <div class="ih-my-code-box">
          <div class="ih-code-meta">
            <span class="ih-code-caption">我的专属 VIP 邀请码</span>
            <strong class="ih-code-val is-muted">正在同步你的专属邀请券…</strong>
          </div>
        </div>`;
    } else if (ov?.inviteCode) {
      myCodeBoxHtml = `
        <div class="ih-my-code-box">
          <div class="ih-code-meta">
            <span class="ih-code-caption">我的专属 VIP 邀请码</span>
            <strong class="ih-code-val" id="ih-my-ref-code">${esc(ov.inviteCode)}</strong>
          </div>
          <div class="ih-code-actions">
            <button type="button" class="ih-btn-well" id="ih-copy-raw-code">复制码</button>
            <button type="button" class="ih-btn-jelly" id="ih-copy-share-text">发口令邀友</button>
          </div>
        </div>`;
    } else {
      myCodeBoxHtml = `
        <div class="ih-my-code-box">
          <div class="ih-code-meta">
            <span class="ih-code-caption">我的专属 VIP 邀请码</span>
            <strong class="ih-code-val is-muted">${esc(referralData.error || '暂时无法读取邀请码')}</strong>
          </div>
          <div class="ih-code-actions">
            <button type="button" class="ih-btn-well" id="ih-retry-ref">重试</button>
          </div>
        </div>`;
    }

    const statHtml = acc.loggedIn && ov
      ? `<span>已邀 <b>${invitedCount}</b> 人</span><span class="ih-stat-sep">·</span><span>累计获赠 <b>${rewardDays} 天</b> 会员</span>`
      : `<span>新友 30 天内记 1 笔并云同步，双方即时到账</span>`;

    const redeemControlHtml = redeemed
      ? `<div class="ih-redeemed-banner" role="status">
          <span>✓ 已领好友新人礼 <b>${esc(redeemed.inviteCode)}</b></span>
          <strong>+${Number(redeemed.rewardDays || 7)} 天 VIP</strong>
        </div>`
      : `<form id="ih-ref-form" class="ih-capsule-form" novalidate>
          <div class="ih-capsule-bar${ui.refError ? ' is-invalid' : ''}" id="ih-ref-bar">
            <span class="ih-prefix" aria-hidden="true">77INV</span>
            <input id="ih-ref-input" class="ih-code-input" type="text"
              autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false"
              maxlength="24" placeholder="输入好友 6 位邀请码" aria-label="好友 VIP 邀请码"
              value="${esc(ui.refDraft)}" />
            <button type="button" class="ih-paste-btn" id="ih-ref-paste"${ui.refDraft ? ' hidden' : ''}>粘贴</button>
            <button type="submit" class="ih-capsule-submit" id="ih-ref-submit"${ui.refBusy ? ' disabled' : ''}>${ui.refBusy ? '领取中…' : '立即互赠'}</button>
          </div>
          <p id="ih-ref-error" class="ih-form-error" role="alert"${ui.refError ? '' : ' hidden'}>${esc(ui.refError)}</p>
        </form>`;

    const history = Array.isArray(ov?.history) ? ov.history : [];
    const totalFootprints = history.length + (redeemed ? 1 : 0);
    const qualTagsHtml = acc.loggedIn && ov
      ? `<div class="ih-qual-tags">
          <span class="ih-qual-tag${ov.withinNewUserWindow ? '' : ' is-wait'}">${ov.withinNewUserWindow ? '✓ 新户30天内' : '老友可邀新领礼'}</span>
          <span class="ih-qual-tag${ov.hasSyncedBill ? '' : ' is-wait'}">${ov.hasSyncedBill ? '✓ 已云同步' : '待记1笔上云'}</span>
        </div>`
      : '';

    const rows = [];
    history.forEach((item, idx) => {
      const name = String(item.invitee_name || '好友');
      const initial = name.replace(/[*@\s]/g, '').slice(0, 1).toUpperCase() || '友';
      const tone = idx % 2 === 0 ? 'is-mint' : 'is-peach';
      const dateTxt = formatShortDate(item.created_at);
      rows.push(`<div class="ih-row">
        <div class="ih-row-avatar ${tone}">${esc(initial)}</div>
        <div class="ih-row-main">
          <div class="ih-row-title"><span>好友 ${esc(name)} 填入你的邀请码</span></div>
          <div class="ih-row-sub">${dateTxt ? `${esc(dateTxt)} · ` : ''}已记账同步，双方即时到账</div>
        </div>
        <span class="ih-reward-pill is-mint">+${Number(item.reward_days || 7)} 天 VIP</span>
      </div>`);
    });
    if (redeemed) {
      const dateTxt = formatShortDate(redeemed.redeemedAt);
      rows.push(`<div class="ih-row">
        <div class="ih-row-avatar is-butter">礼</div>
        <div class="ih-row-main">
          <div class="ih-row-title"><span>新户绑定好友礼</span><span class="ih-mono-chip">${esc(redeemed.inviteCode)}</span></div>
          <div class="ih-row-sub">${dateTxt ? `${esc(dateTxt)} · ` : ''}首次受邀新人奖励</div>
        </div>
        <span class="ih-reward-pill is-peach">+${Number(redeemed.rewardDays || 7)} 天 VIP</span>
      </div>`);
    }
    if (!rows.length) {
      rows.push(`<div class="ih-row">
        <div class="ih-row-sticker"><img src="${esc(assets)}category-icons/gift.png" alt="" draggable="false"/></div>
        <div class="ih-row-main">
          <div class="ih-row-title"><span>${acc.loggedIn ? '暂未产生互赠记录' : '登录后开启好友互赠礼遇'}</span></div>
          <div class="ih-row-sub">${acc.loggedIn ? '分享上方口令给新友，各领 7 天 VIP 且人数不限' : '登录云账号即可获取专属邀请码与新人资格'}</div>
        </div>
        ${acc.loggedIn && ov?.inviteCode
          ? '<button type="button" class="ih-row-btn" id="ih-empty-share-btn">复制口令</button>'
          : (!acc.loggedIn ? '<button type="button" class="ih-row-btn" id="ih-empty-login-btn">去登录</button>' : '')}
      </div>`);
    }

    body.innerHTML = `
      <section class="ih-ticket" aria-label="VIP 好友互赠礼遇券">
        <div class="ih-ticket-upper">
          <div class="ih-upper-top">
            <div class="ih-upper-copy">
              <span class="ih-eyebrow is-butter">${SVG.spark}<span>好友互赠 · 各得 +7 天</span></span>
              <h2 class="ih-upper-title">邀新友记一笔，同享 VIP</h2>
              <div class="ih-upper-stat">${statHtml}</div>
            </div>
            <img class="ih-clay-art" src="${esc(assets)}invite-vip-clay.webp" alt="" decoding="async" draggable="false"/>
          </div>
          ${myCodeBoxHtml}
        </div>

        <div class="ih-seam" aria-hidden="true">
          <i class="ih-seam-notch is-left"></i>
          <div class="ih-seam-line"></div>
          <i class="ih-seam-notch is-right"></i>
        </div>

        <div class="ih-ticket-lower">
          <div class="ih-step-trio" aria-label="互赠三步流程">
            <div class="ih-step-node">
              <span class="ih-step-num is-1">1</span>
              <div class="ih-step-txt"><strong>新友注册</strong><small>30天内新号</small></div>
            </div>
            <div class="ih-step-node">
              <span class="ih-step-num is-2">2</span>
              <div class="ih-step-txt"><strong>记账同步</strong><small>记1笔上云</small></div>
            </div>
            <div class="ih-step-node">
              <span class="ih-step-num is-3">3</span>
              <div class="ih-step-txt"><strong>各得 7 天</strong><small>自动顺延</small></div>
            </div>
          </div>

          <div class="ih-stub-divider"></div>

          <div class="ih-submode-bar">
            <span class="ih-submode-label">口令快捷核销</span>
            <div class="ih-submode-pills" role="group" aria-label="切换核销口令类型">
              <button type="button" class="ih-submode-pill" data-ih-submode="referral" aria-pressed="true">好友码 +7天</button>
              <button type="button" class="ih-submode-pill" data-ih-submode="redeem" aria-pressed="false">VIP 激活码</button>
            </div>
          </div>

          ${clipBannerHtml}
          ${redeemControlHtml}
        </div>
      </section>

      <section class="ih-sec" aria-label="礼遇足迹">
        <div class="ih-sec-head">
          <div class="ih-sec-title">
            <span>礼遇足迹</span>
            ${totalFootprints > 0 ? `<span class="ih-sec-count">${totalFootprints}</span>` : ''}
          </div>
          ${qualTagsHtml}
        </div>
        <div class="ih-list-surface">${rows.join('')}</div>
      </section>

      <p class="ih-foot-whisper">年度账单与成就海报开启「附带邀请码」也可自动累计获赠</p>
    `;

    bindSubmodeSwitch(body);

    el('ih-login-btn')?.addEventListener('click', () => window.CloudAccount?.show?.());
    el('ih-empty-login-btn')?.addEventListener('click', () => window.CloudAccount?.show?.());
    el('ih-retry-ref')?.addEventListener('click', () => {
      requestReferralOverviewIfNeeded(true);
      render();
    });
    const shareCopyHandler = () => {
      if (!ov?.inviteCode) return;
      const shareText = `我在用 77记账，注册后记一笔账并完成云同步，填入我的邀请码 ${ov.inviteCode}，我们各得 7 天 VIP！`;
      copyPlainOrShare('邀请码口令', shareText, '已复制邀请口令，发给好友即可各领 7 天 VIP');
    };
    el('ih-copy-raw-code')?.addEventListener('click', () => {
      if (ov?.inviteCode) copyPlainOrShare('77记账邀请码', ov.inviteCode, `已复制邀请码 ${ov.inviteCode}`);
    });
    el('ih-copy-share-text')?.addEventListener('click', shareCopyHandler);
    el('ih-empty-share-btn')?.addEventListener('click', shareCopyHandler);

    el('ih-ref-clip-btn')?.addEventListener('click', () => {
      if (!parsedClip) return;
      ui.refDraft = parsedClip.suffix;
      ui.refError = '';
      render();
      el('ih-ref-input')?.focus({ preventScroll: true });
    });
    el('ih-jump-redeem-clip')?.addEventListener('click', () => {
      if (!parsedClip) return;
      ui.submode = 'redeem';
      ui.vipDraft = parsedClip.suffix;
      ui.vipError = '';
      render();
    });
    el('ih-jump-book-clip')?.addEventListener('click', () => {
      if (!parsedClip) return;
      ui.tab = 'book';
      ui.bookDraft = parsedClip.suffix;
      ui.bookError = '';
      render();
    });

    const refInput = el('ih-ref-input');
    const refBar = el('ih-ref-bar');
    if (refInput && refBar) {
      refInput.onfocus = () => refBar.classList.add('is-focused');
      refInput.onblur = () => refBar.classList.remove('is-focused');
      refInput.oninput = () => {
        const raw = refInput.value.toUpperCase();
        const cross = extractTokenType(raw);
        if (cross?.kind === 'redeem') {
          ui.submode = 'redeem';
          ui.vipDraft = cross.suffix;
          ui.vipError = '';
          toast('已自动切换至 VIP 激活码通道');
          render();
          el('vip-redeem-input')?.focus({ preventScroll: true });
          return;
        }
        if (cross?.kind === 'book') {
          ui.tab = 'book';
          ui.bookDraft = cross.suffix;
          ui.bookError = '';
          toast('已自动切换至共享账本口令通道');
          render();
          el('ih-book-input')?.focus({ preventScroll: true });
          return;
        }
        const cleaned = raw.replace(/^77INV[-\s]*/i, '').replace(/[^A-Z0-9]/g, '').slice(0, 6);
        refInput.value = cleaned;
        ui.refDraft = cleaned;
        const pBtn = el('ih-ref-paste');
        if (pBtn) pBtn.hidden = Boolean(cleaned);
        if (ui.refError) {
          ui.refError = '';
          refBar.classList.remove('is-invalid');
          const errEl = el('ih-ref-error');
          if (errEl) errEl.hidden = true;
        }
      };
    }

    el('ih-ref-paste')?.addEventListener('click', async () => {
      const clip = detectClipboardToken();
      if (clip) {
        applySmartToken(clip);
        return;
      }
      if (navigator.clipboard?.readText) {
        try {
          const txt = await navigator.clipboard.readText();
          if (txt && txt.trim()) {
            applySmartToken(txt.trim());
            return;
          }
        } catch (_) {}
      }
      toast('未识别到剪贴板口令，请直接输入或长按粘贴');
      refInput?.focus({ preventScroll: true });
    });

    el('ih-ref-form')?.addEventListener('submit', e => {
      e.preventDefault();
      if (ui.refBusy) return;
      submitReferralCode(refInput ? refInput.value : ui.refDraft);
    });
  }

  function renderVipRedeemBody(body, assets) {
    const acc = readCloud();
    const vipState = window.LedgerVip?.overviewSnapshot?.() || null;
    const member = vipState?.membership || null;
    const hasGuide = Boolean(window.LedgerVip?.hasChannelGuide?.());
    const detected = detectClipboardToken();
    const parsedClip = extractTokenType(detected);

    let clipBannerHtml = '';
    if (parsedClip?.kind === 'redeem' && parsedClip.suffix !== ui.vipDraft) {
      clipBannerHtml = `<button type="button" class="ih-clip-strip" id="ih-vip-clip-btn">
        <span class="ih-clip-left">${SVG.clip}<span>识别到剪贴板兑换码 <b>${esc(parsedClip.full)}</b></span></span>
        <span class="ih-clip-cta">点此填入 ›</span>
      </button>`;
    } else if (parsedClip?.kind === 'referral') {
      clipBannerHtml = `<button type="button" class="ih-clip-strip" id="ih-vip-to-ref-clip">
        <span class="ih-clip-left">${SVG.clip}<span>识别到好友互赠码 <b>${esc(parsedClip.full)}</b></span></span>
        <span class="ih-clip-cta">去领7天 ›</span>
      </button>`;
    }

    let badgeText = '待激活会员';
    let badgeTone = '';
    if (!acc.loggedIn) {
      badgeText = '点击登录账号';
    } else if (member) {
      badgeText = member.expiresOn === null
        ? '终身 VIP 有效'
        : `${member.expiresOn} 到期`;
      badgeTone = ' is-mint';
    } else if (acc.vipActive) {
      badgeText = acc.vipIsTrial ? '7 天体验生效中' : 'VIP 会员生效中';
      badgeTone = ' is-mint';
    }

    const acctStripHtml = acc.loggedIn
      ? `<div class="ih-acct-strip">
          <div class="ih-acct-user">
            <img src="${esc(assets)}profile-avatar.webp" alt="" draggable="false"/>
            <span>兑换账号：${esc(acc.username || '已登录用户')}</span>
          </div>
          <span class="ih-acct-badge${badgeTone}">${esc(badgeText)}</span>
        </div>`
      : `<button type="button" class="ih-acct-strip" id="ih-redeem-login-strip" style="width:100%">
          <div class="ih-acct-user">
            <img src="${esc(assets)}profile-avatar.webp" alt="" draggable="false"/>
            <span>尚未登录 · 请先登录接收会员权益的账号</span>
          </div>
          <span class="ih-acct-badge">去登录 ›</span>
        </button>`;

    const lowerRows = [];
    if (hasGuide) {
      lowerRows.push(`<div class="ih-row">
        <div class="ih-row-sticker"><img src="${esc(assets)}category-icons/gift.png" alt="" draggable="false"/></div>
        <div class="ih-row-main">
          <div class="ih-row-title"><span>加入内测微信群 · 获取兑换码</span></div>
          <div class="ih-row-sub">扫码进群交流反馈与获取 77VIP 兑换码</div>
        </div>
        <button type="button" class="ih-row-btn" id="ih-open-guide-btn">扫码进群 ›</button>
      </div>`);
    }

    const canTrial = !acc.loggedIn || vipState?.trialEligible === true;
    if (canTrial && !acc.vipActive) {
      lowerRows.push(`<div class="ih-row">
        <div class="ih-row-sticker"><img src="${esc(assets)}category-icons/party.png" alt="" draggable="false"/></div>
        <div class="ih-row-main">
          <div class="ih-row-title"><span>新人免费体验 7 天 VIP</span></div>
          <div class="ih-row-sub">免绑卡零扣费，到期后历史自定义账本完整保留</div>
        </div>
        <button type="button" class="ih-row-btn" id="ih-claim-trial-btn">免费试用</button>
      </div>`);
    }

    if (acc.loggedIn && member) {
      const planNames = { monthly: '月度 VIP', yearly: '年度 VIP', lifetime: '终身 VIP' };
      const pName = member.isTrial ? '7 天体验会员' : (planNames[member.planCode] || 'VIP 会员');
      const expDesc = member.expiresOn === null ? '终身有效 · 全平台云端同步' : `有效期至 ${member.expiresOn} · 兑换新码自动顺延`;
      lowerRows.push(`<div class="ih-row">
        <div class="ih-row-sticker"><img src="${esc(assets)}category-icons/membership.png" alt="" draggable="false"/></div>
        <div class="ih-row-main">
          <div class="ih-row-title"><span>当前生效：${esc(pName)}</span></div>
          <div class="ih-row-sub">${esc(expDesc)}</div>
        </div>
        <span class="ih-reward-pill is-butter">${member.expiresOn === null ? '终身' : '生效中'}</span>
      </div>`);
    }

    lowerRows.push(`<div class="ih-row">
      <div class="ih-row-sticker"><img src="${esc(assets)}category-icons/savings.png" alt="" draggable="false"/></div>
      <div class="ih-row-main">
        <div class="ih-row-title"><span>对比月度 · 年度 · 终身会员方案</span></div>
        <div class="ih-row-sub">查看完整权益矩阵与参考价格</div>
      </div>
      <button type="button" class="ih-row-btn is-well" id="ih-view-plans-btn">查看套餐 ›</button>
    </div>`);

    body.innerHTML = `
      <section class="ih-ticket" aria-label="VIP 官方卡密激活券">
        <div class="ih-ticket-upper is-champagne">
          <div class="ih-upper-top">
            <div class="ih-upper-copy">
              <span class="ih-eyebrow is-butter">${SVG.crown}<span>官方会员卡密 · 即刻激活</span></span>
              <h2 class="ih-upper-title">兑换 77VIP 尊享会员卡</h2>
              <div class="ih-upper-stat"><span>支持月卡 · 年卡 · 终身卡，自动顺延时长</span></div>
            </div>
            <img class="ih-clay-art" src="${esc(assets)}invite-vip-clay.webp" alt="" decoding="async" draggable="false"/>
          </div>
          ${acctStripHtml}
        </div>

        <div class="ih-seam" aria-hidden="true">
          <i class="ih-seam-notch is-left"></i>
          <div class="ih-seam-line"></div>
          <i class="ih-seam-notch is-right"></i>
        </div>

        <div class="ih-ticket-lower">
          <div class="ih-submode-bar">
            <span class="ih-submode-label">输入 77VIP 会员激活码</span>
            <div class="ih-submode-pills" role="group" aria-label="切换核销口令类型">
              <button type="button" class="ih-submode-pill" data-ih-submode="referral" aria-pressed="false">好友码 +7天</button>
              <button type="button" class="ih-submode-pill" data-ih-submode="redeem" aria-pressed="true">VIP 激活码</button>
            </div>
          </div>

          ${clipBannerHtml}

          <form id="vip-redeem-form" class="ih-capsule-form" novalidate>
            <div class="ih-capsule-bar${ui.vipError ? ' is-invalid' : ''}" id="ih-vip-bar">
              <span class="ih-prefix is-gold" aria-hidden="true">77VIP</span>
              <input id="vip-redeem-input" name="code" class="ih-code-input" type="text"
                autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false"
                maxlength="32" placeholder="XXXX-XXXX-XXXX" aria-label="VIP 会员兑换码"
                value="${esc(ui.vipDraft)}" required />
              <button type="button" class="ih-paste-btn" id="ih-vip-paste"${ui.vipDraft ? ' hidden' : ''}>粘贴</button>
              <button type="submit" class="ih-capsule-submit" id="vip-redeem-submit"${ui.vipBusy ? ' disabled' : ''}>${ui.vipBusy ? '激活中…' : '立即激活'}</button>
            </div>
            <p id="vip-redeem-error" class="ih-form-error" role="alert"${ui.vipError ? '' : ' hidden'}>${esc(ui.vipError)}</p>
          </form>

          <div class="ih-perk-quad" aria-label="VIP 核心特权">
            <button type="button" class="ih-perk-chip" data-ih-perk="capsule">
              <span class="ih-perk-dot is-peach">${SVG.bolt}</span>
              <span>灵动胶囊自动记</span>
            </button>
            <button type="button" class="ih-perk-chip" data-ih-perk="books">
              <span class="ih-perk-dot is-mint">${SVG.book}</span>
              <span>多账本与云共记</span>
            </button>
            <button type="button" class="ih-perk-chip" data-ih-perk="skins">
              <span class="ih-perk-dot is-lav">${SVG.palette}</span>
              <span>奶油蜜桃专属皮肤</span>
            </button>
            <button type="button" class="ih-perk-chip" data-ih-perk="support">
              <span class="ih-perk-dot is-butter">${SVG.chat}</span>
              <span>1对1 优先客服</span>
            </button>
          </div>
        </div>
      </section>

      <section class="ih-sec" aria-label="获取指引与会员服务">
        <div class="ih-sec-head">
          <div class="ih-sec-title"><span>获取指引与会员状态</span></div>
          <button type="button" class="ih-sec-link" id="ih-go-vip-home">会员中心 ›</button>
        </div>
        <div class="ih-list-surface">${lowerRows.join('')}</div>
      </section>

      <p class="ih-foot-whisper">任意粘贴 77INV · 77BOOK · 77VIP 口令均可自动识别分流</p>
    `;

    bindSubmodeSwitch(body);

    el('ih-redeem-login-strip')?.addEventListener('click', () => window.CloudAccount?.show?.());
    el('ih-open-guide-btn')?.addEventListener('click', () => window.LedgerVip?.openChannelGuide?.());
    el('ih-claim-trial-btn')?.addEventListener('click', () => window.LedgerVip?.claimTrial?.());
    el('ih-view-plans-btn')?.addEventListener('click', () => {
      if (window.LedgerVip?.showPlans) window.LedgerVip.showPlans();
      else if (typeof window.go === 'function') window.go('vip-plans');
    });
    el('ih-go-vip-home')?.addEventListener('click', () => {
      if (window.LedgerVip?.enter) window.LedgerVip.enter('settings');
      else if (typeof window.go === 'function') window.go('vip-plans');
    });

    body.querySelectorAll('[data-ih-perk]').forEach(btn => {
      btn.onclick = () => {
        const k = btn.dataset.ihPerk;
        if (k === 'capsule' && typeof window.openRecognitionSettings === 'function') window.openRecognitionSettings();
        else if (k === 'books') {
          if (window.ThemeTwoLedgerBooks?.open) window.ThemeTwoLedgerBooks.open('invite-hub');
          else window.LedgerBooks?.openSwitcher?.();
        } else if (k === 'skins' && typeof window.go === 'function') window.go('themes');
        else if (k === 'support') {
          if (window.ThemeTwoHelpFeedback?.open) window.ThemeTwoHelpFeedback.open('invite-hub');
          else if (typeof window.go === 'function') window.go('help-feedback');
        }
      };
    });

    el('ih-vip-clip-btn')?.addEventListener('click', () => {
      if (!parsedClip) return;
      ui.vipDraft = parsedClip.suffix;
      ui.vipError = '';
      render();
      el('vip-redeem-input')?.focus({ preventScroll: true });
    });
    el('ih-vip-to-ref-clip')?.addEventListener('click', () => {
      if (!parsedClip) return;
      ui.submode = 'referral';
      ui.refDraft = parsedClip.suffix;
      ui.refError = '';
      render();
    });

    const vipInput = el('vip-redeem-input');
    const vipBar = el('ih-vip-bar');
    if (vipInput && vipBar) {
      vipInput.onfocus = () => vipBar.classList.add('is-focused');
      vipInput.onblur = () => vipBar.classList.remove('is-focused');
      vipInput.oninput = () => {
        const raw = vipInput.value.toUpperCase();
        const cross = extractTokenType(raw);
        if (cross?.kind === 'referral') {
          ui.submode = 'referral';
          ui.refDraft = cross.suffix;
          ui.refError = '';
          toast('已自动切换至好友邀请码通道');
          render();
          el('ih-ref-input')?.focus({ preventScroll: true });
          return;
        }
        if (cross?.kind === 'book') {
          ui.tab = 'book';
          ui.bookDraft = cross.suffix;
          ui.bookError = '';
          toast('已自动切换至共享账本口令通道');
          render();
          el('ih-book-input')?.focus({ preventScroll: true });
          return;
        }
        const formatted = formatVipSuffix(raw);
        vipInput.value = formatted;
        ui.vipDraft = formatted;
        const pBtn = el('ih-vip-paste');
        if (pBtn) pBtn.hidden = Boolean(formatted);
        if (ui.vipError) {
          ui.vipError = '';
          vipBar.classList.remove('is-invalid');
          const errEl = el('vip-redeem-error');
          if (errEl) errEl.hidden = true;
        }
      };
    }

    el('ih-vip-paste')?.addEventListener('click', async () => {
      const clip = detectClipboardToken();
      if (clip) {
        applySmartToken(clip);
        return;
      }
      if (navigator.clipboard?.readText) {
        try {
          const txt = await navigator.clipboard.readText();
          if (txt && txt.trim()) {
            applySmartToken(txt.trim());
            return;
          }
        } catch (_) {}
      }
      toast('未识别到剪贴板兑换码，请直接输入或长按粘贴');
      vipInput?.focus({ preventScroll: true });
    });

    el('vip-redeem-form')?.addEventListener('submit', e => {
      e.preventDefault();
      if (ui.vipBusy) return;
      submitVipRedeemCode(vipInput ? vipInput.value : ui.vipDraft);
    });
  }

  function renderBookPassBody(body, assets) {
    const sharedRes = readSharedBooks();
    const sharedBooks = sharedRes.books || [];
    const detected = detectClipboardToken();
    const parsedClip = extractTokenType(detected);

    let clipBannerHtml = '';
    if (parsedClip?.kind === 'book' && parsedClip.suffix !== ui.bookDraft) {
      clipBannerHtml = `<button type="button" class="ih-clip-strip" id="ih-book-clip-btn">
        <span class="ih-clip-left">${SVG.clip}<span>检测到剪贴板口令 <b>${esc(parsedClip.full)}</b></span></span>
        <span class="ih-clip-cta">一键填入 ✓</span>
      </button>`;
    } else if (parsedClip?.kind === 'referral' || parsedClip?.kind === 'redeem') {
      clipBannerHtml = `<button type="button" class="ih-clip-strip" id="ih-book-to-vip-clip">
        <span class="ih-clip-left">${SVG.clip}<span>检测到 VIP 口令 <b>${esc(parsedClip.full)}</b></span></span>
        <span class="ih-clip-cta">去兑换 ›</span>
      </button>`;
    }

    const bookRows = [];
    if (!sharedRes.ok) {
      bookRows.push(`<div class="ih-row">
        <div class="ih-row-sticker"><img src="${esc(assets)}category-icons/split.png" alt="" draggable="false"/></div>
        <div class="ih-row-main">
          <div class="ih-row-title"><span>${esc(sharedRes.error || '共享账本读取失败')}</span></div>
          <div class="ih-row-sub">请检查服务状态后重试</div>
        </div>
        <button type="button" class="ih-row-btn is-well" id="ih-book-retry-read">重试</button>
      </div>`);
    } else if (sharedBooks.length > 0) {
      sharedBooks.forEach(book => {
        const sticker = BOOK_STICKERS[book.icon] || 'split.png';
        const code = book.shared?.inviteCode || '';
        const count = Number(book.shared?.memberCount || 1);
        const isOwner = Boolean(book.shared?.isOwner);
        const isRotating = ui.rotatingBookUid === book.uid;
        bookRows.push(`<div class="ih-row">
          <div class="ih-row-sticker"><img src="${esc(assets)}category-icons/${esc(sticker)}" alt="" draggable="false"/></div>
          <div class="ih-row-main">
            <div class="ih-row-title">
              <span>${esc(book.name || '共享账本')}</span>
              <span class="ih-mono-chip">${esc(code || '同步后生成')}</span>
            </div>
            <div class="ih-row-sub">${count}/5 人同记 · ${isOwner ? '我发起 · 可重置口令' : '协作中 · 流水预算互通'}</div>
          </div>
          <div class="ih-row-actions">
            ${isOwner && code ? `<button type="button" class="ih-row-icon-btn" aria-label="重置共享口令" title="重置共享口令" data-ih-rotate="${esc(book.uid)}"${isRotating ? ' disabled' : ''}>${SVG.refresh}</button>` : ''}
            <button type="button" class="ih-row-btn" data-ih-copy-book="${esc(book.uid)}">复制邀请</button>
          </div>
        </div>`);
      });
    } else {
      bookRows.push(`<div class="ih-row">
        <div class="ih-row-sticker"><img src="${esc(assets)}category-icons/split.png" alt="" draggable="false"/></div>
        <div class="ih-row-main">
          <div class="ih-row-title"><span>暂未加入或发起共享账本</span></div>
          <div class="ih-row-sub">发起后自动生成 77BOOK 口令，亲友免开 VIP 免费加入</div>
        </div>
        <button type="button" class="ih-row-btn" id="ih-empty-create-shared">去发起 ›</button>
      </div>`);
    }

    const quickCreateHtml = `<div class="ih-quick-create">
      <div class="ih-quick-tags">
        ${QUICK_SHARE_SCENES.map(s => `<button type="button" class="ih-q-chip" data-ih-scene="${esc(s.key)}">${esc(s.label)}</button>`).join('')}
      </div>
      <button type="button" class="ih-q-cta" id="ih-quick-create-cta">发起新共记 ›</button>
    </div>`;

    body.innerHTML = `
      <section class="ih-ticket" aria-label="共享账本协作通行证">
        <div class="ih-ticket-upper is-book">
          <div class="ih-upper-top">
            <div class="ih-upper-copy">
              <span class="ih-eyebrow is-mint">${SVG.users}<span>受邀免费加入 · 实时同步</span></span>
              <h2 class="ih-upper-title">凭 77BOOK 口令加入账本</h2>
              <div class="ih-upper-stat"><span>支持家人 · 情侣 · 旅伴实时共记分摊</span></div>
            </div>
            <img class="ih-clay-art" src="${esc(assets)}invite-book-clay.webp" alt="" decoding="async" draggable="false"/>
          </div>

          <div class="ih-seat-strip" aria-label="席位规则说明">
            <div class="ih-seat-avatars" aria-hidden="true">
              <span class="ih-seat-orb is-p1">发</span>
              <span class="ih-seat-orb is-p2">伴</span>
              <span class="ih-seat-orb is-p3">友</span>
              <span class="ih-seat-orb is-open">＋</span>
              <span class="ih-seat-orb is-open">＋</span>
            </div>
            <span class="ih-seat-note">每本最多 <b>5 人同记</b> · 成员免开 VIP</span>
          </div>
        </div>

        <div class="ih-seam" aria-hidden="true">
          <i class="ih-seam-notch is-left"></i>
          <div class="ih-seam-line"></div>
          <i class="ih-seam-notch is-right"></i>
        </div>

        <div class="ih-ticket-lower">
          ${clipBannerHtml}

          <form id="ih-book-form" class="ih-capsule-form" novalidate>
            <div class="ih-capsule-bar${ui.bookError ? ' is-invalid' : ''}" id="ih-book-bar">
              <span class="ih-prefix" aria-hidden="true">77BOOK -</span>
              <input id="ih-book-input" class="ih-code-input" type="text"
                autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false"
                maxlength="20" placeholder="输入 6 位协作口令" aria-label="共享账本邀请码"
                value="${esc(ui.bookDraft)}" required />
              <button type="button" class="ih-paste-btn" id="ih-book-paste"${ui.bookDraft ? ' hidden' : ''}>粘贴</button>
              <button type="submit" class="ih-capsule-submit" id="ih-book-submit"${ui.bookBusy ? ' disabled' : ''}>${ui.bookBusy ? '加入中…' : '加入账本'}</button>
            </div>
            <p id="ih-book-error" class="ih-form-error" role="alert"${ui.bookError ? '' : ' hidden'}>${esc(ui.bookError)}</p>
          </form>

          <div class="ih-privacy-trio" aria-label="隐私隔离保护">
            <div class="ih-priv-tile">
              <span class="ih-priv-ico is-mint">${SVG.swap}</span>
              <strong>仅此账本互通</strong>
              <small>流水预算实时同步</small>
            </div>
            <div class="ih-priv-tile">
              <span class="ih-priv-ico is-sky">${SVG.lock}</span>
              <strong>日常账本私密</strong>
              <small>个人花销互不可见</small>
            </div>
            <div class="ih-priv-tile">
              <span class="ih-priv-ico is-lav">${SVG.shield}</span>
              <strong>个人资产隔离</strong>
              <small>账户净值严格隐藏</small>
            </div>
          </div>
        </div>
      </section>

      <section class="ih-sec" aria-label="我的共享口令夹">
        <div class="ih-sec-head">
          <div class="ih-sec-title">
            <span>我的共享口令夹</span>
            ${sharedBooks.length > 0 ? `<span class="ih-sec-count">${sharedBooks.length} 本共记中</span>` : ''}
          </div>
          <button type="button" class="ih-sec-link" id="ih-manage-books-link">账本管理 ›</button>
        </div>
        <div class="ih-list-surface">
          ${bookRows.join('')}
          ${quickCreateHtml}
        </div>
      </section>

      <p class="ih-foot-whisper">复制邀请自带跨端直达链接，iPhone 伙伴无需装包亦可浏览器共记</p>
    `;

    el('ih-book-clip-btn')?.addEventListener('click', () => {
      if (!parsedClip) return;
      ui.bookDraft = parsedClip.suffix;
      ui.bookError = '';
      render();
      el('ih-book-input')?.focus({ preventScroll: true });
    });
    el('ih-book-to-vip-clip')?.addEventListener('click', () => {
      if (!parsedClip) return;
      ui.tab = 'vip';
      ui.submode = parsedClip.kind === 'redeem' ? 'redeem' : 'referral';
      if (parsedClip.kind === 'redeem') ui.vipDraft = parsedClip.suffix;
      else ui.refDraft = parsedClip.suffix;
      render();
    });

    el('ih-book-retry-read')?.addEventListener('click', () => render());
    el('ih-manage-books-link')?.addEventListener('click', () => {
      if (window.ThemeTwoLedgerBooks?.open) window.ThemeTwoLedgerBooks.open('invite-hub');
      else window.LedgerBooks?.openSwitcher?.();
    });

    const openCreateFlow = sceneKey => {
      const scene = QUICK_SHARE_SCENES.find(s => s.key === sceneKey);
      if (window.ThemeTwoSharedAA?.openCreate) {
        window.ThemeTwoSharedAA.openCreate(scene ? { icon: scene.icon, name: scene.presetName } : undefined);
      } else if (window.ThemeTwoSharedAA?.open) {
        window.ThemeTwoSharedAA.open();
      } else if (window.ThemeTwoLedgerBooks?.open) {
        window.ThemeTwoLedgerBooks.open('invite-hub');
      }
    };
    el('ih-empty-create-shared')?.addEventListener('click', () => openCreateFlow(''));
    el('ih-quick-create-cta')?.addEventListener('click', () => openCreateFlow(''));
    body.querySelectorAll('[data-ih-scene]').forEach(btn => {
      btn.onclick = () => openCreateFlow(btn.dataset.ihScene);
    });

    body.querySelectorAll('[data-ih-copy-book]').forEach(btn => {
      btn.onclick = () => {
        const uid = btn.dataset.ihCopyBook;
        const target = sharedBooks.find(b => b.uid === uid);
        if (target) copyBookInvite(target, false);
      };
    });

    body.querySelectorAll('[data-ih-rotate]').forEach(btn => {
      btn.onclick = async () => {
        const uid = btn.dataset.ihRotate;
        if (!uid || ui.rotatingBookUid || !window.LedgerBooks?.sendSharedAction) return;
        ui.rotatingBookUid = uid;
        render();
        try {
          await window.LedgerBooks.sendSharedAction('rotate', { bookUid: uid });
          window.refresh?.(true);
          toast('共享口令已重置，旧口令立即作废');
        } catch (err) {
          toast(err?.message || '重置口令失败，请重试');
        } finally {
          ui.rotatingBookUid = '';
          render();
        }
      };
    });

    const bookInput = el('ih-book-input');
    const bookBar = el('ih-book-bar');
    if (bookInput && bookBar) {
      bookInput.onfocus = () => bookBar.classList.add('is-focused');
      bookInput.onblur = () => bookBar.classList.remove('is-focused');
      bookInput.oninput = () => {
        const raw = bookInput.value.toUpperCase();
        const cross = extractTokenType(raw);
        if (cross?.kind === 'referral' || cross?.kind === 'redeem') {
          ui.tab = 'vip';
          ui.submode = cross.kind === 'redeem' ? 'redeem' : 'referral';
          if (cross.kind === 'redeem') ui.vipDraft = cross.suffix;
          else ui.refDraft = cross.suffix;
          toast('已自动切换至 VIP 邀请与兑换通道');
          render();
          return;
        }
        const cleaned = raw.replace(/^77BOOK[-\s]*/i, '').replace(/[^A-Z0-9]/g, '').slice(0, 6);
        bookInput.value = cleaned;
        ui.bookDraft = cleaned;
        const pBtn = el('ih-book-paste');
        if (pBtn) pBtn.hidden = Boolean(cleaned);
        if (ui.bookError) {
          ui.bookError = '';
          bookBar.classList.remove('is-invalid');
          const errEl = el('ih-book-error');
          if (errEl) errEl.hidden = true;
        }
      };
    }

    el('ih-book-paste')?.addEventListener('click', async () => {
      const clip = detectClipboardToken();
      if (clip) {
        applySmartToken(clip);
        return;
      }
      if (navigator.clipboard?.readText) {
        try {
          const txt = await navigator.clipboard.readText();
          if (txt && txt.trim()) {
            applySmartToken(txt.trim());
            return;
          }
        } catch (_) {}
      }
      toast('未识别到剪贴板口令，请直接输入或长按粘贴');
      bookInput?.focus({ preventScroll: true });
    });

    el('ih-book-form')?.addEventListener('submit', e => {
      e.preventDefault();
      if (ui.bookBusy) return;
      submitBookJoinCode(bookInput ? bookInput.value : ui.bookDraft);
    });
  }

  function bindSubmodeSwitch(body) {
    body.querySelectorAll('[data-ih-submode]').forEach(btn => {
      btn.onclick = () => {
        const next = btn.dataset.ihSubmode === 'redeem' ? 'redeem' : 'referral';
        if (ui.submode === next) return;
        ui.submode = next;
        render();
      };
    });
  }

  function applySmartToken(raw) {
    const parsed = extractTokenType(raw);
    if (parsed?.kind === 'book') {
      ui.tab = 'book';
      ui.bookDraft = parsed.suffix;
      ui.bookError = '';
      render();
      el('ih-book-input')?.focus({ preventScroll: true });
      return true;
    }
    if (parsed?.kind === 'redeem') {
      ui.tab = 'vip';
      ui.submode = 'redeem';
      ui.vipDraft = parsed.suffix;
      ui.vipError = '';
      render();
      el('vip-redeem-input')?.focus({ preventScroll: true });
      return true;
    }
    if (parsed?.kind === 'referral') {
      ui.tab = 'vip';
      ui.submode = 'referral';
      ui.refDraft = parsed.suffix;
      ui.refError = '';
      render();
      el('ih-ref-input')?.focus({ preventScroll: true });
      return true;
    }
    toast('未识别到有效的 77INV / 77BOOK / 77VIP 口令');
    return false;
  }

  function submitReferralCode(rawInput) {
    const raw = String(rawInput || '').trim().toUpperCase();
    const parsed = extractTokenType(raw);
    if (parsed?.kind === 'redeem') {
      ui.submode = 'redeem';
      ui.vipDraft = parsed.suffix;
      render();
      submitVipRedeemCode(parsed.full);
      return;
    }
    if (parsed?.kind === 'book') {
      ui.tab = 'book';
      ui.bookDraft = parsed.suffix;
      render();
      submitBookJoinCode(parsed.full);
      return;
    }

    const acc = readCloud();
    const suffix = raw.replace(/^77INV[-\s]*/i, '').replace(/[\s-]+/g, '');
    ui.refDraft = suffix;
    if (!acc.loggedIn) {
      toast('请先登录账号后再填写好友邀请码');
      window.CloudAccount?.show?.();
      return;
    }
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(suffix)) {
      ui.refError = '请输入有效的好友邀请码（如 77INV-XXXXXX）';
      render();
      el('ih-ref-input')?.focus({ preventScroll: true });
      return;
    }
    const b = bridge();
    if (!b?.redeemReferralCode) {
      ui.refError = '请在 Android 应用中提交好友邀请码';
      render();
      return;
    }
    const fullCode = `77INV-${suffix}`;
    ui.refBusy = true;
    ui.refError = '';
    referralData.redeemRequestId = `ih-ref-redeem:${Date.now()}:${++referralData.seq}`;
    render();
    b.redeemReferralCode(referralData.redeemRequestId, fullCode);
  }

  function submitVipRedeemCode(rawInput) {
    const raw = String(rawInput || '').trim().toUpperCase();
    const parsed = extractTokenType(raw);
    if (parsed?.kind === 'referral') {
      ui.submode = 'referral';
      ui.refDraft = parsed.suffix;
      render();
      submitReferralCode(parsed.full);
      return;
    }
    if (parsed?.kind === 'book') {
      ui.tab = 'book';
      ui.bookDraft = parsed.suffix;
      render();
      submitBookJoinCode(parsed.full);
      return;
    }

    const acc = readCloud();
    const suffixClean = raw.replace(/^77VIP[-\s]*/i, '').replace(/[\s-]+/g, '');
    ui.vipDraft = formatVipSuffix(suffixClean);
    if (!acc.loggedIn) {
      toast('请先登录账号后再激活 VIP 兑换码');
      window.CloudAccount?.show?.();
      return;
    }
    if (!suffixClean) {
      ui.vipError = '请输入 VIP 会员兑换码';
      render();
      el('vip-redeem-input')?.focus({ preventScroll: true });
      return;
    }
    const b = bridge();
    if (!b?.redeemVipCode) {
      ui.vipError = '请在 Android 应用中使用兑换码';
      render();
      return;
    }
    const fullCode = /^77VIP/i.test(raw.replace(/[\s-]+/g, ''))
      ? raw
      : `77VIP-${ui.vipDraft}`;
    ui.vipBusy = true;
    ui.vipError = '';
    render();
    if (window.LedgerVip?.submitRedeemFromHub) {
      vipRedeemState.requestId = window.LedgerVip.submitRedeemFromHub(fullCode);
    } else {
      vipRedeemState.requestId = `ih-vip:${Date.now()}:${++vipRedeemState.seq}`;
      b.redeemVipCode(vipRedeemState.requestId, fullCode);
    }
  }

  async function submitBookJoinCode(rawInput) {
    const raw = String(rawInput || '').trim().toUpperCase();
    const parsed = extractTokenType(raw);
    if (parsed?.kind === 'referral' || parsed?.kind === 'redeem') {
      ui.tab = 'vip';
      ui.submode = parsed.kind === 'redeem' ? 'redeem' : 'referral';
      if (parsed.kind === 'redeem') ui.vipDraft = parsed.suffix;
      else ui.refDraft = parsed.suffix;
      render();
      return;
    }

    const suffix = raw.replace(/^77BOOK[-\s]*/i, '').replace(/[\s-]+/g, '');
    ui.bookDraft = suffix;
    const acc = readCloud();
    if (!acc.loggedIn) {
      toast('请先登录或注册账号后再加入共享账本');
      window.CloudAccount?.show?.();
      return;
    }
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(suffix)) {
      ui.bookError = '请输入正确的 6 位共享口令（如 77BOOK-XXXXXX）';
      render();
      el('ih-book-input')?.focus({ preventScroll: true });
      return;
    }
    if (!window.LedgerBooks?.sendSharedAction) {
      ui.bookError = '请在 Android 应用中加入共享账本';
      render();
      return;
    }

    const inviteCode = `77BOOK-${suffix}`;
    ui.bookBusy = true;
    ui.bookError = '';
    render();
    try {
      const res = await window.LedgerBooks.sendSharedAction('join', { inviteCode });
      ui.bookBusy = false;
      ui.bookDraft = '';
      window.refresh?.(true);
      window.ThemeTwoHome?.refresh?.();
      toast(`已加入共享账本「${res?.name || '共享账本'}」`);
      if (ui.returnPage === 'shared-aa' && window.ThemeTwoSharedAA?.openBook) {
        window.ThemeTwoSharedAA.openBook(res?.bookUid || '');
        return;
      }
      if (ui.returnPage === 'shared-aa' && typeof window.go === 'function') {
        window.go('shared-aa');
        window.ThemeTwoSharedAA?.refresh?.();
        return;
      }
      if (ui.returnPage === 'ledger-books' && typeof window.go === 'function') {
        window.go('ledger-books');
        window.ThemeTwoLedgerBooks?.refresh?.();
        return;
      }
      render();
    } catch (err) {
      ui.bookBusy = false;
      ui.bookError = err?.message || '加入失败，请核对口令后重试';
      render();
    }
  }

  function onReferralResult(result) {
    if (!result || typeof result !== 'object') return false;
    if (result.action === 'overview' && referralData.requestId && result.requestId === referralData.requestId) {
      referralData.loading = false;
      if (result.ok) {
        referralData.overview = result;
        referralData.error = '';
        if (result.inviteCode) window.__ledgerReferralCode = result.inviteCode;
      } else {
        referralData.error = result.error || '读取邀请信息失败';
      }
      if (isActiveScreen() && ui.tab === 'vip' && ui.submode === 'referral') render();
      return true;
    }
    if (result.action === 'redeem' && referralData.redeemRequestId && result.requestId === referralData.redeemRequestId) {
      ui.refBusy = false;
      if (!result.ok) {
        ui.refError = result.error || '互赠领取失败，请核对邀请码后重试';
        if (isActiveScreen()) render();
        else toast(ui.refError);
        return true;
      }
      ui.refDraft = '';
      ui.refError = '';
      if (result.referral) {
        referralData.overview = result.referral;
        if (result.referral.inviteCode) window.__ledgerReferralCode = result.referral.inviteCode;
      } else {
        requestReferralOverviewIfNeeded(true);
      }
      window.LedgerVip?.pageChanged?.('vip-benefits', 'vip-plans');
      window.refresh?.(true);
      if (isActiveScreen()) render();
      toast('互赠成功！你与好友各获赠 7 天 VIP');
      return true;
    }
    return false;
  }

  function onVipRedeemResult(result) {
    if (!ui.vipBusy) return false;
    ui.vipBusy = false;
    if (!result?.ok) {
      ui.vipError = result?.error || '兑换码激活失败，请核对后重试';
      if (isActiveScreen()) render();
      return true;
    }
    ui.vipDraft = '';
    ui.vipError = '';
    return false;
  }

  function render() {
    const host = el('invite-hub');
    const body = el('ih-body');
    if (!host || !body) return;
    bindHeaderOnce();
    syncChrome();
    const assets = assetsRoot();
    if (ui.tab === 'book') {
      renderBookPassBody(body, assets);
    } else if (ui.submode === 'redeem') {
      renderVipRedeemBody(body, assets);
    } else {
      renderVipReferralBody(body, assets);
    }
  }

  function open(opts = {}) {
    if (!el('invite-hub')) return false;
    const cur = typeof page === 'string' ? page : 'settings';
    if (opts.returnPage) {
      ui.returnPage = opts.returnPage;
    } else if (cur && cur !== 'invite-hub') {
      ui.returnPage = cur;
    }
    if (opts.tab === 'book' || opts.tab === 'vip') {
      ui.tab = opts.tab;
    }
    if (opts.submode === 'redeem' || opts.submode === 'referral') {
      ui.submode = opts.submode;
    }
    ui.refError = '';
    ui.vipError = '';
    ui.bookError = '';

    if (typeof opts.prefillCode === 'string' && opts.prefillCode.trim()) {
      const raw = opts.prefillCode.trim().toUpperCase();
      const parsed = extractTokenType(raw);
      if (parsed?.kind === 'book') {
        ui.tab = 'book';
        ui.bookDraft = parsed.suffix;
      } else if (parsed?.kind === 'redeem') {
        ui.tab = 'vip';
        ui.submode = 'redeem';
        ui.vipDraft = parsed.suffix;
      } else if (parsed?.kind === 'referral') {
        ui.tab = 'vip';
        ui.submode = 'referral';
        ui.refDraft = parsed.suffix;
      } else if (ui.tab === 'book') {
        ui.bookDraft = raw.replace(/^77BOOK[-\s]*/i, '').slice(0, 6);
      } else if (ui.submode === 'redeem') {
        ui.vipDraft = formatVipSuffix(raw);
      } else {
        ui.refDraft = raw.replace(/^77INV[-\s]*/i, '').slice(0, 6);
      }
    }

    if (ui.tab === 'vip') {
      requestReferralOverviewIfNeeded(false);
      window.LedgerVip?.ensureLoaded?.();
    }

    if (typeof window.go === 'function' && (typeof page !== 'string' || page !== 'invite-hub')) {
      window.go('invite-hub');
    }
    render();
    el('invite-hub').scrollTop = 0;
    el('ih-title')?.focus?.({ preventScroll: true });
    return true;
  }

  function back() {
    const dest = ui.returnPage && el(ui.returnPage) ? ui.returnPage : 'settings';
    if (typeof window.go === 'function') {
      window.go(dest);
      return true;
    }
    return false;
  }

  function state() {
    return {
      tab: ui.tab,
      submode: ui.submode,
      returnPage: ui.returnPage,
      refDraft: ui.refDraft,
      vipDraft: ui.vipDraft,
      bookDraft: ui.bookDraft,
    };
  }

  function restore(saved) {
    if (saved && typeof saved === 'object') {
      ui.tab = saved.tab === 'book' ? 'book' : 'vip';
      ui.submode = saved.submode === 'redeem' ? 'redeem' : 'referral';
      ui.returnPage = typeof saved.returnPage === 'string' && saved.returnPage ? saved.returnPage : 'settings';
      ui.refDraft = String(saved.refDraft || '');
      ui.vipDraft = String(saved.vipDraft || '');
      ui.bookDraft = String(saved.bookDraft || '');
    }
    if (typeof window.go === 'function') window.go('invite-hub', null, false);
    if (ui.tab === 'vip') requestReferralOverviewIfNeeded(false);
    render();
  }

  function refresh() {
    if (!isActiveScreen()) return;
    if (ui.tab === 'vip') requestReferralOverviewIfNeeded(false);
    render();
  }

  window.LedgerLifecycle?.on?.('vip-account-changed', () => {
    referralData.accountId = null;
    referralData.overview = null;
    referralData.error = '';
    referralData.loading = false;
    if (isActiveScreen()) refresh();
  });

  return {
    open,
    back,
    state,
    restore,
    refresh,
    render,
    onReferralResult,
    onVipRedeemResult,
  };
})();
