'use strict';

window.LedgerThemeSettings = (() => {
  const themes = new Map(LedgerThemes.list().map(theme => [theme.id, theme]));
  const current = LedgerThemes.current();
  const sceneButtons = [...$('theme-scenes').querySelectorAll('button[data-scene]')];
  const ledgerViews = $('theme-ledger-views');
  const ledgerButtons = [...ledgerViews.querySelectorAll('button[data-scene]')];
  const previews = [...sceneButtons, ...ledgerButtons];
  const labels = new Map(previews.map(button => [button.dataset.scene, button.textContent.trim()]));
  const image = $('theme-preview-image');
  const imageError = $('theme-image-error');
  const apply = $('apply-theme');
  const applyError = $('theme-apply-error');
  let id = current, scene = 'home';

  function vipUnlocked() {
    if (window.LedgerVip?.isActive?.()) return true;
    try {
      return !!(native?.cloudState && JSON.parse(native.cloudState())?.vipActive);
    } catch (_) {
      return false;
    }
  }

  function paintList() {
    const vip = vipUnlocked();
    $('theme-list').replaceChildren(...Array.from(themes.values(), theme => {
      const card = $('theme-card-template').content.firstElementChild.cloneNode(true);
      const isCurrent = theme.id === current;
      const showVipLock = theme.id === 'theme-2' && !isCurrent && !vip;
      card.dataset.theme = theme.id;
      card.querySelector('[data-theme-title]').textContent = theme.title;
      card.querySelector('[data-theme-current]').hidden = !isCurrent;
      const vipBadge = card.querySelector('[data-theme-vip]');
      if (vipBadge) vipBadge.hidden = !showVipLock;
      card.querySelector('[data-theme-available]').hidden = isCurrent || showVipLock;
      for (const img of card.querySelectorAll('[data-cover]')) img.src = theme.preview[img.dataset.cover];
      card.onclick = () => {
        id = theme.id;
        scene = 'home';
        go('theme-preview');
      };
      return card;
    }));
  }

  function loadPreview() {
    const theme = themes.get(id);
    imageError.hidden = true;
    image.hidden = false;
    image.alt = `${theme.title} · ${labels.get(scene)}`;
    image.src = theme.preview[scene];
  }

  function paintScene() {
    const section = scene === 'picker' ? 'ledger' : scene;
    for (const button of sceneButtons) button.setAttribute('aria-pressed', String(button.dataset.scene === section));
    for (const button of ledgerButtons) button.setAttribute('aria-pressed', String(button.dataset.scene === scene));
    ledgerViews.hidden = section !== 'ledger';
    $('theme-preview-stage').scrollTop = 0;
    loadPreview();
  }

  function pageChanged(next, previous) {
    if (previous === 'themes' || previous === 'theme-preview') $(previous).inert = next !== previous;
    if (next === 'themes') {
      $(next).inert = false;
      paintList();
      const target = previous === 'theme-preview' ? $('theme-list').querySelector(`[data-theme="${id}"]`) : $('themes-title');
      target.focus({preventScroll:true});
    } else if (next === 'theme-preview') {
      $(next).inert = false;
      const locked = id === 'theme-2' && !vipUnlocked();
      $('theme-preview-title').textContent = themes.get(id).title;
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

  $('profile-theme-name').textContent = themes.get(current).title;
  $('profile-theme').onclick = () => go('themes');
  $('themes-back').onclick = $('theme-preview-back').onclick = back;
  for (const button of previews) button.onclick = () => {
    scene = button.dataset.scene;
    paintScene();
    remember();
  };

  image.onerror = () => {
    image.hidden = true;
    imageError.hidden = false;
  };
  $('theme-image-retry').onclick = () => {
    image.removeAttribute('src');
    loadPreview();
  };

  apply.onclick = () => {
    if (apply.disabled || id === current) return;
    if (id === 'theme-2' && !vipUnlocked()) {
      window.LedgerVip?.enter('theme-preview');
      return;
    }
    apply.disabled = true;
    apply.textContent = '应用中…';
    applyError.hidden = true;
    const state = {...getState(), theme:{id, scene, applied:true}};
    const res = native?.applyAppearanceTheme
      ? JSON.parse(native.applyAppearanceTheme(id, JSON.stringify(state)))
      : { ok: !!native?.useAppearanceTheme?.(id, JSON.stringify(state)) };
    if (res.vipRequired) {
      apply.disabled = false;
      apply.textContent = '开通 VIP 解锁主题';
      apply.classList.add('is-vip-unlock');
      window.LedgerBooks?.handleVipRequired(res);
      return;
    }
    if (!res.ok) {
      apply.disabled = false;
      apply.textContent = '重试';
      applyError.textContent = res.error || '无法应用主题';
      applyError.hidden = false;
    }
  };

  return {
    back,
    pageChanged,
    state: () => ({id, scene}),
    restore(state) {
      if (!state) return;
      if (themes.has(state.id)) id = state.id;
      if (labels.has(state.scene)) scene = state.scene;
      if (state.applied && state.id === current) notify('主题已应用');
    }
  };
})();
