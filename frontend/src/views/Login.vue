<script setup lang="ts">
/**
 * Login —— 旧版 `frontend/src/routes/(no-layout)/login/+page.svelte` 的 Vue 版。
 *
 * 流程与旧版一致：
 *   1. 调用后端 /auth/login/ 拿到 access/refresh token；
 *   2. 从响应或 token 载荷中取 org_id；
 *   3. 没有 org → 跳 /org（组织选择页）；
 *   4. 预加载 /dashboard/ 到 sessionStorage（减少首屏等待）；
 *   5. 跳转到 /。
 *
 * 与旧版的**有意差异**（见 src/lib/known-fixes.ts #1）：
 *   旧版在控制台打印 email / password / token / 错误栈，Vue 版不输出任何
 *   凭据或令牌信息。
 *
 * 旧版通过 /login/session（服务端）写入 httpOnly cookie；Vue 是纯 SPA，
 * 改为把同样的 cookie 名/属性用 document.cookie 写入（见 src/lib/session.ts）。
 */
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ArrowRight } from 'lucide-vue-next';
import { lang, setCurrentLanguage, t } from '@/lib/i18n';
import { LS } from '@/lib/storage-keys';
import { useAuthStore } from '@/stores/auth';
import api from '@/api';
import imgLogo from '@/assets/images/icon.png';

const router = useRouter();
const auth = useAuthStore();

const isLoading = ref(false);
const email = ref('');
const password = ref('');
const error = ref('');

const language = computed(() => lang.value);

function switchLanguage(next: string) {
  setCurrentLanguage(next);
}

async function handleEmailLogin() {
  isLoading.value = true;
  error.value = '';

  try {
    const data = (await api.post('/auth/login/', {
      email: email.value,
      password: password.value,
    })) as Record<string, unknown>;

    // The auth store persists the tokens, the user and the org under the
    // legacy storage keys and mirrors them into the session cookies.
    auth.applySession(data);

    let orgId = (data.current_org as { id?: string } | undefined)?.id ?? null;
    if (!orgId) {
      try {
        const payload = JSON.parse(
          atob(String(data.access_token).split('.')[1]),
        ) as { org_id?: string };
        orgId = payload.org_id ?? null;
      } catch {
        // A malformed token simply means "no org context".
      }
    }

    if (!orgId) {
      await router.push('/org');
      return;
    }

    // Preload the dashboard to reduce the first paint time (legacy parity).
    try {
      const dashboardData = await api.get('/dashboard/');
      sessionStorage.setItem(LS.PRELOADED_DASHBOARD, JSON.stringify(dashboardData));
    } catch {
      // Preloading is best-effort; the dashboard page loads its own data.
    }

    await router.push('/');
  } catch (err) {
    const normalized = normalizeLoginError(err);
    error.value = normalized;
  } finally {
    isLoading.value = false;
  }
}

/** Legacy extracted a readable message from the error object; mirror that. */
function normalizeLoginError(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'object' && err !== null) {
    const e = err as { error?: unknown; detail?: unknown };
    if (typeof e.error === 'string') return e.error;
    if (typeof e.detail === 'string') return e.detail;
    return 'Invalid email or password';
  }
  return 'Invalid email or password';
}
</script>

<template>
  <div class="login-page">
    <!-- Language Switcher (Top Right) -->
    <div class="language-switcher-top">
      <button
        class="language-btn"
        :class="{ active: language === 'en' }"
        type="button"
        @click="switchLanguage('en')"
      >
        EN
      </button>
      <button
        class="language-btn"
        :class="{ active: language === 'zh' }"
        type="button"
        @click="switchLanguage('zh')"
      >
        中文
      </button>
    </div>

    <!-- Main Container -->
    <div class="login-wrapper">
      <!-- Logo -->
      <a href="/" class="logo">
        <img :src="imgLogo" alt="" class="logo-icon" />
        <span class="logo-text">openCRM</span>
      </a>

      <!-- Login Card -->
      <div class="login-card">
        <h1 class="login-title">{{ t('loginToAccount', undefined, language) }}</h1>

        <div class="login-form">
          <div v-if="error" class="error-message">{{ error }}</div>

          <div class="form-group">
            <label for="email">{{ t('email', undefined, language) }}</label>
            <input
              id="email"
              v-model="email"
              type="email"
              required
              :placeholder="t('enterEmail', undefined, language)"
              :disabled="isLoading"
            />
          </div>

          <div class="form-group">
            <label for="password">{{ t('password', undefined, language) }}</label>
            <input
              id="password"
              v-model="password"
              type="password"
              required
              :placeholder="t('enterPassword', undefined, language)"
              :disabled="isLoading"
            />
          </div>

          <button
            type="button"
            class="login-btn"
            :disabled="isLoading"
            @click="handleEmailLogin"
          >
            <template v-if="isLoading">
              <span class="spinner"></span>
              <span>{{ t('signingIn', undefined, language) }}</span>
            </template>
            <template v-else>
              <span>{{ t('signIn', undefined, language) }}</span>
              <ArrowRight :size="16" />
            </template>
          </button>
        </div>
      </div>

      <!-- Help Links -->
      <div class="help-section">
        <p class="help-text">
          {{ t('dontHaveAccount', undefined, language) }}
          <a href="/signup" class="help-link">{{ t('signUpForFree', undefined, language) }}</a>
        </p>
      </div>

      <!-- Footer -->
      <footer class="login-footer">
        <a href="/privacy">{{ t('privacyPolicy', undefined, language) }}</a>
        <span class="dot"></span>
        <a href="/terms">{{ t('termsOfService', undefined, language) }}</a>
        <span class="dot"></span>
        <a href="https://github.com/zyjwjck/openCRM" target="_blank" rel="noopener">GitHub</a>
      </footer>
    </div>
  </div>
