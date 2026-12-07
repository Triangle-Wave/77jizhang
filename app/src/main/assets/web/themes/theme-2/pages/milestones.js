'use strict';

function themeTwoMilestonesPage(assets = 'themes/theme-2/assets/') {
  const safeAssets = String(assets || 'themes/theme-2/assets/').replace(/"/g, '&quot;');
  const backIcon = `<svg class="budget-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m5.3 2.5 5.3 5.5-5.3 5.5" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  return `
  <section id="milestones" class="screen app t2-milestones-screen" data-assets="${safeAssets}" aria-labelledby="ms-title" inert>
    <header class="t2-ms-header">
      <button type="button" id="ms-back-btn" class="t2-ms-back-btn" aria-label="返回">${backIcon}</button>
      <h1 id="ms-title" tabindex="-1">成就勋章</h1>
      <button type="button" id="ms-poster-hub-btn" class="t2-ms-nav-pill" aria-label="晒勋章">晒勋章</button>
    </header>
    <div id="ms-body" class="t2-ms-body"></div>
  </section>`;
}

window.ThemeTwoMilestones = (() => {
  const PIN_STORAGE_KEY = 'ledger.milestones.pinnedCode';

  const TIER2_CODES = new Set([
    'THOUSAND_BILLS',
    'TWELVE_MONTHS',
    'COOLING_MASTER',
    'BUDGET_THREE_MONTHS',
    'RUNWAY_ONE_YEAR',
    'THREE_WISHES',
  ]);

  const FALLBACK_DEFS = [
    // Chapter 1: 长情 (01..06)
    {
      code: 'FIRST_RECORD', order: 1, tier: 1, title: '初见77',
      groupKey: 'companionship', groupTitle: '长情', tone: 'peach',
      conditionText: '记下第 1 笔有效账单',
      actionTarget: 'manual', actionLabel: '记一笔',
      unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
      progressText: '记下第 1 笔有效账单', progressPct: 0,
    },
    {
      code: 'HUNDRED_BILLS', order: 2, tier: 1, title: '百笔成诗',
      groupKey: 'companionship', groupTitle: '长情', tone: 'butter',
      conditionText: '累计有效账单达 100 笔',
      actionTarget: 'manual', actionLabel: '去记账',
      unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
      progressText: '已记 0 / 100 笔', progressPct: 0,
    },
    {
      code: 'SIX_MONTHS', order: 3, tier: 1, title: '岁月账房',
      groupKey: 'companionship', groupTitle: '长情', tone: 'lavender',
      conditionText: '累计在 6 个自然月留有账单',
      actionTarget: 'ledger', actionLabel: '看账单',
      unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
      progressText: '已记录 0 / 6 个自然月', progressPct: 0,
    },
    {
      code: 'MEMORY_KEEPER', order: 4, tier: 1, title: '拾光手札',
      groupKey: 'companionship', groupTitle: '长情', tone: 'sky',
      conditionText: '累计为 15 笔账单留下备注或票据图',
      actionTarget: 'memory-gallery', actionLabel: '看手账',
      unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
      progressText: '已珍藏 0 / 15 笔生活手记', progressPct: 0,
    },
    {
      code: 'THOUSAND_BILLS', order: 5, tier: 2, title: '千笔长卷',
      groupKey: 'companionship', groupTitle: '长情', tone: 'peach',
      conditionText: '累计有效账单达 1,000 笔',
      actionTarget: 'manual', actionLabel: '继续记录',
      unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
      progressText: '已记 0 / 1000 笔', progressPct: 0,
    },
    {
      code: 'TWELVE_MONTHS', order: 6, tier: 2, title: '四季周全',
      groupKey: 'companionship', groupTitle: '长情', tone: 'mint',
      conditionText: '累计在 12 个自然月留有账单',
      actionTarget: 'ledger', actionLabel: '看账单',
      unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
      progressText: '已记录 0 / 12 个自然月', progressPct: 0,
    },

    // Chapter 2: 自律 (07..12)
    {
      code: 'COOLING_SAVER', order: 7, tier: 1, title: '人间清醒',
      groupKey: 'discipline', groupTitle: '自律', tone: 'mint',
      conditionText: '冷静期主动拔草累计省满 ¥500',
      actionTarget: 'cooling-pool', actionLabel: '去冷静期',
      unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
      progressText: '已省 ¥0 / ¥500', progressPct: 0,
    },
    {
      code: 'BUDGET_SURPLUS', order: 8, tier: 1, title: '月度掌舵人',
      groupKey: 'discipline', groupTitle: '自律', tone: 'sky',
      conditionText: '单月记满 10 笔且月末结余率 ≥ 15%',
      actionTarget: 'budget-center', actionLabel: '看预算',
      unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
      progressText: '月末预算结余率 ≥ 15%', progressPct: 0,
    },
    {
      code: 'ON_TIME_KEEPER', order: 9, tier: 1, title: '守时契约',
      groupKey: 'discipline', groupTitle: '自律', tone: 'butter',
      conditionText: '累计按期确认 3 笔定期收付固定账单',
      actionTarget: 'payment-plans', actionLabel: '看固定收付',
      unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
      progressText: '已按期履约 0 / 3 次', progressPct: 0,
    },
    {
      code: 'COOLING_MASTER', order: 10, tier: 2, title: '定力宗师',
      groupKey: 'discipline', groupTitle: '自律', tone: 'lavender',
      conditionText: '冷静期主动拔草累计省满 ¥2,000',
      actionTarget: 'cooling-pool', actionLabel: '去冷静期',
      unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
      progressText: '已省 ¥0 / ¥2000', progressPct: 0,
    },
    {
      code: 'BUDGET_THREE_MONTHS', order: 11, tier: 2, title: '四时有度',
      groupKey: 'discipline', groupTitle: '自律', tone: 'peach',
      conditionText: '累计 3 个自然月实现预算结余率 ≥ 15%',
      actionTarget: 'budget-center', actionLabel: '看预算',
      unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
      progressText: '已达标 0 / 3 个自然月', progressPct: 0,
    },
    {
      code: 'REIMBURSE_CLEARED', order: 12, tier: 1, title: '颗粒归仓',
      groupKey: 'discipline', groupTitle: '自律', tone: 'mint',
      conditionText: '完成 1 次垫付报销核销回款结清',
      actionTarget: 'reimbursements', actionLabel: '去报销',
      unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
      progressText: '完成 1 次垫付报销核销', progressPct: 0,
    },

    // Chapter 3: 财富 (13..18)
    {
      code: 'FIRST_CHECKUP', order: 13, tier: 1, title: '心中有数',
      groupKey: 'wealth', groupTitle: '财富', tone: 'peach',
      conditionText: '完成 1 次资产极速盘点',
      actionTarget: 'assets', actionLabel: '去盘点',
      unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
      progressText: '完成 1 次资产盘点', progressPct: 0,
    },
    {
      code: 'RUNWAY_HALF_YEAR', order: 14, tier: 1, title: '自由底气',
      groupKey: 'wealth', groupTitle: '财富', tone: 'mint',
      conditionText: '自由生活跑道达到 ≥ 6.0 个月',
      actionTarget: 'assets', actionLabel: '去查看',
      unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
      progressText: '跑道目标 6.0 个月', progressPct: 0,
    },
    {
      code: 'WISH_FULFILLED', order: 15, tier: 1, title: '心愿成真',
      groupKey: 'wealth', groupTitle: '财富', tone: 'butter',
      conditionText: '达成 1 个心愿储蓄目标',
      actionTarget: 'wish-savings', actionLabel: '看心愿',
      unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
      progressText: '达成 1 个心愿目标', progressPct: 0,
    },
    {
      code: 'THREE_BUCKETS', order: 16, tier: 1, title: '三仓稳筑',
      groupKey: 'wealth', groupTitle: '财富', tone: 'sky',
      conditionText: '配齐活钱、稳健、长期三层资产资金仓',
      actionTarget: 'assets', actionLabel: '配资产',
      unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
      progressText: '已配齐 0 / 3 层资金仓', progressPct: 0,
    },
    {
      code: 'RUNWAY_ONE_YEAR', order: 17, tier: 2, title: '海阔天空',
      groupKey: 'wealth', groupTitle: '财富', tone: 'lavender',
      conditionText: '自由生活跑道达到 ≥ 12.0 个月',
      actionTarget: 'assets', actionLabel: '去查看',
      unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
      progressText: '跑道目标 12.0 个月', progressPct: 0,
    },
    {
      code: 'THREE_WISHES', order: 18, tier: 2, title: '繁星满罐',
      groupKey: 'wealth', groupTitle: '财富', tone: 'peach',
      conditionText: '累计圆满达成 3 个心愿储蓄目标',
      actionTarget: 'wish-savings', actionLabel: '看心愿',
      unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
      progressText: '已达成 0 / 3 个心愿目标', progressPct: 0,
    },

    // Chapter 4: 共创 (19..24)
    {
      code: 'AUTO_CAPTURE_TWENTY', order: 19, tier: 1, title: '默契捕手',
      groupKey: 'community', groupTitle: '共创', tone: 'mint',
      conditionText: '灵动识别无感自动入账累计达 20 笔',
      actionTarget: 'smart-capsule', actionLabel: '灵动胶囊',
      unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
      progressText: '已无感入账 0 / 20 笔', progressPct: 0,
    },
    {
      code: 'NEAT_ORGANIZER', order: 20, tier: 1, title: '秩序美学',
      groupKey: 'community', groupTitle: '共创', tone: 'butter',
      conditionText: '建立 ≥ 3 条商户归类规则或自定义分类',
      actionTarget: 'expense-category', actionLabel: '去整理',
      unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
      progressText: '已定制 0 / 3 项分类或规则', progressPct: 0,
    },
    {
      code: 'LONG_TERM_GEAR', order: 21, tier: 1, title: '物尽其用',
      groupKey: 'community', groupTitle: '共创', tone: 'sky',
      conditionText: '装备工坊满 1 件装备陪伴 90 天或 30 次',
      actionTarget: 'gear-studio', actionLabel: '看装备',
      unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
      progressText: '登记长期装备陪伴满 90 天', progressPct: 0,
    },
    {
      code: 'SHARED_COMPANION', order: 22, tier: 1, title: '同行搭档',
      groupKey: 'community', groupTitle: '共创', tone: 'peach',
      conditionText: '开启多人共享账本或完成 1 次 AA 分摊',
      actionTarget: 'shared-aa', actionLabel: '去协作',
      unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
      progressText: '开启共享账本或 AA 分摊', progressPct: 0,
    },
    {
      code: 'VAULT_GUARDIAN', order: 23, tier: 1, title: '账本守夜人',
      groupKey: 'community', groupTitle: '共创', tone: 'mint',
      conditionText: '完成 1 次本地备份或云端同步守护',
      actionTarget: 'backup-center', actionLabel: '去备份',
      unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
      progressText: '完成 1 次备份或云端守护', progressPct: 0,
    },
    {
      code: 'CO_CREATOR', order: 24, tier: 1, title: '早期共建者',
      groupKey: 'community', groupTitle: '共创', tone: 'lavender',
      conditionText: '参与 77 共创投票或提交反馈',
      actionTarget: 'co-creation', actionLabel: '去参与',
      unlocked: false, unlockedAt: null, snapshotSummary: '', safeSummary: '',
      progressText: '参与投票或反馈', progressPct: 0,
    },
  ];

  const GROUP_META = {
    companionship: { short: '长情', dot: 'peach' },
    discipline: { short: '自律', dot: 'mint' },
    wealth: { short: '财富', dot: 'butter' },
    community: { short: '共创', dot: 'lavender' },
  };

  const TONE_PALETTE = {
    peach: {
      rimDark: '#E35B3F', bodyTop: '#FFD8CA', bodyMid: '#FF9878', bodyDeep: '#F56749',
      discBg: '#FFFDFC', discRing: '#FFDAD0',
      primary: '#EA5E44', secondary: '#FFB067', accent: '#4CC793', softFill: '#FFF0EA',
    },
    butter: {
      rimDark: '#D8921E', bodyTop: '#FFF0C2', bodyMid: '#FFD06B', bodyDeep: '#F0AA2E',
      discBg: '#FFFDFB', discRing: '#FDE7B0',
      primary: '#C97A10', secondary: '#FA6E57', accent: '#FFD466', softFill: '#FFF8E4',
    },
    lavender: {
      rimDark: '#7752CC', bodyTop: '#EFE6FF', bodyMid: '#C3A6FA', bodyDeep: '#926CE2',
      discBg: '#FDFBFF', discRing: '#E5D8FF',
      primary: '#6C48A3', secondary: '#FF9478', accent: '#FFD166', softFill: '#F5EEFF',
    },
    mint: {
      rimDark: '#278E64', bodyTop: '#D6F8E8', bodyMid: '#78DFB4', bodyDeep: '#35AC7D',
      discBg: '#FAFFFC', discRing: '#C6F0DD',
      primary: '#237855', secondary: '#62D2A2', accent: '#FFA062', softFill: '#EEFBF4',
    },
    sky: {
      rimDark: '#3372C2', bodyTop: '#DCEEFF', bodyMid: '#86BEFC', bodyDeep: '#498CE0',
      discBg: '#FAFDFF', discRing: '#CCE4FF',
      primary: '#2B64A3', secondary: '#69AEF8', accent: '#FFA062', softFill: '#F0F8FF',
    },
  };

  const POSTER_W = 1080;
  const POSTER_H = 1440;
  const POSTER_FONT = '"PingFang SC", "Noto Sans CJK SC", "MiSans", "Microsoft YaHei", system-ui, -apple-system, sans-serif';

  const ui = {
    returnPage: 'settings',
    overview: null,
    selectedCode: '',
    activeFilter: 'all',
    certHideAmounts: true,
    nudgeQueue: [],
    nudgeShowing: false,
    nudgeTimer: 0,
    evalTimer: 0,
  };

  let svgSeq = 0;

  function el(id) { return document.getElementById(id); }
  function escapeText(value) {
    if (typeof window.escapeText === 'function') return window.escapeText(value);
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  function bridge() {
    if (typeof native !== 'undefined' && native) return native;
    return window.LedgerNative || null;
  }
  function isThemeTwoActive() {
    return Boolean(window.LedgerThemes?.isExtended?.());
  }
  function currentPageId() {
    if (typeof page !== 'undefined') return page;
    return window.page || '';
  }
  function assetsRoot() {
    return el('milestones')?.dataset?.assets || 'themes/theme-2/assets/';
  }

  function isTierTwoBadge(itemOrCode) {
    if (!itemOrCode) return false;
    if (typeof itemOrCode === 'string') return TIER2_CODES.has(itemOrCode);
    return Number(itemOrCode.tier || 0) >= 2 || TIER2_CODES.has(itemOrCode.code);
  }

  function readSavedPin() {
    try { return String(localStorage.getItem(PIN_STORAGE_KEY) || '').trim(); } catch (_) { return ''; }
  }
  function writeSavedPin(code) {
    try {
      if (code) localStorage.setItem(PIN_STORAGE_KEY, code);
      else localStorage.removeItem(PIN_STORAGE_KEY);
    } catch (_) {}
  }

  function resolvePinnedCode(overview) {
    const items = overview?.items || [];
    const unlocked = items.filter(i => i.unlocked);
    if (!unlocked.length) return '';
    const saved = readSavedPin();
    if (saved && unlocked.some(i => i.code === saved)) return saved;
    const recentFirst = overview?.recentUnlocked?.[0]?.code;
    if (recentFirst && unlocked.some(i => i.code === recentFirst)) return recentFirst;
    return unlocked[0].code;
  }

  function formatDateDot(ms) {
    const dt = new Date(Number(ms || 0));
    if (!Number.isFinite(dt.getTime()) || dt.getTime() <= 0) return '已点亮';
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}.${m}.${d}`;
  }

  function formatMonthDayShort(ms) {
    const dt = new Date(Number(ms || 0));
    if (!Number.isFinite(dt.getTime()) || dt.getTime() <= 0) return '已亮';
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${m}.${d}`;
  }

  function cleanCondition(text) {
    return String(text || '')
      .replace(/首次完成一次「([^」]+)」/, '完成 1 次$1')
      .replace(/首次圆满达成一个/, '达成 1 个')
      .replace(/首次参与/, '参与')
      .replace(/首次达到\s*/, ' ')
      .replace(/\s+/g, ' ')
      .replace(/[“”"]拔草放弃[“”"]/, '拔草')
      .replace(/不同自然月/, '自然月')
      .trim();
  }

  function cleanSnapshot(text) {
    return String(text || '')
      .replace(/^首次完成/, '')
      .replace(/^累计/, '')
      .trim();
  }

  function compactLockedTag(item) {
    const raw = String(item.progressText || '').trim();
    if (!raw) return '待点亮';
    if (item.code === 'HUNDRED_BILLS') {
      const m = raw.match(/(\d+)\s*\/\s*100\b/);
      if (m) return `${m[1]}/100笔`;
    }
    if (item.code === 'THOUSAND_BILLS') {
      const m = raw.match(/(\d+)\s*\/\s*1000/);
      if (m) return `${m[1]}/1k笔`;
    }
    if (item.code === 'SIX_MONTHS') {
      const m = raw.match(/(\d+)\s*\/\s*6\b/);
      if (m) return `${m[1]}/6月`;
    }
    if (item.code === 'TWELVE_MONTHS') {
      const m = raw.match(/(\d+)\s*\/\s*12\b/);
      if (m) return `${m[1]}/12月`;
    }
    if (item.code === 'MEMORY_KEEPER') {
      const m = raw.match(/(\d+)\s*\/\s*15\b/);
      if (m) return `${m[1]}/15篇`;
    }
    if (item.code === 'COOLING_SAVER') {
      const m = raw.match(/¥[\d,]+(?:\.\d+)?\s*\/\s*¥500/);
      if (m) return m[0].replace(/\s+/g, '');
    }
    if (item.code === 'COOLING_MASTER') {
      const m = raw.match(/¥([\d,]+(?:\.\d+)?)\s*\/\s*¥2000/);
      if (m) return `¥${m[1]}/2k`;
    }
    if (item.code === 'ON_TIME_KEEPER') {
      const m = raw.match(/(\d+)\s*\/\s*3\b/);
      if (m) return `${m[1]}/3次`;
    }
    if (item.code === 'BUDGET_THREE_MONTHS') {
      const m = raw.match(/(\d+)\s*\/\s*3\b/);
      if (m) return `${m[1]}/3月`;
    }
    if (item.code === 'RUNWAY_HALF_YEAR') {
      const m = raw.match(/([\d.]+)\s*\/\s*6\.0/);
      if (m) return `${m[1]}/6.0月`;
    }
    if (item.code === 'RUNWAY_ONE_YEAR') {
      const m = raw.match(/([\d.]+)\s*\/\s*12\.0/);
      if (m) return `${m[1]}/12月`;
    }
    if (item.code === 'THREE_BUCKETS') {
      const m = raw.match(/(\d+)\s*\/\s*3\b/);
      if (m) return `${m[1]}/3仓`;
    }
    if (item.code === 'THREE_WISHES') {
      const m = raw.match(/(\d+)\s*\/\s*3\b/);
      if (m) return `${m[1]}/3愿`;
    }
    if (item.code === 'AUTO_CAPTURE_TWENTY') {
      const m = raw.match(/(\d+)\s*\/\s*20\b/);
      if (m) return `${m[1]}/20笔`;
    }
    if (item.code === 'NEAT_ORGANIZER') {
      const m = raw.match(/(\d+)\s*\/\s*3\b/);
      if (m) return `${m[1]}/3项`;
    }
    if (item.code === 'LONG_TERM_GEAR') {
      const md = raw.match(/(\d+)\s*\/\s*90\s*天/);
      if (md) return `${md[1]}/90天`;
      const mu = raw.match(/(\d+)\s*\/\s*30\s*次/);
      if (mu) return `${mu[1]}/30次`;
    }
    if (Number(item.progressPct || 0) > 0) return `${item.progressPct}%`;
    return '待点亮';
  }

  function compactUnlockedTag(item) {
    const snap = String(item.snapshotSummary || '').trim();
    if (item.code === 'COOLING_SAVER' || item.code === 'COOLING_MASTER') {
      const m = snap.match(/¥[\d,]+(?:\.\d+)?/);
      if (m) return `省 ${m[0]}`;
    }
    if (item.code === 'FIRST_CHECKUP') {
      const m = snap.match(/核对\s*\d+\s*个账户/);
      if (m) return m[0].replace('个账户', '户');
    }
    if (item.code === 'MEMORY_KEEPER') {
      const m = snap.match(/珍藏\s*(\d+)\s*笔/);
      if (m) return `珍藏${m[1]}篇`;
    }
    if (item.code === 'AUTO_CAPTURE_TWENTY') {
      const m = snap.match(/入账\s*(\d+)\s*笔/);
      if (m) return `无感${m[1]}笔`;
    }
    if (item.code === 'VAULT_GUARDIAN') {
      return '已守护';
    }
    if (item.unlockedAt) return formatMonthDayShort(item.unlockedAt);
    return '已点亮';
  }

  function localDesensitize(code, summary) {
    const raw = String(summary || '').trim();
    if (!raw) return '已点亮成就勋章';
    if (code === 'COOLING_SAVER') {
      const cleaned = raw.replace(/·\s*(?:省下|守住)\s*¥[\d,]+(?:\.\d{1,2})?(?:\s*心仪预算)?/g, '· 守住冲动消费防线');
      return cleaned.replace(/¥\s*[\d,]+(?:\.\d{1,2})?/g, '目标预算');
    }
    if (code === 'COOLING_MASTER') {
      const cleaned = raw.replace(/·\s*(?:省下|守住)\s*¥[\d,]+(?:\.\d{1,2})?(?:\s*心仪预算)?/g, '· 炼成消费定力防线');
      return cleaned.replace(/¥\s*[\d,]+(?:\.\d{1,2})?/g, '目标预算');
    }
    if (code === 'REIMBURSE_CLEARED') {
      const cleaned = raw.replace(/·\s*回款\s*¥[\d,]+(?:\.\d{1,2})?/g, '· 垫资颗粒归仓');
      return cleaned.replace(/¥\s*[\d,]+(?:\.\d{1,2})?/g, '垫付款项');
    }
    if (code === 'LONG_TERM_GEAR') {
      return raw.replace(/「[^」]{1,32}」/g, '').replace(/¥\s*[\d,]+(?:\.\d{1,2})?/g, '目标额度').trim();
    }
    return raw.replace(/¥\s*[\d,]+(?:\.\d{1,2})?/g, '目标额度');
  }

  function loadOverview() {
    const b = bridge();
    if (b?.milestonesOverview) {
      try {
        const parsed = JSON.parse(b.milestonesOverview());
        if (parsed?.ok && Array.isArray(parsed.items)) {
          ui.overview = parsed;
          return parsed;
        }
      } catch (_) {}
    }
    if (ui.overview) return ui.overview;
    return {
      ok: true,
      unlockedCount: 0,
      totalCount: FALLBACK_DEFS.length,
      recentUnlocked: [],
      items: FALLBACK_DEFS.map(item => ({ ...item })),
    };
  }

  // ---------- 4-Silhouette 3D Soft-Clay SVG Medallions ----------
  function flowerSvgPath(cx, cy, rOuter, rInner, lobes) {
    const pts = [];
    const total = lobes * 2;
    for (let i = 0; i < total; i++) {
      const a = (Math.PI * 2 * i) / total - Math.PI / 2;
      const r = i % 2 === 0 ? rOuter : rInner;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    let d = '';
    for (let i = 0; i < total; i++) {
      const p0 = pts[(i - 1 + total) % total];
      const p1 = pts[i];
      const p2 = pts[(i + 1) % total];
      const mx1 = (p0[0] + p1[0]) / 2;
      const my1 = (p0[1] + p1[1]) / 2;
      const mx2 = (p1[0] + p2[0]) / 2;
      const my2 = (p1[1] + p2[1]) / 2;
      if (i === 0) d += `M ${mx1.toFixed(2)} ${my1.toFixed(2)} `;
      d += `Q ${p1[0].toFixed(2)} ${p1[1].toFixed(2)} ${mx2.toFixed(2)} ${my2.toFixed(2)} `;
    }
    return d + 'Z';
  }

  function octagonSvgPath(cx, cy, r) {
    const pts = [];
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI * 2 * i) / 8 - Math.PI / 8;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    let d = '';
    for (let i = 0; i < 8; i++) {
      const prev = pts[(i + 7) % 8];
      const curr = pts[i];
      const next = pts[(i + 1) % 8];
      const pA = [curr[0] * 0.78 + prev[0] * 0.22, curr[1] * 0.78 + prev[1] * 0.22];
      const pB = [curr[0] * 0.78 + next[0] * 0.22, curr[1] * 0.78 + next[1] * 0.22];
      if (i === 0) d += `M ${pA[0].toFixed(2)} ${pA[1].toFixed(2)} `;
      else d += `L ${pA[0].toFixed(2)} ${pA[1].toFixed(2)} `;
      d += `Q ${curr[0].toFixed(2)} ${curr[1].toFixed(2)} ${pB[0].toFixed(2)} ${pB[1].toFixed(2)} `;
    }
    return d + 'Z';
  }

  function outerMedallionSvg(groupKey, yOffset, fill, stroke = 'none', strokeWidth = 0) {
    const cy = 40 + yOffset;
    const strokeAttr = stroke !== 'none' ? ` stroke="${stroke}" stroke-width="${strokeWidth}"` : '';
    if (groupKey === 'companionship') {
      return `<path d="${flowerSvgPath(40, cy, 33.5, 29.2, 8)}" fill="${fill}"${strokeAttr}/>`;
    }
    if (groupKey === 'discipline') {
      return `<path d="${octagonSvgPath(40, cy, 33.5)}" fill="${fill}"${strokeAttr}/>`;
    }
    if (groupKey === 'community') {
      return `<path d="${flowerSvgPath(40, cy, 34, 28.4, 10)}" fill="${fill}"${strokeAttr}/>`;
    }
    return `<rect x="8.5" y="${(cy - 31.5).toFixed(1)}" width="63" height="63" rx="25" fill="${fill}"${strokeAttr}/>`;
  }

  function centerEmblemSvg(code, p, muted) {
    const pri = muted ? '#9B8F88' : p.primary;
    const sec = muted ? '#C4B9B2' : p.secondary;
    const acc = muted ? '#B4A8A0' : p.accent;
    const soft = muted ? '#F4F0EC' : p.softFill;

    switch (code) {
      case 'FIRST_RECORD':
        return `
          <rect x="27" y="24.5" width="24" height="29" rx="6.5" fill="${soft}" stroke="${pri}" stroke-width="2.2"/>
          <path d="M32 32.5h11M32 37.5h8" stroke="${pri}" stroke-width="2.2" stroke-linecap="round"/>
          <circle cx="48.5" cy="46.5" r="7.5" fill="${pri}"/>
          <path d="m45.3 46.6 2.2 2.2 4.3-4.5" fill="none" stroke="#FFFFFF" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
        `;
      case 'HUNDRED_BILLS':
        return `
          <rect x="26.5" y="30" width="27" height="20" rx="5.5" fill="${soft}" stroke="${pri}" stroke-width="2"/>
          <path d="M40 21.5 43.4 28.6l7.8 1.1-5.6 5.4 1.3 7.7L40 39.2l-6.9 3.6 1.3-7.7-5.6-5.4 7.8-1.1Z" fill="${sec}" stroke="${pri}" stroke-width="2" stroke-linejoin="round"/>
          <circle cx="40" cy="33.5" r="2.8" fill="#FFFFFF"/>
        `;
      case 'SIX_MONTHS':
        return `
          <path d="M43.8 24.5a14.2 14.2 0 1 0 9.7 23.6A11.2 11.2 0 0 1 43.8 24.5Z" fill="${soft}" stroke="${pri}" stroke-width="2.2" stroke-linejoin="round"/>
          <path d="m48.5 25.5 1.5 3.2 3.5.5-2.5 2.4.6 3.5-3.1-1.7-3.1 1.7.6-3.5-2.5-2.4 3.5-.5Z" fill="${sec}"/>
        `;
      case 'MEMORY_KEEPER':
        return `
          <g transform="rotate(-5 40 40)">
            <rect x="27.5" y="24.5" width="24.5" height="29.5" rx="5" fill="${soft}" stroke="${pri}" stroke-width="2.1"/>
            <rect x="31" y="28" width="17.5" height="15.5" rx="2.4" fill="${sec}" fill-opacity="0.32" stroke="${pri}" stroke-width="1.7"/>
            <circle cx="35.2" cy="32.2" r="1.9" fill="${acc}"/>
            <path d="M31.8 42.2l4.8-4.6 3.6 3.1 3.2-2.7 4.4 4.2" fill="none" stroke="${pri}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
          </g>
          <path d="M49.2 46.8c-1.2-1.4-3.3-1-3.9.6-.6 1.4.4 3.1 3.9 5.2 3.5-2.1 4.5-3.8 3.9-5.2-.6-1.6-2.7-2-3.9-.6Z" fill="${acc}" stroke="#FFFFFF" stroke-width="1.1"/>
        `;
      case 'THOUSAND_BILLS':
        return `
          <rect x="29" y="29.5" width="22" height="21" fill="${soft}" stroke="${pri}" stroke-width="2"/>
          <rect x="26" y="24.5" width="28" height="5.5" rx="2.75" fill="${sec}" stroke="${pri}" stroke-width="2"/>
          <rect x="26" y="50" width="28" height="5.5" rx="2.75" fill="${sec}" stroke="${pri}" stroke-width="2"/>
          <path d="M33 36h6.5M33 41.2h4.8" stroke="${pri}" stroke-width="2" stroke-linecap="round"/>
          <path d="m44.6 34.8 1.5 3.1 3.4.5-2.4 2.3.6 3.3-3.1-1.6-3.1 1.6.6-3.3-2.4-2.3 3.4-.5Z" fill="${sec}" stroke="${pri}" stroke-width="1.5" stroke-linejoin="round"/>
        `;
      case 'TWELVE_MONTHS':
        return `
          <circle cx="40" cy="31" r="6.8" fill="${soft}" stroke="${pri}" stroke-width="2"/>
          <circle cx="49" cy="40" r="6.8" fill="${sec}" fill-opacity="0.52" stroke="${pri}" stroke-width="2"/>
          <circle cx="40" cy="49" r="6.8" fill="${soft}" stroke="${pri}" stroke-width="2"/>
          <circle cx="31" cy="40" r="6.8" fill="${sec}" fill-opacity="0.52" stroke="${pri}" stroke-width="2"/>
          <circle cx="40" cy="40" r="4.8" fill="${acc}" stroke="${pri}" stroke-width="1.9"/>
        `;
      case 'COOLING_SAVER':
        return `
          <path d="M40 22.5c-6.8 7.4-11 13-11 18.8a11 11 0 0 0 22 0c0-5.8-4.2-11.4-11-18.8Z" fill="${soft}" stroke="${pri}" stroke-width="2.2" stroke-linejoin="round"/>
          <path d="M35.6 41.5c0 2.8 1.9 4.8 4.6 5.2" fill="none" stroke="${pri}" stroke-width="2.1" stroke-linecap="round"/>
          <path d="M41 25.5c3.5-3.2 8.2-3 9.5-.5-1.2 3.2-5.4 4.2-9.5.5Z" fill="${sec}"/>
        `;
      case 'BUDGET_SURPLUS':
        return `
          <path d="M40 23v19M40 24l12 12.5H40Z" fill="${soft}" stroke="${pri}" stroke-width="2.1" stroke-linejoin="round"/>
          <path d="M27.5 42h25l-3.8 6.5H31.3Z" fill="${sec}" stroke="${pri}" stroke-width="2.1" stroke-linejoin="round"/>
          <path d="M27 52.5c3.2 2 6.4 2 9.6 0 3.2-2 6.4-2 9.6 0 2.4 1.5 4.8 1.8 6.8.6" fill="none" stroke="${pri}" stroke-width="2" stroke-linecap="round"/>
        `;
      case 'ON_TIME_KEEPER':
        return `
          <rect x="27" y="27.5" width="26" height="25" rx="6.5" fill="${soft}" stroke="${pri}" stroke-width="2.1"/>
          <path d="M27 34.5h26" stroke="${pri}" stroke-width="2"/>
          <path d="M34 24.5v5.5M46 24.5v5.5" stroke="${pri}" stroke-width="2.3" stroke-linecap="round"/>
          <circle cx="40" cy="43.2" r="5.8" fill="${sec}" fill-opacity="0.38"/>
          <path d="m36.3 43.2 2.6 2.6 5.2-5.4" fill="none" stroke="${pri}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>
        `;
      case 'COOLING_MASTER':
        return `
          <path d="M40 23.5 52.2 31v18L40 56.5 27.8 49V31Z" fill="${soft}" stroke="${pri}" stroke-width="2.1" stroke-linejoin="round"/>
          <path d="M40 29.5 47.2 40 40 50.5 32.8 40Z" fill="${sec}" fill-opacity="0.58" stroke="${pri}" stroke-width="1.8" stroke-linejoin="round"/>
          <path d="M40 23.5v6M52.2 31 47.2 40l5 9M40 50.5v6M27.8 49l5-9-5-9" stroke="${pri}" stroke-width="1.4" opacity="0.6"/>
          <circle cx="40" cy="40" r="2.5" fill="#FFFFFF"/>
        `;
      case 'BUDGET_THREE_MONTHS':
        return `
          <circle cx="40" cy="40" r="14.5" fill="${soft}" stroke="${pri}" stroke-width="2.1"/>
          <path d="M40 25.5v3M54.5 40h-3M40 54.5v-3M25.5 40h3" stroke="${pri}" stroke-width="2" stroke-linecap="round"/>
          <path d="m46.8 33.2-4.2 9.4-9.4 4.2 4.2-9.4Z" fill="${sec}" stroke="${pri}" stroke-width="1.9" stroke-linejoin="round"/>
          <circle cx="40" cy="40" r="2.3" fill="#FFFFFF" stroke="${pri}" stroke-width="1.5"/>
        `;
      case 'REIMBURSE_CLEARED':
        return `
          <path d="M34.5 26.2c1.8 2.6 9.2 2.6 11 0l-2 4.8h-7Z" fill="${sec}" stroke="${pri}" stroke-width="1.9" stroke-linejoin="round"/>
          <path d="M36.5 31h7c6.8 2.2 10.5 7.8 10.5 13.8 0 5.4-4.2 9.2-14 9.2s-14-3.8-14-9.2c0-6 3.7-11.6 10.5-13.8Z" fill="${soft}" stroke="${pri}" stroke-width="2.1" stroke-linejoin="round"/>
          <path d="m35.8 43.2 3 3 5.8-6" fill="none" stroke="${pri}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>
        `;
      case 'FIRST_CHECKUP':
        return `
          <circle cx="37.5" cy="36.5" r="10.5" fill="${soft}" stroke="${pri}" stroke-width="2.2"/>
          <path d="m45.2 44.2 7.2 7.2" stroke="${pri}" stroke-width="3.4" stroke-linecap="round"/>
          <path d="m33.3 36.6 3 3 6-6.2" fill="none" stroke="${pri}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>
        `;
      case 'RUNWAY_HALF_YEAR':
        return `
          <path d="M27.5 46.5h22a6.8 6.8 0 0 0 1.2-13.5 8.8 8.8 0 0 0-16.8-3.1 7.2 7.2 0 0 0-6.4 16.6Z" fill="${soft}" stroke="${pri}" stroke-width="2.1" stroke-linejoin="round"/>
          <path d="m34.5 39.5 11-4.5-4.5 10-2.1-3.4Z" fill="${acc}" stroke="${pri}" stroke-width="1.8" stroke-linejoin="round"/>
        `;
      case 'WISH_FULFILLED':
        return `
          <rect x="28" y="30" width="24" height="22" rx="7.5" fill="${soft}" stroke="${pri}" stroke-width="2.1"/>
          <rect x="31.5" y="24.5" width="17" height="5.5" rx="2.75" fill="${sec}" stroke="${pri}" stroke-width="2"/>
          <path d="M40 36.2c-1.5-1.7-4.2-1.3-5 .8-.7 1.8.5 3.9 5 6.6 4.5-2.7 5.7-4.8 5-6.6-.8-2.1-3.5-2.5-5-.8Z" fill="${sec}"/>
        `;
      case 'THREE_BUCKETS':
        return `
          <rect x="33.5" y="25.5" width="13" height="11.5" rx="4" fill="${acc}" stroke="${pri}" stroke-width="2"/>
          <rect x="26" y="39.5" width="13" height="12.5" rx="4" fill="${soft}" stroke="${pri}" stroke-width="2"/>
          <rect x="41" y="39.5" width="13" height="12.5" rx="4" fill="${sec}" stroke="${pri}" stroke-width="2"/>
        `;
      case 'RUNWAY_ONE_YEAR':
        return `
          <path d="M40 23.5c-7.2 0-12 5-12 11.4 0 5.4 4.8 9.8 8.2 12.6h7.6c3.4-2.8 8.2-7.2 8.2-12.6 0-6.4-4.8-11.4-12-11.4Z" fill="${soft}" stroke="${pri}" stroke-width="2.1" stroke-linejoin="round"/>
          <path d="M40 23.5c-3.4 2.8-5 7-5 11.4 0 4.6 1.8 8.8 3.6 12.6h2.8c1.8-3.8 3.6-8 3.6-12.6 0-4.4-1.6-8.6-5-11.4Z" fill="${sec}" fill-opacity="0.58" stroke="${pri}" stroke-width="1.6"/>
          <rect x="36.5" y="50.2" width="7" height="5.2" rx="2" fill="${acc}" stroke="${pri}" stroke-width="1.8"/>
        `;
      case 'THREE_WISHES':
        return `
          <rect x="28" y="30.5" width="24" height="22" rx="7.5" fill="${soft}" stroke="${pri}" stroke-width="2.1"/>
          <rect x="31.5" y="25" width="17" height="5.5" rx="2.75" fill="${sec}" stroke="${pri}" stroke-width="2"/>
          <path d="m40 33.8 1.5 3 3.3.5-2.4 2.3.6 3.3-3-1.6-3 1.6.6-3.3-2.4-2.3 3.3-.5Z" fill="${sec}" stroke="${pri}" stroke-width="1.4" stroke-linejoin="round"/>
          <circle cx="33.8" cy="46.8" r="2.3" fill="${acc}"/>
          <circle cx="46.2" cy="46.8" r="2.3" fill="${pri}" opacity="0.85"/>
        `;
      case 'AUTO_CAPTURE_TWENTY':
        return `
          <path d="M27 32.5v-3a3 3 0 0 1 3-3h3M47 26.5h3a3 3 0 0 1 3 3v3M53 47.5v3a3 3 0 0 1-3 3h-3M33 53.5h-3a3 3 0 0 1-3-3v-3" fill="none" stroke="${pri}" stroke-width="2.2" stroke-linecap="round"/>
          <path d="M41.8 28.5 33.5 41h6.3l-1.6 10.5L46.5 39h-6.3Z" fill="${acc}" stroke="${pri}" stroke-width="2" stroke-linejoin="round"/>
        `;
      case 'NEAT_ORGANIZER':
        return `
          <rect x="27" y="27" width="11" height="11" rx="3.5" fill="${soft}" stroke="${pri}" stroke-width="2"/>
          <rect x="42" y="26.5" width="11.2" height="11.2" rx="3.5" transform="rotate(10 47.6 32.1)" fill="${sec}" stroke="${pri}" stroke-width="2"/>
          <rect x="27" y="42" width="11" height="11" rx="3.5" fill="${soft}" stroke="${pri}" stroke-width="2"/>
          <rect x="42" y="42" width="11" height="11" rx="3.5" fill="${soft}" stroke="${pri}" stroke-width="2"/>
        `;
      case 'LONG_TERM_GEAR':
        return `
          <rect x="28.5" y="26.5" width="23" height="16.5" rx="4" fill="${soft}" stroke="${pri}" stroke-width="2.1"/>
          <path d="M25 45.5h30l-2.4 4.8H27.4Z" fill="${sec}" stroke="${pri}" stroke-width="2" stroke-linejoin="round"/>
          <path d="m40 30.2 1.4 2.8 3.1.4-2.2 2.2.5 3.1-2.8-1.5-2.8 1.5.5-3.1-2.2-2.2 3.1-.4Z" fill="${acc}"/>
        `;
      case 'SHARED_COMPANION':
        return `
          <circle cx="34.5" cy="36.5" r="4.6" fill="${soft}" stroke="${pri}" stroke-width="2"/>
          <path d="M27.5 50c0-4 3.1-6.8 7-6.8s7 2.8 7 6.8" fill="${soft}" stroke="${pri}" stroke-width="2" stroke-linecap="round"/>
          <circle cx="46" cy="36.5" r="4.6" fill="${sec}" stroke="${pri}" stroke-width="2"/>
          <path d="M40.5 50c.4-3.7 3.2-6.4 6.6-6.4 3.7 0 6.4 2.7 6.4 6.4" fill="${sec}" stroke="${pri}" stroke-width="2" stroke-linecap="round"/>
          <path d="M40.2 26c-.9-1.1-2.6-.8-3.1.5-.4 1.1.3 2.4 3.1 4.1 2.8-1.7 3.5-3 3.1-4.1-.5-1.3-2.2-1.6-3.1-.5Z" fill="${pri}"/>
        `;
      case 'VAULT_GUARDIAN':
        return `
          <path d="M40 24.5 52.5 29v10.2c0 8.2-5.4 13.8-12.5 16.8-7.1-3-12.5-8.6-12.5-16.8V29Z" fill="${soft}" stroke="${pri}" stroke-width="2.2" stroke-linejoin="round"/>
          <circle cx="40" cy="37.8" r="3.5" fill="${sec}" stroke="${pri}" stroke-width="1.9"/>
          <path d="M38.4 40.6h3.2l1 5.6h-5.2Z" fill="${pri}"/>
        `;
      case 'CO_CREATOR':
      default:
        return `
          <path d="M35 24.5h10M37.2 24.5v7.2l-8.4 13.8a4.2 4.2 0 0 0 3.6 6.4h15.2a4.2 4.2 0 0 0 3.6-6.4l-8.4-13.8v-7.2" fill="${soft}" stroke="${pri}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M40 39.2c-1.4-1.5-3.8-1.2-4.5.7-.6 1.6.4 3.5 4.5 5.9 4.1-2.4 5.1-4.3 4.5-5.9-.7-1.9-3.1-2.2-4.5-.7Z" fill="${sec}"/>
        `;
    }
  }

  function groupKeyForCode(code) {
    const hit = FALLBACK_DEFS.find(d => d.code === code);
    return hit ? hit.groupKey : 'companionship';
  }

  function buildClayBadgeSvg(code, tone, unlocked, sizePx = 52, label = '', opts = {}) {
    const idSuffix = ++svgSeq;
    const pal = TONE_PALETTE[tone] || TONE_PALETTE.peach;
    const groupKey = opts.groupKey || groupKeyForCode(code);
    const tier2 = Boolean(opts.tier >= 2 || isTierTwoBadge(code));
    const pct = Math.max(0, Math.min(100, Number(opts.progressPct || 0)));
    const showRing = Boolean(opts.showRing && !unlocked && pct > 0);
    const aria = label ? ` role="img" aria-label="${escapeText(label)}"` : ' aria-hidden="true"';

    if (!unlocked) {
      const rRing = 38.5;
      const circ = 2 * Math.PI * rRing;
      const dash = ((pct / 100) * circ).toFixed(2);
      const ringSvg = showRing ? `
        <circle cx="40" cy="40" r="${rRing}" fill="none" stroke="#EDE7E2" stroke-width="3.1"/>
        <circle cx="40" cy="40" r="${rRing}" fill="none" stroke="${pal.bodyDeep}" stroke-width="3.3"
          stroke-linecap="round" stroke-dasharray="${dash} ${circ.toFixed(2)}" transform="rotate(-90 40 40)"/>
      ` : '';
      const tierLockRing = tier2
        ? `<circle cx="40" cy="40" r="24.5" fill="none" stroke="#DFD7D0" stroke-width="1.3" stroke-dasharray="1.6 3.8" stroke-linecap="round"/>`
        : '';
      return `
        <svg width="${sizePx}" height="${sizePx}" viewBox="-2 -2 84 86"${aria} style="overflow:visible">
          <defs>
            <radialGradient id="ms-lock-${idSuffix}" cx="35%" cy="28%" r="72%">
              <stop offset="0%" stop-color="#FAF7F5"/>
              <stop offset="65%" stop-color="#EFEAE5"/>
              <stop offset="100%" stop-color="#E2DBD5"/>
            </radialGradient>
          </defs>
          ${ringSvg}
          ${outerMedallionSvg(groupKey, 2.4, 'rgba(155, 138, 128, 0.17)')}
          ${outerMedallionSvg(groupKey, 0, `url(#ms-lock-${idSuffix})`, '#FFFFFF', 1.4)}
          ${tierLockRing}
          <circle cx="40" cy="40" r="21.5" fill="#FDFCFC" stroke="#EAE3DD" stroke-width="1.3"/>
          <ellipse cx="30" cy="22" rx="9" ry="3.6" transform="rotate(-18 30 22)" fill="rgba(255,255,255,0.82)"/>
          <g opacity="${pct > 0 ? '0.84' : '0.58'}">${centerEmblemSvg(code, pal, pct === 0)}</g>
        </svg>`;
    }

    const tierLitDecor = tier2
      ? `
        <circle cx="40" cy="40" r="24.8" fill="none" stroke="rgba(255,255,255,0.82)" stroke-width="1.6" stroke-dasharray="1.8 4.1" stroke-linecap="round"/>
        <path d="M58.5 16.2l1.4 3.1 3.1 1.4-3.1 1.4-1.4 3.1-1.4-3.1-3.1-1.4 3.1-1.4Z" fill="#FFFFFF"/>
      `
      : `<circle cx="58" cy="21" r="2.2" fill="rgba(255,255,255,0.86)"/>`;

    return `
      <svg width="${sizePx}" height="${sizePx}" viewBox="-2 -2 84 86"${aria} style="overflow:visible">
        <defs>
          <radialGradient id="ms-lit-${idSuffix}" cx="32%" cy="24%" r="76%">
            <stop offset="0%" stop-color="${pal.bodyTop}"/>
            <stop offset="52%" stop-color="${pal.bodyMid}"/>
            <stop offset="100%" stop-color="${pal.bodyDeep}"/>
          </radialGradient>
        </defs>
        ${outerMedallionSvg(groupKey, 3.2, pal.rimDark)}
        ${outerMedallionSvg(groupKey, 0, `url(#ms-lit-${idSuffix})`, 'rgba(255,255,255,0.78)', 1.2)}
        ${tierLitDecor}
        <circle cx="40" cy="40" r="21.8" fill="${pal.discBg}" stroke="${pal.discRing}" stroke-width="1.8"/>
        <ellipse cx="29.5" cy="20.5" rx="9.5" ry="3.8" transform="rotate(-18 29.5 20.5)" fill="rgba(255,255,255,0.78)"/>
        ${centerEmblemSvg(code, pal, false)}
      </svg>`;
  }

  function selectFeaturedTrio(overview, pinnedCode) {
    const items = overview.items || [];
    const byCode = new Map(items.map(i => [i.code, i]));
    const picked = [];

    if (pinnedCode && byCode.has(pinnedCode)) {
      picked.push(byCode.get(pinnedCode));
    }
    for (const rec of (overview.recentUnlocked || [])) {
      const full = byCode.get(rec.code);
      if (full && !picked.some(x => x.code === full.code)) picked.push(full);
      if (picked.length >= 3) break;
    }
    for (const item of items.filter(i => i.unlocked)) {
      if (!picked.some(x => x.code === item.code)) picked.push(item);
      if (picked.length >= 3) break;
    }
    const lockedSorted = items
      .filter(i => !i.unlocked)
      .sort((a, b) => (b.progressPct - a.progressPct) || (a.order - b.order));
    for (const item of lockedSorted) {
      if (!picked.some(x => x.code === item.code)) picked.push(item);
      if (picked.length >= 3) break;
    }
    const trio = picked.slice(0, 3);
    if (trio.length === 3 && pinnedCode && trio[0].code === pinnedCode) {
      return [trio[1], trio[0], trio[2]];
    }
    return trio;
  }

  function selectFeaturedNine(overview, pinnedCode) {
    const items = (overview?.items || FALLBACK_DEFS).slice();
    const byCode = new Map(items.map(i => [i.code, i]));
    const picked = [];

    if (pinnedCode && byCode.has(pinnedCode) && byCode.get(pinnedCode).unlocked) {
      picked.push(byCode.get(pinnedCode));
    }
    const unlockedChrono = items
      .filter(i => i.unlocked)
      .sort((a, b) => (Number(b.unlockedAt || 0) - Number(a.unlockedAt || 0)) || (a.order - b.order));
    for (const u of unlockedChrono) {
      if (!picked.some(x => x.code === u.code)) picked.push(u);
      if (picked.length >= 9) break;
    }
    if (picked.length < 9) {
      const lockedSorted = items
        .filter(i => !i.unlocked)
        .sort((a, b) => (b.progressPct - a.progressPct) || (a.order - b.order));
      for (const l of lockedSorted) {
        if (!picked.some(x => x.code === l.code)) picked.push(l);
        if (picked.length >= 9) break;
      }
    }
    return picked.slice(0, 9);
  }

  // ---------- #settings Clean Four-Slot Showcase Entry ----------
  function renderShelf() {
    const host = el('profile-milestone-shelf');
    if (!host) return;
    if (!isThemeTwoActive()) {
      host.hidden = true;
      host.innerHTML = '';
      return;
    }
    host.hidden = false;
    const overview = loadOverview();
    const items = overview.items || [];
    const unlockedCount = Number(overview.unlockedCount || 0);
    const totalCount = Number(overview.totalCount || items.length || FALLBACK_DEFS.length);
    const pinnedCode = resolvePinnedCode(overview);
    const trio = selectFeaturedTrio(overview, pinnedCode);
    const lockedSorted = items
      .filter(i => !i.unlocked)
      .sort((a, b) => (b.progressPct - a.progressPct) || (a.order - b.order));
    const nextLocked = lockedSorted[0] || null;
    const remaining = Math.max(0, totalCount - unlockedCount);

    const trioHtml = trio.map(item => {
      const isPin = Boolean(item.unlocked && item.code === pinnedCode);
      const subMeta = isPin
        ? '★主展'
        : item.unlocked
          ? formatMonthDayShort(item.unlockedAt)
          : (item.progressPct > 0 ? `${item.progressPct}%` : '待点亮');
      return `
        <div class="t2-ms-shelf-slot ${isPin ? 'is-pinned' : ''}">
          ${buildClayBadgeSvg(item.code, item.tone, Boolean(item.unlocked), 36, '', { groupKey: item.groupKey, tier: item.tier, progressPct: item.progressPct, showRing: !item.unlocked })}
          <span class="t2-ms-shelf-slot-name">${escapeText(item.title)}</span>
          <small class="t2-ms-shelf-slot-meta">${escapeText(subMeta)}</small>
        </div>
      `;
    }).join('');

    const fourthSlotHtml = nextLocked
      ? `
        <div class="t2-ms-shelf-slot is-more">
          ${buildClayBadgeSvg(nextLocked.code, nextLocked.tone, false, 36, '', { groupKey: nextLocked.groupKey, tier: nextLocked.tier, progressPct: nextLocked.progressPct, showRing: true })}
          <span class="t2-ms-shelf-slot-name">+${remaining} 待亮</span>
          <small class="t2-ms-shelf-slot-meta">${nextLocked.progressPct > 0 ? `最高 ${nextLocked.progressPct}%` : '去查看'}</small>
        </div>
      `
      : `
        <div class="t2-ms-shelf-slot is-pinned">
          ${buildClayBadgeSvg('THREE_WISHES', 'peach', true, 36, '', { groupKey: 'wealth', tier: 2 })}
          <span class="t2-ms-shelf-slot-name">全部点亮</span>
          <small class="t2-ms-shelf-slot-meta">${totalCount} / ${totalCount}</small>
        </div>
      `;

    host.innerHTML = `
      <button type="button" class="t2-ms-shelf-card" id="t2-ms-shelf-btn" aria-label="成就勋章，已点亮 ${unlockedCount} 枚，共 ${totalCount} 枚">
        <div class="t2-ms-shelf-head">
          <strong class="t2-ms-shelf-title">成就勋章</strong>
          <span class="t2-ms-shelf-pill">${unlockedCount} / ${totalCount} ›</span>
        </div>
        <div class="t2-ms-shelf-slots">${trioHtml}${fourthSlotHtml}</div>
      </button>
    `;
    const btn = el('t2-ms-shelf-btn');
    if (btn) btn.onclick = () => open('settings');
  }

  // ---------- #milestones Main Module Render (Zero Preachy Copy / Redundant Headings) ----------
  function renderCabinetBodyHtml(items) {
    if (ui.activeFilter === 'all') {
      const tilesHtml = items.slice().sort((a, b) => a.order - b.order).map(item => {
        const statusLabel = item.unlocked ? compactUnlockedTag(item) : compactLockedTag(item);
        return `
          <button type="button" class="t2-ms-tile ${item.unlocked ? `is-unlocked tone-${escapeText(item.tone)}` : 'is-locked'}" data-ms-code="${escapeText(item.code)}">
            <span class="t2-ms-tile-badge">${buildClayBadgeSvg(item.code, item.tone, Boolean(item.unlocked), 48, '', { groupKey: item.groupKey, tier: item.tier, progressPct: item.progressPct, showRing: !item.unlocked && item.progressPct > 0 })}</span>
            <span class="t2-ms-tile-title">${escapeText(item.title)}</span>
            <span class="t2-ms-tile-status">${escapeText(statusLabel)}</span>
          </button>
        `;
      }).join('');
      return `<div class="t2-ms-grid">${tilesHtml}</div>`;
    }

    const filtered = ui.activeFilter === 'unlocked'
      ? items.filter(i => i.unlocked).sort((a, b) => (b.unlockedAt || 0) - (a.unlockedAt || 0))
      : items.filter(i => i.groupKey === ui.activeFilter).sort((a, b) => {
          if (a.unlocked !== b.unlocked) return a.unlocked ? 1 : -1;
          return (b.progressPct - a.progressPct) || (a.order - b.order);
        });

    if (!filtered.length) {
      return `
        <div class="t2-ms-empty-filter">
          <span>暂无已点亮勋章</span>
          <button type="button" class="t2-ms-btn-soft-sm" data-ms-reset-filter="all">查看全部</button>
        </div>
      `;
    }

    let sprintMarked = false;
    const rowsHtml = filtered.map(item => {
      const isSprint = !item.unlocked && !sprintMarked && item.progressPct > 0;
      if (isSprint) sprintMarked = true;
      const statusBadge = item.unlocked
        ? formatMonthDayShort(item.unlockedAt)
        : (item.progressPct > 0 ? `${item.progressPct}%` : '待点亮');
      const progBlock = !item.unlocked && item.progressPct > 0
        ? `
          <div class="t2-ms-guide-prog">
            <div class="t2-ms-bar-track" aria-hidden="true"><div class="t2-ms-bar-fill ${isSprint ? 'is-mint' : ''}" style="width:${Math.max(Number(item.progressPct || 0), 6)}%"></div></div>
            <span>${escapeText(compactLockedTag(item))}</span>
          </div>
        `
        : '';
      const guideLabel = (item.code === 'RUNWAY_HALF_YEAR' || item.code === 'RUNWAY_ONE_YEAR')
        ? '去查看'
        : (item.actionLabel || '去完成');
      const rightBtn = item.unlocked
        ? `<button type="button" class="t2-ms-btn-soft-sm" data-ms-code="${escapeText(item.code)}">详情 ›</button>`
        : `<button type="button" class="${isSprint ? 't2-ms-btn-jelly-sm' : 't2-ms-btn-well-sm'}" data-ms-action="${escapeText(item.actionTarget)}">${escapeText(guideLabel)} ›</button>`;

      return `
        <div class="t2-ms-guide-row ${isSprint ? 'is-sprint' : ''}">
          <button type="button" class="t2-ms-tile-badge" data-ms-code="${escapeText(item.code)}" aria-label="${escapeText(item.title)}详情">
            ${buildClayBadgeSvg(item.code, item.tone, Boolean(item.unlocked), 46, '', { groupKey: item.groupKey, tier: item.tier, progressPct: item.progressPct, showRing: !item.unlocked && item.progressPct > 0 })}
          </button>
          <div class="t2-ms-guide-mid" data-ms-code="${escapeText(item.code)}">
            <div class="t2-ms-guide-top">
              <strong>${escapeText(item.title)}</strong>
              <span class="t2-ms-pill is-${escapeText(item.tone)}">${escapeText(statusBadge)}</span>
            </div>
            <p class="t2-ms-guide-cond">${escapeText(item.unlocked ? (item.snapshotSummary || cleanCondition(item.conditionText)) : cleanCondition(item.conditionText))}</p>
            ${progBlock}
          </div>
          <div>${rightBtn}</div>
        </div>
      `;
    }).join('');

    return `<div class="t2-ms-guide-list">${rowsHtml}</div>`;
  }

  function renderPage() {
    const body = el('ms-body');
    if (!body) return;
    const overview = loadOverview();
    const items = overview.items || [];
    const unlockedCount = Number(overview.unlockedCount || 0);
    const totalCount = Number(overview.totalCount || items.length || FALLBACK_DEFS.length);
    const pinnedCode = resolvePinnedCode(overview);

    const lockedSorted = items
      .filter(i => !i.unlocked)
      .sort((a, b) => (b.progressPct - a.progressPct) || (a.order - b.order));
    const unlockedChrono = items
      .filter(i => i.unlocked)
      .sort((a, b) => (Number(b.unlockedAt || 0) - Number(a.unlockedAt || 0)) || (a.order - b.order));

    const trio = selectFeaturedTrio(overview, pinnedCode);

    const dimChipsHtml = ['companionship', 'discipline', 'wealth', 'community'].map(gKey => {
      const gItems = items.filter(i => i.groupKey === gKey);
      const done = gItems.filter(i => i.unlocked).length;
      const gMeta = GROUP_META[gKey];
      return `
        <button type="button" class="t2-ms-dim-chip" data-ms-jump-filter="${gKey}">
          <i class="t2-ms-dim-dot is-${gMeta.dot}"></i>
          <span>${gMeta.short} ${done}/${gItems.length}</span>
        </button>
      `;
    }).join('');

    const traySlotsHtml = trio.map(item => {
      const isMain = Boolean(item.unlocked && item.code === pinnedCode);
      const subText = isMain
        ? '★主展'
        : item.unlocked
          ? formatMonthDayShort(item.unlockedAt)
          : compactLockedTag(item);
      return `
        <button type="button" class="t2-ms-tray-item ${isMain ? 'is-main' : ''}" data-ms-code="${escapeText(item.code)}">
          ${buildClayBadgeSvg(item.code, item.tone, Boolean(item.unlocked), 40, '', { groupKey: item.groupKey, tier: item.tier, progressPct: item.progressPct, showRing: !item.unlocked })}
          <b>${escapeText(item.title)}</b>
          <small>${escapeText(subText)}</small>
        </button>
      `;
    }).join('');

    const topLock = lockedSorted[0] || null;
    const runners = lockedSorted.slice(1, 3);
    const spotlightHtml = topLock
      ? `
        <section class="t2-ms-card" aria-label="下一枚进度">
          <div class="t2-ms-spot-stage">
            <button type="button" class="t2-ms-tile-badge" data-ms-code="${escapeText(topLock.code)}" aria-label="查看${escapeText(topLock.title)}">
              ${buildClayBadgeSvg(topLock.code, topLock.tone, false, 54, '', { groupKey: topLock.groupKey, tier: topLock.tier, progressPct: topLock.progressPct, showRing: true })}
            </button>
            <div class="t2-ms-spot-mid" data-ms-code="${escapeText(topLock.code)}" style="cursor:pointer">
              <div class="t2-ms-spot-title-row">
                <h4>${escapeText(topLock.title)}</h4>
                <span class="t2-ms-pill is-mint">${topLock.progressPct > 0 ? `下一枚 · ${topLock.progressPct}%` : '下一枚'}</span>
              </div>
              <p class="t2-ms-spot-desc">${escapeText(topLock.progressText || cleanCondition(topLock.conditionText))}</p>
              <div class="t2-ms-bar-track" aria-hidden="true">
                <div class="t2-ms-bar-fill is-mint" style="width:${Math.max(Number(topLock.progressPct || 0), 8)}%"></div>
              </div>
            </div>
            <button type="button" class="t2-ms-btn-jelly-sm" data-ms-action="${escapeText(topLock.actionTarget)}">${escapeText(topLock.actionLabel || '去查看')} ›</button>
          </div>
          ${runners.length ? `
            <div class="t2-ms-runners">
              ${runners.map(r => `
                <button type="button" class="t2-ms-runner-chip" data-ms-code="${escapeText(r.code)}">
                  <span><b>${escapeText(r.title)}</b> · ${escapeText(compactLockedTag(r))}</span>
                  <em>${r.progressPct > 0 ? `${r.progressPct}%` : '待亮'}</em>
                </button>
              `).join('')}
            </div>
          ` : ''}
        </section>
      `
      : '';

    const filters = [
      { key: 'all', label: `全部 ${totalCount}` },
      { key: 'unlocked', label: `已亮 ${unlockedCount}` },
      { key: 'companionship', label: '长情' },
      { key: 'discipline', label: '自律' },
      { key: 'wealth', label: '财富' },
      { key: 'community', label: '共创' },
    ];
    const filterStripHtml = filters.map(f => `
      <button type="button" role="tab" class="t2-ms-filter-pill" data-ms-filter="${f.key}" aria-selected="${String(ui.activeFilter === f.key)}">${escapeText(f.label)}</button>
    `).join('');

    const timelineCardHtml = unlockedChrono.length
      ? `
        <section class="t2-ms-card" aria-label="达成记录">
          <div class="t2-ms-sec-head">
            <h3>达成记录</h3>
            <button type="button" class="t2-ms-sec-link" id="t2-ms-tl-poster-btn">晒全家福 ›</button>
          </div>
          <div class="t2-ms-tl-list">
            ${unlockedChrono.slice(0, 6).map(u => `
              <div class="t2-ms-tl-item">
                <span class="t2-ms-tl-date ${u.tone === 'mint' ? 'is-mint' : ''}">${escapeText(formatMonthDayShort(u.unlockedAt))}</span>
                <div class="t2-ms-tl-copy" data-ms-code="${escapeText(u.code)}">
                  <strong>${escapeText(u.title)}</strong>
                  <span>${escapeText(cleanSnapshot(u.snapshotSummary || cleanCondition(u.conditionText)))}</span>
                </div>
                <button type="button" class="t2-ms-btn-soft-sm" data-ms-share="${escapeText(u.code)}">晒卡 ›</button>
              </div>
            `).join('')}
          </div>
        </section>
      `
      : '';

    body.innerHTML = `
      <section class="t2-ms-hero" aria-label="勋章总览">
        <div class="t2-ms-hero-main">
          <div>
            <div class="t2-ms-hero-count"><em>${unlockedCount}</em> / ${totalCount}<small>已点亮</small></div>
            <div class="t2-ms-dim-chips">${dimChipsHtml}</div>
          </div>
          <div class="t2-ms-hero-art" aria-hidden="true">
            <img src="${escapeText(assetsRoot())}milestones-stage-clay.webp" alt="" width="200" height="200" draggable="false"/>
          </div>
        </div>
        <div class="t2-ms-pedestal-tray">
          <div class="t2-ms-tray-head">
            <strong>主展勋章</strong>
            <button type="button" class="t2-ms-tray-switch" id="t2-ms-pin-cycle">${unlockedCount > 1 ? '切换 ›' : '查看 ›'}</button>
          </div>
          <div class="t2-ms-tray-slots">${traySlotsHtml}</div>
        </div>
      </section>

      ${spotlightHtml}

      <section class="t2-ms-card" id="t2-ms-cabinet-card" aria-label="勋章列表">
        <div class="t2-ms-filter-strip" role="tablist" aria-label="勋章分类筛选">${filterStripHtml}</div>
        ${renderCabinetBodyHtml(items)}
      </section>

      ${timelineCardHtml}
    `;

    body.querySelectorAll('[data-ms-code]').forEach(node => {
      node.onclick = (ev) => {
        ev.stopPropagation();
        openDetailSheet(node.dataset.msCode);
      };
    });

    body.querySelectorAll('[data-ms-action]').forEach(btn => {
      btn.onclick = (ev) => {
        ev.stopPropagation();
        navigateAction(btn.dataset.msAction);
      };
    });

    body.querySelectorAll('[data-ms-filter]').forEach(btn => {
      btn.onclick = () => {
        const nextFilter = btn.dataset.msFilter || 'all';
        if (ui.activeFilter === nextFilter) return;
        ui.activeFilter = nextFilter;
        renderPage();
      };
    });

    body.querySelectorAll('[data-ms-reset-filter]').forEach(btn => {
      btn.onclick = () => {
        ui.activeFilter = 'all';
        renderPage();
      };
    });

    body.querySelectorAll('[data-ms-jump-filter]').forEach(btn => {
      btn.onclick = () => {
        const targetFilter = btn.dataset.msJumpFilter || 'all';
        ui.activeFilter = ui.activeFilter === targetFilter ? 'all' : targetFilter;
        renderPage();
        el('t2-ms-cabinet-card')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      };
    });

    body.querySelectorAll('[data-ms-share]').forEach(btn => {
      btn.onclick = (ev) => {
        ev.stopPropagation();
        const item = items.find(i => i.code === btn.dataset.msShare);
        if (item) openPoster(item);
      };
    });

    const pinCycleBtn = el('t2-ms-pin-cycle');
    if (pinCycleBtn) {
      pinCycleBtn.onclick = () => {
        const unlockedList = items.filter(i => i.unlocked);
        if (unlockedList.length > 1) {
          const idx = unlockedList.findIndex(i => i.code === pinnedCode);
          const next = unlockedList[(idx + 1) % unlockedList.length];
          writeSavedPin(next.code);
          if (window.LedgerHaptics?.light) window.LedgerHaptics.light();
          else try { bridge()?.triggerHaptic?.('light'); } catch (_) {}
          renderPage();
          renderShelf();
          if (typeof notify === 'function') notify(`已设「${next.title}」为主展`);
        } else if (unlockedList.length === 1) {
          openDetailSheet(unlockedList[0].code);
        } else if (items[0]) {
          openDetailSheet(items[0].code);
        }
      };
    }

    const tlPosterBtn = el('t2-ms-tl-poster-btn');
    if (tlPosterBtn) tlPosterBtn.onclick = () => openPosterStudio({ mode: 'collection' });
  }

  function navigateAction(target) {
    closeSheet(false);
    if (target === 'manual') {
      if (typeof beginManual === 'function') {
        go('home', null, false);
        beginManual(true);
      }
      return;
    }
    if (target === 'memory-gallery') {
      if (window.ThemeTwoMemoryLane?.open) window.ThemeTwoMemoryLane.open({ returnPage: 'milestones' });
      else go('ledger');
      return;
    }
    if (target === 'cooling-pool') {
      if (window.ThemeTwoCoolingPool && el('cooling-pool')) window.ThemeTwoCoolingPool.open();
      else go('plans');
      return;
    }
    if (target === 'budget-center') {
      if (window.ThemeTwoBudget && el('budget-center')) window.ThemeTwoBudget.open();
      else go('plans');
      return;
    }
    if (target === 'payment-plans') {
      if (window.ThemeTwoPaymentPlans?.open) window.ThemeTwoPaymentPlans.open({ returnPage: 'milestones' });
      else go('plans');
      return;
    }
    if (target === 'reimbursements') {
      if (window.ThemeTwoReimbursements?.open) window.ThemeTwoReimbursements.open('pending');
      else if (typeof openReimbursementPoolSheet === 'function') openReimbursementPoolSheet();
      else go('plans');
      return;
    }
    if (target === 'wish-savings') {
      if (window.ThemeTwoWishSavings && el('wish-savings')) window.ThemeTwoWishSavings.open();
      else go('plans');
      return;
    }
    if (target === 'smart-capsule') {
      if (typeof openRecognitionSettings === 'function') openRecognitionSettings();
      else go('settings');
      return;
    }
    if (target === 'expense-category') {
      if (window.ThemeTwoBackup?.open && el('backup-center')) {
        window.ThemeTwoBackup.setRulesReturn?.('milestones');
        window.ThemeTwoBackup.open('milestones');
        window.LedgerMerchantRules?.openSheet?.();
      } else if (window.LedgerMerchantRules?.openSheet) {
        window.LedgerMerchantRules.openSheet();
      } else {
        go('stats');
      }
      return;
    }
    if (target === 'gear-studio') {
      if (window.ThemeTwoGearStudio?.open) window.ThemeTwoGearStudio.open('active', null, { returnPage: 'milestones' });
      else go('plans');
      return;
    }
    if (target === 'shared-aa') {
      if (window.ThemeTwoSharedAA?.open) window.ThemeTwoSharedAA.open();
      else go('ledger');
      return;
    }
    if (target === 'backup-center') {
      if (window.ThemeTwoBackup?.open && el('backup-center')) window.ThemeTwoBackup.open('milestones');
      else el('backup')?.click();
      return;
    }
    if (target === 'assets') {
      go('assets');
      return;
    }
    if (target === 'ledger') {
      go('ledger');
      return;
    }
    if (target === 'co-creation') {
      window.LedgerSupport?.open?.('polls');
      return;
    }
    go('home');
  }

  // ---------- Clean Minimalist Poster Painters (1080x1440, Zero Chicken-Soup Quotes) ----------
  function traceCanvasOuterShape(ctx, groupKey, cx, cy, r) {
    ctx.beginPath();
    if (groupKey === 'companionship' || groupKey === 'community') {
      const lobes = groupKey === 'community' ? 10 : 8;
      const rOuter = r * 1.04;
      const rInner = r * (groupKey === 'community' ? 0.87 : 0.9);
      const pts = [];
      const total = lobes * 2;
      for (let i = 0; i < total; i++) {
        const a = (Math.PI * 2 * i) / total - Math.PI / 2;
        const rad = i % 2 === 0 ? rOuter : rInner;
        pts.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]);
      }
      for (let i = 0; i < total; i++) {
        const p0 = pts[(i - 1 + total) % total];
        const p1 = pts[i];
        const p2 = pts[(i + 1) % total];
        const mx1 = (p0[0] + p1[0]) / 2;
        const my1 = (p0[1] + p1[1]) / 2;
        const mx2 = (p1[0] + p2[0]) / 2;
        const my2 = (p1[1] + p2[1]) / 2;
        if (i === 0) ctx.moveTo(mx1, my1);
        ctx.quadraticCurveTo(p1[0], p1[1], mx2, my2);
      }
      ctx.closePath();
      return;
    }
    if (groupKey === 'discipline') {
      const pts = [];
      for (let i = 0; i < 8; i++) {
        const a = (Math.PI * 2 * i) / 8 - Math.PI / 8;
        pts.push([cx + Math.cos(a) * r * 1.04, cy + Math.sin(a) * r * 1.04]);
      }
      for (let i = 0; i < 8; i++) {
        const prev = pts[(i + 7) % 8];
        const curr = pts[i];
        const next = pts[(i + 1) % 8];
        const pA = [curr[0] * 0.78 + prev[0] * 0.22, curr[1] * 0.78 + prev[1] * 0.22];
        const pB = [curr[0] * 0.78 + next[0] * 0.22, curr[1] * 0.78 + next[1] * 0.22];
        if (i === 0) ctx.moveTo(pA[0], pA[1]); else ctx.lineTo(pA[0], pA[1]);
        ctx.quadraticCurveTo(curr[0], curr[1], pB[0], pB[1]);
      }
      ctx.closePath();
      return;
    }
    const x = cx - r;
    const y = cy - r;
    const w = r * 2;
    const rr = r * 0.78;
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + w, rr);
    ctx.arcTo(x + w, y + w, x, y + w, rr);
    ctx.arcTo(x, y + w, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawCanvasStar(ctx, cx, cy, outerR, innerR, points = 5) {
    ctx.beginPath();
    const total = points * 2;
    for (let i = 0; i < total; i++) {
      const ang = (Math.PI * 2 * i) / total - Math.PI / 2;
      const rad = i % 2 === 0 ? outerR : innerR;
      const px = cx + Math.cos(ang) * rad;
      const py = cy + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function drawPosterMedallion(ctx, item, cx, cy, r) {
    const t = TONE_PALETTE[item.tone] || TONE_PALETTE.peach;
    const groupKey = item.groupKey || groupKeyForCode(item.code);
    const unlocked = item.unlocked !== false;
    const tier2 = isTierTwoBadge(item);

    if (unlocked) {
      const halo = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 1.45);
      halo.addColorStop(0, t.bodyTop);
      halo.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.45, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    traceCanvasOuterShape(ctx, groupKey, cx, cy + r * 0.09, r);
    ctx.fillStyle = unlocked ? t.rimDark : 'rgba(155, 138, 128, 0.25)';
    ctx.fill();
    ctx.restore();

    ctx.save();
    traceCanvasOuterShape(ctx, groupKey, cx, cy, r);
    const bodyGrad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.12, cx, cy, r * 1.25);
    if (unlocked) {
      bodyGrad.addColorStop(0, t.bodyTop);
      bodyGrad.addColorStop(0.54, t.bodyMid);
      bodyGrad.addColorStop(1, t.bodyDeep);
    } else {
      bodyGrad.addColorStop(0, '#FAF7F5');
      bodyGrad.addColorStop(0.65, '#EFEAE5');
      bodyGrad.addColorStop(1, '#E2DBD5');
    }
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = Math.max(1.5, r * 0.03);
    ctx.stroke();
    ctx.restore();

    if (tier2) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.76, 0, Math.PI * 2);
      ctx.strokeStyle = unlocked ? 'rgba(255,255,255,0.82)' : '#DFD7D0';
      ctx.lineWidth = Math.max(1.4, r * 0.045);
      ctx.setLineDash([Math.max(2, r * 0.055), Math.max(3.5, r * 0.12)]);
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.66, 0, Math.PI * 2);
    ctx.fillStyle = unlocked ? t.discBg : '#FDFCFC';
    ctx.fill();
    ctx.strokeStyle = unlocked ? t.discRing : '#EAE3DD';
    ctx.lineWidth = Math.max(1.6, r * 0.045);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(cx - r * 0.32, cy - r * 0.56);
    ctx.rotate(-0.28);
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.28, r * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (unlocked && tier2) {
      ctx.save();
      ctx.fillStyle = '#FFFFFF';
      drawCanvasStar(ctx, cx + r * 0.54, cy - r * 0.62, r * 0.12, r * 0.045, 4);
      ctx.fill();
      ctx.restore();
    }

    const scale = r / 146;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    const pri = unlocked ? t.primary : '#9B8F88';
    const sec = unlocked ? t.secondary : '#C4B9B2';
    const acc = unlocked ? t.accent : '#B4A8A0';
    const soft = unlocked ? t.softFill : '#F4F0EC';
    ctx.fillStyle = soft;
    ctx.strokeStyle = pri;
    ctx.lineWidth = 6.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const fillRoundRect = window.LedgerCfoGrowth?.fillRoundRect;
    const rrFill = (x, y, w, h, rad, fillCol, strokeCol, lw = 6) => {
      if (fillRoundRect) {
        fillRoundRect(ctx, x, y, w, h, rad, fillCol, strokeCol, lw);
      } else {
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, w, h);
        ctx.fillStyle = fillCol;
        ctx.fill();
        if (strokeCol) {
          ctx.strokeStyle = strokeCol;
          ctx.lineWidth = lw;
          ctx.stroke();
        }
        ctx.restore();
      }
    };

    const code = item.code;
    if (code === 'FIRST_RECORD') {
      rrFill(-40, -48, 80, 96, 20, soft, pri, 6);
      ctx.beginPath();
      ctx.moveTo(-20, -18); ctx.lineTo(18, -18);
      ctx.moveTo(-20, 4); ctx.lineTo(8, 4);
      ctx.stroke();
      ctx.fillStyle = pri;
      ctx.beginPath(); ctx.arc(28, 30, 22, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.beginPath(); ctx.moveTo(19, 30); ctx.lineTo(26, 37); ctx.lineTo(39, 23); ctx.stroke();
    } else if (code === 'HUNDRED_BILLS') {
      ctx.fillStyle = sec;
      drawCanvasStar(ctx, 0, 0, 52, 25, 5);
      ctx.fill(); ctx.stroke();
    } else if (code === 'SIX_MONTHS') {
      ctx.beginPath();
      ctx.arc(-4, 2, 44, 0.45, Math.PI * 1.75);
      ctx.arc(18, -10, 34, Math.PI * 1.62, 0.56, true);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = sec;
      ctx.beginPath(); ctx.arc(28, -22, 10, 0, Math.PI * 2); ctx.fill();
    } else if (code === 'MEMORY_KEEPER') {
      rrFill(-38, -46, 76, 90, 16, soft, pri, 6);
      rrFill(-26, -34, 52, 46, 8, sec, pri, 5);
      ctx.fillStyle = acc;
      ctx.beginPath(); ctx.arc(26, 32, 13, 0, Math.PI * 2); ctx.fill();
    } else if (code === 'THOUSAND_BILLS') {
      rrFill(-34, -32, 68, 64, 8, soft, pri, 6);
      rrFill(-44, -46, 88, 17, 8.5, sec, pri, 6);
      rrFill(-44, 29, 88, 17, 8.5, sec, pri, 6);
      ctx.fillStyle = sec;
      drawCanvasStar(ctx, 12, 0, 16, 7.5, 5);
      ctx.fill(); ctx.stroke();
    } else if (code === 'TWELVE_MONTHS') {
      const petals = [[0, -27], [27, 0], [0, 27], [-27, 0]];
      petals.forEach(([px, py], idx) => {
        ctx.fillStyle = idx % 2 === 0 ? soft : sec;
        ctx.beginPath(); ctx.arc(px, py, 21, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      });
      ctx.fillStyle = acc;
      ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (code === 'COOLING_SAVER') {
      ctx.beginPath();
      ctx.moveTo(0, -54);
      ctx.bezierCurveTo(34, -18, 42, 4, 42, 20);
      ctx.arc(0, 20, 42, 0, Math.PI);
      ctx.bezierCurveTo(-42, 4, -34, -18, 0, -54);
      ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 22, 16, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
    } else if (code === 'BUDGET_SURPLUS') {
      ctx.beginPath();
      ctx.moveTo(0, -50); ctx.lineTo(40, 4); ctx.lineTo(0, 4); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = sec;
      ctx.beginPath();
      ctx.moveTo(-44, 14); ctx.lineTo(44, 14); ctx.lineTo(30, 38); ctx.lineTo(-30, 38); ctx.closePath();
      ctx.fill(); ctx.stroke();
    } else if (code === 'ON_TIME_KEEPER') {
      rrFill(-40, -38, 80, 76, 18, soft, pri, 6);
      ctx.beginPath();
      ctx.moveTo(-40, -16); ctx.lineTo(40, -16);
      ctx.moveTo(-18, -48); ctx.lineTo(-18, -30);
      ctx.moveTo(18, -48); ctx.lineTo(18, -30);
      ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-12, 11); ctx.lineTo(-2, 21); ctx.lineTo(16, 2); ctx.stroke();
    } else if (code === 'COOLING_MASTER') {
      ctx.beginPath();
      ctx.moveTo(0, -50); ctx.lineTo(38, -26); ctx.lineTo(38, 26);
      ctx.lineTo(0, 50); ctx.lineTo(-38, 26); ctx.lineTo(-38, -26); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = sec;
      ctx.beginPath();
      ctx.moveTo(0, -30); ctx.lineTo(22, 0); ctx.lineTo(0, 30); ctx.lineTo(-22, 0); ctx.closePath();
      ctx.fill(); ctx.stroke();
    } else if (code === 'BUDGET_THREE_MONTHS') {
      ctx.beginPath(); ctx.arc(0, 0, 44, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = sec;
      ctx.beginPath();
      ctx.moveTo(21, -21); ctx.lineTo(8, 8); ctx.lineTo(-21, 21); ctx.lineTo(-8, -8); ctx.closePath();
      ctx.fill(); ctx.stroke();
    } else if (code === 'REIMBURSE_CLEARED') {
      ctx.fillStyle = sec;
      ctx.beginPath();
      ctx.moveTo(-18, -42); ctx.lineTo(18, -42); ctx.lineTo(10, -26); ctx.lineTo(-10, -26); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = soft;
      ctx.beginPath();
      ctx.arc(0, 12, 38, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-13, 12); ctx.lineTo(-3, 22); ctx.lineTo(15, 2); ctx.stroke();
    } else if (code === 'FIRST_CHECKUP') {
      ctx.beginPath(); ctx.arc(-8, -8, 36, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 10;
      ctx.beginPath(); ctx.moveTo(19, 19); ctx.lineTo(46, 46); ctx.stroke();
      ctx.lineWidth = 6.5;
      ctx.beginPath(); ctx.moveTo(-21, -8); ctx.lineTo(-10, 3); ctx.lineTo(8, -17); ctx.stroke();
    } else if (code === 'RUNWAY_HALF_YEAR') {
      if (typeof Path2D === 'function') {
        const cloud = new Path2D('M -36 22 H 34 A 20 20 0 0 0 37 -18 A 26 26 0 0 0 -14 -27 A 22 22 0 0 0 -36 22 Z');
        ctx.fill(cloud);
        ctx.stroke(cloud);
      } else {
        rrFill(-38, -22, 76, 44, 22, soft, pri, 6);
      }
      ctx.fillStyle = acc;
      ctx.beginPath();
      ctx.moveTo(-16, 4); ctx.lineTo(20, -10); ctx.lineTo(4, 22); ctx.lineTo(-3, 10); ctx.closePath();
      ctx.fill(); ctx.stroke();
    } else if (code === 'WISH_FULFILLED') {
      rrFill(-42, -24, 84, 76, 24, soft, pri, 6);
      rrFill(-30, -48, 60, 20, 10, sec, pri, 5.5);
      ctx.fillStyle = sec;
      ctx.beginPath(); ctx.arc(0, 14, 15, 0, Math.PI * 2); ctx.fill();
    } else if (code === 'THREE_BUCKETS') {
      rrFill(-20, -44, 40, 34, 11, acc, pri, 6);
      rrFill(-43, -2, 39, 38, 11, soft, pri, 6);
      rrFill(4, -2, 39, 38, 11, sec, pri, 6);
    } else if (code === 'RUNWAY_ONE_YEAR') {
      ctx.beginPath(); ctx.arc(0, -12, 36, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = sec;
      ctx.beginPath(); ctx.ellipse(0, -12, 15, 35, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      rrFill(-12, 30, 24, 16, 6, acc, pri, 5.5);
    } else if (code === 'THREE_WISHES') {
      rrFill(-42, -24, 84, 76, 24, soft, pri, 6);
      rrFill(-30, -48, 60, 20, 10, sec, pri, 5.5);
      ctx.fillStyle = sec;
      drawCanvasStar(ctx, 0, 2, 16, 7.5, 5);
      ctx.fill();
      ctx.fillStyle = acc;
      ctx.beginPath(); ctx.arc(-18, 28, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = pri;
      ctx.beginPath(); ctx.arc(18, 28, 7, 0, Math.PI * 2); ctx.fill();
    } else if (code === 'AUTO_CAPTURE_TWENTY') {
      ctx.beginPath();
      ctx.moveTo(-40, -22); ctx.lineTo(-40, -40); ctx.lineTo(-22, -40);
      ctx.moveTo(22, -40); ctx.lineTo(40, -40); ctx.lineTo(40, -22);
      ctx.moveTo(40, 22); ctx.lineTo(40, 40); ctx.lineTo(22, 40);
      ctx.moveTo(-22, 40); ctx.lineTo(-40, 40); ctx.lineTo(-40, 22);
      ctx.stroke();
      ctx.fillStyle = acc;
      ctx.beginPath();
      ctx.moveTo(6, -34); ctx.lineTo(-20, 4); ctx.lineTo(0, 4);
      ctx.lineTo(-6, 34); ctx.lineTo(20, -4); ctx.lineTo(0, -4); ctx.closePath();
      ctx.fill(); ctx.stroke();
    } else if (code === 'NEAT_ORGANIZER') {
      rrFill(-40, -40, 34, 34, 10, soft, pri, 6);
      rrFill(6, -40, 34, 34, 10, sec, pri, 6);
      rrFill(-40, 6, 34, 34, 10, soft, pri, 6);
      rrFill(6, 6, 34, 34, 10, soft, pri, 6);
    } else if (code === 'LONG_TERM_GEAR') {
      rrFill(-36, -40, 72, 50, 12, soft, pri, 6);
      rrFill(-46, 16, 92, 15, 7.5, sec, pri, 6);
      ctx.fillStyle = acc;
      drawCanvasStar(ctx, 0, -15, 14, 6.5, 5);
      ctx.fill();
    } else if (code === 'SHARED_COMPANION') {
      ctx.beginPath(); ctx.arc(-16, -8, 14, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = sec;
      ctx.beginPath(); ctx.arc(18, -8, 14, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = soft;
      rrFill(-36, 12, 40, 22, 11, soft, pri, 5.5);
      rrFill(0, 12, 38, 22, 11, sec, pri, 5.5);
    } else if (code === 'VAULT_GUARDIAN') {
      ctx.beginPath();
      ctx.moveTo(0, -46); ctx.lineTo(38, -32); ctx.lineTo(38, 0);
      ctx.quadraticCurveTo(36, 32, 0, 48);
      ctx.quadraticCurveTo(-36, 32, -38, 0);
      ctx.lineTo(-38, -32); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = sec;
      ctx.beginPath(); ctx.arc(0, -4, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(-16, -46); ctx.lineTo(16, -46);
      ctx.moveTo(-8, -46); ctx.lineTo(-8, -18); ctx.lineTo(-40, 34);
      ctx.lineTo(40, 34); ctx.lineTo(8, -18); ctx.lineTo(8, -46);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = sec;
      ctx.beginPath(); ctx.arc(0, 14, 13, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function wrapCanvasLines(ctx, text, maxWidth, maxLines) {
    const chars = Array.from(String(text || '').trim());
    const lines = [];
    let current = '';
    for (const ch of chars) {
      const next = current + ch;
      if (ctx.measureText(next).width > maxWidth && current) {
        lines.push(current);
        current = ch;
        if (lines.length >= maxLines) break;
      } else {
        current = next;
      }
    }
    if (current && lines.length < maxLines) lines.push(current);
    if (lines.length === maxLines && chars.length > lines.join('').length) {
      const last = lines[maxLines - 1];
      lines[maxLines - 1] = last.slice(0, Math.max(1, last.length - 1)) + '…';
    }
    return lines;
  }

  function drawMilestonePosterCanvas(canvas, item, hideAmounts) {
    const cfo = window.LedgerCfoGrowth;
    if (!canvas || !cfo) return;
    canvas.width = POSTER_W;
    canvas.height = POSTER_H;
    const ctx = canvas.getContext('2d');
    const W = POSTER_W;
    const pal = cfo.posterPalette();
    cfo.drawPaperFrame(
      ctx,
      '77记账 · 成就勋章',
      item.title || '成就勋章',
      '',
      hideAmounts,
      pal
    );

    cfo.fillRoundRect(ctx, 88, 254, W - 176, 940, 42, pal.cardBg, pal.cardEdge, 2);

    drawPosterMedallion(ctx, { ...item, unlocked: true }, W / 2, 548, 158);

    const tierLabel = isTierTwoBadge(item) ? ' · 进阶典藏' : '';
    const dateLabel = item.unlocked ? `${formatDateDot(item.unlockedAt)} 点亮${tierLabel}` : `待点亮${tierLabel}`;
    ctx.font = `700 26px ${POSTER_FONT}`;
    const dw = ctx.measureText(dateLabel).width + 52;
    cfo.fillRoundRect(ctx, (W - dw) / 2, 782, dw, 50, 25, pal.badgeBgHide, pal.badgeEdgeHide, 1.5);
    ctx.fillStyle = pal.badgeInkHide;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(dateLabel, W / 2, 808);

    const rawSummary = String(item.snapshotSummary || cleanCondition(item.conditionText) || '').trim();
    const summaryLine = hideAmounts
      ? (item.safeSummary || localDesensitize(item.code, rawSummary)).replace(/¥\s*[\d,]+(?:\.\d{1,2})?/g, '目标预算')
      : rawSummary;

    ctx.fillStyle = pal.ink;
    ctx.font = `800 40px ${POSTER_FONT}`;
    const sumLines = wrapCanvasLines(ctx, summaryLine, W - 260, 2);
    sumLines.forEach((line, idx) => {
      ctx.fillText(line, W / 2, 932 + idx * 56);
    });

    cfo.drawFooterSeal(
      ctx,
      '77',
      '勋章',
      hideAmounts ? '已隐藏具体金额' : '个人留档版',
      0,
      pal
    );
  }

  function drawNineGridCells(ctx, cfo, pal, W, nineItems) {
    const cellW = 264;
    const cellH = 268;
    const gapX = 28;
    const gapY = 28;
    const startX = (W - (cellW * 3 + gapX * 2)) / 2;
    const startY = 292;

    nineItems.slice(0, 9).forEach((item, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const x = startX + col * (cellW + gapX);
      const y = startY + row * (cellH + gapY);
      const cellBg = item.unlocked ? '#FFF8F4' : '#FAF7F4';
      const cellEdge = item.unlocked ? 'rgba(250, 122, 92, 0.22)' : 'rgba(50, 35, 28, 0.06)';
      cfo.fillRoundRect(ctx, x, y, cellW, cellH, 26, cellBg, cellEdge, 1.5);

      drawPosterMedallion(ctx, item, x + cellW / 2, y + 104, 58);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = item.unlocked ? pal.ink : '#6E625B';
      ctx.font = `800 26px ${POSTER_FONT}`;
      ctx.fillText(item.title, x + cellW / 2, y + 198);

      const statusTxt = item.unlocked
        ? formatMonthDayShort(item.unlockedAt)
        : (item.progressPct > 0 ? `${item.progressPct}%` : '待点亮');
      ctx.fillStyle = item.unlocked ? pal.accent : '#9B8F88';
      ctx.font = `700 20px ${POSTER_FONT}`;
      ctx.fillText(statusTxt, x + cellW / 2, y + 232);
    });
  }

  function drawCollectionPosterCanvas(canvas, overview, hideAmounts) {
    const cfo = window.LedgerCfoGrowth;
    if (!canvas || !cfo) return;
    canvas.width = POSTER_W;
    canvas.height = POSTER_H;
    const ctx = canvas.getContext('2d');
    const W = POSTER_W;
    const pal = cfo.posterPalette();
    const items = (overview?.items || FALLBACK_DEFS).slice().sort((a, b) => a.order - b.order);
    const unlockedCount = Number(overview?.unlockedCount ?? items.filter(i => i.unlocked).length);
    const totalCount = Number(overview?.totalCount || items.length || FALLBACK_DEFS.length);

    const now = new Date();
    const ymLabel = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}`;

    cfo.drawPaperFrame(
      ctx,
      '77记账 · 成就勋章典藏馆',
      `已点亮 ${unlockedCount} / ${totalCount}`,
      ymLabel,
      hideAmounts,
      pal
    );

    cfo.fillRoundRect(ctx, 84, 248, W - 168, 950, 40, pal.cardBg, pal.cardEdge, 2);

    if (items.length <= 9) {
      drawNineGridCells(ctx, cfo, pal, W, items);
    } else {
      const cols = 4;
      const rows = Math.ceil(Math.min(items.length, 24) / cols);
      const cellW = 200;
      const cellH = rows <= 5 ? 162 : 138;
      const gapX = 18;
      const gapY = rows <= 5 ? 16 : 13;
      const startX = (W - (cellW * cols + gapX * (cols - 1))) / 2;
      const totalGridH = cellH * rows + gapY * (rows - 1);
      const startY = 248 + (950 - totalGridH) / 2;

      items.slice(0, 24).forEach((item, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const x = startX + col * (cellW + gapX);
        const y = startY + row * (cellH + gapY);
        const cellBg = item.unlocked ? '#FFF8F4' : '#FAF7F4';
        const cellEdge = item.unlocked ? 'rgba(250, 122, 92, 0.22)' : 'rgba(50, 35, 28, 0.06)';
        cfo.fillRoundRect(ctx, x, y, cellW, cellH, 20, cellBg, cellEdge, 1.4);

        const medR = rows <= 5 ? 36 : 31;
        const medY = y + (rows <= 5 ? 54 : 46);
        drawPosterMedallion(ctx, item, x + cellW / 2, medY, medR);

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = item.unlocked ? pal.ink : '#6E625B';
        ctx.font = `800 20px ${POSTER_FONT}`;
        ctx.fillText(item.title, x + cellW / 2, y + cellH - 39);

        const statusTxt = item.unlocked
          ? formatMonthDayShort(item.unlockedAt)
          : (item.progressPct > 0 ? `${item.progressPct}%` : '待点亮');
        ctx.fillStyle = item.unlocked ? pal.accent : '#9B8F88';
        ctx.font = `700 16px ${POSTER_FONT}`;
        ctx.fillText(statusTxt, x + cellW / 2, y + cellH - 16);
      });
    }

    cfo.drawFooterSeal(
      ctx,
      '77',
      '典藏',
      hideAmounts ? '已隐藏具体金额' : '个人留档版',
      0,
      pal
    );
  }

  function drawHighlightPosterCanvas(canvas, overview, hideAmounts) {
    const cfo = window.LedgerCfoGrowth;
    if (!canvas || !cfo) return;
    canvas.width = POSTER_W;
    canvas.height = POSTER_H;
    const ctx = canvas.getContext('2d');
    const W = POSTER_W;
    const pal = cfo.posterPalette();
    const pinnedCode = resolvePinnedCode(overview);
    const featured = selectFeaturedNine(overview, pinnedCode);
    const unlockedCount = Number(overview?.unlockedCount ?? (overview?.items || []).filter(i => i.unlocked).length);

    const now = new Date();
    const ymLabel = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}`;
    const headline = unlockedCount > 0 ? `精选高光 · 已点亮 ${unlockedCount} 枚` : '高光勋章九宫格';

    cfo.drawPaperFrame(
      ctx,
      '77记账 · 高光勋章代表作',
      headline,
      ymLabel,
      hideAmounts,
      pal
    );

    cfo.fillRoundRect(ctx, 84, 250, W - 168, 944, 40, pal.cardBg, pal.cardEdge, 2);
    drawNineGridCells(ctx, cfo, pal, W, featured);

    cfo.drawFooterSeal(
      ctx,
      '77',
      '勋章',
      hideAmounts ? '已隐藏具体金额' : '个人留档版',
      0,
      pal
    );
  }

  function openPosterStudio({ mode = 'collection', item = null, initialHideAmounts = true } = {}) {
    const cfo = window.LedgerCfoGrowth;
    if (!cfo) {
      if (typeof notify === 'function') notify('海报渲染组件加载中，请稍后重试');
      return;
    }
    const overview = loadOverview();
    const items = overview.items || [];
    const totalCount = Number(overview.totalCount || items.length || FALLBACK_DEFS.length);
    const pinnedCode = resolvePinnedCode(overview);
    const defaultSingle = item
      || items.find(i => i.code === pinnedCode)
      || items.find(i => i.unlocked)
      || items[0];

    let curMode = 'collection';
    if (mode === 'single' && defaultSingle) curMode = 'single';
    else if (mode === 'highlight') curMode = 'highlight';
    let hideAmounts = initialHideAmounts !== false;

    const html = `
      <div class="t2-ms-poster-studio">
        <div class="t2-ms-poster-seg" role="tablist" aria-label="晒单版式">
          <button type="button" role="tab" data-ms-poster-mode="collection" aria-selected="${String(curMode === 'collection')}">典藏全览 ${totalCount}</button>
          <button type="button" role="tab" data-ms-poster-mode="highlight" aria-selected="${String(curMode === 'highlight')}">高光九宫 9</button>
          <button type="button" role="tab" data-ms-poster-mode="single" aria-selected="${String(curMode === 'single')}">单枚勋章</button>
        </div>
        <div class="t2-ms-poster-stage">
          <canvas id="cfo-poster-canvas" class="cfo-poster-canvas" width="${POSTER_W}" height="${POSTER_H}" aria-label="成就勋章分享图预览"></canvas>
        </div>
        <div class="t2-ms-poster-foot">
          <div class="t2-ms-poster-priv-group" role="group" aria-label="金额显示">
            <button type="button" data-poster-privacy="hide" aria-pressed="${String(hideAmounts)}">✓ 隐去金额</button>
            <button type="button" data-poster-privacy="show" aria-pressed="${String(!hideAmounts)}">含金额</button>
          </div>
          <div class="t2-ms-poster-btns">
            <button type="button" class="t2-ms-poster-sec" id="poster-save-album">存相册</button>
            <button type="button" class="t2-ms-cta-pill" id="poster-share-system">分享 ›</button>
          </div>
        </div>
      </div>
    `;

    showSheet('分享勋章', html, 't2-book-ms-poster');

    const canvas = el('cfo-poster-canvas');
    const repaint = () => {
      if (!canvas) return;
      if (curMode === 'single' && defaultSingle) {
        drawMilestonePosterCanvas(canvas, defaultSingle, hideAmounts);
      } else if (curMode === 'highlight') {
        drawHighlightPosterCanvas(canvas, overview, hideAmounts);
      } else {
        drawCollectionPosterCanvas(canvas, overview, hideAmounts);
      }
      document.querySelectorAll('[data-ms-poster-mode]').forEach(btn => {
        btn.setAttribute('aria-selected', String(btn.dataset.msPosterMode === curMode));
      });
      document.querySelectorAll('[data-poster-privacy]').forEach(btn => {
        const isHide = btn.dataset.posterPrivacy === 'hide';
        btn.setAttribute('aria-pressed', String(isHide === hideAmounts));
      });
    };

    repaint();

    document.querySelectorAll('[data-ms-poster-mode]').forEach(btn => {
      btn.onclick = () => {
        const nextMode = btn.dataset.msPosterMode || 'collection';
        if (nextMode === curMode) return;
        curMode = nextMode;
        repaint();
      };
    });

    document.querySelectorAll('[data-poster-privacy]').forEach(btn => {
      btn.onclick = () => {
        const nextHide = btn.dataset.posterPrivacy === 'hide';
        if (nextHide === hideAmounts) return;
        hideAmounts = nextHide;
        repaint();
      };
    });

    const exportAction = (exportMode) => {
      if (!canvas) return;
      let dataUrl;
      try {
        dataUrl = canvas.toDataURL('image/png');
      } catch (_) {
        if (typeof notify === 'function') notify('生成图片失败，请重试');
        return;
      }
      const b = bridge();
      if (!b?.exportPosterCard) {
        if (typeof notify === 'function') notify('请在 Android 应用中保存或分享');
        return;
      }
      const baseTag = curMode === 'single' && defaultSingle
        ? `milestone-${String(defaultSingle.code || '').toLowerCase()}`
        : curMode === 'highlight'
          ? 'milestone-highlights'
          : 'milestone-vault';
      try {
        const res = JSON.parse(b.exportPosterCard(JSON.stringify({
          mode: exportMode,
          tag: `${baseTag}-${hideAmounts ? 'safe' : 'full'}`,
          base64Png: dataUrl,
        })));
        if (!res?.ok) {
          if (typeof notify === 'function') notify(res?.error || '导出失败');
          return;
        }
        if (exportMode === 'save' && typeof notify === 'function') {
          notify('已保存至系统相册');
        }
      } catch (_) {
        if (typeof notify === 'function') notify('导出失败，请稍后重试');
      }
    };

    const saveBtn = el('poster-save-album');
    if (saveBtn) saveBtn.onclick = () => exportAction('save');
    const shareBtn = el('poster-share-system');
    if (shareBtn) shareBtn.onclick = () => exportAction('share');
  }

  function openPoster(item, opts = {}) {
    if (!item) {
      openPosterStudio({ mode: 'collection' });
      return;
    }
    openPosterStudio({
      mode: 'single',
      item,
      initialHideAmounts: opts.initialHideAmounts !== false,
    });
  }

  // ---------- Clean Minimalist Detail Drawer (Zero Chicken-Soup / Redundant Labels) ----------
  function openDetailSheet(code) {
    const overview = loadOverview();
    const item = (overview.items || []).find(i => i.code === code);
    if (!item) return;
    ui.selectedCode = code;
    ui.certHideAmounts = true;

    const pinnedCode = resolvePinnedCode(overview);
    let isPinned = Boolean(item.unlocked && item.code === pinnedCode);
    const tier2 = isTierTwoBadge(item);

    const badgeSvg = buildClayBadgeSvg(item.code, item.tone, Boolean(item.unlocked), 86, item.title, {
      groupKey: item.groupKey,
      tier: item.tier,
      progressPct: item.progressPct,
      showRing: !item.unlocked && item.progressPct > 0,
    });

    const rawSnap = item.snapshotSummary || cleanCondition(item.conditionText);
    const conciseCond = cleanCondition(item.conditionText);

    const metaTopRow = item.unlocked
      ? `
        <div class="t2-ms-cert-meta-row">
          <span class="t2-ms-pill is-neutral">${escapeText(formatDateDot(item.unlockedAt))} 点亮${tier2 ? ' · 进阶典藏' : ''}</span>
          <button type="button" class="t2-ms-pin-btn" id="t2-ms-pin-toggle" aria-pressed="${String(isPinned)}">${isPinned ? '★ 主展中' : '☆ 设为主展'}</button>
        </div>
      `
      : (tier2 ? `<div class="t2-ms-cert-meta-row"><span class="t2-ms-pill is-${escapeText(item.tone)}">★ 进阶典藏勋章</span></div>` : '');

    const centerStatusHtml = item.unlocked
      ? `<div class="t2-ms-cert-snap" id="t2-ms-cert-snap-line">${escapeText(rawSnap)}</div>`
      : `
        <div class="t2-ms-detail-progress">
          <div class="t2-ms-bar-track" aria-hidden="true"><div class="t2-ms-bar-fill" style="width:${Math.max(Number(item.progressPct || 0), 6)}%"></div></div>
          <span class="t2-ms-detail-progress-text">${escapeText(item.progressText || conciseCond)}</span>
        </div>
      `;

    const bottomBarHtml = item.unlocked
      ? `
        <div class="t2-ms-share-bar">
          <button type="button" class="t2-ms-priv-toggle" id="t2-ms-cert-privacy" role="switch" aria-checked="true">
            <span class="t2-ms-priv-box" aria-hidden="true">✓</span>
            <span class="t2-ms-priv-copy">
              <strong>隐藏具体金额</strong>
            </span>
          </button>
          <button type="button" class="t2-ms-cta-pill" id="t2-ms-sheet-primary">分享勋章 ›</button>
        </div>
      `
      : `
        <div class="t2-ms-share-bar">
          <span class="t2-ms-lock-bar-note">${escapeText(conciseCond)}</span>
          <button type="button" class="t2-ms-cta-pill" id="t2-ms-sheet-primary">${escapeText(item.actionLabel || '去完成')} ›</button>
        </div>
      `;

    const html = `
      <div class="t2-ms-sheet" id="t2-ms-cert-card">
        <div class="t2-ms-cert-stage tone-${escapeText(item.tone)}">
          ${metaTopRow}
          <div class="t2-ms-cert-pedestal">${badgeSvg}</div>
          <h3 class="t2-ms-detail-title">${escapeText(item.title)}</h3>
          ${centerStatusHtml}
        </div>
        ${bottomBarHtml}
      </div>
    `;

    showSheet('勋章详情', html, 't2-book-ms-detail');

    const pinBtn = el('t2-ms-pin-toggle');
    if (pinBtn) {
      pinBtn.onclick = () => {
        if (isPinned) return;
        isPinned = true;
        writeSavedPin(item.code);
        pinBtn.setAttribute('aria-pressed', 'true');
        pinBtn.textContent = '★ 主展中';
        if (window.LedgerHaptics?.light) window.LedgerHaptics.light();
        else try { bridge()?.triggerHaptic?.('light'); } catch (_) {}
        renderShelf();
        if (currentPageId() === 'milestones') renderPage();
        if (typeof notify === 'function') notify(`已设「${item.title}」为主展`);
      };
    }

    const privBtn = el('t2-ms-cert-privacy');
    if (privBtn) {
      privBtn.onclick = () => {
        ui.certHideAmounts = !ui.certHideAmounts;
        privBtn.setAttribute('aria-checked', String(ui.certHideAmounts));
      };
    }

    const primaryBtn = el('t2-ms-sheet-primary');
    if (primaryBtn) {
      primaryBtn.onclick = () => {
        if (item.unlocked) openPoster(item, { initialHideAmounts: ui.certHideAmounts });
        else navigateAction(item.actionTarget);
      };
    }
  }

  // ---------- Non-Blocking Top Unlock Capsule Nudge ----------
  function hideNudgeHost(host) {
    if (!host) return;
    if (typeof host.hidePopover === 'function') {
      try {
        if (host.matches(':popover-open')) host.hidePopover();
      } catch (_) {}
    }
    host.hidden = true;
    host.innerHTML = '';
    if (host.parentNode !== document.body) {
      document.body.appendChild(host);
    }
  }

  function showHostOnTop(host, openDialog) {
    const mountParent = openDialog || document.body;
    if (host.parentNode !== mountParent) {
      mountParent.appendChild(host);
    }
    if (typeof host.showPopover === 'function') {
      try {
        host.showPopover();
      } catch (_) {}
    }
    if (openDialog && openDialog.tagName === 'DIALOG') {
      openDialog.addEventListener('close', () => {
        if (!ui.nudgeShowing || host.hidden || host.parentNode !== openDialog) return;
        document.body.appendChild(host);
        if (typeof host.showPopover === 'function') {
          try {
            host.showPopover();
          } catch (_) {}
        }
      }, { once: true });
    }
  }

  function ensureNudgeHost() {
    let host = el('milestone-nudge');
    if (!host) {
      host = document.createElement('div');
      host.id = 'milestone-nudge';
      host.className = 't2-ms-nudge-host';
      host.hidden = true;
      host.setAttribute('role', 'status');
      host.setAttribute('aria-live', 'polite');
      if ('popover' in HTMLElement.prototype && typeof host.showPopover === 'function') {
        host.setAttribute('popover', 'manual');
      }
      document.body.appendChild(host);
    }
    return host;
  }

  function showNextNudge() {
    clearTimeout(ui.nudgeTimer);
    const next = ui.nudgeQueue.shift();
    const host = ensureNudgeHost();
    if (!next) {
      ui.nudgeShowing = false;
      hideNudgeHost(host);
      return;
    }
    ui.nudgeShowing = true;
    const def = FALLBACK_DEFS.find(d => d.code === next.code);
    const badgeHtml = buildClayBadgeSvg(next.code, next.tone || def?.tone || 'mint', true, 34, '', {
      groupKey: def?.groupKey || 'companionship',
      tier: next.tier || def?.tier || 1,
    });
    const subLine = next.safeSummary || next.snapshotSummary || '';
    hideNudgeHost(host);
    const openDialog = document.querySelector('dialog[open]');
    host.hidden = false;
    host.innerHTML = `
      <button type="button" class="t2-ms-nudge-pill" id="t2-ms-nudge-btn">
        <span class="t2-ms-nudge-left">
          ${badgeHtml}
          <span class="t2-ms-nudge-copy">
            <strong>点亮「${escapeText(next.title || '成就勋章')}」</strong>
            ${subLine ? `<span>${escapeText(subLine)}</span>` : ''}
          </span>
        </span>
        <span class="t2-ms-nudge-tag">查看 ›</span>
      </button>
    `;
    showHostOnTop(host, openDialog);
    const btn = el('t2-ms-nudge-btn');
    if (btn) {
      btn.onclick = () => {
        clearTimeout(ui.nudgeTimer);
        ui.nudgeShowing = false;
        hideNudgeHost(host);
        openDetailSheet(next.code);
      };
    }
    ui.nudgeTimer = setTimeout(() => showNextNudge(), 4800);
  }

  function presentNewlyUnlocked(items) {
    if (!Array.isArray(items) || !items.length) return;
    if (!isThemeTwoActive()) {
      renderShelf();
      return;
    }
    let added = false;
    for (const item of items) {
      if (!item?.code) continue;
      if (!ui.nudgeQueue.some(q => q.code === item.code)) {
        ui.nudgeQueue.push(item);
        added = true;
      }
    }
    ui.overview = null;
    loadOverview();
    renderShelf();
    if (currentPageId() === 'milestones') renderPage();
    if (added) {
      if (window.LedgerHaptics?.confirm) window.LedgerHaptics.confirm();
      else try { bridge()?.triggerHaptic?.('confirm'); } catch (_) {}
      if (!ui.nudgeShowing) showNextNudge();
    }
  }

  function evaluateQuietly() {
    const b = bridge();
    if (!b?.evaluateMilestones) {
      renderShelf();
      return;
    }
    try {
      const res = JSON.parse(b.evaluateMilestones());
      if (res?.ok) {
        if (res.overview?.ok) ui.overview = res.overview;
        renderShelf();
        if (currentPageId() === 'milestones') renderPage();
        if (Array.isArray(res.newlyUnlocked) && res.newlyUnlocked.length) {
          presentNewlyUnlocked(res.newlyUnlocked);
        }
      }
    } catch (_) {}
  }

  function scheduleEvaluate() {
    clearTimeout(ui.evalTimer);
    ui.evalTimer = setTimeout(evaluateQuietly, 260);
  }

  function bindEvents() {
    const backBtn = el('ms-back-btn');
    if (backBtn && !backBtn.dataset.msBound) {
      backBtn.dataset.msBound = '1';
      backBtn.onclick = () => back();
    }
    const posterBtn = el('ms-poster-hub-btn');
    if (posterBtn && !posterBtn.dataset.msBound) {
      posterBtn.dataset.msBound = '1';
      posterBtn.onclick = () => openPosterStudio({ mode: 'collection' });
    }
  }

  function open(returnTo) {
    bindEvents();
    const cur = currentPageId();
    ui.returnPage = returnTo || (cur && cur !== 'milestones' ? cur : 'settings');
    ui.activeFilter = 'all';
    ui.overview = null;
    evaluateQuietly();
    renderPage();
    go('milestones');
    requestAnimationFrame(() => el('ms-title')?.focus({ preventScroll: true }));
    if (typeof remember === 'function') remember();
  }

  function refresh() {
    bindEvents();
    ui.overview = null;
    loadOverview();
    renderShelf();
    if (currentPageId() === 'milestones') renderPage();
  }

  function back() {
    const target = ui.returnPage || 'settings';
    go(target);
    return true;
  }

  function state() {
    return {
      returnPage: ui.returnPage || 'settings',
      activeFilter: ui.activeFilter || 'all',
    };
  }

  function restore(saved) {
    bindEvents();
    ui.returnPage = saved?.returnPage || 'settings';
    ui.activeFilter = saved?.activeFilter || 'all';
    ui.overview = null;
    loadOverview();
    renderPage();
    go('milestones', null, false);
  }

  if (window.LedgerLifecycle?.on) {
    window.LedgerLifecycle.on('refresh', scheduleEvaluate);
  }
  queueMicrotask(() => {
    bindEvents();
    renderShelf();
    setTimeout(evaluateQuietly, 450);
  });

  return {
    open,
    back,
    refresh,
    renderShelf,
    openDetailSheet,
    openPoster,
    openPosterStudio,
    presentNewlyUnlocked,
    evaluateQuietly,
    state,
    restore,
    _drawPosterCanvasForTest: drawMilestonePosterCanvas,
    _drawCollectionPosterForTest: drawCollectionPosterCanvas,
    _drawHighlightPosterForTest: drawHighlightPosterCanvas,
  };
})();
