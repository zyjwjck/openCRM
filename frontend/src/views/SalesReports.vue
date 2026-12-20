<script setup lang="ts">
/**
 * Sales Reports —— 旧版
 * `frontend/src/routes/(app)/salesReports/+page.svelte` + `+page.server.js`
 * 的 Vue 版。
 *
 * 旧版 `load()` 并行取回 dashboard / revenue / aging 三个报表端点，日期区间与
 * 分组粒度来自 URL 查询参数；Vue 是纯 SPA，同样的端点与同样的参数改在客户端
 * 的 `loadData()` 中执行，`updateFilters()` 改为 `router.replace` + 重新取数。
 *
 * 旧版页面带 `<AutoRefresh interval={3000} enabled={true} />`，这里照搬。
 */
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { toast } from 'vue-sonner';
import PageHeader from '@/components/layout/PageHeader.vue';
import AutoRefresh from '@/components/common/AutoRefresh.vue';
import api, { normalizeError } from '@/api';
import { t, lang } from '@/lib/i18n';
import { setPageMeta } from '@/lib/utils';
import { formatCurrency, formatDate } from '@/lib/formatting';
import { createLoadTracker } from '@/lib/loading';

/** Reactive translation helper: re-renders when the UI language changes. */
const tr = (key: string, params?: Record<string, string | number>) => t(key, params, lang.value);

const route = useRoute();
const router = useRouter();

function queryValue(value: unknown): string {
  if (Array.isArray(value)) return typeof value[0] === 'string' ? value[0] : '';
  return typeof value === 'string' ? value : '';
}

/** 旧版报表页把币种写死为 USD —— 这里保持一致。 */
const currency = 'USD';

const loadTracker = createLoadTracker();
const isLoading = ref(true);
const dashboard = ref<any>({});
const revenue = ref<any>({});
const aging = ref<any>({});

/** Group by options */
const GROUP_BY_OPTIONS = computed(() => [
  { value: 'day', label: tr('daily') },
  { value: 'week', label: tr('weekly') },
  { value: 'month', label: tr('monthly') },
  { value: 'year', label: tr('yearly') },
]);

/** 旧版 load() 的默认日期区间：一年前 → 今天。 */
function defaultFilters() {
  const today = new Date();
  const yearAgo = new Date(today);
  yearAgo.setFullYear(yearAgo.getFullYear() - 1);
  return {
    startDate: queryValue(route.query.start_date) || yearAgo.toISOString().split('T')[0],
    endDate: queryValue(route.query.end_date) || today.toISOString().split('T')[0],
    groupBy: queryValue(route.query.group_by) || 'month',
  };
}

const filters = computed(() => defaultFilters());

// ---------------------------------------------------------------------------
// Load
// ---------------------------------------------------------------------------
async function loadData() {
  loadTracker.begin();
  try {
    const current = filters.value;

    const [dashboardRes, revenueRes, agingRes] = await Promise.all([
      api.get('/invoices/reports/dashboard/'),
      api.get(
        `/invoices/reports/revenue/?start_date=${current.startDate}&end_date=${current.endDate}&group_by=${current.groupBy}`,
      ),
      api.get('/invoices/reports/aging/'),
    ]);

    dashboard.value = dashboardRes || {};
    revenue.value = revenueRes || {};
    aging.value = agingRes || {};

    isLoading.value = false;
    loadTracker.end(true);
  } catch (err) {
    console.error('Error loading reports:', err);
    toast.error(normalizeError(err));
    isLoading.value = false;
    loadTracker.end(false);
  }
}

// ---------------------------------------------------------------------------
// Filters
// ---------------------------------------------------------------------------
/** 旧版 `updateFilters()` —— 写回 URL 后重新取数。 */
async function updateFilters(newFilters: { startDate?: string; endDate?: string; groupBy?: string }) {
  const query: Record<string, string> = {};
  const current = filters.value;

  const startDate = newFilters.startDate ?? current.startDate;
  const endDate = newFilters.endDate ?? current.endDate;
  const groupBy = newFilters.groupBy ?? current.groupBy;

  if (startDate) query.start_date = startDate;
  if (endDate) query.end_date = endDate;
  if (groupBy) query.group_by = groupBy;

  await router.replace({ path: '/salesReports', query });
  await loadData();
}

