<script setup lang="ts">
/**
 * Org selection —— 旧版 `frontend/src/routes/(no-layout)/org/+page.svelte`。
 *
 * 旧版由服务端 load 取 /auth/me/ 的 organizations 列表，选择后 POST
 * /auth/switch-org/ 换发带组织上下文的 token，再跳 /。
 * Vue 是纯 SPA，改为在客户端调用同样的两个端点（auth store 的 me() /
 * switchOrg() 已封装）。
 */
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { Building2, ChevronRight, LogOut, Plus, Shield, Users } from 'lucide-vue-next';
import { t } from '@/lib/i18n';
import { setPageMeta } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';
import imgLogo from '@/assets/images/icon.png';

interface Org {
  id: string;
  name: string;
  logo?: string | null;
  role?: string;
}

const router = useRouter();
const auth = useAuthStore();

const orgs = ref<Org[]>([]);
const loading = ref(false);
const selectedOrgId = ref<string | null>(null);

onMounted(async () => {
  setPageMeta(`${t('selectOrganization')} | openCRM`);
  try {
    const me = (await auth.me()) as { organizations?: Org[] };
    orgs.value = Array.isArray(me?.organizations)
      ? me.organizations.map((o) => ({
          id: o.id,
          name: o.name,
          logo: o.logo ?? null,
          role: o.role || 'USER',
        }))
      : [];
  } catch {
    // Legacy returned an empty list on failure so the user can create an org.
    orgs.value = [];
  }
});

async function selectOrg(org: Org) {
  loading.value = true;
  selectedOrgId.value = org.id;
  try {
    await auth.switchOrg(org.id);
    await router.push('/');
  } catch {
    loading.value = false;
    selectedOrgId.value = null;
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
          href="/logout"
          class="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)]"
        >
          <LogOut class="h-4 w-4" />
          <span class="hidden sm:inline">{{ t('signOut') }}</span>
        </a>
      </div>
    </header>

    <!-- Main Content -->
    <main class="flex flex-1 items-start justify-center px-6 py-12">
      <div class="w-full max-w-2xl">
        <!-- Page Header -->
        <div class="mb-8 text-center">
          <h1 class="text-2xl font-bold text-[var(--text-primary)]">{{ t('selectAnOrganization') }}</h1>
          <p class="mt-2 text-[var(--text-secondary)]">
            {{ t('chooseWhichOrganizationYouWouldLikeToWorkIn') }}
          </p>
        </div>

        <!-- Organizations List -->
        <div v-if="orgs.length > 0" class="space-y-3">
          <div v-for="org in orgs" :key="org.id">
            <!--
              The legacy page submits a SvelteKit form action (`?/selectOrg`) with
              hidden org_id / org_name fields. Vue keeps the same markup and
              performs the switch-org request itself.
            -->
            <form method="POST" @submit.prevent="selectOrg(org)">
              <input type="hidden" name="org_id" :value="org.id" />
              <input type="hidden" name="org_name" :value="org.name" />
              <button
                type="submit"
                :disabled="loading"
                class="group w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-default)] p-5 text-left shadow-sm transition-all hover:border-[var(--border-strong)] hover:shadow-md focus:ring-2 focus:ring-[var(--color-primary-default)] focus:ring-offset-2 focus:outline-none disabled:opacity-60"
              >
                <div class="flex items-center gap-4">
                  <!-- Org Icon -->
                  <div
                    class="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-[var(--color-primary-light)] text-[var(--color-primary-default)] transition-colors group-hover:bg-[var(--color-primary-default)]/20"
                  >
                    <Building2 class="h-6 w-6" />
                  </div>

                  <!-- Org Info -->
                  <div class="min-w-0 flex-1">
                    <h3 class="truncate font-semibold text-[var(--text-primary)]">{{ org.name }}</h3>
                    <div class="mt-1 flex items-center gap-3 text-sm text-[var(--text-secondary)]">
                      <span class="inline-flex items-center gap-1 capitalize">
                        <Users class="h-3.5 w-3.5" />
                        {{ org.role?.toLowerCase() || 'Member' }}
                      </span>
                    </div>
                  </div>

                  <!-- Arrow / Loading -->
                  <div class="shrink-0">
                    <div
                      v-if="loading && selectedOrgId === org.id"
                      class="h-5 w-5 animate-spin rounded-full border-2 border-[var(--border-default)] border-t-[var(--color-primary-default)]"
                    ></div>
                    <ChevronRight
                      v-else
                      class="h-5 w-5 text-[var(--text-tertiary)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--text-secondary)]"
                    />
                  </div>
                </div>
              </button>
            </form>
          </div>

          <!-- Create New Org Link -->
          <div class="mt-6">
            <a
              href="/org/new"
              class="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[var(--border-default)] bg-[var(--surface-sunken)] px-5 py-4 text-sm font-medium text-[var(--text-secondary)] transition-all hover:border-[var(--color-primary-default)] hover:bg-[var(--color-primary-light)] hover:text-[var(--color-primary-default)]"
            >
              <Plus class="h-4 w-4" />
              {{ t('createNewOrganization') }}
            </a>
          </div>
        </div>

        <!-- Empty State -->
        <div
          v-else
          class="rounded-xl border border-[var(--border-default)] bg-[var(--surface-default)] p-12 text-center shadow-sm"
        >
          <div
            class="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-[var(--surface-sunken)]"
          >
            <Building2 class="h-8 w-8 text-[var(--text-tertiary)]" />
          </div>
          <h3 class="text-lg font-semibold text-[var(--text-primary)]">{{ t('noOrganizationsYet') }}</h3>
          <p class="mt-2 text-[var(--text-secondary)]">
            {{ t('createYourFirstOrganizationToGetStartedWithOpenCRM') }}
          </p>
          <a
            href="/org/new"
            class="mt-6 inline-flex items-center gap-2 rounded-lg bg-[var(--color-primary-default)] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-primary-dark)]"
          >
            <Plus class="h-4 w-4" />
            {{ t('createOrganization') }}
          </a>
        </div>

        <!-- Trust Signal -->
        <div class="mt-8 flex items-center justify-center gap-2 text-sm text-[var(--text-secondary)]">
          <Shield class="h-4 w-4" />
          <span>{{ t('yourDataStaysPrivateAndSecure') }}</span>
        </div>
      </div>
    </main>
  </div>
</template>
