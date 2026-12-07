'use strict';

window.LedgerAssetCfo = (() => {
  const RANGE_OPTIONS = [
    ['3m', '近 3 月'],
    ['6m', '近 6 月'],
    ['1y', '近 1 年'],
    ['all', '全部'],
  ];
  const EVENT_LABELS = {
    CHECKUP: '盘点',
    UPDATED: '调账',
    CREATED: '新建',
    IMPORTED: '导入',
    DELETED: '销户',
  };
  const BUCKET_ORDER = [
    ['LIQUID', '活钱日常'],
    ['STEADY', '稳健储蓄'],
    ['GROWTH', '生钱投资'],
    ['RESERVE', '保障固产'],
  ];

  let assetsViewMode = 'overview';
  let allocViewMode = 'bucket';
  let bucketFilter = '';
  let chartRange = '3m';
  let showAuxAssets = true;
  let showAuxDebt = false;
  let activePointIndex = -1;
  const seriesCache = new Map();

  let checkupSession = null;
  let lastCheckupSummary = null;
  let checkupAmountField = null;
  let checkupFx = null;
  let checkupDomBound = false;
  let reminderSheetOpen = false;

  function formatSignedYuan(cents) {
    const absText = money(Math.abs(cents));
    return `${cents < 0 ? '-' : cents > 0 ? '+' : ''}¥${absText}`;
  }

  function formatYuan(cents) {
    return `${cents < 0 ? '-' : ''}¥${money(Math.abs(cents))}`;
  }

  function formatCompactAxis(cents) {
    const abs = Math.abs(cents) / 100;
    const sign = cents < 0 ? '-' : '';
    if (abs >= 100_000_000) return `${sign}${(abs / 100_000_000).toFixed(1).replace(/\.0$/, '')}亿`;
    if (abs >= 10_000) return `${sign}${(abs / 10_000).toFixed(1).replace(/\.0$/, '')}万`;
    return `${sign}¥${Math.round(abs)}`;
  }

  function formatShortDateTime(ms) {
    const iso = localTime(ms);
    const m = Number(iso.slice(5, 7));
    const d = Number(iso.slice(8, 10));
    const hm = iso.slice(11, 16);
    return `${m}月${d}日 ${hm}`;
  }

  function formatChartDate(ms, includeTime = false) {
    const iso = localTime(ms);
    const y = iso.slice(0, 4);
    const m = Number(iso.slice(5, 7));
    const d = Number(iso.slice(8, 10));
    const thisYear = localTime(Date.now()).slice(0, 4);
    const datePart = y === thisYear ? `${m}月${d}日` : `${y}年${m}月${d}日`;
    return includeTime ? `${datePart} ${iso.slice(11, 16)}` : datePart;
  }

  function accountBucketOf(acct) {
    if (!acct || acct.type === 'LIABILITY') return 'DEBT';
    if (['LIQUID', 'STEADY', 'GROWTH', 'RESERVE'].includes(acct.bucket)) return acct.bucket;
    return window.LedgerAccountFx?.defaultAccountBucket?.(acct.kind, acct.type) || 'LIQUID';
  }

  function computeTotals() {
    let assetsCents = 0;
    let debtCents = 0;
    for (const acct of accounts) {
      if (acct.type === 'LIABILITY') debtCents += acct.amountCents;
      else assetsCents += acct.amountCents;
    }
    return { assetsCents, debtCents, netCents: assetsCents - debtCents };
  }

  function computeBucketBreakdown() {
    const map = { LIQUID: 0, STEADY: 0, GROWTH: 0, RESERVE: 0 };
    let totalAssets = 0;
    for (const acct of accounts) {
      if (acct.type === 'LIABILITY') continue;
      const b = accountBucketOf(acct);
      if (b in map) map[b] += acct.amountCents;
      totalAssets += acct.amountCents;
    }
    return {
      totalAssets,
      items: BUCKET_ORDER.map(([key, label]) => ({
        key,
        label,
        amountCents: map[key],
        pct: totalAssets > 0 ? (map[key] * 100) / totalAssets : 0,
      })),
    };
  }

  function resolveRunway() {
    if (assetPulse?.runway) return assetPulse.runway;
    let rawLiquid = 0;
    let rawSteady = 0;
    for (const acct of accounts) {
      if (acct.type === 'LIABILITY') continue;
      const disp = acct.amountCents - Math.max(0, acct.earmarkedCents || 0);
      const b = accountBucketOf(acct);
      if (b === 'LIQUID') rawLiquid += disp;
      else if (b === 'STEADY') rawSteady += disp;
    }
    const liquidCents = Math.max(0, rawLiquid);
    const steadyCents = Math.max(0, rawSteady);
    const safetyCents = liquidCents + steadyCents;
    const curExp = Math.max(0, ledgerView?.summary?.totals?.expense || 0);
    const budget = ledgerView?.summary?.plans?.budget || null;
    if (budget && budget > 0) {
      const burn = Math.max(curExp, budget);
      return {
        safetyCents,
        liquidCents,
        steadyCents,
        monthlyBurnCents: burn,
        months: Math.round((safetyCents / burn) * 10) / 10,
        basis: 'BUDGET_OR_CURRENT',
        sampledMonths: 0,
      };
    }
    if (curExp > 0) {
      const day = Math.max(7, Number(localTime(Date.now()).slice(8, 10)) || 15);
      const burn = Math.max(curExp, Math.round((curExp * 30) / day));
      return {
        safetyCents,
        liquidCents,
        steadyCents,
        monthlyBurnCents: burn,
        months: Math.round((safetyCents / burn) * 10) / 10,
        basis: 'CURRENT_ESTIMATE',
        sampledMonths: 0,
      };
    }
    return {
      safetyCents,
      liquidCents,
      steadyCents,
      monthlyBurnCents: 0,
      months: null,
      basis: 'NONE',
      sampledMonths: 0,
    };
  }

  function formatRunwayMonths(months) {
    if (months === null || months === undefined || !Number.isFinite(Number(months))) return null;
    const val = Number(months);
    return val >= 120 ? '10 年+' : `${val.toFixed(1)} 个月`;
  }

  function invalidateCache() {
    seriesCache.clear();
    window.LedgerCfoGrowth?.invalidateCache?.();
  }

  /* ==================== 1. Home Net-Worth Quick Card ==================== */
  function renderHomeWealth() {
    const host = $('home-wealth-card');
    if (!host) return;
    if (Boolean(window.LedgerThemes?.isExtended?.())) {
      host.hidden = true;
      host.replaceChildren();
      host._cachedHtml = '';
      return;
    }
    if (!accounts.length) {
      const html = `<div class="home-wealth-empty">
        <div class="home-wealth-empty-copy">
          <strong>净资产速览</strong>
          <p>记录银行卡、加密资产与投资账户，掌握真实净资产</p>
        </div>
        <button type="button" class="home-wealth-cta" data-home-wealth-add>去添加 <span aria-hidden="true">›</span></button>
      </div>`;
      if (host._cachedHtml !== html) {
        host.innerHTML = html;
        host._cachedHtml = html;
      }
      const addBtn = host.querySelector('[data-home-wealth-add]');
      if (addBtn) addBtn.onclick = () => openAccountAdd('home');
      return;
    }

    const { netCents } = computeTotals();
    const lastUpdatedAt = assetPulse?.lastUpdatedAt || 0;
    const lastCheckupAt = assetPulse?.lastCheckupAt || 0;
    const now = Date.now();
    const daysSinceUpdate = lastUpdatedAt > 0 ? Math.max(0, Math.floor((now - lastUpdatedAt) / 86_400_000)) : 999;
    const daysSinceCheckup = lastCheckupAt > 0 ? Math.max(0, Math.floor((now - lastCheckupAt) / 86_400_000)) : daysSinceUpdate;
    const needsCheckup = !lastUpdatedAt || daysSinceUpdate >= 7;

    let recallLabel;
    if (needsCheckup) {
      recallLabel = lastUpdatedAt > 0 ? `距上次盘点 ${daysSinceCheckup} 天 · 盘点 ›` : '开启首次盘点 ›';
    } else {
      recallLabel = daysSinceUpdate === 0 ? '今日已更新 ›' : `${daysSinceUpdate} 天前已更新 ›`;
    }

    let deltaText = '';
    let deltaTone = 'neutral';
    if (assetsHidden) {
      deltaText = '****';
      deltaTone = 'masked';
    } else if (assetPulse && assetPulse.previousNetWorthCents !== null && assetPulse.previousNetWorthCents !== undefined) {
      const diff = netCents - assetPulse.previousNetWorthCents;
      if (diff > 0) {
        deltaText = `较上次 +¥${money(diff)}`;
        deltaTone = 'up';
      } else if (diff < 0) {
        deltaText = `较上次 -¥${money(Math.abs(diff))}`;
        deltaTone = 'down';
      } else {
        deltaText = '较上次 持平';
        deltaTone = 'flat';
      }
    } else {
      deltaText = `共 ${accounts.length} 个账户`;
      deltaTone = 'neutral';
    }

    const amountDisplay = assetsHidden ? '****' : formatYuan(netCents);
    const eyeIcon = assetsHidden ? 'fa-eye-slash' : 'fa-eye';
    const html = `<div class="home-wealth-stack">
      <div class="home-wealth-top">
        <div class="home-wealth-head">
          <h2>净资产</h2>
          <button type="button" class="home-wealth-eye" data-home-wealth-eye aria-label="${assetsHidden ? '显示资产' : '隐藏资产'}" aria-pressed="${String(assetsHidden)}">
            <i class="fa-regular ${eyeIcon}" aria-hidden="true"></i>
          </button>
        </div>
        <button type="button" class="home-wealth-recall${needsCheckup ? ' is-due' : ''}" data-home-wealth-recall>
          <span>${escapeText(recallLabel)}</span>
        </button>
      </div>
      <button type="button" class="home-wealth-open" data-home-wealth-open aria-label="查看我的资产">
        <strong class="home-wealth-amount">${escapeText(amountDisplay)}</strong>
        <span class="home-wealth-delta" data-tone="${deltaTone}">${escapeText(deltaText)}</span>
      </button>
    </div>`;

    if (host._cachedHtml !== html) {
      host.innerHTML = html;
      host._cachedHtml = html;
    }
    const eyeBtn = host.querySelector('[data-home-wealth-eye]');
    if (eyeBtn) eyeBtn.onclick = e => {
      e.stopPropagation();
      setAssetsHidden(!assetsHidden);
    };
    const openBtn = host.querySelector('[data-home-wealth-open]');
    if (openBtn) openBtn.onclick = () => go('assets');
    const recallBtn = host.querySelector('[data-home-wealth-recall]');
    if (recallBtn) recallBtn.onclick = () => {
      if (needsCheckup) openAssetCheckup('home');
      else go('assets');
    };
  }

  /* ==================== 2. Four-Buckets Allocation, Runway & Reminder ==================== */
  function renderAssetsAllocation({ alloc, groups, assets, debt, assetFilter, setAssetFilter }) {
    if (!alloc) return;
    const channelEntries = ['bank', 'payment', 'crypto', 'invest', 'cash', 'reserve', 'other']
      .map(g => [g, groups[g].reduce((sum, a) => sum + a.amountCents, 0)])
      .filter(([, amt]) => amt > 0);
    if (assetsHidden || assets <= 0 || !channelEntries.length) {
      alloc.hidden = true;
      alloc.innerHTML = '';
      return;
    }

    const debtRate = debt > 0 ? `负债率 ${Math.min(999.9, (debt * 100) / assets).toFixed(1)}%` : '零负债';
    alloc.hidden = false;

    const headHtml = `<div class="assets-alloc-head">
      <div class="assets-alloc-title-wrap">
        <span>资产配置</span>
        <small${debt > 0 ? ' class="has-debt"' : ''}>${escapeText(debtRate)}</small>
      </div>
      <div class="assets-alloc-mode" role="group" aria-label="资产配置视图">
        <button type="button" data-alloc-mode="bucket" aria-pressed="${String(allocViewMode === 'bucket')}">四笔钱</button>
        <button type="button" data-alloc-mode="channel" aria-pressed="${String(allocViewMode === 'channel')}">按渠道</button>
      </div>
    </div>`;

    if (allocViewMode === 'bucket') {
      const breakdown = computeBucketBreakdown();
      const nonZero = breakdown.items.filter(item => item.amountCents > 0);
      const liquidItem = breakdown.items.find(i => i.key === 'LIQUID');
      const steadyItem = breakdown.items.find(i => i.key === 'STEADY');
      const liquidPct = liquidItem ? liquidItem.pct : 0;
      const liquidSteadyPct = liquidPct + (steadyItem ? steadyItem.pct : 0);

      let insightText;
      let insightTone = 'calm';
      if (liquidPct < 10) {
        insightText = `活钱占比较低（${liquidPct.toFixed(1)}%），留意日常周转与应急流动性`;
        insightTone = 'warn';
      } else if (liquidPct > 75 && assets >= 5_000_000) {
        insightText = `活钱充裕（占比 ${liquidPct.toFixed(1)}%），可按计划规划稳健储蓄`;
        insightTone = 'tip';
      } else {
        insightText = `四笔钱层次清晰 · 流动资产占比 ${liquidSteadyPct.toFixed(1)}%`;
        insightTone = 'calm';
      }

      alloc.innerHTML = `${headHtml}
        <div class="assets-alloc-bar is-bucket" aria-hidden="true">${nonZero.map(item =>
          `<span data-bucket="${item.key}" style="--alloc-w:${item.pct.toFixed(2)}%"></span>`
        ).join('')}</div>
        <div class="assets-alloc-legend is-bucket">${breakdown.items.map(item => {
          const pctText = item.amountCents <= 0 ? '0%' : item.pct < 1 ? '<1%' : `${Math.round(item.pct)}%`;
          const shortName = item.label.slice(0, 2);
          const isT2 = LedgerThemes.isExtended();
          return `<button type="button" class="assets-alloc-chip${bucketFilter === item.key ? ' is-active' : ''}${item.amountCents <= 0 ? ' is-zero' : ''}" data-bucket-filter="${item.key}">
            <i data-bucket="${item.key}" aria-hidden="true"></i>
            <span>${escapeText(isT2 ? shortName : item.label)}</span>
            <b>${pctText}</b>
          </button>`;
        }).join('')}</div>
        <p class="assets-bucket-insight" data-tone="${insightTone}">${escapeText(insightText)}</p>`;

      alloc.querySelectorAll('[data-bucket-filter]').forEach(chip => {
        chip.onclick = () => {
          const target = chip.dataset.bucketFilter;
          bucketFilter = bucketFilter === target ? '' : target;
          setAssetFilter('all');
        };
      });
    } else {
      alloc.innerHTML = `${headHtml}
        <div class="assets-alloc-bar" aria-hidden="true">${channelEntries.map(([g, amt]) =>
          `<span data-alloc="${g}" style="--alloc-w:${((amt * 100) / assets).toFixed(2)}%"></span>`
        ).join('')}</div>
        <div class="assets-alloc-legend">${channelEntries.map(([g, amt]) => {
          const pct = (amt * 100) / assets;
          const pctText = pct < 0.1 ? '<0.1%' : `${pct.toFixed(1)}%`;
          return `<button type="button" class="assets-alloc-chip${!bucketFilter && assetFilter === g ? ' is-active' : ''}" data-alloc-filter="${g}">
            <i data-alloc="${g}" aria-hidden="true"></i>
            <span>${escapeText(assetGroupTitles[g])}</span>
            <b>${pctText}</b>
          </button>`;
        }).join('')}</div>`;

      alloc.querySelectorAll('[data-alloc-filter]').forEach(chip => {
        chip.onclick = () => {
          bucketFilter = '';
          setAssetFilter(assetFilter === chip.dataset.allocFilter ? 'all' : chip.dataset.allocFilter);
        };
      });
    }

    alloc.querySelectorAll('[data-alloc-mode]').forEach(btn => {
      btn.onclick = () => {
        const nextMode = btn.dataset.allocMode;
        if (!nextMode || nextMode === allocViewMode) return;
        allocViewMode = nextMode;
        if (nextMode === 'channel') bucketFilter = '';
        drawAssets();
      };
    });
  }

  function renderRunwayBanner() {
    const slot = $('assets-runway');
    if (!slot) return;
    if (!accounts.length) {
      slot.hidden = true;
      slot.innerHTML = '';
      return;
    }
    slot.hidden = false;
    const runway = resolveRunway();
    const isT2 = LedgerThemes.isExtended();
    const sparkSvg = '<svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor" aria-hidden="true"><path d="M12 2.5 14.5 9.5 21.5 12 14.5 14.5 12 21.5 9.5 14.5 2.5 12 9.5 9.5Z"/></svg>';
    const label = isT2
      ? `<span class="assets-runway-label"><span class="assets-runway-orb" aria-hidden="true">${sparkSvg}</span><span>自由生活跑道</span></span>`
      : '<span class="assets-runway-label">自由生活跑道 <i class="fa-regular fa-circle-question" aria-hidden="true"></i></span>';

    if (assetsHidden) {
      slot.innerHTML = `<button type="button" class="assets-runway-bar" data-open-runway aria-label="查看自由生活跑道说明">
        ${label}
        <span class="assets-runway-readout"><strong>****</strong></span>
      </button>`;
    } else if (!runway || runway.basis === 'NONE' || !runway.monthlyBurnCents) {
      slot.innerHTML = `<button type="button" class="assets-runway-bar is-locked" data-open-runway>
        ${label}
        <span class="assets-runway-unlock">${isT2 ? '记账解锁 ›' : '记几笔日常开销或设置月预算，即可解锁 ›'}</span>
      </button>`;
    } else {
      const monthsText = formatRunwayMonths(runway.months) || '0.0 个月';
      const isEstimate = runway.basis !== 'PAST_3M';
      slot.innerHTML = `<button type="button" class="assets-runway-bar" data-open-runway>
        ${label}
        <span class="assets-runway-readout">
          <strong>${escapeText(monthsText)}</strong>
          ${isEstimate ? '<em>估算</em>' : ''}
          <span class="assets-runway-chev" aria-hidden="true">›</span>
        </span>
      </button>`;
    }
    const trigger = slot.querySelector('[data-open-runway]');
    if (trigger) trigger.onclick = () => openRunwaySheet();
  }

  function openRunwaySheet() {
    const runway = resolveRunway();
    if (assetsHidden) {
      showSheet(
        '自由生活跑道口径',
        `<div class="cfo-sheet-body">
          <p class="cfo-sheet-lead">当前已开启资产隐私隐藏（****）。显示资产金额后可查看完整安全垫与月均支出计算明细。</p>
          <p class="cfo-sheet-note">跑道公式：可自由支配安全垫（活钱日常 + 稳健储蓄可用额）÷ 近 3 个月真实月均实付支出。</p>
          <div class="sheet-actions">
            <button type="button" id="runway-sheet-unhide">显示金额</button>
            <button type="button" class="primary" id="runway-sheet-close">我知道了</button>
          </div>
        </div>`,
        'cfo-runway'
      );
      $('runway-sheet-unhide').onclick = () => {
        setAssetsHidden(false);
        openRunwaySheet();
      };
      $('runway-sheet-close').onclick = () => closeSheet();
      return;
    }

    let basisDesc;
    if (runway.basis === 'PAST_3M') {
      basisDesc = `近 ${runway.sampledMonths} 个有账完整月实付均值`;
    } else if (runway.basis === 'BUDGET_OR_CURRENT') {
      basisDesc = '冷启动按月预算 / 当月已支保守估算';
    } else if (runway.basis === 'CURRENT_ESTIMATE') {
      basisDesc = '冷启动按当月实付支出折算估算';
    } else {
      basisDesc = '尚无已入账支出或月预算';
    }

    const monthsLabel = formatRunwayMonths(runway.months);
    const needBudgetAction = runway.basis === 'NONE' || runway.basis === 'CURRENT_ESTIMATE';

    showSheet(
      '自由生活跑道',
      `<div class="cfo-sheet-body">
        <div class="runway-formula-hero">
          <span>按当前消费水平可支撑自由生活</span>
          <strong>${escapeText(monthsLabel || '待解锁')}</strong>
        </div>
        <dl class="runway-formula-list">
          <div>
            <dt>活钱日常可用</dt>
            <dd>¥${money(runway.liquidCents)}</dd>
          </div>
          <div>
            <dt>稳健储蓄可用</dt>
            <dd>+ ¥${money(runway.steadyCents)}</dd>
          </div>
          <div class="is-total">
            <dt>可支配安全垫<small>已扣除心愿冻结专款，排除高波动投资与固产</small></dt>
            <dd>¥${money(runway.safetyCents)}</dd>
          </div>
          <div class="is-burn">
            <dt>参考月均支出<small>${escapeText(basisDesc)}</small></dt>
            <dd>${runway.monthlyBurnCents > 0 ? `÷ ¥${money(runway.monthlyBurnCents)}` : '待建立'}</dd>
          </div>
        </dl>
        ${runway.basis !== 'PAST_3M' ? '<p class="cfo-sheet-note">坚持记满完整自然月后，分母将自动切换为近 3 个月真实实付均值。</p>' : '<p class="cfo-sheet-note">只读联动账本实付支出与资产安全垫，绝不自动扣减你的账户余额。</p>'}
        <div class="sheet-actions">
          ${needBudgetAction ? '<button type="button" id="runway-go-budget">去设置月预算</button>' : ''}
          <button type="button" class="primary" id="runway-sheet-ok">我知道了</button>
        </div>
      </div>`,
      'cfo-runway'
    );

    const budgetBtn = $('runway-go-budget');
    if (budgetBtn) {
      budgetBtn.onclick = () => {
        closeSheet();
        go('home');
        setTimeout(() => {
          if (typeof editBudget === 'function') editBudget();
        }, 80);
      };
    }
    $('runway-sheet-ok').onclick = () => closeSheet();
  }

  function currentReminderState() {
    const raw = assetPulse?.checkupReminder || {};
    const allowed = native?.savingsNotificationAllowed
      ? !!native.savingsNotificationAllowed()
      : raw.notificationsAllowed !== false;
    return {
      frequency: ['OFF', 'BIWEEKLY', 'MONTHLY'].includes(raw.frequency) ? raw.frequency : 'OFF',
      dayOfMonth: Number(raw.dayOfMonth) >= 1 && Number(raw.dayOfMonth) <= 28 ? Number(raw.dayOfMonth) : 15,
      notificationsAllowed: allowed,
    };
  }

  function renderReminderChip() {
    const slot = $('assets-reminder-slot');
    if (!slot) return;
    const isT2 = LedgerThemes.isExtended();
    if (!accounts.length || (!isT2 && assetsHidden)) {
      slot.hidden = true;
      slot.innerHTML = '';
      return;
    }
    const rem = currentReminderState();
    slot.hidden = false;
    if (isT2) {
      let compactLabel;
      if (rem.frequency === 'BIWEEKLY') {
        compactLabel = rem.notificationsAllowed ? '双周提醒' : '提醒待授权';
      } else if (rem.frequency === 'MONTHLY') {
        compactLabel = rem.notificationsAllowed ? `每月${rem.dayOfMonth}日提醒` : '提醒待授权';
      } else {
        compactLabel = '盘点提醒';
      }
      const bellSvg = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8"/><path d="M13.7 20a2 2 0 0 1-3.4 0"/></svg>';
      slot.innerHTML = `<button type="button" class="assets-reminder-pill${rem.frequency !== 'OFF' ? ' is-active' : ''}" data-open-checkup-reminder aria-label="定期盘点提醒设置：${escapeText(compactLabel)}">
        ${bellSvg}<span>${escapeText(compactLabel)}</span><span aria-hidden="true">›</span>
      </button>`;
    } else {
      let statusText;
      if (rem.frequency === 'BIWEEKLY') {
        statusText = `每两周周五 20:00${rem.notificationsAllowed ? '' : ' · 待开启通知'}`;
      } else if (rem.frequency === 'MONTHLY') {
        statusText = `每月 ${rem.dayOfMonth} 日 20:00${rem.notificationsAllowed ? '' : ' · 待开启通知'}`;
      } else {
        statusText = '未开启';
      }
      slot.innerHTML = `<button type="button" class="assets-reminder-bar" data-open-checkup-reminder>
        <span><i class="fa-regular fa-bell" aria-hidden="true"></i> 定期盘点提醒</span>
        <span class="assets-reminder-status">${escapeText(statusText)} <i class="fa-solid fa-chevron-right" aria-hidden="true"></i></span>
      </button>`;
    }
    const btn = slot.querySelector('[data-open-checkup-reminder]');
    if (btn) btn.onclick = () => openCheckupReminderSheet();
  }

  function openCheckupReminderSheet() {
    const initial = currentReminderState();
    let freq = initial.frequency;
    let day = [1, 15, 25].includes(initial.dayOfMonth) ? initial.dayOfMonth : 15;
    reminderSheetOpen = true;

    const renderBody = () => {
      const allowed = native?.savingsNotificationAllowed ? !!native.savingsNotificationAllowed() : initial.notificationsAllowed;
      showSheet(
        '盘点定期提醒',
        `<div class="cfo-sheet-body" id="checkup-reminder-sheet">
          <div class="reminder-freq-list" role="radiogroup" aria-label="提醒频率">
            <button type="button" class="reminder-freq-item" data-rem-freq="OFF" role="radio" aria-checked="${String(freq === 'OFF')}">
              <div><strong>关闭提醒</strong><small>仅在首页卡片温和提示</small></div>
              <span class="reminder-radio-dot" aria-hidden="true"></span>
            </button>
            <button type="button" class="reminder-freq-item" data-rem-freq="BIWEEKLY" role="radio" aria-checked="${String(freq === 'BIWEEKLY')}">
              <div><strong>每两周一次</strong><small>每隔 14 天的周五 20:00 提醒核对</small></div>
              <span class="reminder-radio-dot" aria-hidden="true"></span>
            </button>
            <button type="button" class="reminder-freq-item" data-rem-freq="MONTHLY" role="radio" aria-checked="${String(freq === 'MONTHLY')}">
              <div><strong>每月固定日</strong><small>贴合发薪或信用卡账单日 20:00 提醒</small></div>
              <span class="reminder-radio-dot" aria-hidden="true"></span>
            </button>
          </div>
          <div class="reminder-day-picker" id="reminder-day-picker"${freq === 'MONTHLY' ? '' : ' hidden'}>
            <span>提醒日期</span>
            <div class="reminder-day-pills" role="group" aria-label="每月提醒日">
              ${[1, 15, 25].map(d =>
                `<button type="button" data-rem-day="${d}" aria-pressed="${String(day === d)}">每月 ${d} 日</button>`
              ).join('')}
            </div>
          </div>
          ${freq !== 'OFF' && !allowed ? `<div class="reminder-perm-warn" role="alert">
            <span>系统通知未开启，前往开启后生效</span>
            <button type="button" id="reminder-open-perm">前往开启</button>
          </div>` : ''}
          <p class="cfo-sheet-note">5 天免打扰保护：若近 5 天内已主动盘点或更新余额，当期自动静默顺延；通知内容绝不显示任何账户金额。</p>
          <div class="sheet-actions">
            <button type="button" id="reminder-cancel">取消</button>
            <button type="button" class="primary" id="reminder-save">保存设置</button>
          </div>
        </div>`,
        'checkup-reminder'
      );

      document.querySelectorAll('[data-rem-freq]').forEach(btn => {
        btn.onclick = () => {
          freq = btn.dataset.remFreq;
          renderBody();
        };
      });
      document.querySelectorAll('[data-rem-day]').forEach(btn => {
        btn.onclick = () => {
          day = Number(btn.dataset.remDay);
          renderBody();
        };
      });
      const permBtn = $('reminder-open-perm');
      if (permBtn) {
        permBtn.onclick = () => {
          if (native?.openNotificationSettings) native.openNotificationSettings();
          else notify('请在系统设置中开启应用通知权限');
        };
      }
      $('reminder-cancel').onclick = () => {
        reminderSheetOpen = false;
        closeSheet();
      };
      $('reminder-save').onclick = () => {
        if (!native?.saveCheckupReminder) {
          if (assetPulse) assetPulse.checkupReminder = { frequency: freq, dayOfMonth: day, notificationsAllowed: true };
          reminderSheetOpen = false;
          closeSheet();
          renderReminderChip();
          notify(freq === 'OFF' ? '已关闭盘点提醒' : '已保存盘点提醒');
          return;
        }
        let res;
        try {
          res = JSON.parse(native.saveCheckupReminder(JSON.stringify({ frequency: freq, dayOfMonth: day })));
        } catch (_) {
          notify('提醒保存失败，请重试');
          return;
        }
        if (!res.ok) {
          notify(res.error || '提醒保存失败');
          return;
        }
        refresh();
        drawAssets();
        const nowAllowed = res.checkupReminder?.notificationsAllowed !== false;
        if (freq !== 'OFF' && !nowAllowed) {
          renderBody();
          notify('系统通知未开启，开启通知权限后生效');
          return;
        }
        reminderSheetOpen = false;
        closeSheet();
        notify(freq === 'OFF' ? '已关闭盘点提醒' : '已开启盘点定期提醒');
      };
    };

    renderBody();
  }

  function onNotificationPermissionChanged() {
    renderReminderChip();
    if (reminderSheetOpen && $('sheet')?.open && $('checkup-reminder-sheet')) {
      openCheckupReminderSheet();
    }
  }

  /* ==================== 3. Assets Page Overview | Trend SVG ==================== */
  function bindAssetsControls() {
    const checkupBtn = $('start-asset-checkup');
    if (checkupBtn && !checkupBtn._cfoBound) {
      checkupBtn._cfoBound = true;
      checkupBtn.onclick = () => openAssetCheckup('assets');
    }
    const modeSwitch = $('assets-mode-switch');
    if (modeSwitch && !modeSwitch._cfoBound) {
      modeSwitch._cfoBound = true;
      modeSwitch.querySelectorAll('[data-assets-mode]').forEach(btn => {
        btn.onclick = () => {
          const next = btn.dataset.assetsMode;
          if (!next || next === assetsViewMode) return;
          assetsViewMode = next;
          activePointIndex = -1;
          drawAssets();
        };
      });
    }
  }

  function formatCompactSettingsNet(cents) {
    const abs = Math.abs(Number(cents || 0)) / 100;
    const sign = cents < 0 ? '-' : '';
    if (abs >= 100_000_000) return `${sign}¥${(abs / 100_000_000).toFixed(2).replace(/\.?0+$/, '')}亿`;
    if (abs >= 10_000) return `${sign}¥${(abs / 10_000).toFixed(2).replace(/\.?0+$/, '')}万`;
    return `${sign}¥${money(Math.abs(cents))}`;
  }

  function syncSettingsAssetsShowcase(netCents) {
    const subEl = $('profile-assets-sub');
    const netEl = $('profile-assets-net');
    const badgeEl = $('profile-assets-badge');
    if (!subEl && !netEl && !badgeEl) return;

    const now = Date.now();
    const lastUpdatedAt = assetPulse?.lastUpdatedAt || 0;
    const lastCheckupAt = assetPulse?.lastCheckupAt || 0;
    const daysSinceUpdate = lastUpdatedAt > 0 ? Math.max(0, Math.floor((now - lastUpdatedAt) / 86_400_000)) : 999;
    const daysSinceCheckup = lastCheckupAt > 0 ? Math.max(0, Math.floor((now - lastCheckupAt) / 86_400_000)) : daysSinceUpdate;

    if (!accounts.length) {
      if (subEl) subEl.textContent = '建立银行卡、理财与外币财富金库';
      if (netEl) netEl.textContent = '去建档';
      if (badgeEl) badgeEl.hidden = true;
      return;
    }

    if (netEl) {
      netEl.textContent = assetsHidden ? '••••' : formatCompactSettingsNet(netCents);
    }

    if (subEl) {
      if (assetsHidden) {
        subEl.textContent = `${accounts.length} 个账户 · 防窥隐藏保护中`;
      } else {
        const rw = resolveRunway();
        const rwTxt = rw && rw.basis !== 'NONE' && rw.monthlyBurnCents ? formatRunwayMonths(rw.months) : null;
        subEl.textContent = rwTxt
          ? `${accounts.length} 个账户 · 自由跑道 ${rwTxt}`
          : `${accounts.length} 个账户 · 余额独立核算`;
      }
    }

    if (badgeEl) {
      if (!lastUpdatedAt || daysSinceUpdate >= 7) {
        badgeEl.hidden = false;
        badgeEl.dataset.tone = 'peach';
        badgeEl.textContent = lastUpdatedAt > 0 ? `${daysSinceCheckup}天待盘点` : '待首盘';
      } else if (daysSinceCheckup === 0) {
        badgeEl.hidden = false;
        badgeEl.dataset.tone = 'mint';
        badgeEl.textContent = '今日已盘';
      } else {
        badgeEl.hidden = true;
      }
    }
  }

  function syncQuickFilterRail() {
    const rail = $('assets-quick-rail');
    const countPill = $('assets-count-pill');
    if (countPill) {
      countPill.hidden = !accounts.length;
      countPill.textContent = accounts.length ? `${accounts.length} 户` : '';
    }
    if (!rail) return;
    if (!accounts.length) {
      rail.hidden = true;
      rail.innerHTML = '';
      return;
    }
    rail.hidden = false;
    const counts = { LIQUID: 0, STEADY: 0, GROWTH: 0, RESERVE: 0, DEBT: 0 };
    for (const acct of accounts) {
      const b = accountBucketOf(acct);
      if (b in counts) counts[b]++;
    }
    const curType = typeof assetFilter === 'string' ? assetFilter : 'all';
    const items = [
      { key: 'ALL', label: `全部 ${accounts.length}`, active: !bucketFilter && curType === 'all' },
      { key: 'LIQUID', label: `活钱 ${counts.LIQUID}`, active: bucketFilter === 'LIQUID', show: counts.LIQUID > 0 },
      { key: 'STEADY', label: `稳健 ${counts.STEADY}`, active: bucketFilter === 'STEADY', show: counts.STEADY > 0 },
      { key: 'GROWTH', label: `投资 ${counts.GROWTH}`, active: bucketFilter === 'GROWTH', show: counts.GROWTH > 0 },
      { key: 'RESERVE', label: `固产 ${counts.RESERVE}`, active: bucketFilter === 'RESERVE', show: counts.RESERVE > 0 },
      { key: 'DEBT', label: `负债 ${counts.DEBT}`, active: !bucketFilter && curType === 'debt', show: counts.DEBT > 0 },
    ].filter(x => x.key === 'ALL' || x.show || x.active);

    rail.innerHTML = items.map(item =>
      `<button type="button" class="assets-rail-pill${item.active ? ' is-active' : ''}" data-rail-filter="${item.key}" aria-pressed="${String(item.active)}">${escapeText(item.label)}</button>`
    ).join('');

    rail.querySelectorAll('[data-rail-filter]').forEach(btn => {
      btn.onclick = () => {
        const k = btn.dataset.railFilter;
        if (k === 'ALL') {
          bucketFilter = '';
          if (typeof filterAssetAccounts === 'function') filterAssetAccounts('all');
          drawAssets();
        } else if (k === 'DEBT') {
          bucketFilter = '';
          if (typeof filterAssetAccounts === 'function') {
            filterAssetAccounts(curType === 'debt' ? 'all' : 'debt');
          }
        } else {
          const nextBucket = bucketFilter === k ? '' : k;
          bucketFilter = nextBucket;
          if (typeof filterAssetAccounts === 'function' && curType !== 'all') {
            assetFilter = 'all';
          }
          drawAssets();
        }
      };
    });
  }

  function syncAssetsPage(netCents, assetsCents = 0, debtCents = 0) {
    bindAssetsControls();
    renderRunwayBanner();
    renderReminderChip();
    syncSettingsAssetsShowcase(netCents);
    syncQuickFilterRail();

    const summaryDebt = $('assets-summary-debt');
    if (summaryDebt) {
      summaryDebt.textContent = assetsHidden ? '****' : (debtCents > 0 ? `-¥${money(debtCents)}` : '¥0.00');
      summaryDebt.classList.toggle('has-debt', !assetsHidden && debtCents > 0);
    }
    const assetsEl = $('assets');
    if (assetsEl) assetsEl.classList.toggle('is-zero-accounts', accounts.length === 0);
    const earmarkedEl = $('assets-earmarked');
    if (earmarkedEl) {
      const earmarkedTotal = accounts.reduce((s, a) => s + (a.type === 'LIABILITY' ? 0 : Math.max(0, Number(a.earmarkedCents || 0))), 0);
      earmarkedEl.classList.toggle('has-earmark', !assetsHidden && earmarkedTotal > 0);
    }
    if (LedgerThemes.isExtended() && !assetsHidden) {
      const dispEl = $('assets-disposable');
      if (dispEl && dispEl.textContent.startsWith('¥')) {
        const rawTxt = dispEl.textContent.slice(1);
        const dotIdx = rawTxt.indexOf('.');
        if (dotIdx > 0) {
          dispEl.innerHTML = `<span class="assets-cur">¥</span>${escapeText(rawTxt.slice(0, dotIdx))}<span class="assets-dec">${escapeText(rawTxt.slice(dotIdx))}</span>`;
        }
      }
    }
    const heroSub = $('assets-hero-sub');
    if (heroSub) {
      heroSub.textContent = assetsHidden
        ? '已开启防窥隐藏 · 金额与跑道脱敏保护中'
        : (accounts.length ? '已扣心愿专款 · 余额独立核算' : '添加银行卡或理财，开启私人财富追踪');
    }

    const now = Date.now();
    const lastUpdatedAt = assetPulse?.lastUpdatedAt || 0;
    const lastCheckupAt = assetPulse?.lastCheckupAt || 0;
    const daysSinceUpdate = lastUpdatedAt > 0 ? Math.max(0, Math.floor((now - lastUpdatedAt) / 86_400_000)) : 999;
    const daysSinceCheckup = lastCheckupAt > 0 ? Math.max(0, Math.floor((now - lastCheckupAt) / 86_400_000)) : daysSinceUpdate;
    const needsCheckup = accounts.length > 0 && (!lastUpdatedAt || daysSinceUpdate >= 7);

    const checkupDot = $('assets-checkup-dot');
    if (checkupDot) checkupDot.hidden = !needsCheckup;

    const stageDelta = $('assets-stage-delta');
    if (stageDelta) {
      if (!accounts.length) {
        stageDelta.hidden = true;
      } else if (assetsHidden) {
        stageDelta.hidden = false;
        stageDelta.dataset.tone = 'masked';
        stageDelta.textContent = '已开启防窥隐藏';
      } else if (assetPulse && assetPulse.previousNetWorthCents !== null && assetPulse.previousNetWorthCents !== undefined) {
        const diff = netCents - assetPulse.previousNetWorthCents;
        stageDelta.hidden = false;
        if (diff > 0) {
          stageDelta.dataset.tone = 'up';
          stageDelta.textContent = `▲ +¥${money(diff)}`;
        } else if (diff < 0) {
          stageDelta.dataset.tone = 'down';
          stageDelta.textContent = `▼ -¥${money(Math.abs(diff))}`;
        } else {
          stageDelta.dataset.tone = 'flat';
          stageDelta.textContent = '较上次持平';
        }
      } else {
        stageDelta.hidden = false;
        stageDelta.dataset.tone = 'flat';
        stageDelta.textContent = `${accounts.length} 户守护中`;
      }
    }

    const plinth = $('assets-pulse-plinth');
    const pulseLabel = $('assets-pulse-label');
    const pulseCta = $('assets-pulse-cta');
    if (plinth && pulseLabel && pulseCta) {
      plinth.hidden = false;
      if (!accounts.length) {
        plinth.dataset.due = 'true';
        pulseLabel.textContent = '0 户 · 待建档';
        pulseCta.textContent = '＋ 去建户 ›';
        plinth.onclick = () => openAccountAdd('assets');
      } else {
        plinth.dataset.due = String(needsCheckup);
        pulseLabel.textContent = lastUpdatedAt > 0
          ? (daysSinceCheckup === 0 ? '今日已核清' : `距上次盘点 ${daysSinceCheckup} 天`)
          : '尚未做过盘点';
        pulseCta.textContent = needsCheckup ? '3分钟核对 ›' : '极速盘点 ›';
        plinth.onclick = () => openAssetCheckup('assets');
      }
    }

    const checkupBtn = $('start-asset-checkup');
    if (checkupBtn) checkupBtn.hidden = !accounts.length;

    const modeSwitch = $('assets-mode-switch');
    const overviewBody = $('assets-overview-body');
    const trendPanel = $('assets-trend-panel');
    const readout = $('assets-chart-readout');
    const independentTag = $('assets-independent-tag');
    if (!modeSwitch || !overviewBody || !trendPanel) return;

    if ($('assets-summary-net')) {
      modeSwitch.closest('.assets-overview').dataset.view = !assetsHidden && accounts.length ? assetsViewMode : 'overview';
    }
    if (assetsHidden || !accounts.length) {
      if (assetsHidden && assetsViewMode === 'trend') assetsViewMode = 'overview';
      modeSwitch.hidden = true;
      overviewBody.hidden = false;
      trendPanel.hidden = true;
      if (readout) readout.hidden = true;
      if (independentTag) independentTag.hidden = false;
      return;
    }

    modeSwitch.hidden = false;
    modeSwitch.querySelectorAll('[data-assets-mode]').forEach(btn => {
      btn.setAttribute('aria-pressed', String(btn.dataset.assetsMode === assetsViewMode));
    });

    const inTrend = assetsViewMode === 'trend';
    overviewBody.hidden = inTrend;
    trendPanel.hidden = !inTrend;
    if (readout) readout.hidden = !inTrend;
    if (independentTag) independentTag.hidden = inTrend;

    if (inTrend) {
      renderTrendChart(trendPanel, netCents);
    }
  }

  function loadSeries(range) {
    if (seriesCache.has(range)) return seriesCache.get(range);
    if (!native?.assetHistory) {
      const { assetsCents, debtCents, netCents } = computeTotals();
      const fallback = {
        ok: true,
        range,
        points: [{ at: Date.now(), assetsCents, debtCents, netCents }],
        lastCheckup: null,
      };
      seriesCache.set(range, fallback);
      return fallback;
    }
    try {
      const parsed = JSON.parse(native.assetHistory(JSON.stringify({ range })));
      if (parsed.ok) seriesCache.set(range, parsed);
      return parsed;
    } catch (_) {
      return { ok: false, error: '资产轨迹读取失败，请重试' };
    }
  }

  function buildSmoothPath(coords) {
    if (!coords.length) return '';
    if (coords.length === 1) return `M${coords[0][0].toFixed(1)},${coords[0][1].toFixed(1)}`;
    if (coords.length === 2) {
      return `M${coords[0][0].toFixed(1)},${coords[0][1].toFixed(1)}L${coords[1][0].toFixed(1)},${coords[1][1].toFixed(1)}`;
    }
    const minY = Math.min(...coords.map(p => p[1]));
    const maxY = Math.max(...coords.map(p => p[1]));
    let d = `M${coords[0][0].toFixed(1)},${coords[0][1].toFixed(1)}`;
    for (let i = 0; i < coords.length - 1; i++) {
      const p0 = coords[Math.max(0, i - 1)];
      const p1 = coords[i];
      const p2 = coords[i + 1];
      const p3 = coords[Math.min(coords.length - 1, i + 2)];
      const cp1x = p1[0] + (p2[0] - p0[0]) / 6;
      const cp1y = Math.min(maxY, Math.max(minY, p1[1] + (p2[1] - p0[1]) / 6));
      const cp2x = p2[0] - (p3[0] - p1[0]) / 6;
      const cp2y = Math.min(maxY, Math.max(minY, p2[1] - (p3[1] - p1[1]) / 6));
      d += `C${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
    }
    return d;
  }

  function renderTrendChart(panel, fallbackNetCents) {
    const data = loadSeries(chartRange);
    const readout = $('assets-chart-readout');
    if (!data || !data.ok) {
      if (readout) readout.hidden = true;
      panel.innerHTML = `<div class="assets-trend-error" role="alert">
        <span>${escapeText(data?.error || '资产轨迹读取失败')}</span>
        <button type="button" data-trend-retry>重试</button>
      </div>`;
      const retry = panel.querySelector('[data-trend-retry]');
      if (retry) retry.onclick = () => {
        seriesCache.delete(chartRange);
        renderTrendChart(panel, fallbackNetCents);
      };
      return;
    }

    const points = data.points || [];
    const sameDayPoints = points.length > 1 &&
      localTime(points[0].at).slice(0, 10) === localTime(points[points.length - 1].at).slice(0, 10);
    if (activePointIndex < 0 || activePointIndex >= points.length) {
      activePointIndex = Math.max(0, points.length - 1);
    }

    const isT2 = LedgerThemes.isExtended();
    const W = 320, H = 136;
    const padL = 8, plotL = isT2 ? 44 : 8, padR = 8, padT = 18, padB = 22;
    const plotW = W - plotL - padR;
    const plotH = H - padT - padB;

    const values = [];
    for (const pt of points) {
      values.push(pt.netCents);
      if (showAuxAssets) values.push(pt.assetsCents);
      if (showAuxDebt) values.push(pt.debtCents);
    }
    let vMin = values.length ? Math.min(...values) : 0;
    let vMax = values.length ? Math.max(...values) : 0;
    if (vMin === vMax) {
      const span = Math.max(10_000, Math.round(Math.abs(vMax) * 0.08));
      vMin -= span;
      vMax += span;
    } else {
      const pad = Math.round((vMax - vMin) * 0.1);
      vMin -= pad;
      vMax += pad;
    }

    const xAt = idx => points.length <= 1 ? plotL + plotW / 2 : plotL + (idx / (points.length - 1)) * plotW;
    const yAt = val => padT + (1 - (val - vMin) / (vMax - vMin)) * plotH;

    const netCoords = points.map((pt, i) => [xAt(i), yAt(pt.netCents)]);
    const assetsCoords = points.map((pt, i) => [xAt(i), yAt(pt.assetsCents)]);
    const debtCoords = points.map((pt, i) => [xAt(i), yAt(pt.debtCents)]);

    const netPath = buildSmoothPath(netCoords);
    const baselineY = (padT + plotH).toFixed(1);
    const areaPath = netCoords.length > 1
      ? `${netPath}L${netCoords[netCoords.length - 1][0].toFixed(1)},${baselineY}L${netCoords[0][0].toFixed(1)},${baselineY}Z`
      : '';
    const assetsPath = showAuxAssets && assetsCoords.length > 1 ? buildSmoothPath(assetsCoords) : '';
    const debtPath = showAuxDebt && debtCoords.length > 1 ? buildSmoothPath(debtCoords) : '';

    const activeCoord = netCoords[activePointIndex] || [plotL + plotW / 2, H / 2];
    const startLabel = points.length ? formatChartDate(points[0].at, sameDayPoints) : '';
    const endLabel = points.length > 1 ? formatChartDate(points[points.length - 1].at, sameDayPoints) : '当前基线';

    const legendHtml = `<div class="assets-trend-legend" role="group" aria-label="曲线指标">
        <span class="assets-legend-main"><i aria-hidden="true"></i>${isT2 ? '净值' : '净资产'}</span>
        <button type="button" class="assets-legend-toggle" data-aux="assets" aria-pressed="${String(showAuxAssets)}"><i data-line="assets" aria-hidden="true"></i>${isT2 ? '资产' : '总资产'}</button>
        <button type="button" class="assets-legend-toggle" data-aux="debt" aria-pressed="${String(showAuxDebt)}"><i data-line="debt" aria-hidden="true"></i>${isT2 ? '负债' : '总负债'}</button>
      </div>`;
    const rangesHtml = `<div class="assets-trend-ranges" role="group" aria-label="时间跨度">
        ${RANGE_OPTIONS.map(([key, label]) =>
          `<button type="button" data-chart-range="${key}" aria-pressed="${String(key === chartRange)}">${isT2 ? label.replace(/\s+/g, '') : label}</button>`
        ).join('')}
      </div>`;

    panel.innerHTML = `${isT2 ? '' : legendHtml}
      <div class="assets-trend-stage">
        <svg id="assets-trend-svg" class="assets-trend-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="净资产趋势曲线">
          <defs>
            <linearGradient id="assets-net-shade" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${isT2 ? '#fa6552' : '#c95843'}" stop-opacity=".28"/>
              <stop offset="100%" stop-color="${isT2 ? '#fa6552' : '#c95843'}" stop-opacity=".01"/>
            </linearGradient>
          </defs>
          <line class="assets-chart-grid" x1="${plotL}" y1="${padT}" x2="${W - padR}" y2="${padT}"/>
          <line class="assets-chart-grid" x1="${plotL}" y1="${(padT + plotH / 2).toFixed(1)}" x2="${W - padR}" y2="${(padT + plotH / 2).toFixed(1)}"/>
          <line class="assets-chart-grid" x1="${plotL}" y1="${baselineY}" x2="${W - padR}" y2="${baselineY}"/>
          <text class="assets-chart-axis-text" x="${isT2 ? padL : W - padR}" y="${isT2 ? padT + 3 : padT - 5}" text-anchor="${isT2 ? 'start' : 'end'}">${escapeText(formatCompactAxis(vMax))}</text>
          ${isT2 ? `<text class="assets-chart-axis-text" x="${padL}" y="${(padT + plotH).toFixed(1)}" text-anchor="start">${escapeText(formatCompactAxis(vMin))}</text>` : ''}
          ${points.length === 1 ? `<line class="assets-chart-single-guide" x1="${plotL}" y1="${activeCoord[1].toFixed(1)}" x2="${W - padR}" y2="${activeCoord[1].toFixed(1)}"/>` : ''}
          ${areaPath ? `<path class="assets-chart-area" d="${areaPath}" fill="url(#assets-net-shade)"/>` : ''}
          ${assetsPath ? `<path class="assets-chart-aux-assets" d="${assetsPath}"/>` : ''}
          ${debtPath ? `<path class="assets-chart-aux-debt" d="${debtPath}"/>` : ''}
          ${netCoords.length > 1 ? `<path class="assets-chart-net" d="${netPath}"/>` : ''}
          <line id="assets-chart-cursor" class="assets-chart-cursor" x1="${activeCoord[0].toFixed(1)}" y1="${padT}" x2="${activeCoord[0].toFixed(1)}" y2="${baselineY}"/>
          <circle id="assets-chart-halo" class="assets-chart-halo" cx="${activeCoord[0].toFixed(1)}" cy="${activeCoord[1].toFixed(1)}" r="7"/>
          <circle id="assets-chart-dot" class="assets-chart-dot" cx="${activeCoord[0].toFixed(1)}" cy="${activeCoord[1].toFixed(1)}" r="3.6"/>
          <text class="assets-chart-x-label" x="${plotL}" y="${H - 4}" text-anchor="start">${escapeText(startLabel)}</text>
          <text class="assets-chart-x-label is-end" x="${W - padR}" y="${H - 4}" text-anchor="end">${escapeText(endLabel)}</text>
        </svg>
        ${points.length <= 1 ? '<p class="assets-trend-baseline-tip">已建立初始资产基线，下次盘点或调账后自动连成趋势曲线</p>' : ''}
      </div>
      ${isT2 ? `<div class="assets-trend-foot">${rangesHtml}${legendHtml}</div>` : rangesHtml}`;

    const updateReadout = idx => {
      if (!points.length) return;
      const clamped = Math.max(0, Math.min(points.length - 1, idx));
      activePointIndex = clamped;
      const pt = points[clamped];
      const prev = clamped > 0 ? points[clamped - 1] : null;
      const rawNet = formatYuan(pt.netCents);
      if (isT2 && rawNet.includes('¥') && rawNet.includes('.')) {
        const sign = pt.netCents < 0 ? '-' : '';
        const digits = money(Math.abs(pt.netCents));
        const dotIdx = digits.indexOf('.');
        $('net-amount').innerHTML = `${sign}<span class="assets-cur">¥</span>${escapeText(digits.slice(0, dotIdx))}<span class="assets-dec">${escapeText(digits.slice(dotIdx))}</span>`;
      } else {
        $('net-amount').textContent = rawNet;
      }
      if (readout) {
        readout.hidden = false;
        $('assets-chart-date').textContent = formatChartDate(pt.at, sameDayPoints);
        const deltaEl = $('assets-chart-delta');
        if (prev) {
          const diff = pt.netCents - prev.netCents;
          deltaEl.textContent = diff === 0 ? '较上节点 持平' : `较上节点 ${formatSignedYuan(diff)}`;
          deltaEl.dataset.tone = diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat';
        } else {
          deltaEl.textContent = points.length > 1 ? '区间起点' : '当前基线';
          deltaEl.dataset.tone = 'flat';
        }
        $('assets-chart-sub').textContent = `资产 ¥${money(pt.assetsCents)} · 负债 ¥${money(pt.debtCents)}`;
      }
      const coord = netCoords[clamped];
      const cursor = $('assets-chart-cursor');
      const halo = $('assets-chart-halo');
      const dot = $('assets-chart-dot');
      if (coord && cursor && halo && dot) {
        const cx = coord[0].toFixed(1);
        const cy = coord[1].toFixed(1);
        cursor.setAttribute('x1', cx);
        cursor.setAttribute('x2', cx);
        halo.setAttribute('cx', cx);
        halo.setAttribute('cy', cy);
        dot.setAttribute('cx', cx);
        dot.setAttribute('cy', cy);
      }
    };

    updateReadout(activePointIndex);

    const svg = panel.querySelector('#assets-trend-svg');
    if (svg && points.length > 1) {
      const pickFromEvent = e => {
        const rect = svg.getBoundingClientRect();
        if (rect.width <= 0) return;
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const svgX = ratio * W;
        const idx = Math.round(((svgX - plotL) / plotW) * (points.length - 1));
        updateReadout(idx);
      };
      svg.addEventListener('pointerdown', e => pickFromEvent(e));
      svg.addEventListener('pointermove', e => {
        if (e.pointerType === 'mouse' && e.buttons === 0) return;
        pickFromEvent(e);
      });
    }

    panel.querySelectorAll('[data-aux]').forEach(btn => {
      btn.onclick = () => {
        if (btn.dataset.aux === 'assets') showAuxAssets = !showAuxAssets;
        else showAuxDebt = !showAuxDebt;
        renderTrendChart(panel, fallbackNetCents);
      };
    });
    panel.querySelectorAll('[data-chart-range]').forEach(btn => {
      btn.onclick = () => {
        const nextRange = btn.dataset.chartRange;
        if (!nextRange || nextRange === chartRange) return;
        chartRange = nextRange;
        activePointIndex = -1;
        renderTrendChart(panel, fallbackNetCents);
      };
    });
  }

  /* ==================== 4. Single-Account Balance Timeline ==================== */
  function collapseUnchangedCheckups(items) {
    const out = [];
    let collapsedCount = 0;
    for (const item of items) {
      const isUnchangedCheckup =
        item.eventType === 'CHECKUP' &&
        item.previousCents !== null &&
        item.previousCents === item.amountCents;
      const prev = out[out.length - 1];
      if (
        isUnchangedCheckup &&
        prev &&
        prev._unchangedCheckup &&
        (prev.description || '') === (item.description || '')
      ) {
        prev._repeatCount = (prev._repeatCount || 1) + 1;
        collapsedCount++;
      } else {
        out.push({ ...item, _unchangedCheckup: isUnchangedCheckup, _repeatCount: 1 });
      }
    }
    return { rows: out, collapsedCount };
  }

  function formatAccountDeltaBadge(item, isDebt) {
    if (assetsHidden) return { text: '****', tone: 'flat' };
    if (item.previousCents === null || item.previousCents === undefined) {
      return { text: '初始记录', tone: 'init' };
    }
    const diff = item.amountCents - item.previousCents;
    if (diff === 0) {
      const repeat = item._repeatCount > 1 ? ` · 连续${item._repeatCount}次` : '';
      return { text: `已核对无变化${repeat}`, tone: 'flat' };
    }
    if (isDebt) {
      return diff < 0
        ? { text: `-¥${money(Math.abs(diff))}`, tone: 'good' }
        : { text: `+¥${money(diff)}`, tone: 'warn' };
    }
    return diff > 0
      ? { text: `+¥${money(diff)}`, tone: 'good' }
      : { text: `-¥${money(Math.abs(diff))}`, tone: 'muted' };
  }

  function renderAccountTimeline(account) {
    const section = $('account-history-section');
    if (!section || !account) return;
    if (!native?.assetHistory) {
      section.hidden = true;
      return;
    }
    let response;
    try {
      response = JSON.parse(native.assetHistory(JSON.stringify({ accountUid: account.uid, limit: 100 })));
    } catch (_) {
      section.hidden = true;
      return;
    }
    if (!response?.ok || !Array.isArray(response.items) || !response.items.length) {
      section.hidden = true;
      return;
    }

    section.hidden = false;
    const rawItems = response.items;
    const isDebt = account.type === 'LIABILITY';
    let showAllRecords = false;
    let expandedAllRows = false;

    const paint = () => {
      const { rows: deduped, collapsedCount } = collapseUnchangedCheckups(rawItems);
      const activeList = showAllRecords ? rawItems : deduped;
      const visibleList = expandedAllRows ? activeList : activeList.slice(0, 5);
      const remaining = activeList.length - visibleList.length;

      section.innerHTML = `<div class="account-history-head">
          <h3>近期变动时间轴</h3>
          ${collapsedCount > 0 ? `<button type="button" class="account-history-filter" data-history-toggle-all>${showAllRecords ? '精简无变化' : `显示全部 (${rawItems.length})`}</button>` : `<span class="account-history-count">共 ${rawItems.length} 条</span>`}
        </div>
        <ul class="account-history-list">
          ${visibleList.map((item, idx) => {
            const tag = EVENT_LABELS[item.eventType] || '记录';
            const badge = formatAccountDeltaBadge(item, isDebt);
            const balanceText = assetsHidden ? '****' : `¥${money(item.amountCents)}`;
            return `<li class="account-history-item${idx === 0 ? ' is-latest' : ''}">
              <span class="account-history-dot${idx === 0 ? ' is-fill' : ''}" aria-hidden="true"></span>
              <div class="account-history-left">
                <div class="account-history-meta">
                  <time>${escapeText(formatShortDateTime(item.at))}</time>
                  <span class="account-history-tag" data-event="${escapeText(item.eventType)}">${escapeText(tag)}</span>
                </div>
                ${item.description ? `<p class="account-history-note">${escapeText(item.description)}</p>` : ''}
              </div>
              <div class="account-history-right">
                <strong>${escapeText(balanceText)}</strong>
                <span class="account-history-delta" data-tone="${badge.tone}">${escapeText(badge.text)}</span>
              </div>
            </li>`;
          }).join('')}
        </ul>
        ${remaining > 0 ? `<button type="button" class="account-history-more" data-history-expand>查看全部 (${activeList.length} 条)</button>` : ''}`;

      const toggleAllBtn = section.querySelector('[data-history-toggle-all]');
      if (toggleAllBtn) toggleAllBtn.onclick = () => {
        showAllRecords = !showAllRecords;
        paint();
      };
      const expandBtn = section.querySelector('[data-history-expand]');
      if (expandBtn) expandBtn.onclick = () => {
        expandedAllRows = true;
        paint();
      };
    };

    paint();
  }

  /* ==================== 5. 3-Minute Rapid Checkup Wizard ==================== */
  function ensureCheckupBindings() {
    if (checkupDomBound) return;
    const form = $('asset-checkup-form');
    if (!form) return;
    checkupDomBound = true;

    const amountInput = $('asset-checkup-amount');
    const amountError = $('asset-checkup-amount-error');
    checkupAmountField = window.LedgerAccountFx.bindAccountAmount(amountInput, amountError, cents => {
      updateCheckupDifference(cents);
    });
    checkupFx = window.LedgerAccountFx.bindFxConverter({
      toggle: $('checkup-fx-toggle'),
      panel: $('checkup-fx-panel'),
      currency: $('checkup-fx-currency'),
      qty: $('checkup-fx-qty'),
      rate: $('checkup-fx-rate'),
      hint: $('checkup-fx-hint'),
      amountInput,
      amountField: checkupAmountField,
    });

    $('asset-checkup-back').onclick = () => handleBack();
    $('asset-checkup-prev').onclick = () => stepPreviousCard();
    $('asset-checkup-finish-early').onclick = () => submitCheckupBatch();
    const reminderBtn = $('asset-checkup-reminder-btn');
    if (reminderBtn) reminderBtn.onclick = () => openCheckupReminderSheet();
    $('asset-checkup-unchanged').onclick = () => confirmCurrentCard(true);
    form.onsubmit = e => {
      e.preventDefault();
      confirmCurrentCard(false);
    };
  }

  function readLatestAccountTimestamp(accountUid) {
    if (!native?.assetHistory) return 0;
    try {
      const res = JSON.parse(native.assetHistory(JSON.stringify({ accountUid, limit: 1 })));
      return res?.ok && res.items?.[0]?.at ? res.items[0].at : 0;
    } catch (_) {
      return 0;
    }
  }

  function openAssetCheckup(fromPage = 'assets') {
    if (!accounts.length) {
      openAccountAdd(fromPage);
      return;
    }
    ensureCheckupBindings();
    const book = ledgerView?.summary?.plans?.book || 'ledger.db';
    const queue = accounts.map(acct => ({
      ...acct,
      lastAt: readLatestAccountTimestamp(acct.uid),
    }));
    checkupSession = {
      book,
      returnPage: ['home', 'global-search'].includes(fromPage) ? fromPage : 'assets',
      queue,
      index: 0,
      checked: new Map(),
      completed: false,
    };
    $('asset-checkup-wizard').hidden = false;
    $('asset-checkup-report').hidden = true;
    renderCheckupCard();
    go('asset-checkup', null, false);
    $('asset-checkup-title').focus({ preventScroll: true });
  }

  function syncCheckupLiveRibbon(liveCents) {
    const ribbonEl = $('asset-checkup-live-ribbon');
    if (!ribbonEl || !checkupSession) return;
    const { queue, index, checked } = checkupSession;
    const total = queue.length;
    const curAcct = queue[index];
    let netDeltaCents = 0;
    let changedCnt = 0;
    for (const q of queue) {
      const isCurrentLive = curAcct && q.id === curAcct.id && liveCents !== undefined && !Number.isNaN(liveCents);
      const draft = checked.get(q.id);
      if (!isCurrentLive && !draft) continue;
      const cents = isCurrentLive ? liveCents : draft.cents;
      const rawDiff = cents - q.amountCents;
      if (rawDiff !== 0) changedCnt++;
      netDeltaCents += q.type === 'LIABILITY' ? -rawDiff : rawDiff;
    }
    const sparkSvg = '<svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor" aria-hidden="true"><path d="M12 2.5 14.5 9.5 21.5 12 14.5 14.5 12 21.5 9.5 14.5 2.5 12 9.5 9.5Z"/></svg>';
    if (checked.size === 0 && changedCnt === 0) {
      ribbonEl.innerHTML = `<span class="chk-ribbon-lead">${sparkSvg}<span>逐卡核对实际余额 · 无变化点左键秒过</span></span><span class="chk-ribbon-pill">共 ${total} 户</span>`;
    } else {
      const tone = netDeltaCents > 0 ? 'up' : netDeltaCents < 0 ? 'down' : 'flat';
      const deltaTxt = netDeltaCents === 0 ? '本批净值持平' : `本批实时 ${formatSignedYuan(netDeltaCents)}`;
      const leadTxt = checked.size > 0
        ? `已核对 <b>${checked.size}</b> 户（${changedCnt ? `${changedCnt} 户变动` : '均一致'}）`
        : `当前试算 · <b>${changedCnt}</b> 户待更新`;
      ribbonEl.innerHTML = `<span class="chk-ribbon-lead">${sparkSvg}<span>${leadTxt}</span></span><span class="chk-ribbon-pill" data-tone="${tone}">${escapeText(deltaTxt)}</span>`;
    }
  }

  function updateCheckupDifference(cents) {
    if (!checkupSession) return;
    const acct = checkupSession.queue[checkupSession.index];
    if (!acct) return;
    const debt = acct.type === 'LIABILITY';
    $('asset-checkup-original').textContent = '¥' + money(acct.amountCents);
    const diffEl = $('asset-checkup-difference');
    const delta = cents === undefined ? null : cents - acct.amountCents;
    const good = delta !== null && ((!debt && delta > 0) || (debt && delta < 0));
    const warn = delta !== null && ((!debt && delta < 0) || (debt && delta > 0));
    if (LedgerThemes.isExtended()) {
      diffEl.textContent = delta === null ? '待输入' : delta === 0 ? '与上次一致' : `${good ? '▲ ' : '▼ '}${formatSignedYuan(delta)}`;
      diffEl.dataset.tone = delta === null || delta === 0 ? 'flat' : good ? 'good' : 'warn';
    } else {
      diffEl.textContent = delta === null ? '—' : delta === 0 ? '无变化' : formatSignedYuan(delta);
    }
    diffEl.classList.toggle('positive', Boolean(good));
    diffEl.classList.toggle('negative', Boolean(warn));
    syncCheckupLiveRibbon(cents);
  }

  function renderCheckupQuickChips(acct, parsed) {
    const host = $('asset-checkup-quick-chips');
    if (!host) return;
    const fxOpen = !$('checkup-fx-panel')?.hidden;
    const amountInput = $('asset-checkup-amount');
    const qtyInput = $('checkup-fx-qty');
    const code = $('checkup-fx-currency')?.value || parsed.fx?.code || 'USDT';

    if (fxOpen && qtyInput) {
      const origQty = parsed.fx?.qty || '';
      const hasQty = Boolean((qtyInput.value || '').trim() || origQty);
      host.innerHTML = `${hasQty ? `<button type="button" data-chk-chip="fx-live">⚡ 按实时重算</button>` : ''}
        ${origQty ? `<button type="button" data-chk-chip="fx-reset">恢复 ${escapeText(origQty)} ${escapeText(code)}</button>` : ''}
        <button type="button" data-chk-chip="fx-add-100">+100 ${escapeText(code)}</button>
        <button type="button" data-chk-chip="fx-add-500">+500 ${escapeText(code)}</button>
        <button type="button" data-chk-chip="fx-close">直接改 ¥</button>`;
    } else {
      host.innerHTML = `<button type="button" data-chk-chip="rmb-reset">恢复原值</button>
        <button type="button" data-chk-chip="rmb-add-100">+¥100</button>
        <button type="button" data-chk-chip="rmb-add-1000">+¥1,000</button>
        <button type="button" data-chk-chip="rmb-zero">清零</button>`;
    }

    host.querySelectorAll('[data-chk-chip]').forEach(btn => {
      btn.onclick = () => {
        const act = btn.dataset.chkChip;
        if (act === 'fx-live') {
          if (!qtyInput.value.trim() && parsed.fx?.qty) qtyInput.value = parsed.fx.qty;
          checkupFx.applyLiveNow?.();
        } else if (act === 'fx-reset' && parsed.fx) {
          qtyInput.value = parsed.fx.qty;
          qtyInput.dispatchEvent(new Event('input'));
        } else if (act === 'fx-add-100' || act === 'fx-add-500') {
          const step = act === 'fx-add-100' ? 100 : 500;
          const cur = Number(String(qtyInput.value || '0').replace(/,/g, '')) || 0;
          qtyInput.value = String(Math.round((cur + step) * 10000) / 10000);
          qtyInput.dispatchEvent(new Event('input'));
        } else if (act === 'fx-close') {
          $('checkup-fx-toggle')?.click();
          renderCheckupQuickChips(acct, parsed);
          amountInput?.focus();
        } else if (act === 'rmb-reset') {
          amountInput.value = money(acct.amountCents);
          checkupAmountField.reset();
        } else if (act === 'rmb-add-100' || act === 'rmb-add-1000') {
          const addCents = act === 'rmb-add-100' ? 10_000 : 100_000;
          const cur = window.LedgerAccountFx.parseAccountAmount(amountInput.value);
          const base = cur.error ? acct.amountCents : cur.cents;
          amountInput.value = money(Math.min(99_999_999_999, base + addCents));
          checkupAmountField.reset();
        } else if (act === 'rmb-zero') {
          amountInput.value = '0.00';
          checkupAmountField.reset();
        }
      };
    });
  }

  function renderCheckupCard() {
    if (!checkupSession) return;
    const { queue, index, checked } = checkupSession;
    const total = queue.length;
    const acct = queue[index];
    const debt = acct.type === 'LIABILITY';
    const group = accountAssetGroup(acct);
    const bucketKey = accountBucketOf(acct);
    const bucketLabel = window.LedgerAccountFx?.ACCOUNT_BUCKET_META?.[bucketKey]?.label;
    const isT2 = LedgerThemes.isExtended();

    $('asset-checkup-step').textContent = `${index + 1} / ${total}`;
    $('asset-checkup-bar').style.width = `${((index + 1) / total) * 100}%`;

    const lampsEl = $('asset-checkup-lamps');
    if (lampsEl) {
      lampsEl.innerHTML = queue.map((q, i) => {
        const cls = checked.has(q.id) && i !== index ? ' is-done' : i === index ? ' is-cur' : '';
        return `<span class="chk-lamp${cls}"></span>`;
      }).join('');
    }

    const ribbonEl = $('asset-checkup-live-ribbon');
    if (ribbonEl) {
      let netDeltaCents = 0;
      let changedCnt = 0;
      for (const q of queue) {
        const draft = checked.get(q.id);
        if (!draft) continue;
        const rawDiff = draft.cents - q.amountCents;
        if (rawDiff !== 0) changedCnt++;
        netDeltaCents += q.type === 'LIABILITY' ? -rawDiff : rawDiff;
      }
      const sparkSvg = '<svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor" aria-hidden="true"><path d="M12 2.5 14.5 9.5 21.5 12 14.5 14.5 12 21.5 9.5 14.5 2.5 12 9.5 9.5Z"/></svg>';
      if (checked.size === 0) {
        ribbonEl.innerHTML = `<span class="chk-ribbon-lead">${sparkSvg}<span>逐卡核对实际余额 · 无变化点左键秒过</span></span><span class="chk-ribbon-pill">共 ${total} 户</span>`;
      } else {
        const tone = netDeltaCents > 0 ? 'up' : netDeltaCents < 0 ? 'down' : 'flat';
        const deltaTxt = netDeltaCents === 0 ? '本批净值持平' : `本批实时 ${formatSignedYuan(netDeltaCents)}`;
        ribbonEl.innerHTML = `<span class="chk-ribbon-lead">${sparkSvg}<span>已核对 <b>${checked.size}</b> 户（${changedCnt ? `${changedCnt} 户更新` : '均一致'}）</span></span><span class="chk-ribbon-pill" data-tone="${tone}">${escapeText(deltaTxt)}</span>`;
      }
    }

    const ghost1 = $('asset-checkup-ghost-1');
    const ghost2 = $('asset-checkup-ghost-2');
    if (ghost1) {
      const nextAcct = queue[index + 1];
      ghost1.hidden = !nextAcct;
      if (nextAcct) {
        ghost1.innerHTML = `<span>下一张 (${index + 2}/${total})：${escapeText(nextAcct.name)}</span><span class="chk-ghost-amt">上次 ${nextAcct.type === 'LIABILITY' ? '-' : ''}¥${money(nextAcct.amountCents)}</span>`;
      }
    }
    if (ghost2) {
      ghost2.hidden = index + 2 >= total;
    }

    const earlyBtn = $('asset-checkup-finish-early');
    earlyBtn.hidden = checked.size === 0;
    if (checked.size > 0) earlyBtn.textContent = isT2 ? `先存已核(${checked.size})` : `完成(${checked.size})`;

    const prevBtn = $('asset-checkup-prev');
    if (prevBtn) {
      if (isT2) {
        prevBtn.hidden = false;
        prevBtn.disabled = index === 0;
      } else {
        prevBtn.hidden = index === 0;
      }
    }

    $('asset-checkup-icon').innerHTML = `<span class="assets-row-icon" data-kind="${escapeText(acct.kind)}" data-group="${group}">${accountSymbol(acct.kind)}</span>`;
    $('asset-checkup-name').textContent = acct.name;
    const badge = $('asset-checkup-badge');
    badge.textContent = debt ? '信用负债' : (bucketLabel || assetGroupTitles[group] || '资产');
    badge.dataset.debt = String(debt);
    badge.dataset.bucket = bucketKey;

    const daysAgo = acct.lastAt > 0 ? Math.max(0, Math.floor((Date.now() - acct.lastAt) / 86_400_000)) : null;
    const timeText = daysAgo === null ? '首次核对' : daysAgo === 0 ? '今日已核对' : `${daysAgo} 天前`;
    $('asset-checkup-last').textContent = `上次记录：${timeText} · ¥${money(acct.amountCents)}`;
    $('asset-checkup-amount-label').textContent = debt ? '当前实际欠款' : '当前实际余额';

    const savedDraft = checked.get(acct.id);
    const activeDescription = savedDraft ? savedDraft.description : acct.description;
    const activeCents = savedDraft ? savedDraft.cents : acct.amountCents;
    const parsed = window.LedgerAccountFx.parseFxNote(activeDescription);

    $('asset-checkup-amount').value = money(activeCents);
    $('asset-checkup-note').value = parsed.userNote;
    window.LedgerAccountFx.writeAccountError($('asset-checkup-error'), '');

    checkupFx.reset();
    window.LedgerLiveFx?.refresh?.(false);
    if (parsed.fx) {
      checkupFx.openWith({ code: parsed.fx.code, qty: parsed.fx.qty, rate: parsed.fx.rate });
      const hint = $('checkup-fx-hint');
      const liveNow = window.LedgerLiveFx?.rateFor?.(parsed.fx.code) || window.LedgerAccountFx.loadFxRates()[parsed.fx.code];
      if (hint && liveNow && Math.abs(Number(liveNow) - Number(parsed.fx.rate)) > 0.0005 && !savedDraft) {
        const fmtLive = window.LedgerLiveFx?.formatRate ? window.LedgerLiveFx.formatRate(liveNow) : String(liveNow);
        hint.textContent = `上次持仓 ${parsed.fx.qty} ${parsed.fx.code} @ ${parsed.fx.rate}；点下方「⚡ 按实时重算」应用今日 ¥${fmtLive}`;
      }
    } else {
      const pref = typeof accountPreferredFx === 'function' ? accountPreferredFx(acct.kind) : '';
      if (pref) {
        const liveRate = window.LedgerLiveFx?.rateFor?.(pref) || window.LedgerAccountFx.loadFxRates()[pref] || 7.24;
        checkupFx.openWith({ code: pref, qty: '', rate: String(liveRate) }, { useLiveRate: true });
      }
    }

    let checkupSyncedSession = savedDraft?.cryptoSyncResult || null;
    const renderCheckupCryptoBar = () => {
      window.LedgerLiveFx?.mountCryptoSyncBar?.({
        barEl: $('checkup-crypto-sync-bar'),
        kind: acct.kind,
        accountUid: acct.uid,
        sessionResult: checkupSyncedSession,
        onApplyValuation: res => {
          checkupSyncedSession = res;
          $('asset-checkup-amount').value = money(res.totalCnyCents);
          checkupAmountField.reset();
          if (res.singleFx && res.singleFx.code) {
            checkupFx.openWith({ code: res.singleFx.code, qty: res.singleFx.qty, rate: res.singleFx.rate }, { useLiveRate: true });
          } else {
            checkupFx.reset();
            if (res.summaryNote) $('asset-checkup-note').value = res.summaryNote;
          }
          renderCheckupQuickChips(acct, parsed);
          renderCheckupCryptoBar();
        },
        onSessionClear: () => {
          checkupSyncedSession = null;
        },
      });
    };
    renderCheckupCryptoBar();

    checkupAmountField.reset();
    updateCheckupDifference(activeCents);
    renderCheckupQuickChips(acct, parsed);

    const fxToggleBtn = $('checkup-fx-toggle');
    if (fxToggleBtn && isT2 && !fxToggleBtn._quickHooked) {
      fxToggleBtn._quickHooked = true;
      fxToggleBtn.addEventListener('click', () => {
        if (!checkupSession) return;
        const curAcct = checkupSession.queue[checkupSession.index];
        if (!curAcct) return;
        const curDraft = checkupSession.checked.get(curAcct.id);
        const curParsed = window.LedgerAccountFx.parseFxNote(curDraft ? curDraft.description : curAcct.description);
        renderCheckupQuickChips(curAcct, curParsed);
      });
    }

    const queueCard = $('asset-checkup-queue-card');
    if (queueCard) {
      const remCnt = Math.max(0, total - checked.size - (checked.has(acct.id) ? 0 : 1));
      queueCard.innerHTML = `<div class="chk-queue-head">
          <span>本轮盘点队列进度</span>
          <span class="chk-queue-rem">${remCnt > 0 ? `剩余 ${remCnt} 户` : '最后一户'}</span>
        </div>
        <div class="chk-queue-pills">${queue.map((q, idx) => {
          const isCur = idx === index;
          const d = checked.get(q.id);
          if (isCur) {
            return `<button type="button" class="chk-q-chip is-cur" data-jump-idx="${idx}">● ${escapeText(q.name)} 核对中</button>`;
          }
          if (d) {
            const rawDiff = d.cents - q.amountCents;
            const netImpact = q.type === 'LIABILITY' ? -rawDiff : rawDiff;
            const suffix = rawDiff === 0 ? '一致' : formatSignedYuan(netImpact);
            const cls = netImpact > 0 ? 'is-up' : netImpact < 0 ? 'is-down' : 'is-done';
            return `<button type="button" class="chk-q-chip ${cls}" data-jump-idx="${idx}">✓ ${escapeText(q.name)} ${escapeText(suffix)}</button>`;
          }
          return `<button type="button" class="chk-q-chip is-pending" data-jump-idx="${idx}">${escapeText(q.name)}</button>`;
        }).join('')}</div>`;
      queueCard.querySelectorAll('[data-jump-idx]').forEach(chip => {
        chip.onclick = () => {
          const targetIdx = Number(chip.dataset.jumpIdx);
          if (Number.isFinite(targetIdx) && targetIdx >= 0 && targetIdx < total && targetIdx !== checkupSession.index) {
            checkupSession.index = targetIdx;
            renderCheckupCard();
          }
        };
      });
    }

    const isLast = index === total - 1;
    if (isT2) {
      $('asset-checkup-unchanged').textContent = isLast ? '✓ 无变化，完成' : '✓ 无变化，下一张';
      $('asset-checkup-confirm').textContent = isLast ? '完成盘点 ✓' : '更新余额，下一张 ›';
    } else {
      $('asset-checkup-unchanged').textContent = isLast ? '无变化，完成' : '无变化，下一个';
      $('asset-checkup-confirm').textContent = isLast ? '完成盘点' : '确认更新，下一个';
    }
  }

  function stepPreviousCard() {
    if (!checkupSession || checkupSession.index <= 0) return;
    checkupSession.index -= 1;
    renderCheckupCard();
  }

  function confirmCurrentCard(unchanged) {
    if (!checkupSession) return;
    const acct = checkupSession.queue[checkupSession.index];
    if (!acct) return;

    if (unchanged) {
      checkupSession.checked.set(acct.id, {
        id: acct.id,
        uid: acct.uid,
        expectedCents: acct.amountCents,
        cents: acct.amountCents,
        amount: (acct.amountCents / 100).toFixed(2),
        description: acct.description,
      });
    } else {
      const validated = checkupAmountField.validate();
      if (!validated) return;
      const nextDescription = checkupFx.compose($('asset-checkup-note').value);
      checkupSession.checked.set(acct.id, {
        id: acct.id,
        uid: acct.uid,
        expectedCents: acct.amountCents,
        cents: validated.cents,
        amount: validated.amount,
        description: nextDescription,
      });
    }

    if (checkupSession.index < checkupSession.queue.length - 1) {
      checkupSession.index += 1;
      const card = $('asset-checkup-card');
      card.classList.remove('is-stepping');
      void card.offsetWidth;
      card.classList.add('is-stepping');
      renderCheckupCard();
    } else {
      submitCheckupBatch();
    }
  }

  function submitCheckupBatch() {
    if (!checkupSession || !checkupSession.checked.size) return;
    if (!native?.commitAssetCheckup) {
      window.LedgerAccountFx.writeAccountError($('asset-checkup-error'), '请在 Android 应用中提交盘点');
      return;
    }
    const items = Array.from(checkupSession.checked.values()).map(item => ({
      id: item.id,
      uid: item.uid,
      expectedCents: item.expectedCents,
      amount: item.amount,
      description: item.description,
    }));
    let result;
    try {
      result = JSON.parse(native.commitAssetCheckup(JSON.stringify({
        book: checkupSession.book,
        items,
      })));
    } catch (_) {
      window.LedgerAccountFx.writeAccountError($('asset-checkup-error'), '盘点提交失败，请重试');
      return;
    }
    if (!result.ok) {
      if ('conflictAccountId' in result) {
        refresh();
        drawAssets();
      }
      window.LedgerAccountFx.writeAccountError($('asset-checkup-error'), result.error || '盘点提交失败');
      return;
    }

    checkupSession.completed = true;
    invalidateCache();
    refresh();
    drawAssets();
    renderCheckupReport(result);
  }

  function renderCheckupReport(summary) {
    lastCheckupSummary = summary;
    $('asset-checkup-wizard').hidden = true;
    $('asset-checkup-finish-early').hidden = true;
    $('asset-checkup-step').textContent = '已完成';
    $('asset-checkup-bar').style.width = '100%';
    const lampsEl = $('asset-checkup-lamps');
    if (lampsEl && checkupSession?.queue) {
      lampsEl.innerHTML = checkupSession.queue.map(() => '<span class="chk-lamp is-done"></span>').join('');
    }

    const isT2 = LedgerThemes.isExtended();
    const netDiff = summary.afterNetCents - summary.beforeNetCents;
    const pctText = summary.beforeNetCents > 0 && netDiff !== 0
      ? ` (${netDiff > 0 ? '+' : ''}${((netDiff * 100) / summary.beforeNetCents).toFixed(2)}%)`
      : '';
    const diffBadge = netDiff === 0
      ? '较盘点前 持平'
      : `较盘点前 ${formatSignedYuan(netDiff)}${pctText}`;
    const diffTone = netDiff > 0 ? 'up' : netDiff < 0 ? 'down' : 'flat';

    const topChanged = (summary.deltas || []).filter(d => d.deltaCents !== 0).slice(0, 3);
    const rec = summary.reconciliation;
    const recGap = rec ? Number(rec.unexplainedGapCents || 0) : 0;
    const recGapLabel = !rec ? '' : Math.abs(recGap) <= 1000
      ? '账实基本吻合'
      : recGap < 0
      ? `未记流出/回撤 ${formatYuan(Math.abs(recGap))}`
      : `含投资浮盈/未记收入 ${formatSignedYuan(recGap)}`;
    const recMarkup = rec ? `
        <div class="checkup-reconcile-box" id="checkup-reconcile-box">
          <div class="checkup-reconcile-head">
            <h3>账实差额只读透视（近 ${rec.daysSpan} 天）</h3>
            <span class="checkup-reconcile-badge" data-tone="${Math.abs(recGap) <= 1000 ? 'ok' : recGap < 0 ? 'warn' : 'up'}">${escapeText(recGapLabel)}</span>
          </div>
          <dl class="checkup-reconcile-grid">
            <div><dt>期间账本结余</dt><dd>${escapeText(formatSignedYuan(rec.ledgerSurplusCents))}</dd></div>
            <div><dt>实际净值变动</dt><dd>${escapeText(formatSignedYuan(rec.actualNetDeltaCents))}</dd></div>
            <div><dt>市值/未记差额</dt><dd class="${recGap >= 0 ? 'is-pos' : 'is-neg'}">${escapeText(formatSignedYuan(recGap))}</dd></div>
          </dl>
          ${recGap < -1000 ? '<button type="button" class="checkup-reconcile-action" id="checkup-reconcile-quick">去补记 / 导账单 ›</button>' : ''}
        </div>` : '';

    const report = $('asset-checkup-report');
    report.hidden = false;

    if (isT2) {
      const rw = resolveRunway();
      const rwTxt = formatRunwayMonths(rw?.months) || '待解锁';
      const breakdown = computeBucketBreakdown();
      const nonZeroBuckets = breakdown.items.filter(i => i.amountCents > 0);
      const liquidSteadyPct = breakdown.items
        .filter(i => i.key === 'LIQUID' || i.key === 'STEADY')
        .reduce((s, i) => s + i.pct, 0);
      const celebrateArt = `${window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/'}assets-checkup-clay.webp`;
      const sparkSvg = '<svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor" aria-hidden="true"><path d="M12 2.5 14.5 9.5 21.5 12 14.5 14.5 12 21.5 9.5 14.5 2.5 12 9.5 9.5Z"/></svg>';
      const todayIso = localTime(Date.now()).slice(0, 10).replace(/-/g, '.');

      report.innerHTML = `<div class="checkup-report-scroll">
          <article class="checkup-ticket-shell">
            <div class="checkup-ticket-stage">
              <div class="checkup-ticket-hero-grid">
                <div>
                  <span class="checkup-report-kicker">${todayIso} · 本期资产盘点战报</span>
                  <strong class="checkup-report-net">${escapeText(formatYuan(summary.afterNetCents))}</strong>
                  <span class="checkup-report-diff" data-tone="${diffTone}">${escapeText(diffBadge)}</span>
                </div>
                <img class="checkup-celebrate-art" src="${celebrateArt}" alt="" width="144" height="144" decoding="async" draggable="false"/>
              </div>
              <dl class="assets-summary-pair assets-metrics-strip checkup-metrics-strip">
                <div><dt>盘点后总资产</dt><dd>¥${money(summary.afterAssetsCents)}</dd></div>
                <div><dt>盘点后总负债</dt><dd>${summary.afterDebtCents > 0 ? `-¥${money(summary.afterDebtCents)}` : '¥0.00'}</dd></div>
                <div><dt>最新自由跑道</dt><dd class="is-coral">${escapeText(rwTxt)}</dd></div>
              </dl>
            </div>
            ${rec ? `<div class="assets-cockpit-seam" aria-hidden="true"><span class="assets-seam-line"></span></div><div class="checkup-ticket-dock">${recMarkup}</div>` : ''}
          </article>

          <section class="checkup-top-sec">
            <header class="checkup-top-head">
              <h3>${topChanged.length ? '本期变动最大账户' : '核对明细'}</h3>
              <span>${summary.checkedCount} 户已核 · ${summary.changedCount} 户更新</span>
            </header>
            <div class="checkup-top-card">
              ${topChanged.length ? `<ul class="checkup-report-list">${topChanged.map(d => {
                const impact = d.netImpactCents;
                const tone = impact > 0 ? 'good' : 'warn';
                return `<li>
                  <span class="assets-row-icon" data-kind="${escapeText(d.kind)}" data-group="${d.type === 'LIABILITY' ? 'debt' : accountAssetGroup(d)}">${accountSymbol(d.kind)}</span>
                  <div class="checkup-report-item-copy">
                    <strong>${escapeText(d.name)}</strong>
                    <small>¥${money(d.beforeCents)} → ¥${money(d.afterCents)}</small>
                  </div>
                  <span class="checkup-report-impact" data-tone="${tone}">${escapeText(formatSignedYuan(impact))}</span>
                </li>`;
              }).join('')}</ul>` : '<p class="checkup-report-unchanged">全部已核账户均与上次记录一致，账实相符。</p>'}
            </div>
          </section>

          ${nonZeroBuckets.length ? `<div class="checkup-buckets-strip">
            <div class="checkup-buckets-head">
              <span>盘点后四笔钱最新配比</span>
              <strong>流动安全垫占比 ${liquidSteadyPct.toFixed(1)}%</strong>
            </div>
            <div class="assets-alloc-bar is-bucket" aria-hidden="true">${nonZeroBuckets.map(item =>
              `<span data-bucket="${item.key}" style="--alloc-w:${item.pct.toFixed(2)}%"></span>`
            ).join('')}</div>
          </div>` : ''}

          <div class="checkup-share-strip">
            <div class="checkup-share-copy">
              <span class="checkup-share-check" aria-hidden="true">✓</span>
              <div>
                <strong>默认隐去金额 · 仅晒比例与跑道</strong>
                <small>生成 1080P 离线打卡手账卡</small>
              </div>
            </div>
            <button type="button" class="checkup-poster-pill" id="checkup-share-poster">${sparkSvg}<span>晒战报 ›</span></button>
          </div>
        </div>
        <footer class="checkup-report-actions">
          <button type="button" class="asset-checkup-btn-secondary" id="checkup-view-trend">查看净值曲线</button>
          <button type="button" class="asset-checkup-btn-primary" id="checkup-done-assets">完成并返回资产</button>
        </footer>`;
    } else {
      report.innerHTML = `<article class="checkup-report-card">
          <div class="checkup-report-hero">
            <span class="checkup-report-kicker">本期盘点战报</span>
            <strong class="checkup-report-net">${escapeText(formatYuan(summary.afterNetCents))}</strong>
            <span class="checkup-report-diff" data-tone="${diffTone}">${escapeText(diffBadge)}</span>
            <p class="checkup-report-meta">已核对 ${summary.checkedCount} 个账户 · ${summary.changedCount} 个余额更新</p>
          </div>
          <dl class="checkup-report-totals">
            <div><dt>盘点后总资产</dt><dd>¥${money(summary.afterAssetsCents)}</dd></div>
            <div><dt>盘点后总负债</dt><dd>¥${money(summary.afterDebtCents)}</dd></div>
          </dl>
          <div class="checkup-report-top">
            <h3>${topChanged.length ? '变动最大的账户' : '核对明细'}</h3>
            ${topChanged.length ? `<ul class="checkup-report-list">${topChanged.map(d => {
              const impact = d.netImpactCents;
              const tone = impact > 0 ? 'good' : 'warn';
              return `<li>
                <span class="assets-row-icon" data-kind="${escapeText(d.kind)}" data-group="${d.type === 'LIABILITY' ? 'debt' : accountAssetGroup(d)}">${accountSymbol(d.kind)}</span>
                <div class="checkup-report-item-copy">
                  <strong>${escapeText(d.name)}</strong>
                  <small>¥${money(d.beforeCents)} → ¥${money(d.afterCents)}</small>
                </div>
                <span class="checkup-report-impact" data-tone="${tone}">${escapeText(formatSignedYuan(impact))}</span>
              </li>`;
            }).join('')}</ul>` : '<p class="checkup-report-unchanged">全部已核账户均与上次记录一致，账实相符。</p>'}
          </div>
          ${recMarkup}
          <button type="button" class="checkup-poster-cta" id="checkup-share-poster">
            <i class="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i>
            <span>生成晒单战报卡（默认隐藏金额）</span>
          </button>
        </article>
        <footer class="checkup-report-actions">
          <button type="button" class="asset-checkup-btn-secondary" id="checkup-view-trend">查看资产走势</button>
          <button type="button" class="asset-checkup-btn-primary" id="checkup-done-assets">返回我的资产</button>
        </footer>`;
    }

    const reconcileQuick = $('checkup-reconcile-quick');
    if (reconcileQuick) {
      reconcileQuick.onclick = () => {
        checkupSession = null;
        if (window.NextGenGrowth?.openSmartEntryDialog) {
          go('home', null, false);
          window.NextGenGrowth.openSmartEntryDialog('smart');
        } else {
          go('import', null, false);
        }
      };
    }
    $('checkup-share-poster').onclick = () => {
      window.LedgerCfoGrowth?.openCheckupPoster(summary);
    };
    $('checkup-view-trend').onclick = () => {
      checkupSession = null;
      assetsViewMode = 'trend';
      activePointIndex = -1;
      go('assets', null, false);
    };
    $('checkup-done-assets').onclick = () => {
      checkupSession = null;
      go('assets', null, false);
    };
  }

  function handleBack() {
    if (!checkupSession || checkupSession.completed || checkupSession.checked.size === 0) {
      const dest = checkupSession?.returnPage || 'assets';
      checkupSession = null;
      go(dest, null, false);
      return;
    }
    const count = checkupSession.checked.size;
    showSheet(
      '退出本次盘点？',
      `<p class="sheet-copy">已核对 ${count} 个账户，可直接保存已核对进度，或放弃本次盘点。</p>
       <div class="sheet-actions">
         <button type="button" id="checkup-discard-exit">放弃退出</button>
         <button type="button" class="primary" id="checkup-save-partial">保存已核 (${count})</button>
       </div>`,
      'checkup-exit'
    );
    $('checkup-discard-exit').onclick = () => {
      const dest = checkupSession?.returnPage || 'assets';
      checkupSession = null;
      closeSheet();
      go(dest, null, false);
    };
    $('checkup-save-partial').onclick = () => {
      closeSheet();
      submitCheckupBatch();
    };
  }

  const api = {
    renderHomeWealth,
    renderAssetsAllocation,
    activeBucketFilter: () => bucketFilter,
    clearBucketFilter: () => { bucketFilter = ''; },
    computeBucketBreakdown,
    resolveRunway,
    formatRunwayMonths,
    openRunwaySheet,
    openCheckupReminderSheet,
    onNotificationPermissionChanged,
    syncAssetsPage,
    renderAccountTimeline,
    openAssetCheckup,
    handleBack,
    invalidateCache,
    openMonthlyReview: (targetMonth, fromPage) => window.LedgerCfoGrowth?.openMonthlyReview(targetMonth, fromPage),
    renderMonthlyReviewPage: force => window.LedgerCfoGrowth?.renderMonthlyReviewPage(force),
    closeMonthlyReview: () => window.LedgerCfoGrowth?.closeMonthlyReview(),
    monthlyReturnPage: () => window.LedgerCfoGrowth?.returnPage?.() || 'home',
  };
  queueMicrotask(() => {
    if (!$('budget-details')?.hidden) api.renderHomeWealth();
    drawAssets();
  });
  return api;
})();
