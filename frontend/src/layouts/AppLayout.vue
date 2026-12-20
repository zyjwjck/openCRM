<script setup lang="ts">
/**
 * AppLayout —— 对应旧版 `frontend/src/routes/(app)/+layout.svelte`。
 *
 * 旧版结构：
 *   <AppShell user={data.user} org_name={data.org_name}>
 *     <main class="flex-1 flex flex-col overflow-x-clip px-6 md:px-8">{children}</main>
 *   </AppShell>
 *   <Toaster richColors closeButton position="bottom-right" />
 *
 * 旧版的 `data.user` / `data.org_name` 来自 SvelteKit 服务端 load（由
 * hooks.server.js 解码 JWT 后写入 locals）。Vue 是纯 SPA，没有服务端 hook，
 * 因此这里从 localStorage 里的 access token 解出同样的 JWT claims，
 * 构造出结构一致的 user / org_name 对象。
 */
import { computed, onMounted } from 'vue';
import { RouterView } from 'vue-router';
import AppShell from '@/components/layout/AppShell.vue';
import Toaster from '@/components/ui/sonner/Toaster.vue';
import { decodeJwtPayload } from '@/lib/jwt';
import { LS } from '@/lib/storage-keys';
import { initOrgSettings } from '@/stores/org';
import { useAuthStore } from '@/stores/auth';

const auth = useAuthStore();

const accessToken = computed(() => auth.accessToken);
const payload = computed(() => decodeJwtPayload(accessToken.value));

const user = computed(() => ({
  id: payload.value?.user_id,
  name: payload.value?.user_name || '',
  email: payload.value?.user_email || '',
  profilePhoto: payload.value?.user_profile_pic || '',
}));

const orgName = computed(() => payload.value?.org_name || 'openCRM');

onMounted(() => {
  initOrgSettings(payload.value?.org_settings);
});
</script>

<template>
  <AppShell :user="user" :org_name="orgName">
    <main class="flex-1 flex flex-col overflow-x-clip px-6 md:px-8">
      <RouterView />
    </main>
  </AppShell>
  <Toaster rich-colors close-button position="bottom-right" />
</template>