</template>

<style>
.login-page {
  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #f5f8fa;
  padding: 2rem;
  position: relative;
}

/* Language Switcher (Top Right) */
.language-switcher-top {
  position: absolute;
  top: 2rem;
  right: 2rem;
  display: flex;
  gap: 0.5rem;
}

.language-btn {
  padding: 0.5rem 1rem;
  border: 1px solid #cbd6e2;
  border-radius: 6px;
  background: #fff;
  color: #33475b;
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s ease;
}

.language-btn:hover {
  background: #f8f9fa;
  border-color: #ff7a59;
}

.language-btn.active {
  background: #33475b;
  color: #fff;
  border-color: #33475b;
}

/* Dark mode support for language switcher */
.dark .language-btn {
  background: #2d2d2d;
  border-color: #404040;
  color: #fff;
}

.dark .language-btn:hover {
  background: #3a3a3a;
  border-color: #ff7a59;
}

.dark .language-btn.active {
  background: #516f90;
  border-color: #516f90;
}

.login-wrapper {
  width: 100%;
  max-width: 400px;
  display: flex;
  flex-direction: column;
  align-items: center;
}

/* Logo */
.logo {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  text-decoration: none;
  margin-bottom: 2rem;
}

.logo-icon {
  width: 40px;
  height: 40px;
  object-fit: contain;
}

.logo-text {
  font-size: 1.5rem;
  font-weight: 700;
  color: #33475b;
  letter-spacing: -0.02em;
}

/* Login Card */
.login-card {
  width: 100%;
  background: #fff;
  border-radius: 8px;
  padding: 2.5rem 2rem;
  box-shadow:
    0 1px 3px rgba(0, 0, 0, 0.08),
    0 4px 12px rgba(0, 0, 0, 0.05);
}

.login-title {
  font-size: 1.5rem;
  font-weight: 600;
  color: #33475b;
  text-align: center;
  margin: 0 0 1.5rem;
  letter-spacing: -0.01em;
}

.spinner {
  width: 18px;
  height: 18px;
  border: 2px solid rgba(255, 255, 255, 0.3);
  border-top-color: #fff;
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

/* Login Form */
.login-form {
  width: 100%;
}

.error-message {
  background: #fee;
  border: 1px solid #fcc;
  color: #c33;
  padding: 0.75rem;
  border-radius: 6px;
  margin-bottom: 1rem;
  font-size: 0.875rem;
}

.form-group {
  margin-bottom: 1rem;
}

.form-group label {
  display: block;
  font-size: 0.875rem;
  font-weight: 500;
  color: #33475b;
  margin-bottom: 0.5rem;
}

.form-group input {
  width: 100%;
  height: 48px;
  padding: 0 1rem;
  border: 1px solid #cbd6e2;
  border-radius: 6px;
  font-size: 1rem;
  transition: border-color 0.15s ease;
}

.form-group input:focus {
  outline: none;
  border-color: #ff7a59;
  box-shadow: 0 0 0 3px rgba(255, 122, 89, 0.1);
}

.form-group input:disabled {
  background: #f8f9fa;
  cursor: not-allowed;
}

.login-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  width: 100%;
  height: 48px;
  background: #33475b;
  border: none;
  border-radius: 6px;
  color: #fff;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease;
}

.login-btn:hover {
  background: #2a3b4c;
}

.login-btn:active {
  background: #233140;
}

.login-btn:disabled {
  background: #7c98b6;
  cursor: not-allowed;
}

.login-btn .spinner {
  border-color: rgba(255, 255, 255, 0.3);
  border-top-color: #fff;
}

/* Help Section */
.help-section {
  margin-top: 1.5rem;
  text-align: center;
}

.help-text {
  font-size: 0.9375rem;
  color: #516f90;
  margin: 0;
}

.help-link {
  color: #ff7a59;
  text-decoration: none;
  font-weight: 500;
}

.help-link:hover {
  text-decoration: underline;
}

/* Footer */
.login-footer {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  margin-top: 2rem;
  flex-wrap: wrap;
}

.login-footer a {
  font-size: 0.8125rem;
  color: #7c98b6;
  text-decoration: none;
  transition: color 0.15s ease;
}

.login-footer a:hover {
  color: #33475b;
}

.dot {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: #cbd6e2;
}

/* Responsive */
@media (max-width: 480px) {
  .login-page {
    padding: 1.5rem;
    align-items: flex-start;
    padding-top: 3rem;
  }

  .login-card {
    padding: 2rem 1.5rem;
  }

  .login-title {
    font-size: 1.375rem;
  }
}

/* Dark mode support */
.dark .login-page {
  background: #1a1a1a;
}

.dark .login-card {
  background: #2d2d2d;
  box-shadow:
    0 1px 3px rgba(0, 0, 0, 0.2),
    0 4px 12px rgba(0, 0, 0, 0.15);
}

.dark .logo-text {
  color: #fff;
}

.dark .login-title {
  color: #fff;
}

.dark .help-text {
  color: #999;
}

.dark .login-footer a {
  color: #888;
}

.dark .login-footer a:hover {
  color: #fff;
}

.dark .dot {
  background: #404040;
}
</style>
