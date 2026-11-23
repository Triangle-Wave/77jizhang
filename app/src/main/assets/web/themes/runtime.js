'use strict';

window.LedgerThemes = (() => {
  const packs = new Map();
  let active;

  function register(pack) {
    if (packs.has(pack.id)) throw new Error(`Duplicate theme: ${pack.id}`);
    for (const [kind, ids] of Object.entries(LedgerThemeSurfaces)) {
      for (const id of ids) {
        if (typeof pack[kind][id] !== 'function') {
          throw new Error(`${pack.id}: missing ${kind}/${id}`);
        }
      }
    }
    packs.set(pack.id, pack);
  }

  function start() {
    const id = window.LedgerNative?.appearanceTheme?.() ?? 'classic';
    active = packs.get(id);
    if (!active) throw new Error(`Unknown theme: ${id}`);
    document.documentElement.dataset.ledgerTheme = id;
    for (const path of active.styles) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = active.root + path;
      document.head.append(link);
    }
  }

  return {
    register,
    start,
    mount() { document.body.insertAdjacentHTML('afterbegin', active.shell(active.pages, active.root + 'assets/')); },
    current: () => active.id,
    list: () => Array.from(packs.values(), ({ id, title, preview }) => ({ id, title, preview })),
    asset: file => active.root + 'assets/' + file,
    overlay: (id, ...args) => active.overlays[id](...args),
    picker: (id, ...args) => active.pickers[id](...args),
    component: (id, ...args) => active.components[id](...args),
  };
})();
