<script setup lang="ts">
/**
 * Sidebar.Footer —— 与旧版 `sidebar-footer.svelte` 逐字一致。
 */
import { cn } from '@/lib/utils';

defineOptions({ inheritAttrs: false });

const props = defineProps<{ class?: string }>();
</script>

<template>
  <div
    data-slot="sidebar-footer"
    data-sidebar="footer"
    :class="cn('flex flex-col gap-2 p-2', props.class)"
    v-bind="$attrs"
  >
    <slot />
  </div>
</template>
