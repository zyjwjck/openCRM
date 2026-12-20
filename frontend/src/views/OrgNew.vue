<script setup lang="ts">
/**
 * Org create —— 旧版 `frontend/src/routes/(no-layout)/org/new/+page.svelte`。
 *
 * 旧版通过 SvelteKit form action 在服务端 POST /api/org/，成功后 1.5 秒跳回
 * /org。Vue 是纯 SPA，改为在客户端调用同一个端点。
 *
 * 与旧版的**有意差异**（见 src/lib/known-fixes.ts #2）：
 *   旧版在 L24 与 L87 调用 t() 却没有 import，运行时抛 "t is not defined"。
 *   Vue 版正确导入 t。
 */
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { AlertCircle, ArrowLeft, Building2, Check, Sparkles } from 'lucide-vue-next';
import api from '@/api';
import { t } from '@/lib/i18n';
import imgLogo from '@/assets/images/icon.png';

const router = useRouter();

const orgName = ref('');
const isSubmitting = ref(false);
const errorMessage = ref('');
const created = ref(false);

onMounted(() => {
  document.title = `${t('createOrganization')} | openCRM`;
});

async function submit() {
  const name = orgName.value.trim();
  if (!name || isSubmitting.value) return;

  isSubmitting.value = true;
  errorMessage.value = '';

  try {
    await api.post('/org/', { name });
    created.value = true;
    // Legacy showed the success state for 1.5s before redirecting to /org.
    setTimeout(() => {
      router.push('/org');
    }, 1500);
  } catch (err) {
    const data = (err as { response?: { status?: number; data?: Record<string, unknown> } }).response;
    if (data?.status === 400) {
      const nameErrors = data.data?.name;
      errorMessage.value = Array.isArray(nameErrors)
        ? String(nameErrors[0])
        : typeof data.data?.error === 'string'
          ? (data.data.error as string)
          : 'Organization with this name may already exist';
    } else {
      errorMessage.value = 'An unexpected error occurred while creating the organization.';
    }
  } finally {
    isSubmitting.value = false;
  }
}
</script>

<template>
  <div class="flex min-h-screen flex-col bg-[var(--surface-sunken)]">
    <!-- Header -->
    <header class="border-b border-[var(--border-default)] bg-[var(--surface-default)]">
      <div class="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
        <div class="flex items-center gap-3">
          <img :src="imgLogo" alt="openCRM" class="h-8 w-auto" />
          <span class="text-lg font-semibold text-[var(--text-primary)]">openCRM</span>
        </div>
        <a
          href="/org"
          class="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft class="h-4 w-4" />
          <span>Back</span>
        </a>
      </div>
    </header>

    <!-- Main Content -->
    <main class="flex flex-1 items-start justify-center px-6 py-12">
      <div class="w-full max-w-md">
        <!-- Page Header -->
        <div class="mb-8 text-center">
          <div
            class="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-primary-light)]"
          >
            <Sparkles class="h-6 w-6 text-[var(--color-primary-default)]" />
          </div>
          <h1 class="text-2xl font-bold text-[var(--text-primary)]">Create organization</h1>
          <p class="mt-2 text-[var(--text-secondary)]">Set up a new workspace for your team</p>
        </div>

        <!-- Form Card -->
        <div class="rounded-xl border border-[var(--border-default)] bg-[var(--surface-default)] p-6 shadow-sm">
          <form action="/org/new" method="POST" class="space-y-5" @submit.prevent="submit">
            <!-- Organization Name Field -->
            <div class="space-y-2">
              <label for="org_name" class="block text-sm font-medium text-[var(--text-secondary)]">
                Organization name
              </label>
              <input
                id="org_name"
                v-model="orgName"
                type="text"
                name="org_name"
                required
                :disabled="isSubmitting || created"
                class="w-full rounded-lg border border-[var(--border-default)] px-4 py-2.5 text-[var(--text-primary)] placeholder-[var(--text-tertiary)] transition-colors focus:border-[var(--color-primary-default)] focus:ring-2 focus:ring-[var(--color-primary-default)]/20 focus:outline-none disabled:bg-[var(--surface-sunken)] disabled:text-[var(--text-secondary)]"
                placeholder="e.g. Acme Inc."
              />
              <p class="text-xs text-[var(--text-secondary)]">{{ t('workspaceNameHint') }}</p>
            </div>

            <!-- Error Message -->
            <div
              v-if="errorMessage"
              class="flex items-start gap-3 rounded-lg border border-[var(--color-negative-default)]/20 bg-[var(--color-negative-light)] p-4"
            >
              <AlertCircle class="h-5 w-5 shrink-0 text-[var(--color-negative-default)]" />
              <div>
                <p class="text-sm font-medium text-[var(--color-negative-default)]">
                  Unable to create organization
                </p>
                <p class="mt-1 text-sm text-[var(--color-negative-default)]/80">{{ errorMessage }}</p>
              </div>
            </div>

            <!-- Success Message -->
            <div
              v-if="created"
              class="flex items-start gap-3 rounded-lg border border-[var(--color-success-default)]/20 bg-[var(--color-success-light)] p-4"
            >
              <Check class="h-5 w-5 shrink-0 text-[var(--color-success-default)]" />
              <div>
                <p class="text-sm font-medium text-[var(--color-success-default)]">
                  Organization created!
                </p>
                <p class="mt-1 text-sm text-[var(--color-success-default)]/80">
                  Redirecting to your organizations...
                </p>
              </div>
            </div>

            <!-- Submit Button -->
            <button
              type="submit"
              :disabled="isSubmitting || created"
              class="flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--color-primary-default)] px-4 py-2.5 font-medium text-white transition-colors hover:bg-[var(--color-primary-dark)] focus:ring-2 focus:ring-[var(--color-primary-default)] focus:ring-offset-2 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
            >
              <template v-if="isSubmitting">
                <div
                  class="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white"
                ></div>
                <span>Creating...</span>
              </template>
              <template v-else-if="created">
                <Check class="h-4 w-4" />
                <span>Created!</span>
              </template>
              <template v-else>
                <Building2 class="h-4 w-4" />
                <span>Create organization</span>
              </template>
            </button>
          </form>
        </div>

        <!-- Help Text -->
        <p class="mt-6 text-center text-sm text-[var(--text-secondary)]">
          You can invite team members after creating your organization
        </p>
      </div>
    </main>
  </div>
</template>
