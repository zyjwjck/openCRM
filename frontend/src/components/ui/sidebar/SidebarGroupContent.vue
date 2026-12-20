<script setup lang="ts">
/**
 * Sidebar.GroupContent —— 与旧版 `sidebar-group-content.svelte` 逐字一致。
 */
import { cn } from '@/lib/utils';

defineOptions({ inheritAttrs: false });

const props = defineProps<{ class?: string }>();
</script>

<template>
  <div
    data-slot="sidebar-group-content"
    data-sidebar="group-content"
    :class="cn('w-full text-sm', props.class)"
    v-bind="$attrs"
  >
    <slot />
  </div>
</template>
