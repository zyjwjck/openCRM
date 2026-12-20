<script setup lang="ts">
/**
 * Sidebar.Content —— 与旧版 `sidebar-content.svelte` 逐字一致。
 */
import { cn } from '@/lib/utils';

defineOptions({ inheritAttrs: false });

const props = defineProps<{ class?: string }>();
</script>

<template>
  <div
    data-slot="sidebar-content"
    data-sidebar="content"
    :class="cn(
      'flex min-h-0 flex-1 flex-col gap-2 overflow-auto group-data-[collapsible=icon]:overflow-hidden',
      props.class,
    )"
    v-bind="$attrs"
  >
    <slot />
  </div>
</template>
