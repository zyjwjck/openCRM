<script setup lang="ts">
/**
 * Sidebar.Group —— 与旧版 `sidebar-group.svelte` 逐字一致。
 */
import { cn } from '@/lib/utils';

defineOptions({ inheritAttrs: false });

const props = defineProps<{ class?: string }>();
</script>

<template>
  <div
    data-slot="sidebar-group"
    data-sidebar="group"
    :class="cn('relative flex w-full min-w-0 flex-col', props.class)"
    v-bind="$attrs"
  >
    <slot />
  </div>
</template>
