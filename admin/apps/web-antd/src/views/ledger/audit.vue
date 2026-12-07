<script setup lang="ts">
import type { AuditRow, TicketStatus, VipCodeStatus, VipPlanCode, VipStatus } from '#/api/ledger';
import type { VxeTableGridOptions } from '#/adapter/vxe-table';

import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Page, useVbenDrawer, VbenTableAction } from '@vben/common-ui';
import { Alert, Card, Descriptions, Tag } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getAudit } from '#/api/ledger';
import LoadError from './load-error.vue';
import { actionNames, auditTargetName, errorMessage, money, resultNames, ticketStatusNames, time } from './shared';
import { vipCodeStatusNames, vipPlanNames, vipStatusNames } from './vip-display';

type ChangeRow = { field: string; before: unknown; after: unknown };
const error = ref('');
const selected = ref<AuditRow>();
const changeRows = ref<ChangeRow[]>([]);
const mobileQuery = typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)') : null;
const isMobile = ref(mobileQuery?.matches ?? false);
function handleMediaChange(event: MediaQueryListEvent) {
  isMobile.value = event.matches;
}
onMounted(() => mobileQuery?.addEventListener('change', handleMediaChange));
onBeforeUnmount(() => mobileQuery?.removeEventListener('change', handleMediaChange));
const fieldNames: Record<string, string> = {
  merchant: '商户', category: '分类', note: '备注', username: '用户名',
  enabled: '启用状态', passwordReset: '重设密码',
  status: '状态', code: '套餐', planCode: '套餐', startsAt: '开通时间', expiresOn: '有效至',
  revokedAt: '撤销时间', isTrial: '7天体验', priceCents: '标价', renewalPriceCents: '次月起价格',
  codeCount: '生成数量', redeemUntil: '兑换截止日', codeStatus: '状态',
  subject: '工单标题', closedWithReply: '回复后结单', messageId: '回复编号',
  grantedDays: '赠送天数', ticketStatus: '工单状态', closedWithReward: '奖励后结单',
  vipChannelEnabled: '购卡指引开关', vipChannelTitle: '购卡指引标题', vipChannelBody: '购卡指引说明',
  vipChannelCopyLabel: '复制按钮文案', vipChannelCopyValue: '复制内容', vipChannelQrUrl: '群二维码地址',
  noticeEnabled: '公告开关', noticeId: '公告标识', noticeTitle: '公告标题', noticeBody: '公告内容',
  latestVersionName: '最新版本号', latestVersionCode: '版本构建号',
  releaseNotes: '更新说明', downloadUrl: '下载链接',
  title: '议题标题', summary: '价值说明', isActive: '前台可见', sortOrder: '排序权重',
};
const [Drawer, drawer] = useVbenDrawer({ title: '操作详情', showConfirmButton: false, cancelText: '关闭' });
const [ChangesGrid, changesApi] = useVbenVxeGrid<ChangeRow>({
  gridOptions: {
    align: 'left',
    columns: [
      {
        field: 'field',
        title: '字段',
        width: 112,
        formatter: ({ cellValue }) => (cellValue === 'code' && selected.value?.action === 'vip.code_void'
          ? '兑换码'
          : (fieldNames[cellValue] ?? cellValue)),
      },
      { field: 'before', title: '修改前', minWidth: 130, slots: { default: 'before' } },
      { field: 'after', title: '修改后', minWidth: 180, slots: { default: 'after' } },
    ],
    data: [],
    emptyText: '暂无记录',
    pagerConfig: { enabled: false },
    rowConfig: { keyField: 'field' },
    showOverflow: false,
  } satisfies VxeTableGridOptions<ChangeRow>,
});

function buildColumns(mobile: boolean): VxeTableGridOptions<AuditRow>['columns'] {
  if (mobile) {
    return [
      { field: 'action', title: '操作记录', minWidth: 184, showOverflow: false, slots: { default: 'mobileRow' } },
      { title: '操作', align: 'center', width: 62, slots: { default: 'action' } },
    ];
  }
  return [
    { field: 'created_at', title: '时间', minWidth: 170, formatter: ({ cellValue }) => time(cellValue) },
    { field: 'action', title: '操作', minWidth: 140, formatter: ({ cellValue }) => actionNames[cellValue]! },
    { field: 'target_name', title: '对象', minWidth: 140, formatter: ({ row }) => auditTargetName(row) },
    { field: 'actor_name', title: '操作人', minWidth: 140 },
    { field: 'status', title: '结果', align: 'center', minWidth: 100, slots: { default: 'status' } },
    {
      title: '操作',
      align: 'center',
      fixed: 'right',
      width: 90,
      slots: { default: 'action' },
    },
  ];
}

function buildPagerConfig(mobile: boolean): VxeTableGridOptions<AuditRow>['pagerConfig'] {
  return mobile
    ? { pageSize: 10, pagerCount: 3, layouts: ['PrevPage', 'JumpNumber', 'NextPage', 'Total'] }
    : { pageSize: 20, pageSizes: [10, 20, 50, 100] };
}

const [Grid, gridApi] = useVbenVxeGrid<AuditRow>({
  gridOptions: {
    align: 'left',
    ...(isMobile.value ? { cellConfig: { height: 74 } } : {}),
    columns: buildColumns(isMobile.value),
    emptyText: '暂无记录',
    height: isMobile.value ? '490px' : 'auto',
    pagerConfig: buildPagerConfig(isMobile.value),
    proxyConfig: {
      ajax: {
        query: async ({ page }) => {
          error.value = '';
          return getAudit(page.currentPage, page.pageSize);
        },
        queryError: ({ response }) => { error.value = errorMessage(response); },
      },
    },
    rowConfig: { keyField: 'id', isHover: true },
    toolbarConfig: { custom: true, refresh: false, zoom: true },
  } satisfies VxeTableGridOptions<AuditRow>,
  tableTitle: '操作日志',
});

