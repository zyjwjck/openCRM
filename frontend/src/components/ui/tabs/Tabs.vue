<script setup lang="ts">
/**
 * Tabs 组件族（reka-ui 版）。
 * class 字符串与旧版 `frontend/src/lib/components/ui/tabs/*.svelte` 逐字一致。
 */
import { computed } from 'vue';
import { TabsRoot, TabsList, TabsTrigger, TabsContent, injectTabsRootContext } from 'reka-ui';
import { cn } from '@/lib/utils';

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  part: 'root' | 'list' | 'trigger' | 'content';
  class?: string;
  value?: string;
}>();

/**
 * The legacy bits-ui `Tabs.Content` keeps the inactive panel in the DOM and
 * only hides it (`hidden` + data-state="inactive"). reka-ui unmounts the
 * inactive panel by default, which breaks the DOM contract: on /users the
 * teams tab contributed 25 `[data-slot]` elements that the Vue version lost.
 *
 * `forceMount` keeps the panel mounted; the `hidden` attribute is bound from
 * the root context (the authoritative active value) so the inactive panel
 * stays invisible exactly like the legacy one.
 */
let rootContext: any = null;
try {
  rootContext = injectTabsRootContext();
} catch {
  rootContext = null;
}
const isActive = computed(() => rootContext?.modelValue?.value === props.value);
</script>

<template>
  <TabsRoot
    v-if="part === 'root'"
    data-slot="tabs"
    :class="cn('flex flex-col gap-2', props.class)"
    v-bind="$attrs"
  ><slot /></TabsRoot>

  <TabsList
    v-else-if="part === 'list'"
    data-slot="tabs-list"
    :class="cn(
      'bg-muted text-muted-foreground inline-flex h-9 w-fit items-center justify-center rounded-lg p-[3px]',
      props.class,
    )"
    v-bind="$attrs"
  ><slot /></TabsList>

  <TabsTrigger
    v-else-if="part === 'trigger'"
    data-slot="tabs-trigger"
    :value="props.value ?? ''"
    :class="cn(
      `data-[state=active]:bg-background dark:data-[state=active]:text-foreground focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:outline-ring dark:data-[state=active]:border-input dark:data-[state=active]:bg-input/30 text-foreground dark:text-muted-foreground inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap transition-[color,box-shadow] focus-visible:ring-[3px] focus-visible:outline-1 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:shadow-sm [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`,
      props.class,
    )"
    v-bind="$attrs"
  ><slot /></TabsTrigger>

  <TabsContent
    v-else-if="part === 'content'"
    force-mount
    data-slot="tabs-content"
    :value="props.value ?? ''"
    :hidden="!isActive"
    :class="cn('flex-1 outline-none', props.class)"
    v-bind="$attrs"
  ><slot /></TabsContent>
</template>
