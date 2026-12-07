<script setup lang="ts">
import type { FeaturePollRow, FeaturePollStatus } from '#/api/ledger';
import type { VbenFormProps } from '#/adapter/form';
import type { VxeTableGridOptions } from '#/adapter/vxe-table';

import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Page, useVbenDrawer, VbenTableAction } from '@vben/common-ui';
import { Button, Tag } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getFeaturePolls } from '#/api/ledger';
import FeaturePollDrawer from './feature-poll-drawer.vue';
import LoadError from './load-error.vue';
import {
  errorMessage,
  featurePollStatusColors,
  featurePollStatusNames,
  searchFormConfig,
  time,
} from './shared';

const loadError = ref('');
const mobileQuery = typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)') : null;
const isMobile = ref(mobileQuery?.matches ?? false);

function handleMediaChange(event: MediaQueryListEvent) {
  isMobile.value = event.matches;
}

onMounted(() => mobileQuery?.addEventListener('change', handleMediaChange));
onBeforeUnmount(() => mobileQuery?.removeEventListener('change', handleMediaChange));

const [PollDrawer, pollDrawer] = useVbenDrawer<FeaturePollRow | undefined>({
  connectedComponent: FeaturePollDrawer,
});

function buildColumns(mobile: boolean): VxeTableGridOptions<FeaturePollRow>['columns'] {
  if (mobile) {
    return [
      { field: 'title', title: '共创议题', minWidth: 112, showOverflow: false, slots: { default: 'titleSlot' } },
      { field: 'status', title: '状态', width: 72, align: 'center', slots: { default: 'status' } },
      { field: 'action', title: '操作', width: 62, align: 'center', slots: { default: 'action' } },
    ];
  }
  return [
    { field: 'sort_order', title: '排序', width: 78, align: 'center' },
    { field: 'title', title: '候选特性标题 / 标识', minWidth: 220, showOverflow: false, slots: { default: 'titleSlot' } },
    { field: 'summary', title: '一句话价值说明', minWidth: 260, showOverflow: 'tooltip' },
    { field: 'status', title: '研发状态', width: 108, slots: { default: 'status' } },
    { field: 'votes_count', title: '社区票数', width: 108, align: 'right', formatter: ({ cellValue }) => `${Number(cellValue || 0)} 票` },
    { field: 'is_active', title: '前台展示', width: 104, slots: { default: 'active' } },
    { field: 'updated_at', title: '更新时间', width: 162, formatter: ({ cellValue }) => time(cellValue) },
    { field: 'action', title: '操作', width: 96, fixed: 'right', align: 'center', slots: { default: 'action' } },
  ];
}

const formOptions: VbenFormProps = {
  ...searchFormConfig,
  schema: [
    {
      component: 'Input',
      componentProps: { allowClear: true, placeholder: '搜索标题、说明或标识' },
      fieldName: 'query',
      label: '关键词',
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: [
          { label: '打磨中', value: 'in_progress' },
          { label: '规划中', value: 'planned' },
          { label: '已上线', value: 'shipped' },
        ],
        placeholder: '全部状态',
      },
      fieldName: 'status',
      label: '研发状态',
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: [
          { label: '前台展示中', value: 'true' },
          { label: '已下线隐藏', value: 'false' },
        ],
        placeholder: '展示状态',
      },
      fieldName: 'isActive',
      label: '前台展示',
    },
  ],
};

const [Grid, gridApi] = useVbenVxeGrid<FeaturePollRow>({
  formOptions,
  gridOptions: {
    align: 'left',
    columns: buildColumns(isMobile.value),
    cellConfig: { height: 68 },
    pagerConfig: { pageSize: 20 },
    proxyConfig: {
      ajax: {
        query: async (
          { page }: { page: { currentPage: number; pageSize: number } },
          formValues: { query?: string; status?: FeaturePollStatus; isActive?: 'true' | 'false' },
        ) => {
          loadError.value = '';
          try {
            const data = await getFeaturePolls({
              page: page.currentPage,
              size: page.pageSize,
              query: formValues?.query?.trim() || undefined,
              status: formValues?.status || undefined,
              isActive: formValues?.isActive || undefined,
            });
            return { items: data.items, total: data.total };
          } catch (failure) {
            loadError.value = errorMessage(failure);
            throw failure;
          }
        },
      },
    },
    rowConfig: { keyField: 'id', isHover: true },
    toolbarConfig: {
      refresh: true,
      custom: !isMobile.value,
    },
  },
});

watch(isMobile, (mobile) => {
  gridApi.setGridOptions({
    columns: buildColumns(mobile),
    toolbarConfig: {
      refresh: true,
      custom: !mobile,
    },
  });
});

function openCreate() {
  pollDrawer.setData(undefined).open();
}

function openEdit(row: FeaturePollRow) {
  pollDrawer.setData(row).open();
}
</script>

<template>
  <Page auto-content-height>
    <div class="flex h-full flex-col gap-3">
      <LoadError v-if="loadError" :message="loadError" @retry="gridApi.query()" />
      <Grid table-title="77共创实验室 · 路线图候选议题">
        <template #toolbar-tools>
          <Button type="primary" @click="openCreate">新增共创议题</Button>
        </template>
        <template #titleSlot="{ row }">
          <div class="min-w-0 py-1">
            <div class="truncate font-medium">{{ row.title }}</div>
            <div class="truncate text-xs text-muted-foreground">
              {{ isMobile ? `${row.votes_count} 票 · ${row.code}` : row.code }}
            </div>
          </div>
        </template>
        <template #status="{ row }">
          <Tag :color="featurePollStatusColors[row.status as FeaturePollStatus]">
            {{ featurePollStatusNames[row.status as FeaturePollStatus] ?? row.status }}
          </Tag>
        </template>
        <template #active="{ row }">
          <Tag :color="row.is_active ? 'success' : 'default'">
            {{ row.is_active ? '展示中' : '已隐藏' }}
          </Tag>
        </template>
        <template #action="{ row }">
          <VbenTableAction
            align="center"
            :actions="[{ text: '编辑', onClick: () => openEdit(row) }]"
          />
        </template>
      </Grid>
    </div>
    <PollDrawer @saved="gridApi.query()" />
  </Page>
</template>
