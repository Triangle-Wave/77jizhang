(() => {
  'use strict';

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasFinePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  /* =========================================================
     0. 动效基础设施：首屏揭幕、屏幕交叉溶解、滑动胶囊指示器
     ========================================================= */
  if (!prefersReducedMotion) {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        document.documentElement.classList.add('is-loaded');
        window.setTimeout(() => {
          document.documentElement.classList.add('is-ready');
        }, 1050);
      });
    });
  } else {
    document.documentElement.classList.remove('has-motion');
    document.documentElement.classList.add('is-loaded', 'is-ready');
  }

  /**
   * 丝滑屏幕图片切换：保留上一帧残影交叉淡出 + 方向位移 + 可选玻璃流光扫掠
   */
  function swapScreenImage(imgEl, nextSrc, nextAlt, dir = 1, opts = {}) {
    if (!imgEl || !nextSrc) return;
    const prevSrc = imgEl.getAttribute('src') || '';
    if (nextAlt !== undefined) imgEl.alt = nextAlt;
    if (typeof opts.onBeforeSwap === 'function') opts.onBeforeSwap(imgEl);

    if (prevSrc === nextSrc || prefersReducedMotion) {
      if (prevSrc !== nextSrc) imgEl.src = nextSrc;
      return;
    }

    const screenEl = imgEl.parentElement;
    if (!screenEl) {
      imgEl.src = nextSrc;
      return;
    }

    screenEl.style.setProperty('--swap-dir', String(dir >= 0 ? 1 : -1));
    screenEl.querySelectorAll('.screen-ghost').forEach((old) => old.remove());

    const ghost = imgEl.cloneNode(false);
    ghost.removeAttribute('id');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.classList.remove('screen-entering');
    ghost.classList.add('screen-ghost');
    screenEl.appendChild(ghost);

    imgEl.src = nextSrc;
    imgEl.classList.remove('screen-entering');
    void imgEl.offsetWidth;
    imgEl.classList.add('screen-entering');

    const cleanupGhost = () => {
      if (ghost.isConnected) ghost.remove();
    };
    ghost.addEventListener('animationend', cleanupGhost, { once: true });
    window.setTimeout(cleanupGhost, 380);

    if (opts.glint) {
      screenEl.classList.remove('is-glinting');
      void screenEl.offsetWidth;
      screenEl.classList.add('is-glinting');
      window.setTimeout(() => screenEl.classList.remove('is-glinting'), 600);
    }
  }

  /**
   * 为分段切换栏挂载物理弹簧滑动胶囊指示器
   */
  function attachSlidingIndicator(containerEl, itemSelector, variantClass) {
    if (!containerEl) return () => {};
    const pill = document.createElement('span');
    pill.className = `seg-indicator ${variantClass}`;
    pill.setAttribute('aria-hidden', 'true');
    containerEl.insertBefore(pill, containerEl.firstChild);
    containerEl.classList.add('has-seg-indicator');

    const sync = (instant = false) => {
      const active = containerEl.querySelector(`${itemSelector}.is-active`);
      if (!(active instanceof HTMLElement)) {
        pill.style.opacity = '0';
        return;
      }
      if (instant) pill.style.transition = 'none';
      pill.style.opacity = '1';
      pill.style.width = `${active.offsetWidth}px`;
      pill.style.height = `${active.offsetHeight}px`;
      pill.style.transform = `translate3d(${active.offsetLeft}px, ${active.offsetTop}px, 0)`;
      if (instant) {
        void pill.offsetWidth;
        pill.style.transition = '';
      }
    };

    requestAnimationFrame(() => sync(true));
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => sync(true));
      ro.observe(containerEl);
    }
    window.addEventListener('load', () => sync(true), { once: true });
    return sync;
  }

  /* =========================================================
     1. 8 套精选原创主题数据（内置核心 + 独立原创主题包）
     ========================================================= */
  const ALL_THEMES = [
    {
      id: 'cream-peach',
      title: '奶油蜜桃软糖',
      desc: '柔亮粉奶底色、软糖立体图标与清晰钱袋进度条',
      src: 'assets/themes/cream-peach.webp',
      glowA: 'rgba(255, 169, 140, 0.38)',
      glowB: 'rgba(255, 219, 186, 0.3)',
    },
    {
      id: 'sea-glass',
      title: '浅海琉璃',
      desc: '晴日水波焦散、手作吹制海玻璃图标与宝石切面底栏',
      src: 'assets/themes/sea-glass.webp',
      glowA: 'rgba(78, 196, 214, 0.36)',
      glowB: 'rgba(148, 232, 218, 0.28)',
    },
    {
      id: 'dunhuang-silk',
      title: '敦煌藻井流金',
      desc: '飞天丝路长卷、石青鎏金龛格、九色鹿钱袋与莲花记账键',
      src: 'assets/themes/dunhuang-silk.webp',
      glowA: 'rgba(46, 142, 128, 0.34)',
      glowB: 'rgba(226, 173, 88, 0.3)',
    },
    {
      id: 'acrylic-y2k',
      title: '千禧亚克力爱心',
      desc: '活页金属线圈、翻盖手机挂饰与镭射亚克力串珠进度链',
      src: 'assets/themes/acrylic-y2k.webp',
      glowA: 'rgba(242, 126, 202, 0.36)',
      glowB: 'rgba(169, 152, 255, 0.3)',
    },
    {
      id: 'wumen-scroll',
      title: '吴门画卷 · 聚宝盆',
      desc: '水乡粉墙黛瓦、园林花窗入口、手卷宫格与飞檐钱袋',
      src: 'assets/themes/wumen-scroll.webp',
      glowA: 'rgba(122, 162, 148, 0.34)',
      glowB: 'rgba(216, 194, 154, 0.3)',
    },
    {
      id: 'arles-sunflowers',
      title: '阿尔勒金色麦田',
      desc: '星夜涡流顶景、厚涂油画笔触图标与鎏金画框钱袋',
      src: 'assets/themes/arles-sunflowers.webp',
      glowA: 'rgba(236, 178, 56, 0.36)',
      glowB: 'rgba(92, 138, 214, 0.28)',
    },
    {
      id: 'yuzu-onsen',
      title: '柚子温泉存钱池',
      desc: '清透汤池水波、竹筒引泉与顶着金柚泡汤的卡皮巴拉',
      src: 'assets/themes/yuzu-onsen.webp',
      glowA: 'rgba(98, 184, 168, 0.34)',
      glowB: 'rgba(242, 196, 88, 0.28)',
    },
    {
      id: 'zitan-curio',
      title: '紫檀多宝格',
      desc: '红墙金瓦顶景、沉稳紫檀博古格与宫廷珍玩器物图标',
      src: 'assets/themes/zitan-curio.webp',
      glowA: 'rgba(168, 96, 68, 0.32)',
      glowB: 'rgba(216, 166, 92, 0.28)',
    },
  ];

  const THEME_MAP = new Map(ALL_THEMES.map((item) => [item.id, item]));

  /* =========================================================
     2. 首屏五机全景扇形舞台 + 画框 Dock
     ========================================================= */
  const HERO_CYCLE = [
    'wumen-scroll',
    'sea-glass',
    'cream-peach',
    'arles-sunflowers',
    'acrylic-y2k',
    'dunhuang-silk',
    'yuzu-onsen',
  ];

  const heroSection = document.getElementById('top');
  const fanCenterPhone = document.getElementById('fan-center-phone');
  const heroDock = document.getElementById('hero-dock');
  const fanSlots = {
    '-2': document.getElementById('fan-img-ll'),
    '-1': document.getElementById('fan-img-l'),
    '0': document.getElementById('fan-img-c'),
    '1': document.getElementById('fan-img-r'),
    '2': document.getElementById('fan-img-rr'),
  };
  const dockItems = Array.from(document.querySelectorAll('#hero-dock .dock-item'));
  const syncHeroDockPill = attachSlidingIndicator(heroDock, '.dock-item', 'is-dock-pill');
  let heroIdx = 2; // 默认主位奶油蜜桃软糖（应用内置默认主题）

  function shortestCycleDir(fromIdx, toIdx, len) {
    const diff = ((toIdx - fromIdx) % len + len) % len;
    if (diff === 0) return 1;
    return diff <= len / 2 ? 1 : -1;
  }

  function applyHeroFan(nextIdx, explicitDir) {
    const len = HERO_CYCLE.length;
    const normalized = ((nextIdx % len) + len) % len;
    if (normalized === heroIdx) return;
    const dir = explicitDir || shortestCycleDir(heroIdx, normalized, len);
    heroIdx = normalized;

    [-2, -1, 0, 1, 2].forEach((offset) => {
      const item = THEME_MAP.get(HERO_CYCLE[(heroIdx + offset + len) % len]);
      const imgEl = fanSlots[String(offset)];
      if (item && imgEl) {
        swapScreenImage(imgEl, item.src, item.title, dir, {
          glint: offset === 0,
        });
      }
    });

    if (fanCenterPhone && !prefersReducedMotion) {
      fanCenterPhone.classList.remove('is-switching');
      void fanCenterPhone.offsetWidth;
      fanCenterPhone.classList.add('is-switching');
    }

    const center = THEME_MAP.get(HERO_CYCLE[heroIdx]);
    if (center && heroSection) {
      heroSection.style.setProperty('--hero-glow-a', center.glowA);
      heroSection.style.setProperty('--hero-glow-b', center.glowB);
    }

    dockItems.forEach((btn) => {
      const active = btn.dataset.heroTheme === HERO_CYCLE[heroIdx];
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
      if (active) {
        btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    });
    syncHeroDockPill(false);
  }

  dockItems.forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = HERO_CYCLE.indexOf(btn.dataset.heroTheme || '');
      if (idx !== -1) applyHeroFan(idx);
    });
  });

  document.querySelectorAll('[data-fan-offset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const offset = Number(btn.getAttribute('data-fan-offset') || '0');
      if (offset) applyHeroFan(heroIdx + offset, offset > 0 ? 1 : -1);
    });
  });

  // 首屏桌面端三层景深指针视差（静止时自动停帧，零空转开销）
  if (heroSection && hasFinePointer && !prefersReducedMotion) {
    let targetX = 0;
    let targetY = 0;
    let curX = 0;
    let curY = 0;
    let parallaxRaf = 0;

    const tickParallax = () => {
      curX += (targetX - curX) * 0.09;
      curY += (targetY - curY) * 0.09;
      heroSection.style.setProperty('--mx', curX.toFixed(4));
      heroSection.style.setProperty('--my', curY.toFixed(4));

      if (Math.abs(targetX - curX) > 0.0015 || Math.abs(targetY - curY) > 0.0015) {
        parallaxRaf = requestAnimationFrame(tickParallax);
      } else {
        heroSection.style.setProperty('--mx', targetX.toFixed(4));
        heroSection.style.setProperty('--my', targetY.toFixed(4));
        parallaxRaf = 0;
      }
    };

    const startParallax = () => {
      if (!parallaxRaf) parallaxRaf = requestAnimationFrame(tickParallax);
    };

    heroSection.addEventListener('pointermove', (e) => {
      const rect = heroSection.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      targetX = Math.max(-1, Math.min(1, nx));
      targetY = Math.max(-1, Math.min(1, ny));
      startParallax();
    });

    heroSection.addEventListener('pointerleave', () => {
      targetX = 0;
      targetY = 0;
      startParallax();
    });
  }

  /* =========================================================
     3. 16 套主题画廊筛选 + 3D 磁吸微倾 + 灯箱
     ========================================================= */
  const filterTabsWrap = document.getElementById('theme-filter-tabs');
  const filterTabs = Array.from(document.querySelectorAll('#theme-filter-tabs .filter-tab'));
  const themeCards = Array.from(document.querySelectorAll('#theme-grid .theme-card'));
  const syncFilterPill = attachSlidingIndicator(filterTabsWrap, '.filter-tab', 'is-filter-pill');

  themeCards.forEach((card, idx) => {
    card.style.setProperty('--card-delay', `${(idx % 4) * 65}ms`);

    if (hasFinePointer && !prefersReducedMotion) {
      card.addEventListener('pointerenter', () => {
        card.classList.add('is-tilting');
      });
      card.addEventListener('pointermove', (e) => {
        const rect = card.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const px = (e.clientX - rect.left) / rect.width;
        const py = (e.clientY - rect.top) / rect.height;
        const ry = (px - 0.5) * 7.6;
        const rx = (0.5 - py) * 6.4;
        card.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
        card.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
        card.style.setProperty('--gx', `${(px * 100).toFixed(1)}%`);
        card.style.setProperty('--gy', `${(py * 100).toFixed(1)}%`);
      });
      card.addEventListener('pointerleave', () => {
        card.classList.remove('is-tilting');
        card.style.setProperty('--rx', '0deg');
        card.style.setProperty('--ry', '0deg');
      });
    }
  });

  function getVisibleThemeKeys() {
    return themeCards
      .filter((card) => !card.hidden)
      .map((card) => card.dataset.themeKey)
      .filter(Boolean);
  }

  let activeFilter = 'all';
  filterTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const filter = tab.dataset.filter || 'all';
      if (filter === activeFilter) return;
      activeFilter = filter;

      filterTabs.forEach((btn) => {
        const active = btn === tab;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', String(active));
      });
      syncFilterPill(false);

      let visIdx = 0;
      themeCards.forEach((card) => {
        const show = filter === 'all' || card.dataset.category === filter;
        card.hidden = !show;
        card.classList.remove('is-filtering');
        if (show) {
          card.classList.add('is-in', 'is-settled');
          if (!prefersReducedMotion) {
            card.style.setProperty('--filter-delay', `${Math.min(visIdx, 11) * 34}ms`);
            void card.offsetWidth;
            card.classList.add('is-filtering');
          }
          visIdx += 1;
        }
      });
    });
  });

  const lightbox = document.getElementById('theme-lightbox');
  const lightboxHeroDevice = document.getElementById('lightbox-hero-device');
  const lightboxImg = document.getElementById('lightbox-img');
  const lightboxImgPrev = document.getElementById('lightbox-img-prev');
  const lightboxImgNext = document.getElementById('lightbox-img-next');
  const lightboxNamePrev = document.getElementById('lightbox-name-prev');
  const lightboxNameNext = document.getElementById('lightbox-name-next');
  const lightboxPeekPrev = document.getElementById('lightbox-peek-prev');
  const lightboxPeekNext = document.getElementById('lightbox-peek-next');
  const lightboxTitle = document.getElementById('lightbox-title');
  const lightboxDots = document.getElementById('lightbox-dots');
  const lightboxCounter = document.getElementById('lightbox-counter');
  const lightboxFilmstrip = document.getElementById('lightbox-filmstrip');
  const lightboxPrev = document.getElementById('lightbox-prev');
  const lightboxNext = document.getElementById('lightbox-next');

  let lightboxKeys = ALL_THEMES.map((t) => t.id);
  let lightboxIdx = 0;
  let lastTriggerEl = null;
  let lightboxCloseTimer = 0;

  function buildFilmstrip() {
    if (!lightboxFilmstrip) return;
    lightboxFilmstrip.innerHTML = '';
    lightboxKeys.forEach((key, idx) => {
      const t = THEME_MAP.get(key);
      if (!t) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lb-thumb' + (idx === lightboxIdx ? ' is-active' : '');
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(idx === lightboxIdx));
      btn.setAttribute('aria-label', t.title);
      btn.innerHTML = `<img src="assets/swatches/${t.id}.webp" alt="" width="60" height="34" decoding="async" />`;
      btn.addEventListener('click', () => {
        if (idx === lightboxIdx) return;
        const dir = shortestCycleDir(lightboxIdx, idx, lightboxKeys.length);
        lightboxIdx = idx;
        renderLightbox(true, dir);
      });
      lightboxFilmstrip.appendChild(btn);
    });
  }

  function renderLightbox(animateStep = false, dir = 1) {
    const len = lightboxKeys.length;
    if (!len) return;
    const item = THEME_MAP.get(lightboxKeys[lightboxIdx]);
    const prevItem = THEME_MAP.get(lightboxKeys[(lightboxIdx - 1 + len) % len]);
    const nextItem = THEME_MAP.get(lightboxKeys[(lightboxIdx + 1) % len]);
    if (!item) return;

    if (lightbox) {
      lightbox.style.setProperty('--lb-glow-a', item.glowA.replace(/0\.\d+\)/, '0.46)'));
      lightbox.style.setProperty('--lb-glow-b', item.glowB.replace(/0\.\d+\)/, '0.38)'));
    }

    if (lightboxImg) {
      if (animateStep) {
        swapScreenImage(lightboxImg, item.src, `${item.title} 高清预览`, dir, { glint: true });
      } else {
        lightboxImg.src = item.src;
        lightboxImg.alt = `${item.title} 高清预览`;
      }
    }

    if (animateStep && lightboxHeroDevice && !prefersReducedMotion) {
      lightboxHeroDevice.classList.remove('is-stepping');
      void lightboxHeroDevice.offsetWidth;
      lightboxHeroDevice.classList.add('is-stepping');
    }

    if (lightboxImgPrev && prevItem) {
      if (animateStep) {
        swapScreenImage(lightboxImgPrev, prevItem.src, prevItem.title, dir);
      } else {
        lightboxImgPrev.src = prevItem.src;
        lightboxImgPrev.alt = prevItem.title;
      }
    }
    if (lightboxImgNext && nextItem) {
      if (animateStep) {
        swapScreenImage(lightboxImgNext, nextItem.src, nextItem.title, dir);
      } else {
        lightboxImgNext.src = nextItem.src;
        lightboxImgNext.alt = nextItem.title;
      }
    }
    if (lightboxNamePrev && prevItem) lightboxNamePrev.textContent = prevItem.title;
    if (lightboxNameNext && nextItem) lightboxNameNext.textContent = nextItem.title;
    if (lightboxPeekPrev) lightboxPeekPrev.hidden = len < 2;
    if (lightboxPeekNext) lightboxPeekNext.hidden = len < 2;

    if (lightboxTitle) {
      lightboxTitle.textContent = item.title;
      if (animateStep && !prefersReducedMotion) {
        lightboxTitle.classList.remove('is-swapping');
        void lightboxTitle.offsetWidth;
        lightboxTitle.classList.add('is-swapping');
      }
    }
    if (lightboxDots) {
      const srcDots = document.querySelector(`.theme-card[data-theme-key="${item.id}"] .theme-dots`);
      lightboxDots.innerHTML = srcDots ? srcDots.innerHTML : '';
    }
    if (lightboxCounter) {
      const cur = String(lightboxIdx + 1).padStart(2, '0');
      const tot = String(len).padStart(2, '0');
      lightboxCounter.textContent = `${cur} / ${tot}`;
    }

    if (lightboxFilmstrip) {
      const thumbs = Array.from(lightboxFilmstrip.children);
      thumbs.forEach((el, idx) => {
        const on = idx === lightboxIdx;
        el.classList.toggle('is-active', on);
        el.setAttribute('aria-selected', String(on));
        if (on && el instanceof HTMLElement) {
          el.scrollIntoView({ block: 'nearest', inline: 'center' });
        }
      });
    }
  }

  function openLightbox(themeKey, triggerEl) {
    if (!lightbox) return;
    window.clearTimeout(lightboxCloseTimer);
    lightbox.classList.remove('is-closing');

    const visibleKeys = getVisibleThemeKeys();
    lightboxKeys = visibleKeys.length && visibleKeys.includes(themeKey)
      ? visibleKeys
      : ALL_THEMES.map((t) => t.id);
    lightboxIdx = Math.max(0, lightboxKeys.indexOf(themeKey));
    lastTriggerEl = triggerEl || null;
    buildFilmstrip();
    renderLightbox(false, 1);

    lightbox.hidden = false;
    document.body.classList.add('is-modal-open');
    if (prefersReducedMotion) {
      lightbox.classList.add('is-open');
    } else {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          lightbox.classList.add('is-open');
        });
      });
    }
    const closeBtn = lightbox.querySelector('.lb-close');
    if (closeBtn instanceof HTMLElement) closeBtn.focus();
  }

  function closeLightbox() {
    if (!lightbox || lightbox.hidden) return;
    document.body.classList.remove('is-modal-open');
    lightbox.classList.remove('is-open');

    const finishClose = () => {
      lightbox.hidden = true;
      lightbox.classList.remove('is-closing');
      if (lastTriggerEl instanceof HTMLElement) lastTriggerEl.focus();
    };

    if (prefersReducedMotion) {
      finishClose();
    } else {
      lightbox.classList.add('is-closing');
      window.clearTimeout(lightboxCloseTimer);
      lightboxCloseTimer = window.setTimeout(finishClose, 260);
    }
  }

  function stepLightbox(delta) {
    if (!lightboxKeys.length) return;
    lightboxIdx = (lightboxIdx + delta + lightboxKeys.length) % lightboxKeys.length;
    renderLightbox(true, delta >= 0 ? 1 : -1);
  }

  document.querySelectorAll('[data-open-lightbox]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-open-lightbox');
      if (key) openLightbox(key, btn);
    });
  });

  document.querySelectorAll('[data-close-lightbox]').forEach((el) => {
    el.addEventListener('click', closeLightbox);
  });

  if (lightboxPrev) lightboxPrev.addEventListener('click', () => stepLightbox(-1));
  if (lightboxNext) lightboxNext.addEventListener('click', () => stepLightbox(1));
  if (lightboxPeekPrev) lightboxPeekPrev.addEventListener('click', () => stepLightbox(-1));
  if (lightboxPeekNext) lightboxPeekNext.addEventListener('click', () => stepLightbox(1));

  document.addEventListener('keydown', (event) => {
    if (!lightbox || lightbox.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeLightbox();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      stepLightbox(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      stepLightbox(1);
    }
  });

  /* =========================================================
     4. 暗色三机成套重绘展台 + 顶栏自适应
     ========================================================= */
  const SUITES = {
    'arles-sunflowers': {
      title: '阿尔勒油画',
      glow: 'rgba(236, 178, 56, 0.28)',
      homeBg: '#fcfaf2',
      shortHome: false,
      home: 'assets/themes/arles-sunflowers.webp',
      manual: 'assets/suites/arles-manual.webp',
      extra: 'assets/suites/arles-extra.webp',
      extraCap: '向日葵油画许愿页',
    },
    'sea-glass': {
      title: '浅海琉璃',
      glow: 'rgba(78, 196, 214, 0.28)',
      homeBg: '#eef9fb',
      shortHome: false,
      home: 'assets/themes/sea-glass.webp',
      manual: 'assets/suites/sea-glass-manual.webp',
      extra: 'assets/suites/sea-glass-extra.webp',
      extraCap: '海玻璃心愿与账期',
    },
    'acrylic-y2k': {
      title: '千禧亚克力',
      glow: 'rgba(238, 112, 196, 0.28)',
      homeBg: '#fdf2fa',
      shortHome: false,
      home: 'assets/themes/acrylic-y2k.webp',
      manual: 'assets/suites/acrylic-manual.webp',
      extra: 'assets/suites/acrylic-extra.webp',
      extraCap: '透明亚克力个人页',
    },
    'cream-peach': {
      title: '奶油蜜桃',
      glow: 'rgba(246, 141, 116, 0.28)',
      homeBg: '#fff7f3',
      shortHome: false,
      home: 'assets/themes/cream-peach.webp',
      manual: 'assets/screens/manual.webp',
      extra: 'assets/suites/cream-peach-extra.webp',
      extraCap: '心愿储蓄与账期',
    },
  };

  const studioSection = document.getElementById('studio');
  const siteHeader = document.getElementById('site-header');
  const navLinks = Array.from(document.querySelectorAll('.site-nav a[href^="#"]'));
  const spyTargets = navLinks
    .map((link) => {
      const id = (link.getAttribute('href') || '').slice(1);
      const sec = id ? document.getElementById(id) : null;
      return sec ? { link, sec } : null;
    })
    .filter(Boolean);

  const heroTitleEl = document.querySelector('.hero-title');
  const heroLeadEl = document.querySelector('.hero-lead');
  const heroCtaEl = document.querySelector('.hero-cta-row');

  if (siteHeader) {
    const fadeBand = (el, y, start, end) => {
      if (!(el instanceof HTMLElement)) return;
      if (y <= start) {
        if (el.style.opacity) el.style.opacity = '';
      } else {
        const op = Math.max(0, Math.min(1, 1 - (y - start) / (end - start)));
        el.style.opacity = op.toFixed(3);
      }
    };

    const checkHeaderState = () => {
      const y = window.scrollY;
      siteHeader.classList.toggle('is-scrolled', y > 10);
      if (studioSection) {
        const rect = studioSection.getBoundingClientRect();
        siteHeader.classList.toggle('is-on-dark', rect.top <= 58 && rect.bottom >= 58);
      }
      siteHeader.classList.toggle('is-past-hero', y > 135);

      fadeBand(heroTitleEl, y, 10, 52);
      fadeBand(heroLeadEl, y, 56, 94);
      fadeBand(heroCtaEl, y, 96, 142);

      let currentLink = null;
      spyTargets.forEach((item) => {
        const r = item.sec.getBoundingClientRect();
        if (r.top <= 180 && r.bottom >= 160) {
          currentLink = item.link;
        }
      });
      navLinks.forEach((link) => link.classList.toggle('is-current', link === currentLink));
    };
    window.addEventListener('scroll', checkHeaderState, { passive: true });
    checkHeaderState();
  }

  document.querySelectorAll('a[href="#top"]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
      if (window.location.hash === '#top') {
        history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    });
  });

  const studioSwitcher = document.getElementById('studio-switcher');
  const studioPills = Array.from(document.querySelectorAll('#studio-switcher .studio-pill'));
  const syncStudioPill = attachSlidingIndicator(studioSwitcher, '.studio-pill', 'is-studio-pill');
  const suiteHomeImg = document.getElementById('suite-img-home');
  const suiteBackdropImg = document.getElementById('suite-img-backdrop');
  const suiteManualImg = document.getElementById('suite-img-manual');
  const suiteExtraImg = document.getElementById('suite-img-extra');
  const suiteExtraCap = document.getElementById('suite-cap-extra');
  let activeSuiteIdx = 0;

  studioPills.forEach((pill, pillIdx) => {
    pill.addEventListener('click', () => {
      const key = pill.dataset.suite;
      const suite = key ? SUITES[key] : null;
      if (!suite || pillIdx === activeSuiteIdx) return;
      const dir = pillIdx > activeSuiteIdx ? 1 : -1;
      activeSuiteIdx = pillIdx;

      studioPills.forEach((btn) => {
        const active = btn === pill;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', String(active));
        if (active) btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      });
      syncStudioPill(false);

      if (suiteHomeImg) {
        swapScreenImage(suiteHomeImg, suite.home, `${suite.title} 定制首页`, dir, {
          glint: true,
          onBeforeSwap: (el) => el.classList.toggle('is-short-home', suite.shortHome),
        });
      }
      if (suiteBackdropImg) {
        suiteBackdropImg.src = suite.home;
      }
      if (suiteManualImg) {
        suiteManualImg.src = suite.manual;
        suiteManualImg.alt = `${suite.title} 贴纸与算式键盘`;
        if (!prefersReducedMotion) {
          suiteManualImg.classList.remove('is-sheet-rising');
          void suiteManualImg.offsetWidth;
          suiteManualImg.classList.add('is-sheet-rising');
        }
      }
      if (suiteExtraImg) {
        swapScreenImage(suiteExtraImg, suite.extra, `${suite.title} 配套内页`, dir, {
          glint: true,
        });
      }
      if (suiteExtraCap) {
        suiteExtraCap.textContent = suite.extraCap;
        if (!prefersReducedMotion) {
          suiteExtraCap.classList.remove('is-swapping');
          void suiteExtraCap.offsetWidth;
          suiteExtraCap.classList.add('is-swapping');
        }
      }
      if (studioSection) {
        studioSection.style.setProperty('--studio-glow', suite.glow);
        studioSection.style.setProperty('--suite-home-bg', suite.homeBg);
      }
    });
  });

  /* =========================================================
     5. 真实果冻灵动胶囊 + 三款可换肤微件交互
     ========================================================= */
  const CAT_ICONS = {
    餐饮: 'assets/sticker-coffee.webp',
    饮品: 'assets/sticker-coffee.webp',
    交通: 'assets/sticker-travel.webp',
    购物: 'assets/sticker-shopping.webp',
    日用: 'assets/sticker-rent.webp',
    居家: 'assets/sticker-savings.webp',
  };

  const CAPTURE_SCENES = {
    wechat: {
      icon: 'assets/sticker-coffee.webp',
      payHref: '#ico-wechat',
      merchant: '瑞幸咖啡',
      saved: '✓ 已入账',
      status: '微信支付 · 刚刚',
      amount: '−¥18.50',
      isRefund: false,
      cats: ['餐饮', '饮品', '交通', '购物'],
      bgCircleClass: '',
      bgLabel: '支付成功',
      bgMerchant: '瑞幸咖啡(万象城店)',
      bgAmount: '¥18.50',
      bgMethod: '零钱通',
      bgDesc: '生椰拿铁 (大杯/少冰)',
    },
    alipay: {
      icon: 'assets/sticker-shopping.webp',
      payHref: '#ico-alipay',
      merchant: '盒马鲜生',
      saved: '✓ 已入账',
      status: '支付宝 · 刚刚',
      amount: '−¥86.40',
      isRefund: false,
      cats: ['日用', '餐饮', '购物', '居家'],
      bgCircleClass: 'is-alipay',
      bgLabel: '付款成功',
      bgMerchant: '盒马鲜生门店订单',
      bgAmount: '¥86.40',
      bgMethod: '招商银行储蓄卡',
      bgDesc: '鲜牛奶与时令果蔬',
    },
    refund: {
      icon: 'assets/sticker-refund.webp',
      payHref: '#ico-wechat',
      merchant: '原路退款冲抵',
      saved: '✓ 已冲减',
      status: '自动关联原消费',
      amount: '+¥39.00',
      isRefund: true,
      cats: ['购物', '餐饮', '日用', '居家'],
      bgCircleClass: '',
      bgLabel: '退款到账',
      bgMerchant: '家居选物订单部分退款',
      bgAmount: '¥39.00',
      bgMethod: '退回零钱通',
      bgDesc: '自动扣减原账单实付',
    },
  };

  const sceneBtns = Array.from(document.querySelectorAll('.scene-switch .scene-chip'));
  const replayBtn = document.getElementById('btn-replay-capture');
  const islandEl = document.getElementById('demo-ticket-island');
  const jiAvatar = islandEl ? islandEl.querySelector('.ji-avatar') : null;
  const paySheetEl = document.querySelector('.pay-bg-sheet');
  const demoCatIcon = document.getElementById('demo-cat-icon');
  const demoPaySvg = document.getElementById('demo-pay-svg');
  const demoMerchant = document.getElementById('demo-merchant');
  const demoSavedPill = document.getElementById('demo-saved-pill');
  const demoStatus = document.getElementById('demo-status');
  const demoAmount = document.getElementById('demo-amount');
  const demoCats = document.getElementById('demo-cats');
  const demoBooks = Array.from(document.querySelectorAll('#demo-books .ji-book'));
  const demoReimburse = document.getElementById('demo-reimburse');
  const demoUndoBtn = document.getElementById('demo-undo');
  const bgCircle = document.getElementById('demo-pay-circle');
  const bgLabel = document.getElementById('demo-pay-label');
  const bgMerchant = document.getElementById('demo-bg-merchant');
  const bgAmount = document.getElementById('demo-bg-amount');
  const bgMethod = document.getElementById('demo-bg-method');
  const bgDesc = document.getElementById('demo-bg-desc');

  let activeSceneKey = 'wechat';
  let isUndone = false;

  function retriggerAnim(el, cls) {
    if (!el || prefersReducedMotion) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  function renderCaptureScene(key, animate = false) {
    const s = CAPTURE_SCENES[key];
    if (!s) return;
    activeSceneKey = key;
    isUndone = false;

    if (islandEl) {
      islandEl.classList.remove('is-undone');
      if (animate) retriggerAnim(islandEl, 'is-dropping');
    }
    if (animate) {
      retriggerAnim(demoSavedPill, 'is-popping');
      retriggerAnim(paySheetEl, 'is-pulsing');
    }

    if (demoCatIcon) demoCatIcon.src = s.icon;
    if (demoPaySvg) {
      const useEl = demoPaySvg.querySelector('use');
      if (useEl) useEl.setAttribute('href', s.payHref);
    }
    if (demoMerchant) demoMerchant.textContent = s.merchant;
    if (demoSavedPill) demoSavedPill.textContent = s.saved;
    if (demoStatus) demoStatus.textContent = s.status;
    if (demoAmount) {
      demoAmount.textContent = s.amount;
      demoAmount.classList.toggle('is-refund', s.isRefund);
    }
    if (demoUndoBtn) demoUndoBtn.textContent = '↶ 撤销';

    if (demoCats) {
      demoCats.innerHTML = '';
      s.cats.forEach((cat, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ji-cat' + (idx === 0 ? ' is-on' : '');
        btn.setAttribute('aria-pressed', String(idx === 0));
        const ico = CAT_ICONS[cat] || 'assets/sticker-coffee.webp';
        btn.innerHTML = `<img src="${ico}" alt="" width="17" height="17" /><span>${cat}</span>`;
        btn.addEventListener('click', () => {
          demoCats.querySelectorAll('.ji-cat').forEach((el) => {
            const on = el === btn;
            el.classList.toggle('is-on', on);
            el.setAttribute('aria-pressed', String(on));
          });
          if (demoCatIcon) demoCatIcon.src = ico;
          retriggerAnim(jiAvatar, 'is-bouncing');
          if (demoStatus && !isUndone) demoStatus.textContent = `已归入「${cat}」`;
        });
        demoCats.appendChild(btn);
      });
    }

    if (bgCircle) bgCircle.classList.toggle('is-alipay', s.bgCircleClass === 'is-alipay');
    if (bgLabel) bgLabel.textContent = s.bgLabel;
    if (bgMerchant) bgMerchant.textContent = s.bgMerchant;
    if (bgAmount) bgAmount.textContent = s.bgAmount;
    if (bgMethod) bgMethod.textContent = s.bgMethod;
    if (bgDesc) bgDesc.textContent = s.bgDesc;

    sceneBtns.forEach((btn) => {
      const on = btn.dataset.scene === key;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', String(on));
    });
  }

  sceneBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.scene) renderCaptureScene(btn.dataset.scene, true);
    });
  });

  if (replayBtn) {
    replayBtn.addEventListener('click', () => {
      retriggerAnim(replayBtn, 'is-spinning');
      renderCaptureScene(activeSceneKey, true);
    });
  }

  demoBooks.forEach((btn) => {
    btn.addEventListener('click', () => {
      let chosen = '';
      demoBooks.forEach((el) => {
        const raw = el.textContent ? el.textContent.replace(/^✓\s*/, '') : '';
        const on = el === btn;
        if (on) chosen = raw;
        el.classList.toggle('is-on', on);
        el.setAttribute('aria-pressed', String(on));
        el.textContent = on ? `✓ ${raw}` : raw;
      });
      if (demoReimburse) {
        const autoReim = chosen.includes('差旅');
        demoReimburse.classList.toggle('is-on', autoReim);
        demoReimburse.setAttribute('aria-pressed', String(autoReim));
        demoReimburse.textContent = autoReim ? '✓ #待报销' : '#待报销';
      }
    });
  });

  if (demoReimburse) {
    demoReimburse.addEventListener('click', () => {
      const on = !demoReimburse.classList.contains('is-on');
      demoReimburse.classList.toggle('is-on', on);
      demoReimburse.setAttribute('aria-pressed', String(on));
      demoReimburse.textContent = on ? '✓ #待报销' : '#待报销';
    });
  }

  if (demoUndoBtn) {
    demoUndoBtn.addEventListener('click', () => {
      isUndone = !isUndone;
      if (islandEl) islandEl.classList.toggle('is-undone', isUndone);
      demoUndoBtn.textContent = isUndone ? '恢复入账' : '↶ 撤销';
      if (demoSavedPill) {
        demoSavedPill.textContent = isUndone ? '已撤销' : CAPTURE_SCENES[activeSceneKey].saved;
        if (!isUndone) retriggerAnim(demoSavedPill, 'is-popping');
      }
    });
  }

  renderCaptureScene('wechat', false);

  // 桌面微件 4 色换肤 + 28 格热力涟漪 + 贴纸飞字滚数联动
  const widgetPanel = document.getElementById('widget-showcase');
  const heatmapEl = widgetPanel ? widgetPanel.querySelector('.w4-heatmap') : null;
  const heatmapCells = heatmapEl ? Array.from(heatmapEl.querySelectorAll('i')) : [];
  heatmapCells.forEach((cell, idx) => {
    const delay = Math.floor(idx / 7) * 42 + (idx % 7) * 28;
    cell.style.setProperty('--cell-delay', `${delay}ms`);
  });

  const wthemePills = Array.from(document.querySelectorAll('#widget-theme-pills .wt-pill'));
  let rippleTimer = 0;
  wthemePills.forEach((pill) => {
    pill.addEventListener('click', () => {
      const t = pill.dataset.wtheme || 'peach';
      if (widgetPanel && widgetPanel.dataset.wtheme === t) return;
      if (widgetPanel) widgetPanel.dataset.wtheme = t;
      wthemePills.forEach((el) => {
        const on = el === pill;
        el.classList.toggle('is-active', on);
        el.setAttribute('aria-pressed', String(on));
      });
      if (heatmapEl && !prefersReducedMotion) {
        window.clearTimeout(rippleTimer);
        heatmapEl.classList.remove('is-rippling');
        void heatmapEl.offsetWidth;
        heatmapEl.classList.add('is-rippling');
        rippleTimer = window.setTimeout(() => heatmapEl.classList.remove('is-rippling'), 720);
      }
    });
  });

  let widgetCount = 2;
  let widgetTotal = 80.5;
  let shownTotal = 80.5;
  let totalRaf = 0;
  const wtCountLabel = document.getElementById('wt-count-label');
  const wtTotalVal = document.getElementById('wt-total-val');
  const wtPlusEl = widgetPanel ? widgetPanel.querySelector('.wt-plus') : null;
  const wtLatestPill = document.getElementById('wt-latest-pill');
  const wtLatestIco = document.getElementById('wt-latest-ico');
  const wtLatestName = document.getElementById('wt-latest-name');
  const wtLatestAmt = document.getElementById('wt-latest-amt');
  const stickerBtns = Array.from(document.querySelectorAll('#widget-sticker-btns .ws-btn'));

  function animateWidgetTotal(toVal) {
    if (!wtTotalVal) return;
    if (prefersReducedMotion) {
      shownTotal = toVal;
      wtTotalVal.textContent = `¥${toVal.toFixed(2)}`;
      return;
    }
    if (totalRaf) cancelAnimationFrame(totalRaf);
    const startVal = shownTotal;
    const startTime = performance.now();
    const duration = 360;

    const step = (now) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      shownTotal = startVal + (toVal - startVal) * eased;
      wtTotalVal.textContent = `¥${shownTotal.toFixed(2)}`;
      if (t < 1) {
        totalRaf = requestAnimationFrame(step);
      } else {
        shownTotal = toVal;
        wtTotalVal.textContent = `¥${toVal.toFixed(2)}`;
        totalRaf = 0;
      }
    };
    totalRaf = requestAnimationFrame(step);
  }

  stickerBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const amt = parseFloat(btn.dataset.samt || '18.5');
      const name = btn.dataset.sname || '生椰拿铁';
      const ico = btn.dataset.sico || 'assets/sticker-coffee.webp';
      widgetCount += 1;
      widgetTotal += amt;

      stickerBtns.forEach((el) => el.classList.toggle('is-flash', el === btn));
      if (wtCountLabel) wtCountLabel.textContent = `今日支出 · ${widgetCount}笔`;
      animateWidgetTotal(widgetTotal);
      retriggerAnim(wtPlusEl, 'is-spinning');

      if (!prefersReducedMotion) {
        const floatTag = document.createElement('span');
        floatTag.className = 'ws-float-tag tabular';
        floatTag.setAttribute('aria-hidden', 'true');
        floatTag.textContent = `−¥${amt.toFixed(1)}`;
        btn.appendChild(floatTag);
        const rmTag = () => {
          if (floatTag.isConnected) floatTag.remove();
        };
        floatTag.addEventListener('animationend', rmTag, { once: true });
        window.setTimeout(rmTag, 680);
      }

      if (wtLatestIco) wtLatestIco.src = ico;
      if (wtLatestName) wtLatestName.textContent = name;
      if (wtLatestAmt) wtLatestAmt.textContent = `−${amt.toFixed(1)}`;
      if (wtLatestPill) {
        wtLatestPill.classList.remove('is-pop');
        void wtLatestPill.offsetWidth;
        wtLatestPill.classList.add('is-pop');
        window.setTimeout(() => wtLatestPill.classList.remove('is-pop'), 260);
      }
    });
  });

  /* =========================================================
     6. 三机联动核心功能滑台
     ========================================================= */
  const FEATURES = [
    {
      src: 'assets/screens/ledger.webp',
      alt: '账本明细与二级分类',
      caption: '多账本独立核算，内置 12 大类 26 子类与贴纸',
      hasSubtabs: true,
    },
    {
      src: 'assets/screens/manual.webp',
      alt: '算式键盘与快捷模板',
      caption: '软糖大键帽支持加减直算，高频开销存模板一键秒入',
      hasSubtabs: false,
    },
    {
      src: 'assets/screens/search.webp',
      alt: '一句话问账回执单',
      caption: '搜「今年咖啡花了多少」，秒出总额、笔数、均价与月度分布',
      hasSubtabs: false,
    },
    {
      src: 'assets/screens/assets.webp',
      alt: '可用净资产与四笔钱',
      caption: '自动扣掉心愿专款与负债，算出真正能花的可用净资产',
      hasSubtabs: false,
    },
    {
      src: 'assets/screens/statistics.webp',
      alt: '收支统计与大额剔除',
      caption: '一键剔除大额偶发开销，看清每月真实生活成本',
      hasSubtabs: false,
    },
    {
      src: 'assets/screens/record-detail.webp',
      alt: '热敏凭证详情与多人AA',
      caption: '每笔保留精致小票与本店累计，支持拆单、报销与多人 AA',
      hasSubtabs: false,
    },
  ];

  const wbTabsWrap = document.getElementById('feature-tabs');
  const wbTabs = Array.from(document.querySelectorAll('#feature-tabs .wb-tab'));
  const syncWbPill = attachSlidingIndicator(wbTabsWrap, '.wb-tab', 'is-wb-pill');
  const fcMainPhone = document.querySelector('.fc-main-phone');
  const fcImgPrev = document.getElementById('fc-img-prev');
  const fcImgMain = document.getElementById('fc-img-main');
  const fcImgNext = document.getElementById('fc-img-next');
  const fcCaption = document.getElementById('fc-caption');
  const fcSubtabs = document.getElementById('feature-subtabs');
  const subtabBtns = Array.from(document.querySelectorAll('#feature-subtabs .subtab-btn'));
  const fcPrevBtn = document.getElementById('fc-prev-phone');
  const fcNextBtn = document.getElementById('fc-next-phone');

  let featIdx = 0;

  function applyFeature(nextIdx, explicitDir) {
    const len = FEATURES.length;
    const normalized = ((nextIdx % len) + len) % len;
    if (normalized === featIdx) return;
    const dir = explicitDir || shortestCycleDir(featIdx, normalized, len);
    featIdx = normalized;
    const curr = FEATURES[featIdx];
    const prev = FEATURES[(featIdx - 1 + len) % len];
    const next = FEATURES[(featIdx + 1) % len];

    if (fcImgMain) {
      swapScreenImage(fcImgMain, curr.src, curr.alt, dir, { glint: true });
    }
    if (fcImgPrev) swapScreenImage(fcImgPrev, prev.src, prev.alt, dir);
    if (fcImgNext) swapScreenImage(fcImgNext, next.src, next.alt, dir);
    if (fcMainPhone) retriggerAnim(fcMainPhone, 'is-nudging');

    if (fcCaption) {
      fcCaption.textContent = curr.caption;
      retriggerAnim(fcCaption, 'is-swapping');
    }

    if (fcSubtabs) {
      fcSubtabs.hidden = !curr.hasSubtabs;
      if (curr.hasSubtabs) {
        subtabBtns.forEach((b, i) => b.classList.toggle('is-active', i === 0));
      }
    }

    wbTabs.forEach((tab, i) => {
      const active = i === featIdx;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
      if (active) tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    syncWbPill(false);
  }

  wbTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const idx = Number(tab.dataset.featureIdx || '0');
      applyFeature(idx);
    });
  });

  if (fcPrevBtn) fcPrevBtn.addEventListener('click', () => applyFeature(featIdx - 1, -1));
  if (fcNextBtn) fcNextBtn.addEventListener('click', () => applyFeature(featIdx + 1, 1));

  subtabBtns.forEach((btn, idx) => {
    btn.addEventListener('click', () => {
      subtabBtns.forEach((el) => el.classList.toggle('is-active', el === btn));
      if (fcImgMain && btn.dataset.subscreen) {
        swapScreenImage(fcImgMain, btn.dataset.subscreen, fcImgMain.alt, idx === 0 ? -1 : 1, {
          glint: true,
        });
      }
    });
  });

  /* =========================================================
     7. 全站滚动出场编排（IntersectionObserver + 锚点跳转兜底）
     ========================================================= */
  const revealTargets = Array.from(document.querySelectorAll('[data-reveal], #theme-grid .theme-card'));

  function revealElement(el) {
    if (!el || el.classList.contains('is-in')) return;
    el.classList.add('is-in');
    window.setTimeout(() => {
      el.classList.add('is-settled');
    }, 900);
  }

  if (prefersReducedMotion || typeof IntersectionObserver === 'undefined') {
    revealTargets.forEach((el) => el.classList.add('is-in', 'is-settled'));
  } else {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            revealElement(entry.target);
            io.unobserve(entry.target);
          }
        });
      },
      {
        threshold: 0.04,
        rootMargin: '0px 0px -20px 0px',
      }
    );

    revealTargets.forEach((el) => io.observe(el));

    const sweepViewportReveals = () => {
      const nearBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 56;
      const triggerLine = nearBottom ? window.innerHeight + 40 : window.innerHeight * 0.96;
      revealTargets.forEach((el) => {
        if (el.classList.contains('is-in') || el.hidden) return;
        const rect = el.getBoundingClientRect();
        if (rect.top <= triggerLine) {
          revealElement(el);
          io.unobserve(el);
        }
      });
    };

    window.addEventListener('scroll', sweepViewportReveals, { passive: true });
    window.addEventListener('hashchange', () => window.setTimeout(sweepViewportReveals, 80));
    requestAnimationFrame(sweepViewportReveals);
  }

  /* =========================================================
     8. 微信 / 小红书 / QQ / 微博内置浏览器下载拦截自动引导
     ========================================================= */
  const wxGuide = document.getElementById('wechat-download-guide');
  const wxCopyBtn = document.getElementById('wx-copy-link-btn');

  function isRestrictedInAppWebView() {
    const ua = navigator.userAgent || '';
    if (/MicroMessenger/i.test(ua)) return true;
    if (/xhsdiscover|小红书/i.test(ua)) return true;
    if (/\bWeibo\b/i.test(ua)) return true;
    if (/\bQQ\/[0-9]/i.test(ua) && !/MQQBrowser/i.test(ua)) return true;
    if (/BytedanceWebview|musical_ly|aweme/i.test(ua)) return true;
    return false;
  }

  function openWxGuide() {
    if (!wxGuide) return;
    wxGuide.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeWxGuide() {
    if (!wxGuide) return;
    wxGuide.hidden = true;
    document.body.style.overflow = '';
  }

  document.querySelectorAll('a[download], a[href$=".apk"]').forEach((link) => {
    link.addEventListener('click', (ev) => {
      if (isRestrictedInAppWebView()) {
        ev.preventDefault();
        openWxGuide();
      }
    });
  });

  if (wxGuide) {
    wxGuide.querySelectorAll('[data-close-wx-guide]').forEach((el) => {
      el.addEventListener('click', closeWxGuide);
    });
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && !wxGuide.hidden) closeWxGuide();
    });
  }

  if (wxCopyBtn) {
    wxCopyBtn.addEventListener('click', async () => {
      const targetUrl = window.location.origin + window.location.pathname + '#download';
      try {
        await navigator.clipboard.writeText(targetUrl);
        wxCopyBtn.textContent = '已复制链接，请打开系统浏览器粘贴访问';
      } catch (_) {
        const input = document.createElement('input');
        input.value = targetUrl;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        input.remove();
        wxCopyBtn.textContent = '已复制链接，请打开系统浏览器粘贴访问';
      }
      window.setTimeout(() => {
        wxCopyBtn.textContent = '复制本页链接去浏览器打开';
      }, 3200);
    });
  }

  /* =========================================================
     9. 内测微信群与开发者联系方式弹窗
     ========================================================= */
  const communityModal = document.getElementById('community-qr-modal');
  const communityCopyBtn = document.getElementById('community-copy-wx');
  const communityWxCode = document.getElementById('community-wx-code');

  function openCommunityModal() {
    if (!communityModal) return;
    communityModal.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeCommunityModal() {
    if (!communityModal) return;
    communityModal.hidden = true;
    document.body.style.overflow = '';
  }

  document.querySelectorAll('[data-open-community]').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.preventDefault();
      openCommunityModal();
    });
  });

  if (communityModal) {
    communityModal.querySelectorAll('[data-close-community]').forEach((el) => {
      el.addEventListener('click', closeCommunityModal);
    });
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && !communityModal.hidden) closeCommunityModal();
    });
  }

  if (communityCopyBtn) {
    communityCopyBtn.addEventListener('click', async () => {
      const wxId = (communityWxCode?.textContent || 'gzs-47').trim();
      try {
        await navigator.clipboard.writeText(wxId);
      } catch (_) {
        const input = document.createElement('input');
        input.value = wxId;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        input.remove();
      }
      communityCopyBtn.textContent = `已复制 ${wxId}`;
      window.setTimeout(() => {
        communityCopyBtn.textContent = '复制微信号';
      }, 2800);
    });
  }

  if (window.location.hash === '#community') {
    openCommunityModal();
  }
})();
