<script setup lang="ts">
import { cn } from '@/lib/utils';
import { computed } from 'vue';

const props = withDefaults(defineProps<{
  type?: string;
  modelValue?: string | number;
  class?: string;
  dataSlot?: string;
}>(), { type: 'text', dataSlot: 'input', class: '' });
const emit = defineEmits<{ 'update:modelValue': [value: string | number] }>();

const fileClasses = cn(
  'selection:bg-primary dark:bg-input/30 selection:text-primary-foreground border-input ring-offset-background placeholder:text-muted-foreground flex h-9 w-full min-w-0 rounded-md border bg-transparent px-3 pt-1.5 text-sm font-medium shadow-xs transition-[color,box-shadow] outline-none disabled:cursor-not-allowed disabled:opacity-50',
  'focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]',
  'aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive',
);
const inputClasses = computed(() => cn(
  'border-input bg-background selection:bg-primary dark:bg-input/30 selection:text-primary-foreground ring-offset-background placeholder:text-muted-foreground flex h-9 w-full min-w-0 rounded-md border px-3 py-1 text-base shadow-xs transition-[color,box-shadow] outline-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm',
  'focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]',
  'aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive',
  props.class,
));
</script>

<template>
  <input
    v-if="type === 'file'"
    :data-slot="dataSlot"
    :class="cn(fileClasses, props.class)"
    type="file"
    v-bind="$attrs"
    @change="emit('update:modelValue', ($event.target as HTMLInputElement).value)"
  />
  <input
    v-else
    :data-slot="dataSlot"
    :class="inputClasses"
    :type="type"
    :value="modelValue"
    v-bind="$attrs"
    @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)"
  />
</template>
