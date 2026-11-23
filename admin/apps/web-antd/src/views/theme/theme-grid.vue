<script setup lang="ts">
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type {
  ThemeCatalogContext,
  ThemeCatalogRow,
  ThemeDetailTarget,
  ThemeFamilyRow,
  ThemeFilters,
  ThemeFragmentRow,
  ThemeGapRow,
  ThemeSceneRow,
  ThemeView,
} from '#/api/theme';

import { nextTick, ref, shallowRef } from 'vue';
import { useVbenDrawer, VbenTableAction } from '@vben/common-ui';
import { Tag } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getThemeCatalog } from '#/api/theme';
import LoadError from '#/views/ledger/load-error.vue';
import { errorMessage, searchFormConfig } from '#/views/ledger/shared';

import { gapLabels, workLabels } from './theme-labels';
import ThemeSceneDrawer from './theme-scene-drawer.vue';

type Row = ThemeCatalogRow;
type TreeRow = ThemeFamilyRow | ThemeGapRow | ThemeSceneRow;
type Columns = NonNullable<VxeTableGridOptions<Row>['columns']>;
const props = defineProps<{ themeId: string; view: ThemeView }>();
const scope = shallowRef<ThemeCatalogContext>();
const loadError = ref('');
const modules = ref<string[]>([]);
const kinds = ref<string[]>([]);
const isPlan = props.view === 'plan';
const isFragments = props.view === 'fragments';
const options = (values: string[]) => values.map((value) => ({ label: value, value }));
const labelOptions = (items: Record<string, { label: string }>) =>
  Object.entries(items).map(([value, { label }]) => ({ label, value }));
const [SceneDrawer, sceneDrawer] = useVbenDrawer<ThemeDetailTarget>({ connectedComponent: ThemeSceneDrawer });

const treeName = { field: 'name', minWidth: 174, slots: { default: 'name' }, title: '模板族／界面', treeNode: true };
const platform = { field: 'platform', minWidth: 91, title: '实现' };
const identity = { field: 'id', minWidth: 150, slots: { default: 'identifier' }, title: '界面标识' };
const action = { align: 'center', fixed: 'right', slots: { default: 'action' }, title: '操作', width: 72 } as const;
const sceneColumns: Columns = [
  treeName,
  platform,
  { field: 'kind', minWidth: 85, title: '类型' },
  { field: 'module', minWidth: 88, title: '业务模块' },
  identity,
  { minWidth: 136, slots: { default: 'capture' }, title: '状态／截图' },
  action,
];
const planColumns: Columns = [
  treeName,
  platform,
  identity,
  { field: 'work', minWidth: 106, slots: { default: 'work' }, title: '处理方式' },
  { minWidth: 144, slots: { default: 'gaps' }, title: '基准缺口' },
  action,
];
const fragmentColumns: Columns = [
  { field: 'id', minWidth: 170, title: '片段标识' },
  { field: 'kind', minWidth: 104, title: '类型' },
  { minWidth: 210, showOverflow: 'tooltip', slots: { default: 'source' }, title: '源文件' },
  { minWidth: 150, showOverflow: 'tooltip', slots: { default: 'surfaces' }, title: '关联界面' },
];

const [Grid, gridApi] = useVbenVxeGrid<Row, ThemeFilters>({
  formOptions: {
    ...searchFormConfig,
    schema: [
      { component: 'Input', componentProps: { allowClear: true, maxlength: 200 }, fieldName: 'query', label: '名称／标识' },
      ...(isPlan ? [
        { component: 'Select' as const, componentProps: { allowClear: true, options: labelOptions(workLabels) }, fieldName: 'work', label: '处理方式' },
        { component: 'Select' as const, componentProps: { allowClear: true, options: labelOptions(gapLabels) }, fieldName: 'gap', label: '基准缺口' },
      ] : [
        { component: 'Select' as const, componentProps: () => ({ allowClear: true, options: options(modules.value) }), fieldName: 'module', label: '业务模块' },
        { component: 'Select' as const, componentProps: () => ({ allowClear: true, options: options(kinds.value) }), fieldName: 'kind', label: '类型' },
      ]),
    ],
  },
  gridOptions: {
    align: 'left',
    columns: isFragments ? fragmentColumns : isPlan ? planColumns : sceneColumns,
    emptyText: '暂无记录',
    height: 'auto',
    pagerConfig: { pageSize: 20, pageSizes: [10, 20, 50, 100] },
    proxyConfig: {
      ajax: {
        async query({ page }: { page: { currentPage: number; pageSize: number } }, filters: ThemeFilters = {}) {
          loadError.value = '';
          const result = await getThemeCatalog(props.themeId, props.view, filters, page.currentPage, page.pageSize);
          scope.value = { theme: result.theme, referenceTheme: result.referenceTheme };
          modules.value = result.modules;
          kinds.value = result.kinds;
          const expand = !isFragments && Boolean(filters.query?.trim() || filters.module || filters.kind || filters.work || filters.gap);
          return { items: result.items, total: result.total, expand };
        },
        queryError({ response }: { response: unknown }) { loadError.value = errorMessage(response); },
        querySuccess({ response }: { response: { expand: boolean } }) {
          if (response.expand) void nextTick(() => gridApi.grid.setAllTreeExpand(true));
        },
      },
    },
    rowConfig: { isHover: true, keyField: 'id' },
    toolbarConfig: { custom: true, refresh: false, zoom: true },
    treeConfig: isFragments ? undefined : { childrenField: 'children' },
  },
});

