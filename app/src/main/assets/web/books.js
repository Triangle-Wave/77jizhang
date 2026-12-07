'use strict';

(() => {
  const BOOK_ICONS = [
    { id: 'daily', label: '日常', fa: 'fa-book-open' },
    { id: 'travel', label: '旅行', fa: 'fa-plane' },
    { id: 'home', label: '家庭', fa: 'fa-house' },
    { id: 'decor', label: '装修', fa: 'fa-couch' },
    { id: 'work', label: '工作', fa: 'fa-briefcase' },
    { id: 'study', label: '学习', fa: 'fa-graduation-cap' },
    { id: 'baby', label: '亲子', fa: 'fa-baby' },
    { id: 'car', label: '爱车', fa: 'fa-car' },
    { id: 'pet', label: '宠物', fa: 'fa-paw' },
    { id: 'wedding', label: '婚礼', fa: 'fa-heart' },
    { id: 'gift', label: '礼金', fa: 'fa-gift' },
  ];
  const ICON_MAP = new Map(BOOK_ICONS.map(item => [item.id, item]));
  const DEFAULT_BOOK_NAME = '日常账本';

  function iconMarkup(iconId) {
    const entry = ICON_MAP.get(iconId) || BOOK_ICONS[0];
    return `<i class="fa-solid ${entry.fa}" aria-hidden="true"></i>`;
  }

  function isVip() {
    if (window.LedgerVip?.isActive?.()) return true;
    return !!booksState.vipActive;
  }

  const booksState = {
    activeBookUid: null,
    activeBookName: DEFAULT_BOOK_NAME,
    activeBookIcon: 'daily',
    activeBookTotalBudgetCents: null,
    activeBookAllTimeExpenseCents: 0,
    activeBookAllTimeRecordCount: 0,
    activeBookShared: null,
    booksCount: 1,
    hasCustomBookRecords: false,
    vipActive: false,
    opsNotice: null,
    vipTrialExpiring: null,
    appUpdate: null,
    releaseChangelog: null,
    autoPoppedChangelogCode: 0,
    capturePermissionLost: false,
    captureZombie: false,
    dismissedRepairInSession: false,
    batchActive: false,
    batchSelectedIds: new Set(),
    draftBookUid: null,
    draftBookName: DEFAULT_BOOK_NAME,
    draftOriginalBookUid: null,
    lastList: null,
    sharedSeq: 0,
    sharedPending: new Map(),
    currentShareBookUid: null,
  };

  function dismissCurrentOpsNotice(noticeId) {
    if (!noticeId) return;
    try {
      native?.dismissOpsNotice?.(noticeId);
    } catch (_) {}
    if (booksState.opsNotice?.noticeId === noticeId) {
      booksState.opsNotice = null;
    }
    paintOpsNotice();
  }

  function openOpsNoticeSheet() {
    const notice = booksState.opsNotice;
    if (!notice?.noticeId) return;
    const title = String(notice.title || '').trim() || '公告详情';
    const bodyText = String(notice.body || notice.title || '').trim();
    showSheet(title, `
      <div class="ops-notice-sheet">
        <p class="ops-notice-sheet-body">${escapeText(bodyText)}</p>
        <div class="sheet-actions">
          <button type="button" id="ops-notice-dismiss-forever">不再提示</button>
          <button type="button" class="primary" id="ops-notice-ack">我知道了</button>
        </div>
      </div>
    `, 'ops-notice');
    $('ops-notice-dismiss-forever').onclick = () => {
      dismissCurrentOpsNotice(notice.noticeId);
      closeSheet();
    };
    $('ops-notice-ack').onclick = () => closeSheet();
  }

  function openTrialExpiringSheet(trial) {
    if (!trial) return;
    const autoCount = Number(trial.autoCaptureCount7d || 0);
    const customBooks = Number(trial.customBookCount || 0);
    showSheet(`VIP 体验即将到期（剩 ${trial.daysLeft} 天）`, `
      <div class="ops-notice-sheet">
        <p class="ops-notice-sheet-body">体验将于 ${escapeText(trial.expiresOn || '')} 到期。过去 7 天你在本地无感自动记账 ${autoCount} 笔${customBooks > 0 ? `，并已建立 ${customBooks} 个专项账本` : ''}。</p>
        <p class="ops-notice-sheet-body">离线账本数据与本地记录始终保留；兑换会员码可继续使用多端云端同步与自定义主题权益。</p>
        <div class="sheet-actions">
          <button type="button" id="trial-notice-dismiss">暂不提醒</button>
          <button type="button" class="primary" id="trial-notice-renew">输入兑换码续期</button>
        </div>
      </div>
    `, 'ops-notice');
    $('trial-notice-dismiss').onclick = () => {
      try { native?.dismissTrialNotice?.(trial.expiresOn); } catch (_) {}
      booksState.vipTrialExpiring = null;
      paintOpsNotice();
      closeSheet();
    };
    $('trial-notice-renew').onclick = () => {
      closeSheet();
      window.LedgerVip?.openRedeem?.();
    };
  }

  function paintCaptureRepair() {
    const wrap = $('home-capture-repair');
    if (!wrap) return;
    if ((!booksState.capturePermissionLost && !booksState.captureZombie) || booksState.dismissedRepairInSession) {
      wrap.hidden = true;
      return;
    }
    wrap.hidden = false;
    const titleEl = wrap.querySelector('.home-ops-notice-title');
    if (titleEl) {
      titleEl.textContent = booksState.capturePermissionLost
        ? '系统省电策略关闭了无障碍辅助，自动记账已暂停'
        : '无障碍识别服务被系统休眠，自动记账已中断';
    }
    const openBtn = $('home-capture-repair-open');
    if (openBtn) {
      openBtn.onclick = () => {
        try { native?.repairCapture?.(); } catch (_) {}
      };
    }
    const closeBtn = $('home-capture-repair-close');
    if (closeBtn) {
      closeBtn.onclick = event => {
        event.stopPropagation();
        booksState.dismissedRepairInSession = true;
        wrap.hidden = true;
      };
    }
  }

  function dismissCurrentUpdateBanner(versionCode) {
    const code = Number(versionCode || 0);
    if (code > 0) {
      try { native?.dismissUpdateBanner?.(code); } catch (_) {}
    }
    if (booksState.appUpdate && Number(booksState.appUpdate.latestVersionCode || 0) === code) {
      booksState.appUpdate.bannerDismissed = true;
      booksState.appUpdate.unread = false;
      booksState.appUpdate.hasNewBadge = false;
    }
    for (const snap of [window.__ledgerBookSnapshot, window.__ledgerEnhancementsSnapshot]) {
      if (snap?.appUpdate) {
        snap.appUpdate.bannerDismissed = true;
        snap.appUpdate.unread = false;
        snap.appUpdate.hasNewBadge = false;
      }
    }
    const targetSnap = window.__ledgerEnhancementsSnapshot || window.__ledgerBookSnapshot;
    if (targetSnap) window.LedgerEnhancements?.syncSnapshot?.(targetSnap);
    paintOpsNotice();
  }

  function openAppUpdateFromBanner(upd) {
    if (!upd) return;
    const isThemeTwo = typeof LedgerThemes !== 'undefined' && Boolean(LedgerThemes.isExtended?.());
    if (isThemeTwo && window.ThemeTwoAbout?.openUpdateModal) {
      window.ThemeTwoAbout.openUpdateModal(upd);
      return;
    }
    if (native?.openAppUpdate) {
      native.openAppUpdate();
      return;
    }
    const verRaw = String(upd.latestVersionName || '').trim();
    const verLabel = verRaw ? (verRaw.startsWith('v') || verRaw.startsWith('V') ? `v${verRaw.slice(1)}` : `v${verRaw}`) : '';
    const notes = String(upd.releaseNotes || '').trim() || '包含性能优化与体验改进，建议升级体验。';
    const hasUrl = /^https:\/\/\S+$/i.test(String(upd.downloadUrl || '').trim());
    showSheet(`发现新版本 ${verLabel}`.trim(), `
      <div class="ops-notice-sheet">
        <p class="ops-notice-sheet-body">${escapeText(notes)}</p>
        <div class="sheet-actions">
          <button type="button" id="ops-update-dismiss">本版暂不提醒</button>
          <button type="button" class="primary" id="ops-update-open">${hasUrl ? '浏览器下载更新' : '知道了'}</button>
        </div>
      </div>
    `, 'ops-notice');
    $('ops-update-dismiss').onclick = () => {
      dismissCurrentUpdateBanner(upd.latestVersionCode);
      closeSheet();
    };
    $('ops-update-open').onclick = () => {
      closeSheet();
      if (hasUrl) {
        if (native?.openUpdateDownloadUrl) native.openUpdateDownloadUrl(upd.downloadUrl);
        else window.open(upd.downloadUrl, '_blank', 'noopener,noreferrer');
      }
    };
  }

  function maybeAutoOpenWhatsNew() {
    const log = booksState.releaseChangelog;
    if (!log || !log.shouldAutoPopup) return;
    const code = Number(log.versionCode || 0);
    if (code <= 0 || booksState.autoPoppedChangelogCode >= code) return;
    if (typeof page !== 'undefined' && page !== 'home') return;
    if ($('first-use')?.open || $('sheet')?.open || $('detailDialog')?.open) return;
    if (!$('manual-panel')?.hidden && $('manual-panel')) return;
    if (!$('record-panel')?.hidden && $('record-panel')) return;

    booksState.autoPoppedChangelogCode = code;
    log.shouldAutoPopup = false;
    try { native?.ackCurrentChangelog?.(code); } catch (_) {}

    const isThemeTwo = typeof LedgerThemes !== 'undefined' && Boolean(LedgerThemes.isExtended?.());
    if (isThemeTwo && window.ThemeTwoAbout?.openChangelogModal) {
      window.ThemeTwoAbout.openChangelogModal({ mode: 'whats-new', alreadyAcked: true });
      return;
    }
    const verRaw = String(log.versionName || '').trim();
    const verLabel = verRaw ? (verRaw.startsWith('v') || verRaw.startsWith('V') ? `v${verRaw.slice(1)}` : `v${verRaw}`) : '新版本';
    const notes = String(log.releaseNotes || '').trim() || '欢迎体验 77记账 新版本，本次升级包含界面交互与性能稳定性改进。';
    showSheet(`欢迎体验 ${verLabel}`, `
      <div class="ops-notice-sheet">
        <p class="ops-notice-sheet-body">${escapeText(notes)}</p>
        <div class="sheet-actions">
          <button type="button" class="primary" id="ops-whatsnew-ack">开启新体验</button>
        </div>
      </div>
    `, 'ops-notice');
    $('ops-whatsnew-ack').onclick = () => closeSheet();
  }

  function paintOpsNotice() {
    const wrap = $('home-ops-notice');
    if (!wrap) return;
    const badgeEl = wrap.querySelector('.home-ops-notice-badge');
    const moreEl = wrap.querySelector('.home-ops-notice-more');
    const titleEl = $('home-ops-notice-title');
    const openBtn = $('home-ops-notice-open');
    const closeBtn = $('home-ops-notice-close');
    wrap.classList.remove('is-trial-report', 'is-app-update');
    const notice = booksState.opsNotice;
    if (notice?.noticeId) {
      wrap.hidden = false;
      if (badgeEl) badgeEl.textContent = '公告';
      if (moreEl) moreEl.textContent = '查看';
      if (titleEl) titleEl.textContent = notice.title || '系统公告';
      if (openBtn) openBtn.onclick = openOpsNoticeSheet;
      if (closeBtn) {
        closeBtn.onclick = event => {
          event.stopPropagation();
          dismissCurrentOpsNotice(notice.noticeId);
        };
      }
      return;
    }
    const trial = booksState.vipTrialExpiring;
    if (trial?.expiresOn) {
      wrap.hidden = false;
      wrap.classList.add('is-trial-report');
      const countText = Number(trial.autoCaptureCount7d || 0);
      if (badgeEl) badgeEl.textContent = '体验';
      if (moreEl) moreEl.textContent = '续期';
      if (titleEl) titleEl.textContent = `VIP 体验剩 ${trial.daysLeft} 天 · 近 7 天无感记账 ${countText} 笔`;
      if (openBtn) openBtn.onclick = () => openTrialExpiringSheet(trial);
      if (closeBtn) {
        closeBtn.onclick = event => {
          event.stopPropagation();
          try { native?.dismissTrialNotice?.(trial.expiresOn); } catch (_) {}
          booksState.vipTrialExpiring = null;
          paintOpsNotice();
        };
      }
      return;
    }
    const upd = booksState.appUpdate;
    if (upd && Number(upd.latestVersionCode || 0) > 0 && !upd.bannerDismissed) {
      wrap.hidden = false;
      wrap.classList.add('is-app-update');
      const rawVer = String(upd.latestVersionName || '').trim();
      const verLabel = rawVer ? (rawVer.startsWith('v') || rawVer.startsWith('V') ? `v${rawVer.slice(1)}` : `v${rawVer}`) : '';
      const parsedItems = window.ThemeTwoAbout?.parseReleaseNoteItems
        ? window.ThemeTwoAbout.parseReleaseNoteItems(upd.releaseNotes, [])
        : String(upd.releaseNotes || '').split(/\n+/).map(s => s.trim()).filter(Boolean);
      const summary = parsedItems[0] ? ` · ${parsedItems[0]}` : ' · 点击查看更新日志与升级包';
      if (badgeEl) badgeEl.textContent = '新版本';
      if (moreEl) moreEl.textContent = '更新日志';
      if (titleEl) titleEl.textContent = `发现 ${verLabel}${summary}`;
      if (openBtn) openBtn.onclick = () => openAppUpdateFromBanner(upd);
      if (closeBtn) {
        closeBtn.onclick = event => {
          event.stopPropagation();
          dismissCurrentUpdateBanner(upd.latestVersionCode);
        };
      }
      return;
    }
    wrap.hidden = true;
  }

  function canMoveBetweenBooks() {
    return booksState.booksCount > 1 || booksState.hasCustomBookRecords || booksState.activeBookUid !== null;
  }

  function canBatchMove() {
    return true;
  }

  function visibleLedgerRecordButtons() {
    const host = $('entries');
    if (!host) return [];
    return [...host.querySelectorAll('[data-record],[data-pending]')];
  }

  function syncBatchDom() {
    const strip = $('ledger-batch-strip');
    const ledgerEl = $('ledger');
    if (!strip || !ledgerEl) return;
    const isThemeTwo = typeof LedgerThemes !== 'undefined' && Boolean(LedgerThemes.isExtended?.());
    const available = canBatchMove() && !ledgerEl.classList.contains('expense-detail');
    const headTrigger = $('ledger-batch-trigger');
    const headLabel = $('ledger-batch-trigger-label');
    if (!available) {
      booksState.batchActive = false;
      booksState.batchSelectedIds.clear();
      strip.hidden = true;
      delete ledgerEl.dataset.batchMode;
      if (headTrigger) {
        headTrigger.hidden = true;
        headTrigger.setAttribute('aria-pressed', 'false');
      }
      const headAll = $('ledger-batch-head-select-all');
      if (headAll) headAll.hidden = true;
      visibleLedgerRecordButtons().forEach(el => {
        delete el.dataset.batchSelected;
        el.removeAttribute('aria-pressed');
      });
      return;
    }
    strip.hidden = isThemeTwo ? !booksState.batchActive : false;
    $('ledger-batch-idle').hidden = isThemeTwo ? true : booksState.batchActive;
    $('ledger-batch-bar').hidden = !booksState.batchActive;
    if (headTrigger) {
      headTrigger.hidden = false;
      headTrigger.setAttribute('aria-pressed', String(booksState.batchActive));
      if (headLabel) headLabel.textContent = booksState.batchActive ? '完成' : '整理';
    }
    const headAll = $('ledger-batch-head-select-all');
    if (headAll) headAll.hidden = !isThemeTwo || !booksState.batchActive;
    if (booksState.batchActive) ledgerEl.dataset.batchMode = 'true';
    else delete ledgerEl.dataset.batchMode;
    const hintEl = $('ledger-batch-book-hint');
    if (hintEl) hintEl.textContent = `当前：${booksState.activeBookName || DEFAULT_BOOK_NAME}`;

    if (typeof records !== 'undefined' && Array.isArray(records)) {
      const aliveIds = new Set(records.map(r => Number(r.id)));
      for (const id of [...booksState.batchSelectedIds]) {
        if (!aliveIds.has(id)) booksState.batchSelectedIds.delete(id);
      }
    }

    const buttons = visibleLedgerRecordButtons();
    const visibleIds = buttons
      .map(el => Number(el.dataset.record || el.dataset.pending))
      .filter(id => Number.isFinite(id) && id > 0)
      .slice(0, 200);

    buttons.forEach(el => {
      const id = Number(el.dataset.record || el.dataset.pending);
      if (booksState.batchActive) {
        const checked = booksState.batchSelectedIds.has(id);
        el.dataset.batchSelected = String(checked);
        el.setAttribute('aria-pressed', String(checked));
      } else {
        delete el.dataset.batchSelected;
        el.removeAttribute('aria-pressed');
      }
    });

    if (booksState.batchActive) {
      const selectedCount = booksState.batchSelectedIds.size;
      $('ledger-batch-count').textContent = `已选 ${selectedCount} 笔`;
      $('ledger-batch-submit').disabled = selectedCount === 0;
      const allVisibleSelected = visibleIds.length > 0 && visibleIds.every(id => booksState.batchSelectedIds.has(id));
      $('ledger-batch-select-all').textContent = allVisibleSelected ? '取消全选' : '全选当前列表';
      $('ledger-batch-select-all').disabled = visibleIds.length === 0;
      $('ledger-batch-submit').textContent = selectedCount > 0 ? `操作 (${selectedCount})` : '批量操作…';
      if (headAll) {
        headAll.disabled = visibleIds.length === 0;
        headAll.textContent = allVisibleSelected ? '取消全选' : `全选本月 (${visibleIds.length})`;
      }
      const sumEl = $('ledger-batch-sum');
      const selectedRecords = (typeof records !== 'undefined' && Array.isArray(records))
        ? records.filter(r => booksState.batchSelectedIds.has(Number(r.id)))
        : [];
      if (sumEl) {
        if (selectedCount === 0) {
          sumEl.textContent = '点按账单即可多选';
        } else {
          const sumCents = selectedRecords.reduce((s, r) => s + Math.abs(Number(r.amountCents || 0)), 0);
          const dirWord = typeof filter !== 'undefined' && filter === 'income' ? '收入' : '支出';
          sumEl.innerHTML = `合计${dirWord} <b>¥${money(sumCents)}</b>`;
        }
      }
      const cancelBtn = $('ledger-batch-cancel');
      if (cancelBtn && isThemeTwo) {
        cancelBtn.textContent = selectedCount > 0 ? '取消已选' : '退出整理';
      }
      const expSelected = selectedRecords.filter(r => r.direction !== 'INCOME');
      const allPending = expSelected.length > 0 && expSelected.every(r => r.reimburseStatus === 'PENDING');
      const reimbLbl = $('t2-dock-reimburse-label');
      if (reimbLbl) reimbLbl.textContent = allPending ? '取消报销' : '标报销';
      strip.querySelectorAll('[data-batch-dock-action]').forEach(btn => {
        const act = btn.dataset.batchDockAction;
        if (act === 'reimburse') btn.disabled = selectedCount === 0 || expSelected.length === 0;
        else btn.disabled = selectedCount === 0;
      });
    }
  }

  function enterBatchMode(initialId = null) {
    if (!canBatchMove()) {
      notify('请先创建自定义账本后再使用批量归类');
      return;
    }
    if (typeof closeSwipeRows === 'function') closeSwipeRows();
    booksState.batchActive = true;
    booksState.batchSelectedIds.clear();
    if (typeof initialId === 'number' && Number.isFinite(initialId) && initialId > 0) {
      booksState.batchSelectedIds.add(initialId);
    }
    syncBatchDom();
  }

  function exitBatchMode() {
    if (!booksState.batchActive && booksState.batchSelectedIds.size === 0) return;
    booksState.batchActive = false;
    booksState.batchSelectedIds.clear();
    syncBatchDom();
  }

  function toggleBatchRecord(id) {
    if (!booksState.batchActive || !Number.isFinite(id) || id <= 0) return;
    window.LedgerHaptics?.tick?.();
    if (booksState.batchSelectedIds.has(id)) {
      booksState.batchSelectedIds.delete(id);
    } else {
      if (booksState.batchSelectedIds.size >= 200) {
        notify('单次最多批量选择 200 笔账单');
        return;
      }
      booksState.batchSelectedIds.add(id);
    }
    syncBatchDom();
  }

  function selectAllVisibleBatchRecords() {
    if (!booksState.batchActive) return;
    const visibleIds = visibleLedgerRecordButtons()
      .map(el => Number(el.dataset.record || el.dataset.pending))
      .filter(id => Number.isFinite(id) && id > 0)
      .slice(0, 200);
    if (!visibleIds.length) return;
    const allSelected = visibleIds.every(id => booksState.batchSelectedIds.has(id));
    if (allSelected) {
      visibleIds.forEach(id => booksState.batchSelectedIds.delete(id));
    } else {
      for (const id of visibleIds) {
        if (booksState.batchSelectedIds.size >= 200 && !booksState.batchSelectedIds.has(id)) {
          notify('已按单次上限选中前 200 笔');
          break;
        }
        booksState.batchSelectedIds.add(id);
      }
    }
    syncBatchDom();
  }

  function openBatchTargetPicker() {
    const selectedIds = [...booksState.batchSelectedIds];
    if (!selectedIds.length) {
      notify('请先勾选要归类的账单');
      return;
    }
    let data;
    try {
      data = fetchBooks();
      if (!data.ok) {
        notify(data.error || '无法读取账本列表');
        return;
      }
    } catch (_) {
      notify('无法读取账本列表');
      return;
    }
    const vip = !!data.vipActive;
    const rows = data.books.map(book => {
      const uid = book.uid || '';
      const isCurrent = (book.uid ?? null) === (data.activeBookUid ?? null);
      const locked = !!book.uid && !vip && !book.shared?.isShared;
      return `
        <button type="button" class="sheet-row book-pick-row${isCurrent ? ' is-current-book' : ''}"
          data-batch-target-book="${escapeText(uid)}" ${isCurrent ? 'disabled' : ''}>
          <span class="book-pick-title">${iconMarkup(book.icon)}<span>${escapeText(book.name)}${book.isDefault ? '<small class="book-default-tag">默认</small>' : ''}${book.shared?.isShared ? '<small class="book-shared-tag">共享</small>' : ''}</span></span>
          <span class="book-pick-tail">${isCurrent ? '<small class="book-current-tag">当前账本</small>' : locked ? '<small class="book-vip-badge">VIP</small>' : '移入 ›'}</span>
        </button>
      `;
    }).join('');
    showSheet(`移入账本（已选 ${selectedIds.length} 笔）`, `
      <div class="book-batch-target-sheet">
        <p class="sheet-copy">选择目标账本后，所选账单将立即迁移并同步更新对应账本的月度收支与预算进度。</p>
        ${!vip ? '<p class="book-expired-tip">VIP 未激活时，仍可移入已加入的共享协作账本，或随时移回「日常账本」。</p>' : ''}
        <div class="book-pick-list">${rows}</div>
        <p class="account-field-error" id="book-batch-error" role="alert"></p>
      </div>
    `, 'book-batch-target');
    $('sheet-content').querySelectorAll('[data-batch-target-book]').forEach(btn => {
      btn.onclick = () => {
        const targetBookUid = btn.dataset.batchTargetBook || null;
        const pickedBook = targetBookUid ? data.books.find(b => b.uid === targetBookUid) : null;
        if (targetBookUid && !vip && !pickedBook?.shared?.isShared) {
          handleVipRequired({ error: '移入自定义账本需要有效 VIP 会员' });
          return;
        }
        if (!native?.moveRecordsToBook) {
          notify('请在 Android 应用中使用批量归类');
          return;
        }
        const res = JSON.parse(native.moveRecordsToBook(JSON.stringify({
          ids: selectedIds,
          targetBookUid,
        })));
        if (res.vipRequired) {
          handleVipRequired(res);
          return;
        }
        if (!res.ok) {
          const errEl = $('book-batch-error');
          if (errEl) errEl.textContent = res.error || '批量归类失败';
          else notify(res.error || '批量归类失败');
          return;
        }
        exitBatchMode();
        closeSheet();
        refresh(true);
        notify(`已将 ${res.movedCount} 笔账单移入「${res.targetBookName}」`);
      };
    });
  }

  function openBatchActionSheet() {
    const selectedIds = [...booksState.batchSelectedIds];
    if (!selectedIds.length) {
      notify('请先勾选要整理的账单');
      return;
    }
    const expCats = typeof expenseCategories !== 'undefined' ? expenseCategories.map(c => c[0]) : ['餐饮', '交通', '购物', '娱乐', '居住', '医疗', '教育', '服饰', '日用', '通讯', '人情', '其他'];
    const incCats = typeof incomeCategories !== 'undefined' ? incomeCategories.map(c => c[0]) : ['工资', '奖金', '礼物', '退款', '其他收入'];
    const customExp = typeof customCategories !== 'undefined' && Array.isArray(customCategories.expense) ? customCategories.expense : [];
    const customInc = typeof customCategories !== 'undefined' && Array.isArray(customCategories.income) ? customCategories.income : [];
    const catList = [...new Set([...expCats, ...customExp, ...incCats, ...customInc])];
    const popularTags = ['报销', '出差', '聚餐', '旅行', '固定支出', '家人'];

    showSheet(`批量操作（已选 ${selectedIds.length} 笔）`, `
      <div class="ops-batch-sheet">
        <div class="ops-batch-section">
          <h3>批量修改分类</h3>
          <div class="ops-batch-row">
            <select id="ops-batch-category" class="month-input">
              ${catList.map(c => `<option value="${escapeText(c)}">${escapeText(c)}</option>`).join('')}
            </select>
            <button type="button" class="primary" id="ops-batch-apply-cat">应用分类</button>
          </div>
        </div>
        <div class="ops-batch-section">
          <h3>批量追加 #标签</h3>
          <div class="ops-batch-chips">
            ${popularTags.map(t => `<button type="button" class="ops-batch-chip" data-batch-tag="${escapeText(t)}">#${escapeText(t)}</button>`).join('')}
          </div>
          <div class="ops-batch-row">
            <input id="ops-batch-tag-input" class="month-input" type="text" maxlength="20" placeholder="自定义标签（不含 #）" autocomplete="off"/>
            <button type="button" class="primary" id="ops-batch-apply-tag">添加标签</button>
          </div>
        </div>
        <div class="ops-batch-section">
          <h3>报销与账本流转</h3>
          <div class="ops-batch-btns">
            <button type="button" id="ops-batch-mark-reimburse">设为待报销</button>
            <button type="button" id="ops-batch-clear-reimburse">取消待报销</button>
            ${canMoveBetweenBooks() ? '<button type="button" id="ops-batch-move-book">移入其他账本…</button>' : ''}
          </div>
        </div>
        <p class="account-field-error" id="ops-batch-error" role="alert"></p>
      </div>
    `, 'ops-batch-actions');

    const runBatchUpdate = (payload, successMsg) => {
      const errEl = $('ops-batch-error');
      if (errEl) errEl.textContent = '';
      if (!native?.batchUpdateRecords) {
        notify('请在 Android 应用中执行批量操作');
        return;
      }
      let res;
      try {
        res = JSON.parse(native.batchUpdateRecords(JSON.stringify({ ids: selectedIds, ...payload })));
      } catch (_) {
        if (errEl) errEl.textContent = '批量操作失败，请重试';
        return;
      }
      if (!res?.ok) {
        if (errEl) errEl.textContent = res?.error || '批量操作失败';
        return;
      }
      exitBatchMode();
      closeSheet();
      refresh(true);
      notify(res.updatedCount > 0 ? `${successMsg}（更新 ${res.updatedCount} 笔）` : '所选账单已满足条件，无需重复更新');
    };

    $('ops-batch-apply-cat').onclick = () => {
      const cat = $('ops-batch-category')?.value?.trim();
      if (!cat) return;
      runBatchUpdate({ category: cat }, `已改分类为「${cat}」`);
    };
    $('sheet-content').querySelectorAll('[data-batch-tag]').forEach(btn => {
      btn.onclick = () => {
        const tag = btn.dataset.batchTag || '';
        const input = $('ops-batch-tag-input');
        if (input) input.value = tag;
        if (tag) runBatchUpdate({ addTag: tag }, `已追加 #${tag}`);
      };
    });
    $('ops-batch-apply-tag').onclick = () => {
      const raw = ($('ops-batch-tag-input')?.value || '').trim().replace(/^#+/, '');
      if (!raw) {
        $('ops-batch-error').textContent = '请输入标签名称';
        return;
      }
      runBatchUpdate({ addTag: raw }, `已追加 #${raw}`);
    };
    $('ops-batch-mark-reimburse').onclick = () => runBatchUpdate({ reimburseAction: 'MARK_PENDING' }, '已设为待报销');
    $('ops-batch-clear-reimburse').onclick = () => runBatchUpdate({ reimburseAction: 'CLEAR' }, '已清除报销状态');
    const moveBtn = $('ops-batch-move-book');
    if (moveBtn) moveBtn.onclick = () => openBatchTargetPicker();
  }

  function paintBarChip(btnId, nameId) {
    const btn = $(btnId);
    const nameEl = $(nameId);
    if (!btn || !nameEl) return;
    const iconSpan = btn.querySelector('.book-chip-icon');
    if (iconSpan) iconSpan.innerHTML = iconMarkup(booksState.activeBookIcon);
    nameEl.textContent = booksState.activeBookName || DEFAULT_BOOK_NAME;
    btn.dataset.bookIcon = booksState.activeBookIcon || 'daily';
    btn.setAttribute('aria-label', `切换账本，当前：${booksState.activeBookName || DEFAULT_BOOK_NAME}`);
    btn.title = `当前账本：${booksState.activeBookName || DEFAULT_BOOK_NAME}`;
  }

  function paintProjectBookBar() {
    const card = $('home-book-project-bar');
    if (!card) return;
    const uid = booksState.activeBookUid;
    if (!uid) {
      card.hidden = true;
      card.replaceChildren();
      return;
    }
    const spent = Number(booksState.activeBookAllTimeExpenseCents || 0);
    const total = booksState.activeBookTotalBudgetCents != null ? Number(booksState.activeBookTotalBudgetCents) : null;
    const count = Number(booksState.activeBookAllTimeRecordCount || 0);
    const hasBudget = total != null && total > 0;
    const pct = hasBudget ? Math.round((spent * 1000) / total) / 10 : 0;
    const fill = hasBudget ? Math.max(0, Math.min(100, pct)) : 0;
    const over = hasBudget && spent > total;
    const remaining = hasBudget ? total - spent : 0;

    card.hidden = false;
    card.dataset.over = over ? 'true' : 'false';
    const shared = booksState.activeBookShared;
    card.innerHTML = `
      <div class="home-project-head">
        <div class="home-project-title">
          <span class="home-project-icon" aria-hidden="true">${iconMarkup(booksState.activeBookIcon)}</span>
          <div>
            <strong>${escapeText(booksState.activeBookName || '项目账本')}</strong>
            <small>跨月累计 ${count} 笔实付</small>
          </div>
        </div>
        <div class="home-project-actions">
          ${shared?.isShared ? `<button type="button" class="home-project-share-pill" id="home-book-share-open">协作 ${Number(shared.memberCount || 1)} 人</button>` : ''}
          <button type="button" class="home-project-report-btn" id="home-book-summary-open">结项报告 ›</button>
        </div>
      </div>
      <div class="home-project-amounts">
        <div>
          <span class="home-project-spent-label">累计已支</span>
          <strong class="home-project-spent">¥${money(spent)}</strong>
        </div>
        ${hasBudget ? `
          <div class="home-project-budget-meta">
            <span>总预算 ¥${money(total)}</span>
            <b data-over="${over ? 'true' : 'false'}">${over ? `超支 ${pct.toFixed(1)}%` : `已用 ${pct.toFixed(1)}%`}</b>
          </div>
        ` : (!shared?.isShared || shared.isOwner) ? `
          <button type="button" class="home-project-set-budget" id="home-book-set-budget">设总预算 ›</button>
        ` : '<span class="home-project-member-note">成员协作记账中</span>'}
      </div>
      ${hasBudget ? `
        <div class="home-project-meter" aria-hidden="true">
          <span data-over="${over ? 'true' : 'false'}" style="width:${fill.toFixed(1)}%"></span>
        </div>
        <div class="home-project-foot">
          <span>${over ? `已超出总预算 ¥${money(Math.abs(remaining))}` : `剩余项目可用 ¥${money(Math.max(0, remaining))}`}</span>
          ${(!shared?.isShared || shared.isOwner) ? '<button type="button" class="home-project-edit-link" id="home-book-set-budget">调整总预算</button>' : '<span class="home-project-member-note">仅创建者可调总预算</span>'}
        </div>
      ` : '<p class="home-project-hint">项目账本按全部日期累计统计，适合旅行、装修或专项基金预算控制。</p>'}
    `;

    $('home-book-summary-open').onclick = () => {
      window.LedgerCfoGrowth?.openBookSummary?.(uid);
    };
    const shareOpenBtn = $('home-book-share-open');
    if (shareOpenBtn) {
      shareOpenBtn.onclick = () => {
        const res = fetchBooks();
        const found = res.books?.find(item => item.uid === uid) || {
          uid,
          name: booksState.activeBookName,
          icon: booksState.activeBookIcon,
          totalBudgetCents: booksState.activeBookTotalBudgetCents,
          shared,
        };
        openShareSheet(found);
      };
    }
    const budgetBtn = $('home-book-set-budget');
    if (budgetBtn) {
      budgetBtn.onclick = () => {
        const res = fetchBooks();
        const found = res.books?.find(item => item.uid === uid) || {
          uid,
          name: booksState.activeBookName,
          icon: booksState.activeBookIcon,
          totalBudgetCents: booksState.activeBookTotalBudgetCents,
        };
        openEditor(found);
      };
    }
  }

  function paintBars() {
    paintBarChip('home-book-chip', 'home-book-name');
    paintBarChip('ledger-book-chip', 'ledger-book-name');
    paintBarChip('manual-book-chip', 'manual-book-name');
    const manualChip = $('manual-book-chip');
    if (manualChip) manualChip.classList.toggle('is-aa', !!booksState.activeBookShared?.isShared);
    paintProjectBookBar();
    window.syncManualThemeTwoChrome?.();
    window.LedgerLifecycle?.emit('bars', {
      activeBookUid: booksState.activeBookUid,
      activeBookName: booksState.activeBookName
    });
  }

  function syncSnapshot(snapshot) {
    if (!snapshot) return;
    const prevBookUid = booksState.activeBookUid;
    booksState.activeBookUid = snapshot.activeBookUid ?? null;
    booksState.activeBookName = snapshot.activeBookName || DEFAULT_BOOK_NAME;
    booksState.activeBookIcon = snapshot.activeBookIcon || 'daily';
    booksState.activeBookTotalBudgetCents = snapshot.activeBookTotalBudgetCents ?? null;
    booksState.activeBookAllTimeExpenseCents = Number(snapshot.activeBookAllTimeExpenseCents || 0);
    booksState.activeBookAllTimeRecordCount = Number(snapshot.activeBookAllTimeRecordCount || 0);
    booksState.activeBookShared = snapshot.activeBookShared && snapshot.activeBookShared.isShared ? snapshot.activeBookShared : null;
    booksState.booksCount = Number(snapshot.booksCount || 1);
    booksState.hasCustomBookRecords = !!snapshot.hasCustomBookRecords;
    booksState.opsNotice = snapshot.opsNotice && snapshot.opsNotice.noticeId ? snapshot.opsNotice : null;
    booksState.vipTrialExpiring = snapshot.vipTrialExpiring && snapshot.vipTrialExpiring.expiresOn ? snapshot.vipTrialExpiring : null;
    booksState.appUpdate = snapshot.appUpdate && Number(snapshot.appUpdate.latestVersionCode || 0) > 0 ? snapshot.appUpdate : null;
    booksState.releaseChangelog = snapshot.releaseChangelog && typeof snapshot.releaseChangelog === 'object' ? snapshot.releaseChangelog : null;
    booksState.capturePermissionLost = !!snapshot.capturePermissionLost;
    booksState.captureZombie = !!snapshot.captureHealth?.serviceDisconnectedWhilePermitted;
    if (!booksState.capturePermissionLost && !booksState.captureZombie) booksState.dismissedRepairInSession = false;
    if (typeof snapshot.vipActive === 'boolean') booksState.vipActive = snapshot.vipActive;
    if (prevBookUid !== booksState.activeBookUid && booksState.batchActive) {
      booksState.batchActive = false;
      booksState.batchSelectedIds.clear();
    }
    paintBars();
    paintOpsNotice();
    paintCaptureRepair();
    syncBatchDom();
    window.__ledgerBookSnapshot = snapshot;
    window.__ledgerEnhancementsSnapshot = snapshot;
    window.LedgerEnhancements?.syncSnapshot?.(snapshot);
    window.LedgerLifecycle?.emit('snapshot', { snapshot });
    maybeAutoOpenWhatsNew();
  }

  function fetchBooks() {
    if (!native?.ledgerBooks) {
      return {
        ok: true,
        vipActive: isVip(),
        activeBookUid: booksState.activeBookUid,
        maxCustomBooks: 20,
        books: [{
          uid: null,
          name: DEFAULT_BOOK_NAME,
          icon: 'daily',
          isDefault: true,
          totalBudgetCents: null,
          expenseCents: 0,
          recordCount: 0,
          allTimeExpenseCents: 0,
          allTimeRecordCount: 0,
        }],
      };
    }
    const res = JSON.parse(native.ledgerBooks(month));
    if (res.ok) {
      booksState.vipActive = !!res.vipActive;
      booksState.activeBookUid = res.activeBookUid ?? null;
      const active = res.books.find(item => (item.uid ?? null) === booksState.activeBookUid);
      if (active) {
        booksState.activeBookName = active.name;
        booksState.activeBookIcon = active.icon;
        booksState.activeBookTotalBudgetCents = active.totalBudgetCents ?? null;
        booksState.activeBookAllTimeExpenseCents = Number(active.allTimeExpenseCents || 0);
        booksState.activeBookAllTimeRecordCount = Number(active.allTimeRecordCount || 0);
      }
      booksState.lastList = res.books;
      paintBars();
    }
    return res;
  }

  function handleVipRequired(result, opts = {}) {
    const message = result?.error || '开通 VIP 解锁该权益';
    const perk = result?.perk || 'multi_books';
    if (window.LedgerVip?.openPaywallSheet) {
      window.LedgerVip.openPaywallSheet({
        perk,
        previewNote: message,
        onUnlocked: opts.onUnlocked,
        origin: page || 'home',
      });
      return;
    }
    if ($('sheet')?.open) closeSheet(false);
    notify(message);
    window.LedgerVip?.enter(page || 'home');
  }

  function selectBookUid(uid, bookName, openLedger = false) {
    if (!native?.selectBook) {
      if (openLedger) throw Error('无法连接账本服务');
      booksState.activeBookUid = uid || null;
      booksState.activeBookName = bookName || DEFAULT_BOOK_NAME;
      closeSheet();
      paintBars();
      if (typeof manualOpen !== 'undefined' && manualOpen) {
        window.ThemeTwoManualAA?.sync?.(manualType, true);
        if (typeof drawCategories === 'function') drawCategories();
      }
      notify(`已切换至「${booksState.activeBookName}」`);
      return;
    }
    const res = JSON.parse(native.selectBook(uid || ''));
    if (!res.ok) {
      if (openLedger) throw Error(res.error || '切换账本失败');
      notify(res.error || '切换账本失败');
      return;
    }
    booksState.activeBookUid = res.activeBookUid ?? null;
    booksState.vipActive = !!res.vipActive;
    closeSheet(!openLedger);
    if (openLedger) go('ledger', null, false);
    refresh(true);
    if (typeof manualOpen !== 'undefined' && manualOpen) {
      window.ThemeTwoManualAA?.sync?.(manualType, true);
      if (typeof drawCategories === 'function') drawCategories();
    }
    if (!openLedger) notify(`已切换至「${bookName || DEFAULT_BOOK_NAME}」`);
  }

  function openDeleteConfirm(book) {
    showSheet(`删除「${book.name}」？`, `
      <div class="book-delete-confirm">
        <p class="sheet-copy">删除后，该账本下的所有账单将自动归入「日常账本」，不会丢失任何记账数据。</p>
        <p class="account-field-error" id="book-delete-error" role="alert"></p>
        <div class="sheet-actions">
          <button type="button" id="book-delete-cancel">返回</button>
          <button type="button" class="danger" id="book-delete-confirm">确认删除</button>
        </div>
      </div>
    `, 'book-delete');
    $('book-delete-cancel').onclick = () => openEditor(book);
    $('book-delete-confirm').onclick = () => {
      if (!native?.deleteBook) return;
      const res = JSON.parse(native.deleteBook(book.uid));
      if (!res.ok) {
        $('book-delete-error').textContent = res.error || '删除账本失败';
        return;
      }
      closeSheet();
      refresh(true);
      notify(res.movedCount > 0 ? `已删除，${res.movedCount} 笔账单已归入日常账本` : `已删除账本「${book.name}」`);
    };
  }

  function openEditor(book, afterCreate = null) {
    if (typeof LedgerThemes !== 'undefined' && Boolean(LedgerThemes.isExtended?.()) && window.ThemeTwoLedgerBooks?.openEditor) {
      window.ThemeTwoLedgerBooks.openEditor(book, afterCreate);
      return;
    }
    const isEdit = !!book;
    let selectedIcon = book?.icon || 'travel';
    const iconButtons = BOOK_ICONS.map(item => `
      <button type="button" class="book-icon-option${item.id === selectedIcon ? ' active' : ''}"
        data-pick-book-icon="${item.id}" aria-pressed="${item.id === selectedIcon}">
        ${iconMarkup(item.id)}<span>${item.label}</span>
      </button>
    `).join('');
    const presetBudget = book?.totalBudgetCents
      ? (Number(book.totalBudgetCents) / 100).toFixed(2).replace(/\.00$/, '')
      : '';
    showSheet(isEdit ? '编辑账本' : '新建账本', `
      <form id="book-editor-form" class="book-editor-form" novalidate>
        <label for="book-name-input">账本名称（1 至 24 个字符）</label>
        <input class="month-input" id="book-name-input" type="text" maxlength="24"
          autocomplete="off" placeholder="如：旅行、装修、副业" value="${escapeText(book?.name || '')}" required/>
        <label for="book-total-budget-input">项目总预算（可选 · 跨月累计）</label>
        <input class="month-input" id="book-total-budget-input" type="text" inputmode="decimal"
          maxlength="14" autocomplete="off" placeholder="留空表示不设总预算，如 8000" value="${escapeText(presetBudget)}"/>
        <p class="book-editor-label">选择账本图标</p>
        <div class="book-icon-grid" role="group" aria-label="选择账本图标">${iconButtons}</div>
        <p class="account-field-error" id="book-editor-error" role="alert"></p>
        <div class="sheet-actions">
          <button type="button" id="book-editor-cancel">取消</button>
          <button type="submit" class="primary" id="book-editor-submit">${isEdit ? '保存修改' : '创建账本'}</button>
        </div>
        ${isEdit ? '<button type="button" class="book-delete-entry" id="book-delete-entry">删除此账本</button>' : ''}
      </form>
    `, 'book-editor');
    const nameInput = $('book-name-input');
    const budgetInput = $('book-total-budget-input');
    const errorEl = $('book-editor-error');
    const iconGrid = $('sheet-content').querySelector('.book-icon-grid');
    iconGrid.onclick = event => {
      const btn = event.target.closest('[data-pick-book-icon]');
      if (!btn) return;
      selectedIcon = btn.dataset.pickBookIcon;
      iconGrid.querySelectorAll('[data-pick-book-icon]').forEach(el => {
        const active = el.dataset.pickBookIcon === selectedIcon;
        el.classList.toggle('active', active);
        el.setAttribute('aria-pressed', String(active));
      });
    };
    $('book-editor-cancel').onclick = () => openSwitcher();
    if (isEdit && $('book-delete-entry')) {
      $('book-delete-entry').onclick = () => openDeleteConfirm(book);
    }
    $('book-editor-form').onsubmit = event => {
      event.preventDefault();
      errorEl.textContent = '';
      const name = nameInput.value.trim();
      if (!name || name.length > 24 || name === DEFAULT_BOOK_NAME) {
        errorEl.textContent = '账本名称需为 1 至 24 个字符，且不能与日常账本重名';
        nameInput.focus();
        return;
      }
      const rawBudget = (budgetInput?.value || '').trim();
      if (rawBudget && (!/^\d+(?:\.\d{1,2})?$/.test(rawBudget) || Number(rawBudget) <= 0 || Number(rawBudget) > 999999999.99)) {
        errorEl.textContent = '项目总预算需大于 0，最多两位小数';
        budgetInput.focus();
        return;
      }
      if (!native?.saveBook) {
        notify('请在 Android 应用中管理账本');
        return;
      }
      const res = JSON.parse(native.saveBook(JSON.stringify({
        uid: book?.uid || null,
        name,
        icon: selectedIcon,
        totalBudget: rawBudget || null,
        select: !isEdit,
      })));
      if (res.vipRequired) {
        handleVipRequired(res);
        return;
      }
      if (!res.ok) {
        errorEl.textContent = res.error || '账本保存失败';
        return;
      }
      closeSheet(!afterCreate);
      refresh(true);
      notify(isEdit ? '账本已更新' : `已创建「${res.book.name}」`);
      if (!isEdit && afterCreate) afterCreate(res.book);
    };
    requestAnimationFrame(() => nameInput?.focus({ preventScroll: true }));
  }

  function startBookCreation(data, afterCreate = null) {
    if (!data.vipActive) {
      handleVipRequired(
        { perk: 'multi_books', error: '免费版包含日常账本与 3 个本机 AA 账本；开通 VIP 解锁最多 20 个独立专项账本。' },
        { onUnlocked: () => openEditor(null, afterCreate) },
      );
      return;
    }
    if (data.books.filter(book => !book.isDefault).length >= data.maxCustomBooks) {
      notify(`自定义账本最多创建 ${data.maxCustomBooks} 个`);
      return;
    }
    openEditor(null, afterCreate);
  }

  function openSwitcher() {
    if (typeof LedgerThemes !== 'undefined' && Boolean(LedgerThemes.isExtended?.()) && window.ThemeTwoLedgerBooks?.open) {
      const fromManual = typeof manualOpen !== 'undefined' && Boolean(manualOpen);
      const triggerEl = fromManual
        ? $('manual-book-chip')
        : (page === 'ledger' ? $('ledger-book-chip') : $('home-book-chip'));
      window.ThemeTwoLedgerBooks.open(page || 'home', '', triggerEl, { fromManual });
      return;
    }
    let data;
    try {
      data = fetchBooks();
      if (!data.ok) {
        notify(data.error || '无法读取账本列表');
        return;
      }
    } catch (_) {
      notify('无法读取账本列表');
      return;
    }
    const customCount = Math.max(0, data.books.length - 1);
    const vip = !!data.vipActive;
    const isThemeTwo = typeof LedgerThemes !== 'undefined' && Boolean(LedgerThemes.isExtended?.()) && Boolean(window.ThemeTwoLedgerBooks);
    const rows = data.books.map(book => {
      const selected = (book.uid ?? null) === (data.activeBookUid ?? null);
      const subtitle = book.isDefault
        ? `${book.recordCount || 0} 笔 · 本月支出 ¥${money(book.expenseCents || 0)}`
        : (() => {
            const cum = Number(book.allTimeExpenseCents || 0);
            const totalBudget = book.totalBudgetCents != null ? Number(book.totalBudgetCents) : null;
            const monthPart = `<span style="white-space:nowrap">本月 ¥${money(book.expenseCents || 0)}</span>`;
            const cumPart = `<span style="white-space:nowrap">累计 ¥${money(cum)}</span>`;
            const budgetPart = totalBudget && totalBudget > 0
              ? ` <span style="white-space:nowrap">/ ¥${money(totalBudget)} (${Math.round((cum * 100) / totalBudget)}%)</span>`
              : '';
            return totalBudget && totalBudget > 0
              ? `${monthPart}<br/>${cumPart}${budgetPart}`
              : `${monthPart} · ${cumPart}`;
          })();
      return `
        <div class="book-list-item${selected ? ' active' : ''}">
          <button type="button" class="book-item-select" data-select-book="${escapeText(book.uid || '')}">
            <span class="book-item-icon">${iconMarkup(book.icon)}</span>
            <span class="book-item-copy">
              <strong>${escapeText(book.name)}${book.isDefault ? '<small class="book-default-tag">默认</small>' : ''}${book.shared?.isShared ? `<small class="book-shared-tag">协作 ${Number(book.shared.memberCount || 1)}人</small>` : ''}</strong>
              <small>${subtitle}</small>
            </span>
            ${selected ? '<i class="fa-solid fa-check book-item-check" aria-hidden="true"></i>' : ''}
          </button>
          ${book.isDefault ? '' : `<span class="book-item-actions"><button type="button" class="book-item-share" data-share-book="${escapeText(book.uid)}" aria-label="${escapeText(book.name)}协作管理">${book.shared?.isShared ? '协作' : '共享'}</button>${isThemeTwo ? '' : `<button type="button" class="book-item-report" data-report-book="${escapeText(book.uid)}" aria-label="${escapeText(book.name)}结项报告">结项单</button>`}${(!book.shared?.isShared || book.shared.isOwner) ? `<button type="button" class="book-item-edit" data-edit-book="${escapeText(book.uid)}" aria-label="编辑${escapeText(book.name)}"><i class="fa-solid fa-pen" aria-hidden="true"></i></button>` : ''}</span>`}
        </div>
      `;
    }).join('');
    showSheet('切换账本', `
      <div class="book-switcher-sheet">
        <p class="sheet-copy book-switcher-note">每个账本独立统计账单与预算；资产账户、心愿储蓄与缴费计划全账本共享。</p>
        ${!vip && customCount > 0 ? '<p class="book-expired-tip">VIP 未激活或已到期：历史自定义账本可随时查看，已加入的共享协作账本仍可免费协作记账。</p>' : ''}
        <div class="book-list" role="list">${rows}</div>
        <div class="book-switcher-footer">
          ${isThemeTwo ? `
            <div class="book-switcher-utils">
              ${customCount > 0 || booksState.hasCustomBookRecords ? '<button type="button" class="book-switcher-mini-btn" id="book-switcher-batch-btn">批量整理</button>' : ''}
              <button type="button" class="book-switcher-mini-btn" id="book-join-shared-btn">邀请码加入</button>
              <button type="button" class="book-switcher-mini-btn is-link" id="book-switcher-hub-btn">我的账本 ›</button>
            </div>
            <button type="button" class="primary book-create-btn" id="book-create-btn">
              <span>＋ 新建账本</span>
              ${vip ? `<small>${customCount} / ${data.maxCustomBooks}</small>` : '<span class="book-vip-badge">VIP 专属</span>'}
            </button>
          ` : `
            ${customCount > 0 || booksState.hasCustomBookRecords ? '<button type="button" class="book-batch-entry-btn" id="book-switcher-batch-btn">批量整理账单</button>' : ''}
            <button type="button" class="book-join-shared-btn" id="book-cross-overview-btn">
              <span>跨账本全局合并总览</span>
              ${vip ? `<small>汇总 ${data.books.length} 本收支与分类</small>` : '<span class="book-vip-badge">VIP 专属</span>'}
            </button>
            <button type="button" class="book-join-shared-btn" id="book-join-shared-btn">
              <span>输入邀请码加入共享账本</span>
              <small>成员免费 · 最多 5 人</small>
            </button>
            <button type="button" class="primary book-create-btn" id="book-create-btn">
              <span>＋ 新建自定义账本</span>
              ${vip ? `<small>${customCount} / ${data.maxCustomBooks}</small>` : '<span class="book-vip-badge">VIP 专属</span>'}
            </button>
          `}
        </div>
      </div>
    `, 'book-switcher');
    if ($('book-switcher-hub-btn')) {
      $('book-switcher-hub-btn').onclick = () => {
        closeSheet(false);
        window.ThemeTwoLedgerBooks?.open?.(page || 'ledger');
      };
    }
    if ($('book-cross-overview-btn')) {
      $('book-cross-overview-btn').onclick = () => {
        window.LedgerVip?.openCrossBookOverview?.(page || 'home');
      };
    }
    const content = $('sheet-content');
    content.querySelectorAll('[data-select-book]').forEach(btn => {
      btn.onclick = () => {
        const targetUid = btn.dataset.selectBook || null;
        if (typeof manualOpen !== 'undefined' && !manualOpen && page === 'home' && LedgerThemes.isExtended()) {
          window.ThemeTwoHomeActions.openBook(targetUid);
          return;
        }
        const found = data.books.find(item => (item.uid || null) === targetUid);
        selectBookUid(targetUid, found?.name || DEFAULT_BOOK_NAME);
      };
    });
    content.querySelectorAll('[data-share-book]').forEach(btn => {
      btn.onclick = () => {
        const found = data.books.find(item => item.uid === btn.dataset.shareBook);
        if (found) openShareSheet(found);
      };
    });
    content.querySelectorAll('[data-edit-book]').forEach(btn => {
      btn.onclick = () => {
        const found = data.books.find(item => item.uid === btn.dataset.editBook);
        if (found) openEditor(found);
      };
    });
    content.querySelectorAll('[data-report-book]').forEach(btn => {
      btn.onclick = () => {
        const bookUid = btn.dataset.reportBook;
        if (bookUid) window.LedgerCfoGrowth?.openBookSummary?.(bookUid);
      };
    });
    if ($('book-switcher-batch-btn')) {
      $('book-switcher-batch-btn').onclick = () => {
        closeSheet();
        if (page !== 'ledger') go('ledger');
        enterBatchMode();
      };
    }
    if ($('book-join-shared-btn')) {
      $('book-join-shared-btn').onclick = () => openJoinSharedBookSheet();
    }
    $('book-create-btn').onclick = () => startBookCreation(data);
  }

  function paintRecordBookChip() {
    const valueEl = $('record-book-value');
    if (valueEl) valueEl.textContent = booksState.draftBookName || DEFAULT_BOOK_NAME;
    const chip = $('record-book');
    if (chip) chip.title = `修改所属账本：${booksState.draftBookName || DEFAULT_BOOK_NAME}`;
  }

  function setDraftBook(bookUid, bookName, originalBookUid = bookUid) {
    booksState.draftBookUid = bookUid || null;
    booksState.draftOriginalBookUid = originalBookUid || null;
    if (bookName) {
      booksState.draftBookName = bookName;
    } else if (!booksState.draftBookUid) {
      booksState.draftBookName = DEFAULT_BOOK_NAME;
    } else if (booksState.draftBookUid === booksState.activeBookUid) {
      booksState.draftBookName = booksState.activeBookName;
    } else {
      const fromList = booksState.lastList?.find(b => b.uid === booksState.draftBookUid);
      booksState.draftBookName = fromList?.name || '自定义账本';
    }
    paintRecordBookChip();
  }

  function chooseRecordBook() {
    const chip = $('record-book');
    if (!chip || chip.disabled) return;
    let data;
    try {
      data = fetchBooks();
      if (!data.ok) {
        notify(data.error || '无法读取账本列表');
        return;
      }
    } catch (_) {
      notify('无法读取账本列表');
      return;
    }
    const vip = !!data.vipActive;
    const rows = data.books.map(book => {
      const uid = book.uid || '';
      const selected = (book.uid ?? null) === (booksState.draftBookUid ?? null);
      const locked = !!book.uid && !vip && !book.shared?.isShared && book.uid !== booksState.draftOriginalBookUid;
      return `
        <button type="button" class="sheet-row book-pick-row${selected ? ' active' : ''}" data-pick-record-book="${escapeText(uid)}">
          <span class="book-pick-title">${iconMarkup(book.icon)}<span>${escapeText(book.name)}${book.shared?.isShared ? '<small class="book-shared-tag">共享</small>' : ''}</span></span>
          <span class="book-pick-tail">${selected ? '<i class="fa-solid fa-check" aria-hidden="true"></i>' : locked ? '<small class="book-vip-badge">VIP</small>' : ''}</span>
        </button>
      `;
    }).join('');
    showSheet('选择所属账本', `<div class="book-pick-list">${rows}</div>`, 'book-picker');
    $('sheet-content').querySelectorAll('[data-pick-record-book]').forEach(btn => {
      btn.onclick = () => {
        const uid = btn.dataset.pickRecordBook || null;
        const found = data.books.find(b => (b.uid ?? null) === uid);
        if (uid && !vip && !found?.shared?.isShared && uid !== booksState.draftOriginalBookUid) {
          handleVipRequired({ error: '开通 VIP 后可将账单记入或移入自定义账本' });
          return;
        }
        setDraftBook(uid, found?.name || DEFAULT_BOOK_NAME, booksState.draftOriginalBookUid);
        closeSheet();
      };
    });
  }

  function sendSharedAction(action, payload) {
    return new Promise((resolve, reject) => {
      if (!native?.sharedBookAction) {
        reject(new Error('请在 Android 应用中使用共享项目账本'));
        return;
      }
      const reqId = `${performance.timeOrigin}:${++booksState.sharedSeq}`;
      let immediate;
      try {
        immediate = JSON.parse(native.sharedBookAction(reqId, action, JSON.stringify(payload || {})));
      } catch (_) {
        reject(new Error('共享操作提交失败，请重试'));
        return;
      }
      if (!immediate?.ok) {
        reject(new Error(immediate?.error || '共享操作提交失败'));
        return;
      }
      booksState.sharedPending.set(reqId, { resolve, reject });
    });
  }

  function onSharedResult(result) {
    if (!result?.requestId) return;
    const entry = booksState.sharedPending.get(result.requestId);
    if (!entry) return;
    booksState.sharedPending.delete(result.requestId);
    if (result.ok) entry.resolve(result);
    else entry.reject(new Error(result.error || '共享协作操作失败，请重试'));
  }

  function openJoinSharedBookSheet(prefillCode = '') {
    if (typeof LedgerThemes !== 'undefined' && Boolean(LedgerThemes.isExtended?.()) && window.ThemeTwoLedgerBooks?.openJoinSheet) {
      window.ThemeTwoLedgerBooks.openJoinSheet(prefillCode);
      return;
    }
    const cleanPrefill = typeof prefillCode === 'string' ? prefillCode.trim().toUpperCase() : '';
    let cloud = null;
    try { cloud = native?.cloudState ? JSON.parse(native.cloudState()) : null; } catch (_) {}
    if (!cloud?.loggedIn) {
      notify('请先登录或注册账号后再加入共享账本');
      window.CloudAccount?.show?.();
      return;
    }
    const detected = String(native?.detectClipboardRedeemCode?.() || '').trim();
    const clipCode = detected.startsWith('77BOOK-') && detected !== cleanPrefill ? detected : '';
    showSheet('加入共享账本', `
      <form id="book-join-form" class="book-share-sheet" novalidate>
        <p class="sheet-copy">输入发起人分享的 <code>77BOOK-</code> 邀请码即可免费加入协作（每个共享账本最多 5 人）。仅该账本的账单与预算互通，你的日常账本、个人资产与原图保持严格私密。</p>
        ${clipCode ? `<button type="button" class="vip-clipboard-chip" id="book-share-clip-chip">检测到剪贴板邀请码 ${escapeText(clipCode)} · 点击填入</button>` : ''}
        <label for="book-join-code-input">共享邀请码</label>
        <input class="month-input vip-redeem-input" id="book-join-code-input" type="text"
          autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false"
          maxlength="20" placeholder="77BOOK-XXXXXX" value="${escapeText(cleanPrefill)}" required/>
        <p class="account-field-error" id="book-join-error" role="alert"></p>
        <div class="sheet-actions">
          <button type="button" id="book-join-cancel">返回</button>
          <button type="submit" class="primary" id="book-join-submit">立即加入</button>
        </div>
      </form>
    `, 'book-share-join');
    const input = $('book-join-code-input');
    const errEl = $('book-join-error');
    const submitBtn = $('book-join-submit');
    const cancelBtn = $('book-join-cancel');
    const clipBtn = $('book-share-clip-chip');
    let busy = false;
    if (clipBtn) {
      clipBtn.onclick = () => {
        input.value = clipCode;
        errEl.textContent = '';
        clipBtn.hidden = true;
        input.focus({ preventScroll: true });
      };
    }
    input.oninput = () => {
      const pos = input.selectionStart;
      const upper = input.value.toUpperCase();
      if (input.value !== upper) {
        input.value = upper;
        if (pos !== null) input.setSelectionRange(pos, pos);
      }
      errEl.textContent = '';
    };
    cancelBtn.onclick = () => { if (!busy) openSwitcher(); };
    $('book-join-form').onsubmit = async event => {
      event.preventDefault();
      if (busy) return;
      const inviteCode = input.value.trim().toUpperCase();
      if (!/^77BOOK-[A-HJ-NP-Z2-9]{6}$/.test(inviteCode)) {
        errEl.textContent = '请输入正确的共享邀请码（例如 77BOOK-XXXXXX）';
        input.focus();
        return;
      }
      busy = true;
      errEl.textContent = '';
      submitBtn.disabled = true;
      submitBtn.textContent = '加入中…';
      cancelBtn.disabled = true;
      try {
        const res = await sendSharedAction('join', { inviteCode });
        closeSheet();
        refresh(true);
        notify(`已加入共享账本「${res.name || '项目账本'}」`);
      } catch (failure) {
        busy = false;
        submitBtn.disabled = false;
        submitBtn.textContent = '立即加入';
        cancelBtn.disabled = false;
        errEl.textContent = failure.message || '加入失败，请核对邀请码后重试';
      }
    };
    requestAnimationFrame(() => input?.focus({ preventScroll: true }));
  }

  function openShareSheet(book) {
    if (!book?.uid) return;
    if (typeof LedgerThemes !== 'undefined' && Boolean(LedgerThemes.isExtended?.()) && window.ThemeTwoLedgerBooks?.openShareSheet) {
      booksState.currentShareBookUid = book.uid;
      window.ThemeTwoLedgerBooks.openShareSheet(book);
      return;
    }
    let fresh = book;
    try {
      const res = fetchBooks();
      const matched = res.books?.find(item => item.uid === book.uid);
      if (matched) fresh = matched;
    } catch (_) {}
    booksState.currentShareBookUid = fresh.uid;
    let cloud = null;
    try { cloud = native?.cloudState ? JSON.parse(native.cloudState()) : null; } catch (_) {}
    const shared = fresh.shared && fresh.shared.isShared ? fresh.shared : null;
    if (!shared) {
      const vip = isVip();
      showSheet(`开启共享 · ${fresh.name}`, `
        <div class="book-share-sheet">
          <p class="sheet-copy">将该专项账本设为多人协作账本后，团队、家庭或旅伴均可一起记账并查看同一份项目预算。</p>
          <ul class="book-share-rules">
            <li>仅同步「${escapeText(fresh.name)}」内的已入账账单（带 @成员署名）与月预算；</li>
            <li>受邀成员登录即可<strong>免费加入</strong>，最多支持 5 人协作；</li>
            <li>你的日常账本、个人资产账户、心愿储蓄与账单原图始终严格私密。</li>
          </ul>
          <p class="account-field-error" id="book-share-error" role="alert"></p>
          <div class="sheet-actions">
            <button type="button" id="book-share-back">返回</button>
            <button type="button" class="primary" id="book-share-enable-btn">${vip ? '开启共享并生成邀请码' : 'VIP 开启共享'}</button>
          </div>
        </div>
      `, 'book-share');
      $('book-share-back').onclick = () => openSwitcher();
      const enableBtn = $('book-share-enable-btn');
      const errEl = $('book-share-error');
      let busy = false;
      enableBtn.onclick = async () => {
        if (busy) return;
        if (!cloud?.loggedIn) {
          notify('请先登录账号后再发起共享账本');
          window.CloudAccount?.show?.();
          return;
        }
        if (!vip) {
          handleVipRequired({ error: '开通 VIP 可发起共享项目账本（好友加入免费）' });
          return;
        }
        busy = true;
        errEl.textContent = '';
        enableBtn.disabled = true;
        enableBtn.textContent = '开启中…';
        try {
          await sendSharedAction('enable', { bookUid: fresh.uid });
          refresh(true);
          notify(`「${fresh.name}」已开启多人协作`);
          openShareSheet({ ...fresh, shared: null });
        } catch (failure) {
          busy = false;
          enableBtn.disabled = false;
          enableBtn.textContent = '开启共享并生成邀请码';
          errEl.textContent = failure.message || '开启共享失败，请重试';
        }
      };
      return;
    }

    const members = Array.isArray(shared.members) ? shared.members : [];
    const memberHtml = members.map(m => `
      <span class="book-share-member-chip${m.role === 'owner' ? ' is-owner' : ''}">
        <b>@${escapeText(m.username || '成员')}</b>
        <small>${m.role === 'owner' ? '创建者' : '成员'}</small>
      </span>
    `).join('');
    const code = shared.inviteCode || '';
    showSheet(`协作共享 · ${fresh.name}`, `
      <div class="book-share-sheet">
        <div class="book-share-code-box">
          <div>
            <span>项目邀请码（好友免费加入）</span>
            <strong id="book-share-code-text">${escapeText(code || '同步后显示')}</strong>
          </div>
          ${code ? '<button type="button" id="book-share-copy-btn">复制</button>' : ''}
        </div>
        <div class="book-share-members-block">
          <div class="book-share-members-head">
            <span>协作成员</span>
            <small>${Number(shared.memberCount || members.length || 1)} / 5 人</small>
          </div>
          <div class="book-share-members">${memberHtml || '<span class="book-share-member-chip">加载中…</span>'}</div>
        </div>
        <p class="sheet-copy book-share-privacy-tip">仅本账本的已入账账单与月预算在成员间同步；个人账户、心愿与账单原图完全隔离。</p>
        <p class="account-field-error" id="book-share-error" role="alert"></p>
        <div class="book-share-actions">
          <button type="button" class="primary" id="book-share-sync-btn">立即同步</button>
          <button type="button" id="book-share-aa-btn">AA 分摊结算</button>
          ${shared.isOwner ? '<button type="button" id="book-share-rotate-btn">重置邀请码</button>' : ''}
          <button type="button" class="danger" id="book-share-leave-btn">${shared.isOwner ? '关闭共享' : '退出协作'}</button>
        </div>
      </div>
    `, 'book-share');
    const errEl = $('book-share-error');
    const syncBtn = $('book-share-sync-btn');
    const aaBtn = $('book-share-aa-btn');
    const rotateBtn = $('book-share-rotate-btn');
    const leaveBtn = $('book-share-leave-btn');
    const copyBtn = $('book-share-copy-btn');
    let busy = false;
    if (aaBtn) {
      aaBtn.onclick = () => {
        window.OpsGrowthSuite?.openSharedSettlementSheet?.(fresh.uid, fresh.name);
      };
    }
    if (copyBtn && code) {
      copyBtn.onclick = () => {
        const pwaUrl = String(native?.companionPwaUrl?.() || '').trim();
        const shareText = pwaUrl
          ? `邀请你加入「${fresh.name}」共享账本（邀请码：${code}）\n安卓端：在77记账输入邀请码加入\niPhone / 电脑浏览器直达：${pwaUrl}?join=${encodeURIComponent(code)}`
          : code;
        const noticeText = pwaUrl ? `已复制共享邀请文案（含跨端直达链接）` : `已复制邀请码 ${code}`;
        if (native?.copyText) {
          native.copyText('77记账共享邀请码', shareText);
          notify(noticeText);
        } else if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(shareText).then(() => notify(noticeText)).catch(() => notify('请长按邀请码手动复制'));
        }
      };
    }
    syncBtn.onclick = async () => {
      if (busy) return;
      busy = true;
      errEl.textContent = '';
      syncBtn.disabled = true;
      syncBtn.textContent = '同步中…';
      try {
        await sendSharedAction('sync', {});
        refresh(true);
        notify('共享账本已同步');
        openShareSheet({ uid: fresh.uid });
      } catch (failure) {
        busy = false;
        syncBtn.disabled = false;
        syncBtn.textContent = '立即同步';
        errEl.textContent = failure.message || '同步失败，请稍后重试';
      }
    };
    if (rotateBtn) {
      rotateBtn.onclick = async () => {
        if (busy) return;
        busy = true;
        errEl.textContent = '';
        rotateBtn.disabled = true;
        rotateBtn.textContent = '重置中…';
        try {
          await sendSharedAction('rotate', { bookUid: fresh.uid });
          refresh(true);
          notify('邀请码已重置，旧码已作废');
          openShareSheet({ uid: fresh.uid });
        } catch (failure) {
          busy = false;
          rotateBtn.disabled = false;
          rotateBtn.textContent = '重置邀请码';
          errEl.textContent = failure.message || '重置失败，请重试';
        }
      };
    }
    leaveBtn.onclick = async () => {
      if (busy) return;
      if (leaveBtn.dataset.armed !== '1') {
        leaveBtn.dataset.armed = '1';
        leaveBtn.textContent = shared.isOwner ? '再次点击确认关闭共享' : '再次点击确认退出';
        return;
      }
      busy = true;
      errEl.textContent = '';
      leaveBtn.disabled = true;
      try {
        await sendSharedAction('leave', { bookUid: fresh.uid });
        closeSheet();
        refresh(true);
        notify(shared.isOwner ? '已关闭共享（本机账单与预算均已保留）' : '已退出协作（本机已同步账单保留）');
      } catch (failure) {
        busy = false;
        leaveBtn.disabled = false;
        leaveBtn.dataset.armed = '';
        leaveBtn.textContent = shared.isOwner ? '关闭共享' : '退出协作';
        errEl.textContent = failure.message || '操作失败，请重试';
      }
    };
  }

  function openThemeTwoBatchTagSheet(triggerBtn = null) {
    const selectedIds = [...booksState.batchSelectedIds];
    if (!selectedIds.length) {
      notify('请先勾选要贴标签的账单');
      return;
    }
    const popularTags = ['通勤', '报销', '出差', '聚餐', '旅行', '固定支出', '家人', '日常'];
    showSheet(`批量加标签 · 已选 ${selectedIds.length} 笔`, `
      <div class="t2-batch-tag-sheet">
        <p class="t2-batch-tag-hint">点按常用马卡龙标签即刻贴入，或输入自定义标签</p>
        <div class="t2-batch-tag-cloud">
          ${popularTags.map((t, idx) => `<button type="button" class="t2-batch-tag-pill tone-${idx % 5}" data-t2-batch-tag="${escapeText(t)}">#${escapeText(t)}</button>`).join('')}
        </div>
        <form class="t2-batch-tag-form" id="t2-batch-tag-form" novalidate>
          <div class="t2-batch-tag-input-wrap">
            <span aria-hidden="true">#</span>
            <input id="t2-batch-tag-input" type="text" maxlength="20" placeholder="输入自定义标签名" autocomplete="off"/>
          </div>
          <button type="submit" class="t2-batch-tag-submit">贴上</button>
        </form>
        <p class="account-field-error" id="t2-batch-tag-error" role="alert"></p>
      </div>
    `, 't2-book-batch-tags');
    if (triggerBtn) $('sheet')._returnControl = triggerBtn;

    const applyTag = rawTag => {
      const clean = String(rawTag || '').trim().replace(/^#+/, '');
      const errEl = $('t2-batch-tag-error');
      if (errEl) errEl.textContent = '';
      if (!clean) {
        if (errEl) errEl.textContent = '请输入标签名称';
        return;
      }
      if (!native?.batchUpdateRecords) {
        notify('请在 Android 应用中执行批量贴标');
        return;
      }
      let res;
      try {
        res = JSON.parse(native.batchUpdateRecords(JSON.stringify({ ids: selectedIds, addTag: clean })));
      } catch (_) {
        res = null;
      }
      if (!res?.ok) {
        if (errEl) errEl.textContent = res?.error || '添加标签失败';
        return;
      }
      window.LedgerHaptics?.confirm?.();
      exitBatchMode();
      closeSheet();
      refresh(true);
      notify(res.updatedCount > 0 ? `已为 ${res.updatedCount} 笔账单贴上 #${clean}` : `所选账单均已含 #${clean}`);
    };

    $('sheet-content').querySelectorAll('[data-t2-batch-tag]').forEach(btn => {
      btn.onclick = () => applyTag(btn.dataset.t2BatchTag);
    });
    const form = $('t2-batch-tag-form');
    if (form) {
      form.onsubmit = e => {
        e.preventDefault();
        applyTag($('t2-batch-tag-input')?.value);
      };
    }
  }

  function handleBatchDockAction(action, triggerBtn) {
    const selectedIds = [...booksState.batchSelectedIds];
    if (!selectedIds.length) {
      notify('请先勾选要整理的账单');
      return;
    }
    const selectedRecords = (typeof records !== 'undefined' && Array.isArray(records))
      ? records.filter(r => booksState.batchSelectedIds.has(Number(r.id)))
      : [];
    if (action === 'category') {
      if (typeof window.openThemeTwoQuickClassifySheet === 'function' && selectedRecords.length) {
        window.openThemeTwoQuickClassifySheet(selectedRecords, triggerBtn, () => exitBatchMode());
      } else {
        openBatchActionSheet();
      }
      return;
    }
    if (action === 'reimburse') {
      const expSelected = selectedRecords.filter(r => r.direction !== 'INCOME');
      if (!expSelected.length) {
        notify('收入账单不支持标记报销');
        return;
      }
      if (!native?.batchUpdateRecords) {
        notify('请在 Android 应用中更新报销状态');
        return;
      }
      const allPending = expSelected.every(r => r.reimburseStatus === 'PENDING');
      const reimburseAction = allPending ? 'CLEAR' : 'MARK_PENDING';
      let res;
      try {
        res = JSON.parse(native.batchUpdateRecords(JSON.stringify({ ids: expSelected.map(r => Number(r.id)), reimburseAction })));
      } catch (_) {
        res = null;
      }
      if (!res?.ok) {
        window.LedgerHaptics?.reject?.();
        notify(res?.error || '批量更新报销失败');
        return;
      }
      window.LedgerHaptics?.confirm?.();
      exitBatchMode();
      refresh(true);
      notify(reimburseAction === 'MARK_PENDING' ? `已将 ${res.updatedCount || expSelected.length} 笔标为待报销` : '已取消待报销标记');
      return;
    }
    if (action === 'tag') {
      openThemeTwoBatchTagSheet(triggerBtn);
      return;
    }
    if (action === 'book') {
      openBatchTargetPicker();
    }
  }

  function bindBars() {
    const homeChip = $('home-book-chip');
    const ledgerChip = $('ledger-book-chip');
    const recordBookChip = $('record-book');
    const batchToggle = $('ledger-batch-move-toggle');
    const batchHeadTrigger = $('ledger-batch-trigger');
    const batchHeadAll = $('ledger-batch-head-select-all');
    const batchSelectAll = $('ledger-batch-select-all');
    const batchCancel = $('ledger-batch-cancel');
    const batchSubmit = $('ledger-batch-submit');
    if (homeChip) homeChip.onclick = openSwitcher;
    if (ledgerChip) ledgerChip.onclick = openSwitcher;
    if (recordBookChip) recordBookChip.onclick = chooseRecordBook;
    if (batchToggle) batchToggle.onclick = () => {
      window.LedgerHaptics?.light?.();
      enterBatchMode();
    };
    if (batchHeadTrigger) batchHeadTrigger.onclick = () => {
      window.LedgerHaptics?.light?.();
      if (booksState.batchActive) exitBatchMode();
      else enterBatchMode();
    };
    if (batchHeadAll) batchHeadAll.onclick = selectAllVisibleBatchRecords;
    if (batchSelectAll) batchSelectAll.onclick = selectAllVisibleBatchRecords;
    if (batchCancel) batchCancel.onclick = exitBatchMode;
    if (batchSubmit) batchSubmit.onclick = openBatchActionSheet;
    document.querySelectorAll('#ledger-batch-bar [data-batch-dock-action]').forEach(btn => {
      btn.onclick = () => handleBatchDockAction(btn.dataset.batchDockAction, btn);
    });
    paintBars();
    paintOpsNotice();
    paintRecordBookChip();
    syncBatchDom();
  }

  // ---- Offline Recovery Code Manager ----
  const recoveryState = {
    seq: 0,
    statusReqId: '',
    generateReqId: '',
    resetReqId: '',
    loading: false,
    generating: false,
    resetting: false,
    hasCode: false,
    updatedAt: null,
    error: '',
    lastShownCode: '',
    cloud: null,
  };

  function formatDateTime(iso) {
    if (!iso) return '';
    const date = new Date(iso);
    if (!Number.isFinite(date.getTime())) return '';
    return localTime(date.getTime()).replace('T', ' ');
  }

  function renderProfileRecovery() {
    const statusEl = $('account-recovery-status');
    const btn = $('account-recovery-btn');
    const btnLabel = $('account-recovery-btn-label');
    const errEl = $('account-recovery-error');
    if (!statusEl || !btn) return;
    if (!recoveryState.cloud?.loggedIn) {
      statusEl.textContent = '未登录';
      btn.disabled = true;
      if (errEl) errEl.hidden = true;
      return;
    }
    btn.disabled = recoveryState.loading || recoveryState.generating;
    if (recoveryState.loading) {
      statusEl.textContent = '正在检查恢复码状态…';
    } else if (recoveryState.hasCode) {
      const when = formatDateTime(recoveryState.updatedAt);
      statusEl.textContent = when ? `已启用 · 更新于 ${when}` : '已启用';
    } else {
      statusEl.textContent = '尚未生成 · 建议生成后离线保存';
    }
    if (btnLabel) {
      btnLabel.textContent = recoveryState.generating ? '生成中…' : (recoveryState.hasCode ? '重置' : '生成');
    }
    if (errEl) {
      errEl.textContent = recoveryState.error || '';
      errEl.hidden = !recoveryState.error;
    }
  }

  function showIssuedModal(code) {
    if (!code) return;
    const panel = $('sheet');
    if (panel?.open && panel.dataset.sheetVariant === 'recovery-issued' && $('recovery-issued-code')?.textContent === code) {
      return;
    }
    recoveryState.lastShownCode = code;
    showSheet('请保存离线恢复码', `
      <div class="recovery-issued-sheet">
        <p class="sheet-copy">恢复码仅以明文展示这一次，服务端只保存不可逆摘要。忘记密码时，除邮箱验证码外也可凭邮箱与该恢复码自助重设密码。</p>
        <div class="recovery-code-box">
          <code id="recovery-issued-code">${escapeText(code)}</code>
        </div>
        <p class="recovery-issued-warn">每次使用恢复码重设密码后，系统都会自动轮换为新恢复码并作废旧码。</p>
        <div class="sheet-actions">
          <button type="button" id="recovery-copy-btn">复制恢复码</button>
          <button type="button" class="primary" id="recovery-ack-btn">我已妥善保存</button>
        </div>
      </div>
    `, 'recovery-issued');
    $('recovery-copy-btn').onclick = () => {
      if (native?.copyText) {
        native.copyText('77记账离线恢复码', code);
        notify('恢复码已复制');
      } else if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(code).then(() => notify('恢复码已复制')).catch(() => notify('请长按恢复码手动复制'));
      } else {
        notify('请长按恢复码手动复制');
      }
    };
    $('recovery-ack-btn').onclick = () => {
      native?.clearIssuedRecoveryCode?.();
      recoveryState.lastShownCode = '';
      closeSheet();
    };
  }

  function loadStatus() {
    if (!recoveryState.cloud?.loggedIn && native?.cloudState) {
      try {
        recoveryState.cloud = JSON.parse(native.cloudState());
      } catch (_) {}
    }
    if (!native?.requestRecoveryCodeStatus || !recoveryState.cloud?.loggedIn) return;
    recoveryState.loading = true;
    recoveryState.error = '';
    recoveryState.statusReqId = `${performance.timeOrigin}:${++recoveryState.seq}`;
    renderProfileRecovery();
    native.requestRecoveryCodeStatus(recoveryState.statusReqId);
  }

  function triggerGenerate() {
    if (!native?.generateRecoveryCode) {
      notify('请在 Android 应用中使用恢复码');
      return;
    }
    recoveryState.generating = true;
    recoveryState.error = '';
    recoveryState.generateReqId = `${performance.timeOrigin}:${++recoveryState.seq}`;
    renderProfileRecovery();
    native.generateRecoveryCode(recoveryState.generateReqId);
  }

  function openGenerateFlow() {
    if (!recoveryState.cloud?.loggedIn || recoveryState.generating) return;
    if (!recoveryState.hasCode) {
      triggerGenerate();
      return;
    }
    showSheet('重置离线恢复码？', `
      <div class="recovery-confirm-sheet">
        <p class="sheet-copy">生成新恢复码后，旧恢复码将立即失效。确认现在生成新的离线恢复码吗？</p>
        <div class="sheet-actions">
          <button type="button" id="recovery-rotate-cancel">取消</button>
          <button type="button" class="primary" id="recovery-rotate-confirm">生成新恢复码</button>
        </div>
      </div>
    `, 'recovery-confirm');
    $('recovery-rotate-cancel').onclick = () => closeSheet();
    $('recovery-rotate-confirm').onclick = () => {
      closeSheet(false);
      triggerGenerate();
    };
  }

  function openForgotPassword(prefillEmail = '') {
    if (!native?.resetPasswordWithEmailCode) {
      notify('请在 Android 应用中重设密码');
      return;
    }
    recoveryState.resetting = false;
    recoveryState.resetReqId = '';
    closeSheet(false);
    const validPrefill = window.LedgerEmailAuth?.validateEmail?.(prefillEmail)?.ok
      ? window.LedgerEmailAuth.normalizeEmail(prefillEmail)
      : '';
    const form = window.LedgerFirstUse?.forgotPassword?.(validPrefill);
    if (!form) {
      notify('无法打开重设密码页面');
      return;
    }
    const emailEl = $('recovery-email');
    const codeEl = $('recovery-code');
    const sendBtn = $('recovery-send-code');
    const hintEl = $('recovery-hint');
    const passEl = $('recovery-new-password');
    const eyeEl = $('recovery-show-password');
    const errEl = $('recovery-error');
    const backBtn = $('recovery-reset-back');
    const submitBtn = $('recovery-reset-submit');
    if (sendBtn && window.LedgerEmailAuth) {
      window.LedgerEmailAuth.bind('reset_password', {
        button: sendBtn,
        hintEl,
        errorEl: errEl,
        codeInput: codeEl,
      });
      sendBtn.onclick = () => window.LedgerEmailAuth.sendCode('reset_password', {
        emailInput: emailEl,
        codeInput: codeEl,
        button: sendBtn,
        hintEl,
        errorEl: errEl,
      });
    }
    if (eyeEl && passEl) {
      eyeEl.onclick = () => {
        const shown = passEl.type === 'password';
        passEl.type = shown ? 'text' : 'password';
        eyeEl.setAttribute('aria-pressed', String(shown));
        eyeEl.setAttribute('aria-label', shown ? '隐藏密码' : '显示密码');
      };
    }
    emailEl.oninput = () => { errEl.textContent = ''; };
    codeEl.oninput = () => {
      const digits = codeEl.value.replace(/\D/g, '').slice(0, 6);
      if (codeEl.value !== digits) codeEl.value = digits;
      errEl.textContent = '';
    };
    backBtn.onclick = () => {
      if (!recoveryState.resetting) window.CloudAccount?.showLogin?.();
    };
    form.onsubmit = event => {
      event.preventDefault();
      if (recoveryState.resetting) return;
      const emailCheck = window.LedgerEmailAuth?.validateEmail
        ? window.LedgerEmailAuth.validateEmail(emailEl.value)
        : { ok: emailEl.value.includes('@'), email: emailEl.value.trim().toLowerCase(), error: '请输入有效的邮箱地址' };
      const code = codeEl.value.trim();
      const newPassword = passEl.value;
      if (!emailCheck.ok) {
        errEl.textContent = emailCheck.error;
        emailEl.focus();
        return;
      }
      if (!/^[0-9]{6}$/.test(code)) {
        errEl.textContent = '请输入 6 位数字验证码';
        codeEl.focus();
        return;
      }
      if (newPassword.length < 7 || newPassword.length > 128) {
        errEl.textContent = '新密码需为 7 至 128 位';
        passEl.focus();
        return;
      }
      errEl.textContent = '';
      recoveryState.resetting = true;
      submitBtn.disabled = true;
      submitBtn.textContent = '重设并登录中…';
      backBtn.disabled = true;
      recoveryState.resetReqId = `${performance.timeOrigin}:${++recoveryState.seq}`;
      const callRes = JSON.parse(native.resetPasswordWithEmailCode(
        recoveryState.resetReqId,
        JSON.stringify({ email: emailCheck.email, code, newPassword }),
      ));
      if (!callRes.ok) {
        recoveryState.resetting = false;
        submitBtn.disabled = false;
        submitBtn.textContent = '重设并登录';
        backBtn.disabled = false;
        errEl.textContent = callRes.error || '提交失败，请重试';
      }
    };
    requestAnimationFrame(() => (validPrefill ? codeEl : emailEl)?.focus({ preventScroll: true }));
  }

  function onResult(result) {
    if (!result) return;
    if (result.action === 'status' && result.requestId === recoveryState.statusReqId) {
      recoveryState.loading = false;
      if (result.ok) {
        recoveryState.hasCode = !!result.hasCode;
        recoveryState.updatedAt = result.updatedAt || null;
        recoveryState.error = '';
      } else {
        recoveryState.error = result.error || '无法读取恢复码状态';
      }
      renderProfileRecovery();
      return;
    }
    if (result.action === 'generate' && result.requestId === recoveryState.generateReqId) {
      recoveryState.generating = false;
      if (!result.ok) {
        recoveryState.error = result.error || '生成恢复码失败';
        renderProfileRecovery();
        notify(recoveryState.error);
        return;
      }
      recoveryState.hasCode = true;
      recoveryState.updatedAt = result.updatedAt || new Date().toISOString();
      recoveryState.error = '';
      renderProfileRecovery();
      showIssuedModal(result.code);
      return;
    }
    if (result.action === 'reset' && result.requestId === recoveryState.resetReqId) {
      recoveryState.resetting = false;
      const submitBtn = $('recovery-reset-submit');
      const backBtn = $('recovery-reset-back');
      const errEl = $('recovery-error');
      if (!result.ok) {
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = '重设并登录'; }
        if (backBtn) backBtn.disabled = false;
        if (errEl) errEl.textContent = result.error || '重设密码失败，请核对后重试';
        else notify(result.error || '重设密码失败');
        return;
      }
      recoveryState.hasCode = true;
      recoveryState.updatedAt = result.updatedAt || new Date().toISOString();
      window.LedgerFirstUse?.closeAfterReset?.();
      if (result.newRecoveryCode) {
        showIssuedModal(result.newRecoveryCode);
        notify('密码已重设并自动登录，请保存新恢复码');
      } else {
        closeSheet();
        notify('密码已重设并自动登录');
      }
    }
  }

  function onCloudState(next) {
    const prevAccountId = recoveryState.cloud?.accountId ?? null;
    recoveryState.cloud = next;
    if (typeof next?.vipActive === 'boolean') booksState.vipActive = next.vipActive;
    const accountChanged = (next?.accountId ?? null) !== prevAccountId;
    if (accountChanged) {
      recoveryState.hasCode = false;
      recoveryState.updatedAt = null;
      recoveryState.error = '';
    }
    if (next?.issuedRecoveryCode) {
      recoveryState.hasCode = true;
    }
    renderProfileRecovery();
    if (next?.loggedIn && page === 'account-profile' && (accountChanged || (!recoveryState.loading && recoveryState.hasCode && !recoveryState.updatedAt))) {
      loadStatus();
    }
    if (next?.issuedRecoveryCode && !next.busy && next.issuedRecoveryCode !== recoveryState.lastShownCode) {
      showIssuedModal(next.issuedRecoveryCode);
    }
  }

  function bindRecoveryButton() {
    const btn = $('account-recovery-btn');
    if (btn) btn.onclick = openGenerateFlow;
  }

  bindBars();
  bindRecoveryButton();
  if (window.__ledgerBookSnapshot) {
    syncSnapshot(window.__ledgerBookSnapshot);
    delete window.__ledgerBookSnapshot;
  }
  onCloudState(native?.cloudState ? JSON.parse(native.cloudState()) : null);

  window.LedgerBooks = {
    syncSnapshot,
    paintBars,
    paintOpsNotice,
    dismissUpdateBannerLocal: dismissCurrentUpdateBanner,
    syncBatchDom,
    enterBatchMode,
    exitBatchMode,
    isBatchMode: () => booksState.batchActive,
    toggleBatchRecord,
    openBatchTargetPicker,
    openSwitcher,
    openLedgerForBook: uid => selectBookUid(uid, null, true),
    startBookCreation,
    openEditor,
    openShareSheet,
    openJoinSharedBookSheet,
    sendSharedAction,
    onSharedResult,
    handleVipRequired,
    setDraftBook,
    getDraftBookUid: () => booksState.draftBookUid,
    defaultDraftBookUid: () => booksState.activeBookUid,
    activeBookUid: () => booksState.activeBookUid,
    activeBookName: () => booksState.activeBookName,
    activeBookMeta: () => ({
      uid: booksState.activeBookUid,
      name: booksState.activeBookName,
      icon: booksState.activeBookIcon,
      totalBudgetCents: booksState.activeBookTotalBudgetCents,
      allTimeExpenseCents: booksState.activeBookAllTimeExpenseCents,
      shared: booksState.activeBookShared,
    }),
    openBookSummary: uid => window.LedgerCfoGrowth?.openBookSummary?.(uid),
    fetchBooks,
  };
  window.LedgerRecovery = {
    onResult,
    onCloudState,
    loadStatus,
    openForgotPassword,
    renderProfileRecovery,
  };
})();