watch(isMobile, (mobile) => {
  gridApi.setGridOptions({
    ...(mobile ? { cellConfig: { height: 74 } } : { cellConfig: { height: undefined } }),
    columns: buildColumns(mobile),
    height: mobile ? '490px' : 'auto',
    pagerConfig: buildPagerConfig(mobile),
  });
});

function fieldLabel(field: string) {
  if (field === 'code' && selected.value?.action === 'vip.code_void') return '兑换码';
  return fieldNames[field] ?? field;
}

function open(row: AuditRow) {
  selected.value = row;
  const rows = Object.keys(row.after_values)
    .filter((field) => field !== 'expiresAt')
    .map((field) => ({
      field,
      before: row.before_values[field],
      after: row.after_values[field],
    }));
  changeRows.value = rows;
  changesApi.setGridOptions({ data: rows });
  drawer.open();
}

function show(field: string, value: unknown) {
  if (value === undefined) return '无';
  if (field === 'priceCents' || field === 'renewalPriceCents') return typeof value === 'number' ? money(value) : '未设置';
  if (field === 'grantedDays') return typeof value === 'number' ? `${value} 天` : '无';
  if (field === 'redeemUntil') return typeof value === 'string' && value ? value : '长期有效';
  if (value === '') return '无';
  if (typeof value === 'string') {
    if (field === 'planCode' || (field === 'code' && value in vipPlanNames)) return vipPlanNames[value as VipPlanCode];
    if (field === 'ticketStatus') return ticketStatusNames[value as TicketStatus] ?? value;
    if (field === 'status') {
      if (selected.value?.action.startsWith('ticket.') && value in ticketStatusNames) {
        return ticketStatusNames[value as TicketStatus];
      }
      return vipStatusNames[value as VipStatus] ?? value;
    }
    if (field === 'codeStatus') return vipCodeStatusNames[value as VipCodeStatus];
    if (field === 'startsAt' || field === 'revokedAt') return time(value);
  }
  return typeof value === 'boolean' ? (value ? '是' : '否') : String(value ?? '无');
}
</script>

<template>
  <Page :auto-content-height="!isMobile">
    <LoadError v-if="error" :message="error" @retry="() => gridApi.query()" />
    <Grid v-show="!error" :key="isMobile ? 'mobile' : 'desktop'">
      <template #mobileRow="{ row }">
        <div class="flex flex-col gap-0.5 py-1 text-xs leading-snug">
          <div class="flex items-center gap-1.5 font-medium text-foreground">
            <span class="truncate">{{ actionNames[row.action] }}</span>
            <Tag :color="row.status === 'succeeded' ? 'success' : row.status === 'failed' ? 'error' : 'processing'" class="mr-0 text-[11px] leading-tight">
              {{ resultNames[row.status] }}
            </Tag>
          </div>
          <div class="truncate text-muted-foreground">{{ auditTargetName(row) }} · {{ row.actor_name }}</div>
          <div class="text-[11px] text-muted-foreground tabular-nums">{{ time(row.created_at) }}</div>
        </div>
      </template>
      <template #status="{ row }">
        <Tag :color="row.status === 'succeeded' ? 'success' : row.status === 'failed' ? 'error' : 'processing'">{{ resultNames[row.status] }}</Tag>
      </template>
      <template #action="{ row }">
        <VbenTableAction align="center" :actions="[{ text: '详情', onClick: () => open(row) }]" />
      </template>
    </Grid>
    <Drawer class="w-full md:w-2/5">
      <div v-if="selected" class="flex flex-col gap-4">
        <Descriptions :column="1" bordered size="small">
          <Descriptions.Item label="操作人">{{ selected.actor_name }}</Descriptions.Item>
          <Descriptions.Item label="操作">{{ actionNames[selected.action] }}</Descriptions.Item>
          <Descriptions.Item label="对象">{{ auditTargetName(selected) }}</Descriptions.Item>
          <Descriptions.Item label="时间">{{ time(selected.created_at) }}</Descriptions.Item>
          <Descriptions.Item label="结果"><Tag :color="selected.status === 'succeeded' ? 'success' : selected.status === 'failed' ? 'error' : 'processing'">{{ resultNames[selected.status] }}</Tag></Descriptions.Item>
        </Descriptions>
        <Alert v-if="selected.error" type="error" show-icon :message="selected.error" />
        <template v-if="selected.action !== 'user.password_reset'">
          <div v-if="isMobile" class="flex flex-col gap-2.5">
            <Card v-for="item in changeRows" :key="item.field" :title="fieldLabel(item.field)" size="small">
              <Descriptions :column="1" size="small">
                <Descriptions.Item label="修改前">
                  <span class="whitespace-pre-wrap break-all">{{ show(item.field, item.before) }}</span>
                </Descriptions.Item>
                <Descriptions.Item label="修改后">
                  <span class="whitespace-pre-wrap break-all">{{ show(item.field, item.after) }}</span>
                </Descriptions.Item>
              </Descriptions>
            </Card>
          </div>
          <ChangesGrid v-else>
            <template #before="{ row }"><span class="whitespace-pre-wrap break-all">{{ show(row.field, row.before) }}</span></template>
            <template #after="{ row }"><span class="whitespace-pre-wrap break-all font-variant-numeric">{{ show(row.field, row.after) }}</span></template>
          </ChangesGrid>
        </template>
      </div>
    </Drawer>
  </Page>
</template>
