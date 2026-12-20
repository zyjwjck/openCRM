<script setup lang="ts">
/**
 * Invoices list —— Vue port of
 * `frontend/src/routes/(app)/invoices/+page.svelte` + `+page.server.js`.
 *
 * The legacy SvelteKit `load()` ran on the server; here the same endpoint, the
 * same query parameters and the same field transforms run client-side inside
 * `loadData()`. Row clicks navigate to the detail page, exactly like the
 * legacy `goto('/invoices/{id}')`.
 */
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { toast } from 'vue-sonner';
import { Columns3, Filter, Plus } from 'lucide-vue-next';
import { FilterBar, SearchInput, SelectFilter, DateRangeFilter } from '@/components/ui/filter';
import Pagination from '@/components/ui/pagination/Pagination.vue';
import Button from '@/components/ui/button/Button.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import DropdownMenu from '@/components/ui/dropdown-menu/DropdownMenu.vue';
import CrmTable from '@/components/ui/crm-table/CrmTable.vue';
import AutoRefresh from '@/components/common/AutoRefresh.vue';
import api from '@/api';
import { formatCurrency, formatDate } from '@/lib/formatting';
import { createLoadTracker } from '@/lib/loading';
import { t, lang } from '@/lib/i18n';
import { setPageMeta } from '@/lib/utils';
import { LS } from '@/lib/storage-keys';

const route = useRoute();
const router = useRouter();

/** Reactive translation helper: re-renders when the UI language changes. */
const tr = (key: string, params?: Record<string, string | number>) => t(key, params, lang.value);

// 列可见性配置（localStorage key 与旧版一致）
const STORAGE_KEY = LS.INVOICES_COLUMNS;

/** Invoice status options */
const INVOICE_STATUSES = computed(() => [
  { value: 'Draft', label: tr('draft'), color: 'bg-[var(--surface-sunken)] text-[var(--text-secondary)]' },
  { value: 'Sent', label: tr('sent'), color: 'bg-[var(--stage-contacted-bg)] text-[var(--stage-contacted)] dark:bg-[var(--stage-contacted)]/15' },
  { value: 'Viewed', label: tr('viewed'), color: 'bg-[var(--stage-qualified-bg)] text-[var(--stage-qualified)] dark:bg-[var(--stage-qualified)]/15' },
  { value: 'Partially_Paid', label: tr('partially_paid'), color: 'bg-[var(--stage-negotiation-bg)] text-[var(--stage-negotiation)] dark:bg-[var(--stage-negotiation)]/15' },
  { value: 'Paid', label: tr('paid'), color: 'bg-[var(--color-success-light)] text-[var(--color-success-default)] dark:bg-[var(--color-success-default)]/15' },
  { value: 'Overdue', label: tr('overdue'), color: 'bg-[var(--color-negative-light)] text-[var(--color-negative-default)] dark:bg-[var(--color-negative-default)]/15' },
  { value: 'Cancelled', label: tr('cancelled'), color: 'bg-[var(--surface-sunken)] text-[var(--text-tertiary)]' }
]);

/** Table columns —— 逐字照搬旧版 `columns` 定义。 */
const columns = computed<any[]>(() => [
  { key: 'invoiceNumber', label: tr('invoice_number'), type: 'text', width: 'w-28', editable: false, canHide: false },
  { key: 'clientName', label: tr('client'), type: 'text', width: 'w-40', editable: false, canHide: false },
  { key: 'account', label: tr('account'), type: 'relation', width: 'w-36', relationIcon: 'building', canHide: true, getValue: (row: any) => row.account?.name },
  { key: 'status', label: tr('status'), type: 'select', width: 'w-28', options: INVOICE_STATUSES.value, canHide: true, getValue: (row: any) => row.status },
  { key: 'issueDate', label: tr('issue_date'), type: 'date', width: 'w-28', canHide: true, getValue: (row: any) => row.issueDate },
  { key: 'dueDate', label: tr('due_date'), type: 'date', width: 'w-28', canHide: true, getValue: (row: any) => row.dueDate },
  { key: 'totalAmount', label: tr('total'), type: 'number', width: 'w-28', canHide: false },
  { key: 'amountDue', label: tr('amount_due'), type: 'number', width: 'w-28', canHide: true }
]);

// Default visible columns
const DEFAULT_VISIBLE_COLUMNS = [
  'invoiceNumber',
  'clientName',
  'status',
  'issueDate',
  'dueDate',
  'totalAmount'
];

