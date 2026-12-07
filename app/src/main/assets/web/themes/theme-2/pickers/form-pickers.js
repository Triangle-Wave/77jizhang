'use strict';

window.ThemeTwoFieldPicker = (() => {
  const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
  const TIME_PRESETS = ['08:00', '09:00', '12:30', '20:00'];
  const CYCLE_SUBTITLES = {
    once: '仅在指定日期提醒或入账一次',
    monthly: '按每月固定日期循环提醒或入账'
  };
  const TITLE_BY_ID = {
    'payment-cycle': '选择缴费周期',
    'payment-date': '选择缴费日期',
    'payment-start-month': '选择首期月份',
    'payment-day': '选择每月几日',
    'payment-remind-days': '选择提醒日期',
    'payment-remind-time': '选择提醒时间',
    'payment-account': '选择扣款资产',
    'payment-auto-mode': '选择周期入账方式',
    'payment-holiday-shift': '选择节假日顺延策略',
    'payment-confirm-account': '选择扣款资产',
    'goal-installment-day': '选择定存日期',
    'goal-earmark-account': '选择专款存放账户',
    'goal-date': '选择期望达成日',
    'account-fx-currency': '选择计价币种与标的',
    'balance-fx-currency': '选择计价币种与标的',
    'checkup-fx-currency': '选择计价币种与标的',
    'review-fx-currency': '选择计价币种与标的',
    'crypto-sync-exchange': '选择交易所平台',
    'shot-edit-dir': '选择收支方向',
    'shot-edit-class': '选择账单分类',
    'shot-edit-date': '选择交易时间',
    'support-category': '选择问题分类',
    'cc-bank-select': '选择发卡银行与平台',
    'cc-statement-day': '选择每月账单日',
    'cc-due-day': '选择还款日期',
    'cc-repay-source': '选择付款储蓄账户',
    'cc-annual-month': '选择年费考核月份',
    'ia-card-select': '选择关联信用卡',
    'gs-date': '选择购入日期',
    'gs-retire-date': '选择退役日期'
  };

  const openMs = 210;
  const closeMs = 150;
  const openEase = 'cubic-bezier(0.22, 1, 0.36, 1)';
  const closeEase = 'cubic-bezier(0.32, 0, 0.67, 0)';
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isThemeTwo = () => document.documentElement.dataset.extendedTheme === 'true';

  const enhanced = new WeakMap();
  let dialog = null;
  let titleEl = null;
  let bodyEl = null;
  let activeSession = null;
  let closing = false;
  let booted = false;

  function esc(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function chevronSvg(cls = '') {
    return `<svg${cls ? ` class="${cls}"` : ''} viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }

  function checkSvg() {
    return '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.4 6.6 11.5 12.6 4.8"/></svg>';
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function todayIso() {
    const now = new Date();
    return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  }

  function currentMonthIso() {
    return todayIso().slice(0, 7);
  }

  function parseDateParts(value, fallbackIso = todayIso()) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || '').trim());
    const src = match || /^(\d{4})-(\d{2})-(\d{2})$/.exec(fallbackIso);
    const year = Math.max(2000, Math.min(2100, Number(src[1])));
    const month = Math.max(1, Math.min(12, Number(src[2])));
    const maxDay = new Date(year, month, 0).getDate();
    const day = Math.max(1, Math.min(maxDay, Number(src[3])));
    return { year, month, day, iso: `${year}-${pad2(month)}-${pad2(day)}` };
  }

  function parseMonthParts(value, fallbackMonth = currentMonthIso()) {
    const match = /^(\d{4})-(\d{2})$/.exec(String(value || '').trim());
    const src = match || /^(\d{4})-(\d{2})$/.exec(fallbackMonth);
    const year = Math.max(2000, Math.min(2100, Number(src[1])));
    const month = Math.max(1, Math.min(12, Number(src[2])));
    return { year, month, iso: `${year}-${pad2(month)}` };
  }

  function parseTimeParts(value, fallback = '09:00') {
    const match = /^(\d{1,2}):(\d{2})/.exec(String(value || '').trim()) || /^(\d{1,2}):(\d{2})/.exec(fallback);
    const hour = Math.max(0, Math.min(23, Number(match[1])));
    const minute = Math.max(0, Math.min(59, Number(match[2])));
    return { hour, minute, text: `${pad2(hour)}:${pad2(minute)}` };
  }

  function parseDateTimeParts(value) {
    const raw = String(value || '').trim();
    const [datePart = '', timePart = ''] = raw.includes('T') ? raw.split('T') : raw.split(' ');
    const now = new Date();
    const defaultTime = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
    const date = parseDateParts(datePart, todayIso());
    const time = parseTimeParts(timePart, defaultTime);
    return { date, time };
  }

  function timePeriodLabel(hour) {
    if (hour < 6) return '凌晨';
    if (hour < 9) return '早上';
    if (hour < 12) return '上午';
    if (hour === 12) return '中午';
    if (hour < 18) return '下午';
    return '晚上';
  }

  function formatDisplayValue(control, kind) {
    if (control instanceof HTMLSelectElement) {
      const opt = control.selectedOptions?.[0] || control.options?.[control.selectedIndex];
      return opt ? opt.textContent.trim() : '请选择';
    }
    const val = String(control.value || '').trim();
    if (!val) return '请选择';
    if (kind === 'month') {
      const m = /^(\d{4})-(\d{2})$/.exec(val);
      return m ? `${m[1]}年${Number(m[2])}月` : val;
    }
    if (kind === 'datetime-local') {
      return val.replace('T', ' ').slice(0, 16);
    }
    if (kind === 'time') {
      return val.slice(0, 5);
    }
    return val;
  }

  function resolveFieldTitle(control) {
    if (control.id && TITLE_BY_ID[control.id]) return TITLE_BY_ID[control.id];
    const aria = control.getAttribute('aria-label');
    if (aria) return aria.startsWith('选择') ? aria : `选择${aria}`;
    if (control.id) {
      const byFor = document.querySelector(`label[for="${CSS.escape(control.id)}"]`);
      if (byFor) {
        const text = byFor.textContent.trim();
        if (text) return text.startsWith('选择') ? text : `选择${text}`;
      }
    }
    const label = control.closest('label');
    if (label) {
      const firstSpan = label.querySelector(':scope > span:first-child, :scope > b:first-child');
      if (firstSpan && firstSpan.textContent.trim()) {
        const text = firstSpan.textContent.trim();
        return text.startsWith('选择') ? text : `选择${text}`;
      }
      const clone = label.cloneNode(true);
      for (const child of clone.querySelectorAll('select, input, button, svg, .wish-field-value')) child.remove();
      const raw = clone.textContent.trim();
      if (raw) return raw.startsWith('选择') ? raw : `选择${raw}`;
    }
    return '请选择';
  }

  function commitControlValue(control, nextValue) {
    const prev = control.value;
    control.value = nextValue;
    if (control.value !== prev) {
      control.dispatchEvent(new Event('input', { bubbles: true }));
      control.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  /* ---------- Dialog Lifecycle & Motion ---------- */
  function stopAnim(panel) {
    if (!panel) return;
    if (panel._t2Anim) {
      panel._t2Anim.onfinish = null;
      panel._t2Anim.cancel();
      panel._t2Anim = null;
    }
    panel.classList.remove('t2-picker-entering', 't2-picker-animating', 't2-picker-closing');
    panel.style.removeProperty('opacity');
    panel.style.removeProperty('transform');
  }

  function ensureDialog() {
    if (dialog) return dialog;
    const wrapper = document.createElement('div');
    wrapper.innerHTML = `<dialog id="theme-two-picker" aria-labelledby="t2-picker-title">
      <div class="t2-picker-head">
        <h2 id="t2-picker-title"></h2>
        <button type="button" class="t2-picker-close" aria-label="关闭">×</button>
      </div>
      <div id="t2-picker-body" class="t2-picker-body"></div>
    </dialog>`;
    dialog = wrapper.firstElementChild;
    titleEl = dialog.querySelector('#t2-picker-title');
    bodyEl = dialog.querySelector('#t2-picker-body');
    document.body.append(dialog);

    dialog.querySelector('.t2-picker-close').onclick = () => closeDialog(true);
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      closeDialog(true);
    });
    dialog.addEventListener('click', event => {
      if (event.target === dialog) {
        const rect = dialog.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) {
          closeDialog(true);
        }
      }
    });
    return dialog;
  }

  function openDialog(title, kind, html, returnTrigger, onMounted) {
    ensureDialog();
    const wasOpen = dialog.open;
    closing = false;
    stopAnim(dialog);
    dialog.dataset.pickerKind = kind;
    titleEl.textContent = title;
    bodyEl.innerHTML = html;
    bodyEl.scrollTop = 0;
    activeSession = { returnTrigger };

    if (!wasOpen) {
      if (reduced() || !dialog.animate) {
        dialog.showModal();
      } else {
        const token = {};
        dialog._openToken = token;
        dialog.classList.add('t2-picker-entering', 't2-picker-animating');
        dialog.style.opacity = '0';
        dialog.showModal();
        queueMicrotask(() => {
          if (dialog._openToken !== token || !dialog.open || closing) {
            stopAnim(dialog);
            return;
          }
          getComputedStyle(dialog, '::backdrop').opacity;
          dialog.classList.remove('t2-picker-entering');
          dialog.style.removeProperty('opacity');
          const anim = dialog.animate(
            [
              { opacity: 0, transform: 'translate3d(0, 10px, 0) scale(0.955)' },
              { offset: 0.72, opacity: 1 },
              { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' }
            ],
            { duration: openMs, easing: openEase, fill: 'both' }
          );
          dialog._t2Anim = anim;
          anim.onfinish = () => {
            if (dialog._t2Anim !== anim) return;
            dialog._t2Anim = null;
            anim.cancel();
            dialog.classList.remove('t2-picker-animating');
          };
        });
      }
    }

    onMounted?.(bodyEl);
    requestAnimationFrame(() => {
      if (!dialog.open) return;
      const focusTarget = bodyEl.querySelector('[data-autofocus]') || dialog.querySelector('.t2-picker-close');
      focusTarget?.focus({ preventScroll: true });
    });
  }

  function closeDialog(animate = true) {
    if (!dialog?.open) return false;
    if (closing && animate) return true;
    closing = true;
    dialog._openToken = null;
    const session = activeSession;
    activeSession = null;

    const finish = () => {
      stopAnim(dialog);
      if (dialog.open) dialog.close();
      delete dialog.dataset.pickerKind;
      bodyEl.replaceChildren();
      closing = false;
      if (session?.returnTrigger?.isConnected && !session.returnTrigger.disabled) {
        session.returnTrigger.focus({ preventScroll: true });
      }
    };

    if (!animate || reduced() || !dialog.animate) {
      finish();
      return true;
    }

    const cs = getComputedStyle(dialog);
    const fromOpacity = dialog.classList.contains('t2-picker-entering') ? 0 : Number(cs.opacity);
    const fromTransform = cs.transform === 'none' ? 'translate3d(0, 0, 0) scale(1)' : cs.transform;
    stopAnim(dialog);
    if (fromOpacity <= 0.02) {
      finish();
      return true;
    }
    dialog.classList.add('t2-picker-closing', 't2-picker-animating');
    const duration = Math.max(90, Math.round(closeMs * fromOpacity));
    const anim = dialog.animate(
      [
        { opacity: fromOpacity, transform: fromTransform },
        { opacity: 0, transform: 'translate3d(0, 6px, 0) scale(0.97)' }
      ],
      { duration, easing: closeEase, fill: 'both' }
    );
    dialog._t2Anim = anim;
    anim.onfinish = () => {
      if (dialog._t2Anim !== anim) return;
      dialog._t2Anim = null;
      anim.cancel();
      finish();
    };
    return true;
  }

  /* ---------- Picker View 1: Single-Choice List ---------- */
  function optionVisuals(select, option) {
    const raw = option.textContent.trim();
    const val = option.value;
    let iconHtml = '';
    let mainLabel = raw;
    let subLabel = '';
    let badgeText = '';

    if (select.id === 'payment-cycle') {
      subLabel = CYCLE_SUBTITLES[val] || '';
    } else if ((select.id === 'account-add-bank' || select.id === 'asset-review-bank' || select.id === 'cc-bank-select') && typeof accountSymbol === 'function') {
      iconHtml = `<span class="t2-choice-icon" aria-hidden="true"><span class="circle account-symbol assets-row-icon" data-kind="${esc(val)}">${accountSymbol(val)}</span></span>`;
      if (option.dataset.sub) subLabel = option.dataset.sub;
    } else if (option.dataset.kind && val !== '__none__' && typeof accountSymbol === 'function') {
      iconHtml = `<span class="t2-choice-icon" aria-hidden="true"><span class="circle account-symbol assets-row-icon" data-kind="${esc(option.dataset.kind)}">${accountSymbol(option.dataset.kind)}</span></span>`;
      if (option.dataset.sub) subLabel = option.dataset.sub;
    } else if (select.id.endsWith('-fx-currency') && option.dataset.sub) {
      subLabel = option.dataset.sub;
      if (option.dataset.rateLabel) {
        badgeText = option.dataset.rateLabel;
      } else {
        badgeText = option.dataset.rate ? `¥${option.dataset.rate}` : '';
      }
    } else if ((select.name === 'category' || select.id === 'shot-edit-class') && val && typeof categoryBadge === 'function') {
      iconHtml = `<span class="t2-choice-icon" aria-hidden="true">${categoryBadge(val)}</span>`;
    } else if (raw.includes(' · ')) {
      const parts = raw.split(' · ');
      mainLabel = parts[0].trim();
      badgeText = parts.slice(1).join(' · ').trim();
    } else if (option.dataset.sub) {
      subLabel = option.dataset.sub;
    }

    return { iconHtml, mainLabel, subLabel, badgeText };
  }

  function openSelectListPicker(select, trigger) {
    const options = Array.from(select.options).filter(opt => !opt.disabled && !(opt.value === '' && select.value !== ''));
    const currentVal = select.value;
    const rows = options.map(opt => {
      const selected = opt.value === currentVal;
      const { iconHtml, mainLabel, subLabel, badgeText } = optionVisuals(select, opt);
      const lead = iconHtml || '<span class="t2-choice-bar" aria-hidden="true"></span>';
      return `<button type="button" class="t2-choice-row${selected ? ' is-selected' : ''}" data-choice-value="${esc(opt.value)}" aria-pressed="${selected}"${selected ? ' data-autofocus' : ''}>
        ${lead}
        <span class="t2-choice-copy">
          <b class="t2-choice-title">${esc(mainLabel)}</b>
          ${subLabel ? `<small class="t2-choice-sub">${esc(subLabel)}</small>` : ''}
        </span>
        <span class="t2-choice-trail">
          ${badgeText ? `<span class="t2-choice-badge">${esc(badgeText)}</span>` : ''}
          <span class="t2-choice-check" aria-hidden="true">${checkSvg()}</span>
        </span>
      </button>`;
    }).join('');

    const kind = options.length <= 3 ? 'compact' : 'list';
    openDialog(resolveFieldTitle(select), kind, `<div class="t2-choice-list">${rows}</div>`, trigger, container => {
      const syncScrollEdge = () => {
        container.classList.toggle('is-scrolled', container.scrollTop > 2);
      };
      container.onscroll = syncScrollEdge;
      requestAnimationFrame(() => {
        const activeRow = container.querySelector('.t2-choice-row.is-selected');
        activeRow?.scrollIntoView({ block: 'nearest' });
        syncScrollEdge();
      });
      container.onclick = event => {
        const btn = event.target.closest('[data-choice-value]');
        if (!btn) return;
        commitControlValue(select, btn.dataset.choiceValue);
        closeDialog(true);
      };
    });
  }

  /* ---------- Picker View 2: Reminder Lead-Days (不提醒 / 到期当天 + 1..30 天) ---------- */
  function openLeadDaysPicker(select, trigger) {
    const current = String(select.value);
    const numericLead = Number(current);
    const quickChoices = [
      { value: '-1', label: '不提醒' },
      { value: '0', label: '到期当天' }
    ];
    const quickHtml = quickChoices.map(item => {
      const selected = current === item.value;
      return `<button type="button" class="t2-choice-row${selected ? ' is-selected' : ''}" data-lead-value="${item.value}" aria-pressed="${selected}"${selected ? ' data-autofocus' : ''}>
        <b class="t2-choice-title">${item.label}</b>
        <span class="t2-choice-check" aria-hidden="true">${checkSvg()}</span>
      </button>`;
    }).join('');

    const dayOptions = Array.from(select.options).filter(opt => Number(opt.value) >= 1);
    const cellsHtml = dayOptions.map(opt => {
      const n = Number(opt.value);
      const selected = current === String(opt.value);
      return `<button type="button" class="t2-grid-cell${selected ? ' is-selected' : ''}" data-lead-value="${esc(opt.value)}" aria-label="提前 ${n} 天" aria-pressed="${selected}"${selected ? ' data-autofocus' : ''}>
        <b>${n}</b><small>天</small>
      </button>`;
    }).join('');

    const badge = numericLead >= 1 ? `<span class="t2-grid-current">当前：提前 ${numericLead} 天</span>` : '';
    const html = `<div class="t2-lead-picker">
      <div class="t2-lead-quick">${quickHtml}</div>
      <div class="t2-grid-head"><span>提前天数</span>${badge}</div>
      <div class="t2-number-grid">${cellsHtml}</div>
    </div>`;

    openDialog(resolveFieldTitle(select), 'lead', html, trigger, container => {
      container.onclick = event => {
        const btn = event.target.closest('[data-lead-value]');
        if (!btn) return;
        commitControlValue(select, btn.dataset.leadValue);
        closeDialog(true);
      };
    });
  }

  /* ---------- Picker View 3: Day-of-Month Grid (1..31 日) ---------- */
  function openDayOfMonthPicker(select, trigger) {
    const current = String(select.value);
    const cells = Array.from(select.options).map(opt => {
      const num = parseInt(opt.value, 10) || opt.textContent.trim();
      const selected = String(opt.value) === current;
      return `<button type="button" class="t2-grid-cell${selected ? ' is-selected' : ''}" data-dom-value="${esc(opt.value)}" aria-label="每月 ${num} 日" aria-pressed="${selected}"${selected ? ' data-autofocus' : ''}>
        <b>${esc(num)}</b><small>日</small>
      </button>`;
    }).join('');

    const headLabel = select.id === 'cc-statement-day' ? '每月出账日（1~28日）' : '每月固定日期';
    const html = `<div class="t2-day-grid-picker">
      <div class="t2-grid-head"><span>${headLabel}</span><span class="t2-grid-current">每月 ${esc(current)} 日</span></div>
      <div class="t2-number-grid is-month-days">${cells}</div>
    </div>`;

    openDialog(resolveFieldTitle(select), 'lead', html, trigger, container => {
      container.onclick = event => {
        const btn = event.target.closest('[data-dom-value]');
        if (!btn) return;
        commitControlValue(select, btn.dataset.domValue);
        closeDialog(true);
      };
    });
  }

  /* ---------- Picker View 4: Chinese Calendar & Month Picker ---------- */
  function buildCalendarCells(viewYear, viewMonth, selectedIso, today, minIso, maxIso) {
    const firstDayWeek = new Date(viewYear, viewMonth - 1, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth, 0).getDate();
    const prevYear = viewMonth === 1 ? viewYear - 1 : viewYear;
    const prevMonth = viewMonth === 1 ? 12 : viewMonth - 1;
    const prevDays = new Date(prevYear, prevMonth, 0).getDate();
    const nextYear = viewMonth === 12 ? viewYear + 1 : viewYear;
    const nextMonth = viewMonth === 12 ? 1 : viewMonth + 1;

    const totalSlots = Math.ceil((firstDayWeek + daysInMonth) / 7) * 7;
    const cells = [];

    for (let i = 0; i < totalSlots; i++) {
      let y = viewYear;
      let m = viewMonth;
      let d = i - firstDayWeek + 1;
      let outside = false;
      if (d < 1) {
        y = prevYear;
        m = prevMonth;
        d = prevDays + d;
        outside = true;
      } else if (d > daysInMonth) {
        y = nextYear;
        m = nextMonth;
        d = d - daysInMonth;
        outside = true;
      }
      const iso = `${y}-${pad2(m)}-${pad2(d)}`;
      const disabled = (minIso && iso < minIso) || (maxIso && iso > maxIso);
      const isSelected = iso === selectedIso;
      const isToday = iso === today;
      cells.push(`<button type="button" class="t2-cal-day${outside ? ' is-outside' : ''}${isSelected ? ' is-selected' : ''}${isToday ? ' is-today' : ''}" data-cal-date="${iso}" aria-label="${y}年${m}月${d}日" aria-pressed="${isSelected}"${disabled ? ' disabled' : ''}${isSelected && !outside ? ' data-autofocus' : ''}>
        <b>${d}</b>${isToday ? '<small>今天</small>' : ''}
      </button>`);
    }
    return cells.join('');
  }

  function buildMonthCells(viewYear, selectedMonthIso, currentMonth) {
    return Array.from({ length: 12 }, (_, idx) => {
      const m = idx + 1;
      const iso = `${viewYear}-${pad2(m)}`;
      const isSelected = iso === selectedMonthIso;
      const isCurrent = iso === currentMonth;
      return `<button type="button" class="t2-ym-cell${isSelected ? ' is-selected' : ''}${isCurrent ? ' is-current' : ''}" data-ym-month="${iso}" aria-pressed="${isSelected}"${isSelected ? ' data-autofocus' : ''}>
        <b>${m}月</b>${isCurrent ? '<small>本月</small>' : ''}
      </button>`;
    }).join('');
  }

  function mountInteractiveCalendar(host, options) {
    const today = todayIso();
    const minIso = options.min || '2000-01-01';
    const maxIso = options.max || '2100-12-31';
    const initial = parseDateParts(options.value, today);
    const state = {
      selected: options.value ? initial.iso : '',
      viewYear: initial.year,
      viewMonth: initial.month,
      mode: 'day' // 'day' | 'month'
    };

    function render() {
      const atToday = state.selected === today && state.viewYear === Number(today.slice(0, 4)) && state.viewMonth === Number(today.slice(5, 7)) && state.mode === 'day';
      const todayDisabled = atToday || today < minIso || today > maxIso;

      if (state.mode === 'month') {
        const prevDisabled = state.viewYear <= 2000;
        const nextDisabled = state.viewYear >= 2100;
        const selectedMonth = state.selected ? state.selected.slice(0, 7) : `${state.viewYear}-${pad2(state.viewMonth)}`;
        host.innerHTML = `<div class="t2-calendar-picker">
          <div class="t2-cal-bar">
            <div class="t2-cal-stepper">
              <button type="button" class="t2-cal-nav is-prev" data-cal-year-step="-1" aria-label="上一年"${prevDisabled ? ' disabled' : ''}>${chevronSvg()}</button>
              <button type="button" class="t2-cal-title-btn" data-cal-toggle-mode aria-expanded="true">${state.viewYear}年${chevronSvg('t2-cal-title-caret')}</button>
              <button type="button" class="t2-cal-nav" data-cal-year-step="1" aria-label="下一年"${nextDisabled ? ' disabled' : ''}>${chevronSvg()}</button>
            </div>
            <button type="button" class="t2-cal-jump" data-cal-today="${today}"${todayDisabled ? ' disabled' : ''}>回到今天</button>
          </div>
          <div class="t2-ym-cells">${buildMonthCells(state.viewYear, selectedMonth, today.slice(0, 7))}</div>
        </div>`;
        return;
      }

      const prevDisabled = state.viewYear <= 2000 && state.viewMonth <= 1;
      const nextDisabled = state.viewYear >= 2100 && state.viewMonth >= 12;
      const weekdaysHtml = WEEKDAYS.map((w, i) => `<span class="${i === 0 || i === 6 ? 'is-weekend' : ''}">${w}</span>`).join('');
      const clearFooter = options.allowClear && state.selected
        ? `<div class="t2-picker-actions is-single"><button type="button" data-cal-clear>清除日期</button></div>`
        : '';

      host.innerHTML = `<div class="t2-calendar-picker">
        <div class="t2-cal-bar">
          <div class="t2-cal-stepper">
            <button type="button" class="t2-cal-nav is-prev" data-cal-step="-1" aria-label="上个月"${prevDisabled ? ' disabled' : ''}>${chevronSvg()}</button>
            <button type="button" class="t2-cal-title-btn" data-cal-toggle-mode aria-expanded="false" aria-label="快速切换年月">${state.viewYear}年${state.viewMonth}月${chevronSvg('t2-cal-title-caret')}</button>
            <button type="button" class="t2-cal-nav" data-cal-step="1" aria-label="下个月"${nextDisabled ? ' disabled' : ''}>${chevronSvg()}</button>
          </div>
          <button type="button" class="t2-cal-jump" data-cal-today="${today}"${todayDisabled ? ' disabled' : ''}>${atToday ? '已在今天' : '回到今天'}</button>
        </div>
        <div class="t2-cal-weekdays" aria-hidden="true">${weekdaysHtml}</div>
        <div class="t2-cal-days">${buildCalendarCells(state.viewYear, state.viewMonth, state.selected, today, minIso, maxIso)}</div>
        ${clearFooter}
      </div>`;
    }

    render();

    host.onclick = event => {
      const toggle = event.target.closest('[data-cal-toggle-mode]');
      if (toggle) {
        state.mode = state.mode === 'day' ? 'month' : 'day';
        render();
        return;
      }
      const yearStep = event.target.closest('[data-cal-year-step]');
      if (yearStep) {
        state.viewYear = Math.max(2000, Math.min(2100, state.viewYear + Number(yearStep.dataset.calYearStep)));
        render();
        return;
      }
      const ymBtn = event.target.closest('[data-ym-month]');
      if (ymBtn) {
        window.LedgerHaptics?.tick?.();
        const parts = parseMonthParts(ymBtn.dataset.ymMonth);
        state.viewYear = parts.year;
        state.viewMonth = parts.month;
        state.mode = 'day';
        render();
        return;
      }
      const monthStep = event.target.closest('[data-cal-step]');
      if (monthStep) {
        const moved = (state.viewYear - 2000) * 12 + (state.viewMonth - 1) + Number(monthStep.dataset.calStep);
        const clamped = Math.max(0, Math.min(100 * 12 + 11, moved));
        state.viewYear = 2000 + Math.floor(clamped / 12);
        state.viewMonth = (clamped % 12) + 1;
        render();
        return;
      }
      const clearBtn = event.target.closest('[data-cal-clear]');
      if (clearBtn) {
        options.onSelect('');
        return;
      }
      const dateBtn = event.target.closest('[data-cal-date], [data-cal-today]');
      if (dateBtn && !dateBtn.disabled) {
        window.LedgerHaptics?.tick?.();
        const picked = dateBtn.dataset.calDate || dateBtn.dataset.calToday;
        state.selected = picked;
        const parts = parseDateParts(picked);
        state.viewYear = parts.year;
        state.viewMonth = parts.month;
        if (options.stayOpen) {
          render();
          options.onSelect(picked);
        } else {
          options.onSelect(picked);
        }
      }
    };
  }

  function openDatePicker(input, trigger) {
    const allowClear = !input.required && input.id === 'goal-date';
    openDialog(resolveFieldTitle(input), 'date', '<div></div>', trigger, container => {
      mountInteractiveCalendar(container.firstElementChild, {
        value: input.value,
        min: input.dataset.t2Min || '2000-01-01',
        max: input.dataset.t2Max || '2100-12-31',
        allowClear,
        onSelect(iso) {
          commitControlValue(input, iso);
          closeDialog(true);
        }
      });
    });
  }

  function shiftMonthIso(ym, delta) {
    const [y, m] = String(ym || currentMonthIso()).split('-').map(Number);
    const moved = Math.max(0, Math.min(1211, (y - 2000) * 12 + ((m || 1) - 1) + delta));
    return `${2000 + Math.floor(moved / 12)}-${pad2((moved % 12) + 1)}`;
  }

  function detectInstallmentPeriods(input) {
    const scope = input.form || input.closest('section, dialog, .sheet-content') || document;
    const periodEl = scope.querySelector('#payment-periods, #goal-installment-periods, [name="periods"]');
    const n = Number(periodEl?.value || 0);
    return Number.isFinite(n) && n >= 2 && n <= 360 ? Math.round(n) : 0;
  }

  function openMonthFieldPicker(input, trigger) {
    const currentMonth = currentMonthIso();
    const minYm = (input.dataset.t2Min || '2000-01').slice(0, 7);
    const maxYm = (input.dataset.t2Max || '2100-12').slice(0, 7);
    const initial = parseMonthParts(input.value, currentMonth);
    const nextMonth = shiftMonthIso(currentMonth, 1);
    const nextJan = `${Math.min(2100, Number(currentMonth.slice(0, 4)) + 1)}-01`;
    const isStartField = /start|首期/i.test(`${input.id} ${input.name || ''} ${resolveFieldTitle(input)}`);
    const periods = detectInstallmentPeriods(input);
    const state = { selected: initial.iso, viewYear: initial.year };

    openDialog(resolveFieldTitle(input), 'month', '<div></div>', trigger, container => {
      const host = container.firstElementChild;

      function inBounds(ym) {
        return (!minYm || ym >= minYm) && (!maxYm || ym <= maxYm);
      }

      function render() {
        const nextMonthNum = Number(nextMonth.slice(5, 7));
        const presets = [
          { ym: currentMonth, label: '本月' },
          { ym: nextMonth, label: `下月 · ${nextMonthNum}月` },
          { ym: nextJan, label: '明年1月' },
        ].filter(p => inBounds(p.ym));

        const cellsHtml = Array.from({ length: 12 }, (_, idx) => {
          const m = idx + 1;
          const iso = `${state.viewYear}-${pad2(m)}`;
          const disabled = !inBounds(iso);
          const isSelected = iso === state.selected;
          const isCurrent = iso === currentMonth;
          const subTag = isSelected
            ? `<small>${isStartField ? '首期' : '已选'}</small>`
            : (isCurrent ? '<small>当月</small>' : '');
          return `<button type="button" class="t2-ym-cell${isSelected ? ' is-selected' : ''}${isCurrent ? ' is-current' : ''}" data-ym-month="${iso}" aria-pressed="${isSelected}"${disabled ? ' disabled' : ''}${isSelected ? ' data-autofocus' : ''}>
            <b>${m}月</b>${subTag}
          </button>`;
        }).join('');

        let footLeft = '';
        if (periods >= 2 && state.selected) {
          const endIso = shiftMonthIso(state.selected, periods - 1);
          footLeft = `预计末期结清：<b>${endIso.slice(0, 4)}年${Number(endIso.slice(5, 7))}月</b>（共 ${periods} 期）`;
        } else if (state.selected) {
          footLeft = `当前已选：<b>${state.selected.slice(0, 4)}年${Number(state.selected.slice(5, 7))}月</b>`;
        } else {
          footLeft = '点按月份快速填入';
        }

        host.innerHTML = `<div class="t2-month-almanac">
          <div class="t2-ma-subbar">
            <div class="t2-ma-stepper">
              <button type="button" class="t2-ma-step" data-m-year="-1" aria-label="上一年"${state.viewYear <= 2000 ? ' disabled' : ''}>‹</button>
              <span class="t2-ma-year" role="status" aria-live="polite">${state.viewYear}年</span>
              <button type="button" class="t2-ma-step" data-m-year="1" aria-label="下一年"${state.viewYear >= 2100 ? ' disabled' : ''}>›</button>
            </div>
            <div class="t2-ma-presets" role="group" aria-label="快捷月份">
              ${presets.map(p => `<button type="button" class="t2-ma-chip${state.selected === p.ym ? ' is-active' : ''}" data-ym-month="${p.ym}">${p.label}</button>`).join('')}
            </div>
          </div>
          <div class="t2-ym-cells is-almanac-form">${cellsHtml}</div>
          <div class="t2-ma-foot">
            <span class="t2-ma-foot-meta">${footLeft}</span>
            <span class="t2-ma-foot-hint">点按即选</span>
          </div>
        </div>`;
      }

      render();
      host.onclick = event => {
        const step = event.target.closest('[data-m-year]');
        if (step && !step.disabled) {
          window.LedgerHaptics?.step?.();
          state.viewYear = Math.max(2000, Math.min(2100, state.viewYear + Number(step.dataset.mYear)));
          render();
          return;
        }
        const pick = event.target.closest('[data-ym-month]');
        if (pick && !pick.disabled) {
          window.LedgerHaptics?.confirm?.();
          const val = pick.dataset.ymMonth;
          commitControlValue(input, val);
          closeDialog(true);
        }
      };
    });
  }

  /* ---------- Picker View 5: 24-Hour Time Wheel & Date-Time Picker ---------- */
  function buildTimeWheelsMarkup(hour, minute, showPresets, showHero = true) {
    const currentText = `${pad2(hour)}:${pad2(minute)}`;
    const heroHtml = showHero
      ? `<div class="t2-time-hero">
          <div class="t2-time-readout">
            <span class="t2-time-period" data-time-period>${timePeriodLabel(hour)}</span>
            <strong class="t2-time-digits"><span data-time-h>${pad2(hour)}</span><span class="t2-time-colon">:</span><span data-time-m>${pad2(minute)}</span></strong>
          </div>
          <span class="t2-time-hint">24 小时制</span>
        </div>`
      : '';
    const presetsHtml = showPresets
      ? `<div class="t2-time-presets" role="group" aria-label="常用时间">${TIME_PRESETS.map(p =>
          `<button type="button" class="t2-preset-chip${p === currentText ? ' is-active' : ''}" data-time-preset="${p}">${p}</button>`
        ).join('')}</div>`
      : '';

    const hoursHtml = Array.from({ length: 24 }, (_, h) =>
      `<button type="button" class="t2-wheel-item${h === hour ? ' is-selected' : ''}" data-wheel-hour="${h}">${pad2(h)}</button>`
    ).join('');

    const minutesHtml = Array.from({ length: 60 }, (_, m) =>
      `<button type="button" class="t2-wheel-item${m === minute ? ' is-selected' : ''}" data-wheel-minute="${m}">${pad2(m)}</button>`
    ).join('');

    return `${heroHtml}
      ${presetsHtml}
      <div class="t2-time-wheels">
        <div class="t2-wheel-col">
          <span class="t2-wheel-label">时（24h）</span>
          <div class="t2-wheel-stage">
            <div class="t2-wheel-lens" aria-hidden="true"></div>
            <div class="t2-wheel-scroller" data-scroller="hour" role="listbox" aria-label="小时">${hoursHtml}</div>
          </div>
        </div>
        <div class="t2-wheel-col">
          <span class="t2-wheel-label">分</span>
          <div class="t2-wheel-stage">
            <div class="t2-wheel-lens" aria-hidden="true"></div>
            <div class="t2-wheel-scroller" data-scroller="minute" role="listbox" aria-label="分钟">${minutesHtml}</div>
          </div>
        </div>
      </div>`;
  }

  function bindTimeWheels(root, state, onChange) {
    const hourScroller = root.querySelector('[data-scroller="hour"]');
    const minScroller = root.querySelector('[data-scroller="minute"]');
    const periodEl = root.querySelector('[data-time-period]');
    const hEl = root.querySelector('[data-time-h]');
    const mEl = root.querySelector('[data-time-m]');

    function syncReadout() {
      const formatted = `${pad2(state.hour)}:${pad2(state.minute)}`;
      if (periodEl) periodEl.textContent = timePeriodLabel(state.hour);
      if (hEl) hEl.textContent = pad2(state.hour);
      if (mEl) mEl.textContent = pad2(state.minute);

      hourScroller?.querySelectorAll('[data-wheel-hour]').forEach(btn => {
        btn.classList.toggle('is-selected', Number(btn.dataset.wheelHour) === state.hour);
      });
      minScroller?.querySelectorAll('[data-wheel-minute]').forEach(btn => {
        btn.classList.toggle('is-selected', Number(btn.dataset.wheelMinute) === state.minute);
      });
      root.querySelectorAll('[data-time-preset]').forEach(chip => {
        chip.classList.toggle('is-active', chip.dataset.timePreset === formatted);
      });
      onChange?.(formatted);
    }

    function scrollWheelTo(scroller, index, smooth) {
      if (!scroller) return;
      const items = scroller.children;
      const first = items[0];
      const target = items[index];
      const top = first && target ? target.offsetTop - first.offsetTop : index * 40;
      scroller._programmaticUntil = Date.now() + (smooth && !reduced() ? 260 : 60);
      scroller.scrollTo({ top, behavior: smooth && !reduced() ? 'smooth' : 'auto' });
    }

    function nearestWheelIndex(scroller, maxVal) {
      const items = scroller.children;
      const first = items[0];
      if (!first) return 0;
      const base = first.offsetTop;
      const top = scroller.scrollTop;
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < items.length && i <= maxVal; i++) {
        const dist = Math.abs((items[i].offsetTop - base) - top);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }
      return bestIdx;
    }

    function attachScroll(scroller, maxVal, applyIndex) {
      if (!scroller) return;
      let timer = 0;
      let lastTickIdx = nearestWheelIndex(scroller, maxVal);
      scroller.addEventListener('scroll', () => {
        if (Date.now() < (scroller._programmaticUntil || 0)) return;
        const curIdx = nearestWheelIndex(scroller, maxVal);
        if (curIdx !== lastTickIdx) {
          lastTickIdx = curIdx;
          window.LedgerHaptics?.tick?.();
        }
        clearTimeout(timer);
        timer = setTimeout(() => {
          const idx = nearestWheelIndex(scroller, maxVal);
          lastTickIdx = idx;
          applyIndex(idx);
          syncReadout();
        }, 45);
      }, { passive: true });
    }

    attachScroll(hourScroller, 23, idx => { state.hour = idx; });
    attachScroll(minScroller, 59, idx => { state.minute = idx; });

    root.addEventListener('click', event => {
      const preset = event.target.closest('[data-time-preset]');
      if (preset) {
        window.LedgerHaptics?.tick?.();
        const parsed = parseTimeParts(preset.dataset.timePreset);
        state.hour = parsed.hour;
        state.minute = parsed.minute;
        syncReadout();
        scrollWheelTo(hourScroller, state.hour, true);
        scrollWheelTo(minScroller, state.minute, true);
        return;
      }
      const hBtn = event.target.closest('[data-wheel-hour]');
      if (hBtn) {
        window.LedgerHaptics?.tick?.();
        state.hour = Number(hBtn.dataset.wheelHour);
        syncReadout();
        scrollWheelTo(hourScroller, state.hour, true);
        return;
      }
      const mBtn = event.target.closest('[data-wheel-minute]');
      if (mBtn) {
        window.LedgerHaptics?.tick?.();
        state.minute = Number(mBtn.dataset.wheelMinute);
        syncReadout();
        scrollWheelTo(minScroller, state.minute, true);
      }
    });

    const alignInitial = () => {
      scrollWheelTo(hourScroller, state.hour, false);
      scrollWheelTo(minScroller, state.minute, false);
    };
    alignInitial();
    requestAnimationFrame(alignInitial);
  }

  function openTimePicker(input, trigger) {
    const parsed = parseTimeParts(input.value, '09:00');
    const state = { hour: parsed.hour, minute: parsed.minute };
    const html = `<div class="t2-time-picker">
      ${buildTimeWheelsMarkup(state.hour, state.minute, true)}
      <div class="t2-picker-actions">
        <button type="button" data-time-cancel>取消</button>
        <button type="button" class="t2-btn-primary" data-time-confirm data-autofocus>确定</button>
      </div>
    </div>`;

    openDialog(resolveFieldTitle(input), 'time', html, trigger, container => {
      bindTimeWheels(container, state);
      container.querySelector('[data-time-cancel]').onclick = () => closeDialog(true);
      container.querySelector('[data-time-confirm]').onclick = () => {
        commitControlValue(input, `${pad2(state.hour)}:${pad2(state.minute)}`);
        closeDialog(true);
      };
    });
  }

  function mountDateTimePicker(host, initialValue, actionsHtml, onUpdate, onCancel, onConfirm) {
    const parsed = parseDateTimeParts(initialValue);
    const state = {
      tab: 'date',
      dateIso: parsed.date.iso,
      hour: parsed.time.hour,
      minute: parsed.time.minute
    };
    const combined = () => `${state.dateIso}T${pad2(state.hour)}:${pad2(state.minute)}`;

    function render() {
      const timeText = `${pad2(state.hour)}:${pad2(state.minute)}`;
      host.innerHTML = `<div class="t2-datetime-picker">
        <div class="t2-dt-tabs" role="tablist" aria-label="日期与时间切换">
          <button type="button" class="t2-dt-tab" role="tab" data-dt-tab="date" aria-selected="${state.tab === 'date'}">${state.dateIso}</button>
          <button type="button" class="t2-dt-tab" role="tab" data-dt-tab="time" aria-selected="${state.tab === 'time'}">${timePeriodLabel(state.hour)} ${timeText}</button>
        </div>
        <div data-dt-stage></div>
        ${actionsHtml}
      </div>`;

      const stage = host.querySelector('[data-dt-stage]');
      if (state.tab === 'date') {
        mountInteractiveCalendar(stage, {
          value: state.dateIso,
          min: '2000-01-01',
          max: '2100-12-31',
          stayOpen: true,
          onSelect(iso) {
            state.dateIso = iso;
            state.tab = 'time';
            onUpdate?.(combined());
            render();
          }
        });
      } else {
        stage.innerHTML = `<div class="t2-time-picker">${buildTimeWheelsMarkup(state.hour, state.minute, true, false)}</div>`;
        bindTimeWheels(stage, state, text => {
          const timeTab = host.querySelector('[data-dt-tab="time"]');
          if (timeTab) timeTab.textContent = `${timePeriodLabel(state.hour)} ${text}`;
          onUpdate?.(combined());
        });
      }

      host.querySelectorAll('[data-dt-tab]').forEach(tabBtn => {
        tabBtn.onclick = () => {
          if (state.tab === tabBtn.dataset.dtTab) return;
          state.tab = tabBtn.dataset.dtTab;
          render();
        };
      });

      const cancelBtn = host.querySelector('[data-dt-cancel]');
      if (cancelBtn) cancelBtn.onclick = () => onCancel?.();
      const confirmBtn = host.querySelector('[data-dt-confirm]');
      if (confirmBtn) confirmBtn.onclick = () => onConfirm?.(combined());
    }

    onUpdate?.(combined());
    render();
  }

  function openDateTimeFieldPicker(input, trigger) {
    openDialog(resolveFieldTitle(input), 'date', '<div></div>', trigger, container => {
      mountDateTimePicker(
        container.firstElementChild,
        input.value,
        `<div class="t2-picker-actions">
          <button type="button" data-dt-cancel>取消</button>
          <button type="button" class="t2-btn-primary" data-dt-confirm>确定</button>
        </div>`,
        null,
        () => closeDialog(true),
        iso => {
          commitControlValue(input, iso);
          closeDialog(true);
        }
      );
    });
  }

  /* Inline Date-Time sheet for LedgerThemes.picker("transaction-time") inside #sheet */
  function renderSheetDateTime(value) {
    const parsed = parseDateTimeParts(value);
    const normalized = `${parsed.date.iso}T${parsed.time.text}`;
    queueMicrotask(() => {
      const sheetHost = document.querySelector('#sheet .t2-datetime-sheet');
      const hiddenInput = document.getElementById('time-picker');
      if (!sheetHost || !hiddenInput || sheetHost._t2Mounted) return;
      sheetHost._t2Mounted = true;
      mountDateTimePicker(
        sheetHost.querySelector('[data-sheet-dt-mount]'),
        normalized,
        '',
        nextVal => { hiddenInput.value = nextVal; }
      );
    });
    return `<div class="t2-datetime-sheet">
      <input id="time-picker" type="hidden" value="${esc(normalized)}"/>
      <div data-sheet-dt-mount></div>
      <div class="t2-picker-actions">
        <button type="button" onclick="closeSheet()">取消</button>
        <button type="button" class="t2-btn-primary" id="time-apply">确定</button>
      </div>
    </div>`;
  }

  /* ---------- Dispatch Field Activation ---------- */
  function openPickerFor(control, kind, trigger) {
    if (!isThemeTwo() || control.disabled) return;
    if (control instanceof HTMLSelectElement) {
      if (control.id === 'payment-remind-days') {
        openLeadDaysPicker(control, trigger);
      } else if (control.id === 'payment-day' || control.id === 'goal-installment-day' || control.id === 'cc-statement-day' || (control.id === 'cc-due-day' && control.dataset.dueMode !== 'DAYS_AFTER')) {
        openDayOfMonthPicker(control, trigger);
      } else {
        openSelectListPicker(control, trigger);
      }
      return;
    }
    if (kind === 'date') openDatePicker(control, trigger);
    else if (kind === 'month') openMonthFieldPicker(control, trigger);
    else if (kind === 'time') openTimePicker(control, trigger);
    else if (kind === 'datetime-local') openDateTimeFieldPicker(control, trigger);
  }

  /* ---------- Enhance Native <select> & <input type="date|time|month|datetime-local"> ---------- */
  function triggerClassesFor(control) {
    if (control.closest('.wish-date, .wish-account')) return 't2-picker-trigger is-overlay';
    if (control.closest('.wish-installment-fields')) return 't2-picker-trigger is-inline is-installment';
    if (control.closest('.account-bank-choice')) return 't2-picker-trigger is-inline is-bank';
    if (control.closest('.account-fx-currency-wrap')) return 't2-picker-trigger is-inline is-fx';
    if (control.closest('.wish-end-target')) return 't2-picker-trigger is-inline is-end-target';
    if (control.closest('.wish-flow-field')) return 't2-picker-trigger is-inline is-flow';
    if (control.classList.contains('month-input') || control.classList.contains('support-select')) return 't2-picker-trigger is-inline is-box';
    return 't2-picker-trigger is-inline is-installment';
  }

  function enhanceControl(control) {
    if (!isThemeTwo() || enhanced.has(control)) return;
    if (control.closest('#backup-center')) return;
    if (control.id === 'month-picker' || control.id === 'stats-year-picker' || control.id === 'time-picker') return;

    let kind = 'select';
    if (control instanceof HTMLInputElement) {
      kind = control.dataset.t2PickerKind || control.getAttribute('type');
      if (!['date', 'time', 'month', 'datetime-local'].includes(kind)) return;
      control.dataset.t2PickerKind = kind;
      control.dataset.t2Min = control.getAttribute('min') || '';
      control.dataset.t2Max = control.getAttribute('max') || '';
      const rawAttr = control.getAttribute('value') ?? '';
      const liveVal = control.value;
      control.type = 'text';
      control.defaultValue = rawAttr;
      if (liveVal) control.value = liveVal;
      control.readOnly = true;
      control.inputMode = 'none';
    } else if (!(control instanceof HTMLSelectElement)) {
      return;
    }

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = triggerClassesFor(control);
    trigger.setAttribute('aria-haspopup', 'dialog');

    const isOverlay = trigger.classList.contains('is-overlay');
    let textSpan = null;
    if (!isOverlay) {
      textSpan = document.createElement('span');
      textSpan.className = 't2-picker-text';
      const iconWrap = document.createElement('span');
      iconWrap.innerHTML = chevronSvg('t2-picker-chevron');
      trigger.append(textSpan, iconWrap.firstElementChild);
    }

    // Insert trigger BEFORE control so <label> targets the button, never the hidden native select/input.
    control.before(trigger);
    control.classList.add('t2-picker-native');
    control.tabIndex = -1;
    control.setAttribute('aria-hidden', 'true');

    const sync = () => {
      trigger.disabled = control.disabled;
      const ariaInvalid = control.getAttribute('aria-invalid');
      if (ariaInvalid === 'true') trigger.setAttribute('aria-invalid', 'true');
      else trigger.removeAttribute('aria-invalid');
      if (textSpan) {
        textSpan.textContent = formatDisplayValue(control, kind);
      }
      const ariaLabel = resolveFieldTitle(control).replace(/^选择/, '');
      const spokenValue = formatDisplayValue(control, kind);
      trigger.setAttribute('aria-label', spokenValue && spokenValue !== '请选择' ? `${ariaLabel}：${spokenValue}` : ariaLabel);
    };

    const proto = control instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const valueDesc = Object.getOwnPropertyDescriptor(proto, 'value');
    const disabledDesc = Object.getOwnPropertyDescriptor(proto, 'disabled');
    if (valueDesc?.get && valueDesc?.set) {
      Object.defineProperty(control, 'value', {
        configurable: true,
        enumerable: true,
        get() { return valueDesc.get.call(this); },
        set(next) {
          valueDesc.set.call(this, next);
          sync();
        }
      });
    }
    if (disabledDesc?.get && disabledDesc?.set) {
      Object.defineProperty(control, 'disabled', {
        configurable: true,
        enumerable: true,
        get() { return disabledDesc.get.call(this); },
        set(next) {
          disabledDesc.set.call(this, next);
          sync();
        }
      });
    }
    control.focus = opts => trigger.focus(opts);

    const observer = new MutationObserver(sync);
    observer.observe(control, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['disabled', 'aria-invalid', 'value']
    });

    const ownerForm = control.form;
    if (ownerForm && !ownerForm._t2ResetBound) {
      ownerForm._t2ResetBound = true;
      ownerForm.addEventListener('reset', () => {
        queueMicrotask(() => {
          ownerForm.querySelectorAll('.t2-picker-native').forEach(el => enhanced.get(el)?.sync());
        });
      });
    }

    if (control.id) {
      const explicitLabel = document.querySelector(`label[for="${CSS.escape(control.id)}"]`);
      if (explicitLabel && !explicitLabel._t2ForBound) {
        explicitLabel._t2ForBound = true;
        explicitLabel.addEventListener('click', event => {
          event.preventDefault();
          if (!trigger.disabled) {
            trigger.focus({ preventScroll: true });
            openPickerFor(control, kind, trigger);
          }
        });
      }
    }

    control.addEventListener('mousedown', event => event.preventDefault());
    control.addEventListener('click', event => {
      event.preventDefault();
      openPickerFor(control, kind, trigger);
    });
    trigger.addEventListener('click', event => {
      event.preventDefault();
      openPickerFor(control, kind, trigger);
    });

    enhanced.set(control, { trigger, sync });
    sync();
  }

  function scanTree(root) {
    if (!isThemeTwo() || !root?.querySelectorAll) return;
    const selector = 'select, input[type="date"], input[type="time"], input[type="month"], input[type="datetime-local"]';
    if (root.matches?.(selector)) enhanceControl(root);
    root.querySelectorAll(selector).forEach(enhanceControl);
  }

  function boot() {
    if (booted || !isThemeTwo() || !document.body) return;
    booted = true;
    scanTree(document.body);
    const bodyObserver = new MutationObserver(mutations => {
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (node.nodeType === 1) scanTree(node);
        }
      }
    });
    bodyObserver.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    queueMicrotask(boot);
  }

  return {
    boot,
    scan: scanTree,
    renderSheetDateTime,
    isOpen: () => Boolean(dialog?.open && !closing),
    close: closeDialog,
    back() {
      if (!dialog?.open) return false;
      closeDialog(true);
      return true;
    }
  };
})();
