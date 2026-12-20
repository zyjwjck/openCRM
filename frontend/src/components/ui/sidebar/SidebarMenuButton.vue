<script setup lang="ts">
/**
 * Sidebar.MenuButton —— 与旧版 `sidebar-menu-button.svelte` 逐字一致。
 *
 * 旧版用 Svelte 的 `child` snippet 渲染自定义元素（`<a>` 等）。Svelte 的对象展开
 * 语义是「后写覆盖先写」，所以 snippet 里显式写的 `class` 会**整体替换**组件计算
 * 出来的变体 class。实测旧版 SSR DOM：
 *   <a href="/agent" class="flex items-center gap-2.5" data-slot="tooltip-trigger" ...>
 * 变体 class（h-8 / p-2 / rounded-md ...）全部丢失。
 *
 * Vue 的 `mergeProps` 会**拼接** class，语义不同，因此这里用 `overrideClass`
 * 显式复刻旧版的「覆盖」行为，保证渲染结果逐字一致。
 */
import { computed } from 'vue';
import Tooltip from '@/components/ui/tooltip/Tooltip.vue';
import { cn } from '@/lib/utils';
import { useSidebar } from './context';
import { sidebarMenuButtonVariants } from './variants';

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  /** 根元素标签，默认 'button'。 */
  as?: string;
  variant?: 'default' | 'outline';
  size?: 'default' | 'sm' | 'lg';
  isActive?: boolean;
  tooltipContent?: string;
  tooltipContentProps?: Record<string, unknown>;
  class?: string;
  /** 整体替换计算出的 class（复刻旧版 child snippet 的覆盖语义）。 */
  overrideClass?: string;
}>();

const { state, isMobile } = useSidebar();

const finalClass = computed(() =>
  props.overrideClass !== undefined
    ? props.overrideClass
    : cn(sidebarMenuButtonVariants({ variant: props.variant, size: props.size }), props.class),
);

/** 旧版：仅在侧边栏收起（且非移动端）时才显示提示气泡。 */
const tooltipHidden = computed(() => state.value !== 'collapsed' || isMobile.value);
</script>

<template>
  <Tooltip v-if="props.tooltipContent" part="root" no-provider>
    <Tooltip part="trigger" as-child>
      <component
        :is="props.as ?? 'button'"
        data-slot="tooltip-trigger"
        data-sidebar="menu-button"
        :data-size="props.size ?? 'default'"
        :data-active="props.isActive ?? false"
        data-tooltip-trigger=""
        data-delay-duration="0"
        type="button"
        tabindex="0"
        :class="finalClass"
        v-bind="$attrs"
      ><slot /></component>
    </Tooltip>
    <Tooltip
      part="content"
      side="right"
      align="center"
      :hidden="tooltipHidden"
      v-bind="props.tooltipContentProps ?? {}"
    >
      <slot name="tooltip">{{ props.tooltipContent }}</slot>
    </Tooltip>
  </Tooltip>

  <component
    v-else
    :is="props.as ?? 'button'"
    data-slot="sidebar-menu-button"
    data-sidebar="menu-button"
    :data-size="props.size ?? 'default'"
    :data-active="props.isActive ?? false"
    :class="finalClass"
    v-bind="$attrs"
  ><slot /></component>
</template>
