<script setup lang="ts">
/**
 * Collapsible 组件族（reka-ui 版）。
 * 旧版 collapsible/*.svelte 没有 class，仅提供 data-slot，样式由全局 CSS 或
 * 外部 class 决定，此处保持一致。
 */
import { CollapsibleRoot, CollapsibleTrigger, CollapsibleContent } from 'reka-ui';

defineOptions({ inheritAttrs: false });

const props = defineProps<{ part: 'root' | 'trigger' | 'content'; class?: string }>();
</script>

<template>
  <CollapsibleRoot v-if="part === 'root'" data-slot="collapsible" v-bind="$attrs"><slot /></CollapsibleRoot>
  <CollapsibleTrigger v-else-if="part === 'trigger'" data-slot="collapsible-trigger" :class="props.class" v-bind="$attrs"><slot /></CollapsibleTrigger>
  <CollapsibleContent v-else-if="part === 'content'" data-slot="collapsible-content" :class="props.class" v-bind="$attrs"><slot /></CollapsibleContent>
</template>
