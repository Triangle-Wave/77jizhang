'use strict';

(() => {
  const DEFAULT_TAGS = ['报销', '聚餐', '出差', '旅行', '居家', '宠物'];
  const MAX_TAGS_PER_RECORD = 10;
  const MAX_TAG_LENGTH = 20;
  const MAX_NOTE_LENGTH = 500;
  const INLINE_TAG_RE = /#([^\s#,，;；\/、#]{1,20})/g;
  const INLINE_TAG_REPLACE_RE = /#([^\s#,，;；\/、#]{1,20})/g;
  const LEGACY_TAG_RE = /(?:^|[；;]\s*)标签：([^；;\r\n]+)/g;
  const LEGACY_SPLIT_RE = /[,，、\/\s]+/;
  const DISALLOWED_TAG_RE = /[\s#,，;；\/、\u0000-\u001F\u007F]/;

  const state = {
    snapshot: null,
    accountsById: new Map(),
    accountsByUid: new Map(),
    recordsById: new Map(),
    recordsByUid: new Map(),
    activeRecordId: 0,
    activeRecordDetails: null,
    applying: false,
    rafId: 0,
    pendingFlags: new Set(),
  };

  function getEl(id) {
    return document.getElementById(id);
  }

  function formatMoney(cents) {
    if (typeof window.money === 'function') return window.money(cents);
    return (Number(cents || 0) / 100).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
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

  function nativeBridge() {
    return window.LedgerNative || null;
  }

  function normalizeTagName(raw) {
    if (raw == null) return null;
    const cleaned = String(raw).trim().replace(/^#+/, '').trim();
    if (!cleaned || cleaned.length > MAX_TAG_LENGTH || DISALLOWED_TAG_RE.test(cleaned)) {
      return null;
    }
    return cleaned;
  }

  function extractTags(note) {
    const text = String(note || '');
    if (!text.trim()) return [];
    const out = [];
    const seen = new Set();
    const pushTag = candidate => {
      if (out.length >= MAX_TAGS_PER_RECORD) return;
      const normalized = normalizeTagName(candidate);
      if (!normalized) return;
      const key = normalized.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(normalized);
      }
    };

    INLINE_TAG_RE.lastIndex = 0;
    let m;
    while ((m = INLINE_TAG_RE.exec(text)) !== null) {
      pushTag(m[1]);
      if (out.length >= MAX_TAGS_PER_RECORD) return out;
    }
    LEGACY_TAG_RE.lastIndex = 0;
    while ((m = LEGACY_TAG_RE.exec(text)) !== null) {
      for (const part of m[1].split(LEGACY_SPLIT_RE)) {
        pushTag(part);
        if (out.length >= MAX_TAGS_PER_RECORD) return out;
      }
    }
    return out;
  }

  function toggleTagInText(note, rawTag) {
    const tag = normalizeTagName(rawTag);
    if (!tag) return { ok: false, error: '标签格式无效（最多 20 字，不含空格或符号）' };
    const targetKey = tag.toLowerCase();
    const source = String(note || '');
    let removed = false;
    INLINE_TAG_REPLACE_RE.lastIndex = 0;
    const stripped = source.replace(INLINE_TAG_REPLACE_RE, (full, captured) => {
      if (String(captured || '').toLowerCase() === targetKey) {
        removed = true;
        return '';
      }
      return full;
    });
    if (removed) {
      return {
        ok: true,
        value: stripped
          .replace(/[ \t]{2,}/g, ' ')
          .replace(/ ?\r?\n ?/g, '\n')
          .trim(),
      };
    }
    const existing = extractTags(source);
    if (existing.length >= MAX_TAGS_PER_RECORD) {
      return { ok: false, error: `每笔账单最多添加 ${MAX_TAGS_PER_RECORD} 个标签` };
    }
    const trimmed = source.trim();
    const next = trimmed ? `${trimmed} #${tag}` : `#${tag}`;
    if (next.length > MAX_NOTE_LENGTH) {
      return { ok: false, error: '备注长度已达上限' };
    }
    return { ok: true, value: next };
  }

  function scheduleSync(flag) {
    state.pendingFlags.add(flag);
    if (state.rafId) return;
    state.rafId = requestAnimationFrame(() => {
      const flags = new Set(state.pendingFlags);
      state.pendingFlags.clear();
      state.rafId = 0;
      if (flags.has('all') || flags.has('profile')) syncProfileEnhancements();
      if (flags.has('all') || flags.has('budget')) syncBudgetInstallmentHint();
      if (flags.has('all') || flags.has('entries')) decorateEntries();
      if (flags.has('all') || flags.has('assets')) decorateAssetsRows();
      if (flags.has('all') || flags.has('record')) syncRecordExtras();
      if (flags.has('all') || flags.has('manual')) syncManualTagBar();
      if (flags.has('all') || flags.has('stats')) renderStatsTags();
      if (flags.has('accountAddVis')) syncCreditCycleVisibility();
      if (flags.has('all') || flags.has('vip')) syncVipReferralCards();
    });
  }

  function indexSnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') return;
    state.snapshot = snapshot;
    state.accountsById.clear();
    state.accountsByUid.clear();
    if (Array.isArray(snapshot.accounts)) {
      for (const acc of snapshot.accounts) {
        if (!acc) continue;
        state.accountsById.set(Number(acc.id), acc);
        if (acc.uid) state.accountsByUid.set(String(acc.uid), acc);
      }
    }
    state.recordsById.clear();
    state.recordsByUid.clear();
    if (Array.isArray(snapshot.records)) {
      for (const rec of snapshot.records) {
        if (!rec) continue;
        state.recordsById.set(Number(rec.id), rec);
        if (rec.uid) state.recordsByUid.set(String(rec.uid), rec);
      }
    }
    scheduleSync('all');
  }

  // ---------------------------------------------------------------------------
  // 1. Privacy Lock & Release Update Badge
  // ---------------------------------------------------------------------------
  function syncProfileEnhancements() {
    const bridge = nativeBridge();
    const lock = state.snapshot?.privacyLock || null;
    const lockBtn = getEl('profile-app-lock');
    const lockMeta = getEl('profile-app-lock-state');
    if (lockBtn && lockMeta) {
      let text = '未开启';
      let active = false;
      if (lock) {
        const authReady = lock.canAuthenticate ?? lock.available ?? true;
        if (!authReady) {
          text = lock.recentsShieldEnabled ? '后台防窥已开启' : '未设置设备锁屏';
          active = !!lock.recentsShieldEnabled;
        } else if (lock.enabled) {
          active = true;
          const map = {
            IMMEDIATE: '已开启 · 切后台立锁',
            AFTER_1M: '已开启 · 1 分钟锁定',
            AFTER_5M: '已开启 · 5 分钟锁定',
          };
          text = map[lock.timeout] || '已开启';
        } else if (lock.recentsShieldEnabled) {
          active = true;
          text = '后台防窥已开启';
        } else {
          text = '未开启';
        }
      } else if (!bridge) {
        text = previewLockState.enabled ? '已开启' : previewLockState.recentsShieldEnabled ? '后台防窥已开启' : '未开启';
        active = !!(previewLockState.enabled || previewLockState.recentsShieldEnabled);
      }
      lockMeta.textContent = text;
      lockBtn.classList.toggle('is-active', active);
    }
    syncPrivacyLockPage(lock);

    const update = state.snapshot?.appUpdate || null;
    const hasUpdate = !!(update && Number(update.latestVersionCode || 0) > 0);
    const isUpdateUnread = !!(hasUpdate && (update.unread ?? update.hasNewBadge));
    const rawUpdateVer = String(update?.latestVersionName || '').trim();
    const updateVerName = rawUpdateVer
      ? (rawUpdateVer.startsWith('v') || rawUpdateVer.startsWith('V') ? `v${rawUpdateVer.slice(1)}` : `v${rawUpdateVer}`)
      : '';
    const updatePill = getEl('profile-about-update');
    const entryVersion = getEl('profile-about-version');
    if (updatePill) {
      if (hasUpdate) {
        updatePill.hidden = false;
        updatePill.textContent = `新版本 ${updateVerName}`.trim();
        updatePill.classList.toggle('is-unread', isUpdateUnread);
        if (entryVersion) entryVersion.hidden = true;
        if (!updatePill._boundClick) {
          updatePill._boundClick = true;
          updatePill.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();
            openAppUpdate();
          });
        }
      } else {
        updatePill.hidden = true;
        updatePill.textContent = '';
        updatePill.classList.remove('is-unread');
        if (entryVersion && entryVersion.textContent) entryVersion.hidden = false;
      }
    }

    if (window.ThemeTwoAbout?.refresh && getEl('about-app')) {
      window.ThemeTwoAbout.refresh();
    } else {
      const rawVer = String(state.snapshot?.version || '').trim();
      const versionLabel = rawVer ? (rawVer.startsWith('v') || rawVer.startsWith('V') ? `v${rawVer.slice(1)}` : `v${rawVer}`) : '';
      const aboutVersionBadge = getEl('about-version-badge');
      if (aboutVersionBadge && versionLabel) {
        aboutVersionBadge.textContent = versionLabel;
      }
      const aboutRowPill = getEl('about-update-row-pill');
      const aboutUpdateMeta = getEl('about-update-meta');
      if (aboutRowPill) {
        aboutRowPill.hidden = !hasUpdate;
        aboutRowPill.textContent = hasUpdate ? `新版本 ${updateVerName}`.trim() : '';
      }
      if (aboutUpdateMeta) {
        aboutUpdateMeta.hidden = hasUpdate;
        if (!hasUpdate) aboutUpdateMeta.textContent = '已是最新';
      }
    }

    document.querySelectorAll('.nav-item[data-tab="settings"] .nav-face').forEach(face => {
      face.classList.toggle('has-update-dot', isUpdateUnread);
    });
  }

  const previewLockState = {
    enabled: false,
    timeout: 'IMMEDIATE',
    recentsShieldEnabled: false,
    available: true,
    canAuthenticate: true,
  };

  function resolvePrivacyLockState(lockOverride) {
    const raw = lockOverride || state.snapshot?.privacyLock;
    if (raw) {
      const authReady = raw.canAuthenticate ?? raw.available ?? true;
      return {
        enabled: !!raw.enabled,
        timeout: raw.timeout || 'IMMEDIATE',
        recentsShieldEnabled: !!raw.recentsShieldEnabled,
        authReady: !!authReady,
      };
    }
    if (nativeBridge()) {
      return {
        enabled: false,
        timeout: 'IMMEDIATE',
        recentsShieldEnabled: false,
        authReady: true,
      };
    }
    return {
      enabled: previewLockState.enabled,
      timeout: previewLockState.timeout,
      recentsShieldEnabled: previewLockState.recentsShieldEnabled,
      authReady: previewLockState.authReady !== false,
    };
  }

  function syncPrivacyLockPage(lockOverride) {
    const pageEl = getEl('privacy-lock');
    if (!pageEl) return;
    const bridge = nativeBridge();
    const lock = resolvePrivacyLockState(lockOverride);

    const heroCard = getEl('privacy-hero-card');
    const heroHeading = getEl('privacy-hero-heading');
    const statusPill = getEl('privacy-status-pill');
    const heroSub = getEl('privacy-hero-sub');
    if (heroCard) heroCard.classList.toggle('is-protected', lock.enabled || lock.recentsShieldEnabled);
    if (heroHeading && statusPill && heroSub) {
      if (!lock.authReady) {
        heroHeading.textContent = lock.recentsShieldEnabled ? '后台防窥已开启' : '未设置设备解锁';
        statusPill.textContent = lock.recentsShieldEnabled ? '防窥保护中' : '需系统设置';
        statusPill.dataset.state = lock.recentsShieldEnabled ? 'shield' : 'unavailable';
        heroSub.textContent = '请先在系统设置中开启指纹、面容或锁屏密码以启用验证锁';
      } else if (lock.enabled) {
        heroHeading.textContent = '隐私保护已开启';
        statusPill.textContent = '本机防护中';
        statusPill.dataset.state = 'active';
        heroSub.textContent = '仅通过本机指纹、面容或锁屏密码解锁';
      } else if (lock.recentsShieldEnabled) {
        heroHeading.textContent = '后台防窥已开启';
        statusPill.textContent = '防窥保护中';
        statusPill.dataset.state = 'shield';
        heroSub.textContent = '切出多任务时自动遮挡敏感金额与截图';
      } else {
        heroHeading.textContent = '隐私保护未开启';
        statusPill.textContent = '未开启';
        statusPill.dataset.state = 'off';
        heroSub.textContent = '开启后，切回应用需验证指纹、面容或密码';
      }
    }

    const lockSwitch = getEl('privacy-lock-toggle');
    const lockDesc = getEl('privacy-lock-toggle-desc');
    if (lockSwitch) {
      lockSwitch.setAttribute('aria-checked', String(lock.enabled));
      lockSwitch.disabled = !lock.authReady;
      if (!lockSwitch._boundPrivacy) {
        lockSwitch._boundPrivacy = true;
        lockSwitch.addEventListener('click', () => {
          const cur = resolvePrivacyLockState();
          if (bridge?.setPrivacyLockEnabled) {
            bridge.setPrivacyLockEnabled(!cur.enabled);
          } else if (bridge?.openPrivacyLockSettings) {
            bridge.openPrivacyLockSettings();
          } else {
            previewLockState.enabled = !cur.enabled;
            syncProfileEnhancements();
          }
        });
      }
    }
    if (lockDesc) {
      lockDesc.textContent = lock.authReady
        ? '启动或切回应用时需验证身份'
        : '设备尚未设置锁屏密码、指纹或面容';
    }

    const timeoutBlock = getEl('privacy-timeout-block');
    const timeoutHint = getEl('privacy-timeout-hint');
    if (timeoutBlock) timeoutBlock.classList.toggle('is-muted', !lock.enabled);
    if (timeoutHint) timeoutHint.hidden = lock.enabled;

    const seg = getEl('privacy-timeout-segment');
    if (seg) {
      seg.querySelectorAll('[data-lock-timeout]').forEach(btn => {
        const key = btn.dataset.lockTimeout;
        const active = key === lock.timeout;
        btn.setAttribute('aria-checked', String(active));
        btn.disabled = !lock.enabled;
        if (!btn._boundPrivacy) {
          btn._boundPrivacy = true;
          btn.addEventListener('click', () => {
            const cur = resolvePrivacyLockState();
            if (!cur.enabled) return;
            if (bridge?.setPrivacyLockTimeout) {
              bridge.setPrivacyLockTimeout(key);
            } else {
              previewLockState.timeout = key;
              syncProfileEnhancements();
            }
          });
        }
      });
    }

    const shieldSwitch = getEl('privacy-shield-toggle');
    const shieldDesc = getEl('privacy-shield-toggle-desc');
    if (shieldSwitch) {
      const shieldOn = lock.enabled || lock.recentsShieldEnabled;
      shieldSwitch.setAttribute('aria-checked', String(shieldOn));
      shieldSwitch.disabled = lock.enabled;
      if (!shieldSwitch._boundPrivacy) {
        shieldSwitch._boundPrivacy = true;
        shieldSwitch.addEventListener('click', () => {
          const cur = resolvePrivacyLockState();
          if (cur.enabled) return;
          if (bridge?.setPrivacyRecentsShield) {
            bridge.setPrivacyRecentsShield(!cur.recentsShieldEnabled);
          } else {
            previewLockState.recentsShieldEnabled = !cur.recentsShieldEnabled;
            syncProfileEnhancements();
          }
        });
      }
    }
    if (shieldDesc) {
      shieldDesc.textContent = lock.enabled
        ? '开启验证解锁期间已自动开启后台遮挡保护'
        : '切换后台卡片时自动遮挡敏感金额与截图';
    }
  }

  function openPrivacyLock(fromPage = 'settings') {
    if (typeof window.LedgerThemes !== 'undefined' && window.Boolean(LedgerThemes.isExtended?.()) && getEl('privacy-lock') && typeof window.openPrivacyLockPage === 'function') {
      window.openPrivacyLockPage(true, fromPage);
      return;
    }
    const bridge = nativeBridge();
    if (bridge?.openPrivacyLockSettings) {
      bridge.openPrivacyLockSettings();
      return;
    }
    if (typeof window.showSheet === 'function') {
      window.showSheet(
        '应用隐私锁',
        '<p class="sheet-copy">应用隐私锁可调用设备指纹、面容或锁屏密码保护账本，并在多任务切换视图中隐藏敏感金额。请在 Android 应用中开启。</p><div class="sheet-actions"><button type="button" class="primary" onclick="closeSheet()">知道了</button></div>',
        'privacy-lock-info',
      );
    }
  }

  function openAppUpdate() {
    const update = state.snapshot?.appUpdate;
    if (
      typeof window.LedgerThemes !== 'undefined' &&
      window.Boolean(LedgerThemes.isExtended?.()) &&
      window.ThemeTwoAbout?.openUpdateModal &&
      update &&
      Number(update.latestVersionCode || 0) > 0
    ) {
      window.ThemeTwoAbout.openUpdateModal(update);
      return;
    }
    const bridge = nativeBridge();
    if (bridge?.openAppUpdate) {
      bridge.openAppUpdate();
      return;
    }
    if (update && typeof window.showSheet === 'function') {
      window.showSheet(
        `发现新版本 ${esc(update.latestVersionName || '')}`,
        `<p class="sheet-copy">${esc(update.releaseNotes || '包含性能优化与稳定性提升。')}</p><div class="sheet-actions"><button type="button" class="primary" onclick="closeSheet()">知道了</button></div>`,
        'app-update-preview',
      );
      return;
    }
    if (typeof window.showSheet === 'function') {
      window.showSheet(
        '检查新版本',
        '<p class="sheet-copy">当前已是最新版本。</p><div class="sheet-actions"><button type="button" class="primary" onclick="closeSheet()">知道了</button></div>',
        'app-update-preview',
      );
    }
  }

  // ---------------------------------------------------------------------------
  // 2. Quick #Tag Chips, Record Click-to-Search, Bill Row Pills
  // ---------------------------------------------------------------------------
  function suggestedTagsForInput(inputEl) {
    const active = extractTags(inputEl?.value || '');
    const popular = Array.isArray(state.snapshot?.popularTags) ? state.snapshot.popularTags : [];
    const merged = [];
    const seen = new Set();
    for (const item of [...active, ...popular, ...DEFAULT_TAGS]) {
      const normalized = normalizeTagName(item);
      if (!normalized) continue;
      const key = normalized.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(normalized);
      }
      if (merged.length >= 8) break;
    }
    return { merged, activeKeys: new Set(active.map(t => t.toLowerCase())) };
  }

  function renderQuickTagBar(container, inputEl) {
    if (!container || !inputEl) return;
    const { merged, activeKeys } = suggestedTagsForInput(inputEl);
    const pinAdd = container.id === 'manual-tag-bar' && LedgerThemes.isExtended();
    const tags = merged.map(tag => {
      const pressed = activeKeys.has(tag.toLowerCase());
      return `<button type="button" class="quick-tag-chip" data-quick-tag="${esc(tag)}" aria-pressed="${pressed}">#${esc(tag)}</button>`;
    }).join('');
    const add = '<button type="button" class="quick-tag-chip quick-tag-add" data-quick-tag-add="1">+ 标签</button>';
    const nextHtml = `<div class="quick-tag-scroll" role="group" aria-label="快捷标签">${tags}${pinAdd ? '' : add}</div>${pinAdd ? add : ''}`;
    if (container._lastHtml !== nextHtml) {
      container.innerHTML = nextHtml;
      container._lastHtml = nextHtml;
    }
    if (!container._bound) {
      container._bound = true;
      container.addEventListener('click', event => {
        const addBtn = event.target.closest('[data-quick-tag-add]');
        if (addBtn) {
          openCustomTagSheet(inputEl, container);
          return;
        }
        const chip = event.target.closest('[data-quick-tag]');
        if (!chip) return;
        applyTagToggle(inputEl, chip.dataset.quickTag, container);
      });
      inputEl.addEventListener('input', () => renderQuickTagBar(container, inputEl));
    }
  }

  function applyTagToggle(inputEl, rawTag, container) {
    const res = toggleTagInText(inputEl.value, rawTag);
    if (!res.ok) {
      if (typeof window.notify === 'function') window.notify(res.error);
      return;
    }
    inputEl.value = res.value;
    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
    renderQuickTagBar(container, inputEl);
  }

  function openCustomTagSheet(inputEl, container) {
    if (typeof window.showSheet !== 'function') return;
    window.showSheet(
      '添加 #标签',
      `<form id="custom-tag-form" class="tag-custom-form" novalidate>
        <p class="sheet-copy">输入标签名称（最多 20 字，支持跨分类聚合统计）</p>
        <input type="text" id="custom-tag-input" class="month-input" maxlength="20" placeholder="例如：装修、宠物、北海道" autocomplete="off" autofocus/>
        <div class="sheet-actions">
          <button type="button" onclick="closeSheet()">取消</button>
          <button type="submit" class="primary">添加到备注</button>
        </div>
      </form>`,
      'custom-tag',
    );
    const form = getEl('custom-tag-form');
    const field = getEl('custom-tag-input');
    form?.addEventListener('submit', event => {
      event.preventDefault();
      const tag = normalizeTagName(field?.value || '');
      if (!tag) {
        if (typeof window.notify === 'function') window.notify('请输入有效的标签名称（不含空格与标点）');
        field?.focus();
        return;
      }
      if (!extractTags(inputEl.value).some(t => t.toLowerCase() === tag.toLowerCase())) {
        applyTagToggle(inputEl, tag, container);
      }
      if (typeof window.closeSheet === 'function') window.closeSheet();
    });
  }

  function syncManualTagBar() {
    const manualDeck = document.querySelector('#manual .manual-deck');
    const manualActions = manualDeck?.querySelector('.manual-actions');
    const manualNote = getEl('manual-note');
    if (!manualDeck || !manualActions || !manualNote) return;
    let bar = getEl('manual-tag-bar');
    if (!bar) {
      state.applying = true;
      try {
        bar = document.createElement('div');
        bar.id = 'manual-tag-bar';
        bar.className = 'quick-tag-bar manual-quick-tag-bar';
        manualActions.after(bar);
      } finally {
        state.applying = false;
      }
    }
    renderQuickTagBar(bar, manualNote);
  }

  function ensureRecordContainers() {
    const form = getEl('import-form');
    const noteEl = getEl('note');
    if (!form || !noteEl) return null;
    const noteRow = noteEl.closest('#import-form > *') || noteEl.parentElement;
    if (!noteRow) return null;

    let strip = getEl('record-tag-strip');
    let bar = getEl('record-tag-bar');
    let instBar = getEl('record-installment-bar');
    state.applying = true;
    try {
      if (!strip) {
        strip = document.createElement('div');
        strip.id = 'record-tag-strip';
        strip.className = 'record-tag-strip';
        strip.hidden = true;
        noteRow.after(strip);
      }
      if (!bar) {
        bar = document.createElement('div');
        bar.id = 'record-tag-bar';
        bar.className = 'quick-tag-bar record-quick-tag-bar';
        strip.after(bar);
      }
      if (!instBar) {
        instBar = document.createElement('div');
        instBar.id = 'record-installment-bar';
        instBar.className = 'record-installment-bar';
        instBar.hidden = true;
        const tools = form.querySelector('.editor-tools') || form.querySelector('.actions');
        if (tools) tools.before(instBar);
        else form.appendChild(instBar);
      }
    } finally {
      state.applying = false;
    }
    return { form, noteEl, strip, bar, instBar };
  }

  function loadCurrentRecordAuthoritative() {
    const id = state.activeRecordId;
    if (!id) return null;
    const cached = state.recordsById.get(id);
    if (cached) return cached;
    if (state.activeRecordDetails?.id === id) return state.activeRecordDetails;
    if (typeof draft !== 'undefined' && draft && Number(draft.id) === id) {
      state.activeRecordDetails = draft;
      return draft;
    }
    const bridge = nativeBridge();
    if (bridge?.recordDetails) {
      try {
        const res = JSON.parse(bridge.recordDetails(id));
        if (res?.ok && res.record) {
          state.activeRecordDetails = res.record;
          return res.record;
        }
      } catch (_) {}
    }
    return null;
  }

  function syncRecordExtras() {
    const panel = getEl('record-panel');
    if (!panel || !panel.open) return;
    const els = ensureRecordContainers();
    if (!els) return;
    const { noteEl, strip, bar, instBar } = els;
    const isPage = panel.classList.contains('record-page');
    const isViewing = isPage && panel.classList.contains('record-viewing');

    // Quick-add tag chips when creating/editing
    bar.hidden = isViewing;
    if (!bar.hidden) renderQuickTagBar(bar, noteEl);

    // Clickable tag jump pills in saved record view (Theme 2 embeds tags directly inside the voucher stub)
    const themeTwo = LedgerThemes.isExtended();
    const tags = extractTags(noteEl.value);
    const summaryEl = getEl('record-page-summary');
    if (summaryEl && !summaryEl._tagJumpBound) {
      summaryEl._tagJumpBound = true;
      summaryEl.addEventListener('click', event => {
        const btn = event.target.closest('[data-jump-tag]');
        if (!btn) return;
        searchByTag(btn.dataset.jumpTag);
      });
    }
    if (isViewing && tags.length && !themeTwo) {
      strip.hidden = false;
      const html = tags
        .map(tag => `<button type="button" class="record-tag-jump" data-jump-tag="${esc(tag)}">#${esc(tag)} <span aria-hidden="true">›</span></button>`)
        .join('');
      if (strip.innerHTML !== html) strip.innerHTML = html;
      if (!strip._bound) {
        strip._bound = true;
        strip.addEventListener('click', event => {
          const btn = event.target.closest('[data-jump-tag]');
          if (!btn) return;
          searchByTag(btn.dataset.jumpTag);
        });
      }
    } else {
      strip.hidden = true;
    }

    // Installment amortization bar: suppressed on Theme-2 (both viewing & editing)
    if (themeTwo) {
      instBar.hidden = true;
      return;
    }
    const rec = isPage ? (themeTwo ? draft : loadCurrentRecordAuthoritative()) : null;
    const isPostedExpense =
      rec &&
      (!themeTwo || isViewing) &&
      rec.state === 'POSTED' &&
      (getEl('direction')?.dataset.value || rec.direction) === 'EXPENSE' &&
      !rec.refund &&
      Number(rec.amountCents || 0) > 0;
    if (!isPostedExpense) {
      instBar.hidden = true;
      return;
    }
    instBar.hidden = false;
    const inst = rec.installment || null;
    const html = inst
      ? `<div class="record-installment-copy">
          <strong>分期摊销 · ${inst.periods} 期</strong>
          <small>第 ${inst.currentPeriod || inst.completedPeriods}/${inst.periods} 期 · 每期约 ¥${formatMoney(inst.laterPaymentCents)}${themeTwo && rec.excludeFromBudget ? ' · 原消费不计预算' : inst.budgetAmortized ? ' · 按月摊入预算' : ' · 仅账单标注'}</small>
         </div>
         <button type="button" id="record-installment-edit" class="record-installment-btn">${themeTwo ? '查看分期' : '调整'}</button>`
      : `<div class="record-installment-copy">
          <strong>大额消费分期摊销</strong>
          <small>拆分 2–60 期计入每月预算，告别单月预算暴涨</small>
         </div>
         <button type="button" id="record-installment-edit" class="record-installment-btn">设置分期</button>`;
    if (instBar.innerHTML !== html) instBar.innerHTML = html;
    const editBtn = getEl('record-installment-edit');
    if (editBtn) editBtn.onclick = () => themeTwo ? ThemeTwoInstallments.fromRecord(rec) : openInstallmentSheet(rec);
  }

  function searchByTag(rawTag) {
    const tag = normalizeTagName(rawTag);
    if (!tag) return;
    const targetQuery = `#${tag}`;
    const sheet = getEl('sheet');
    if (sheet?.open && typeof window.closeSheet === 'function') {
      window.closeSheet(false);
    }
    const panel = getEl('record-panel');
    if (panel?.open) {
      const backBtn = getEl('record-back');
      if (backBtn) backBtn.click();
      else window.LedgerUI?.back?.();
    }
    if (typeof window.go === 'function') {
      window.go('ledger');
    }
    setTimeout(() => {
      const searchForm = getEl('ledger-search-form');
      const searchToggle = getEl('search-toggle');
      const searchInput = getEl('ledger-search');
      if (searchForm && searchForm.hidden && searchToggle) {
        searchToggle.click();
      }
      if (searchInput) {
        searchInput.value = targetQuery;
        searchInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }, 30);
  }

  function decorateEntries() {
    const entries = getEl('entries');
    if (!entries) return;
    const rows = entries.querySelectorAll('[data-record], [data-pending]');
    if (!rows.length) return;
    state.applying = true;
    try {
      for (const btn of rows) {
        const id = Number(btn.dataset.record || btn.dataset.pending);
        const rec = state.recordsById.get(id);
        if (!rec) continue;
        const meta = btn.querySelector('.record-meta') || btn.querySelector('.entry-subtitle');
        if (!meta) continue;
        const tags = Array.isArray(rec.tags) ? rec.tags.slice(0, 2) : extractTags(rec.note).slice(0, 2);
        const inst = rec.installment || null;
        const existing = btn.querySelector('.entry-enhancements');
        if (!tags.length && !inst) {
          if (existing) existing.remove();
          continue;
        }
        const badgeHtml =
          (inst
            ? `<span class="entry-installment-pill">分期 ${inst.currentPeriod || inst.completedPeriods}/${inst.periods}</span>`
            : '') +
          tags.map(t => `<span class="entry-tag-pill">#${esc(t)}</span>`).join('');
        if (existing) {
          if (existing.innerHTML !== badgeHtml) existing.innerHTML = badgeHtml;
        } else {
          const wrap = document.createElement('span');
          wrap.className = 'entry-enhancements';
          wrap.innerHTML = badgeHtml;
          meta.appendChild(wrap);
        }
      }
    } finally {
      state.applying = false;
    }
  }

  // ---------------------------------------------------------------------------
  // 3. Cross-Category #Tag Ranking in Statistics (Classic + Theme-2)
  // ---------------------------------------------------------------------------
  function readStatsPeriodAndDirection() {
    const statsScreen = getEl('stats');
    const yearMethod = window.ThemeTwoStats?.year?.();
    let period = '';
    if (yearMethod && /^\d{4}$/.test(String(yearMethod))) {
      period = String(yearMethod);
    } else {
      const monthLabel = String(getEl('stats-month')?.textContent || '').trim();
      const ymMatch = monthLabel.match(/(\d{4})年(\d{1,2})月/);
      const yMatch = monthLabel.match(/^(\d{4})年?$/);
      if (ymMatch) {
        period = `${ymMatch[1]}-${ymMatch[2].padStart(2, '0')}`;
      } else if (yMatch) {
        period = yMatch[1];
      } else {
        const d = new Date();
        period = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      }
    }
    const screenDir = String(statsScreen?.dataset.direction || 'expense').toLowerCase();
    const rankingDir = String(getEl('ranking')?.dataset.type || screenDir).toLowerCase();
    let direction = 'EXPENSE';
    if (screenDir === 'all') direction = 'ALL';
    else if (rankingDir === 'income' || screenDir === 'income') direction = 'INCOME';
    return { period, direction };
  }

  function computeFallbackTagRanking(period, direction) {
    const records = Array.isArray(state.snapshot?.records) ? state.snapshot.records : [];
    const buckets = new Map();
    for (const r of records) {
      if (!r || r.state !== 'POSTED' || Number(r.amountCents || 0) <= 0) continue;
      if (r.direction === 'EXPENSE' && r.reimburseStatus === 'REIMBURSED') continue;
      if (direction !== 'ALL' && r.direction !== direction) continue;
      const d = new Date(Number(r.occurredAt || 0));
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (period.length === 4 ? ym.slice(0, 4) !== period : ym !== period) continue;
      for (const tag of extractTags(r.note)) {
        const key = tag.toLowerCase();
        const item = buckets.get(key) || { tag, amountCents: 0, count: 0 };
        item.amountCents += Number(r.amountCents);
        item.count += 1;
        buckets.set(key, item);
      }
    }
    return [...buckets.values()].sort((a, b) => b.amountCents - a.amountCents || b.count - a.count);
  }

  function renderStatsTags() {
    const statsScreen = getEl('stats');
    if (!statsScreen || !statsScreen.classList.contains('mobile-active')) return;
    const isThemeTwo = Boolean(window.LedgerThemes?.isExtended?.());
    if (isThemeTwo && getEl('stats-rank-tabs')) {
      getEl('stats-tags-card')?.remove();
      return;
    }
    const host = isThemeTwo ? getEl('stats-data') : getEl('stats-paper');
    if (!host) return;

    let card = getEl('stats-tags-card');
    state.applying = true;
    try {
      if (!card || card.parentElement !== host) {
        card?.remove();
        card = document.createElement('section');
        card.id = 'stats-tags-card';
        card.className = isThemeTwo ? 'stats-card stats-tags-card' : 'stats-tags-card classic-tags-card';
        card.setAttribute('aria-label', '标签跨分类聚合');
        host.appendChild(card);
      }
    } finally {
      state.applying = false;
    }

    const { period, direction } = readStatsPeriodAndDirection();
    const bridge = nativeBridge();
    let items = [];
    if (bridge?.tagRanking) {
      try {
        const res = JSON.parse(bridge.tagRanking(period, direction));
        if (res?.ok && Array.isArray(res.items)) items = res.items;
      } catch (_) {}
    } else {
      items = computeFallbackTagRanking(period, direction);
    }

    const dirLabel = direction === 'INCOME' ? '收入' : direction === 'ALL' ? '收支' : '支出';
    const total = items.reduce((sum, item) => sum + Number(item.amountCents || 0), 0);
    const peak = items.length ? Math.max(1, Number(items[0].amountCents || 0)) : 1;

    const TAGS_PREF_KEY = 'ledger.stats.tags.collapsed';
    let savedPref = null;
    try { savedPref = localStorage.getItem(TAGS_PREF_KEY); } catch (_) {}
    const collapsed = savedPref !== null ? savedPref === '1' : !items.length;
    card.classList.toggle('stats-card-collapsed', collapsed);

    const bodyHtml = !items.length
      ? '<p class="stats-tags-empty">在账单备注中添加 #出差、#旅行 等标签，即可跨越餐饮/交通/住宿自动汇总</p>'
      : `<ul class="stats-tags-list">` +
        items
          .slice(0, 8)
          .map(item => {
            const pct = total > 0 ? Math.round((Number(item.amountCents) * 100) / total) : 0;
            const barWidth = Math.max(6, Math.round((Number(item.amountCents) * 100) / peak));
            return `<li>
              <button type="button" class="stats-tag-row" data-stats-tag="${esc(item.tag)}">
                <span class="stats-tag-main">
                  <span class="stats-tag-chip">#${esc(item.tag)}</span>
                  <span class="stats-tag-count">${Number(item.count)} 笔 · ${pct}%</span>
                  <strong class="stats-tag-amount">¥${formatMoney(item.amountCents)}</strong>
                </span>
                <span class="stats-tag-track"><span style="width:${barWidth}%"></span></span>
              </button>
            </li>`;
          })
          .join('') +
        `</ul>`;

    const summaryText = items.length ? `${items.length} 个标签 · 已收起` : '暂无标签消费 · 点击展开用法';
    const html = `<header class="stats-tags-head">
        <h2>#标签聚合排行</h2>
        <span>${esc(period)} · ${dirLabel}</span>
        <button type="button" class="stats-collapse-toggle" data-stats-tags-toggle aria-expanded="${String(!collapsed)}">${collapsed ? '展开 ▾' : '收起 ▴'}</button>
      </header>
      ${collapsed ? `<p class="stats-collapsed-summary">${summaryText}</p>` : bodyHtml}`;
    if (card._lastHtml !== html) {
      card.innerHTML = html;
      card._lastHtml = html;
    }
    if (!card._bound) {
      card._bound = true;
      card.addEventListener('click', event => {
        if (event.target.closest('[data-stats-tags-toggle]')) {
          let cur = collapsed;
          try {
            const p = localStorage.getItem(TAGS_PREF_KEY);
            cur = p !== null ? p === '1' : !items.length;
            localStorage.setItem(TAGS_PREF_KEY, cur ? '0' : '1');
          } catch (_) {}
          renderStatsTags();
          return;
        }
        const btn = event.target.closest('[data-stats-tag]');
        if (btn) searchByTag(btn.dataset.statsTag);
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 4. Big-Purchase Installment Amortization Sheet & Budget Hint
  // ---------------------------------------------------------------------------
  function syncBudgetInstallmentHint() {
    const details = getEl('budget-details');
    if (!details) return;
    const summary = state.snapshot?.ledgerView?.summary?.plans?.installmentAmortization;
    let hint = getEl('home-installment-hint');
    if (!summary || Number(summary.activeCount || 0) <= 0) {
      if (hint) hint.hidden = true;
      return;
    }
    state.applying = true;
    try {
      if (!hint) {
        hint = document.createElement('div');
        hint.id = 'home-installment-hint';
        hint.className = 'home-card budget-installment-hint';
        const anchor = getEl('home-reimburse-card') || getEl('home-wealth-card');
        if (anchor && anchor.parentElement === details) anchor.before(hint);
        else details.prepend(hint);
      }
      hint.hidden = false;
      const delta = Number(summary.budgetDeltaCents || 0);
      const deltaText =
        delta === 0
          ? ''
          : `（月预算${delta < 0 ? '延后分摊 −' : '本月摊入 +'}¥${formatMoney(Math.abs(delta))}）`;
      const nextText = `<span class="budget-installment-badge">分期摊销</span><span class="budget-installment-copy">生效中 ${Number(summary.activeCount)} 笔 · 本月应计 ¥${formatMoney(summary.monthDueCents)}${esc(deltaText)}</span>`;
      if (hint.innerHTML !== nextText) hint.innerHTML = nextText;
    } finally {
      state.applying = false;
    }
  }

  function installmentPayments(totalCents, periods, feeCents) {
    const later = Math.floor(totalCents / periods) + feeCents;
    return { first: later + totalCents % periods, later };
  }

  function openInstallmentSheet(record) {
    if (!record || typeof window.showSheet !== 'function') return;
    const totalCents = Number(record.amountCents || 0);
    if (totalCents <= 0) return;
    const existing = record.installment || null;
    const initialPeriods = existing?.periods || 12;
    const initialFee = existing?.feePerPeriodCents ? (existing.feePerPeriodCents / 100).toFixed(2) : '';
    const initialAmortized = existing ? !!existing.budgetAmortized : true;
    const initialMode = existing?.interestMode === 'NONE' && existing?.feePerPeriodCents > 0 ? 'PERIOD_FEE' : (existing?.interestMode || 'NONE');
    const initialRate = existing?.annualRateBps ? (existing.annualRateBps / 100).toFixed(2) : '';
    const initialPaid = existing?.paidPeriods != null ? existing.paidPeriods : 0;
    const linkedAcc = existing?.accountUid ? state.accountsByUid.get(String(existing.accountUid)) || null : null;
    const inferPlatform = () => {
      const kind = linkedAcc?.kind || '';
      if (kind === 'dbt_huabei') return 'HUABEI';
      if (kind === 'dbt_baitiao') return 'BAI_TIAO';
      if (kind === 'credit') return 'CREDIT_CARD';
      const text = `${record.merchant || ''} ${record.category || ''}`;
      if (text.includes('花呗')) return 'HUABEI';
      if (text.includes('白条')) return 'BAI_TIAO';
      return 'CREDIT_CARD';
    };
    const initialPlatform = inferPlatform();
    const platformNames = { CREDIT_CARD: '信用卡', HUABEI: '花呗', BAI_TIAO: '京东白条' };
    const cycleLabel = cycle =>
      !cycle ? '' : `账单日 ${cycle.statementDay} 日 · ${cycle.dueMode === 'DAYS_AFTER' ? `账单日后 ${cycle.dueDay} 天` : `还款日 ${cycle.dueDay} 日`}`;
    const annualFeeLabel = profile => {
      if (!profile || profile.annualFeeMode === 'NONE') return '未设置年费规则';
      if (profile.annualFeeMode === 'SWIPE_COUNT') return `刷 ${Number(profile.annualFeeTarget || 0)} 次免年费 · 已刷 ${Number(profile.annualFeeProgress || 0)} 次`;
      return profile.annualFeeNote ? `积分/日期免年费 · ${profile.annualFeeNote}` : '积分/日期免年费';
    };

    window.showSheet(
      '分期摊销设置',
      `<form id="installment-plan-form" class="installment-form" novalidate>
        <p class="sheet-copy">${esc(record.merchant || record.category)} · 总金额 ¥${formatMoney(totalCents)}</p>
        <div class="installment-presets" role="group" aria-label="快捷分期期数">
          ${[3, 6, 12, 24]
            .map(n => `<button type="button" class="installment-preset-btn" data-inst-periods="${n}" aria-pressed="${n === initialPeriods}">${n} 期</button>`)
            .join('')}
        </div>
        <div class="installment-presets installment-platform-row" role="radiogroup" aria-label="分期平台">
          ${['CREDIT_CARD', 'HUABEI', 'BAI_TIAO'].map(key => `<button type="button" class="installment-preset-btn" data-inst-platform="${key}" aria-pressed="${String(key === initialPlatform)}">${platformNames[key]}</button>`).join('')}
        </div>
        <div class="installment-field-grid">
          <label>分期期数（2–60）
            <input type="number" id="inst-periods" min="2" max="60" value="${initialPeriods}" required/>
          </label>
          <label>已还期数（0–期数）
            <input type="number" id="inst-paid" min="0" max="60" step="1" value="${initialPaid}"/>
          </label>
        </div>
        <div class="installment-field-grid">
          <label>利息模式
            <select id="inst-interest-mode">
              <option value="NONE">无息</option>
              <option value="PERIOD_FEE">每期手续费</option>
              <option value="ANNUAL_RATE">年化利率</option>
            </select>
          </label>
          <label id="inst-fee-label">每期手续费（元）
            <input type="text" id="inst-fee" inputmode="decimal" maxlength="12" placeholder="0.00" value="${esc(initialFee)}"/>
          </label>
          <label id="inst-rate-label" hidden>年化利率（%）
            <input type="text" id="inst-rate" inputmode="decimal" maxlength="6" placeholder="12.00" value="${esc(initialRate)}"/>
          </label>
        </div>
        <div id="inst-linked-info" class="installment-preview"></div>
        <label class="installment-check-row">
          <input type="checkbox" id="inst-budget-amortized"${initialAmortized ? ' checked' : ''}/>
          <span>按月摊销计入月度预算</span>
        </label>
        <div id="inst-preview" class="installment-preview"></div>
        <div class="sheet-actions">
          ${existing ? '<button type="button" class="danger" id="inst-clear-btn">取消分期</button>' : '<button type="button" onclick="closeSheet()">取消</button>'}
          <button type="submit" class="primary">保存分期</button>
        </div>
      </form>`,
      'installment-editor',
    );

    const form = getEl('installment-plan-form');
    const periodsEl = getEl('inst-periods');
    const feeEl = getEl('inst-fee');
    const rateEl = getEl('inst-rate');
    const modeEl = getEl('inst-interest-mode');
    const paidEl = getEl('inst-paid');
    const previewEl = getEl('inst-preview');
    const linkedInfoEl = getEl('inst-linked-info');
    modeEl.value = initialMode;

    const currentPlatform = () => form.querySelector('[data-inst-platform][aria-pressed="true"]')?.dataset.instPlatform || 'CREDIT_CARD';
    const renderLinkedInfo = () => {
      if (!linkedInfoEl) return;
      const platform = currentPlatform();
      const rows = [`<div><span>平台</span><strong>${platformNames[platform]}</strong></div>`];
      rows.push(`<div><span>首期</span><strong>${existing?.startMonth ? `${existing.startMonth.slice(0, 4)}年${Number(existing.startMonth.slice(5))}月` : '按原消费月份'}</strong></div>`);
      if (linkedAcc?.creditCycle) rows.push(`<div><span>账单 / 还款</span><strong>${cycleLabel(linkedAcc.creditCycle)}</strong></div>`);
      if (platform === 'CREDIT_CARD' && linkedAcc?.creditProfile) {
        const profile = linkedAcc.creditProfile;
        rows.push(`<div><span>额度</span><strong>${Number(profile.creditLimitCents || 0) > 0 ? `¥${formatMoney(profile.creditLimitCents)}` : '未设置'}</strong></div>`);
        rows.push(`<div><span>年费</span><strong>${annualFeeLabel(profile)}</strong></div>`);
      }
      linkedInfoEl.innerHTML = rows.join('');
    };

    const updatePreview = () => {
      const n = Math.max(2, Math.min(60, parseInt(periodsEl.value || '12', 10) || 12));
      form.querySelectorAll('[data-inst-periods]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(Number(btn.dataset.instPeriods) === n));
      });
      const mode = modeEl.value;
      const feeLabel = getEl('inst-fee-label');
      const rateLabel = getEl('inst-rate-label');
      if (feeLabel) { feeLabel.hidden = false; feeLabel.style.display = mode === 'PERIOD_FEE' ? '' : 'none'; }
      if (rateLabel) { rateLabel.hidden = false; rateLabel.style.display = mode === 'ANNUAL_RATE' ? '' : 'none'; }
      const paid = Math.max(0, Math.min(n, parseInt(paidEl.value || '0', 10) || 0));
      if (String(paid) !== paidEl.value && document.activeElement !== paidEl) paidEl.value = String(paid);
      paidEl.max = String(n);
      const feeText = String(feeEl.value || '').trim();
      const feeValid = mode !== 'PERIOD_FEE' || !feeText || /^\d+(?:\.\d{1,2})?$/.test(feeText);
      const feeCents = mode === 'PERIOD_FEE' && feeValid && feeText ? Math.round(Number(feeText) * 100) : 0;
      const { first: firstPay, later: laterPay } = installmentPayments(totalCents, n, feeCents);
      const rateText = String(rateEl.value || '').trim();
      const rateValid = mode !== 'ANNUAL_RATE' || !rateText || /^\d+(?:\.\d{1,2})?$/.test(rateText);
      const bps = mode === 'ANNUAL_RATE' && rateValid && rateText ? Math.round(Number(rateText) * 100) : 0;
      const firstInterest = bps > 0 ? Math.round(totalCents * bps / 120000) : 0;
      previewEl.innerHTML =
        `<div><span>首期应计（含余数）</span><strong>¥${formatMoney(firstPay + firstInterest)}</strong></div>` +
        `<div><span>第 2–${n} 期每月</span><strong>¥${formatMoney(laterPay)}</strong></div>` +
        (mode === 'ANNUAL_RATE' ? `<div><span>年化利率</span><strong>${(bps / 100).toFixed(2)}% · 按剩余本金逐期计</strong></div>` : '');
      renderLinkedInfo();
    };

    form.querySelectorAll('[data-inst-periods]').forEach(btn => {
      btn.onclick = () => {
        periodsEl.value = btn.dataset.instPeriods;
        updatePreview();
      };
    });
    form.querySelectorAll('[data-inst-platform]').forEach(btn => {
      btn.onclick = () => {
        form.querySelectorAll('[data-inst-platform]').forEach(x => x.setAttribute('aria-pressed', String(x === btn)));
        renderLinkedInfo();
      };
    });
    periodsEl.oninput = updatePreview;
    feeEl.oninput = updatePreview;
    rateEl.oninput = updatePreview;
    modeEl.onchange = updatePreview;
    paidEl.oninput = updatePreview;
    updatePreview();

    getEl('inst-clear-btn')?.addEventListener('click', () => {
      const bridge = nativeBridge();
      if (!bridge?.clearInstallmentPlan) {
        if (typeof window.notify === 'function') window.notify('请在 Android 应用中操作');
        return;
      }
      const res = JSON.parse(bridge.clearInstallmentPlan(record.uid));
      if (!res.ok) {
        if (typeof window.notify === 'function') window.notify(res.error || '取消失败');
        return;
      }
      if (typeof window.closeSheet === 'function') window.closeSheet();
      window.refresh?.();
      scheduleSync('all');
      if (typeof window.notify === 'function') window.notify('已取消分期摊销');
    });

    form.addEventListener('submit', event => {
      event.preventDefault();
      const n = parseInt(periodsEl.value || '0', 10);
      if (!Number.isInteger(n) || n < 2 || n > 60) {
        if (typeof window.notify === 'function') window.notify('分期期数须在 2 至 60 期之间');
        periodsEl.focus();
        return;
      }
      const mode = modeEl.value;
      const feeText = String(feeEl.value || '').trim();
      if (mode === 'PERIOD_FEE' && feeText && !/^\d+(?:\.\d{1,2})?$/.test(feeText)) {
        if (typeof window.notify === 'function') window.notify('每期手续费格式无效');
        feeEl.focus();
        return;
      }
      const feeCents = mode === 'PERIOD_FEE' && feeText ? Math.round(Number(feeText) * 100) : 0;
      if (feeCents > 10000000) {
        if (typeof window.notify === 'function') window.notify('每期手续费不能超过 ¥100,000.00');
        feeEl.focus();
        return;
      }
      const rateText = String(rateEl.value || '').trim();
      let bps = 0;
      if (mode === 'ANNUAL_RATE') {
        if (!/^\d+(?:\.\d{1,2})?$/.test(rateText)) {
          if (typeof window.notify === 'function') window.notify('年化利率须为非负百分比，最多两位小数');
          rateEl.focus();
          return;
        }
        const pct = Number(rateText);
        if (!(pct >= 0 && pct <= 100)) {
          if (typeof window.notify === 'function') window.notify('年化利率须在 0 至 100% 之间');
          rateEl.focus();
          return;
        }
        bps = Math.round(pct * 100);
      }
      const paid = parseInt(paidEl.value || '0', 10);
      if (!Number.isInteger(paid) || paid < 0 || paid > n) {
        if (typeof window.notify === 'function') window.notify('已还期数须在 0 至分期期数之间');
        paidEl.focus();
        return;
      }
      const bridge = nativeBridge();
      if (!bridge?.saveInstallmentPlan) {
        if (typeof window.notify === 'function') window.notify('请在 Android 应用中设置分期');
        return;
      }
      const res = JSON.parse(
        bridge.saveInstallmentPlan(
          JSON.stringify({
            recordUid: record.uid,
            periods: n,
            feePerPeriodCents: feeCents,
            budgetAmortized: !!getEl('inst-budget-amortized')?.checked,
            interestMode: mode,
            annualRateBps: bps,
            paidPeriods: paid,
          }),
        ),
      );
      if (!res.ok) {
        if (typeof window.notify === 'function') window.notify(res.error || '保存失败');
        return;
      }
      if (typeof window.closeSheet === 'function') window.closeSheet();
      window.refresh?.();
      scheduleSync('all');
      if (typeof window.notify === 'function') window.notify(`已设置 ${n} 期分期摊销`);
    });
  }

  // ---------------------------------------------------------------------------
  // 5. Credit Card Statement & Due Reminders + Assets Debt Pills
  // ---------------------------------------------------------------------------
  function buildDayOptions(maxDay, selectedValue, suffix) {
    let html = '';
    for (let d = 1; d <= maxDay; d++) {
      html += `<option value="${d}"${d === selectedValue ? ' selected' : ''}>${d} ${suffix}</option>`;
    }
    return html;
  }

  function ensureCreditCycleBox() {
    const form = getEl('account-add-form');
    if (!form) return null;
    let box = getEl('account-credit-cycle-box');
    if (box) return box;

    state.applying = true;
    try {
      box = document.createElement('section');
      box.id = 'account-credit-cycle-box';
      box.className = 'account-credit-cycle-box';
      box.hidden = true;
      box.setAttribute('aria-label', '信用卡账单日与还款日提醒');
      box.innerHTML = `
        <div class="account-credit-header">
          <div>
            <strong>账单日与还款日提醒</strong>
            <small>到期前推送提醒，并在资产页标注倒计时</small>
          </div>
          <label class="account-credit-toggle">
            <input type="checkbox" id="account-credit-enabled"/>
            <span>开启</span>
          </label>
        </div>
        <div id="account-credit-fields" class="account-credit-fields" hidden>
          <label>每月账单日
            <select id="account-credit-statement-day">${buildDayOptions(28, 5, '日')}</select>
          </label>
          <label>还款日规则
            <select id="account-credit-due-mode">
              <option value="FIXED_DAY">每月固定还款日</option>
              <option value="DAYS_AFTER">账单日后 N 天</option>
            </select>
          </label>
          <label id="account-credit-due-label">还款日 / 天数
            <select id="account-credit-due-day">${buildDayOptions(28, 25, '日')}</select>
          </label>
          <label>提前提醒
            <select id="account-credit-remind-days">
              <option value="3" selected>提前 3 天 09:00</option>
              <option value="1">提前 1 天 09:00</option>
              <option value="5">提前 5 天 09:00</option>
              <option value="0">仅页内展示提醒</option>
            </select>
          </label>
        </div>
      `;
      const bucketRow = getEl('account-bucket-row');
      if (bucketRow && bucketRow.closest('#account-add-form')) {
        bucketRow.after(box);
      } else {
        const anchor = getEl('account-edit-delete') || getEl('account-add-error') || form.lastElementChild;
        if (anchor) anchor.before(box);
        else form.appendChild(box);
      }
    } finally {
      state.applying = false;
    }

    const enabledEl = getEl('account-credit-enabled');
    const fieldsEl = getEl('account-credit-fields');
    const dueModeEl = getEl('account-credit-due-mode');
    const dueDayEl = getEl('account-credit-due-day');

    const refreshDueDayOptions = preserve => {
      const mode = dueModeEl.value;
      const max = mode === 'DAYS_AFTER' ? 30 : 28;
      const fallback = mode === 'DAYS_AFTER' ? 20 : 25;
      const cur = Math.min(max, Math.max(1, Number(preserve ?? dueDayEl.value ?? fallback)));
      dueDayEl.innerHTML = buildDayOptions(max, cur, mode === 'DAYS_AFTER' ? '天后' : '日');
    };

    enabledEl?.addEventListener('change', () => {
      fieldsEl.hidden = !enabledEl.checked;
    });
    dueModeEl?.addEventListener('change', () => {
      refreshDueDayOptions(dueModeEl.value === 'DAYS_AFTER' ? 20 : 25);
    });
    box._setCycle = cycle => {
      const has = !!cycle;
      enabledEl.checked = has;
      fieldsEl.hidden = !has;
      getEl('account-credit-statement-day').value = String(cycle?.statementDay || 5);
      dueModeEl.value = cycle?.dueMode === 'DAYS_AFTER' ? 'DAYS_AFTER' : 'FIXED_DAY';
      refreshDueDayOptions(cycle?.dueDay || (dueModeEl.value === 'DAYS_AFTER' ? 20 : 25));
      getEl('account-credit-remind-days').value = String(
        cycle?.remindDaysBefore != null ? cycle.remindDaysBefore : 3,
      );
    };

    form.addEventListener('change', event => {
      if (event.target.name === 'account-type') syncCreditCycleVisibility();
    });
    return box;
  }

  function saveAccountCycle(uid) {
    const enabled = getEl('account-credit-enabled');
    if (!enabled || (!enabled.checked && !state.accountsByUid.get(uid)?.creditCycle)) return;
    const result = JSON.parse(enabled.checked
      ? nativeBridge().saveCreditCardCycle(JSON.stringify({
        accountUid: uid,
        statementDay: Number(getEl('account-credit-statement-day').value),
        dueMode: getEl('account-credit-due-mode').value,
        dueDay: Number(getEl('account-credit-due-day').value),
        remindDaysBefore: Number(getEl('account-credit-remind-days').value),
      }))
      : nativeBridge().clearCreditCardCycle(uid));
    if (!result.ok) throw Error(result.error);
  }

  function syncCreditCycleVisibility() {
    const form = getEl('account-add-form');
    const box = getEl('account-credit-cycle-box');
    if (!form || !box) return;
    const type = form.elements['account-type']?.value || 'ASSET';
    box.hidden = type !== 'LIABILITY';
  }

  function initCreditCycleEditor(account) {
    const box = ensureCreditCycleBox();
    if (!box) return;
    box._setCycle(account?.creditCycle || null);
    syncCreditCycleVisibility();
  }

  function decorateAssetsRows() {
    const assetsScreen = getEl('assets');
    if (!assetsScreen) return;
    if (LedgerThemes.isExtended()) {
      assetsScreen.querySelectorAll('.account-credit-due-pill').forEach(node => node.remove());
      return;
    }
    const rows = assetsScreen.querySelectorAll('.assets-row[data-account]');
    if (!rows.length) return;
    state.applying = true;
    try {
      for (const row of rows) {
        const account = state.accountsById.get(Number(row.dataset.account));
        const copy = row.querySelector('.assets-row-copy');
        if (!copy) continue;
        const oldPill = copy.querySelector('.account-credit-due-pill');
        const cycle = account?.type === 'LIABILITY' ? account.creditCycle : null;
        if (!cycle) {
          if (oldPill) oldPill.remove();
          continue;
        }
        const urgent = Number(cycle.daysUntilDue ?? 99) <= 3;
        const label = esc(cycle.statusLabel || '');
        if (oldPill) {
          oldPill.classList.toggle('is-urgent', urgent);
          if (oldPill.textContent !== cycle.statusLabel) oldPill.textContent = cycle.statusLabel;
        } else {
          const pill = document.createElement('span');
          pill.className = `account-credit-due-pill${urgent ? ' is-urgent' : ''}`;
          pill.innerHTML = label;
          copy.appendChild(pill);
        }
      }
    } finally {
      state.applying = false;
    }
  }

  // ---------------------------------------------------------------------------
  // 5b. Referral Invite-to-Gift 7-Day VIP
  // ---------------------------------------------------------------------------
  const referralState = {
    seq: 0,
    loadedAccountId: null,
    loading: false,
    overview: null,
    error: '',
    requestId: '',
    redeemRequestId: '',
    submitting: false,
  };

  function readCloudAccount() {
    const bridge = nativeBridge();
    if (!bridge?.cloudState) return null;
    try {
      return JSON.parse(bridge.cloudState());
    } catch (_) {
      return null;
    }
  }

  function fetchReferralOverview() {
    const bridge = nativeBridge();
    const acc = readCloudAccount();
    if (!acc?.loggedIn) {
      referralState.loadedAccountId = null;
      referralState.overview = null;
      referralState.error = '';
      referralState.loading = false;
      return;
    }
    if (!bridge?.requestReferralOverview) return;
    if (referralState.loadedAccountId === acc.accountId && (referralState.overview || referralState.loading)) return;
    referralState.loadedAccountId = acc.accountId;
    referralState.loading = true;
    referralState.error = '';
    referralState.requestId = `ref:${Date.now()}:${++referralState.seq}`;
    bridge.requestReferralOverview(referralState.requestId);
  }

  function copyReferralText(code) {
    const shareText = `我在用 77记账，注册后记一笔账并完成云同步，填入我的邀请码 ${code}，我们各得 7 天 VIP！`;
    const bridge = nativeBridge();
    if (bridge?.copyText) {
      if (bridge.copyText('邀请码口令', shareText)) {
        window.notify?.('已复制邀请口令，发给好友即可各领 7 天 VIP');
      } else {
        window.notify?.('复制失败，请手动长按邀请码复制');
      }
      return;
    }
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(shareText).then(
        () => window.notify?.('已复制邀请口令'),
        () => window.notify?.('复制失败，请手动复制邀请码'),
      );
    } else {
      window.notify?.(`邀请码：${code}`);
    }
  }

  function renderReferralCardInto(cardId, bodySelector) {
    const body = document.querySelector(bodySelector);
    if (!body) return;
    let card = getEl(cardId);
    state.applying = true;
    try {
      if (!card) {
        card = document.createElement('section');
        card.id = cardId;
        card.className = 'vip-referral-card';
        card.setAttribute('aria-label', '好友互赠 7 天 VIP');
        const footer = body.querySelector('.vip-page-footer');
        if (footer) body.insertBefore(card, footer);
        else body.appendChild(card);
      }
    } finally {
      state.applying = false;
    }

    const acc = readCloudAccount();
    const ov = referralState.overview;
    let bodyHtml = '';
    if (!acc?.loggedIn) {
      bodyHtml = `
        <div class="vip-referral-head">
          <h3>好友互赠 7 天 VIP</h3>
          <span class="vip-referral-badge">双方各得 +7 天</span>
        </div>
        <p class="vip-referral-desc">登录后生成你的专属邀请码。好友注册 30 天内记一笔账并同步即可互领 7 天 VIP。</p>
        <div class="vip-referral-actions">
          <button type="button" class="primary" data-ref-login="1">登录后参与好友互赠</button>
        </div>
      `;
    } else if (referralState.loading && !ov) {
      bodyHtml = `
        <div class="vip-referral-head">
          <h3>好友互赠 7 天 VIP</h3>
          <span class="vip-referral-badge">双方各得 +7 天</span>
        </div>
        <p class="vip-referral-desc">正在读取专属邀请码与互赠进度…</p>
      `;
    } else if (ov) {
      const redeemed = ov.redeemedByMe;
      bodyHtml = `
        <div class="vip-referral-head">
          <h3>好友互赠 7 天 VIP</h3>
          <span class="vip-referral-badge">双方各得 +7 天</span>
        </div>
        <p class="vip-referral-desc">好友注册 30 天内记一笔账并完成云同步后填写你的邀请码，双方立即获赠 7 天 VIP。</p>
        <div class="vip-referral-code-row">
          <code>${esc(ov.inviteCode)}</code>
          <button type="button" class="vip-channel-copy-btn" data-ref-copy="${esc(ov.inviteCode)}">复制口令</button>
        </div>
        <div class="vip-referral-stats">
          <span>已成功邀请 <strong>${Number(ov.invitedCount || 0)}</strong> 人</span>
          <span>累计获赠 <strong>${Number(ov.totalRewardDays || 0)}</strong> 天 VIP</span>
        </div>
        <div class="vip-referral-actions">
          <button type="button" class="${redeemed ? '' : 'primary'}" data-ref-open="1">${redeemed ? `已领好友礼（${esc(redeemed.inviteCode)}）· 查看明细` : '填写好友邀请码'}</button>
        </div>
      `;
    } else {
      bodyHtml = `
        <div class="vip-referral-head">
          <h3>好友互赠 7 天 VIP</h3>
          <span class="vip-referral-badge">双方各得 +7 天</span>
        </div>
        <p class="vip-referral-desc">${esc(referralState.error || '暂时无法读取邀请码，请重试。')}</p>
        <div class="vip-referral-actions">
          <button type="button" data-ref-retry="1">重新加载</button>
          <button type="button" class="primary" data-ref-open="1">填写好友邀请码</button>
        </div>
      `;
    }

    if (card._lastHtml !== bodyHtml) {
      card.innerHTML = bodyHtml;
      card._lastHtml = bodyHtml;
    }
    if (!card._bound) {
      card._bound = true;
      card.addEventListener('click', event => {
        if (event.target.closest('[data-ref-login]')) {
          window.CloudAccount?.show?.();
          return;
        }
        const copyBtn = event.target.closest('[data-ref-copy]');
        if (copyBtn) {
          copyReferralText(copyBtn.dataset.refCopy);
          return;
        }
        if (event.target.closest('[data-ref-retry]')) {
          referralState.loadedAccountId = null;
          fetchReferralOverview();
          renderReferralCardInto(cardId, bodySelector);
          return;
        }
        if (event.target.closest('[data-ref-open]')) {
          openReferralSheet('');
        }
      });
    }
  }

  function syncVipReferralCards() {
    if (LedgerThemes.isExtended()) {
      getEl('vip-referral-card-benefits')?.remove();
      getEl('vip-referral-card-plans')?.remove();
      return;
    }
    const benefitsActive = getEl('vip-benefits')?.classList.contains('mobile-active');
    const plansActive = getEl('vip-plans')?.classList.contains('mobile-active');
    if (benefitsActive || plansActive) {
      fetchReferralOverview();
    }
    if (getEl('vip-benefits')) renderReferralCardInto('vip-referral-card-benefits', '#vip-benefits .vip-body');
    if (getEl('vip-plans')) renderReferralCardInto('vip-referral-card-plans', '#vip-plans .vip-body');
  }

  function openReferralSheet(prefillCode = '') {
    if (LedgerThemes.isExtended() && window.ThemeTwoInviteHub?.open && getEl('invite-hub')) {
      window.ThemeTwoInviteHub.open({
        tab: 'vip',
        submode: 'referral',
        prefillCode,
        returnPage: typeof page === 'string' && page !== 'invite-hub' ? page : 'settings',
      });
      return;
    }
    const acc = readCloudAccount();
    if (!acc?.loggedIn) {
      window.notify?.('请先登录账号后再参与好友互赠 VIP');
      window.CloudAccount?.show?.();
      return;
    }
    if (!referralState.overview) fetchReferralOverview();
    const ov = referralState.overview;
    const redeemed = ov?.redeemedByMe;
    const bridge = nativeBridge();
    const detected = String(bridge?.detectClipboardRedeemCode?.() || '').trim();
    const clipCode = !prefillCode && detected.startsWith('77INV-') ? detected : '';
    const history = Array.isArray(ov?.history) ? ov.history : [];

    const rulesHtml = ov
      ? `<div class="vip-referral-rules">
          <div class="${ov.withinNewUserWindow ? 'vip-referral-rule-ok' : 'vip-referral-rule-wait'}">${ov.withinNewUserWindow ? '✓ 符合注册 30 天内新账号资格' : '• 仅限注册 30 天内的新账号领取好友邀请码'}</div>
          <div class="${ov.hasSyncedBill ? 'vip-referral-rule-ok' : 'vip-referral-rule-wait'}">${ov.hasSyncedBill ? '✓ 已完成至少 1 笔账单云同步' : '• 请先记一笔账并完成一次云同步后再提交'}</div>
        </div>`
      : '';

    const formOrStatusHtml = redeemed
      ? `<div class="vip-referral-rules">
          <div class="vip-referral-rule-ok">✓ 已使用好友邀请码 ${esc(redeemed.inviteCode)}，获赠 ${Number(redeemed.rewardDays || 7)} 天 VIP</div>
         </div>`
      : `<form id="vip-ref-form" class="vip-redeem-form" novalidate>
          ${clipCode ? `<button type="button" class="vip-clipboard-chip" id="vip-ref-clip-chip">检测到剪贴板邀请码 ${esc(clipCode)} · 点击填入</button>` : ''}
          <label for="vip-ref-input">填写好友邀请码（领取 +7 天 VIP）</label>
          <input class="month-input vip-redeem-input" id="vip-ref-input" type="text"
           autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false"
           maxlength="24" placeholder="77INV-XXXXXX" value="${esc(String(prefillCode || '').toUpperCase())}" required/>
          <p class="account-field-error" id="vip-ref-error" role="alert"></p>
          <div class="sheet-actions">
            <button type="button" id="vip-ref-cancel" onclick="closeSheet()">关闭</button>
            <button type="submit" class="primary" id="vip-ref-submit">立即互赠 +7 天</button>
          </div>
        </form>`;

    const historyHtml = history.length
      ? `<div class="vip-referral-history-block">
          <p class="vip-referral-history-title">最近互赠记录（${history.length}）</p>
          <div class="vip-referral-history">${history
            .map(
              item => `<div class="vip-referral-history-row"><span>好友 ${esc(item.invitee_name || '*')}</span><strong>+${Number(item.reward_days || 7)} 天 VIP</strong></div>`,
            )
            .join('')}</div>
         </div>`
      : '';

    window.showSheet?.(
      '好友互赠 7 天 VIP',
      `<div class="vip-referral-sheet">
        ${
          ov?.inviteCode
            ? `<div class="vip-referral-code-row"><code>${esc(ov.inviteCode)}</code><button type="button" class="vip-channel-copy-btn" id="vip-ref-sheet-copy">复制分享口令</button></div>`
            : ''
        }
        ${rulesHtml}
        ${formOrStatusHtml}
        ${historyHtml}
      </div>`,
      'vip-referral',
    );

    getEl('vip-ref-sheet-copy')?.addEventListener('click', () => {
      if (ov?.inviteCode) copyReferralText(ov.inviteCode);
    });

    const input = getEl('vip-ref-input');
    const errEl = getEl('vip-ref-error');
    const submitBtn = getEl('vip-ref-submit');
    const cancelBtn = getEl('vip-ref-cancel');
    const clipBtn = getEl('vip-ref-clip-chip');
    if (clipBtn && input) {
      clipBtn.onclick = () => {
        input.value = clipCode;
        errEl.textContent = '';
        clipBtn.hidden = true;
        input.focus({ preventScroll: true });
      };
    }
    input?.addEventListener('input', () => {
      const pos = input.selectionStart;
      const upper = input.value.toUpperCase();
      if (input.value !== upper) {
        input.value = upper;
        if (pos !== null) input.setSelectionRange(pos, pos);
      }
      errEl.textContent = '';
      input.removeAttribute('aria-invalid');
    });

    getEl('vip-ref-form')?.addEventListener('submit', event => {
      event.preventDefault();
      if (referralState.submitting) return;
      const raw = String(input?.value || '').trim().toUpperCase();
      if (!/^77INV-[A-HJ-NP-Z2-9]{6}$/.test(raw) && !/^77INV[A-HJ-NP-Z2-9]{6}$/.test(raw.replace(/[\s-]+/g, ''))) {
        input?.setAttribute('aria-invalid', 'true');
        if (errEl) errEl.textContent = '好友邀请码格式应为 77INV-XXXXXX';
        input?.focus();
        return;
      }
      if (!bridge?.redeemReferralCode) {
        window.notify?.('请在 Android 应用中提交邀请码');
        return;
      }
      referralState.submitting = true;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = '领取中…';
      }
      if (cancelBtn) cancelBtn.disabled = true;
      referralState.redeemRequestId = `ref-redeem:${Date.now()}:${++referralState.seq}`;
      bridge.redeemReferralCode(referralState.redeemRequestId, raw);
    });
  }

  function onReferralResult(result) {
    if (!result || typeof result !== 'object') return;
    if (result.ok && result.inviteCode) window.__ledgerReferralCode = result.inviteCode;
    if (window.ThemeTwoInviteHub?.onReferralResult?.(result)) return;
    if (result.action === 'overview') {
      if (result.requestId && referralState.requestId && result.requestId !== referralState.requestId) return;
      referralState.loading = false;
      if (result.ok) {
        referralState.overview = result;
        referralState.error = '';
      } else {
        referralState.error = result.error || '读取邀请信息失败';
      }
      syncVipReferralCards();
      return;
    }
    if (result.action === 'redeem') {
      if (result.requestId && referralState.redeemRequestId && result.requestId !== referralState.redeemRequestId) return;
      referralState.submitting = false;
      const submitBtn = getEl('vip-ref-submit');
      const cancelBtn = getEl('vip-ref-cancel');
      const errEl = getEl('vip-ref-error');
      const input = getEl('vip-ref-input');
      if (!result.ok) {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = '立即互赠 +7 天';
        }
        if (cancelBtn) cancelBtn.disabled = false;
        input?.setAttribute('aria-invalid', 'true');
        if (errEl) errEl.textContent = result.error || '领取失败，请重试';
        else window.notify?.(result.error || '领取失败，请重试');
        return;
      }
      if (result.referral) referralState.overview = result.referral;
      if (typeof window.closeSheet === 'function') window.closeSheet();
      window.LedgerVip?.pageChanged?.('vip-benefits', 'vip-plans');
      window.refresh?.(true);
      syncVipReferralCards();
      window.notify?.('互赠成功！你与好友各获赠 7 天 VIP');
    }
  }

  // ---------------------------------------------------------------------------
  // 6. Boot & Event-Driven Lifecycle (Zero Monkey-Patches)
  // ---------------------------------------------------------------------------
  function installHooks() {
    const bus = window.LedgerLifecycle;
    if (!bus) return;
    bus.on('snapshot', ({ snapshot } = {}) => indexSnapshot(snapshot));
    bus.on('bars', () => {
      scheduleSync('entries');
      scheduleSync('budget');
      scheduleSync('profile');
    });
    bus.on('page', ({ id } = {}) => {
      if (id === 'stats') scheduleSync('stats');
      else if (id === 'assets') scheduleSync('assets');
      else if (id === 'settings') scheduleSync('profile');
      else if (id === 'home') scheduleSync('budget');
      else if (id === 'manual') scheduleSync('manual');
      else if (id === 'vip-benefits' || id === 'vip-plans') scheduleSync('vip');
    });
    bus.on('render', ({ page: p } = {}) => {
      scheduleSync('entries');
      scheduleSync('budget');
      if (p === 'assets') scheduleSync('assets');
      if (p === 'settings') scheduleSync('profile');
    });
    bus.on('stats', () => scheduleSync('stats'));
    bus.on('assets', () => scheduleSync('assets'));
    bus.on('record', () => scheduleSync('record'));
    bus.on('manual', () => scheduleSync('manual'));
    bus.on('vip-account-changed', () => {
      referralState.loadedAccountId = null;
      referralState.overview = null;
      scheduleSync('vip');
    });
  }

  function observeDom() {
    document.addEventListener(
      'click',
      event => {
        const recBtn = event.target.closest?.('[data-record], [data-pending], [data-home-bill], [data-category-record], [data-stats-record]');
        if (recBtn) {
          const rid = Number(
            recBtn.dataset.record ||
              recBtn.dataset.pending ||
              recBtn.dataset.homeBill ||
              recBtn.dataset.categoryRecord ||
              recBtn.dataset.statsRecord,
          );
          if (rid > 0) {
            state.activeRecordId = rid;
            state.activeRecordDetails = null;
          }
        }
      },
      true,
    );

    const kindsEl = getEl('account-add-kinds');
    if (kindsEl) {
      new MutationObserver(() => {
        if (!state.applying) scheduleSync('accountAddVis');
      }).observe(kindsEl, { attributes: true, attributeFilter: ['data-account-type'] });
    }

    const recPanel = getEl('record-panel');
    if (recPanel) {
      new MutationObserver(() => {
        if (!state.applying) scheduleSync('recordExtras');
      }).observe(recPanel, { attributes: true, attributeFilter: ['class', 'hidden'] });
    }
  }

  installHooks();
  observeDom();
  const initialSnapshot = window.__ledgerEnhancementsSnapshot || window.__ledgerBookSnapshot;
  if (initialSnapshot) {
    indexSnapshot(initialSnapshot);
    delete window.__ledgerEnhancementsSnapshot;
  } else {
    scheduleSync('all');
  }

  window.LedgerEnhancements = {
    openPrivacyLock,
    syncPrivacyLockPage,
    openAppUpdate,
    searchByTag,
    installmentPayments, openInstallmentSheet,
    initCreditCycleEditor,
    saveAccountCycle,
    focusCreditCycle() {
      getEl('account-credit-enabled').focus({ preventScroll: true });
      getEl('account-credit-cycle-box').scrollIntoView({ block: 'center' });
    },
    openReferralSheet,
    onReferralResult,
    extractTags,
    syncSnapshot: indexSnapshot,
    syncAll: () => scheduleSync('all'),
  };
})();
