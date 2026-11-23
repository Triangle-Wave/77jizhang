'use strict';

function themeTwoSelectionList(kind, body) {
  return `<div class="selection-list" data-selection-kind="${kind}">${body}</div>`;
}

function themeTwoRefundTargets({candidates, note, emptyCopy, targetAttr, renderItem}) {
  if (!candidates.length) {
    return themeTwoSelectionList('refund', `<div class="selection-empty" role="status"><p class="sheet-copy">${emptyCopy}</p></div>`);
  }
  const chevron = `${LedgerThemes.asset('budget-icons.svg')}#chevron-right`;
  const rows = candidates.map((item, index) => {
    const {merchant, meta, amount} = renderItem(item);
    return `<button type="button" class="selection-option selection-bill" ${targetAttr}="${item.id}"${index === 0 ? ' autofocus' : ''}>
      <span class="selection-main">
        <b class="selection-title">${merchant}</b>
        ${meta ? `<small class="selection-meta">${meta}</small>` : ''}
      </span>
      <span class="selection-side">
        ${amount ? `<strong class="selection-amount">${amount}</strong>` : ''}
        <svg class="budget-icon selection-arrow" aria-hidden="true"><use href="${chevron}"/></svg>
      </span>
    </button>`;
  }).join('');
  return themeTwoSelectionList('refund', `${note ? `<p class="sheet-copy selection-note">${note}</p>` : ''}<div class="selection-items">${rows}</div>`);
}

function themeTwoCurrentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function themeTwoMonthCells(viewYear, selected, todayPeriod) {
  return Array.from({length: 12}, (_, index) => {
    const monthNumber = index + 1;
    const value = `${viewYear}-${String(monthNumber).padStart(2, '0')}`;
    const isSelected = value === selected;
    const isCurrent = value === todayPeriod;
    return `<button type="button" class="month-grid-cell${isSelected ? ' is-selected' : ''}${isCurrent ? ' is-current' : ''}" data-month-value="${value}" aria-pressed="${isSelected}"${isSelected ? ' autofocus' : ''}>
      <b>${monthNumber}月</b>${isCurrent ? '<small>本月</small>' : ''}
    </button>`;
  }).join('');
}

function themeTwoYearCells(startYear, selectedYear, todayYear) {
  return Array.from({length: 12}, (_, index) => {
    const value = String(startYear + index);
    const isSelected = value === selectedYear;
    const isCurrent = value === todayYear;
    return `<button type="button" class="month-grid-cell${isSelected ? ' is-selected' : ''}${isCurrent ? ' is-current' : ''}" data-year-value="${value}" aria-pressed="${isSelected}"${isSelected ? ' autofocus' : ''}>
      <b>${value}年</b>${isCurrent ? '<small>今年</small>' : ''}
    </button>`;
  }).join('');
}

function themeTwoYearPageStart(targetYear) {
  const numeric = Math.max(2000, Math.min(2100, Number(targetYear) || new Date().getFullYear()));
  return Math.max(2000, Math.min(2089, numeric - 5));
}

