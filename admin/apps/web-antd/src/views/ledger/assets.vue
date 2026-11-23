<script setup lang="ts">
import type { AccountBucket, AssetKind, AssetRow } from '#/api/ledger';
import type { VxeTableGridOptions } from '#/adapter/vxe-table';

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Page } from '@vben/common-ui';
import { Button, Card, Empty, Pagination, Select, Spin, Tabs, Tag } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getAssets, getUsers } from '#/api/ledger';
import LoadError from './load-error.vue';
import {
  accountBucketColors,
  accountBucketNames,
  accountKindName,
  bookIconNames,
  errorMessage,
  money,
  searchFormConfig,
  time,
  useLoad,
} from './shared';

type AssetGridRow = AssetRow & { rowKey: string };
const kind = ref<AssetKind>('account');
const error = ref('');
const mobileQuery = typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)') : null;
const isMobile = ref(mobileQuery?.matches ?? false);
const mobileUserId = ref<string | undefined>(undefined);
const mobileLoading = ref(false);
const mobileRows = ref<AssetGridRow[]>([]);
const mobilePage = ref(1);
const mobilePageSize = 20;

const users = useLoad(() => getUsers());
const userOptions = computed(() =>
  users.data.value?.map((user) => ({ label: user.username, value: user.id })),
);

const tabTitles: Record<AssetKind, string> = {
  account: '资产账户',
  category: '自定义分类',
  ledger_book: '自定义账本',
};

function resolveBucket(row: AssetRow): AccountBucket {
  if (row.data.bucket && row.data.bucket in accountBucketNames) {
    return row.data.bucket;
  }
  return row.data.type === 'LIABILITY' ? 'DEBT' : 'LIQUID';
}

function resolveBookScene(icon?: string): string {
  return icon ? (bookIconNames[icon] ?? icon) : '日常';
}

const pagedMobileRows = computed(() => {
  const start = (mobilePage.value - 1) * mobilePageSize;
  return mobileRows.value.slice(start, start + mobilePageSize);
});

async function loadMobileRows() {
  if (!isMobile.value) return;
  mobileLoading.value = true;
  error.value = '';
  try {
    const rows = await getAssets(kind.value, mobileUserId.value);
    mobileRows.value = rows.map((row) => ({ ...row, rowKey: `${row.user_id}:${row.key}` }));
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    mobileLoading.value = false;
  }
}

function handleMobileSearch() {
  mobilePage.value = 1;
  void loadMobileRows();
}

function handleMobileReset() {
  mobileUserId.value = undefined;
  mobilePage.value = 1;
  void loadMobileRows();
}

const columns = computed<VxeTableGridOptions<AssetGridRow>['columns']>(() => {
  if (kind.value === 'account') {
    return [
      { field: 'username', title: '用户', minWidth: 185 },
      { field: 'data.name', title: '账户名称', minWidth: 155 },
      {
        field: 'data.kind',
        title: '渠道',
        minWidth: 115,
        formatter: ({ cellValue }: { cellValue?: string }) => accountKindName(cellValue),
      },
      { field: 'data.bucket', title: '资金分层', minWidth: 108, slots: { default: 'bucket' } },
      { field: 'data.type', title: '计入', minWidth: 84, slots: { default: 'type' } },
      { field: 'data.amountCents', title: '余额', align: 'right', minWidth: 136, slots: { default: 'amount' } },
      {
        field: 'data.description',
        title: '备注',
        minWidth: 180,
        formatter: ({ cellValue }: { cellValue?: string }) => cellValue || '无',
      },
    ];
  }
  if (kind.value === 'category') {
    return [
      { field: 'username', title: '用户', minWidth: 185 },
      { field: 'data.name', title: '分类名称', minWidth: 180 },
      { field: 'data.direction', title: '收支', minWidth: 100, slots: { default: 'direction' } },
    ];
  }
  return [
    { field: 'username', title: '用户', minWidth: 185 },
    { field: 'data.name', title: '账本名称', minWidth: 160 },
    {
      field: 'data.icon',
      title: '场景',
      minWidth: 96,
      formatter: ({ cellValue }: { cellValue?: string }) => resolveBookScene(cellValue),
    },
    {
      field: 'data.totalBudgetCents',
      title: '专项总预算',
      align: 'right',
      minWidth: 140,
      slots: { default: 'bookBudget' },
    },
    { field: 'bill_count', title: '账单笔数', align: 'right', minWidth: 100, slots: { default: 'billCount' } },
    {
      field: 'total_expense_cents',
      title: '累计实付支出',
      align: 'right',
      minWidth: 150,
      slots: { default: 'bookExpense' },
    },
    {
      field: 'data.updatedAt',
      title: '最近更新',
      minWidth: 156,
      formatter: ({ cellValue }: { cellValue?: number }) => (cellValue ? time(cellValue) : '—'),
    },
  ];
});

