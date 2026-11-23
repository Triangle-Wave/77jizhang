<script setup lang="ts">
import type { TicketCategory, TicketDetail, TicketRow } from '#/api/ledger';

import { computed, nextTick, ref } from 'vue';
import { useVbenDrawer } from '@vben/common-ui';
import { Alert, Button, Descriptions, message, Tag } from 'ant-design-vue';

import { useVbenForm, z } from '#/adapter/form';
import { closeTicket, getTicket, replyTicket, rewardTicketVip } from '#/api/ledger';
import LoadError from './load-error.vue';
import {
  errorMessage,
  ticketCategoryNames,
  ticketStatusColors,
  ticketStatusNames,
  time,
} from './shared';
import { vipStatusColors, vipStatusNames } from './vip-display';

interface ReplyValues {
  body: string;
  rewardDays?: number;
  close?: boolean;
}

interface QuickReplyPreset {
  label: string;
  body: string;
  suggestedDays?: number;
}

const quickReplyMap: Record<TicketCategory, QuickReplyPreset[]> = {
  recognition: [
    {
      label: '无障碍保活指引',
      body: '您好，自动记账依赖“页面识别”无障碍权限与后台保活。请到「我的 → 微信/支付宝开关 → 故障修复」重新开启无障碍服务，并将77记账加入系统省电白名单与最近任务锁定，即可恢复无感自动记账。',
    },
    {
      label: '补录与截图导入',
      body: '您好，如遇个别跳转过快的订单未自动弹出，您可在付款结果页摇一摇手机补记，或在 App 内通过「截图导入」单张或批量导入账单截图补全记录。',
    },
    {
      label: '感谢排查（+7天VIP）',
      body: '非常感谢您反馈该识别场景！我们已记录排查并将在后续版本优化适配，先为您账号顺延 7 天 VIP 权益作为答谢，后续修复后欢迎体验反馈。',
      suggestedDays: 7,
    },
    {
      label: '补充应用版本信息',
      body: '您好，方便补充一下您当前使用的支付应用名称、大致版本以及停留在哪个页面（例如“支付成功页”或“账单详情页”）吗？无需上传金额或隐私截图，我们会据此精准核对。',
    },
  ],
  sync_vip: [
    {
      label: '云同步冲突说明',
      body: '您好，换机或跨端登录时若出现同步冲突，App 会完整保留两端数据并让您逐条选择“保留本机”或“使用云端”，绝不会静默覆盖已有账单与设置。',
    },
    {
      label: '兑换码核销指引',
      body: '您好，请在「我的 → VIP 会员 → 使用兑换码开通/续期」输入或粘贴兑换码即可激活；若当前已在会员或体验期内，有效时长会在原到期日基础上自动顺延。',
    },
    {
      label: '体验到期数据保留',
      body: '您好，7 天免费体验到期后，您已创建的自定义账本和全部历史账单都会完整保留，随时可查看或使用兑换码无缝转正续期。',
    },
    {
      label: '已核实补偿（+3天VIP）',
      body: '您好，已为您核对账号会员状态并补偿顺延 3 天 VIP 权益，请重启 App 或重进「我的 → VIP」查看最新到期时间。',
      suggestedDays: 3,
    },
  ],
  suggestion: [
    {
      label: '已纳入需求评估',
      body: '非常感谢您的建议！我们已经记录并纳入后续版本产品规划评估池，77记账会持续围绕离线隐私与记账效率打磨体验。',
    },
    {
      label: '采纳建议（+7天VIP）',
      body: '感谢提出非常贴合使用场景的建议！已为您账号顺延 7 天 VIP 权益聊表谢意，功能上线后欢迎继续反馈体验。',
      suggestedDays: 7,
    },
    {
      label: '现有能力替代指引',
      body: '您好，您提到的需求目前可通过「多账本 / 智能归类规则 2.0 / #标签」组合实现，欢迎在「我的 → 账单与备份 → 智能归类规则」里配置体验。',
    },
    {
      label: '补充具体使用场景',
      body: '您好，能否简单补充一下您平时最希望省掉哪一步操作？我们可以结合您的高频动线一起评估更自然的实现方式。',
    },
  ],
  other: [
    {
      label: '已收到核实中',
      body: '您好，您反馈的问题我们已经收到并正在核实，有明确进展会第一时间在此工单内回复您。',
    },
    {
      label: '补偿答谢（+3天VIP）',
      body: '非常感谢您的耐心支持与反馈，已为您账号顺延 3 天 VIP 权益，如有其他使用疑问欢迎随时留言。',
      suggestedDays: 3,
    },
    {
      label: '本地备份与恢复指引',
      body: '您好，纯离线或换机前建议在「我的 → 账单与备份」开启本地自动备份守卫或导出完整 ZIP 备份，支持无损恢复账单、截图、心愿、分期与规则设置。',
    },
    {
      label: '问题已处理请确认',
      body: '您好，该问题已处理完毕，请重新打开对应页面或点击同步后再确认一下；如仍未恢复欢迎直接回复。',
    },
  ],
};

