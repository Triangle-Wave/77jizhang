'use strict';

window.LedgerThemePacks = (() => {
  const pending = new Map();
  let seq = 0;

  function status(themeId) {
    if (!themeId || themeId === 'theme-2' || themeId === 'theme-3' || themeId === 'classic' || themeId === 'theme-0') {
      return { ok: true, themeId, bundled: true, ready: true, downloading: false, progress: 100 };
    }
    if (typeof native === 'undefined' || !native?.themePackStatus) {
      return { ok: true, themeId, bundled: true, ready: true, downloading: false, progress: 100 };
    }
    try {
      return JSON.parse(native.themePackStatus(themeId)) || { ok: true, ready: true };
    } catch (_) {
      return { ok: true, ready: true };
    }
  }

  function ensure(themeId, onProgress) {
    const st = status(themeId);
    if (st.ready) {
      if (typeof onProgress === 'function') onProgress(100);
      return Promise.resolve({ ok: true, themeId });
    }
    if (typeof native === 'undefined' || !native?.downloadThemePack) {
      return Promise.resolve({ ok: true, themeId });
    }
    const reqId = `tp:${Date.now()}:${++seq}`;
    return new Promise(resolve => {
      pending.set(reqId, { themeId, onProgress, resolve });
      if (typeof onProgress === 'function') onProgress(st.progress || 2);
      let startRes = { ok: false };
      try {
        startRes = JSON.parse(native.downloadThemePack(reqId, themeId));
      } catch (_) {
        startRes = { ok: false, error: '无法启动主题资源下载' };
      }
      if (!startRes?.ok) {
        pending.delete(reqId);
        resolve({ ok: false, themeId, error: startRes?.error || '无法启动主题资源下载' });
      }
    });
  }

  function prefetch(themeId, onReady) {
    const st = status(themeId);
    if (st.ready) return;
    ensure(themeId, null).then(res => {
      if (res?.ok && typeof onReady === 'function') onReady(themeId);
    });
  }

  function onProgress(payload) {
    if (!payload) return;
    const item = pending.get(payload.requestId);
    if (item && typeof item.onProgress === 'function') {
      item.onProgress(Math.max(1, Math.min(99, Number(payload.progress) || 1)));
    }
  }

  function onResult(payload) {
    if (!payload) return;
    const item = pending.get(payload.requestId);
    if (!item) return;
    pending.delete(payload.requestId);
    if (payload.ok && typeof item.onProgress === 'function') item.onProgress(100);
    item.resolve(payload);
  }

  return { status, ensure, prefetch, onProgress, onResult };
})();

