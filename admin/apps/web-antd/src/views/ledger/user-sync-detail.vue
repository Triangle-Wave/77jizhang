<script setup lang="ts">
import type { UserBookRow, UserSync } from '#/api/ledger';
import type { VxeTableGridOptions } from '#/adapter/vxe-table';

import { watch } from 'vue';
import { useRouter } from 'vue-router';
import { useVbenDrawer, VbenTableAction } from '@vben/common-ui';
import { Descriptions, Tag } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getUserBooks, getUserSync } from '#/api/ledger';

import LoadError from './load-error.vue';
import { time, useLoad } from './shared';

const router = useRouter();

const [Drawer, drawer] = useVbenDrawer<string>({
  title: '同步与账本详情',
  cancelText: '关闭',
  showConfirmButton: false,
  onOpenChange(open) {
    if (open) void detail.load();
  },
});

const detail = useLoad(async (): Promise<{ books: UserBookRow[]; sync: UserSync }> => {
  const userId = drawer.getData()!;
  const [sync, books] = await Promise.all([getUserSync(userId), getUserBooks(userId)]);
  return { sync, books };
});

const [BooksGrid, booksGridApi] = useVbenVxeGrid<UserBookRow>({
  gridOptions: {
    align: 'left',
    columns: [
      { field: 'name', title: '账本名称', minWidth: 130, slots: { default: 'name' } },
      { field: 'bill_count', title: '总账单', align: 'right', minWidth: 84, slots: { default: 'billCount' } },
      { field: 'posted_count', title: '已入账', align: 'right', minWidth: 84, slots: { default: 'postedCount' } },
      { title: '操作', align: 'center', minWidth: 90, slots: { default: 'action' } },
    ],
    data: [],
    emptyText: '暂无账本',
    pagerConfig: { enabled: false },
    rowConfig: { keyField: 'filter_value', isHover: true },
  } satisfies VxeTableGridOptions<UserBookRow>,
  tableTitle: '账本与账单分布',
});

watch(
  () => detail.data.value,
  (next) => {
    booksGridApi.setGridOptions({ data: next?.books ?? [] });
  },
);

async function viewBookBills(row: UserBookRow) {
  const userId = drawer.getData();
  if (!userId) return;
  await drawer.close();
  await router.push({
    path: '/records',
    query: { userId, bookUid: row.filter_value },
  });
}
</script>

<template>
  <Drawer class="w-full md:w-2/5" :loading="detail.loading.value">
    <LoadError v-if="detail.error.value" :message="detail.error.value" @retry="detail.load" />
    <div v-else-if="detail.data.value && !detail.loading.value" class="flex flex-col gap-4">
      <Descriptions :column="1" bordered size="small">
        <Descriptions.Item label="用户名">{{ detail.data.value.sync.username }}</Descriptions.Item>
        <Descriptions.Item label="已入账云端笔数">
          <span class="tabular-nums">{{ detail.data.value.sync.posted_count }}</span>
        </Descriptions.Item>
        <Descriptions.Item label="云端版本">
          <span class="tabular-nums">{{ detail.data.value.sync.revision ?? '暂无版本' }}</span>
        </Descriptions.Item>
        <Descriptions.Item label="最近一次 App 提交">
          {{ detail.data.value.sync.last_app_push ? time(detail.data.value.sync.last_app_push) : '暂无提交记录' }}
        </Descriptions.Item>
      </Descriptions>
      <BooksGrid>
        <template #name="{ row }">
          <span>{{ row.name }}</span>
          <Tag v-if="row.is_default" color="default" class="ml-2">默认</Tag>
        </template>
        <template #billCount="{ row }">
          <span class="tabular-nums">{{ row.bill_count }}</span>
        </template>
        <template #postedCount="{ row }">
          <span class="tabular-nums">{{ row.posted_count }}</span>
        </template>
        <template #action="{ row }">
          <VbenTableAction
            align="center"
            :actions="[{ text: '查看账单', onClick: () => viewBookBills(row) }]"
          />
        </template>
      </BooksGrid>
    </div>
  </Drawer>
</template>
