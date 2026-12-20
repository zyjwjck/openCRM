<script setup lang="ts">
/**
 * Modal —— 旧版 `common/Modal.svelte` 的 Vue 版。
 *
 * 注意：旧版用的是**硬编码内联样式**（白底黑字 `white` / `black` / `#eaeaea`），
 * 并非主题感知。这里逐字保留，包括 z-index 10000 与这些硬编码颜色——把它
 * "顺手改成主题色"反而会造成与旧版的视觉偏差。
 */
withDefaults(defineProps<{
  open?: boolean;
  onClose?: () => void;
  title?: string;
}>(), {
  open: false,
  onClose: () => undefined,
  title: '',
});
</script>

<template>
  <div
    v-if="open"
    style="position: fixed; inset: 0; z-index: 10000; display: flex; align-items: center; justify-content: center; padding: 20px;"
    @click="onClose"
  >
    <div style="position: fixed; inset: 0; background: rgba(0, 0, 0, 0.5);"></div>
    <div style="background: white; color: black; border-radius: 8px; box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15); max-width: 600px; width: 100%; max-height: 80vh; overflow-y: auto; position: relative; z-index: 1;">
      <div style="padding: 20px; border-bottom: 1px solid #eaeaea; display: flex; justify-content: space-between; align-items: center;">
        <h3 style="margin: 0; font-size: 18px; font-weight: 600;">{{ title }}</h3>
        <button
          style="background: none; border: none; cursor: pointer; padding: 8px; border-radius: 4px; display: flex; align-items: center; justify-content: center; color: black;"
          aria-label="Close"
          @click="onClose"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>
      <div style="padding: 20px;" @click.stop>
        <slot />
      </div>
    </div>
  </div>
</template>
