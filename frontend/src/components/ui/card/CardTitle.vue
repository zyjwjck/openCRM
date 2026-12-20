<script setup lang="ts">
import { cn } from '@/lib/utils';

defineOptions({ inheritAttrs: false });

const props = defineProps<{ class?: string }>();
</script>
<template>
  <div data-slot="card-title" :class="cn('leading-none font-semibold', props.class)" v-bind="$attrs"><slot /></div>
</template>
