<script setup lang="ts">
/** Faithful Vue port of `frontend/src/routes/(app)/agent/+page.svelte`. */
import NanobotFrame from '@/components/common/NanobotFrame.vue';
import { setPageMeta } from '@/lib/utils';

setPageMeta('Agent - OpenCRM');
</script>

<template>
  <div class="agent-page relative -mx-6 bg-background md:-mx-8">
    <NanobotFrame route-key="agent" />
  </div>
</template>

<style scoped>
.agent-page {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
</style>
