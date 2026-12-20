<script setup lang="ts">
/**
 * Sidebar.GroupLabel —— 与旧版 `sidebar-group-label.svelte` 逐字一致。
 */
import { cn } from '@/lib/utils';

defineOptions({ inheritAttrs: false });

const props = defineProps<{ class?: string }>();
</script>

<template>
  <div
    data-slot="sidebar-group-label"
    data-sidebar="group-label"
    :class="cn(
      'text-sidebar-foreground/70 ring-sidebar-ring outline-hidden flex h-6 shrink-0 items-center rounded-md px-2 text-xs font-medium transition-[margin,opacity] duration-200 ease-linear focus-visible:ring-2 [&>svg]:size-4 [&>svg]:shrink-0',
      'group-data-[collapsible=icon]:-mt-8 group-data-[collapsible=icon]:opacity-0',
      props.class,
    )"
    v-bind="$attrs"
  >
    <slot />
  </div>
</template>
