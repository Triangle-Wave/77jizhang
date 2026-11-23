<script setup lang="ts">
import { ref } from 'vue';
import { Empty, Image } from 'ant-design-vue';

import LoadError from '#/views/ledger/load-error.vue';

defineProps<{ alt: string; src?: string }>();

const imageError = ref(false);
const retry = ref(0);

function retryImage() {
  imageError.value = false;
  retry.value++;
}
</script>

<template>
  <LoadError v-if="imageError" message="截图加载失败" @retry="retryImage" />
  <div v-else-if="src" class="mx-auto w-full max-w-80">
    <Image.PreviewGroup>
      <Image :key="retry" :alt="alt" :src="src" width="100%" @error="imageError = true" />
    </Image.PreviewGroup>
  </div>
  <Empty v-else description="暂无截图" :image="Empty.PRESENTED_IMAGE_SIMPLE" />
</template>
