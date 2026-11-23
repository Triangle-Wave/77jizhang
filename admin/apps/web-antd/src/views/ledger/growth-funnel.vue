<script setup lang="ts">
import type {
  GrowthCohortRow,
  GrowthDailyRow,
  GrowthOverviewResponse,
  GrowthVersionRow,
} from '#/api/ledger';
import type { VxeTableGridOptions } from '#/adapter/vxe-table';

import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { Page } from '@vben/common-ui';
import { Button, Card, Col, Row, Select, Statistic, Tabs, Tag } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getGrowthOverview } from '#/api/ledger';
import LoadError from './load-error.vue';
import { errorMessage, time } from './shared';

type WindowDays = 7 | 14 | 30 | 90;

const selectedDays = ref<WindowDays>(30);
const activeTab = ref<'daily' | 'cohorts' | 'versions'>('daily');
const loading = ref(false);
const loadError = ref('');
const overview = shallowRef<GrowthOverviewResponse | null>(null);

const mobileQuery = typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)') : null;
const isMobile = ref(mobileQuery?.matches ?? false);

const dayOptions = [
  { label: '近 7 天', value: 7 },
  { label: '近 14 天', value: 14 },
  { label: '近 30 天', value: 30 },
  { label: '近 90 天', value: 90 },
];

const dailyColumns: VxeTableGridOptions<GrowthDailyRow>['columns'] = [
  { field: 'day', title: '日期', minWidth: 118, className: 'tabular-nums' },
  { field: 'newUsers', title: '新增注册', align: 'right', minWidth: 96, className: 'tabular-nums' },
  { field: 'activatedUsers', title: '当日同步激活', align: 'right', minWidth: 116, className: 'tabular-nums' },
  { field: 'pushActiveUsers', title: '日同步活跃用户', align: 'right', minWidth: 124, className: 'tabular-nums' },
  { field: 'trialClaims', title: '新领 7 天试用', align: 'right', minWidth: 116, className: 'tabular-nums' },
  { field: 'codesRedeemed', title: '兑换码核销', align: 'right', minWidth: 106, className: 'tabular-nums' },
  { field: 'referralsCount', title: '好友裂变拉新', align: 'right', minWidth: 116, className: 'tabular-nums' },
];

const cohortColumns: VxeTableGridOptions<GrowthCohortRow>['columns'] = [
  { field: 'cohortWeek', title: '注册周（周一）', minWidth: 128, className: 'tabular-nums' },
  { field: 'cohortSize', title: '注册人数', align: 'right', minWidth: 96, className: 'tabular-nums' },
  { field: 'syncedCount', title: '同步激活', align: 'right', minWidth: 96, className: 'tabular-nums' },
  { field: 'd1RatePct', title: 'D1 次日留存', align: 'right', minWidth: 120, slots: { default: 'd1' } },
  { field: 'd7RatePct', title: 'D7 七日留存', align: 'right', minWidth: 120, slots: { default: 'd7' } },
  { field: 'd30RatePct', title: 'D30 三十日留存', align: 'right', minWidth: 128, slots: { default: 'd30' } },
  {
    field: 'vipConvertedPct',
    title: '转正 VIP 率',
    align: 'right',
    minWidth: 118,
    className: 'tabular-nums',
    formatter: ({ row }) => `${row.vipConvertedCount} (${row.vipConvertedPct}%)`,
  },
];

const versionColumns: VxeTableGridOptions<GrowthVersionRow>['columns'] = [
  { field: 'version', title: '客户端版本', minWidth: 140, className: 'tabular-nums' },
  { field: 'userCount', title: '反馈上报用户数', align: 'right', minWidth: 130, className: 'tabular-nums' },
  { field: 'ticketCount', title: '携带诊断工单数', align: 'right', minWidth: 130, className: 'tabular-nums' },
  {
    field: 'lastSeenAt',
    title: '最近活跃时间',
    minWidth: 168,
    className: 'tabular-nums',
    formatter: ({ cellValue }) => (cellValue ? time(cellValue) : '—'),
  },
];

const [DailyGrid, dailyGridApi] = useVbenVxeGrid<GrowthDailyRow>({
  gridOptions: {
    align: 'left',
    columns: dailyColumns,
    data: [],
    emptyText: '暂无记录',
    height: '',
    maxHeight: 520,
    pagerConfig: { enabled: false },
    rowConfig: { keyField: 'day', isHover: true },
    toolbarConfig: { custom: true, refresh: false, zoom: true },
  } satisfies VxeTableGridOptions<GrowthDailyRow>,
  tableTitle: '日度增长与激活明细',
});

const [CohortGrid, cohortGridApi] = useVbenVxeGrid<GrowthCohortRow>({
  gridOptions: {
    align: 'left',
    columns: cohortColumns,
    data: [],
    emptyText: '暂无记录',
    height: '',
    maxHeight: 520,
    pagerConfig: { enabled: false },
    rowConfig: { keyField: 'cohortWeek', isHover: true },
    toolbarConfig: { custom: true, refresh: false, zoom: true },
  } satisfies VxeTableGridOptions<GrowthCohortRow>,
  tableTitle: '周注册队列留存（Cohort）',
});

const [VersionGrid, versionGridApi] = useVbenVxeGrid<GrowthVersionRow>({
  gridOptions: {
    align: 'left',
    columns: versionColumns,
    data: [],
    emptyText: '暂无记录',
    height: '',
    maxHeight: 520,
    pagerConfig: { enabled: false },
    rowConfig: { keyField: 'version', isHover: true },
    toolbarConfig: { custom: true, refresh: false, zoom: true },
  } satisfies VxeTableGridOptions<GrowthVersionRow>,
  tableTitle: '客户端版本分布（源自脱敏工单诊断）',
});

