<script setup lang="ts">
import type { BillDetail, BillRow } from '#/api/ledger';

import { computed, nextTick, ref } from 'vue';
import { useVbenDrawer } from '@vben/common-ui';
import { Alert, Collapse, Descriptions, Image, message, Tag } from 'ant-design-vue';

import { useVbenForm, z } from '#/adapter/form';
import { getRecord, mediaUrl, saveRecord } from '#/api/ledger';
import LoadError from './load-error.vue';
import { errorMessage, money, sourceName, time } from './shared';

interface RecordFormValues {
  merchant: string;
  category: string;
  note: string;
}

const emit = defineEmits<{ saved: [] }>();
const detail = ref<BillDetail>();
const error = ref('');
const savingError = ref('');
const images = computed(() => detail.value?.data.history.filter((capture) => capture.asset) ?? []);
const names: Record<string, string> = {
  payment: '付款截图', payment_supplement: '付款补充', refund_pending: '退款截图',
  refund_supplement: '退款补充', partial_refund: '部分退款', full_refund: '全额退款',
};

const [Form, formApi] = useVbenForm<RecordFormValues>({
  commonConfig: {
    componentProps: { class: 'w-full' },
    formFieldProps: { validateOn: ['blur'] },
  },
  handleSubmit: save,
  layout: 'vertical',
  schema: [
    {
      component: 'Input',
      componentProps: () => ({
        disabled: !!detail.value?.data.record.refund,
        maxlength: 1024,
        placeholder: '请输入商户',
      }),
      defaultValue: '',
      fieldName: 'merchant',
      label: '商户',
      rules: z.string().trim().min(1, '请填写商户').max(1024, '商户不能超过 1024 字'),
    },
    {
      component: 'Input',
      componentProps: { maxlength: 40, placeholder: '请输入分类' },
      defaultValue: '',
      fieldName: 'category',
      label: '分类',
      rules: z.string().trim().min(1, '请填写分类').max(40, '分类不能超过 40 字'),
    },
    {
      component: 'Textarea',
      componentProps: { maxlength: 500, rows: 3, showCount: true, placeholder: '请输入备注' },
      defaultValue: '',
      fieldName: 'note',
      label: '备注',
      rules: z.string().max(500, '备注不能超过 500 字').optional(),
    },
  ],
  scrollToFirstError: true,
  showDefaultActions: false,
});

const [Drawer, drawerApi] = useVbenDrawer<BillRow>({
  title: '账单详情',
  confirmText: '保存',
  cancelText: '关闭',
  onConfirm: () => formApi.validateAndSubmit(),
  onOpenChange(open) {
    if (open) void load();
  },
});

async function load() {
  detail.value = undefined;
  error.value = '';
  savingError.value = '';
  drawerApi.setState({ loading: true });
  try {
    detail.value = await getRecord(drawerApi.getData()!);
    await nextTick();
    await formApi.reset();
    const record = detail.value.data.record;
    await formApi.setValues({ merchant: record.merchant, category: record.category, note: record.note }, false);
  } catch (failure) {
    error.value = errorMessage(failure);
  } finally {
    drawerApi.setState({ loading: false });
  }
}

async function save(values: RecordFormValues) {
  savingError.value = '';
  drawerApi.lock();
  try {
    await saveRecord(detail.value!, {
      merchant: values.merchant.trim(),
      category: values.category.trim(),
      note: values.note,
    });
    message.success('已保存');
    emit('saved');
    await drawerApi.close();
  } catch (failure) {
    savingError.value = errorMessage(failure);
  } finally {
    drawerApi.unlock();
  }
}
</script>

<template>
  <Drawer class="w-full md:w-2/5" :show-confirm-button="!!detail && !error">
    <LoadError v-if="error" :message="error" @retry="load" />
    <div v-else-if="detail" class="flex flex-col gap-4">
      <Descriptions :column="1" bordered size="small">
        <Descriptions.Item label="所属用户">{{ detail.username }}</Descriptions.Item>
        <Descriptions.Item label="所属账本">
          <Tag v-if="detail.book_uid" color="processing">{{ detail.book_name || '自定义账本' }}</Tag>
          <span v-else>{{ detail.book_name || '日常账本' }}</span>
        </Descriptions.Item>
        <Descriptions.Item label="金额"><span class="font-semibold tabular-nums">{{ money(detail.data.record.amount) }}</span></Descriptions.Item>
        <Descriptions.Item label="收支">{{ detail.data.record.direction === 'INCOME' ? '收入' : '支出' }}</Descriptions.Item>
        <Descriptions.Item label="状态"><Tag :color="detail.data.record.state === 'POSTED' ? 'success' : 'warning'">{{ detail.data.record.state === 'POSTED' ? '已入账' : '待确认' }}</Tag></Descriptions.Item>
        <Descriptions.Item label="交易时间">{{ time(detail.data.record.occurredAt) }}</Descriptions.Item>
        <Descriptions.Item label="来源">{{ sourceName(detail.data.record.source, detail.data.record.origin) }}</Descriptions.Item>
        <Descriptions.Item v-if="detail.data.record.transactionId" label="订单号"><span class="break-all">{{ detail.data.record.transactionId }}</span></Descriptions.Item>
        <Descriptions.Item v-if="detail.data.record.refund" label="退款">
          <div class="space-y-1 tabular-nums">
            <div>原付 {{ money(detail.data.record.refund.originalAmountCents) }}</div>
            <div>已退 {{ money(detail.data.record.refund.refundedCents) }}</div>
            <div>实付 {{ money(detail.data.record.amount) }}</div>
          </div>
        </Descriptions.Item>
      </Descriptions>
      <Alert v-if="detail.data.record.state === 'REVIEW'" type="warning" show-icon :message="detail.data.record.reason" />
      <Form />
      <Alert v-if="savingError" type="error" show-icon :message="savingError" />
      <Collapse v-if="images.length">
        <Collapse.Panel key="images" :header="`原始截图（${images.length}）`">
          <Image.PreviewGroup>
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div v-for="capture in images" :key="capture.sequence" class="min-w-0 space-y-2">
                <p class="text-sm text-muted-foreground">{{ names[capture.kind] }} · {{ time(capture.at) }}</p>
                <div class="w-40 max-w-full"><Image :src="mediaUrl(detail.user_id, capture.asset!)" :alt="names[capture.kind]" /></div>
              </div>
            </div>
          </Image.PreviewGroup>
        </Collapse.Panel>
      </Collapse>
      <Collapse v-if="detail.data.record.text">
        <Collapse.Panel key="raw" header="识别原文"><pre class="whitespace-pre-wrap break-words text-sm">{{ detail.data.record.text }}</pre></Collapse.Panel>
      </Collapse>
    </div>
  </Drawer>
</template>
