'use strict';

const themeTwoBackupPage = assets => `
  <section id="backup-center" class="screen app profile-page" aria-labelledby="backup-page-title">
    <header class="recognition-settings-header backup-header">
      <button type="button" class="backup-back-btn" aria-label="返回" onclick="ThemeTwoBackup.back()">${themeTwoProfileGlyph(assets, 'chevron-right')}</button>
      <h1 id="backup-page-title" tabindex="-1">账单导入与对账</h1>
      <div id="backup-header-slot" class="backup-header-slot"></div>
    </header>
    <p id="backup-file-status" role="status" hidden></p>
    <div id="backup-page-body"></div>
  </section>`;

function themeTwoBackupRuleCountBadge() {
  try {
    const raw = (window.LedgerNative || (typeof native !== 'undefined' ? native : null))?.merchantCategoryRules?.();
    if (!raw) return '';
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const list = Array.isArray(parsed?.rules) ? parsed.rules : (Array.isArray(parsed) ? parsed : []);
    if (list.length > 0) return `${list.length} 条`;
  } catch (_) {}
  return '';
}

function themeTwoBackupRecentReconcileHtml() {
  try {
    const summary = window.LedgerStatementReconciler?.getRecentSummary?.();
    if (!summary?.title) return '';
    const esc = v => (typeof window.escapeText === 'function'
      ? window.escapeText(v)
      : String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'));
    const canResume = !!summary.canResume;
    return `
      <button type="button" class="import-guard-row is-recent" id="resume-statement-reconciler">
        <span class="import-guard-dot is-mint" aria-hidden="true">${canResume ? '●' : '✓'}</span>
        <span class="import-guard-copy">
          <b>${esc(summary.title)}</b>
          ${summary.detail ? `<small>${esc(summary.detail)}</small>` : ''}
        </span>
        <span class="import-mini-pill ${canResume ? 'is-peach' : 'is-mint'}">${canResume ? '继续 ›' : '再对账 ›'}</span>
      </button>`;
  } catch (_) {
    return '';
  }
}

function themeTwoBackupTools() {
  const assets = LedgerThemes.asset('');
  const glyph = name => themeTwoProfileGlyph(assets, name);
  const wechatSvg = '<svg class="import-brand-svg" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#07C160"/><path d="M9.2 7.2c-2.9 0-5.2 2-5.2 4.4 0 1.4.8 2.6 2 3.4l-.5 1.6 1.8-.9c.6.2 1.2.3 1.9.3.2 0 .4 0 .6-.03-.13-.43-.2-.88-.2-1.37 0-2.7 2.6-4.9 5.8-4.9.2 0 .4 0 .6.03C15.5 8.2 12.6 7.2 9.2 7.2Zm-1.7 3.1a.65.65 0 1 1 0-1.3.65.65 0 0 1 0 1.3Zm3.5 0a.65.65 0 1 1 0-1.3.65.65 0 0 1 0 1.3Zm4.4 1c-2.5 0-4.6 1.7-4.6 3.8 0 2.1 2.1 3.8 4.6 3.8.5 0 1.1-.1 1.6-.25l1.5.75-.4-1.35c1-.65 1.9-1.75 1.9-2.95 0-2.1-2.1-3.8-4.6-3.8Zm-1.5 2.7a.55.55 0 1 1 0-1.1.55.55 0 0 1 0 1.1Zm3 0a.55.55 0 1 1 0-1.1.55.55 0 0 1 0 1.1Z" fill="#fff"/></svg>';
  const alipaySvg = '<svg class="import-brand-svg" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#1677FF"/><path d="M18.6 15.1c-1.5-.6-3.1-1.3-4.3-2 .6-1 1.1-2.1 1.4-3.3h-3.4V8.4h4.1V7.3h-4.1V5.6h-1.7v1.7H6.8v1.1h3.8v1.4H7.4v1.1h6.5c-.2.8-.6 1.6-1.1 2.3-1.4-.5-2.9-.8-4.2-.5-1.6.3-2.6 1.4-2.5 2.7.1 1.4 1.3 2.4 3.1 2.4 1.6 0 3.1-.7 4.3-2 1.4.8 3.2 1.6 5.1 2.1v-1.8ZM9.3 16.6c-1.1 0-1.8-.5-1.8-1.3-.05-.7.5-1.3 1.5-1.5 1-.15 2.2.15 3.4.65-.9 1.3-2 2.15-3.1 2.15Z" fill="#fff"/></svg>';
  const ruleBadge = themeTwoBackupRuleCountBadge();
  const recentHtml = themeTwoBackupRecentReconcileHtml();

  return `
    <div class="import-hub-shell">
      <section class="import-hero-stage" aria-labelledby="reconcile-hero-label">
        <div class="import-hero-top">
          <div class="import-hero-copy">
            <h2 id="reconcile-hero-label" class="import-hero-title">微信 / 支付宝账单对账</h2>
            <p class="import-hero-desc">自动跳过已记账单，同步退款</p>
          </div>
          <img class="import-hero-art" src="${assets}bill-import-clay.webp" alt="" width="172" height="172" draggable="false"/>
        </div>

        <div class="import-channel-tray">
          <div class="import-channel-pair">
            <div class="import-ch-item">
              ${wechatSvg}
              <div class="import-ch-text"><b>微信支付</b></div>
            </div>
            <span class="import-ch-divider" aria-hidden="true"></span>
            <div class="import-ch-item">
              ${alipaySvg}
              <div class="import-ch-text"><b>支付宝</b></div>
            </div>
          </div>
          <button type="button" id="open-statement-reconciler" class="import-cta-hit">
            <span class="import-cta-face">选账单 ›</span>
          </button>
        </div>

        <details class="import-guide-details">
          <summary>
            <span class="import-guide-link">如何导出账单 <i class="reconcile-guide-arrow" aria-hidden="true">▾</i></span>
          </summary>
          <div class="import-guide-panel" data-guide-active="wechat">
            <div class="import-guide-tabs" role="tablist" aria-label="导出教程">
              <button type="button" class="import-guide-tab" data-guide-tab="wechat" aria-selected="true"><span class="import-guide-tab-face">微信</span></button>
              <button type="button" class="import-guide-tab" data-guide-tab="alipay" aria-selected="false"><span class="import-guide-tab-face">支付宝</span></button>
            </div>
            <div class="import-guide-steps" data-guide-body="wechat">
              <div class="import-step-card"><b>1. 常见问题</b><p>我 → 服务 → 钱包 → 账单 → 常见问题</p></div>
              <div class="import-step-card"><b>2. 下载账单</b><p>选「用于个人对账」，填邮箱导出</p></div>
              <div class="import-step-card"><b>3. 解压码</b><p>保存附件，复制通知里的 6 位密码</p></div>
            </div>
            <div class="import-guide-steps" data-guide-body="alipay" hidden>
              <div class="import-step-card"><b>1. 账单菜单</b><p>我的 → 账单 → 右上角「…」</p></div>
              <div class="import-step-card"><b>2. 开具流水</b><p>开具交易流水证明 → 用于个人对账</p></div>
              <div class="import-step-card"><b>3. 解压码</b><p>下载邮箱附件，复制 6 位解压码</p></div>
            </div>
          </div>
        </details>
      </section>

      <section class="import-section-block" aria-labelledby="import-migrate-label">
        <div class="import-sec-head">
          <h2 id="import-migrate-label">其他渠道导入</h2>
        </div>
        <div class="import-white-card import-preset-card">
          <div class="import-preset-matrix">
            <button type="button" class="import-preset-cell" data-import-trigger="preset">
              <span class="import-app-badge is-sky" aria-hidden="true">钱</span>
              <span class="import-preset-info"><b>钱迹</b></span>
            </button>
            <button type="button" class="import-preset-cell" data-import-trigger="preset">
              <span class="import-app-badge is-mint" aria-hidden="true">木</span>
              <span class="import-preset-info"><b>一木记账</b></span>
            </button>
            <button type="button" class="import-preset-cell" data-import-trigger="preset">
              <span class="import-app-badge is-butter" aria-hidden="true">鲨</span>
              <span class="import-preset-info"><b>鲨鱼记账</b></span>
            </button>
            <button type="button" class="import-preset-cell" data-import-trigger="preset">
              <span class="import-app-badge is-peach" aria-hidden="true">随</span>
              <span class="import-preset-info"><b>随手记</b></span>
            </button>
          </div>
          <button type="button" id="import-bills" class="import-custom-bar">
            <span class="import-custom-left">
              <img src="${assets}category-icons/documents.png" alt="" width="24" height="24" draggable="false"/>
              <b>银行流水 / Excel / CSV</b>
            </span>
            <span class="import-mini-pill is-peach">选表格 ›</span>
          </button>
        </div>
      </section>

      <section class="import-section-block" aria-labelledby="backup-protect-label">
        <div class="import-sec-head">
          <h2 id="backup-protect-label">规则与备份</h2>
        </div>
        <div class="import-white-card import-guard-card">
          ${recentHtml}
          <button type="button" id="open-merchant-rules" class="import-guard-row">
            <span class="import-guard-dot is-lavender" aria-hidden="true">${glyph('backup-sliders')}</span>
            <span class="import-guard-copy"><b>自动归类规则</b></span>
            <span class="import-guard-tail">${ruleBadge ? `${ruleBadge} ` : ''}${glyph('chevron-right')}</span>
          </button>
          <button type="button" id="open-auto-backup" class="import-guard-row">
            <span class="import-guard-dot is-peach" aria-hidden="true">${glyph('backup-archive-shield')}</span>
            <span class="import-guard-copy">
              <b>自动备份</b>
              <small id="auto-backup-row-sub" hidden></small>
            </span>
            <span class="backup-status-pill" id="auto-backup-row-pill" hidden></span>
            <span class="import-guard-tail">${glyph('chevron-right')}</span>
          </button>
          <div class="import-backup-pair">
            <button type="button" id="export-backup">${glyph('backup-archive')}<span>备份账本</span></button>
            <button type="button" id="restore-backup">${glyph('backup-restore')}<span>恢复备份</span></button>
          </div>
        </div>
      </section>
    </div>`;
}

window.ThemeTwoBackup = (() => {
  const titleFor = {
    'backup-tools': '账单与备份',
    'merchant-rules': '自动归类',
    'ops-auto-backup': '自动备份',
    'export-bills': '导出账单',
  };
  const entryFor = {
    'merchant-rules': 'open-merchant-rules',
    'ops-auto-backup': 'open-auto-backup',
    'export-bills': 'export-bills',
    'statement-reconcile': 'open-statement-reconciler',
  };
  let ruleTrigger = '';
  let rulesReturn = null;
  let entryReturn = null;

  function setRulesReturn(screen, focus) {
    rulesReturn = screen ? { screen, focus } : null;
  }

  function ensureRulesReturn(screen, focus) {
    if (!rulesReturn && screen && screen !== 'backup-center') {
      rulesReturn = { screen, focus: focus || '' };
    }
  }

  function setEntryReturn(screen, focus) {
    entryReturn = screen ? { screen, focus } : null;
  }

  function setHeaderSlot(html, onBind) {
    const slot = $('backup-header-slot');
    if (!slot) return;
    slot.innerHTML = html || '';
    if (typeof onBind === 'function') onBind(slot);
  }

  function state() {
    const step = $('backup-center').dataset.step;
    if (step === 'export-bills') {
      const selected = name => $('backup-page-body').querySelector(`input[name="${name}"]:checked`)?.value;
      return { step, scope: selected('export-scope'), format: selected('export-format') };
    }
    if ((step === 'merchant-rules' || step === 'merchant-rule-editor') && window.ThemeTwoAutoRules?.captureState) {
      return window.ThemeTwoAutoRules.captureState();
    }
    if (step === 'merchant-rule-editor' && $('merchant-rule-form')) {
      const form = $('merchant-rule-form');
      return {
        step,
        key: form.dataset.ruleKey,
        mode: form.querySelector('[data-rule-mode][aria-pressed="true"]')?.dataset.ruleMode,
        fields: Object.fromEntries([...form.querySelectorAll('input[id],select[id]')].map(f => [f.id, f.type === 'checkbox' ? f.checked : f.value])),
      };
    }
    return { step: step === 'statement-reconcile' ? 'backup-tools' : step };
  }

  function restore(view) {
    showDataTools();
    if (view?.step === 'ops-auto-backup') window.OpsGrowthSuite.openAutoBackupSheet();
    if (view?.step === 'export-bills') {
      showBillExport();
      for (const [name, value] of [['export-scope', view.scope], ['export-format', view.format]]) {
        [...$('backup-page-body').querySelectorAll(`input[name="${name}"]`)].find(i => i.value === value && !i.closest('[hidden]'))?.click();
      }
    }
    if (view?.step !== 'merchant-rules' && view?.step !== 'merchant-rule-editor') return;
    if (window.ThemeTwoAutoRules?.restoreState) {
      window.ThemeTwoAutoRules.restoreState(view);
      return;
    }
    window.LedgerMerchantRules.openSheet();
    if (view.step !== 'merchant-rule-editor') return;
    const entry = view.key ? [...$('backup-page-body').querySelectorAll('[data-edit-rule]')].find(b => b.dataset.editRule === view.key) : $('merchant-rule-add-btn');
    if (!entry) return;
    entry.click();
    const form = $('merchant-rule-form');
    form.querySelector(`[data-rule-mode="${view.mode === 'CONTAINS' ? 'CONTAINS' : 'EXACT'}"]`)?.click();
    for (const field of form.querySelectorAll('input[id],select[id]')) {
      const value = view.fields?.[field.id];
      if (value === undefined) continue;
      if (field.type === 'checkbox') field.checked = value;
      else if (field.tagName === 'SELECT') {
        const index = [...field.options].findIndex(opt => opt.value === value);
        if (index >= 0) field.nextElementSibling.querySelectorAll('button')[index].click();
      } else field.value = value;
    }
    $('backup-page-title').focus({ preventScroll: true });
  }

  function inlineChoices(body) {
    for (const select of body.querySelectorAll('select')) {
      if (select.dataset.skipInlineChoice === 'true') continue;
      const label = body.querySelector(`label[for="${select.id}"]`);
      const details = document.createElement('details');
      details.className = 'backup-inline-choice';
      const summary = document.createElement('summary');
      const value = document.createElement('span');
      value.id = select.id + '-value';
      value.textContent = select.selectedOptions[0]?.textContent;
      if (label) {
        label.id = select.id + '-caption';
        summary.setAttribute('aria-labelledby', label.id + ' ' + value.id);
        label.onclick = () => { details.open = !details.open; summary.focus(); };
      }
      summary.append(value);
      details.append(summary);
      for (const opt of select.options) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = opt.textContent;
        button.setAttribute('aria-pressed', String(opt.selected));
        button.onclick = () => {
          select.value = opt.value;
          select.dispatchEvent(new Event('change', { bubbles: true }));
          value.textContent = opt.textContent;
          for (const b of details.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === button));
          details.open = false;
          summary.focus();
        };
        details.append(button);
      }
      select.hidden = true;
      select.after(details);
    }
  }

  function wireBackupToolsHub(body) {
    for (const cell of body.querySelectorAll('[data-import-trigger="preset"]')) {
      cell.onclick = () => document.getElementById('import-bills')?.click();
    }
    const resumeBtn = document.getElementById('resume-statement-reconciler');
    if (resumeBtn) {
      resumeBtn.onclick = () => {
        if (!window.LedgerStatementReconciler?.resumeActive?.()) {
          document.getElementById('open-statement-reconciler')?.click();
        }
      };
    }
    for (const tab of body.querySelectorAll('[data-guide-tab]')) {
      tab.onclick = () => {
        const key = tab.dataset.guideTab;
        const panel = tab.closest('.import-guide-panel');
        if (!panel || !key) return;
        for (const t of panel.querySelectorAll('[data-guide-tab]')) {
          t.setAttribute('aria-selected', String(t === tab));
        }
        for (const stepBody of panel.querySelectorAll('[data-guide-body]')) {
          stepBody.hidden = stepBody.dataset.guideBody !== key;
        }
      };
    }
  }

  function render(title, html, step) {
    const screen = $('backup-center'), body = $('backup-page-body');
    const previous = page === 'backup-center' ? screen.dataset.step : '';
    const focused = document.activeElement;
    if (step === 'merchant-rule-editor' && previous === 'merchant-rules') ruleTrigger = focused?.dataset.editRule || '';
    if (step === 'backup-tools') rulesReturn = null;
    if (page !== 'backup-center') go('backup-center');
    screen.dataset.step = step;
    document.body?.classList.toggle('view-statement-reconcile', step === 'statement-reconcile');
    $('backup-page-title').textContent = titleFor[step] || title;
    if (step === 'backup-tools') {
      setHeaderSlot(
        '<button type="button" id="export-bills" class="import-top-pill-hit"><span class="import-top-pill-face">导出 CSV ›</span></button>',
      );
    } else if (step !== 'statement-reconcile') {
      setHeaderSlot('');
    }
    body.innerHTML = html;
    inlineChoices(body);
    if (step === 'backup-tools') wireBackupToolsHub(body);
    if (previous !== step) screen.scrollTop = 0;
    let focus = previous === step && focused?.id ? document.getElementById(focused.id) : null;
    if (step === 'backup-tools' && entryFor[previous]) focus = $(entryFor[previous]);
    if (step === 'merchant-rules' && previous === 'merchant-rule-editor') {
      focus = Array.from(body.querySelectorAll('[data-edit-rule]')).find(b => b.dataset.editRule === ruleTrigger) || $('merchant-rule-add-btn');
    }
    (focus || $('backup-page-title')).focus({ preventScroll: true });
    window.LedgerLifecycle?.emit('backup-render', { step, body });
    if (step === 'backup-tools') {
      queueMicrotask(() => {
        const subEl = $('auto-backup-row-sub');
        if (!subEl) return;
        const txt = (subEl.textContent || '').trim();
        if (!txt || txt === '按日或按周备份' || /失败|定时导出/.test(txt)) {
          subEl.textContent = '';
          subEl.hidden = true;
        } else {
          subEl.hidden = false;
        }
      });
    }
    remember();
    return body;
  }

  function back() {
    if (!$('backup-file-status').hidden) return true;
    if (window.ThemeTwoAutoRules?.handleBack?.()) return true;
    const expanded = $('backup-page-body').querySelector('details[open]');
    if (expanded) { expanded.open = false; expanded.querySelector('summary').focus(); return true; }
    const step = $('backup-center').dataset.step;
    if (step === 'statement-reconcile' && window.LedgerStatementReconciler?.handleBack?.()) return true;
    if (step === 'merchant-rule-editor') window.LedgerMerchantRules.openSheet();
    else if (step === 'merchant-rules' && rulesReturn) {
      window.ThemeTwoAutoRules?.closeOverlaySheet?.();
      const ret = rulesReturn;
      rulesReturn = null;
      go(ret.screen);
      if (ret.screen === 'recognition-settings') window.ThemeTwoSmartCapsule?.syncSettings?.();
      if (ret.focus) $(ret.focus)?.focus({ preventScroll: true });
    } else if (step !== 'backup-tools') {
      window.ThemeTwoAutoRules?.closeOverlaySheet?.();
      showDataTools();
    }
    else if (entryReturn) {
      const ret = entryReturn;
      entryReturn = null;
      document.body?.classList.remove('view-statement-reconcile');
      go(ret.screen);
      if (ret.screen === 'data-privacy') window.ThemeTwoDataPrivacy?.refresh?.();
      $(ret.focus)?.focus({ preventScroll: true });
    } else {
      document.body?.classList.remove('view-statement-reconcile');
      go('settings');
      $('backup').focus({ preventScroll: true });
    }
    return true;
  }

  function progress(message) {
    const status = $('backup-file-status');
    status.textContent = message || '';
    status.hidden = !message;
    $('backup-page-body').toggleAttribute('inert', !!message);
    $('backup-center').querySelector('header button').disabled = !!message;
  }

  function error(title, step, message, retry) {
    const body = render(title, '<p class="backup-error" role="alert"></p><button type="button" class="backup-retry">重试</button>', step);
    body.querySelector('p').textContent = message;
    body.querySelector('button').onclick = retry;
  }

  function open(returnScreen = '', returnFocus = '') {
    if (returnScreen) setEntryReturn(returnScreen, returnFocus);
    if (typeof showDataTools === 'function') showDataTools();
  }

  return { open, render, back, progress, state, restore, error, setRulesReturn, ensureRulesReturn, setEntryReturn, setHeaderSlot };
})();
