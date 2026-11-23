<script setup lang="ts">
import type { ThemeView } from '#/api/theme';

import { ref } from 'vue';
import { useRoute } from 'vue-router';
import { Page } from '@vben/common-ui';
import { Tabs, Tag } from 'ant-design-vue';

import ThemeGrid from './theme-grid.vue';

defineProps<{ themeId: string }>();
const route = useRoute();
const view = ref<Exclude<ThemeView, 'plan'>>('scenes');
</script>

<template>
  <Page auto-content-height header-class="py-0">
    <template #title>
      <div class="flex flex-wrap items-center gap-x-4 gap-y-1 pt-3">
        <span class="text-base font-semibold">{{ route.meta.title }}</span>
        <Tag color="blue" class="m-0">基准主题</Tag>
      </div>
      <Tabs v-model:active-key="view" :tab-bar-style="{ margin: 0 }">
        <Tabs.TabPane key="scenes" tab="模板目录" />
        <Tabs.TabPane key="fragments" tab="工程片段" />
      </Tabs>
    </template>
    <ThemeGrid :key="`${themeId}:${view}`" :theme-id="themeId" :view="view" />
  </Page>
</template>
