<script setup lang="ts">
/**
 * Tooltip 组件族（reka-ui 版）。
 * class 字符串与旧版 `frontend/src/lib/components/ui/tooltip/*.svelte` 逐字一致。
 * 箭头沿用旧版的 div 实现（bits-ui Arrow 的自定义 child snippet），
 * 通过 reka 的 TooltipArrow + asChild 保留其定位能力。
 */
import {
  TooltipRoot, TooltipProvider, TooltipTrigger, TooltipPortal, TooltipContent, TooltipArrow,
} from 'reka-ui';
import { cn } from '@/lib/utils';

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  part: 'root' | 'provider' | 'trigger' | 'portal' | 'content';
  class?: string;
  arrowClasses?: string;
  sideOffset?: number;
  side?: 'top' | 'right' | 'bottom' | 'left';
  /**
   * 是否隐式包一层 TooltipProvider。默认包裹（reka-ui 要求祖先 Provider）。
   * 若外层已经提供 Provider（例如 SidebarProvider 的 delayDuration=0），
   * 应传 no-provider，否则会覆盖外层的延迟配置。
   *
   * 注意：Vue 的 Boolean prop 缺省值是 false（不是 undefined），
   * 因此这里用 noProvider 而不是 provide —— 语义为「禁用隐式 Provider」。
   */
  noProvider?: boolean;
}>();
</script>

<template>
  <TooltipProvider v-if="part === 'provider'" v-bind="$attrs"><slot /></TooltipProvider>
  <!--
    reka-ui requires a TooltipProvider ancestor (bits-ui did not), so the root
    part provides one implicitly. The Provider only owns shared delay/close
    behaviour — it has no visual effect, so wrapping it here keeps every
    tooltip pixel-identical to the legacy rendering.
  -->
  <TooltipProvider v-else-if="part === 'root' && !props.noProvider">
    <TooltipRoot v-bind="$attrs"><slot /></TooltipRoot>
  </TooltipProvider>
  <TooltipRoot v-else-if="part === 'root'">
    <TooltipRoot v-bind="$attrs"><slot /></TooltipRoot>
  </TooltipRoot>

  <TooltipTrigger
    v-else-if="part === 'trigger'"
    data-slot="tooltip-trigger"
    :class="props.class" v-bind="$attrs"
  ><slot /></TooltipTrigger>

  <TooltipPortal v-else-if="part === 'portal'" v-bind="$attrs"><slot /></TooltipPortal>

  <TooltipPortal v-else-if="part === 'content'">
    <TooltipContent
      data-slot="tooltip-content"
      :side-offset="props.sideOffset ?? 0"
      :side="props.side ?? 'top'"
      :class="cn(
        'bg-primary text-primary-foreground animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-end-2 data-[side=right]:slide-in-from-start-2 data-[side=top]:slide-in-from-bottom-2 z-50 w-fit origin-(--bits-tooltip-content-transform-origin) rounded-md px-3 py-1.5 text-xs text-balance',
        props.class,
      )"
      v-bind="$attrs"
    >
      <slot />
      <TooltipArrow as-child>
        <div
          :class="cn(
            'bg-primary z-50 size-2.5 rotate-45 rounded-[2px]',
            'data-[side=top]:translate-x-1/2 data-[side=top]:translate-y-[calc(-50%_+_2px)]',
            'data-[side=bottom]:-translate-x-1/2 data-[side=bottom]:translate-y-[calc(-50%_+_1px)]',
            'data-[side=right]:translate-x-[calc(50%_+_2px)] data-[side=right]:translate-y-1/2',
            'data-[side=left]:-translate-y-[calc(50%_-_3px)]',
            props.arrowClasses,
          )"
        ></div>
      </TooltipArrow>
    </TooltipContent>
  </TooltipPortal>
</template>
