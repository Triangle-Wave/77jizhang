'use strict';

(() => {

  const suiteState = {
    sortBy: 'amount',
    lastAutoBackup: null,
    settlementBookUid: '',
    settlementBookName: '',
    settlementMonth: '',
    lastRecurringSig: '',
    recurringForceTick: 0,
    recurringData: null,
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


  // ==================== 1. SAF Auto Backup & 14-Day Offline Guard ====================
  function readAutoBackupState() {
    const bridge = nativeBridge();
    if (!bridge?.autoBackupState) return null;
    try {
      const res = JSON.parse(bridge.autoBackupState());
      if (res?.ok) {
        suiteState.lastAutoBackup = res;
        return res;
      }
      return res;
    } catch (_) {}
    return null;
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
    const state = readAutoBackupState();
    const subEl = getEl('auto-backup-row-sub');
    const pillEl = getEl('auto-backup-row-pill');
    if (!subEl || !pillEl) return;
    if (!state?.ok) {
      pillEl.hidden = true;
      subEl.textContent = state?.error || '备份状态读取失败';
      return;
    }
    const fullPage = subEl.closest('#backup-center');
    if (state.overdueReminder) {
      pillEl.hidden = false;
      pillEl.className = 'backup-status-pill';
      pillEl.textContent = '建议备份';
      subEl.textContent = fullPage ? '按日或按周备份' : state.daysSinceLastBackup != null
        ? `已 ${state.daysSinceLastBackup} 天未备份 · 建议开启定时守护`
        : '离线建议选目录开启定时本地 ZIP 备份';
    } else if (state.enabled && state.hasFolder) {
      pillEl.hidden = false;
      pillEl.className = 'backup-status-pill is-ok';
      pillEl.textContent = state.frequency === 'DAILY' ? '每日备份中' : '每周备份中';
      subEl.textContent = fullPage ? state.folderName : `${state.folderName || '已选目录'} · 最近：${formatStamp(state.lastAnyBackupAt)}`;
    } else {
      pillEl.hidden = true;
      subEl.textContent = fullPage ? '按日或按周备份' : '定时导出完整 ZIP 至本地目录 · 滚动保留最近 5 份';
    }
  }

  function renderAutoBackupSheet(data) {
    const actual = data || readAutoBackupState();
    const fullPage = !!getEl('backup-center');
    if (fullPage && !actual?.ok) {
      window.ThemeTwoBackup.error('本地自动备份', 'ops-auto-backup', actual?.error || '备份状态读取失败', () => renderAutoBackupSheet());
      return;
    }
    const state = actual || {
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

    const content = window.showBackupForm(
      '本地自动备份守护',
      `<div class="ops-auto-backup-sheet">
        ${fullPage ? '' : state.overdueReminder ? `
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
          <span>${fullPage ? '启用自动备份' : '回到应用时按频率自动检查并写入本地备份'}</span>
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
        if (!res?.ok) { getEl('ops-ab-enabled').checked = state.enabled; toast(res?.error || '配置保存失败'); }
        else {
          suiteState.lastAutoBackup = res;
          renderAutoBackupSheet(res);
          toast('自动备份设置已保存');
        }
      } catch (_) {
        getEl('ops-ab-enabled').checked = state.enabled;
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
    content.querySelectorAll('[data-ab-freq]').forEach(btn => {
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
    const center = getEl('backup-center');
    if (center?.classList.contains('mobile-active')) {
      if (center.dataset.step === 'ops-auto-backup') renderAutoBackupSheet(next);
      else if (center.dataset.step === 'backup-tools') decorateBackupToolsSheet();
      return;
    }
    const sheet = getEl('sheet');
    if (sheet?.open) {
      if (sheet.dataset.sheetVariant === 'ops-auto-backup') renderAutoBackupSheet(next);
      else decorateBackupToolsSheet();
    }
  }

  // ==================== 2. Shared Book AA Settlement & Split Members ====================
  function openSharedSettlementSheet(bookUid, bookName, targetMonth = '') {
    if (Boolean(window.LedgerThemes?.isExtended?.()) && window.ThemeTwoSharedAA && getEl('shared-aa')) {
      window.closeSheet?.(false);
      window.ThemeTwoSharedAA.open({ bookUid, month: targetMonth, tab: 'bills' });
      return;
    }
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
      const isT2 = Boolean(window.LedgerThemes?.isExtended?.());
      ctx.fillStyle = isT2 ? '#FFFBF7' : '#F7F1E7';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = isT2 ? '#FFE4DE' : '#DFCDB8';
      ctx.lineWidth = 3;
      ctx.strokeRect(48, 48, W - 96, H - 96);

      ctx.fillStyle = isT2 ? '#EA5E44' : '#8F341D';
      ctx.font = `700 30px ${FONT}`;
      ctx.fillText('77记账 · SHARED AA SETTLEMENT', 96, 128);
      ctx.fillStyle = isT2 ? '#221B18' : '#261A13';
      ctx.font = `800 54px ${FONT}`;
      ctx.fillText(`${data.bookName || '共享账本'} 结清清单`, 96, 198);
      ctx.fillStyle = isT2 ? '#5E534D' : '#4E3D30';
      ctx.font = `600 32px ${FONT}`;
      ctx.fillText(`${data.month ? `${data.month} 月度` : '累计全期'} · ${Number(data.billCount || 0)} 笔 · 共 ¥${fmtMoney(data.totalExpenseCents)}`, 96, 252);

      let y = 326;
      const transfers = Array.isArray(data.transfers) ? data.transfers : [];
      ctx.fillStyle = isT2 ? '#221B18' : '#261A13';
      ctx.font = `700 34px ${FONT}`;
      ctx.fillText('最少转账结清方案', 96, y);
      y += 32;
      if (!transfers.length) {
        ctx.fillStyle = isT2 ? '#237855' : '#1B7856';
        ctx.font = `700 34px ${FONT}`;
        ctx.fillText('成员收支已全部平账，无需转账', 96, y + 40);
        y += 100;
      } else {
        transfers.slice(0, 6).forEach(t => {
          ctx.fillStyle = isT2 ? '#FFFFFF' : '#FFFDF9';
          ctx.fillRect(96, y, W - 192, 90);
          ctx.strokeStyle = isT2 ? '#F2EAE5' : '#E5D5C1';
          ctx.lineWidth = 2;
          ctx.strokeRect(96, y, W - 192, 90);
          ctx.fillStyle = isT2 ? '#221B18' : '#261A13';
          ctx.font = `700 34px ${FONT}`;
          ctx.fillText(`@${t.fromMember}  →  @${t.toMember}`, 128, y + 56);
          ctx.fillStyle = isT2 ? '#EA5E44' : '#C94A32';
          ctx.textAlign = 'right';
          ctx.fillText(`¥${fmtMoney(t.amountCents)}`, W - 128, y + 56);
          ctx.textAlign = 'left';
          y += 106;
        });
      }

      if (!concise) {
        y += 28;
        ctx.fillStyle = isT2 ? '#221B18' : '#261A13';
        ctx.font = `700 34px ${FONT}`;
        ctx.fillText('成员垫付与分摊核算', 96, y);
        y += 32;
        (data.balances || []).slice(0, 5).forEach(b => {
          const net = Number(b.netCents || 0);
          ctx.fillStyle = isT2 ? '#FFFFFF' : '#FFFDF9';
          ctx.fillRect(96, y, W - 192, 78);
          ctx.strokeStyle = isT2 ? '#F2EAE5' : '#EFE3D3';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(96, y, W - 192, 78);
          ctx.fillStyle = isT2 ? '#221B18' : '#33251B';
          ctx.font = `600 31px ${FONT}`;
          ctx.fillText(`@${b.member}  垫付 ¥${fmtMoney(b.paidCents)} / 应摊 ¥${fmtMoney(b.shouldPayCents)}`, 122, y + 49);
          ctx.textAlign = 'right';
          ctx.font = `700 31px ${FONT}`;
          ctx.fillStyle = net >= 0 ? (isT2 ? '#237855' : '#2B7A5E') : (isT2 ? '#EA5E44' : '#C94A32');
          ctx.fillText(net >= 0 ? `+¥${fmtMoney(net)}` : `-¥${fmtMoney(-net)}`, W - 122, y + 49);
          ctx.textAlign = 'left';
          y += 92;
        });
      }

      ctx.fillStyle = isT2 ? '#8C8079' : '#5C4A3B';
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
    if (Boolean(window.LedgerThemes?.isExtended?.())) {
      if (card) card.hidden = true;
      return;
    }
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

  // ==================== 3. Stats Habit Insights, Brand Ranking & Tuning ====================
  function normalizeFallbackBrandName(raw) {
    let cur = String(raw || '').trim().replace(/\s+/g, ' ');
    if (!cur) return '未命名商户';
    const channels = ['美团外卖', '美团团购', '美团买菜', '美团闪购', '美团', '饿了么星选', '饿了么', '淘宝闪购', '淘宝', '京东到家', '京东秒送', '京东', '支付宝', '微信支付', '微信', '大众点评', '抖音生活服务', '抖音', '云闪付', '收钱吧'];
    for (let pass = 0; pass < 2; pass++) {
      const hit = channels.find(p => cur.startsWith(p) && cur.length > p.length && /[-—–·•:：|/\s]/.test(cur[p.length]));
      if (!hit) break;
      const rest = cur.slice(hit.length).replace(/^[-—–·•:：|/\s]+/, '').trim();
      if (rest.length >= 2 && !['外卖', '外卖订单', '订单', '消费', '收款', '付款'].includes(rest)) cur = rest;
      else { cur = hit; break; }
    }
    cur = cur.replace(/\s*(?:\(([^()]{1,36})\)|（([^（）]{1,36})）|\[([^\[\]]{1,36})\])\s*$/, (full, g1, g2, g3) => {
      const inner = (g1 || g2 || g3 || '').trim();
      return /(?:店|分店|总店|支行|餐厅|校区|广场|大厦|科技园|中心|路|街|号|楼|区|站)/.test(inner) ? '' : full;
    }).trim();
    const lower = cur.toLowerCase();
    if (lower.startsWith('luckin') || cur.startsWith('瑞幸')) return '瑞幸咖啡';
    if (lower.startsWith('starbucks') || cur.startsWith('星巴克')) return '星巴克';
    if (lower.startsWith('霸王茶姬') || lower.startsWith('chagee')) return '霸王茶姬';
    if (lower.startsWith('麦当劳') || lower.startsWith('mcdonald')) return '麦当劳';
    if (lower.startsWith('肯德基') || lower === 'kfc') return '肯德基';
    return cur || '未命名商户';
  }

  function currentStatsPeriodAndDirection() {
    const yearVal = window.ThemeTwoStats?.year?.();
    const mText = String(getEl('stats-month')?.textContent || '').trim();
    const isYearUi = document.querySelector('#stats [data-stats-period="year"]')?.getAttribute('aria-pressed') === 'true'
      || getEl('stats-data')?.dataset.period === 'year';
    let period = '';
    if (yearVal && /^\d{4}$/.test(String(yearVal))) {
      period = String(yearVal);
    } else if (/^\d{4}年?$/.test(mText) || isYearUi) {
      const yMatch = mText.match(/(\d{4})/);
      period = yMatch ? yMatch[1] : String((typeof month === 'string' && month.slice(0, 4)) || new Date().getFullYear());
    } else {
      const ym = mText.match(/(\d{4})年(\d{1,2})月/);
      if (ym) period = `${ym[1]}-${ym[2].padStart(2, '0')}`;
      else period = typeof month === 'string' && month ? month : new Date().toISOString().slice(0, 7);
    }
    const rawDir = String(getEl('stats')?.dataset.direction || 'expense').toUpperCase();
    const dir = rawDir === 'INCOME' ? 'INCOME' : 'EXPENSE';
    return { period, direction: dir, rawDirection: rawDir };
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
      const rawM = String(r.merchant || '').trim() || '未命名商户';
      const brandName = normalizeFallbackBrandName(rawM);
      const key = brandName.toLowerCase();
      const amt = Number(r.amountCents);
      totalAmountCents += amt;
      const item = buckets.get(key) || { brandKey: key, merchantName: brandName, category: r.category || '其他', amountCents: 0, count: 0, variantsMap: new Map() };
      item.amountCents += amt;
      item.count += 1;
      const vKey = rawM.toLowerCase();
      const v = item.variantsMap.get(vKey) || { rawMerchant: rawM, sourceKey: vKey, count: 0, amountCents: 0, isOverridden: false, overrideMode: null };
      v.count += 1;
      v.amountCents += amt;
      item.variantsMap.set(vKey, v);
      buckets.set(key, item);
    }
    const ranked = [...buckets.values()].map(item => {
      const avg = Math.floor(item.amountCents / item.count);
      const sharePct = totalAmountCents > 0 ? Math.round((item.amountCents * 1000) / totalAmountCents) / 10 : 0;
      const variants = [...item.variantsMap.values()].sort((a, b) => b.amountCents - a.amountCents);
      return {
        brandKey: item.brandKey,
        merchantName: item.merchantName,
        category: item.category,
        amountCents: item.amountCents,
        count: item.count,
        avgCents: avg,
        sharePct,
        isLatteFactor: direction === 'EXPENSE' && item.count >= 5 && avg > 0 && avg <= 5000,
        variantCount: variants.length,
        variants,
      };
    }).sort((a, b) => sortBy === 'count' ? (b.count - a.count || b.amountCents - a.amountCents) : (b.amountCents - a.amountCents || b.count - a.count));
    return { ok: true, items: ranked.slice(0, 8), zeroSpendDays: 0, elapsedDays: 0, totalAmountCents };
  }

  function computeFallbackHabitInsights(period) {
    const list = typeof records !== 'undefined' && Array.isArray(records) ? records : [];
    const cur = list.filter(r => {
      if (!r || r.state !== 'POSTED' || r.direction !== 'EXPENSE' || Number(r.amountCents || 0) <= 0) return false;
      if (r.reimburseStatus === 'REIMBURSED') return false;
      const d = new Date(Number(r.occurredAt || 0));
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      return period.length === 4 ? ym.slice(0, 4) === period : ym === period;
    });
    if (cur.length < 5) return { ok: true, items: [] };
    const byBrand = new Map();
    for (const r of cur) {
      const brand = normalizeFallbackBrandName(r.merchant);
      const bucket = byBrand.get(brand) || { brand, rows: [], sum: 0 };
      bucket.rows.push(r);
      bucket.sum += Number(r.amountCents);
      byBrand.set(brand, bucket);
    }
    const latte = [...byBrand.values()].filter(b => b.rows.length >= (period.length === 4 ? 12 : 4) && (b.sum / b.rows.length) <= 5000 && b.sum >= 8000);
    const items = [];
    if (latte.length) {
      latte.sort((a, b) => b.sum - a.sum);
      const top = latte[0];
      const total = latte.reduce((s, b) => s + b.sum, 0);
      const cnt = latte.reduce((s, b) => s + b.rows.length, 0);
      items.push({
        id: 'latte_crusher',
        kind: 'LATTE_CRUSHER',
        tone: 'butter',
        badge: '高频碎钞机',
        title: `「${top.brand}」高频小额 ${top.rows.length} 笔`,
        summary: `本期在「${top.brand}」等小额常客店共消费 ${cnt} 笔，累计 ¥${fmtMoney(total)}。`,
        metricLabel: `¥${fmtMoney(total)}`,
        records: latte.flatMap(b => b.rows).slice(0, 30),
      });
    }
    return { ok: true, items };
  }

  function openHabitInsightSheet(item) {
    if (!item || typeof window.showSheet !== 'function') return;
    const rows = Array.isArray(item.records) ? item.records : [];
    window.showSheet(
      item.title || '消费体检明细',
      `<div class="brand-detail-sheet">
        <div class="brand-section-box">
          <p class="stats-habit-summary">${esc(item.summary || '')}</p>
        </div>
        <div class="brand-section-box">
          <h4>相关账单（${rows.length} 笔）</h4>
          <div class="brand-bills-list">
            ${rows.map(r => `
              <button type="button" class="brand-bill-row" data-insight-record="${Number(r.id)}">
                <span class="brand-bill-copy">
                  <strong>${esc(r.merchant || '未命名商户')}</strong>
                  <small>${esc(r.category || '其他')} · ${esc(formatStamp(r.occurredAt))}</small>
                </span>
                <span class="brand-bill-amt">¥${fmtMoney(r.amountCents)}</span>
              </button>`).join('') || '<p class="empty-state">暂无对应明细</p>'}
          </div>
        </div>
      </div>`,
      'habit-insight-detail',
    );
    getEl('sheet-content')?.querySelectorAll('[data-insight-record]').forEach(btn => {
      btn.onclick = () => {
        const rid = Number(btn.dataset.insightRecord);
        if (!rid) return;
        window.closeSheet?.(false);
        window.openRecord?.(rid);
      };
    });
  }

  function renderStatsInsights() {
    const statsScreen = getEl('stats');
    if (!statsScreen || !statsScreen.classList.contains('mobile-active')) return;
    const isThemeTwo = Boolean(window.LedgerThemes?.isExtended?.());
    if (isThemeTwo) {
      getEl('stats-habit-insights-card')?.remove();
      return;
    }
    const host = getEl('stats-paper');
    if (!host) return;

    const { period, rawDirection } = currentStatsPeriodAndDirection();
    let card = getEl('stats-habit-insights-card');
    const isMonthly = /^\d{4}-\d{2}$/.test(period);
    if (rawDirection === 'INCOME' || !isMonthly) {
      if (card) card.remove();
      return;
    }

    let res = null;
    if (nativeBridge()?.habitFingerprints) {
      try {
        res = JSON.parse(nativeBridge().habitFingerprints(JSON.stringify({ month: period })));
      } catch (_) {}
    }
    const items = res?.ok && Array.isArray(res.items)
      ? res.items
      : (window.AskLedgerUI?.computeFallbackHabitFingerprints?.(period) || []);
    if (!items.length) {
      if (card) card.remove();
      return;
    }

    if (!card || card.parentElement !== host) {
      card?.remove();
      card = document.createElement('section');
      card.id = 'stats-habit-insights-card';
      card.className = 'stats-habit-card';
      card.setAttribute('aria-label', '消费习惯微洞察');
      const merchantsCard = getEl('stats-merchants-card');
      if (merchantsCard && merchantsCard.parentElement === host) merchantsCard.before(card);
      else host.appendChild(card);
    }

    card.innerHTML = `
      <div class="stats-habit-head">
        <h3>消费习惯微洞察</h3>
        <small>看见生活节律 · 点按查明细</small>
      </div>
      <div class="stats-habit-list">
        ${items.map((item, idx) => `
          <button type="button" class="stats-habit-row" data-habit-idx="${idx}">
            <div class="stats-habit-top">
              <span class="stats-habit-badge is-${esc(item.tone || 'butter')}">${esc(item.badge || '微洞察')}</span>
              <span class="stats-habit-metric">${esc(item.metricLabel || '')} <span aria-hidden="true">›</span></span>
            </div>
            <strong class="stats-habit-title">${esc(item.title)}</strong>
            <p class="stats-habit-summary">${esc(item.summary)}</p>
          </button>`).join('')}
      </div>`;

    card.querySelectorAll('[data-habit-idx]').forEach(btn => {
      btn.onclick = () => {
        const hit = items[Number(btn.dataset.habitIdx)];
        if (!hit) return;
        if (typeof window.AskLedgerUI?.openFromFingerprint === 'function') {
          window.AskLedgerUI.openFromFingerprint(hit);
        } else {
          openHabitInsightSheet(hit);
        }
      };
    });
  }

  function jumpToLedgerMerchantSearch(query) {
    if (!query) return;
    window.closeSheet?.(false);
    if (typeof window.go === 'function') window.go('ledger');
    setTimeout(() => {
      const form = getEl('ledger-search-form');
      const toggle = getEl('search-toggle');
      const input = getEl('ledger-search');
      if (form && form.hidden && toggle) toggle.click();
      if (input) {
        input.value = query;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }, 40);
  }

  function openMerchantBrandSheet(item, period, direction) {
    if (!item || typeof window.showSheet !== 'function') return;
    const bridge = nativeBridge();
    let detail = null;
    if (bridge?.brandMerchantDetails && item.brandKey) {
      try {
        detail = JSON.parse(bridge.brandMerchantDetails(JSON.stringify({
          period,
          direction,
          brandKey: item.brandKey,
          limit: 60,
        })));
      } catch (_) {}
    }
    if (!detail?.ok) {
      const list = typeof records !== 'undefined' && Array.isArray(records) ? records : [];
      const matchedRows = list.filter(r =>
        r && r.state === 'POSTED' && r.direction === direction &&
        normalizeFallbackBrandName(r.merchant).toLowerCase() === String(item.brandKey || item.merchantName).toLowerCase()
      );
      detail = {
        ok: true,
        brandKey: item.brandKey || item.merchantName.toLowerCase(),
        brandName: item.merchantName,
        isSplitBrand: String(item.brandKey || '').startsWith('split:'),
        totalAmountCents: item.amountCents,
        count: item.count,
        avgCents: item.avgCents,
        variants: Array.isArray(item.variants) ? item.variants : [],
        records: matchedRows.slice(0, 60),
      };
    }

    const variants = Array.isArray(detail.variants) ? detail.variants : [];
    const bills = Array.isArray(detail.records) ? detail.records : [];
    const renameSource = variants.length === 1 ? (variants[0].rawMerchant || detail.brandName) : detail.brandName;

    window.showSheet(
      `${detail.brandName} · 品牌聚合明细`,
      `<div class="brand-detail-sheet">
        <div class="brand-summary-kpis">
          <div class="brand-summary-kpi"><small>本期总额</small><strong>¥${fmtMoney(detail.totalAmountCents)}</strong></div>
          <div class="brand-summary-kpi"><small>消费笔数</small><strong>${Number(detail.count || 0)} 笔</strong></div>
          <div class="brand-summary-kpi"><small>单笔均价</small><strong>¥${fmtMoney(detail.avgCents)}</strong></div>
        </div>
        <div class="brand-section-box">
          <h4>品牌名称微调（不改动原账单凭证）</h4>
          <div class="ops-batch-row">
            <input type="text" id="brand-rename-input" class="month-input" maxlength="40" value="${esc(detail.brandName)}" placeholder="输入统一展示品牌名"/>
            <button type="button" class="primary" id="brand-rename-save">保存品牌名</button>
          </div>
        </div>
        ${variants.length ? `
          <div class="brand-section-box">
            <h4>已归并门店 / 原始收款方（${variants.length} 个）</h4>
            <div class="brand-variant-list">
              ${variants.map((v, idx) => `
                <div class="brand-variant-row">
                  <div class="brand-variant-copy">
                    <strong>${esc(v.rawMerchant)}</strong>
                    <small>${v.count} 笔 · ¥${fmtMoney(v.amountCents)}${v.overrideMode === 'SPLIT' ? ' · 已拆出独立' : ''}</small>
                  </div>
                  ${variants.length > 1 || v.isOverridden ? `
                    <button type="button" class="brand-split-btn" data-variant-idx="${idx}">
                      ${v.isOverridden ? '恢复自动归并' : '拆出独立'}
                    </button>` : ''}
                </div>`).join('')}
            </div>
          </div>` : ''}
        <div class="brand-section-box">
          <h4>关联账单明细（${bills.length} 笔）</h4>
          <div class="brand-bills-list">
            ${bills.map(r => `
              <button type="button" class="brand-bill-row" data-brand-record="${Number(r.id)}">
                <span class="brand-bill-copy">
                  <strong>${esc(r.merchant || '未命名商户')}</strong>
                  <small>${esc(r.category || '其他')} · ${esc(formatStamp(r.occurredAt))}</small>
                </span>
                <span class="brand-bill-amt">¥${fmtMoney(r.amountCents)}</span>
              </button>`).join('') || '<p class="empty-state">暂无明细</p>'}
          </div>
        </div>
        <div class="sheet-actions">
          <button type="button" onclick="closeSheet()">关闭</button>
          <button type="button" id="brand-search-ledger">在账本搜索</button>
        </div>
      </div>`,
      'merchant-brand-detail',
    );

    const renameBtn = getEl('brand-rename-save');
    if (renameBtn) {
      renameBtn.onclick = () => {
        const nextName = String(getEl('brand-rename-input')?.value || '').trim();
        if (!nextName) { toast('请输入品牌名称'); return; }
        if (!bridge?.saveMerchantBrandOverride) { toast('请在 Android 应用中保存品牌微调'); return; }
        const res = JSON.parse(bridge.saveMerchantBrandOverride(JSON.stringify({
          sourceRaw: renameSource,
          mode: 'ALIAS',
          targetBrand: nextName,
        })));
        if (!res?.ok) { toast(res?.error || '保存失败'); return; }
        toast(`已归并展示为「${nextName}」`);
        renderStatsInsights();
        renderStatsMerchants();
        openMerchantBrandSheet({ ...item, brandKey: nextName.toLowerCase(), merchantName: nextName }, period, direction);
      };
    }

    getEl('sheet-content')?.querySelectorAll('[data-variant-idx]').forEach(btn => {
      btn.onclick = () => {
        const v = variants[Number(btn.dataset.variantIdx)];
        if (!v) return;
        if (!bridge?.saveMerchantBrandOverride) { toast('请在 Android 应用中调整归并规则'); return; }
        const nextMode = v.isOverridden ? 'RESET' : 'SPLIT';
        const res = JSON.parse(bridge.saveMerchantBrandOverride(JSON.stringify({
          sourceRaw: v.rawMerchant,
          mode: nextMode,
          targetBrand: v.rawMerchant,
        })));
        if (!res?.ok) { toast(res?.error || '调整失败'); return; }
        toast(nextMode === 'SPLIT' ? `已将「${v.rawMerchant}」拆出独立统计` : '已恢复自动归并');
        window.closeSheet?.(false);
        renderStatsInsights();
        renderStatsMerchants();
      };
    });

    getEl('sheet-content')?.querySelectorAll('[data-brand-record]').forEach(btn => {
      btn.onclick = () => {
        const rid = Number(btn.dataset.brandRecord);
        if (!rid) return;
        window.closeSheet?.(false);
        window.openRecord?.(rid);
      };
    });

    getEl('brand-search-ledger')?.addEventListener('click', () => jumpToLedgerMerchantSearch(detail.brandName));
  }

  function renderStatsMerchants() {
    const statsScreen = getEl('stats');
    if (!statsScreen || !statsScreen.classList.contains('mobile-active')) return;
    const isThemeTwo = Boolean(window.LedgerThemes?.isExtended?.());
    if (isThemeTwo && getEl('stats-rank-tabs')) {
      getEl('stats-merchants-card')?.remove();
      return;
    }
    const host = isThemeTwo ? getEl('stats-data') : getEl('stats-paper');
    if (!host) return;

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
    const MERCH_PREF_KEY = 'ledger.stats.merchants.collapsed';
    let merchCollapsed = false;
    try { merchCollapsed = localStorage.getItem(MERCH_PREF_KEY) === '1'; } catch (_) {}
    card.classList.toggle('stats-card-collapsed', merchCollapsed);

    card.innerHTML = `
      <div class="stats-merchants-head">
        <div class="stats-merchants-title">
          <h3>常去商户榜</h3>
          ${zeroBadge}
        </div>
        <button type="button" class="stats-collapse-toggle" data-stats-merchants-toggle aria-expanded="${String(!merchCollapsed)}">${merchCollapsed ? '展开 ▾' : '收起 ▴'}</button>
      </div>
      ${merchCollapsed
        ? `<p class="stats-collapsed-summary">${items.length ? `已收录 ${items.length} 个常去商户 · 点击展开明细` : '当前周期暂无商户消费记录'}</p>`
        : `<div class="stats-merchants-toolbar">
            <div class="stats-merchants-sort" role="group" aria-label="排序方式">
              <button type="button" data-merchant-sort="amount" aria-pressed="${suiteState.sortBy === 'amount'}">按金额</button>
              <button type="button" data-merchant-sort="count" aria-pressed="${suiteState.sortBy === 'count'}">按次数</button>
            </div>
          </div>
          <div class="stats-merchants-list">
            ${items.length ? items.map((item, idx) => {
              const val = suiteState.sortBy === 'count' ? item.count : item.amountCents;
              const pct = maxVal > 0 ? Math.max(6, Math.round((val * 100) / maxVal)) : 0;
              const mergeBadge = Number(item.variantCount || 1) > 1
                ? `<span class="stats-brand-merge-badge">含 ${Number(item.variantCount)} 家分店</span>`
                : '';
              return `<button type="button" class="stats-merchant-row" data-jump-merchant="${esc(item.merchantName)}" data-merchant-idx="${idx}">
                <div class="stats-merchant-top">
                  <span class="stats-merchant-name-wrap">
                    <strong>${esc(item.merchantName)}</strong>
                    ${mergeBadge}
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
          </div>`}
    `;

    card.querySelector('[data-stats-merchants-toggle]')?.addEventListener('click', () => {
      try { localStorage.setItem(MERCH_PREF_KEY, merchCollapsed ? '0' : '1'); } catch (_) {}
      renderStatsMerchants();
    });
    card.querySelectorAll('[data-merchant-sort]').forEach(btn => {
      btn.onclick = () => {
        suiteState.sortBy = btn.dataset.merchantSort === 'count' ? 'count' : 'amount';
        renderStatsMerchants();
      };
    });
    card.querySelectorAll('[data-merchant-idx]').forEach(btn => {
      btn.onclick = () => {
        const hit = items[Number(btn.dataset.merchantIdx)];
        if (hit) openMerchantBrandSheet(hit, period, direction);
      };
    });
  }

  // ==================== 4. Recurring Auto-Booking Banner ====================
  function openRecurringAdjustSheet(item) {
    if (!item || typeof window.showSheet !== 'function') return;
    const isIncome = item.planDirection === 'INCOME';
    const defaultYuan = (Number(item.expectedCents || 0) / 100).toFixed(2).replace(/\.00$/, '');
    window.showSheet(
      `${item.name} · 调整实${isIncome ? '收' : '付'}金额`,
      `<form id="recurring-adjust-form" class="ops-batch-section" novalidate>
        <p class="sheet-copy">${esc(item.effectiveDue)} 到期 · 原定 ¥${fmtMoney(item.expectedCents)}（不修改资产账户余额）</p>
        <input type="text" id="recurring-adjust-amount" class="month-input" inputmode="decimal" maxlength="14" value="${esc(defaultYuan)}" required/>
        <div class="sheet-actions">
          <button type="button" onclick="closeSheet()">取消</button>
          <button type="submit" class="primary">确认入账</button>
        </div>
      </form>`,
      'recurring-adjust',
    );
    const form = getEl('recurring-adjust-form');
    if (form) {
      form.onsubmit = event => {
        event.preventDefault();
        const raw = String(getEl('recurring-adjust-amount')?.value || '').trim().replace(/,/g, '');
        const val = Number(raw);
        const cents = Number.isFinite(val) ? Math.round(val * 100) : 0;
        if (cents <= 0) { toast('请输入大于 0 的金额'); return; }
        const res = JSON.parse(nativeBridge().resolveRecurringItem(JSON.stringify({
          action: 'confirm',
          planId: item.planId,
          period: item.period,
          amountCents: cents,
        })));
        if (!res?.ok) { toast(res?.error || '入账失败'); return; }
        window.closeSheet?.(false);
        suiteState.recurringForceTick += 1;
        window.refresh?.();
        syncRecurringBanner(true);
        toast('已记入账单');
      };
    }
  }

  function buildRecurringBannerHtml(data) {
    const pending = Array.isArray(data?.pendingItems) ? data.pendingItems : [];
    const notices = Array.isArray(data?.autoPostedNotices) ? data.autoPostedNotices : [];
    if (!pending.length && !notices.length) return '';

    const pendingHtml = pending.slice(0, 3).map((item, idx) => {
      const isIncome = item.planDirection === 'INCOME';
      const shiftHint = item.shifted ? `（原 ${esc(item.scheduledDue)} 顺延）` : '';
      return `
        <div class="recurring-banner-card">
          <div class="recurring-banner-top">
            <div class="recurring-banner-copy">
              <strong>${isIncome ? '固定收入待确认' : '固定支出待确认'} · ${esc(item.name)}</strong>
              <small>${esc(item.effectiveDue)}${shiftHint} · ${esc(item.billCategory || '')}${item.accountName ? ' · ' + esc(item.accountName) : ''}</small>
            </div>
            <span class="recurring-banner-amt${isIncome ? ' is-income' : ''}">${isIncome ? '+' : ''}¥${fmtMoney(item.expectedCents)}</span>
          </div>
          <div class="recurring-banner-actions">
            <button type="button" class="recurring-btn-confirm" data-rec-confirm="${idx}">${isIncome ? '确认入账' : '确认记一笔'}</button>
            <button type="button" class="recurring-btn-adjust" data-rec-adjust="${idx}">改额</button>
            <button type="button" class="recurring-btn-skip" data-rec-skip="${idx}">跳过本期</button>
          </div>
        </div>`;
    }).join('');

    const noticesHtml = notices.slice(0, 2).map((n, idx) => {
      const isIncome = n.planDirection === 'INCOME';
      return `
        <div class="recurring-auto-notice" role="status">
          <span>已自动入账「${esc(n.name)}」${isIncome ? '+' : ''}¥${fmtMoney(n.actualCents || n.expectedCents)}</span>
          <span class="recurring-notice-actions">
            <button type="button" data-rec-undo="${idx}">撤销</button>
            <button type="button" data-rec-dismiss="${idx}">知道了</button>
          </span>
        </div>`;
    }).join('');

    return `${noticesHtml}${pendingHtml}`;
  }

  function syncRecurringBanner(force = false) {
    const bridge = nativeBridge();
    if (!bridge?.recurringBannerOverview) return;
    const homeActive = Boolean(getEl('home')?.classList.contains('mobile-active'));
    const ledgerActive = Boolean(getEl('ledger')?.classList.contains('mobile-active'));
    if (!homeActive && !ledgerActive) return;

    const bookUid = (typeof ledgerView !== 'undefined' && ledgerView?.summary?.activeBookUid) || '';
    const rev = (typeof dataRevision !== 'undefined' ? dataRevision : '') || '';
    const m = (typeof month !== 'undefined' ? month : '') || '';
    const sig = `${rev}|${m}|${bookUid}|${suiteState.recurringForceTick}`;

    if (force || sig !== suiteState.lastRecurringSig || !suiteState.recurringData) {
      try {
        const res = JSON.parse(bridge.recurringBannerOverview());
        if (res?.ok) {
          suiteState.recurringData = res;
          suiteState.lastRecurringSig = sig;
        }
      } catch (_) {
        return;
      }
    }

    const html = buildRecurringBannerHtml(suiteState.recurringData);
    const mountOn = (id, anchorParent, insertFn) => {
      let box = getEl(id);
      if (!html || !anchorParent) {
        if (box) box.remove();
        return;
      }
      if (!box || box.parentElement !== anchorParent) {
        box?.remove();
        box = document.createElement('div');
        box.id = id;
        box.className = 'recurring-auto-banner';
        box.setAttribute('aria-label', '周期固定收支自动入账提示');
        insertFn(box);
      }
      if (box._lastHtml !== html) {
        box.innerHTML = html;
        box._lastHtml = html;
      }
      const pending = suiteState.recurringData?.pendingItems || [];
      const notices = suiteState.recurringData?.autoPostedNotices || [];
      box.querySelectorAll('[data-rec-confirm]').forEach(btn => {
        btn.onclick = () => {
          const item = pending[Number(btn.dataset.recConfirm)];
          if (!item) return;
          const res = JSON.parse(bridge.resolveRecurringItem(JSON.stringify({
            action: 'confirm',
            planId: item.planId,
            period: item.period,
            amountCents: item.expectedCents,
          })));
          if (!res?.ok) { toast(res?.error || '入账失败'); return; }
          suiteState.recurringForceTick += 1;
          window.refresh?.();
          syncRecurringBanner(true);
          toast(`已记入「${item.name}」`);
        };
      });
      box.querySelectorAll('[data-rec-adjust]').forEach(btn => {
        btn.onclick = () => {
          const item = pending[Number(btn.dataset.recAdjust)];
          if (item) openRecurringAdjustSheet(item);
        };
      });
      box.querySelectorAll('[data-rec-skip]').forEach(btn => {
        btn.onclick = () => {
          const item = pending[Number(btn.dataset.recSkip)];
          if (!item) return;
          const res = JSON.parse(bridge.resolveRecurringItem(JSON.stringify({
            action: 'skip',
            planId: item.planId,
            period: item.period,
          })));
          if (res?.ok) {
            suiteState.recurringForceTick += 1;
            syncRecurringBanner(true);
            toast('已跳过本期');
          }
        };
      });
      box.querySelectorAll('[data-rec-undo]').forEach(btn => {
        btn.onclick = () => {
          const item = notices[Number(btn.dataset.recUndo)];
          if (!item) return;
          const res = JSON.parse(bridge.resolveRecurringItem(JSON.stringify({
            action: 'undo',
            planId: item.planId,
            period: item.period,
          })));
          if (res?.ok) {
            suiteState.recurringForceTick += 1;
            window.refresh?.();
            syncRecurringBanner(true);
            toast(`已撤销「${item.name}」自动入账`);
          }
        };
      });
      box.querySelectorAll('[data-rec-dismiss]').forEach(btn => {
        btn.onclick = () => {
          const item = notices[Number(btn.dataset.recDismiss)];
          if (!item) return;
          bridge.resolveRecurringItem(JSON.stringify({
            action: 'dismiss_notice',
            planId: item.planId,
            period: item.period,
          }));
          suiteState.recurringForceTick += 1;
          syncRecurringBanner(true);
        };
      });
    };

    if (homeActive) {
      const hubBody = document.querySelector('#home .hub-body');
      const hubTasks = getEl('hub-tasks');
      const budgetDetails = getEl('budget-details');
      if (hubBody) {
        mountOn('home-recurring-banner', hubBody, box => hubTasks ? hubTasks.before(box) : hubBody.prepend(box));
      } else if (budgetDetails) {
        mountOn('home-recurring-banner', budgetDetails, box => budgetDetails.prepend(box));
      }
    }
    if (ledgerActive) {
      const ledgerPaper = document.querySelector('#ledger .ledger-paper');
      const batchStrip = getEl('ledger-batch-strip');
      const entriesEl = getEl('entries');
      if (ledgerPaper) {
        mountOn('ledger-recurring-banner', ledgerPaper, box => {
          if (batchStrip) batchStrip.before(box);
          else if (entriesEl) entriesEl.before(box);
          else ledgerPaper.prepend(box);
        });
      }
    }
  }

  function loadExtraPaymentApps() {
    if (nativeBridge()?.extraPaymentApplications) {
      try {
        const res = JSON.parse(nativeBridge().extraPaymentApplications());
        if (res?.ok && Array.isArray(res.applications)) return res.applications;
      } catch (_) {}
    }
    const baseApps = typeof automatic !== 'undefined' && Array.isArray(automatic?.applications) ? automatic.applications : [];
    const enabled = Boolean(typeof automatic !== 'undefined' && automatic?.enabled);
    return baseApps
      .filter(a => a.packageName !== 'com.tencent.mm' && a.packageName !== 'com.eg.android.AlipayGphone')
      .map(a => ({
        packageName: a.packageName,
        label: a.label,
        installed: Boolean(a.installed),
        enabled: enabled && Boolean(a.selected),
      }));
  }

  function openExtraPaymentAppsSheet() {
    if (typeof window.showSheet !== 'function') return;
    const apps = loadExtraPaymentApps();
    const rows = apps.map(item => `
      <div class="ops-extra-app-row">
        <div class="ops-extra-app-copy">
          <strong>${esc(item.label)}支付自动识别</strong>
          <small>${item.installed ? (item.enabled ? '已开启 · 停留成功页自动识别' : '已安装 · 默认关闭') : '设备未安装此应用'}</small>
        </div>
        <button type="button" class="switch" role="switch"
          aria-checked="${item.enabled ? 'true' : 'false'}"
          aria-label="${esc(item.label)}支付自动识别"
          data-extra-payment-app="${esc(item.packageName)}"
          ${(!item.installed && !item.enabled) ? 'disabled' : ''}></button>
      </div>
    `).join('');
    window.showSheet('扩展支付与电商渠道', `
      <div class="ops-extra-apps-sheet">
        <p class="sheet-copy">覆盖淘宝、云闪付、京东、美团、拼多多与抖音支付成功页（需保留无障碍与实付校验，纯本机识别）。</p>
        ${rows || '<p class="empty-state">暂无扩展支付渠道</p>'}
      </div>
    `, 'extra-payment-apps');
    const content = getEl('sheet-content');
    content?.querySelectorAll('[data-extra-payment-app]').forEach(btn => {
      btn.onclick = () => {
        const pkg = btn.dataset.extraPaymentApp;
        if (!pkg) return;
        if (!nativeBridge()?.setPaymentApplication) {
          toast('请在 Android 应用中设置支付自动识别');
          return;
        }
        const next = btn.getAttribute('aria-checked') !== 'true';
        window.closeSheet?.(false);
        nativeBridge().setPaymentApplication(pkg, next);
      };
    });
  }

  function syncExtraPaymentAppsEntry() {
    if (window.LedgerThemes.isExtended()) return;
    const recognitionSection = document.querySelector('#settings .profile-recognition');
    const sandboxBtn = getEl('profile-sandbox-demo');
    if (!recognitionSection || !sandboxBtn) return;
    let entryBtn = getEl('open-extra-payment-apps');
    if (!entryBtn) {
      entryBtn = document.createElement('button');
      entryBtn.type = 'button';
      entryBtn.id = 'open-extra-payment-apps';
      entryBtn.className = 'profile-tool';
      sandboxBtn.before(entryBtn);
      entryBtn.onclick = () => openExtraPaymentAppsSheet();
    }
    const apps = loadExtraPaymentApps();
    const activeCount = apps.filter(a => a.enabled).length;
    const summaryText = activeCount > 0 ? `已开启 ${activeCount} 个` : '淘宝/抖音/京东等';
    entryBtn.innerHTML = `<i class="fa-solid fa-layer-group profile-icon" aria-hidden="true"></i><span>更多支持应用（含抖音/淘宝）</span><span class="ops-extra-apps-meta">${esc(summaryText)}</span><i class="fa-solid fa-chevron-right profile-chevron" aria-hidden="true"></i>`;
  }

  function syncHomeOnboarding() {
    const details = getEl('budget-details');
    const isThemeTwo = Boolean(window.LedgerThemes?.isExtended?.());
    if (!details || isThemeTwo) return;
    const postedCount = Number(typeof ledgerView !== 'undefined' && ledgerView?.summary?.postedCount !== undefined
      ? ledgerView.summary.postedCount
      : (typeof records !== 'undefined' && Array.isArray(records) ? records.filter(r => r.state === 'POSTED').length : 0));
    const hasRecords = (typeof records !== 'undefined' && Array.isArray(records) && records.length > 0) || postedCount > 0;
    const hasAccounts = typeof accounts !== 'undefined' && Array.isArray(accounts) && accounts.length > 0;
    const plans = typeof ledgerView !== 'undefined' ? ledgerView?.summary?.plans : null;
    const hasPlans = Boolean((plans?.goals?.length || 0) > 0 || (plans?.payments?.length || 0) > 0);
    const isBlank = Boolean(plans) && !hasRecords && !hasAccounts && !hasPlans;
    let expanded = false;
    try { expanded = localStorage.getItem('ledger.onboarding.expanded') === '1'; } catch (_) {}

    let card = getEl('home-onboarding-card');
    if (!isThemeTwo || !isBlank) {
      details.classList.remove('is-onboarding-collapsed');
      if (card) card.remove();
      return;
    }
    details.classList.toggle('is-onboarding-collapsed', !expanded);
    if (!card) {
      card = document.createElement('section');
      card.id = 'home-onboarding-card';
      card.className = 'home-onboarding-card';
      card.setAttribute('aria-label', '30秒快速上手');
      details.prepend(card);
    }
    const ready = Boolean(typeof captureHealth !== 'undefined' && captureHealth?.ready);
    card.innerHTML = `
      <div class="home-onboarding-head">
        <h3>30 秒开始记下第一笔</h3>
        <span class="home-onboarding-badge">新客引导</span>
      </div>
      <div class="home-onboarding-steps">
        <button type="button" class="home-onboarding-step" id="onboard-step-capture">
          <div class="home-onboarding-step-copy">
            <strong>1. 开启支付自动识别</strong>
            <small>微信/支付宝付款成功页自动离线记账</small>
          </div>
          <span class="home-onboarding-step-cta">${ready ? '已就绪 ✓' : '去开启 ›'}</span>
        </button>
        <button type="button" class="home-onboarding-step" id="onboard-step-import">
          <div class="home-onboarding-step-copy">
            <strong>2. 导一张付款截图或官方账单</strong>
            <small>识别现有交易或迁移微信/支付宝账单</small>
          </div>
          <span class="home-onboarding-step-cta">去导入 ›</span>
        </button>
        <button type="button" class="home-onboarding-step" id="onboard-step-smart">
          <div class="home-onboarding-step-copy">
            <strong>3. 一句话速记首笔收支</strong>
            <small>例如「瑞幸拿铁 18.5」或「20 USD #AI」</small>
          </div>
          <span class="home-onboarding-step-cta">试一试 ›</span>
        </button>
      </div>
      ${expanded ? '' : '<button type="button" class="home-onboarding-expand" id="home-onboarding-expand">展开净资产与心愿模块 ›</button>'}
    `;
    getEl('onboard-step-capture').onclick = () => openRecognitionSettings(true);
    getEl('onboard-step-import').onclick = () => {
      if (nativeBridge()?.importBills) nativeBridge().importBills();
      else if (typeof window.pickImage === 'function') window.pickImage();
      else if (typeof window.go === 'function') window.go('import');
    };
    getEl('onboard-step-smart').onclick = () => {
      window.NextGenGrowth?.openSmartEntryDialog?.('smart');
    };
    const expandBtn = getEl('home-onboarding-expand');
    if (expandBtn) {
      expandBtn.onclick = () => {
        try { localStorage.setItem('ledger.onboarding.expanded', '1'); } catch (_) {}
        syncHomeOnboarding();
      };
    }
  }

  function onIncomingCommandToken(rawToken) {
    const code = String(rawToken || '').trim().toUpperCase();
    if (!code) return;
    if (Boolean(window.LedgerThemes?.isExtended?.()) && window.ThemeTwoInviteHub?.open && getEl('invite-hub')) {
      window.ThemeTwoInviteHub.open({ prefillCode: code });
      return;
    }
    if (code.startsWith('77VIP-')) {
      window.LedgerVip?.openRedeem?.(code);
    } else if (code.startsWith('77INV-')) {
      window.LedgerEnhancements?.openReferralSheet?.(code);
    } else if (code.startsWith('77BOOK-')) {
      if (Boolean(window.LedgerThemes?.isExtended?.()) && window.ThemeTwoSharedAA && getEl('shared-aa')) {
        window.ThemeTwoSharedAA.openJoin(code);
      } else {
        window.LedgerBooks?.openJoinSharedBookSheet?.(code);
      }
    }
  }

  function onIncomingQuickText(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return;
    window.NextGenGrowth?.openSmartEntryDialog?.('smart', text);
  }

  function installObservers() {
    const bus = window.LedgerLifecycle;
    if (!bus) return;
    let raf = 0;
    const pending = new Set();
    const schedule = (...flags) => {
      flags.forEach(f => pending.add(f));
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const f = new Set(pending);
        pending.clear();
        if (f.has('all') || f.has('stats')) {
          renderStatsInsights();
          renderStatsMerchants();
        }
        if (f.has('all') || f.has('banner')) syncRecurringBanner();
        if (f.has('all') || f.has('record')) syncRecordSplitPicker();
        if (f.has('all') || f.has('settings')) syncExtraPaymentAppsEntry();
        if (f.has('all') || f.has('home')) syncHomeOnboarding();
      });
    };
    bus.on('page', ({ id } = {}) => {
      if (id === 'stats') schedule('stats');
      else if (id === 'home') schedule('home', 'banner');
      else if (id === 'ledger') schedule('banner');
      else if (id === 'settings') schedule('settings');
    });
    bus.on('stats', () => schedule('stats'));
    bus.on('render', ({ page: p } = {}) => {
      schedule('banner', 'home');
      if (p === 'settings') schedule('settings');
    });
    bus.on('record', () => schedule('record'));
    bus.on('bars', () => schedule('banner'));
    bus.on('refresh', () => schedule('all'));

    const recPanel = getEl('record-panel');
    if (recPanel) {
      new MutationObserver(() => schedule('record')).observe(recPanel, { attributes: true, attributeFilter: ['class', 'hidden'] });
    }
  }

  installObservers();
  syncExtraPaymentAppsEntry();
  syncHomeOnboarding();
  syncRecurringBanner();

  window.OpsGrowthSuite = {
    openAutoBackupSheet: () => renderAutoBackupSheet(),
    decorateBackupToolsSheet,
    onAutoBackupState,
    openSharedSettlementSheet,
    onIncomingCommandToken,
    onIncomingQuickText,
    renderStatsInsights,
    renderStatsMerchants,
    syncRecurringBanner,
  };
})();
