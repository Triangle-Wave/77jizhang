<script setup lang="ts">
import type { VipPlanCode } from '#/api/ledger';

import { computed, nextTick, ref } from 'vue';
import { useVbenModal } from '@vben/common-ui';
import { Alert, Button, Input, message } from 'ant-design-vue';

import { useVbenForm, z } from '#/adapter/form';
import { createVipCodes } from '#/api/ledger';
import { errorMessage } from './shared';
import { copyText, vipPlanNames } from './vip-display';

interface Values {
  planCode: VipPlanCode;
  count: number;
  redeemUntil?: string | null;
  note?: string | null;
}

const emit = defineEmits<{ created: [] }>();
const createError = ref('');
const generated = ref<{ planCode: VipPlanCode; count: number; codes: string[] } | null>(null);
const generatedText = computed(() => generated.value?.codes.join('\n') ?? '');
const planOptions = Object.entries(vipPlanNames).map(([value, label]) => ({ label, value }));

const [Form, form] = useVbenForm<Values>({
  commonConfig: {
    componentProps: { class: 'w-full' },
    formFieldProps: { validateOn: ['blur'] },
  },
  layout: 'vertical',
  handleSubmit: submitCreate,
  schema: [
    {
      component: 'Select',
      componentProps: { options: planOptions },
      defaultValue: 'yearly',
      fieldName: 'planCode',
      label: '会员套餐',
      rules: z.enum(['monthly', 'yearly', 'lifetime']),
    },
    {
      component: 'InputNumber',
      componentProps: { min: 1, max: 200, precision: 0, placeholder: '1 至 200' },
      defaultValue: 10,
      fieldName: 'count',
      label: '生成数量',
      rules: z.number({ message: '请输入生成数量' })
        .int('生成数量须为整数')
        .min(1, '至少生成 1 个')
        .max(200, '单次最多生成 200 个'),
    },
    {
      component: 'DatePicker',
      componentProps: { allowClear: true, valueFormat: 'YYYY-MM-DD', format: 'YYYY-MM-DD', placeholder: '不填则长期有效' },
      fieldName: 'redeemUntil',
      label: '兑换截止日（选填）',
      rules: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '请选择有效的截止日期').nullable().optional(),
    },
    {
      component: 'Input',
      componentProps: { allowClear: true, maxlength: 120, placeholder: '如：LINUX DO 活动批次（选填）' },
      defaultValue: '',
      fieldName: 'note',
      label: '批次备注',
      rules: z.string().max(120, '备注不能超过 120 字').nullable().optional(),
    },
  ],
  showDefaultActions: false,
  scrollToFirstError: true,
});

const [Modal, modal] = useVbenModal({
  title: '批量生成兑换码',
  confirmText: '生成',
  cancelText: '取消',
  onConfirm: () => form.validateAndSubmit(),
  async onOpenChange(open) {
    if (!open) return;
    generated.value = null;
    createError.value = '';
    modal.setState({ title: '批量生成兑换码', confirmText: '生成' });
    await nextTick();
    await form.reset();
    await form.setValues({ planCode: 'yearly', count: 10, redeemUntil: null, note: '' }, false);
  },
});

async function submitCreate(values: Values) {
  createError.value = '';
  modal.lock();
  try {
    const result = await createVipCodes({
      planCode: values.planCode,
      count: values.count,
      redeemUntil: values.redeemUntil || null,
      note: (values.note ?? '').trim(),
    });
    generated.value = { planCode: values.planCode, count: result.count, codes: result.codes };
    modal.setState({ title: '兑换码已生成' });
    emit('created');
  } catch (failure) {
    createError.value = errorMessage(failure);
  } finally {
    modal.unlock();
  }
}

async function copyAll() {
  if (!generated.value) return;
  try {
    await copyText(generatedText.value);
    message.success(`已复制 ${generated.value.count} 个兑换码`);
  } catch (failure) {
    message.error(errorMessage(failure));
  }
}
</script>

<template>
  <Modal>
    <div v-if="!generated" class="flex flex-col gap-4">
      <Form />
      <Alert v-if="createError" type="error" show-icon :message="createError" />
    </div>
    <div v-else class="flex flex-col gap-4">
      <Alert
        type="success"
        show-icon
        :message="`已生成 ${generated.count} 个 ${vipPlanNames[generated.planCode]} 兑换码`"
      />
      <Input.TextArea
        readonly
        :value="generatedText"
        :auto-size="{ minRows: 6, maxRows: 12 }"
        class="font-mono"
      />
    </div>
    <template v-if="generated" #footer>
      <Button @click="() => modal.close()">关闭</Button>
      <Button type="primary" @click="copyAll">一键复制全部</Button>
    </template>
  </Modal>
</template>
