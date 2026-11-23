<script setup lang="ts">
import { useRoute } from 'vue-router';

import { Page } from '@vben/common-ui';
import { Tag } from 'ant-design-vue';

import ThemeGrid from './theme-grid.vue';

defineProps<{ themeId: string }>();
const route = useRoute();
</script>

<template>
  <Page auto-content-height>
    <template #title>
      <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span class="text-base font-semibold">{{ route.meta.title }}</span>
        <Tag class="m-0">仅有计划</Tag>
      </div>
    </template>
    <ThemeGrid :key="themeId" :theme-id="themeId" view="plan" />
  </Page>
</template>
