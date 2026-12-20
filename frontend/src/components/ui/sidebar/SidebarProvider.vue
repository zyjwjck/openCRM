<script setup lang="ts">
/**
 * Sidebar.Provider —— 与旧版 `sidebar-provider.svelte` 逐字一致。
 *
 * 旧版把 `Tooltip.Provider delayDuration={0}` 放在这里，因此侧边栏内的提示气泡
 * 零延迟出现。Vue 侧同样在 Provider 层提供 reka 的 TooltipProvider。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { TooltipProvider } from 'reka-ui';
import { cn } from '@/lib/utils';
import {
  SIDEBAR_COOKIE_MAX_AGE,
  SIDEBAR_COOKIE_NAME,
  SIDEBAR_WIDTH,
  SIDEBAR_WIDTH_ICON,
} from './constants';
import { provideSidebar } from './context';

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  open?: boolean;
  class?: string;
  style?: string;
}>();

const emit = defineEmits<{ (e: 'update:open', value: boolean): void }>();

const open = ref(props.open ?? true);

watch(
  () => props.open,
  (value) => {
    if (typeof value === 'boolean') open.value = value;
  },
);

const sidebar = provideSidebar({
  open,
  setOpen: (value: boolean) => {
    open.value = value;
    emit('update:open', value);
    // 旧版把状态写进 cookie，跨会话保持。
    if (typeof document !== 'undefined') {
      document.cookie = `${SIDEBAR_COOKIE_NAME}=${value}; path=/; max-age=${SIDEBAR_COOKIE_MAX_AGE}`;
    }
  },
});

function onKeydown(e: KeyboardEvent) {
  sidebar.handleShortcutKeydown(e);
}

onMounted(() => window.addEventListener('keydown', onKeydown));
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown));

const wrapperStyle = computed(
  () => `--sidebar-width: ${SIDEBAR_WIDTH}; --sidebar-width-icon: ${SIDEBAR_WIDTH_ICON}; ${props.style ?? ''}`,
);
</script>

<template>
  <TooltipProvider :delay-duration="0">
    <div
      data-slot="sidebar-wrapper"
      :style="wrapperStyle"
      :class="cn(
        'group/sidebar-wrapper has-data-[variant=inset]:bg-sidebar flex min-h-svh w-full',
        props.class,
      )"
      v-bind="$attrs"
    >
      <slot />
    </div>
  </TooltipProvider>
</template>
