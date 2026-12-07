'use strict';

window.LedgerFirstUse = (() => {
  const COMPLETED_KEY = 'ledger.firstUse.completed';
  const assets = 'themes/theme-2/assets/';

  const panel = document.createElement('dialog');
  panel.id = 'first-use';
  panel.setAttribute('aria-labelledby', 'entry-title');
  document.body.append(panel);

  // Curated core built-in themes.
  const CURATED_THEMES = [
    {
      id: 'theme-2',
      shortName: '奶油蜜桃',
      fullName: '奶油蜜桃软糖',
      tag: '暖萌软陶',
      badge: '常驻免费',
      vibe: 'peach',
      subtitle: '粉奶柔光画布 · 软陶贴纸与果冻岛',
      mascot: 'themes/theme-2/assets/about-purse-clay.webp',
      dots: ['#fa6552', '#ffc2b4', '#8ce0b8'],
    },
    {
      id: 'theme-3',
      shortName: '浅海琉璃',
      fullName: '浅海琉璃',
      tag: '吹制海玻璃',
      badge: '旗舰主题',
      vibe: 'sky',
      subtitle: '晴日浮光水波 · 珍珠小海獭钱袋',
      mascot: 'themes/theme-3/assets/objects/sea-otter.webp',
      dots: ['#2a95a8', '#74d2c6', '#f7c9b6'],
    },
  ];
  const CURATED_MAP = new Map(CURATED_THEMES.map(item => [item.id, item]));

  const PREVIEW_SCENES = [
    { key: 'home', label: '首页' },
    { key: 'ledger', label: '账单' },
    { key: 'manual', label: '记账' },
    { key: 'plans', label: '计划' },
  ];

  const STAGE_TO_VIBE = {
    peach: 'peach',
    mint: 'mint',
    sky: 'sky',
    aqua: 'sky',
    gold: 'butter',
    butter: 'butter',
    lav: 'lavender',
    lavender: 'lavender',
  };

  let firstVisit = false;
  let selectedThemeId = normalizeThemeId(LedgerThemes.current());
  let selectedScene = 'home';
  let selectedChoice = 'rehearsal';
  let lastOnboardingScreen = 'welcome';
  let pausedForSheetScreen = '';
  let pausedForVip = false;
  let allSearchQuery = '';
  let allActiveCat = 'all';
  let allOnlyFree = false;
  let applyingTheme = false;
  let preloadedCurated = false;

  function preloadCuratedPreviews() {
    if (preloadedCurated) return;
    preloadedCurated = true;
    const allMap = getAllThemesMap();
    for (const item of CURATED_THEMES) {
      const pack = allMap.get(item.id);
      if (!pack?.preview) continue;
      for (const sc of ['home', 'ledger']) {
        const src = pack.preview[sc];
        if (!src) continue;
        const img = new Image();
        img.decoding = 'async';
        img.src = src;
      }
    }
  }

  // Keep Cream-Peach tokens active for the onboarding dialog even on classic/other boots.
  if (LedgerThemes.current() !== 'theme-2') {
    const hasTokens = [...document.querySelectorAll('link[rel="stylesheet"]')]
      .some(link => String(link.getAttribute('href') || '').includes('theme-2/foundation/theme-tokens.css'));
    if (!hasTokens) {
      const tokens = document.createElement('link');
      tokens.rel = 'stylesheet';
      tokens.href = 'themes/theme-2/foundation/theme-tokens.css';
      document.head.append(tokens);
    }
  }

  const backButton = `<button class="fu-back-btn" type="button" data-action="back" aria-label="返回"><svg class="fu-svg-line" viewBox="0 0 16 16" aria-hidden="true"><path d="M10.2 3 5.2 8l5 5"/></svg></button>`;
  const checkSvg = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.2 6.5 11.7 13 4.8"/></svg>';
  const eyeSvg = '<svg class="fu-svg-line" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.8"/><path class="fu-eye-slash" d="m4.5 19.5 15-15"/></svg>';
  const searchSvg = '<svg class="fu-svg-line" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
  const crownSvg = '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M2.2 12.2h11.6l.8-6.4-3.3 2.3L8 3.6 4.7 8.1 1.4 5.8l.8 6.4Zm.3 1.4h11a.7.7 0 0 1 0 1.4h-11a.7.7 0 0 1 0-1.4Z"/></svg>';
  const sparkleSvg = '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 1.5c.45 3.2 1.45 4.2 4.65 4.65-3.2.45-4.2 1.45-4.65 4.65-.45-3.2-1.45-4.2-4.65-4.65 3.2-.45 4.2-1.45 4.65-4.65Z"/></svg>';

  function esc(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function normalizeThemeId(id) {
    const all = getAllThemesMap();
    if (id && all.has(id)) return id;
    return LedgerThemes.defaultId();
  }

  function getAllThemesList() {
    try {
      return LedgerThemes.list();
    } catch (_) {
      return [];
    }
  }

  function getAllThemesMap() {
    return new Map(getAllThemesList().map(item => [item.id, item]));
  }

  function readCloudState() {
    try {
      if (typeof native !== 'undefined' && native?.cloudState) {
        return JSON.parse(native.cloudState()) || {};
      }
    } catch (_) {}
    return {};
  }

  function isVipTheme(themeId) {
    if (themeId === LedgerThemes.defaultId() || themeId === 'theme-2') return false;
    if (window.LedgerThemeSettings?.isVipTheme) return !!window.LedgerThemeSettings.isVipTheme(themeId);
    return true;
  }

  function isVipActiveNow(cloudOverride = null) {
    if (window.LedgerVip?.isActive?.()) return true;
    const cloud = cloudOverride || readCloudState();
    return Boolean(cloud?.vipActive);
  }

  function readTrialState(cloudOverride = null) {
    const vip = isVipActiveNow(cloudOverride);
    try {
      if (typeof native !== 'undefined' && native?.firstUseThemeTrialState) {
        const parsed = JSON.parse(native.firstUseThemeTrialState());
        if (parsed && parsed.ok !== false) {
          return {
            vipActive: Boolean(parsed.vipActive || vip),
            used: Boolean(parsed.used),
            active: Boolean(parsed.active),
            eligible: Boolean(parsed.eligible && !vip),
            themeId: String(parsed.themeId || ''),
            remainingHours: Number(parsed.remainingHours || 0),
            trialDays: Number(parsed.trialDays || 3) || 3,
          };
        }
      }
    } catch (_) {}
    return {
      vipActive: vip,
      used: false,
      active: false,
      eligible: !vip,
      themeId: '',
      remainingHours: 0,
      trialDays: 3,
    };
  }

  function canClaimCloud7DayTrial(cloudOverride = null) {
    const cloud = cloudOverride || readCloudState();
    if (!cloud?.loggedIn || isVipActiveNow(cloud)) return false;
    if (typeof window.LedgerVip?.isTrialEligible === 'function') {
      return Boolean(window.LedgerVip.isTrialEligible());
    }
    return !cloud.vipIsTrial;
  }

  function themeAccessMode(themeId, cloudOverride = null) {
    if (!isVipTheme(themeId)) return 'free';
    const cloud = cloudOverride || readCloudState();
    if (isVipActiveNow(cloud)) return 'vip';
    const trial = readTrialState(cloud);
    if (trial.active && trial.themeId === themeId) return 'active-trial';
    if (cloud.loggedIn && canClaimCloud7DayTrial(cloud)) return 'cloud-7d-trial';
    if (trial.eligible) return 'local-3d-trial';
    return 'locked';
  }

  function getThemeProfile(themeId) {
    const allMap = getAllThemesMap();
    const pack = allMap.get(themeId) || allMap.get(LedgerThemes.defaultId());
    const id = pack?.id || LedgerThemes.defaultId();
    const curated = CURATED_MAP.get(id);
    const studio = window.ThemeTwoAppearanceStudio;
    const studioMeta = studio?.catalogMeta ? studio.catalogMeta(id) : null;
    const rawTitle = curated?.fullName || pack?.title || id;
    const shortName = curated?.shortName || (studio?.shortTitle ? studio.shortTitle(id, rawTitle) : rawTitle.slice(0, 5));
    const vibe = curated?.vibe || STAGE_TO_VIBE[studioMeta?.stage] || (studioMeta?.tone === 'cool' ? 'sky' : studioMeta?.tone === 'gold' ? 'butter' : 'peach');
    const preview = pack?.preview || {};
    return {
      id,
      order: pack?.order || LedgerThemes.orderOf(id) || 1,
      shortName,
      fullName: rawTitle,
      tag: curated?.tag || studioMeta?.tag || '精绘装扮',
      badge: curated?.badge || studioMeta?.badge || '',
      vibe,
      cat: studioMeta?.cat || 'all',
      subtitle: curated?.subtitle || `${studioMeta?.tag || '主题装扮'} · 全站 26 页同步焕新`,
      mascot: curated?.mascot || studioMeta?.mascotSrc || `${assets}about-purse-clay.webp`,
      dots: curated?.dots || studioMeta?.dots || ['#fa6552', '#ffc2b4', '#8ce0b8'],
      kw: `${rawTitle} ${shortName} ${curated?.tag || ''} ${curated?.badge || ''} ${studioMeta?.tag || ''} ${studioMeta?.badge || ''} ${studioMeta?.kw || ''} ${id} #${pack?.order || ''}`.toLowerCase(),
      preview,
      vip: isVipTheme(id),
    };
  }

  function hasExistingLedgerData() {
    if (typeof records !== 'undefined' && Array.isArray(records) && records.length > 0) return true;
    if (typeof recognitionTasks !== 'undefined' && Array.isArray(recognitionTasks) && recognitionTasks.length > 0) return true;
    if (typeof ledgerView !== 'undefined' && ledgerView && ledgerView.summary) {
      const s = ledgerView.summary;
      if ((Number(s.postedCount) || 0) > 0) return true;
      const t = s.totals;
      if (t && ((Number(t.expenseCount) || 0) > 0 || (Number(t.incomeCount) || 0) > 0)) return true;
    }
    return false;
  }

  function stepDotsHtml(activeIndex, total = 3) {
    return `<div class="fu-step-dots" aria-hidden="true">${Array.from({ length: total }, (_, idx) =>
      `<span class="fu-step-dot${idx === activeIndex ? ' is-active' : ''}"></span>`
    ).join('')}</div>`;
  }

  function show(screen, content) {
    panel.dataset.screen = screen;
    panel.classList.toggle('entry-edge', typeof usesEdgeChrome === 'function' && usesEdgeChrome($(page)));
    panel.innerHTML = content;
    if (!panel.open) panel.showModal();
    panel.scrollTop = 0;
    $('entry-title')?.focus({ preventScroll: true });
  }

  function accessBadgeMeta(mode, trial) {
    switch (mode) {
      case 'free':
        return { label: '常驻免费', cls: 'is-mint', icon: '' };
      case 'vip':
        return { label: 'VIP 已解锁', cls: 'is-mint', icon: crownSvg };
      case 'active-trial': {
        const hrs = trial?.remainingHours || 72;
        const text = hrs >= 24 ? `试穿中 · 剩 ${Math.ceil(hrs / 24)} 天` : `试穿中 · 剩 ${hrs} 小时`;
        return { label: text, cls: 'is-peach', icon: sparkleSvg };
      }
      case 'cloud-7d-trial':
        return { label: '可领 7 天 VIP', cls: 'is-butter', icon: crownSvg };
      case 'local-3d-trial':
        return { label: `可免费试穿 ${trial?.trialDays || 3} 天`, cls: 'is-peach', icon: sparkleSvg };
      default:
        return { label: 'VIP 专属', cls: 'is-lavender', icon: crownSvg };
    }
  }

  function welcome() {
    lastOnboardingScreen = 'welcome';
    show('welcome', `<div class="entry-page fu-page fu-welcome">
      <header class="fu-topbar">
        <div class="fu-brand">
          <img src="${assets}app-icon.webp" alt="" width="52" height="52" decoding="async"/>
          <span class="fu-brand-name">77记账</span>
        </div>
        <button class="fu-top-link" type="button" data-action="login">登录 ›</button>
      </header>

      <section class="fu-hero-copy">
        <h1 id="entry-title" class="fu-h1" tabindex="-1">付完即记，账留本机</h1>
        <p class="fu-sub">微信、支付宝自动入账，离线不上传</p>
      </section>

      <section class="fu-stage-peach" aria-label="核心特性展示">
        <div class="fu-capsule-showcase">
          <div class="fu-capsule-clay-wrap">
            <img src="${assets}smart-capsule-clay.webp" alt="" width="108" height="108" decoding="async"/>
            <span class="fu-capsule-chip"><span class="fu-capsule-dot" aria-hidden="true"></span>付款后弹出胶囊，2 秒自动收起</span>
          </div>
          <div class="fu-floating-island" aria-label="示例：瑞幸咖啡支出18.50元已自动入账">
            <div class="fu-island-top">
              <div class="fu-island-cat-icon"><img src="${assets}category-icons/coffee.png" alt="" decoding="async"/></div>
              <div class="fu-island-merchant">
                <div class="fu-island-merchant-row">
                  <strong class="fu-island-title">瑞幸咖啡</strong>
                  <span class="fu-island-ok-pill">✓ 已入账</span>
                </div>
                <div class="fu-island-sub">微信支付 · 刚刚</div>
              </div>
              <strong class="fu-island-amt">−¥18.50</strong>
            </div>
            <div class="fu-island-chips" aria-hidden="true">
              <span class="fu-island-chip is-active">餐饮</span>
              <span class="fu-island-chip">饮品</span>
              <span class="fu-island-chip">#待报销</span>
              <span class="fu-island-chip is-undo">↶ 撤销</span>
            </div>
          </div>
        </div>

        <div class="fu-trust-list">
          <div class="fu-trust-row">
            <div class="fu-trust-art"><img src="${assets}privacy-shield.webp" alt="" decoding="async"/></div>
            <div class="fu-trust-copy">
              <strong class="fu-trust-title">本机离线识别</strong>
              <p class="fu-trust-sub">解析与归类在手机完成，不上传云端</p>
            </div>
          </div>
          <div class="fu-trust-row">
            <div class="fu-trust-art"><img class="is-purse" src="${assets}first-use-purse.webp" alt="" decoding="async"/></div>
            <div class="fu-trust-copy">
              <strong class="fu-trust-title">零广告 · 免注册</strong>
              <p class="fu-trust-sub">无需绑定手机号，打开即用</p>
            </div>
          </div>
        </div>
      </section>

      <footer class="fu-dock">
        ${stepDotsHtml(0, 3)}
        <button class="fu-primary-cta" type="button" data-action="theme-picker">下一步 · 选主题 →</button>
        <button class="fu-secondary-action fu-secondary-text" type="button" data-action="skip">直接进入</button>
      </footer>
    </div>`);
  }

  function renderThemeStageInner(profile, mode, trial) {
    const badge = accessBadgeMeta(mode, trial);
    const activeSrc = profile.preview[selectedScene] || profile.preview.home || `themes/${profile.id}/previews/home.webp`;
    const backScene = selectedScene === 'ledger' ? 'plans' : 'ledger';
    const backSrc = profile.preview[backScene] || profile.preview.home || activeSrc;

    return `
      <div class="fu-ts-head">
        <div class="fu-ts-identity">
          <span class="fu-ts-mascot-pill"><img src="${esc(profile.mascot)}" alt="" decoding="async"/></span>
          <div class="fu-ts-meta">
            <div class="fu-ts-name-row">
              <strong class="fu-ts-name">${esc(profile.fullName)}</strong>
            </div>
            <span class="fu-ts-sub">${esc(profile.subtitle)}</span>
          </div>
        </div>
        <span class="fu-ts-badge ${badge.cls}">${badge.icon}${esc(badge.label)}</span>
      </div>

      <div class="fu-ts-phones" aria-label="${esc(profile.fullName)}实景预览">
        <button type="button" class="fu-ts-phone is-back" data-preview-scene="${esc(backScene)}" aria-label="切换预览到${backScene === 'plans' ? '计划' : '账单'}">
          <img src="${esc(backSrc)}" alt="" decoding="async"/>
        </button>
        <button type="button" class="fu-ts-phone is-front" data-action="next-preview-scene" aria-label="点击切换下一幕预览">
          <img src="${esc(activeSrc)}" alt="${esc(profile.fullName)}预览图" decoding="async"/>
        </button>
        <div class="fu-ts-float-chip" aria-hidden="true">
          <span class="fu-ts-dots">${profile.dots.map(c => `<i style="background:${esc(c)}"></i>`).join('')}</span>
          <span>${esc(profile.tag)}</span>
        </div>
        <img class="fu-ts-float-mascot" src="${esc(profile.mascot)}" alt="" aria-hidden="true" decoding="async"/>
      </div>

      <div class="fu-scene-seg" role="tablist" aria-label="切换主题预览页面">
        ${PREVIEW_SCENES.map(sc => `
          <button type="button" class="fu-scene-btn${selectedScene === sc.key ? ' is-active' : ''}" role="tab" aria-selected="${selectedScene === sc.key}" data-preview-scene="${sc.key}">${sc.label}</button>
        `).join('')}
      </div>
    `;
  }

  function renderThemeDockInner(profile, mode, trial) {
    const dots = stepDotsHtml(1, 3);
    if (mode === 'free' || mode === 'vip' || mode === 'active-trial') {
      const btnText = mode === 'active-trial'
        ? `继续试穿「${profile.shortName}」→`
        : `使用「${profile.shortName}」继续 →`;
      const note = mode === 'free'
        ? '常驻免费主题 · 全站 26 页与分类贴纸同步生效'
        : mode === 'vip'
          ? 'VIP 特权已解锁 · 换装与桌面组件即时同步'
          : '试穿生效中 · 随时可在「我的 → 主题与装扮」切换';
      return `
        ${dots}
        <button class="fu-primary-cta" type="button" data-action="confirm-theme">${esc(btnText)}</button>
        <p class="fu-dock-hint">${esc(note)}</p>
      `;
    }

    if (mode === 'cloud-7d-trial') {
      return `
        ${dots}
        <button class="fu-primary-cta" type="button" data-action="claim-cloud-trial">0 元领 7 天 VIP 并启用 →</button>
        <div class="fu-dock-sub-row">
          <button class="fu-text-link is-accent" type="button" data-action="open-vip">查看 VIP 套餐</button>
          <span class="fu-dock-sep" aria-hidden="true">·</span>
          <button class="fu-text-link" type="button" data-action="use-default-free">先用免费蜜桃</button>
        </div>
        <p class="fu-dock-hint">领取即享全站主题与 8 项会员特权 · 到期数据完整保留</p>
      `;
    }

    if (mode === 'local-3d-trial') {
      const days = trial?.trialDays || 3;
      return `
        ${dots}
        <button class="fu-primary-cta" type="button" data-action="confirm-theme-trial">免费试穿 ${days} 天，使用此主题 →</button>
        <div class="fu-dock-sub-row">
          <button class="fu-text-link is-accent" type="button" data-action="open-vip">开通 VIP 解锁主题</button>
          <span class="fu-dock-sep" aria-hidden="true">·</span>
          <button class="fu-text-link" type="button" data-action="use-default-free">先用免费蜜桃</button>
        </div>
        <p class="fu-dock-hint">免注册立享 ${days} 天完整试穿 · 到期自动切回奶油蜜桃，账单零丢失</p>
      `;
    }

    return `
      ${dots}
      <button class="fu-primary-cta" type="button" data-action="open-vip">开通 VIP 解锁「${esc(profile.shortName)}」</button>
      <div class="fu-dock-sub-row">
        <button class="fu-text-link" type="button" data-action="use-default-free">先用免费「奶油蜜桃软糖」继续</button>
      </div>
      <p class="fu-dock-hint">新人 3 天试穿机会已使用 · 开通 VIP 即可畅享全部主题装扮</p>
    `;
  }

  function buildCuratedRailItems(allMap, vipActive) {
    const items = [];
    const included = new Set();
    // If user selected a non-curated theme from the All-107 catalog, pin it first so it's visible.
    if (selectedThemeId && !CURATED_MAP.has(selectedThemeId) && allMap.has(selectedThemeId)) {
      items.push(getThemeProfile(selectedThemeId));
      included.add(selectedThemeId);
    }
    for (const c of CURATED_THEMES) {
      if (allMap.has(c.id) && !included.has(c.id)) {
        items.push(getThemeProfile(c.id));
        included.add(c.id);
      }
    }
    return items.map(item => {
      const isSelected = item.id === selectedThemeId;
      const freeTag = !item.vip ? '免费' : (vipActive ? '已解锁' : 'VIP');
      const freeCls = !item.vip || vipActive ? 'is-free' : 'is-vip';
      return `
        <button type="button" class="fu-rail-card${isSelected ? ' is-selected' : ''}" role="option" aria-selected="${isSelected}" data-pick-theme="${esc(item.id)}">
          <span class="fu-rail-tag ${freeCls}">${freeTag}</span>
          <span class="fu-rail-check" aria-hidden="true">${checkSvg}</span>
          <span class="fu-rail-orb is-vibe-${esc(item.vibe)}">
            <img src="${esc(item.mascot)}" alt="" decoding="async"/>
          </span>
          <strong class="fu-rail-name">${esc(item.shortName)}</strong>
          <span class="fu-rail-dots" aria-hidden="true">${item.dots.map(c => `<i style="background:${esc(c)}"></i>`).join('')}</span>
        </button>
      `;
    }).join('');
  }

  function wireStageFallbacks(root) {
    if (!root) return;
    root.querySelectorAll('.fu-ts-phone img').forEach(img => {
      img.onerror = () => {
        img.onerror = null;
        const prof = getThemeProfile(selectedThemeId);
        img.src = prof.mascot || `${assets}about-purse-clay.webp`;
        img.classList.add('is-fallback-art');
      };
    });
    root.querySelectorAll('.fu-ts-mascot-pill img, .fu-ts-float-mascot, .fu-rail-orb img, .fu-all-card img').forEach(img => {
      img.onerror = () => {
        img.onerror = null;
        img.src = `${assets}about-purse-clay.webp`;
      };
    });
  }

  function updateThemePickerDom() {
    const profile = getThemeProfile(selectedThemeId);
    const cloud = readCloudState();
    const trial = readTrialState(cloud);
    const mode = themeAccessMode(profile.id, cloud);

    const stage = panel.querySelector('#fu-theme-stage');
    if (stage) {
      stage.className = `fu-theme-stage is-vibe-${profile.vibe}`;
      stage.innerHTML = renderThemeStageInner(profile, mode, trial);
      wireStageFallbacks(stage);
    }

    panel.querySelectorAll('[data-pick-theme]').forEach(btn => {
      const on = btn.dataset.pickTheme === profile.id;
      btn.classList.toggle('is-selected', on);
      btn.setAttribute('aria-selected', String(on));
    });

    const dock = panel.querySelector('#fu-theme-dock');
    if (dock) {
      dock.innerHTML = renderThemeDockInner(profile, mode, trial);
    }
  }

  function themePicker() {
    lastOnboardingScreen = 'theme';
    preloadCuratedPreviews();
    selectedThemeId = normalizeThemeId(selectedThemeId);
    const allList = getAllThemesList();
    const allMap = getAllThemesMap();
    const totalCount = allList.length || 2;
    const cloud = readCloudState();
    const vipActive = isVipActiveNow(cloud);
    const trial = readTrialState(cloud);
    const profile = getThemeProfile(selectedThemeId);
    const mode = themeAccessMode(profile.id, cloud);

    show('theme', `<div class="entry-page fu-page fu-theme-page">
      <header class="fu-topbar">
        <div class="fu-back-group">${backButton}<span class="fu-step-indicator">2 / 3</span></div>
        <button class="fu-top-link" type="button" data-action="skip">跳过</button>
      </header>

      <section class="fu-theme-hero">
        <h1 id="entry-title" class="fu-theme-h1" tabindex="-1">选择入场主题</h1>
        <p class="fu-sub">共 ${totalCount} 款，随时可在「我的」切换</p>
      </section>

      <section class="fu-theme-stage is-vibe-${esc(profile.vibe)}" id="fu-theme-stage" aria-live="polite">
        ${renderThemeStageInner(profile, mode, trial)}
      </section>

      <section class="fu-curated-sec" aria-label="精选代表风格">
        <div class="fu-curated-head">
          <span class="fu-curated-label">精选代表风格</span>
          <button type="button" class="fu-browse-all-btn" data-action="open-all-themes">浏览全部 ${totalCount} 款 ›</button>
        </div>
        <div class="fu-theme-rail" id="fu-theme-rail" role="listbox" aria-label="选择入场主题">
          ${buildCuratedRailItems(allMap, vipActive)}
          <button type="button" class="fu-rail-card is-more-card" data-action="open-all-themes">
            <span class="fu-rail-more-orb" aria-hidden="true">${sparkleSvg}</span>
            <strong class="fu-rail-name">全部 ${totalCount} 款</strong>
            <span class="fu-rail-more-sub">分类探索 ›</span>
          </button>
        </div>
      </section>

      <footer class="fu-dock fu-theme-dock" id="fu-theme-dock">
        ${renderThemeDockInner(profile, mode, trial)}
      </footer>
    </div>`);

    wireStageFallbacks(panel);
    const activeCard = panel.querySelector(`[data-pick-theme="${selectedThemeId}"]`);
    activeCard?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' });
  }

  function renderAllThemesGrid() {
    const grid = panel.querySelector('#fu-all-grid');
    const countEl = panel.querySelector('#fu-all-count');
    const emptyEl = panel.querySelector('#fu-all-empty');
    if (!grid) return;

    const allList = getAllThemesList();
    const vipActive = isVipActiveNow();
    const q = allSearchQuery.trim().toLowerCase();

    const filtered = allList.map(pack => getThemeProfile(pack.id)).filter(item => {
      if (allOnlyFree && item.vip && !vipActive) return false;
      if (allActiveCat !== 'all') {
        if (item.id === 'theme-2' || item.id === 'theme-3') return false;
        if (item.cat !== allActiveCat) return false;
      }
      if (q && !item.kw.includes(q)) return false;
      return true;
    });

    if (countEl) {
      countEl.textContent = (q || allActiveCat !== 'all' || allOnlyFree)
        ? `匹配 ${filtered.length} 款`
        : `共 ${filtered.length} 款`;
    }
    if (emptyEl) emptyEl.hidden = filtered.length > 0;

    grid.innerHTML = filtered.map(item => {
      const isSelected = item.id === selectedThemeId;
      const homeSrc = item.preview.home || `themes/${item.id}/previews/home.webp`;
      const tagText = !item.vip
        ? '常驻免费'
        : (vipActive ? 'VIP 已解锁' : (item.id === 'theme-3' ? 'VIP 旗舰' : 'VIP 专属'));
      const tagCls = !item.vip || vipActive ? 'is-mint' : 'is-vip';
      return `
        <button type="button" class="fu-all-card${isSelected ? ' is-selected' : ''}" data-select-all-theme="${esc(item.id)}" aria-pressed="${isSelected}">
          <div class="fu-all-stage is-vibe-${esc(item.vibe)}">
            <span class="fu-all-num">#${item.order}</span>
            <span class="fu-all-badge ${tagCls}">${esc(tagText)}</span>
            <div class="fu-all-phone" aria-hidden="true">
              <img src="${esc(homeSrc)}" alt="" loading="lazy" decoding="async" data-fallback-mascot="${esc(item.mascot)}"/>
            </div>
            <img class="fu-all-mascot" src="${esc(item.mascot)}" alt="" loading="lazy" decoding="async"/>
          </div>
          <div class="fu-all-plaque">
            <strong class="fu-all-title">${esc(item.fullName)}</strong>
            <div class="fu-all-meta">
              <span class="fu-all-dots" aria-hidden="true">
                ${item.dots.map(c => `<i style="background:${esc(c)}"></i>`).join('')}
                <b>${esc(item.tag)}</b>
              </span>
              <span class="fu-all-pick">${isSelected ? '已选中' : '预览 ›'}</span>
            </div>
          </div>
        </button>
      `;
    }).join('');

    grid.querySelectorAll('.fu-all-phone img').forEach(img => {
      img.onerror = () => {
        img.onerror = null;
        img.src = img.dataset.fallbackMascot || `${assets}about-purse-clay.webp`;
        img.classList.add('is-fallback-art');
      };
    });
    grid.querySelectorAll('.fu-all-mascot').forEach(img => {
      img.onerror = () => {
        img.onerror = null;
        img.src = `${assets}about-purse-clay.webp`;
      };
    });

    panel.querySelectorAll('[data-all-cat]').forEach(btn => {
      const on = btn.dataset.allCat === allActiveCat;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', String(on));
    });
    const freeBtn = panel.querySelector('#fu-all-free-toggle');
    if (freeBtn) {
      freeBtn.classList.toggle('is-active', allOnlyFree);
      freeBtn.setAttribute('aria-pressed', String(allOnlyFree));
    }
    const clearBtn = panel.querySelector('#fu-all-search-clear');
    if (clearBtn) clearBtn.hidden = !allSearchQuery;
  }

  function themeAll() {
    const allList = getAllThemesList();
    const totalCount = allList.length || 2;
    const cats = window.ThemeTwoAppearanceStudio?.categories || [
      ['all', '全部'],
      ['cute', '萌宠治愈'],
      ['game', '游戏奇旅'],
      ['anime', '动漫次元'],
      ['guofeng', '国风雅集'],
      ['cinema', '光影艺术'],
      ['forest', '森系生活'],
    ];

    show('theme-all', `<div class="entry-page fu-page fu-theme-all">
      <div class="fu-all-sticky">
        <header class="fu-topbar">
          <div class="fu-back-group">
            ${backButton}
            <h1 id="entry-title" class="fu-all-h1" tabindex="-1">全部 ${totalCount} 款主题</h1>
          </div>
          <span class="fu-all-count" id="fu-all-count">共 ${totalCount} 款</span>
        </header>

        <div class="fu-all-search-row">
          <label class="fu-all-search-box" for="fu-all-search-input">
            ${searchSvg}
            <input id="fu-all-search-input" type="search" placeholder="搜索主题名或色系…" value="${esc(allSearchQuery)}" autocomplete="off"/>
            <button type="button" class="fu-all-search-clear" id="fu-all-search-clear" aria-label="清空搜索" ${allSearchQuery ? '' : 'hidden'}>×</button>
          </label>
          <button type="button" class="fu-all-free-chip${allOnlyFree ? ' is-active' : ''}" id="fu-all-free-toggle" aria-pressed="${allOnlyFree}">仅看免费</button>
        </div>

        <div class="fu-all-cats" role="group" aria-label="按风格筛选">
          ${cats.map(([key, label]) => `
            <button type="button" class="fu-all-cat-pill${allActiveCat === key ? ' is-active' : ''}" data-all-cat="${esc(key)}" aria-pressed="${allActiveCat === key}">${esc(key === 'all' ? '全部' : label)}</button>
          `).join('')}
        </div>
      </div>

      <div class="fu-all-grid" id="fu-all-grid"></div>
      <div class="fu-all-empty" id="fu-all-empty" hidden>
        <p>没有找到匹配的主题装扮</p>
        <button type="button" class="fu-secondary-action fu-secondary-pill" data-action="reset-all-filter">重置筛选条件</button>
      </div>
    </div>`);

    renderAllThemesGrid();

    const searchInput = panel.querySelector('#fu-all-search-input');
    searchInput?.addEventListener('input', () => {
      allSearchQuery = searchInput.value;
      renderAllThemesGrid();
    });
  }

  function guideCtaLabel(choice, profile) {
    if (choice === 'rehearsal') return '立即 3 秒实景演练';
    if (choice === 'import') return '选择账单文件导入';
    return `以「${profile.shortName}」进入账本`;
  }

  function updateGuideSelectionDom() {
    const profile = getThemeProfile(selectedThemeId);
    panel.querySelectorAll('[data-choice]').forEach(row => {
      const active = row.dataset.choice === selectedChoice;
      row.classList.toggle('is-selected', active);
      row.setAttribute('aria-checked', String(active));
      const radio = row.querySelector('.fu-choice-radio');
      if (radio) {
        radio.classList.toggle('is-checked', active);
        radio.innerHTML = active ? checkSvg : '';
      }
    });
    const submitBtn = panel.querySelector('#fu-guide-submit');
    if (submitBtn) submitBtn.textContent = guideCtaLabel(selectedChoice, profile);
  }

  function guide() {
    selectedChoice = 'rehearsal';
    lastOnboardingScreen = 'guide';
    const profile = getThemeProfile(selectedThemeId);
    window.LedgerThemePacks?.prefetch?.(profile.id);
    const cloud = readCloudState();
    const trial = readTrialState(cloud);
    const mode = themeAccessMode(profile.id, cloud);
    const badge = accessBadgeMeta(mode, trial);

    show('guide', `<div class="entry-page fu-page fu-guide">
      <header class="fu-topbar">
        <div class="fu-back-group">${backButton}<span class="fu-step-indicator">3 / 3</span></div>
        <button class="fu-top-link" type="button" data-action="skip">跳过</button>
      </header>

      <section class="fu-guide-hero">
        <div class="fu-guide-copy">
          <h1 id="entry-title" class="fu-guide-h1" tabindex="-1">选择开始方式</h1>
          <p class="fu-sub">按你的习惯直接开始</p>
        </div>
        <div class="fu-jar-badge"><img src="${assets}wish-jar-clay.webp" alt="" decoding="async"/></div>
      </section>

      <button type="button" class="fu-chosen-theme-bar" data-action="theme-picker" aria-label="已选主题：${esc(profile.fullName)}，点击更换">
        <span class="fu-ctb-orb is-vibe-${esc(profile.vibe)}"><img src="${esc(profile.mascot)}" alt="" decoding="async"/></span>
        <span class="fu-ctb-copy">
          <span class="fu-ctb-eyebrow">入场主题</span>
          <strong class="fu-ctb-name">${esc(profile.fullName)}</strong>
        </span>
        <span class="fu-ts-badge ${badge.cls}">${esc(mode === 'local-3d-trial' ? '新人 3 天试穿' : badge.label)}</span>
        <span class="fu-ctb-change">更换 ›</span>
      </button>

      <div class="fu-choice-sheet" role="radiogroup" aria-label="选择开启方式">
        <button class="fu-choice-row is-selected" type="button" role="radio" aria-checked="true" data-choice="rehearsal">
          <span class="fu-choice-art"><img src="${assets}smart-capsule-clay.webp" alt="" decoding="async"/></span>
          <span class="fu-choice-body">
            <span class="fu-choice-title-line"><strong class="fu-choice-title">3 秒无感记账演练</strong><span class="fu-choice-tag is-peach">推荐体验</span></span>
            <span class="fu-choice-desc">模拟微信付款弹窗，体验自动入账</span>
          </span>
          <span class="fu-choice-radio is-checked">${checkSvg}</span>
        </button>

        <button class="fu-choice-row" type="button" role="radio" aria-checked="false" data-choice="import">
          <span class="fu-choice-art"><img src="${assets}category-icons/documents.png" alt="" decoding="async"/></span>
          <span class="fu-choice-body">
            <span class="fu-choice-title-line"><strong class="fu-choice-title">导入微信 · 支付宝 · 钱迹</strong><span class="fu-choice-tag is-mint">10s 焕新</span></span>
            <span class="fu-choice-desc">支持 CSV / XLSX 账单，点亮全年图表</span>
          </span>
          <span class="fu-choice-radio"></span>
        </button>

        <button class="fu-choice-row" type="button" role="radio" aria-checked="false" data-choice="enter">
          <span class="fu-choice-art"><img src="${assets}category-icons/education.png" alt="" decoding="async"/></span>
          <span class="fu-choice-body">
            <span class="fu-choice-title-line"><strong class="fu-choice-title">直接进入新账本</strong></span>
            <span class="fu-choice-desc">保持 0 数据纯净桌面，按自己节奏开始</span>
          </span>
          <span class="fu-choice-radio"></span>
        </button>
      </div>

      <div class="fu-privacy-note">
        <img src="${assets}privacy-shield.webp" alt="" decoding="async"/>
        <span>演练数据仅用于动画预览，不会写入正式账本</span>
      </div>

      <footer class="fu-dock">
        ${stepDotsHtml(2, 3)}
        <button class="fu-primary-cta" id="fu-guide-submit" type="button" data-action="confirm-choice">${esc(guideCtaLabel(selectedChoice, profile))}</button>
        <button class="fu-secondary-action fu-secondary-text" type="button" data-action="restore-zip">已有本地备份？从 ZIP 恢复 ›</button>
      </footer>
    </div>`);

    const barImg = panel.querySelector('.fu-ctb-orb img');
    if (barImg) {
      barImg.onerror = () => {
        barImg.onerror = null;
        barImg.src = `${assets}about-purse-clay.webp`;
      };
    }
  }

  function loginForm() {
    return panel.open ? panel.querySelector('#entry-login-form') : null;
  }

  function registerForm() {
    return panel.open ? panel.querySelector('#entry-register-form') : null;
  }

  function authForm() {
    return loginForm() || registerForm();
  }

  function rememberOnboardingScreen() {
    if (['welcome', 'theme', 'guide'].includes(panel.dataset.screen)) {
      lastOnboardingScreen = panel.dataset.screen;
    }
  }

  function login() {
    if (loginForm()) return loginForm();
    rememberOnboardingScreen();
    show('login', `<div class="entry-page fu-page entry-login">
      <header class="fu-topbar"><div class="fu-back-group">${backButton}</div></header>
      <div class="entry-identity">
        <img src="${assets}first-use-mark.webp" width="156" height="143" alt="" decoding="async"/>
        <h1 id="entry-title" tabindex="-1">登录账号</h1>
      </div>
      <form id="entry-login-form" aria-labelledby="entry-title" method="post" novalidate>
        <label for="entry-email">邮箱</label>
        <input id="entry-email" name="email" type="email" inputmode="email" placeholder="输入邮箱地址" autocomplete="email" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="next" maxlength="254" required/>
        <label for="entry-password">密码</label>
        <div class="entry-password">
          <input id="entry-password" name="password" type="password" placeholder="输入密码" autocomplete="current-password" enterkeyhint="done" minlength="7" maxlength="128" required/>
          <button id="entry-show-password" class="entry-eye-btn" type="button" aria-label="显示密码" aria-pressed="false" aria-controls="entry-password">${eyeSvg}</button>
        </div>
        <p class="entry-error" id="entry-error" role="alert"></p>
        <div class="entry-sub-row">
          <button id="entry-forgot-password" class="entry-forgot fu-text-link" type="button">忘记密码？</button>
        </div>
        <div class="fu-login-actions">
          <button class="entry-primary fu-auth-submit" type="submit">登录</button>
          <button id="entry-auth-switch" class="fu-auth-switch-link" type="button"><span>没有账号？</span><b>邮箱注册</b></button>
        </div>
        <p class="entry-legal-foot">登录即代表阅读并了解<button type="button" class="entry-legal-link" data-open-legal="terms">《用户协议》</button>与<button type="button" class="entry-legal-link" data-open-legal="privacy">《隐私政策》</button></p>
      </form>
    </div>`);
    return loginForm();
  }

  function register() {
    if (registerForm()) return registerForm();
    rememberOnboardingScreen();
    show('register', `<div class="entry-page fu-page entry-login entry-register">
      <header class="fu-topbar"><div class="fu-back-group">${backButton}</div></header>
      <div class="entry-identity">
        <img src="${assets}first-use-mark.webp" width="156" height="143" alt="" decoding="async"/>
        <h1 id="entry-title" tabindex="-1">邮箱注册</h1>
      </div>
      <form id="entry-register-form" aria-labelledby="entry-title" method="post" novalidate>
        <label for="entry-reg-email">邮箱</label>
        <input id="entry-reg-email" name="email" type="email" inputmode="email" placeholder="输入常用邮箱" autocomplete="email" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="next" maxlength="254" required/>
        <label for="entry-reg-code">邮箱验证码</label>
        <div class="entry-code-row">
          <input id="entry-reg-code" class="entry-code-input" name="code" type="text" inputmode="numeric" pattern="[0-9]{6}" placeholder="6 位数字验证码" autocomplete="one-time-code" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="next" maxlength="12" required/>
          <span class="entry-code-sep" aria-hidden="true"></span>
          <button id="entry-reg-send-code" class="entry-code-btn" type="button">获取验证码</button>
        </div>
        <p class="entry-hint" id="entry-reg-hint" role="status" aria-live="polite"></p>
        <label for="entry-reg-password">密码（至少 7 位）</label>
        <div class="entry-password">
          <input id="entry-reg-password" name="password" type="password" placeholder="设置登录密码" autocomplete="new-password" enterkeyhint="done" minlength="7" maxlength="128" required/>
          <button id="entry-reg-show-password" class="entry-eye-btn" type="button" aria-label="显示密码" aria-pressed="false" aria-controls="entry-reg-password">${eyeSvg}</button>
        </div>
        <div class="entry-legal-consent">
          <label class="entry-legal-check-wrap" for="entry-reg-agree">
            <input id="entry-reg-agree" name="agreeLegal" type="checkbox"/>
            <span class="entry-legal-box" aria-hidden="true">${checkSvg}</span>
            <span>我已阅读并同意</span>
          </label>
          <button type="button" class="entry-legal-link" data-open-legal="terms">《用户协议》</button>
          <span class="entry-legal-and">与</span>
          <button type="button" class="entry-legal-link" data-open-legal="privacy">《隐私政策》</button>
        </div>
        <p class="entry-error" id="entry-reg-error" role="alert"></p>
        <div class="fu-login-actions">
          <button class="entry-primary fu-auth-submit" type="submit">注册</button>
          <button id="entry-auth-switch" class="fu-auth-switch-link" type="button"><span>已有账号？</span><b>去登录</b></button>
        </div>
      </form>
    </div>`);
    return registerForm();
  }

  function forgotPassword(prefillEmail = '') {
    rememberOnboardingScreen();
    show('forgot', `<div class="entry-page fu-page entry-login entry-forgot-page">
      <header class="fu-topbar"><div class="fu-back-group">${backButton}</div></header>
      <div class="entry-identity">
        <img src="${assets}first-use-mark.webp" width="156" height="143" alt="" decoding="async"/>
        <div class="entry-identity-copy">
          <h1 id="entry-title" tabindex="-1">重设密码</h1>
          <p class="entry-auth-sub">通过邮箱验证码重设密码</p>
        </div>
      </div>
      <form id="recovery-reset-form" aria-labelledby="entry-title" novalidate>
        <label for="recovery-email">邮箱</label>
        <input id="recovery-email" name="email" type="email" inputmode="email" placeholder="输入注册邮箱" autocomplete="email" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="next" maxlength="254" value="${esc(prefillEmail)}" required/>
        <label for="recovery-code">邮箱验证码</label>
        <div class="entry-code-row">
          <input id="recovery-code" class="entry-code-input" name="code" type="text" inputmode="numeric" pattern="[0-9]{6}" placeholder="6 位数字验证码" autocomplete="one-time-code" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="next" maxlength="12" required/>
          <span class="entry-code-sep" aria-hidden="true"></span>
          <button id="recovery-send-code" class="entry-code-btn" type="button">获取验证码</button>
        </div>
        <p class="entry-hint" id="recovery-hint" role="status" aria-live="polite"></p>
        <label for="recovery-new-password">新密码（至少 7 位）</label>
        <div class="entry-password">
          <input id="recovery-new-password" name="newPassword" type="password" placeholder="输入新密码" autocomplete="new-password" enterkeyhint="done" minlength="7" maxlength="128" required/>
          <button id="recovery-show-password" class="entry-eye-btn" type="button" aria-label="显示密码" aria-pressed="false" aria-controls="recovery-new-password">${eyeSvg}</button>
        </div>
        <p class="entry-error" id="recovery-error" role="alert"></p>
        <div class="fu-login-actions">
          <button id="recovery-reset-submit" class="entry-primary fu-auth-submit" type="submit">重设并登录</button>
          <button id="recovery-reset-back" class="fu-auth-switch-link" type="button"><b>返回登录</b></button>
        </div>
      </form>
    </div>`);
    return panel.querySelector('#recovery-reset-form');
  }

  function close() {
    if (panel.open) panel.close();
    panel.replaceChildren();
    delete panel.dataset.screen;
    firstVisit = false;
    pausedForSheetScreen = '';
    pausedForVip = false;
    applyingTheme = false;
  }

  function complete() {
    if (firstVisit) {
      try { localStorage.setItem(COMPLETED_KEY, '1'); } catch (_) {}
    }
    close();
  }

  function executeEntryAction(action) {
    if (typeof go === 'function') go('home', null, false);
    if (action === 'rehearsal') {
      if (typeof window.runAutoCaptureSandboxDemo === 'function') window.runAutoCaptureSandboxDemo(false);
    } else if (action === 'import') {
      window.ThemeTwoBackup?.setEntryReturn?.('home', '');
      if (typeof showDataTools === 'function') showDataTools();
    } else if (action === 'restore-zip') {
      if (typeof native !== 'undefined' && native?.backup) native.backup('restore');
      else if (typeof showDataTools === 'function') showDataTools();
    }
  }

  function finishWithSelectedTheme(action) {
    if (applyingTheme) return;
    const targetId = normalizeThemeId(selectedThemeId);
    const currentId = LedgerThemes.current();
    const profile = getThemeProfile(targetId);
    const mode = themeAccessMode(targetId);

    // If user skipped/finished while a locked VIP theme was highlighted, safely fall back to free default.
    const effectiveId = mode === 'locked' ? LedgerThemes.defaultId() : targetId;
    const effectiveMode = mode === 'locked' ? 'free' : mode;
    const effectiveProfile = getThemeProfile(effectiveId);
    const startTrial = effectiveMode === 'local-3d-trial' || effectiveMode === 'active-trial';

    if (effectiveId === currentId) {
      complete();
      executeEntryAction(action);
      return;
    }

    applyingTheme = true;
    const submitBtn = panel.querySelector('#fu-guide-submit');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = `正在换上「${effectiveProfile.shortName}」…`;
    }

    const commitApply = () => {
      const firstUseResult = {
        themeId: effectiveId,
        title: effectiveProfile.fullName,
        shortName: effectiveProfile.shortName,
        mode: startTrial ? 'trial' : (effectiveProfile.vip ? 'vip' : 'free'),
        action,
      };

      const nextState = {
        ...(typeof getState === 'function' ? getState() : {}),
        page: 'home',
        firstUseResult,
      };

      let res = { ok: false };
      try {
        if (typeof native !== 'undefined' && native?.applyFirstUseTheme) {
          res = JSON.parse(native.applyFirstUseTheme(effectiveId, JSON.stringify(nextState), startTrial));
        } else if (typeof native !== 'undefined' && native?.applyAppearanceTheme && !startTrial) {
          res = JSON.parse(native.applyAppearanceTheme(effectiveId, JSON.stringify(nextState)));
        } else {
          // Browser / non-native preview fallback
          res = { ok: true, reloading: false, mode: firstUseResult.mode };
        }
      } catch (_) {
        res = { ok: false, error: '无法切换主题，已使用默认主题进入' };
      }

      if (res && res.ok) {
        try { localStorage.setItem(COMPLETED_KEY, '1'); } catch (_) {}
        window.ThemeTwoAppearanceStudio?.onThemeApplied?.(effectiveId);
        if (res.reloading) {
          close();
          return;
        }
        complete();
        executeEntryAction(action);
        if (typeof notify === 'function') {
          notify(startTrial
            ? `已开启「${effectiveProfile.shortName}」3 天新人试穿体验`
            : `已换上「${effectiveProfile.shortName}」主题，欢迎使用 77记账`);
        }
        return;
      }

      applyingTheme = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = guideCtaLabel(selectedChoice, profile);
      }
      if (res?.vipRequired) {
        if (typeof notify === 'function') notify(res.error || '请先开通 VIP 或选择免费主题');
        themePicker();
        return;
      }
      complete();
      executeEntryAction(action);
      if (typeof notify === 'function') notify(res?.error || '已为你进入默认主题账本');
    };

    const packState = window.LedgerThemePacks?.status?.(effectiveId);
    if (packState && !packState.ready && window.LedgerThemePacks?.ensure) {
      if (submitBtn) {
        submitBtn.textContent = `下载主题资源 ${packState.progress || 2}%…`;
      }
      window.LedgerThemePacks.ensure(effectiveId, pct => {
        if (submitBtn && submitBtn.isConnected) {
          submitBtn.textContent = pct >= 99
            ? `正在换上「${effectiveProfile.shortName}」…`
            : `下载主题资源 ${pct}%…`;
        }
      }).then(dl => {
        if (!dl?.ok) {
          applyingTheme = false;
          if (submitBtn && submitBtn.isConnected) {
            submitBtn.disabled = false;
            submitBtn.textContent = guideCtaLabel(selectedChoice, profile);
          }
          if (typeof notify === 'function') {
            notify(dl?.error || '主题资源包下载失败，请检查网络或先选用免费蜜桃主题');
          }
          return;
        }
        commitApply();
      });
      return;
    }

    commitApply();
  }

  function handleReloadResult(result) {
    if (!result || typeof result !== 'object') return;
    window.ThemeTwoAppearanceStudio?.onThemeApplied?.(result.themeId);
    const label = result.shortName || result.title || '新主题';
    requestAnimationFrame(() => {
      if (result.action && result.action !== 'enter') {
        executeEntryAction(result.action);
      }
      if (typeof notify === 'function') {
        notify(result.mode === 'trial'
          ? `已开启「${label}」3 天新人试穿体验`
          : `已换上「${label}」主题，欢迎使用 77记账`);
      }
    });
  }

  function openVipFromTheme() {
    pausedForVip = true;
    lastOnboardingScreen = 'theme';
    if (panel.open) panel.close();
    if (window.LedgerVip?.enter) {
      window.LedgerVip.enter('first-use');
    } else if (typeof go === 'function') {
      go('vip-plans');
    }
  }

  function resumeFromVip(unlocked = false) {
    if (!pausedForVip && !firstVisit) return;
    pausedForVip = false;
    firstVisit = true;
    themePicker();
    if (unlocked && typeof notify === 'function') {
      const profile = getThemeProfile(selectedThemeId);
      notify(`VIP 已生效 ·「${profile.shortName}」已解锁`);
    }
  }

  function back() {
    const scr = panel.dataset.screen;
    if (scr === 'welcome') return false; // Android Back exits without completing onboarding.
    if (scr === 'theme') {
      welcome();
      return true;
    }
    if (scr === 'theme-all') {
      themePicker();
      return true;
    }
    if (scr === 'guide') {
      themePicker();
      return true;
    }
    if (scr === 'register' || scr === 'forgot') {
      if (scr === 'forgot' && panel.querySelector('#recovery-reset-submit')?.disabled) return true;
      window.CloudAccount?.showLogin?.();
      return true;
    }
    if (scr === 'login') {
      if (firstVisit) {
        if (lastOnboardingScreen === 'guide') guide();
        else if (lastOnboardingScreen === 'theme') themePicker();
        else welcome();
      } else {
        close();
      }
      return true;
    }
    if (firstVisit) welcome();
    else close();
    return true;
  }

  function pauseForSheet(returnScreen = 'login') {
    pausedForSheetScreen = returnScreen;
    if (panel.open) panel.close();
  }

  function clearPausedSheet() {
    pausedForSheetScreen = '';
  }

  window.LedgerLifecycle?.on?.('sheet', ev => {
    if (!ev || ev.action !== 'close' || !pausedForSheetScreen) return;
    const resumeTarget = pausedForSheetScreen;
    pausedForSheetScreen = '';
    const cloud = readCloudState();
    if (cloud.loggedIn) return;
    if (pausedForVip) return;
    if (resumeTarget === 'login') {
      if (firstVisit) {
        if (lastOnboardingScreen === 'theme') themePicker();
        else if (lastOnboardingScreen === 'guide') guide();
        else welcome();
      }
    }
  });

  panel.addEventListener('cancel', event => {
    event.preventDefault();
    back();
  });

  panel.addEventListener('click', event => {
    const pickCard = event.target.closest('[data-pick-theme]');
    if (pickCard) {
      const nextId = pickCard.dataset.pickTheme;
      if (nextId && nextId !== selectedThemeId) {
        selectedThemeId = normalizeThemeId(nextId);
        selectedScene = 'home';
        window.LedgerHaptics?.perform?.('step');
        updateThemePickerDom();
      }
      return;
    }

    const sceneBtn = event.target.closest('[data-preview-scene]');
    if (sceneBtn) {
      const nextScene = sceneBtn.dataset.previewScene;
      if (nextScene && nextScene !== selectedScene) {
        selectedScene = nextScene;
        window.LedgerHaptics?.perform?.('tick');
        updateThemePickerDom();
      }
      return;
    }

    const allCard = event.target.closest('[data-select-all-theme]');
    if (allCard) {
      selectedThemeId = normalizeThemeId(allCard.dataset.selectAllTheme);
      selectedScene = 'home';
      window.LedgerHaptics?.perform?.('step');
      themePicker();
      return;
    }

    const catBtn = event.target.closest('[data-all-cat]');
    if (catBtn) {
      allActiveCat = catBtn.dataset.allCat || 'all';
      window.LedgerHaptics?.perform?.('tick');
      renderAllThemesGrid();
      return;
    }

    if (event.target.closest('#fu-all-free-toggle')) {
      allOnlyFree = !allOnlyFree;
      window.LedgerHaptics?.perform?.('tick');
      renderAllThemesGrid();
      return;
    }

    if (event.target.closest('#fu-all-search-clear')) {
      allSearchQuery = '';
      const input = panel.querySelector('#fu-all-search-input');
      if (input) {
        input.value = '';
        input.focus();
      }
      renderAllThemesGrid();
      return;
    }

    const choiceRow = event.target.closest('[data-choice]');
    if (choiceRow) {
      selectedChoice = choiceRow.dataset.choice || 'rehearsal';
      window.LedgerHaptics?.perform?.('tick');
      updateGuideSelectionDom();
      return;
    }

    switch (event.target.closest('[data-action]')?.dataset.action) {
      case 'next-preview-scene': {
        const idx = PREVIEW_SCENES.findIndex(s => s.key === selectedScene);
        const next = PREVIEW_SCENES[(idx + 1) % PREVIEW_SCENES.length];
        selectedScene = next.key;
        window.LedgerHaptics?.perform?.('tick');
        updateThemePickerDom();
        break;
      }
      case 'theme-picker':
        window.LedgerHaptics?.perform?.('light');
        themePicker();
        break;
      case 'open-all-themes':
        window.LedgerHaptics?.perform?.('light');
        themeAll();
        break;
      case 'reset-all-filter':
        allSearchQuery = '';
        allActiveCat = 'all';
        allOnlyFree = false;
        if (panel.querySelector('#fu-all-search-input')) panel.querySelector('#fu-all-search-input').value = '';
        renderAllThemesGrid();
        break;
      case 'confirm-theme':
      case 'confirm-theme-trial':
        window.LedgerHaptics?.perform?.('light');
        guide();
        break;
      case 'claim-cloud-trial':
        window.LedgerHaptics?.perform?.('light');
        if (window.LedgerVip?.claimTrial) {
          window.LedgerVip.claimTrial(() => {
            if (panel.dataset.screen === 'theme') updateThemePickerDom();
            guide();
          });
        } else {
          openVipFromTheme();
        }
        break;
      case 'open-vip':
        window.LedgerHaptics?.perform?.('light');
        openVipFromTheme();
        break;
      case 'use-default-free':
        window.LedgerHaptics?.perform?.('step');
        selectedThemeId = LedgerThemes.defaultId();
        selectedScene = 'home';
        guide();
        break;
      case 'guide':
        guide();
        break;
      case 'back':
        back();
        break;
      case 'login':
        window.CloudAccount?.showLogin?.();
        break;
      case 'skip':
        // Respect the user's chosen theme if they already selected one in Step 2/3; otherwise keep default.
        if (panel.dataset.screen === 'welcome') selectedThemeId = LedgerThemes.defaultId();
        finishWithSelectedTheme('enter');
        break;
      case 'confirm-choice':
        finishWithSelectedTheme(selectedChoice);
        break;
      case 'restore-zip':
        finishWithSelectedTheme('restore-zip');
        break;
    }
  });

  return {
    start(state) {
      if (!state || localStorage.getItem(COMPLETED_KEY) === '1') return;
      if (state.loggedIn || hasExistingLedgerData()) {
        try { localStorage.setItem(COMPLETED_KEY, '1'); } catch (_) {}
        return;
      }
      firstVisit = true;
      selectedThemeId = normalizeThemeId(LedgerThemes.current());
      selectedScene = 'home';
      welcome();
    },
    open(screen = 'welcome') {
      firstVisit = true;
      selectedThemeId = normalizeThemeId(LedgerThemes.current());
      selectedScene = 'home';
      if (screen === 'theme') themePicker();
      else if (screen === 'theme-all') themeAll();
      else if (screen === 'guide') guide();
      else if (screen === 'login') login();
      else if (screen === 'register') register();
      else if (screen === 'forgot') forgotPassword('');
      else welcome();
    },
    login,
    register,
    forgotPassword,
    loginForm,
    registerForm,
    authForm,
    closeAfterReset() {
      if (panel.open) {
        if (firstVisit) complete();
        else close();
      }
    },
    back,
    pauseForSheet,
    clearPausedSheet,
    resumeFromVip,
    handleReloadResult,
    isOpen: () => panel.open,
    signedIn(info = null) {
      const initial = firstVisit;
      const isRegister = Boolean(info?.register);
      const nextState = info?.state || readCloudState();
      pausedForSheetScreen = '';
      if (!initial) {
        if (panel.open) close();
        return false;
      }
      // If user registered a brand-new account or logged in from the Theme Picker without pending book-link,
      // route them straight into Step 2 (theme picker) with their fresh VIP/7-day-trial status!
      if ((isRegister || lastOnboardingScreen === 'theme') && !nextState?.needsLink && !nextState?.error) {
        return 'resume-theme';
      }
      complete();
      return true;
    },
    resumeThemeAfterAuth(nextState) {
      firstVisit = true;
      pausedForSheetScreen = '';
      pausedForVip = false;
      themePicker();
      if (typeof notify === 'function') {
        notify(nextState?.vipActive
          ? '登录成功 · 全部 107 款 VIP 主题已就绪'
          : '欢迎加入 77记账 · 挑一款主题进门吧');
      }
    },
    nativeNavigation(type, data) {
      if (!panel.open) return;
      if (
        ['openRecord', 'openScreen', 'navigate', 'incomingCommandToken', 'incomingQuickText'].includes(type) ||
        (type === 'importStatus' && data.working) ||
        (type === 'screenshotBatch' && data.active) ||
        (type === 'restoreState' && data && (data.page !== 'home' || data.manualPanel || data.recordPanel))
      ) {
        close();
      }
    },
  };
})();
