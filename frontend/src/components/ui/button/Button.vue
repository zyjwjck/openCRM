<script setup lang="ts">
import { cn } from '@/lib/utils';
import { buttonVariants } from './variants';
import { computed } from 'vue';
import type { ButtonSize, ButtonVariant } from './variants';

const props = withDefaults(defineProps<{
  variant?: ButtonVariant;
  size?: ButtonSize;
  class?: string;
  href?: string;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
}>(), { variant: 'default', size: 'default', type: 'button', disabled: false });

const classes = computed(() => cn(buttonVariants({ variant: props.variant, size: props.size }), props.class));
</script>

<template>
  <a
    v-if="href"
    data-slot="button"
    :class="classes"
    :href="disabled ? undefined : href"
    :aria-disabled="disabled"
    :role="disabled ? 'link' : undefined"
    :tabindex="disabled ? -1 : undefined"
  >
    <slot />
  </a>
  <button
    v-else
    data-slot="button"
    :class="classes"
    :type="type"
    :disabled="disabled"
  >
    <slot />
  </button>
</template>
