'use strict';

const ThemeTwoMonthlyBudget = {
  "monthly-budget-settings": ({assets}) => `
    <dialog id="monthly-budget-settings" aria-labelledby="mb-title">
      <header class="mb-heading">
        <button class="back" id="mb-back" type="button" aria-label="返回" autofocus><i class="fa-solid fa-angle-left" aria-hidden="true"></i></button>
        <h1 id="mb-title">月度预算设置</h1>
        <button id="mb-month" type="button" aria-haspopup="dialog"><span></span><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-down"/></svg></button>
      </header>
      <div id="mb-read-error" hidden>
        <p role="alert"></p><button class="load-more-records" type="button" id="mb-retry">重试</button>
      </div>
      <form id="mb-form" method="post" aria-labelledby="mb-title" hidden>
        <div class="mb-scroll">
          <section class="mb-card mb-summary" aria-label="预算概览">
            <div class="mb-amount-head">
              <span id="mb-total-label">月度总预算（元）</span>
              <div class="mb-spent"><span id="mb-spent"></span><strong id="mb-spent-status" hidden></strong></div>
            </div>
            <button id="mb-total" type="button" aria-haspopup="dialog">
              <strong id="mb-amount"></strong><i class="fa-solid fa-pen" aria-hidden="true"></i>
            </button>
            <progress id="mb-allocation" aria-label="分类已分配占月度总预算" hidden></progress>
            <div class="mb-allocation-legend">
              <span>已分配 <b id="mb-assigned"></b></span>
              <span>机动未分配 <b id="mb-flexible"></b></span>
            </div>
            <p class="mb-error" id="mb-allocation-error" role="alert" hidden></p>
            <label class="mb-setting" for="mb-carry">
              <span>每月自动延续预算</span>
              <span class="payment-switch"><input class="sr-only" id="mb-carry" type="checkbox" name="carryForward" role="switch"/><span aria-hidden="true"></span></span>
            </label>
            <label class="mb-setting" for="mb-warn">
              <span>预算预警（80%）</span>
              <span class="payment-switch"><input class="sr-only" id="mb-warn" type="checkbox" name="warnAt80" role="switch"/><span aria-hidden="true"></span></span>
            </label>
          </section>
          <section class="mb-categories" aria-labelledby="mb-category-title">
            <header><h2 id="mb-category-title"></h2>
              <button id="mb-add" type="button" aria-haspopup="dialog"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#plus"/></svg>添加分类</button>
            </header>
            <div class="mb-card" id="mb-categories"></div>
            <p class="mb-flexible-note" id="mb-flexible-note" hidden></p>
          </section>
        </div>
        <footer class="mb-footer">
          <p class="mb-error" id="mb-save-error" role="alert" hidden></p>
          <button id="mb-save" type="submit">保存预算设置</button>
        </footer>
      </form>
    </dialog>`
};

