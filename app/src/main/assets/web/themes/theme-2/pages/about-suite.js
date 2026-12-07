'use strict';

(() => {
  let assetBase = window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/';
  let returnScreen = 'settings';
  let activeOssTab = 'engines';
  let checkingUpdate = false;
  let cachedOverview = null;
  let cachedAppUpdate = undefined;
  let cachedChangelog = undefined;
  let bound = false;

  const BUILTIN_060_HIGHLIGHTS = [
    '奶油蜜桃软糖全套重绘：纯白棉花糖浮卡、果冻发光胶囊与丝滑微动效',
    '桌面微件家族 V2：预算看板、2×2 今日速记与 1×1 一键秒记三款桌面小组件',
    '24 枚人生里程碑软陶勋章墙上线，联动 77 共创实验室功能投票',
    '全场景二级分类树、商户自动归类规则与微信 / 支付宝加密账单流式对账',
    '本机离线 PP-OCRv6 灵动胶囊支付页秒记与三层真家底自由净活钱剥离',
  ];

  const ENGINE_ITEMS = [
    {
      id: 'paddle-ocr',
      name: 'PaddleOCR V6 Tiny',
      license: 'Apache-2.0',
      role: '本机文字检测与识别模型',
      fileKey: 'PaddleOCR-Apache-2.0.txt',
      fallbackSummary: 'PaddleOCR Android SDK 与 PP-OCRv6 Tiny 检测/识别模型遵循 Apache License 2.0 授权。模型完全在设备本地执行推理，不连接外部识别服务。',
    },
    {
      id: 'onnx-runtime',
      name: 'ONNX Runtime 1.21.1',
      license: 'MIT',
      role: '端侧模型推理运行时',
      fileKey: 'ONNX-Runtime-LICENSE.txt',
      fallbackSummary: 'Microsoft ONNX Runtime (1.21.1 reduced build) 遵循 MIT License 授权，随包保留完整 ThirdPartyNotices 声明。',
    },
    {
      id: 'opencv',
      name: 'OpenCV 4.12.0',
      license: 'Apache-2.0',
      role: '本机票据图像预处理',
      fileKey: 'OpenCV-LICENSE.txt',
      fallbackSummary: 'OpenCV 4.12.0 minimal Android 构建遵循 Apache License 2.0 授权，内部图像编解码组件保留各自原始许可声明。',
    },
    {
      id: 'zip4j',
      name: 'Zip4j 2.11.5',
      license: 'Apache-2.0',
      role: '官方账单压缩包流式读取',
      fileKey: '809fa1ed21450f59827d.txt',
      fallbackSummary: 'net.lingala.zip4j:zip4j:2.11.5 遵循 Apache License 2.0 授权，用于微信与支付宝官方导出压缩包在内存中的流式读取。',
    },
    {
      id: 'eigen',
      name: 'Eigen 3.4',
      license: 'MPL-2.0',
      role: '矩阵与数值计算基础库',
      fileKey: 'Eigen-MPL-2.0.txt',
      fallbackSummary: 'Eigen 数值线性代数库遵循 Mozilla Public License 2.0 (MPL-2.0) 及上游文件级许可声明。',
    },
  ];

  const FONT_BRAND_ITEMS = [
    {
      id: 'fontawesome',
      name: 'Font Awesome Free 6.5.2',
      license: 'MIT / OFL-1.1 / CC-BY-4.0',
      role: '界面辅助字体图标与样式表',
      fileKey: 'fonts',
      fallbackSummary: 'Font Awesome Free 6.5.2：CSS 代码采用 MIT 许可，字体文件采用 SIL OFL 1.1 许可，图标图形采用 CC BY 4.0 许可。',
    },
    {
      id: 'libc++',
      name: 'Android NDK libc++',
      license: 'Apache-2.0-LLVM',
      role: '原生 C++ 基础运行库',
      fileKey: 'LLVM-libcxx-NOTICE.txt',
      fallbackSummary: 'LLVM libc++ 遵循 Apache License 2.0 with LLVM Exceptions 授权。',
    },
    {
      id: 'bank-logos',
      name: '银行图形标识声明',
      license: '商标权利归属各银行',
      role: '工商 / 农业 / 中国 / 建设 / 交通银行账户标记',
      fileKey: 'bank-attribution',
      fallbackSummary: '应用内置的五家银行图形标识权利归各对应银行所有，仅用于在用户设备本地展示所选账户类型，不代表任何合作背书，也不会建立银行联网连接或读取银行卡数据。',
    },
  ];

  const FALLBACK_MAVEN_DEPS = [
    { coordinate: 'androidx.core:core-ktx:1.16.0', license: 'Apache-2.0', noticeFile: '809fa1ed21450f59827d.txt' },
    { coordinate: 'androidx.core:core:1.16.0', license: 'Apache-2.0', noticeFile: '809fa1ed21450f59827d.txt' },
    { coordinate: 'androidx.lifecycle:lifecycle-runtime:2.6.2', license: 'Apache-2.0', noticeFile: '809fa1ed21450f59827d.txt' },
    { coordinate: 'androidx.lifecycle:lifecycle-common:2.6.2', license: 'Apache-2.0', noticeFile: '809fa1ed21450f59827d.txt' },
    { coordinate: 'androidx.collection:collection-jvm:1.4.2', license: 'Apache-2.0', noticeFile: '809fa1ed21450f59827d.txt' },
    { coordinate: 'androidx.annotation:annotation-jvm:1.8.1', license: 'Apache-2.0', noticeFile: '809fa1ed21450f59827d.txt' },
    { coordinate: 'androidx.annotation:annotation-experimental:1.4.1', license: 'Apache-2.0', noticeFile: '809fa1ed21450f59827d.txt' },
    { coordinate: 'androidx.arch.core:core-runtime:2.2.0', license: 'Apache-2.0', noticeFile: '809fa1ed21450f59827d.txt' },
    { coordinate: 'androidx.arch.core:core-common:2.2.0', license: 'Apache-2.0', noticeFile: '809fa1ed21450f59827d.txt' },
    { coordinate: 'androidx.concurrent:concurrent-futures:1.1.0', license: 'Apache-2.0', noticeFile: '809fa1ed21450f59827d.txt' },
    { coordinate: 'androidx.profileinstaller:profileinstaller:1.3.0', license: 'Apache-2.0', noticeFile: '809fa1ed21450f59827d.txt' },
    { coordinate: 'androidx.startup:startup-runtime:1.1.1', license: 'Apache-2.0', noticeFile: '809fa1ed21450f59827d.txt' },
    { coordinate: 'androidx.tracing:tracing:1.2.0', license: 'Apache-2.0', noticeFile: '809fa1ed21450f59827d.txt' },
    { coordinate: 'androidx.versionedparcelable:versionedparcelable:1.1.1', license: 'Apache-2.0', noticeFile: '809fa1ed21450f59827d.txt' },
    { coordinate: 'androidx.interpolator:interpolator:1.0.0', license: 'Apache-2.0', noticeFile: '809fa1ed21450f59827d.txt' },
    { coordinate: 'androidx.core:core-viewtree:1.0.0', license: 'Apache-2.0', noticeFile: '809fa1ed21450f59827d.txt' },
    { coordinate: 'org.jetbrains.kotlin:kotlin-stdlib:2.1.20', license: 'Apache-2.0', noticeFile: '809fa1ed21450f59827d.txt' },
    { coordinate: 'org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2', license: 'Apache-2.0', noticeFile: '809fa1ed21450f59827d.txt' },
    { coordinate: 'org.jetbrains.kotlinx:kotlinx-coroutines-core-jvm:1.10.2', license: 'Apache-2.0', noticeFile: '809fa1ed21450f59827d.txt' },
    { coordinate: 'org.jetbrains:annotations:23.0.0', license: 'Apache-2.0', noticeFile: '809fa1ed21450f59827d.txt' },
    { coordinate: 'org.jspecify:jspecify:1.0.0', license: 'Apache-2.0', noticeFile: '809fa1ed21450f59827d.txt' },
    { coordinate: 'com.google.guava:listenablefuture:1.0', license: 'Apache-2.0', noticeFile: '809fa1ed21450f59827d.txt' },
    { coordinate: 'net.lingala.zip4j:zip4j:2.11.5', license: 'Apache-2.0', noticeFile: '809fa1ed21450f59827d.txt' },
  ];

  const SVG = {
    back: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>`,
    check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>`,
    sparkle: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 1.9 4.6 4.6 1.9-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z"/><path d="m19 16 .8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2z"/></svg>`,
    book: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`,
    shield: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>`,
    chat: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>`,
    qr: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1.2"/><rect x="14" y="3.5" width="6.5" height="6.5" rx="1.2"/><rect x="3.5" y="14" width="6.5" height="6.5" rx="1.2"/><path d="M14 14h2.5v2.5H14zM18 14h2.5v2.5M14 18.5h2.5v2M18.5 18.5h2v2"/></svg>`,
    coffee: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><path d="M6 2v2M10 2v2M14 2v2"/></svg>`,
  };

  function bridge() {
    return typeof native !== 'undefined' && native ? native : window.LedgerNative;
  }

  function dismissToast() {
    const toast = document.querySelector('.toast');
    if (toast) toast.classList.remove('show');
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

  function normalizeVer(raw) {
    const clean = String(raw || '').trim();
    if (!clean) return 'v1.0.0';
    return clean.startsWith('v') || clean.startsWith('V') ? `v${clean.slice(1)}` : `v${clean}`;
  }

  function nonBreakingVer(raw) {
    return normalizeVer(raw).replace(/-/g, '\u2011');
  }

  function formatLicenseText(raw) {
    const normalized = String(raw || '').replace(/\r\n?/g, '\n').trim();
    if (!normalized) return '';
    return normalized
      .split(/\n{2,}/)
      .map(block => {
        const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
        if (!lines.length) return '';
        const isStructured = lines.some(l => /^([0-9]+\.|[a-z]\)|[-*•]|={3,}|-{3,})/i.test(l));
        if (isStructured && lines.length > 2) return lines.join('\n');
        return lines.join(' ');
      })
      .filter(Boolean)
      .join('\n\n');
  }

  function readOverview() {
    const b = bridge();
    if (b) {
      try {
        if (typeof b.aboutOverview === 'function') {
          const parsed = JSON.parse(b.aboutOverview());
          if (parsed && parsed.ok) {
            cachedOverview = parsed;
            return parsed;
          }
        }
      } catch (_) {}
    }
    if (cachedOverview) return cachedOverview;

    const snap = window.__ledgerBookSnapshot || {};
    const records = Array.isArray(snap.records) ? snap.records : [];
    const totalRecords = Math.max(
      Number(snap.activeBookAllTimeRecordCount || 0),
      records.length,
    );
    const booksCount = Math.max(1, Number(snap.booksCount || 1));
    let companionDays = 1;
    if (records.length > 0) {
      let minTs = Date.now();
      for (const r of records) {
        const ts = Number(r?.occurredAt || 0);
        if (ts > 0 && ts < minTs) minTs = ts;
      }
      const span = Math.floor((Date.now() - minTs) / 86400000) + 1;
      if (Number.isFinite(span) && span > 1) companionDays = span;
    }
    return {
      ok: true,
      version: snap.version || (typeof resolveAppVersionLabel === 'function' ? resolveAppVersionLabel() : '0.6.0-v6'),
      companionDays,
      totalRecords,
      booksCount,
      inventory: null,
    };
  }

  function readUpdateState() {
    const snap = window.__ledgerBookSnapshot || window.__ledgerEnhancementsSnapshot || {};
    const raw = cachedAppUpdate !== undefined ? cachedAppUpdate : snap.appUpdate;
    const upd = raw && typeof raw === 'object' ? raw : null;
    const latestVersionCode = Number(upd?.latestVersionCode || 0);
    const hasUpdate = !!(upd && latestVersionCode > 0);
    const isUnread = !!(hasUpdate && (upd.unread ?? upd.hasNewBadge));
    return {
      hasUpdate,
      latestVersionCode,
      latestVersionName: hasUpdate ? normalizeVer(upd.latestVersionName) : '',
      releaseNotes: String(upd?.releaseNotes || '').trim(),
      downloadUrl: String(upd?.downloadUrl || '').trim(),
      unread: isUnread,
      bannerDismissed: !!upd?.bannerDismissed,
    };
  }

  function parseReleaseNoteItems(raw, fallbackItems = []) {
    const cleaned = String(raw || '').replace(/\r\n?/g, '\n').trim();
    if (!cleaned) return [...fallbackItems];
    const rawLines = cleaned
      .split(/\n+/)
      .flatMap(line => {
        const trimmed = line.trim();
        if (!trimmed) return [];
        const inlineNumbered = trimmed.split(/(?=(?:^|[；;]\s*)\d+[.、)）]\s*)/).map(s => s.trim()).filter(Boolean);
        return inlineNumbered.length > 1 ? inlineNumbered : [trimmed];
      })
      .map(line => line
        .replace(/^(?:[-*•·]|\d+[.、)）]|[(（]\d+[)）])\s*/, '')
        .replace(/[；;。]+$/, '')
        .trim())
      .filter(Boolean);
    return rawLines.length ? rawLines : [...fallbackItems];
  }

  function readChangelogState() {
    const snap = window.__ledgerBookSnapshot || window.__ledgerEnhancementsSnapshot || {};
    const overview = readOverview();
    const raw = cachedChangelog !== undefined ? cachedChangelog : snap.releaseChangelog;
    const cfg = raw && typeof raw === 'object' ? raw : null;
    const versionName = normalizeVer(cfg?.versionName || overview.version);
    const versionCode = Number(cfg?.versionCode || overview.versionCode || 0);
    const opsNotes = String(cfg?.releaseNotes || '').trim();
    const items = parseReleaseNoteItems(opsNotes, BUILTIN_060_HIGHLIGHTS);
    return {
      versionName,
      versionCode,
      releaseNotes: opsNotes,
      items,
      source: opsNotes ? 'ops_config' : (cfg?.source || 'builtin'),
      downloadUrl: String(cfg?.downloadUrl || '').trim(),
      shouldAutoPopup: !!cfg?.shouldAutoPopup,
    };
  }

  function resolveMavenDeps(overview) {
    const rawList = Array.isArray(overview?.inventory) ? overview.inventory : null;
    if (!rawList || !rawList.length) return FALLBACK_MAVEN_DEPS;
    const skipCoords = new Set(['Eigen', 'LLVM libc++', 'Independent JPEG Group / libjpeg-turbo', 'libpng']);
    const skipPrefixes = ['77-ledger:', 'PaddlePaddle:', 'com.microsoft.onnxruntime:', 'org.opencv:'];
    const filtered = [];
    for (const item of rawList) {
      const coord = String(item?.coordinate || '').trim();
      if (!coord || skipCoords.has(coord) || skipPrefixes.some(p => coord.startsWith(p))) continue;
      const licArr = Array.isArray(item.licenses) ? item.licenses : [];
      let licName = String(licArr[0]?.name || 'Apache-2.0').trim();
      if (/apache/i.test(licName)) licName = 'Apache-2.0';
      else if (/mit/i.test(licName)) licName = 'MIT';
      else if (/mpl/i.test(licName)) licName = 'MPL-2.0';
      else if (/bsd/i.test(licName)) licName = 'BSD';
      const notices = Array.isArray(item.original_notices) ? item.original_notices : [];
      filtered.push({
        coordinate: coord,
        license: licName,
        noticeFile: notices[0]?.file || '809fa1ed21450f59827d.txt',
        sha256: String(item.artifact_sha256 || '').slice(0, 12),
      });
    }
    return filtered.length ? filtered : FALLBACK_MAVEN_DEPS;
  }

  function formatMavenRole(coord) {
    if (coord.startsWith('androidx.lifecycle:')) return 'Android 生命周期组件';
    if (coord.startsWith('androidx.core:')) return 'Android 核心兼容库';
    if (coord.startsWith('androidx.collection:')) return '高性能集合数据结构';
    if (coord.startsWith('androidx.annotation:')) return '编译期与空安全注解';
    if (coord.startsWith('androidx.profileinstaller:')) return '基准配置文件加速';
    if (coord.startsWith('androidx.')) return 'AndroidX 基础支持组件';
    if (coord.startsWith('org.jetbrains.kotlinx:kotlinx-coroutines')) return 'Kotlin 异步协程调度';
    if (coord.startsWith('org.jetbrains.kotlin:')) return 'Kotlin 标准运行库';
    if (coord.startsWith('net.lingala.zip4j:')) return '官方账单压缩包流式读取';
    if (coord.startsWith('com.google.guava:')) return '异步回调基础接口';
    return '基础运行时依赖库';
  }

  function mainPageTemplate(assets) {
    assetBase = assets || assetBase;
    return `
    <section class="screen app profile-page about-page" id="about-app" aria-labelledby="about-app-title" inert>
      <div class="ab-shell">
        <header class="ab-topbar">
          <button type="button" class="ab-back-btn" id="about-app-back" aria-label="返回我的">${SVG.back}</button>
          <h1 class="ab-top-title" id="about-app-title" tabindex="-1">关于77记账</h1>
          <span class="ab-top-spacer" aria-hidden="true"></span>
        </header>

        <div class="ab-hero-stage">
          <div class="ab-hero-art-box">
            <span class="ab-hero-glow" aria-hidden="true"></span>
            <img class="ab-hero-purse" src="${assetBase}about-purse-clay.webp" alt="" width="420" height="365" draggable="false"/>
          </div>
          <h2 class="ab-brand-name">77记账</h2>
          <button type="button" class="ab-version-jewel" id="about-version-pill">
            <span class="ab-dot" aria-hidden="true"></span>
            <span id="about-version-badge">v0.6.0-v6</span>
          </button>
        </div>

        <article class="ab-pure-ticket" aria-label="本机记账概览">
          <div class="ab-pt-stats">
            <div class="ab-pt-col">
              <span class="ab-pt-num"><span id="about-stat-days">1</span><small>天</small></span>
              <span class="ab-pt-lbl">相伴记账</span>
            </div>
            <div class="ab-pt-col">
              <span class="ab-pt-num"><span id="about-stat-records">0</span><small>笔</small></span>
              <span class="ab-pt-lbl">累计记录</span>
            </div>
            <div class="ab-pt-col">
              <span class="ab-pt-num"><span id="about-stat-books">1</span><small>本</small></span>
              <span class="ab-pt-lbl">独立账本</span>
            </div>
          </div>
          <div class="ab-ticket-seam" aria-hidden="true"><span class="ab-ticket-seam-line"></span></div>
          <div class="ab-pt-trust">
            <span class="ab-pt-trust-item">${SVG.check}<span>本机识别</span></span>
            <span class="ab-pt-sep" aria-hidden="true">·</span>
            <span class="ab-pt-trust-item"><span>离线可用</span></span>
            <span class="ab-pt-sep" aria-hidden="true">·</span>
            <span class="ab-pt-trust-item"><span>无广告</span></span>
          </div>
        </article>

        <nav class="ab-chapter-card" aria-label="关于77记账目录">
          <button type="button" class="ab-chapter-row" id="about-check-update">
            <span class="ab-ch-left">
              <span class="ab-ch-ico" data-ab-tone="peach">${SVG.sparkle}</span>
              <span class="ab-ch-title">版本更新</span>
            </span>
            <span class="ab-ch-right">
              <span id="about-update-meta">已是最新</span>
              <span class="ab-ch-badge-new" id="about-update-row-pill" hidden></span>
              <span class="ab-chev" aria-hidden="true">›</span>
            </span>
          </button>

          <button type="button" class="ab-chapter-row" id="about-licenses">
            <span class="ab-ch-left">
              <span class="ab-ch-ico" data-ab-tone="lavender">${SVG.book}</span>
              <span class="ab-ch-title">许可与第三方声明</span>
            </span>
            <span class="ab-ch-right">
              <span>GNU GPL v3.0</span>
              <span class="ab-chev" aria-hidden="true">›</span>
            </span>
          </button>

          <button type="button" class="ab-chapter-row" id="about-privacy">
            <span class="ab-ch-left">
              <span class="ab-ch-ico" data-ab-tone="mint">${SVG.shield}</span>
              <span class="ab-ch-title">数据与隐私</span>
            </span>
            <span class="ab-ch-right">
              <span class="ab-chev" aria-hidden="true">›</span>
            </span>
          </button>

          <button type="button" class="ab-chapter-row" id="about-legal-privacy" data-open-legal="privacy">
            <span class="ab-ch-left">
              <span class="ab-ch-ico" data-ab-tone="peach">${SVG.book}</span>
              <span class="ab-ch-title">用户协议与隐私政策</span>
            </span>
            <span class="ab-ch-right">
              <span>查阅</span>
              <span class="ab-chev" aria-hidden="true">›</span>
            </span>
          </button>

          <button type="button" class="ab-chapter-row" id="about-community">
            <span class="ab-ch-left">
              <span class="ab-ch-ico" data-ab-tone="mint">${SVG.qr}</span>
              <span class="ab-ch-title">加入内测交流群</span>
            </span>
            <span class="ab-ch-right">
              <span id="about-community-wechat">微信 gzs-47</span>
              <span class="ab-chev" aria-hidden="true">›</span>
            </span>
          </button>

          <button type="button" class="ab-chapter-row" id="about-feedback">
            <span class="ab-ch-left">
              <span class="ab-ch-ico" data-ab-tone="butter">${SVG.chat}</span>
              <span class="ab-ch-title">帮助与反馈</span>
            </span>
            <span class="ab-ch-right">
              <span class="ab-ch-unread" id="about-feedback-unread" hidden></span>
              <span class="ab-chev" aria-hidden="true">›</span>
            </span>
          </button>
        </nav>
      </div>
    </section>`;
  }

  function updatesPageTemplate(assets) {
    assetBase = assets || assetBase;
    return `
    <section class="screen app profile-page about-updates-page" id="about-updates" aria-labelledby="about-updates-title" inert>
      <div class="ab-shell">
        <header class="ab-topbar">
          <button type="button" class="ab-back-btn" id="about-updates-back" aria-label="返回关于77记账">${SVG.back}</button>
          <h1 class="ab-top-title" id="about-updates-title" tabindex="-1">版本更新</h1>
          <button type="button" class="ab-top-pill" id="about-updates-check-btn">检查更新</button>
        </header>

        <div class="ab-upgrade-strip" id="about-updates-available" hidden>
          <div class="ab-upgrade-copy">
            <span class="ab-upgrade-title" id="about-upgrade-ver">发现新版本</span>
            <span class="ab-upgrade-notes" id="about-upgrade-notes">包含性能优化与体验改进</span>
          </div>
          <div class="ab-upgrade-actions">
            <button type="button" class="ab-upgrade-copy-btn" id="about-upgrade-changelog">更新日志</button>
            <button type="button" class="ab-upgrade-copy-btn" id="about-upgrade-copy" hidden>复制链接</button>
            <button type="button" class="ab-upgrade-btn" id="about-upgrade-open">下载更新</button>
          </div>
        </div>

        <article class="ab-release-card" aria-label="当前版本特性">
          <div class="ab-rhc-stage">
            <div class="ab-rhc-ver-bar">
              <span class="ab-rhc-ver-num" id="about-updates-cur-ver">v0.6.0-v6</span>
              <span class="ab-rhc-ver-pill" id="about-updates-cur-source">当前版本</span>
              <button type="button" class="ab-rhc-log-btn" id="about-open-changelog-modal">更新日志</button>
            </div>
            <img class="ab-rhc-clay" src="${assetBase}smart-capsule-clay.webp" alt="" width="144" height="144" draggable="false"/>
            <div class="ab-mini-peeler" aria-hidden="true">
              <div class="ab-mp-top"><span>自由净活钱</span><span>已剥除硬账</span></div>
              <div class="ab-mp-val">¥3,240.00</div>
              <div class="ab-mp-bar"><span class="ab-mp-seg-1"></span><span class="ab-mp-seg-2"></span><span class="ab-mp-seg-3"></span></div>
            </div>
            <div class="ab-mini-capsule" aria-hidden="true">
              <div class="ab-mc-left">
                <span class="ab-mc-dot">${SVG.coffee}</span>
                <div>
                  <div class="ab-mc-name">瑞幸咖啡</div>
                  <div class="ab-mc-sub">● 0.28s 已入账</div>
                </div>
              </div>
              <span class="ab-mc-amt">−¥18.50</span>
            </div>
          </div>
          <ul class="ab-rhc-bullets" id="about-release-bullets">
            <li>奶油蜜桃软糖全套重绘，纯白棉花糖浮卡与果冻发光胶囊交互</li>
            <li>桌面微件家族 V2、24 枚里程碑软陶勋章墙与二级分类树</li>
            <li>本机离线 PP-OCRv6 灵动胶囊秒记与三层真家底自由活钱剥离</li>
          </ul>
        </article>

        <div class="ab-timeline" aria-label="历史版本记录">
          <div class="ab-tl-item">
            <span class="ab-tl-node" aria-hidden="true"></span>
            <div class="ab-tl-head">
              <span class="ab-tl-ver">v0.5.8</span>
              <span class="ab-tl-date">2026.10</span>
            </div>
            <p class="ab-tl-desc">微信与支付宝账单内存流式对账，退款自动冲抵。</p>
          </div>

          <div class="ab-tl-item">
            <span class="ab-tl-node" aria-hidden="true"></span>
            <div class="ab-tl-head">
              <span class="ab-tl-ver">v0.5.0</span>
              <span class="ab-tl-date">2026.10</span>
            </div>
            <p class="ab-tl-desc">多账本独立核算、心愿储蓄罐与本地全量备份恢复。</p>
          </div>

          <div class="ab-tl-item">
            <span class="ab-tl-node" aria-hidden="true"></span>
            <div class="ab-tl-head">
              <span class="ab-tl-ver">v0.4.2</span>
              <span class="ab-tl-date">2026.09</span>
            </div>
            <p class="ab-tl-desc">支持生物识别隐私锁与后台多任务高斯防窥遮罩。</p>
          </div>
        </div>
      </div>
    </section>`;
  }

  function licensesPageTemplate(assets) {
    assetBase = assets || assetBase;
    return `
    <section class="screen app profile-page about-licenses-screen" id="about-licenses-page" aria-labelledby="about-licenses-title" inert>
      <div class="ab-shell">
        <header class="ab-topbar">
          <button type="button" class="ab-back-btn" id="about-licenses-back" aria-label="返回关于77记账">${SVG.back}</button>
          <h1 class="ab-top-title" id="about-licenses-title" tabindex="-1">许可与第三方声明</h1>
          <span class="ab-top-spacer" aria-hidden="true"></span>
        </header>

        <button type="button" class="ab-gpl-card" id="about-open-project-gpl">
          <span class="ab-gpl-left">
            <img class="ab-gpl-icon" src="${assetBase}app-icon.webp" alt="" width="96" height="96" draggable="false"/>
            <span class="ab-gpl-title-wrap">
              <span class="ab-gpl-name">77记账</span>
              <span class="ab-gpl-tag">GNU GPL v3.0 开源许可</span>
            </span>
          </span>
          <span class="ab-gpl-right">
            <span>协议全文</span>
            <span class="ab-chev" aria-hidden="true">›</span>
          </span>
        </button>

        <div class="ab-seg-bar" role="tablist" aria-label="许可类别">
          <button type="button" class="ab-seg-btn" role="tab" data-oss-tab="engines" aria-selected="true" id="ab-tab-engines">识别引擎 5</button>
          <button type="button" class="ab-seg-btn" role="tab" data-oss-tab="deps" aria-selected="false" id="ab-tab-deps">基础依赖 23</button>
          <button type="button" class="ab-seg-btn" role="tab" data-oss-tab="fonts" aria-selected="false" id="ab-tab-fonts">字体与图标</button>
        </div>

        <div class="ab-oss-card" id="about-oss-list" role="tabpanel" aria-labelledby="ab-tab-engines"></div>

        <p class="ab-oss-footnote">银行图形标识权利归各银行所有，仅用于本地标记账户类型</p>
      </div>
    </section>`;
  }

  function renderMain() {
    const overview = readOverview();
    const upd = readUpdateState();
    const verLabel = normalizeVer(overview.version);

    const daysEl = document.getElementById('about-stat-days');
    const recEl = document.getElementById('about-stat-records');
    const booksEl = document.getElementById('about-stat-books');
    if (daysEl) daysEl.textContent = String(Math.max(1, Number(overview.companionDays || 1)));
    if (recEl) recEl.textContent = String(Math.max(0, Number(overview.totalRecords || 0)));
    if (booksEl) booksEl.textContent = String(Math.max(1, Number(overview.booksCount || 1)));

    const pillBtn = document.getElementById('about-version-pill');
    const badgeEl = document.getElementById('about-version-badge');
    if (badgeEl) {
      badgeEl.innerHTML = upd.hasUpdate && upd.latestVersionName
        ? `<span class="ab-ver-nowrap">${esc(verLabel)}</span> <span aria-hidden="true">→</span> <span class="ab-ver-nowrap">${esc(upd.latestVersionName)}</span>`
        : `<span class="ab-ver-nowrap">${esc(verLabel)}</span>`;
    }
    if (pillBtn) {
      pillBtn.classList.toggle('has-update', upd.hasUpdate);
    }

    const rowMeta = document.getElementById('about-update-meta');
    const rowPill = document.getElementById('about-update-row-pill');
    if (rowPill) {
      rowPill.hidden = !upd.hasUpdate;
      rowPill.innerHTML = upd.hasUpdate ? `新版本 <span class="ab-ver-nowrap">${esc(upd.latestVersionName)}</span>` : '';
    }
    if (rowMeta) {
      rowMeta.hidden = upd.hasUpdate;
      rowMeta.textContent = '已是最新';
    }

    const unreadCount = Number(window.__ledgerBookSnapshot?.unreadSupportCount || 0);
    const unreadBadge = document.getElementById('about-feedback-unread');
    if (unreadBadge) {
      unreadBadge.hidden = !(unreadCount > 0);
      unreadBadge.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
    }

    const communityWechat = document.getElementById('about-community-wechat');
    if (communityWechat) {
      const wechatId = window.LedgerCommunity?.snapshot?.().wechatId || 'gzs-47';
      communityWechat.textContent = `微信 ${wechatId}`;
    }
  }

  function renderUpdates() {
    const overview = readOverview();
    const upd = readUpdateState();
    const changelog = readChangelogState();
    const verLabel = normalizeVer(overview.version);

    const curVerEl = document.getElementById('about-updates-cur-ver');
    if (curVerEl) curVerEl.textContent = verLabel;

    const sourcePill = document.getElementById('about-updates-cur-source');
    if (sourcePill) {
      sourcePill.textContent = changelog.source === 'ops_config' ? '当前版本 · 已同步日志' : '当前版本';
    }

    const bulletsEl = document.getElementById('about-release-bullets');
    if (bulletsEl && changelog.items.length) {
      bulletsEl.innerHTML = changelog.items.slice(0, 6).map(item => `<li>${esc(item)}</li>`).join('');
    }

    const strip = document.getElementById('about-updates-available');
    const verTitle = document.getElementById('about-upgrade-ver');
    const notesEl = document.getElementById('about-upgrade-notes');
    const copyBtn = document.getElementById('about-upgrade-copy');
    const openBtn = document.getElementById('about-upgrade-open');
    if (strip) {
      strip.hidden = !upd.hasUpdate;
      if (upd.hasUpdate) {
        const parsedItems = parseReleaseNoteItems(upd.releaseNotes, ['包含性能优化与体验改进，建议升级体验']);
        if (verTitle) verTitle.innerHTML = `新版本 <span class="ab-ver-nowrap">${esc(upd.latestVersionName)}</span>`;
        if (notesEl) notesEl.textContent = parsedItems.slice(0, 2).join(' · ');
        const hasUrl = /^https:\/\/\S+$/i.test(upd.downloadUrl);
        if (copyBtn) copyBtn.hidden = !hasUrl;
        if (openBtn) openBtn.textContent = hasUrl ? '下载更新' : '查看详情';
      }
    }

    const checkBtn = document.getElementById('about-updates-check-btn');
    if (checkBtn) {
      checkBtn.disabled = checkingUpdate;
      checkBtn.textContent = checkingUpdate ? '检查中…' : '检查更新';
    }
  }

  function markLocalUpdateRead(versionCode) {
    const b = bridge();
    if (versionCode > 0) {
      try { b?.markUpdateSeen?.(Number(versionCode)); } catch (_) {}
    }
    if (cachedAppUpdate && typeof cachedAppUpdate === 'object') {
      cachedAppUpdate.unread = false;
      cachedAppUpdate.hasNewBadge = false;
    }
    for (const snap of [window.__ledgerBookSnapshot, window.__ledgerEnhancementsSnapshot]) {
      if (snap?.appUpdate && typeof snap.appUpdate === 'object') {
        snap.appUpdate.unread = false;
        snap.appUpdate.hasNewBadge = false;
      }
    }
    const targetSnap = window.__ledgerEnhancementsSnapshot || window.__ledgerBookSnapshot;
    if (targetSnap) window.LedgerEnhancements?.syncSnapshot?.(targetSnap);
    renderMain();
    if (typeof page !== 'undefined' && page === 'about-updates') renderUpdates();
  }

  function openUpdateModal(updateOverride = null) {
    if (typeof showSheet !== 'function') {
      bridge()?.openAppUpdate?.();
      return;
    }
    const overview = readOverview();
    const curVer = normalizeVer(overview.version);
    const baseUpd = updateOverride && typeof updateOverride === 'object'
      ? {
          hasUpdate: Number(updateOverride.latestVersionCode || 0) > 0,
          latestVersionCode: Number(updateOverride.latestVersionCode || 0),
          latestVersionName: normalizeVer(updateOverride.latestVersionName),
          releaseNotes: String(updateOverride.releaseNotes || '').trim(),
          downloadUrl: String(updateOverride.downloadUrl || '').trim(),
        }
      : readUpdateState();

    if (!baseUpd.hasUpdate) {
      openChangelogModal({ mode: 'manual' });
      return;
    }

    markLocalUpdateRead(baseUpd.latestVersionCode);
    const items = parseReleaseNoteItems(baseUpd.releaseNotes, [
      '包含性能优化、体验细节打磨与稳定性增强，推荐升级体验',
    ]);
    const hasHttpsUrl = /^https:\/\/\S+$/i.test(baseUpd.downloadUrl);

    showSheet(
      `发现新版本 ${nonBreakingVer(baseUpd.latestVersionName)}`,
      `<div class="ab-modal-sheet" id="ab-update-modal">
        <div class="ab-modal-hero">
          <div class="ab-modal-hero-copy">
            <span class="ab-modal-kicker">推荐升级 · 运营版本提醒</span>
            <strong class="ab-modal-ver-flow"><span class="ab-ver-nowrap">${esc(curVer)}</span> <span aria-hidden="true">→</span> <span class="ab-ver-nowrap">${esc(baseUpd.latestVersionName)}</span></strong>
            <span class="ab-modal-sub">本地账本与隐私数据完整保留，覆盖安装即可平滑升级</span>
          </div>
          <img class="ab-modal-clay" src="${assetBase}smart-capsule-clay.webp" alt="" width="112" height="112" draggable="false"/>
        </div>
        <div class="ab-modal-sec-head">
          <span class="ab-modal-sec-title">本次更新日志</span>
          <span class="ab-modal-sec-count">共 ${items.length} 项</span>
        </div>
        <ol class="ab-modal-list">
          ${items.map((line, idx) => `
            <li class="ab-modal-item">
              <span class="ab-modal-idx" aria-hidden="true">${String(idx + 1).padStart(2, '0')}</span>
              <span class="ab-modal-text">${esc(line)}</span>
            </li>`).join('')}
        </ol>
        ${hasHttpsUrl ? `
          <div class="ab-modal-link-bar">
            <span class="ab-modal-link-url" title="${esc(baseUpd.downloadUrl)}">${esc(baseUpd.downloadUrl)}</span>
            <button type="button" class="ab-modal-copy-chip" id="ab-modal-copy-url">复制链接</button>
          </div>
        ` : ''}
        <div class="ab-modal-actions">
          <button type="button" class="ab-modal-btn-secondary" id="ab-modal-remind-later">本版暂不提醒</button>
          <button type="button" class="ab-modal-btn-primary" id="ab-modal-download-now">${hasHttpsUrl ? '立即下载更新' : '前往版本页'}</button>
        </div>
      </div>`,
      'about-update-modal',
    );

    const copyUrlBtn = document.getElementById('ab-modal-copy-url');
    if (copyUrlBtn) {
      copyUrlBtn.onclick = () => {
        window.LedgerHaptics?.light?.();
        const b = bridge();
        if (baseUpd.downloadUrl && b && typeof b.copyUpdateDownloadUrl === 'function') {
          b.copyUpdateDownloadUrl(baseUpd.downloadUrl);
        } else if (baseUpd.downloadUrl && navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(baseUpd.downloadUrl).then(() => {
            if (typeof notify === 'function') notify('已复制下载链接');
          }).catch(() => {});
        }
      };
    }

    const laterBtn = document.getElementById('ab-modal-remind-later');
    if (laterBtn) {
      laterBtn.onclick = () => {
        window.LedgerHaptics?.light?.();
        if (baseUpd.latestVersionCode > 0) {
          if (window.LedgerBooks?.dismissUpdateBannerLocal) {
            window.LedgerBooks.dismissUpdateBannerLocal(baseUpd.latestVersionCode);
          } else {
            try { bridge()?.dismissUpdateBanner?.(baseUpd.latestVersionCode); } catch (_) {}
          }
        }
        if (typeof closeSheet === 'function') closeSheet();
      };
    }

    const dlBtn = document.getElementById('ab-modal-download-now');
    if (dlBtn) {
      dlBtn.onclick = () => {
        window.LedgerHaptics?.confirm?.();
        const b = bridge();
        if (hasHttpsUrl) {
          if (typeof closeSheet === 'function') closeSheet();
          if (b && typeof b.openUpdateDownloadUrl === 'function') {
            b.openUpdateDownloadUrl(baseUpd.downloadUrl);
          } else {
            window.open(baseUpd.downloadUrl, '_blank', 'noopener,noreferrer');
          }
          return;
        }
        if (typeof closeSheet === 'function') closeSheet(false);
        openUpdates();
      };
    }
  }

  function openChangelogModal(opts = {}) {
    if (typeof showSheet !== 'function') return;
    const isWhatsNew = opts?.mode === 'whats-new';
    const changelog = readChangelogState();
    if (changelog.versionCode > 0 && !opts?.alreadyAcked) {
      try { bridge()?.ackCurrentChangelog?.(changelog.versionCode); } catch (_) {}
    }
    if (window.__ledgerBookSnapshot?.releaseChangelog) {
      window.__ledgerBookSnapshot.releaseChangelog.shouldAutoPopup = false;
    }

    const kicker = isWhatsNew
      ? '已升级至新版本 · 更新日志'
      : (changelog.source === 'ops_config' ? '版本更新日志 · 运营配置同步' : '版本更新日志 · 当前版本');
    const title = isWhatsNew
      ? `欢迎体验 ${nonBreakingVer(changelog.versionName)}`
      : `${nonBreakingVer(changelog.versionName)} 更新日志`;

    showSheet(
      title,
      `<div class="ab-modal-sheet" id="ab-changelog-modal">
        <div class="ab-modal-hero">
          <div class="ab-modal-hero-copy">
            <span class="ab-modal-kicker">${esc(kicker)}</span>
            <strong class="ab-modal-ver-flow"><span class="ab-ver-nowrap">${esc(changelog.versionName)}</span> · 奶油蜜桃新篇</strong>
            <span class="ab-modal-sub">无感秒记每笔日常，剥开虚胖数字看清真家底</span>
          </div>
          <img class="ab-modal-clay" src="${assetBase}about-purse-clay.webp" alt="" width="116" height="101" draggable="false"/>
        </div>
        <div class="ab-modal-sec-head">
          <span class="ab-modal-sec-title">核心更新内容</span>
          <span class="ab-modal-sec-count">共 ${changelog.items.length} 项</span>
        </div>
        <ol class="ab-modal-list">
          ${changelog.items.map((line, idx) => `
            <li class="ab-modal-item">
              <span class="ab-modal-idx" aria-hidden="true">${String(idx + 1).padStart(2, '0')}</span>
              <span class="ab-modal-text">${esc(line)}</span>
            </li>`).join('')}
        </ol>
        <div class="ab-modal-actions">
          ${isWhatsNew ? `<button type="button" class="ab-modal-btn-secondary" id="ab-changelog-more">关于与历史版本</button>` : ''}
          <button type="button" class="ab-modal-btn-primary" id="ab-changelog-ack">${isWhatsNew ? '开启新体验' : '知道了'}</button>
        </div>
      </div>`,
      'about-changelog-modal',
    );

    const moreBtn = document.getElementById('ab-changelog-more');
    if (moreBtn) {
      moreBtn.onclick = () => {
        window.LedgerHaptics?.light?.();
        if (typeof closeSheet === 'function') closeSheet(false);
        returnScreen = typeof page !== 'undefined' && page ? page : 'home';
        openUpdates();
      };
    }

    const ackBtn = document.getElementById('ab-changelog-ack');
    if (ackBtn) {
      ackBtn.onclick = () => {
        window.LedgerHaptics?.confirm?.();
        if (typeof closeSheet === 'function') closeSheet();
      };
    }
  }

  function renderLicenses() {
    const overview = readOverview();
    const deps = resolveMavenDeps(overview);

    const depsTab = document.getElementById('ab-tab-deps');
    if (depsTab) depsTab.textContent = `基础依赖 ${deps.length}`;

    document.querySelectorAll('#about-licenses-page [data-oss-tab]').forEach(btn => {
      const active = btn.dataset.ossTab === activeOssTab;
      btn.setAttribute('aria-selected', String(active));
    });

    const listEl = document.getElementById('about-oss-list');
    if (!listEl) return;
    listEl.setAttribute(
      'aria-labelledby',
      activeOssTab === 'deps' ? 'ab-tab-deps' : activeOssTab === 'fonts' ? 'ab-tab-fonts' : 'ab-tab-engines',
    );

    if (activeOssTab === 'engines') {
      listEl.innerHTML = ENGINE_ITEMS.map((item, idx) => `
        <button type="button" class="ab-oss-row" data-oss-kind="engine" data-oss-idx="${idx}">
          <span class="ab-oss-main">
            <span class="ab-oss-line1">
              <span class="ab-oss-name">${esc(item.name)}</span>
              <span class="ab-oss-lic">${esc(item.license)}</span>
            </span>
            <span class="ab-oss-role">${esc(item.role)}</span>
          </span>
          <span class="ab-chev" aria-hidden="true">›</span>
        </button>`).join('');
      return;
    }

    if (activeOssTab === 'fonts') {
      listEl.innerHTML = FONT_BRAND_ITEMS.map((item, idx) => `
        <button type="button" class="ab-oss-row" data-oss-kind="font" data-oss-idx="${idx}">
          <span class="ab-oss-main">
            <span class="ab-oss-line1">
              <span class="ab-oss-name">${esc(item.name)}</span>
              <span class="ab-oss-lic">${esc(item.license)}</span>
            </span>
            <span class="ab-oss-role">${esc(item.role)}</span>
          </span>
          <span class="ab-chev" aria-hidden="true">›</span>
        </button>`).join('');
      return;
    }

    // Uniform two-line rhythm for variable-length Maven coordinates
    listEl.innerHTML = deps.map((dep, idx) => `
      <button type="button" class="ab-oss-row" data-oss-kind="dep" data-oss-idx="${idx}">
        <span class="ab-oss-main">
          <span class="ab-oss-line1">
            <span class="ab-oss-name">${esc(dep.coordinate)}</span>
          </span>
          <span class="ab-oss-role-line">
            <span class="ab-oss-lic">${esc(dep.license)}</span>
            <span class="ab-oss-role">${esc(formatMavenRole(dep.coordinate))}</span>
          </span>
        </span>
        <span class="ab-chev" aria-hidden="true">›</span>
      </button>`).join('');
  }

  function openLicenseReaderSheet(title, subtitle, content) {
    if (typeof showSheet !== 'function') return;
    const cleanText = formatLicenseText(content);
    showSheet(
      title,
      `<div class="ab-license-reader">
        ${subtitle ? `<div class="ab-license-meta"><span>${esc(subtitle)}</span><span>离线内置声明</span></div>` : ''}
        <pre class="ab-license-pre">${esc(cleanText)}</pre>
      </div>`,
    );
  }

  function readNoticeFromBridge(fileKey) {
    const b = bridge();
    if (!b || !fileKey) return null;
    try {
      if (typeof b.readOfflineLicense === 'function') {
        const res = JSON.parse(b.readOfflineLicense(String(fileKey)));
        if (res && res.ok && res.content) return String(res.content);
      }
    } catch (_) {}
    return null;
  }

  function handleOpenProjectGpl() {
    const text = readNoticeFromBridge('project')
      || '77记账项目源代码采用 GNU General Public License v3.0（GPL-3.0-only）开源许可。\n\n你可以自由使用、研究、修改并在遵守 GPL v3.0 条款的前提下分发本软件及其衍生版本；完整许可全文内置于应用与 GitHub 开源仓库根目录 LICENSE 文件。\n\n内置第三方开源基础库与字体资源保留各自原始许可与署名声明。';
    openLicenseReaderSheet('GNU GPL v3.0 开源许可', 'GPL-3.0-only · 开源软件许可', text);
  }

  function handleOssItemClick(kind, index) {
    if (kind === 'engine') {
      const item = ENGINE_ITEMS[index];
      if (!item) return;
      const text = readNoticeFromBridge(item.fileKey) || item.fallbackSummary;
      openLicenseReaderSheet(item.name, item.license, text);
      return;
    }
    if (kind === 'font') {
      const item = FONT_BRAND_ITEMS[index];
      if (!item) return;
      const text = item.fileKey === 'bank-attribution'
        ? item.fallbackSummary
        : (readNoticeFromBridge(item.fileKey) || item.fallbackSummary);
      openLicenseReaderSheet(item.name, item.license, text);
      return;
    }
    if (kind === 'dep') {
      const deps = resolveMavenDeps(readOverview());
      const dep = deps[index];
      if (!dep) return;
      const noticeText = dep.noticeFile ? readNoticeFromBridge(dep.noticeFile) : null;
      const fallback = `${dep.coordinate}\n\nLicense: ${dep.license}${dep.sha256 ? `\nArtifact SHA-256 prefix: ${dep.sha256}…` : ''}\n\nLicensed under the ${dep.license} License. Full text is packaged offline in assets/licenses/.`;
      openLicenseReaderSheet(dep.coordinate.split(':').slice(0, 2).join(':'), dep.license, noticeText || fallback);
    }
  }

  function triggerCheckUpdate() {
    if (checkingUpdate) return;
    const b = bridge();
    if (b && typeof b.checkUpdateInline === 'function') {
      checkingUpdate = true;
      renderUpdates();
      const reqId = `ab-upd-${Date.now()}`;
      b.checkUpdateInline(reqId);
      setTimeout(() => {
        if (checkingUpdate) {
          checkingUpdate = false;
          renderUpdates();
        }
      }, 8000);
      return;
    }
    if (b && typeof b.openAppUpdate === 'function') {
      b.openAppUpdate();
      return;
    }
    const ver = normalizeVer(readOverview().version);
    if (typeof notify === 'function') notify(`当前已是最新版本（${ver}）`);
  }

  function onCheckUpdateDone(payload) {
    checkingUpdate = false;
    const data = payload && typeof payload === 'object' ? payload : {};
    if (data.ok) {
      cachedAppUpdate = data.hasUpdate && data.appUpdate ? data.appUpdate : null;
      if (data.releaseChangelog && typeof data.releaseChangelog === 'object') {
        cachedChangelog = data.releaseChangelog;
      }
      if (window.__ledgerBookSnapshot) {
        window.__ledgerBookSnapshot.appUpdate = cachedAppUpdate;
        if (cachedChangelog !== undefined) {
          window.__ledgerBookSnapshot.releaseChangelog = cachedChangelog;
        }
        window.LedgerEnhancements?.syncSnapshot?.(window.__ledgerBookSnapshot);
      }
    }
    renderMain();
    renderUpdates();
    if (data.error) {
      if (typeof notify === 'function') notify(String(data.error));
      return;
    }
    if (data.hasUpdate) {
      dismissToast();
      openUpdateModal(cachedAppUpdate);
      return;
    }
    const ver = normalizeVer(data.currentVersion || readOverview().version);
    if (typeof notify === 'function') notify(`当前已是最新版本（${ver}）`);
  }

  function bindOnce() {
    if (bound) return;
    bound = true;

    document.addEventListener('click', event => {
      const backMain = event.target.closest('#about-app-back');
      if (backMain) {
        window.LedgerHaptics?.light?.();
        close();
        return;
      }

      const verPill = event.target.closest('#about-version-pill');
      if (verPill) {
        window.LedgerHaptics?.light?.();
        const upd = readUpdateState();
        if (upd.hasUpdate) openUpdateModal();
        else openChangelogModal({ mode: 'manual', from: 'about-app' });
        return;
      }

      const openLogBtn = event.target.closest('#about-open-changelog-modal');
      if (openLogBtn) {
        window.LedgerHaptics?.light?.();
        openChangelogModal({ mode: 'manual', from: 'about-updates' });
        return;
      }

      const upgradeLogBtn = event.target.closest('#about-upgrade-changelog');
      if (upgradeLogBtn) {
        window.LedgerHaptics?.light?.();
        openUpdateModal();
        return;
      }

      const rowUpdates = event.target.closest('#about-check-update');
      if (rowUpdates) {
        window.LedgerHaptics?.light?.();
        openUpdates();
        return;
      }

      const rowLicenses = event.target.closest('#about-licenses');
      if (rowLicenses) {
        window.LedgerHaptics?.light?.();
        openLicenses();
        return;
      }

      const rowPrivacy = event.target.closest('#about-privacy');
      if (rowPrivacy) {
        window.LedgerHaptics?.light?.();
        dismissToast();
        if (typeof privacyFromEl === 'function') privacyFromEl(rowPrivacy);
        return;
      }

      const rowCommunity = event.target.closest('#about-community');
      if (rowCommunity) {
        window.LedgerHaptics?.light?.();
        dismissToast();
        window.LedgerCommunity?.open?.({ mode: 'community' });
        return;
      }

      const rowFeedback = event.target.closest('#about-feedback');
      if (rowFeedback) {
        window.LedgerHaptics?.light?.();
        dismissToast();
        if (window.ThemeTwoHelpFeedback?.open && document.getElementById('help-feedback')) {
          window.ThemeTwoHelpFeedback.open({ returnPage: 'about-app', returnFocus: 'about-feedback' });
        } else {
          document.getElementById('profile-feedback')?.click();
        }
        return;
      }

      const backUpdates = event.target.closest('#about-updates-back');
      if (backUpdates) {
        window.LedgerHaptics?.light?.();
        closeUpdates();
        return;
      }

      const checkBtn = event.target.closest('#about-updates-check-btn');
      if (checkBtn) {
        window.LedgerHaptics?.light?.();
        triggerCheckUpdate();
        return;
      }

      const openUpgradeBtn = event.target.closest('#about-upgrade-open');
      if (openUpgradeBtn) {
        window.LedgerHaptics?.light?.();
        const upd = readUpdateState();
        const b = bridge();
        if (upd.downloadUrl && b && typeof b.openUpdateDownloadUrl === 'function') {
          b.openUpdateDownloadUrl(upd.downloadUrl);
        } else if (b && typeof b.openAppUpdate === 'function') {
          b.openAppUpdate();
        }
        return;
      }

      const copyUpgradeBtn = event.target.closest('#about-upgrade-copy');
      if (copyUpgradeBtn) {
        window.LedgerHaptics?.light?.();
        const upd = readUpdateState();
        const b = bridge();
        if (upd.downloadUrl && b && typeof b.copyUpdateDownloadUrl === 'function') {
          b.copyUpdateDownloadUrl(upd.downloadUrl);
        } else if (upd.downloadUrl && navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(upd.downloadUrl).then(() => {
            if (typeof notify === 'function') notify('已复制下载链接');
          }).catch(() => {});
        }
        return;
      }

      const backLicenses = event.target.closest('#about-licenses-back');
      if (backLicenses) {
        window.LedgerHaptics?.light?.();
        closeLicenses();
        return;
      }

      const gplBtn = event.target.closest('#about-open-project-gpl');
      if (gplBtn) {
        window.LedgerHaptics?.light?.();
        handleOpenProjectGpl();
        return;
      }

      const segBtn = event.target.closest('#about-licenses-page [data-oss-tab]');
      if (segBtn) {
        const nextTab = segBtn.dataset.ossTab;
        if (nextTab && nextTab !== activeOssTab) {
          window.LedgerHaptics?.light?.();
          activeOssTab = nextTab;
          renderLicenses();
        }
        return;
      }

      const ossRow = event.target.closest('#about-licenses-page [data-oss-kind]');
      if (ossRow) {
        window.LedgerHaptics?.light?.();
        handleOssItemClick(ossRow.dataset.ossKind, Number(ossRow.dataset.ossIdx || 0));
      }
    });
  }

  function open(opts = {}) {
    bindOnce();
    dismissToast();
    const animate = opts.animate !== false;
    if (opts.returnPage) returnScreen = opts.returnPage;
    cachedOverview = null;
    renderMain();
    go('about-app', null, animate);
    const screen = document.getElementById('about-app');
    if (screen) screen.scrollTop = 0;
    document.getElementById('about-app-title')?.focus({ preventScroll: true });
  }

  function close() {
    dismissToast();
    const target = returnScreen && document.getElementById(returnScreen) ? returnScreen : 'settings';
    returnScreen = 'settings';
    go(target);
    document.getElementById('profile-about')?.focus({ preventScroll: true });
    return true;
  }

  function openUpdates(animate = true) {
    bindOnce();
    dismissToast();
    renderUpdates();
    go('about-updates', null, animate);
    const screen = document.getElementById('about-updates');
    if (screen) screen.scrollTop = 0;
    document.getElementById('about-updates-title')?.focus({ preventScroll: true });
  }

  function closeUpdates() {
    dismissToast();
    renderMain();
    go('about-app');
    document.getElementById('about-check-update')?.focus({ preventScroll: true });
    return true;
  }

  function openLicenses(animate = true) {
    bindOnce();
    dismissToast();
    renderLicenses();
    go('about-licenses-page', null, animate);
    const screen = document.getElementById('about-licenses-page');
    if (screen) screen.scrollTop = 0;
    document.getElementById('about-licenses-title')?.focus({ preventScroll: true });
  }

  function closeLicenses() {
    dismissToast();
    renderMain();
    go('about-app');
    document.getElementById('about-licenses')?.focus({ preventScroll: true });
    return true;
  }

  function refresh() {
    cachedOverview = null;
    const snap = window.__ledgerBookSnapshot || window.__ledgerEnhancementsSnapshot;
    if (snap && 'appUpdate' in snap) {
      cachedAppUpdate = undefined;
    }
    if (snap && 'releaseChangelog' in snap) {
      cachedChangelog = undefined;
    }
    renderMain();
    if (typeof page !== 'undefined' && page === 'about-updates') renderUpdates();
    if (typeof page !== 'undefined' && page === 'about-licenses-page') renderLicenses();
  }

  function state() {
    return {
      subpage: typeof page !== 'undefined' ? page : 'about-app',
      ossTab: activeOssTab,
      returnPage: returnScreen,
    };
  }

  function restore(saved) {
    bindOnce();
    const src = saved && typeof saved === 'object' ? saved : {};
    returnScreen = src.returnPage || 'settings';
    activeOssTab = ['engines', 'deps', 'fonts'].includes(src.ossTab) ? src.ossTab : 'engines';
    if (src.subpage === 'about-updates' && document.getElementById('about-updates')) {
      openUpdates(false);
      return;
    }
    if (src.subpage === 'about-licenses-page' && document.getElementById('about-licenses-page')) {
      openLicenses(false);
      return;
    }
    open({ animate: false, returnPage: returnScreen });
  }

  window.themeTwoAboutMainPage = mainPageTemplate;
  window.themeTwoAboutUpdatesPage = updatesPageTemplate;
  window.themeTwoAboutLicensesPage = licensesPageTemplate;
  window.ThemeTwoAbout = {
    open,
    close,
    openUpdates,
    closeUpdates,
    openLicenses,
    closeLicenses,
    openUpdateModal,
    openChangelogModal,
    parseReleaseNoteItems,
    refresh,
    state,
    restore,
    checkUpdate: triggerCheckUpdate,
    onCheckUpdateDone,
  };
})();
