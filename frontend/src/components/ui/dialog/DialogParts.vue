<script setup lang="ts">
/**
 * Dialog 组件族（reka-ui 版）。
 * class 字符串与旧版 `frontend/src/lib/components/ui/dialog/*.svelte` 逐字一致。
 */
import {
  DialogRoot, DialogTrigger, DialogPortal, DialogOverlay, DialogContent,
  DialogTitle, DialogDescription, DialogClose,
} from 'reka-ui';
import { X } from 'lucide-vue-next';
import { cn } from '@/lib/utils';

defineOptions({ inheritAttrs: false });

// `withDefaults` is required here: a bare `showCloseButton?: boolean` prop
// defaults to `false` in Vue (boolean casting), whereas the legacy
// dialog-content.svelte defaults it to `true`.
const props = withDefaults(defineProps<{
  part:
    | 'root' | 'trigger' | 'portal' | 'overlay' | 'content'
    | 'header' | 'footer' | 'title' | 'description' | 'close';
  class?: string;
  showCloseButton?: boolean;
  asChild?: boolean;
}>(), {
  showCloseButton: true,
});
</script>

<template>
  <DialogRoot v-if="part === 'root'" v-bind="$attrs"><slot /></DialogRoot>
  <DialogTrigger v-else-if="part === 'trigger'" data-slot="dialog-trigger" :as-child="props.asChild" :class="props.class" v-bind="$attrs"><slot /></DialogTrigger>
  <DialogPortal v-else-if="part === 'portal'" v-bind="$attrs"><slot /></DialogPortal>

  <DialogOverlay
    v-else-if="part === 'overlay'"
    data-slot="dialog-overlay"
    :class="cn(
      'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-0 z-50 bg-black/50',
      props.class,
    )"
    v-bind="$attrs"
  />

  <DialogPortal v-else-if="part === 'content'">
    <DialogOverlay class="" />
    <DialogContent
      data-slot="dialog-content"
      :class="cn(
        'bg-background data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 fixed start-[50%] top-[50%] z-50 grid w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-lg border p-6 shadow-lg duration-200 sm:max-w-lg',
        props.class,
      )"
      v-bind="$attrs"
    >
      <slot />
      <DialogClose
        v-if="props.showCloseButton !== false"
        class="ring-offset-background focus:ring-ring absolute end-4 top-4 rounded-xs opacity-70 transition-opacity hover:opacity-100 focus:ring-2 focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"
      >
        <X />
        <span class="sr-only">Close</span>
      </DialogClose>
    </DialogContent>
  </DialogPortal>

  <div
    v-else-if="part === 'header'"
    data-slot="dialog-header"
    :class="cn('flex flex-col gap-2 text-center sm:text-start', props.class)"
    v-bind="$attrs"
  ><slot /></div>

  <div
    v-else-if="part === 'footer'"
    data-slot="dialog-footer"
    :class="cn('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', props.class)"
    v-bind="$attrs"
  ><slot /></div>

  <DialogTitle
    v-else-if="part === 'title'"
    data-slot="dialog-title"
    :class="cn('text-lg leading-none font-semibold', props.class)"
    v-bind="$attrs"
  ><slot /></DialogTitle>

  <DialogDescription
    v-else-if="part === 'description'"
    data-slot="dialog-description"
    :class="cn('text-muted-foreground text-sm', props.class)"
    v-bind="$attrs"
  ><slot /></DialogDescription>

  <DialogClose v-else-if="part === 'close'" data-slot="dialog-close" :class="props.class" v-bind="$attrs"><slot /></DialogClose>
</template>
