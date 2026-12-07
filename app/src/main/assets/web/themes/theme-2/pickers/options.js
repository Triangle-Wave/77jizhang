'use strict';

const ThemeTwoThemePickerOptions = {
  "wish-movement-asset": ({withdrawal, unlinked, canUnlink, eligible, escapeText, planCurrency, balanceFor}) => `<label class="wish-field wish-account">
   <span>${withdrawal?'释放专款账户':'关联资产'}</span><span class="wish-field-value"><span id="wish-deposit-asset-label" aria-hidden="true">${unlinked}</span><svg class="budget-icon" aria-hidden="true"><use href="${LedgerThemes.asset("")}budget-icons.svg#chevron-right"/></svg></span>
   <select id="wish-deposit-asset" name="accountId">
    ${canUnlink?'<option value="0">'+unlinked+'</option>':''}
    ${eligible.map(account=>`<option value="${account.id}">${escapeText(account.name)} · ${planCurrency(withdrawal?balanceFor(account.uid):account.disposableCents)}</option>`).join('')}
   </select>
  </label>`,
  "account-kind-option": ({kind, accountSymbol, label, checked}) => (`<label class="account-kind-option">
 <input type="radio" name="account-kind" value="${kind}"${(checked??(kind==='bank'))?' checked':''}/>
 <span class="circle account-symbol assets-row-icon" data-kind="${kind}" aria-hidden="true">${accountSymbol(kind)}</span>
 <span>${label}</span></label>`
  ),
  "account-bank-option": ({escapeText, bank}) => (`<option value="${escapeText(bank.kind)}"${bank.sub?` data-sub="${escapeText(bank.sub)}"`:''}>${escapeText(bank.label)}</option>`
  ),
  "payment-account-options": ({planAssets, escapeText, planCurrency}) => ('<option value="0">不关联</option>'+planAssets().map(a=>
  `<option value="${a.id}">${escapeText(a.name)} · ${planCurrency(a.amountCents)}</option>`).join('')
  ),
  "vip-plan-option": ({plan, selected, offer, formatPrice, unit, detail}) => {
    const crownSvg = '<svg class="vip-ribbon-crown-svg" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M2.2 12.2 1.4 5.4l3.5 2.5L8 3.2l3.1 4.7 3.5-2.5-.8 6.8H2.2Zm.6 1.3h10.4v1.2H2.8v-1.2Z"/></svg>';
    const badge = plan.code === 'yearly'
      ? `<span class="vip-plan-ribbon is-yearly">${crownSvg}<span>年度推荐·省21%</span></span>`
      : plan.code === 'lifetime'
        ? '<span class="vip-plan-ribbon is-lifetime">买断典藏</span>'
        : '';
    const subNote = plan.code === 'monthly' && detail === '1 个月'
      ? '按月灵活体验'
      : plan.code === 'lifetime' && detail === '终身有效'
        ? '一次解锁永久有效'
        : detail;
    return `<label class="vip-plan-choice is-${plan.code}"><input type="radio" name="vip-plan" value="${plan.code}" ${plan.code===selected?'checked':''}/>
    <span class="vip-plan">${badge}
     <strong class="vip-plan-title">${offer.name}</strong>
     <span class="vip-plan-price"><small class="vip-cur">¥</small><b class="vip-num">${formatPrice(plan.priceCents)}</b>${unit?`<small class="vip-unit">/${unit}</small>`:''}</span>
     <span class="vip-plan-note">${subNote}</span>
    </span></label>`;
  }
};