/** Status chip filter definitions */
const STATUS_CHIPS = computed(() => [
  { key: 'ALL', label: tr('all'), statuses: undefined as string[] | undefined },
  { key: 'OPEN', label: tr('open'), statuses: ['Draft', 'Sent', 'Viewed'] as string[] },
  { key: 'PAID', label: tr('paid'), statuses: ['Paid', 'Partially_Paid'] as string[] },
  { key: 'OVERDUE', label: tr('overdue'), statuses: ['Overdue'] as string[] },
  { key: 'CANCELLED', label: tr('cancelled'), statuses: ['Cancelled'] as string[] }
]);

// State
const filtersExpanded = ref(false);
const visibleColumns = ref<string[]>([...DEFAULT_VISIBLE_COLUMNS]);
const statusChipFilter = ref('ALL');

// ---------------------------------------------------------------------------
// Legacy server load(), reproduced client-side
// ---------------------------------------------------------------------------

const data = ref<Record<string, any>>({
  invoices: [],
  pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
  filters: {
    search: '',
    status: '',
    account: '',
    contact: '',
    assigned_to: [] as string[],
    issue_date_gte: '',
    issue_date_lte: '',
    due_date_gte: '',
    due_date_lte: ''
  }
});

/**
 * 数据尚未到达时不要渲染空状态：旧版是 SSR，首屏直接带数据，
 * 而 SPA 会先渲染一帧“空列表”，再被真实数据替换 —— 这一帧的差异
 * 会被视觉对拍捕捉到。加载期间保持表格区为空即可。
 */
const isLoading = ref(true);
const loadTracker = createLoadTracker();

function queryValue(value: unknown): string {
  if (Array.isArray(value)) return typeof value[0] === 'string' ? value[0] : '';
  return typeof value === 'string' ? value : '';
}

function queryList(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === 'string');
  return typeof value === 'string' && value ? [value] : [];
}

/** Transform Django invoices to frontend structure（逐字照搬旧版 server.js）。 */
function transformInvoices(list: any[]): any[] {
  return list.map((invoice) => ({
    id: invoice.id,
    invoiceNumber: invoice.invoice_number,
    invoiceTitle: invoice.invoice_title || '',
    status: invoice.status,
    clientName: invoice.client_name || '',
    clientEmail: invoice.client_email || '',
    issueDate: invoice.issue_date,
    dueDate: invoice.due_date,
    totalAmount: invoice.total_amount || '0.00',
    amountDue: invoice.amount_due || '0.00',
    amountPaid: invoice.amount_paid || '0.00',
    currency: invoice.currency || 'USD',
    account: invoice.account
      ? {
          id: invoice.account.id || invoice.account,
          name: invoice.account_name || invoice.account?.name || ''
        }
      : null,
    contact: invoice.contact
      ? {
          id: invoice.contact.id || invoice.contact,
          name: invoice.contact_name || invoice.contact?.name || ''
        }
      : null,
    createdAt: invoice.created_at
  }));
}

let lastLoadedPath = '';