// ---------------------------------------------------------------------------
// Status helpers
// ---------------------------------------------------------------------------
/** Status colors - using design system tokens */
function getStatusColor(status: string) {
  const colors: Record<string, string> = {
    Draft: 'bg-[var(--text-tertiary)]',
    Sent: 'bg-[var(--stage-contacted)]',
    Viewed: 'bg-[var(--stage-qualified)]',
    Partially_Paid: 'bg-[var(--stage-negotiation)]',
    Paid: 'bg-[var(--color-success-default)]',
    Overdue: 'bg-[var(--color-negative-default)]',
    Cancelled: 'bg-[var(--text-tertiary)]',
  };
  return colors[status] || 'bg-[var(--text-tertiary)]';
}

/** CSS variable values for inline styles (conic-gradient pie chart) */
const STATUS_HEX_COLORS: Record<string, string> = {
  Draft: 'var(--text-tertiary)',
  Sent: 'var(--stage-contacted)',
  Viewed: 'var(--stage-qualified)',
  Partially_Paid: 'var(--stage-negotiation)',
  Paid: 'var(--color-success-default)',
  Overdue: 'var(--color-negative-default)',
  Cancelled: 'var(--text-tertiary)',
};
function getStatusHexColor(status: string) {
  return STATUS_HEX_COLORS[status] || 'var(--text-tertiary)';
}

/** Translate invoice status codes via i18n */
const STATUS_LABEL_KEY: Record<string, string> = {
  Draft: 'draft',
  Sent: 'sent',
  Viewed: 'viewed',
  Partially_Paid: 'partially_paid',
  Paid: 'paid',
  Overdue: 'overdue',
  Cancelled: 'cancelled',
};
function getStatusLabel(status: string) {
  const key = STATUS_LABEL_KEY[status];
  return key ? tr(key) : status.replace('_', ' ');
}

const statusEntries = computed<[string, number][]>(() =>
  Object.entries(dashboard.value?.status_counts || {}),
);
const statusTotal = computed(() =>
  statusEntries.value.reduce((sum, [, count]) => sum + Number(count || 0), 0),
);
/** conic-gradient 饼图背景（旧版内联 style）。 */
const pieGradient = computed(() =>
  statusEntries.value
    .map(([status, count]) => {
      const pct = statusTotal.value > 0 ? (Number(count) / statusTotal.value) * 100 : 0;
      return `${getStatusHexColor(status)} ${pct}%`;
    })
    .join(', '),
);

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------
onMounted(() => {
  void loadData();
});

// <svelte:head><title> equivalent, kept reactive to the UI language.
watch(
  () => tr('salesReports'),
  (title) => setPageMeta(`${title} | openCRM`),
  { immediate: true },
);
</script>

