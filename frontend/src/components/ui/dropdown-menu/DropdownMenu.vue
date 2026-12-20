<script setup lang="ts">
/**
 * DropdownMenu 组件族（reka-ui 版）。
 *
 * class 字符串与旧版 `frontend/src/lib/components/ui/dropdown-menu/*.svelte`
 * 逐字一致；`--bits-*` 变量由 `src/lib/bits-compat.css` 映射。
 */
import {
  DropdownMenuRoot, DropdownMenuTrigger, DropdownMenuPortal, DropdownMenuContent,
  DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuGroup,
  DropdownMenuCheckboxItem, DropdownMenuSub, DropdownMenuSubTrigger, DropdownMenuSubContent,
  DropdownMenuRadioGroup, DropdownMenuRadioItem,
} from 'reka-ui';
import { Check, Minus } from 'lucide-vue-next';
import { cn } from '@/lib/utils';

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  part:
    | 'root' | 'trigger' | 'portal' | 'content' | 'item' | 'label' | 'separator'
    | 'group' | 'checkbox-item' | 'sub' | 'sub-trigger' | 'sub-content'
    | 'radio-group' | 'radio-item';
  class?: string;
  inset?: boolean;
  variant?: 'default' | 'destructive';
  value?: string | number;
  asChild?: boolean;
  /**
   * Legacy `bits-ui` CheckboxItem exposes `checked` (+ `onCheckedChange`);
   * reka-ui uses `modelValue` (+ `update:modelValue`). The prop is kept
   * here so callers keep the legacy contract, and it is translated to
   * reka-ui's `modelValue` in the `checkbox-item` branch below.
   */
  checked?: boolean | 'indeterminate';
}>();

const emit = defineEmits<{
  'update:checked': [value: boolean | 'indeterminate'];
}>();
</script>

<template>
  <DropdownMenuRoot v-if="part === 'root'" v-bind="$attrs"><slot /></DropdownMenuRoot>
  <DropdownMenuTrigger v-else-if="part === 'trigger'" data-slot="dropdown-menu-trigger" :as-child="props.asChild" :class="props.class" v-bind="$attrs"><slot /></DropdownMenuTrigger>
  <DropdownMenuPortal v-else-if="part === 'portal'" v-bind="$attrs"><slot /></DropdownMenuPortal>

  <DropdownMenuContent
    v-else-if="part === 'content'"
    data-slot="dropdown-menu-content"
    :side-offset="4"
    :class="cn(
      'bg-popover text-popover-foreground data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-end-2 data-[side=right]:slide-in-from-start-2 data-[side=top]:slide-in-from-bottom-2 z-50 max-h-(--bits-dropdown-menu-content-available-height) min-w-[8rem] origin-(--bits-dropdown-menu-content-transform-origin) overflow-x-hidden overflow-y-auto rounded-md border p-1 shadow-md outline-none',
      props.class,
    )"
    v-bind="$attrs"
  ><slot /></DropdownMenuContent>

  <DropdownMenuItem
    v-else-if="part === 'item'"
    data-slot="dropdown-menu-item"
    :data-inset="props.inset"
    :data-variant="props.variant ?? 'default'"
    :class="cn(
      `data-highlighted:bg-accent data-highlighted:text-accent-foreground data-[variant=destructive]:text-destructive data-[variant=destructive]:data-highlighted:bg-destructive/10 dark:data-[variant=destructive]:data-highlighted:bg-destructive/20 data-[variant=destructive]:data-highlighted:text-destructive data-[variant=destructive]:*:[svg]:!text-destructive [&_svg:not([class*='text-'])]:text-muted-foreground relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[inset]:ps-8 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`,
      props.class,
    )"
    v-bind="$attrs"
  ><slot /></DropdownMenuItem>

  <div
    v-else-if="part === 'label'"
    data-slot="dropdown-menu-label"
    :data-inset="props.inset"
    :class="cn('px-2 py-1.5 text-sm font-semibold data-[inset]:ps-8', props.class)"
    v-bind="$attrs"
  ><slot /></div>

  <DropdownMenuSeparator
    v-else-if="part === 'separator'"
    data-slot="dropdown-menu-separator"
    :class="cn('bg-border -mx-1 my-1 h-px', props.class)"
    v-bind="$attrs"
  />

  <DropdownMenuGroup
    v-else-if="part === 'group'"
    data-slot="dropdown-menu-group"
    :class="props.class"
    v-bind="$attrs"
  ><slot /></DropdownMenuGroup>

  <DropdownMenuCheckboxItem
    v-else-if="part === 'checkbox-item'"
    data-slot="dropdown-menu-checkbox-item"
    :model-value="props.checked"
    @update:model-value="(value: boolean | 'indeterminate') => emit('update:checked', value)"
    :class="cn(
      `focus:bg-accent focus:text-accent-foreground relative flex cursor-default items-center gap-2 rounded-sm py-1.5 ps-8 pe-2 text-sm outline-hidden select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`,
      props.class,
    )"
    v-bind="$attrs"
  >
    <template #default="{ checked }">
      <span class="pointer-events-none absolute start-2 flex size-3.5 items-center justify-center">
        <Minus v-if="checked === 'indeterminate'" class="size-4" />
        <Check v-else :class="cn('size-4', checked !== true && 'text-transparent')" />
      </span>
      <slot :checked="checked" :indeterminate="checked === 'indeterminate'" />
    </template>
  </DropdownMenuCheckboxItem>

  <DropdownMenuSub v-else-if="part === 'sub'" :class="props.class" v-bind="$attrs"><slot /></DropdownMenuSub>
  <DropdownMenuSubTrigger v-else-if="part === 'sub-trigger'" data-slot="dropdown-menu-sub-trigger" :class="props.class" v-bind="$attrs"><slot /></DropdownMenuSubTrigger>
  <DropdownMenuSubContent v-else-if="part === 'sub-content'" data-slot="dropdown-menu-sub-content" :class="props.class" v-bind="$attrs"><slot /></DropdownMenuSubContent>
  <DropdownMenuRadioGroup v-else-if="part === 'radio-group'" data-slot="dropdown-menu-radio-group" :class="props.class" v-bind="$attrs"><slot /></DropdownMenuRadioGroup>
  <DropdownMenuRadioItem
    v-else-if="part === 'radio-item'"
    data-slot="dropdown-menu-radio-item"
    :value="props.value ?? ''"
    :class="props.class" v-bind="$attrs"
  ><slot /></DropdownMenuRadioItem>
</template>
