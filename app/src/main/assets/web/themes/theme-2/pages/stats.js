'use strict';

const ThemeTwoStats = (() => {
 const names = { expense: '支出', income: '收入', all: '收支合计' };
 const types = ['expense', 'income'];
 const paletteSize = 8;
 const detailPageSize = 40;
 const DENOISE_STORAGE_KEY = 'ledger.stats.denoise.v1';
 const DENOISE_OPTIONS = [
  { mode: 'THRESHOLD_500', short: '≥¥500', cents: 50000, title: '单笔 ≥ ¥500 或不计预算', desc: '适合梳理日常餐食饮品高频开支' },
  { mode: 'THRESHOLD_1000', short: '≥¥1,000', cents: 100000, title: '单笔 ≥ ¥1,000 或不计预算', badge: '推荐', desc: '隐藏房租与数码大件，还原日常节奏' },
  { mode: 'THRESHOLD_2000', short: '≥¥2,000', cents: 200000, title: '单笔 ≥ ¥2,000 或不计预算', desc: '仅隐藏机酒医疗等大额一次性开支' },
  { mode: 'BUDGET_EXCLUDED_ONLY', short: '仅不计预算', cents: null, title: '仅剔除「不计入预算」账单', desc: '仅隐藏手动关闭「计入预算」的记录' },
 ];
 const DENOISE_BY_MODE = new Map(DENOISE_OPTIONS.map(o => [o.mode, o]));

 const GENERIC_MERCHANTS = new Set([
  '', '未知', '其他', '未知商户', '未知商家', '未填写商户', '未填写商家',
  '商家', '商户', '收款方', '付款方', '微信支付', '支付宝',
  '支付宝支出', '支付宝收入', '微信支出', '微信收入', '淘宝支出',
  '支出记账', '收入记账', '微信用户', '用户', '未命名商户',
 ]);

 let year = '', scope = '', monthCache = new Map(), periodCache = new Map(), activeRead = null, drawRevision = 0, painted = null;
 let layoutEffects = [];
 let rankDimension = 'category'; // category | tag | merchant
 let merchantSort = 'amount'; // amount | count
 let expandedCategories = new Set();
 let scrubMonthIdx = -1;
 let currentView = null, currentType = 'expense', currentToday = '';

 function loadDenoiseState() {
  try {
   const raw = localStorage.getItem(DENOISE_STORAGE_KEY);
   if (!raw) return { enabled: false, mode: 'THRESHOLD_1000' };
   const parsed = JSON.parse(raw);
   const mode = DENOISE_BY_MODE.has(parsed?.mode) ? parsed.mode : 'THRESHOLD_1000';
   return { enabled: Boolean(parsed?.enabled), mode };
  } catch (_) {
   return { enabled: false, mode: 'THRESHOLD_1000' };
  }
 }

 let denoiseState = loadDenoiseState();

 function saveDenoiseState() {
  try {
   localStorage.setItem(DENOISE_STORAGE_KEY, JSON.stringify({ enabled: denoiseState.enabled, mode: denoiseState.mode }));
  } catch (_) {}
 }

 const effectiveDenoiseMode = type => (type === 'income' || !denoiseState.enabled ? 'OFF' : denoiseState.mode);
 const selectedPeriod = () => year || month;
 const isYear = period => period.length === 4;
 const monthNumber = period => Number(period.slice(-2));
 const labelFor = period => isYear(period) ? period + '年' : period.slice(0, 4) + '年' + monthNumber(period) + '月';
 const summaryOf = ({ month: m, totals, categories }) => ({ month: m, totals, categories });
 const amountFor = (totals, type) => type === 'all' ? (totals?.expense || 0) + (totals?.income || 0) : (totals?.[type] || 0);
 const countFor = (totals, type) => type === 'all' ? (totals?.expenseCount || 0) + (totals?.incomeCount || 0) : (totals?.[type + 'Count'] || 0);
 const yieldToPage = () => new Promise(resolve => setTimeout(resolve, 0));

 function periodsFor(period) {
  if (isYear(period)) return Array.from({ length: 12 }, (_, i) => period + '-' + String(i + 1).padStart(2, '0'));
  const [y, m] = period.split('-').map(Number);
  return Array.from({ length: 6 }, (_, i) => localMonth(new Date(y, m - 6 + i, 1).getTime()))
   .filter(value => value >= '2000-01');
 }

 function prevPeriodFor(period) {
  if (isYear(period)) return String(Number(period) - 1);
  const [y, m] = period.split('-').map(Number);
  return localMonth(new Date(y, m - 2, 1).getTime());
 }

 function extractTagsFallback(note) {
  if (!note) return [];
  const tags = [];
  const seen = new Set();
  const re = /(?:^|[\s,，;；/、(\[【])#([^\s#,，;；)\]】]{1,24})/g;
  let m;
  while ((m = re.exec(String(note))) !== null) {
   const t = m[1].trim();
   if (t && !seen.has(t.toLowerCase())) {
    seen.add(t.toLowerCase());
    tags.push(t);
   }
  }
  return tags;
 }

 function normalizeMerchantFallback(raw) {
  let cur = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!cur) return '';
  const prefixes = ['美团外卖', '美团团购', '美团买菜', '美团闪购', '美团', '饿了么星选', '饿了么', '淘宝闪购', '淘宝', '京东到家', '京东', '支付宝', '微信支付', '大众点评', '抖音'];
  for (let pass = 0; pass < 2; pass++) {
   const hit = prefixes.find(p => cur.startsWith(p) && cur.length > p.length && /[-—–·•:：|/\s]/.test(cur[p.length]));
   if (!hit) break;
   const rest = cur.slice(hit.length).replace(/^[-—–·•:：|/\s]+/, '').trim();
   if (rest.length >= 2) cur = rest;
   else break;
  }
  cur = cur.replace(/\s*(?:\(([^()]{1,32})\)|（([^（）]{1,32})）)\s*$/, (_, g1, g2) => {
   const inner = (g1 || g2 || '').trim();
   return /(?:店|分店|支行|餐厅|校区|广场|大厦|中心|路|街|号|站)/.test(inner) ? '' : _;
  }).trim();
  const lower = cur.toLowerCase();
  if (lower.startsWith('luckin') || cur.startsWith('瑞幸')) return '瑞幸咖啡';
  if (lower.startsWith('starbucks') || cur.startsWith('星巴克')) return '星巴克';
  return cur;
 }

 function isDenoiseHitFallback(row, denoiseMode) {
  if (!row || row.direction !== 'EXPENSE' || denoiseMode === 'OFF') return false;
  const opt = DENOISE_BY_MODE.get(denoiseMode);
  if (!opt) return false;
  if (row.excludeFromBudget) return true;
  return opt.cents !== null && Number(row.amountCents || 0) >= opt.cents;
 }

 function isEligibleRecordFallback(r) {
  if (!r || r.state !== 'POSTED') return false;
  if (r.deleted) return false;
  if (r.isAaSettlement) return false;
  if (r.direction === 'EXPENSE' && r.reimburseStatus === 'REIMBURSED') return false;
  if (r.direction === 'INCOME' && r.reimburseOffsetBatchUid) return false;
  return Number(r.amountCents || 0) > 0;
 }

 function computeFallbackFromRecords(period, months, denoiseMode, bookUid) {
  const pool = Array.isArray(window.records) ? window.records : null;
  if (!pool) return null;
  const prevPeriod = prevPeriodFor(period);
  const inPeriod = (r, p) => localMonth(r.occurredAt) === p || (p.length === 4 && localMonth(r.occurredAt).startsWith(p + '-'));
  const sameBook = r => (r.bookUid || null) === (bookUid || null);
  const eligible = pool.filter(r => sameBook(r) && isEligibleRecordFallback(r));

  let hiddenExpenseCount = 0;
  let hiddenExpenseCents = 0;
  const monthMap = new Map(months.map(m => [m, { month: m, totals: { expense: 0, income: 0, expenseCount: 0, incomeCount: 0 } }]));
  const periodTotals = { expense: 0, income: 0, expenseCount: 0, incomeCount: 0 };
  const prevTotals = { expense: 0, income: 0, expenseCount: 0, incomeCount: 0 };

  const catCur = { expense: new Map(), income: new Map() };
  const catPrev = { expense: new Map(), income: new Map() };
  const catMerDelta = { expense: new Map(), income: new Map() };
  const tagMap = { expense: new Map(), income: new Map(), all: new Map() };
  const merMap = { expense: new Map(), income: new Map() };

  for (const r of eligible) {
   const rMonth = localMonth(r.occurredAt);
   const dir = (r.direction || 'EXPENSE').toLowerCase();
   if (dir !== 'expense' && dir !== 'income') continue;
   const amt = Number(r.amountCents || 0);
   const excluded = isDenoiseHitFallback(r, denoiseMode);
   const inCur = isYear(period) ? rMonth.startsWith(period + '-') : rMonth === period;
   const inPrev = isYear(prevPeriod) ? rMonth.startsWith(prevPeriod + '-') : rMonth === prevPeriod;

   if (inCur && excluded) {
    hiddenExpenseCount += 1;
    hiddenExpenseCents += amt;
   }
   if (excluded) continue;

   if (monthMap.has(rMonth)) {
    const mp = monthMap.get(rMonth).totals;
    mp[dir] += amt;
    mp[dir + 'Count'] += 1;
   }

   if (inCur) {
    periodTotals[dir] += amt;
    periodTotals[dir + 'Count'] += 1;
    const cat = String(r.category || '其他').trim() || '其他';
    const rawSub = String(r.subCategory || '').trim();
    const cEntry = catCur[dir].get(cat) || { name: cat, amount: 0, count: 0, months: new Set(), subMap: new Map() };
    cEntry.amount += amt;
    cEntry.count += 1;
    cEntry.months.add(rMonth);
    const sEntry = cEntry.subMap.get(rawSub) || { rawName: rawSub, amountCents: 0, count: 0 };
    sEntry.amountCents += amt;
    sEntry.count += 1;
    cEntry.subMap.set(rawSub, sEntry);
    catCur[dir].set(cat, cEntry);

    const normMer = normalizeMerchantFallback(r.merchant || '');
    if (normMer && !GENERIC_MERCHANTS.has(normMer)) {
     const cm = catMerDelta[dir].get(cat) || new Map();
     cm.set(normMer, (cm.get(normMer) || 0) + amt);
     catMerDelta[dir].set(cat, cm);

     const mKey = normMer.toLowerCase();
     const mItem = merMap[dir].get(mKey) || {
      brandKey: mKey, merchantName: normMer, category: cat,
      amountCents: 0, count: 0, rawNames: new Set(), catAmts: new Map(),
     };
     mItem.amountCents += amt;
     mItem.count += 1;
     if (r.merchant) mItem.rawNames.add(String(r.merchant).trim());
     mItem.catAmts.set(cat, (mItem.catAmts.get(cat) || 0) + amt);
     merMap[dir].set(mKey, mItem);
    }

    for (const tag of extractTagsFallback(r.note)) {
     for (const bucket of [dir, 'all']) {
      const tItem = tagMap[bucket].get(tag) || { tag, amountCents: 0, count: 0, categories: new Set() };
      tItem.amountCents += amt;
      tItem.count += 1;
      tItem.categories.add(cat);
      tagMap[bucket].set(tag, tItem);
     }
    }
   } else if (inPrev) {
    prevTotals[dir] += amt;
    prevTotals[dir + 'Count'] += 1;
    const cat = String(r.category || '其他').trim() || '其他';
    catPrev[dir].set(cat, (catPrev[dir].get(cat) || 0) + amt);
    const normMer = normalizeMerchantFallback(r.merchant || '');
    if (normMer && !GENERIC_MERCHANTS.has(normMer)) {
     const cm = catMerDelta[dir].get(cat) || new Map();
     cm.set(normMer, (cm.get(normMer) || 0) - amt);
     catMerDelta[dir].set(cat, cm);
    }
   }
  }

  const buildCategories = dir => {
   const dirTotal = periodTotals[dir] || 0;
   const prevName = isYear(period) ? '上年' : '上月';
   const list = [...catCur[dir].values()].map(item => {
    const prevAmount = catPrev[dir].get(item.name) || 0;
    const deltaCents = item.amount - prevAmount;
    const deltaPct = prevAmount > 0 ? Math.round((deltaCents * 100) / prevAmount) : null;
    let attribution = null;
    if (dir === 'expense' && deltaCents >= 10000 && deltaPct !== null && deltaPct >= 20) {
     const contributors = [...(catMerDelta[dir].get(item.name)?.entries() || [])]
      .filter(([, d]) => d > 0)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'))
      .slice(0, 2)
      .map(([n]) => n);
     const yuan = Math.round(deltaCents / 100).toLocaleString('en-US');
     const suffix = contributors.length ? ` · 主要来自${contributors.join('、')}` : '';
     attribution = {
      deltaCents,
      deltaPct,
      topMerchants: contributors,
      summaryText: `较${prevName} +¥${yuan} (+${deltaPct}%)${suffix}`,
     };
    }
    const hasSubcategories = [...item.subMap.keys()].some(Boolean);
    const subcategories = hasSubcategories
     ? [...item.subMap.values()].map(s => ({
      name: s.rawName || '未细分',
      rawName: s.rawName,
      isDirectParent: !s.rawName,
      amountCents: s.amountCents,
      count: s.count,
      sharePct: item.amount > 0 ? Math.round((s.amountCents * 1000) / item.amount) / 10 : 0,
     })).sort((a, b) => b.amountCents - a.amountCents || b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'))
     : [];
    return {
     name: item.name,
     amount: item.amount,
     count: item.count,
     sharePct: dirTotal > 0 ? Math.round((item.amount * 1000) / dirTotal) / 10 : 0,
     prevAmountCents: prevAmount,
     deltaCents,
     deltaPct,
     attribution,
     subcategories,
     months: [...item.months].sort(),
    };
   }).sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'zh-CN'));
   return list;
  };

  const buildTags = (bucket, denom) => [...tagMap[bucket].values()].map(t => ({
   tag: t.tag,
   amountCents: t.amountCents,
   count: t.count,
   categoryCount: t.categories.size,
   sharePct: denom > 0 ? Math.round((t.amountCents * 1000) / denom) / 10 : 0,
  })).sort((a, b) => b.amountCents - a.amountCents || b.count - a.count || a.tag.localeCompare(b.tag, 'zh-CN'));

  const buildMerchants = dir => {
   const denom = periodTotals[dir] || 0;
   return [...merMap[dir].values()].map(m => {
    let primaryCat = m.category;
    let bestCatAmt = -1;
    for (const [c, a] of m.catAmts.entries()) {
     if (a > bestCatAmt) { bestCatAmt = a; primaryCat = c; }
    }
    const avgCents = m.count > 0 ? Math.round(m.amountCents / m.count) : 0;
    return {
     brandKey: m.brandKey,
     merchantName: m.merchantName,
     category: primaryCat,
     amountCents: m.amountCents,
     count: m.count,
     avgCents,
     sharePct: denom > 0 ? Math.round((m.amountCents * 1000) / denom) / 10 : 0,
     isLatteFactor: dir === 'expense' && m.count >= 5 && avgCents <= 4500,
     variantCount: Math.max(1, m.rawNames.size),
    };
   }).sort((a, b) => b.amountCents - a.amountCents || b.count - a.count || a.merchantName.localeCompare(b.merchantName, 'zh-CN'));
  };

  const expense = buildCategories('expense');
  const income = buildCategories('income');
  const categories = {
   expense: new Map(expense.map(c => [c.name, c])),
   income: new Map(income.map(c => [c.name, c])),
  };

  return {
   period,
   isAnnual: isYear(period),
   denoise: { mode: denoiseMode, hiddenExpenseCount, hiddenExpenseCents },
   months: months.map(m => monthMap.get(m)),
   totals: periodTotals,
   previousTotals: prevTotals,
   categories,
   expense,
   income,
   tags: {
    expense: buildTags('expense', periodTotals.expense),
    income: buildTags('income', periodTotals.income),
    all: buildTags('all', periodTotals.expense + periodTotals.income),
   },
   merchants: {
    expense: buildMerchants('expense'),
    income: buildMerchants('income'),
   },
  };
 }

 function aggregate(period, months) {
  const totals = { expense: 0, income: 0, expenseCount: 0, incomeCount: 0 };
  const categories = { expense: new Map(), income: new Map() };
  for (const entry of isYear(period) ? months : months.slice(-1)) {
   for (const type of types) {
    totals[type] += entry.totals[type];
    totals[type + 'Count'] += entry.totals[type + 'Count'];
   }
   for (const row of entry.categories || []) {
    const byName = categories[row.direction.toLowerCase()];
    if (!byName.has(row.name)) byName.set(row.name, { name: row.name, amount: 0, count: 0, attribution: null, months: [] });
    const group = byName.get(row.name);
    group.amount += row.amount;
    group.count += row.count;
    group.months.push(entry.month);
   }
  }
  const ranked = type => [...categories[type].values()].sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'zh-CN'));
  return {
   period,
   isAnnual: isYear(period),
   denoise: { mode: 'OFF', hiddenExpenseCount: 0, hiddenExpenseCents: 0 },
   months,
   totals,
   previousTotals: { expense: 0, income: 0, expenseCount: 0, incomeCount: 0 },
   categories,
   expense: ranked('expense'),
   income: ranked('income'),
   tags: { expense: [], income: [], all: [] },
   merchants: { expense: [], income: [] },
  };
 }

 function normalizeNativeInsights(res) {
  const period = res.period;
  const activeMonths = periodsFor(period);
  const mapCats = (arr, dir) => (Array.isArray(arr) ? arr : []).map(c => ({
   name: c.name,
   amount: Number(c.amountCents || 0),
   count: Number(c.count || 0),
   sharePct: Number(c.sharePct || 0),
   prevAmountCents: Number(c.prevAmountCents || 0),
   deltaCents: Number(c.deltaCents || 0),
   deltaPct: c.deltaPct == null ? null : Number(c.deltaPct),
   attribution: c.attribution || null,
   subcategories: Array.isArray(c.subcategories) ? c.subcategories : [],
   months: activeMonths,
   direction: dir,
  }));
  const expense = mapCats(res.categories?.expense, 'expense');
  const income = mapCats(res.categories?.income, 'income');
  const categories = {
   expense: new Map(expense.map(c => [c.name, c])),
   income: new Map(income.map(c => [c.name, c])),
  };
  return {
   period,
   isAnnual: Boolean(res.isAnnual),
   denoise: res.denoise || { mode: 'OFF', hiddenExpenseCount: 0, hiddenExpenseCents: 0 },
   months: (Array.isArray(res.months) ? res.months : []).map(m => ({
    month: m.month,
    totals: {
     expense: Number(m.expenseCents || 0),
     income: Number(m.incomeCents || 0),
     expenseCount: Number(m.expenseCount || 0),
     incomeCount: Number(m.incomeCount || 0),
    },
   })),
   totals: {
    expense: Number(res.totals?.expense || 0),
    income: Number(res.totals?.income || 0),
    expenseCount: Number(res.totals?.expenseCount || 0),
    incomeCount: Number(res.totals?.incomeCount || 0),
   },
   previousTotals: {
    expense: Number(res.previousTotals?.expense || 0),
    income: Number(res.previousTotals?.income || 0),
    expenseCount: Number(res.previousTotals?.expenseCount || 0),
    incomeCount: Number(res.previousTotals?.incomeCount || 0),
   },
   categories,
   expense,
   income,
   tags: {
    expense: Array.isArray(res.tags?.expense) ? res.tags.expense : [],
    income: Array.isArray(res.tags?.income) ? res.tags.income : [],
    all: Array.isArray(res.tags?.all) ? res.tags.all : [],
   },
   merchants: {
    expense: Array.isArray(res.merchants?.expense) ? res.merchants.expense : [],
    income: Array.isArray(res.merchants?.income) ? res.merchants.income : [],
   },
  };
 }

 function readPeriod(denoiseMode = effectiveDenoiseMode(statsType)) {
  const base = ledgerView?.summary;
  if (statsSnapshotError || base?.month !== month) throw new Error(statsSnapshotError || '未读取到本月账本');
  const period = selectedPeriod(), book = base.plans.book, revision = dataRevision;
  const key = JSON.stringify([book, revision]);
  if (scope !== key) {
   scope = key;
   monthCache = new Map();
   periodCache = new Map();
   activeRead = null;
  }
  const cacheKey = `${period}|${denoiseMode}`;
  if (periodCache.has(cacheKey)) {
   return { period, key, denoiseMode, ready: periodCache.get(cacheKey), promise: null };
  }
  if (activeRead?.period === period && activeRead?.denoiseMode === denoiseMode) return activeRead;
  const months = periodsFor(period), cache = monthCache;
  cache.set(base.month, summaryOf(base));
  const request = { period, key, denoiseMode, ready: null, promise: null };
  activeRead = request;
  request.promise = (async () => {
   if (typeof native?.statsInsights === 'function') {
    await yieldToPage();
    if (page !== 'stats' || activeRead !== request || dataRevision !== revision) throw new Error('账本已更新，请重试');
    const response = JSON.parse(native.statsInsights(JSON.stringify({ period, denoiseMode })));
    if (!response?.ok) throw new Error(response?.error || '统计读取失败');
    if (String(response.dataRevision ?? '') !== String(revision) || response.book !== book || response.period !== period) {
     throw new Error('账本已更新，请重试');
    }
    const view = normalizeNativeInsights(response);
    periodCache.set(cacheKey, view);
    return request.ready = view;
   }

   for (const value of months) {
    if (cache.has(value)) continue;
    await yieldToPage();
    if (page !== 'stats' || activeRead !== request || dataRevision !== revision) throw new Error('账本已更新，请重试');
    const response = JSON.parse(native.snapshotFirst(value, '', 'INCOME', '', ''));
    if (!response.ok) throw new Error(response.error);
    const summary = response.ledgerView.summary;
    if (String(response.dataRevision ?? '') !== String(revision) || summary.plans.book !== book || summary.month !== value) {
     throw new Error('账本已更新，请重试');
    }
    cache.set(value, summaryOf(summary));
   }
   const recordFallback = computeFallbackFromRecords(period, months, denoiseMode, base.activeBookUid ?? null);
   const view = recordFallback || aggregate(period, months.map(value => cache.get(value)));
   periodCache.set(cacheKey, view);
   return request.ready = view;
  })().catch(error => {
   if (activeRead === request) activeRead = null;
   throw error;
  });
  return request;
 }

 const loadingHtml = '<p class="sheet-copy" role="status">读取中…</p>';
 const errorHtml = error => LedgerThemes.component('app-stats-read-failure', { escapeText, error: error.message });
 function showStatus(html) {
  const data = $('stats-data'), status = $('stats-status');
  const holdCards = html === loadingHtml && !data.hidden;
  data.hidden = Boolean(html) && !holdCards;
  data.inert = holdCards;
  data.toggleAttribute('data-pending', holdCards);
  status.toggleAttribute('data-over-cards', holdCards);
  status.hidden = !html;
  if (status.innerHTML !== html) status.innerHTML = html;
 }

 function stopLayoutMotion() {
  for (const effect of layoutEffects) effect.cancel();
  layoutEffects = [];
 }

 function moveCardBoundary(oldTop) {
  const screen = $('stats'), overview = screen.querySelector('.stats-overview');
  const ranking = screen.querySelector('.stats-ranking');
  const shift = oldTop - ranking.getBoundingClientRect().top - screen.scrollTop;
  if (Math.abs(shift) < 1) return;
  const { height } = overview.getBoundingClientRect();
  const timing = {
   duration: parseFloat(getComputedStyle(screen).getPropertyValue('--stats-switch-ms')),
   easing: revealTiming.easing,
  };
  layoutEffects = [
   overview.animate([{ transform: `scaleY(${(height + shift) / height})` }, { transform: 'scaleY(1)' }],
    { ...timing, pseudoElement: '::before' }),
   ranking.animate([{ transform: `translateY(${shift}px)` }, { transform: 'translateY(0)' }], timing),
  ];
  if (shift < 0) {
   const viewport = overview.querySelector('.stats-overview-window');
   const ink = viewport.firstElementChild;
   const translate = from => [{ transform: `translateY(${from}px)` }, { transform: 'translateY(0)' }];
   layoutEffects.push(viewport.animate(translate(shift), timing), ink.animate(translate(-shift), timing));
  }
 }

 function comparisonText(view, type, today, activeIdx) {
  const annual = isYear(view.period);
  if (activeIdx >= 0 && view.months[activeIdx]) {
   if (activeIdx === 0) return '当期起始月份';
   const prev = view.months[activeIdx - 1];
   const curAmt = amountFor(view.months[activeIdx].totals, type);
   const prevAmt = amountFor(prev.totals, type);
   if (prevAmt <= 0) return curAmt > 0 ? '较上月 新增发生' : '较上月 持平';
   const pct = Math.round(((curAmt - prevAmt) * 100) / prevAmt);
   return `${type === 'all' ? '合计' : ''}较上月 ${pct > 0 ? '+' : ''}${pct}%`;
  }
  const previous = view.months.at(-2);
  const baseline = annual || view.period > today || !previous ? 0 : amountFor(previous.totals, type);
  if (!baseline) {
   const prevTotalAmt = amountFor(view.previousTotals, type);
   if (annual && prevTotalAmt > 0) {
    const pct = Math.round(((amountFor(view.totals, type) - prevTotalAmt) * 100) / prevTotalAmt);
    return `${type === 'all' ? '合计' : ''}较上年 ${pct > 0 ? '+' : ''}${pct}%`;
   }
   return '';
  }
  const change = Math.round((100 * (amountFor(view.totals, type) - baseline)) / baseline);
  return `${type === 'all' ? '合计' : ''}较上月 ${change > 0 ? '+' : ''}${change}%`;
 }

 function paintOverviewReadout(view, type, today, activeIdx) {
  const entry = activeIdx >= 0 ? view.months[activeIdx] : null;
  const activeTotals = entry ? entry.totals : view.totals;
  const unit = entry
   ? labelFor(entry.month)
   : isYear(view.period)
    ? labelFor(view.period)
    : monthNumber(view.period) + '月';
  const text = comparisonText(view, type, today, activeIdx);
  const labelText = `${unit}${type === 'all' ? names.all : '总' + names[type]} · 共 ${countFor(activeTotals, type)} 笔`;
  $('stats-label').innerHTML = `<span class="stats-label-text">${escapeText(labelText)}</span>${text ? `<span class="stats-readout-delta">${escapeText(text)}</span>` : ''}`;
  const formattedAmt = money(amountFor(activeTotals, type));
  const dotIdx = formattedAmt.indexOf('.');
  const intPart = dotIdx >= 0 ? formattedAmt.slice(0, dotIdx) : formattedAmt;
  const decPart = dotIdx >= 0 ? formattedAmt.slice(dotIdx) : '';
  $('stats-total').innerHTML = `<span class="stats-total-sym">¥</span><span class="stats-total-int">${escapeText(intPart)}</span>${decPart ? `<span class="stats-total-dec">${escapeText(decPart)}</span>` : ''}`;
  $('stats-pair').hidden = type !== 'all';
  $('stats-pair').innerHTML = type === 'all'
   ? types.map(key => `<span data-series="${key}">${names[key]} <b>¥${money(activeTotals[key] || 0)}</b></span>`).join('')
   : '';
  const compEl = $('stats-trend')?.querySelector('.stats-comparison');
  if (compEl) {
   compEl.textContent = text;
   compEl.hidden = !text;
  }
 }

 function paintDonut(view, type, categoryType, activeIdx) {
  const dir = names[categoryType];
  const ring = $('stats-ring');
  const caption = $('stats-ring-caption');
  if (!ring || !caption) return;
  const entry = activeIdx >= 0 ? view.months[activeIdx] : null;
  const isBaseScope = !entry || entry.month === view.period;
  ring.classList.toggle('is-scrubbed', !isBaseScope);

  let total = view.totals[categoryType] || 0;
  let groups = view[categoryType] || [];
  let captionHtml = `<b>${groups.length} 类</b><small>一级大类</small>`;

  if (!isBaseScope) {
   const mLabel = monthNumber(entry.month) + '月';
   const cached = effectiveDenoiseMode(type) === 'OFF' ? monthCache.get(entry.month) : null;
   if (cached && Array.isArray(cached[categoryType]) && cached.totals?.[categoryType] != null) {
    total = cached.totals[categoryType] || 0;
    groups = cached[categoryType] || [];
    captionHtml = `<b>${groups.length} 类</b><small>${mLabel}</small>`;
   } else {
    const scrubAmt = amountFor(entry.totals, categoryType);
    const scrubCnt = countFor(entry.totals, categoryType);
    if (scrubAmt <= 0) {
     ring.style.removeProperty('--stats-ring-fill');
     caption.innerHTML = `<b>0 类</b><small>${mLabel}</small>`;
     return;
    }
    const toneIdx = categoryType === 'income' ? 1 : 0;
    ring.style.setProperty('--stats-ring-fill', `conic-gradient(rgb(var(--stats-tone-${toneIdx}) / .72) 0% 100%)`);
    caption.innerHTML = `<b>${scrubCnt} 笔</b><small>${mLabel}${dir}</small>`;
    return;
   }
  }

  caption.innerHTML = captionHtml;
  const activeGroups = groups.filter(g => total > 0 && g.amount > 0);
  const gapDeg = activeGroups.length > 1 ? 1.6 : 0;
  let degSum = 0;
  const slices = activeGroups.map((group, i) => {
   const span = (360 * group.amount) / total;
   const start = degSum;
   degSum += span;
   const colorEnd = gapDeg > 0 && span > gapDeg * 1.6 ? (degSum - gapDeg) : degSum;
   return gapDeg > 0 && colorEnd < degSum
    ? `rgb(var(--stats-tone-${i % paletteSize})) ${start.toFixed(2)}deg ${colorEnd.toFixed(2)}deg, var(--t2-canvas-base) ${colorEnd.toFixed(2)}deg ${degSum.toFixed(2)}deg`
    : `rgb(var(--stats-tone-${i % paletteSize})) ${start.toFixed(2)}deg ${degSum.toFixed(2)}deg`;
  });
  if (slices.length) ring.style.setProperty('--stats-ring-fill', 'conic-gradient(' + slices.join(',') + ')');
  else ring.style.removeProperty('--stats-ring-fill');
 }

 function applyTrendScrub(idx) {
  const view = currentView;
  if (!view) return;
  scrubMonthIdx = idx;
  const grid = $('stats-trend')?.querySelector('.stats-trend-grid');
  const wrap = $('stats-trend')?.querySelector('.stats-trend-plot-wrap');
  const guide = wrap?.querySelector('.stats-trend-guide');
  const callout = wrap?.querySelector('.stats-trend-callout');
  const points = grid ? Array.from(grid.querySelectorAll('.stats-trend-point')) : [];
  if (grid) grid.classList.toggle('has-scrub', idx >= 0);
  points.forEach((li, i) => li.classList.toggle('is-scrubbed', i === idx));
  if (idx >= 0 && points[idx] && wrap && view.months[idx]) {
   const wrapRect = wrap.getBoundingClientRect();
   const colRect = points[idx].getBoundingClientRect();
   const entry = view.months[idx];
   if (callout) {
    const val = amountFor(entry.totals, currentType);
    callout.textContent = `${monthNumber(entry.month)}月 · ¥${money(val)}`;
    callout.hidden = false;
    const calloutWidth = callout.getBoundingClientRect().width;
    if (wrapRect.width > 0) {
     const center = colRect.left + colRect.width / 2 - wrapRect.left;
     const clamped = Math.max(0, Math.min(wrapRect.width - calloutWidth, center - calloutWidth / 2));
     callout.style.setProperty('--scrub-callout-x', clamped.toFixed(1) + 'px');
    }
   }
   if (guide) {
    if (wrapRect.width > 0) {
     guide.style.left = (colRect.left + colRect.width / 2 - wrapRect.left).toFixed(1) + 'px';
     guide.hidden = false;
    } else {
     guide.hidden = true;
    }
   }
  } else {
   if (guide) guide.hidden = true;
   if (callout) {
    callout.hidden = true;
    callout.textContent = '';
   }
  }
  const catType = currentType === 'all' ? 'expense' : currentType;
  paintDonut(view, currentType, catType, idx);
  paintOverviewReadout(view, currentType, currentToday, idx);
 }

 function trend(view, type, today) {
  const annual = isYear(view.period), series = type === 'all' ? types : [type];
  const compText = comparisonText(view, type, today, -1);
  const peak = Math.max(0, ...view.months.flatMap(entry => series.map(key => entry.totals[key] || 0)));
  const columns = view.months.map((entry, idx) => {
   const future = entry.month > today && !countFor(entry.totals, type);
   const selected = !annual && entry.month === view.period;
   const readings = future ? '未到' : series.map(key => names[key] + ' ¥' + money(entry.totals[key] || 0)).join('，');
   const bars = future ? '' : series.map(key => {
    const amount = entry.totals[key] || 0;
    return `<span class="stats-trend-bar" data-series="${key}" style="--height:${amount && peak ? 100 * amount / peak : 0}%"></span>`;
   }).join('');
   return `<li class="stats-trend-point${future ? ' is-future' : ''}${selected ? ' is-selected' : ''}" data-month-idx="${idx}">
    <span class="sr-only">${labelFor(entry.month)}，${readings}</span>
    <span class="stats-trend-marks" aria-hidden="true">${bars}</span>
    <span class="stats-trend-month" aria-hidden="true">${monthNumber(entry.month)}月</span>
   </li>`;
  }).join('');
  $('stats-trend').innerHTML = `<h2>${annual ? '全年走势' : '近' + view.months.length + '月对比'}</h2>
   <p class="stats-comparison"${compText ? '' : ' hidden'}>${escapeText(compText)}</p>
   ${type === 'all' ? '<p class="stats-key"><span>支出</span><span>收入</span></p>' : ''}
   <div class="stats-trend-plot-wrap">
    <output class="stats-trend-callout" aria-live="off" hidden></output>
    <span class="stats-trend-guide" aria-hidden="true" hidden></span>
    <ol class="stats-trend-grid" style="--period-count:${view.months.length}">${columns}</ol>
   </div>`;

  const grid = $('stats-trend').querySelector('.stats-trend-grid');
  if (grid && window.LedgerChartScrub) {
   window.LedgerChartScrub.attach(grid, {
    slotSelector: '.stats-trend-point',
    getCount: () => view.months.length,
    isValidIndex: idx => {
     const entry = view.months[idx];
     return Boolean(entry && !(entry.month > today && !countFor(entry.totals, type)));
    },
    getActiveIndex: () => scrubMonthIdx,
    onScrub: idx => {
     grid._scrubHandledAt = Date.now();
     applyTrendScrub(idx);
    },
    onCommit: idx => {
     grid._scrubHandledAt = Date.now();
     applyTrendScrub(idx);
    },
    onReset: () => {
     grid._scrubHandledAt = Date.now();
     applyTrendScrub(-1);
    },
   });
  }
 }

 function syncRankHeaderControls() {
  const tabs = $('stats-rank-tabs');
  if (tabs) {
   for (const btn of tabs.querySelectorAll('[data-rank-dim]')) {
    btn.setAttribute('aria-selected', String(btn.dataset.rankDim === rankDimension));
   }
  }
  const sortWrap = $('stats-merchant-sort-switch');
  if (sortWrap) {
   sortWrap.hidden = rankDimension !== 'merchant';
   for (const btn of sortWrap.querySelectorAll('[data-merchant-sort]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.merchantSort === merchantSort));
   }
  }
 }

 function renderRankingList(view, type, categoryType) {
  syncRankHeaderControls();
  const dir = names[categoryType];
  const chevron = LedgerThemes.asset('budget-icons.svg') + '#chevron-right';
  const rankingEl = $('ranking');
  const emptyEl = $('stats-rank-empty');

  if (rankDimension === 'category') {
   $('stats-rank-heading').textContent = dir + '分类排行';
   const total = view.totals[categoryType] || 0;
   const groups = view[categoryType] || [];
   rankingEl.hidden = !groups.length;
   emptyEl.textContent = '暂无记录';
   emptyEl.hidden = Boolean(groups.length);
   rankingEl.innerHTML = groups.map((group, i) => {
    const share = total ? 100 * group.amount / total : null;
    const name = escapeText(group.name);
    const symbol = ThemeTwoCategoryIcons.icon(group.name, categoryType);
    const attrText = group.attribution?.summaryText ? `<span class="stats-rank-attribution">${escapeText(group.attribution.summaryText)}</span>` : '';
    const subs = Array.isArray(group.subcategories) ? group.subcategories : [];
    const hasSubs = subs.length > 0;
    const expanded = hasSubs && expandedCategories.has(`${categoryType}:${group.name}`);
    const breakdown = expanded ? `<div class="stats-sub-breakdown" role="region" aria-label="${name}二级构成">
     <div class="stats-sub-rows">${subs.map(sub => {
      const subShare = Number(sub.sharePct || 0);
      const subLabel = escapeText(sub.name);
      const subRaw = escapeText(sub.rawName || '');
      const barWidth = Math.min(100, Math.max(2, subShare));
      return `<button type="button" class="stats-sub-row" data-ranking-subcat="${subRaw}" data-parent-cat="${name}" data-sub-label="${subLabel}" style="--tone:var(--stats-tone-${i % paletteSize})">
       <span class="stats-sub-main">
        <span class="stats-sub-top">
         <span class="stats-sub-title"><b>${subLabel}</b><small>${sub.count} 笔</small></span>
         <span class="stats-sub-nums"><em>${subShare.toFixed(1)}%</em><strong>¥${money(sub.amountCents)}</strong></span>
        </span>
        <span class="stats-sub-track" aria-hidden="true"><span style="--share:${barWidth}%"></span></span>
       </span>
      </button>`;
     }).join('')}</div>
     <div class="stats-sub-foot"><button type="button" class="stats-sub-all-pill" data-ranking-cat-all="${name}">查看${name} ${group.count} 笔明细 <span aria-hidden="true">›</span></button></div>
    </div>` : '';
    return `<li class="${expanded ? 'is-sub-open' : ''}"><button type="button" class="stats-rank-row${expanded ? ' is-expanded' : ''}" data-ranking-category="${name}" data-has-subs="${hasSubs}"${hasSubs ? ` aria-expanded="${expanded}"` : ''} style="--tone:var(--stats-tone-${i % paletteSize})">
     <span class="stats-rank-icon category-art" aria-hidden="true">${symbol}</span>
     <span class="stats-rank-info">
      <span class="stats-rank-label"><b>${name}</b>${share === null ? '' : `<span>${share.toFixed(1)}%</span>`}<em class="stats-rank-count">${group.count} 笔</em></span>
      ${share === null ? '' : `<span class="stats-rank-track" aria-hidden="true"><span style="--share:${share}%"></span></span>`}
      ${attrText}
     </span>
     <strong>¥${money(group.amount)}</strong>
     <svg class="budget-icon" aria-hidden="true"><use href="${chevron}"/></svg>
    </button>${breakdown}</li>`;
   }).join('');
   return;
  }

  if (rankDimension === 'tag') {
   const tagDir = type === 'all' ? 'all' : categoryType;
   const headingPrefix = type === 'all' ? '收支' : dir;
   $('stats-rank-heading').textContent = headingPrefix + ' #标签排行';
   const items = view.tags?.[tagDir] || [];
   const denom = tagDir === 'all' ? (view.totals.expense + view.totals.income) : (view.totals[tagDir] || 0);
   rankingEl.hidden = !items.length;
   emptyEl.textContent = '当前周期暂无带 #标签 的账单（在备注写 #聚餐 即可自动聚合）';
   emptyEl.hidden = Boolean(items.length);
   rankingEl.innerHTML = items.map((item, i) => {
    const share = denom > 0 ? Math.min(100, (100 * item.amountCents) / denom) : Number(item.sharePct || 0);
    const safeTag = escapeText(item.tag);
    return `<li><button type="button" class="stats-rank-row" data-ranking-tag="${safeTag}" data-tag-dir="${tagDir}" style="--tone:var(--stats-tone-${i % paletteSize})">
     <span class="stats-rank-icon is-tag" aria-hidden="true">#</span>
     <span class="stats-rank-info">
      <span class="stats-rank-label"><b>#${safeTag}</b><span>${share.toFixed(1)}%</span></span>
      <span class="stats-rank-track" aria-hidden="true"><span style="--share:${share}%"></span></span>
      <span class="stats-rank-count">跨 ${item.categoryCount} 类 · ${item.count} 笔</span>
     </span>
     <strong>¥${money(item.amountCents)}</strong>
     <svg class="budget-icon" aria-hidden="true"><use href="${chevron}"/></svg>
    </button></li>`;
   }).join('');
   return;
  }

  // merchant
  $('stats-rank-heading').textContent = dir + '商户 Top 榜';
  const rawList = [...(view.merchants?.[categoryType] || [])];
  rawList.sort((a, b) => {
   if (merchantSort === 'count') {
    return (b.count - a.count) || (b.amountCents - a.amountCents) || a.merchantName.localeCompare(b.merchantName, 'zh-CN');
   }
   return (b.amountCents - a.amountCents) || (b.count - a.count) || a.merchantName.localeCompare(b.merchantName, 'zh-CN');
  });
  const total = view.totals[categoryType] || 0;
  const maxCount = rawList.reduce((mx, m) => Math.max(mx, m.count || 0), 0) || 1;
  rankingEl.hidden = !rawList.length;
  emptyEl.textContent = '当前周期暂无具名商户账单';
  emptyEl.hidden = Boolean(rawList.length);
  rankingEl.innerHTML = rawList.map((item, i) => {
   const share = merchantSort === 'count'
    ? (100 * item.count) / maxCount
    : (total > 0 ? Math.min(100, (100 * item.amountCents) / total) : Number(item.sharePct || 0));
   const pillText = merchantSort === 'count' ? `${item.count}次` : `${share.toFixed(1)}%`;
   const safeName = escapeText(item.merchantName);
   const safeKey = escapeText(item.brandKey || '');
   const symbol = ThemeTwoCategoryIcons.icon(item.category || '其他', categoryType);
   const variantNote = item.variantCount > 1 ? ` <span class="stats-rank-nowrap">· 聚合${item.variantCount}店</span>` : '';
   const latteBadge = item.isLatteFactor ? '<span class="stats-rank-badge-latte">高频</span>' : '';
   return `<li><button type="button" class="stats-rank-row" data-ranking-merchant="${safeName}" data-ranking-brand-key="${safeKey}" style="--tone:var(--stats-tone-${i % paletteSize})">
    <span class="stats-rank-icon category-art" aria-hidden="true">${symbol}</span>
    <span class="stats-rank-info">
     <span class="stats-rank-label"><b>${safeName}</b><span class="stats-rank-nowrap">${pillText}</span>${latteBadge}</span>
     <span class="stats-rank-track" aria-hidden="true"><span style="--share:${share}%"></span></span>
     <span class="stats-rank-count"><span class="stats-rank-nowrap">${item.count}笔 · 均¥${money(item.avgCents)}</span>${variantNote}</span>
    </span>
    <strong>¥${money(item.amountCents)}</strong>
    <svg class="budget-icon" aria-hidden="true"><use href="${chevron}"/></svg>
   </button></li>`;
  }).join('');
 }

 function renderDenoiseControls(type, view) {
  const bar = $('stats-denoise-bar');
  const toggle = $('stats-denoise-toggle');
  const ruleEl = $('stats-denoise-rule');
  const hintEl = $('stats-denoise-hint');
  if (bar) bar.hidden = type === 'income';
  const opt = DENOISE_BY_MODE.get(denoiseState.mode) || DENOISE_OPTIONS[1];
  if (toggle) toggle.setAttribute('aria-pressed', String(denoiseState.enabled && type !== 'income'));
  if (ruleEl) ruleEl.textContent = opt.short;
  if (hintEl) {
   const hiddenCount = Number(view?.denoise?.hiddenExpenseCount || 0);
   const hiddenCents = Number(view?.denoise?.hiddenExpenseCents || 0);
   const enabled = effectiveDenoiseMode(type) !== 'OFF';
   hintEl.hidden = !enabled;
   hintEl.classList.toggle('is-empty-hit', enabled && hiddenCount === 0);
   hintEl.textContent = !enabled
    ? ''
    : hiddenCount > 0
     ? `已临时隐藏 ${hiddenCount} 笔大额/偶发支出（共 ¥${money(hiddenCents)}）`
     : '已开启大额滤镜 · 当期无触发阈值的偶发支出';
  }
 }

 function render(view, type, categoryType, today) {
  currentView = view;
  currentType = type;
  currentToday = today;
  scrubMonthIdx = -1;

  const data = $('stats-data');
  data.dataset.period = isYear(view.period) ? 'year' : 'month';
  data.dataset.direction = type;
  const dir = names[categoryType], total = view.totals[categoryType] || 0, groups = view[categoryType] || [];
  renderDenoiseControls(type, view);
  paintDonut(view, type, categoryType, -1);

  trend(view, type, today);
  paintOverviewReadout(view, type, today, -1);
  renderRankingList(view, type, categoryType);
 }

 function openDenoiseConfigSheet() {
  const html = `<div class="stats-denoise-sheet">
   <p class="stats-denoise-sheet-lead">临时隐藏大额偶发开支（如房租、数码大件），不改动原账单。</p>
   <div role="radiogroup" aria-label="大额偶发判定口径">
    ${DENOISE_OPTIONS.map(opt => {
     const checked = denoiseState.mode === opt.mode;
     const badge = opt.badge ? `<span class="stats-denoise-badge">${escapeText(opt.badge)}</span>` : '';
     return `<button type="button" class="stats-denoise-option" role="radio" aria-checked="${checked}" data-denoise-mode="${opt.mode}">
      <span><strong>${escapeText(opt.title)}${badge}</strong><small>${escapeText(opt.desc)}</small></span>
      <span class="stats-denoise-option-check" aria-hidden="true">${checked ? '✓' : ''}</span>
     </button>`;
    }).join('')}
   </div>
   ${denoiseState.enabled ? '<div class="sheet-actions"><button type="button" id="stats-denoise-turn-off">关闭去噪，显示全部账单</button></div>' : ''}
  </div>`;
  showSheet('大额/偶发支出判定口径', html);
  const content = $('sheet-content');
  content.querySelectorAll('[data-denoise-mode]').forEach(btn => {
   btn.onclick = () => {
    denoiseState.mode = btn.dataset.denoiseMode;
    denoiseState.enabled = true;
    saveDenoiseState();
    window.LedgerHaptics?.step?.();
    closeSheet();
    draw(true);
   };
  });
  const offBtn = $('stats-denoise-turn-off');
  if (offBtn) {
   offBtn.onclick = () => {
    denoiseState.enabled = false;
    saveDenoiseState();
    window.LedgerHaptics?.step?.();
    closeSheet();
    draw(true);
   };
  }
 }

 async function draw(animateLayout = false) {
  const revision = ++drawRevision, screen = $('stats'), annual = Boolean(year);
  const type = statsType, categoryType = rankingType, period = selectedPeriod(), today = localMonth(Date.now());
  const denoiseMode = effectiveDenoiseMode(type);
  const current = () => page === 'stats' && revision === drawRevision;
  screen.dataset.period = annual ? 'year' : 'month';
  screen.dataset.direction = type;
  for (const button of screen.querySelectorAll('[data-filter], [data-stats-period]')) {
   const selected = button.hasAttribute('data-filter') ? button.dataset.filter === type : button.dataset.statsPeriod === screen.dataset.period;
   button.setAttribute('aria-pressed', selected);
  }
  $('stats-month').textContent = labelFor(period);
  $('stats-month').parentElement.setAttribute('aria-label', `选择统计${annual ? '年份' : '月份'}，当前${labelFor(period)}`);
  $('stats-category-heading').textContent = names[categoryType] + '分类';
  $('stats-category-filter').hidden = type !== 'all';
  renderDenoiseControls(type, currentView);
  let oldTop;
  try {
   const request = readPeriod(denoiseMode);
   if (!request.ready) showStatus(loadingHtml);
   const data = request.ready || await request.promise;
   if (!current()) return;
   if (painted?.data !== data || painted.type !== type || painted.categoryType !== categoryType || painted.today !== today) {
    if (animateLayout && !reduceTabMotion.matches && !$('stats-data').hidden && 'pseudoElement' in KeyframeEffect.prototype) {
     oldTop = screen.querySelector('.stats-ranking').getBoundingClientRect().top + screen.scrollTop;
    }
    stopLayoutMotion();
    render(data, type, categoryType, today);
    painted = { data, type, categoryType, today };
   }
   showStatus('');
  } catch (error) {
   if (current()) {
    stopLayoutMotion();
    showStatus(errorHtml(error));
    window.LedgerLifecycle?.emit('stats', { page: 'stats', theme: window.LedgerThemes?.current?.() || 'theme-2', type, categoryType, period: selectedPeriod(), error });
   }
   return;
  }
  if (oldTop !== undefined) moveCardBoundary(oldTop);
  window.LedgerLifecycle?.emit('stats', { page: 'stats', theme: window.LedgerThemes?.current?.() || 'theme-2', type, categoryType, period: selectedPeriod() });
 }

 function chooseYear() {
  showSheet('选择统计年份', LedgerThemes.picker('stats-year', { year: year || month.slice(0, 4), scene: 'stats' }));
  $('stats-year-apply').onclick = () => {
   year = $('stats-year-picker').value;
   closeSheet();
   draw();
   remember();
  };
 }

 function fallbackDimensionRecords(period, dimension, key, direction, denoiseMode) {
  const pool = Array.isArray(window.records) ? window.records : [];
  const activeBook = ledgerView?.summary?.activeBookUid ?? null;
  return pool.filter(r => {
   if (!isEligibleRecordFallback(r)) return false;
   if ((r.bookUid || null) !== (activeBook || null)) return false;
   const rMonth = localMonth(r.occurredAt);
   const inP = isYear(period) ? rMonth.startsWith(period + '-') : rMonth === period;
   if (!inP) return false;
   if (direction !== 'ALL' && r.direction !== direction) return false;
   if (isDenoiseHitFallback(r, denoiseMode)) return false;
   if (dimension === 'category') return r.category === key;
   if (dimension === 'subcategory') {
    const slash = key.indexOf('/');
    const parentCat = slash >= 0 ? key.slice(0, slash) : key;
    const rawSub = slash >= 0 ? key.slice(slash + 1) : '';
    return r.category === parentCat && String(r.subCategory || '').trim() === rawSub;
   }
   return extractTagsFallback(r.note).some(t => t.toLowerCase() === key.toLowerCase());
  }).sort((a, b) => Number(b.occurredAt) - Number(a.occurredAt) || Number(b.id) - Number(a.id));
 }

 function showDetails(name, type, resume = null) {
  const panel = $('sheet'), content = $('sheet-content'), period = selectedPeriod();
  const title = name + ' · ' + names[type] + '明细', direction = type.toUpperCase();
  const denoiseMode = effectiveDenoiseMode(statsType) !== 'OFF' && type === 'expense' ? effectiveDenoiseMode(statsType) : 'OFF';
  const state = { name, type, count: resume?.count ?? detailPageSize, scrollTop: resume?.scrollTop ?? 0, focusId: resume?.focusId };
  const badgeHtml = `<span class="stats-detail-title-badge category-art" aria-hidden="true">${ThemeTwoCategoryIcons.icon(name, type)}</span><span>${escapeText(title)}</span>`;
  let request, group, months, index = 0, offset = 0, records = [], busy = false, useDimensionEndpoint = typeof native?.statsDimensionRecords === 'function' && (denoiseMode !== 'OFF' || typeof native?.categoryRecords !== 'function');
  const isOpen = () => panel.open && !sheetClosing && panel._recordList === state;
  const anchor = () => [...$('ranking').querySelectorAll('[data-ranking-category]')].find(row => row.dataset.rankingCategory === name) || $('stats-month').parentElement;
  const bookKey = () => JSON.stringify([ledgerView.summary.plans.book, dataRevision]);
  const ensureCurrent = () => {
   if (statsSnapshotError || bookKey() !== request.key || selectedPeriod() !== period) throw new Error(statsSnapshotError || '账本已更新，请重试');
  };
  const renderOverlay = (list, more) => LedgerThemes.overlay('stats-category', {
   period: labelFor(period), summary: group || { count: 0, amount: 0 }, list, money, ledgerIcon, escapeText, localTime, signedMoney, type, more,
  });
  const bindError = error => {
   content.innerHTML = errorHtml(error);
   content.querySelector('[data-retry-stats]').onclick = () => {
    refresh();
    draw();
    showDetails(name, type, state);
   };
  };
  const bindRendered = (list, more, fromIndex) => {
   const scroller = content.querySelector('.stats-detail-scroll') || content;
   content.querySelectorAll('.merchant-icon > img:not(.category-image)').forEach(img => {
    const failed = () => { img.parentElement.classList.remove('merchant-icon'); img.remove(); };
    img.onerror = failed;
    if (img.complete && !img.naturalWidth) failed();
   });
   for (const button of content.querySelectorAll('[data-category-record]')) button.onclick = () => {
    const id = Number(button.dataset.categoryRecord);
    openRecord(id, { trigger: button, returnList: { ...state, scrollTop: scroller.scrollTop, focusId: id } });
   };
   if (more) $('category-more').onclick = event => {
    if (busy) return;
    event.currentTarget.disabled = true;
    state.scrollTop = scroller.scrollTop;
    state.count += detailPageSize;
    load(list.length);
   };
   panel._returnControl = anchor();
   scroller.scrollTop = state.scrollTop;
   const focusId = fromIndex === null ? state.focusId : list[fromIndex]?.id;
   if (focusId) content.querySelector(`[data-category-record="${focusId}"]`)?.focus({ preventScroll: fromIndex === null });
  };

  let dimHasMore = false;
  function fetchNextSyncOrAsync() {
   if (useDimensionEndpoint) {
    const batch = JSON.parse(native.statsDimensionRecords(JSON.stringify({
     period, dimension: 'category', key: name, direction, denoiseMode, offset, limit: detailPageSize,
    })));
    if (!batch.ok) throw new Error(batch.error);
    records.push(...(batch.records || []));
    offset += (batch.records || []).length;
    dimHasMore = Boolean(batch.hasMore);
    return;
   }
   const batch = JSON.parse(native.categoryRecords(months[index], name, direction, offset));
   if (!batch.ok) throw new Error(batch.error);
   records.push(...batch.records.filter(row => row.state === 'POSTED' && row.category === name && row.direction === direction));
   if (batch.hasMore) offset += batch.records.length;
   else { index++; offset = 0; }
  }

  try {
   request = readPeriod(effectiveDenoiseMode(statsType));
   if (request.ready) {
    ensureCurrent();
    group = request.ready.categories[type].get(name);
    months = group ? [...group.months].reverse() : [];
    let syncBatches = 0;
    const moreLeft = () => useDimensionEndpoint ? (syncBatches === 0 || dimHasMore) : index < months.length;
    while (records.length < state.count && moreLeft() && syncBatches < 2) {
     fetchNextSyncOrAsync();
     syncBatches++;
    }
    if (records.length >= state.count || !moreLeft()) {
     const list = records.slice(0, state.count), more = list.length < records.length || moreLeft();
     showSheet(title, renderOverlay(list, more), 'theme-two-stats-detail');
     $('sheet-title').innerHTML = badgeHtml;
     panel._recordList = state;
     bindRendered(list, more, null);
     return;
    }
   }
  } catch (error) {
   showSheet(title, loadingHtml, 'theme-two-stats-detail');
   $('sheet-title').innerHTML = badgeHtml;
   panel._recordList = state;
   panel._returnControl = anchor();
   bindError(error);
   return;
  }

  showSheet(title, loadingHtml, 'theme-two-stats-detail');
  $('sheet-title').innerHTML = badgeHtml;
  panel._recordList = state;
  panel._returnControl = anchor();

  async function load(fromIndex = null) {
   if (busy) return;
   busy = true;
   try {
    if (!months) {
     request = request || readPeriod(effectiveDenoiseMode(statsType));
     const data = request.ready || await request.promise;
     if (!isOpen()) return;
     group = data.categories[type].get(name);
     months = group ? [...group.months].reverse() : [];
    }
    ensureCurrent();
    const moreLeft = () => useDimensionEndpoint ? (offset === 0 || dimHasMore) : index < months.length;
    while (records.length < state.count && moreLeft()) {
     await yieldToPage();
     if (!isOpen()) return;
     ensureCurrent();
     fetchNextSyncOrAsync();
    }
    if (!isOpen()) return;
    const list = records.slice(0, state.count), more = list.length < records.length || moreLeft();
    content.innerHTML = renderOverlay(list, more);
    bindRendered(list, more, fromIndex);
   } catch (error) {
    if (!isOpen()) return;
    bindError(error);
   } finally {
    busy = false;
   }
  }
  load();
 }

 function showTagDetails(tag, tagType = 'all', resume = null) {
  const panel = $('sheet'), content = $('sheet-content'), period = selectedPeriod();
  const dirLabel = tagType === 'all' ? '收支' : names[tagType];
  const title = `#${tag} · ${dirLabel}明细`;
  const direction = tagType === 'all' ? 'ALL' : tagType.toUpperCase();
  const denoiseMode = effectiveDenoiseMode(statsType);
  const state = { kind: 'stats-tag', tag, type: tagType, count: resume?.count ?? detailPageSize, scrollTop: resume?.scrollTop ?? 0, focusId: resume?.focusId };
  const badgeHtml = `<span class="stats-detail-title-badge is-tag" aria-hidden="true">#</span><span>${escapeText(title)}</span>`;
  let offset = 0, records = [], busy = false, hasMore = false, totalSummary = { count: 0, amount: 0 };
  const isOpen = () => panel.open && !sheetClosing && panel._recordList === state;
  const anchor = () => [...$('ranking').querySelectorAll('[data-ranking-tag]')].find(row => row.dataset.rankingTag === tag) || $('stats-rank-tabs');

  const renderOverlay = (list, more) => LedgerThemes.overlay('stats-category', {
   period: labelFor(period),
   summary: totalSummary,
   list,
   money,
   ledgerIcon,
   escapeText,
   localTime,
   signedMoney,
   type: tagType,
   showCategory: true,
   more,
  });

  const bindRendered = (list, more, fromIndex) => {
   const scroller = content.querySelector('.stats-detail-scroll') || content;
   content.querySelectorAll('.merchant-icon > img:not(.category-image)').forEach(img => {
    const failed = () => { img.parentElement.classList.remove('merchant-icon'); img.remove(); };
    img.onerror = failed;
    if (img.complete && !img.naturalWidth) failed();
   });
   for (const button of content.querySelectorAll('[data-category-record]')) {
    button.onclick = () => {
     const id = Number(button.dataset.categoryRecord);
     openRecord(id, { trigger: button, returnList: { ...state, scrollTop: scroller.scrollTop, focusId: id } });
    };
   }
   if (more) $('category-more').onclick = event => {
    if (busy) return;
    event.currentTarget.disabled = true;
    state.scrollTop = scroller.scrollTop;
    state.count += detailPageSize;
    load(list.length);
   };
   panel._returnControl = anchor();
   scroller.scrollTop = state.scrollTop;
   const focusId = fromIndex === null ? state.focusId : list[fromIndex]?.id;
   if (focusId) content.querySelector(`[data-category-record="${focusId}"]`)?.focus({ preventScroll: fromIndex === null });
  };

  function loadPageSync() {
   if (typeof native?.statsDimensionRecords === 'function') {
    const batch = JSON.parse(native.statsDimensionRecords(JSON.stringify({
     period, dimension: 'tag', key: tag, direction, denoiseMode, offset, limit: detailPageSize,
    })));
    if (!batch?.ok) throw new Error(batch?.error || '标签明细读取失败');
    records.push(...(batch.records || []));
    offset += (batch.records || []).length;
    hasMore = Boolean(batch.hasMore);
    totalSummary = { count: Number(batch.totalCount || records.length), amount: Number(batch.totalAmountCents || 0) };
    return;
   }
   const allRows = fallbackDimensionRecords(period, 'tag', tag, direction, denoiseMode);
   records = allRows;
   hasMore = false;
   totalSummary = {
    count: allRows.length,
    amount: allRows.reduce((s, r) => s + Number(r.amountCents || 0), 0),
   };
  }

  async function load(fromIndex = null) {
   if (busy) return;
   busy = true;
   try {
    await yieldToPage();
    if (!isOpen()) return;
    while (records.length < state.count && (offset === 0 || hasMore)) {
     loadPageSync();
     if (!hasMore) break;
    }
    if (!isOpen()) return;
    const list = records.slice(0, state.count);
    const more = list.length < records.length || hasMore;
    content.innerHTML = renderOverlay(list, more);
    bindRendered(list, more, fromIndex);
   } catch (error) {
    if (!isOpen()) return;
    content.innerHTML = errorHtml(error);
   } finally {
    busy = false;
   }
  }

  try {
   loadPageSync();
   const list = records.slice(0, state.count);
   const more = list.length < records.length || hasMore;
   showSheet(title, renderOverlay(list, more), 'theme-two-stats-detail');
   $('sheet-title').innerHTML = badgeHtml;
   panel._recordList = state;
   bindRendered(list, more, null);
  } catch (error) {
   showSheet(title, loadingHtml, 'theme-two-stats-detail');
   $('sheet-title').innerHTML = badgeHtml;
   panel._recordList = state;
   panel._returnControl = anchor();
   load();
  }
 }

 function showSubcategoryDetails(parentCat, rawSub, subLabel, type, resume = null) {
  const panel = $('sheet'), content = $('sheet-content'), period = selectedPeriod();
  const displaySub = subLabel || rawSub || '未细分';
  const title = `${parentCat} · ${displaySub}明细`;
  const direction = type.toUpperCase();
  const denoiseMode = effectiveDenoiseMode(statsType) !== 'OFF' && type === 'expense' ? effectiveDenoiseMode(statsType) : 'OFF';
  const dimKey = `${parentCat}/${rawSub || ''}`;
  const state = { kind: 'stats-subcategory', parent: parentCat, rawSub: rawSub || '', label: displaySub, type, count: resume?.count ?? detailPageSize, scrollTop: resume?.scrollTop ?? 0, focusId: resume?.focusId };
  const badgeHtml = `<span class="stats-detail-title-badge category-art" aria-hidden="true">${ThemeTwoCategoryIcons.icon(parentCat, type)}</span><span>${escapeText(title)}</span>`;
  let offset = 0, records = [], busy = false, hasMore = false, totalSummary = { count: 0, amount: 0 };
  const isOpen = () => panel.open && !sheetClosing && panel._recordList === state;
  const anchor = () => [...$('ranking').querySelectorAll('[data-ranking-subcat]')].find(row => row.dataset.parentCat === parentCat && row.dataset.rankingSubcat === (rawSub || ''))
   || [...$('ranking').querySelectorAll('[data-ranking-category]')].find(row => row.dataset.rankingCategory === parentCat)
   || $('stats-rank-tabs');

  const renderOverlay = (list, more) => LedgerThemes.overlay('stats-category', {
   period: labelFor(period),
   summary: totalSummary,
   list,
   money,
   ledgerIcon,
   escapeText,
   localTime,
   signedMoney,
   type,
   showCategory: false,
   more,
  });

  const bindRendered = (list, more, fromIndex) => {
   const scroller = content.querySelector('.stats-detail-scroll') || content;
   content.querySelectorAll('.merchant-icon > img:not(.category-image)').forEach(img => {
    const failed = () => { img.parentElement.classList.remove('merchant-icon'); img.remove(); };
    img.onerror = failed;
    if (img.complete && !img.naturalWidth) failed();
   });
   for (const button of content.querySelectorAll('[data-category-record]')) {
    button.onclick = () => {
     const id = Number(button.dataset.categoryRecord);
     openRecord(id, { trigger: button, returnList: { ...state, scrollTop: scroller.scrollTop, focusId: id } });
    };
   }
   if (more) $('category-more').onclick = event => {
    if (busy) return;
    event.currentTarget.disabled = true;
    state.scrollTop = scroller.scrollTop;
    state.count += detailPageSize;
    load(list.length);
   };
   panel._returnControl = anchor();
   scroller.scrollTop = state.scrollTop;
   const focusId = fromIndex === null ? state.focusId : list[fromIndex]?.id;
   if (focusId) content.querySelector(`[data-category-record="${focusId}"]`)?.focus({ preventScroll: fromIndex === null });
  };

  function loadPageSync() {
   if (typeof native?.statsDimensionRecords === 'function') {
    const batch = JSON.parse(native.statsDimensionRecords(JSON.stringify({
     period, dimension: 'subcategory', key: dimKey, direction, denoiseMode, offset, limit: detailPageSize,
    })));
    if (!batch?.ok) throw new Error(batch?.error || '二级分类明细读取失败');
    records.push(...(batch.records || []));
    offset += (batch.records || []).length;
    hasMore = Boolean(batch.hasMore);
    totalSummary = { count: Number(batch.totalCount || records.length), amount: Number(batch.totalAmountCents || 0) };
    return;
   }
   const allRows = fallbackDimensionRecords(period, 'subcategory', dimKey, direction, denoiseMode);
   records = allRows;
   hasMore = false;
   totalSummary = {
    count: allRows.length,
    amount: allRows.reduce((s, r) => s + Number(r.amountCents || 0), 0),
   };
  }

  async function load(fromIndex = null) {
   if (busy) return;
   busy = true;
   try {
    await yieldToPage();
    if (!isOpen()) return;
    while (records.length < state.count && (offset === 0 || hasMore)) {
     loadPageSync();
     if (!hasMore) break;
    }
    if (!isOpen()) return;
    const list = records.slice(0, state.count);
    const more = list.length < records.length || hasMore;
    content.innerHTML = renderOverlay(list, more);
    bindRendered(list, more, fromIndex);
   } catch (error) {
    if (!isOpen()) return;
    content.innerHTML = errorHtml(error);
   } finally {
    busy = false;
   }
  }

  try {
   loadPageSync();
   const list = records.slice(0, state.count);
   const more = list.length < records.length || hasMore;
   showSheet(title, renderOverlay(list, more), 'theme-two-stats-detail');
   $('sheet-title').innerHTML = badgeHtml;
   panel._recordList = state;
   bindRendered(list, more, null);
  } catch (error) {
   showSheet(title, loadingHtml, 'theme-two-stats-detail');
   $('sheet-title').innerHTML = badgeHtml;
   panel._recordList = state;
   panel._returnControl = anchor();
   load();
  }
 }

 function bind() {
  reduceTabMotion.addEventListener('change', event => { if (event.matches) stopLayoutMotion(); });
  let longPressTimer = null;
  let longPressTriggered = false;
  const denoiseToggle = $('stats-denoise-toggle');
  if (denoiseToggle) {
   denoiseToggle.addEventListener('pointerdown', () => {
    longPressTriggered = false;
    clearTimeout(longPressTimer);
    longPressTimer = setTimeout(() => {
     longPressTriggered = true;
     window.LedgerHaptics?.step?.();
     openDenoiseConfigSheet();
    }, 450);
   });
   const cancelPress = () => clearTimeout(longPressTimer);
   denoiseToggle.addEventListener('pointerup', cancelPress);
   denoiseToggle.addEventListener('pointercancel', cancelPress);
   denoiseToggle.addEventListener('pointerleave', cancelPress);
  }

  $('stats').addEventListener('click', event => {
   const button = event.target.closest('button');
   if (!button) {
    if (scrubMonthIdx >= 0 && event.target.closest('.stats-overview') && !event.target.closest('.stats-trend-grid')) {
     window.LedgerHaptics?.step?.();
     applyTrendScrub(-1);
    }
    return;
   }
   const animate = event.detail > 0;
   const segment = button.closest('.stats-segment');
   if (segment) segment.toggleAttribute('data-slide', animate);
   if (button.id === 'stats-denoise-toggle') {
    if (longPressTriggered) { longPressTriggered = false; return; }
    denoiseState.enabled = !denoiseState.enabled;
    saveDenoiseState();
    window.LedgerHaptics?.step?.();
    draw(true);
   } else if (button.id === 'stats-denoise-gear') {
    openDenoiseConfigSheet();
   } else if (button.hasAttribute('data-rank-dim')) {
    const nextDim = button.dataset.rankDim;
    if (nextDim && nextDim !== rankDimension) {
     rankDimension = nextDim;
     window.LedgerHaptics?.step?.();
     if (currentView) renderRankingList(currentView, currentType, rankingType);
    }
   } else if (button.hasAttribute('data-merchant-sort')) {
    const nextSort = button.dataset.merchantSort;
    if (nextSort && nextSort !== merchantSort) {
     merchantSort = nextSort;
     window.LedgerHaptics?.step?.();
     if (currentView) renderRankingList(currentView, currentType, rankingType);
    }
   } else if (button.hasAttribute('data-filter')) {
    commitStatsFilter(button.dataset.filter, animate);
   } else if (button.hasAttribute('data-stats-period')) {
    const next = button.dataset.statsPeriod === 'year' ? (year || month.slice(0, 4)) : '';
    if (next !== year) { year = next; draw(animate); remember(); }
   } else if (button.hasAttribute('data-retry-stats')) {
    refresh(); draw();
   } else if (button.hasAttribute('data-ranking-subcat')) {
    showSubcategoryDetails(button.dataset.parentCat, button.dataset.rankingSubcat, button.dataset.subLabel, rankingType);
   } else if (button.hasAttribute('data-ranking-cat-all')) {
    showDetails(button.dataset.rankingCatAll, rankingType);
   } else if (button.hasAttribute('data-ranking-category')) {
    if (button.dataset.hasSubs === 'true') {
     const expKey = `${rankingType}:${button.dataset.rankingCategory}`;
     if (expandedCategories.has(expKey)) expandedCategories.delete(expKey);
     else expandedCategories.add(expKey);
     window.LedgerHaptics?.step?.();
     if (currentView) renderRankingList(currentView, currentType, rankingType);
     else draw(false);
    } else {
     showDetails(button.dataset.rankingCategory, rankingType);
    }
   } else if (button.hasAttribute('data-ranking-tag')) {
    showTagDetails(button.dataset.rankingTag, button.dataset.tagDir || rankingType);
   } else if (button.hasAttribute('data-ranking-merchant')) {
    window.ThemeTwoMerchantProfile?.open?.({
     merchant: button.dataset.rankingMerchant,
     brandKey: button.dataset.rankingBrandKey || null,
     direction: rankingType.toUpperCase(),
     scope: 'current',
     trigger: button,
    });
   }
  });
 }

 return {
  bind,
  draw,
  chooseYear,
  showDetails,
  showSubcategoryDetails,
  showTagDetails,
  year: () => year,
  restoreYear: value => {
   year = typeof value === 'string' && /^(20\d{2}|2100)$/.test(value) ? value : '';
  },
 };
})();
