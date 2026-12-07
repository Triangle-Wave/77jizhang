<script setup lang="ts">
import type { UserRow, VipChange, VipPlanCode } from '#/api/ledger';

import { ref } from 'vue';
import { useVbenModal } from '@vben/common-ui';
import { Alert, Button, Descriptions, message, Tag } from 'ant-design-vue';

import { useVbenForm, z } from '#/adapter/form';
import { saveVip } from '#/api/ledger';
import { errorMessage } from './shared';
import { vipPlanNames, vipStatusColors, vipStatusNames } from './vip-display';

interface Values {
  planCode: VipPlanCode;
  expiresOn?: string | null;
}

const emit = defineEmits<{ saved: [] }>();
const selected = ref<UserRow>();
const error = ref('');
const confirmingRevoke = ref(false);
const planOptions = Object.entries(vipPlanNames).map(([value, label]) => ({ label, value }));

const [Form, form] = useVbenForm<Values>({
  commonConfig: { componentProps: { class: 'w-full' } },
  layout: 'vertical',
  handleSubmit: async ({ planCode, expiresOn }) => {
    await apply({ operation: 'save', version: selected.value!.vip?.version ?? 0,
      planCode, expiresOn: planCode === 'lifetime' ? null : expiresOn! });
  },
  schema: [
    {
      component: 'Select',
      componentProps: { options: planOptions },
      fieldName: 'planCode',
      label: '会员套餐',
      rules: z.enum(['monthly', 'yearly', 'lifetime']),
    },
    {
      component: 'DatePicker',
      componentProps: { valueFormat: 'YYYY-MM-DD', format: 'YYYY-MM-DD' },
      fieldName: 'expiresOn',
      label: '有效至',
      dependencies: {
        triggerFields: ['planCode'],
        resolve: ({ values }) => values.planCode === 'lifetime'
          ? { if: false }
          : { if: true, rules: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '请选择到期日') },
      },
    },
  ],
  showDefaultActions: false,
  scrollToFirstError: true,
});

const [Modal, modal] = useVbenModal<UserRow>({
  title: '管理会员',
  confirmText: '保存',
  onConfirm: () => confirmingRevoke.value
    ? apply({ operation: 'revoke', version: selected.value!.vip!.version })
    : form.validateAndSubmit(),
  async onOpenChange(open) {
    if (!open) return;
    const row = modal.getData()!;
    selected.value = row;
    showRevoke(false);
    await form.reset();
    await form.setValues({
      planCode: row.vip?.planCode ?? 'yearly',
      expiresOn: row.vip?.status === 'active' ? row.vip.expiresOn : null,
    }, false);
  },
});
const modalState = modal.useStore();

function showRevoke(show: boolean) {
  confirmingRevoke.value = show;
  error.value = '';
  modal.setState({ title: show ? '撤销会员？' : '管理会员' });
}

async function apply(change: VipChange) {
  const revoking = change.operation === 'revoke';
  error.value = '';
  modal.lock();
  try {
    await saveVip(selected.value!.id, change);
    await modal.close();
    message.success(revoking ? '已撤销' : '已保存');
    emit('saved');
  } catch (failure) {
    error.value = errorMessage(failure);
  } finally {
    modal.unlock();
  }
}
</script>

<template>
  <Modal>
    <div v-show="!confirmingRevoke">
      <Descriptions v-if="selected" :column="1" size="small" class="mb-5">
        <Descriptions.Item label="账号">{{ selected.email || selected.username }}</Descriptions.Item>
        <Descriptions.Item label="当前会员">
          <Tag :color="vipStatusColors[selected.vip?.status ?? 'ordinary']">
            {{ vipStatusNames[selected.vip?.status ?? 'ordinary'] }}
          </Tag>
          <Tag v-if="selected.vip?.isTrial && selected.vip?.status === 'active'" color="cyan">
            7 天体验中
          </Tag>
        </Descriptions.Item>
      </Descriptions>
      <Form />
    </div>
    <p v-if="confirmingRevoke">{{ selected?.email || selected?.username }} 的 VIP 将立即失效，账本不会变更。</p>
    <Alert v-if="error" type="error" show-icon :message="error" class="mt-4" />
    <template #prepend-footer>
      <Button v-if="!confirmingRevoke && selected?.vip?.status === 'active'" danger class="mr-auto" @click="showRevoke(true)">撤销会员</Button>
    </template>
    <template v-if="confirmingRevoke" #footer>
      <Button :disabled="modalState.submitting" @click="showRevoke(false)">返回</Button>
      <Button danger type="primary" :loading="modalState.submitting" @click="modal.onConfirm">撤销</Button>
    </template>
  </Modal>
</template>
