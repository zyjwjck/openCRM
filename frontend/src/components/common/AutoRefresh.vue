<script setup lang="ts">
import { onBeforeUnmount, onMounted, watch } from 'vue';

/**
 * AutoRefresh —— 旧版 `common/AutoRefresh.svelte` 的 Vue 版。
 *
 * 旧版用 SvelteKit 的 `invalidateAll()` 重新执行所有 `load` 函数。Vue 版是
 * 纯客户端 SPA，没有服务端 load，因此等价语义是「通知当前页面重新拉取数据」：
 * 本组件按 `interval` 周期触发 `refresh` 事件，由页面负责重新请求。
 *
 * 生命周期与旧版一致：定时器在卸载时必定被清理（旧版曾因未清理旧定时器而
 * 泄漏多个 interval，这里用 onBeforeUnmount 保证只存在一个）。
 *
 * 另外两处行为用于避免后台页面把服务端压垮：
 *   1. 文档不可见（切到别的标签页）时停表，可见时恢复；
 *   2. `:enabled` 变化时真正启停定时器 —— 旧版在打开抽屉时同样会停。
 */
const props = withDefaults(defineProps<{
  interval?: number;
  enabled?: boolean;
}>(), {
  interval: 3000,
  enabled: true,
});

const emit = defineEmits<{ refresh: [] }>();

let timer: ReturnType<typeof setInterval> | null = null;

function stop() {
  if (timer !== null) {
    clearInterval(timer);
    timer = null;
  }
}

function isHidden(): boolean {
  return typeof document !== 'undefined' && document.hidden;
}

function start() {
  stop();
  if (!props.enabled) return;
  if (isHidden()) return;
  timer = setInterval(() => emit('refresh'), props.interval);
}

/** A background tab must not keep polling the API. */
function handleVisibilityChange() {
  if (isHidden()) {
    stop();
    return;
  }
  start();
}

onMounted(() => {
  start();
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }
});

onBeforeUnmount(() => {
  stop();
  if (typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', handleVisibilityChange);
  }
});

// The pages toggle `:enabled` (e.g. while a drawer is open).
watch(
  () => props.enabled,
  (enabled) => {
    if (enabled) start();
    else stop();
  },
);
</script>

<template>
  <!-- 自动刷新组件，无需渲染任何内容（旧版 Svelte 同样只渲染一个注释节点） -->
</template>