document.addEventListener('click', event => {
  const picker = event.target.closest('#sheet .month-grid-picker');
  if (!picker) return;
  const mode = picker.dataset.pickerMode;
  if (mode === 'month') {
    const stepButton = event.target.closest('[data-year-step]');
    if (stepButton) {
      const selected = picker.dataset.selectedMonth;
      const today = picker.dataset.todayMonth;
      const nextYear = Math.max(2000, Math.min(2100, Number(picker.dataset.viewYear) + Number(stepButton.dataset.yearStep)));
      picker.dataset.viewYear = String(nextYear);
      picker.querySelector('.month-year-label').textContent = `${nextYear}年`;
      picker.querySelector('[data-year-step="-1"]').disabled = nextYear <= 2000;
      picker.querySelector('[data-year-step="1"]').disabled = nextYear >= 2100;
      const jump = picker.querySelector('[data-month-today]');
      const atCurrent = selected === today && String(nextYear) === today.slice(0, 4);
      jump.disabled = atCurrent;
      jump.textContent = atCurrent ? '已在本月' : '回到本月';
      picker.querySelector('.month-grid-cells').innerHTML = themeTwoMonthCells(nextYear, selected, today);
      return;
    }
    const target = event.target.closest('[data-month-value], [data-month-today]');
    if (!target) return;
    const value = target.dataset.monthValue || target.dataset.monthToday;
    const input = document.getElementById('month-picker');
    const apply = document.getElementById('month-apply');
    if (input && apply) {
      input.value = value;
      apply.click();
    }
    return;
  }
  if (mode === 'year') {
    const stepButton = event.target.closest('[data-year-page-step]');
    if (stepButton) {
      const selected = picker.dataset.selectedYear;
      const todayYear = picker.dataset.todayYear;
      const nextStart = Math.max(2000, Math.min(2089, Number(picker.dataset.startYear) + Number(stepButton.dataset.yearPageStep) * 12));
      picker.dataset.startYear = String(nextStart);
      picker.querySelector('.month-year-label').textContent = `${nextStart}–${nextStart + 11}`;
      picker.querySelector('[data-year-page-step="-1"]').disabled = nextStart <= 2000;
      picker.querySelector('[data-year-page-step="1"]').disabled = nextStart + 11 >= 2100;
      const jump = picker.querySelector('[data-year-today]');
      const inCurrentPage = Number(todayYear) >= nextStart && Number(todayYear) <= nextStart + 11;
      const atCurrent = selected === todayYear && inCurrentPage;
      jump.disabled = atCurrent;
      jump.textContent = atCurrent ? '已在本年' : '回到今年';
      picker.querySelector('.month-grid-cells').innerHTML = themeTwoYearCells(nextStart, selected, todayYear);
      return;
    }
    const target = event.target.closest('[data-year-value], [data-year-today]');
    if (!target) return;
    const value = target.dataset.yearValue || target.dataset.yearToday;
    const select = document.getElementById('stats-year-picker');
    const apply = document.getElementById('stats-year-apply');
    if (select && apply) {
      select.value = value;
      apply.click();
    }
  }
});

