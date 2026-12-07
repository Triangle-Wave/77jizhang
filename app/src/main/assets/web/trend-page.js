'use strict';

let trendDay = 0;

function drawTrendPage() {
 let view;
 try { view = makeTrendView(); }
 catch (error) { renderTrendError(error.message); return; }
 if (!view.days[trendDay - 1]?.selectable) trendDay = view.cutoff ? trendWeekDay(view, Math.ceil(view.cutoff / 7)) : 0;
 if (LedgerThemes.isExtended()) ThemeTwoTrend.render(view, trendDay);
 else renderTrendPage(view, trendDay);
}

function selectTrendDay(day) {
 trendDay = day;
 drawTrendPage();
 remember();
}

function retryTrendPage() { viewKey = ''; refresh(); }

function setTrendPeriod(period, direction, extra) {
 const [year, month] = period.split('-');
 const label = direction === 'income' ? '收入' : '支出';
 document.getElementById('trend-period').textContent = year + '年' + Number(month) + '月 · ' + label + (extra ? ' · ' + extra : '');
 return label;
}

const renderTrendPage = (() => {
 const weeks = document.getElementById('trend-weeks');
 const ordinal = ['一', '二', '三', '四', '五'];
 let lastMonth = '';

 function scale(cents) {
  if (!cents) return 0;
  const unit = 10 ** Math.floor(Math.log10(cents));
  return Math.ceil(cents / unit * 2) * unit / 2;
 }
 function tickAmount(cents) {
  const yuan = cents / 100;
  return yuan >= 1e8 ? (yuan / 1e8) + '亿' : yuan >= 1e4 ? (yuan / 1e4) + '万' : String(yuan);
 }
 function createWeek(start, end) {
  const week = (start - 1) / 7 + 1, label = '第' + ordinal[week - 1] + '周';
  const fold = document.createElement('section');
  fold.className = 'trend-fold';
  fold.dataset.week = week;
  fold.innerHTML = LedgerThemes.component("trend-page-create-week", {week, label, end, start});
  return fold;
 }
 weeks.addEventListener('click', event => {
  const trigger = event.target.closest('button');
  if (!trigger || trigger.disabled) return;
  if (trigger.hasAttribute('data-trend-day')) {
   const plot = trigger.closest('.trend-plot');
   if (plot && Date.now() - (plot._scrubHandledAt || 0) < 380) return;
   selectTrendDay(Number(trigger.dataset.trendDay));
  } else if (trigger.matches('.trend-week-hit[aria-expanded="false"]')) {
   const fold = trigger.closest('.trend-fold');
   selectTrendDay(Number(trigger.dataset.lastDay));
   fold.scrollIntoView({block:'nearest', inline:'nearest'});
  }
 });

 // The text is real, resizable type. Anchor the hairlines to its rendered edges, not a fixed day or amount.
 function connectLabels() {
  const fold = weeks.querySelector('[data-open="true"]');
  if (!fold) return;
  const q = selector => fold.querySelector(selector), plot = q('.trend-plot').getBoundingClientRect();
  if (!plot.width || !plot.height) return;
  const x = px => (px - plot.left) * 700 / plot.width, y = px => (px - plot.top) * 100 / plot.height;
  const dot = q('[aria-pressed="true"] .trend-point').getBoundingClientRect();
  const sx = x(dot.left + dot.width / 2), sy = y(dot.top + dot.height / 2);
  const sum = q('.trend-month-sum').getBoundingClientRect(), left = x(sum.left) - 14;
  const endY = y(sum.top + sum.height / 2);
  const callout = sx < left ? `L${left-27} ${endY} H${left}` : `L${sx} ${y(sum.bottom)-.5}`;
  q('.trend-leader').setAttribute('d', `M${sx} 103.6 V${sy} ${callout}`);
  const tag = q('.trend-peak'), stem = q('.trend-peak-stem');
  if (tag.hidden) { stem.removeAttribute('d'); return; }
  const px = parseFloat(tag.style.getPropertyValue('--peak-x')) * 7, py = parseFloat(tag.style.getPropertyValue('--peak-y'));
  tag.classList.remove('peak-below');
  let box = tag.getBoundingClientRect();
  if (box.right > sum.left && box.left < sum.right && box.top < sum.bottom + 3) {
   tag.classList.add('peak-below'); box = tag.getBoundingClientRect();
  }
  const tip = tag.classList.contains('peak-last') ? box.right : box.left;
  stem.setAttribute('d', `M${px} ${py} L${x(tip)} ${y(tag.classList.contains('peak-below') ? box.top : box.bottom)}`);
 }
 new ResizeObserver(connectLabels).observe(weeks);
 function updateWeek(fold, view, selected, ceiling, label) {
  const week = Number(fold.dataset.week), start = week * 7 - 6, end = Math.min(start + 6, view.daysInMonth);
  const open = selected >= start && selected <= end;
  const q = selector => fold.querySelector(selector);
  const columns = fold.querySelectorAll('.trend-column');
  const month = Number(view.month.slice(5));
  let peak = null, segments = '', contiguous = false;
  const y = cents => ceiling ? 100 - (100 * cents / ceiling) : 100;
  fold.dataset.open = open;
  fold.classList.toggle('trend-flat', !ceiling);
  q('.trend-range').textContent = month + '月' + start + '日—' + end + '日';
  const tick = q('.trend-y-high');
  tick.textContent = ceiling ? tickAmount(ceiling) : '';
  tick.classList.toggle('compact', tick.textContent.length > 3);
  columns.forEach((button, i) => {
   const day = start + i, row = view.days[day - 1], selectedPoint = open && day === selected;
   const valid = Boolean(row && row.selectable);
   button.disabled = !open || !valid;
   button.classList.toggle('is-future', !valid);
   button.classList.toggle('has-amount', valid && row.amountCents > 0);
   button.setAttribute('aria-pressed', String(selectedPoint));
   button.setAttribute('aria-label', valid ? day + '日，当日' + label + money(row.amountCents) + '元' : day + '日，未发生');
   if (!valid) {contiguous = false;return;}
   const height = y(row.amountCents), x = i * 100 + 50;
   button.style.setProperty('--point-y', height + '%');
   segments += (contiguous ? ' L' : ' M') + x + ' ' + height;
   contiguous = true;
   if (!peak || row.amountCents > peak.amountCents) peak = row;
  });
  q('.trend-daily-path').setAttribute('d',segments);
  const trigger = q('.trend-week-hit');
  const latest = trendWeekDay(view, week);
  trigger.setAttribute('aria-label','第' + ordinal[week - 1] + '周，' + q('.trend-range').textContent);
  trigger.setAttribute('aria-expanded',String(open));
  trigger.setAttribute('aria-disabled', String(open || !latest));
  trigger.disabled = !latest;
  trigger.dataset.lastDay = latest;
  const readout = q('.trend-readout');
  readout.setAttribute('aria-hidden', String(!open));
  if (!open) return;
  const day = view.days[selected - 1];
  q('.trend-day-name').textContent = selected + '日 · 当日' + label;
  q('.trend-day-amount').textContent = '¥' + money(day.amountCents);
  q('.trend-month-sum').textContent = '截至当日累计 ¥' + money(day.cumulativeCents);
  readout.classList.toggle('long-amount', money(day.amountCents).length > 9);
  const peakTag = q('.trend-peak');
  peakTag.hidden = !peak || !peak.amountCents || peak.day === selected;
  if (!peakTag.hidden) {
   peakTag.textContent = money(peak.amountCents);
   peakTag.style.setProperty('--peak-x', (peak.day - start + .5) * 100 / 7 + '%');
   peakTag.style.setProperty('--peak-y', y(peak.amountCents) + '%');
   peakTag.classList.toggle('peak-last', peak.day - start > 3);
  }
 }
 function bindWeekPlotScrub(fold) {
  if (!window.LedgerThemes?.isExtended?.() || !window.LedgerChartScrub) return;
  const plot = fold.querySelector('.trend-plot');
  if (!plot || plot._scrubBound) return;
  plot._scrubBound = true;
  window.LedgerChartScrub.attach(plot, {
   slotSelector: '.trend-column',
   toggleOnSecondTap: false,
   getCount: () => plot.querySelectorAll('.trend-column').length,
   isValidIndex: idx => {
    const col = plot.querySelectorAll('.trend-column')[idx];
    return Boolean(col && !col.classList.contains('is-future') && fold.dataset.open === 'true');
   },
   getActiveIndex: () => Array.from(plot.querySelectorAll('.trend-column')).findIndex(col => col.getAttribute('aria-pressed') === 'true'),
   onScrub: idx => {
    const col = plot.querySelectorAll('.trend-column')[idx];
    if (!col) return;
    plot._scrubHandledAt = Date.now();
    const day = Number(col.dataset.trendDay);
    if (day && day !== trendDay) selectTrendDay(day);
   },
   onCommit: idx => {
    const col = plot.querySelectorAll('.trend-column')[idx];
    if (!col) return;
    plot._scrubHandledAt = Date.now();
    const day = Number(col.dataset.trendDay);
    if (day && day !== trendDay) selectTrendDay(day);
   },
  });
 }
 return (view,selectedDay) => {
  const zeroCount = view.direction === 'expense' && typeof ledgerView?.summary?.zeroSpendDays === 'number' && Number(ledgerView?.summary?.elapsedDays || 0) > 0
   ? `零消费 ${Number(ledgerView.summary.zeroSpendDays)} 天`
   : '';
  const label = setTrendPeriod(view.month, view.direction, zeroCount);
  const count = selectedDay ? Math.ceil(view.cutoff / 7) : 0;
  if (view.month !== lastMonth || weeks.children.length !== count || weeks.classList.contains('is-empty')) {
   weeks.replaceChildren();
   weeks.classList.toggle('is-empty', !count);
   if (!count) weeks.textContent = '暂无记录';
   for (let n=count;n>0;n--) weeks.append(createWeek(n*7-6,Math.min(n*7, view.daysInMonth)));
   lastMonth = view.month;
  }
  const ceiling = scale(view.peakCents);
  for (const fold of weeks.children) {
   updateWeek(fold,view,selectedDay,ceiling,label);
   bindWeekPlotScrub(fold);
  }
  connectLabels();
 };
})();

function renderTrendError(reason) {
 if (LedgerThemes.isExtended() && ThemeTwoTrend.showMonthError(reason)) return;
 setTrendPeriod(month, filter);
 const weeks = document.getElementById('trend-weeks');
 weeks.classList.add('is-empty');
 weeks.innerHTML = LedgerThemes.component("trend-page-render-trend-error");
 weeks.firstElementChild.textContent = reason;
}
