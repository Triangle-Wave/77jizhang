<script setup lang="ts">
import type { AuditRow, BillRow, TicketCategory, TicketRow } from '#/api/ledger';
import type { VxeTableGridOptions } from '#/adapter/vxe-table';

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { Page, useVbenDrawer, VbenTableAction } from '@vben/common-ui';
import { Button, Card, Col, Descriptions, Row, Statistic, Tag } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getSummary } from '#/api/ledger';
import LoadError from './load-error.vue';
import Detail from './record-detail.vue';
import { actionNames, auditTargetName, money, resultNames, ticketCategoryNames, time, useLoad } from './shared';
import TicketDetailDrawer from './ticket-detail.vue';

type PendingRow = BillRow & { rowKey: string };
const router = useRouter();
const { data, loading, error, load } = useLoad(getSummary);
const [RecordDrawer, drawer] = useVbenDrawer({ connectedComponent: Detail });
const [TicketDrawer, ticketDrawer] = useVbenDrawer({ connectedComponent: TicketDetailDrawer });

const mobileQuery = typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)') : null;
const isMobile = ref(mobileQuery?.matches ?? false);

function buildPendingColumns(mobile: boolean): VxeTableGridOptions<PendingRow>['columns'] {
  return [
    { field: 'username', title: '用户', minWidth: 130 },
    { field: 'merchant', title: '商户', minWidth: 180, formatter: ({ cellValue }) => cellValue || '待补全商户' },
    { field: 'amount_cents', title: '金额', align: 'right', minWidth: 140, slots: { default: 'amount' } },
    {
      title: '操作',
      align: 'center',
      ...(mobile ? { minWidth: 90 } : { fixed: 'right', width: 90 }),
      slots: { default: 'action' },
    },
  ];
}

function buildTicketColumns(mobile: boolean): VxeTableGridOptions<TicketRow>['columns'] {
  return [
    { field: 'username', title: '用户', minWidth: 180, slots: { default: 'ticketUser' } },
    {
      field: 'category',
      title: '问题分类',
      minWidth: 110,
      formatter: ({ cellValue }) => ticketCategoryNames[cellValue as TicketCategory] ?? String(cellValue ?? ''),
    },
    { field: 'subject', title: '工单标题', minWidth: 220 },
    { field: 'updated_at', title: '最近更新', minWidth: 160, formatter: ({ cellValue }) => time(cellValue) },
    {
      title: '操作',
      align: 'center',
      ...(mobile ? { minWidth: 90 } : { fixed: 'right', width: 90 }),
      slots: { default: 'ticketAction' },
    },
  ];
}

const [PendingGrid, pendingApi] = useVbenVxeGrid<PendingRow>({
  gridOptions: {
    align: 'left',
    columns: buildPendingColumns(isMobile.value),
    data: [],
    emptyText: '暂无记录',
    pagerConfig: { enabled: false },
    rowConfig: { keyField: 'rowKey', isHover: true },
  } satisfies VxeTableGridOptions<PendingRow>,
  tableTitle: '待确认账单',
});

const [OpenTicketsGrid, openTicketsApi] = useVbenVxeGrid<TicketRow>({
  gridOptions: {
    align: 'left',
    columns: buildTicketColumns(isMobile.value),
    data: [],
    emptyText: '暂无记录',
    pagerConfig: { enabled: false },
    rowConfig: { keyField: 'id', isHover: true },
  } satisfies VxeTableGridOptions<TicketRow>,
  tableTitle: '待处理工单',
});

const [AuditGrid, auditApi] = useVbenVxeGrid<AuditRow>({
  gridOptions: {
    align: 'left',
    columns: [
      { field: 'created_at', title: '时间', minWidth: 170, formatter: ({ cellValue }) => time(cellValue) },
      { field: 'actor_name', title: '操作人', minWidth: 140 },
      { field: 'action', title: '操作', minWidth: 140, formatter: ({ cellValue }) => actionNames[cellValue]! },
      { field: 'target_name', title: '对象', minWidth: 140, formatter: ({ row }) => auditTargetName(row) },
      { field: 'status', title: '结果', align: 'center', minWidth: 100, slots: { default: 'status' } },
    ],
    data: [],
    emptyText: '暂无记录',
    pagerConfig: { enabled: false },
    rowConfig: { keyField: 'id', isHover: true },
  } satisfies VxeTableGridOptions<AuditRow>,
  tableTitle: '最近操作',
});

const redeemRate = computed(() => {
  const total = data.value?.vipCodesTotal ?? 0;
  if (!total) return '—';
  const redeemed = data.value?.vipCodesRedeemed ?? 0;
  return `${Math.round((redeemed / total) * 100)}%`;
});

const trialRate = computed(() => {
  const claimed = data.value?.trialClaimedCount ?? 0;
  if (!claimed) return '—';
  const converted = data.value?.trialConvertedCount ?? 0;
  return `${Math.round((converted / claimed) * 100)}%`;
});

