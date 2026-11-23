<script setup lang="ts">
import type { PlanEntry, PlanRow } from '#/api/ledger';
import type { VxeTableGridOptions } from '#/adapter/vxe-table';

import { ref, shallowRef } from 'vue';
import { useRouter } from 'vue-router';
import { useVbenDrawer, VbenTableAction } from '@vben/common-ui';
import { Descriptions, Tag } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getPlanEntries } from '#/api/ledger';

import LoadError from './load-error.vue';
import { errorMessage, money, time } from './shared';

type Columns = NonNullable<VxeTableGridOptions<PlanEntry>['columns']>;
const router = useRouter();
const error = ref('');
const plan = shallowRef<PlanRow>();
const amount: Columns[number] = { align: 'right', field: 'amount_cents', minWidth: 120, slots: { default: 'amount' }, title: '金额' };
const account: Columns[number] = { field: 'account_name', minWidth: 110, title: '关联账户', formatter: ({ cellValue }) => cellValue ?? '—' };
const occurred: Columns[number] = { field: 'occurred_at', minWidth: 150, title: '时间', formatter: ({ cellValue }) => time(cellValue) };
const savingsColumns: Columns = [
  occurred,
  { field: 'withdrawal', title: '类型', minWidth: 80, slots: { default: 'movement' } },
  amount,
  account,
  { field: 'note', title: '备注', minWidth: 130, showOverflow: 'tooltip' },
];
const paymentColumns: Columns = [
  { field: 'period', title: '账期', minWidth: 80 },
  { ...amount, title: '实缴金额' },
  { ...occurred, title: '实缴时间' },
  { field: 'due', title: '计划日期', minWidth: 110 },
  account,
  { title: '操作', align: 'center', fixed: 'right', width: 100, slots: { default: 'action' } },
];

const [Grid, gridApi] = useVbenVxeGrid<PlanEntry>({
  gridOptions: {
    align: 'left',
    pagerConfig: { pageSize: 10, pageSizes: [10, 20, 50, 100] },
    proxyConfig: {
      ajax: {
        query: ({ page }) => {
          error.value = '';
          return getPlanEntries(plan.value!, page.currentPage, page.pageSize);
        },
        queryError: ({ response }) => { error.value = errorMessage(response); },
      },
    },
    rowConfig: { keyField: 'key', isHover: true },
  } satisfies VxeTableGridOptions<PlanEntry>,
});

const [Drawer, drawer] = useVbenDrawer<PlanRow>({
  cancelText: '关闭',
  destroyOnClose: true,
  showConfirmButton: false,
  onOpenChange(open) {
    if (!open) return;
    const selected = drawer.getData()!;
    const savings = selected.kind === 'savings_goal';
    gridApi.setGridOptions({
      columns: savings ? savingsColumns : paymentColumns,
      emptyText: savings ? '暂无记录' : '暂无云端实缴记录',
    });
    drawer.setState({ title: savings ? '存取明细' : '实缴明细' });
    plan.value = selected;
  },
});

function showBill(recordUid: string) {
  const userId = plan.value!.user_id;
  drawer.close();
  void router.push({ name: 'Records', query: { userId, recordUid } });
}
</script>

<template>
  <Drawer class="w-full md:w-2/5">
    <div v-if="plan" class="flex flex-col gap-4">
      <Descriptions :column="1" bordered size="small">
        <Descriptions.Item label="用户">{{ plan.username }}</Descriptions.Item>
        <template v-if="plan.kind === 'savings_goal'">
          <Descriptions.Item label="心愿">{{ plan.name }}</Descriptions.Item>
          <Descriptions.Item label="目标金额"><span class="tabular-nums">{{ money(plan.target_cents) }}</span></Descriptions.Item>
          <Descriptions.Item label="净存入"><span class="tabular-nums">{{ money(plan.saved_cents) }}</span></Descriptions.Item>
        </template>
        <template v-else>
          <Descriptions.Item label="缴费计划">{{ plan.name }}</Descriptions.Item>
          <Descriptions.Item label="计划金额"><span class="tabular-nums">{{ money(plan.amount_cents) }}</span></Descriptions.Item>
          <Descriptions.Item label="起始日期">{{ plan.starts }}</Descriptions.Item>
          <Descriptions.Item label="周期">{{ plan.repeats ? `每月 ${plan.day} 日（不足按月末）` : '一次' }}</Descriptions.Item>
        </template>
      </Descriptions>
      <LoadError v-if="error" :message="error" @retry="() => gridApi.query()" />
      <Grid v-show="!error">
        <template #amount="{ row }"><span class="tabular-nums">{{ money(row.amount_cents) }}</span></template>
        <template #movement="{ row }"><Tag :color="row.withdrawal ? 'orange' : 'success'">{{ row.withdrawal ? '取出' : '存入' }}</Tag></template>
        <template #action="{ row }">
          <VbenTableAction v-if="row.record_uid" align="center" :actions="[{ text: '查看账单', onClick: () => showBill(row.record_uid!) }]" />
        </template>
      </Grid>
    </div>
  </Drawer>
</template>