window.LedgerThemeSettings = (() => {
  const VIP_THEME_IDS = new Set(['theme-3']);
  const DISPLAY_TITLES = {
    'theme-2': '奶油蜜桃软糖',
    'theme-3': '浅海琉璃',
  };
  const themes = new Map(LedgerThemes.list().map(theme => [theme.id, theme]));
  const current = themes.has(LedgerThemes.current()) ? LedgerThemes.current() : LedgerThemes.defaultId();
  const sceneButtons = [...$('theme-scenes').querySelectorAll('button[data-scene]')];
  const ledgerViews = $('theme-ledger-views');
  const ledgerButtons = ledgerViews ? [...ledgerViews.querySelectorAll('button[data-scene]')] : [];
  const previews = [...sceneButtons, ...ledgerButtons];
  const labels = new Map(previews.map(button => [button.dataset.scene, button.textContent.trim()]));
  const image = $('theme-preview-image');
  const imageError = $('theme-image-error');
  const apply = $('apply-theme');
  const applyError = $('theme-apply-error');
  let id = current, scene = 'home';

  function displayTitle(themeId) {
    return DISPLAY_TITLES[themeId] || themes.get(themeId)?.title || themeId;
  }

  function isVipTheme(themeId) {
    return VIP_THEME_IDS.has(themeId);
  }

  function vipUnlocked() {
    if (window.LedgerVip?.isActive?.()) return true;
    try {
      return !!(native?.cloudState && JSON.parse(native.cloudState())?.vipActive);
    } catch (_) {
      return false;
    }
  }

  function orderedThemes() {
    return Array.from(themes.values()).sort((a, b) => (a.order ?? 9999) - (b.order ?? 9999));
  }

  function paintList() {
    const vip = vipUnlocked();
    $('theme-list').replaceChildren(...orderedThemes().map(theme => {
      const card = theme.catalogCard ? theme.catalogCard() : $('theme-card-template').content.firstElementChild.cloneNode(true);
      const isCurrent = theme.id === current;
      const showVipLock = isVipTheme(theme.id) && !isCurrent && !vip;
      card.dataset.theme = theme.id;
      card.dataset.themeOrder = String(theme.order ?? LedgerThemes.orderOf(theme.id));
      card.dataset.vipTheme = String(isVipTheme(theme.id));
      card.classList.toggle('is-active-theme', isCurrent);
      const titleEl = card.querySelector('[data-theme-title]');
      if (titleEl) titleEl.textContent = displayTitle(theme.id);
      card.querySelectorAll('[data-theme-current]').forEach(el => { el.hidden = !isCurrent; });
      card.querySelectorAll('[data-theme-vip]').forEach(el => { el.hidden = !showVipLock; });
      card.querySelectorAll('[data-theme-available]').forEach(el => { el.hidden = isCurrent || showVipLock; });
      for (const img of card.querySelectorAll('[data-cover]')) img.src = theme.preview[img.dataset.cover];
      card.onclick = event => {
        if (event?.target?.closest?.('[data-card-subaction]')) return;
        id = theme.id;
        scene = 'home';
        go('theme-preview');
      };
      card.onkeydown = event => {
        if (event.target !== card) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          id = theme.id;
          scene = 'home';
          go('theme-preview');
        }
      };
      return card;
    }));
    window.ThemeTwoAppearanceStudio?.syncList?.({ current, vip, themes });
  }

  function loadPreview() {
    if (!themes.has(id)) id = current;
    const theme = themes.get(id);
    const previewThemeId = id;
    const previewSceneKey = scene;
    imageError.hidden = true;
    image.hidden = false;
    image.alt = `${displayTitle(id)} · ${labels.get(scene) || scene}`;
    const packState = window.LedgerThemePacks?.status?.(id);
    if (packState && !packState.ready) {
      window.LedgerThemePacks.prefetch(id, () => {
        if (page === 'theme-preview' && id === previewThemeId) {
          const fresh = themes.get(id)?.preview?.[scene];
          if (fresh) {
            imageError.hidden = true;
            image.hidden = false;
            image.src = `${fresh}${fresh.includes('?') ? '&' : '?'}pack=1`;
          }
        }
      });
    }
    const targetSrc = (!packState || packState.ready || scene === 'home')
      ? theme.preview[scene]
      : (theme.preview[scene] || theme.preview.home);
    image.src = targetSrc;
    window.ThemeTwoAppearanceStudio?.syncPreview?.({
      id,
      current,
      scene: previewSceneKey,
      locked: isVipTheme(id) && !vipUnlocked(),
      theme,
      themes,
    });
    theme.previewScene?.(scene);
  }

  function paintScene() {
    const section = ledgerButtons.length && scene === 'picker' ? 'ledger' : scene;
    for (const button of sceneButtons) button.setAttribute('aria-pressed', String(button.dataset.scene === section));
    for (const button of ledgerButtons) button.setAttribute('aria-pressed', String(button.dataset.scene === scene));
    if (ledgerViews) ledgerViews.hidden = !ledgerButtons.length || section !== 'ledger';
    $('theme-preview-stage').scrollTop = 0;
    loadPreview();
  }

  function pageChanged(next, previous) {
    if (previous === 'themes' || previous === 'theme-preview') $(previous).inert = next !== previous;
    if (next === 'themes') {
      $(next).inert = false;
      paintList();
      window.ThemeTwoAppearanceStudio?.onEnterPage?.();
      const target = previous === 'theme-preview' ? $('theme-list').querySelector(`[data-theme="${id}"]`) : $('themes-title');
      target?.focus?.({preventScroll:true});
    } else if (next === 'theme-preview') {
      $(next).inert = false;
      const locked = isVipTheme(id) && !vipUnlocked();
      $('theme-preview-title').textContent = displayTitle(id);
      $('theme-preview-current').hidden = current !== id;
      apply.hidden = current === id;
      apply.disabled = false;
      apply.textContent = locked ? '开通 VIP 解锁主题' : '应用主题';
      apply.classList.toggle('is-vip-unlock', locked);
      applyError.hidden = true;
      paintScene();
      $(next).scrollTop = 0;
      $('theme-preview-title').focus({preventScroll:true});
    }
  }

  function back() {
    if (page === 'theme-preview') { go('themes'); return true; }
    if (page === 'themes') {
      go('settings');
      $('profile-theme').focus({preventScroll:true});
      return true;
    }
    return false;
  }

  function commitNativeThemeApply() {
    const state = {...getState(), theme:{id, scene, applied:true}};
    const res = native?.applyAppearanceTheme
      ? JSON.parse(native.applyAppearanceTheme(id, JSON.stringify(state)))
      : { ok: !!native?.useAppearanceTheme?.(id, JSON.stringify(state)) };
    if (res.vipRequired) {
      if (page === 'theme-preview') {
        apply.disabled = false;
        apply.textContent = '开通 VIP 解锁主题';
        apply.classList.add('is-vip-unlock');
      }
      window.LedgerBooks?.handleVipRequired(res);
      return false;
    }
    if (!res.ok) {
      if (page === 'theme-preview') {
        apply.disabled = false;
        apply.textContent = '重试';
        applyError.textContent = res.error || '无法应用主题';
        applyError.hidden = false;
      } else {
        notify(res.error || '无法应用主题');
      }
      return false;
    }
    window.ThemeTwoAppearanceStudio?.onThemeApplied?.(id);
    return true;
  }

  function applyThemeById(targetId) {
    if (!themes.has(targetId) || targetId === current) return false;
    id = targetId;
    if (isVipTheme(id) && !vipUnlocked()) {
      window.LedgerVip?.enter(page === 'theme-preview' ? 'theme-preview' : 'themes');
      return false;
    }
    if (page === 'theme-preview') {
      if (apply.disabled) return false;
      apply.disabled = true;
      applyError.hidden = true;
    }
    const packState = window.LedgerThemePacks?.status?.(id);
    if (packState && !packState.ready) {
      if (page === 'theme-preview') {
        apply.textContent = `下载主题资源 ${packState.progress || 2}%…`;
      } else {
        notify('正在下载主题资源包…');
      }
      window.LedgerThemePacks.ensure(id, pct => {
        if (page === 'theme-preview' && apply.disabled) {
          apply.textContent = pct >= 99 ? '应用中…' : `下载主题资源 ${pct}%…`;
        }
      }).then(dl => {
        if (!dl?.ok) {
          if (page === 'theme-preview') {
            apply.disabled = false;
            apply.textContent = '重试下载并应用';
            applyError.textContent = dl?.error || '主题资源包下载失败，请检查网络后重试';
            applyError.hidden = false;
          } else {
            notify(dl?.error || '主题资源包下载失败');
          }
          return;
        }
        if (page === 'theme-preview') apply.textContent = '应用中…';
        commitNativeThemeApply();
      });
      return true;
    }
    if (page === 'theme-preview') {
      apply.textContent = '应用中…';
    }
    return commitNativeThemeApply();
  }

  $('profile-theme-name').textContent = displayTitle(current);
  $('profile-theme').onclick = () => go('themes');
  $('themes-back').onclick = $('theme-preview-back').onclick = back;
  for (const button of previews) button.onclick = () => {
    scene = button.dataset.scene;
    window.LedgerHaptics?.perform?.('step');
    paintScene();
    remember();
  };

  image.onerror = () => {
    const packState = window.LedgerThemePacks?.status?.(id);
    if (packState && !packState.ready && scene !== 'home') {
      const fallbackHome = themes.get(id)?.preview?.home;
      if (fallbackHome && !image.src.endsWith('/previews/home.webp')) {
        image.src = fallbackHome;
        return;
      }
    }
    image.hidden = true;
    imageError.hidden = false;
  };
  $('theme-image-retry').onclick = () => {
    image.removeAttribute('src');
    loadPreview();
  };

  apply.onclick = () => {
    if (apply.disabled || id === current) return;
    applyThemeById(id);
  };

  return {
    back,
    pageChanged,
    isVipTheme,
    openPreview(targetId = current, nextScene = 'home') {
      if (themes.has(targetId)) id = targetId;
      if (labels.has(nextScene)) scene = nextScene;
      go('theme-preview');
    },
    selectScene(nextScene) {
      if (!labels.has(nextScene) || nextScene === scene) return;
      scene = nextScene;
      window.LedgerHaptics?.perform?.('step');
      paintScene();
      remember();
    },
    applyDirect: applyThemeById,
    state: () => ({id, scene}),
    restore(state) {
      if (!state) return;
      if (themes.has(state.id)) id = state.id;
      if (labels.has(state.scene)) scene = state.scene;
      if (state.applied && state.id === current) notify('主题已应用');
    }
  };
})();
