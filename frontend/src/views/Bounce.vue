<script setup lang="ts">
/**
 * Bounce —— 旧版 `frontend/src/routes/(no-layout)/bounce/+page.svelte`。
 *
 * 旧版在 onMount 里跳到 /org（setTimeout 默认 0ms，即下一宏任务）。
 * Vue 版用 onMounted + setTimeout(0) 复刻同样的时序。
 */
import { onMounted } from 'vue';

onMounted(() => {
  setTimeout(() => {
    window.location.href = '/org';
  });
});
</script>

<template><div></div></template>
