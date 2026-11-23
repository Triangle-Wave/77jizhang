<script setup lang="ts">
import type { OpsConfig, OpsNoticeAudience } from '#/api/ledger';

import { computed, nextTick, onMounted, ref } from 'vue';
import { Page } from '@vben/common-ui';
import { Alert, Button, Card, Col, Descriptions, message, Row, Switch, Tag } from 'ant-design-vue';

import { useVbenForm, z } from '#/adapter/form';
import { getOpsConfig, saveOpsConfig } from '#/api/ledger';
import LoadError from './load-error.vue';
import { errorMessage, time } from './shared';

interface VipGuideFormValues {
  vipChannelTitle: string;
  vipChannelBody?: string;
  vipChannelCopyLabel?: string;
  vipChannelCopyValue?: string;
}

interface NoticeFormValues {
  noticeId?: string;
  noticeTitle?: string;
  noticeBody?: string;
  noticeAudience?: OpsNoticeAudience;
  noticeMinVersionCode?: number | null;
  noticeMaxVersionCode?: number | null;
}

const audienceLabels: Record<OpsNoticeAudience, string> = {
  all: '全部用户',
  non_vip_or_trial: '普通及体验期用户',
  expired_vip: '已到期流失 VIP',
  active_vip: '有效正式 VIP',
};

const audienceOptions = [
  { label: '全部用户（默认）', value: 'all' },
  { label: '普通与 7 天体验期用户（促转正）', value: 'non_vip_or_trial' },
  { label: '已到期流失 VIP（召回）', value: 'expired_vip' },
  { label: '有效正式 VIP', value: 'active_vip' },
];

interface ReleaseFormValues {
  latestVersionName: string;
  latestVersionCode: number;
  downloadUrl?: string;
  releaseNotes?: string;
}

const config = ref<OpsConfig | null>(null);
const loading = ref(false);
const loadError = ref('');
const saving = ref(false);
const saveError = ref('');
const vipChannelEnabled = ref(true);
const noticeEnabled = ref(false);

const [VipForm, vipFormApi] = useVbenForm<VipGuideFormValues>({
  commonConfig: {
    componentProps: { class: 'w-full' },
    formFieldProps: { validateOn: ['blur'] },
  },
  layout: 'vertical',
  schema: [
    {
      component: 'Input',
      componentProps: { maxlength: 40, placeholder: '如：获取 VIP 兑换码指引' },
      defaultValue: '获取兑换码指引',
      fieldName: 'vipChannelTitle',
      label: '指引弹窗标题',
      rules: z
        .string({ message: '请填写指引标题' })
        .trim()
        .min(2, '指引标题需为 2 至 40 个字符')
        .max(40, '指引标题不能超过 40 个字符'),
    },
    {
      component: 'Textarea',
      componentProps: {
        maxlength: 600,
        placeholder: '说明兑换码获取方式、核销入口与注意事项（开启且非空时在 App 会员页展示）',
        rows: 4,
        showCount: true,
      },
      defaultValue: '',
      fieldName: 'vipChannelBody',
      label: '指引说明文案',
      rules: z.string().max(600, '指引说明不能超过 600 个字符').optional(),
    },
    {
      component: 'Input',
      componentProps: { allowClear: true, maxlength: 32, placeholder: '如：复制官方客服微信号（选填）' },
      defaultValue: '',
      fieldName: 'vipChannelCopyLabel',
      label: '一键复制按钮文案',
      rules: z.string().max(32, '复制按钮文案不能超过 32 个字符').optional(),
    },
    {
      component: 'Input',
      componentProps: { allowClear: true, maxlength: 200, placeholder: '点击复制时写入剪贴板的内容（选填）' },
      defaultValue: '',
      fieldName: 'vipChannelCopyValue',
      label: '一键复制内容',
      rules: z.string().max(200, '复制内容不能超过 200 个字符').optional(),
    },
  ],
  scrollToFirstError: true,
  showDefaultActions: false,
});

