'use strict';

window.LedgerHaptics = (() => {
  const STORAGE_KEY = 'ledger.haptics.enabled';
  const COOLDOWN_MS = {
    tick: 26,
    step: 42,
    light: 48,
    context: 55,
    confirm: 110,
    reject: 110,
  };
  const KIND_ALIASES = { success: 'confirm' };
  const VALID_KINDS = new Set(Object.keys(COOLDOWN_MS));
  const lastFired = Object.create(null);
  const stats = { total: 0, lastKind: '', lastAt: 0, byKind: Object.create(null) };

  function readPref() {
    try {
      return localStorage.getItem(STORAGE_KEY) !== 'false';
    } catch (_) {
      return true;
    }
  }

  let isEnabled = readPref();

  function nowMs() {
    return typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
  }

  function writePref(next) {
    isEnabled = !!next;
    try {
      localStorage.setItem(STORAGE_KEY, isEnabled ? 'true' : 'false');
    } catch (_) {}
  }

  function syncSwitchDom() {
    const sw = document.getElementById('profile-haptics-switch');
    if (!sw) return;
    sw.setAttribute('aria-checked', String(isEnabled));
    if (!sw._hapticsBound) {
      sw._hapticsBound = true;
      sw.addEventListener('click', () => {
        toggle();
      });
    }
  }

  function perform(kind, options = {}) {
    const rawKind = typeof kind === 'string' ? kind.trim().toLowerCase() : '';
    const canonical = KIND_ALIASES[rawKind] || rawKind;
    if (!VALID_KINDS.has(canonical)) return false;
    if (!isEnabled && !options.force) return false;
    const t = nowMs();
    const minGap = COOLDOWN_MS[canonical] || 40;
    if (!options.force && lastFired[canonical] != null && t - lastFired[canonical] < minGap) {
      return false;
    }
    lastFired[canonical] = t;
    stats.total += 1;
    stats.lastKind = canonical;
    stats.lastAt = Date.now();
    stats.byKind[canonical] = (stats.byKind[canonical] || 0) + 1;
    try {
      if (typeof window.LedgerNative?.performHaptic === 'function') {
        window.LedgerNative.performHaptic(canonical);
      } else if (typeof window.LedgerNative?.triggerHaptic === 'function') {
        window.LedgerNative.triggerHaptic(canonical);
      }
    } catch (_) {}
    return true;
  }

  function setEnabled(next, options = {}) {
    writePref(next);
    syncSwitchDom();
    window.LedgerLifecycle?.emit?.('haptics', { enabled: isEnabled });
    if (isEnabled && options.preview !== false) {
      perform('light', { force: true });
    }
    return isEnabled;
  }

  function toggle() {
    return setEnabled(!isEnabled);
  }

  // Global low-overhead delegated tactile triggers for common segmented & switch controls.
  document.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const sw = target.closest('[role="switch"]');
    if (
      sw &&
      sw.id !== 'profile-haptics-switch' &&
      sw.id !== 't2-studio-haptics-switch' &&
      !sw.disabled &&
      sw.id !== 'manual-reimburse-toggle'
    ) {
      perform('light');
      return;
    }
    if (
      target.closest('.ledger-tabs button:not(.active)') ||
      target.closest('#manual-type [data-type][aria-pressed="false"]') ||
      target.closest('[data-reimburse-status][aria-pressed="false"]')
    ) {
      perform('step');
      return;
    }
    if (
      target.closest('.wish-keypad [data-wish-key]') ||
      target.closest('.wish-presets [data-wish-preset]')
    ) {
      perform('tick');
    }
  }, true);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', syncSwitchDom, { once: true });
  } else {
    queueMicrotask(syncSwitchDom);
  }

  return {
    enabled: () => isEnabled,
    setEnabled,
    toggle,
    perform,
    tick: options => perform('tick', options),
    step: options => perform('step', options),
    light: options => perform('light', options),
    context: options => perform('context', options),
    confirm: options => perform('confirm', options),
    reject: options => perform('reject', options),
    syncSwitchDom,
    _stats: () => ({ ...stats, byKind: { ...stats.byKind }, enabled: isEnabled }),
  };
})();
