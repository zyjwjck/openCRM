<script setup lang="ts">
/**
 * SettingsOrganization —— Vue port of
 * `frontend/src/routes/(app)/settings/organization/+page.svelte` + `+page.server.js`.
 *
 * 旧版的 `load()` 在服务端执行（GET /org/settings/），表单用 `?/update` action
 * 提交（PATCH /org/settings/）。Vue 是纯 SPA：`load()` 翻成组件内的 `loadData()`，
 * form action 翻成直接调用 api —— payload、字段名、toast 文案保持逐字一致。
 *
 * 旧版把后端的 `website` 映射成前端的 `domain`（UI 里叫「公司域名」），这里保留。
 */
import { computed, onMounted, ref, watch } from 'vue';
import { toast } from 'vue-sonner';
import {
  Building2,
  Globe,
  Banknote,
  Sparkles,
  Check,
  MapPin,
  Hash,
  FileText,
  Loader2
} from 'lucide-vue-next';
import PageHeader from '@/components/layout/PageHeader.vue';
import Button from '@/components/ui/button/Button.vue';
import Input from '@/components/ui/input/Input.vue';
import Label from '@/components/ui/label/Label.vue';
import api, { normalizeError } from '@/api';
import { CURRENCY_CODES } from '@/lib/constants/filters';
import { createLoadTracker } from '@/lib/loading';
import { t, lang } from '@/lib/i18n';
import { setPageMeta } from '@/lib/utils';

/** i18n 包装：旧版 `const t = i18n.t`，这里用响应式 lang 保持同样的语言切换行为。 */
const tr = (key: string, params?: Record<string, string | number>) => t(key, params, lang.value);

// Currency options for select
const currencyOptions = CURRENCY_CODES.filter((c) => c.value);

// Country options with flag emojis
const countryOptions = [
  { value: '', label: 'Select Country', flag: '' },
  { value: 'US', label: 'United States', flag: '🇺🇸' },
  { value: 'GB', label: 'United Kingdom', flag: '🇬🇧' },
  { value: 'CA', label: 'Canada', flag: '🇨🇦' },
  { value: 'AU', label: 'Australia', flag: '🇦🇺' },
  { value: 'DE', label: 'Germany', flag: '🇩🇪' },
  { value: 'FR', label: 'France', flag: '🇫🇷' },
  { value: 'IN', label: 'India', flag: '🇮🇳' },
  { value: 'JP', label: 'Japan', flag: '🇯🇵' },
  { value: 'SG', label: 'Singapore', flag: '🇸🇬' },
  { value: 'AE', label: 'United Arab Emirates', flag: '🇦🇪' },
  { value: 'BR', label: 'Brazil', flag: '🇧🇷' },
  { value: 'MX', label: 'Mexico', flag: '🇲🇽' },
  { value: 'CH', label: 'Switzerland', flag: '🇨🇭' },
  { value: 'NL', label: 'Netherlands', flag: '🇳🇱' },
  { value: 'ES', label: 'Spain', flag: '🇪🇸' },
  { value: 'IT', label: 'Italy', flag: '🇮🇹' }
];

// Form state
const settings = ref<Record<string, any>>({});
const formName = ref('');
const formDomain = ref('');
const formDescription = ref('');
const formCurrency = ref('USD');
const formCountry = ref('');

/**
 * 首屏加载标记：数据到达前为 true（后台刷新不再清空）。
 * 旧版这里是 SSR，页面带着数据一起返回。
 */
const isLoading = ref(true);
const loadTracker = createLoadTracker();

/** 旧版的 `isLoading`：表单提交中（按钮转圈）。 */
const isSubmitting = ref(false);

// Update form state when settings change
watch(
  settings,
  (value) => {
    formName.value = value.name || '';
    formDomain.value = value.domain || '';
    formDescription.value = value.description || '';
    formCurrency.value = value.default_currency || 'USD';
    formCountry.value = value.default_country || '';
  },
  { immediate: true, deep: true }
);