const [NoticeForm, noticeFormApi] = useVbenForm<NoticeFormValues>({
  commonConfig: {
    componentProps: { class: 'w-full' },
    formFieldProps: { validateOn: ['blur'] },
  },
  layout: 'vertical',
  schema: [
    {
      component: 'Input',
      componentProps: { allowClear: true, maxlength: 40, placeholder: '如：ops_2026_11_v016（同标识关闭后不再打扰）' },
      defaultValue: '',
      fieldName: 'noticeId',
      label: '公告唯一标识',
      rules: z
        .string()
        .trim()
        .max(40, '公告标识不能超过 40 位')
        .refine((val) => !val || /^[\w.-]+$/.test(val), '仅支持字母、数字、点、下划线或连字符')
        .optional(),
    },
    {
      component: 'Input',
      componentProps: { allowClear: true, maxlength: 60, placeholder: '首页顶部单行展示的温和提示标题' },
      defaultValue: '',
      fieldName: 'noticeTitle',
      label: '公告标题',
      rules: z.string().max(60, '公告标题不能超过 60 个字符').optional(),
    },
    {
      component: 'Textarea',
      componentProps: {
        maxlength: 400,
        placeholder: '点击首页公告条后展开的完整说明（选填，最多 400 字）',
        rows: 4,
        showCount: true,
      },
      defaultValue: '',
      fieldName: 'noticeBody',
      label: '公告详情内容',
      rules: z.string().max(400, '公告内容不能超过 400 个字符').optional(),
    },
    {
      component: 'Select',
      componentProps: {
        options: audienceOptions,
        placeholder: '选择公告受众人群',
      },
      defaultValue: 'all',
      fieldName: 'noticeAudience',
      label: '定向受众分层',
      rules: z.enum(['all', 'non_vip_or_trial', 'expired_vip', 'active_vip']).optional(),
    },
    {
      component: 'InputNumber',
      componentProps: {
        min: 1,
        max: 2_147_483_647,
        precision: 0,
        placeholder: '留空不限最低版本（如 80）',
      },
      fieldName: 'noticeMinVersionCode',
      label: '最低版本构建号（选填）',
      rules: z
        .number({ message: '请输入正整数构建号' })
        .int('版本构建号须为整数')
        .min(1, '版本构建号至少为 1')
        .max(2_147_483_647, '版本构建号超出范围')
        .nullable()
        .optional(),
    },
    {
      component: 'InputNumber',
      componentProps: {
        min: 1,
        max: 2_147_483_647,
        precision: 0,
        placeholder: '留空不限最高版本（如 91）',
      },
      fieldName: 'noticeMaxVersionCode',
      label: '最高版本构建号（选填）',
      rules: z
        .number({ message: '请输入正整数构建号' })
        .int('版本构建号须为整数')
        .min(1, '版本构建号至少为 1')
        .max(2_147_483_647, '版本构建号超出范围')
        .nullable()
        .optional(),
    },
  ],
  scrollToFirstError: true,
  showDefaultActions: false,
});

const [ReleaseForm, releaseFormApi] = useVbenForm<ReleaseFormValues>({
  commonConfig: {
    componentProps: { class: 'w-full' },
    formFieldProps: { validateOn: ['blur'] },
  },
  layout: 'vertical',
  schema: [
    {
      component: 'Input',
      componentProps: { maxlength: 32, placeholder: '如：0.6.0-v6' },
      defaultValue: '1.0.0',
      fieldName: 'latestVersionName',
      label: '最新展示版本号',
      rules: z
        .string({ message: '请填写最新版本号' })
        .trim()
        .min(1, '最新版本号不能为空')
        .max(32, '最新版本号不能超过 32 个字符'),
    },
    {
      component: 'InputNumber',
      componentProps: { min: 1, max: 2_147_483_647, precision: 0, placeholder: '用于比对 BuildConfig.VERSION_CODE' },
      defaultValue: 1,
      fieldName: 'latestVersionCode',
      label: '最新版本构建号（versionCode）',
      rules: z
        .number({ message: '请输入正整数构建号' })
        .int('版本构建号须为整数')
        .min(1, '版本构建号至少为 1')
        .max(2_147_483_647, '版本构建号超出范围'),
    },
    {
      component: 'Input',
      componentProps: { allowClear: true, maxlength: 300, placeholder: '留空或以 https:// 开头的下载页地址' },
      defaultValue: '',
      fieldName: 'downloadUrl',
      label: '下载页链接（HTTPS）',
      rules: z
        .string()
        .trim()
        .max(300, '下载链接不能超过 300 个字符')
        .refine((val) => !val || /^https:\/\/\S+$/.test(val), '下载链接必须为空或以 https:// 开头')
        .optional(),
    },
    {
      component: 'Textarea',
      componentProps: {
        maxlength: 1000,
        placeholder: '关于页检查到新版本时展示的更新日志',
        rows: 4,
        showCount: true,
      },
      defaultValue: '',
      fieldName: 'releaseNotes',
      label: '版本更新说明',
      rules: z.string().max(1000, '更新说明不能超过 1000 个字符').optional(),
    },
  ],
  scrollToFirstError: true,
  showDefaultActions: false,
});

