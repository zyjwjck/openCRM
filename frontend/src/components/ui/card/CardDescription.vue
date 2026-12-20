<script setup lang="ts">
import { cn } from '@/lib/utils';

defineOptions({ inheritAttrs: false });

const props = defineProps<{ class?: string }>();
</script>
<template>
  <p data-slot="card-description" :class="cn('text-muted-foreground text-sm', props.class)" v-bind="$attrs"><slot /></p>
</template>