// Get current country flag
const currentCountryFlag = computed(
  () => countryOptions.find((c) => c.value === formCountry.value)?.flag || ''
);

// Get currency symbol
const currencySymbol = computed(() => {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: formCurrency.value
    }).format(0).replace(/[\d.,\s]/g, '');
  } catch {
    return '$';
  }
});

// Generate initials from org name
const orgInitials = computed(
  () =>
    formName.value
      .split(' ')
      .map((word) => word[0])
      .join('')
      .toUpperCase()
      .slice(0, 2) || 'OR'
);

// Currency preview (legacy inline Intl.NumberFormat calls in the markup)
const currencyPreviewValue = computed(() => {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: formCurrency.value,
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    }).format(125000);
  } catch {
    return '';
  }
});

const currencySampleValue = computed(() => {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: formCurrency.value
    }).format(12345.67);
  } catch {
    return '';
  }
});

/** Legacy `new Date().toLocaleDateString('en-US', {...})` — evaluated on each render. */
function formatToday(): string {
  return new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
}

// ---------------------------------------------------------------------------
// Legacy server load(), reproduced client-side
// ---------------------------------------------------------------------------

async function loadData() {
  loadTracker.begin();
  try {
    const response: any = await api.get('/org/settings/');
    settings.value = {
      ...response,
      // Map backend `website` → frontend `domain` (UI calls it company domain)
      domain: response.website || response.domain || ''
    };
    isLoading.value = false;
    loadTracker.end(true);
  } catch (err) {
    console.error('Failed to load org settings:', err);
    toast.error(tr('unexpectedError'));
    isLoading.value = false;
    loadTracker.end(false);
  }
}

onMounted(() => {
  void loadData();
});

/**
 * Legacy `?/update` action — exact same payload as the SvelteKit action.
 */
async function handleSubmit() {
  if (isSubmitting.value) return;
  isSubmitting.value = true;
  try {
    const data = {
      name: formName.value,
      website: formDomain.value || null,
      description: formDescription.value || null,
      default_currency: formCurrency.value,
      default_country: formCountry.value || null
    };
    await api.patch('/org/settings/', data);
    toast.success(tr('organizationSettingsUpdated'));
    await loadData();
  } catch (err) {
    console.error('Failed to update org settings:', err);
    toast.error(normalizeError(err));
  } finally {
    isSubmitting.value = false;
  }
}

// <svelte:head><title> equivalent, kept reactive to the UI language.
watch(() => tr('organizationSettings'), (title) => setPageMeta(`${title} - openCRM`), { immediate: true });
</script>

