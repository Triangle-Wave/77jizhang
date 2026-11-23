<script setup lang="ts">
import type {
  VipBatchStatRow,
  VipBatchStatsResponse,
  VipCodeRow,
  VipCodeStatus,
  VipPlanCode,
  VipTopInviterRow,
} from '#/api/ledger';
import type { VxeTableGridOptions } from '#/adapter/vxe-table';

import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { Page, useVbenModal, VbenTableAction } from '@vben/common-ui';
import { Alert, Button, Card, Descriptions, message, Statistic, Tabs, Tag } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { exportVipCodesFile, getVipCodeBatchStats, getVipCodes, voidVipCode } from '#/api/ledger';
import LoadError from './load-error.vue';
import { errorMessage, searchFormConfig, time } from './shared';
import VipCodeCreate from './vip-code-create.vue';
import { copyText, vipCodeStatusColors, vipCodeStatusNames, vipPlanNames } from './vip-display';

interface VipCodeFilters {
  query?: string;
  planCode?: VipPlanCode;
  status?: VipCodeStatus;
}

type VipBatchGridRow = VipBatchStatRow & { rowKey: string };

const activeTab = ref<'codes' | 'analytics'>('codes');
const error = ref('');
const analyticsError = ref('');
const analyticsLoaded = ref(false);
const analyticsData = shallowRef<VipBatchStatsResponse>();
const voidTarget = ref<VipCodeRow>();
const voidError = ref('');
const exportingFormat = ref<'csv' | 'txt' | null>(null);
const activeFilters = ref<VipCodeFilters>({});
const mobileQuery = typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)') : null;
const isMobile = ref(mobileQuery?.matches ?? false);
const [CreateModal, createModal] = useVbenModal({ connectedComponent: VipCodeCreate });
const planOptions = Object.entries(vipPlanNames).map(([value, label]) => ({ label, value }));
const statusOptions = Object.entries(vipCodeStatusNames).map(([value, label]) => ({ label, value }));

function buildColumns(mobile: boolean): VxeTableGridOptions<VipCodeRow>['columns'] {
  return [
    { field: 'code', title: '兑换码', minWidth: 192, slots: { default: 'code' } },
    {
      field: 'plan_code',
      title: '套餐',
      minWidth: 92,
      formatter: ({ cellValue }) => vipPlanNames[cellValue as VipPlanCode],
    },
    { field: 'effective_status', title: '状态', align: 'center', minWidth: 84, slots: { default: 'status' } },
    { field: 'note', title: '批次备注', minWidth: 145, formatter: ({ cellValue }) => cellValue || '—' },
    { field: 'redeem_until', title: '兑换截止日', minWidth: 100, formatter: ({ cellValue }) => cellValue || '长期有效' },
    { field: 'redeemed_username', title: '核销用户', minWidth: 115, formatter: ({ cellValue }) => cellValue || '—' },
    {
      field: 'redeemed_at',
      title: '核销时间',
      minWidth: 140,
      formatter: ({ cellValue }) => (cellValue ? time(cellValue) : '—'),
    },
    { field: 'created_at', title: '创建时间', minWidth: 140, formatter: ({ cellValue }) => time(cellValue) },
    {
      title: '操作',
      align: 'center',
      ...(mobile ? { minWidth: 110 } : { fixed: 'right', width: 110 }),
      slots: { default: 'action' },
    },
  ];
}

function buildBatchColumns(mobile: boolean): VxeTableGridOptions<VipBatchGridRow>['columns'] {
  return [
    { field: 'batch_label', title: '渠道批次备注', minWidth: 150, slots: { default: 'batchLabel' } },
    {
      field: 'plan_code',
      title: '套餐',
      minWidth: 88,
      formatter: ({ cellValue }) => vipPlanNames[cellValue as VipPlanCode],
    },
    { field: 'total_count', title: '生成数', align: 'right', minWidth: 82, className: 'tabular-nums' },
    { field: 'redeemed_count', title: '核销 / 核销率', minWidth: 145, slots: { default: 'redemption' } },
    {
      field: 'unused_count',
      title: '可用 / 过期 / 作废',
      minWidth: 138,
      className: 'tabular-nums',
      formatter: ({ row }) => `${row.unused_count} / ${row.expired_count} / ${row.voided_count}`,
    },
    { field: 'active_sync_users', title: '活跃同步用户', align: 'right', minWidth: 115, className: 'tabular-nums' },
    {
      field: 'latest_redeemed_at',
      title: '最近核销时间',
      minWidth: 140,
      formatter: ({ cellValue }) => (cellValue ? time(cellValue) : '暂无核销'),
    },
    {
      title: '操作',
      align: 'center',
      ...(mobile ? { minWidth: 112 } : { fixed: 'right', width: 112 }),
      slots: { default: 'action' },
    },
  ];
}

