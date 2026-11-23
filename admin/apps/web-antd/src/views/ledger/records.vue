<script setup lang="ts">
import type { Dayjs } from 'dayjs';
import type { BillRow, UserBookRow } from '#/api/ledger';
import type { VxeTableGridOptions } from '#/adapter/vxe-table';

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { Page, useVbenDrawer, VbenTableAction } from '@vben/common-ui';
import { Tag } from 'ant-design-vue';
import dayjs from 'dayjs';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getRecords, getUserBooks, getUsers } from '#/api/ledger';
import LoadError from './load-error.vue';
import Detail from './record-detail.vue';
import { errorMessage, money, searchFormConfig, sourceName, time, useLoad } from './shared';

interface RecordFilters {
  query?: string;
  userId?: string;
  bookUid?: string;
  direction?: string;
  state?: string;
  category?: string;
  range?: [Dayjs, Dayjs];
}
type RecordGridRow = BillRow & { rowKey: string };

const error = ref('');
const route = useRoute();
const mobileQuery = typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)') : null;
const isMobile = ref(mobileQuery?.matches ?? false);
const users = useLoad(() => getUsers());
const userOptions = computed(() =>
  users.data.value?.map((user) => ({ label: user.username, value: user.id })),
);

const selectedUserId = ref<string>();
const userBooks = ref<UserBookRow[]>([]);
const booksLoading = ref(false);
let latestBookReq = 0;

const bookOptions = computed(() =>
  userBooks.value.map((book) => ({
    label: `${book.name}（${book.bill_count}）`,
    value: book.filter_value,
  })),
);

async function loadBooksForUser(userId: string | undefined, preserveBookUid?: string) {
  const reqId = ++latestBookReq;
  selectedUserId.value = userId || undefined;
  if (!userId) {
    userBooks.value = [];
    booksLoading.value = false;
    return;
  }
  booksLoading.value = true;
  try {
    const rows = await getUserBooks(userId);
    if (reqId !== latestBookReq) return;
    userBooks.value = rows;
    if (preserveBookUid && !rows.some((r) => r.filter_value === preserveBookUid)) {
      await gridApi.formApi.setFieldValue('bookUid', undefined);
    }
  } catch {
    if (reqId === latestBookReq) userBooks.value = [];
  } finally {
    if (reqId === latestBookReq) booksLoading.value = false;
  }
}

function buildColumns(mobile: boolean): VxeTableGridOptions<RecordGridRow>['columns'] {
  return [
    { field: 'username', title: '用户', minWidth: 110 },
    { field: 'book_name', title: '所属账本', minWidth: 120, slots: { default: 'book' } },
    { field: 'merchant', title: '商户', minWidth: 180, slots: { default: 'merchant' } },
    { field: 'category', title: '分类', minWidth: 100 },
    { field: 'amount_cents', title: '金额', align: 'right', minWidth: 140, slots: { default: 'amount' } },
    { field: 'occurred_at', title: '交易时间', minWidth: 165, formatter: ({ cellValue }) => time(cellValue) },
    { field: 'source', title: '来源', minWidth: 110, formatter: ({ row }) => sourceName(row.source, row.origin) },
    { field: 'state', title: '状态', align: 'center', minWidth: 100, slots: { default: 'state' } },
    {
      title: '操作',
      align: 'center',
      ...(mobile ? { minWidth: 90 } : { fixed: 'right', width: 90 }),
      slots: { default: 'action' },
    },
  ];
}