<template>
  <PageHeader :title="tr('organizationSettings')" :subtitle="tr('manageYourOrganizationPreferences')">
    <template #actions>
      <Button type="submit" form="org-settings-form" :disabled="isSubmitting || isLoading" class="gap-2">
        <Loader2 v-if="isSubmitting" class="h-4 w-4 animate-spin" />
        <Check v-else class="h-4 w-4" />
        {{ isSubmitting ? tr('saving') : tr('saveChanges') }}
      </Button>
    </template>
  </PageHeader>

  <div class="flex-1 py-4 md:py-6 lg:py-8">
    <form
      id="org-settings-form"
      class="mx-auto max-w-4xl space-y-8"
      @submit.prevent="handleSubmit"
    >
      <!-- Hero Section: Organization Identity -->
      <section class="section-reveal">
        <div class="gradient-border overflow-hidden">
          <div class="relative p-8 md:p-10">
            <!-- Background decoration -->
            <div class="pointer-events-none absolute inset-0 overflow-hidden">
              <div class="absolute -right-20 -top-20 h-64 w-64 rounded-full bg-gradient-to-br from-[var(--accent-primary)] to-transparent opacity-10 blur-3xl"></div>
              <div class="absolute -bottom-32 -left-32 h-80 w-80 rounded-full bg-gradient-to-tr from-[var(--accent-secondary)] to-transparent opacity-10 blur-3xl"></div>
            </div>

            <div class="relative flex flex-col gap-8 md:flex-row md:items-start">
              <!-- Organization Avatar -->
              <div class="flex flex-col items-center gap-4">
                <div class="relative">
                  <!-- Animated ring -->
                  <div class="pulse-ring absolute -inset-2 rounded-3xl bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary)] opacity-30"></div>

                  <!-- Avatar container -->
                  <div class="org-avatar relative flex h-28 w-28 items-center justify-center rounded-2xl bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary)] shadow-2xl">
                    <span class="text-3xl font-bold text-white">{{ orgInitials }}</span>
                  </div>
                </div>
              </div>

              <!-- Organization Details -->
              <div class="flex-1 space-y-6">
                <div class="space-y-1">
                  <div class="text-muted-foreground mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wider">
                    <Building2 class="h-3.5 w-3.5" />
                    {{ tr('organizationIdentity') }}
                  </div>
                </div>

                <div class="grid gap-5 md:grid-cols-2">
                  <!-- Organization Name -->
                  <div class="space-y-2">
                    <Label for="name" class="text-muted-foreground flex items-center gap-2 text-sm">
                      <Hash class="h-3.5 w-3.5" />
                      {{ tr('organizationName') }}
                    </Label>
                    <div class="input-glow rounded-lg transition-shadow duration-300">
                      <Input
                        id="name"
                        name="name"
                        type="text"
                        :model-value="formName"
                        @update:model-value="(value: string | number) => (formName = String(value))"
                        :placeholder="tr('organizationNamePlaceholder')"
                        class="h-11 border-[var(--border-default)] bg-[var(--bg-subtle)] text-base transition-colors focus:border-[var(--accent-primary)] focus:bg-transparent"
                      />
                    </div>
                  </div>

                  <!-- Domain -->
                  <div class="space-y-2">
                    <Label for="domain" class="text-muted-foreground flex items-center gap-2 text-sm">
                      <Globe class="h-3.5 w-3.5" />
                      {{ tr('companyDomain') }}
                    </Label>
                    <div class="input-glow rounded-lg transition-shadow duration-300">
                      <div class="relative flex items-center">
                        <div class="pointer-events-none absolute left-3 flex items-center">
                          <Globe class="text-muted-foreground h-4 w-4" />
                        </div>
                        <Input
                          id="domain"
                          name="domain"
                          type="text"
                          :model-value="formDomain"
                          @update:model-value="(value: string | number) => (formDomain = String(value))"
                          :placeholder="tr('companyDomainPlaceholder')"
                          class="h-11 border-[var(--border-default)] bg-[var(--bg-subtle)] pl-10 text-base transition-colors focus:border-[var(--accent-primary)] focus:bg-transparent"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Description -->
                <div class="space-y-2">
                  <Label for="description" class="text-muted-foreground flex items-center gap-2 text-sm">
                    <FileText class="h-3.5 w-3.5" />
                    {{ tr('aboutYourOrganization') }}
                  </Label>
                  <div class="input-glow rounded-lg transition-shadow duration-300">
                    <textarea
                      id="description"
                      name="description"
                      rows="3"
                      :value="formDescription"
                      @input="(event: Event) => (formDescription = (event.target as HTMLTextAreaElement).value)"
                      :placeholder="tr('aboutYourOrganizationPlaceholder')"
                      class="border-input bg-[var(--bg-subtle)] ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring flex min-h-[100px] w-full resize-none rounded-lg border px-4 py-3 text-base transition-colors focus:border-[var(--accent-primary)] focus:bg-transparent focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                    ></textarea>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Locale & Currency Section -->
      <section class="section-reveal delay-1">
        <div class="gradient-border overflow-hidden">
          <div class="relative p-8 md:p-10">
            <!-- Background decoration -->
            <div class="pointer-events-none absolute inset-0 overflow-hidden">
              <div class="absolute -left-20 top-10 h-48 w-48 rounded-full bg-gradient-to-br from-[var(--status-success)] to-transparent opacity-10 blur-3xl"></div>
            </div>

            <div class="relative space-y-8">
              <!-- Section Header -->
              <div class="flex items-center justify-between">
                <div class="space-y-1">
                  <div class="text-muted-foreground mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wider">
                    <Globe class="h-3.5 w-3.5" />
                    {{ tr('regionalSettings') }}
                  </div>
                  <h3 class="text-lg font-semibold">{{ tr('currencyAndLocale') }}</h3>
                  <p class="text-muted-foreground text-sm">{{ tr('configureDefaultCurrencyAndRegionalPreferences') }}</p>
                </div>
              </div>

              <div class="grid gap-6 lg:grid-cols-2">
                <!-- Currency Selection -->
                <div class="space-y-3">
                  <Label for="default_currency" class="text-muted-foreground flex items-center gap-2 text-sm">
                    <Banknote class="h-3.5 w-3.5" />
                    {{ tr('defaultCurrency') }}
                  </Label>
                  <div class="input-glow rounded-lg transition-shadow duration-300">
                    <div class="relative">
                      <select
                        id="default_currency"
                        name="default_currency"
                        :value="formCurrency"
                        @change="(event: Event) => (formCurrency = (event.target as HTMLSelectElement).value)"
                        class="custom-select border-input bg-[var(--bg-subtle)] h-12 w-full cursor-pointer rounded-lg border px-4 text-base transition-colors focus:border-[var(--accent-primary)] focus:bg-transparent focus:ring-2 focus:ring-[var(--accent-primary-subtle)] focus:outline-none"
                      >
                        <option v-for="currency in currencyOptions" :key="currency.value" :value="currency.value">
                          {{ currency.label }}
                        </option>
                      </select>
                    </div>
                  </div>
                  <p class="text-muted-foreground text-xs">
                    {{ tr('appliedToOpportunitiesInvoicesAndFinancialReports') }}
                  </p>
                </div>

                <!-- Country Selection -->
                <div class="space-y-3">
                  <Label for="default_country" class="text-muted-foreground flex items-center gap-2 text-sm">
                    <MapPin class="h-3.5 w-3.5" />
                    {{ tr('defaultCountry') }}
                  </Label>
                  <div class="input-glow rounded-lg transition-shadow duration-300">
                    <div class="relative">
                      <select
                        id="default_country"
                        name="default_country"
                        :value="formCountry"
                        @change="(event: Event) => (formCountry = (event.target as HTMLSelectElement).value)"
                        class="custom-select border-input bg-[var(--bg-subtle)] h-12 w-full cursor-pointer rounded-lg border px-4 text-base transition-colors focus:border-[var(--accent-primary)] focus:bg-transparent focus:ring-2 focus:ring-[var(--accent-primary-subtle)] focus:outline-none"
                      >
                        <option v-for="country in countryOptions" :key="country.value" :value="country.value">
                          {{ country.flag }} {{ country.label }}
                        </option>
                      </select>
                    </div>
                  </div>
                  <p class="text-muted-foreground text-xs">
                    {{ tr('usedForAddressesDateFormatsAndLocaleSettings') }}
                  </p>
                </div>
              </div>

              <!-- Currency Preview -->
              <div v-if="formCurrency" class="relative overflow-hidden rounded-xl bg-gradient-to-br from-[var(--bg-subtle)] to-[var(--bg-muted)] p-6">
                <div class="shimmer absolute inset-0"></div>
                <div class="relative">
                  <div class="mb-3 flex items-center gap-2">
                    <Sparkles class="h-4 w-4 text-[var(--accent-secondary)]" />
                    <span class="text-muted-foreground text-sm font-medium">{{ tr('currencyPreview') }}</span>
                  </div>
                  <div class="flex items-baseline gap-3">
                    <span class="text-gradient text-4xl font-bold tracking-tight md:text-5xl">
                      {{ currencyPreviewValue }}
                    </span>
                    <span class="text-muted-foreground text-lg">
                      {{ currentCountryFlag }}
                    </span>
                  </div>
                  <div class="text-muted-foreground mt-2 text-sm">
                    {{ tr('sample') }}: {{ currencySampleValue }}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Quick Stats Footer -->
      <section class="section-reveal delay-2">
        <div class="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4">
          <div class="flex items-center gap-6">
            <div class="flex items-center gap-2">
              <div class="h-2 w-2 rounded-full bg-[var(--status-success)]"></div>
              <span class="text-muted-foreground text-sm">{{ tr('settingsSynced') }}</span>
            </div>
            <div class="text-muted-foreground text-sm">
              {{ tr('lastUpdated') }}: {{ formatToday() }}
            </div>
          </div>
          <Button
            type="submit"
            :disabled="isSubmitting || isLoading"
            size="lg"
            class="gap-2 bg-gradient-to-r from-[var(--accent-primary)] to-[var(--stage-qualified)] text-white shadow-lg shadow-[var(--accent-primary)]/25 transition-all hover:shadow-xl hover:shadow-[var(--accent-primary)]/30"
          >
            <Loader2 v-if="isSubmitting" class="h-4 w-4 animate-spin" />
            <Check v-else class="h-4 w-4" />
            {{ isSubmitting ? tr('saving') : tr('saveAllChanges') }}
          </Button>
        </div>
      </section>
    </form>
  </div>
