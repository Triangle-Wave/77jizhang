'use strict';

(() => {
  window.LedgerHaptics = window.LedgerHaptics || {
    step() {
      const bridge = window.LedgerNative;
      if (bridge && typeof bridge.hapticStep === 'function') {
        try {
          bridge.hapticStep();
          return;
        } catch (_) {}
      }
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(5);
        } catch (_) {}
      }
    },
  };

  function resolveIndexFromPointer(clientX, clientY, container, cfg, count) {
    if (!count || count <= 0) return -1;
    if (typeof cfg?.resolveIndex === 'function') {
      const custom = cfg.resolveIndex(clientX, clientY, container, count);
      if (typeof custom === 'number' && !Number.isNaN(custom)) {
        return Math.max(-1, Math.min(count - 1, custom));
      }
    }
    const slotsSelector = cfg?.slotSelector;
    const nodes = slotsSelector ? Array.from(container.querySelectorAll(slotsSelector)) : null;
    if (nodes && nodes.length === count) {
      const visible = [];
      const rowMatched = [];
      for (let i = 0; i < nodes.length; i++) {
        const rect = nodes[i].getBoundingClientRect();
        if (!rect.width && !rect.height) continue;
        const entry = { i, rect };
        visible.push(entry);
        if (clientY >= rect.top - 8 && clientY <= rect.bottom + 8) {
          rowMatched.push(entry);
        }
      }
      const candidates = rowMatched.length ? rowMatched : visible;
      if (candidates.length) {
        let bestIdx = -1;
        let bestDist = Infinity;
        for (const { i, rect } of candidates) {
          const hitX = clientX >= rect.left && clientX <= rect.right;
          const hitY = rowMatched.length || (clientY >= rect.top && clientY <= rect.bottom);
          if (hitX && hitY) return i;
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          const dist = rowMatched.length ? Math.abs(clientX - cx) : Math.hypot(clientX - cx, clientY - cy);
          if (dist < bestDist) {
            bestDist = dist;
            bestIdx = i;
          }
        }
        if (bestIdx >= 0) return bestIdx;
      }
    }
    const rect = container.getBoundingClientRect();
    if (!rect.width) return -1;
    const ratio = Math.max(0, Math.min(0.999999, (clientX - rect.left) / rect.width));
    return Math.max(0, Math.min(count - 1, Math.floor(ratio * count)));
  }

  window.LedgerChartScrub = {
    attach(container, options) {
      if (!container || container._chartScrubDetacher) {
        container?._chartScrubDetacher?.();
      }
      const cfg = options || {};
      const state = {
        pointerId: null,
        startX: 0,
        startY: 0,
        mode: 'idle', // idle | pending | horizontal | cancelled
        lastIdx: -1,
        wasActiveOnDown: false,
      };
      container.style.touchAction = 'pan-y';
      container.style.userSelect = 'none';

      const count = () => Math.max(0, Number(cfg.getCount?.() || 0));
      const isValid = idx => idx >= 0 && idx < count() && (cfg.isValidIndex ? cfg.isValidIndex(idx) : true);
      const findNearestValid = rawIdx => {
        const total = count();
        if (!total || rawIdx < 0) return -1;
        if (isValid(rawIdx)) return rawIdx;
        for (let offset = 1; offset < total; offset++) {
          const left = rawIdx - offset;
          if (left >= 0 && isValid(left)) return left;
          const right = rawIdx + offset;
          if (right < total && isValid(right)) return right;
        }
        return -1;
      };

      const emitIdx = (rawIdx, dragging) => {
        const idx = findNearestValid(rawIdx);
        if (idx < 0) return -1;
        if (idx !== state.lastIdx) {
          state.lastIdx = idx;
          window.LedgerHaptics?.step?.();
          cfg.onScrub?.(idx, { dragging });
        } else if (!dragging) {
          cfg.onScrub?.(idx, { dragging });
        }
        return idx;
      };

      const onPointerDown = event => {
        if (event.button && event.button !== 0) return;
        if (!count()) return;
        state.pointerId = event.pointerId;
        state.startX = event.clientX;
        state.startY = event.clientY;
        state.mode = 'pending';
        const cur = typeof cfg.getActiveIndex === 'function' ? cfg.getActiveIndex() : -1;
        state.lastIdx = cur;
        state.wasActiveOnDown = cur >= 0;
      };

      const onPointerMove = event => {
        if (state.pointerId !== event.pointerId || state.mode === 'idle' || state.mode === 'cancelled') return;
        const dx = event.clientX - state.startX;
        const dy = event.clientY - state.startY;
        if (state.mode === 'pending') {
          if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 7) {
            state.mode = 'cancelled';
            return;
          }
          if (Math.abs(dx) >= 5 && Math.abs(dx) >= Math.abs(dy)) {
            state.mode = 'horizontal';
            try {
              container.setPointerCapture?.(event.pointerId);
            } catch (_) {}
          } else {
            return;
          }
        }
        if (state.mode === 'horizontal') {
          event.preventDefault();
          const rawIdx = resolveIndexFromPointer(event.clientX, event.clientY, container, cfg, count());
          emitIdx(rawIdx, true);
        }
      };

      const finishPointer = (event, cancelled) => {
        if (state.pointerId !== event.pointerId) return;
        const mode = state.mode;
        const wasActiveIdx = typeof cfg.getActiveIndex === 'function' ? cfg.getActiveIndex() : -1;
        state.pointerId = null;
        state.mode = 'idle';
        try {
          if (container.hasPointerCapture?.(event.pointerId)) {
            container.releasePointerCapture(event.pointerId);
          }
        } catch (_) {}

        if (cancelled || mode === 'cancelled') return;

        if (mode === 'horizontal') {
          const finalIdx = state.lastIdx >= 0 ? state.lastIdx : resolveIndexFromPointer(event.clientX, event.clientY, container, cfg, count());
          if (finalIdx >= 0) {
            cfg.onCommit?.(finalIdx);
          }
          return;
        }

        if (mode === 'pending') {
          const rawIdx = resolveIndexFromPointer(event.clientX, event.clientY, container, cfg, count());
          const hitIdx = findNearestValid(rawIdx);
          if (hitIdx < 0) {
            if (wasActiveIdx >= 0) {
              window.LedgerHaptics?.step?.();
              cfg.onReset?.();
            }
            return;
          }
          if (state.wasActiveOnDown && hitIdx === wasActiveIdx && cfg.toggleOnSecondTap !== false) {
            window.LedgerHaptics?.step?.();
            cfg.onReset?.();
          } else {
            emitIdx(hitIdx, false);
            cfg.onCommit?.(hitIdx);
          }
        }
      };

      const onPointerUp = event => finishPointer(event, false);
      const onPointerCancel = event => finishPointer(event, true);

      const onLostCapture = () => {
        if (state.mode === 'horizontal') {
          const idx = state.lastIdx;
          state.pointerId = null;
          state.mode = 'idle';
          if (idx >= 0) cfg.onCommit?.(idx);
        }
      };

      container.addEventListener('pointerdown', onPointerDown);
      container.addEventListener('pointermove', onPointerMove, { passive: false });
      container.addEventListener('pointerup', onPointerUp);
      container.addEventListener('pointercancel', onPointerCancel);
      container.addEventListener('lostpointercapture', onLostCapture);

      const detach = () => {
        container.removeEventListener('pointerdown', onPointerDown);
        container.removeEventListener('pointermove', onPointerMove);
        container.removeEventListener('pointerup', onPointerUp);
        container.removeEventListener('pointercancel', onPointerCancel);
        container.removeEventListener('lostpointercapture', onLostCapture);
        if (container._chartScrubDetacher === detach) {
          delete container._chartScrubDetacher;
        }
      };
      container._chartScrubDetacher = detach;
      return detach;
    },
  };
})();
