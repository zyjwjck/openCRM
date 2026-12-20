<script setup lang="ts">
/**
 * Sidebar.MenuSubItem —— 与旧版 `sidebar-menu-sub-item.svelte` 逐字一致。
 */
import { cn } from '@/lib/utils';

defineOptions({ inheritAttrs: false });

const props = defineProps<{ class?: string }>();
</script>

<template>
  <li
    data-slot="sidebar-menu-sub-item"
    data-sidebar="menu-sub-item"
    :class="cn('group/menu-sub-item relative', props.class)"
    v-bind="$attrs"
  >
    <slot />
  </li>
</template>