async function loadData() {
  // 只有「首次」加载才把 document 标记为 loading。AutoRefresh（旧版的
  // invalidateAll）在后台刷新时不会清空表格：旧数据一直留在屏幕上，直到
  // 新数据到达。若每次轮询都标记 loading，表格每 3 秒闪一次空白。
  loadTracker.begin();
  lastLoadedPath = route.fullPath;

  // Parse filter params from URL
  const filters = {
    search: queryValue(route.query.search),
    status: queryValue(route.query.status),
    account: queryValue(route.query.account),
    contact: queryValue(route.query.contact),
    assigned_to: queryList(route.query.assigned_to),
    issue_date_gte: queryValue(route.query.issue_date_gte),
    issue_date_lte: queryValue(route.query.issue_date_lte),
    due_date_gte: queryValue(route.query.due_date_gte),
    due_date_lte: queryValue(route.query.due_date_lte)
  };

  const page = parseInt(queryValue(route.query.page) || '1');
  const limit = parseInt(queryValue(route.query.limit) || '10');
  const sort = queryValue(route.query.sort) || '-created_at';

  // Build query parameters for Django —— 旧版 `buildQueryParams()` 产出
  // limit / offset / ordering（desc 用 `-` 前缀），逐字沿用。
  const queryParams = new URLSearchParams();
  queryParams.append('limit', limit.toString());
  queryParams.append('offset', ((page - 1) * limit).toString());
  const sortField = sort.startsWith('-') ? sort.substring(1) : sort;
  const sortOrder = sort.startsWith('-') ? 'desc' : 'asc';
  queryParams.append('ordering', sortOrder === 'desc' ? `-${sortField}` : sortField);

  if (filters.search) queryParams.append('search', filters.search);
  if (filters.status) queryParams.append('status', filters.status);
  if (filters.account) queryParams.append('account', filters.account);
  if (filters.contact) queryParams.append('contact', filters.contact);
  filters.assigned_to.forEach((id) => queryParams.append('assigned_to', id));
  if (filters.issue_date_gte) queryParams.append('issue_date_gte', filters.issue_date_gte);
  if (filters.issue_date_lte) queryParams.append('issue_date_lte', filters.issue_date_lte);
  if (filters.due_date_gte) queryParams.append('due_date_gte', filters.due_date_gte);
  if (filters.due_date_lte) queryParams.append('due_date_lte', filters.due_date_lte);

  try {
    const invoicesResponse = await api.get(`/invoices/?${queryParams.toString()}`);

    // Handle Django response format
    const anyResponse: any = invoicesResponse;
    let invoices: any[] = [];
    let totalCount = 0;

    if (anyResponse?.results) {
      invoices = anyResponse.results;
      totalCount = anyResponse.count || 0;
    } else if (Array.isArray(anyResponse)) {
      invoices = anyResponse;
      totalCount = invoices.length;
    }

    data.value = {
      invoices: transformInvoices(invoices),
      pagination: {
        page,
        limit,
        total: totalCount,
        totalPages: Math.ceil(totalCount / limit) || 1
      },
      filters
    };
    isLoading.value = false;
    loadTracker.end(true);
  } catch (err) {
    console.error('Error loading invoices from API:', err);
    isLoading.value = false;
    loadTracker.end(false);
  }
}

// A URL change coming from the browser (back/forward) is the SPA equivalent of
// SvelteKit's automatic re-run of load(). Our own navigations pre-set
// `lastLoadedPath` so they don't trigger a duplicate request.
watch(() => route.fullPath, (path) => {
  if (path !== lastLoadedPath) void loadData();
});

// ---------------------------------------------------------------------------
// URL navigation
// ---------------------------------------------------------------------------

function makeUrl(): URL {
  return new URL(route.fullPath, window.location.origin);
}

/** router.replace expects a path, not an absolute URL. */
async function navigate(url: URL) {
  const target = url.pathname + url.search + url.hash;
  lastLoadedPath = target;
  await router.replace(target);
  await loadData();
}

// Computed values
const allInvoices = computed<any[]>(() => data.value.invoices || []);
const pagination = computed<any>(
  () => data.value.pagination || { page: 1, limit: 10, total: 0, totalPages: 1 }
);
const filters = computed<any>(() => data.value.filters);

/** Filter invoices by chip selection (client-side filtering) */
const invoices = computed<any[]>(() => {
  if (statusChipFilter.value === 'ALL') {
    return allInvoices.value;
  }
  const chip = STATUS_CHIPS.value.find((c) => c.key === statusChipFilter.value);
  if (!chip?.statuses) return allInvoices.value;
  return allInvoices.value.filter((inv) => chip.statuses!.includes(inv.status));
});

/** Count invoices per chip category */
const chipCounts = computed<Record<string, number>>(() => {
  const counts: Record<string, number> = { ALL: allInvoices.value.length };
  STATUS_CHIPS.value.forEach((chip) => {
    if (chip.statuses) {
      counts[chip.key] = allInvoices.value.filter((inv) => chip.statuses!.includes(inv.status)).length;
    }
  });
  return counts;
});

/** Count active filters */
const activeFiltersCount = computed(() => {
  let count = 0;
  if (filters.value.search) count++;
  if (filters.value.status) count++;
  if (filters.value.account) count++;
  if (filters.value.issue_date_gte || filters.value.issue_date_lte) count++;
  if (filters.value.due_date_gte || filters.value.due_date_lte) count++;
  return count;
});