const [Grid, gridApi] = useVbenVxeGrid<AssetGridRow, { userId?: string }>({
  formOptions: {
    ...searchFormConfig,
    schema: [{
      component: 'Select',
      componentProps: () => ({
        allowClear: true,
        loading: users.loading.value,
        options: userOptions.value,
        optionFilterProp: 'label',
        placeholder: '全部用户',
        showSearch: true,
      }),
      fieldName: 'userId',
      label: '用户',
    }],
  },
  gridOptions: {
    align: 'left',
    columns: columns.value,
    emptyText: '暂无记录',
    height: isMobile.value ? '' : 'auto',
    pagerConfig: { pageSize: 20, pageSizes: [10, 20, 50, 100] },
    proxyConfig: {
      ajax: {
        query: async ({ page }, { userId }: { userId?: string }) => {
          error.value = '';
          const rows = await getAssets(kind.value, userId);
          const start = (page.currentPage - 1) * page.pageSize;
          return {
            items: rows.slice(start, start + page.pageSize).map((row) => ({ ...row, rowKey: `${row.user_id}:${row.key}` })),
            total: rows.length,
          };
        },
        queryError: ({ response }) => { error.value = errorMessage(response); },
      },
    },
    rowConfig: { keyField: 'rowKey', isHover: true },
    toolbarConfig: { custom: true, refresh: false, zoom: true },
  } satisfies VxeTableGridOptions<AssetGridRow>,
  tableTitle: tabTitles.account,
});

function syncMobile(event: MediaQueryListEvent) {
  isMobile.value = event.matches;
}

function reloadCurrentView() {
  if (isMobile.value) {
    void loadMobileRows();
  } else {
    void gridApi.query();
  }
}

watch(isMobile, (mobile) => {
  if (mobile) {
    mobilePage.value = 1;
    void loadMobileRows();
    return;
  }
  gridApi.setGridOptions({
    columns: columns.value,
    height: 'auto',
  });
  void gridApi.reload();
});

watch(kind, () => {
  mobilePage.value = 1;
  if (isMobile.value) {
    void loadMobileRows();
    return;
  }
  gridApi.setState({
    gridOptions: { columns: columns.value, height: 'auto' },
    tableTitle: tabTitles[kind.value],
  });
  void gridApi.reload();
});

onMounted(() => {
  mobileQuery?.addEventListener('change', syncMobile);
  void users.load();
  if (isMobile.value) {
    void loadMobileRows();
  }
});
onBeforeUnmount(() => mobileQuery?.removeEventListener('change', syncMobile));
</script>

