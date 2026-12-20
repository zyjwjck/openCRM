<script setup lang="ts">
/**
 * AlertDialog 组件族（reka-ui 版）。
 * class 字符串与旧版 `frontend/src/lib/components/ui/alert-dialog/*.svelte` 逐字一致。
 */
import {
  AlertDialogRoot, AlertDialogTrigger, AlertDialogPortal, AlertDialogOverlay,
  AlertDialogContent, AlertDialogTitle, AlertDialogDescription,
  AlertDialogAction, AlertDialogCancel,
} from 'reka-ui';
import { cn } from '@/lib/utils';
import { buttonVariants } from '@/components/ui/button/variants';

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  part:
    | 'root' | 'trigger' | 'portal' | 'overlay' | 'content'
    | 'header' | 'footer' | 'title' | 'description' | 'action' | 'cancel';
  class?: string;
  asChild?: boolean;
}>();
</script>

<template>
  <AlertDialogRoot v-if="part === 'root'" v-bind="$attrs"><slot /></AlertDialogRoot>
  <AlertDialogTrigger v-else-if="part === 'trigger'" data-slot="alert-dialog-trigger" :as-child="props.asChild" :class="props.class" v-bind="$attrs"><slot /></AlertDialogTrigger>
  <AlertDialogPortal v-else-if="part === 'portal'" v-bind="$attrs"><slot /></AlertDialogPortal>

  <AlertDialogOverlay
    v-else-if="part === 'overlay'"
    data-slot="alert-dialog-overlay"
    :class="cn(
      'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-0 z-50 bg-black/50',
      props.class,
    )"
    v-bind="$attrs"
  />

  <AlertDialogPortal v-else-if="part === 'content'">
    <AlertDialogOverlay />
    <AlertDialogContent
      data-slot="alert-dialog-content"
      :class="cn(
        'bg-background data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 fixed top-[50%] left-[50%] z-50 grid w-full max-w-lg translate-x-[-50%] translate-y-[-50%] gap-4 rounded-lg border p-6 shadow-lg duration-200',
        props.class,
      )"
      v-bind="$attrs"
    ><slot /></AlertDialogContent>
  </AlertDialogPortal>

  <div
    v-else-if="part === 'header'"
    data-slot="alert-dialog-header"
    :class="cn('flex flex-col gap-2 text-center sm:text-left', props.class)"
    v-bind="$attrs"
  ><slot /></div>

  <div
    v-else-if="part === 'footer'"
    data-slot="alert-dialog-footer"
    :class="cn('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', props.class)"
    v-bind="$attrs"
  ><slot /></div>

  <AlertDialogTitle
    v-else-if="part === 'title'"
    data-slot="alert-dialog-title"
    :class="cn('text-lg font-semibold', props.class)"
    v-bind="$attrs"
  ><slot /></AlertDialogTitle>

  <AlertDialogDescription
    v-else-if="part === 'description'"
    data-slot="alert-dialog-description"
    :class="cn('text-muted-foreground text-sm', props.class)"
    v-bind="$attrs"
  ><slot /></AlertDialogDescription>

  <AlertDialogAction
    v-else-if="part === 'action'"
    data-slot="alert-dialog-action"
    :class="cn(buttonVariants(), props.class)"
    v-bind="$attrs"
  ><slot /></AlertDialogAction>

  <AlertDialogCancel
    v-else-if="part === 'cancel'"
    data-slot="alert-dialog-cancel"
    :class="cn(buttonVariants({ variant: 'outline' }), props.class)"
    v-bind="$attrs"
  ><slot /></AlertDialogCancel>
</template>
