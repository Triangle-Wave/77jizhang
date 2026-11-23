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
  "vip-plan-option": ({plan, selected, offer, formatPrice, unit, detail}) => (`<label class="vip-plan-choice"><input type="radio" name="vip-plan" value="${plan.code}" ${plan.code===selected?'checked':''}/>
    <span class="vip-plan">${plan.code==='yearly'?'<span class="vip-plan-ribbon">年度推荐</span>':''}
     <strong class="vip-plan-title">${offer.name}</strong>
     <span class="vip-plan-price"><small>¥</small>${formatPrice(plan.priceCents)}${unit?`<small>/${unit}</small>`:''}</span>
     <span class="vip-plan-note">${detail}</span>
    </span></label>`
  )
};
