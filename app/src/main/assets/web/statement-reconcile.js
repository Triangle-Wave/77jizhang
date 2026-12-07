'use strict';

window.LedgerStatementReconciler = (() => {
  const RECENT_SUMMARY_KEY = 'ledger.reconcile.lastSummary.v1';
  const PAGE_BATCH_SIZE = 80;

  const esc = v => (typeof window.escapeText === 'function'
    ? window.escapeText(v)
    : String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'));

  const fmtMoney = cents => (typeof window.money === 'function'
    ? window.money(cents)
    : (Number(cents || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

  const pad2 = n => String(n).padStart(2, '0');
  const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  const fmtDateDot = ms => {
    if (!ms) return '';
    const d = new Date(Number(ms));
    return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`;
  };
  const fmtRangeCompact = (minMs, maxMs) => {
    if (!minMs || !maxMs) return '时间范围待识别';
    const a = new Date(Number(minMs));
    const b = new Date(Number(maxMs));
    const start = `${a.getFullYear()}.${pad2(a.getMonth() + 1)}.${pad2(a.getDate())}`;
    const end = a.getFullYear() === b.getFullYear()
      ? `${pad2(b.getMonth() + 1)}.${pad2(b.getDate())}`
      : `${b.getFullYear()}.${pad2(b.getMonth() + 1)}.${pad2(b.getDate())}`;
    return `${start}–${end}`;
  };
  const fmtDateTime = ms => {
    if (!ms) return '';
    const d = new Date(Number(ms));
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  };
  const fmtTimeOnly = ms => {
    if (!ms) return '';
    const d = new Date(Number(ms));
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  };
  const fmtDayGroupKey = ms => {
    const d = new Date(Number(ms || Date.now()));
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  };
  const fmtDayGroupTitle = ms => {
    const d = new Date(Number(ms || Date.now()));
    const nowY = new Date().getFullYear();
    const prefix = d.getFullYear() !== nowY ? `${d.getFullYear()}年` : '';
    return {
      dateText: `${prefix}${d.getMonth() + 1}月${d.getDate()}日`,
      weekText: WEEKDAYS[d.getDay()] || '',
    };
  };

  const wechatBrandSvg = '<svg class="reconcile-brand-svg" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#07C160"/><path d="M9.2 7.2c-2.9 0-5.2 2-5.2 4.4 0 1.4.8 2.6 2 3.4l-.5 1.6 1.8-.9c.6.2 1.2.3 1.9.3.2 0 .4 0 .6-.03-.13-.43-.2-.88-.2-1.37 0-2.7 2.6-4.9 5.8-4.9.2 0 .4 0 .6.03C15.5 8.2 12.6 7.2 9.2 7.2Zm-1.7 3.1a.65.65 0 1 1 0-1.3.65.65 0 0 1 0 1.3Zm3.5 0a.65.65 0 1 1 0-1.3.65.65 0 0 1 0 1.3Zm4.4 1c-2.5 0-4.6 1.7-4.6 3.8 0 2.1 2.1 3.8 4.6 3.8.5 0 1.1-.1 1.6-.25l1.5.75-.4-1.35c1-.65 1.9-1.75 1.9-2.95 0-2.1-2.1-3.8-4.6-3.8Zm-1.5 2.7a.55.55 0 1 1 0-1.1.55.55 0 0 1 0 1.1Zm3 0a.55.55 0 1 1 0-1.1.55.55 0 0 1 0 1.1Z" fill="#fff"/></svg>';
  const alipayBrandSvg = '<svg class="reconcile-brand-svg" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#1677FF"/><path d="M18.6 15.1c-1.5-.6-3.1-1.3-4.3-2 .6-1 1.1-2.1 1.4-3.3h-3.4V8.4h4.1V7.3h-4.1V5.6h-1.7v1.7H6.8v1.1h3.8v1.4H7.4v1.1h6.5c-.2.8-.6 1.6-1.1 2.3-1.4-.5-2.9-.8-4.2-.5-1.6.3-2.6 1.4-2.5 2.7.1 1.4 1.3 2.4 3.1 2.4 1.6 0 3.1-.7 4.3-2 1.4.8 3.2 1.6 5.1 2.1v-1.8ZM9.3 16.6c-1.1 0-1.8-.5-1.8-1.3-.05-.7.5-1.3 1.5-1.5 1-.15 2.2.15 3.4.65-.9 1.3-2 2.15-3.1 2.15Z" fill="#fff"/></svg>';
  const genericBrandSvg = '<svg class="reconcile-brand-svg" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#EA5E44"/><path d="M7.5 7.5h9v9h-9z" fill="none"/><path d="M8 8.5h8M8 12h8M8 15.5h5" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>';

  let state = null;

  function nativeBridge() {
    return window.LedgerNative || (typeof native !== 'undefined' ? native : null);
  }

  function themeAssetBase() {
    if (Boolean(window.LedgerThemes?.isExtended?.()) && window.LedgerThemes?.asset) {
      return window.LedgerThemes.asset('');
    }
    return 'themes/theme-2/assets/';
  }

  function providerBrandSvg(provider, fileName = '') {
    const p = String(provider || '').toLowerCase();
    const fn = String(fileName || '').toLowerCase();
    if (p === 'wechat' || fn.includes('微信') || fn.includes('wechat')) return wechatBrandSvg;
    if (p === 'alipay' || fn.includes('支付宝') || fn.includes('alipay')) return alipayBrandSvg;
    return genericBrandSvg;
  }

  function categoryTone(category, direction) {
    if (direction === 'INCOME') return 'mint';
    switch (category) {
      case '餐饮': case '人情': return 'butter';
      case '购物': case '服饰': return 'peach';
      case '交通': case '通讯': return 'sky';
      case '医疗': case '日用': return 'mint';
      case '娱乐': case '教育': case '居住': return 'lavender';
      default: return 'peach';
    }
  }

  function resolveStickerIconId(category, direction, merchant = '', product = '') {
    const catalog = typeof ThemeTwoCategoryIconCatalog === 'object' ? ThemeTwoCategoryIconCatalog : null;
    const text = `${merchant} ${product}`.toLowerCase();
    if (text.includes('充电') || text.includes('铁塔') || text.includes('特来电')) return 'ev-charge';
    if (text.includes('咖啡') || text.includes('瑞幸') || text.includes('星巴克') || text.includes('manner')) return 'coffee';
    if (text.includes('奶茶') || text.includes('喜茶') || text.includes('霸王茶姬') || text.includes('古茗')) return 'milk-tea';
    if (text.includes('地铁') || text.includes('轨道交通') || text.includes('乘车码')) return 'metro';
    if (text.includes('滴滴') || text.includes('打车') || text.includes('出行')) return 'taxi';
    if (text.includes('高铁') || text.includes('12306') || text.includes('火车')) return 'train';
    if (text.includes('外卖') || text.includes('美团') || text.includes('饿了么')) return 'takeout';
    if (text.includes('便利店') || text.includes('超市') || text.includes('全家') || text.includes('罗森') || text.includes('山姆') || text.includes('盒马')) return 'supermarket';
    if (text.includes('红包') || text.includes('转账')) return direction === 'INCOME' ? 'gift' : 'social';
    if (catalog?.defaults) {
      const map = direction === 'INCOME' ? catalog.defaults.income : catalog.defaults.expense;
      if (map && map[category]) return map[category];
    }
    return direction === 'INCOME' ? 'other-income' : 'shopping';
  }

  function stickerImgHtml(category, direction, merchant = '', product = '', small = false) {
    const iconId = resolveStickerIconId(category, direction, merchant, product);
    const tone = categoryTone(category, direction);
    const base = themeAssetBase();
    return `<span class="reconcile-sticker is-${tone}${small ? ' is-sm' : ''}" aria-hidden="true"><img src="${esc(base)}category-icons/${esc(iconId)}.png" alt="" loading="lazy" draggable="false"/></span>`;
  }

  function cleanSubtitleText(merchant, product, note) {
    let raw = (product && product !== '/' && product !== merchant) ? product : (note && note !== '/' ? note : '');
    if (!raw) return '';
    raw = raw
      .replace(/[-—_·\s]*订单编?号[:：]?\s*[A-Za-z0-9_-]{10,}/gi, '')
      .replace(/[-—_·\s]*交易单号[:：]?\s*[A-Za-z0-9_-]{10,}/gi, '')
      .replace(/\b\d{14,}\b/g, m => `尾号${m.slice(-4)}`)
      .replace(/^[-—_·\s]+|[-—_·\s]+$/g, '')
      .trim();
    if (!raw || raw === String(merchant || '').trim()) return '';
    return raw.slice(0, 42);
  }

  function saveRecentSummary(info) {
    try {
      localStorage.setItem(RECENT_SUMMARY_KEY, JSON.stringify({ ...info, savedAt: Date.now() }));
    } catch (_) {}
  }

  function getRecentSummary() {
    if (state?.stage === 'diff' && state.data) {
      return {
        canResume: true,
        title: `未完成核对 · 待确认 ${state.missingList.length} 笔`,
        detail: String(state.data.format || ''),
      };
    }
    try {
      const raw = localStorage.getItem(RECENT_SUMMARY_KEY);
      const saved = raw ? JSON.parse(raw) : null;
      if (saved && saved.title) {
        return {
          canResume: false,
          title: String(saved.title),
          detail: String(saved.detail || ''),
          savedAt: Number(saved.savedAt || 0),
        };
      }
    } catch (_) {}
    return null;
  }

  function setHeaderAction(html, onBind) {
    if (window.ThemeTwoBackup?.setHeaderSlot) {
      window.ThemeTwoBackup.setHeaderSlot(html, onBind);
    }
  }

  function renderHost(title, html) {
    if (typeof window.showBackupForm === 'function') {
      return window.showBackupForm(title, html, 'statement-reconcile');
    }
    if (window.ThemeTwoBackup?.render) {
      return window.ThemeTwoBackup.render(title, html, 'statement-reconcile');
    }
    return null;
  }

  function resetState() {
    state = null;
    document.body?.classList.remove('view-statement-reconcile');
    setHeaderAction('');
  }

  function cancelAndBack() {
    const token = state?.token || '';
    resetState();
    try { nativeBridge()?.cancelStatementReconciliation?.(token); } catch (_) {}
    if (typeof window.showDataTools === 'function') window.showDataTools();
    else if (typeof window.closeSheet === 'function') window.closeSheet();
    return true;
  }

  function handleSubOverlayBack() {
    if (!state) return false;
    if (state.stage === 'diff') {
      if (state.editingCategoryUid) {
        const targetUid = state.editingCategoryUid;
        state.editingCategoryUid = '';
        renderDiff();
        document.querySelector(`[data-edit-cat="${CSS.escape(targetUid)}"]`)?.focus({ preventScroll: true });
        return true;
      }
      if (state.pickingBook) {
        state.pickingBook = false;
        renderDiff();
        document.getElementById('reconcile-top-book-btn')?.focus({ preventScroll: true });
        return true;
      }
    }
    if (state.stage === 'column_map') {
      if (state.editingMapCol !== null) {
        const colIdx = state.editingMapCol;
        state.editingMapCol = null;
        renderColumnMapper();
        document.querySelector(`[data-map-col="${colIdx}"]`)?.focus({ preventScroll: true });
        return true;
      }
      if (state.pickingMapBook) {
        state.pickingMapBook = false;
        renderColumnMapper();
        document.getElementById('reconcile-map-book-cycle')?.focus({ preventScroll: true });
        return true;
      }
    }
    return false;
  }

  function handleBack() {
    if (!state) return false;
    if (handleSubOverlayBack()) return true;
    if (state.stage === 'diff' && document.getElementById('backup-center')) {
      document.body?.classList.remove('view-statement-reconcile');
      setHeaderAction('');
      if (typeof window.showDataTools === 'function') window.showDataTools();
      return true;
    }
    return cancelAndBack();
  }

  function onHostSheetClosed() {
    if (!state) return;
    if (state.unlocking || state.submitting) return;
    const token = state.token || '';
    resetState();
    try { nativeBridge()?.cancelStatementReconciliation?.(token); } catch (_) {}
  }

  function resumeActive() {
    if (!state) return false;
    if (state.stage === 'diff') { renderDiff(); return true; }
    if (state.stage === 'password') { renderPassword(); return true; }
    if (state.stage === 'column_map') { renderColumnMapper(); return true; }
    return false;
  }

  function open() {
    if (resumeActive()) return;
    if (typeof window.showDataTools === 'function') window.showDataTools();
  }

  function receive(raw) {
    let data = raw;
    if (typeof raw === 'string') {
      try { data = JSON.parse(raw); } catch (_) { return; }
    }
    if (!data || typeof data !== 'object') return;

    if (data.stage === 'close') {
      resetState();
      if (document.getElementById('backup-center')?.dataset?.step === 'statement-reconcile' && typeof window.showDataTools === 'function') {
        window.showDataTools();
      }
      return;
    }

    if (data.stage === 'password') {
      const prevPinMode = state?.token === data.token ? state.pinMode : true;
      const prevShowPwd = state?.token === data.token ? state.showPassword : true;
      state = {
        stage: 'password',
        token: String(data.token || ''),
        fileName: String(data.fileName || '官方账单压缩包'),
        entryHint: data.entryHint ? String(data.entryHint) : '',
        error: data.error ? String(data.error) : '',
        pinMode: prevPinMode,
        showPassword: prevShowPwd,
        passwordValue: '',
        unlocking: false,
      };
      renderPassword();
      return;
    }

    if (data.stage === 'column_map') {
      const sug = data.suggested || {};
      const sameMapSession = state?.stage === 'column_map' && state.token === String(data.token || '');
      state = {
        stage: 'column_map',
        token: String(data.token || ''),
        data,
        headerRowIndex: sameMapSession ? state.headerRowIndex : Number(sug.headerRowIndex ?? data.headerRowIndex ?? 0),
        timeCol: sameMapSession ? state.timeCol : Number(sug.timeCol ?? 0),
        amountCol: sameMapSession ? state.amountCol : Number(sug.amountCol ?? 1),
        directionMode: sameMapSession ? state.directionMode : String(sug.directionMode || 'COLUMN'),
        directionCol: sameMapSession ? state.directionCol : Number(sug.directionCol ?? -1),
        categoryCol: sameMapSession ? state.categoryCol : Number(sug.categoryCol ?? -1),
        subCategoryCol: sameMapSession ? state.subCategoryCol : Number(sug.subCategoryCol ?? -1),
        merchantCol: sameMapSession ? state.merchantCol : Number(sug.merchantCol ?? -1),
        noteCol: sameMapSession ? state.noteCol : Number(sug.noteCol ?? -1),
        tagCol: sameMapSession ? state.tagCol : Number(sug.tagCol ?? -1),
        selectedBookUid: sameMapSession ? state.selectedBookUid : String(data.defaultBookUid || ''),
        editingMapCol: null,
        pickingMapBook: false,
        error: data.error ? String(data.error) : '',
        submitting: false,
      };
      renderColumnMapper();
      return;
    }

    if (data.stage === 'diff') {
      const sameSession = state?.stage === 'diff' && state.token === data.token;
      const missingList = Array.isArray(data.missing) ? data.missing : [];
      const refundList = Array.isArray(data.refunds) ? data.refunds : [];
      const alignedList = Array.isArray(data.aligned) ? data.aligned : [];

      const validMissingUids = new Set(missingList.map(m => m.itemUid));
      const validRefundIds = new Set(refundList.map(r => Number(r.localRecordId)));

      let selectedMissing;
      let selectedRefunds;
      let categoryOverrides;
      let subCategoryOverrides;
      let rememberMerchantMap;
      let selectedBookUid;
      let activeTab;

      if (sameSession) {
        selectedMissing = new Set([...state.selectedMissing].filter(uid => validMissingUids.has(uid)));
        selectedRefunds = new Set([...state.selectedRefunds].filter(id => validRefundIds.has(id)));
        categoryOverrides = {};
        for (const [k, v] of Object.entries(state.categoryOverrides || {})) {
          if (validMissingUids.has(k)) categoryOverrides[k] = v;
        }
        subCategoryOverrides = {};
        for (const [k, v] of Object.entries(state.subCategoryOverrides || {})) {
          if (validMissingUids.has(k)) subCategoryOverrides[k] = v;
        }
        rememberMerchantMap = { ...(state.rememberMerchantMap || {}) };
        selectedBookUid = state.selectedBookUid;
        activeTab = state.activeTab;
        if (activeTab === 'missing' && missingList.length === 0 && refundList.length > 0) activeTab = 'refunds';
        else if (activeTab === 'missing' && missingList.length === 0 && refundList.length === 0 && Number(data.alignedTotal || 0) > 0) activeTab = 'aligned';
      } else {
        selectedMissing = new Set(missingList.filter(m => m.defaultChecked).map(m => m.itemUid));
        selectedRefunds = new Set(refundList.filter(r => r.defaultChecked).map(r => Number(r.localRecordId)));
        categoryOverrides = {};
        subCategoryOverrides = {};
        rememberMerchantMap = {};
        selectedBookUid = String(data.defaultBookUid || '');
        activeTab = missingList.length > 0
          ? 'missing'
          : (refundList.length > 0 ? 'refunds' : (Number(data.alignedTotal || 0) > 0 ? 'aligned' : 'missing'));
      }

      state = {
        stage: 'diff',
        token: String(data.token || ''),
        data,
        missingList,
        refundList,
        alignedList,
        selectedMissing,
        selectedRefunds,
        categoryOverrides,
        subCategoryOverrides,
        rememberMerchantMap,
        selectedBookUid,
        activeTab,
        searchQuery: sameSession ? state.searchQuery : '',
        filterKey: sameSession ? state.filterKey : 'all',
        visibleLimit: sameSession ? state.visibleLimit : PAGE_BATCH_SIZE,
        editingCategoryUid: '',
        batchApplyMerchant: true,
        pickingBook: false,
        error: '',
        submitting: false,
      };
      renderDiff();
      return;
    }

    if (data.stage === 'done') {
      const range = data.minOccurredAt && data.maxOccurredAt
        ? `${fmtDateDot(data.minOccurredAt)} – ${fmtDateDot(data.maxOccurredAt)}`
        : '';
      saveRecentSummary({
        title: `最近对账：${data.format || '账单导入'}${range ? ` · ${range}` : ''}`,
        detail: `补齐 ${Number(data.insertedCount || 0)} 笔 · 冲销退款 ${Number(data.refundedCount || 0)} 笔 · 已对齐 ${Number(data.alignedCount || 0)} 笔`,
      });
      resetState();
      if (typeof window.refresh === 'function') window.refresh();
      renderDone(data);
      return;
    }

    if (data.stage === 'expired' || data.stage === 'error') {
      const msg = String(data.error || '对账操作未完成，请重试');
      if (data.stage === 'expired') {
        state = { stage: 'expired', error: msg, token: '' };
        renderErrorState(msg);
      } else if (state?.stage === 'diff') {
        state.submitting = false;
        state.error = msg;
        renderDiff();
      } else if (state?.stage === 'column_map') {
        state.submitting = false;
        state.error = msg;
        renderColumnMapper();
      } else {
        if (typeof window.notify === 'function') window.notify(msg);
      }
    }
  }

  /* ==================== SCREEN 02: STREAMING ZIP UNLOCK SHEET ==================== */
  function submitUnlockPassword() {
    if (!state || state.stage !== 'password' || state.passwordValue.length === 0 || state.unlocking) return;
    state.error = '';
    state.unlocking = true;
    const btn = document.getElementById('reconcile-pwd-submit');
    if (btn) btn.disabled = true;
    nativeBridge()?.unlockStatementArchive?.(state.token, state.passwordValue);
  }

  function renderPassword() {
    const s = state;
    if (!s || s.stage !== 'password') return;
    const reselectFromPassword = () => {
      cancelAndBack();
      nativeBridge()?.importBills?.();
    };
    setHeaderAction(
      '<button type="button" id="reconcile-pwd-cancel" class="import-top-pill-hit"><span class="import-top-pill-face is-ink">重选文件</span></button>',
      slot => {
        const btn = slot.querySelector('#reconcile-pwd-cancel');
        if (btn) btn.onclick = reselectFromPassword;
      },
    );
    const isPin = !!s.pinMode;
    const brandSvg = providerBrandSvg('', s.entryHint || s.fileName);

    const pinCellsHtml = isPin
      ? `<div class="reconcile-pin-dots" aria-hidden="true">${Array.from({ length: 6 }, (_, idx) => {
        const ch = s.passwordValue[idx] || '';
        const filled = idx < s.passwordValue.length;
        const isFocus = idx === s.passwordValue.length && !s.unlocking;
        return `<span class="reconcile-pin-dot${filled ? ' is-filled' : ''}${isFocus ? ' is-focus' : ''}">${filled ? (s.showPassword ? esc(ch) : '●') : (isFocus ? '<i class="reconcile-pin-caret"></i>' : '')}</span>`;
      }).join('')}</div>`
      : '';

    const numpadHtml = isPin
      ? `<div class="reconcile-numpad" role="group" aria-label="数字解压键盘">
          ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button type="button" class="reconcile-num-key" data-pin-digit="${n}">${n}</button>`).join('')}
          <button type="button" class="reconcile-num-key is-ghost" id="reconcile-paste-pin">粘贴解压码</button>
          <button type="button" class="reconcile-num-key" data-pin-digit="0">0</button>
          <button type="button" class="reconcile-num-key is-ghost" id="reconcile-backspace-pin" aria-label="退格">⌫ 退格</button>
        </div>`
      : '';

    const showInnerEntry = s.entryHint && s.entryHint !== s.fileName;
    const html = `
      <div class="reconcile-unlock-stage">
        <div class="reconcile-unlock-sheet">
          <div class="reconcile-zip-badge">
            <div class="reconcile-zip-meta">
              ${brandSvg}
              <div class="reconcile-zip-copy">
                <p class="reconcile-file-name">${esc(s.fileName)}</p>
                ${showInnerEntry ? `<p class="reconcile-file-hint">${esc(s.entryHint)}</p>` : ''}
              </div>
            </div>
          </div>

          <div class="reconcile-pwd-panel">
            <div class="reconcile-pin-input-wrap${isPin ? ' is-pin-mode' : ''}">
              ${pinCellsHtml}
              <input
                id="reconcile-password-input"
                class="reconcile-pwd-input${isPin ? ' is-pin-overlay' : ''}"
                type="${s.showPassword ? 'text' : 'password'}"
                ${isPin ? 'inputmode="none" maxlength="6" autocomplete="one-time-code" aria-label="6位数字解压码"' : 'autocomplete="off" maxlength="128" placeholder="输入压缩包解压密码"'}
                value="${esc(s.passwordValue)}"
              />
            </div>

            <div class="reconcile-pin-links">
              <button type="button" id="reconcile-toggle-pwd-vis" class="reconcile-link-hit is-muted" aria-pressed="${s.showPassword ? 'true' : 'false'}">
                <span>${s.showPassword ? '隐藏密码' : '显示密码'}</span>
              </button>
              <button type="button" id="reconcile-toggle-pwd-mode" class="reconcile-link-hit">
                <span>${isPin ? '切换字母密码 ›' : '6 位数字码 ›'}</span>
              </button>
            </div>

            ${s.error ? `<p class="reconcile-error-box" role="alert">${esc(s.error)}</p>` : ''}
            ${numpadHtml}
          </div>

          <div class="reconcile-unlock-footer is-end">
            <button type="button" id="reconcile-pwd-submit" class="reconcile-jelly-hit"${s.passwordValue.length === 0 ? ' disabled' : ''}>
              <span class="reconcile-jelly-face">确定 ›</span>
            </button>
          </div>
        </div>
      </div>`;

    const host = renderHost('输入解压码', html);
    if (!host) return;
    const input = document.getElementById('reconcile-password-input');
    const submitBtn = document.getElementById('reconcile-pwd-submit');

    const syncPinVisuals = (autoSubmitOnSix = false) => {
      let val = input.value;
      if (state.pinMode) {
        val = val.replace(/\D/g, '').slice(0, 6);
        if (input.value !== val) input.value = val;
        const dots = host.querySelectorAll('.reconcile-pin-dot');
        dots.forEach((dot, idx) => {
          const filled = idx < val.length;
          const isFocus = idx === val.length && !state.unlocking;
          dot.classList.toggle('is-filled', filled);
          dot.classList.toggle('is-focus', isFocus);
          dot.innerHTML = filled
            ? (state.showPassword ? esc(val[idx]) : '●')
            : (isFocus ? '<i class="reconcile-pin-caret"></i>' : '');
        });
      }
      state.passwordValue = val;
      state.unlocking = false;
      submitBtn.disabled = val.length === 0;
      if (autoSubmitOnSix && state.pinMode && val.length === 6) {
        submitUnlockPassword();
      }
    };

    syncPinVisuals(false);
    input.oninput = () => syncPinVisuals(false);
    input.onkeydown = e => {
      if (e.key === 'Enter' && state.passwordValue.length > 0) {
        e.preventDefault();
        submitUnlockPassword();
      }
    };

    for (const keyBtn of host.querySelectorAll('[data-pin-digit]')) {
      keyBtn.onclick = () => {
        if (!state || !state.pinMode || state.passwordValue.length >= 6) return;
        input.value = (state.passwordValue + keyBtn.dataset.pinDigit).slice(0, 6);
        syncPinVisuals(true);
      };
    }

    const backBtn = document.getElementById('reconcile-backspace-pin');
    if (backBtn) {
      backBtn.onclick = () => {
        if (!state || state.passwordValue.length === 0) return;
        input.value = state.passwordValue.slice(0, -1);
        syncPinVisuals(false);
      };
    }

    const pasteBtn = document.getElementById('reconcile-paste-pin');
    if (pasteBtn) {
      pasteBtn.onclick = async () => {
        let clipCode = '';
        try {
          const raw = nativeBridge()?.readStatementUnlockClipboard?.(state.token);
          const parsed = raw ? JSON.parse(raw) : null;
          if (parsed?.ok) {
            clipCode = state.pinMode ? String(parsed.digits6 || '') : String(parsed.text || '');
          }
        } catch (_) {}
        if (!clipCode && navigator.clipboard?.readText) {
          try {
            const webClip = String(await navigator.clipboard.readText() || '').trim();
            if (state.pinMode) {
              const m6 = webClip.match(/(?<!\d)(\d{6})(?!\d)/);
              clipCode = m6 ? m6[1] : '';
            } else {
              clipCode = webClip;
            }
          } catch (_) {}
        }
        const cleaned = state.pinMode
          ? (/^\d{6}$/.test(clipCode) ? clipCode : '')
          : String(clipCode || '').trim().slice(0, 128);
        if (!cleaned) {
          state.error = '剪贴板中未检测到独立的 6 位数字解压码，请先复制后再试';
          renderPassword();
          return;
        }
        state.error = '';
        input.value = cleaned;
        syncPinVisuals(true);
      };
    }

    document.getElementById('reconcile-toggle-pwd-vis').onclick = () => {
      state.showPassword = !state.showPassword;
      renderPassword();
    };
    document.getElementById('reconcile-toggle-pwd-mode').onclick = () => {
      state.pinMode = !state.pinMode;
      state.passwordValue = state.pinMode ? state.passwordValue.replace(/\D/g, '').slice(0, 6) : state.passwordValue;
      renderPassword();
    };
    const cancelBtn = document.getElementById('reconcile-pwd-cancel');
    if (cancelBtn) cancelBtn.onclick = reselectFromPassword;
    submitBtn.onclick = () => submitUnlockPassword();
    if (!isPin) input.focus({ preventScroll: true });
  }

  /* ==================== SCREEN 05: VISUAL SAMPLE SPREADSHEET COLUMN MAPPER ==================== */
  const ROLE_DEFS = [
    { key: 'none', label: '忽略此列', chip: '忽略 ▾', tone: 'well' },
    { key: 'timeCol', label: '交易时间 *', chip: '🕒 时间 * ▾', tone: 'peach' },
    { key: 'amountCol', label: '交易金额 *', chip: '💴 金额 * ▾', tone: 'peach' },
    { key: 'directionCol', label: '收支类型列', chip: '↕️ 收支列 ▾', tone: 'sky' },
    { key: 'merchantCol', label: '商户 / 交易对方', chip: '🏪 商户 ▾', tone: 'mint' },
    { key: 'categoryCol', label: '一级分类', chip: '📂 分类 ▾', tone: 'lav' },
    { key: 'subCategoryCol', label: '二级分类', chip: '🏷️ 子类 ▾', tone: 'lav' },
    { key: 'noteCol', label: '备注 / 商品说明', chip: '📝 备注 ▾', tone: 'butter' },
    { key: 'tagCol', label: '标签列', chip: '# 标签 ▾', tone: 'sky' },
  ];

  function roleForCol(s, colIdx) {
    for (const r of ROLE_DEFS) {
      if (r.key !== 'none' && s[r.key] === colIdx) return r;
    }
    return ROLE_DEFS[0];
  }

  function assignColRole(s, colIdx, roleKey) {
    for (const r of ROLE_DEFS) {
      if (r.key !== 'none' && s[r.key] === colIdx) s[r.key] = -1;
    }
    if (roleKey !== 'none') {
      s[roleKey] = colIdx;
      if (roleKey === 'directionCol') s.directionMode = 'COLUMN';
    }
  }

  function renderColumnMapper() {
    const s = state;
    if (!s || s.stage !== 'column_map') return;
    const d = s.data;
    const headers = Array.isArray(d.headers) ? d.headers : [];
    const sampleRows = Array.isArray(d.sampleRows) ? d.sampleRows : [];
    const books = Array.isArray(d.books) ? d.books : [{ uid: '', name: '日常账本' }];
    const currentBookName = books.find(b => String(b.uid) === String(s.selectedBookUid))?.name || '日常账本';

    setHeaderAction(
      '<button type="button" id="reconcile-remap-reselect" class="import-top-pill-hit"><span class="import-top-pill-face is-ink">重选文件</span></button>',
      slot => {
        slot.querySelector('#reconcile-remap-reselect').onclick = () => nativeBridge()?.importBills?.();
      },
    );

    const mappedCount = ROLE_DEFS.filter(r => r.key !== 'none' && s[r.key] >= 0 && s[r.key] < headers.length).length;
    const base = themeAssetBase();

    const thsHtml = headers.map((h, idx) => {
      const role = roleForCol(s, idx);
      return `
        <th>
          <button type="button" class="reconcile-col-role-hit" data-map-col="${idx}">
            <span class="reconcile-col-role-chip is-${role.tone}">${esc(role.chip)}</span>
          </button>
          <span class="reconcile-col-raw">${esc(h)}</span>
        </th>`;
    }).join('');

    const trsHtml = sampleRows.slice(0, 3).map(row => `
      <tr>
        ${headers.map((_, idx) => {
          const val = String((Array.isArray(row) ? row[idx] : '') || '').trim() || '—';
          const isAmt = idx === s.amountCol;
          return `<td${isAmt ? ' class="is-amt"' : ''}>${esc(val.slice(0, 22))}</td>`;
        }).join('')}
      </tr>`).join('');

    let roleSheetHtml = '';
    if (s.editingMapCol !== null && s.editingMapCol in headers) {
      const colIdx = s.editingMapCol;
      const curRole = roleForCol(s, colIdx);
      const exVal = sampleRows[0]?.[colIdx] || '无样例值';
      roleSheetHtml = `
        <div class="reconcile-overlay-scrim" id="reconcile-map-scrim">
          <div class="reconcile-bottom-sheet" role="dialog" aria-label="选择列用途">
            <div class="reconcile-sheet-grabber"></div>
            <div class="reconcile-sheet-head">
              <h3>「${esc(headers[colIdx])}」列</h3>
              <button type="button" id="reconcile-close-map-sheet" class="reconcile-close-hit" aria-label="关闭"><span class="reconcile-close-face">✕</span></button>
            </div>
            <div class="reconcile-role-grid">
              ${ROLE_DEFS.map(r => `
                <button type="button" class="reconcile-role-opt${r.key === curRole.key ? ' is-active' : ''}" data-pick-role="${r.key}">
                  <span>${esc(r.label)}</span>
                </button>`).join('')}
            </div>
          </div>
        </div>`;
    }

    const hasMapOverlay = s.editingMapCol !== null || s.pickingMapBook;
    const html = `
      <div class="reconcile-shell is-with-island${hasMapOverlay ? ' has-sheet-open' : ''}">
        <div class="reconcile-file-pill-card">
          <div class="reconcile-fpc-left">
            <img src="${esc(base)}category-icons/bank-card.png" alt="" width="30" height="30" draggable="false"/>
            <p class="reconcile-file-name">${esc(d.fileName || '自定义表格')}</p>
          </div>
          <span class="reconcile-badge is-sky">${Number(d.totalRows || 0)} 行</span>
        </div>

        ${s.error ? `<p class="reconcile-error-box" role="alert">${esc(s.error)}</p>` : ''}

        <div class="reconcile-white-card reconcile-sample-card">
          <div class="reconcile-table-scroll">
            <table class="reconcile-mini-table">
              <thead><tr>${thsHtml}</tr></thead>
              <tbody>${trsHtml}</tbody>
            </table>
          </div>
        </div>

        <div class="reconcile-white-card reconcile-rule-card">
          <div class="reconcile-rule-row">
            <b>收支规则</b>
            <div class="reconcile-mini-seg" role="group" aria-label="收支规则">
              ${[
                ['SIGNED_AMOUNT', '负支/正收'],
                ['COLUMN', '按类型列'],
                ['EXPENSE_ONLY', '全支出'],
                ['INCOME_ONLY', '全收入'],
              ].map(([k, label]) => `
                <button type="button" class="reconcile-mini-seg-btn" data-dir-mode="${k}" aria-pressed="${s.directionMode === k ? 'true' : 'false'}">
                  <span>${label}</span>
                </button>`).join('')}
            </div>
          </div>
          ${books.length > 1 ? `
            <div class="reconcile-rule-row">
              <b>入账账本</b>
              <button type="button" id="reconcile-map-book-cycle" class="reconcile-inline-pill-hit" aria-haspopup="dialog">
                <span class="reconcile-cat-pill">📕 ${esc(currentBookName)} ▾</span>
              </button>
            </div>` : ''}
        </div>

        <div class="reconcile-actions is-island">
          <div class="reconcile-island-meta">
            <b>已匹配 ${mappedCount} 列 · 共 ${Number(d.totalRows || 0)} 行</b>
          </div>
          <button type="button" id="reconcile-map-submit" class="reconcile-jelly-hit"${s.submitting ? ' disabled' : ''}>
            <span class="reconcile-jelly-face is-lg">下一步 ›</span>
          </button>
        </div>
      </div>
      ${roleSheetHtml}
      ${renderBookPickerOverlay(books, s.selectedBookUid, s.pickingMapBook)}`;

    const host = renderHost('匹配表格列', html);
    if (!host) return;

    for (const colBtn of host.querySelectorAll('[data-map-col]')) {
      colBtn.onclick = () => {
        s.editingMapCol = Number(colBtn.dataset.mapCol);
        renderColumnMapper();
      };
    }
    const closeSheetBtn = document.getElementById('reconcile-close-map-sheet');
    if (closeSheetBtn) closeSheetBtn.onclick = () => { s.editingMapCol = null; renderColumnMapper(); };
    const scrim = document.getElementById('reconcile-map-scrim');
    if (scrim) scrim.onclick = e => { if (e.target === scrim) { s.editingMapCol = null; renderColumnMapper(); } };

    for (const optBtn of host.querySelectorAll('[data-pick-role]')) {
      optBtn.onclick = () => {
        assignColRole(s, s.editingMapCol, optBtn.dataset.pickRole);
        s.editingMapCol = null;
        s.error = '';
        renderColumnMapper();
      };
    }

    for (const modeBtn of host.querySelectorAll('[data-dir-mode]')) {
      modeBtn.onclick = () => {
        s.directionMode = modeBtn.dataset.dirMode;
        if (s.directionMode === 'COLUMN' && s.directionCol < 0) {
          s.directionCol = headers.findIndex((_, idx) => idx !== s.timeCol && idx !== s.amountCol);
        }
        renderColumnMapper();
      };
    }

    const cycleBookBtn = document.getElementById('reconcile-map-book-cycle');
    if (cycleBookBtn && books.length > 1) {
      cycleBookBtn.onclick = () => {
        s.pickingMapBook = true;
        renderColumnMapper();
      };
    }
    const closeMapBookBtn = document.getElementById('reconcile-close-book-sheet');
    if (closeMapBookBtn) closeMapBookBtn.onclick = () => { s.pickingMapBook = false; renderColumnMapper(); };
    const mapBookScrim = document.getElementById('reconcile-book-scrim');
    if (mapBookScrim) mapBookScrim.onclick = e => { if (e.target === mapBookScrim) { s.pickingMapBook = false; renderColumnMapper(); } };
    for (const pickBookBtn of host.querySelectorAll('[data-pick-book]')) {
      pickBookBtn.onclick = () => {
        s.selectedBookUid = String(pickBookBtn.dataset.pickBook || '');
        s.pickingMapBook = false;
        renderColumnMapper();
      };
    }

    document.getElementById('reconcile-map-submit').onclick = () => {
      if (s.timeCol < 0 || s.amountCol < 0 || s.timeCol === s.amountCol) {
        s.error = '请先在样表列头指定不同的「时间 *」列与「金额 *」列';
        renderColumnMapper();
        return;
      }
      if (s.directionMode === 'COLUMN' && s.directionCol < 0) {
        s.error = '按类型列识别时，请先指定哪一列为「收支列」';
        renderColumnMapper();
        return;
      }
      s.submitting = true;
      s.error = '';
      renderColumnMapper();
      nativeBridge()?.previewMappedStatement?.(
        s.token,
        JSON.stringify({
          headerRowIndex: s.headerRowIndex,
          timeCol: s.timeCol,
          amountCol: s.amountCol,
          directionMode: s.directionMode,
          directionCol: s.directionCol,
          categoryCol: s.categoryCol,
          subCategoryCol: s.subCategoryCol,
          merchantCol: s.merchantCol,
          noteCol: s.noteCol,
          tagCol: s.tagCol,
          defaultBookUid: s.selectedBookUid || '',
        }),
      );
    };
  }

  /* ==================== SCREEN 03 & 04: STREAMING DIFF WORKBENCH ==================== */
  function effectiveCategory(s, item) {
    return s.categoryOverrides[item.itemUid] || item.suggestedCategory || '其他';
  }

  function effectiveSubCategory(s, item) {
    if (Object.prototype.hasOwnProperty.call(s.subCategoryOverrides, item.itemUid)) {
      return s.subCategoryOverrides[item.itemUid] || '';
    }
    return item.subCategory || '';
  }

  function filteredMissingItems(s) {
    const q = String(s.searchQuery || '').trim().toLowerCase();
    const fk = s.filterKey || 'all';
    return s.missingList.filter(m => {
      const cat = effectiveCategory(s, m);
      if (fk === 'suspect' && !m.suspectedLocal) return false;
      if (fk === 'pure' && m.suspectedLocal) return false;
      if (fk.startsWith('cat:') && cat !== fk.slice(4)) return false;
      if (q) {
        const amtStr = (Number(m.netCents || 0) / 100).toFixed(2);
        const hay = `${m.merchant || ''} ${m.product || ''} ${m.note || ''} ${cat} ${amtStr}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderFilterStrip() {
    const s = state;
    if (s.missingList.length === 0) return '';
    const suspectCount = s.missingList.filter(m => !!m.suspectedLocal).length;
    const catCounts = new Map();
    for (const m of s.missingList) {
      const c = effectiveCategory(s, m);
      catCounts.set(c, (catCounts.get(c) || 0) + 1);
    }
    const topCats = [...catCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);

    const chips = [
      { key: 'all', label: `全部 ${s.missingList.length}`, cls: '' },
    ];
    if (suspectCount > 0) {
      chips.push({ key: 'suspect', label: `⚠️ 疑似手记 ${suspectCount}`, cls: ' is-warn' });
    }
    for (const [cat, cnt] of topCats) {
      chips.push({ key: `cat:${cat}`, label: `${cat} ${cnt}`, cls: '' });
    }

    return `
      <div class="reconcile-filter-strip">
        <label class="reconcile-search-box" aria-label="搜索商户或金额">
          <span aria-hidden="true">🔍</span>
          <input type="search" id="reconcile-search-input" placeholder="搜商户/金额" value="${esc(s.searchQuery || '')}"/>
        </label>
        <div class="reconcile-filter-chips">
          ${chips.map(c => `
            <button type="button" class="reconcile-fchip-hit" data-filter-chip="${esc(c.key)}" aria-pressed="${s.filterKey === c.key ? 'true' : 'false'}">
              <span class="reconcile-fchip-face${c.cls}">${esc(c.label)}</span>
            </button>`).join('')}
        </div>
      </div>`;
  }

  function renderMissingResultsHtml() {
    const s = state;
    const filtered = filteredMissingItems(s);
    if (filtered.length === 0) {
      return `<div class="reconcile-empty">当前筛选条件下暂无匹配账单。</div>`;
    }

    const fullDayMap = new Map();
    for (const item of filtered) {
      const k = fmtDayGroupKey(item.occurredAt);
      let arr = fullDayMap.get(k);
      if (!arr) {
        arr = [];
        fullDayMap.set(k, arr);
      }
      arr.push(item);
    }

    const visibleItems = filtered.slice(0, s.visibleLimit);
    const remainingCount = filtered.length - visibleItems.length;

    const dayGroups = [];
    const groupMap = new Map();
    for (const item of visibleItems) {
      const key = fmtDayGroupKey(item.occurredAt);
      let g = groupMap.get(key);
      if (!g) {
        g = { key, occurredAt: item.occurredAt, items: [] };
        groupMap.set(key, g);
        dayGroups.push(g);
      }
      g.items.push(item);
    }

    const groupsHtml = dayGroups.map(group => {
      const { dateText, weekText } = fmtDayGroupTitle(group.occurredAt);
      const fullDayItems = fullDayMap.get(group.key) || group.items;
      let expSum = 0;
      let incSum = 0;
      let allDayChecked = true;
      for (const m of fullDayItems) {
        if (m.direction === 'INCOME') incSum += Number(m.netCents || 0);
        else expSum += Number(m.netCents || 0);
        if (!s.selectedMissing.has(m.itemUid)) allDayChecked = false;
      }
      const sumText = expSum > 0 && incSum > 0
        ? `净${incSum >= expSum ? '收 +' : '支 '}¥${fmtMoney(Math.abs(incSum - expSum))}`
        : (incSum > 0 ? `收 +¥${fmtMoney(incSum)}` : `支 ¥${fmtMoney(expSum)}`);

      const rowsHtml = group.items.map(m => {
        const checked = s.selectedMissing.has(m.itemUid);
        const isIncome = m.direction === 'INCOME';
        const cat = effectiveCategory(s, m);
        const subCat = effectiveSubCategory(s, m);
        const catLabel = subCat ? `${cat}·${subCat}` : cat;

        const subParts = m.timeExplicit === false ? [] : [fmtTimeOnly(m.occurredAt)];
        const cleanProd = cleanSubtitleText(m.merchant, m.product, m.note);
        if (cleanProd) subParts.push(cleanProd);
        if (m.refundedCents > 0) subParts.push(`已退¥${fmtMoney(m.refundedCents)}`);
        if (m.ruleTargetBookName) subParts.push(`规则→${m.ruleTargetBookName}`);

        const tags = [];
        if (m.autoTag) tags.push(`<span class="reconcile-tiny-tag is-lav">#${esc(m.autoTag)}</span>`);
        if (m.autoReimburse) tags.push(`<span class="reconcile-tiny-tag is-mint">待报销</span>`);

        let suspectHtml = '';
        if (m.suspectedLocal) {
          const sl = m.suspectedLocal;
          const kindTitle = sl.isReviewDraft
            ? `疑似同日待确认「${sl.localMerchant} ¥${fmtMoney(sl.localAmountCents)}」`
            : `疑似同日手工账 · ${sl.localMerchant} ¥${fmtMoney(sl.localAmountCents)}`;
          const bindBtn = sl.canBindTxId
            ? `<button type="button" class="reconcile-bind-btn" data-bind-tx="${esc(m.itemUid)}"><span class="reconcile-bind-face">关联单号</span></button>`
            : '';
          suspectHtml = `
            <div class="reconcile-suspect-bar">
              <span class="reconcile-suspect-text">${esc(kindTitle)}</span>
              ${bindBtn}
            </div>`;
        }

        return `
          <article class="reconcile-stream-row${checked ? ' is-selected' : ''}" data-missing-uid="${esc(m.itemUid)}">
            <div class="reconcile-row-main">
              <button type="button" class="reconcile-check-btn" role="checkbox" aria-checked="${checked ? 'true' : 'false'}" aria-label="选择补齐 ${esc(m.merchant)} ${fmtMoney(m.netCents)}" data-toggle-missing="${esc(m.itemUid)}">
                <span class="reconcile-check-box" aria-hidden="true">${checked ? '✓' : ''}</span>
              </button>
              ${stickerImgHtml(cat, m.direction, m.merchant, m.product)}
              <div class="reconcile-row-mid">
                <div class="reconcile-row-title-line">
                  <span class="reconcile-merchant">${esc(m.merchant)}</span>
                  ${tags.join('')}
                </div>
                ${subParts.filter(Boolean).length > 0 ? `<div class="reconcile-row-sub">${esc(subParts.filter(Boolean).join(' · '))}</div>` : ''}
              </div>
              <div class="reconcile-row-right">
                <span class="reconcile-amount${isIncome ? ' is-income' : ''}${!checked ? ' is-muted' : ''}">${isIncome ? '+' : '-'}¥${fmtMoney(m.netCents)}</span>
                <button type="button" class="reconcile-cat-chip" data-edit-cat="${esc(m.itemUid)}" aria-label="修改 ${esc(m.merchant)} 分类，当前为 ${esc(catLabel)}">
                  <span class="reconcile-cat-pill">${esc(catLabel)} ▾</span>
                </button>
              </div>
            </div>
            ${suspectHtml}
          </article>`;
      }).join('');

      return `
        <section class="reconcile-day-group">
          <div class="reconcile-day-head">
            <span><b>${esc(dateText)}</b> ${esc(weekText)}</span>
            <button type="button" class="reconcile-day-toggle-hit" data-toggle-day="${esc(group.key)}">
              <span>${esc(sumText)} · <i>${allDayChecked ? '取消' : '全选'}</i></span>
            </button>
          </div>
          <div class="reconcile-stream-card">${rowsHtml}</div>
        </section>`;
    }).join('');

    const moreBtnHtml = remainingCount > 0
      ? `<button type="button" id="reconcile-load-more" class="reconcile-more-btn">展开剩余 ${remainingCount} 笔</button>`
      : '';

    return `<div class="reconcile-groups-wrap">${groupsHtml}</div>${moreBtnHtml}`;
  }

  function renderMissingList() {
    const s = state;
    if (s.missingList.length === 0) {
      const errCount = Number(s.data.errorCount || 0);
      const usableCount = Number(s.data.alignedTotal || 0) + s.refundList.length;
      if (errCount > 0 && usableCount === 0) {
        return `<div class="reconcile-empty">当前文件未能解析出有效收支记录，请查看上方异常提示或重新导出官方账单。</div>`;
      }
      return `<div class="reconcile-empty">暂无漏记账单</div>`;
    }
    return `${renderFilterStrip()}<div id="reconcile-missing-results" class="reconcile-missing-results">${renderMissingResultsHtml()}</div>`;
  }

  function renderRefundList() {
    const s = state;
    if (s.refundList.length === 0) {
      return `<div class="reconcile-empty">暂无退款记录</div>`;
    }
    const rowsHtml = s.refundList.map(r => {
      const id = Number(r.localRecordId);
      const checked = s.selectedRefunds.has(id);
      const meta = [
        r.localCategory,
        fmtDateDot(r.localOccurredAt),
        r.localNote,
      ].filter(Boolean).join(' · ');

      return `
        <article class="reconcile-refund-item${checked ? ' is-selected' : ''}" data-refund-id="${id}">
          <div class="reconcile-rf-top">
            <div class="reconcile-rf-left">
              <button type="button" class="reconcile-check-btn" role="checkbox" aria-checked="${checked ? 'true' : 'false'}" aria-label="选择合并退款 ${esc(r.merchant)}" data-toggle-refund="${id}">
                <span class="reconcile-check-box" aria-hidden="true">${checked ? '✓' : ''}</span>
              </button>
              ${stickerImgHtml('退款', 'INCOME', r.merchant, '', true)}
              <div class="reconcile-row-mid">
                <div class="reconcile-row-title-line"><span class="reconcile-merchant">${esc(r.merchant)}</span></div>
                <div class="reconcile-row-sub">${esc(meta)}</div>
              </div>
            </div>
            <span class="reconcile-badge ${r.isFullRefund ? 'is-peach' : 'is-mint'}">${r.isFullRefund ? '全额退款冲销' : '部分退款'}</span>
          </div>
          <div class="reconcile-refund-flow">
            <span>原 ¥${fmtMoney(r.originalCents)}</span>
            <span aria-hidden="true">→</span>
            <span>退 ¥${fmtMoney(r.newRefundedCents)}</span>
            <span aria-hidden="true">→</span>
            <b class="reconcile-refund-net">${r.isFullRefund ? '实付 ¥0.00' : `实付 ¥${fmtMoney(r.newNetCents)}`}</b>
          </div>
        </article>`;
    }).join('');

    return `<div class="reconcile-stream-card is-refund-card">${rowsHtml}</div>`;
  }

  function renderAlignedList() {
    const s = state;
    const total = Number(s.data.alignedTotal || 0);
    const overflow = Number(s.data.alignedOverflow || 0);
    if (total === 0) {
      return `<div class="reconcile-empty">暂无已记账单</div>`;
    }
    const rowsHtml = s.alignedList.map(a => {
      const isIncome = a.direction === 'INCOME';
      return `
        <article class="reconcile-stream-row is-aligned">
          <div class="reconcile-row-main">
            ${stickerImgHtml(a.localCategory, a.direction, a.localMerchant || a.merchant, '', true)}
            <div class="reconcile-row-mid">
              <div class="reconcile-row-title-line">
                <span class="reconcile-merchant">${esc(a.localMerchant || a.merchant)}</span>
              </div>
              <div class="reconcile-row-sub">${esc(a.localCategory)} · ${fmtDateTime(a.occurredAt)}</div>
            </div>
            <div class="reconcile-row-right">
              <span class="reconcile-amount${isIncome ? ' is-income' : ''}">${isIncome ? '+' : '-'}¥${fmtMoney(a.amountCents)}</span>
            </div>
          </div>
        </article>`;
    }).join('');

    return `
      <div class="reconcile-stream-card">${rowsHtml}</div>
      ${overflow > 0 ? `<p class="reconcile-summary-meta" style="text-align:center;">另 ${overflow} 笔已折叠</p>` : ''}`;
  }

  function renderCategoryPickerOverlay() {
    const s = state;
    if (!s.editingCategoryUid) return '';
    const item = s.missingList.find(m => m.itemUid === s.editingCategoryUid);
    if (!item) return '';

    const cats = item.direction === 'INCOME'
      ? (s.data.incomeCategories || ['工资', '奖金', '礼物', '退款', '其他收入'])
      : (s.data.expenseCategories || ['餐饮', '交通', '购物', '娱乐', '居住', '医疗', '教育', '服饰', '日用', '通讯', '人情', '其他']);
    const currentCat = effectiveCategory(s, item);
    const currentSub = effectiveSubCategory(s, item);
    const byDir = s.data.subcategoriesByDirection;
    const subMap = (byDir && typeof byDir === 'object' && byDir[item.direction]) || s.data.subcategories || {};
    const subs = Array.isArray(subMap[currentCat]) ? subMap[currentCat] : [];

    const sameMerchantCount = item.direction === 'EXPENSE'
      ? s.missingList.filter(m => m.direction === 'EXPENSE' && m.merchant === item.merchant).length
      : 1;
    const showBatchBox = item.direction === 'EXPENSE' && (sameMerchantCount > 1 || item.canRememberMerchant);
    const base = themeAssetBase();

    return `
      <div class="reconcile-overlay-scrim" id="reconcile-cat-scrim">
        <div class="reconcile-bottom-sheet" role="dialog" aria-label="选择分类">
          <div class="reconcile-sheet-grabber"></div>
          <div class="reconcile-sheet-head">
            <h3>${esc(item.merchant)}</h3>
            <button type="button" id="reconcile-cat-back" class="reconcile-close-hit" aria-label="关闭分类选择"><span class="reconcile-close-face">✕</span></button>
          </div>

          <div class="reconcile-cat-sticker-grid" role="group" aria-label="选择分类">
            ${cats.map(cat => {
              const iconId = resolveStickerIconId(cat, item.direction, cat, '');
              const active = cat === currentCat;
              return `
                <button type="button" class="reconcile-cat-option" data-pick-cat="${esc(cat)}" aria-pressed="${active ? 'true' : 'false'}">
                  <img src="${esc(base)}category-icons/${esc(iconId)}.png" alt="" width="30" height="30" draggable="false"/>
                  <span>${esc(cat)}</span>
                </button>`;
            }).join('')}
          </div>

          ${subs.length > 0 ? `
            <div class="reconcile-subcat-bar" role="group" aria-label="选择子类">
              <span class="reconcile-subcat-label">子类</span>
              <div class="reconcile-subcat-chips">
                <button type="button" class="reconcile-fchip-hit" data-pick-subcat="" aria-pressed="${!currentSub ? 'true' : 'false'}">
                  <span class="reconcile-fchip-face">不设</span>
                </button>
                ${subs.map(sc => `
                  <button type="button" class="reconcile-fchip-hit" data-pick-subcat="${esc(sc)}" aria-pressed="${sc === currentSub ? 'true' : 'false'}">
                    <span class="reconcile-fchip-face">${esc(sc)}</span>
                  </button>`).join('')}
              </div>
            </div>` : ''}

          ${showBatchBox ? `
            <div class="reconcile-batch-rule-box">
              <div class="reconcile-batch-copy">
                <b>${sameMerchantCount > 1 ? `同步全部 ${sameMerchantCount} 笔「${esc(item.merchant)}」` : `记住「${esc(item.merchant)}」默认分类`}</b>
              </div>
              <button type="button" id="reconcile-batch-switch" class="reconcile-switch-hit" role="switch" aria-checked="${s.batchApplyMerchant ? 'true' : 'false'}" aria-label="同步应用同商户">
                <span class="reconcile-switch-track"><i class="reconcile-switch-knob"></i></span>
              </button>
            </div>` : ''}
        </div>
      </div>`;
  }

  function renderBookPickerOverlay(books, currentBookUid, open = state?.pickingBook) {
    if (!open || books.length <= 1) return '';
    return `
      <div class="reconcile-overlay-scrim" id="reconcile-book-scrim">
        <div class="reconcile-bottom-sheet" role="dialog" aria-label="选择账本">
          <div class="reconcile-sheet-grabber"></div>
          <div class="reconcile-sheet-head">
            <h3>选择账本</h3>
            <button type="button" id="reconcile-close-book-sheet" class="reconcile-close-hit" aria-label="关闭"><span class="reconcile-close-face">✕</span></button>
          </div>
          <div class="reconcile-role-grid">
            ${books.map(b => `
              <button type="button" class="reconcile-role-opt${String(b.uid) === String(currentBookUid) ? ' is-active' : ''}" data-pick-book="${esc(b.uid)}">
                <span>📕 ${esc(b.name)}</span>
              </button>`).join('')}
          </div>
        </div>
      </div>`;
  }

  function applyCategorySelection(s, item, pickedCat, pickedSub, closeAfter = true) {
    const applyBatch = s.batchApplyMerchant && item.direction === 'EXPENSE';
    const targets = applyBatch
      ? s.missingList.filter(m => m.direction === 'EXPENSE' && m.merchant === item.merchant)
      : [item];

    for (const t of targets) {
      const prevCat = effectiveCategory(s, t);
      if (pickedCat === t.suggestedCategory) delete s.categoryOverrides[t.itemUid];
      else s.categoryOverrides[t.itemUid] = pickedCat;

      if (pickedSub !== null) {
        if (pickedSub === (t.subCategory || '') && pickedCat === t.suggestedCategory) {
          delete s.subCategoryOverrides[t.itemUid];
        } else {
          s.subCategoryOverrides[t.itemUid] = pickedSub;
        }
      } else if (pickedCat !== prevCat) {
        if (t.subCategory) s.subCategoryOverrides[t.itemUid] = '';
        else delete s.subCategoryOverrides[t.itemUid];
      }
    }

    if (item.direction === 'EXPENSE' && item.canRememberMerchant) {
      if (applyBatch) {
        s.rememberMerchantMap[item.merchant] = {
          merchant: item.merchant,
          category: pickedCat,
          subCategory: effectiveSubCategory(s, item),
        };
      } else {
        delete s.rememberMerchantMap[item.merchant];
      }
    }

    if (closeAfter) s.editingCategoryUid = '';
    renderDiff();
  }

  function applyActionLabel() {
    const s = state;
    const mCount = s.missingList.filter(m => s.selectedMissing.has(m.itemUid)).length;
    const rCount = s.refundList.filter(r => s.selectedRefunds.has(Number(r.localRecordId))).length;
    if (mCount > 0 && rCount > 0) return '确认补录 ›';
    if (mCount > 0) return '确认补录 ›';
    if (rCount > 0) return '合并退款 ›';
    if (s.missingList.length === 0 && s.refundList.length === 0) {
      if (Number(s.data.errorCount || 0) > 0 && Number(s.data.alignedTotal || 0) === 0) {
        return '返回导账台';
      }
      return '完成对账 ›';
    }
    return '暂不修改 ›';
  }

  function renderDiff() {
    const s = state;
    if (!s || s.stage !== 'diff') return;

    const d = s.data;
    const books = Array.isArray(d.books) && d.books.length > 0 ? d.books : [{ uid: '', name: '日常账本' }];
    const currentBookName = books.find(b => String(b.uid) === String(s.selectedBookUid))?.name || '日常账本';

    if (books.length > 1) {
      setHeaderAction(
        `<button type="button" id="reconcile-top-book-btn" class="import-top-pill-hit" aria-label="切换入账账本，当前为${esc(currentBookName)}"><span class="import-top-pill-face">📕 ${esc(currentBookName)} ▾</span></button>`,
        slot => {
          const btn = slot.querySelector('#reconcile-top-book-btn');
          if (btn) btn.onclick = () => { s.pickingBook = true; renderDiff(); };
        },
      );
    } else {
      setHeaderAction(`<span class="import-top-pill-face" style="pointer-events:none;">📕 ${esc(currentBookName)}</span>`);
    }

    const errorCount = Number(d.errorCount || 0);
    const errorSamples = Array.isArray(d.errorSamples) ? d.errorSamples.filter(Boolean) : [];
    const rangeText = fmtRangeCompact(d.minOccurredAt, d.maxOccurredAt);

    let missingExpCents = 0;
    let missingExpCnt = 0;
    let missingIncCents = 0;
    let missingIncCnt = 0;
    let selectedExpCents = 0;
    let selectedIncCents = 0;
    let selectedMissingCnt = 0;

    for (const m of s.missingList) {
      const c = Number(m.netCents || 0);
      if (m.direction === 'INCOME') { missingIncCents += c; missingIncCnt++; }
      else { missingExpCents += c; missingExpCnt++; }
      if (s.selectedMissing.has(m.itemUid)) {
        selectedMissingCnt++;
        if (m.direction === 'INCOME') selectedIncCents += c;
        else selectedExpCents += c;
      }
    }
    const selectedRefundCnt = s.refundList.filter(r => s.selectedRefunds.has(Number(r.localRecordId))).length;
    const pureCount = s.missingList.filter(m => !m.suspectedLocal).length;

    const alignedTotal = Number(d.alignedTotal || 0);
    const skippedTotal = Number(d.skippedNeutral || 0) + Number(d.skippedUnrecordedFullRefunds || 0);
    const denom = Math.max(1, s.missingList.length + alignedTotal + skippedTotal);
    const missPct = Math.round((s.missingList.length / denom) * 100);
    const alignPct = Math.round((alignedTotal / denom) * 100);
    const skipPct = Math.max(0, 100 - missPct - alignPct);

    const parseErrHtml = errorCount > 0
      ? `<p class="reconcile-error-box" role="alert">有 ${errorCount} 行账单因格式异常跳过${errorSamples.length > 0 ? `（${esc(errorSamples.join('；'))}${errorCount > errorSamples.length ? ' 等' : ''}）` : ''}。</p>`
      : '';

    const tabContent = s.activeTab === 'missing'
      ? renderMissingList()
      : (s.activeTab === 'refunds' ? renderRefundList() : renderAlignedList());

    const islandQuickBtn = s.activeTab === 'missing' && s.missingList.length > 0
      ? (selectedMissingCnt > 0
        ? `<button type="button" id="reconcile-clear-missing" class="reconcile-inline-text-btn">清空</button>`
        : (pureCount > 0 ? `<button type="button" id="reconcile-select-pure" class="reconcile-inline-text-btn">全选</button>` : ''))
      : (s.activeTab === 'refunds' && s.refundList.length > 0
        ? `<button type="button" id="reconcile-toggle-all-refunds" class="reconcile-inline-text-btn">${selectedRefundCnt === s.refundList.length ? '清空' : '全选'}</button>`
        : '');

    const selectedRefundCents = s.refundList
      .filter(r => s.selectedRefunds.has(Number(r.localRecordId)))
      .reduce((acc, r) => acc + Math.max(0, Number(r.newRefundedCents || 0) - Number(r.previousRefundedCents || 0)), 0);

    const islandHeadline = selectedMissingCnt > 0 || s.missingList.length > 0
      ? `已选 ${selectedMissingCnt} 笔${selectedRefundCnt > 0 ? ` · 退 ${selectedRefundCnt} 笔` : ''}`
      : (selectedRefundCnt > 0 ? `已选退款 ${selectedRefundCnt} 笔` : `已对齐 ${alignedTotal} 笔`);

    const islandSubline = selectedMissingCnt > 0
      ? `支 ¥${fmtMoney(selectedExpCents)}${selectedIncCents > 0 ? ` · 收 ¥${fmtMoney(selectedIncCents)}` : ''}`
      : (selectedRefundCnt > 0 && selectedRefundCents > 0 ? `冲减 ¥${fmtMoney(selectedRefundCents)}` : '');

    const shortBrandTitle = String(d.format || '账单核对').replace(/官方账单|对账单/g, '').trim() || '账单核对';
    const hasOverlayOpen = !!(s.editingCategoryUid || s.pickingBook);
    const html = `
      <div class="reconcile-shell is-with-island${hasOverlayOpen ? ' has-sheet-open' : ''}">
        <select id="reconcile-book-select" data-skip-inline-choice="true" hidden>
          ${books.map(b => `<option value="${esc(b.uid)}"${String(b.uid) === String(s.selectedBookUid) ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}
        </select>

        <div class="reconcile-funnel-card">
          <div class="reconcile-fc-top">
            <div class="reconcile-fc-brand">
              ${providerBrandSvg(d.provider, d.fileName)}
              <span>${esc(shortBrandTitle)}</span>
            </div>
            <span class="reconcile-fc-range">${esc(rangeText)} · ${d.totalRows || 0}行</span>
          </div>
          ${!document.getElementById('backup-center') && books.length > 1 ? `
            <div style="display:flex;justify-content:flex-end;">
              <button type="button" id="reconcile-inline-book-btn" class="reconcile-inline-pill-hit" aria-label="切换入账账本，当前为${esc(currentBookName)}">
                <span class="reconcile-cat-pill">📕 ${esc(currentBookName)} ▾</span>
              </button>
            </div>` : ''}

          <div class="reconcile-fc-metrics">
            <div class="reconcile-fc-metric">
              <span>漏记支出</span>
              <b>¥${fmtMoney(missingExpCents)}<i>${missingExpCnt}笔</i></b>
            </div>
            <div class="reconcile-fc-metric">
              <span>漏记收入</span>
              <b class="is-income">+¥${fmtMoney(missingIncCents)}<i>${missingIncCnt}笔</i></b>
            </div>
          </div>

          <div class="reconcile-funnel-bar" aria-hidden="true">
            ${s.missingList.length > 0 ? `<span class="reconcile-fb-seg is-miss" style="flex:${Math.max(1, missPct)} 1 0%"></span>` : ''}
            ${alignedTotal > 0 ? `<span class="reconcile-fb-seg is-align" style="flex:${Math.max(1, alignPct)} 1 0%"></span>` : ''}
            ${skippedTotal > 0 ? `<span class="reconcile-fb-seg is-skip" style="flex:${Math.max(1, skipPct)} 1 0%"></span>` : ''}
          </div>
          <div class="reconcile-funnel-legend">
            <span><i class="reconcile-fl-dot is-miss" aria-hidden="true"></i>待补漏 ${s.missingList.length} 笔</span>
            <span><i class="reconcile-fl-dot is-align" aria-hidden="true"></i>已对齐 ${alignedTotal} 笔</span>
            ${skippedTotal > 0 ? `<span><i class="reconcile-fl-dot is-skip" aria-hidden="true"></i>中性/全退跳过 ${skippedTotal} 行</span>` : ''}
          </div>
        </div>

        <div class="reconcile-tabs" role="tablist" aria-label="对账分类">
          <button type="button" class="reconcile-tab" role="tab" data-reconcile-tab="missing" aria-selected="${s.activeTab === 'missing' ? 'true' : 'false'}">
            <span class="reconcile-tab-face"><span>漏记</span><i class="reconcile-tab-count">${s.missingList.length} 笔</i></span>
          </button>
          <button type="button" class="reconcile-tab" role="tab" data-reconcile-tab="refunds" aria-selected="${s.activeTab === 'refunds' ? 'true' : 'false'}">
            <span class="reconcile-tab-face"><span>退款</span><i class="reconcile-tab-count">${s.refundList.length} 笔</i></span>
          </button>
          <button type="button" class="reconcile-tab" role="tab" data-reconcile-tab="aligned" aria-selected="${s.activeTab === 'aligned' ? 'true' : 'false'}">
            <span class="reconcile-tab-face"><span>已记</span><i class="reconcile-tab-count">${alignedTotal} 笔</i></span>
          </button>
        </div>

        ${parseErrHtml}
        ${s.error ? `<p class="reconcile-error-box" role="alert">${esc(s.error)}</p>` : ''}
        <div id="reconcile-tab-panel">${tabContent}</div>

        <div class="reconcile-actions is-island">
          <div class="reconcile-island-meta">
            <b><span>${esc(islandHeadline)}</span>${islandQuickBtn}</b>
            ${islandSubline ? `<span>${esc(islandSubline)}</span>` : ''}
          </div>
          <button type="button" id="reconcile-apply-btn" class="reconcile-jelly-hit"${s.submitting ? ' disabled' : ''}>
            <span class="reconcile-jelly-face is-lg">${esc(applyActionLabel())}</span>
          </button>
        </div>
      </div>
      ${renderCategoryPickerOverlay()}
      ${renderBookPickerOverlay(books, s.selectedBookUid)}`;

    const host = renderHost('账单核对', html);
    if (!host) return;

    const bookSelect = document.getElementById('reconcile-book-select');
    if (bookSelect) {
      bookSelect.onchange = () => {
        s.selectedBookUid = String(bookSelect.value || '');
        renderDiff();
      };
    }

    for (const tab of host.querySelectorAll('[data-reconcile-tab]')) {
      tab.onclick = () => {
        const next = tab.dataset.reconcileTab;
        if (next && next !== s.activeTab) {
          s.activeTab = next;
          renderDiff();
        }
      };
    }

    const bindMissingResultActions = scope => {
      if (!scope) return;
      for (const dayBtn of scope.querySelectorAll('[data-toggle-day]')) {
        dayBtn.onclick = () => {
          const dayKey = dayBtn.dataset.toggleDay;
          const dayItems = filteredMissingItems(s).filter(m => fmtDayGroupKey(m.occurredAt) === dayKey);
          const allChecked = dayItems.every(m => s.selectedMissing.has(m.itemUid));
          for (const m of dayItems) {
            if (allChecked) s.selectedMissing.delete(m.itemUid);
            else s.selectedMissing.add(m.itemUid);
          }
          renderDiff();
        };
      }

      const loadMoreBtn = scope.querySelector('#reconcile-load-more');
      if (loadMoreBtn) {
        loadMoreBtn.onclick = () => {
          s.visibleLimit += PAGE_BATCH_SIZE;
          renderDiff();
        };
      }

      for (const btn of scope.querySelectorAll('[data-toggle-missing]')) {
        btn.onclick = () => {
          const uid = btn.dataset.toggleMissing;
          if (!uid) return;
          if (s.selectedMissing.has(uid)) s.selectedMissing.delete(uid);
          else s.selectedMissing.add(uid);
          renderDiff();
        };
      }

      for (const btn of scope.querySelectorAll('[data-edit-cat]')) {
        btn.onclick = () => {
          const uid = btn.dataset.editCat;
          if (!uid) return;
          s.editingCategoryUid = uid;
          renderDiff();
        };
      }

      for (const btn of scope.querySelectorAll('[data-bind-tx]')) {
        btn.onclick = () => {
          const uid = btn.dataset.bindTx;
          if (!uid) return;
          btn.disabled = true;
          try {
            const rawRes = nativeBridge()?.bindStatementTransactionId?.(s.token, uid);
            const parsed = rawRes ? JSON.parse(rawRes) : null;
            if (!parsed?.ok) {
              s.error = parsed?.error || '绑定交易单号失败';
              renderDiff();
              return;
            }
            if (typeof window.notify === 'function') window.notify('已将官方单号绑定至原手工账并移入「已对齐」');
            receive(parsed);
          } catch (_) {
            s.error = '绑定交易单号失败，请重试';
            renderDiff();
          }
        };
      }
    };

    const searchInput = document.getElementById('reconcile-search-input');
    if (searchInput) {
      let composing = false;
      const syncSearchResults = () => {
        s.searchQuery = searchInput.value;
        s.visibleLimit = PAGE_BATCH_SIZE;
        const resultsEl = document.getElementById('reconcile-missing-results');
        if (resultsEl) {
          resultsEl.innerHTML = renderMissingResultsHtml();
          bindMissingResultActions(resultsEl);
        } else {
          renderDiff();
        }
      };
      searchInput.addEventListener('compositionstart', () => { composing = true; });
      searchInput.addEventListener('compositionend', () => {
        composing = false;
        syncSearchResults();
      });
      searchInput.addEventListener('input', e => {
        if (e.isComposing || composing) return;
        syncSearchResults();
      });
    }

    for (const chip of host.querySelectorAll('[data-filter-chip]')) {
      chip.onclick = () => {
        const key = chip.dataset.filterChip || 'all';
        s.filterKey = s.filterKey === key && key !== 'all' ? 'all' : key;
        s.visibleLimit = PAGE_BATCH_SIZE;
        renderDiff();
      };
    }

    bindMissingResultActions(host);

    const closeCatBtn = document.getElementById('reconcile-cat-back');
    if (closeCatBtn) closeCatBtn.onclick = () => { s.editingCategoryUid = ''; renderDiff(); };
    const catScrim = document.getElementById('reconcile-cat-scrim');
    if (catScrim) catScrim.onclick = e => { if (e.target === catScrim) { s.editingCategoryUid = ''; renderDiff(); } };

    const batchSwitch = document.getElementById('reconcile-batch-switch');
    if (batchSwitch) {
      batchSwitch.onclick = () => {
        s.batchApplyMerchant = !s.batchApplyMerchant;
        if (!s.batchApplyMerchant && s.editingCategoryUid) {
          const curItem = s.missingList.find(m => m.itemUid === s.editingCategoryUid);
          if (curItem?.merchant) delete s.rememberMerchantMap[curItem.merchant];
        }
        renderDiff();
      };
    }

    for (const catBtn of host.querySelectorAll('[data-pick-cat]')) {
      catBtn.onclick = () => {
        const item = s.missingList.find(m => m.itemUid === s.editingCategoryUid);
        if (!item) return;
        applyCategorySelection(s, item, catBtn.dataset.pickCat, null, true);
      };
    }

    for (const subBtn of host.querySelectorAll('[data-pick-subcat]')) {
      subBtn.onclick = () => {
        const item = s.missingList.find(m => m.itemUid === s.editingCategoryUid);
        if (!item) return;
        applyCategorySelection(s, item, effectiveCategory(s, item), subBtn.dataset.pickSubcat || '', true);
      };
    }

    const inlineBookBtn = document.getElementById('reconcile-inline-book-btn');
    if (inlineBookBtn) {
      inlineBookBtn.onclick = () => {
        s.pickingBook = true;
        renderDiff();
      };
    }
    const closeBookBtn = document.getElementById('reconcile-close-book-sheet');
    if (closeBookBtn) closeBookBtn.onclick = () => { s.pickingBook = false; renderDiff(); };
    const bookScrim = document.getElementById('reconcile-book-scrim');
    if (bookScrim) bookScrim.onclick = e => { if (e.target === bookScrim) { s.pickingBook = false; renderDiff(); } };
    for (const pickBookBtn of host.querySelectorAll('[data-pick-book]')) {
      pickBookBtn.onclick = () => {
        s.selectedBookUid = String(pickBookBtn.dataset.pickBook || '');
        s.pickingBook = false;
        renderDiff();
      };
    }

    const selectPureBtn = document.getElementById('reconcile-select-pure');
    if (selectPureBtn) {
      selectPureBtn.onclick = () => {
        s.missingList.filter(m => !m.suspectedLocal).forEach(m => s.selectedMissing.add(m.itemUid));
        renderDiff();
      };
    }

    const clearMissingBtn = document.getElementById('reconcile-clear-missing');
    if (clearMissingBtn) {
      clearMissingBtn.onclick = () => {
        s.selectedMissing.clear();
        renderDiff();
      };
    }

    for (const btn of host.querySelectorAll('[data-toggle-refund]')) {
      btn.onclick = () => {
        const id = Number(btn.dataset.toggleRefund);
        if (!Number.isFinite(id) || id <= 0) return;
        if (s.selectedRefunds.has(id)) s.selectedRefunds.delete(id);
        else s.selectedRefunds.add(id);
        renderDiff();
      };
    }

    const toggleAllRefundsBtn = document.getElementById('reconcile-toggle-all-refunds');
    if (toggleAllRefundsBtn) {
      toggleAllRefundsBtn.onclick = () => {
        const allSelected = s.refundList.every(r => s.selectedRefunds.has(Number(r.localRecordId)));
        s.selectedRefunds.clear();
        if (!allSelected) s.refundList.forEach(r => s.selectedRefunds.add(Number(r.localRecordId)));
        renderDiff();
      };
    }

    document.getElementById('reconcile-apply-btn').onclick = () => {
      const mUids = s.missingList.filter(m => s.selectedMissing.has(m.itemUid)).map(m => m.itemUid);
      const rIds = s.refundList.filter(r => s.selectedRefunds.has(Number(r.localRecordId))).map(r => Number(r.localRecordId));
      if (mUids.length === 0 && rIds.length === 0) {
        cancelAndBack();
        return;
      }
      s.submitting = true;
      s.error = '';
      renderDiff();
      nativeBridge()?.applyStatementReconciliation?.(
        s.token,
        JSON.stringify({
          defaultBookUid: s.selectedBookUid || '',
          selectedMissingUids: mUids,
          categoryOverrides: s.categoryOverrides || {},
          subCategoryOverrides: s.subCategoryOverrides || {},
          rememberMerchantRules: Object.values(s.rememberMerchantMap || {}),
          selectedRefundIds: rIds,
        }),
      );
    };
  }

  /* ==================== SCREEN 06: PERFORATED RECEIPT COMPLETION ==================== */
  function renderDone(data) {
    setHeaderAction('');
    const ins = Number(data.insertedCount || 0);
    const ref = Number(data.refundedCount || 0);
    const aligned = Number(data.alignedCount || 0);
    const skip = Number(data.skippedDuplicateCount || 0) + Number(data.skippedRefundCount || 0);

    const range = data.minOccurredAt && data.maxOccurredAt
      ? fmtRangeCompact(data.minOccurredAt, data.maxOccurredAt)
      : '';
    const bookName = data.bookName || '日常账本';
    const metaLine = [range, bookName].filter(Boolean).join(' · ');
    const base = themeAssetBase();

    const html = `
      <div class="reconcile-receipt-stage">
        <div class="reconcile-receipt-card">
          <div class="reconcile-receipt-badge">
            <img src="${esc(base)}bill-import-clay.webp" alt="" width="156" height="156" draggable="false"/>
          </div>
          <h2 class="reconcile-receipt-title">导入完成</h2>
          ${metaLine ? `<p class="reconcile-receipt-period">${esc(metaLine)}</p>` : ''}

          <div class="reconcile-perf-divider" aria-hidden="true"></div>

          <div class="reconcile-receipt-grid is-three">
            <div class="reconcile-rs-box">
              <span>新增入账</span>
              <b class="is-peach">${ins} 笔</b>
            </div>
            <div class="reconcile-rs-box">
              <span>退款更新</span>
              <b class="is-mint">${ref} 笔</b>
            </div>
            <div class="reconcile-rs-box">
              <span>跳过重复</span>
              <b>${aligned + skip} 笔</b>
            </div>
          </div>

          <div class="reconcile-receipt-actions">
            <button type="button" id="reconcile-done-back" class="reconcile-ghost-hit">
              <span class="reconcile-ghost-face">返回</span>
            </button>
            <button type="button" id="reconcile-done-ledger" class="reconcile-jelly-hit">
              <span class="reconcile-jelly-face is-lg">查看账本 ›</span>
            </button>
          </div>
        </div>
      </div>`;

    renderHost('账单核对', html);
    document.getElementById('reconcile-done-back').onclick = () => {
      if (typeof window.showDataTools === 'function') window.showDataTools();
      else if (typeof window.closeSheet === 'function') window.closeSheet();
    };
    document.getElementById('reconcile-done-ledger').onclick = () => {
      if (document.getElementById('sheet')?.open && typeof window.closeSheet === 'function') {
        window.closeSheet();
      }
      if (typeof window.go === 'function') window.go('ledger');
    };
  }

  function renderErrorState(msg) {
    setHeaderAction('');
    const html = `
      <div class="reconcile-shell">
        <p class="reconcile-error-box" role="alert">${esc(msg)}</p>
        <div class="reconcile-receipt-actions">
          <button type="button" id="reconcile-err-back" class="reconcile-ghost-hit"><span class="reconcile-ghost-face">返回</span></button>
          <button type="button" id="reconcile-err-retry" class="reconcile-jelly-hit"><span class="reconcile-jelly-face is-lg">重新选择账单 ›</span></button>
        </div>
      </div>`;
    renderHost('月末对账补漏', html);
    document.getElementById('reconcile-err-back').onclick = () => cancelAndBack();
    document.getElementById('reconcile-err-retry').onclick = () => {
      resetState();
      nativeBridge()?.importBills?.();
    };
  }

  window.LedgerLifecycle?.on?.('sheet', evt => {
    if (evt?.action === 'close' && evt.variant === 'statement-reconcile') {
      onHostSheetClosed();
    }
  });

  return {
    open,
    receive,
    handleBack,
    handleSubOverlayBack,
    cancelAndBack,
    resumeActive,
    getRecentSummary,
    isActive: () => !!state,
  };
})();
