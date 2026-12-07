'use strict';

window.ThemeTwoHomeActions = (() => {
  function run(action) {
    try {
      if (!native) throw Error('需要 Android 记账服务');
      action();
    } catch (error) {
      showSheet('操作失败', `<p class="sheet-copy" role="alert">${escapeText(error.message)}</p>
        <div class="sheet-actions"><button type="button" class="primary" id="service-action-retry">重试</button></div>`);
      $('service-action-retry').onclick = () => run(action);
    }
  }

  function result(raw) {
    const value = JSON.parse(raw);
    if (!value.ok) throw Error(value.error);
    return value;
  }

  function option(index, title, description) {
    return `<div class="book-list-item"><button type="button" class="book-item-select" data-service-option="${index}">
      <span class="book-item-copy"><strong>${escapeText(title)}</strong><small>${escapeText(description)}</small></span>
    </button></div>`;
  }

  function choose(title, options, empty, actions = []) {
    showSheet(title, `<div class="book-switcher-sheet">
      ${options.length ? `<div class="book-list">${options.map((o, i) => option(i, o.title, o.description)).join('')}</div>` : `<p class="sheet-copy">${escapeText(empty)}</p>`}
      ${actions.length ? `<div class="sheet-actions">${actions.map((a, i) => `<button type="button" data-service-extra="${i}">${escapeText(a.title)}</button>`).join('')}</div>` : ''}
    </div>`, 'book-switcher');
    const host = $('sheet-content');
    host.querySelectorAll('[data-service-option]').forEach(b => { b.onclick = () => run(options[Number(b.dataset.serviceOption)].open); });
    host.querySelectorAll('[data-service-extra]').forEach(b => { b.onclick = () => run(actions[Number(b.dataset.serviceExtra)].open); });
  }

  function openAA() {
    window.ThemeTwoSharedAA.open();
  }

  function openCredit() {
    window.ThemeTwoCreditCycles.open();
  }

  function planSection(id) {
    go('plans', null, false);
    const heading = $(id);
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    heading.closest('section').scrollIntoView({ block: 'start' });
  }

  const routes = {
    books: trigger => window.ThemeTwoLedgerBooks
      ? window.ThemeTwoLedgerBooks.open(typeof page === 'string' && page ? page : 'home', '', trigger)
      : LedgerBooks.openSwitcher(),
    aa: openAA,
    reimburse: trigger => window.ThemeTwoReimbursements ? ThemeTwoReimbursements.open('pending', trigger) : openReimbursementPoolSheet(),
    budget: trigger => window.ThemeTwoBudget ? ThemeTwoBudget.open(localMonth(Date.now()), trigger) : LedgerMonthlyBudget.open(localMonth(Date.now()), Boolean(trigger) && !reduceTabMotion.matches),
    iou: () => PersonalFinanceSuite.openSocialDialog('iou'),
    installment: () => ThemeTwoInstallments.open(),
    subscriptions: trigger => window.ThemeTwoPaymentPlans ? ThemeTwoPaymentPlans.open({ trigger }) : planSection('plan-payments-title'),
    wishes: trigger => window.ThemeTwoWishSavings ? ThemeTwoWishSavings.open({ tab: 'active' }, trigger) : planSection('plan-wishes-title'),
    calendar: trigger => window.ThemeTwoCalendar ? ThemeTwoCalendar.open(localMonth(Date.now()), trigger) : PersonalFinanceSuite.openCalendarDialog(localMonth(Date.now()), trigger),
    gift: () => PersonalFinanceSuite.openSocialDialog('gift'),
    gear: () => window.ThemeTwoGearStudio ? ThemeTwoGearStudio.open('active') : PersonalFinanceSuite.openGearDialog('active'),
    stats: () => go('stats'),
    credit: openCredit,
    cooling: () => window.ThemeTwoCoolingPool ? ThemeTwoCoolingPool.open('active') : NextGenGrowth.openCoolingList(),
  };
  return {
    open(key, trigger) { run(() => routes[key](trigger)); },
    openBook(uid) { run(() => LedgerBooks.openLedgerForBook(uid || null)); },
  };
})();