const ThemeTwoThemePickers = {
  "refund-original": ({result, escapeText, localTime, money}) => themeTwoRefundTargets({
    candidates: result.candidates,
    note: '核对商户、原付款金额和时间，确认后将更新原账单，并保留两次识别截图。',
    emptyCopy: '没有找到可关联的原账单。请先记录原付款，或核对支付平台和原付款金额后重新识别。',
    targetAttr: 'data-refund-target',
    renderItem: r => ({
      merchant: escapeText(r.merchant || '待补全商户'),
      meta: escapeText(localTime(r.occurredAt).replace('T', ' ')),
      amount: r.originalAmountCents == null ? '' : `<span class="selection-amount-tag">原付</span> ¥${money(r.originalAmountCents)}`,
    }),
  }),
  "screenshot-refund-original": ({candidates, refund, escapeText, shortDate, sourceNames, money, amountText}) => themeTwoRefundTargets({
    candidates,
    note: `${refund?.refunded ? `${refund.mode === 'single' ? '本次' : '累计'}退款 ¥${money(refund.refunded)} · ` : ''}核对商户、时间和金额，确认后将更新原账单。`,
    emptyCopy: '没有可关联的原账单，请核对付款截图。',
    targetAttr: 'data-shot-target',
    renderItem: item => ({
      merchant: escapeText(item.merchant || '待补全商户'),
      meta: escapeText([item.at == null ? '' : shortDate(item.at), sourceNames[item.source] || ''].filter(Boolean).join(' · ')),
      amount: item.amount == null ? '' : escapeText(amountText(item)),
    }),
  }),
  "month": ({forPlans, paymentMonth, month}) => {
    const selected = String(forPlans ? paymentMonth() : month);
    const today = themeTwoCurrentMonth();
    const viewYear = Math.max(2000, Math.min(2100, Number(selected.slice(0, 4)) || Number(today.slice(0, 4))));
    const atCurrent = selected === today;
    const chevron = `${LedgerThemes.asset('budget-icons.svg')}#chevron-right`;
    return `<div class="month-grid-picker" data-picker-mode="month" data-view-year="${viewYear}" data-selected-month="${selected}" data-today-month="${today}">
      <input id="month-picker" type="hidden" value="${selected}" min="2000-01" max="2100-12"/>
      <div class="month-legacy-hooks" hidden>
        <button type="button" id="month-prev" tabindex="-1">上个月</button>
        <button type="button" id="month-next" tabindex="-1">下个月</button>
        <button type="button" id="month-apply" tabindex="-1">确定</button>
      </div>
      <div class="month-year-bar">
        <div class="month-year-stepper">
          <button type="button" class="month-year-nav is-prev" data-year-step="-1" aria-label="上一年"${viewYear <= 2000 ? ' disabled' : ''}><svg class="budget-icon" aria-hidden="true"><use href="${chevron}"/></svg></button>
          <span class="month-year-label" role="status" aria-live="polite">${viewYear}年</span>
          <button type="button" class="month-year-nav" data-year-step="1" aria-label="下一年"${viewYear >= 2100 ? ' disabled' : ''}><svg class="budget-icon" aria-hidden="true"><use href="${chevron}"/></svg></button>
        </div>
        <button type="button" class="month-jump-current" data-month-today="${today}"${atCurrent ? ' disabled' : ''}>${atCurrent ? '已在本月' : '回到本月'}</button>
      </div>
      <div class="month-grid-cells">${themeTwoMonthCells(viewYear, selected, today)}</div>
    </div>`;
  },
  "stats-year": ({year}) => {
    const todayYear = String(new Date().getFullYear());
    const selectedYear = String(year || todayYear);
    const startYear = themeTwoYearPageStart(selectedYear);
    const atCurrent = selectedYear === todayYear;
    const chevron = `${LedgerThemes.asset('budget-icons.svg')}#chevron-right`;
    return `<div class="month-grid-picker" data-picker-mode="year" data-start-year="${startYear}" data-selected-year="${selectedYear}" data-today-year="${todayYear}">
      <input id="stats-year-picker" type="hidden" value="${selectedYear}"/>
      <div class="month-legacy-hooks" hidden><button type="button" id="stats-year-apply" tabindex="-1">确定</button></div>
      <div class="month-year-bar">
        <div class="month-year-stepper">
          <button type="button" class="month-year-nav is-prev" data-year-page-step="-1" aria-label="前十二年"${startYear <= 2000 ? ' disabled' : ''}><svg class="budget-icon" aria-hidden="true"><use href="${chevron}"/></svg></button>
          <span class="month-year-label" role="status" aria-live="polite">${startYear}–${startYear + 11}</span>
          <button type="button" class="month-year-nav" data-year-page-step="1" aria-label="后十二年"${startYear + 11 >= 2100 ? ' disabled' : ''}><svg class="budget-icon" aria-hidden="true"><use href="${chevron}"/></svg></button>
        </div>
        <button type="button" class="month-jump-current" data-year-today="${todayYear}"${atCurrent ? ' disabled' : ''}>${atCurrent ? '已在本年' : '回到今年'}</button>
      </div>
      <div class="month-grid-cells">${themeTwoYearCells(startYear, selectedYear, todayYear)}</div>
    </div>`;
  },
  "record-classification": ({draft, $, categories, customCategories, escapeText, categoryBadge}) => ('<div class="category-picker">'+(draft?.refund?'':`<div class="direction-choices"><button type="button" data-direction="EXPENSE" class="${$('direction').dataset.value==='EXPENSE'?'active':''}">支出</button><button type="button" data-direction="INCOME" class="${$('direction').dataset.value==='INCOME'?'active':''}">收入</button></div>`)+[...new Set([...categories,...(customCategories.expense||[]),...(customCategories.income||[])])].map(c=>`<button class="sheet-row" data-category="${escapeText(c)}">${categoryBadge(c)}${escapeText(c)}<span>${$('category').textContent===c?'✓':''}</span></button>`).join('')+'</div>'
  ),
  "transaction-time": ({$}) => window.ThemeTwoFieldPicker.renderSheetDateTime($('occurred-at').value),
  "export-format": ({count, showScopeSelector = false, activeBookName = '日常账本', currentCount = count, allCount = count, reimbursePendingCount = 0, reimbursePendingAmountText = '0.00', escapeText = s => s}) => (`<p class="sheet-copy export-scope" id="export-scope-summary">${showScopeSelector ? `所有月份 · 当前账本「${escapeText(activeBookName)}」已入账收支，共 ${currentCount} 笔` : `所有月份 · 全部已入账收支，共 ${count} 笔`}</p>${showScopeSelector ? `<fieldset class="export-formats export-scopes" id="export-scope-fieldset"><legend>导出范围</legend><label class="export-format export-scope-option"><input type="radio" name="export-scope" value="current" checked/><span><b>当前账本（${escapeText(activeBookName)} · ${currentCount} 笔）</b><small>仅导出当前激活账本下的已入账账单</small></span></label><label class="export-format export-scope-option"><input type="radio" name="export-scope" value="all"/><span><b>全部账本汇总（共 ${allCount} 笔）</b><small>汇总导出所有账本账单，通用 CSV 含账本列</small></span></label>${reimbursePendingCount > 0 ? `<label class="export-format export-scope-option"><input type="radio" name="export-scope" value="reimburse_pending"/><span><b>待报销财务清单（${reimbursePendingCount} 笔 · ¥${escapeText(reimbursePendingAmountText)}）</b><small>专用于提交财务报销，含标签、报销状态与记录成员</small></span></label>` : ''}</fieldset>` : ''}<fieldset class="export-formats"><legend>选择格式</legend><label class="export-format"><input type="radio" name="export-format" value="general" checked/><span><b>通用账单 CSV</b><small>保留标签、报销状态、分期期数、成员及所属账本</small></span></label><label class="export-format"><input type="radio" name="export-format" value="qianji"/><span><b>钱迹导入模板</b><small>按钱迹官方模板整理，保留标签且商户在备注</small></span></label></fieldset><p class="sheet-copy export-hint">可用 Excel / WPS 打开。金额为最终入账金额；截图请使用完整备份保存。</p><div class="sheet-actions"><button type="button" id="export-return">返回</button><button type="button" class="primary" id="export-start">选择保存位置</button></div>`
  ),
  "category-catalog": ({categoryOptions, manualOption, manualCategory}) => ('<div class="manual-sheet"><div class="manual-sheet-tools"><button type="button" id="manage-category">管理分类</button></div><div class="manual-catalog">'+categoryOptions().map(option=>manualOption(option,manualCategory)).join('')+'</div></div>'
  ),
  "stats-direction": ({rankingType}) => themeTwoSelectionList('direction', `<div class="selection-items">${['expense', 'income'].map(type => {
    const name = type === 'expense' ? '支出' : '收入';
    const active = type === rankingType;
    return `<button type="button" class="selection-option selection-choice" data-ranking-type="${type}" aria-pressed="${active}"${active ? ' autofocus' : ''}>
      <span class="selection-bar" aria-hidden="true"></span>
      <span class="selection-label">${name}</span>
      <span class="selection-check" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3.5 8.4 6.6 11.5 12.6 4.8"/></svg></span>
    </button>`;
  }).join('')}</div>`)
};