const rewardDayOptions = [
  { label: '不赠送 VIP 天数（仅客服回复）', value: 0 },
  { label: '赠送 +3 天 VIP（体验补偿）', value: 3 },
  { label: '赠送 +7 天 VIP（有效反馈奖励）', value: 7 },
  { label: '赠送 +15 天 VIP（深度贡献奖励）', value: 15 },
  { label: '赠送 +30 天 VIP（月度权益答谢）', value: 30 },
];

const emit = defineEmits<{ saved: [] }>();
const detail = ref<TicketDetail>();
const error = ref('');
const actionError = ref('');
const closingTicket = ref(false);

const isLifetimeVip = computed(
  () => detail.value?.vip?.status === 'active' && detail.value?.vip?.planCode === 'lifetime',
);
const quickReplies = computed(() => quickReplyMap[detail.value?.category ?? 'other'] ?? quickReplyMap.other);

const diagnosticLabels: Record<string, string> = {
  appVersion: '应用版本',
  themeId: '当前主题',
  sdkInt: 'Android SDK',
  accessibilityEnabled: '无障碍自动记账',
  batteryOptimizationIgnored: '电池后台保护',
  shakeEnabled: '摇一摇记账',
  bookScope: '当前账本类型',
};

function formatDiagnosticValue(key: string, value: boolean | number | string) {
  if (typeof value === 'boolean') {
    if (key === 'batteryOptimizationIgnored') return value ? '已忽略电池优化' : '未设置';
    return value ? '已开启' : '未开启';
  }
  if (key === 'themeId') {
    if (value === 'classic') return '77记账经典 (classic)';
    if (value === 'theme-2') return '主题二 (theme-2)';
  }
  if (key === 'bookScope') {
    if (value === 'custom') return '自定义账本';
    if (value === 'default') return '日常账本';
  }
  if (key === 'sdkInt') return `API ${value}`;
  return String(value);
}

const diagnosticEntries = computed(() => {
  const diag = detail.value?.diagnostics;
  if (!diag) return [];
  return Object.entries(diag).map(([key, value]) => ({
    key,
    label: diagnosticLabels[key] ?? key,
    value: formatDiagnosticValue(key, value),
  }));
});

