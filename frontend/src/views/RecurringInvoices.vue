<script setup lang="ts">
/**
 * Recurring Invoices list —— Vue port of
 * `frontend/src/routes/(app)/recurringInvoices/+page.svelte` + `+page.server.js`.
 *
 * The legacy SvelteKit `load()` ran on the server; here the same endpoints,
 * the same query parameters and the same field transforms run client-side in
 * `loadData()`. The legacy form actions (`?/create`, `?/update`, `?/delete`,
 * `?/toggle`) are replaced by direct `api` calls with the same payloads and
 * the same toasts.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { toast } from 'vue-sonner';
import { FilterBar, SearchInput, SelectFilter } from '@/components/ui/filter';
import Pagination from '@/components/ui/pagination/Pagination.vue';
import Button from '@/components/ui/button/Button.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import DropdownMenu from '@/components/ui/dropdown-menu/DropdownMenu.vue';
import CrmTable from '@/components/ui/crm-table/CrmTable.vue';
import CrmDrawer from '@/components/ui/crm-drawer/CrmDrawer.vue';
import AutoRefresh from '@/components/common/AutoRefresh.vue';
import api, { normalizeError } from '@/api';
import { createLoadLifecycle, getOptionData, isRequestCancelled } from '@/api/request-lifecycle';
import { formatCurrency, formatDate } from '@/lib/formatting';
import { createLoadTracker } from '@/lib/loading';
import { t, lang } from '@/lib/i18n';
import { setPageMeta } from '@/lib/utils';

const route = useRoute();
const router = useRouter();

/** Reactive translation helper: re-renders when the UI language changes. */
const tr = (key: string, params?: Record<string, string | number>) => t(key, params, lang.value);

// 列可见性配置（localStorage key 与旧版一致）
const STORAGE_KEY = 'recurring-invoices-column-config';

/** Frequency options - using design system tokens */
const FREQUENCIES = computed(() => [
  { value: 'WEEKLY', label: tr('weekly'), color: 'bg-[var(--stage-contacted-bg)] text-[var(--stage-contacted)]' },
  {
    value: 'BIWEEKLY',
    label: tr('bi_weekly'),
    color: 'bg-[var(--stage-qualified-bg)] text-[var(--stage-qualified)]'
  },
  {
    value: 'MONTHLY',
    label: tr('monthly'),
    color: 'bg-[var(--color-success-light)] text-[var(--color-success-default)]'
  },
  {
    value: 'QUARTERLY',
    label: tr('quarterly'),
    color: 'bg-[var(--stage-negotiation-bg)] text-[var(--stage-negotiation)]'
  },
  {
    value: 'SEMI_ANNUALLY',
    label: tr('semi_annually'),
    color: 'bg-[var(--color-primary-light)] text-[var(--color-primary-default)]'
  },
  {
    value: 'YEARLY',
    label: tr('yearly'),
    color: 'bg-[var(--stage-proposal-bg)] text-[var(--stage-proposal)]'
  },
  { value: 'CUSTOM', label: tr('custom'), color: 'bg-[var(--surface-sunken)] text-[var(--text-secondary)]' }
]);

/** Status options */
const STATUS_OPTIONS = computed(() => [
  { value: 'true', label: tr('active') },
  { value: 'false', label: tr('paused') }
]);

/** Payment terms options */
const PAYMENT_TERMS = computed(() => [
  { value: 'DUE_ON_RECEIPT', label: tr('due_on_receipt') },
  { value: 'NET_7', label: tr('net_7') },
  { value: 'NET_15', label: tr('net_15') },
  { value: 'NET_30', label: tr('net_30') },
  { value: 'NET_45', label: tr('net_45') },
  { value: 'NET_60', label: tr('net_60') },
  { value: 'NET_90', label: tr('net_90') }
]);

