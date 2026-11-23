<script setup lang="ts">
import type { TicketCategory, TicketRow, TicketStatus } from '#/api/ledger';
import type { VxeTableGridOptions } from '#/adapter/vxe-table';

import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { Page, useVbenDrawer, VbenTableAction } from '@vben/common-ui';
import { Tag } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getTickets } from '#/api/ledger';
import LoadError from './load-error.vue';
import {
  errorMessage,
  searchFormConfig,
  ticketCategoryNames,
  ticketStatusColors,
  ticketStatusNames,
  time,
} from './shared';
import TicketDetailDrawer from './ticket-detail.vue';

interface TicketFilters {
  query?: string;
  status?: TicketStatus;
  vipOnly?: 'true';
  category?: TicketCategory;
}

const route = useRoute();
const error = ref('');
const mobileQuery = typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)') : null;
const isMobile = ref(mobileQuery?.matches ?? false);

const statusOptions = Object.entries(ticketStatusNames).map(([value, label]) => ({ label, value }));
const categoryOptions = Object.entries(ticketCategoryNames).map(([value, label]) => ({ label, value }));
const vipFilterOptions = [{ label: '仅看 VIP 优先', value: 'true' }];

const [DetailDrawer, detailDrawer] = useVbenDrawer({ connectedComponent: TicketDetailDrawer });

function buildColumns(mobile: boolean): VxeTableGridOptions<TicketRow>['columns'] {
  return [
    { field: 'username', title: '用户', minWidth: 215, showOverflow: false, slots: { default: 'user' } },
    {
      field: 'category',
      title: '分类',
      minWidth: 105,
      formatter: ({ cellValue }) => ticketCategoryNames[cellValue as TicketCategory],
    },
    { field: 'subject', title: '工单标题与最新消息', minWidth: 260, showOverflow: false, slots: { default: 'subject' } },
    { field: 'status', title: '状态', align: 'center', minWidth: 96, slots: { default: 'status' } },
    { field: 'message_count', title: '消息数', align: 'right', minWidth: 84, slots: { default: 'msgCount' } },
    { field: 'updated_at', title: '最近更新', minWidth: 160, formatter: ({ cellValue }) => time(cellValue) },
    {
      title: '操作',
      align: 'center',
      ...(mobile ? { minWidth: 92 } : { fixed: 'right', width: 92 }),
      slots: { default: 'action' },
    },
  ];
}

const [Grid, gridApi] = useVbenVxeGrid<TicketRow, TicketFilters>({
  formOptions: {
    ...searchFormConfig,
    schema: [
      {
        component: 'Select',
        componentProps: { allowClear: true, options: statusOptions, placeholder: '全部状态' },
        fieldName: 'status',
        label: '状态',
      },
      {
        component: 'Select',
        componentProps: { allowClear: true, options: vipFilterOptions, placeholder: '全部用户' },
        fieldName: 'vipOnly',
        label: '优先级',
      },
      {
        component: 'Select',
        componentProps: { allowClear: true, options: categoryOptions, placeholder: '全部分类' },
        fieldName: 'category',
        label: '问题分类',
      },
      {
        component: 'Input',
        componentProps: { allowClear: true, placeholder: '用户名或工单标题' },
        fieldName: 'query',
        label: '关键词',
      },
    ],
  },
  gridOptions: {
    align: 'left',
    cellConfig: { height: 68 },
    columns: buildColumns(isMobile.value),
    emptyText: '暂无记录',
    height: isMobile.value ? '' : 'auto',
    pagerConfig: { pageSize: 20, pageSizes: [10, 20, 50, 100] },
    proxyConfig: {
      autoLoad: false,
      ajax: {
        query: async ({ page }, { query, status, vipOnly, category }: TicketFilters) => {
          error.value = '';
          return getTickets({
            page: page.currentPage,
            size: page.pageSize,
            ...(query?.trim() ? { query: query.trim() } : {}),
            ...(status ? { status } : {}),
            ...(vipOnly === 'true' ? { vipOnly: 'true' } : {}),
            ...(category ? { category } : {}),
          });
        },
        queryError: ({ response }) => { error.value = errorMessage(response); },
      },
    },
    rowConfig: { keyField: 'id', isHover: true },
    toolbarConfig: { custom: true, refresh: false, zoom: true },
  } satisfies VxeTableGridOptions<TicketRow>,
  tableTitle: '客服工单列表',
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
  const { status, vipOnly, category } = route.query;
  const filters: TicketFilters = {
    status: typeof status === 'string' && status in ticketStatusNames ? (status as TicketStatus) : undefined,
    vipOnly: vipOnly === 'true' ? 'true' : undefined,
    category: typeof category === 'string' && category in ticketCategoryNames ? (category as TicketCategory) : undefined,
    query: undefined,
  };
  await gridApi.formApi.setValues(filters, false);
  gridApi.formApi.setLatestSubmissionValues(filters);
  void gridApi.reload(filters);
}

onMounted(() => {
  mobileQuery?.addEventListener('change', syncMobile);
  void applyLinkedFilters();
});
onBeforeUnmount(() => mobileQuery?.removeEventListener('change', syncMobile));
watch(() => route.query, () => {
  if (route.name === 'Tickets') void applyLinkedFilters();
});
</script>

<template>
  <Page :auto-content-height="!isMobile">
    <LoadError v-if="error" :message="error" @retry="() => gridApi.query()" />
    <Grid v-show="!error" :key="isMobile ? 'mobile' : 'desktop'">
      <template #user="{ row }">
        <div class="flex flex-wrap items-center gap-1">
          <span>{{ row.username }}</span>
          <Tag v-if="row.vip_priority" color="gold">VIP 优先</Tag>
          <Tag v-if="row.vip?.isTrial && row.vip?.status === 'active'" color="cyan">体验中</Tag>
        </div>
      </template>
      <template #subject="{ row }">
        <div class="min-w-0">
          <div class="truncate font-medium">{{ row.subject }}</div>
          <div v-if="row.last_preview" class="truncate text-xs text-muted-foreground">
            {{ row.last_sender_role === 'admin' ? '客服：' : '' }}{{ row.last_preview }}
          </div>
        </div>
      </template>
      <template #status="{ row }">
        <Tag :color="ticketStatusColors[row.status]">
          {{ ticketStatusNames[row.status] }}
        </Tag>
      </template>
      <template #msgCount="{ row }">
        <span class="tabular-nums">{{ row.message_count }}</span>
      </template>
      <template #action="{ row }">
        <VbenTableAction
          align="center"
          :actions="[
            {
              text: row.status === 'open' ? '处理' : '详情',
              onClick: () => detailDrawer.setData({ id: row.id }).open(),
            },
          ]"
        />
      </template>
    </Grid>
    <DetailDrawer @saved="() => gridApi.query()" />
  </Page>
</template>