const [ReplyForm, replyForm] = useVbenForm<ReplyValues>({
  commonConfig: {
    componentProps: { class: 'w-full' },
    formFieldProps: { validateOn: ['blur'] },
  },
  handleSubmit: submitReply,
  layout: 'vertical',
  schema: [
    {
      component: 'Select',
      componentProps: () => ({
        disabled: isLifetimeVip.value,
        options: rewardDayOptions,
        placeholder: isLifetimeVip.value ? '该用户已是终身会员，无需赠送天数' : '选择随单赠送 VIP 天数',
      }),
      defaultValue: 0,
      fieldName: 'rewardDays',
      help: '可选随回复顺延或开通 VIP 时长（终身会员不可叠加），操作自动写入审计日志',
      label: '随单奖励 / 补偿 VIP',
      rules: z.number().int().min(0).max(365).optional(),
    },
    {
      component: 'Textarea',
      componentProps: {
        maxlength: 1000,
        placeholder: '输入给用户的客服回复内容…',
        rows: 3,
        showCount: true,
      },
      defaultValue: '',
      fieldName: 'body',
      label: '客服回复',
      rules: z.string().trim().min(1, '请填写回复内容').max(1000, '回复不能超过 1000 字'),
    },
    {
      component: 'Switch',
      componentProps: { class: '!w-auto' },
      defaultValue: false,
      fieldName: 'close',
      label: '发送后同时结单',
    },
  ],
  scrollToFirstError: true,
  showDefaultActions: false,
});

const [Drawer, drawerApi] = useVbenDrawer<Pick<TicketRow, 'id'>>({
  title: '工单详情',
  confirmText: '发送回复',
  cancelText: '关闭',
  onConfirm: () => replyForm.validateAndSubmit(),
  onOpenChange(open) {
    if (open) void load();
  },
});
const drawerState = drawerApi.useStore();

async function applyQuickReply(preset: QuickReplyPreset) {
  await replyForm.setFieldValue('body', preset.body);
  if (preset.suggestedDays && !isLifetimeVip.value) {
    await replyForm.setFieldValue('rewardDays', preset.suggestedDays);
  }
}

async function load() {
  detail.value = undefined;
  error.value = '';
  actionError.value = '';
  drawerApi.setState({ loading: true });
  try {
    const target = drawerApi.getData();
    detail.value = await getTicket(target!.id);
    if (detail.value.status !== 'closed') {
      await nextTick();
      await replyForm.reset();
    }
  } catch (failure) {
    error.value = errorMessage(failure);
  } finally {
    drawerApi.setState({ loading: false });
  }
}

async function submitReply(values: ReplyValues) {
  if (!detail.value) return;
  actionError.value = '';
  drawerApi.lock();
  try {
    const rewardDays = Number(values.rewardDays ?? 0);
    if (rewardDays > 0) {
      detail.value = await rewardTicketVip(detail.value.id, {
        days: rewardDays,
        body: values.body.trim(),
        close: Boolean(values.close),
      });
      message.success(
        values.close ? `已赠送 ${rewardDays} 天 VIP、回复并结单` : `已赠送 ${rewardDays} 天 VIP 并发送回复`,
      );
    } else {
      detail.value = await replyTicket(detail.value.id, {
        body: values.body.trim(),
        close: Boolean(values.close),
      });
      message.success(values.close ? '已回复并结单' : '回复已发送');
    }
    emit('saved');
    if (detail.value.status !== 'closed') {
      await nextTick();
      await replyForm.reset();
    }
  } catch (failure) {
    actionError.value = errorMessage(failure);
  } finally {
    drawerApi.unlock();
  }
}

async function handleCloseTicket() {
  if (!detail.value || closingTicket.value) return;
  actionError.value = '';
  closingTicket.value = true;
  drawerApi.lock();
  try {
    detail.value = await closeTicket(detail.value.id);
    message.success('已结单');
    emit('saved');
  } catch (failure) {
    actionError.value = errorMessage(failure);
  } finally {
    closingTicket.value = false;
    drawerApi.unlock();
  }
}
</script>

