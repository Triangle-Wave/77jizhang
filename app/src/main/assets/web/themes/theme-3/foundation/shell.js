'use strict';

const ThemeThreeThemeShell = (pages, assets) => {
  const root = 'themes/theme-3/';
  const navObjects = {
    home: 'home',
    ledger: 'ledger',
    plans: 'plans',
    settings: 'profile',
  };

  function seaGlassObject(name) {
    const img = document.createElement('img');
    img.src = root + 'assets/objects/' + name + '.webp';
    img.alt = '';
    img.draggable = false;
    return img;
  }

  const template = document.createElement('template');
  template.innerHTML = ThemeTwoThemeShell(pages, assets);

  for (const button of template.content.querySelectorAll('#home .hub-service[data-service]')) {
    const first = button.querySelector('.hub-icon > :first-child');
    if (first) first.replaceWith(seaGlassObject(button.dataset.service));
  }

  for (const button of template.content.querySelectorAll('#primary-navigation .nav-item')) {
    // ManualPaper measures this SVG when opening the manual-entry sheet.
    const glyph = button.querySelector('.nav-face > svg');
    if (!glyph) continue;
    const art = document.createElementNS('http://www.w3.org/2000/svg', 'image');
    const objKey = button.id === 'manual-add' ? 'add' : (navObjects[button.dataset.tab] || 'home');
    glyph.setAttribute('viewBox', '0 0 64 64');
    glyph.classList.add('seaglass-nav-icon');
    art.setAttribute('width', '64');
    art.setAttribute('height', '64');
    art.setAttribute('href', root + 'assets/objects/' + objKey + '.webp');
    glyph.replaceChildren(art);
  }

  const skins = template.content.querySelector('#t2-widget-skin-bar');
  if (skins && !skins.querySelector('[data-widget-skin="nordic_titanium"]')) {
    skins.insertAdjacentHTML(
      'afterbegin',
      '<button type="button" class="t2-w-skin-pill" data-widget-skin="nordic_titanium" aria-pressed="false">' +
      '<i class="t2-w-skin-dot is-seaglass" aria-hidden="true"></i><span>浅海琉璃</span><em class="t2-w-skin-vip">VIP</em></button>'
    );
  }

  return template.innerHTML;
};
