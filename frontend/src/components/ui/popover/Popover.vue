<script setup lang="ts">
/**
 * Popover 组件族（reka-ui 版）。
 * class 字符串与旧版 `frontend/src/lib/components/ui/popover/*.svelte` 逐字一致。
 */
import {
  PopoverRoot, PopoverTrigger, PopoverPortal, PopoverContent, PopoverClose,
} from 'reka-ui';
import { cn } from '@/lib/utils';

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  part: 'root' | 'trigger' | 'portal' | 'content' | 'close';
  class?: string;
  sideOffset?: number;
  align?: 'start' | 'center' | 'end';
  asChild?: boolean;
}>();
</script>

<template>
  <PopoverRoot v-if="part === 'root'" v-bind="$attrs"><slot /></PopoverRoot>

  <PopoverTrigger
    v-else-if="part === 'trigger'"
    data-slot="popover-trigger"
    :as-child="props.asChild"
    :class="cn('', props.class)"
    v-bind="$attrs"
  ><slot /></PopoverTrigger>

  <PopoverPortal v-else-if="part === 'portal'" v-bind="$attrs"><slot /></PopoverPortal>

  <PopoverPortal v-else-if="part === 'content'">
    <PopoverContent
      data-slot="popover-content"
      :side-offset="props.sideOffset ?? 4"
      :align="props.align ?? 'center'"
      :class="cn(
        'bg-popover text-popover-foreground data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-end-2 data-[side=right]:slide-in-from-start-2 data-[side=top]:slide-in-from-bottom-2 z-50 w-72 origin-(--bits-popover-content-transform-origin) rounded-md border p-4 shadow-md outline-hidden',
        props.class,
      )"
      v-bind="$attrs"
    ><slot /></PopoverContent>
  </PopoverPortal>

  <PopoverClose v-else-if="part === 'close'" data-slot="popover-close" :class="props.class" v-bind="$attrs"><slot /></PopoverClose>
</template>