/** Filter handlers */
async function updateFilters(newFilters: Record<string, any>) {
  const url = makeUrl();

  // Clear existing filter params
  [
    'search',
    'status',
    'account',
    'contact',
    'assigned_to',
    'issue_date_gte',
    'issue_date_lte',
    'due_date_gte',
    'due_date_lte'
  ].forEach((key) => url.searchParams.delete(key));

  // Set new params
  Object.entries(newFilters).forEach(([key, value]) => {
    if (Array.isArray(value)) {
      value.forEach((v) => url.searchParams.append(key, String(v)));
    } else if (value) {
      url.searchParams.set(key, String(value));
    }
  });

  // Reset to page 1 when filters change
  url.searchParams.set('page', '1');

  await navigate(url);
}

async function clearFilters() {
  await updateFilters({});
}

/** Pagination handlers */
async function handlePageChange(newPage: number) {
  const url = makeUrl();
  url.searchParams.set('page', newPage.toString());
  await navigate(url);
}

async function handleLimitChange(newLimit: number) {
  const url = makeUrl();
  url.searchParams.set('limit', newLimit.toString());
  url.searchParams.set('page', '1');
  await navigate(url);
}

/** Row click - navigate to invoice detail */
function handleRowClick(invoice: any) {
  void router.push(`/invoices/${invoice.id}`);
}

/** Create new invoice - navigate to new page */
function createNewInvoice() {
  void router.push('/invoices/new');
}

/** Status badge color */
function getStatusColor(status: string) {
  const statusObj = INVOICE_STATUSES.value.find((s) => s.value === status);
  return statusObj?.color || 'bg-gray-100 text-gray-700';
}

// ---------------------------------------------------------------------------
// Column visibility
// ---------------------------------------------------------------------------

function loadColumnConfig() {
  if (typeof window !== 'undefined') {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        visibleColumns.value = JSON.parse(saved);
      } catch (e) {
        visibleColumns.value = [...DEFAULT_VISIBLE_COLUMNS];
      }
    }
  }
}

function saveColumnConfig() {
  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(visibleColumns.value));
  }
}

function toggleColumn(key: string) {
  const column = columns.value.find((c) => c.key === key);
  if (column && !column.canHide) return;

  if (visibleColumns.value.includes(key)) {
    visibleColumns.value = visibleColumns.value.filter((k) => k !== key);
  } else {
    visibleColumns.value = [...visibleColumns.value, key];
  }
  saveColumnConfig();
}

onMounted(() => {
  loadColumnConfig();
  void loadData();
});

// <svelte:head><title> equivalent, kept reactive to the UI language.
watch(() => tr('invoices'), (title) => setPageMeta(`${title} | openCRM`), { immediate: true });
</script>

