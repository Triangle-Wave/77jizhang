'use strict';

(() => {
  let assetBase = window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/';
  let returnScreen = 'settings';
  let returnFocusId = 'profile-privacy';
  let latestCloud = null;
  let diagTimer = null;
  let bound = false;

  function bridge() {
    return typeof native !== 'undefined' && native ? native : window.LedgerNative;
  }

  function parseJson(raw) {
    if (!raw) return null;
    if (typeof raw === 'object') return raw;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function esc(val) {
    if (typeof escapeText === 'function') return escapeText(val);
    return String(val ?? '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    })[ch]);
  }

  function formatBytes(bytes) {
    const n = Math.max(0, Number(bytes) || 0);
    const mb = n / (1024 * 1024);
    if (n === 0) return '0.0 MB';
    if (mb < 0.1) {
      const kb = Math.max(1, Math.round(n / 1024));
      return `${kb} KB`;
    }
    return `${mb.toFixed(1)} MB`;
  }

  function formatShortBytes(bytes) {
    const n = Math.max(0, Number(bytes) || 0);
    const mb = n / (1024 * 1024);
    if (n === 0) return '0M';
    if (mb < 0.1) return `${Math.max(1, Math.round(n / 1024))}K`;
    return `${mb.toFixed(1)}M`;
  }

  function formatRemainClock(untilMs) {
    const remainSec = Math.max(0, Math.ceil((Number(untilMs || 0) - Date.now()) / 1000));
    const mm = String(Math.floor(remainSec / 60)).padStart(2, '0');
    const ss = String(remainSec % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  }

  function readCloudState() {
    if (latestCloud && typeof latestCloud === 'object') return latestCloud;
    const b = bridge();
    if (b && typeof b.cloudState === 'function') {
      const parsed = parseJson(b.cloudState());
      if (parsed) {
        latestCloud = parsed;
        return parsed;
      }
    }
    return { loggedIn: false, needsLink: false, conflicts: [] };
  }

  function readDiagnosticsStatus() {
    const b = bridge();
    if (b && typeof b.diagnosticsAction === 'function') {
      const parsed = parseJson(b.diagnosticsAction('status'));
      if (parsed && parsed.ok) return parsed;
    }
    return { ok: true, active: false, startedAt: 0, until: 0, eventCount: 0, limit: 300 };
  }

  function readPrivacyLockSummary() {
    const snap = window.__ledgerBookSnapshot?.privacyLock;
    if (snap && typeof snap === 'object') {
      const lockOn = !!snap.enabled;
      const shieldOn = !!snap.recentsShield;
      if (lockOn && shieldOn) return { label: '指纹+防窥 ›', tone: 'mint' };
      if (lockOn) return { label: '验证已开 ›', tone: 'mint' };
      if (shieldOn) return { label: '后台防窥 ›', tone: 'sky' };
      return { label: '未开启 ›', tone: 'muted' };
    }
    const metaText = document.getElementById('profile-app-lock-state')?.textContent?.trim() || '';
    if (metaText && metaText !== '未开启') {
      if (metaText.includes('防窥') && (metaText.includes('开启') || metaText.includes('锁'))) {
        return { label: '指纹+防窥 ›', tone: 'mint' };
      }
      if (metaText.includes('防窥')) return { label: '后台防窥 ›', tone: 'sky' };
      return { label: '已开启 ›', tone: 'mint' };
    }
    return { label: '未开启 ›', tone: 'muted' };
  }

  function readCaptureSummary() {
    const autoOn = typeof automatic === 'object' && automatic ? !!automatic.enabled : false;
    const ocrChan = typeof channels === 'object' && channels?.ocr ? channels.ocr : null;
    const shakeOn = !!ocrChan?.enabled;
    const permitted = !!ocrChan?.permitted;
    const activeCount = (autoOn ? 1 : 0) + (shakeOn ? 1 : 0);
    if (activeCount > 0 && permitted) {
      return { label: `${activeCount} 项已授权 ›`, tone: 'ink', guarded: true };
    }
    if (activeCount > 0 && !permitted) {
      return { label: '待补授权 ›', tone: 'coral', guarded: false };
    }
    return { label: '按需开启 ›', tone: 'muted', guarded: true };
  }

  function readStorageSnapshot() {
    const src = (typeof screenshotStorage === 'object' && screenshotStorage) ? screenshotStorage : {};
    const maxBytes = Number(src.maxBytes) > 0 ? Number(src.maxBytes) : 200 * 1024 * 1024;
    const totalBytes = Math.max(0, Number(src.bytes) || 0);
    const count = Math.max(0, Number(src.count) || 0);
    const retentionDays = [7, 30, 90, 0].includes(Number(src.retentionDays)) ? Number(src.retentionDays) : 30;
    const hasBreakdown = src.linkedBytes !== undefined || src.unlinkedBytes !== undefined || src.failedBytes !== undefined;
    const linkedBytes = hasBreakdown
      ? Math.max(0, Number(src.linkedBytes) || 0)
      : Math.max(0, Number(src.protectedBytes) || totalBytes);
    const failedBytes = hasBreakdown ? Math.max(0, Number(src.failedBytes) || 0) : 0;
    const unlinkedBytes = hasBreakdown
      ? Math.max(0, Number(src.unlinkedBytes) || 0)
      : Math.max(0, totalBytes - linkedBytes - failedBytes);
    return { maxBytes, totalBytes, count, retentionDays, linkedBytes, unlinkedBytes, failedBytes };
  }

  const icons = {
    back: assets => `<svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg>`,
    shieldMini: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>`,
    phone: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="3" width="12" height="18" rx="3"/><path d="M10 18h4"/></svg>`,
    vault: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>`,
    cloud: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 19a4.5 4.5 0 0 1-1-8.9 6 6 0 0 1 11.8-.7A4.5 4.5 0 0 1 17.5 19Z"/></svg>`,
    whitelist: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="m9 12 2 2 4-4"/></svg>`,
    padlock: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="10" rx="3"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
    receiptOk: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="m9 15 2 2 4-4"/></svg>`,
    imageBox: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>`,
    archive: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
    pulse: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>`,
  };

  function pageTemplate(assets = window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/') {
    assetBase = assets;
    return `
    <section class="screen app profile-page data-privacy-page" id="data-privacy" aria-labelledby="data-privacy-title" inert>
      <header class="dp-header">
        <button type="button" class="dp-header-back" id="dp-back-btn" aria-label="返回">${icons.back(assets)}</button>
        <h1 id="data-privacy-title" tabindex="-1">数据与隐私</h1>
        <button type="button" class="dp-header-pill" id="dp-header-guard-btn" aria-label="查看截图与无障碍授权">
          <span class="dp-header-pill-face is-mint" id="dp-header-guard-face">${icons.shieldMini}<span id="dp-header-guard-text">本机守护中</span></span>
        </button>
      </header>

      <div class="dp-stack">
        <!-- 01. 奶油蜜桃主权舞台 -->
        <article class="dp-hero-card" aria-labelledby="dp-hero-heading">
          <div class="dp-hero-top">
            <span class="dp-badge is-mint" id="dp-hero-badge"><i class="dp-dot" aria-hidden="true"></i><span id="dp-hero-badge-text">纯本机运行 · 离线全可用</span></span>
            <span class="dp-hero-tag" id="dp-hero-corner">0 云端 OCR</span>
          </div>

          <div class="dp-hero-main">
            <div class="dp-hero-copy">
              <h2 id="dp-hero-heading">账本与原图默认驻留本机</h2>
              <p id="dp-hero-sub">账单、账户、分类与备注均在本机保存；未连接账号时数据不出设备，退出登录仍可离线记账。</p>
            </div>
            <div class="dp-hero-art" aria-hidden="true">
              <span class="dp-sparkle dp-sparkle-1">✦</span>
              <img src="${assets}privacy-shield.webp" alt="" width="136" height="136" draggable="false"/>
              <span class="dp-sparkle dp-sparkle-2">✦</span>
            </div>
          </div>

          <div class="dp-flow-stage" aria-label="数据主权流向">
            <div class="dp-flow-head">
              <span>数据主权流向透视</span>
              <strong id="dp-flow-mode" class="is-mint">● 当前：纯本机离线态</strong>
            </div>
            <div class="dp-flow-nodes">
              <div class="dp-flow-node">
                <span class="dp-flow-ico is-peach">${icons.phone}</span>
                <strong>本机识屏</strong>
                <span>0 云端推理</span>
              </div>
              <div class="dp-flow-arrow" aria-hidden="true">
                <small>直写</small>
                <span>──▶</span>
              </div>
              <div class="dp-flow-node is-active-vault">
                <span class="dp-flow-ico is-mint">${icons.vault}</span>
                <strong>私有沙盒库</strong>
                <span id="dp-vault-node-sub">账单·去重图</span>
              </div>
              <div class="dp-flow-arrow is-off" id="dp-cloud-arrow" aria-hidden="true">
                <small id="dp-cloud-arrow-label">未开启</small>
                <span id="dp-cloud-arrow-glyph">- - ▶</span>
              </div>
              <div class="dp-flow-node is-muted-cloud" id="dp-cloud-node">
                <span class="dp-flow-ico is-sky">${icons.cloud}</span>
                <strong id="dp-cloud-node-title">账号可控云</strong>
                <span id="dp-cloud-node-sub">他人不可见</span>
              </div>
            </div>
          </div>

          <div class="dp-sync-strip" id="dp-sync-strip" hidden>
            <span id="dp-sync-strip-text"></span>
            <button type="button" class="dp-dainty-btn" id="dp-sync-strip-action">
              <span class="dp-dainty-face is-jelly" id="dp-sync-strip-btn-label">去处理</span>
            </button>
          </div>

          <div class="dp-hero-metrics" role="group" aria-label="关键隐私状态">
            <button type="button" class="dp-metric-btn" id="dp-metric-cloud">
              <span class="dp-metric-label">账号云同步</span>
              <strong class="dp-metric-val is-coral" id="dp-metric-cloud-val">仅存本机 ›</strong>
            </button>
            <button type="button" class="dp-metric-btn" id="dp-metric-capture">
              <span class="dp-metric-label">识屏与摇一摇</span>
              <strong class="dp-metric-val" id="dp-metric-capture-val">按需开启 ›</strong>
            </button>
            <button type="button" class="dp-metric-btn" id="dp-metric-lock">
              <span class="dp-metric-label">应用隐私锁</span>
              <strong class="dp-metric-val is-mint" id="dp-metric-lock-val">未开启 ›</strong>
            </button>
          </div>
        </article>

        <!-- 02. 私有截图仓仪表盘 -->
        <article class="dp-card" aria-labelledby="dp-vault-title">
          <div class="dp-card-head">
            <div class="dp-card-title-wrap">
              <h2 class="dp-card-title" id="dp-vault-title">私有截图仓</h2>
              <span class="dp-badge is-sky dp-badge-sm">SHA-256 同图单份</span>
            </div>
            <button type="button" class="dp-dainty-btn" id="dp-cleanup-btn" aria-label="立即清理过期与超额截图缓存">
              <span class="dp-dainty-face is-well">立即瘦身</span>
            </button>
          </div>

          <div class="dp-storage-numbers">
            <div class="dp-storage-big">
              <strong id="dp-storage-used">0.0 MB</strong>
              <span id="dp-storage-max">/ 200 MB 预算</span>
            </div>
            <span class="dp-storage-count" id="dp-storage-count">共 0 张原图</span>
          </div>

          <div class="dp-storage-bar" role="img" aria-label="截图容量分类占比">
            <span class="dp-seg dp-seg-linked" id="dp-seg-linked" style="width:0%"></span>
            <span class="dp-seg dp-seg-unlinked" id="dp-seg-unlinked" style="width:0%"></span>
            <span class="dp-seg dp-seg-failed" id="dp-seg-failed" style="width:0%"></span>
          </div>

          <div class="dp-storage-legend">
            <span class="dp-leg-item"><i class="dp-leg-dot is-peach" aria-hidden="true"></i><span id="dp-leg-linked">账单凭证 0M</span></span>
            <span class="dp-leg-item"><i class="dp-leg-dot is-sky" aria-hidden="true"></i><span id="dp-leg-unlinked">未关联 0M</span></span>
            <span class="dp-leg-item"><i class="dp-leg-dot is-butter" aria-hidden="true"></i><span id="dp-leg-failed">失败图 0M (7天清)</span></span>
          </div>

          <div class="dp-retention-row">
            <div class="dp-retention-copy">
              <strong id="dp-retention-label">未关联截图留存期</strong>
              <span>关联凭证随单保留 · 清理不删账单与图标</span>
            </div>
            <div class="dp-seg-control" role="radiogroup" aria-labelledby="dp-retention-label">
              <button type="button" class="dp-seg-btn" role="radio" data-dp-retention="7" aria-checked="false"><span class="dp-seg-face">7天</span></button>
              <button type="button" class="dp-seg-btn" role="radio" data-dp-retention="30" aria-checked="true"><span class="dp-seg-face">30天</span></button>
              <button type="button" class="dp-seg-btn" role="radio" data-dp-retention="90" aria-checked="false"><span class="dp-seg-face">90天</span></button>
            </div>
          </div>
        </article>

        <!-- 03. 支付识屏三道安全门 -->
        <article class="dp-card" aria-labelledby="dp-gate-title">
          <div class="dp-card-head">
            <div class="dp-card-title-wrap">
              <h2 class="dp-card-title" id="dp-gate-title">支付识屏安全门</h2>
              <span class="dp-badge is-mint dp-badge-sm">节点先验跳敏</span>
            </div>
            <button type="button" class="dp-dainty-btn" id="dp-manage-auth-btn" aria-label="管理截图授权">
              <span class="dp-dainty-face is-peach">截图授权 ›</span>
            </button>
          </div>

          <div class="dp-gate-grid">
            <div class="dp-gate-box">
              <span class="dp-gate-ico is-sky">${icons.whitelist}</span>
              <strong>01 前台白名单</strong>
              <span>仅查所选应用的付款成功页</span>
            </div>
            <span class="dp-gate-sep" aria-hidden="true">›</span>
            <div class="dp-gate-box is-highlight">
              <span class="dp-gate-ico is-peach">${icons.padlock}</span>
              <strong>02 敏感页熔断</strong>
              <span>遇密码·输入框·核身直接跳过</span>
            </div>
            <span class="dp-gate-sep" aria-hidden="true">›</span>
            <div class="dp-gate-box">
              <span class="dp-gate-ico is-mint">${icons.receiptOk}</span>
              <strong>03 本机秒入账</strong>
              <span>仅记支出可改删，收退款按序留证</span>
            </div>
          </div>

          <p class="dp-gate-note">
            <i class="dp-note-dot" aria-hidden="true"></i>
            <span>暂停自动识别与关闭摇一摇分别生效；撤销系统无障碍授权会同时停止两种截图功能。</span>
          </p>
        </article>

        <!-- 04. 采集与权限“四不碰”红线 -->
        <article class="dp-card" aria-labelledby="dp-redline-title">
          <div class="dp-card-head">
            <h2 class="dp-card-title" id="dp-redline-title">采集与权限“四不碰”红线</h2>
            <span class="dp-card-sub">零越界透明承诺</span>
          </div>

          <div class="dp-redline-grid">
            <div class="dp-redline-tile is-mint">
              <div class="dp-rl-top">
                <span class="dp-rl-ico is-mint" aria-hidden="true">✕</span>
                <strong>不读短信与通知</strong>
              </div>
              <p>不再读取短信与其他通知；无前台页的代扣可打开详情摇一摇补录</p>
            </div>

            <div class="dp-redline-tile is-sky">
              <div class="dp-rl-top">
                <span class="dp-rl-ico is-sky" aria-hidden="true">0</span>
                <strong>不用云端 OCR</strong>
              </div>
              <p>自动记账、摇一摇与导图均在本机识别，不使用云端 OCR，不绑号不同步</p>
            </div>

            <div class="dp-redline-tile is-peach">
              <div class="dp-rl-top">
                <span class="dp-rl-ico is-peach" aria-hidden="true">⊘</span>
                <strong>不盲截猜测结果</strong>
              </div>
              <p>无法确认页面时直接跳过，不用截图猜测成败，摇一摇也不能绕过检查</p>
            </div>

            <div class="dp-redline-tile is-butter">
              <div class="dp-rl-top">
                <span class="dp-rl-ico is-butter">${icons.padlock}</span>
                <strong>不代点任何收付</strong>
              </div>
              <p>只读核对实付金额节点，收入请手记或导图，绝不代你点击、收款或支付</p>
            </div>
          </div>
        </article>

        <!-- 05. 原图共享引用与账号离线切换 -->
        <article class="dp-card" aria-labelledby="dp-evidence-title">
          <div class="dp-card-head">
            <div class="dp-card-title-wrap">
              <h2 class="dp-card-title" id="dp-evidence-title">原图共享引用与账号机制</h2>
              <span class="dp-badge is-peach dp-badge-sm">按序核对</span>
            </div>
            <span class="dp-card-sub">不存重复副本</span>
          </div>

          <div class="dp-evidence-chain" aria-label="账单与识别任务共享唯一压缩原图">
            <div class="dp-ev-bills">
              <div class="dp-ev-bill">
                <span><b class="dp-ev-seq is-peach">第1次</b>付款入账</span>
                <strong>凭证留存</strong>
              </div>
              <div class="dp-ev-bill">
                <span><b class="dp-ev-seq is-mint">第2次</b>关联退款</span>
                <strong class="is-mint">按序核对</strong>
              </div>
            </div>
            <div class="dp-ev-arrow" aria-hidden="true">
              <span>↓ SHA-256 共享唯一索引</span>
            </div>
            <div class="dp-ev-asset">
              <span class="dp-ev-asset-ico">${icons.imageBox}</span>
              <div class="dp-ev-asset-copy">
                <strong>唯一压缩原图（私有目录）</strong>
                <span>账单与任务同图单份 · 删尽引用才释放</span>
              </div>
            </div>
          </div>

          <div class="dp-task-pills">
            <div class="dp-task-pill">
              <strong>识别中 · 可查</strong>
              <span>开始即建本地任务</span>
            </div>
            <div class="dp-task-pill">
              <strong>已入账 · 留证</strong>
              <span>ZIP 备份同图单份</span>
            </div>
            <div class="dp-task-pill">
              <strong>失败 · 7天清</strong>
              <span>不导出 · 不入备份</span>
            </div>
          </div>

          <div class="dp-account-bento">
            <div class="dp-acct-tile">
              <span class="dp-badge is-sky dp-badge-xs">首次绑定可选</span>
              <strong>合并本地或用云端</strong>
              <p>首次绑定可自主选择同步当前账本或拉取云端数据</p>
            </div>
            <div class="dp-acct-tile">
              <span class="dp-badge is-mint dp-badge-xs">来去自由</span>
              <strong>退出仍可离线记账</strong>
              <p>卸载会删未同步记录，请及时同步或导出备份</p>
            </div>
          </div>
        </article>

        <!-- 06. 数据迁出与限时脱敏诊断舱 -->
        <article class="dp-card" aria-labelledby="dp-dock-title">
          <div class="dp-card-head dp-card-head-tight">
            <h2 class="dp-card-title" id="dp-dock-title">数据迁出与脱敏诊断</h2>
            <span class="dp-card-sub">自主掌控资产与排查</span>
          </div>

          <div class="dp-dock-row">
            <span class="dp-dock-ico is-lavender">${icons.archive}</span>
            <div class="dp-dock-copy">
              <strong>ZIP 全量备份 / CSV 导出</strong>
              <span>含账单、分类与单份原图，支持旧版 JSON 恢复与钱迹格式</span>
            </div>
            <button type="button" class="dp-dainty-btn" id="dp-open-backup">
              <span class="dp-dainty-face is-lavender">去备份 ›</span>
            </button>
          </div>

          <div class="dp-dock-row">
            <span class="dp-dock-ico is-butter">${icons.pulse}</span>
            <div class="dp-dock-copy">
              <strong>限时脱敏诊断舱</strong>
              <span id="dp-diag-row-sub">未开启 · 限时 15 分钟，不采聊天、验证码或截图</span>
            </div>
            <button type="button" class="dp-dainty-btn" id="dp-open-diag">
              <span class="dp-dainty-face is-well" id="dp-open-diag-face">诊断面板 ›</span>
            </button>
          </div>
        </article>
      </div>
    </section>`;
  }

  function renderHeroAndCloud() {
    const cloud = readCloudState();
    const lock = readPrivacyLockSummary();
    const cap = readCaptureSummary();

    const guardFace = document.getElementById('dp-header-guard-face');
    const guardText = document.getElementById('dp-header-guard-text');
    const heroBadge = document.getElementById('dp-hero-badge');
    const heroBadgeText = document.getElementById('dp-hero-badge-text');
    const heroCorner = document.getElementById('dp-hero-corner');
    const heroHeading = document.getElementById('dp-hero-heading');
    const heroSub = document.getElementById('dp-hero-sub');
    const flowMode = document.getElementById('dp-flow-mode');
    const vaultNodeSub = document.getElementById('dp-vault-node-sub');
    const cloudArrow = document.getElementById('dp-cloud-arrow');
    const cloudArrowLabel = document.getElementById('dp-cloud-arrow-label');
    const cloudArrowGlyph = document.getElementById('dp-cloud-arrow-glyph');
    const cloudNode = document.getElementById('dp-cloud-node');
    const cloudNodeTitle = document.getElementById('dp-cloud-node-title');
    const cloudNodeSub = document.getElementById('dp-cloud-node-sub');
    const syncStrip = document.getElementById('dp-sync-strip');
    const syncStripText = document.getElementById('dp-sync-strip-text');
    const syncStripLabel = document.getElementById('dp-sync-strip-btn-label');
    const metricCloudVal = document.getElementById('dp-metric-cloud-val');
    const metricCapVal = document.getElementById('dp-metric-capture-val');
    const metricLockVal = document.getElementById('dp-metric-lock-val');

    if (!heroHeading) return;

    const connected = !!cloud.loggedIn && !cloud.needsLink;
    const conflictCount = Array.isArray(cloud.conflicts) ? cloud.conflicts.length : 0;

    if (guardFace && guardText) {
      guardFace.className = `dp-header-pill-face ${connected ? 'is-sky' : cap.guarded ? 'is-mint' : 'is-peach'}`;
      guardText.textContent = connected ? '云端已隔离' : cap.guarded ? '本机守护中' : '待补授权';
    }

    if (connected) {
      heroBadge.className = 'dp-badge is-sky';
      heroBadgeText.textContent = '已连账号 · 独立隔离同步中';
      heroCorner.textContent = '他人不可访问';
      heroHeading.textContent = '本机优先 · 账号可控云同步';
      heroSub.textContent = '账单、资产、分类、退款及关联截图仅同步至当前账号；退出后本机账本仍可离线记账。';
      flowMode.className = 'is-sky';
      flowMode.textContent = `● 已连：${cloud.username || '当前账号'}`;
      vaultNodeSub.textContent = '离线可读写';
      cloudArrow.classList.remove('is-off');
      cloudArrowLabel.textContent = '隔离同步';
      cloudArrowGlyph.textContent = '──▶';
      cloudNode.className = 'dp-flow-node is-active-cloud';
      cloudNodeTitle.textContent = '专属加密云';
      cloudNodeSub.textContent = '仅本人可见';
      metricCloudVal.className = 'dp-metric-val is-sky';
      metricCloudVal.textContent = '已连接 ›';

      if (conflictCount > 0) {
        syncStrip.hidden = false;
        syncStripText.textContent = `● 检测到 ${conflictCount} 项同步冲突待确认`;
        syncStripLabel.textContent = '处理冲突';
      } else if (cloud.error && !cloud.busy) {
        syncStrip.hidden = false;
        syncStripText.textContent = '● 上次同步未完成 · 卸载前请先同步或备份';
        syncStripLabel.textContent = '重试同步';
      } else {
        syncStrip.hidden = true;
      }
    } else if (cloud.loggedIn && cloud.needsLink) {
      heroBadge.className = 'dp-badge is-butter';
      heroBadgeText.textContent = '账号已登录 · 待选择同步账本';
      heroCorner.textContent = '0 云端 OCR';
      heroHeading.textContent = '选择账本后开启隔离同步';
      heroSub.textContent = '可选将当前本机账本同步至云端，或使用云端已有账本；未确认前数据仍只留在本机。';
      flowMode.className = 'is-coral';
      flowMode.textContent = '● 待确认账本归属';
      vaultNodeSub.textContent = '账单·去重图';
      cloudArrow.classList.add('is-off');
      cloudArrowLabel.textContent = '待连接';
      cloudArrowGlyph.textContent = '- - ▶';
      cloudNode.className = 'dp-flow-node is-muted-cloud';
      cloudNodeTitle.textContent = '账号可控云';
      cloudNodeSub.textContent = '点击下方连接';
      metricCloudVal.className = 'dp-metric-val is-coral';
      metricCloudVal.textContent = '去连接 ›';
      syncStrip.hidden = false;
      syncStripText.textContent = '● 账号已登录，尚未绑定同步账本';
      syncStripLabel.textContent = '连接账本';
    } else {
      heroBadge.className = 'dp-badge is-mint';
      heroBadgeText.textContent = '纯本机运行 · 离线全可用';
      heroCorner.textContent = '0 云端 OCR';
      heroHeading.textContent = '账本与原图默认驻留本机';
      heroSub.textContent = '账单、账户、分类与备注均在本机保存；未连接账号时数据不出设备，退出登录仍可离线记账。';
      flowMode.className = 'is-mint';
      flowMode.textContent = '● 当前：纯本机离线态';
      vaultNodeSub.textContent = '账单·去重图';
      cloudArrow.classList.add('is-off');
      cloudArrowLabel.textContent = '未开启';
      cloudArrowGlyph.textContent = '- - ▶';
      cloudNode.className = 'dp-flow-node is-muted-cloud';
      cloudNodeTitle.textContent = '账号可控云';
      cloudNodeSub.textContent = '他人不可见';
      metricCloudVal.className = 'dp-metric-val is-coral';
      metricCloudVal.textContent = '仅存本机 ›';
      syncStrip.hidden = true;
    }

    if (metricCapVal) {
      metricCapVal.className = `dp-metric-val ${cap.tone === 'coral' ? 'is-coral' : ''}`;
      metricCapVal.textContent = cap.label;
    }
    if (metricLockVal) {
      metricLockVal.className = `dp-metric-val ${lock.tone === 'mint' ? 'is-mint' : lock.tone === 'sky' ? 'is-sky' : ''}`;
      metricLockVal.textContent = lock.label;
    }
  }

  function renderStorageVault() {
    const s = readStorageSnapshot();
    const usedEl = document.getElementById('dp-storage-used');
    const maxEl = document.getElementById('dp-storage-max');
    const countEl = document.getElementById('dp-storage-count');
    const segLinked = document.getElementById('dp-seg-linked');
    const segUnlinked = document.getElementById('dp-seg-unlinked');
    const segFailed = document.getElementById('dp-seg-failed');
    const legLinked = document.getElementById('dp-leg-linked');
    const legUnlinked = document.getElementById('dp-leg-unlinked');
    const legFailed = document.getElementById('dp-leg-failed');
    if (!usedEl) return;

    const maxMb = Math.round(s.maxBytes / (1024 * 1024));
    usedEl.textContent = formatBytes(s.totalBytes);
    maxEl.textContent = `/ ${maxMb} MB 预算`;
    countEl.textContent = `共 ${s.count} 张原图`;

    const pct = bytes => {
      if (bytes <= 0 || s.maxBytes <= 0) return 0;
      return Math.min(100, Math.max(2.4, (bytes / s.maxBytes) * 100));
    };
    let pLinked = pct(s.linkedBytes);
    let pUnlinked = pct(s.unlinkedBytes);
    let pFailed = pct(s.failedBytes);
    const sum = pLinked + pUnlinked + pFailed;
    if (sum > 100) {
      const scale = 100 / sum;
      pLinked *= scale;
      pUnlinked *= scale;
      pFailed *= scale;
    }
    segLinked.style.width = `${pLinked.toFixed(2)}%`;
    segUnlinked.style.width = `${pUnlinked.toFixed(2)}%`;
    segFailed.style.width = `${pFailed.toFixed(2)}%`;

    legLinked.textContent = `账单凭证 ${formatShortBytes(s.linkedBytes)}`;
    legUnlinked.textContent = `未关联 ${formatShortBytes(s.unlinkedBytes)}`;
    legFailed.textContent = `失败图 ${formatShortBytes(s.failedBytes)} (7天清)`;

    const activeDays = [7, 30, 90].includes(s.retentionDays) ? s.retentionDays : 30;
    document.querySelectorAll('#data-privacy [data-dp-retention]').forEach(btn => {
      const matched = Number(btn.dataset.dpRetention) === activeDays;
      btn.setAttribute('aria-checked', String(matched));
      btn.classList.toggle('is-active', matched);
    });
  }

  function renderDiagnosticsSummary() {
    const diag = readDiagnosticsStatus();
    const rowSub = document.getElementById('dp-diag-row-sub');
    const face = document.getElementById('dp-open-diag-face');
    if (!rowSub || !face) return;
    if (diag.active) {
      rowSub.textContent = `记录中 · ${formatRemainClock(diag.until)} 后自动停止 · 已记 ${diag.eventCount} 条状态`;
      face.className = 'dp-dainty-face is-mint';
      face.textContent = '记录中 ›';
    } else {
      const tail = diag.eventCount > 0 ? ` · 存留 ${diag.eventCount} 条待导出` : '';
      rowSub.textContent = `未开启 · 限时 15 分钟，不采聊天或截图${tail}`;
      face.className = 'dp-dainty-face is-well';
      face.textContent = '诊断面板 ›';
    }
  }

  function refreshAll() {
    if (document.documentElement.dataset.extendedTheme !== 'true') return;
    renderHeroAndCloud();
    renderStorageVault();
    renderDiagnosticsSummary();
  }

  function stopDiagSheetTicker() {
    if (diagTimer) {
      clearInterval(diagTimer);
      diagTimer = null;
    }
  }

  function diagnosticsSheetMarkup(diag) {
    const active = !!diag.active;
    const countNum = Number(diag.eventCount) || 0;
    const limitNum = Number(diag.limit) || 300;
    const statusBadgeClass = active ? 'dp-badge is-mint' : 'dp-badge is-butter';
    const statusText = active
      ? `记录中 · ${formatRemainClock(diag.until)} 后停`
      : '未开启 · 限时 15 分钟';
    const toggleLabel = active ? '停止记录' : '开启 15 分钟记录';
    const toggleClass = active ? 'dp-sheet-btn dp-sheet-btn-sec' : 'dp-sheet-btn dp-sheet-btn-pri';
    const exportClass = active ? 'dp-sheet-btn dp-sheet-btn-pri' : 'dp-sheet-btn dp-sheet-btn-sec';
    const showClear = active || countNum > 0;
    return `
      <div class="dp-diag-sheet">
        <p class="dp-diag-sheet-sub">限时技术状态快照 · 排查漏记与系统授权</p>
        <div class="dp-diag-pod ${active ? 'is-active' : ''}">
          <div class="dp-diag-pod-top">
            <span class="${statusBadgeClass}" id="dp-sheet-diag-badge"><i class="dp-dot" aria-hidden="true"></i><span id="dp-sheet-diag-badge-text">${esc(statusText)}</span></span>
            <div class="dp-diag-pod-right">
              <strong class="dp-diag-counter" id="dp-sheet-diag-count">${countNum} / ${limitNum} 条</strong>
              ${showClear ? '<button type="button" class="dp-diag-clear-pill" id="dp-diag-clear-btn" aria-label="清空调试日志"><span class="dp-diag-clear-face">清空</span></button>' : ''}
            </div>
          </div>
          <strong class="dp-diag-pod-title">仅保存开关、页面匹配与队列执行状态</strong>
          <p class="dp-diag-pod-desc">不采聊天、验证码或账单截图；日志仅存本机且超 24 小时自动清理，小米自启动与后台锁需手动确认。</p>
        </div>

        <div class="dp-diag-steps" aria-label="诊断步骤">
          <div class="dp-diag-step">
            <b>STEP 01</b>
            <span>开启15m记录</span>
          </div>
          <div class="dp-diag-step">
            <b>STEP 02</b>
            <span>复现支付识屏</span>
          </div>
          <div class="dp-diag-step">
            <b>STEP 03</b>
            <span>停止导出日志</span>
          </div>
        </div>

        <div class="dp-diag-actions">
          <button type="button" class="${toggleClass}" id="dp-diag-toggle-btn">${toggleLabel}</button>
          <button type="button" class="${exportClass}" id="dp-diag-export-btn">导出诊断文件</button>
        </div>
      </div>`;
  }

  function openDiagnosticsDrawer(triggerEl) {
    stopDiagSheetTicker();
    const diag = readDiagnosticsStatus();
    if (typeof showSheet !== 'function') return;
    showSheet('调试与诊断', diagnosticsSheetMarkup(diag), 't2-book-diagnostics');
    const panel = document.getElementById('sheet');
    if (panel && triggerEl) panel._returnControl = triggerEl;

    const bindSheetControls = currentDiag => {
      const b = bridge();
      const toggleBtn = document.getElementById('dp-diag-toggle-btn');
      const clearBtn = document.getElementById('dp-diag-clear-btn');
      const exportBtn = document.getElementById('dp-diag-export-btn');

      if (toggleBtn) {
        toggleBtn.onclick = () => {
          if (!b || typeof b.diagnosticsAction !== 'function') {
            notify('请在 Android 应用中使用调试记录');
            return;
          }
          const nextAction = currentDiag.active ? 'stop' : 'start';
          b.diagnosticsAction(nextAction);
          window.LedgerHaptics?.confirm?.();
          renderDiagnosticsSummary();
          if (nextAction === 'start') {
            notify('限时 15 分钟调试已开启');
          } else {
            notify('调试记录已停止，可导出诊断文件');
          }
          openDiagnosticsDrawer(triggerEl);
        };
      }

      if (clearBtn) {
        clearBtn.onclick = () => {
          if (!b || typeof b.diagnosticsAction !== 'function') {
            notify('当前暂无可清空的本地日志');
            return;
          }
          b.diagnosticsAction('clear');
          window.LedgerHaptics?.light?.();
          renderDiagnosticsSummary();
          closeSheet();
          notify('调试已停止，日志已清空');
        };
      }

      if (exportBtn) {
        exportBtn.onclick = () => {
          if (!b || typeof b.diagnosticsAction !== 'function') {
            notify('请在 Android 应用中导出诊断文件');
            return;
          }
          window.LedgerHaptics?.confirm?.();
          closeSheet();
          b.diagnosticsAction('export');
        };
      }
    };

    bindSheetControls(diag);

    if (diag.active) {
      diagTimer = setInterval(() => {
        const sheetEl = document.getElementById('sheet');
        if (!sheetEl || !sheetEl.open || sheetEl.dataset.sheetVariant !== 't2-book-diagnostics') {
          stopDiagSheetTicker();
          return;
        }
        const live = readDiagnosticsStatus();
        const badgeText = document.getElementById('dp-sheet-diag-badge-text');
        const countText = document.getElementById('dp-sheet-diag-count');
        if (!live.active) {
          stopDiagSheetTicker();
          renderDiagnosticsSummary();
          openDiagnosticsDrawer(triggerEl);
          return;
        }
        if (badgeText) badgeText.textContent = `记录中 · ${formatRemainClock(live.until)} 后停`;
        if (countText) countText.textContent = `${Number(live.eventCount) || 0} / ${Number(live.limit) || 300} 条`;
        renderDiagnosticsSummary();
      }, 1000);
    }
  }

  function handleRetentionChange(days) {
    const b = bridge();
    window.LedgerHaptics?.tick?.();
    if (b && typeof b.setScreenshotRetention === 'function') {
      const res = parseJson(b.setScreenshotRetention(days));
      if (!res?.ok) {
        window.LedgerHaptics?.reject?.();
        notify(res?.error || '无法更新截图留存期限');
        return;
      }
      if (res.storage && typeof screenshotStorage === 'object') {
        screenshotStorage = res.storage;
      }
    } else if (typeof screenshotStorage === 'object' && screenshotStorage) {
      screenshotStorage.retentionDays = days;
    }
    renderStorageVault();
    notify(`未关联截图留存已设为 ${days} 天`);
  }

  function handleCleanup() {
    const b = bridge();
    if (b && typeof b.cleanupScreenshots === 'function') {
      const res = parseJson(b.cleanupScreenshots());
      if (!res?.ok) {
        window.LedgerHaptics?.reject?.();
        notify(res?.error || '清理截图缓存失败');
        return;
      }
      if (res.storage && typeof screenshotStorage === 'object') {
        screenshotStorage = res.storage;
      }
      renderStorageVault();
      const freed = Number(res.freedBytes) || 0;
      window.LedgerHaptics?.confirm?.();
      notify(freed > 0 ? `已释放 ${formatBytes(freed)} 缓存` : '当前已是精简状态');
      return;
    }
    window.LedgerHaptics?.light?.();
    notify('当前已是精简状态');
  }

  function handleManageCaptureAuth() {
    const b = bridge();
    window.LedgerHaptics?.light?.();
    if (b && typeof b.manageCaptureAuth === 'function') {
      b.manageCaptureAuth();
      return;
    }
    if (typeof openRecognitionSettings === 'function') {
      openRecognitionSettings(false, true);
      return;
    }
    notify('请在 Android 应用中管理截图授权');
  }

  function bindEvents() {
    if (bound) return;
    const root = document.getElementById('data-privacy');
    if (!root) return;
    bound = true;

    document.getElementById('dp-back-btn')?.addEventListener('click', () => {
      window.LedgerHaptics?.light?.();
      close();
    });

    document.getElementById('dp-header-guard-btn')?.addEventListener('click', handleManageCaptureAuth);
    document.getElementById('dp-manage-auth-btn')?.addEventListener('click', handleManageCaptureAuth);
    document.getElementById('dp-cleanup-btn')?.addEventListener('click', handleCleanup);

    root.querySelectorAll('[data-dp-retention]').forEach(btn => {
      btn.addEventListener('click', () => {
        const days = Number(btn.dataset.dpRetention);
        if ([7, 30, 90].includes(days)) handleRetentionChange(days);
      });
    });

    document.getElementById('dp-metric-cloud')?.addEventListener('click', () => {
      window.LedgerHaptics?.light?.();
      window.CloudAccount?.show?.();
    });

    document.getElementById('dp-sync-strip-action')?.addEventListener('click', () => {
      const cloud = readCloudState();
      window.LedgerHaptics?.light?.();
      if (cloud.loggedIn && cloud.needsLink) {
        window.CloudAccount?.showLink?.();
      } else if (Array.isArray(cloud.conflicts) && cloud.conflicts.length > 0) {
        window.CloudAccount?.showConflicts?.();
      } else {
        window.CloudAccount?.show?.();
      }
    });

    document.getElementById('dp-metric-capture')?.addEventListener('click', () => {
      window.LedgerHaptics?.light?.();
      if (typeof openRecognitionSettings === 'function') openRecognitionSettings('data-privacy', true);
    });

    document.getElementById('dp-metric-lock')?.addEventListener('click', () => {
      window.LedgerHaptics?.light?.();
      if (typeof openPrivacyLockPage === 'function' && document.getElementById('privacy-lock')) {
        openPrivacyLockPage(true, 'data-privacy');
      } else if (window.LedgerEnhancements?.openPrivacyLock) {
        window.LedgerEnhancements.openPrivacyLock();
      }
    });

    document.getElementById('dp-open-backup')?.addEventListener('click', () => {
      window.LedgerHaptics?.light?.();
      if (window.ThemeTwoBackup?.setEntryReturn) {
        window.ThemeTwoBackup.setEntryReturn('data-privacy', 'dp-open-backup');
      }
      if (typeof showDataTools === 'function') {
        showDataTools();
      }
    });

    document.getElementById('dp-open-diag')?.addEventListener('click', e => {
      window.LedgerHaptics?.light?.();
      openDiagnosticsDrawer(e.currentTarget);
    });
  }

  function open(options = {}) {
    bindEvents();
    if (options.returnPage) returnScreen = options.returnPage;
    if (options.returnFocus) returnFocusId = options.returnFocus;
    latestCloud = null;
    refreshAll();
    const animate = options.animate !== false;
    go('data-privacy', null, animate);
    const el = document.getElementById('data-privacy');
    if (el) el.scrollTop = 0;
    document.getElementById('data-privacy-title')?.focus({ preventScroll: true });
  }

  function close() {
    stopDiagSheetTicker();
    const targetPage = returnScreen === 'about-app' && document.getElementById('about-app')
      ? 'about-app'
      : returnScreen === 'help-feedback' && document.getElementById('help-feedback')
        ? 'help-feedback'
        : returnScreen === 'global-search' && document.getElementById('global-search')
          ? 'global-search'
          : 'settings';
    const focusTarget = targetPage === 'about-app' ? 'about-privacy' : (returnFocusId || 'profile-privacy');
    returnScreen = 'settings';
    returnFocusId = 'profile-privacy';
    go(targetPage);
    document.getElementById(focusTarget)?.focus({ preventScroll: true });
    return true;
  }

  function restore(saved) {
    const src = saved && typeof saved === 'object' ? saved : {};
    open({
      returnPage: src.returnPage || 'settings',
      returnFocus: src.returnFocus || 'profile-privacy',
      animate: false,
    });
  }

  function state() {
    return { returnPage: returnScreen, returnFocus: returnFocusId };
  }

  function onCloudState(next) {
    latestCloud = next;
    if (typeof page !== 'undefined' && page === 'data-privacy') {
      renderHeroAndCloud();
    }
  }

  window.themeTwoDataPrivacyPage = pageTemplate;
  window.ThemeTwoDataPrivacy = {
    open,
    close,
    back: close,
    refresh: refreshAll,
    restore,
    state,
    onCloudState,
    openDiagnostics: openDiagnosticsDrawer,
  };
})();
