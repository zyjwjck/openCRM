<script setup lang="ts">
/**
 * TaskCalendar —— Vue port of
 * `frontend/src/routes/(app)/tasks/calendar/+page.svelte` + `+page.server.js`.
 *
 * 旧版在服务端 `throw redirect(302, '/tasks')` —— 日历视图已经合并进任务列表页，
 * 这个路由只为了兼容书签/旧链接。SPA 没有服务端 redirect，这里用
 * `router.replace('/tasks')` 复刻同样的语义（302 是「替换当前历史记录」，
 * 所以用 replace 而不是 push）。
 */
import { onMounted } from 'vue';
import { useRouter } from 'vue-router';

const router = useRouter();

onMounted(() => {
  void router.replace('/tasks');
});
</script>

<template>
  <!-- 旧版服务端 302 之前不会渲染到这里；保留同样的文案作为兜底。 -->
  <p class="text-muted-foreground p-4">Redirecting to tasks...</p>
</template>