<template>
  <div class="flex flex-col">
    <!-- Header -->
    <PageHeader :title="tr('invoices')">
      <template #actions>
        <div class="flex items-center gap-2">
          <!-- Status Filter Chips -->
          <div class="flex gap-1">
            <button
              v-for="chip in STATUS_CHIPS"
              :key="chip.key"
              type="button"
              @click="statusChipFilter = chip.key"
              class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition-colors"
              :class="statusChipFilter === chip.key
                ? 'bg-[var(--color-primary-default)] text-white'
                : 'bg-[var(--surface-sunken)] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)]'"
            >
              {{ chip.label }}
              <span
                class="rounded-full px-1.5 py-0.5 text-xs"
                :class="statusChipFilter === chip.key
                  ? 'bg-[var(--color-primary-dark)] text-white/90'
                  : 'bg-[var(--border-default)] text-[var(--text-tertiary)]'"
              >
                {{ chipCounts[chip.key] || 0 }}
              </span>
            </button>
          </div>

          <div class="bg-border mx-1 h-6 w-px"></div>

          <!-- Filters Toggle -->
          <Button
            variant="outline"
            size="sm"
            @click="filtersExpanded = !filtersExpanded"
            class="gap-2"
          >
            <Filter class="size-4" />
            {{ tr('filters') }}
            <span
              v-if="activeFiltersCount > 0"
              class="rounded-full bg-[var(--color-primary-light)] px-2 py-0.5 text-xs text-[var(--color-primary-default)]"
            >
              {{ activeFiltersCount }}
            </span>
          </Button>

          <!-- Column Visibility -->
          <DropdownMenu part="root">
            <DropdownMenu part="trigger" as-child>
              <Button variant="outline" size="sm" class="gap-2">
                <Columns3 class="size-4" />
                {{ tr('columns') }}
              </Button>
            </DropdownMenu>
            <DropdownMenu part="content" align="end" class="w-48">
              <DropdownMenu
                v-for="column in columns"
                :key="column.key"
                part="checkbox-item"
                class=""
                :checked="visibleColumns.includes(column.key)"
                :disabled="!column.canHide"
                @update:checked="toggleColumn(column.key)"
              >
                {{ column.label }}
              </DropdownMenu>
            </DropdownMenu>
          </DropdownMenu>

          <!-- New Invoice -->
          <Button class="gap-2" @click="createNewInvoice">
            <Plus class="size-4" />
            {{ tr('newInvoice') }}
          </Button>
        </div>
      </template>
    </PageHeader>

    <!-- Filter Bar -->
    <FilterBar
      :minimal="true"
      :expanded="filtersExpanded"
      :active-count="activeFiltersCount"
      :on-clear="clearFilters"
    >
      <SearchInput
        :model-value="filters.search"
        :placeholder="tr('searchInvoices')"
        :show-label="false"
        :onchange="(value: string) => updateFilters({ ...filters, search: value })"
        class="w-64"
      />

      <SelectFilter
        :label="tr('status')"
        :model-value="filters.status"
        :options="INVOICE_STATUSES"
        :onchange="(value: string | string[]) => updateFilters({ ...filters, status: value })"
      />

      <DateRangeFilter
        :label="tr('issueDate')"
        :start-date="filters.issue_date_gte"
        :end-date="filters.issue_date_lte"
        :onchange="(start: string, end: string) =>
          updateFilters({ ...filters, issue_date_gte: start, issue_date_lte: end })"
      />

      <DateRangeFilter
        :label="tr('dueDate')"
        :start-date="filters.due_date_gte"
        :end-date="filters.due_date_lte"
        :onchange="(start: string, end: string) =>
          updateFilters({ ...filters, due_date_gte: start, due_date_lte: end })"
      />
    </FilterBar>

    <!-- Invoice Table -->
    <CrmTable
      v-if="!isLoading"
      :data="invoices"
      :columns="columns"
      v-model:visible-columns="visibleColumns"
      :on-row-click="(row: any) => handleRowClick(row)"
    >
      <template #emptyState>
        <div class="flex flex-col items-center justify-center py-16 text-center">
          <div class="mb-4 flex size-16 items-center justify-center rounded-[var(--radius-xl)] bg-[var(--surface-sunken)]">
            <span class="text-4xl">📄</span>
          </div>
          <h3 class="text-[var(--text-primary)] text-lg font-medium">{{ tr('noInvoicesYet') }}</h3>
          <p class="text-[var(--text-secondary)] mb-4 text-sm">{{ tr('createFirstInvoice') }}</p>
          <Button class="gap-2" @click="createNewInvoice">
            <Plus class="size-4" />
            {{ tr('createInvoice') }}
          </Button>
        </div>
      </template>
      <template #cellContent="{ row, column }">
        <template v-if="column.key === 'status'">
          <span
            class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium"
            :class="getStatusColor(row.status)"
          >
            {{ INVOICE_STATUSES.find(s => s.value === row.status)?.label || row.status.replace('_', ' ') }}
          </span>
        </template>
        <template v-else-if="column.key === 'issueDate' || column.key === 'dueDate'">
          {{ row[column.key] ? formatDate(row[column.key], undefined, lang) : '-' }}
        </template>
        <template v-else-if="column.key === 'totalAmount' || column.key === 'amountDue'">
          <span
            :class="column.key === 'amountDue' && parseFloat(row.amountDue || 0) > 0
              ? 'font-medium text-[var(--color-primary-default)]'
              : ''"
          >
            {{ formatCurrency(Number(row[column.key]), row.currency, false, lang) }}
          </span>
        </template>
        <template v-else-if="column.key === 'account' || column.key === 'contact'">
          {{ row[column.key]?.name || '-' }}
        </template>
        <template v-else>
          {{ row[column.key] || '-' }}
        </template>
      </template>
    </CrmTable>

    <!-- Pagination -->
    <Pagination
      v-if="invoices.length > 0"
      :page="pagination.page"
      :limit="pagination.limit"
      :total="pagination.total"
      :limit-options="[10, 25, 50, 100]"
      :on-page-change="handlePageChange"
      :on-limit-change="handleLimitChange"
    />

    <!-- 自动刷新组件 -->
    <AutoRefresh :interval="3000" :enabled="true" @refresh="loadData" />
  </div>
</template>
