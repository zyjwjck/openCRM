<script setup lang="ts">
/**
 * Select 组件族（reka-ui 版）。
 *
 * class 字符串与旧版 `frontend/src/lib/components/ui/select/*.svelte` 逐字一致；
 * 其中 `--bits-*` 变量由 `src/lib/bits-compat.css` 映射到 reka-ui 的 `--reka-*`。
 *
 * `position="popper"` 是必须的：reka-ui 的 SelectContent 默认是
 * `item-aligned`（对齐选中项，且不设置任何锚点 CSS 变量），而旧版 bits-ui
 * 始终使用 floating-ui 锚定到触发器，并暴露 `--bits-select-anchor-width`
 * 等变量。设为 `popper` 后 reka 才会走 SelectPopperPosition，锚点变量才会
 * 被设置，别名层才取得到值——否则下拉宽度会退化为 8rem，与旧版不一致。
 */
import {
  SelectRoot, SelectTrigger, SelectPortal, SelectContent, SelectViewport,
  SelectItem, SelectLabel, SelectSeparator, SelectScrollUpButton, SelectScrollDownButton,
} from 'reka-ui';
import { ChevronDown, ChevronUp, Check } from 'lucide-vue-next';
import { cn } from '@/lib/utils';

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  part:
    | 'root' | 'trigger' | 'portal' | 'content' | 'viewport'
    | 'item' | 'label' | 'separator' | 'scroll-up' | 'scroll-down';
  class?: string;
  value?: string | number;
  label?: string;
  size?: 'default' | 'sm';
}>();
</script>

<template>
  <SelectRoot v-if="part === 'root'" v-bind="$attrs"><slot /></SelectRoot>

  <SelectTrigger
    v-else-if="part === 'trigger'"
    data-slot="select-trigger"
    :data-size="props.size ?? 'default'"
    :class="cn(
      `border-input data-[placeholder]:text-muted-foreground [&_svg:not([class*='text-'])]:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:bg-input/30 dark:hover:bg-input/50 flex w-fit items-center justify-between gap-2 rounded-md border bg-transparent px-3 py-2 text-sm whitespace-nowrap shadow-xs transition-[color,box-shadow] outline-none select-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50 data-[size=default]:h-9 data-[size=sm]:h-8 *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-2 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`,
      props.class,
    )"
    v-bind="$attrs"
  >
    <slot />
    <ChevronDown class="size-4 opacity-50" />
  </SelectTrigger>

  <SelectPortal v-else-if="part === 'portal'" v-bind="$attrs"><slot /></SelectPortal>

  <!--
    The legacy bits-ui `Select.Content` always renders through
    `SelectPrimitive.Portal` (body). reka-ui expects the same shape
    (`<SelectPortal><SelectContent>`), but when the content part is rendered
    without a portal reka-ui does two things the legacy never does:
      1. while the dropdown is closed it keeps an empty <div> (its Teleport
         anchor) in the flow. As the last child of a `space-y-*` container it
         turns the trigger into the "not-last" child and adds one gap (16px)
         to the column — /invoices/new was 16px taller because of it;
      2. while the dropdown is open the panel is rendered in place instead of
         in the body, so it can be clipped by the card it lives in.
    The portal below restores the legacy behaviour for both.
  -->
  <template v-else-if="part === 'content'">
    <SelectPortal to="body">
      <SelectContent
        data-slot="select-content"
    :side-offset="4"
    position="popper"
    :class="cn(
      'bg-popover text-popover-foreground data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-end-2 data-[side=right]:slide-in-from-start-2 data-[side=top]:slide-in-from-bottom-2 relative z-50 max-h-(--bits-select-content-available-height) min-w-[8rem] origin-(--bits-select-content-transform-origin) overflow-x-hidden overflow-y-auto rounded-md border shadow-md data-[side=bottom]:translate-y-1 data-[side=left]:-translate-x-1 data-[side=right]:translate-x-1 data-[side=top]:-translate-y-1',
      props.class,
    )"
    v-bind="$attrs"
  >
    <SelectScrollUpButton data-slot="select-scroll-up-button" class="flex cursor-default items-center justify-center py-1">
      <ChevronUp class="size-4" />
    </SelectScrollUpButton>
    <SelectViewport
      class="h-(--bits-select-anchor-height) w-full min-w-(--bits-select-anchor-width) scroll-my-1 p-1"
    >
      <slot />
    </SelectViewport>
    <SelectScrollDownButton data-slot="select-scroll-down-button" class="flex cursor-default items-center justify-center py-1">
      <ChevronDown class="size-4" />
    </SelectScrollDownButton>
  </SelectContent>
    </SelectPortal>
  </template>

  <SelectViewport v-else-if="part === 'viewport'" v-bind="$attrs"><slot /></SelectViewport>

  <SelectItem
    v-else-if="part === 'item'"
    :value="props.value ?? ''"
    data-slot="select-item"
    :class="cn(
      `data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground [&_svg:not([class*='text-'])]:text-muted-foreground relative flex w-full cursor-default items-center gap-2 rounded-sm py-1.5 ps-2 pe-8 text-sm outline-hidden select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 *:[span]:last:flex *:[span]:last:items-center *:[span]:last:gap-2`,
      props.class,
    )"
    v-bind="$attrs"
  >
    <template #default="{ selected }">
      <span class="absolute end-2 flex size-3.5 items-center justify-center">
        <Check v-if="selected" class="size-4" />
      </span>
      <slot :selected="selected">{{ props.label ?? props.value }}</slot>
    </template>
  </SelectItem>

  <div
    v-else-if="part === 'label'"
    data-slot="select-label"
    :class="cn('text-muted-foreground px-2 py-1.5 text-xs', props.class)"
    v-bind="$attrs"
  >
    <slot />
  </div>

  <SelectSeparator
    v-else-if="part === 'separator'"
    data-slot="select-separator"
    :class="cn('bg-border pointer-events-none -mx-1 my-1 h-px', props.class)"
    v-bind="$attrs"
  />

  <SelectScrollUpButton
    v-else-if="part === 'scroll-up'"
    data-slot="select-scroll-up-button"
    :class="cn('flex cursor-default items-center justify-center py-1', props.class)"
    v-bind="$attrs"
  >
    <ChevronUp class="size-4" />
  </SelectScrollUpButton>

  <SelectScrollDownButton
    v-else-if="part === 'scroll-down'"
    data-slot="select-scroll-down-button"
    :class="cn('flex cursor-default items-center justify-center py-1', props.class)"
    v-bind="$attrs"
  >
    <ChevronDown class="size-4" />
  </SelectScrollDownButton>
</template>
