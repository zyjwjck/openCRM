<script setup lang="ts">
/**
 * AppShell —— 与旧版 `frontend/src/lib/components/layout/AppShell.svelte` 一致。
 *
 * 旧版从 cookie `sidebar:state` 恢复侧边栏展开状态（挂载后再应用）。
 */
import { onMounted, ref } from 'vue';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import AppSidebar from './AppSidebar.vue';

const props = defineProps<{
  user?: Record<string, unknown>;
  org_name?: string;
}>();

const defaultOpen = ref(true);

onMounted(() => {
  if (typeof document === 'undefined') return;
  const cookies = document.cookie.split(';');
  const sidebarCookie = cookies.find((c) => c.trim().startsWith('sidebar:state='));
  if (sidebarCookie) {
    defaultOpen.value = sidebarCookie.split('=')[1] === 'true';
  }
});
</script>

<template>
  <SidebarProvider :open="defaultOpen" class="">
    <AppSidebar :user="props.user" :org_name="props.org_name" />
    <SidebarInset class=""><slot /></SidebarInset>
  </SidebarProvider>
</template>