/** Table columns —— 逐字照搬旧版 `columns` 定义。 */
const columns = computed<any[]>(() => [
  {
    key: 'title',
    label: tr('title'),
    type: 'text',
    width: 'w-48',
    editable: false,
    canHide: false
  },
  {
    key: 'clientName',
    label: tr('client'),
    type: 'text',
    width: 'w-40',
    canHide: false,
    getValue: (row: any) => row.clientName
  },
  {
    key: 'frequency',
    label: tr('frequency'),
    type: 'select',
    width: 'w-28',
    options: FREQUENCIES.value,
    canHide: true,
    getValue: (row: any) => row.frequency
  },
  {
    key: 'nextGenerationDate',
    label: tr('next_invoice'),
    type: 'date',
    width: 'w-28',
    canHide: true,
    getValue: (row: any) => row.nextGenerationDate
  },
  {
    key: 'totalAmount',
    label: tr('amount'),
    type: 'number',
    width: 'w-28',
    canHide: false,
    getValue: (row: any) => formatCurrency(Number(row.totalAmount), row.currency, false, lang.value)
  },
  {
    key: 'invoicesGenerated',
    label: tr('generated'),
    type: 'number',
    width: 'w-24',
    canHide: true,
    getValue: (row: any) => row.invoicesGenerated
  },
  {
    key: 'account',
    label: tr('account'),
    type: 'relation',
    width: 'w-36',
    relationIcon: 'building',
    canHide: true,
    getValue: (row: any) => row.account?.name
  }
]);

/** Drawer field definitions —— 逐字照搬旧版 `drawerFields`。 */
const drawerFields = computed<any[]>(() => [
  // Core Info Section
  { key: 'title', label: tr('title'), type: 'text', section: 'core', required: true, placeholder: tr('addField', { field: tr('title') }) },
  {
    key: 'isActive',
    label: tr('active'),
    type: 'boolean',
    section: 'core'
  },
  // Client Section
  { key: 'clientName', label: tr('client_name'), type: 'text', section: 'client', required: true, placeholder: tr('addField', { field: tr('client_name') }) },
  { key: 'clientEmail', label: tr('client_email'), type: 'email', section: 'client', placeholder: tr('addField', { field: tr('client_email') }) },
  // Schedule Section
  {
    key: 'frequency',
    label: tr('frequency'),
    type: 'select',
    section: 'schedule',
    options: FREQUENCIES.value
  },
  { key: 'customDays', label: tr('custom_days'), type: 'number', section: 'schedule', placeholder: tr('addField', { field: tr('custom_days') }) },
  { key: 'startDate', label: tr('start_date'), type: 'date', section: 'schedule' },
  { key: 'endDate', label: tr('end_date'), type: 'date', section: 'schedule' },
  { key: 'nextGenerationDate', label: tr('next_invoice_date'), type: 'date', section: 'schedule' },
  // Settings Section
  {
    key: 'paymentTerms',
    label: tr('payment_terms'),
    type: 'select',
    section: 'settings',
    options: PAYMENT_TERMS.value
  },
  {
    key: 'autoSend',
    label: tr('auto_send'),
    type: 'boolean',
    section: 'settings'
  },
  // Amounts Section
  {
    key: 'subtotal',
    label: tr('subtotal'),
    type: 'readonly',
    section: 'amounts',
    getValue: (row: any) => formatCurrency(Number(row.subtotal), row.currency, false, lang.value)
  },
  {
    key: 'totalAmount',
    label: tr('total'),
    type: 'readonly',
    section: 'amounts',
    getValue: (row: any) => formatCurrency(Number(row.totalAmount), row.currency, false, lang.value)
  },
  // Stats Section
  {
    key: 'invoicesGenerated',
    label: tr('invoices_generated'),
    type: 'readonly',
    section: 'stats'
  },
  // Notes Section
  { key: 'notes', label: tr('notes'), type: 'textarea', section: 'notes' },
  { key: 'terms', label: tr('terms_conditions'), type: 'textarea', section: 'notes' }
]);