const funnel = computed(() => overview.value?.funnel ?? null);

function syncGridData() {
  const payload = overview.value;
  if (!payload) return;
  dailyGridApi.setGridOptions({
    data: payload.dailyTrend,
  });
  cohortGridApi.setGridOptions({
    data: payload.cohorts,
  });
  versionGridApi.setGridOptions({
    data: payload.versions,
  });
}

async function load() {
  loading.value = true;
  loadError.value = '';
  try {
    const res = await getGrowthOverview(selectedDays.value);
    overview.value = res;
    await nextTick();
    syncGridData();
  } catch (failure) {
    loadError.value = errorMessage(failure);
  } finally {
    loading.value = false;
  }
}

function handleMediaChange(event: MediaQueryListEvent) {
  isMobile.value = event.matches;
  syncGridData();
}

watch(loading, (val) => {
  dailyGridApi.setLoading(val);
  cohortGridApi.setLoading(val);
  versionGridApi.setLoading(val);
});

watch(selectedDays, () => {
  void load();
});

watch(activeTab, async () => {
  await nextTick();
  syncGridData();
});

onMounted(() => {
  mobileQuery?.addEventListener('change', handleMediaChange);
  void load();
});

onBeforeUnmount(() => {
  mobileQuery?.removeEventListener('change', handleMediaChange);
});
</script>

<template>
  <Page>
    <LoadError v-if="loadError" :message="loadError" @retry="load" />
    <div v-else class="flex flex-col gap-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-sm text-muted-foreground">趋势窗口</span>
          <Select
            v-model:value="selectedDays"
            :options="dayOptions"
            :disabled="loading"
            class="w-[128px]"
          />
        </div>
        <Button :loading="loading" @click="load">刷新数据</Button>
      </div>

      <Row :gutter="[16, 16]">
        <Col :xs="24" :sm="12" :xl="6">
          <Card size="small" :loading="loading && !funnel" class="h-full">
            <Statistic
              title="注册 → 云同步激活"
              :value="funnel?.syncActivationRatePct ?? 0"
              suffix="%"
              class="tabular-nums"
            />
            <div class="mt-2 text-xs text-muted-foreground tabular-nums">
              已激活 {{ funnel?.syncedUsers ?? 0 }} / 总注册 {{ funnel?.registeredUsers ?? 0 }}
            </div>
          </Card>
        </Col>
        <Col :xs="24" :sm="12" :xl="6">
          <Card size="small" :loading="loading && !funnel" class="h-full">
            <Statistic
              title="7 天体验转正率"
              :value="funnel?.trialConversionRatePct ?? 0"
              suffix="%"
              class="tabular-nums"
            />
            <div class="mt-2 text-xs text-muted-foreground tabular-nums">
              已转正 {{ funnel?.trialConvertedUsers ?? 0 }} / 已领试用 {{ funnel?.trialClaimedUsers ?? 0 }}（占注册 {{ funnel?.trialClaimRatePct ?? 0 }}%）
            </div>
          </Card>
        </Col>
        <Col :xs="24" :sm="12" :xl="6">
          <Card size="small" :loading="loading && !funnel" class="h-full">
            <Statistic
              title="当前有效正式 VIP"
              :value="funnel?.paidActiveVipUsers ?? 0"
              suffix="人"
              class="tabular-nums"
            />
            <div class="mt-2 text-xs text-muted-foreground tabular-nums">
              不含 7 天试用期内账号
            </div>
          </Card>
        </Col>
        <Col :xs="24" :sm="12" :xl="6">
          <Card size="small" :loading="loading && !funnel" class="h-full">
            <Statistic
              title="好友裂变拉新"
              :value="funnel?.referredUsers ?? 0"
              suffix="人"
              class="tabular-nums"
            />
            <div class="mt-2 text-xs text-muted-foreground tabular-nums">
              通过 77INV 邀请码绑定人数
            </div>
          </Card>
        </Col>
      </Row>

      <div class="text-xs text-muted-foreground sm:hidden">左右滑动表格可查看完整指标列</div>
      <Tabs v-model:active-key="activeTab">
        <Tabs.TabPane key="daily" tab="日度增长明细">
          <DailyGrid />
        </Tabs.TabPane>
        <Tabs.TabPane key="cohorts" tab="周队列留存">
          <CohortGrid>
            <template #d1="{ row }">
              <span v-if="row.d1RatePct !== null" class="tabular-nums">{{ row.d1Retained }} ({{ row.d1RatePct }}%)</span>
              <Tag v-else class="m-0">未满周期</Tag>
            </template>
            <template #d7="{ row }">
              <span v-if="row.d7RatePct !== null" class="tabular-nums">{{ row.d7Retained }} ({{ row.d7RatePct }}%)</span>
              <Tag v-else class="m-0">未满周期</Tag>
            </template>
            <template #d30="{ row }">
              <span v-if="row.d30RatePct !== null" class="tabular-nums">{{ row.d30Retained }} ({{ row.d30RatePct }}%)</span>
              <Tag v-else class="m-0">未满周期</Tag>
            </template>
          </CohortGrid>
        </Tabs.TabPane>
        <Tabs.TabPane key="versions" tab="版本分布">
          <VersionGrid />
        </Tabs.TabPane>
      </Tabs>
    </div>
  </Page>
</template>
