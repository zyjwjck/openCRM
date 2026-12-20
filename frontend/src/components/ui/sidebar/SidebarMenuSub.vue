<script setup lang="ts">
/**
 * Sidebar.MenuSub —— 与旧版 `sidebar-menu-sub.svelte` 逐字一致。
 */
import { cn } from '@/lib/utils';

defineOptions({ inheritAttrs: false });

const props = defineProps<{ class?: string }>();
</script>

<template>
  <ul
    data-slot="sidebar-menu-sub"
    data-sidebar="menu-sub"
    :class="cn(
      'ml-[22px] flex min-w-0 flex-col gap-0.5 border-l-2 border-sidebar-border/40 pl-3.5 py-1',
      'group-data-[collapsible=icon]:hidden',
      props.class,
    )"
    v-bind="$attrs"
  >
    <slot />
  </ul>
</template>
