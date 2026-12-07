'use strict';

window.LedgerThemes = (() => {
  const DEFAULT_ID = 'theme-2';
  const HIDDEN_IDS = new Set(['classic', 'theme-0']);
  const NUMERIC_THEME_RE = /^theme-(\d+)$/;
  const packs = new Map();
  let active;
  let orderedVisible = null;
  let orderById = null;

  function ensureOrder() {
    if (orderedVisible && orderById) return;
    const visible = Array.from(packs.values()).filter(pack => !pack.hidden && !HIDDEN_IDS.has(pack.id));
    visible.sort((a, b) => {
      const ma = NUMERIC_THEME_RE.exec(a.id);
      const mb = NUMERIC_THEME_RE.exec(b.id);
      if (ma && mb) return Number(ma[1]) - Number(mb[1]);
      if (ma) return -1;
      if (mb) return 1;
      return 0;
    });
    orderedVisible = visible;
    orderById = new Map([['classic', 0], ['theme-0', 0]]);
    visible.forEach((pack, index) => {
      orderById.set(pack.id, index + 1);
    });
  }

  function isHidden(id) {
    if (!id) return false;
    return HIDDEN_IDS.has(id) || Boolean(packs.get(id)?.hidden);
  }

  function orderOf(id) {
    ensureOrder();
    return orderById.has(id) ? orderById.get(id) : -1;
  }

  function register(pack) {
    if (packs.has(pack.id)) throw new Error(`Duplicate theme: ${pack.id}`);
    for (const [kind, ids] of Object.entries(LedgerThemeSurfaces)) {
      for (const id of ids) {
        if (typeof pack[kind][id] !== 'function') {
          throw new Error(`${pack.id}: missing ${kind}/${id}`);
        }
      }
    }
    const hidden = Boolean(pack.hidden) || HIDDEN_IDS.has(pack.id);
    packs.set(pack.id, hidden ? { ...pack, hidden: true } : pack);
    orderedVisible = null;
    orderById = null;
  }

  function start() {
    const rawId = window.LedgerNative?.appearanceTheme?.();
    const id = (!rawId || isHidden(rawId) || !packs.has(rawId)) ? DEFAULT_ID : rawId;
    active = packs.get(id);
    if (!active) throw new Error(`Unknown theme: ${id}`);
    document.documentElement.dataset.ledgerTheme = id;
    document.documentElement.dataset.ledgerThemeOrder = String(orderOf(id));
    if (active.extended) document.documentElement.dataset.extendedTheme = 'true';
    else delete document.documentElement.dataset.extendedTheme;
    for (const path of active.styles) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = active.root + path;
      document.head.append(link);
    }
  }

  return {
    register,
    layout(id) {
      const { root, styles, pages, shell, overlays, pickers, components } = packs.get(id);
      return { pages, shell, overlays, pickers, components, styles: styles.map(path => '../' + root.split('/')[1] + '/' + path) };
    },
    start,
    mount() { document.body.insertAdjacentHTML('afterbegin', active.shell(active.pages, active.root + 'assets/')); },
    defaultId: () => DEFAULT_ID,
    isHidden,
    orderOf,
    current: () => active?.id ?? DEFAULT_ID,
    isExtended: () => Boolean(active && (active.extended || active.id === 'theme-2' || active.id === 'theme-3')),
    isThemeThree: () => active?.id === 'theme-3',
    list: () => {
      ensureOrder();
      return orderedVisible.map(({ id, title, preview, catalogCard, previewScene }, index) => ({
        id,
        order: index + 1,
        number: index + 1,
        hidden: false,
        title,
        preview,
        catalogCard,
        previewScene,
      }));
    },
    asset: file => (active?.root ?? 'themes/theme-2/') + 'assets/' + file,
    roundWishPercent: (value, scale = 1) => active?.roundWishPercent ? active.roundWishPercent(value, scale) : Math.round(value * scale) / scale,
    postedNotice: (text, bill) => active.postedNotice ? active.postedNotice(text, bill) : text,
    overlay: (id, ...args) => active.overlays[id](...args),
    picker: (id, ...args) => active.pickers[id](...args),
    component: (id, ...args) => active.components[id](...args),
  };
})();
