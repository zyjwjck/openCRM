<script setup lang="ts">
/**
 * Sheet 组件族（reka-ui 版，基于 Dialog 原语，与旧版一致）。
 * class 字符串与旧版 `frontend/src/lib/components/ui/sheet/*.svelte` 逐字一致。
 */
import {
  DialogRoot, DialogTrigger, DialogPortal, DialogOverlay, DialogContent,
  DialogTitle, DialogDescription,
} from 'reka-ui';
import { cn } from '@/lib/utils';
import { sheetVariants } from './variants';
import type { SheetSide } from './variants';

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  part: 'root' | 'trigger' | 'portal' | 'overlay' | 'content' | 'header' | 'title' | 'description';
  class?: string;
  side?: SheetSide;
  asChild?: boolean;
  /** 受控展开状态（root 部分）。 */
  open?: boolean;
}>();

const emit = defineEmits<{ (e: 'update:open', value: boolean): void }>();
</script>

<template>
  <DialogRoot
    v-if="part === 'root'"
    :open="props.open"
    @update:open="emit('update:open', $event)"
    v-bind="$attrs"
  ><slot /></DialogRoot>
  <DialogTrigger v-else-if="part === 'trigger'" data-slot="sheet-trigger" :as-child="props.asChild" :class="props.class" v-bind="$attrs"><slot /></DialogTrigger>
  <DialogPortal v-else-if="part === 'portal'" v-bind="$attrs"><slot /></DialogPortal>

  <DialogOverlay
    v-else-if="part === 'overlay'"
    data-slot="sheet-overlay"
    :class="cn(
      'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-0 z-50 bg-black/50',
      props.class,
    )"
    v-bind="$attrs"
  />

  <DialogPortal v-else-if="part === 'content'">
    <DialogOverlay />
    <DialogContent
      data-slot="sheet-content"
      :class="cn(sheetVariants({ side: props.side ?? 'right' }), props.class)"
      v-bind="$attrs"
    ><slot /></DialogContent>
  </DialogPortal>

  <div
    v-else-if="part === 'header'"
    data-slot="sheet-header"
    :class="cn('flex flex-col gap-1.5 p-4', props.class)"
    v-bind="$attrs"
  ><slot /></div>

  <DialogTitle
    v-else-if="part === 'title'"
    data-slot="sheet-title"
    :class="cn('text-foreground font-semibold', props.class)"
    v-bind="$attrs"
  ><slot /></DialogTitle>

  <DialogDescription
    v-else-if="part === 'description'"
    data-slot="sheet-description"
    :class="cn('text-muted-foreground text-sm', props.class)"
    v-bind="$attrs"
  ><slot /></DialogDescription>
</template>
