<script setup lang="ts">
import type { FeaturePollRow, FeaturePollSavePayload, FeaturePollStatus } from '#/api/ledger';

import { computed, nextTick, ref } from 'vue';
import { useVbenDrawer } from '@vben/common-ui';
import { Alert, Descriptions, message, Tag } from 'ant-design-vue';

import { useVbenForm, z } from '#/adapter/form';
import { createFeaturePoll, updateFeaturePoll } from '#/api/ledger';
import {
  errorMessage,
  featurePollStatusColors,
  featurePollStatusNames,
  time,
} from './shared';

interface PollFormValues {
  code: string;
  title: string;
  summary: string;
  status: FeaturePollStatus;
  sortOrder: number;
  isActive: boolean;
}

const emit = defineEmits<{ saved: [] }>();
const editing = ref<FeaturePollRow>();
const savingError = ref('');
const isEdit = computed(() => Boolean(editing.value));

const [Form, formApi] = useVbenForm<PollFormValues>({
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
        disabled: isEdit.value,
        maxlength: 48,
        placeholder: '如：multi_currency_pocket（小写字母/数字/下划线/连字符）',
      }),
      defaultValue: '',
      fieldName: 'code',
      label: '议题标识（Code）',
      rules: z
        .string()
        .trim()
        .regex(/^[a-z0-9][a-z0-9_-]{1,47}$/, '须为 2 至 48 位小写字母、数字、下划线或连字符，且以字母或数字开头'),
    },
    {
      component: 'Input',
      componentProps: {
        maxlength: 60,
        placeholder: '请输入 2 至 60 字的候选特性标题',
      },
      defaultValue: '',
      fieldName: 'title',
      label: '议题标题',
      rules: z.string().trim().min(2, '标题至少需要 2 个字符').max(60, '标题不能超过 60 个字符'),
    },
    {
      component: 'Textarea',
      componentProps: {
        maxlength: 160,
        rows: 3,
        showCount: true,
        placeholder: '用一句话说明这个特性能解决什么真实痛点（4 至 160 字）',
      },
      defaultValue: '',
      fieldName: 'summary',
      label: '一句话价值说明',
      rules: z.string().trim().min(4, '说明至少需要 4 个字符').max(160, '说明不能超过 160 个字符'),
    },
    {
      component: 'Select',
      componentProps: {
        options: [
          { label: '打磨中', value: 'in_progress' },
          { label: '规划中', value: 'planned' },
          { label: '已上线', value: 'shipped' },
        ],
        placeholder: '请选择研发进度状态',
      },
      defaultValue: 'planned',
      fieldName: 'status',
      label: '研发状态',
      rules: z.enum(['in_progress', 'planned', 'shipped']),
    },
    {
      component: 'InputNumber',
      componentProps: {
        min: 0,
        max: 9999,
        precision: 0,
        placeholder: '越小越靠前（0 - 9999）',
      },
      defaultValue: 50,
      fieldName: 'sortOrder',
      label: '排序权重',
      rules: z.number({ error: '请输入整数排序权重' }).int('须为整数').min(0, '不能小于 0').max(9999, '不能超过 9999'),
    },
    {
      component: 'Switch',
      componentProps: {
        checkedChildren: '前台展示',
        unCheckedChildren: '已下线',
        class: '',
      },
      defaultValue: true,
      fieldName: 'isActive',
      label: '是否在前台共创实验室展示',
      rules: z.boolean(),
    },
  ],
  scrollToFirstError: true,
  showDefaultActions: false,
});

const [Drawer, drawerApi] = useVbenDrawer<FeaturePollRow | undefined>({
  title: '新增共创议题',
  confirmText: '保存',
  cancelText: '取消',
  onConfirm: () => formApi.validateAndSubmit(),
  async onOpenChange(open) {
    if (!open) return;
    savingError.value = '';
    const row = drawerApi.getData();
    editing.value = row && row.id ? row : undefined;
    drawerApi.setState({ title: editing.value ? '编辑共创议题' : '新增共创议题' });
    await nextTick();
    await formApi.reset();
    if (editing.value) {
      await formApi.setValues(
        {
          code: editing.value.code,
          title: editing.value.title,
          summary: editing.value.summary,
          status: editing.value.status,
          sortOrder: editing.value.sort_order,
          isActive: editing.value.is_active,
        },
        false,
      );
    } else {
      await formApi.setValues(
        {
          code: '',
          title: '',
          summary: '',
          status: 'planned',
          sortOrder: 50,
          isActive: true,
        },
        false,
      );
    }
  },
});

async function save(values: PollFormValues) {
  savingError.value = '';
  const payload: FeaturePollSavePayload = {
    code: (editing.value ? editing.value.code : values.code).trim().toLowerCase(),
    title: values.title.trim(),
    summary: values.summary.trim(),
    status: values.status,
    sortOrder: Number(values.sortOrder),
    isActive: Boolean(values.isActive),
  };
  drawerApi.lock();
  try {
    if (editing.value) {
      await updateFeaturePoll(editing.value.id, editing.value.version, payload);
      message.success('共创议题已更新');
    } else {
      await createFeaturePoll(payload);
      message.success('共创议题已创建');
    }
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
  <Drawer class="w-full md:w-2/5">
    <div class="flex flex-col gap-4">
      <Descriptions v-if="editing" :column="1" bordered size="small">
        <Descriptions.Item label="社区票数">
          <span class="font-semibold tabular-nums">{{ editing.votes_count }} 票</span>
        </Descriptions.Item>
        <Descriptions.Item label="当前状态">
          <Tag :color="featurePollStatusColors[editing.status]">
            {{ featurePollStatusNames[editing.status] }}
          </Tag>
        </Descriptions.Item>
        <Descriptions.Item label="最近更新">{{ time(editing.updated_at) }}</Descriptions.Item>
      </Descriptions>
      <Form />
      <Alert v-if="savingError" type="error" show-icon :message="savingError" />
    </div>
  </Drawer>
</template>
