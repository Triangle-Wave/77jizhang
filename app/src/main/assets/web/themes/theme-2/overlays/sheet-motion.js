'use strict';

window.ThemeTwoSheetMotion = (() => {
  const openMs = 210;
  const closeMs = 150;
  const openEase = 'cubic-bezier(0.22, 1, 0.36, 1)';
  const closeEase = 'cubic-bezier(0.32, 0, 0.67, 0)';
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isCentered = panel => (innerHeight - panel.getBoundingClientRect().bottom) > 4;

  function stop(panel) {
    if (panel._sheetAnim) {
      panel._sheetAnim.onfinish = null;
      panel._sheetAnim.cancel();
      panel._sheetAnim = null;
    }
    if (panel._contentSwapAnim) {
      panel._contentSwapAnim.onfinish = null;
      panel._contentSwapAnim.cancel();
      panel._contentSwapAnim = null;
    }
    panel.classList.remove('sheet-entering', 'sheet-animating');
    panel.style.removeProperty('opacity');
    panel.style.removeProperty('transform');
  }

  function focusInitial(panel) {
    if (panel.querySelector('#sheet-content [autofocus], input:not([type="hidden"]), select, textarea')) return;
    if (!panel.hasAttribute('tabindex')) panel.setAttribute('tabindex', '-1');
    panel.focus({ preventScroll: true });
  }

  function show(panel, variant) {
    stop(panel);
    if (reduced() || !panel.animate) {
      panel._openToken = null;
      panel.showModal();
      focusInitial(panel);
      return;
    }
    const token = {};
    panel._openToken = token;
    panel.classList.add('sheet-entering', 'sheet-animating');
    panel.style.opacity = '0';
    panel.showModal();
    focusInitial(panel);
    queueMicrotask(() => {
      if (panel._openToken !== token || !panel.open || panel.classList.contains('sheet-closing') || panel.dataset.sheetVariant !== variant) {
        stop(panel);
        return;
      }
      getComputedStyle(panel, '::backdrop').opacity;
      panel.classList.remove('sheet-entering');
      panel.style.removeProperty('opacity');
      const centered = isCentered(panel);
      const fromTransform = centered ? 'translate3d(0, 10px, 0) scale(0.955)' : 'translate3d(0, 28px, 0)';
      const anim = panel.animate(
        [
          { opacity: 0, transform: fromTransform },
          { offset: 0.72, opacity: 1 },
          { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' }
        ],
        { duration: openMs, easing: openEase, fill: 'both' }
      );
      panel._sheetAnim = anim;
      anim.onfinish = () => {
        if (panel._sheetAnim !== anim) return;
        panel._sheetAnim = null;
        anim.cancel();
        panel.classList.remove('sheet-animating');
      };
    });
  }

  function swap(panel, wasClosing) {
    panel._openToken = null;
    if (reduced() || !panel.animate) {
      stop(panel);
      return;
    }
    if (wasClosing || panel._sheetAnim) {
      const cs = getComputedStyle(panel);
      const fromOpacity = panel.classList.contains('sheet-entering') ? 0 : Number(cs.opacity);
      const fromTransform = cs.transform === 'none' ? 'translate3d(0, 0, 0) scale(1)' : cs.transform;
      stop(panel);
      panel.classList.add('sheet-animating');
      const anim = panel.animate(
        [
          { opacity: fromOpacity, transform: fromTransform },
          { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' }
        ],
        { duration: 165, easing: openEase, fill: 'both' }
      );
      panel._sheetAnim = anim;
      anim.onfinish = () => {
        if (panel._sheetAnim !== anim) return;
        panel._sheetAnim = null;
        anim.cancel();
        panel.classList.remove('sheet-animating');
      };
      return;
    }
    const content = document.getElementById('sheet-content');
    if (!content) return;
    if (panel._contentSwapAnim) panel._contentSwapAnim.cancel();
    const swapAnim = content.animate(
      [
        { opacity: 0.65, transform: 'translate3d(0, 4px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' }
      ],
      { duration: 135, easing: openEase }
    );
    panel._contentSwapAnim = swapAnim;
    swapAnim.onfinish = () => {
      if (panel._contentSwapAnim === swapAnim) panel._contentSwapAnim = null;
    };
  }

  function close(panel, animate, done) {
    panel._openToken = null;
    if (!animate || reduced() || !panel.animate) {
      stop(panel);
      done();
      return;
    }
    const cs = getComputedStyle(panel);
    const fromOpacity = panel.classList.contains('sheet-entering') ? 0 : Number(cs.opacity);
    const fromTransform = cs.transform === 'none' ? 'translate3d(0, 0, 0) scale(1)' : cs.transform;
    const centered = isCentered(panel);
    stop(panel);
    if (fromOpacity <= 0.02) {
      done();
      return;
    }
    panel.classList.add('sheet-animating');
    const toTransform = centered ? 'translate3d(0, 6px, 0) scale(0.97)' : 'translate3d(0, 22px, 0)';
    const duration = Math.max(90, Math.round(closeMs * fromOpacity));
    const anim = panel.animate(
      [
        { opacity: fromOpacity, transform: fromTransform },
        { opacity: 0, transform: toTransform }
      ],
      { duration, easing: closeEase, fill: 'both' }
    );
    panel._sheetAnim = anim;
    anim.onfinish = () => {
      if (panel._sheetAnim !== anim) return;
      panel._sheetAnim = null;
      anim.cancel();
      panel.classList.remove('sheet-animating');
      done();
    };
  }

  return {
    show,
    swap,
    close,
    stop,
    active: panel => Boolean(panel?._sheetAnim || panel?.classList.contains('sheet-entering'))
  };
})();