const inviterColumns: VxeTableGridOptions<VipTopInviterRow>['columns'] = [
  { field: 'username', title: '邀请人', minWidth: 120 },
  { field: 'invite_code', title: '专属邀请码', minWidth: 132, slots: { default: 'inviteCode' } },
  { field: 'invited_count', title: '成功拉新', align: 'right', minWidth: 96, className: 'tabular-nums' },
  {
    field: 'reward_days',
    title: '累计获赠 VIP',
    align: 'right',
    minWidth: 118,
    className: 'tabular-nums',
    formatter: ({ cellValue }) => `${Number(cellValue || 0)} 天`,
  },
  {
    field: 'latest_invited_at',
    title: '最近邀请时间',
    minWidth: 145,
    formatter: ({ cellValue }) => time(cellValue),
  },
];

const [Grid, gridApi] = useVbenVxeGrid<VipCodeRow, VipCodeFilters>({
  formOptions: {
    ...searchFormConfig,
    schema: [
      {
        component: 'Input',
        componentProps: { allowClear: true, placeholder: '兑换码、批次备注或核销用户' },
        fieldName: 'query',
        label: '关键词',
      },
      {
        component: 'Select',
        componentProps: { allowClear: true, options: planOptions, placeholder: '全部' },
        fieldName: 'planCode',
        label: '套餐',
      },
      {
        component: 'Select',
        componentProps: { allowClear: true, options: statusOptions, placeholder: '全部' },
        fieldName: 'status',
        label: '状态',
      },
    ],
  },
  gridOptions: {
    align: 'left',
    columns: buildColumns(isMobile.value),
    emptyText: '暂无记录',
    height: isMobile.value ? '' : 'auto',
    pagerConfig: { pageSize: 20, pageSizes: [10, 20, 50, 100] },
    proxyConfig: {
      ajax: {
        query: async ({ page }, { query, planCode, status }: VipCodeFilters) => {
          error.value = '';
          activeFilters.value = { query, planCode, status };
          return getVipCodes({
            page: page.currentPage,
            size: page.pageSize,
            ...(query?.trim() ? { query: query.trim() } : {}),
            ...(planCode ? { planCode } : {}),
            ...(status ? { status } : {}),
          });
        },
        queryError: ({ response }) => { error.value = errorMessage(response); },
      },
    },
    rowConfig: { keyField: 'id', isHover: true },
    toolbarConfig: { custom: true, refresh: false, zoom: true },
  } satisfies VxeTableGridOptions<VipCodeRow>,
  tableTitle: '兑换码列表',
});

const [InviterGrid, inviterGridApi] = useVbenVxeGrid<VipTopInviterRow>({
  gridOptions: {
    align: 'left',
    columns: inviterColumns,
    data: [],
    emptyText: '暂无裂变互赠记录',
    height: '',
    pagerConfig: { enabled: false },
    rowConfig: { keyField: 'user_id', isHover: true },
    toolbarConfig: { custom: false, refresh: false, zoom: false },
  } satisfies VxeTableGridOptions<VipTopInviterRow>,
  tableTitle: '好友裂变邀请排行（Top 10）',
});

const [BatchGrid, batchGridApi] = useVbenVxeGrid<VipBatchGridRow, { query?: string }>({
  formOptions: {
    ...searchFormConfig,
    schema: [
      {
        component: 'Input',
        componentProps: { allowClear: true, placeholder: '搜索批次备注、套餐或邀请人' },
        fieldName: 'query',
        label: '关键词',
      },
    ],
  },
  gridOptions: {
    align: 'left',
    columns: buildBatchColumns(isMobile.value),
    emptyText: '暂无渠道发卡批次',
    height: '',
    pagerConfig: { enabled: false },
    proxyConfig: {
      autoLoad: false,
      ajax: {
        query: async (_params, { query }: { query?: string }) => {
          analyticsError.value = '';
          const result = await getVipCodeBatchStats(query);
          analyticsData.value = result;
          analyticsLoaded.value = true;
          inviterGridApi.setGridOptions({ data: result.referrals.top_inviters });
          return {
            items: result.batches.map((row, idx) => ({
              ...row,
              rowKey: `${row.plan_code}:${row.batch_note}:${idx}`,
            })),
            total: result.batches.length,
          };
        },
        queryError: ({ response }) => { analyticsError.value = errorMessage(response); },
      },
    },
    rowConfig: { keyField: 'rowKey', isHover: true },
    toolbarConfig: { custom: true, refresh: false, zoom: true },
  } satisfies VxeTableGridOptions<VipBatchGridRow>,
  tableTitle: '渠道发卡批次归因',
});

