<script setup lang="ts">
import { cn } from '@/lib/utils';

defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<{ orientation?: 'horizontal' | 'vertical'; dataSlot?: string; class?: string }>(), {
  orientation: 'horizontal', dataSlot: 'separator',
});
</script>

<template>
  <div
    role="separator"
    :data-slot="props.dataSlot"
    :data-orientation="props.orientation"
    :class="cn('bg-border shrink-0 data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-px', props.class)"
    v-bind="$attrs"
  />
</template>
