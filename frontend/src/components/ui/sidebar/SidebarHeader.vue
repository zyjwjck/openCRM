<script setup lang="ts">
/**
 * Sidebar.Header —— 与旧版 `sidebar-header.svelte` 逐字一致。
 */
import { cn } from '@/lib/utils';

defineOptions({ inheritAttrs: false });

const props = defineProps<{ class?: string }>();
</script>

<template>
  <div
    data-slot="sidebar-header"
    data-sidebar="header"
    :class="cn('flex flex-col gap-2 p-2', props.class)"
    v-bind="$attrs"
  >
    <slot />
  </div>
</template>