const overallRatePct = computed(() => {
  const batches = analyticsData.value?.batches ?? [];
  const total = batches.reduce((acc, item) => acc + item.total_count, 0);
  const redeemed = batches.reduce((acc, item) => acc + item.redeemed_count, 0);
  return total > 0 ? Math.round((redeemed * 1000) / total) / 10 : 0;
});

function syncMobile(event: MediaQueryListEvent) {
  isMobile.value = event.matches;
}
watch(isMobile, async (mobile) => {
  gridApi.setGridOptions({
    columns: buildColumns(mobile),
    height: mobile ? '' : 'auto',
  });
  batchGridApi.setGridOptions({
    columns: buildBatchColumns(mobile),
  });
  if (analyticsLoaded.value && activeTab.value === 'analytics') {
    await nextTick();
    await batchGridApi.query();
  }
});
watch(activeTab, async (tab) => {
  if (tab === 'analytics' && !analyticsLoaded.value) {
    await nextTick();
    await batchGridApi.query();
  }
});
onMounted(() => mobileQuery?.addEventListener('change', syncMobile));
onBeforeUnmount(() => mobileQuery?.removeEventListener('change', syncMobile));

const [VoidModal, voidModal] = useVbenModal({
  title: '作废兑换码？',
  cancelText: '取消',
  async onConfirm() {
    voidError.value = '';
    voidModal.lock();
    try {
      await voidVipCode(voidTarget.value!.id);
      message.success('已作废');
      await voidModal.close();
      await gridApi.query();
      if (analyticsLoaded.value) void batchGridApi.query();
    } catch (failure) {
      voidError.value = errorMessage(failure);
    } finally {
      voidModal.unlock();
    }
  },
});
const voidState = voidModal.useStore();

async function copyCode(code: string) {
  try {
    await copyText(code);
    message.success('已复制兑换码');
  } catch (failure) {
    message.error(errorMessage(failure));
  }
}

function confirmVoid(row: VipCodeRow) {
  voidTarget.value = row;
  voidError.value = '';
  voidModal.open();
}

async function handleCreated() {
  await gridApi.reload();
  if (analyticsLoaded.value) await batchGridApi.query();
}

async function jumpToBatch(row: VipBatchGridRow) {
  activeTab.value = 'codes';
  await nextTick();
  await gridApi.formApi.setValues({
    query: row.batch_note || '',
    planCode: row.plan_code,
    status: undefined,
  });
  await gridApi.query();
}