<template>
  <div class="flex flex-col gap-6">
    <!-- Header -->
    <PageHeader :title="tr('salesReports')" />

    <template v-if="!isLoading">
      <!-- Estimates Summary (报价单概览 - moved to top) -->
      <div class="rounded-xl border border-[var(--border-default)] bg-[var(--surface-default)] p-6 shadow-sm">
        <h3 class="mb-4 text-lg font-semibold text-[var(--text-primary)]">{{ tr('estimates_overview') }}</h3>
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div class="rounded-lg bg-[var(--color-primary-light)] p-4 text-center">
            <p class="text-3xl font-bold text-[var(--color-primary-default)]">
              {{ dashboard.estimates?.pending || 0 }}
            </p>
            <p class="mt-1 text-sm text-[var(--color-primary-default)]">{{ tr('pending') }}</p>
          </div>
          <div class="rounded-lg bg-[var(--color-success-light)] p-4 text-center">
            <p class="text-3xl font-bold text-[var(--color-success-default)]">
              {{ dashboard.estimates?.accepted || 0 }}
            </p>
            <p class="mt-1 text-sm text-[var(--color-success-default)]">{{ tr('accepted') }}</p>
          </div>
          <div class="rounded-lg bg-[var(--color-negative-light)] p-4 text-center">
            <p class="text-3xl font-bold text-[var(--color-negative-default)]">
              {{ dashboard.estimates?.declined || 0 }}
            </p>
            <p class="mt-1 text-sm text-[var(--color-negative-default)]">{{ tr('declined') }}</p>
          </div>
        </div>
      </div>

      <!-- Summary Cards -->
      <div class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        <!-- Total Invoiced -->
        <div class="rounded-xl border border-[var(--border-default)] bg-[var(--surface-default)] p-6 shadow-sm">
          <div class="flex items-center justify-between">
            <div>
              <p class="text-sm text-[var(--text-secondary)]">{{ tr('total_invoiced') }}</p>
              <p class="mt-1 text-2xl font-bold text-[var(--text-primary)]">
                {{ formatCurrency(Number(dashboard.summary?.total_invoiced || 0), currency) }}
              </p>
            </div>
            <div class="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-primary-light)]">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                class="text-[var(--color-primary-default)]"
              >
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="16" y1="13" x2="8" y2="13" />
                <line x1="16" y1="17" x2="8" y2="17" />
              </svg>
            </div>
          </div>
        </div>

        <!-- Total Paid -->
        <div class="rounded-xl border border-[var(--border-default)] bg-[var(--surface-default)] p-6 shadow-sm">
          <div class="flex items-center justify-between">
            <div>
              <p class="text-sm text-[var(--text-secondary)]">{{ tr('total_collected') }}</p>
              <p class="mt-1 text-2xl font-bold text-[var(--color-success-default)]">
                {{ formatCurrency(Number(dashboard.summary?.total_paid || 0), currency) }}
              </p>
            </div>
            <div class="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-success-light)]">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                class="text-[var(--color-success-default)]"
              >
                <line x1="12" y1="1" x2="12" y2="23" />
                <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
              </svg>
            </div>
          </div>
        </div>

        <!-- Outstanding -->
        <div class="rounded-xl border border-[var(--border-default)] bg-[var(--surface-default)] p-6 shadow-sm">
          <div class="flex items-center justify-between">
            <div>
              <p class="text-sm text-[var(--text-secondary)]">{{ tr('outstanding') }}</p>
              <p class="mt-1 text-2xl font-bold text-[var(--color-primary-default)]">
                {{ formatCurrency(Number(dashboard.summary?.total_due || 0), currency) }}
              </p>
            </div>
            <div class="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-primary-light)]">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                class="text-[var(--color-primary-default)]"
              >
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
            </div>
          </div>
        </div>

        <!-- Overdue -->
        <div class="rounded-xl border border-[var(--border-default)] bg-[var(--surface-default)] p-6 shadow-sm">
          <div class="flex items-center justify-between">
            <div>
              <p class="text-sm text-[var(--text-secondary)]">
                {{ tr('overdue') }} ({{ dashboard.overdue?.count || 0 }})
              </p>
              <p class="mt-1 text-2xl font-bold text-[var(--color-negative-default)]">
                {{ formatCurrency(Number(dashboard.overdue?.amount || 0), currency) }}
              </p>
            </div>
            <div class="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-negative-light)]">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                class="text-[var(--color-negative-default)]"
              >
                <path
                  d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"
                />
                <line x1="12" y1="9" x2="12" y2="13" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
            </div>
          </div>
        </div>
      </div>

      <!-- Recent Activity & Status -->
      <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <!-- Recent Activity -->
        <div class="rounded-xl border border-[var(--border-default)] bg-[var(--surface-default)] p-6 shadow-sm">
          <h3 class="mb-4 text-lg font-semibold text-[var(--text-primary)]">{{ tr('last_30_days') }}</h3>
          <div class="space-y-4">
            <div class="flex items-center justify-between">
              <span class="text-[var(--text-secondary)]">{{ tr('revenue_collected') }}</span>
              <span class="font-medium text-[var(--color-success-default)]">
                {{ formatCurrency(Number(dashboard.recent_activity?.revenue_30d || 0), currency) }}
              </span>
            </div>
            <div class="flex items-center justify-between">
              <span class="text-[var(--text-secondary)]">{{ tr('invoices_created') }}</span>
              <span class="font-medium text-[var(--text-primary)]">
                {{ dashboard.recent_activity?.invoices_created_30d || 0 }}
              </span>
            </div>
            <div class="flex items-center justify-between">
              <span class="text-[var(--text-secondary)]">{{ tr('invoices_paid') }}</span>
              <span class="font-medium text-[var(--text-primary)]">
                {{ dashboard.recent_activity?.invoices_paid_30d || 0 }}
              </span>
            </div>
            <div class="flex items-center justify-between">
              <span class="text-[var(--text-secondary)]">{{ tr('total_invoiced') }}</span>
              <span class="font-medium text-[var(--text-primary)]">
                {{ formatCurrency(Number(dashboard.recent_activity?.invoiced_30d || 0), currency) }}
              </span>
            </div>
          </div>
        </div>

        <!-- Status Breakdown - Pie Chart -->
        <div class="rounded-xl border border-[var(--border-default)] bg-[var(--surface-default)] p-6 shadow-sm">
          <h3 class="mb-4 text-lg font-semibold text-[var(--text-primary)]">{{ tr('invoice_status') }}</h3>
          <div v-if="statusEntries.length > 0" class="flex flex-col items-center gap-6 sm:flex-row">
            <!-- Pie Chart (CSS conic-gradient) -->
            <div class="relative h-40 w-40 shrink-0">
              <div
                class="h-full w-full rounded-full"
                :style="{ background: 'conic-gradient(' + pieGradient + ')' }"
              ></div>
              <div class="absolute inset-4 rounded-full bg-[var(--surface-default)]"></div>
              <div class="absolute inset-0 flex flex-col items-center justify-center">
                <span class="text-xl font-bold text-[var(--text-primary)]">{{ statusTotal }}</span>
                <span class="text-xs text-[var(--text-secondary)]">{{ tr('invoices') }}</span>
              </div>
            </div>
            <!-- Legend -->
            <div class="flex-1 space-y-2">
              <div
                v-for="[status, count] in statusEntries"
                :key="status"
                class="flex items-center gap-3"
              >
                <div class="h-3 w-3 rounded-full" :class="getStatusColor(status)"></div>
                <span class="flex-1 text-[var(--text-secondary)]">{{ getStatusLabel(status) }}</span>
                <span class="font-medium text-[var(--text-primary)]">{{ count }}</span>
                <span class="w-10 text-right text-xs text-[var(--text-tertiary)]">
                  {{ statusTotal > 0 ? Math.round((Number(count) / statusTotal) * 100) : 0 }}%
                </span>
              </div>
            </div>
          </div>
          <div v-else class="py-8 text-center text-[var(--text-secondary)]">
            {{ tr('no_revenue_data') }}
          </div>
        </div>
      </div>

      <!-- Revenue Chart Section -->
      <div class="rounded-xl border border-[var(--border-default)] bg-[var(--surface-default)] p-6 shadow-sm">
        <div class="mb-6 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <h3 class="text-lg font-semibold text-[var(--text-primary)]">{{ tr('revenue_over_time') }}</h3>
          <div class="flex flex-wrap gap-3">
            <input
              type="date"
              :value="filters.startDate"
              class="rounded-lg border border-[var(--border-default)] bg-[var(--surface-default)] px-3 py-1.5 text-sm text-[var(--text-primary)]"
              @change="
                (e) =>
                  updateFilters({
                    startDate: (e.target as HTMLInputElement).value,
                  })
              "
            />
            <input
              type="date"
              :value="filters.endDate"
              class="rounded-lg border border-[var(--border-default)] bg-[var(--surface-default)] px-3 py-1.5 text-sm text-[var(--text-primary)]"
              @change="
                (e) =>
                  updateFilters({
                    endDate: (e.target as HTMLInputElement).value,
                  })
              "
            />
            <select
              :value="filters.groupBy"
              class="rounded-lg border border-[var(--border-default)] bg-[var(--surface-default)] px-3 py-1.5 text-sm text-[var(--text-primary)]"
              @change="
                (e) =>
                  updateFilters({
                    groupBy: (e.target as HTMLSelectElement).value,
                  })
              "
            >
              <option v-for="option in GROUP_BY_OPTIONS" :key="option.value" :value="option.value">
                {{ option.label }}
              </option>
            </select>
          </div>
        </div>

        <div v-if="revenue.data && revenue.data.length > 0" class="overflow-x-auto">
          <table class="w-full">
            <thead>
              <tr class="border-b border-[var(--border-default)]">
                <th class="py-2 text-left font-medium text-[var(--text-secondary)]">{{ tr('period') }}</th>
                <th class="py-2 text-right font-medium text-[var(--text-secondary)]">{{ tr('invoices') }}</th>
                <th class="py-2 text-right font-medium text-[var(--text-secondary)]">{{ tr('revenue') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="item in revenue.data"
                :key="item.period"
                class="border-b border-[var(--border-default)] last:border-b-0"
              >
                <td class="py-3 text-[var(--text-primary)]">{{ formatDate(item.period) }}</td>
                <td class="py-3 text-right text-[var(--text-secondary)]">{{ item.count }}</td>
                <td class="py-3 text-right font-medium text-[var(--color-success-default)]">
                  {{ formatCurrency(Number(item.revenue), currency) }}
                </td>
              </tr>
            </tbody>
            <tfoot>
              <tr class="border-t border-[var(--border-default)] bg-[var(--surface-sunken)]">
                <td class="py-3 font-medium text-[var(--text-primary)]">{{ tr('total') }}</td>
                <td class="py-3 text-right font-medium text-[var(--text-primary)]">
                  {{ revenue.total?.count || 0 }}
                </td>
                <td class="py-3 text-right font-bold text-[var(--color-success-default)]">
                  {{ formatCurrency(Number(revenue.total?.revenue || 0), currency) }}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        <div v-else class="py-8 text-center text-[var(--text-secondary)]">{{ tr('no_revenue_data') }}</div>
      </div>

      <!-- Aging Report -->
      <div class="rounded-xl border border-[var(--border-default)] bg-[var(--surface-default)] p-6 shadow-sm">
        <h3 class="mb-6 text-lg font-semibold text-[var(--text-primary)]">
          {{ tr('accounts_receivable_aging') }}
        </h3>

        <div class="mb-6 grid grid-cols-1 gap-4 md:grid-cols-5">
          <!-- Current -->
          <div class="rounded-lg bg-[var(--color-success-light)] p-4">
            <p class="text-sm font-medium text-[var(--color-success-default)]">{{ tr('current') }}</p>
            <p class="mt-1 text-xl font-bold text-[var(--color-success-default)]">
              {{ formatCurrency(Number(aging.current?.amount || 0), currency) }}
            </p>
            <p class="text-sm text-[var(--color-success-default)]/80">
              {{ tr('invoice_count', { count: aging.current?.count || 0 }) }}
            </p>
          </div>

          <!-- 1-30 Days -->
          <div class="rounded-lg bg-[var(--stage-negotiation-bg)] p-4">
            <p class="text-sm font-medium text-[var(--stage-negotiation)]">{{ tr('days_1_30') }}</p>
            <p class="mt-1 text-xl font-bold text-[var(--stage-negotiation)]">
              {{ formatCurrency(Number(aging['1_30_days']?.amount || 0), currency) }}
            </p>
            <p class="text-sm text-[var(--stage-negotiation)]/80">
              {{ tr('invoice_count', { count: aging['1_30_days']?.count || 0 }) }}
            </p>
          </div>

          <!-- 31-60 Days -->
          <div class="rounded-lg bg-[var(--color-primary-light)] p-4">
            <p class="text-sm font-medium text-[var(--color-primary-default)]">{{ tr('days_31_60') }}</p>
            <p class="mt-1 text-xl font-bold text-[var(--color-primary-default)]">
              {{ formatCurrency(Number(aging['31_60_days']?.amount || 0), currency) }}
            </p>
            <p class="text-sm text-[var(--color-primary-default)]/80">
              {{ tr('invoice_count', { count: aging['31_60_days']?.count || 0 }) }}
            </p>
          </div>

          <!-- 61-90 Days -->
          <div class="rounded-lg bg-[var(--color-negative-light)] p-4">
            <p class="text-sm font-medium text-[var(--color-negative-default)]">{{ tr('days_61_90') }}</p>
            <p class="mt-1 text-xl font-bold text-[var(--color-negative-default)]">
              {{ formatCurrency(Number(aging['61_90_days']?.amount || 0), currency) }}
            </p>
            <p class="text-sm text-[var(--color-negative-default)]/80">
              {{ tr('invoice_count', { count: aging['61_90_days']?.count || 0 }) }}
            </p>
          </div>

          <!-- Over 90 Days -->
          <div class="rounded-lg bg-[var(--color-negative-default)]/20 p-4">
            <p class="text-sm font-medium text-[var(--color-negative-default)]">{{ tr('over_90_days') }}</p>
            <p class="mt-1 text-xl font-bold text-[var(--color-negative-default)]">
              {{ formatCurrency(Number(aging['over_90_days']?.amount || 0), currency) }}
            </p>
            <p class="text-sm text-[var(--color-negative-default)]/80">
              {{ tr('invoice_count', { count: aging['over_90_days']?.count || 0 }) }}
            </p>
          </div>
        </div>

        <!-- Total Outstanding -->
        <div class="flex items-center justify-between border-t border-[var(--border-default)] pt-4">
          <span class="font-medium text-[var(--text-secondary)]">{{ tr('total_outstanding') }}</span>
          <div class="text-right">
            <p class="text-2xl font-bold text-[var(--text-primary)]">
              {{ formatCurrency(Number(aging.total?.amount || 0), currency) }}
            </p>
            <p class="text-sm text-[var(--text-secondary)]">
              {{ tr('invoice_count', { count: aging.total?.count || 0 }) }}
            </p>
          </div>
        </div>
      </div>
    </template>
  </div>

  <!-- 自动刷新组件 -->
  <AutoRefresh :interval="3000" :enabled="true" @refresh="loadData" />
</template>
