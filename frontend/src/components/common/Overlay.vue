<script setup lang="ts">
/** Overlay —— 旧版 `common/Overlay.svelte` 的 Vue 版（class 字符串逐字一致）。 */
withDefaults(defineProps<{
  open?: boolean;
  onClose?: () => void;
}>(), {
  open: false,
  onClose: () => undefined,
});
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 bg-black/50 backdrop-blur-sm z-9999"
    tabindex="-1"
    role="dialog"
    aria-modal="true"
    @click="onClose"
    @keydown.esc="onClose"
  >
  </div>
</template>
