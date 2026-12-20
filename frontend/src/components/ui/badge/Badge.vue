<script setup lang="ts">
import { cn } from '@/lib/utils';
import { computed } from 'vue';
import { badgeVariants } from './variants';
import type { BadgeVariant } from './variants';

const props = withDefaults(defineProps<{ variant?: BadgeVariant; class?: string; href?: string }>(), { variant: 'default' });
const classes = computed(() => cn(badgeVariants({ variant: props.variant }), props.class));
</script>

<template>
  <a v-if="href" data-slot="badge" :href="href" :class="classes"><slot /></a>
  <span v-else data-slot="badge" :class="classes"><slot /></span>
</template>