// Default visible columns
const DEFAULT_VISIBLE_COLUMNS = ['title', 'clientName', 'frequency', 'nextGenerationDate', 'totalAmount'];

// State
const filtersExpanded = ref(false);
const visibleColumns = ref<string[]>([...DEFAULT_VISIBLE_COLUMNS]);

// Drawer state
const drawerOpen = ref(false);
const drawerMode = ref<'view' | 'create'>('view');
const selectedRecurring = ref<any>(null);
const drawerFormData = ref<Record<string, any>>({});

// ---------------------------------------------------------------------------
// Legacy server load(), reproduced client-side
// ---------------------------------------------------------------------------

const data = ref<Record<string, any>>({
  recurringInvoices: [],
  pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
  filters: {
    search: '',
    is_active: '',
    frequency: '',
    account: ''
  },
  accounts: []
});

/**
 * 数据尚未到达时不要渲染空状态：旧版是 SSR，首屏直接带数据，
 * 而 SPA 会先渲染一帧“空列表”，再被真实数据替换 —— 这一帧的差异
 * 会被视觉对拍捕捉到。加载期间保持表格区为空即可。
 */
const isLoading = ref(true);
const loadTracker = createLoadTracker();
const loadLifecycle = createLoadLifecycle();

function queryValue(value: unknown): string {
  if (Array.isArray(value)) return typeof value[0] === 'string' ? value[0] : '';
  return typeof value === 'string' ? value : '';
}

/** Transform Django recurring invoices to frontend structure（逐字照搬旧版 server.js）。 */
function transformRecurringInvoices(list: any[]): any[] {
  return list.map((recurring) => ({
    id: recurring.id,
    // Core fields
    title: recurring.title || '',
    isActive: recurring.is_active,
    // Client info
    clientName: recurring.client_name || '',
    clientEmail: recurring.client_email || '',
    // Schedule
    frequency: recurring.frequency,
    customDays: recurring.custom_days,
    startDate: recurring.start_date,
    endDate: recurring.end_date,
    nextGenerationDate: recurring.next_generation_date,
    // Settings
    paymentTerms: recurring.payment_terms,
    autoSend: recurring.auto_send,
    currency: recurring.currency || 'USD',
    // Financial
    subtotal: recurring.subtotal || '0.00',
    discountType: recurring.discount_type,
    discountValue: recurring.discount_value || '0.00',
    taxRate: recurring.tax_rate || '0.00',
    totalAmount: recurring.total_amount || '0.00',
    // Notes
    notes: recurring.notes || '',
    terms: recurring.terms || '',
    // Statistics
    invoicesGenerated: recurring.invoices_generated || 0,
    // Timestamps
    createdAt: recurring.created_at,
    // Relationships
    account: recurring.account
      ? {
          id: recurring.account.id || recurring.account,
          name: recurring.account_name || recurring.account?.name || ''
        }
      : null,
    contact: recurring.contact
      ? {
          id: recurring.contact.id || recurring.contact,
          name: recurring.contact_name || recurring.contact?.name || ''
        }
      : null,
    // Owner
    owner:
      recurring.assigned_to && recurring.assigned_to.length > 0
        ? {
            id: recurring.assigned_to[0].id,
            name: recurring.assigned_to[0].user_details?.email || 'Unknown',
            email: recurring.assigned_to[0].user_details?.email
          }
        : recurring.created_by
          ? {
              id: recurring.created_by.id,
              name: recurring.created_by.email,
              email: recurring.created_by.email
            }
          : null,
    // Line items
    lineItems:
      recurring.line_items?.map((item: any) => ({
        id: item.id,
        description: item.description || '',
        quantity: parseFloat(item.quantity) || 1,
        unitPrice: item.unit_price || '0.00',
        discountType: item.discount_type,
        discountValue: item.discount_value || '0.00',
        taxRate: item.tax_rate || '0.00',
        total: item.total || '0.00',
        order: item.order || 0
      })) || []
  }));
}

let lastLoadedPath = '';