function captureColor(row: ThemeFamilyRow | ThemeSceneRow) {
  if (!row.capturedCount) return 'default';
  return row.capturedCount === row.stateCount ? 'success' : 'warning';
}

function workBadge(row: TreeRow) {
  return row.work ? [workLabels[row.work]] : [];
}

function gapBadges(row: TreeRow) {
  return (row.rowType === 'gap' ? [row.gap] : row.gaps).map((kind) => gapLabels[kind]);
}

function openDetails(row: ThemeGapRow | ThemeSceneRow) {
  const { theme, referenceTheme } = scope.value!;
  const evidence = { source: referenceTheme ?? theme, isReference: referenceTheme !== null };
  const target = row.rowType === 'gap'
    ? { ...evidence, gap: row }
    : {
        ...evidence,
        sceneId: row.id,
        recommendation: row.recommendation,
        targetImages: row.targetImageStates ? { source: theme, states: row.targetImageStates } : undefined,
      };
  sceneDrawer.setData(target).open();
}

function surfaces(row: ThemeFragmentRow) {
  return row.scenes.map((scene) => scene.name).join('、') || row.name;
}
</script>

<template>
  <div class="flex h-full min-h-0 min-w-0 flex-col">
    <LoadError v-if="loadError" :message="loadError" @retry="() => gridApi.query()" />
    <Grid v-show="!loadError" class="min-h-0">
      <template #name="{ row }">
        <span :class="{ 'font-semibold': 'rowType' in row && row.rowType === 'family' }">{{ row.name }}</span>
      </template>
      <template #identifier="{ row }">
        <span v-if="'rowType' in row && row.rowType === 'scene'">{{ row.id }}</span>
      </template>
      <template #capture="{ row }">
        <div v-if="'stateCount' in row" class="flex items-center gap-2">
          <span v-if="row.rowType === 'family'">{{ row.sceneCount }} 个界面</span>
          <Tag :color="captureColor(row)" class="m-0" :title="`${row.capturedCount} 张截图／${row.stateCount} 个状态`">
            {{ row.capturedCount }}/{{ row.stateCount }}
          </Tag>
        </div>
      </template>
      <template #work="{ row }">
        <template v-if="'rowType' in row">
          <Tag v-for="badge in workBadge(row)" :key="badge.label" :color="badge.color" class="m-0">{{ badge.label }}</Tag>
        </template>
      </template>
      <template #gaps="{ row }">
        <div v-if="'rowType' in row" class="flex items-center gap-1">
          <Tag v-for="badge in gapBadges(row)" :key="badge.label" :color="badge.color" class="m-0">{{ badge.label }}</Tag>
        </div>
      </template>
      <template #action="{ row }">
        <VbenTableAction
          v-if="'rowType' in row && row.rowType !== 'family'"
          align="center"
          :actions="[{ text: '查看', onClick: () => openDetails(row) }]"
        />
      </template>
      <template #source="{ row }"><span v-if="'file' in row">{{ row.file }}:{{ row.line }}</span></template>
      <template #surfaces="{ row }"><span v-if="'scenes' in row">{{ surfaces(row) }}</span></template>
    </Grid>
    <SceneDrawer v-if="!isFragments" />
  </div>
</template>
