<script setup lang="ts">
import type { LedgerDirection, ReportFilters, ReportForm } from '#/api/ledger';
import type { VxeTableGridOptions } from '#/adapter/vxe-table';

import { onMounted, ref, shallowRef } from 'vue';
import { useRouter } from 'vue-router';
import { VbenTableAction } from '@vben/common-ui';
import dayjs from 'dayjs';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getLedgerReport } from '#/api/ledger';

import LoadError from './load-error.vue';
import { errorMessage, money, searchFormConfig, type useLedgerUserSelect } from './shared';

type ReportRow = {
  amount_cents: number | null;
  bill_count?: number;
  category?: string;
  cumulative_cents?: number | null;
  day?: string;
  filters: ReportFilters;
  key: string;
};
type Columns = NonNullable<VxeTableGridOptions<ReportRow>['columns']>;

const props = defineProps<{
  mode: 'category' | 'daily';
  filters: ReportForm;
  userSelect: ReturnType<typeof useLedgerUserSelect>['selectProps'];
}>();
const emit = defineEmits<{ submitted: [filters: ReportForm] }>();
const router = useRouter();
const error = ref('');
const total = shallowRef<{ cents: number; direction: LedgerDirection }>();
const amounts: Columns[number] = {
  field: 'amount_cents', title: '金额', align: 'right', minWidth: 120, slots: { default: 'amount' },
};
const categoryColumns: Columns = [
  { field: 'category', title: '分类', minWidth: 120 },
  amounts,
  { field: 'bill_count', title: '笔数', align: 'right', minWidth: 85, className: 'tabular-nums' },
  { title: '操作', align: 'center', fixed: 'right', width: 100, slots: { default: 'action' } },
];
const dailyColumns: Columns = [
  { field: 'day', title: '日期', minWidth: 90 },
  { ...amounts, title: '当日金额' },
  { field: 'cumulative_cents', title: '月内累计', align: 'right', minWidth: 120, slots: { default: 'cumulative' } },
];

const [Grid, gridApi] = useVbenVxeGrid<ReportRow, ReportForm>({
  formOptions: {
    ...searchFormConfig,
    schema: [
      { component: 'Select', componentProps: () => props.userSelect(), fieldName: 'userId', label: '用户' },
      { component: 'DatePicker', componentProps: { picker: 'month', format: 'YYYY年MM月', valueFormat: 'YYYY-MM', allowClear: false }, defaultValue: dayjs().format('YYYY-MM'), fieldName: 'month', label: '月份' },
      { component: 'Select', componentProps: { options: [{ label: '支出', value: 'EXPENSE' }, { label: '收入', value: 'INCOME' }] }, defaultValue: 'EXPENSE', fieldName: 'direction', label: '收支' },
    ],
  },
  gridOptions: {
    align: 'left',
    columns: props.mode === 'category' ? categoryColumns : dailyColumns,
    emptyText: '请选择用户',
    height: 'auto',
    pagerConfig: { pageSize: 20, pageSizes: [10, 20, 50, 100] },
    proxyConfig: {
      autoLoad: false,
      ajax: {
        query: async ({ page }, { userId, month, direction }: ReportForm) => {
          emit('submitted', { userId, month, direction });
          error.value = '';
          gridApi.setGridOptions({ emptyText: userId ? '暂无记录' : '请选择用户' });
          if (!userId) {
            total.value = undefined;
            return { items: [], total: 0 };
          }
          const filters = { userId, month, direction };
          const report = await getLedgerReport(filters);
          total.value = { cents: report.total_cents, direction };
          const rows = props.mode === 'category'
            ? report.categories.map((row) => ({ ...row, key: row.category, filters }))
            : report.days.map((row) => ({ ...row, day: row.day.slice(5), key: row.day, filters }));
          const start = (page.currentPage - 1) * page.pageSize;
          return { items: rows.slice(start, start + page.pageSize), total: rows.length };
        },
        queryError: ({ response }) => { error.value = errorMessage(response); },
      },
    },
    rowConfig: { keyField: 'key', isHover: true },
    toolbarConfig: { custom: true, refresh: false, zoom: true },
  } satisfies VxeTableGridOptions<ReportRow>,
  tableTitle: props.mode === 'category' ? '分类' : '日趋势',
});

function openCategory(row: ReportRow) {
  void router.push({ name: 'Records', query: { ...row.filters, category: row.category, state: 'POSTED' } });
}

onMounted(async () => {
  const filters = props.filters;
  await gridApi.formApi.setValues(filters, false);
  gridApi.formApi.setLatestSubmissionValues(filters);
  void gridApi.reload(filters);
});
</script>

<template>
  <LoadError v-if="error" :message="error" @retry="() => gridApi.query()" />
  <Grid v-show="!error">
    <template #toolbar-actions>
      <span v-if="total" class="tabular-nums">
        · {{ total.direction === 'EXPENSE' ? '本月支出' : '本月收入' }} {{ money(total.cents) }}
      </span>
    </template>
    <template #amount="{ row }"><span class="tabular-nums">{{ row.amount_cents === null ? '—' : money(row.amount_cents) }}</span></template>
    <template #cumulative="{ row }"><span class="tabular-nums">{{ row.cumulative_cents == null ? '—' : money(row.cumulative_cents) }}</span></template>
    <template #action="{ row }">
      <VbenTableAction align="center" :actions="[{ text: '查看账单', onClick: () => openCategory(row) }]" />
    </template>
  </Grid>
</template>
