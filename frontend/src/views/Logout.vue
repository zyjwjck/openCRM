<script setup lang="ts">
/**
 * Logout —— 旧版 `frontend/src/routes/(no-layout)/logout/+page.server.js`。
 *
 * 旧版在服务端清除 jwt_access / jwt_refresh / org / oauth_state /
 * oauth_code_verifier 五个 cookie，然后 303 跳到 /login。
 * Vue 是纯 SPA，改为用同样的 cookie 名清除（document.cookie 无法删
 * httpOnly，但旧版的 httpOnly cookie 由服务端清除；这里至少清掉可写的部分），
 * 同时清理 localStorage 里的认证键，然后跳到 /login。
 */
import { onMounted } from 'vue';
import { clearAuthData } from '@/api';
import { clearSessionCookies } from '@/lib/session';

onMounted(() => {
  clearAuthData();
  clearSessionCookies();
  window.location.href = '/login';
});
</script>

<template><div></div></template>