<template>
  <Page :auto-content-height="!isMobile" header-class="py-0">
    <template #title>
      <Tabs v-model:active-key="kind" :tab-bar-style="{ margin: 0 }">
        <Tabs.TabPane key="account" tab="资产账户" />
        <Tabs.TabPane key="category" tab="自定义分类" />
        <Tabs.TabPane key="ledger_book" tab="自定义账本" />
      </Tabs>
    </template>
    <LoadError v-if="users.error.value" :message="users.error.value" class="mb-4" @retry="users.load" />
    <LoadError v-if="error" :message="error" @retry="reloadCurrentView" />

    <div v-if="isMobile && !error" class="flex flex-col gap-3">
      <Card size="small">
        <div class="flex flex-col gap-2.5">
          <div class="flex items-center gap-2">
            <span class="shrink-0 text-sm text-gray-600">用户</span>
            <Select
              v-model:value="mobileUserId"
              allow-clear
              class="min-w-0 flex-1"
              :loading="users.loading.value"
              :options="userOptions"
              option-filter-prop="label"
              placeholder="全部用户"
              show-search
            />
          </div>
          <div class="flex justify-end gap-2">
            <Button size="small" @click="handleMobileReset">重置</Button>
            <Button size="small" type="primary" @click="handleMobileSearch">查询</Button>
          </div>
        </div>
      </Card>

      <div class="flex items-center justify-between px-1 text-sm font-medium text-gray-700">
        <span>{{ tabTitles[kind] }}</span>
        <span class="text-xs font-normal text-gray-500">共 {{ mobileRows.length }} 条</span>
      </div>

      <Spin :spinning="mobileLoading">
        <Empty v-if="!mobileLoading && !mobileRows.length" description="暂无记录" />
        <div v-else class="flex flex-col gap-2.5">
          <Card v-for="row in pagedMobileRows" :key="row.rowKey" size="small">
            <template v-if="kind === 'account'">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <div class="truncate text-sm font-semibold text-gray-900">{{ row.data.name }}</div>
                  <div class="mt-0.5 truncate text-xs text-gray-500">用户：{{ row.username }}</div>
                </div>
                <div class="shrink-0 text-right text-sm font-semibold text-gray-900 tabular-nums">
                  {{ money(row.data.amountCents ?? null) }}
                </div>
              </div>
              <div class="mt-2 flex flex-wrap gap-1.5">
                <Tag class="m-0">{{ accountKindName(row.data.kind) }}</Tag>
                <Tag class="m-0" :color="accountBucketColors[resolveBucket(row)]">
                  {{ accountBucketNames[resolveBucket(row)] }}
                </Tag>
                <Tag class="m-0" :color="row.data.type === 'LIABILITY' ? 'error' : 'processing'">
                  {{ row.data.type === 'LIABILITY' ? '负债' : '资产' }}
                </Tag>
              </div>
              <div v-if="row.data.description" class="mt-2 break-all text-xs text-gray-500">
                备注：{{ row.data.description }}
              </div>
            </template>

            <template v-else-if="kind === 'category'">
              <div class="flex items-center justify-between gap-2">
                <div class="min-w-0">
                  <div class="truncate text-sm font-semibold text-gray-900">{{ row.data.name }}</div>
                  <div class="mt-0.5 truncate text-xs text-gray-500">用户：{{ row.username }}</div>
                </div>
                <Tag class="m-0 shrink-0" :color="row.data.direction === 'INCOME' ? 'success' : 'processing'">
                  {{ row.data.direction === 'INCOME' ? '收入' : '支出' }}
                </Tag>
              </div>
            </template>

            <template v-else>
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <div class="truncate text-sm font-semibold text-gray-900">{{ row.data.name }}</div>
                  <div class="mt-0.5 truncate text-xs text-gray-500">用户：{{ row.username }}</div>
                </div>
                <Tag class="m-0 shrink-0" color="processing">{{ resolveBookScene(row.data.icon) }}</Tag>
              </div>
              <div class="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1.5 rounded bg-gray-50 px-2.5 py-2 text-xs">
                <div>
                  <span class="text-gray-500">专项总预算</span>
                  <div class="mt-0.5 font-medium text-gray-900 tabular-nums">
                    {{ row.data.totalBudgetCents ? money(row.data.totalBudgetCents) : '未设置' }}
                  </div>
                </div>
                <div>
                  <span class="text-gray-500">累计实付支出</span>
                  <div class="mt-0.5 font-medium text-gray-900 tabular-nums">
                    {{ money(row.total_expense_cents ?? 0) }}
                  </div>
                </div>
                <div>
                  <span class="text-gray-500">账单笔数</span>
                  <div class="mt-0.5 font-medium text-gray-900 tabular-nums">{{ row.bill_count ?? 0 }} 笔</div>
                </div>
                <div>
                  <span class="text-gray-500">最近更新</span>
                  <div class="mt-0.5 font-medium text-gray-900 tabular-nums">
                    {{ row.data.updatedAt ? time(row.data.updatedAt) : '—' }}
                  </div>
                </div>
              </div>
            </template>
          </Card>
        </div>
      </Spin>

      <div v-if="mobileRows.length > mobilePageSize" class="flex justify-center pt-1">
        <Pagination
          v-model:current="mobilePage"
          :page-size="mobilePageSize"
          :show-size-changer="false"
          :total="mobileRows.length"
          size="small"
        />
      </div>
    </div>

    <Grid v-show="!error && !isMobile" :key="'desktop'">
      <template #bucket="{ row }">
        <Tag :color="accountBucketColors[resolveBucket(row)]">{{ accountBucketNames[resolveBucket(row)] }}</Tag>
      </template>
      <template #type="{ row }">
        <Tag :color="row.data.type === 'LIABILITY' ? 'error' : 'processing'">{{ row.data.type === 'LIABILITY' ? '负债' : '资产' }}</Tag>
      </template>
      <template #amount="{ row }"><span class="tabular-nums">{{ money(row.data.amountCents ?? null) }}</span></template>
      <template #direction="{ row }">
        <Tag :color="row.data.direction === 'INCOME' ? 'success' : 'processing'">
          {{ row.data.direction === 'INCOME' ? '收入' : '支出' }}
        </Tag>
      </template>
      <template #bookBudget="{ row }">
        <span class="tabular-nums">{{ row.data.totalBudgetCents ? money(row.data.totalBudgetCents) : '未设置' }}</span>
      </template>
      <template #billCount="{ row }">
        <span class="tabular-nums">{{ row.bill_count ?? 0 }}</span>
      </template>
      <template #bookExpense="{ row }">
        <span class="tabular-nums">{{ money(row.total_expense_cents ?? 0) }}</span>
      </template>
    </Grid>
  </Page>
</template>
