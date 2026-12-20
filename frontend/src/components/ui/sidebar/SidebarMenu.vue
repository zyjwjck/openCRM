<script setup lang="ts">
/**
 * Sidebar.Menu —— 与旧版 `sidebar-menu.svelte` 逐字一致。
 */
import { cn } from '@/lib/utils';

defineOptions({ inheritAttrs: false });

const props = defineProps<{ class?: string }>();
</script>

<template>
  <ul
    data-slot="sidebar-menu"
    data-sidebar="menu"
    :class="cn('flex w-full min-w-0 flex-col gap-1', props.class)"
    v-bind="$attrs"
  >
    <slot />
  </ul>
</template>
