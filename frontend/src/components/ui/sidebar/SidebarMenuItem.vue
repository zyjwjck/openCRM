<script setup lang="ts">
/**
 * Sidebar.MenuItem —— 与旧版 `sidebar-menu-item.svelte` 逐字一致。
 */
import { cn } from '@/lib/utils';

defineOptions({ inheritAttrs: false });

const props = defineProps<{ class?: string }>();
</script>

<template>
  <li
    data-slot="sidebar-menu-item"
    data-sidebar="menu-item"
    :class="cn('group/menu-item relative', props.class)"
    v-bind="$attrs"
  >
    <slot />
  </li>
</template>