async function applySnapshot(snapshot: OpsConfig) {
  config.value = snapshot;
  vipChannelEnabled.value = snapshot.vipChannelEnabled;
  noticeEnabled.value = snapshot.noticeEnabled;
  await nextTick();
  await Promise.all([vipFormApi.reset(), noticeFormApi.reset(), releaseFormApi.reset()]);
  await Promise.all([
    vipFormApi.setValues(
      {
        vipChannelTitle: snapshot.vipChannelTitle,
        vipChannelBody: snapshot.vipChannelBody,
        vipChannelCopyLabel: snapshot.vipChannelCopyLabel,
        vipChannelCopyValue: snapshot.vipChannelCopyValue,
      },
      false,
    ),
    noticeFormApi.setValues(
      {
        noticeId: snapshot.noticeId,
        noticeTitle: snapshot.noticeTitle,
        noticeBody: snapshot.noticeBody,
        noticeAudience: snapshot.noticeAudience ?? 'all',
        noticeMinVersionCode: snapshot.noticeMinVersionCode ?? undefined,
        noticeMaxVersionCode: snapshot.noticeMaxVersionCode ?? undefined,
      },
      false,
    ),
    releaseFormApi.setValues(
      {
        latestVersionName: snapshot.latestVersionName,
        latestVersionCode: snapshot.latestVersionCode,
        downloadUrl: snapshot.downloadUrl,
        releaseNotes: snapshot.releaseNotes,
      },
      false,
    ),
  ]);
}

async function load() {
  loading.value = true;
  loadError.value = '';
  saveError.value = '';
  try {
    const next = await getOpsConfig();
    await applySnapshot(next);
  } catch (failure) {
    loadError.value = errorMessage(failure);
  } finally {
    loading.value = false;
  }
}

async function resetDraft() {
  if (!config.value || loading.value || saving.value) return;
  saveError.value = '';
  await applySnapshot(config.value);
}

async function submitAll() {
  if (!config.value || loading.value || saving.value) return;
  saveError.value = '';

  const [vipRes, noticeRes, releaseRes] = await Promise.all([
    vipFormApi.validate(),
    noticeFormApi.validate(),
    releaseFormApi.validate(),
  ]);
  if (!vipRes.valid || !noticeRes.valid || !releaseRes.valid) return;

  const [vipValues, noticeValues, releaseValues] = await Promise.all([
    vipFormApi.getValues<VipGuideFormValues>(),
    noticeFormApi.getValues<NoticeFormValues>(),
    releaseFormApi.getValues<ReleaseFormValues>(),
  ]);

  const trimmedNoticeId = (noticeValues.noticeId ?? '').trim();
  const trimmedNoticeTitle = (noticeValues.noticeTitle ?? '').trim();
  if (noticeEnabled.value && (!trimmedNoticeId || !trimmedNoticeTitle)) {
    saveError.value = '启用应用内公告时，请填写公告唯一标识与公告标题';
    return;
  }
  const minVer = typeof noticeValues.noticeMinVersionCode === 'number' && Number.isFinite(noticeValues.noticeMinVersionCode)
    ? Math.trunc(noticeValues.noticeMinVersionCode)
    : null;
  const maxVer = typeof noticeValues.noticeMaxVersionCode === 'number' && Number.isFinite(noticeValues.noticeMaxVersionCode)
    ? Math.trunc(noticeValues.noticeMaxVersionCode)
    : null;
  if (minVer !== null && maxVer !== null && minVer > maxVer) {
    saveError.value = '公告最低版本构建号不能大于最高版本构建号';
    return;
  }

  saving.value = true;
  try {
    const updated = await saveOpsConfig(config.value.version, {
      vipChannelEnabled: vipChannelEnabled.value,
      vipChannelTitle: (vipValues.vipChannelTitle ?? '').trim(),
      vipChannelBody: (vipValues.vipChannelBody ?? '').trim(),
      vipChannelCopyLabel: (vipValues.vipChannelCopyLabel ?? '').trim(),
      vipChannelCopyValue: (vipValues.vipChannelCopyValue ?? '').trim(),
      noticeEnabled: noticeEnabled.value,
      noticeId: trimmedNoticeId,
      noticeTitle: trimmedNoticeTitle,
      noticeBody: (noticeValues.noticeBody ?? '').trim(),
      noticeAudience: noticeValues.noticeAudience ?? 'all',
      noticeMinVersionCode: minVer,
      noticeMaxVersionCode: maxVer,
      latestVersionName: (releaseValues.latestVersionName ?? '').trim(),
      latestVersionCode: Number(releaseValues.latestVersionCode),
      downloadUrl: (releaseValues.downloadUrl ?? '').trim(),
      releaseNotes: (releaseValues.releaseNotes ?? '').trim(),
    });
    await applySnapshot(updated);
    message.success('已保存');
  } catch (failure) {
    saveError.value = errorMessage(failure);
  } finally {
    saving.value = false;
  }
}

