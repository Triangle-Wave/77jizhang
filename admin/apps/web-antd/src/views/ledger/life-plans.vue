<script setup lang="ts">
import type { PlanKind, PlanRow } from '#/api/ledger';
import type { VxeTableGridOptions } from '#/adapter/vxe-table';

import { onMounted, ref, watch } from 'vue';
import { Page, useVbenDrawer, VbenTableAction } from '@vben/common-ui';
import { Tabs } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getPlans } from '#/api/ledger';

import LoadError from './load-error.vue';
import PlanEntries from './plan-entries.vue';
import { errorMessage, money, searchFormConfig, useLedgerUserSelect } from './shared';

type PlanFilters = { userId?: string };
type PlanGridRow = PlanRow & { rowKey: string };
type Columns = NonNullable<VxeTableGridOptions<PlanGridRow>['columns']>;

const kind = ref<PlanKind>('savings_goal');
const error = ref('');
const users = useLedgerUserSelect();
const [EntriesDrawer, entriesDrawer] = useVbenDrawer<PlanRow>({ connectedComponent: PlanEntries });
const identity: Columns = [
  { field: 'username', title: '用户', minWidth: 110 },
  { field: 'name', title: '心愿', minWidth: 160 },
];
const action: Columns[number] = {
  align: 'center', fixed: 'right', slots: { default: 'action' }, title: '操作', width: 110,
};
const savingsColumns: Columns = [
  ...identity,
  { field: 'target_cents', title: '目标金额', align: 'right', minWidth: 130, slots: { default: 'target' } },
  { field: 'saved_cents', title: '净存入', align: 'right', minWidth: 130, slots: { default: 'saved' } },
  action,
];
const paymentColumns: Columns = [
  { ...identity[0]! },
  { ...identity[1]!, title: '缴费计划' },
  { field: 'starts', title: '周期', minWidth: 170, formatter: ({ row }) =>
    row.repeats ? `每月 ${row.day} 日` : `一次 · ${row.starts}` },
  { field: 'amount_cents', title: '计划金额', align: 'right', minWidth: 130, slots: { default: 'amount' } },
  action,
];

const [Grid, gridApi] = useVbenVxeGrid<PlanGridRow, PlanFilters>({
  formOptions: {
    ...searchFormConfig,
    schema: [{ component: 'Select', componentProps: users.selectProps, fieldName: 'userId', label: '用户' }],
  },
  gridOptions: {
    align: 'left',
    columns: savingsColumns,
    emptyText: '请选择用户',
    height: 'auto',
    pagerConfig: { pageSize: 20, pageSizes: [10, 20, 50, 100] },
    proxyConfig: {
      ajax: {
        query: async ({ page }, { userId }: PlanFilters) => {
          error.value = '';
          gridApi.setGridOptions({ emptyText: userId ? '暂无记录' : '请选择用户' });
          if (!userId) return { items: [], total: 0 };
          const result = await getPlans(userId, kind.value, page.currentPage, page.pageSize);
          return { ...result, items: result.items.map((row) => ({ ...row, rowKey: `${row.user_id}:${row.uid}` })) };
        },
        queryError: ({ response }) => { error.value = errorMessage(response); },
      },
    },
    rowConfig: { keyField: 'rowKey', isHover: true },
    toolbarConfig: { custom: true, refresh: false, zoom: true },
  } satisfies VxeTableGridOptions<PlanGridRow>,
  tableTitle: '心愿',
});

watch(kind, (tab) => {
  gridApi.setState({
    gridOptions: { columns: tab === 'savings_goal' ? savingsColumns : paymentColumns },
    tableTitle: tab === 'savings_goal' ? '心愿' : '缴费计划',
  });
  void gridApi.reload();
});
onMounted(users.load);
</script>

<template>
  <Page auto-content-height header-class="py-0">
    <template #title>
      <Tabs v-model:active-key="kind" :tab-bar-style="{ margin: 0 }">
        <Tabs.TabPane key="savings_goal" tab="心愿" />
        <Tabs.TabPane key="payment_plan" tab="缴费" />
      </Tabs>
    </template>
    <LoadError v-if="users.error.value" :message="users.error.value" class="mb-4" @retry="users.load" />
    <LoadError v-if="error" :message="error" @retry="() => gridApi.query()" />
    <Grid v-show="!error">
      <template #target="{ row }"><span class="tabular-nums">{{ money(row.target_cents) }}</span></template>
      <template #saved="{ row }"><span class="tabular-nums">{{ money(row.saved_cents) }}</span></template>
      <template #amount="{ row }"><span class="tabular-nums">{{ money(row.amount_cents) }}</span></template>
      <template #action="{ row }">
        <VbenTableAction align="center" :actions="[{
          text: row.kind === 'savings_goal' ? '存取明细' : '实缴明细',
          onClick: () => entriesDrawer.setData(row).open(),
        }]" />
      </template>
    </Grid>
    <EntriesDrawer />
  </Page>
</template>
