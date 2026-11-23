<script setup lang="ts">
import type { ThemeDetailTarget } from '#/api/theme';

import { computed, ref, watch } from 'vue';
import { useVbenDrawer } from '@vben/common-ui';
import { Descriptions, Tabs, Tag } from 'ant-design-vue';

import { getThemeScene, themeImageUrl } from '#/api/theme';
import LoadError from '#/views/ledger/load-error.vue';
import { useLoad } from '#/views/ledger/shared';

import { gapLabels, workLabels } from './theme-labels';
import ThemeSceneImage from './theme-scene-image.vue';

const stateId = ref('');
const { data, error, loading, load } = useLoad(async () => {
  const target = drawer.getData()!;
  const { isReference, source } = target;
  if ('gap' in target) return { isReference, source, gap: target.gap };
  return {
    isReference,
    source,
    scene: await getThemeScene(source.id, target.sceneId),
    recommendation: target.recommendation,
    targetImages: target.targetImages,
  };
});
const [Drawer, drawer] = useVbenDrawer<ThemeDetailTarget>({
  cancelText: '关闭',
  showConfirmButton: false,
  title: '界面详情',
  onOpenChange(open) {
    if (!open) return;
    data.value = null;
    stateId.value = '';
    void load();
  },
});
const scene = computed(() => data.value?.scene);
const gap = computed(() => data.value?.gap);
const recommendation = computed(() => data.value?.recommendation);
watch(data, (item) => {
  if (!item) return;
  if (item.gap) {
    drawer.setState({ title: item.gap.name });
  } else if (item.scene) {
    stateId.value = (item.scene.states.find((entry) => entry.hasImage) ?? item.scene.states[0]!).id;
    drawer.setState({ title: item.scene.name });
  }
});
watch(loading, (value) => drawer.setState({ loading: value }));
const state = computed(() => scene.value?.states.find((item) => item.id === stateId.value));
const images = computed(() => {
  const result = data.value;
  const currentScene = scene.value;
  const currentState = state.value;
  if (!result || !currentScene || !currentState) return [];
  const caption = `${currentScene.name} · ${currentState.name}`;
  const reference = {
    id: result.source.id,
    label: `${result.source.label}参考`,
    alt: result.isReference ? `${result.source.displayName} · ${caption}` : caption,
    src: currentState.hasImage ? themeImageUrl(result.source.id, currentScene.id, currentState.id) : undefined,
  };
  const target = result.targetImages;
  if (!target?.states.includes(currentState.id)) return [reference];
  return [
    {
      id: target.source.id,
      label: `${target.source.label}实拍`,
      alt: `${target.source.displayName}实拍 · ${caption}`,
      src: themeImageUrl(target.source.id, currentScene.id, currentState.id),
    },
    reference,
  ];
});
</script>

<template>
  <Drawer class="w-full md:w-[27.5rem] md:max-w-full">
    <LoadError v-if="error" :message="error" @retry="load" />
    <div v-if="data" class="flex min-w-0 flex-col gap-4">
      <Descriptions v-if="data.isReference" bordered size="small" :column="1" :label-style="{ whiteSpace: 'nowrap' }">
        <Descriptions.Item v-if="recommendation" label="处理方式">
          <Tag :color="workLabels[recommendation.work].color">{{ workLabels[recommendation.work].label }}</Tag>
          <span>{{ recommendation.note }}</span>
        </Descriptions.Item>
        <Descriptions.Item v-if="gap" label="基准缺口">
          <Tag :color="gapLabels[gap.gap].color">{{ gapLabels[gap.gap].label }}</Tag>
          <span v-if="gap.note">{{ gap.note }}</span>
        </Descriptions.Item>
      </Descriptions>
      <div v-if="data.isReference" class="flex flex-wrap items-center gap-2">
        <span class="font-semibold">{{ data.source.label }}参考</span>
        <Tag class="m-0">{{ data.source.displayName }}</Tag>
      </div>
      <Descriptions v-if="gap" bordered size="small" :column="1" :label-style="{ whiteSpace: 'nowrap' }">
        <Descriptions.Item label="模板族">{{ gap.template.name }} · <code>{{ gap.template.id }}</code></Descriptions.Item>
        <Descriptions.Item v-if="gap.sceneId" label="界面标识">{{ gap.sceneId }}</Descriptions.Item>
        <Descriptions.Item v-if="gap.stateId" label="状态标识">{{ gap.stateId }}</Descriptions.Item>
        <Descriptions.Item label="打开路径">{{ gap.entry }}</Descriptions.Item>
        <Descriptions.Item label="源文件">
          <div v-for="source in gap.sources" :key="source.file" class="min-w-0 break-all text-xs">{{ source.file }}:{{ source.line }}</div>
        </Descriptions.Item>
      </Descriptions>
      <template v-else-if="scene">
        <Descriptions bordered size="small" :column="1" :label-style="{ whiteSpace: 'nowrap' }">
          <Descriptions.Item label="模板族">{{ scene.template.name }} · <code>{{ scene.template.id }}</code></Descriptions.Item>
          <Descriptions.Item label="界面标识">{{ scene.id }}</Descriptions.Item>
          <Descriptions.Item label="打开路径">{{ scene.entry }}</Descriptions.Item>
          <Descriptions.Item label="源文件">
            <div v-for="source in scene.sources" :key="source.file" class="min-w-0 break-all text-xs">{{ source.file }}:{{ source.line }}</div>
          </Descriptions.Item>
        </Descriptions>
        <Tabs v-if="scene.states.length > 1" v-model:active-key="stateId" :tab-bar-style="{ margin: 0 }">
          <Tabs.TabPane v-for="item in scene.states" :key="item.id" :tab="item.name" />
        </Tabs>
        <div v-if="state" class="text-sm">状态标识：<code>{{ state.id }}</code></div>
        <Tabs
          v-if="images.length > 1"
          :key="stateId"
          :default-active-key="images[0]!.id"
          :destroy-inactive-tab-pane="true"
        >
          <Tabs.TabPane v-for="image in images" :key="image.id" :tab="image.label">
            <ThemeSceneImage :alt="image.alt" :src="image.src" />
          </Tabs.TabPane>
        </Tabs>
        <ThemeSceneImage v-else-if="images[0]" :key="stateId" :alt="images[0].alt" :src="images[0].src" />
      </template>
    </div>
  </Drawer>
</template>
