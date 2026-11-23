'use strict';

const ThemeTwoStats = (() => {
 const names = { expense: '支出', income: '收入', all: '收支合计' };
 const types = ['expense', 'income'];
 const paletteSize = 8;
 const detailPageSize = 40;
 let year = '', scope = '', monthCache = new Map(), activeRead = null, drawRevision = 0, painted = null;
 let layoutEffects = [];
 const selectedPeriod = () => year || month;
 const isYear = period => period.length === 4;
 const monthNumber = period => Number(period.slice(-2));
 const labelFor = period => isYear(period) ? period + '年' : period.slice(0, 4) + '年' + monthNumber(period) + '月';
 const summaryOf = ({ month, totals, categories }) => ({ month, totals, categories });
 const amountFor = (totals, type) => type === 'all' ? totals.expense + totals.income : totals[type];
 const countFor = (totals, type) => type === 'all' ? totals.expenseCount + totals.incomeCount : totals[type + 'Count'];
 const yieldToPage = () => new Promise(resolve => setTimeout(resolve, 0));

 function periodsFor(period) {
  if (isYear(period)) return Array.from({ length: 12 }, (_, i) => period + '-' + String(i + 1).padStart(2, '0'));
  const [y, m] = period.split('-').map(Number);
  return Array.from({ length: 6 }, (_, i) => localMonth(new Date(y, m - 6 + i, 1).getTime()))
   .filter(value => value >= '2000-01');
 }

 function aggregate(period, months) {
  const totals = { expense: 0, income: 0, expenseCount: 0, incomeCount: 0 };
  const categories = { expense: new Map(), income: new Map() };
  for (const entry of isYear(period) ? months : months.slice(-1)) {
   for (const type of types) {
    totals[type] += entry.totals[type];
    totals[type + 'Count'] += entry.totals[type + 'Count'];
   }
   for (const row of entry.categories) {
    const byName = categories[row.direction.toLowerCase()];
    if (!byName.has(row.name)) byName.set(row.name, { name: row.name, amount: 0, count: 0, months: [] });
    const group = byName.get(row.name);
    group.amount += row.amount;
    group.count += row.count;
    group.months.push(entry.month);
   }
  }
  const ranked = type => [...categories[type].values()].sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'zh-CN'));
  return { period, months, totals, categories, expense: ranked('expense'), income: ranked('income') };
 }

 function readPeriod() {
  const base = ledgerView?.summary;
  if (statsSnapshotError || base?.month !== month) throw new Error(statsSnapshotError || '未读取到本月账本');
  const period = selectedPeriod(), book = base.plans.book, revision = dataRevision;
  const key = JSON.stringify([book, revision]);
  if (scope !== key) {
   scope = key;
   monthCache = new Map();
   activeRead = null;
  }
  if (activeRead?.period === period) return activeRead;
  const months = periodsFor(period), cache = monthCache;
  cache.set(base.month, summaryOf(base));
  const request = { period, key, ready: null, promise: null };
  activeRead = request;
  request.promise = (async () => {
   for (const value of months) {
    if (cache.has(value)) continue;
    // The bridge returns a complete monthly summary, independent of the bounded list in the same response.
    await yieldToPage();
    if (page !== 'stats' || activeRead !== request || dataRevision !== revision) throw new Error('账本已更新，请重试');
    const response = JSON.parse(native.snapshotFirst(value, '', 'INCOME', '', ''));
    if (!response.ok) throw new Error(response.error);
    const summary = response.ledgerView.summary;
    if (response.dataRevision !== revision || summary.plans.book !== book || summary.month !== value) {
     throw new Error('账本已更新，请重试');
    }
    cache.set(value, summaryOf(summary));
   }
   return request.ready = aggregate(period, months.map(value => cache.get(value)));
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
  // The paper and ranking follow one boundary; clip expanding ink instead of scaling the figures.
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

 function trend(view, type, today) {
  const annual = isYear(view.period), series = type === 'all' ? types : [type];
  const previous = view.months.at(-2);
  const baseline = annual || view.period >= today || !previous ? 0 : amountFor(previous.totals, type);
  const change = baseline ? Math.round(100 * (amountFor(view.totals, type) - baseline) / baseline) : null;
  const peak = Math.max(...view.months.flatMap(entry => series.map(key => entry.totals[key])));
  const columns = view.months.map(entry => {
   const future = entry.month > today && !countFor(entry.totals, type);
   const selected = !annual && entry.month === view.period;
   const readings = future ? '未到' : series.map(key => names[key] + ' ¥' + money(entry.totals[key])).join('，');
   const bars = future ? '' : series.map(key => {
    const amount = entry.totals[key];
    return `<span class="stats-trend-bar" data-series="${key}" style="--height:${amount ? 100 * amount / peak : 0}%"></span>`;
   }).join('');
   return `<li class="stats-trend-point${future ? ' is-future' : ''}${selected ? ' is-selected' : ''}">
    <span class="sr-only">${labelFor(entry.month)}，${readings}</span>
    <span class="stats-trend-marks" aria-hidden="true">${bars}</span>
    <span class="stats-trend-month" aria-hidden="true">${monthNumber(entry.month)}月</span>
   </li>`;
  }).join('');
  $('stats-trend').innerHTML = `<h2>${annual ? '全年走势' : '近' + view.months.length + '月对比'}</h2>
   ${change === null ? '' : `<p class="stats-comparison">${type === 'all' ? '合计' : ''}较上月 ${change > 0 ? '+' : ''}${change}%</p>`}
   ${type === 'all' ? '<p class="stats-key"><span>支出</span><span>收入</span></p>' : ''}
   <ol class="stats-trend-grid" style="--period-count:${view.months.length}">${columns}</ol>`;
 }

 function render(view, type, categoryType, today) {
  const data = $('stats-data');
  data.dataset.period = isYear(view.period) ? 'year' : 'month';
  data.dataset.direction = type;
  const unit = isYear(view.period) ? labelFor(view.period) : monthNumber(view.period) + '月';
  const dir = names[categoryType], total = view.totals[categoryType], groups = view[categoryType];
  $('stats-label').textContent = `${unit}${type === 'all' ? names.all : '总' + names[type]} · 共 ${countFor(view.totals, type)} 笔`;
  $('stats-total').textContent = '¥' + money(amountFor(view.totals, type));
  $('stats-pair').hidden = type !== 'all';
  $('stats-pair').innerHTML = type === 'all' ? types.map(key => `<span data-series="${key}">${names[key]} <b>¥${money(view.totals[key])}</b></span>`).join('') : '';
  $('stats-rank-heading').textContent = dir + '分类排行';
  $('stats-ring-caption').innerHTML = `<b>${groups.length}</b>类${dir}`;
  let sum = 0;
  const slices = groups.map((group, i) => {
   if (!total || !group.amount) return '';
   const start = 100 * sum / total;
   sum += group.amount;
   return `rgb(var(--stats-tone-${i % paletteSize})) ${start}% ${100 * sum / total}%`;
  }).filter(Boolean);
  const ring = $('stats-ring');
  if (slices.length) ring.style.setProperty('--stats-ring-fill', 'conic-gradient(' + slices.join(',') + ')');
  else ring.style.removeProperty('--stats-ring-fill');

  const chevron = LedgerThemes.asset('budget-icons.svg') + '#chevron-right';
  $('ranking').hidden = !groups.length;
  $('stats-rank-empty').hidden = Boolean(groups.length);
  $('ranking').innerHTML = groups.map((group, i) => {
   const share = total ? 100 * group.amount / total : null, name = escapeText(group.name);
   const symbol = ThemeTwoCategoryIcons.icon(group.name, categoryType);
   return `<li><button type="button" class="stats-rank-row" data-ranking-category="${name}" style="--tone:var(--stats-tone-${i % paletteSize})">
    <span class="stats-rank-icon category-art" aria-hidden="true">${symbol}</span>
    <span class="stats-rank-info">
     <span class="stats-rank-label"><b>${name}</b>${share === null ? '' : `<span>${share.toFixed(1)}%</span>`}</span>
     ${share === null ? '' : `<span class="stats-rank-track" aria-hidden="true"><span style="--share:${share}%"></span></span>`}
     <span class="stats-rank-count">${group.count} 笔</span>
    </span>
    <strong>¥${money(group.amount)}</strong>
    <svg class="budget-icon" aria-hidden="true"><use href="${chevron}"/></svg>
   </button></li>`;
  }).join('');
  trend(view, type, today);
 }

 async function draw(animateLayout = false) {
  const revision = ++drawRevision, screen = $('stats'), annual = Boolean(year);
  const type = statsType, categoryType = rankingType, period = selectedPeriod(), today = localMonth(Date.now());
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
  let oldTop;
  try {
   const request = readPeriod();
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
   }
   return;
  }
  if (oldTop !== undefined) moveCardBoundary(oldTop);
 }

 function chooseYear() {
  showSheet('选择统计年份', LedgerThemes.picker('stats-year', { year: year || month.slice(0, 4) }));
  $('stats-year-apply').onclick = () => {
   year = $('stats-year-picker').value;
   closeSheet();
   draw();
   remember();
  };
 }

 function showDetails(name, type, resume = null) {
  const panel = $('sheet'), content = $('sheet-content'), period = selectedPeriod();
  const title = name + ' · ' + names[type] + '明细', direction = type.toUpperCase();
  const state = { name, type, count: resume?.count ?? detailPageSize, scrollTop: resume?.scrollTop ?? 0, focusId: resume?.focusId };
  const badgeHtml = `<span class="stats-detail-title-badge category-art" aria-hidden="true">${ThemeTwoCategoryIcons.icon(name, type)}</span><span>${escapeText(title)}</span>`;
  let request, group, months, index = 0, offset = 0, records = [], busy = false;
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

  try {
   request = readPeriod();
   if (request.ready) {
    ensureCurrent();
    group = request.ready.categories[type].get(name);
    months = group ? [...group.months].reverse() : [];
    let syncBatches = 0;
    while (records.length < state.count && index < months.length && syncBatches < 2) {
     const batch = JSON.parse(native.categoryRecords(months[index], name, direction, offset));
     if (!batch.ok) throw new Error(batch.error);
     records.push(...batch.records.filter(row => row.state === 'POSTED' && row.category === name && row.direction === direction));
     if (batch.hasMore) offset += batch.records.length;
     else { index++; offset = 0; }
     syncBatches++;
    }
    if (records.length >= state.count || index >= months.length) {
     const list = records.slice(0, state.count), more = list.length < records.length || index < months.length;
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
     request = request || readPeriod();
     const data = request.ready || await request.promise;
     if (!isOpen()) return;
     group = data.categories[type].get(name);
     months = group ? [...group.months].reverse() : [];
    }
    ensureCurrent();
    while (records.length < state.count && index < months.length) {
     await yieldToPage();
     if (!isOpen()) return;
     ensureCurrent();
     const batch = JSON.parse(native.categoryRecords(months[index], name, direction, offset));
     if (!batch.ok) throw new Error(batch.error);
     records.push(...batch.records.filter(row => row.state === 'POSTED' && row.category === name && row.direction === direction));
     if (batch.hasMore) offset += batch.records.length;
     else { index++; offset = 0; }
    }
    if (!isOpen()) return;
    const list = records.slice(0, state.count), more = list.length < records.length || index < months.length;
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

 function bind() {
  reduceTabMotion.addEventListener('change', event => { if (event.matches) stopLayoutMotion(); });
  $('stats').addEventListener('click', event => {
   const button = event.target.closest('button');
   if (!button) return;
   const animate = event.detail > 0;
   const segment = button.closest('.stats-segment');
   if (segment) segment.toggleAttribute('data-slide', animate);
   if (button.hasAttribute('data-filter')) commitStatsFilter(button.dataset.filter, animate);
   else if (button.hasAttribute('data-stats-period')) {
    const next = button.dataset.statsPeriod === 'year' ? (year || month.slice(0, 4)) : '';
    if (next !== year) { year = next; draw(animate); remember(); }
   } else if (button.hasAttribute('data-retry-stats')) { refresh(); draw(); }
   else if (button.hasAttribute('data-ranking-category')) showDetails(button.dataset.rankingCategory, rankingType);
  });
 }

 return { bind, draw, chooseYear, showDetails, year: () => year, restoreYear: value => {
  year = typeof value === 'string' && /^(20\d{2}|2100)$/.test(value) ? value : '';
 } };
})();
