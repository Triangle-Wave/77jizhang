'use strict';

const ThemeTwoTrend = (() => {
  const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
  const currency = cents => '¥' + money(cents);
  const dayText = (period, day) => Number(period.slice(5)) + '月' + day + '日';
  let bound = false, week = false, monthScroll = 0;
  let chartKey = '', detailKey = '', dayContext, cursor;
  let lastView = null, lastLabel = '', overviewReset = false;

  function markup(assets) {
    return `<div id="trend-month">
      <div class="trend-month-error" id="trend-month-error" hidden>
        <p role="alert"></p><button type="button" class="load-more-records" id="trend-month-retry">重试</button>
      </div>
      <div id="trend-month-content">
        <section class="trend-month-card" aria-label="月概览">
          <dl id="trend-month-metrics"></dl>
          <div id="trend-month-chart">
            <div id="trend-month-callout"><output></output></div>
            <div class="trend-month-plot">
              <div id="trend-month-bars" role="toolbar" aria-label="每日柱图"></div>
              <div id="trend-scrub-line" class="trend-scrub-line" hidden aria-hidden="true"></div>
              <div id="trend-month-average" aria-hidden="true"></div>
            </div>
            <div id="trend-month-axis" aria-hidden="true"></div>
          </div>
          <footer class="trend-month-actions">
            <span id="trend-month-avg-pill" class="trend-month-avg-pill" hidden></span>
            <button type="button" id="trend-open-week">按周查看
              <svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg>
            </button>
          </footer>
        </section>
        <section class="trend-month-card" aria-labelledby="trend-calendar-title">
          <div class="trend-month-card-heading">
            <h2 id="trend-calendar-title">消费热力日历</h2>
            <span class="trend-calendar-legend"><span id="trend-zero-legend"></span><span>偏高</span></span>
          </div>
          <table id="trend-calendar" role="grid" aria-labelledby="trend-calendar-title">
            <thead><tr>${weekdays.map(label => `<th scope="col">${label}</th>`).join('')}</tr></thead><tbody></tbody>
          </table>
        </section>
        <section class="trend-month-card trend-day-card" aria-labelledby="trend-day-heading">
          <div class="trend-month-card-heading"><h2 id="trend-day-heading">当日明细</h2><span id="trend-day-summary"></span></div>
          <ul id="trend-day-rows"></ul>
          <p id="trend-day-empty" class="trend-day-empty" hidden>暂无记录</p>
          <div id="trend-day-error" class="trend-month-error" hidden>
            <p role="alert"></p><button type="button" class="load-more-records" id="trend-day-retry">重试</button>
          </div>
          <button type="button" class="load-more-records" id="trend-day-more" hidden>加载更多账单</button>
        </section>
      </div>
    </div>`;
  }

  function bind() {
    if (bound) return;
    bound = true;
    $('trend-month-retry').onclick = retryTrendPage;
    $('trend-day-retry').onclick = () => { detailKey = ''; retryTrendPage(); };
    $('trend-day-more').onclick = loadDetails;
    $('trend-open-week').onclick = openWeek;
    $('trend-period').onclick = () => {
      if (typeof chooseMonth !== 'function') return;
      week = false;
      monthScroll = 0;
      chooseMonth();
      if ($('sheet-title')) $('sheet-title').textContent = '选择趋势月份';
    };
    $('trend-month').addEventListener('click', event => {
      const inBars = event.target.closest('#trend-month-bars');
      const button = event.target.closest('button');
      if (button?.hasAttribute('data-month-day') && inBars && Date.now() - ($('trend-month-bars')._scrubHandledAt || 0) < 380) {
        return;
      }
      if (!button && !inBars && event.target.closest('.trend-month-card') && !overviewReset && lastView) {
        if (event.target.closest('#trend-calendar, #trend-day-rows')) return;
        window.LedgerHaptics?.step?.();
        resetToOverview();
        return;
      }
      if (!button || button.disabled) return;
      if (button.hasAttribute('data-month-day')) {
        overviewReset = false;
        selectTrendDay(Number(button.dataset.monthDay));
      } else if (button.hasAttribute('data-record')) {
        openRecord(Number(button.dataset.record), {trigger:button});
      }
    });
    for (const id of ['trend-month-bars', 'trend-calendar']) $(id).addEventListener('keydown', moveFocus);
    const callout = $('trend-month-callout');
    const observeCallout = new ResizeObserver(placeCallout);
    observeCallout.observe(callout);
    observeCallout.observe(callout.firstElementChild);
    const bars = $('trend-month-bars');
    if (bars && window.LedgerChartScrub) {
      window.LedgerChartScrub.attach(bars, {
        slotSelector: '[data-month-day]',
        getCount: () => lastView?.daysInMonth || 0,
        isValidIndex: idx => Boolean(lastView?.days[idx]?.selectable),
        getActiveIndex: () => overviewReset ? -1 : (typeof trendDay === 'number' && trendDay > 0 ? trendDay - 1 : -1),
        onScrub: idx => {
          if (!lastView) return;
          bars._scrubHandledAt = Date.now();
          overviewReset = false;
          const dayNum = idx + 1;
          if (typeof trendDay !== 'undefined') trendDay = dayNum;
          paintSelection(lastView, dayNum, true);
          paintScrubMetrics(lastView, dayNum, lastLabel);
        },
        onCommit: idx => {
          if (!lastView) return;
          bars._scrubHandledAt = Date.now();
          overviewReset = false;
          selectTrendDay(idx + 1);
        },
        onReset: () => {
          bars._scrubHandledAt = Date.now();
          resetToOverview();
        },
      });
    }
  }

  function moveFocus(event) {
    const container = event.currentTarget, target = event.target;
    if (!target.matches('[data-month-day]') || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const calendar = container.id === 'trend-calendar';
    const delta = {ArrowLeft:-1, ArrowRight:1, ArrowUp:calendar ? -7 : 0, ArrowDown:calendar ? 7 : 0}[event.key];
    if (!delta) return;
    const end = Number($('trend-month-chart').style.getPropertyValue('--trend-days'));
    for (let day = Number(target.dataset.monthDay) + delta; day >= 1 && day <= end; day += delta) {
      const next = container.querySelector(`[data-month-day="${day}"]:not(:disabled)`);
      if (!next) continue;
      event.preventDefault();
      overviewReset = false;
      selectTrendDay(day);
      next.focus();
      break;
    }
  }

  function reset() { week = false; monthScroll = 0; }

  function mode() {
    $('trend').dataset.trendMode = week ? 'week' : 'month';
    $('trend-month').hidden = week;
    $('trend-weeks').hidden = !week;
  }

  function openWeek() {
    monthScroll = $('trend').scrollTop;
    week = true;
    drawTrendPage();
    $('trend').scrollTop = 0;
    $('trend-back').focus({preventScroll:true});
    $('trend-weeks').querySelector('[data-open="true"]')?.scrollIntoView({block:'nearest'});
  }

  function backToMonth() {
    if (!week) return false;
    week = false;
    drawTrendPage();
    $('trend').scrollTop = monthScroll;
    $('trend-open-week').focus({preventScroll:true});
    return true;
  }

  function labelPeriod(period, direction) {
    const directionLabel = setTrendPeriod(period, direction);
    if (expenseDetail && (expenseDetail.category || expenseDetail.except.length)) {
      $('trend-period').textContent = `${$('trend-period').textContent} · ${expenseName()}`;
    }
    $('trend-period').title = $('trend-period').textContent;
    $('trend-back').setAttribute('aria-label', week ? '返回月览' : '返回账单');
    return directionLabel;
  }

  function dayState(day, average) {
    if (!day?.selectable) return 'future';
    if (!day.posted) return 'zero';
    return day.amountCents > average ? 'high' : 'normal';
  }

  function dayButton(view, number, label, average, calendar) {
    const day = view.days[number - 1], state = dayState(day, average);
    const stateText = {future:'未到', zero:'零'+label, high:'偏高', normal:''}[state];
    const title = [dayText(view.month, number),
      day?.selectable ? label + ' ' + currency(day.amountCents) + '，' + day.count + '笔' : '', stateText].filter(Boolean).join('，');
    const height = view.peakCents && day?.selectable ? day.amountCents / view.peakCents * 100 : 0;
    return `<button type="button" data-month-day="${number}" data-activity="${state}" tabindex="-1"
      aria-label="${title}" aria-pressed="false"${state === 'future' ? ' disabled' : ''}>${calendar ? number :
        `<span class="trend-month-bar" style="--bar-height:${height}%" aria-hidden="true"></span>`}</button>`;
  }

  function paintOverviewMetrics(view, label) {
    const elapsedDays = view.days.filter(row => row.day <= view.elapsed);
    const total = view.days.reduce((sum, row) => sum + (row.selectable ? row.amountCents : 0), 0);
    const zero = elapsedDays.filter(row => !row.posted).length;
    const peak = view.peakCents && view.days.find(row => row.amountCents === view.peakCents);
    $('trend-month-metrics').innerHTML = `<div><dt>本月${label}</dt><dd>${currency(total)}</dd></div>
      <div><dt>单日峰值${peak ? '（' + peak.day + '日）' : ''}</dt><dd>${peak ? currency(peak.amountCents) : '—'}</dd></div>
      <div><dt>零${label}天数</dt><dd>${zero}<small>天</small></dd></div>`;
  }

  function paintScrubMetrics(view, dayNum, label) {
    const row = view.days[dayNum - 1];
    if (!row) {
      paintOverviewMetrics(view, label);
      return;
    }
    let deltaText = '首日基线';
    if (dayNum > 1) {
      const prevRow = view.days[dayNum - 2];
      const prev = prevRow ? Number(prevRow.amountCents || 0) : 0;
      const cur = Number(row.amountCents || 0);
      if (prev > 0) {
        const pct = Math.round(((cur - prev) * 100) / prev);
        deltaText = (pct > 0 ? '+' : '') + pct + '%';
      } else if (cur > 0) {
        deltaText = '新增' + label;
      } else {
        deltaText = '持平';
      }
    }
    $('trend-month-metrics').innerHTML = `<div><dt>${dayText(view.month, dayNum)}${label}</dt><dd>${currency(row.amountCents)}</dd></div>
      <div><dt>当日笔数</dt><dd>${row.count}<small>笔</small></dd></div>
      <div><dt>较前一日</dt><dd>${deltaText}</dd></div>`;
  }

  function placeScrubLine(show) {
    const line = $('trend-scrub-line');
    if (!line) return;
    const bars = $('trend-month-bars');
    const selected = bars?.querySelector('[aria-pressed="true"]');
    if (!show || !selected || !bars) {
      line.hidden = true;
      return;
    }
    const plotRect = bars.parentElement.getBoundingClientRect();
    const barRect = selected.getBoundingClientRect();
    if (!plotRect.width) {
      line.hidden = true;
      return;
    }
    const left = barRect.left + barRect.width / 2 - plotRect.left;
    line.style.left = left.toFixed(1) + 'px';
    line.hidden = false;
  }

  function resetToOverview() {
    overviewReset = true;
    for (const button of $('trend-month-bars')?.querySelectorAll('[data-month-day]') || []) {
      button.setAttribute('aria-pressed', 'false');
    }
    const callout = $('trend-month-callout');
    if (callout?.firstElementChild) callout.firstElementChild.textContent = '';
    const line = $('trend-scrub-line');
    if (line) line.hidden = true;
    if (lastView) paintOverviewMetrics(lastView, lastLabel);
  }

  function paintMonth(view, label) {
    const elapsedDays = view.days.filter(row => row.day <= view.elapsed);
    const average = view.elapsed ? elapsedDays.reduce((sum, row) => sum + row.amountCents, 0) / view.elapsed : 0;
    paintOverviewMetrics(view, label);
    $('trend-month-chart').style.setProperty('--trend-days', view.daysInMonth);
    $('trend-month-bars').innerHTML = Array.from({length:view.daysInMonth}, (_, i) => dayButton(view, i + 1, label, average, false)).join('');
    $('trend-month-axis').innerHTML = [1,5,10,15,20,25,view.daysInMonth].map(day =>
      `<span style="grid-column:${day}">${day}日</span>`).join('');
    const line = $('trend-month-average');
    const avgPill = $('trend-month-avg-pill');
    line.hidden = !view.elapsed || !view.peakCents;
    if (avgPill) {
      avgPill.hidden = line.hidden;
      if (!line.hidden) avgPill.textContent = '日均 ' + currency(Math.round(average));
    }
    if (!line.hidden) {
      line.style.bottom = Math.min(1, average / view.peakCents) * 100 + '%';
    }
    const [year, monthNumber] = view.month.split('-').map(Number);
    const start = new Date(year, monthNumber - 1, 1).getDay();
    const weeks = Math.ceil((start + view.daysInMonth) / 7);
    $('trend-calendar').tBodies[0].innerHTML = Array.from({length:weeks}, (_, index) => `<tr>${
      Array.from({length:7}, (_, column) => {
        const day = index * 7 + column + 1 - start;
        return day >= 1 && day <= view.daysInMonth ? `<td>${dayButton(view, day, label, average, true)}</td>` : '<td></td>';
      }).join('')
    }</tr>`).join('');
    $('trend-calendar-title').textContent = label === '收入' ? '收入热力日历' : '消费热力日历';
    $('trend-zero-legend').textContent = '零' + label;
  }

  function paintSelection(view, number, showLine = !overviewReset) {
    for (const button of $('trend-month').querySelectorAll('[data-month-day]')) {
      const selected = Number(button.dataset.monthDay) === number;
      button.setAttribute('aria-pressed', String(selected));
      button.tabIndex = selected ? 0 : -1;
    }
    const row = view.days[number - 1], callout = $('trend-month-callout');
    callout.firstElementChild.textContent = row ? `${dayText(view.month, number)} · ${currency(row.amountCents)} · ${row.count}笔` : '';
    placeCallout();
    placeScrubLine(showLine && number > 0);
    $('trend-open-week').disabled = !number;
  }

  function placeCallout() {
    const callout = $('trend-month-callout'), output = callout.firstElementChild;
    const selected = $('trend-month-bars').querySelector('[aria-pressed="true"]');
    if (!selected || !callout.clientWidth) return;
    const frame = callout.getBoundingClientRect(), bar = selected.getBoundingClientRect();
    const center = bar.left + bar.width / 2 - frame.left;
    const width = output.getBoundingClientRect().width;
    const shift = Math.max(0, Math.min(center - width / 2, frame.width - width));
    output.style.setProperty('--callout-shift', shift + 'px');
    output.style.setProperty('--callout-tip', center - shift + 'px');
  }

  function detailRow(record) {
    const income = record.direction === 'INCOME';
    const amount = (income ? '+' : '−') + currency(record.amountCents);
    return `<li><button type="button" class="trend-day-row" data-record="${record.id}">
      ${ledgerIcon(record)}<span class="trend-day-copy"><b>${escapeText(record.merchant || '待补全商户')}</b>
      <small>${localTime(record.occurredAt).slice(11)} · ${escapeText(captureName(record))}</small></span>
      <strong class="trend-day-amount">${amount}</strong></button></li>`;
  }

  function loadDetails() {
    const {book, period, day, direction, scope, revision} = dayContext;
    const more = $('trend-day-more'), error = $('trend-day-error');
    more.hidden = true;
    error.hidden = true;
    let result;
    try {
      result = JSON.parse(native.trendDayPage(book, period, day, direction, scope,
        cursor?.occurredAt ?? 0, cursor?.id ?? 0, revision));
      if (!result.ok) throw Error(result.error);
    } catch (failure) {
      error.querySelector('p').textContent = failure.message;
      error.hidden = false;
      return;
    }
    $('trend-day-rows').insertAdjacentHTML('beforeend', result.records.map(detailRow).join(''));
    cursor = result.nextCursor;
    more.hidden = !result.hasMore;
  }

  function renderDetails(view, number, context, key) {
    if (detailKey === key) return;
    detailKey = key;
    dayContext = {...context, day:number};
    cursor = null;
    const selected = view.days[number - 1];
    const [year, monthNumber] = view.month.split('-').map(Number);
    $('trend-day-heading').textContent = selected ?
      dayText(view.month, number) + ' · 周' + weekdays[new Date(year, monthNumber - 1, number).getDay()] : '当日明细';
    $('trend-day-summary').textContent = selected ? `${selected.count}笔 · ${currency(selected.amountCents)}` : '';
    $('trend-day-rows').replaceChildren();
    $('trend-day-error').hidden = $('trend-day-more').hidden = true;
    $('trend-day-empty').hidden = Boolean(selected?.count);
    if (selected?.count) loadDetails();
  }

  function render(view, number) {
    bind();
    mode();
    if (week) { renderTrendPage(view, number); labelPeriod(view.month, view.direction); return; }
    const label = labelPeriod(view.month, view.direction);
    $('trend-month-error').hidden = true;
    $('trend-month-content').hidden = false;
    lastView = view;
    lastLabel = label;
    const context = {book:ledgerView.summary.plans.book, period:view.month, direction:view.direction.toUpperCase(),
      scope:expenseScope(), revision:dataRevision};
    const nextKey = JSON.stringify([context, view.elapsed]);
    if (nextKey !== chartKey) {
      overviewReset = true;
      paintMonth(view, label);
      chartKey = nextKey;
    }
    if (overviewReset) {
      paintOverviewMetrics(view, label);
      paintSelection(view, number, false);
    } else {
      paintScrubMetrics(view, number, label);
      paintSelection(view, number, true);
    }
    renderDetails(view, number, context, nextKey + ':' + number);
  }

  function showMonthError(reason) {
    if (week) return false;
    bind();
    mode();
    labelPeriod(month, filter);
    detailKey = '';
    $('trend-month-content').hidden = true;
    const error = $('trend-month-error');
    error.querySelector('p').textContent = reason;
    error.hidden = false;
    return true;
  }

  return {markup, reset, backToMonth, render, showMonthError};
})();
