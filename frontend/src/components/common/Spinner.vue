<script setup lang="ts">
/** Spinner —— 旧版 `common/Spinner.svelte` 的 Vue 版。 */
const props = withDefaults(defineProps<{ size?: 'sm' | 'md' | 'lg' }>(), { size: 'md' });

const sizeClasses = {
  sm: 'w-4 h-4',
  md: 'w-8 h-8',
  lg: 'w-12 h-12',
};
</script>

<template>
  <div :class="`${sizeClasses[props.size]} border-4 border-primary/20 border-t-primary rounded-full animate-spin`"></div>
</template>