function syncGridData() {
  if (!data.value) return;
  pendingApi.setGridOptions({
    columns: buildPendingColumns(isMobile.value),
    data: data.value.pendingRecords.map((row) => ({ ...row, rowKey: `${row.user_id}:${row.uid}` })),
  });
  openTicketsApi.setGridOptions({
    columns: buildTicketColumns(isMobile.value),
    data: data.value.openTickets ?? [],
  });
}

function handleMediaChange(event: MediaQueryListEvent) {
  isMobile.value = event.matches;
  pendingApi.setGridOptions({ columns: buildPendingColumns(event.matches) });
  openTicketsApi.setGridOptions({ columns: buildTicketColumns(event.matches) });
  syncGridData();
}

watch(data, (summary) => {
  if (!summary) return;
  syncGridData();
  auditApi.setGridOptions({ data: summary.recentActions });
});
watch(loading, (value) => {
  pendingApi.setLoading(value);
  openTicketsApi.setLoading(value);
  auditApi.setLoading(value);
});
onMounted(() => {
  mobileQuery?.addEventListener('change', handleMediaChange);
  void load();
});
onBeforeUnmount(() => {
  mobileQuery?.removeEventListener('change', handleMediaChange);
});
</script>

<template>
  <Page>
    <LoadError v-if="error" :message="error" @retry="load" />
    <div v-else class="flex flex-col gap-4">
      <Row :gutter="[16, 16]">
        <Col :xs="24" :lg="8">
          <Card title="用户与客服" size="small" :loading="loading" class="h-full">
            <template #extra>
              <Button type="link" size="small" class="px-0" @click="router.push('/tickets?status=open')">客服工单</Button>
            </template>
            <Row :gutter="[16, 16]">
              <Col :span="12"><Statistic title="用户总数" :value="data?.users" class="tabular-nums" /></Col>
              <Col :span="12"><Statistic title="近 7 日新增" :value="data?.newUsers7d" class="tabular-nums" /></Col>
              <Col :span="12"><Statistic title="7 日同步活跃" :value="data?.activeSyncUsers7d" class="tabular-nums" /></Col>
              <Col :span="12"><Statistic title="30 日同步活跃" :value="data?.activeSyncUsers30d" class="tabular-nums" /></Col>
              <Col :span="12">
                <div class="cursor-pointer" @click="router.push('/tickets?status=open')">
                  <Statistic title="待处理工单" :value="data?.openTicketsCount" class="tabular-nums" />
                </div>
              </Col>
              <Col :span="12">
                <div class="cursor-pointer" @click="router.push('/tickets?status=open&vipOnly=true')">
                  <Statistic title="VIP 优先待办" :value="data?.openVipTicketsCount" class="tabular-nums" />
                </div>
              </Col>
            </Row>
            <Descriptions :column="2" size="small" class="mt-3">
              <Descriptions.Item v-for="(label, key) in ticketCategoryNames" :key="key" :label="label">
                <Button
                  type="link"
                  size="small"
                  class="h-auto px-0 tabular-nums"
                  @click="router.push(`/tickets?status=open&category=${key}`)"
                >
                  {{ data?.ticketCategories?.[key as TicketCategory] ?? 0 }}
                </Button>
              </Descriptions.Item>
            </Descriptions>
          </Card>
        </Col>
        <Col :xs="24" :lg="8">
          <Card title="会员与兑换码" size="small" :loading="loading" class="workspace-kpi-card-multi h-full">
            <template #extra>
              <div class="flex flex-wrap items-center gap-x-4 gap-y-1 sm:justify-end">
                <Button type="link" size="small" class="px-0" @click="router.push('/users')">会员列表</Button>
                <Button type="link" size="small" class="px-0" @click="router.push('/vip-codes')">兑换码管理</Button>
                <Button type="link" size="small" class="px-0" @click="router.push('/ops-config')">运营配置</Button>
              </div>
            </template>
            <Row :gutter="[16, 16]">
              <Col :span="12"><Statistic title="有效 VIP" :value="data?.activeVipCount" class="tabular-nums" /></Col>
              <Col :span="12">
                <div class="cursor-pointer" @click="router.push('/users')">
                  <Statistic
                    title="7 天试用 / 已转正"
                    :value="data?.trialClaimedCount"
                    :suffix="data ? `/ ${data.trialConvertedCount}` : undefined"
                    class="tabular-nums"
                  />
                </div>
              </Col>
              <Col :span="12">
                <Statistic
                  title="已核销兑换码"
                  :value="data?.vipCodesRedeemed"
                  :suffix="data ? `/ ${data.vipCodesTotal}` : undefined"
                  class="tabular-nums"
                />
              </Col>
              <Col :span="12"><Statistic title="可用兑换码" :value="data?.vipCodesUnused" class="tabular-nums" /></Col>
              <Col :span="12"><Statistic title="兑换核销率" :value="redeemRate" class="tabular-nums" /></Col>
              <Col :span="12"><Statistic title="试用转正率" :value="trialRate" class="tabular-nums" /></Col>
            </Row>
            <Descriptions :column="{ xs: 1, sm: 2 }" size="small" class="mt-3">
              <Descriptions.Item label="云端原图总量">
                <span class="whitespace-nowrap tabular-nums">{{ data?.cloudMediaObjectsTotal ?? 0 }} 张</span>
              </Descriptions.Item>
              <Descriptions.Item label="原图满额待转化">
                <span class="whitespace-nowrap tabular-nums">{{ data?.freeQuotaReachedUsersCount ?? 0 }} 人</span>
              </Descriptions.Item>
            </Descriptions>
          </Card>
        </Col>
        <Col :xs="24" :lg="8">
          <Card title="账单与渠道" size="small" :loading="loading" class="h-full">
            <template #extra>
              <Button type="link" size="small" class="px-0" @click="router.push('/records')">账单管理</Button>
            </template>
            <Row :gutter="[16, 16]">
              <Col :span="12"><Statistic title="账单总数" :value="data?.records" class="tabular-nums" /></Col>
              <Col :span="12"><Statistic title="待确认" :value="data?.pending" class="tabular-nums" /></Col>
              <Col :span="12">
                <Statistic
                  title="待复核率"
                  :value="`${data?.reviewRatePct ?? 0}%`"
                  class="tabular-nums"
                />
              </Col>
              <Col :span="12">
                <div class="cursor-pointer" @click="router.push('/records?state=REVIEW')">
                  <Statistic title="超 7 日待确认" :value="data?.pending7d ?? 0" class="tabular-nums" />
                </div>
              </Col>
            </Row>
            <Descriptions :column="{ xs: 1, sm: 2 }" size="small" class="mt-3">
              <Descriptions.Item label="自动记账">
                <span class="tabular-nums">{{ data?.channels.autoCapture ?? 0 }}</span>
              </Descriptions.Item>
              <Descriptions.Item label="摇一摇">
                <span class="tabular-nums">{{ data?.channels.shake ?? 0 }}</span>
              </Descriptions.Item>
              <Descriptions.Item label="截图导入">
                <span class="tabular-nums">{{ data?.channels.imageImport ?? 0 }}</span>
              </Descriptions.Item>
              <Descriptions.Item label="账单直导">
                <span class="tabular-nums">{{ data?.channels.statementImport ?? 0 }}</span>
              </Descriptions.Item>
              <Descriptions.Item label="手动记账">
                <span class="tabular-nums">{{ data?.channels.manual ?? 0 }}</span>
              </Descriptions.Item>
              <Descriptions.Item label="共享协作账本">
                <span class="whitespace-nowrap tabular-nums">{{ data?.sharedBooksCount ?? 0 }} 个 / {{ data?.sharedBookMembersCount ?? 0 }} 人</span>
              </Descriptions.Item>
            </Descriptions>
          </Card>
        </Col>
      </Row>
      <OpenTicketsGrid>
        <template #toolbar-tools><Button type="link" @click="router.push('/tickets?status=open')">查看工单</Button></template>
        <template #ticketUser="{ row }">
          <div class="flex flex-wrap items-center gap-1">
            <span>{{ row.username }}</span>
            <Tag v-if="row.vip_priority" color="gold">VIP 优先</Tag>
          </div>
        </template>
        <template #ticketAction="{ row }">
          <VbenTableAction align="center" :actions="[{ text: '处理', onClick: () => ticketDrawer.setData({ id: row.id }).open() }]" />
        </template>
      </OpenTicketsGrid>
      <PendingGrid>
        <template #toolbar-tools><Button type="link" @click="router.push('/records')">查看账单</Button></template>
        <template #amount="{ row }"><span class="tabular-nums">{{ money(row.amount_cents) }}</span></template>
        <template #action="{ row }"><VbenTableAction align="center" :actions="[{ text: '详情', onClick: () => drawer.setData(row).open() }]" /></template>
      </PendingGrid>
      <AuditGrid>
        <template #toolbar-tools><Button type="link" @click="router.push('/audit')">查看全部</Button></template>
        <template #status="{ row }"><Tag :color="row.status === 'succeeded' ? 'success' : row.status === 'failed' ? 'error' : 'processing'">{{ resultNames[row.status] }}</Tag></template>
      </AuditGrid>
    </div>
    <RecordDrawer @saved="load" />
    <TicketDrawer @saved="load" />
  </Page>
</template>

<style scoped>
@media (max-width: 639px) {
  :deep(.workspace-kpi-card-multi .ant-card-head-wrapper) {
    flex-wrap: wrap;
    row-gap: 4px;
    padding-top: 8px;
    padding-bottom: 8px;
  }

  :deep(.workspace-kpi-card-multi .ant-card-head-title) {
    flex: 1 0 100%;
    padding: 0;
  }

  :deep(.workspace-kpi-card-multi .ant-card-extra) {
    margin-inline-start: 0;
    padding: 0;
  }
}
</style>