const noticeTargetSummary = computed(() => {
  const cfg = config.value;
  if (!cfg) return '—';
  const audience = audienceLabels[cfg.noticeAudience ?? 'all'] ?? '全部用户';
  const min = cfg.noticeMinVersionCode;
  const max = cfg.noticeMaxVersionCode;
  if (min !== null && max !== null) return `${audience} · 构建号 ${min}~${max}`;
  if (min !== null) return `${audience} · 构建号 ≥ ${min}`;
  if (max !== null) return `${audience} · 构建号 ≤ ${max}`;
  return audience;
});

onMounted(() => {
  void load();
});
</script>

<template>
  <Page>
    <LoadError v-if="loadError" :message="loadError" @retry="load" />
    <div v-else class="flex flex-col gap-4">
      <Card size="small" :loading="loading && !config">
        <Descriptions :column="{ xs: 1, sm: 2, lg: 4 }" size="small">
          <Descriptions.Item label="配置版本">
            <span class="tabular-nums">{{ config ? `v${config.version}` : '—' }}</span>
          </Descriptions.Item>
          <Descriptions.Item label="最近保存">
            <span class="tabular-nums">{{ time(config?.updated_at ?? null) }}</span>
          </Descriptions.Item>
          <Descriptions.Item label="购卡指引">
            <Tag :color="vipChannelEnabled ? 'success' : 'default'">
              {{ vipChannelEnabled ? '已启用' : '已停用' }}
            </Tag>
          </Descriptions.Item>
          <Descriptions.Item label="轻量公告">
            <div class="flex flex-wrap items-center gap-1.5">
              <Tag :color="noticeEnabled ? 'processing' : 'default'" class="m-0">
                {{ noticeEnabled ? '投放中' : '未启用' }}
              </Tag>
              <Tag v-if="config" color="blue" class="m-0 max-w-full truncate">
                {{ noticeTargetSummary }}
              </Tag>
            </div>
          </Descriptions.Item>
        </Descriptions>
      </Card>

      <Alert v-if="saveError" type="error" show-icon :message="saveError">
        <template #action>
          <Button size="small" :disabled="loading || saving" @click="load">加载最新</Button>
        </template>
      </Alert>

      <Row :gutter="[16, 16]">
        <Col :xs="24" :xl="8">
          <Card title="VIP 兑换码获取指引" size="small" :loading="loading && !config" class="h-full">
            <template #extra>
              <Switch
                v-model:checked="vipChannelEnabled"
                :disabled="!config || loading || saving"
                checked-children="已启用"
                un-checked-children="已停用"
              />
            </template>
            <VipForm />
          </Card>
        </Col>

        <Col :xs="24" :xl="8">
          <Card title="应用内轻量公告" size="small" :loading="loading && !config" class="h-full">
            <template #extra>
              <Switch
                v-model:checked="noticeEnabled"
                :disabled="!config || loading || saving"
                checked-children="已启用"
                un-checked-children="已停用"
              />
            </template>
            <NoticeForm />
          </Card>
        </Col>

        <Col :xs="24" :xl="8">
          <Card title="Android 最新版本信息" size="small" :loading="loading && !config" class="h-full">
            <template #extra>
              <Tag v-if="config" color="blue" class="m-0 max-w-[104px] truncate tabular-nums">
                v{{ config.latestVersionName }}
              </Tag>
            </template>
            <ReleaseForm />
          </Card>
        </Col>
      </Row>

      <Card size="small">
        <div class="flex flex-wrap items-center justify-end gap-2">
          <Button :disabled="!config || loading || saving" @click="resetDraft">重置修改</Button>
          <Button type="primary" :disabled="!config || loading" :loading="saving" @click="submitAll">
            保存配置
          </Button>
        </div>
      </Card>
    </div>
  </Page>
</template>