const [RecordDrawer, drawer] = useVbenDrawer({ connectedComponent: Detail });
const [Grid, gridApi] = useVbenVxeGrid<RecordGridRow, RecordFilters>({
  formOptions: {
    ...searchFormConfig,
    handleReset: async () => {
      selectedUserId.value = undefined;
      userBooks.value = [];
      await gridApi.formApi.resetForm();
      gridApi.formApi.setLatestSubmissionValues({});
      await gridApi.reload({});
    },
    schema: [
      {
        component: 'Select',
        componentProps: () => ({
          allowClear: true,
          loading: users.loading.value,
          onChange: (nextUserId?: string) => {
            void gridApi.formApi.setFieldValue('bookUid', undefined);
            void loadBooksForUser(nextUserId);
          },
          options: userOptions.value,
          optionFilterProp: 'label',
          placeholder: '全部用户',
          showSearch: true,
        }),
        fieldName: 'userId',
        label: '用户',
      },
      {
        component: 'Select',
        componentProps: () => ({
          allowClear: true,
          loading: booksLoading.value,
          options: bookOptions.value,
          optionFilterProp: 'label',
          placeholder: '全部账本',
        }),
        dependencies: {
          triggerFields: ['userId'],
          resolve: ({ values }) => ({ if: Boolean(values.userId) }),
        },
        fieldName: 'bookUid',
        label: '账本',
      },
      {
        component: 'RangePicker',
        componentProps: { format: 'YYYY-MM-DD' },
        fieldName: 'range',
        label: '日期',
      },
      {
        component: 'Select',
        componentProps: {
          allowClear: true,
          options: [{ label: '支出', value: 'EXPENSE' }, { label: '收入', value: 'INCOME' }],
          placeholder: '全部',
        },
        fieldName: 'direction',
        label: '收支',
      },
      {
        component: 'Select',
        componentProps: {
          allowClear: true,
          options: [{ label: '已入账', value: 'POSTED' }, { label: '待确认', value: 'REVIEW' }],
          placeholder: '全部',
        },
        fieldName: 'state',
        label: '状态',
      },
      {
        component: 'Input',
        componentProps: { allowClear: true, placeholder: '商户、账本、订单号或备注' },
        fieldName: 'query',
        label: '搜索',
      },
      {
        component: 'Input',
        componentProps: { allowClear: true, placeholder: '分类名称' },
        fieldName: 'category',
        label: '分类',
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
      autoLoad: false,
      ajax: {
        query: async ({ page }, { range, bookUid, ...filters }: RecordFilters) => {
          error.value = '';
          const result = await getRecords({
            ...filters,
            ...(filters.userId && bookUid ? { bookUid } : {}),
            page: page.currentPage,
            size: page.pageSize,
            start: range?.[0].startOf('day').valueOf(),
            end: range?.[1].add(1, 'day').startOf('day').valueOf(),
          });
          return {
            ...result,
            items: result.items.map((row) => ({ ...row, rowKey: `${row.user_id}:${row.uid}` })),
          };
        },
        queryError: ({ response }) => { error.value = errorMessage(response); },
      },
    },
    rowConfig: { keyField: 'rowKey', isHover: true },
    toolbarConfig: { custom: true, refresh: false, zoom: true },
  } satisfies VxeTableGridOptions<RecordGridRow>,
  tableTitle: '账单列表',
});

function syncMobile(event: MediaQueryListEvent) {
  isMobile.value = event.matches;
}
watch(isMobile, (mobile) => {
  gridApi.setGridOptions({
    columns: buildColumns(mobile),
    height: mobile ? '' : 'auto',
  });
});

async function applyLinkedFilters() {
  const { userId, bookUid, category, direction, state, month, recordUid } = route.query;
  const first = typeof month === 'string' && /^(20[0-9]{2}|2100)-(0[1-9]|1[0-2])$/.test(month)
    ? dayjs(month + '-01')
    : undefined;
  const targetUser = typeof userId === 'string' ? userId : undefined;
  const targetBook = targetUser && typeof bookUid === 'string' ? bookUid : undefined;
  await loadBooksForUser(targetUser, targetBook);
  const filters: RecordFilters = {
    userId: targetUser,
    bookUid: targetBook,
    category: typeof category === 'string' ? category : undefined,
    direction: typeof direction === 'string' ? direction : undefined,
    state: typeof state === 'string' ? state : undefined,
    query: undefined,
    range: first ? [first, first.endOf('month')] : undefined,
  };
  await gridApi.formApi.setValues(filters, false);
  gridApi.formApi.setLatestSubmissionValues(filters);
  void gridApi.reload(filters);
  if (typeof userId === 'string' && typeof recordUid === 'string') {
    drawer.setData({ user_id: userId, uid: recordUid }).open();
  }
}

onMounted(() => {
  mobileQuery?.addEventListener('change', syncMobile);
  void users.load();
  void applyLinkedFilters();
});
onBeforeUnmount(() => mobileQuery?.removeEventListener('change', syncMobile));
watch(() => route.query, () => {
  if (route.name === 'Records') void applyLinkedFilters();
});
</script>

<template>
  <Page :auto-content-height="!isMobile">
    <LoadError v-if="users.error.value" :message="users.error.value" class="mb-4" @retry="users.load" />
    <LoadError v-if="error" :message="error" @retry="() => gridApi.query()" />
    <Grid v-show="!error" :key="isMobile ? 'mobile' : 'desktop'">
      <template #book="{ row }">
        <Tag v-if="row.book_uid" color="processing">{{ row.book_name || '自定义账本' }}</Tag>
        <span v-else>{{ row.book_name || '日常账本' }}</span>
      </template>
      <template #merchant="{ row }">
        <span>{{ row.merchant || '待补全商户' }}</span>
        <Tag v-if="row.refund" color="blue" class="ml-2">已退款</Tag>
      </template>
      <template #amount="{ row }">
        <span class="tabular-nums" :class="{ 'text-success': row.direction === 'INCOME' }">
          {{ row.direction === 'INCOME' ? '+' : '-' }}{{ money(row.amount_cents) }}
        </span>
      </template>
      <template #state="{ row }">
        <Tag :color="row.state === 'POSTED' ? 'success' : 'warning'">{{ row.state === 'POSTED' ? '已入账' : '待确认' }}</Tag>
      </template>
      <template #action="{ row }">
        <VbenTableAction align="center" :actions="[{ text: '详情', onClick: () => drawer.setData(row).open() }]" />
      </template>
    </Grid>
    <RecordDrawer @saved="() => gridApi.query()" />
  </Page>
</template>
