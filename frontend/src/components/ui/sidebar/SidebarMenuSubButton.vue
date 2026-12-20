<script setup lang="ts">
/**
 * Sidebar.MenuSubButton —— 与旧版 `sidebar-menu-sub-button.svelte` 逐字一致。
 *
 * 旧版用 `<a>` 作为默认根元素；这里保持一致。
 */
import { cn } from '@/lib/utils';

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  class?: string;
  size?: 'sm' | 'md';
  isActive?: boolean;
}>();
</script>

<template>
  <a
    data-slot="sidebar-menu-sub-button"
    data-sidebar="menu-sub-button"
    :data-size="props.size ?? 'md'"
    :data-active="props.isActive ?? false"
    :class="cn(
      'text-sidebar-foreground/70 ring-sidebar-ring hover:bg-sidebar-accent hover:text-sidebar-foreground active:bg-sidebar-accent active:text-sidebar-foreground [&>svg]:text-sidebar-foreground/60 outline-hidden flex h-7 min-w-0 items-center gap-2.5 overflow-hidden rounded-md px-2 text-[12px] font-medium transition-all duration-150 focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 [&>span:last-child]:truncate [&>svg]:size-3.5 [&>svg]:shrink-0',
      'data-[active=true]:bg-[#fff1ee] data-[active=true]:text-[#ff5c35] dark:data-[active=true]:bg-[#ff7a59]/10 dark:data-[active=true]:text-[#ff7a59]',
      props.size === 'sm' && 'text-[11px] h-6',
      props.size === 'md' && 'text-[12px]',
      'group-data-[collapsible=icon]:hidden',
      props.class,
    )"
    v-bind="$attrs"
  >
    <slot />
  </a>
</template>
