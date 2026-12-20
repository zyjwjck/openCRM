<script setup lang="ts">
/**
 * Toaster（vue-sonner）。
 *
 * 与旧版 `frontend/src/lib/components/ui/sonner/sonner.svelte` 的差异（有意为之，
 * 已记入 src/lib/known-fixes.ts）：
 *   旧版 `theme={mode.current}` 取自 mode-watcher，而旧项目从未挂载 `<ModeWatcher/>`，
 *   mode-watcher 的 darkClassNames/lightClassNames 为空数组，它只读
 *   `prefers-color-scheme` 而完全不管应用自己的 `theme`（localStorage 'theme'）设置。
 *   结果：用户显式选择 dark 而系统为 light 时，页面是暗的、Toast 却是亮的。
 *   Vue 版改为传入「应用实际生效的主题」，使 Toast 与页面保持一致。
 *   当 theme='system'（默认值）时两者行为完全相同，不产生视觉偏差。
 */
import { Toaster as Sonner } from 'vue-sonner';
import { computed } from 'vue';
import { resolvedTheme } from '@/lib/i18n';

defineOptions({ inheritAttrs: false });

defineProps<{ class?: string }>();

const toasterTheme = computed<'light' | 'dark'>(() => resolvedTheme.value);
</script>

<template>
  <Sonner
    :theme="toasterTheme"
    class="toaster group"
    style="--normal-bg: var(--color-popover); --normal-text: var(--color-popover-foreground); --normal-border: var(--color-border);"
    v-bind="$attrs"
  />
</template>
