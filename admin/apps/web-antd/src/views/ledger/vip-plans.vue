<script setup lang="ts">
import type { VipPlan, VipPlanCode } from '#/api/ledger';

import { nextTick, ref } from 'vue';
import { useVbenModal } from '@vben/common-ui';
import { Alert, message } from 'ant-design-vue';

import { useVbenForm, z } from '#/adapter/form';
import { getVipPlans, saveVipPlans } from '#/api/ledger';
import LoadError from './load-error.vue';
import { errorMessage, useLoad } from './shared';

interface Values {
  monthlyPrice: number;
  monthlyRenewal?: number | null;
  yearlyPrice: number;
  lifetimePrice: number;
}

const prices = useLoad(getVipPlans);
const savingError = ref('');
const maximum = 21474836.47;
const priceRule = z.number().min(0.01, '请输入大于零的价格').max(maximum, '价格超出范围');
const inputProps = { min: 0.01, max: maximum, precision: 2, addonAfter: '元' };

const [Form, form] = useVbenForm<Values>({
  commonConfig: { componentProps: { class: 'w-full' } },
  layout: 'vertical',
  handleSubmit: save,
  schema: [
    { component: 'InputNumber', componentProps: inputProps, fieldName: 'monthlyPrice', label: '月度 VIP · 首月', rules: priceRule },
    { component: 'InputNumber', componentProps: inputProps, fieldName: 'monthlyRenewal', label: '月度 VIP · 次月起（选填）', rules: priceRule.nullable().optional() },
    { component: 'InputNumber', componentProps: inputProps, fieldName: 'yearlyPrice', label: '年度 VIP', rules: priceRule },
    { component: 'InputNumber', componentProps: inputProps, fieldName: 'lifetimePrice', label: '终身 VIP', rules: priceRule },
  ],
  showDefaultActions: false,
  scrollToFirstError: true,
});

const [Modal, modal] = useVbenModal({
  title: '套餐设置',
  confirmText: '保存',
  onConfirm: () => form.validateAndSubmit(),
  onOpenChange(open) { if (open) void load(); },
});

async function load() {
  savingError.value = '';
  modal.setState({ loading: true, confirmDisabled: true });
  await prices.load();
  const loaded = prices.error.value ? null : prices.data.value;
  if (loaded) {
    const entries = Object.fromEntries(loaded.map((plan) => [plan.code, plan])) as Record<VipPlanCode, VipPlan>;
    await nextTick();
    await form.reset();
    await form.setValues({
      monthlyPrice: entries.monthly.priceCents / 100,
      monthlyRenewal: entries.monthly.renewalPriceCents === null ? null : entries.monthly.renewalPriceCents / 100,
      yearlyPrice: entries.yearly.priceCents / 100,
      lifetimePrice: entries.lifetime.priceCents / 100,
    }, false);
  }
  modal.setState({ loading: false, confirmDisabled: !loaded });
}

async function save(values: Values) {
  savingError.value = '';
  modal.lock();
  try {
    const amounts = { monthly: values.monthlyPrice, yearly: values.yearlyPrice, lifetime: values.lifetimePrice };
    await saveVipPlans(prices.data.value!.map((plan) => ({
      ...plan,
      priceCents: Math.round(amounts[plan.code] * 100),
      renewalPriceCents: plan.code === 'monthly' && values.monthlyRenewal != null
        ? Math.round(values.monthlyRenewal * 100) : null,
    })));
    message.success('已保存');
    await modal.close();
  } catch (failure) {
    savingError.value = errorMessage(failure);
  } finally {
    modal.unlock();
  }
}
</script>

<template>
  <Modal>
    <LoadError v-if="prices.error.value" :message="prices.error.value" @retry="load" />
    <Form v-if="prices.data.value && !prices.loading.value && !prices.error.value" />
    <Alert v-if="savingError" type="error" show-icon :message="savingError" class="mt-4" />
  </Modal>
</template>
