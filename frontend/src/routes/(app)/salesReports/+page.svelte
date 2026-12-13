<script>
  import { page } from '$app/stores';
  import { goto } from '$app/navigation';

  import { PageHeader } from '$lib/components/layout';
  import { formatCurrency, formatDate } from '$lib/utils/formatting.js';
  import { t } from '$lib/utils/i18n.svelte.js';
import AutoRefresh from '$lib/components/common/AutoRefresh.svelte';

  /** @type {{ data: import('./$types').PageData }} */
  let { data } = $props();

  const dashboard = $derived(data.dashboard);
  const revenue = $derived(data.revenue);
  const aging = $derived(data.aging);
  const filters = $derived(data.filters);

  // Group by options
  const GROUP_BY_OPTIONS = [
    { value: 'day', label: t('daily') },
    { value: 'week', label: t('weekly') },
    { value: 'month', label: t('monthly') },
    { value: 'year', label: t('yearly') }
  ];

  // Filter handlers
  async function updateFilters(newFilters) {
    const url = new URL($page.url);

    if (newFilters.startDate) url.searchParams.set('start_date', newFilters.startDate);
    if (newFilters.endDate) url.searchParams.set('end_date', newFilters.endDate);
    if (newFilters.groupBy) url.searchParams.set('group_by', newFilters.groupBy);

    await goto(url.toString(), { replaceState: true, invalidateAll: true });
  }

  // Status colors - using design system tokens
  function getStatusColor(status) {
    const colors = {
      Draft: 'bg-[var(--text-tertiary)]',
      Sent: 'bg-[var(--stage-contacted)]',
      Viewed: 'bg-[var(--stage-qualified)]',
      Partially_Paid: 'bg-[var(--stage-negotiation)]',
      Paid: 'bg-[var(--color-success-default)]',
      Overdue: 'bg-[var(--color-negative-default)]',
      Cancelled: 'bg-[var(--text-tertiary)]'
    };
    return colors[status] || 'bg-[var(--text-tertiary)]';
  }

  // CSS variable values for inline styles (conic-gradient pie chart)
  const STATUS_HEX_COLORS = {
    Draft: 'var(--text-tertiary)',
    Sent: 'var(--stage-contacted)',
    Viewed: 'var(--stage-qualified)',
    Partially_Paid: 'var(--stage-negotiation)',
    Paid: 'var(--color-success-default)',
    Overdue: 'var(--color-negative-default)',
    Cancelled: 'var(--text-tertiary)'
  };
  function getStatusHexColor(status) {
    return STATUS_HEX_COLORS[status] || 'var(--text-tertiary)';
  }

  // Translate invoice status codes via i18n
  const STATUS_LABEL_KEY = {
    Draft: 'draft',
    Sent: 'sent',
    Viewed: 'viewed',
    Partially_Paid: 'partially_paid',
    Paid: 'paid',
    Overdue: 'overdue',
    Cancelled: 'cancelled'
  };
  function getStatusLabel(status) {
    const key = STATUS_LABEL_KEY[status];
    return key ? t(key) : status.replace('_', ' ');
  }
</script>

<svelte:head>
  <title>{t('salesReports')} | openCRM</title>
</svelte:head>