<template>
  <Drawer
    class="w-full md:w-1/2 xl:w-2/5"
    :show-confirm-button="!!detail && !error && detail.status !== 'closed'"
  >
    <LoadError v-if="error" :message="error" @retry="load" />
    <div v-else-if="detail" class="flex flex-col gap-3">
      <Descriptions :column="1" bordered size="small" :label-style="{ whiteSpace: 'nowrap' }">
        <Descriptions.Item label="所属用户">
          <div class="flex flex-wrap items-center gap-1">
            <span>{{ detail.username }}</span>
            <Tag :color="vipStatusColors[detail.vip?.status ?? 'ordinary']">
              {{ vipStatusNames[detail.vip?.status ?? 'ordinary'] }}
            </Tag>
            <Tag v-if="detail.vip?.isTrial && detail.vip?.status === 'active'" color="cyan">
              7 天体验中
            </Tag>
            <Tag v-if="detail.vip?.status === 'active'" color="default">
              {{ detail.vip.expiresOn ? `${detail.vip.expiresOn} 到期` : '终身有效' }}
            </Tag>
            <Tag v-if="detail.vip_priority" color="gold">VIP 优先响应</Tag>
          </div>
        </Descriptions.Item>
        <Descriptions.Item label="问题分类">
          {{ ticketCategoryNames[detail.category] }}
        </Descriptions.Item>
        <Descriptions.Item label="工单标题">
          <span class="font-medium break-words">{{ detail.subject }}</span>
        </Descriptions.Item>
        <Descriptions.Item label="工单状态">
          <Tag :color="ticketStatusColors[detail.status]">
            {{ ticketStatusNames[detail.status] }}
          </Tag>
          <Tag v-if="detail.unread_by_user" color="processing">用户尚未查看新回复</Tag>
        </Descriptions.Item>
        <Descriptions.Item label="提交时间">{{ time(detail.created_at) }}</Descriptions.Item>
        <Descriptions.Item label="最近更新">{{ time(detail.updated_at) }}</Descriptions.Item>
      </Descriptions>

      <Descriptions
        v-if="diagnosticEntries.length"
        title="脱敏环境诊断摘要"
        :column="{ xs: 1, sm: 2, md: 2 }"
        :label-style="{ whiteSpace: 'nowrap' }"
        bordered
        size="small"
      >
        <Descriptions.Item v-for="item in diagnosticEntries" :key="item.key" :label="item.label">
          {{ item.value }}
        </Descriptions.Item>
      </Descriptions>

      <div class="flex flex-col gap-2">
        <div class="text-sm font-medium">对话记录（{{ detail.messages.length }}）</div>
        <div class="flex flex-col gap-3 rounded-md border border-border p-3">
          <div
            v-for="msg in detail.messages"
            :key="msg.id"
            class="rounded-md p-3 text-sm"
            :class="msg.sender_role === 'admin' ? 'bg-primary/5 border border-primary/20' : 'bg-muted/50'"
          >
            <div class="mb-1 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <div class="flex items-center gap-2">
                <Tag :color="msg.sender_role === 'admin' ? 'processing' : 'default'" class="mr-0">
                  {{ msg.sender_role === 'admin' ? '客服回复' : '用户提问' }}
                </Tag>
                <span>{{ msg.sender_name }}</span>
              </div>
              <span class="tabular-nums">{{ time(msg.created_at) }}</span>
            </div>
            <div class="whitespace-pre-wrap break-words leading-relaxed">{{ msg.body }}</div>
          </div>
        </div>
      </div>

      <template v-if="detail.status !== 'closed'">
        <div class="flex flex-col gap-2">
          <div class="text-xs text-muted-foreground">快捷回复常用语（点击自动填入，提交前可修改）</div>
          <div class="flex flex-wrap gap-2">
            <Button
              v-for="preset in quickReplies"
              :key="preset.label"
              size="small"
              :disabled="drawerState.submitting"
              @click="applyQuickReply(preset)"
            >
              {{ preset.label }}
            </Button>
          </div>
        </div>
        <ReplyForm />
      </template>
      <Alert v-else type="info" show-icon message="该工单已结单，无需继续处理" />

      <Alert v-if="actionError" type="error" show-icon :message="actionError" />
    </div>

    <template #prepend-footer>
      <Button
        v-if="detail && !error && detail.status !== 'closed'"
        danger
        class="mr-auto"
        :disabled="drawerState.submitting"
        :loading="closingTicket"
        @click="handleCloseTicket"
      >
        直接结单
      </Button>
    </template>
  </Drawer>
</template>