window.LedgerMonthlyBudget = (() => {
  const validMonth = /^(?:20[0-9]{2}|2100)-(?:0[1-9]|1[0-2])$/;
  const maxAmount = 99_999_999_999;
  const monthName = period => period.slice(0, 4) + '年' + Number(period.slice(5)) + '月';
  const message = (element, text) => { element.textContent = text; element.hidden = !text; };
  const status = (spent, limit, warn) => spent > limit ? '已超支' : spent === limit ? '已用完' :
    warn && spent * 5 >= limit * 4 ? '接近限额' : '';
  const allocated = draft => [...draft.limits.values()].reduce((sum, limit) => sum + limit, 0);
  const snapshot = draft => JSON.stringify([draft.amount, draft.carryForward, draft.warnAt80, [...draft.limits]]);
  let panel, editor, draft;

  function child(title, html) {
    showSheet(title, html);
    $('sheet').dataset.planBook = editor.book;
  }

  function mount() {
    document.body.insertAdjacentHTML('beforeend', LedgerThemes.overlay("monthly-budget-settings", {assets: LedgerThemes.asset('')}));
    panel = $('monthly-budget-settings');
    panel.addEventListener('cancel', event => { event.preventDefault(); back(false); });
    $('mb-back').onclick = event => back(event.detail > 0);
    $('mb-month').onclick = chooseBudgetMonth;
    $('mb-total').onclick = () => editAmount(null);
    $('mb-add').onclick = chooseCategory;
    $('mb-categories').onclick = event => {
      const row = event.target.closest('[data-mb-category]');
      if (row) editAmount(row.dataset.mbCategory);
    };
    $('mb-form').onchange = event => {
      if (event.target.id === 'mb-carry') draft.carryForward = event.target.checked;
      if (event.target.id === 'mb-warn') draft.warnAt80 = event.target.checked;
      render();
    };
    $('mb-form').onsubmit = save;
    $('mb-retry').onclick = () => load(editor.period);
  }

  function open(period, animate) {
    if (!panel) mount();
    if (panel.open) return;
    panel.toggleAttribute('data-budget-motion', animate);
    editor = {book: planOverview().book, period};
    load(period);
    panel.showModal();
  }

  function load(period) {
    editor.period = period;
    $('mb-month').querySelector('span').textContent = monthName(period);
    $('mb-form').hidden = true;
    const error = $('mb-read-error');
    error.hidden = true;
    draft = null;
    let data;
    try {
      data = JSON.parse(native.monthlyBudget(editor.book, period));
      if (!data.ok) throw Error(data.error);
    } catch (failure) {
      error.querySelector('p').textContent = failure.message;
      error.hidden = false;
      return;
    }
    editor.spent = data.spent;
    editor.expenses = new Map(data.expenses.map(row => [row.name, row.amount]));
    draft = {
      amount: data.amount, carryForward: data.carryForward, warnAt80: data.warnAt80,
      limits: new Map(data.limits.map(row => [row.name, row.amount]))
    };
    editor.original = snapshot(draft);
    $('mb-form').hidden = false;
    panel.querySelector('.mb-scroll').scrollTop = 0;
    render();
  }

  function categoryRow(name, limit) {
    const spent = editor.expenses.get(name) ?? 0;
    const percentage = Math.floor(spent * 100 / limit);
    const warning = status(spent, limit, draft.warnAt80);
    const title = `${name}，已支${fullPlanMoney(spent)}，限额${fullPlanMoney(limit)}，已用${percentage}%${warning ? '，'+warning : ''}，编辑限额`;
    return `<button type="button" class="mb-category" data-mb-category="${escapeText(name)}" aria-label="${escapeText(title)}" aria-haspopup="dialog">
      ${categoryBadge(name)}
      <span class="mb-category-label"><b>${escapeText(name)}</b><small>已支 ${fullPlanMoney(spent)}</small></span>
      <span class="mb-category-usage" aria-hidden="true"><span>${percentage}%${warning ? ` <small>${warning}</small>` : ''}</span>
        <span class="mb-usage-track" data-unused="${spent === 0}"><span style="inline-size:${Math.min(100, spent / limit * 100)}%"></span></span>
      </span>
      <span class="mb-category-limit"><b>${planCurrency(limit)}</b>
        <svg class="budget-icon" aria-hidden="true"><use href="${LedgerThemes.asset('budget-icons.svg')}#chevron-right"/></svg>
      </span>
    </button>`;
  }

  function render() {
    const {amount, carryForward, warnAt80, limits} = draft;
    const sum = allocated(draft);
    const flexible = amount === null || sum > amount ? null : amount - sum;
    $('mb-amount').textContent = amount === null ? '设置总预算' : fullPlanMoney(amount);
    $('mb-total').setAttribute('aria-label', amount === null ? '设置月度总预算' : `编辑月度总预算，${fullPlanMoney(amount)}`);
    $('mb-total').classList.toggle('mb-unset', amount === null);
    $('mb-spent').textContent = `${Number(editor.period.slice(5))}月已支 ${fullPlanMoney(editor.spent)}`;
    message($('mb-spent-status'), amount === null ? '' : status(editor.spent, amount, warnAt80));
    const track = $('mb-allocation');
    track.hidden = amount === null;
    if (amount !== null) {
      track.max = amount;
      track.value = Math.min(sum, amount);
    }
    $('mb-assigned').textContent = planCurrency(sum);
    $('mb-flexible').textContent = flexible === null ? '—' : planCurrency(flexible);
    message($('mb-allocation-error'), amount !== null && sum > amount ? `分类限额合计超出总预算 ${planCurrency(sum - amount)}` : '');
    $('mb-carry').checked = carryForward;
    $('mb-warn').checked = warnAt80;
    $('mb-category-title').textContent = `分类限额（${limits.size}）`;
    setPlanRows($('mb-categories'), limits.size ? [...limits].map(([name, limit]) => categoryRow(name, limit)).join('') :
      '<p class="mb-empty">暂无分类限额</p>');
    message($('mb-flexible-note'), flexible === null ? '' : `其他分类共享 ${planCurrency(flexible)} 机动预算`);
    message($('mb-save-error'), '');
    $('mb-save').textContent = '保存预算设置';
  }

  function finishClose() {
    panel.close();
    panel.inert = false;
    panel.removeAttribute('data-budget-leaving');
    editor = draft = null;
  }

  function close(animate = true) {
    closeSheet(false);
    if (!animate) { finishClose(); return; }
    if (panel.inert) return;
    panel.setAttribute('data-budget-leaving', '');
    const exit = panel.getAnimations().find(animation => animation.transitionProperty === 'transform');
    if (!exit) { finishClose(); return; }
    // Keep the modal and its backdrop in the top layer until the exit settles.
    panel.inert = true;
    const closingEditor = editor;
    exit.onfinish = exit.oncancel = () => { if (editor === closingEditor) finishClose(); };
  }

  function discardBefore(action) {
    if (!draft || snapshot(draft) === editor.original) { action(); return; }
    child('放弃修改？', '<p class="sheet-copy">本月预算还没有保存。</p><div class="sheet-actions"><button type="button" id="mb-keep">继续编辑</button><button type="button" id="mb-discard">放弃修改</button></div>');
    $('mb-keep').onclick = () => closeSheet(false);
    $('mb-discard').onclick = action;
  }

  function back(animate = true) {
    if (!panel?.open) return false;
    if (!panel.inert) discardBefore(() => close(animate));
    return true;
  }

  function chooseBudgetMonth() {
    child('选择预算月份', LedgerThemes.picker("month", {forPlans: false, scene: 'budget', month: editor.period}));
    const input = $('month-picker');
    input.required = true;
    input.setAttribute('aria-label', '预算月份');
    input.oninput = () => input.setCustomValidity('');
    function shift(delta) {
      const [year, number] = (input.value || editor.period).split('-').map(Number);
      const moved = (year - 2000) * 12 + number - 1 + delta;
      if (moved < 0 || moved > 1211) return;
      input.value = (2000 + Math.floor(moved / 12)) + '-' + String(moved % 12 + 1).padStart(2, '0');
      input.setCustomValidity('');
    }
    $('month-prev').onclick = () => shift(-1);
    $('month-next').onclick = () => shift(1);
    $('month-apply').onclick = () => {
      const value = input.value;
      if (!validMonth.test(value)) {
        input.setCustomValidity('请选择有效月份');
        input.reportValidity();
        return;
      }
      if (value === editor.period) { closeSheet(false); return; }
      discardBefore(() => { closeSheet(false); load(value); $('mb-month').focus({preventScroll: true}); });
    };
  }

  function chooseCategory() {
    const names = [...new Set(categoryOptions('expense').map(([name]) => name))].filter(name => !draft.limits.has(name));
    if (!names.length) {
      child('添加支出分类', '<p class="sheet-copy">支出分类都已设置限额。</p>');
      return;
    }
    const rows = names.map(name =>
      `<button type="button" class="sheet-row" data-mb-choice="${escapeText(name)}">${categoryBadge(name)}<span>${escapeText(name)}</span></button>`);
    child('添加支出分类', `<div class="mb-category-choices">${rows.join('')}</div>`);
    $('sheet-content').querySelector('.mb-category-choices').onclick = event => {
      const choice = event.target.closest('[data-mb-choice]');
      if (choice) editAmount(choice.dataset.mbChoice);
    };
  }

  function editAmount(name) {
    const total = name === null;
    const limit = total ? draft.amount : draft.limits.get(name);
    const exists = !total && draft.limits.has(name);
    const label = total ? '月度总预算（元）' : '分类限额（元）';
    child(total ? '编辑总预算' : name, `<form class="plan-form" method="post" aria-labelledby="sheet-title" novalidate>
      ${planField('amount', label, limit == null ? '' : planInputMoney(limit))}
      <p class="account-field-error" id="mb-amount-error" role="alert" hidden></p>
      <div class="sheet-actions">${exists ? '<button id="mb-remove" type="button">移除限额</button>' :
        '<button id="mb-cancel-amount" type="button">取消</button>'}<button class="primary" type="submit">确定</button></div>
    </form>`);
    const form = $('sheet-content').querySelector('form');
    const input = form.elements.namedItem('amount');
    const error = $('mb-amount-error');
    input.oninput = () => {
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
      message(error, '');
    };
    const finish = () => {
      closeSheet(false);
      render();
      const row = [...$('mb-categories').children].find(item => item.dataset.mbCategory === name);
      (total ? $('mb-total') : row || $('mb-add')).focus({preventScroll: true});
    };
    if (exists) $('mb-remove').onclick = () => { draft.limits.delete(name); finish(); };
    else $('mb-cancel-amount').onclick = () => closeSheet(false);
    form.onsubmit = event => {
      event.preventDefault();
      const raw = input.value.trim();
      const cents = /^\d+(?:\.\d{1,2})?$/.test(raw) ? Math.round(Number(raw) * 100) : 0;
      if (cents <= 0 || cents > maxAmount) {
        message(error, '请输入 0.01 至 999,999,999.99 元，最多两位小数');
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', error.id);
        input.focus();
        return;
      }
      if (total) draft.amount = cents; else draft.limits.set(name, cents);
      finish();
    };
  }

  function save(event) {
    event.preventDefault();
    const button = $('mb-save');
    if (button.disabled) return;
    const {amount, carryForward, warnAt80, limits} = draft;
    if (amount === null || allocated(draft) > amount) {
      message($('mb-save-error'), amount === null ? '请先设置总预算' : '');
      $('mb-total').focus();
      return;
    }
    const data = {
      book: editor.book, month: editor.period, amount: planInputMoney(amount), carryForward, warnAt80,
      limits: [...limits].map(([name, limit]) => ({name, amount: planInputMoney(limit)}))
    };
    button.disabled = true;
    try {
      const result = JSON.parse(native.savePlan('budget-settings', JSON.stringify(data)));
      if (!result.ok) throw Error(result.error);
    } catch (failure) {
      message($('mb-save-error'), failure.message);
      button.textContent = '重试';
      return;
    } finally {
      button.disabled = false;
    }
    close();
    refresh();
    notify('已保存');
  }

  function checkBook(book) {
    if (editor && editor.book !== book) close(false);
  }

  return {open, back, checkBook};
})();