window.LedgerMerchantRules = (() => {
  const GENERIC_MERCHANTS = new Set(['未填写商户', '微信支付', '微信红包', '转账', '扫二维码付款', '二维码收款']);

  function isRememberable(name) {
    const clean = String(name || '').trim();
    return !!clean && !GENERIC_MERCHANTS.has(clean);
  }

  function expenseCategoryNames() {
    if (typeof categoryOptions === 'function') {
      return [...new Set(categoryOptions('expense').map(([name]) => name))];
    }
    return [...new Set((typeof categories !== 'undefined' ? categories?.expense : []) || ['餐饮', '交通', '购物', '日用', '其他'])];
  }

  function loadRules() {
    if (!native?.merchantCategoryRules) {
      return { ok: true, rules: [] };
    }
    try {
      return JSON.parse(native.merchantCategoryRules());
    } catch (_) {
      return { ok: false, error: '商户分类规则读取失败', rules: [] };
    }
  }

  function loadBooksForRule() {
    if (!native?.ledgerBooks) return [];
    try {
      const res = JSON.parse(native.ledgerBooks(month));
      return res?.ok && Array.isArray(res.books) ? res.books : [];
    } catch (_) {
      return [];
    }
  }

  function formatRuleMetaBadges(rule, bookNameMap) {
    const badges = [];
    if (rule.matchMode === 'CONTAINS') badges.push('<span class="rule-badge is-contains">包含关键词</span>');
    else badges.push('<span class="rule-badge">精确商户</span>');
    if (Number(rule.minAmountCents || 0) > 0) badges.push(`<span class="rule-badge">满 ¥${money(rule.minAmountCents)}</span>`);
    if (Number(rule.afterHour ?? -1) >= 0) {
      const hr = String(rule.afterHour).padStart(2, '0');
      badges.push(`<span class="rule-badge">${hr}:00后</span>`);
    }
    if (rule.autoTag) badges.push(`<span class="rule-badge is-tag">#${escapeText(rule.autoTag)}</span>`);
    if (rule.autoReimburse) badges.push('<span class="rule-badge is-reimburse">自动待报销</span>');
    if (rule.targetBookUid) {
      const bName = bookNameMap[rule.targetBookUid] || '指定账本';
      badges.push(`<span class="rule-badge is-book">→ ${escapeText(bName)}</span>`);
    }
    return badges.join('');
  }

  function openRuleEditor(existing = null) {
    if (Boolean(window.LedgerThemes?.isExtended?.()) && window.ThemeTwoAutoRules?.openEditor) {
      if (typeof closeSheet === 'function' && $('sheet')?.open) closeSheet(false);
      window.ThemeTwoAutoRules.openEditor(existing);
      return;
    }
    const isEdit = !!existing;
    const names = expenseCategoryNames();
    const initialCat = existing?.category || names[0] || '其他';
    if (!names.includes(initialCat)) names.push(initialCat);
    const options = names.map(name =>
      `<option value="${escapeText(name)}"${name === initialCat ? ' selected' : ''}>${escapeText(name)}</option>`
    ).join('');
    const books = loadBooksForRule().filter(b => b.uid);
    const initialMode = existing?.matchMode === 'CONTAINS' ? 'CONTAINS' : 'EXACT';
    const initialMinAmount = Number(existing?.minAmountCents || 0) > 0 ? (Number(existing.minAmountCents) / 100).toFixed(2) : '';
    const initialHour = existing?.afterHour ?? -1;
    const initialTargetBook = existing?.targetBookUid || '';
    const bookOptions = `<option value="">保持当前账本</option>` + books.map(b =>
      `<option value="${escapeText(b.uid)}"${b.uid === initialTargetBook ? ' selected' : ''}>${escapeText(b.name)}</option>`
    ).join('');
    const hourOptions = [
      { v: -1, label: '全天任意时段' },
      { v: 21, label: '深夜 21:00 – 05:00（夜宵/加班）' },
      { v: 18, label: '晚间 18:00 后' },
      { v: 12, label: '午后 12:00 后' },
      { v: 6, label: '日间 06:00 后' },
    ];
    if (initialHour >= 0 && !hourOptions.some(o => o.v === initialHour)) {
      hourOptions.push({ v: initialHour, label: `${String(initialHour).padStart(2, '0')}:00 后` });
    }

    const content = showBackupForm(isEdit ? '编辑记账规则' : '新建记账规则', `
      <form id="merchant-rule-form" class="merchant-rule-form" data-rule-key="${escapeText(existing?.merchantKey || '')}" novalidate>
        <div class="rule-mode-switch" role="group" aria-label="匹配方式">
          <button type="button" class="rule-mode-btn" data-rule-mode="EXACT" aria-pressed="${initialMode === 'EXACT'}" ${isEdit ? 'disabled' : ''}>精确商户</button>
          <button type="button" class="rule-mode-btn" data-rule-mode="CONTAINS" aria-pressed="${initialMode === 'CONTAINS'}" ${isEdit ? 'disabled' : ''}>包含关键词</button>
        </div>
        <label for="merchant-rule-name" id="merchant-rule-name-label">${initialMode === 'CONTAINS' ? '商户包含关键词（如：瑞幸、滴滴）' : '商户名称（精确匹配微信/支付宝商户）'}</label>
        <input class="month-input" id="merchant-rule-name" type="text" maxlength="120" autocomplete="off"
          placeholder="${initialMode === 'CONTAINS' ? '输入 2 至 40 字关键词，如 滴滴、星巴克' : '例如：星巴克、山姆会员商店'}" value="${escapeText(existing?.merchantName || '')}" ${isEdit ? 'readonly' : 'required'}/>
        <label for="merchant-rule-category">自动归类为（支出分类）</label>
        <select class="month-input" id="merchant-rule-category">${options}</select>
        <label for="merchant-rule-subcategory">二级子类（选填 · 不选直入大类）</label>
        <select class="month-input" id="merchant-rule-subcategory"></select>
        <div class="rule-two-col">
          <div>
            <label for="merchant-rule-min-amount">最低触发金额（元 · 选填）</label>
            <input class="month-input" id="merchant-rule-min-amount" type="text" inputmode="decimal" maxlength="12"
              placeholder="0 表示不限" value="${escapeText(initialMinAmount)}"/>
          </div>
          <div>
            <label for="merchant-rule-after-hour">触发时段（选填）</label>
            <select class="month-input" id="merchant-rule-after-hour">
              ${hourOptions.map(h => `<option value="${h.v}"${h.v === initialHour ? ' selected' : ''}>${h.label}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="rule-two-col">
          <div>
            <label for="merchant-rule-auto-tag">自动添加 #标签（选填）</label>
            <input class="month-input" id="merchant-rule-auto-tag" type="text" maxlength="20" autocomplete="off"
              placeholder="如：夜宵、打车" value="${escapeText(existing?.autoTag || '')}"/>
          </div>
          <div>
            <label for="merchant-rule-target-book">自动归入账本（选填）</label>
            <select class="month-input" id="merchant-rule-target-book">${bookOptions}</select>
          </div>
        </div>
        <label class="merchant-rule-checkbox">
          <input type="checkbox" id="merchant-rule-auto-reimburse"${existing?.autoReimburse ? ' checked' : ''}/>
          <span>命中时自动标为待报销（同步开启预算隔离）</span>
        </label>
        <label class="merchant-rule-checkbox">
          <input type="checkbox" id="merchant-rule-apply-history" checked/>
          <span>立即按以上规则同步刷新历史匹配支出账单</span>
        </label>
        <p class="account-field-error" id="merchant-rule-error" role="alert"></p>
        <div class="sheet-actions">
          <button type="button" id="merchant-rule-cancel">取消</button>
          <button type="submit" class="primary" id="merchant-rule-submit">保存规则</button>
        </div>
      </form>
    `, 'merchant-rule-editor');

    let selectedMode = initialMode;
    const nameInput = $('merchant-rule-name');
    const nameLabel = $('merchant-rule-name-label');
    const catSelect = $('merchant-rule-category');
    const subSelect = $('merchant-rule-subcategory');
    const minAmtInput = $('merchant-rule-min-amount');
    const hourSelect = $('merchant-rule-after-hour');
    const autoTagInput = $('merchant-rule-auto-tag');
    const targetBookSelect = $('merchant-rule-target-book');
    const autoReimburseCheck = $('merchant-rule-auto-reimburse');
    const applyCheck = $('merchant-rule-apply-history');
    const errEl = $('merchant-rule-error');

    const syncRuleSubOptions = (preferredSub = '') => {
      if (!subSelect) return;
      const curParent = (catSelect?.value || '').trim();
      const subs = typeof window.subcategoriesFor === 'function' ? [...(window.subcategoriesFor(curParent, 'expense') || [])] : [];
      if (preferredSub && !subs.includes(preferredSub)) subs.push(preferredSub);
      subSelect.innerHTML = `<option value="">不选直入大类</option>` + subs.map(s =>
        `<option value="${escapeText(s)}"${s === preferredSub ? ' selected' : ''}>${escapeText(s)}</option>`
      ).join('');
    };
    syncRuleSubOptions(existing?.subCategory || '');
    if (catSelect) catSelect.onchange = () => syncRuleSubOptions('');

    if (!isEdit) {
      content.querySelectorAll('[data-rule-mode]').forEach(btn => {
        btn.onclick = () => {
          selectedMode = btn.dataset.ruleMode === 'CONTAINS' ? 'CONTAINS' : 'EXACT';
          content.querySelectorAll('[data-rule-mode]').forEach(b => {
            b.setAttribute('aria-pressed', String(b.dataset.ruleMode === selectedMode));
          });
          if (nameLabel) {
            nameLabel.textContent = selectedMode === 'CONTAINS'
              ? '商户包含关键词（如：瑞幸、滴滴）'
              : '商户名称（精确匹配微信/支付宝商户）';
          }
          if (nameInput) {
            nameInput.placeholder = selectedMode === 'CONTAINS'
              ? '输入 2 至 40 字关键词，如 滴滴、星巴克'
              : '例如：星巴克、山姆会员商店';
          }
        };
      });
    }

    $('merchant-rule-cancel').onclick = () => openSheet();
    $('merchant-rule-form').onsubmit = event => {
      event.preventDefault();
      errEl.textContent = '';
      const merchantName = (existing?.merchantName || nameInput.value || '').trim();
      if (selectedMode === 'CONTAINS') {
        if (merchantName.length < 2 || merchantName.length > 40 || merchantName.includes('#')) {
          errEl.textContent = '关键词需输入 2 至 40 个字符且不能包含 #';
          if (!isEdit) nameInput.focus();
          return;
        }
      } else if (!isRememberable(merchantName)) {
        errEl.textContent = '请输入具体的消费商户名称（不含微信支付/转账等泛称）';
        if (!isEdit) nameInput.focus();
        return;
      }
      const category = (catSelect.value || '').trim();
      if (!category) {
        errEl.textContent = '请选择目标分类';
        return;
      }
      const minText = (minAmtInput.value || '').trim();
      if (minText && !/^\d+(?:\.\d{1,2})?$/.test(minText)) {
        errEl.textContent = '最低金额格式无效（最多两位小数）';
        minAmtInput.focus();
        return;
      }
      const minAmountCents = minText ? Math.round(Number(minText) * 100) : 0;
      const afterHour = parseInt(hourSelect.value || '-1', 10);
      const autoTag = (autoTagInput.value || '').trim().replace(/^#+/, '');
      if (autoTag && /[\s#,，;；\/、#]/.test(autoTag)) {
        errEl.textContent = '自动标签不能包含空格、逗号或 # 等符号';
        autoTagInput.focus();
        return;
      }
      const targetBookUid = targetBookSelect.value || null;
      if (!native?.saveMerchantCategoryRule) {
        notify('请在 Android 应用中保存智能规则');
        return;
      }
      let res;
      try {
        res = JSON.parse(native.saveMerchantCategoryRule(JSON.stringify({
          merchantName,
          category,
          subCategory: (subSelect?.value || '').trim(),
          applyToHistory: !!applyCheck.checked,
          matchMode: selectedMode,
          targetBookUid,
          autoTag,
          autoReimburse: !!autoReimburseCheck.checked,
          minAmountCents,
          afterHour,
        })));
      } catch (_) {
        errEl.textContent = '规则保存失败，请重试';
        return;
      }
      if (!res?.ok) {
        errEl.textContent = res?.error || '规则保存失败';
        return;
      }
      refresh(true);
      const updated = Number(res.updatedCount || 0);
      notify(updated > 0 ? `规则已保存 · 同步更新 ${updated} 笔账单` : '智能自动规则已保存');
      openSheet();
    };
    if (page !== 'backup-center') requestAnimationFrame(() => (isEdit ? catSelect : nameInput)?.focus({ preventScroll: true }));
  }

  function openSheet() {
    if (Boolean(window.LedgerThemes?.isExtended?.()) && window.ThemeTwoAutoRules?.openHub) {
      if (typeof closeSheet === 'function' && $('sheet')?.open) closeSheet(false);
      if (typeof page !== 'undefined' && page && page !== 'backup-center') {
        window.ThemeTwoBackup?.ensureRulesReturn?.(page, document.activeElement?.id || '');
      }
      window.ThemeTwoAutoRules.openHub();
      return;
    }
    const data = loadRules();
    const rules = data?.ok ? (data.rules || []) : [];
    const bookNameMap = Object.fromEntries(loadBooksForRule().filter(b => b.uid).map(b => [b.uid, b.name]));
    const listHtml = rules.length ? rules.map(rule => `
      <div class="merchant-rule-row">
        <div class="merchant-rule-top">
          <strong>${escapeText(rule.merchantName)}</strong>
          <div class="merchant-rule-actions">
            <button type="button" data-edit-rule="${escapeText(rule.merchantKey)}">编辑</button>
            <button type="button" class="danger" data-delete-rule="${escapeText(rule.merchantKey)}">删除</button>
          </div>
        </div>
        <div class="merchant-rule-info">
          <div class="rule-badge-list">${formatRuleMetaBadges(rule, bookNameMap)}</div>
          <small><span>→ ${escapeText(rule.category)}${rule.subCategory ? ' · ' + escapeText(rule.subCategory) : ''}</span> · 已命中 ${Number(rule.matchingBillCount || 0)} 笔支出</small>
        </div>
      </div>
    `).join('') : (data?.ok ? '<p class="merchant-rules-empty">暂无记录</p>' : '');

    const content = showBackupForm('智能自动记账规则 2.0', `
      <div class="merchant-rules-sheet">
        <p class="sheet-copy">捕获或导入支出账单时自动匹配关键词、金额与消费时段，一次性完成分类、打标、待报销标记与分账本归类。</p>
        ${!data?.ok ? `<p class="account-field-error" role="alert">${escapeText(data?.error || '读取失败')}</p><button type="button" id="merchant-rule-retry">重试</button>` : ''}
        <button type="button" class="primary merchant-rule-add-btn" id="merchant-rule-add-btn">＋ 新建智能规则</button>
        <div class="merchant-rules-list">${listHtml}</div>
      </div>
    `, 'merchant-rules');

    $('merchant-rule-add-btn').onclick = () => openRuleEditor(null);
    if ($('merchant-rule-retry')) $('merchant-rule-retry').onclick = openSheet;
    content.querySelectorAll('[data-edit-rule]').forEach(btn => {
      btn.onclick = () => {
        const found = rules.find(item => item.merchantKey === btn.dataset.editRule);
        if (found) openRuleEditor(found);
      };
    });
    content.querySelectorAll('[data-delete-rule]').forEach(btn => {
      btn.onclick = () => {
        if (!native?.deleteMerchantCategoryRule) {
          notify('请在 Android 应用中删除规则');
          return;
        }
        const key = btn.dataset.deleteRule;
        let res;
        try {
          res = JSON.parse(native.deleteMerchantCategoryRule(key));
        } catch (_) {
          notify('删除失败，请重试');
          return;
        }
        if (!res?.ok) {
          notify(res?.error || '删除失败');
          return;
        }
        refresh(true);
        notify('已删除商户规则');
        openSheet();
      };
    });
  }

  function count() {
    const data = loadRules();
    return data?.ok && Array.isArray(data.rules) ? data.rules.length : 0;
  }

  return {
    openSheet,
    openRuleEditor,
    isRememberable,
    count,
  };
})();