async function exportCodes(format: 'csv' | 'txt') {
  if (exportingFormat.value) return;
  exportingFormat.value = format;
  try {
    const { blob, count } = await exportVipCodesFile(format, {
      query: activeFilters.value.query,
      planCode: activeFilters.value.planCode,
      status: activeFilters.value.status ?? 'unused',
    });
    if (count === 0) {
      message.warning('当前筛选条件下没有可导出的兑换码');
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `77vip-codes-${stamp}.${format}`;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    message.success(`已导出 ${count} 条兑换码`);
  } catch (failure) {
    message.error(errorMessage(failure));
  } finally {
    exportingFormat.value = null;
  }
}
</script>

<template>
  <Page :auto-content-height="activeTab === 'codes' && !isMobile" header-class="py-0">
    <template #title>
      <Tabs v-model:active-key="activeTab" :tab-bar-style="{ margin: 0 }">
        <Tabs.TabPane key="codes" tab="兑换码列表" />
        <Tabs.TabPane key="analytics" tab="渠道批次与裂变归因" />
      </Tabs>
    </template>

    <div v-show="activeTab === 'codes'" class="h-full">
      <LoadError v-if="error" :message="error" @retry="() => gridApi.query()" />
      <Grid v-show="!error" :key="isMobile ? 'mobile' : 'desktop'">
        <template #toolbar-tools>
          <div class="flex flex-wrap items-center justify-end gap-2">
            <Button :loading="exportingFormat === 'csv'" @click="exportCodes('csv')">导出发卡 CSV</Button>
            <Button :loading="exportingFormat === 'txt'" @click="exportCodes('txt')">导出纯卡密 TXT</Button>
            <Button type="primary" @click="() => createModal.open()">批量生成</Button>
          </div>
        </template>
        <template #code="{ row }">
          <span class="font-mono whitespace-nowrap">{{ row.code }}</span>
        </template>
        <template #status="{ row }">
          <Tag :color="vipCodeStatusColors[row.effective_status as VipCodeStatus]">
            {{ vipCodeStatusNames[row.effective_status as VipCodeStatus] }}
          </Tag>
        </template>
        <template #action="{ row }">
          <VbenTableAction
            v-if="row.status === 'unused'"
            align="center"
            :actions="[
              { text: '复制', ifShow: row.effective_status === 'unused', onClick: () => copyCode(row.code) },
              { text: '作废', danger: true, onClick: () => confirmVoid(row) },
            ]"
          />
          <span v-else class="text-muted-foreground">—</span>
        </template>
      </Grid>
    </div>

    <div v-show="activeTab === 'analytics'" class="space-y-4">
      <LoadError v-if="analyticsError" :message="analyticsError" @retry="() => batchGridApi.query()" />
      <template v-else>
        <div class="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 lg:grid-cols-5">
          <Card size="small">
            <Statistic title="渠道批次数" :value="analyticsData?.batches.length ?? 0" />
          </Card>
          <Card size="small">
            <Statistic title="批次总核销率" :value="overallRatePct" :precision="1" suffix="%" />
          </Card>
          <Card size="small">
            <Statistic title="裂变互赠总笔数" :value="analyticsData?.referrals.total_referrals ?? 0" />
          </Card>
          <Card size="small">
            <Statistic title="近 30 天裂变拉新" :value="analyticsData?.referrals.referrals_30d ?? 0" />
          </Card>
          <Card size="small" class="min-[360px]:col-span-2 lg:col-span-1">
            <Statistic title="累计赠出 VIP" :value="analyticsData?.referrals.total_reward_days ?? 0" suffix="天" />
          </Card>
        </div>

        <BatchGrid>
          <template #toolbar-tools>
            <div class="flex flex-wrap items-center justify-end gap-2">
              <Button @click="() => batchGridApi.query()">刷新统计</Button>
              <Button type="primary" @click="() => createModal.open()">批量生成</Button>
            </div>
          </template>
          <template #batchLabel="{ row }">
            <span class="font-medium">{{ row.batch_label }}</span>
          </template>
          <template #redemption="{ row }">
            <div class="flex items-center gap-2 whitespace-nowrap">
              <span class="tabular-nums">{{ row.redeemed_count }}</span>
              <Tag :color="row.redemption_rate_pct >= 50 ? 'success' : row.redemption_rate_pct > 0 ? 'processing' : 'default'">
                {{ row.redemption_rate_pct }}%
              </Tag>
            </div>
          </template>
          <template #action="{ row }">
            <VbenTableAction
              align="center"
              :actions="[
                { text: '查看兑换码', onClick: () => jumpToBatch(row) },
              ]"
            />
          </template>
        </BatchGrid>

        <InviterGrid>
          <template #inviteCode="{ row }">
            <span class="font-mono whitespace-nowrap">{{ row.invite_code || '—' }}</span>
          </template>
        </InviterGrid>
      </template>
    </div>

    <CreateModal @created="handleCreated" />
    <VoidModal>
      <Descriptions v-if="voidTarget" :column="1" size="small">
        <Descriptions.Item label="兑换码"><span class="font-mono">{{ voidTarget.code }}</span></Descriptions.Item>
        <Descriptions.Item label="套餐">{{ vipPlanNames[voidTarget.plan_code] }}</Descriptions.Item>
      </Descriptions>
      <p class="mt-3 text-muted-foreground">作废后该兑换码将立即失效，无法再用于开通或续期会员。</p>
      <Alert v-if="voidError" type="error" show-icon :message="voidError" class="mt-4" />
      <template #footer>
        <Button :disabled="voidState.submitting" @click="() => voidModal.close()">取消</Button>
        <Button danger type="primary" :loading="voidState.submitting" @click="voidModal.onConfirm">确认作废</Button>
      </template>
    </VoidModal>
  </Page>
</template>