<div class="flex flex-col gap-6">
  <!-- Header -->
  <PageHeader title={t('salesReports')} />

  <!-- Estimates Summary (报价单概览 - moved to top) -->
  <div class="rounded-xl border border-[var(--border-default)] bg-[var(--surface-default)] p-6 shadow-sm">
    <h3 class="mb-4 text-lg font-semibold text-[var(--text-primary)]">{t('estimates_overview')}</h3>
    <div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <div class="rounded-lg bg-[var(--color-primary-light)] p-4 text-center">
        <p class="text-3xl font-bold text-[var(--color-primary-default)]">{dashboard.estimates?.pending || 0}</p>
        <p class="mt-1 text-sm text-[var(--color-primary-default)]">{t('pending')}</p>
      </div>
      <div class="rounded-lg bg-[var(--color-success-light)] p-4 text-center">
        <p class="text-3xl font-bold text-[var(--color-success-default)]">{dashboard.estimates?.accepted || 0}</p>
        <p class="mt-1 text-sm text-[var(--color-success-default)]">{t('accepted')}</p>
      </div>
      <div class="rounded-lg bg-[var(--color-negative-light)] p-4 text-center">
        <p class="text-3xl font-bold text-[var(--color-negative-default)]">{dashboard.estimates?.declined || 0}</p>
        <p class="mt-1 text-sm text-[var(--color-negative-default)]">{t('declined')}</p>
      </div>
    </div>
  </div>

  <!-- Summary Cards -->
  <div class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
    <!-- Total Invoiced -->
    <div class="rounded-xl border border-[var(--border-default)] bg-[var(--surface-default)] p-6 shadow-sm">
      <div class="flex items-center justify-between">
        <div>
          <p class="text-sm text-[var(--text-secondary)]">{t('total_invoiced')}</p>
          <p class="mt-1 text-2xl font-bold text-[var(--text-primary)]">
            {formatCurrency(Number(dashboard.summary?.total_invoiced || 0), 'USD')}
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
          <p class="text-sm text-[var(--text-secondary)]">{t('total_collected')}</p>
          <p class="mt-1 text-2xl font-bold text-[var(--color-success-default)]">
            {formatCurrency(Number(dashboard.summary?.total_paid || 0), 'USD')}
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
          <p class="text-sm text-[var(--text-secondary)]">{t('outstanding')}</p>
          <p class="mt-1 text-2xl font-bold text-[var(--color-primary-default)]">
            {formatCurrency(Number(dashboard.summary?.total_due || 0), 'USD')}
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
          <p class="text-sm text-[var(--text-secondary)]">{t('overdue')} ({dashboard.overdue?.count || 0})</p>
          <p class="mt-1 text-2xl font-bold text-[var(--color-negative-default)]">
            {formatCurrency(Number(dashboard.overdue?.amount || 0), 'USD')}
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
      <h3 class="mb-4 text-lg font-semibold text-[var(--text-primary)]">{t('last_30_days')}</h3>
      <div class="space-y-4">
        <div class="flex items-center justify-between">
          <span class="text-[var(--text-secondary)]">{t('revenue_collected')}</span>
          <span class="font-medium text-[var(--color-success-default)]">
            {formatCurrency(Number(dashboard.recent_activity?.revenue_30d || 0), 'USD')}
          </span>
        </div>
        <div class="flex items-center justify-between">
          <span class="text-[var(--text-secondary)]">{t('invoices_created')}</span>
          <span class="font-medium text-[var(--text-primary)]">{dashboard.recent_activity?.invoices_created_30d || 0}</span>
        </div>
        <div class="flex items-center justify-between">
          <span class="text-[var(--text-secondary)]">{t('invoices_paid')}</span>
          <span class="font-medium text-[var(--text-primary)]">{dashboard.recent_activity?.invoices_paid_30d || 0}</span>
        </div>
        <div class="flex items-center justify-between">
          <span class="text-[var(--text-secondary)]">{t('total_invoiced')}</span>
          <span class="font-medium text-[var(--text-primary)]">
            {formatCurrency(Number(dashboard.recent_activity?.invoiced_30d || 0), 'USD')}
          </span>
        </div>
      </div>
    </div>

    <!-- Status Breakdown - Pie Chart -->
    <div class="rounded-xl border border-[var(--border-default)] bg-[var(--surface-default)] p-6 shadow-sm">
      <h3 class="mb-4 text-lg font-semibold text-[var(--text-primary)]">{t('invoice_status')}</h3>
      {#if dashboard.status_counts && Object.keys(dashboard.status_counts).length > 0}
        {@const statusEntries = Object.entries(dashboard.status_counts)}
        {@const total = statusEntries.reduce((sum, [, c]) => sum + c, 0)}
        <div class="flex flex-col items-center gap-6 sm:flex-row">
          <!-- Pie Chart (CSS conic-gradient) -->
          <div class="relative h-40 w-40 shrink-0">
            <div
              class="h-full w-full rounded-full"
              style="background: conic-gradient({statusEntries.map(([status, count]) => {
                const pct = total > 0 ? (count / total) * 100 : 0;
                return `${getStatusHexColor(status)} ${pct}%`;
              }).join(', ')})"
            ></div>
            <div class="absolute inset-4 rounded-full bg-[var(--surface-default)]"></div>
            <div class="absolute inset-0 flex flex-col items-center justify-center">
              <span class="text-xl font-bold text-[var(--text-primary)]">{total}</span>
              <span class="text-xs text-[var(--text-secondary)]">{t('invoices')}</span>
            </div>
          </div>
          <!-- Legend -->
          <div class="flex-1 space-y-2">
            {#each statusEntries as [status, count]}
              <div class="flex items-center gap-3">
                <div class="h-3 w-3 rounded-full {getStatusColor(status)}"></div>
                <span class="flex-1 text-[var(--text-secondary)]">{getStatusLabel(status)}</span>
                <span class="font-medium text-[var(--text-primary)]">{count}</span>
                <span class="w-10 text-right text-xs text-[var(--text-tertiary)]">
                  {total > 0 ? Math.round(count / total * 100) : 0}%
                </span>
              </div>
            {/each}
          </div>
        </div>
      {:else}
        <div class="py-8 text-center text-[var(--text-secondary)]">{t('no_revenue_data')}</div>
      {/if}
    </div>
  </div>

  <!-- Revenue Chart Section -->
  <div class="rounded-xl border border-[var(--border-default)] bg-[var(--surface-default)] p-6 shadow-sm">
    <div class="mb-6 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
      <h3 class="text-lg font-semibold text-[var(--text-primary)]">{t('revenue_over_time')}</h3>
      <div class="flex flex-wrap gap-3">
        <input
          type="date"
          value={filters.startDate}
          onchange={(e) =>
            updateFilters({
              ...filters,
              startDate: /** @type {HTMLInputElement} */ (e.target).value
            })}
          class="rounded-lg border border-[var(--border-default)] bg-[var(--surface-default)] px-3 py-1.5 text-sm text-[var(--text-primary)]"
        />
        <input
          type="date"
          value={filters.endDate}
          onchange={(e) =>
            updateFilters({
              ...filters,
              endDate: /** @type {HTMLInputElement} */ (e.target).value
            })}
          class="rounded-lg border border-[var(--border-default)] bg-[var(--surface-default)] px-3 py-1.5 text-sm text-[var(--text-primary)]"
        />
        <select
          value={filters.groupBy}
          onchange={(e) =>
            updateFilters({
              ...filters,
              groupBy: /** @type {HTMLSelectElement} */ (e.target).value
            })}
          class="rounded-lg border border-[var(--border-default)] bg-[var(--surface-default)] px-3 py-1.5 text-sm text-[var(--text-primary)]"
        >
          {#each GROUP_BY_OPTIONS as option}
            <option value={option.value}>{option.label}</option>
          {/each}
        </select>
      </div>
    </div>

    {#if revenue.data && revenue.data.length > 0}
      <div class="overflow-x-auto">
        <table class="w-full">
          <thead>
            <tr class="border-b border-[var(--border-default)]">
              <th class="py-2 text-left font-medium text-[var(--text-secondary)]">{t('period')}</th>
              <th class="py-2 text-right font-medium text-[var(--text-secondary)]">{t('invoices')}</th>
              <th class="py-2 text-right font-medium text-[var(--text-secondary)]">{t('revenue')}</th>
            </tr>
          </thead>
          <tbody>
            {#each revenue.data as item}
              <tr class="border-b border-[var(--border-default)] last:border-b-0">
                <td class="py-3 text-[var(--text-primary)]">{formatDate(item.period)}</td>
                <td class="py-3 text-right text-[var(--text-secondary)]">{item.count}</td>
                <td class="py-3 text-right font-medium text-[var(--color-success-default)]">
                  {formatCurrency(Number(item.revenue), 'USD')}
                </td>
              </tr>
            {/each}
          </tbody>
          <tfoot>
            <tr class="border-t border-[var(--border-default)] bg-[var(--surface-sunken)]">
              <td class="py-3 font-medium text-[var(--text-primary)]">{t('total')}</td>
              <td class="py-3 text-right font-medium text-[var(--text-primary)]">{revenue.total?.count || 0}</td>
              <td class="py-3 text-right font-bold text-[var(--color-success-default)]">
                {formatCurrency(Number(revenue.total?.revenue || 0), 'USD')}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    {:else}
      <div class="py-8 text-center text-[var(--text-secondary)]">{t('no_revenue_data')}</div>
    {/if}
  </div>

  <!-- Aging Report -->
  <div class="rounded-xl border border-[var(--border-default)] bg-[var(--surface-default)] p-6 shadow-sm">
    <h3 class="mb-6 text-lg font-semibold text-[var(--text-primary)]">{t('accounts_receivable_aging')}</h3>

    <div class="mb-6 grid grid-cols-1 gap-4 md:grid-cols-5">
      <!-- Current -->
      <div class="rounded-lg bg-[var(--color-success-light)] p-4">
        <p class="text-sm font-medium text-[var(--color-success-default)]">{t('current')}</p>
        <p class="mt-1 text-xl font-bold text-[var(--color-success-default)]">
          {formatCurrency(Number(aging.current?.amount || 0), 'USD')}
        </p>
        <p class="text-sm text-[var(--color-success-default)]/80">{t('invoice_count', { count: aging.current?.count || 0 })}</p>
      </div>

      <!-- 1-30 Days -->
      <div class="rounded-lg bg-[var(--stage-negotiation-bg)] p-4">
        <p class="text-sm font-medium text-[var(--stage-negotiation)]">{t('days_1_30')}</p>
        <p class="mt-1 text-xl font-bold text-[var(--stage-negotiation)]">
          {formatCurrency(Number(aging['1_30_days']?.amount || 0), 'USD')}
        </p>
        <p class="text-sm text-[var(--stage-negotiation)]/80">{t('invoice_count', { count: aging['1_30_days']?.count || 0 })}</p>
      </div>

      <!-- 31-60 Days -->
      <div class="rounded-lg bg-[var(--color-primary-light)] p-4">
        <p class="text-sm font-medium text-[var(--color-primary-default)]">{t('days_31_60')}</p>
        <p class="mt-1 text-xl font-bold text-[var(--color-primary-default)]">
          {formatCurrency(Number(aging['31_60_days']?.amount || 0), 'USD')}
        </p>
        <p class="text-sm text-[var(--color-primary-default)]/80">{t('invoice_count', { count: aging['31_60_days']?.count || 0 })}</p>
      </div>

      <!-- 61-90 Days -->
      <div class="rounded-lg bg-[var(--color-negative-light)] p-4">
        <p class="text-sm font-medium text-[var(--color-negative-default)]">{t('days_61_90')}</p>
        <p class="mt-1 text-xl font-bold text-[var(--color-negative-default)]">
          {formatCurrency(Number(aging['61_90_days']?.amount || 0), 'USD')}
        </p>
        <p class="text-sm text-[var(--color-negative-default)]/80">{t('invoice_count', { count: aging['61_90_days']?.count || 0 })}</p>
      </div>

      <!-- Over 90 Days -->
      <div class="rounded-lg bg-[var(--color-negative-default)]/20 p-4">
        <p class="text-sm font-medium text-[var(--color-negative-default)]">{t('over_90_days')}</p>
        <p class="mt-1 text-xl font-bold text-[var(--color-negative-default)]">
          {formatCurrency(Number(aging['over_90_days']?.amount || 0), 'USD')}
        </p>
        <p class="text-sm text-[var(--color-negative-default)]/80">{t('invoice_count', { count: aging['over_90_days']?.count || 0 })}</p>
      </div>
    </div>

    <!-- Total Outstanding -->
    <div class="flex items-center justify-between border-t border-[var(--border-default)] pt-4">
      <span class="font-medium text-[var(--text-secondary)]">{t('total_outstanding')}</span>
      <div class="text-right">
        <p class="text-2xl font-bold text-[var(--text-primary)]">
          {formatCurrency(Number(aging.total?.amount || 0), 'USD')}
        </p>
        <p class="text-sm text-[var(--text-secondary)]">{t('invoice_count', { count: aging.total?.count || 0 })}</p>
      </div>
    </div>
  </div>

</div>

<!-- 自动刷新组件 -->
<AutoRefresh interval={3000} enabled={true} />