async function loadData(options: { background?: boolean } = {}) {
  // 只有「首次」加载才把 document 标记为 loading。AutoRefresh（旧版的
  // invalidateAll）在后台刷新时不会清空表格：旧数据一直留在屏幕上，直到
  // 新数据到达。若每次轮询都标记 loading，表格每 3 秒闪一次空白。
  //
  // 自动刷新不中止在途请求：上一轮没结束就跳过本次刷新；只有用户触发的
  // 刷新才中止旧请求。
  if (options.background && loadLifecycle.isBusy()) return;
  const attempt = loadLifecycle.begin({ supersede: !options.background });
  loadTracker.begin();
  lastLoadedPath = route.fullPath;

  // Parse filter params from URL
  const filters = {
    search: queryValue(route.query.search),
    is_active: queryValue(route.query.is_active),
    frequency: queryValue(route.query.frequency),
    account: queryValue(route.query.account)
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
  if (filters.is_active) queryParams.append('is_active', filters.is_active);
  if (filters.frequency) queryParams.append('frequency', filters.frequency);
  if (filters.account) queryParams.append('account', filters.account);

  try {
    // Fetch recurring invoices and account options in parallel
    const [recurringResponse, optionsRes] = await Promise.all([
      api.get(`/invoices/recurring/?${queryParams.toString()}`),
      getOptionData('/options/?entities=accounts', {
        signal: attempt.signal,
        fallback: { accounts: [] },
      })
    ]);

    // Handle Django response format
    const anyResponse: any = recurringResponse;
    let recurringInvoices: any[] = [];
    let totalCount = 0;

    if (anyResponse?.results) {
      recurringInvoices = anyResponse.results;
      totalCount = anyResponse.count || 0;
    } else if (Array.isArray(anyResponse)) {
      recurringInvoices = anyResponse;
      totalCount = recurringInvoices.length;
    }

    const transformedRecurring = transformRecurringInvoices(recurringInvoices);

    // Transform accounts for dropdown
    const options = (optionsRes as any) || {};
    const accounts = (options.accounts || []).map((a: any) => ({ id: a.id, name: a.name }));

    if (!attempt.isCurrent()) {
      loadTracker.end(false);
      return;
    }

    data.value = {
      recurringInvoices: transformedRecurring,
      pagination: {
        page,
        limit,
        total: totalCount,
        totalPages: Math.ceil(totalCount / limit) || 1
      },
      filters,
      accounts
    };
    isLoading.value = false;
    loadTracker.end(true);
  } catch (err) {
    if (!attempt.isCurrent() || isRequestCancelled(err)) {
      loadTracker.end(false);
      return;
    }
    console.error('Error loading recurring invoices from API:', err);
    toast.error(tr('failed_to_create_recurring'));
    isLoading.value = false;
    loadTracker.end(false);
  } finally {
    attempt.finish();
  }
}

/** AutoRefresh tick: never cancels the load that is already running. */
function onAutoRefresh() {
  void loadData({ background: true });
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
async function navigate(url: URL, reload = true) {
  const target = url.pathname + url.search + url.hash;
  lastLoadedPath = target;
  await router.replace(target);
  if (reload) await loadData();
}

// Computed values
const recurringInvoices = computed<any[]>(() => data.value.recurringInvoices || []);
const pagination = computed<any>(
  () => data.value.pagination || { page: 1, limit: 10, total: 0, totalPages: 1 }
);
const filters = computed<any>(() => data.value.filters);

/** Count active filters */
const activeFiltersCount = computed(() => {
  let count = 0;
  if (filters.value.search) count++;
  if (filters.value.is_active) count++;
  if (filters.value.frequency) count++;
  if (filters.value.account) count++;
  return count;
});

/** Filter handlers */
async function updateFilters(newFilters: Record<string, any>) {
  const url = makeUrl();

  // Clear existing filter params
  ['search', 'is_active', 'frequency', 'account'].forEach((key) => url.searchParams.delete(key));

  // Set new params
  Object.entries(newFilters).forEach(([key, value]) => {
    if (value) {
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

// ---------------------------------------------------------------------------
// Drawer state
// ---------------------------------------------------------------------------

/** Row click handler */
function handleRowClick(recurring: any) {
  selectedRecurring.value = recurring;
  drawerMode.value = 'view';
  drawerOpen.value = true;
}

/** Create new recurring invoice */
function openCreateDrawer() {
  selectedRecurring.value = null;
  drawerMode.value = 'create';
  drawerFormData.value = {
    title: '',
    isActive: true,
    clientName: '',
    clientEmail: '',
    frequency: 'MONTHLY',
    customDays: null,
    startDate: new Date().toISOString().split('T')[0],
    endDate: '',
    paymentTerms: 'NET_30',
    autoSend: false,
    notes: '',
    terms: '',
    lineItems: []
  };
  drawerOpen.value = true;
}

/** Close drawer */
function closeDrawer() {
  drawerOpen.value = false;
  selectedRecurring.value = null;
  drawerFormData.value = {};
}

/** Sync drawer form data when opening */
watch(
  [drawerOpen, drawerMode, selectedRecurring],
  ([open, mode, recurring]) => {
    if (!open) return;
    if (mode === 'create') {
      // Already set in openCreateDrawer
    } else if (recurring) {
      drawerFormData.value = { ...recurring };
    }
  },
  { immediate: true }
);

/** Field change handler */
function handleFieldChange(field: string, value: any) {
  drawerFormData.value = { ...drawerFormData.value, [field]: value };
}

/**
 * Build the exact Django payload used by the legacy create/update actions.
 * 字段名（snake_case）与旧版 `+page.server.js` 一致；抽屉没有暴露的字段
 * （折扣/税率/币种/关联对象）在更新时沿用记录上的原值，避免旧版固定值
 * 把已有数据清空。
 */
function buildRecurringBody(form: Record<string, any>, existing?: any): Record<string, any> {
  const src = existing || {};
  const customDays = form.customDays === null || form.customDays === undefined || form.customDays === ''
    ? null
    : String(form.customDays);
  return {
    title: String(form.title ?? '').trim(),
    is_active: form.isActive === true || form.isActive === 'true',
    // Client info
    client_name: String(form.clientName ?? '').trim(),
    client_email: String(form.clientEmail ?? '').trim(),
    // Schedule
    frequency: form.frequency || 'MONTHLY',
    custom_days: customDays,
    start_date: form.startDate || null,
    end_date: form.endDate || null,
    // Settings
    payment_terms: form.paymentTerms || 'NET_30',
    auto_send: form.autoSend === true || form.autoSend === 'true',
    currency: src.currency || 'USD',
    // Amounts
    discount_type: src.discountType || 'fixed',
    discount_value: src.discountValue ?? '0',
    tax_rate: src.taxRate ?? '0',
    // Notes
    notes: form.notes ?? '',
    terms: form.terms ?? '',
    // Relationships
    account: src.account?.id ?? null,
    contact: src.contact?.id ?? null
  };
}

function reportError(err: unknown, fallbackKey: string) {
  console.error(err);
  const message = normalizeError(err);
  toast.error(message && message.trim() ? message : tr(fallbackKey));
}

/** Save handler */
async function handleDrawerSave() {
  if (drawerMode.value === 'create') {
    try {
      await api.post('/invoices/recurring/', buildRecurringBody(drawerFormData.value));
      toast.success(tr('recurring_created'));
      closeDrawer();
      await loadData();
    } catch (err) {
      reportError(err, 'failed_to_create_recurring');
    }
  } else {
    if (!selectedRecurring.value) return;
    try {
      await api.put(
        `/invoices/recurring/${selectedRecurring.value.id}/`,
        buildRecurringBody(drawerFormData.value, selectedRecurring.value)
      );
      toast.success(tr('recurring_updated'));
      closeDrawer();
      await loadData();
    } catch (err) {
      reportError(err, 'failed_to_update_recurring');
    }
  }
}

/** Delete handler */
async function handleDelete() {
  if (!selectedRecurring.value) return;

  if (!confirm(tr('are_you_sure_delete_recurring'))) return;

  try {
    await api.delete(`/invoices/recurring/${selectedRecurring.value.id}/`);
    toast.success(tr('recurring_deleted'));
    closeDrawer();
    await loadData();
  } catch (err) {
    reportError(err, 'failed_to_delete_recurring');
  }
}

/** Toggle active/paused handler */
async function handleToggle() {
  if (!selectedRecurring.value) return;

  try {
    await api.post(`/invoices/recurring/${selectedRecurring.value.id}/toggle/`);
    toast.success(tr('status_updated'));
    await loadData();
  } catch (err) {
    reportError(err, 'failed_to_update_status');
  }
}

/** Format frequency label */
function getFrequencyLabel(frequency: string) {
  const freq = FREQUENCIES.value.find((f) => f.value === frequency);
  return freq?.label || frequency;
}

onMounted(() => {
  loadColumnConfig();
  void loadData();
});
onBeforeUnmount(() => loadLifecycle.cancel());

// <svelte:head><title> equivalent, kept reactive to the UI language.
watch(() => tr('recurringInvoices'), (title) => setPageMeta(`${title} | openCRM`), { immediate: true });
</script>

<template>
  <div class="flex flex-col gap-4">
    <!-- Header -->
    <PageHeader :title="tr('recurringInvoices')">
      <template #actions>
        <div class="flex items-center gap-2">
          <!-- Filters Toggle -->
          <Button
            variant="outline"
            size="sm"
            class="gap-2"
            @click="filtersExpanded = !filtersExpanded"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
            </svg>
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
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                  <line x1="9" y1="3" x2="9" y2="21" />
                </svg>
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

          <!-- New Recurring Invoice -->
          <Button class="gap-2" @click="openCreateDrawer">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            {{ tr('new_recurring') }}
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
        :placeholder="tr('search_recurring')"
        :show-label="false"
        :onchange="(value: string) => updateFilters({ ...filters, search: value })"
        class="w-64"
      />

      <SelectFilter
        :label="tr('status')"
        :model-value="filters.is_active"
        :options="STATUS_OPTIONS"
        :onchange="(value: string | string[]) => updateFilters({ ...filters, is_active: value })"
      />

      <SelectFilter
        :label="tr('frequency')"
        :model-value="filters.frequency"
        :options="FREQUENCIES"
        :onchange="(value: string | string[]) => updateFilters({ ...filters, frequency: value })"
      />
    </FilterBar>

    <!-- Recurring Invoices Table -->
    <CrmTable
      v-if="!isLoading"
      :data="recurringInvoices"
      :columns="columns"
      v-model:visible-columns="visibleColumns"
      :on-row-click="(row: any) => handleRowClick(row)"
    >
      <template #emptyState>
        <div class="flex flex-col items-center justify-center py-16 text-center">
          <div class="mb-4 flex size-16 items-center justify-center rounded-[var(--radius-xl)] bg-[var(--surface-sunken)]">
            <span class="text-4xl">🔄</span>
          </div>
          <h3 class="text-[var(--text-primary)] text-lg font-medium">{{ tr('no_recurring_invoices') }}</h3>
          <p class="text-[var(--text-secondary)] text-sm">{{ tr('create_first_recurring') }}</p>
        </div>
      </template>
      <template #cellContent="{ row, column }">
        <template v-if="column.key === 'frequency'">
          {{ getFrequencyLabel(row.frequency) }}
        </template>
        <template v-else-if="column.key === 'nextGenerationDate'">
          {{ row.nextGenerationDate ? formatDate(row.nextGenerationDate, undefined, lang) : '-' }}
        </template>
        <template v-else-if="column.key === 'totalAmount'">
          {{ formatCurrency(Number(row.totalAmount), row.currency, false, lang) }}
        </template>
        <template v-else-if="column.key === 'invoicesGenerated'">
          {{ row.invoicesGenerated }}
        </template>
        <template v-else-if="column.key === 'account'">
          {{ row.account?.name || '-' }}
        </template>
        <template v-else>
          {{ row[column.key] || '-' }}
        </template>
      </template>
    </CrmTable>

    <!-- Pagination -->
    <Pagination
      :page="pagination.page"
      :limit="pagination.limit"
      :total="pagination.total"
      :limit-options="[10, 25, 50, 100]"
      :on-page-change="handlePageChange"
      :on-limit-change="handleLimitChange"
    />
  </div>

  <!-- Recurring Invoice Drawer -->
  <CrmDrawer
    v-model:open="drawerOpen"
    class="w-[1200px] sm:max-w-[1200px]"
    :data="drawerFormData"
    :columns="drawerFields"
    title-key="title"
    :title-placeholder="tr('create_recurring')"
    header-label="recurring_invoice"
    :mode="drawerMode"
    :on-field-change="handleFieldChange"
    :on-delete="handleDelete"
    :on-close="closeDrawer"
  >
    <template #footerActions>
      <div class="flex w-full items-center justify-between">
        <div class="flex gap-2">
          <template v-if="drawerMode !== 'create' && selectedRecurring">
            <!-- Toggle Active/Paused -->
            <Button
              variant="outline"
              size="sm"
              :class="selectedRecurring.isActive ? 'text-orange-600' : 'text-green-600'"
              @click="handleToggle"
            >
              <template v-if="selectedRecurring.isActive">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  class="mr-2"
                >
                  <rect x="6" y="4" width="4" height="16" />
                  <rect x="14" y="4" width="4" height="16" />
                </svg>
                {{ tr('pause') }}
              </template>
              <template v-else>
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  class="mr-2"
                >
                  <polygon points="5 3 19 12 5 21 5 3" />
                </svg>
                {{ tr('activate') }}
              </template>
            </Button>
          </template>
        </div>

        <div class="flex gap-2">
          <Button variant="outline" @click="closeDrawer">{{ tr('cancel') }}</Button>
          <Button @click="handleDrawerSave">
            {{ drawerMode === 'create' ? tr('create_recurring') : tr('save_changes') }}
          </Button>
        </div>
      </div>
    </template>

    <template #activitySection>
      <div v-if="selectedRecurring" class="border-t pt-4">
        <h4 class="text-muted-foreground mb-2 text-sm font-medium">{{ tr('statistics') }}</h4>
        <div class="space-y-2 text-sm">
          <div class="flex justify-between">
            <span class="text-muted-foreground">{{ tr('created') }}</span>
            <span>{{ formatDate(selectedRecurring.createdAt, undefined, lang) }}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-muted-foreground">{{ tr('start_date') }}</span>
            <span>{{ selectedRecurring.startDate ? formatDate(selectedRecurring.startDate, undefined, lang) : '-' }}</span>
          </div>
          <div v-if="selectedRecurring.endDate" class="flex justify-between">
            <span class="text-muted-foreground">{{ tr('end_date') }}</span>
            <span>{{ formatDate(selectedRecurring.endDate, undefined, lang) }}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-muted-foreground">{{ tr('next_invoice') }}</span>
            <span>{{ selectedRecurring.nextGenerationDate ? formatDate(selectedRecurring.nextGenerationDate, undefined, lang) : '-' }}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-muted-foreground">{{ tr('invoices_generated') }}</span>
            <span class="font-medium">{{ selectedRecurring.invoicesGenerated }}</span>
          </div>
        </div>
      </div>
    </template>
  </CrmDrawer>

  <!-- 自动刷新组件 -->
  <AutoRefresh :interval="3000" :enabled="!drawerOpen" @refresh="onAutoRefresh" />
</template>