</template>

<style scoped>
  /* Custom animations */
  @keyframes float {
    0%, 100% { transform: translateY(0) rotate(0deg); }
    50% { transform: translateY(-8px) rotate(2deg); }
  }

  @keyframes pulse-ring {
    0% { transform: scale(0.95); opacity: 0.5; }
    50% { transform: scale(1.05); opacity: 0.3; }
    100% { transform: scale(0.95); opacity: 0.5; }
  }

  @keyframes shimmer-slide {
    0% { transform: translateX(-100%); }
    100% { transform: translateX(100%); }
  }

  .org-avatar {
    animation: float 6s ease-in-out infinite;
  }

  .pulse-ring {
    animation: pulse-ring 3s ease-in-out infinite;
  }

  .shimmer::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(90deg, transparent, rgba(255,255,255,0.1), transparent);
    animation: shimmer-slide 3s ease-in-out infinite;
  }

  /* Custom select styling */
  .custom-select {
    appearance: none;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%2394a3b8' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
    background-repeat: no-repeat;
    background-position: right 12px center;
    padding-right: 40px;
  }

  /* Gradient border effect */
  .gradient-border {
    position: relative;
    background: var(--card);
    border-radius: var(--radius-xl);
  }

  .gradient-border::before {
    content: '';
    position: absolute;
    inset: 0;
    padding: 1px;
    border-radius: inherit;
    background: linear-gradient(135deg, var(--accent-primary), transparent 50%, var(--accent-secondary));
    -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
    mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
    -webkit-mask-composite: xor;
    mask-composite: exclude;
    opacity: 0.5;
    transition: opacity 0.3s ease;
    pointer-events: none;
  }

  .gradient-border:hover::before {
    opacity: 1;
  }

  /* Input focus glow */
  .input-glow:focus-within {
    box-shadow: 0 0 0 2px var(--accent-primary-subtle), 0 0 20px -5px var(--accent-primary);
  }

  /* Section reveal animation */
  .section-reveal {
    opacity: 0;
    transform: translateY(20px);
    animation: reveal 0.6s ease forwards;
  }

  @keyframes reveal {
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  .delay-1 { animation-delay: 0.1s; }
  .delay-2 { animation-delay: 0.2s; }
</style>
