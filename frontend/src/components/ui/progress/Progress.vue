<script setup lang="ts">
import { computed } from 'vue';
import { cn } from '@/lib/utils';
import { progressVariants } from './variants';

const props = withDefaults(defineProps<{ value?: number; max?: number; class?: string }>(), { value: 0, max: 100 });
const indicatorStyle = computed(() => ({
  transform: `translateX(-${100 - (100 * (props.value ?? 0)) / (props.max || 1)}%)`,
}));
</script>

<template>
  <div data-slot="progress" :class="cn(progressVariants().root(), props.class)" role="progressbar" :aria-valuenow="value" :aria-valuemax="max">
    <div data-slot="progress-indicator" :class="progressVariants().indicator()" :style="indicatorStyle" />
  </div>
</template>
