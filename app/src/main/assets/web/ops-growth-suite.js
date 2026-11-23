'use strict';

(() => {
  const STYLE_ID = 'ops-growth-suite-style';

  const suiteState = {
    sortBy: 'amount',
    lastAutoBackup: null,
    settlementBookUid: '',
    settlementBookName: '',
    settlementMonth: '',
  };

  function getEl(id) {
    return document.getElementById(id);
  }

  function nativeBridge() {
    return window.LedgerNative || null;
  }

  function esc(value) {
    if (typeof window.escapeText === 'function') return window.escapeText(value);
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtMoney(cents) {
    if (typeof window.money === 'function') return window.money(cents);
    return (Number(cents || 0) / 100).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  function toast(msg) {
    if (typeof window.notify === 'function') window.notify(msg);
  }

  function injectStyles() {
    if (getEl(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      .backup-status-pill {
        display: inline-flex;
        align-items: center;
        padding: 3px 9px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 700;
        white-space: nowrap;
        flex: 0 0 auto;
        background: #fff1e5;
        color: #b25216;
      }
      .backup-status-pill.is-ok {
        background: #e5f6ef;
        color: #1c7c57;
      }
      .ops-auto-backup-sheet,
      .ops-aa-sheet,
      .ops-batch-sheet {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .ops-backup-warn-card {
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding: 12px 14px;
        border-radius: 16px;
        background: #fff3e6;
        border: 1px solid #f3cfa7;
        color: #7c3a0f;
        font-size: 13px;
        line-height: 1.45;
      }
      .ops-backup-status-card {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 14px;
        border-radius: 16px;
        background: var(--sheet-card-bg, #f4f7f9);
      }
      .ops-backup-status-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
        font-size: 13px;
      }
      .ops-backup-status-row strong {
        font-size: 14px;
        color: var(--ink, #1d2630);
        word-break: break-word;
      }
      #ops-ab-pick-folder {
        width: 100%;
        min-height: 44px;
        padding: 10px 14px;
        border-radius: 14px;
        border: 1px solid rgba(31, 45, 58, 0.14);
        background: #edf2f6;
        color: #263544;
        font-size: 13.5px;
        font-weight: 700;
      }
      html[data-ledger-theme="theme-2"] #ops-ab-pick-folder {
        background: #f5ede3;
        border-color: rgba(74, 56, 39, 0.16);
        color: #3a2a1e;
      }
      .merchant-rule-form {
        gap: .46rem;
      }
      .merchant-rule-form .month-input {
        width: 100%;
        max-width: 100%;
        min-width: 0;
        min-height: 40px;
        padding: 8px 10px;
        margin: 3px 0 6px;
        box-sizing: border-box;
      }
      .merchant-rule-form select.month-input {
        padding-inline-end: 28px;
        text-overflow: ellipsis;
      }
      .rule-two-col > div {
        min-width: 0;
      }
      .merchant-rule-row {
        display: flex;
        flex-direction: column;
        align-items: stretch;
        gap: 6px;
      }
      .merchant-rule-info {
        width: 100%;
        min-width: 0;
      }
      .merchant-rule-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .merchant-rule-top strong {
        font-size: .94rem;
        font-weight: 680;
        min-width: 0;
        overflow-wrap: anywhere;
      }
      #sheet:is([data-sheet-variant="merchant-rule-editor"], [data-sheet-variant="export-bills"]) > #sheet-content {
        padding-bottom: 0 !important;
      }
      #sheet:is([data-sheet-variant="merchant-rule-editor"], [data-sheet-variant="export-bills"]) .sheet-actions {
        position: sticky;
        bottom: 0;
        z-index: 3;
        margin-top: 8px;
        padding: 10px 0 max(16px, env(safe-area-inset-bottom));
        background: #f9fbfd;
        border-top: 1px solid rgba(31, 45, 58, 0.08);
      }
      html[data-ledger-theme="theme-2"] #sheet:is([data-sheet-variant="merchant-rule-editor"], [data-sheet-variant="export-bills"]) .sheet-actions {
        background: #fcf8ef;
        border-top-color: #e8dccb;
      }
      html[data-ledger-theme="theme-2"] .ops-freq-btn,
      html[data-ledger-theme="theme-2"] .rule-mode-btn {
        background: #f3ebe0;
        border-color: #e2d3be;
        color: #4a3a2d;
      }
      html[data-ledger-theme="theme-2"] .stats-merchants-sort {
        background: #efe6da;
      }
      html[data-ledger-theme="theme-2"] .stats-merchants-sort button {
        color: #6d5d50;
      }
      html[data-ledger-theme="theme-2"] .stats-merchants-sort button[aria-pressed="true"] {
        background: #fffdf9;
        color: #2c1a13;
      }
      html[data-ledger-theme="theme-2"] .stats-merchant-row {
        background: #fffdf9;
        border-color: rgba(74, 56, 39, 0.1);
      }
      html[data-ledger-theme="theme-2"] .stats-merchant-sub {
        color: #6d5d50;
      }
      html[data-ledger-theme="theme-2"] .stats-merchant-bar {
        background: #efe6da;
      }
      html[data-ledger-theme="theme-2"] #sheet :is(#ops-ab-run-now, #ops-aa-poster, #export-start, #merchant-rule-submit, .merchant-rule-add-btn, .support-new-btn.primary),
      html[data-ledger-theme="theme-2"] #ops-aa-share {
        background: linear-gradient(108deg, #b8472a, #96351d);
        color: #fff;
        box-shadow: 0 8px 18px -6px rgba(166, 63, 38, 0.36);
        text-shadow: none;
      }
      html[data-ledger-theme="theme-2"] .rule-badge {
        background: #f3eae0;
        color: #5c4636;
      }
      html[data-ledger-theme="theme-2"] .rule-badge.is-contains {
        background: #f7eadf;
        color: #8f341d;
      }
      html[data-ledger-theme="theme-2"] .rule-badge.is-tag {
        background: #edf3ec;
        color: #2b684b;
      }
      html[data-ledger-theme="theme-2"] .rule-badge.is-reimburse {
        background: #fdf0df;
        color: #9c4a14;
      }
      html[data-ledger-theme="theme-2"] .rule-badge.is-book {
        background: #f4ebe4;
        color: #6d4c36;
      }
      html[data-ledger-theme="theme-2"] .ops-aa-net.is-pos {
        color: #2b7a5e;
      }
      @media (max-width: 360px) {
        #home .book-switcher-pill,
        #ledger .book-switcher-pill {
          max-inline-size: 5.8rem;
          padding-inline: .4rem;
        }
        #home .budget-topbar,
        #home .home-topbar {
          gap: .2rem;
        }
      }
      .ops-freq-switch,
      .rule-mode-switch {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
      }
      .ops-freq-btn,
      .rule-mode-btn {
        min-height: 40px;
        border-radius: 12px;
        border: 1px solid rgba(31, 45, 58, 0.12);
        background: #f5f7f9;
        color: #344454;
        font-size: 13px;
        font-weight: 600;
        padding: 8px 10px;
      }
      .ops-freq-btn[aria-pressed="true"],
      .rule-mode-btn[aria-pressed="true"] {
        background: #e5f6ef;
        border-color: #279e84;
        color: #186b58;
      }
      html[data-ledger-theme="theme-2"] .ops-freq-btn[aria-pressed="true"],
      html[data-ledger-theme="theme-2"] .rule-mode-btn[aria-pressed="true"] {
        background: #fbf0e8;
        border-color: #a63f26;
        color: #8f341d;
      }
      html[data-ledger-theme="theme-2"] .ops-backup-status-card,
      html[data-ledger-theme="theme-2"] .ops-batch-section {
        background: #faf5ee;
        border: 1px solid rgba(74, 56, 39, 0.1);
      }
      .rule-two-col {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
      }
      @media (max-width: 340px) {
        .rule-two-col {
          grid-template-columns: 1fr;
        }
      }
      .rule-badge-list {
        display: flex;
        flex-wrap: wrap;
        gap: 5px;
        margin: 4px 0;
      }
      .rule-badge {
        display: inline-flex;
        align-items: center;
        padding: 2px 7px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 600;
        background: #eef3f6;
        color: #425466;
      }
      .rule-badge.is-contains { background: #e8f1ff; color: #2457a6; }
      .rule-badge.is-tag { background: #e6f6ef; color: #197353; }
      .rule-badge.is-reimburse { background: #fff0e5; color: #b25216; }
      .rule-badge.is-book { background: #f2ecff; color: #5b3ca6; }
      .ops-batch-section {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 12px;
        border-radius: 14px;
        background: #f4f7f9;
      }
      .ops-batch-section h3 {
        margin: 0;
        font-size: 13px;
        color: #4f6070;
      }
      .ops-batch-row {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: center;
        gap: 8px;
        width: 100%;
        box-sizing: border-box;
      }
      #sheet .ops-batch-row > .month-input,
      .ops-batch-row > .month-input {
        width: 100%;
        max-width: 100%;
        min-width: 0;
        min-height: 42px;
        box-sizing: border-box;
        margin: 0;
      }
      .ops-batch-row > button {
        flex: 0 0 auto;
        min-height: 42px;
        padding: 0 14px;
        border-radius: 12px;
        font-size: 13px;
        font-weight: 700;
        white-space: nowrap;
      }
      .ops-batch-row > button.primary {
        border: 0;
        background: #279e84;
        color: #fff;
      }
      html[data-ledger-theme="theme-2"] .ops-batch-row > button.primary {
        background: #a63f26;
        color: #fff;
      }
      .ops-batch-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .ops-batch-chip {
        padding: 6px 10px;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 600;
        border: 1px solid rgba(39, 158, 132, 0.25);
        background: #fff;
        color: #1f7460;
      }
      html[data-ledger-theme="theme-2"] .ops-batch-chip {
        border-color: rgba(166, 63, 38, 0.28);
        background: #fffdf9;
        color: #8f341d;
      }
      .ops-batch-btns {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .ops-batch-btns button {
        flex: 1 1 auto;
        min-height: 40px;
        border-radius: 12px;
        font-size: 13px;
        font-weight: 600;
        border: 1px solid rgba(31, 45, 58, 0.14);
        background: #fff;
      }
      html[data-ledger-theme="theme-2"] .ops-batch-btns button {
        border-color: #e2d3be;
        background: #fffdf9;
        color: #3a271b;
      }
      .stats-merchants-card {
        margin: 14px 0 6px;
        padding: 14px;
        border-radius: 18px;
        background: #f7fafb;
        border: 1px solid rgba(31, 45, 58, 0.08);
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      html[data-ledger-theme="theme-2"] .stats-merchants-card {
        background: #fffcf7;
        border: 1px solid rgba(74, 56, 39, 0.1);
      }
      .stats-merchants-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
      }
      .stats-merchants-title {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }
      .stats-merchants-title h3 {
        margin: 0;
        font-size: 15px;
      }
      .stats-zero-badge {
        display: inline-flex;
        align-items: center;
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 700;
        background: #e6f6ef;
        color: #1b7856;
      }
      html[data-ledger-theme="theme-2"] .stats-zero-badge {
        background: #f6eadf;
        color: #8b3b23;
      }
      .stats-merchants-sort {
        display: inline-flex;
        background: rgba(31, 45, 58, 0.06);
        border-radius: 999px;
        padding: 2px;
        gap: 2px;
      }
      .stats-merchants-sort button {
        border: 0;
        background: transparent;
        border-radius: 999px;
        padding: 5px 10px;
        font-size: 12px;
        font-weight: 600;
        color: #5c6c7c;
      }
      .stats-merchants-sort button[aria-pressed="true"] {
        background: #fff;
        color: #1e2a36;
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
      }
      .stats-merchants-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .stats-merchant-row {
        display: flex;
        flex-direction: column;
        gap: 5px;
        width: 100%;
        text-align: left;
        padding: 9px 10px;
        border-radius: 12px;
        border: 1px solid rgba(31, 45, 58, 0.06);
        background: #fff;
      }
      .stats-merchant-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .stats-merchant-name-wrap {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        flex: 1 1 auto;
      }
      .stats-merchant-name-wrap strong {
        font-size: 13.5px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .stats-latte-badge {
        flex: 0 0 auto;
        padding: 1px 6px;
        border-radius: 999px;
        font-size: 10px;
        font-weight: 700;
        background: #fff0e5;
        color: #b45115;
      }
      .stats-merchant-amt {
        flex: 0 0 auto;
        font-size: 13.5px;
        font-weight: 700;
      }
      .stats-merchant-sub {
        display: flex;
        justify-content: space-between;
        gap: 8px;
        font-size: 11.5px;
        color: #667584;
      }
      .stats-merchant-bar {
        height: 4px;
        border-radius: 999px;
        background: #e9eff3;
        overflow: hidden;
      }
      .stats-merchant-bar > span {
        display: block;
        height: 100%;
        border-radius: 999px;
        background: #279e84;
      }
      html[data-ledger-theme="theme-2"] .stats-merchant-bar > span {
        background: #b6492d;
      }
      .ops-aa-kpis {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 6px;
      }
      @media (max-width: 350px) {
        .ops-aa-kpi {
          padding: 8px 6px;
        }
        .ops-aa-kpi small {
          font-size: 10.5px;
        }
        .ops-aa-kpi strong {
          font-size: 12.5px;
        }
      }
      .ops-aa-kpi {
        padding: 10px;
        border-radius: 14px;
        background: #f4f7f9;
        display: flex;
        flex-direction: column;
        gap: 3px;
      }
      html[data-ledger-theme="theme-2"] .ops-aa-kpi {
        background: #faf5ee;
      }
      .ops-aa-kpi small {
        font-size: 11px;
        color: #657483;
      }
      .ops-aa-kpi strong {
        font-size: 14px;
      }
      .ops-aa-list {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .ops-aa-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 10px 12px;
        border-radius: 12px;
        background: #f7f9fb;
        font-size: 13px;
      }
      html[data-ledger-theme="theme-2"] .ops-aa-row {
        background: #faf5ee;
      }
      .ops-aa-net.is-pos { color: #197b56; font-weight: 700; }
      .ops-aa-net.is-neg { color: #c0422b; font-weight: 700; }
      .ops-aa-transfer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 10px 12px;
        border-radius: 12px;
        background: #e9f7f2;
        color: #145e45;
        font-size: 13px;
        font-weight: 600;
      }
      html[data-ledger-theme="theme-2"] .ops-aa-transfer {
        background: #fbf0e8;
        color: #8f341d;
      }
      .record-split-card {
        margin-top: 10px;
        padding: 10px 12px;
        border-radius: 14px;
        background: rgba(39, 158, 132, 0.07);
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      html[data-ledger-theme="theme-2"] .record-split-card {
        background: #faf3ea;
      }
      .record-split-head {
        display: flex;
        justify-content: space-between;
        align-items: center;
        font-size: 12.5px;
        font-weight: 700;
      }
      .record-split-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .record-split-chip {
        padding: 5px 10px;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 600;
        border: 1px solid rgba(31, 45, 58, 0.14);
        background: #fff;
        color: #3a4959;
      }
      .record-split-chip[aria-pressed="true"] {
        background: #279e84;
        border-color: #279e84;
        color: #fff;
      }
      html[data-ledger-theme="theme-2"] .record-split-chip[aria-pressed="true"] {
        background: #a63f26;
        border-color: #a63f26;
      }
      .support-self-check-card {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 11px 12px;
        border-radius: 14px;
        background: #fff3e5;
        border: 1px solid #f2c99b;
        margin-bottom: 10px;
      }
      .support-self-check-copy {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }
      .support-self-check-copy strong {
        font-size: 13px;
        color: #7a380c;
      }
      .support-self-check-copy small {
        font-size: 12px;
        color: #8f4e22;
        line-height: 1.4;
      }
      .support-repair-btn {
        flex: 0 0 auto;
        padding: 7px 12px;
        border-radius: 10px;
        border: 0;
        background: #c85c1b;
        color: #fff;
        font-size: 12.5px;
        font-weight: 700;
        white-space: nowrap;
      }
      .support-diag-ok {
        margin: 0 0 8px;
        padding: 8px 10px;
        border-radius: 12px;
        background: #e9f6f0;
        color: #1b6f4e;
        font-size: 12px;
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .support-faq-card {
        margin-bottom: 10px;
        padding: 10px 12px;
        border-radius: 14px;
        background: #f5f7f9;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      html[data-ledger-theme="theme-2"] .support-faq-card {
        background: #faf4eb;
        border: 1px solid #e6d8c5;
      }
      .support-faq-title {
        font-size: 12.5px;
        color: #4f5f6f;
      }
      html[data-ledger-theme="theme-2"] .support-faq-title {
        color: #6d5d50;
      }
      .support-faq-item summary {
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
        padding: 3px 0;
      }
      html[data-ledger-theme="theme-2"] .support-faq-item summary {
        color: #2c1a13;
      }
      .support-faq-item p {
        margin: 4px 0 2px;
        font-size: 12px;
        line-height: 1.45;
        color: #5c6c7c;
      }
      html[data-ledger-theme="theme-2"] .support-faq-item p {
        color: #5c4b3d;
      }
      .mr-insights-strip {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-top: 10px;
      }
      .mr-insight-pill {
        display: inline-flex;
        align-items: center;
        padding: 4px 10px;
        border-radius: 999px;
        font-size: 11.5px;
        font-weight: 600;
        background: rgba(255, 255, 255, 0.72);
        color: #5b4636;
        border: 1px solid rgba(110, 82, 58, 0.16);
      }
    `;
    document.head.appendChild(style);
  }

  // ==================== 1. SAF Auto Backup & 14-Day Offline Guard ====================
  function readAutoBackupState() {
    const bridge = nativeBridge();
    if (!bridge?.autoBackupState) return suiteState.lastAutoBackup;
    try {
      const res = JSON.parse(bridge.autoBackupState());
      if (res?.ok) {
        suiteState.lastAutoBackup = res;
        return res;
      }
    } catch (_) {}
    return suiteState.lastAutoBackup;
  }

  function formatStamp(ms) {
    if (!ms || Number(ms) <= 0) return '尚未备份';
    try {
      return localTime(Number(ms)).replace('T', ' ');
    } catch (_) {
      return new Date(Number(ms)).toLocaleString();
    }
  }

  function decorateBackupToolsSheet() {
    injectStyles();
    const state = readAutoBackupState();
    const subEl = getEl('auto-backup-row-sub');
    const pillEl = getEl('auto-backup-row-pill');
    if (!state || !subEl || !pillEl) return;
    if (state.overdueReminder) {
      pillEl.hidden = false;
      pillEl.className = 'backup-status-pill';
      pillEl.textContent = '建议备份';
      subEl.textContent = state.daysSinceLastBackup != null
        ? `已 ${state.daysSinceLastBackup} 天未备份 · 建议开启定时守护`
        : '离线建议选目录开启定时本地 ZIP 备份';
    } else if (state.enabled && state.hasFolder) {
      pillEl.hidden = false;
      pillEl.className = 'backup-status-pill is-ok';
      pillEl.textContent = state.frequency === 'DAILY' ? '每日守护中' : '每周守护中';
      subEl.textContent = `${state.folderName || '已选目录'} · 最近：${formatStamp(state.lastAnyBackupAt)}`;
    } else {
      pillEl.hidden = true;
      subEl.textContent = '定时导出完整 ZIP 至本地目录 · 滚动保留最近 5 份';
    }
  }

  function renderAutoBackupSheet(data) {
    injectStyles();
    const state = data || readAutoBackupState() || {
      enabled: false,
      frequency: 'WEEKLY',
      hasFolder: false,
      folderName: '',
      lastAutoBackupAt: 0,
      lastManualBackupAt: 0,
      lastAnyBackupAt: 0,
      lastBackupFileName: '',
      lastError: '',
      overdueReminder: false,
    };
    const freq = state.frequency === 'DAILY' ? 'DAILY' : 'WEEKLY';

    window.showSheet(
      '本地自动备份守护',
      `<div class="ops-auto-backup-sheet">
        ${state.overdueReminder ? `
          <div class="ops-backup-warn-card" role="status">
            <strong>纯离线数据安全提醒</strong>
            <span>${state.daysSinceLastBackup != null ? `距离上次本地备份已过 ${state.daysSinceLastBackup} 天。` : '尚未进行过本地 ZIP 备份。'}为防止换机或误删导致账单遗失，建议选定本地文件夹开启自动备份。</span>
          </div>
        ` : '<p class="sheet-copy">全量备份（账单、截图、资产账户、分类与心愿分期）直接写入你选择的本机目录，零云端上传，滚动保留最近 5 份。</p>'}
        <div class="ops-backup-status-card">
          <div class="ops-backup-status-row">
            <span>备份保存目录</span>
            <strong>${esc(state.hasFolder ? (state.folderName || '已授权目录') : '尚未选择目录')}</strong>
          </div>
          <div class="ops-backup-status-row">
            <span>最近自动备份</span>
            <strong>${esc(formatStamp(state.lastAutoBackupAt))}</strong>
          </div>
          ${state.lastBackupFileName ? `
            <div class="ops-backup-status-row">
              <span>最新归档文件</span>
              <small>${esc(state.lastBackupFileName)}</small>
            </div>
          ` : ''}
        </div>
        <button type="button" id="ops-ab-pick-folder">${state.hasFolder ? '更换本地备份文件夹' : '选择本地备份文件夹'}</button>
        <div class="ops-freq-switch" role="group" aria-label="自动备份频率">
          <button type="button" class="ops-freq-btn" data-ab-freq="WEEKLY" aria-pressed="${freq === 'WEEKLY'}">每周自动备份</button>
          <button type="button" class="ops-freq-btn" data-ab-freq="DAILY" aria-pressed="${freq === 'DAILY'}">每日自动备份</button>
        </div>
        <label class="merchant-rule-checkbox">
          <input type="checkbox" id="ops-ab-enabled"${state.enabled ? ' checked' : ''}/>
          <span>回到应用时按频率自动检查并写入本地备份</span>
        </label>
        ${state.lastError ? `<p class="account-field-error" role="alert">${esc(state.lastError)}</p>` : ''}
        <div class="sheet-actions">
          <button type="button" id="ops-ab-back">返回</button>
          <button type="button" class="primary" id="ops-ab-run-now"${state.hasFolder ? '' : ' disabled'}>立即生成备份</button>
        </div>
      </div>`,
      'ops-auto-backup',
    );

    const saveCfg = (nextEnabled, nextFreq) => {
      const bridge = nativeBridge();
      if (!bridge?.updateAutoBackupConfig) {
        toast('请在 Android 应用中配置自动备份');
        return;
      }
      try {
        const res = JSON.parse(bridge.updateAutoBackupConfig(JSON.stringify({ enabled: nextEnabled, frequency: nextFreq })));
        if (!res?.ok) toast(res?.error || '配置保存失败');
        else {
          suiteState.lastAutoBackup = res;
          renderAutoBackupSheet(res);
          toast('自动备份设置已保存');
        }
      } catch (_) {
        toast('配置保存失败');
      }
    };

    getEl('ops-ab-pick-folder').onclick = () => {
      const bridge = nativeBridge();
      if (!bridge?.pickAutoBackupFolder) {
        toast('请在 Android 应用中选择本地文件夹');
        return;
      }
      bridge.pickAutoBackupFolder();
    };
    getEl('sheet-content').querySelectorAll('[data-ab-freq]').forEach(btn => {
      btn.onclick = () => saveCfg(Boolean(getEl('ops-ab-enabled')?.checked), btn.dataset.abFreq || 'WEEKLY');
    });
    getEl('ops-ab-enabled').onchange = () => saveCfg(Boolean(getEl('ops-ab-enabled')?.checked), freq);
    getEl('ops-ab-back').onclick = () => window.showDataTools?.();
    getEl('ops-ab-run-now').onclick = () => {
      const bridge = nativeBridge();
      if (!bridge?.runAutoBackupNow) return;
      const res = JSON.parse(bridge.runAutoBackupNow());
      if (!res?.ok) toast(res?.error || '无法开始备份');
    };
  }

  function onAutoBackupState(next) {
    if (!next || typeof next !== 'object') return;
    suiteState.lastAutoBackup = next;
    const sheet = getEl('sheet');
    if (sheet?.open) {
      if (sheet.dataset.sheetVariant === 'ops-auto-backup') renderAutoBackupSheet(next);
      else decorateBackupToolsSheet();
    }
  }

  // ==================== 2. Shared Book AA Settlement & Split Members ====================
  function openSharedSettlementSheet(bookUid, bookName, targetMonth = '') {
    injectStyles();
    const bridge = nativeBridge();
    if (!bridge?.sharedBookSettlement) {
      toast('请在 Android 应用中查看 AA 分摊结算');
      return;
    }
    suiteState.settlementBookUid = bookUid || '';
    suiteState.settlementBookName = bookName || '共享账本';
    suiteState.settlementMonth = targetMonth || '';

    let data;
    try {
      data = JSON.parse(bridge.sharedBookSettlement(JSON.stringify({
        bookUid: suiteState.settlementBookUid,
        month: suiteState.settlementMonth || null,
      })));
    } catch (_) {
      toast('AA 结算读取失败');
      return;
    }
    if (!data?.ok) {
      toast(data?.error || '无法计算 AA 结算');
      return;
    }

    const curMonth = typeof month === 'string' && /^\d{4}-\d{2}$/.test(month)
      ? month
      : new Date().toISOString().slice(0, 7);
    const balances = Array.isArray(data.balances) ? data.balances : [];
    const transfers = Array.isArray(data.transfers) ? data.transfers : [];

    window.showSheet(
      `AA 结算 · ${bookName || data.bookName}`,
      `<div class="ops-aa-sheet">
        <div class="ops-freq-switch" role="group" aria-label="统计范围">
          <button type="button" class="ops-freq-btn" data-aa-month="" aria-pressed="${!suiteState.settlementMonth}">全部累计</button>
          <button type="button" class="ops-freq-btn" data-aa-month="${esc(curMonth)}" aria-pressed="${suiteState.settlementMonth === curMonth}">本月 (${esc(curMonth)})</button>
        </div>
        <div class="ops-aa-kpis">
          <div class="ops-aa-kpi"><small>实付总支出</small><strong>¥${fmtMoney(data.totalExpenseCents)}</strong></div>
          <div class="ops-aa-kpi"><small>参与账单</small><strong>${Number(data.billCount || 0)} 笔</strong></div>
          <div class="ops-aa-kpi"><small>成员人数</small><strong>${balances.length} 人</strong></div>
        </div>
        <div class="ops-aa-list" aria-label="成员收支明细">
          ${balances.map(b => {
            const net = Number(b.netCents || 0);
            const cls = net > 0 ? 'is-pos' : net < 0 ? 'is-neg' : '';
            const label = net > 0 ? `应收 ¥${fmtMoney(net)}` : net < 0 ? `应付 ¥${fmtMoney(-net)}` : '已平账';
            return `<div class="ops-aa-row">
              <div><strong>@${esc(b.member)}</strong><br/><small>垫付 ¥${fmtMoney(b.paidCents)} · 应摊 ¥${fmtMoney(b.shouldPayCents)}</small></div>
              <span class="ops-aa-net ${cls}">${label}</span>
            </div>`;
          }).join('') || '<p class="empty-state">暂无分摊记录</p>'}
        </div>
        <div class="ops-aa-list" aria-label="最少转账结清方案">
          ${transfers.length ? transfers.map(t => `
            <div class="ops-aa-transfer">
              <span>@${esc(t.fromMember)} → @${esc(t.toMember)}</span>
              <strong>¥${fmtMoney(t.amountCents)}</strong>
            </div>
          `).join('') : '<p class="support-diag-ok">全员收支已平衡，无需互相转账。</p>'}
        </div>
        <div class="sheet-actions">
          <button type="button" id="ops-aa-back">返回协作设置</button>
          <button type="button" class="primary" id="ops-aa-poster">生成结算长图</button>
        </div>
      </div>`,
      'ops-aa-settlement',
    );

    getEl('sheet-content').querySelectorAll('[data-aa-month]').forEach(btn => {
      btn.onclick = () => openSharedSettlementSheet(suiteState.settlementBookUid, suiteState.settlementBookName, btn.dataset.aaMonth || '');
    });
    getEl('ops-aa-back').onclick = () => {
      window.LedgerBooks?.openShareSheet?.({ uid: suiteState.settlementBookUid, name: suiteState.settlementBookName });
    };
    getEl('ops-aa-poster').onclick = () => openSettlementPoster(data);
  }

  function openSettlementPoster(data) {
    const W = 1080;
    const H = 1360;
    const FONT = '"PingFang SC", "Noto Sans CJK SC", "Microsoft YaHei", system-ui, sans-serif';
    window.showSheet(
      'AA 结算长图',
      `<div class="poster-sheet-body">
        <div class="poster-privacy-switch" role="group" aria-label="结算明细显示">
          <button type="button" id="ops-aa-mode-full" aria-pressed="true">完整明细（推荐核对）</button>
          <button type="button" id="ops-aa-mode-concise" aria-pressed="false">仅显示转账方案</button>
        </div>
        <div class="poster-canvas-stage">
          <canvas id="ops-aa-canvas" class="cfo-poster-canvas" width="${W}" height="${H}" aria-label="共享账本 AA 结算单"></canvas>
        </div>
        <div class="poster-sheet-actions">
          <button type="button" class="poster-btn-secondary" id="ops-aa-save">保存到相册</button>
          <button type="button" class="poster-btn-primary" id="ops-aa-share">系统分享</button>
        </div>
      </div>`,
      'cfo-poster',
    );
    const canvas = getEl('ops-aa-canvas');
    const draw = concise => {
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#F7F1E7';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = '#DFCDB8';
      ctx.lineWidth = 3;
      ctx.strokeRect(48, 48, W - 96, H - 96);

      ctx.fillStyle = '#8F341D';
      ctx.font = `700 30px ${FONT}`;
      ctx.fillText('77记账 · SHARED AA SETTLEMENT', 96, 128);
      ctx.fillStyle = '#261A13';
      ctx.font = `800 54px ${FONT}`;
      ctx.fillText(`${data.bookName || '共享账本'} 结清清单`, 96, 198);
      ctx.fillStyle = '#4E3D30';
      ctx.font = `600 32px ${FONT}`;
      ctx.fillText(`${data.month ? `${data.month} 月度` : '累计全期'} · ${Number(data.billCount || 0)} 笔 · 共 ¥${fmtMoney(data.totalExpenseCents)}`, 96, 252);

      let y = 326;
      const transfers = Array.isArray(data.transfers) ? data.transfers : [];
      ctx.fillStyle = '#261A13';
      ctx.font = `700 34px ${FONT}`;
      ctx.fillText('最少转账结清方案', 96, y);
      y += 32;
      if (!transfers.length) {
        ctx.fillStyle = '#1B7856';
        ctx.font = `700 34px ${FONT}`;
        ctx.fillText('成员收支已全部平账，无需转账', 96, y + 40);
        y += 100;
      } else {
        transfers.slice(0, 6).forEach(t => {
          ctx.fillStyle = '#FFFDF9';
          ctx.fillRect(96, y, W - 192, 90);
          ctx.strokeStyle = '#E5D5C1';
          ctx.lineWidth = 2;
          ctx.strokeRect(96, y, W - 192, 90);
          ctx.fillStyle = '#261A13';
          ctx.font = `700 34px ${FONT}`;
          ctx.fillText(`@${t.fromMember}  →  @${t.toMember}`, 128, y + 56);
          ctx.fillStyle = '#A63F26';
          ctx.textAlign = 'right';
          ctx.fillText(`¥${fmtMoney(t.amountCents)}`, W - 128, y + 56);
          ctx.textAlign = 'left';
          y += 106;
        });
      }

      if (!concise) {
        y += 28;
        ctx.fillStyle = '#261A13';
        ctx.font = `700 34px ${FONT}`;
        ctx.fillText('成员垫付与分摊核算', 96, y);
        y += 32;
        (data.balances || []).slice(0, 5).forEach(b => {
          const net = Number(b.netCents || 0);
          ctx.fillStyle = '#FFFDF9';
          ctx.fillRect(96, y, W - 192, 78);
          ctx.strokeStyle = '#EFE3D3';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(96, y, W - 192, 78);
          ctx.fillStyle = '#33251B';
          ctx.font = `600 31px ${FONT}`;
          ctx.fillText(`@${b.member}  垫付 ¥${fmtMoney(b.paidCents)} / 应摊 ¥${fmtMoney(b.shouldPayCents)}`, 122, y + 49);
          ctx.textAlign = 'right';
          ctx.font = `700 31px ${FONT}`;
          ctx.fillStyle = net >= 0 ? '#2B7A5E' : '#A63F26';
          ctx.fillText(net >= 0 ? `+¥${fmtMoney(net)}` : `-¥${fmtMoney(-net)}`, W - 122, y + 49);
          ctx.textAlign = 'left';
          y += 92;
        });
      }

      ctx.fillStyle = '#5C4A3B';
      ctx.font = `600 28px ${FONT}`;
      ctx.fillText('77记账 · 把日子记在一起', 96, H - 92);
    };
    draw(false);
    getEl('ops-aa-mode-full').onclick = () => {
      getEl('ops-aa-mode-full').setAttribute('aria-pressed', 'true');
      getEl('ops-aa-mode-concise').setAttribute('aria-pressed', 'false');
      draw(false);
    };
    getEl('ops-aa-mode-concise').onclick = () => {
      getEl('ops-aa-mode-full').setAttribute('aria-pressed', 'false');
      getEl('ops-aa-mode-concise').setAttribute('aria-pressed', 'true');
      draw(true);
    };
    const exportCard = action => {
      const bridge = nativeBridge();
      if (!bridge?.exportPosterCard) {
        toast('请在 Android 应用中保存长图');
        return;
      }
      const res = JSON.parse(bridge.exportPosterCard(JSON.stringify({
        action,
        tag: 'aa-settlement',
        base64Png: canvas.toDataURL('image/png'),
      })));
      if (!res?.ok) toast(res?.error || '导出失败');
      else if (action === 'save') toast('AA 结算长图已保存到相册');
    };
    getEl('ops-aa-save').onclick = () => exportCard('save');
    getEl('ops-aa-share').onclick = () => exportCard('share');
  }

  function syncRecordSplitPicker() {
    const panel = getEl('record-panel');
    const host = getEl('record-installment-bar')?.parentElement || getEl('record-page-summary');
    if (!panel || !host || panel.hidden) return;
    let card = getEl('record-split-card');
    const rec = typeof draft === 'object' && draft?.id ? draft : null;
    if (!rec || !rec.bookUid || rec.direction !== 'EXPENSE' || rec.state !== 'POSTED') {
      if (card) card.hidden = true;
      return;
    }
    let meta = null;
    try {
      const booksRes = nativeBridge()?.ledgerBooks ? JSON.parse(nativeBridge().ledgerBooks(month)) : null;
      const foundBook = booksRes?.books?.find?.(b => b.uid === rec.bookUid);
      if (foundBook?.shared?.isShared) meta = foundBook.shared;
    } catch (_) {}
    if (!meta || !Array.isArray(meta.members) || meta.members.length < 2) {
      if (card) card.hidden = true;
      return;
    }
    injectStyles();
    if (!card) {
      card = document.createElement('section');
      card.id = 'record-split-card';
      card.className = 'record-split-card';
      host.appendChild(card);
    }
    card.hidden = false;
    const selected = Array.isArray(rec.splitMembers) ? rec.splitMembers : [];
    const allMode = selected.length === 0;
    card.innerHTML = `
      <div class="record-split-head">
        <span>参与 AA 分摊成员</span>
        <small>${allMode ? '默认全员均摊' : `已选 ${selected.length} 人分摊`}</small>
      </div>
      <div class="record-split-chips">
        <button type="button" class="record-split-chip" data-split-all aria-pressed="${allMode}">全员均摊</button>
        ${meta.members.map(m => {
          const u = m.username;
          const on = !allMode && selected.includes(u);
          return `<button type="button" class="record-split-chip" data-split-member="${esc(u)}" aria-pressed="${on}">@${esc(u)}</button>`;
        }).join('')}
      </div>
    `;

    const commitSplit = nextList => {
      const bridge = nativeBridge();
      if (!bridge?.saveRecordSplitMembers) return;
      const res = JSON.parse(bridge.saveRecordSplitMembers(JSON.stringify({ id: rec.id, splitMembers: nextList })));
      if (!res?.ok) {
        toast(res?.error || '分摊成员保存失败');
        return;
      }
      rec.splitMembers = res.splitMembers || nextList;
      syncRecordSplitPicker();
      refresh?.(true);
    };

    card.querySelector('[data-split-all]').onclick = () => commitSplit([]);
    card.querySelectorAll('[data-split-member]').forEach(btn => {
      btn.onclick = () => {
        const u = btn.dataset.splitMember;
        const set = new Set(allMode ? [] : selected);
        if (set.has(u)) set.delete(u);
        else set.add(u);
        commitSplit([...set]);
      };
    });
  }

  // ==================== 3. Stats Merchant Ranking Card & Click Search ====================
  function currentStatsPeriodAndDirection() {
    const yearVal = window.ThemeTwoStats?.year?.();
    let period = '';
    if (yearVal && /^\d{4}$/.test(String(yearVal))) {
      period = String(yearVal);
    } else {
      const mText = String(getEl('stats-month')?.textContent || '').trim();
      const ym = mText.match(/(\d{4})年(\d{1,2})月/);
      if (ym) period = `${ym[1]}-${ym[2].padStart(2, '0')}`;
      else period = typeof month === 'string' && month ? month : new Date().toISOString().slice(0, 7);
    }
    const dir = String(getEl('stats')?.dataset.direction || 'expense').toUpperCase() === 'INCOME' ? 'INCOME' : 'EXPENSE';
    return { period, direction: dir };
  }

  function computeFallbackMerchantRanking(period, direction, sortBy) {
    const list = typeof records !== 'undefined' && Array.isArray(records) ? records : [];
    const buckets = new Map();
    let totalAmountCents = 0;
    for (const r of list) {
      if (!r || r.state !== 'POSTED' || Number(r.amountCents || 0) <= 0) continue;
      if (r.direction !== direction) continue;
      if (r.direction === 'EXPENSE' && r.reimburseStatus === 'REIMBURSED') continue;
      const d = new Date(Number(r.occurredAt || 0));
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (period.length === 4 ? ym.slice(0, 4) !== period : ym !== period) continue;
      const m = String(r.merchant || '').trim() || '未命名商户';
      const key = m.toLowerCase();
      const amt = Number(r.amountCents);
      totalAmountCents += amt;
      const item = buckets.get(key) || { merchantName: m, category: r.category || '其他', amountCents: 0, count: 0 };
      item.amountCents += amt;
      item.count += 1;
      buckets.set(key, item);
    }
    const ranked = [...buckets.values()].map(item => {
      const avg = Math.floor(item.amountCents / item.count);
      const sharePct = totalAmountCents > 0 ? Math.round((item.amountCents * 1000) / totalAmountCents) / 10 : 0;
      return {
        ...item,
        avgCents: avg,
        sharePct,
        isLatteFactor: direction === 'EXPENSE' && item.count >= 5 && avg > 0 && avg <= 5000,
      };
    }).sort((a, b) => sortBy === 'count' ? (b.count - a.count || b.amountCents - a.amountCents) : (b.amountCents - a.amountCents || b.count - a.count));
    return { ok: true, items: ranked.slice(0, 8), zeroSpendDays: 0, elapsedDays: 0, totalAmountCents };
  }

  function renderStatsMerchants() {
    const statsScreen = getEl('stats');
    if (!statsScreen || !statsScreen.classList.contains('mobile-active')) return;
    const isThemeTwo = window.LedgerThemes?.current?.() === 'theme-2';
    const host = isThemeTwo ? getEl('stats-data') : getEl('stats-paper');
    if (!host) return;
    injectStyles();

    const { period, direction } = currentStatsPeriodAndDirection();
    let res = null;
    if (nativeBridge()?.merchantRanking) {
      try {
        res = JSON.parse(nativeBridge().merchantRanking(JSON.stringify({
          period,
          direction,
          sortBy: suiteState.sortBy,
          limit: 8,
        })));
      } catch (_) {}
    }
    if (!res?.ok) {
      res = computeFallbackMerchantRanking(period, direction, suiteState.sortBy);
    }
    let card = getEl('stats-merchants-card');
    if (!card || card.parentElement !== host) {
      card?.remove();
      card = document.createElement('section');
      card.id = 'stats-merchants-card';
      card.className = 'stats-merchants-card';
      card.setAttribute('aria-label', '常去商户排行');
      host.appendChild(card);
    }
    const items = Array.isArray(res.items) ? res.items : [];
    const maxVal = items.reduce((m, it) => Math.max(m, suiteState.sortBy === 'count' ? it.count : it.amountCents), 0);
    const zeroBadge = direction === 'EXPENSE' && Number(res.elapsedDays || 0) > 0
      ? `<span class="stats-zero-badge">零消费 ${Number(res.zeroSpendDays || 0)} 天</span>`
      : '';

    card.innerHTML = `
      <div class="stats-merchants-head">
        <div class="stats-merchants-title">
          <h3>常去商户榜</h3>
          ${zeroBadge}
        </div>
        <div class="stats-merchants-sort" role="group" aria-label="排序方式">
          <button type="button" data-merchant-sort="amount" aria-pressed="${suiteState.sortBy === 'amount'}">按金额</button>
          <button type="button" data-merchant-sort="count" aria-pressed="${suiteState.sortBy === 'count'}">按次数</button>
        </div>
      </div>
      <div class="stats-merchants-list">
        ${items.length ? items.map(item => {
          const val = suiteState.sortBy === 'count' ? item.count : item.amountCents;
          const pct = maxVal > 0 ? Math.max(6, Math.round((val * 100) / maxVal)) : 0;
          return `<button type="button" class="stats-merchant-row" data-jump-merchant="${esc(item.merchantName)}">
            <div class="stats-merchant-top">
              <span class="stats-merchant-name-wrap">
                <strong>${esc(item.merchantName)}</strong>
                ${item.isLatteFactor ? '<span class="stats-latte-badge">拿铁因子</span>' : ''}
              </span>
              <span class="stats-merchant-amt">¥${fmtMoney(item.amountCents)}</span>
            </div>
            <div class="stats-merchant-sub">
              <span>${esc(item.category)} · ${item.count} 笔 · 均 ¥${fmtMoney(item.avgCents)}</span>
              <span>占比 ${Number(item.sharePct || 0).toFixed(1)}%</span>
            </div>
            <div class="stats-merchant-bar" aria-hidden="true"><span style="width:${pct}%"></span></div>
          </button>`;
        }).join('') : '<p class="empty-state">当前周期暂无商户消费记录</p>'}
      </div>
    `;

    card.querySelectorAll('[data-merchant-sort]').forEach(btn => {
      btn.onclick = () => {
        suiteState.sortBy = btn.dataset.merchantSort === 'count' ? 'count' : 'amount';
        renderStatsMerchants();
      };
    });
    card.querySelectorAll('[data-jump-merchant]').forEach(btn => {
      btn.onclick = () => {
        const q = btn.dataset.jumpMerchant;
        if (!q) return;
        if (typeof window.go === 'function') window.go('ledger');
        setTimeout(() => {
          const form = getEl('ledger-search-form');
          const toggle = getEl('search-toggle');
          const input = getEl('ledger-search');
          if (form && form.hidden && toggle) toggle.click();
          if (input) {
            input.value = q;
            input.dispatchEvent(new Event('input', { bubbles: true }));
          }
        }, 40);
      };
    });
  }

  function installObservers() {
    let raf = 0;
    const schedule = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        renderStatsMerchants();
        syncRecordSplitPicker();
      });
    };
    const obsStats = getEl('stats');
    if (obsStats) new MutationObserver(schedule).observe(obsStats, { attributes: true, attributeFilter: ['class', 'data-direction'] });
    const ranking = getEl('ranking');
    if (ranking) new MutationObserver(schedule).observe(ranking, { childList: true });
    const recPanel = getEl('record-panel');
    if (recPanel) new MutationObserver(schedule).observe(recPanel, { attributes: true, attributeFilter: ['open', 'hidden', 'class'] });
    if (typeof window.applyRecord === 'function' && !window.applyRecord._opsWrapped) {
      const origApplyRecord = window.applyRecord;
      window.applyRecord = function () {
        const res = origApplyRecord.apply(this, arguments);
        schedule();
        return res;
      };
      window.applyRecord._opsWrapped = true;
    }
    if (window.ThemeTwoStats?.draw && !window.ThemeTwoStats._opsWrapped) {
      const orig = window.ThemeTwoStats.draw;
      window.ThemeTwoStats.draw = function () {
        const r = orig.apply(this, arguments);
        schedule();
        return r;
      };
      window.ThemeTwoStats._opsWrapped = true;
    }
  }

  injectStyles();
  installObservers();

  window.OpsGrowthSuite = {
    openAutoBackupSheet: () => renderAutoBackupSheet(),
    decorateBackupToolsSheet,
    onAutoBackupState,
    openSharedSettlementSheet,
    renderStatsMerchants,
  };
})();
