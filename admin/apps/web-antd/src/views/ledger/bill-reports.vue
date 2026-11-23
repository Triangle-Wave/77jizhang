<script setup lang="ts">
import type { ReportForm } from '#/api/ledger';

import { onMounted, ref, shallowRef } from 'vue';
import { Page } from '@vben/common-ui';
import { Tabs } from 'ant-design-vue';
import dayjs from 'dayjs';

import BillReportGrid from './bill-report-grid.vue';
import LoadError from './load-error.vue';
import { useLedgerUserSelect } from './shared';

const tab = ref<'category' | 'daily'>('category');
const filters = shallowRef<ReportForm>({ month: dayjs().format('YYYY-MM'), direction: 'EXPENSE' });
const users = useLedgerUserSelect();
onMounted(users.load);
</script>

<template>
  <Page auto-content-height header-class="py-0">
    <template #title>
      <Tabs v-model:active-key="tab" :tab-bar-style="{ margin: 0 }">
        <Tabs.TabPane key="category" tab="分类" />
        <Tabs.TabPane key="daily" tab="日趋势" />
      </Tabs>
    </template>
    <LoadError v-if="users.error.value" :message="users.error.value" class="mb-4" @retry="users.load" />
    <BillReportGrid :key="tab" :mode="tab" :filters="filters" :user-select="users.selectProps" @submitted="filters = $event" />
  </Page>
</template>
