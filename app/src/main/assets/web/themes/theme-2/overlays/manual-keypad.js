'use strict';

window.ThemeTwoManualKeypad = (() => {
  const MAX_CENTS = 99999999999; // Matches Money.MAX_CENTS (999,999,999.99)
  const MAX_TERMS = 16;
  let terms = [''];
  let ops = [];
  let initialized = false;
  let syncingView = false;
  let clearHoldTimer = 0;
  let ignoreNextBackClick = false;
  let noteBlurTimer = 0;

  const byId = id => document.getElementById(id);
  const isThemeTwo = () => Boolean(window.LedgerThemes?.isExtended?.());

  function termToCents(str) {
    const clean = String(str || '').trim();
    if (!clean || clean === '.') return 0;
    const parts = clean.split('.');
    const intPart = parts[0] || '0';
    const decPart = parts[1] || '';
    if (!/^\d+$/.test(intPart) || (decPart && !/^\d+$/.test(decPart))) return NaN;
    return Number(intPart) * 100 + Number((decPart + '00').slice(0, 2));
  }

  function centsToPlainYuan(cents) {
    const n = Math.trunc(Number(cents || 0));
    const abs = Math.abs(n);
    const sign = n < 0 ? '-' : '';
    const yuan = Math.trunc(abs / 100);
    const dec = abs % 100;
    if (dec === 0) return `${sign}${yuan}`;
    const decStr = String(dec).padStart(2, '0').replace(/0$/, '');
    return `${sign}${yuan}.${decStr}`;
  }

  function parseExpressionString(raw) {
    const cleaned = String(raw || '')
      .replace(/[¥￥,\s]/g, '')
      .replace(/＋/g, '+')
      .replace(/[－−–]/g, '-');
    if (!cleaned) return { ok: true, terms: [''], ops: [] };
    if (/^\d{0,9}(?:\.\d{0,2})?$/.test(cleaned)) {
      return { ok: true, terms: [cleaned], ops: [] };
    }
    const tokens = cleaned.split(/([+-])/).filter((_, i, arr) => !(i === 0 && arr[0] === ''));
    if (!tokens.length || !/^\d{1,9}(?:\.\d{1,2})?$/.test(tokens[0])) {
      return { ok: false };
    }
    const nextTerms = [tokens[0]];
    const nextOps = [];
    for (let i = 1; i < tokens.length; i += 2) {
      const op = tokens[i];
      if (op !== '+' && op !== '-') return { ok: false };
      const num = tokens[i + 1] ?? '';
      if (num !== '' && !/^\d{1,9}(?:\.\d{0,2})?$/.test(num)) return { ok: false };
      nextOps.push(op);
      nextTerms.push(num);
      if (nextTerms.length > MAX_TERMS) return { ok: false };
    }
    return { ok: true, terms: nextTerms, ops: nextOps };
  }

  function evaluateCents() {
    let total = termToCents(terms[0]);
    if (!Number.isFinite(total)) return NaN;
    for (let i = 0; i < ops.length; i++) {
      const rhs = termToCents(terms[i + 1] || '');
      if (!Number.isFinite(rhs)) return NaN;
      total = ops[i] === '+' ? total + rhs : total - rhs;
    }
    return total;
  }

  function formatTrailText() {
    if (!ops.length) return '';
    let out = terms[0] || '0';
    for (let i = 0; i < ops.length; i++) {
      const sym = ops[i] === '-' ? '\u2212' : '+';
      const rhs = terms[i + 1];
      if (rhs) out += ` ${sym} ${rhs}`;
      else out += ` ${sym}`;
    }
    if (terms[terms.length - 1]) out += ' =';
    return out;
  }

  function expectedSingleInput() {
    return terms[0] || '';
  }

  function syncFromDomIfExternal() {
    const input = byId('manual-amount');
    if (!input || ops.length > 0) return;
    const raw = String(input.value || '').trim();
    if (raw !== expectedSingleInput()) {
      const parsed = parseExpressionString(raw);
      if (parsed.ok) {
        terms = parsed.terms;
        ops = parsed.ops;
      } else {
        terms = [''];
        ops = [];
      }
    }
  }

  function syncView({ skipRemember = false } = {}) {
    if (!isThemeTwo()) return;
    const root = byId('manual');
    const input = byId('manual-amount');
    const trail = byId('manual-expr-trail');
    const saveBtn = byId('manual-save-btn');
    const saveLabel = byId('manual-save-label');
    const saveIcon = saveBtn?.querySelector('.manual-save-check');
    const fig = input?.closest('.manual-figure');
    if (!root || !input) return;

    syncingView = true;
    try {
      const hasExpr = ops.length > 0;
      const totalCents = hasExpr ? evaluateCents() : termToCents(terms[0]);
      const isNeg = hasExpr && Number.isFinite(totalCents) && totalCents < 0;

      if (trail) {
        trail.hidden = !hasExpr;
        trail.textContent = hasExpr ? formatTrailText() : '';
      }
      if (fig) {
        fig.classList.toggle('has-expr', hasExpr);
        fig.classList.toggle('is-negative', isNeg);
      }

      if (!hasExpr) {
        if (input.value !== terms[0]) input.value = terms[0];
        if (saveBtn) saveBtn.dataset.kpMode = 'save';
        if (saveIcon) saveIcon.style.display = '';
        if (saveLabel) {
          saveLabel.textContent = root.dataset.direction === 'income' ? '记入收入' : '记一笔';
        }
      } else {
        const previewStr = Number.isFinite(totalCents) ? centsToPlainYuan(totalCents) : '0';
        if (input.value !== previewStr) input.value = previewStr;
        if (saveBtn) saveBtn.dataset.kpMode = 'equals';
        if (saveIcon) saveIcon.style.display = 'none';
        if (saveLabel) saveLabel.textContent = '=';
      }

      if (typeof window.sizeManualAmount === 'function') {
        window.sizeManualAmount();
      }
      if (isNeg) {
        const pretty = byId('manual-amount-pretty');
        const mirror = byId('manual-amount-mirror');
        const negText = `-${centsToPlainYuan(Math.abs(totalCents))}`;
        if (mirror) mirror.textContent = negText;
        if (pretty) {
          const intEl = pretty.querySelector('.amt-int');
          const decEl = pretty.querySelector('.amt-dec');
          if (intEl) intEl.textContent = negText;
          if (decEl) decEl.textContent = '';
        }
      }
      if (!skipRemember && typeof window.remember === 'function') {
        window.remember();
      }
    } finally {
      syncingView = false;
    }
  }

  function appendDigit(ch) {
    syncFromDomIfExternal();
    const cur = terms[terms.length - 1];
    let next = cur;
    if (ch === '.') {
      if (cur.includes('.')) return;
      next = cur === '' ? '0.' : `${cur}.`;
    } else if (/^[0-9]$/.test(ch)) {
      if (cur === '0') next = ch === '0' ? '0' : ch;
      else next = cur + ch;
    } else {
      return;
    }

    if (!/^\d{1,9}(?:\.\d{0,2})?$/.test(next)) {
      window.LedgerHaptics?.reject?.();
      return;
    }
    const operandCents = termToCents(next);
    if (!Number.isFinite(operandCents) || operandCents > MAX_CENTS) {
      window.LedgerHaptics?.reject?.();
      window.notify?.('金额超出上限（最高 999,999,999.99）');
      return;
    }
    terms[terms.length - 1] = next;
    const totalAfter = evaluateCents();
    if (totalAfter > MAX_CENTS) {
      terms[terms.length - 1] = cur;
      window.LedgerHaptics?.reject?.();
      window.notify?.('合计金额超出上限（最高 999,999,999.99）');
      return;
    }
    window.LedgerHaptics?.tick?.();
    syncView();
  }

  function applyOperator(op) {
    if (op !== '+' && op !== '-') return;
    syncFromDomIfExternal();
    if (terms.length === 1 && (!terms[0] || terms[0] === '.')) {
      window.LedgerHaptics?.reject?.();
      return;
    }
    const cur = terms[terms.length - 1];
    if (ops.length > 0 && cur === '') {
      if (ops[ops.length - 1] !== op) {
        ops[ops.length - 1] = op;
        window.LedgerHaptics?.step?.();
        syncView();
      }
      return;
    }
    if (cur.endsWith('.')) {
      terms[terms.length - 1] = cur.slice(0, -1) || '0';
    }
    if (terms.length >= MAX_TERMS) {
      const folded = evaluateCents();
      if (!Number.isFinite(folded) || folded < 0 || folded > MAX_CENTS) {
        window.LedgerHaptics?.reject?.();
        window.notify?.('算式超出有效金额范围，请先结算');
        return;
      }
      terms = [centsToPlainYuan(folded)];
      ops = [];
    }
    ops.push(op);
    terms.push('');
    window.LedgerHaptics?.step?.();
    syncView();
  }

  function backspace() {
    syncFromDomIfExternal();
    const cur = terms[terms.length - 1];
    if (cur.length > 0) {
      terms[terms.length - 1] = cur.slice(0, -1);
    } else if (ops.length > 0) {
      ops.pop();
      terms.pop();
    } else {
      return;
    }
    window.LedgerHaptics?.tick?.();
    syncView();
  }

  function reset(value = '', options = {}) {
    const parsed = parseExpressionString(value);
    if (parsed.ok) {
      terms = parsed.terms;
      ops = parsed.ops;
    } else {
      terms = [''];
      ops = [];
    }
    syncView({ skipRemember: options.skipRemember !== false });
  }

  function evaluate({ hapticOnSuccess = true } = {}) {
    syncFromDomIfExternal();
    if (!ops.length) {
      const cents = termToCents(terms[0]);
      return { ok: cents >= 1 && cents <= MAX_CENTS, cents, single: true };
    }
    const total = evaluateCents();
    if (!Number.isFinite(total) || total > MAX_CENTS) {
      window.LedgerHaptics?.reject?.();
      window.notify?.('金额超出上限（最高 999,999,999.99）');
      return { ok: false, error: '金额超出上限（最高 999,999,999.99）' };
    }
    if (total < 0) {
      window.LedgerHaptics?.reject?.();
      window.notify?.('算式结果不能为负数');
      return { ok: false, error: '算式结果不能为负数' };
    }
    if (total === 0) {
      terms = [''];
      ops = [];
      syncView();
      window.LedgerHaptics?.reject?.();
      window.notify?.('金额需大于 0');
      return { ok: false, error: '金额需大于 0' };
    }
    terms = [centsToPlainYuan(total)];
    ops = [];
    if (hapticOnSuccess) window.LedgerHaptics?.step?.();
    syncView();
    return { ok: true, cents: total, evaluated: true };
  }

  function prepareForSubmit({ requireClosedExpr = false } = {}) {
    syncFromDomIfExternal();
    if (ops.length > 0) {
      if (requireClosedExpr && !terms[terms.length - 1]) {
        return { ok: false, error: '请补全算式或点「=」结算后再保存' };
      }
      const res = evaluate({ hapticOnSuccess: false });
      if (!res.ok) return { ok: false, error: res.error };
    }
    const amount = String(byId('manual-amount')?.value || '').trim();
    if (!/^\d+(?:\.\d{1,2})?$/.test(amount)) {
      return { ok: false, error: '请输入大于零、最多两位小数的金额' };
    }
    const cents = termToCents(amount);
    if (!Number.isFinite(cents) || cents < 1) {
      return { ok: false, error: '金额需大于 0' };
    }
    if (cents > MAX_CENTS) {
      return { ok: false, error: '金额超出上限（最高 999,999,999.99）' };
    }
    return { ok: true, cents, amount };
  }

  function setNoteMode(active) {
    const root = byId('manual');
    const doneBtn = byId('manual-note-done');
    if (!root) return;
    clearTimeout(noteBlurTimer);
    if (active) {
      root.dataset.noteFocus = 'true';
      if (doneBtn) doneBtn.hidden = false;
      requestAnimationFrame(() => {
        byId('manual-note')?.closest('.manual-memo-block')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    } else {
      delete root.dataset.noteFocus;
      if (doneBtn) doneBtn.hidden = true;
    }
  }

  function isOpen() {
    return byId('manual')?.dataset.keypadOpen === 'true';
  }

  function setKeypadOpen(active, { focusAmount = false } = {}) {
    const root = byId('manual');
    const amountEl = byId('manual-amount');
    if (!root) return;
    if (active) {
      root.dataset.keypadOpen = 'true';
      setNoteMode(false);
      if (focusAmount && amountEl && document.activeElement !== amountEl) {
        amountEl.focus({ preventScroll: true });
      }
    } else {
      delete root.dataset.keypadOpen;
      if (amountEl && document.activeElement === amountEl) {
        amountEl.blur();
      }
    }
    if (typeof window.sizeManualAmount === 'function') {
      window.sizeManualAmount();
    }
  }

  function open(options = {}) {
    setKeypadOpen(true, { focusAmount: options.focusAmount !== false });
  }

  function close() {
    setKeypadOpen(false);
  }

  function focusAmountFromNote() {
    byId('manual-note')?.blur();
    open({ focusAmount: true });
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function dateDayString(ms) {
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function applyQuickDate(kind) {
    const input = byId('manual-occurred-at');
    if (!input) return;
    if (kind === 'pick') {
      window.LedgerHaptics?.step?.();
      if (typeof window.openManualDatePicker === 'function') {
        window.openManualDatePicker();
      } else {
        byId('manual-date-chip')?.click();
      }
      return;
    }
    const now = new Date();
    const targetDate = kind === 'yesterday' ? new Date(now.getTime() - 86400000) : now;
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(input.value || '');
    const hhmm = match ? `${match[4]}:${match[5]}` : `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
    input.value = kind === 'today' ? '' : `${dateDayString(targetDate.getTime())}T${hhmm}`;
    window.LedgerHaptics?.step?.();
    window.syncManualThemeTwoChrome?.();
    window.remember?.();
  }

  function syncQuickDatePills() {
    const dock = byId('manual-keypad-dock');
    const input = byId('manual-occurred-at');
    const pickLabel = byId('manual-kp-pick-label');
    if (!dock || !input) return;
    const raw = input.value || '';
    const todayStr = dateDayString(Date.now());
    const yestStr = dateDayString(Date.now() - 86400000);
    let activeKind = 'today';
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
    if (m) {
      const iso = `${m[1]}-${m[2]}-${m[3]}`;
      if (iso === todayStr) activeKind = 'today';
      else if (iso === yestStr) activeKind = 'yesterday';
      else {
        activeKind = 'pick';
        if (pickLabel) pickLabel.textContent = `${Number(m[2])}/${Number(m[3])}`;
      }
    }
    if (activeKind !== 'pick' && pickLabel) {
      pickLabel.textContent = '选日期';
    }
    dock.querySelectorAll('[data-kp-date]').forEach(btn => {
      const active = btn.dataset.kpDate === activeKind;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function updateFadeAttribute(el) {
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const canLeft = el.scrollLeft > 3;
    const canRight = maxScroll > 3 && el.scrollLeft < maxScroll - 3;
    el.dataset.scrollFade = canLeft && canRight ? 'both' : canRight ? 'right' : canLeft ? 'left' : 'none';
  }

  function observeFadeContainer(container) {
    if (!container) return;
    updateFadeAttribute(container);
    if (!container._fadeBound) {
      container._fadeBound = true;
      container.addEventListener('scroll', () => updateFadeAttribute(container), { passive: true });
      if (typeof ResizeObserver === 'function') {
        new ResizeObserver(() => updateFadeAttribute(container)).observe(container);
      }
    }
  }

  function syncHorizontalFades() {
    if (!isThemeTwo()) return;
    const tagScroll = document.querySelector('#manual #manual-tag-bar .quick-tag-scroll');
    const quickCapsules = byId('manual-quick-capsules');
    observeFadeContainer(tagScroll);
    observeFadeContainer(quickCapsules);
  }

  function bindFadeObservers() {
    const tagBar = byId('manual-tag-bar');
    const capsules = byId('manual-quick-capsules');
    if (typeof MutationObserver === 'function') {
      if (tagBar && !tagBar._fadeMo) {
        tagBar._fadeMo = new MutationObserver(() => syncHorizontalFades());
        tagBar._fadeMo.observe(tagBar, { childList: true, subtree: true });
      }
      if (capsules && !capsules._fadeMo) {
        capsules._fadeMo = new MutationObserver(() => syncHorizontalFades());
        capsules._fadeMo.observe(capsules, { childList: true });
      }
    }
    syncHorizontalFades();
  }

  function init() {
    if (initialized || !isThemeTwo()) return;
    const root = byId('manual');
    const dock = byId('manual-keypad-dock');
    const amountEl = byId('manual-amount');
    const noteEl = byId('manual-note');
    const noteDoneEl = byId('manual-note-done');
    const saveBtn = byId('manual-save-btn');
    const againBtn = byId('manual-save-again');
    if (!root || !dock || !amountEl) return;
    initialized = true;

    dock.addEventListener('pointerdown', event => {
      const keyBtn = event.target.closest('[data-kp-key], [data-kp-digit], [data-kp-op], [data-kp-action]');
      if (!keyBtn) return;
      if (amountEl) {
        // Keep focus on the amount display without bringing up Android's soft keyboard.
        event.preventDefault();
        if (root.dataset.noteFocus === 'true') setNoteMode(false);
        if (document.activeElement !== amountEl) amountEl.focus({ preventScroll: true });
      }
      if (keyBtn.dataset.kpAction === 'backspace') {
        ignoreNextBackClick = false;
        clearTimeout(clearHoldTimer);
        clearHoldTimer = setTimeout(() => {
          clearHoldTimer = 0;
          ignoreNextBackClick = true;
          reset('');
          window.LedgerHaptics?.light?.();
        }, 450);
      }
    });

    const cancelBackHold = () => {
      if (clearHoldTimer) {
        clearTimeout(clearHoldTimer);
        clearHoldTimer = 0;
      }
    };
    dock.addEventListener('pointerup', cancelBackHold);
    dock.addEventListener('pointercancel', cancelBackHold);

    dock.addEventListener('click', event => {
      const dateBtn = event.target.closest('[data-kp-date]');
      if (dateBtn) {
        applyQuickDate(dateBtn.dataset.kpDate);
        return;
      }
      const digitBtn = event.target.closest('[data-kp-digit]');
      if (digitBtn) {
        appendDigit(digitBtn.dataset.kpDigit);
        return;
      }
      const opBtn = event.target.closest('[data-kp-op]');
      if (opBtn) {
        applyOperator(opBtn.dataset.kpOp);
        return;
      }
      const actionBtn = event.target.closest('[data-kp-action]');
      if (actionBtn?.dataset.kpAction === 'backspace') {
        if (ignoreNextBackClick) {
          ignoreNextBackClick = false;
          return;
        }
        backspace();
      }
    });

    if (saveBtn) {
      saveBtn.addEventListener('click', event => {
        if (ops.length > 0 && saveBtn.dataset.kpMode === 'equals') {
          event.preventDefault();
          event.stopPropagation();
          evaluate({ hapticOnSuccess: true });
        }
      });
    }

    if (againBtn) {
      againBtn.addEventListener('click', () => {
        if (typeof window.submitManualForm === 'function') {
          window.submitManualForm({ keepOpen: true });
        }
      });
    }

    const collapseBtn = byId('manual-kp-collapse');
    if (collapseBtn) {
      collapseBtn.addEventListener('pointerdown', event => event.preventDefault());
      collapseBtn.addEventListener('click', () => {
        window.LedgerHaptics?.light?.();
        close();
        window.remember?.();
      });
    }

    amountEl.addEventListener('focus', () => {
      setNoteMode(false);
      if (byId('manual') && !isOpen()) {
        byId('manual').dataset.keypadOpen = 'true';
      }
    });

    amountEl.addEventListener('keydown', event => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const k = event.key;
      if ((k >= '0' && k <= '9') || k === '.') {
        event.preventDefault();
        appendDigit(k);
      } else if (k === '+' || k === '-') {
        event.preventDefault();
        applyOperator(k);
      } else if (k === 'Backspace') {
        event.preventDefault();
        backspace();
      } else if (k === '=') {
        event.preventDefault();
        evaluate({ hapticOnSuccess: true });
      } else if (k === 'Enter' && ops.length > 0) {
        event.preventDefault();
        evaluate({ hapticOnSuccess: true });
      }
    });

    amountEl.addEventListener('paste', event => {
      const text = event.clipboardData?.getData('text') || '';
      if (!text) return;
      event.preventDefault();
      const parsed = parseExpressionString(text);
      if (!parsed.ok) {
        window.LedgerHaptics?.reject?.();
        window.notify?.('粘贴内容不是有效金额或算式');
        return;
      }
      terms = parsed.terms;
      ops = parsed.ops;
      window.LedgerHaptics?.step?.();
      syncView();
    });

    amountEl.addEventListener('input', () => {
      if (syncingView) return;
      const parsed = parseExpressionString(amountEl.value);
      if (parsed.ok) {
        terms = parsed.terms;
        ops = parsed.ops;
        syncView();
      } else {
        syncView();
      }
    });

    if (noteEl) {
      noteEl.addEventListener('focus', () => setNoteMode(true));
      noteEl.addEventListener('blur', () => {
        clearTimeout(noteBlurTimer);
        noteBlurTimer = setTimeout(() => {
          if (document.activeElement !== noteEl) setNoteMode(false);
        }, 90);
      });
    }
    if (noteDoneEl) {
      noteDoneEl.addEventListener('pointerdown', event => event.preventDefault());
      noteDoneEl.addEventListener('click', () => {
        window.LedgerHaptics?.light?.();
        focusAmountFromNote();
      });
    }

    const figureEl = amountEl.closest('.manual-figure');
    if (figureEl) {
      figureEl.addEventListener('click', () => {
        if (root.dataset.noteFocus === 'true') focusAmountFromNote();
        else open({ focusAmount: true });
      });
    }

    bindFadeObservers();
    syncQuickDatePills();
    syncView({ skipRemember: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    queueMicrotask(init);
  }

  return {
    init,
    reset,
    open,
    close,
    isOpen,
    setKeypadOpen,
    evaluate,
    prepareForSubmit,
    syncView,
    syncQuickDatePills,
    syncHorizontalFades,
    hasPendingExpression: () => ops.length > 0,
    expressionTrail: () => formatTrailText(),
    setNoteMode,
    MAX_CENTS,
  };
})();
