<script setup lang="ts">
/**
 * Estimates list —— Vue port of
 * `frontend/src/routes/(app)/estimates/+page.svelte` + `+page.server.js`.
 *
 * The legacy SvelteKit `load()` ran on the server; here the same endpoints,
 * the same query parameters and the same field transforms run client-side in
 * `loadData()`. The legacy form actions (`?/create`, `?/update`, `?/delete`,
 * `?/send`, `?/convert`, `?/accept`, `?/decline`) are replaced by direct
 * `api` calls with the same payloads and the same toasts.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { toast } from 'vue-sonner';
import { FilterBar, SearchInput, SelectFilter, DateRangeFilter } from '@/components/ui/filter';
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
const STORAGE_KEY = 'estimates-column-config';

/** Estimate status options - using design system tokens */
const ESTIMATE_STATUSES = computed(() => [
  { value: 'Draft', label: tr('draft'), color: 'bg-[var(--surface-sunken)] text-[var(--text-secondary)]' },
  {
    value: 'Sent',
    label: tr('sent'),
    color: 'bg-[var(--stage-contacted-bg)] text-[var(--stage-contacted)] dark:bg-[var(--stage-contacted)]/15'
  },
  {
    value: 'Viewed',
    label: tr('viewed'),
    color: 'bg-[var(--stage-qualified-bg)] text-[var(--stage-qualified)] dark:bg-[var(--stage-qualified)]/15'
  },
  {
    value: 'Accepted',
    label: tr('accepted'),
    color:
      'bg-[var(--color-success-light)] text-[var(--color-success-default)] dark:bg-[var(--color-success-default)]/15'
  },
  {
    value: 'Declined',
    label: tr('declined'),
    color:
      'bg-[var(--color-negative-light)] text-[var(--color-negative-default)] dark:bg-[var(--color-negative-default)]/15'
  },
  {
    value: 'Expired',
    label: tr('expired'),
    color:
      'bg-[var(--color-primary-light)] text-[var(--color-primary-default)] dark:bg-[var(--color-primary-default)]/15'
  }
]);

/** Table columns —— 逐字照搬旧版 `columns` 定义。 */
const columns = computed<any[]>(() => [
  {
    key: 'estimateNumber',
    label: tr('estimate_number'),
    type: 'text',
    width: 'w-32',
    editable: false,
    canHide: false
  },
  {
    key: 'clientName',
    label: tr('client'),
    type: 'text',
    width: 'w-40',
    editable: false,
    canHide: false
  },
  {
    key: 'title',
    label: tr('title'),
    type: 'text',
    width: 'w-44',
    canHide: true,
    getValue: (row: any) => row.title
  },
  {
    key: 'account',
    label: tr('account'),
    type: 'relation',
    width: 'w-36',
    relationIcon: 'building',
    canHide: true,
    getValue: (row: any) => row.account?.name
  },
  {
    key: 'status',
    label: tr('status'),
    type: 'select',
    width: 'w-28',
    options: ESTIMATE_STATUSES.value,
    canHide: true,
    getValue: (row: any) => row.status
  },
  {
    key: 'issueDate',
    label: tr('issue_date'),
    type: 'date',
    width: 'w-28',
    canHide: true,
    getValue: (row: any) => row.issueDate
  },
  {
    key: 'expiryDate',
    label: tr('valid_until'),
    type: 'date',
    width: 'w-28',
    canHide: true,
    getValue: (row: any) => row.expiryDate
  },
  {
    key: 'totalAmount',
    label: tr('total'),
    type: 'number',
    width: 'w-28',
    canHide: false,
    getValue: (row: any) => formatCurrency(Number(row.totalAmount), row.currency, false, lang.value)
  },
  {
    key: 'owner',
    label: tr('owner'),
    type: 'relation',
    width: 'w-32',
    relationIcon: 'user',
    canHide: true,
    getValue: (row: any) => row.owner?.name
  }
]);

/** Drawer field definitions —— 逐字照搬旧版 `drawerFields`。 */
const drawerFields = computed<any[]>(() => [
  // Core Info Section
  { key: 'estimateNumber', label: 'Estimate #', type: 'readonly', section: 'core' },
  { key: 'title', label: 'Title', type: 'text', section: 'core', placeholder: tr('addField', { field: 'Title' }) },
  {
    key: 'status',
    label: 'Status',
    type: 'select',
    section: 'core',
    options: ESTIMATE_STATUSES.value
  },
  // Client Section
  { key: 'clientName', label: 'Client Name', type: 'text', section: 'client', required: true, placeholder: tr('addField', { field: 'Client Name' }) },
  { key: 'clientEmail', label: 'Client Email', type: 'email', section: 'client', placeholder: tr('addField', { field: 'Client Email' }) },
  { key: 'clientPhone', label: 'Client Phone', type: 'text', section: 'client', placeholder: tr('addField', { field: 'Client Phone' }) },
  // Dates Section
  { key: 'issueDate', label: 'Issue Date', type: 'date', section: 'dates' },
  { key: 'expiryDate', label: 'Valid Until', type: 'date', section: 'dates' },
  // Amounts Section (readonly in drawer - calculated from line items)
  {
    key: 'subtotal',
    label: 'Subtotal',
    type: 'readonly',
    section: 'amounts',
    getValue: (row: any) => formatCurrency(Number(row.subtotal), row.currency, false, lang.value)
  },
  {
    key: 'discountAmount',
    label: 'Discount',
    type: 'readonly',
    section: 'amounts',
    getValue: (row: any) => formatCurrency(Number(row.discountAmount), row.currency, false, lang.value)
  },
  {
    key: 'taxAmount',
    label: 'Tax',
    type: 'readonly',
    section: 'amounts',
    getValue: (row: any) => formatCurrency(Number(row.taxAmount), row.currency, false, lang.value)
  },
  {
    key: 'totalAmount',
    label: 'Total',
    type: 'readonly',
    section: 'amounts',
    getValue: (row: any) => formatCurrency(Number(row.totalAmount), row.currency, false, lang.value)
  },
  // Notes Section
  { key: 'notes', label: 'Notes', type: 'textarea', section: 'notes', placeholder: tr('addField', { field: 'Notes' }) },
  { key: 'terms', label: 'Terms & Conditions', type: 'textarea', section: 'notes', placeholder: tr('addField', { field: 'Terms & Conditions' }) }
]);

// Default visible columns
const DEFAULT_VISIBLE_COLUMNS = [
  'estimateNumber',
  'clientName',
  'title',
  'status',
  'expiryDate',
  'totalAmount'
];

// Status chip filter definitions
const STATUS_CHIPS = computed(() => [
  { key: 'ALL', label: tr('all'), statuses: undefined as string[] | undefined },
  { key: 'OPEN', label: tr('open'), statuses: ['Draft', 'Sent', 'Viewed'] },
  { key: 'ACCEPTED', label: tr('accepted'), statuses: ['Accepted'] },
  { key: 'DECLINED', label: tr('declined'), statuses: ['Declined'] },
  { key: 'EXPIRED', label: tr('expired'), statuses: ['Expired'] }
]);

// State
const filtersExpanded = ref(false);
const visibleColumns = ref<string[]>([...DEFAULT_VISIBLE_COLUMNS]);
const statusChipFilter = ref('ALL');

// Drawer state
const drawerOpen = ref(false);
const drawerMode = ref<'view' | 'create'>('view');
const selectedEstimate = ref<any>(null);
const drawerFormData = ref<Record<string, any>>({});

// ---------------------------------------------------------------------------
// Legacy server load(), reproduced client-side
// ---------------------------------------------------------------------------

const data = ref<Record<string, any>>({
  estimates: [],
  pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
  filters: {
    search: '',
    status: '',
    account: '',
    contact: '',
    assigned_to: [] as string[],
    issue_date_gte: '',
    issue_date_lte: '',
    expiry_date_gte: '',
    expiry_date_lte: ''
  },
  accounts: [],
  contacts: [],
  owners: [],
  template: null as any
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

function queryValues(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === 'string');
  return typeof value === 'string' ? [value] : [];
}

/** Transform Django estimates to frontend structure（逐字照搬旧版 server.js）。 */
function transformEstimates(list: any[]): any[] {
  return list.map((estimate) => ({
    id: estimate.id,
    // Core fields
    estimateNumber: estimate.estimate_number,
    title: estimate.title || '',
    status: estimate.status,
    // Client info
    clientName: estimate.client_name || '',
    clientEmail: estimate.client_email || '',
    clientPhone: estimate.client_phone || '',
    // Dates
    issueDate: estimate.issue_date,
    expiryDate: estimate.expiry_date,
    sentAt: estimate.sent_at,
    viewedAt: estimate.viewed_at,
    acceptedAt: estimate.accepted_at,
    declinedAt: estimate.declined_at,
    // Amounts
    subtotal: estimate.subtotal || '0.00',
    discountType: estimate.discount_type,
    discountValue: estimate.discount_value || '0.00',
    discountAmount: estimate.discount_amount || '0.00',
    taxRate: estimate.tax_rate || '0.00',
    taxAmount: estimate.tax_amount || '0.00',
    totalAmount: estimate.total_amount || '0.00',
    // Currency
    currency: estimate.currency || 'USD',
    // Notes
    notes: estimate.notes || '',
    terms: estimate.terms || '',
    // Client address
    clientAddressLine: estimate.client_address_line || '',
    clientCity: estimate.client_city || '',
    clientState: estimate.client_state || '',
    clientPostcode: estimate.client_postcode || '',
    clientCountry: estimate.client_country || '',
    // Timestamps
    createdAt: estimate.created_at,
    // Conversion
    convertedToInvoice: estimate.converted_to_invoice
      ? {
          id: estimate.converted_to_invoice.id || estimate.converted_to_invoice,
          invoiceNumber:
            estimate.converted_to_invoice.invoice_number || estimate.converted_to_invoice_number || ''
        }
      : null,
    // Relationships
    account: estimate.account
      ? {
          id: estimate.account.id || estimate.account,
          name: estimate.account_name || estimate.account?.name || ''
        }
      : null,
    contact: estimate.contact
      ? {
          id: estimate.contact.id || estimate.contact,
          name: estimate.contact_name || estimate.contact?.name || ''
        }
      : null,
    opportunity: estimate.opportunity
      ? {
          id: estimate.opportunity.id || estimate.opportunity,
          name: estimate.opportunity_name || estimate.opportunity?.name || ''
        }
      : null,
    // Owner
    owner:
      estimate.assigned_to && estimate.assigned_to.length > 0
        ? {
            id: estimate.assigned_to[0].id,
            name: estimate.assigned_to[0].user_details?.email || 'Unknown',
            email: estimate.assigned_to[0].user_details?.email
          }
        : estimate.created_by
          ? {
              id: estimate.created_by.id,
              name: estimate.created_by.email,
              email: estimate.created_by.email
            }
          : null,
    // Line items
    lineItems:
      estimate.line_items?.map((item: any) => ({
        id: item.id,
        name: item.name || item.description || '',
        description: item.description || '',
        quantity: parseFloat(item.quantity) || 1,
        unitPrice: item.unit_price || '0.00',
        discountType: item.discount_type,
        discountValue: item.discount_value || '0.00',
        discountAmount: item.discount_amount || '0.00',
        taxRate: item.tax_rate || '0.00',
        taxAmount: item.tax_amount || '0.00',
        subtotal: item.subtotal || '0.00',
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
    status: queryValue(route.query.status),
    account: queryValue(route.query.account),
    contact: queryValue(route.query.contact),
    assigned_to: queryValues(route.query.assigned_to),
    issue_date_gte: queryValue(route.query.issue_date_gte),
    issue_date_lte: queryValue(route.query.issue_date_lte),
    expiry_date_gte: queryValue(route.query.expiry_date_gte),
    expiry_date_lte: queryValue(route.query.expiry_date_lte)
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
  if (filters.expiry_date_gte) queryParams.append('expiry_date_gte', filters.expiry_date_gte);
  if (filters.expiry_date_lte) queryParams.append('expiry_date_lte', filters.expiry_date_lte);

  try {
    // Fetch estimates, options, and templates in parallel
    const [estimatesResponse, optionsRes, templatesRes] = await Promise.all([
      api.get(`/invoices/estimates/?${queryParams.toString()}`),
      getOptionData('/options/?entities=accounts,contacts', {
        signal: attempt.signal,
        fallback: { accounts: [], contacts: [] },
      }),
      api.get('/invoices/templates/').catch(() => ({}))
    ]);

    // Handle Django response format
    const anyResponse: any = estimatesResponse;
    let estimates: any[] = [];
    let totalCount = 0;

    if (anyResponse?.results) {
      estimates = anyResponse.results;
      totalCount = anyResponse.count || 0;
    } else if (Array.isArray(anyResponse)) {
      estimates = anyResponse;
      totalCount = estimates.length;
    }

    const transformedEstimates = transformEstimates(estimates);

    // The option source returns the ids and the names of the records the
    // page links to.
    const options = (optionsRes as any) || {};

    // Transform accounts for dropdown
    const accounts = (options.accounts || []).map((a: any) => ({ id: a.id, name: a.name }));

    // Transform contacts for dropdown
    const contacts = (options.contacts || []).map((c: any) => ({
      id: c.id,
      name: `${c.first_name || ''} ${c.last_name || ''}`.trim() || c.email
    }));

    // Find the default template for pre-populating notes/terms
    let templatesList: any[] = [];
    if ((templatesRes as any)?.results) {
      templatesList = (templatesRes as any).results;
    } else if (Array.isArray(templatesRes)) {
      templatesList = templatesRes as any[];
    }
    const defaultTemplate = templatesList.find((tpl) => tpl.is_default);
    const template = defaultTemplate
      ? {
          id: defaultTemplate.id,
          name: defaultTemplate.name,
          defaultNotes: defaultTemplate.default_notes || '',
          defaultTerms: defaultTemplate.default_terms || ''
        }
      : null;

    if (!attempt.isCurrent()) {
      loadTracker.end(false);
      return;
    }

    data.value = {
      estimates: transformedEstimates,
      pagination: {
        page,
        limit,
        total: totalCount,
        totalPages: Math.ceil(totalCount / limit) || 1
      },
      filters,
      accounts,
      contacts,
      owners: [],
      template
    };
    isLoading.value = false;
    loadTracker.end(true);
  } catch (err) {
    if (!attempt.isCurrent() || isRequestCancelled(err)) {
      loadTracker.end(false);
      return;
    }
    console.error('Error loading estimates from API:', err);
    toast.error(tr('failedToCreateEstimate'));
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
const allEstimates = computed<any[]>(() => data.value.estimates || []);
const pagination = computed<any>(
  () => data.value.pagination || { page: 1, limit: 10, total: 0, totalPages: 1 }
);
const filters = computed<any>(() => data.value.filters);
const template = computed<any>(() => data.value.template);

/** Filter estimates by chip selection (client-side filtering) */
const estimates = computed<any[]>(() => {
  if (statusChipFilter.value === 'ALL') {
    return allEstimates.value;
  }
  const chip = STATUS_CHIPS.value.find((c) => c.key === statusChipFilter.value);
  if (!chip?.statuses) return allEstimates.value;
  return allEstimates.value.filter((est) => chip.statuses!.includes(est.status));
});

/** Count estimates per chip category */
const chipCounts = computed<Record<string, number>>(() => {
  const counts: Record<string, number> = { ALL: allEstimates.value.length };
  STATUS_CHIPS.value.forEach((chip) => {
    if (chip.statuses) {
      counts[chip.key] = allEstimates.value.filter((est) => chip.statuses!.includes(est.status)).length;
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
  if (filters.value.expiry_date_gte || filters.value.expiry_date_lte) count++;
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
    'expiry_date_gte',
    'expiry_date_lte'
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
function handleRowClick(estimate: any) {
  selectedEstimate.value = estimate;
  drawerMode.value = 'view';
  drawerOpen.value = true;
}

/** Create new estimate */
function openCreateDrawer() {
  selectedEstimate.value = null;
  drawerMode.value = 'create';
  drawerFormData.value = {
    estimateNumber: 'Auto-generated',
    title: '',
    status: 'Draft',
    clientName: '',
    clientEmail: '',
    clientPhone: '',
    issueDate: new Date().toISOString().split('T')[0],
    expiryDate: '',
    // Pre-populate notes/terms from default template
    notes: template.value?.defaultNotes || '',
    terms: template.value?.defaultTerms || '',
    lineItems: []
  };
  drawerOpen.value = true;
}

/** Close drawer */
function closeDrawer() {
  drawerOpen.value = false;
  selectedEstimate.value = null;
  drawerFormData.value = {};
}

/** Sync drawer form data when opening */
watch(
  [drawerOpen, drawerMode, selectedEstimate],
  ([open, mode, estimate]) => {
    if (!open) return;
    if (mode === 'create') {
      // Already set in openCreateDrawer
    } else if (estimate) {
      drawerFormData.value = { ...estimate };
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
 * （折扣/税率/币种/地址/关联对象）在更新时沿用记录上的原值，避免旧版
 * 固定值把已有数据清空。
 */
function buildEstimateBody(form: Record<string, any>, existing?: any): Record<string, any> {
  const src = existing || {};
  return {
    title: String(form.title ?? '').trim(),
    status: form.status || 'Draft',
    // Client info
    client_name: String(form.clientName ?? '').trim(),
    client_email: String(form.clientEmail ?? '').trim(),
    client_phone: String(form.clientPhone ?? '').trim(),
    // Dates
    issue_date: form.issueDate || null,
    expiry_date: form.expiryDate || null,
    // Amounts
    discount_type: src.discountType || 'fixed',
    discount_value: src.discountValue ?? '0',
    tax_rate: src.taxRate ?? '0',
    currency: src.currency || 'USD',
    // Notes
    notes: form.notes ?? '',
    terms: form.terms ?? '',
    // Client address
    client_address_line: src.clientAddressLine ?? '',
    client_city: src.clientCity ?? '',
    client_state: src.clientState ?? '',
    client_postcode: src.clientPostcode ?? '',
    client_country: src.clientCountry ?? '',
    // Relationships
    account: src.account?.id ?? null,
    contact: src.contact?.id ?? null,
    opportunity: src.opportunity?.id ?? null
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
      await api.post('/invoices/estimates/', buildEstimateBody(drawerFormData.value));
      toast.success(tr('estimateCreated'));
      closeDrawer();
      await loadData();
    } catch (err) {
      reportError(err, 'failedToCreateEstimate');
    }
  } else {
    if (!selectedEstimate.value) return;
    try {
      await api.put(
        `/invoices/estimates/${selectedEstimate.value.id}/`,
        buildEstimateBody(drawerFormData.value, selectedEstimate.value)
      );
      toast.success(tr('estimateUpdated'));
      closeDrawer();
      await loadData();
    } catch (err) {
      reportError(err, 'failedToUpdateEstimate');
    }
  }
}

/** Delete handler */
async function handleDelete() {
  if (!selectedEstimate.value) return;

  if (!confirm('Are you sure you want to delete this estimate?')) return;

  try {
    await api.delete(`/invoices/estimates/${selectedEstimate.value.id}/`);
    toast.success(tr('estimateDeleted'));
    closeDrawer();
    await loadData();
  } catch (err) {
    reportError(err, 'failedToDeleteEstimate');
  }
}

/** Send estimate handler */
async function handleSend() {
  if (!selectedEstimate.value) return;

  try {
    await api.post(`/invoices/estimates/${selectedEstimate.value.id}/send/`);
    toast.success(tr('estimateSent'));
    await loadData();
  } catch (err) {
    reportError(err, 'failedToSendEstimate');
  }
}

/** Convert to invoice handler */
async function handleConvert() {
  if (!selectedEstimate.value) return;

  if (!confirm('Convert this estimate to an invoice?')) return;

  try {
    const response: any = await api.post(`/invoices/estimates/${selectedEstimate.value.id}/convert/`);
    toast.success(tr('estimateConvertedToInvoice'));
    closeDrawer();
    await loadData();
    // Optionally navigate to the new invoice
    const invoiceId = response?.invoice?.id;
    if (invoiceId) {
      await router.push(`/invoices?selected=${invoiceId}`);
    }
  } catch (err) {
    reportError(err, 'failedToConvertEstimate');
  }
}

/** Accept estimate handler */
async function handleAccept() {
  if (!selectedEstimate.value) return;

  try {
    await api.patch(`/invoices/estimates/${selectedEstimate.value.id}/`, { status: 'Accepted' });
    toast.success(tr('estimateAccepted'));
    await loadData();
  } catch (err) {
    reportError(err, 'failedToAcceptEstimate');
  }
}

/** Decline estimate handler */
async function handleDecline() {
  if (!selectedEstimate.value) return;

  try {
    await api.patch(`/invoices/estimates/${selectedEstimate.value.id}/`, { status: 'Declined' });
    toast.success(tr('estimateDeclined'));
    await loadData();
  } catch (err) {
    reportError(err, 'failedToDeclineEstimate');
  }
}

/** Download PDF */
function handleDownloadPDF() {
  if (!selectedEstimate.value) return;

  // Open PDF in new tab
  window.open(`/api/invoices/estimates/${selectedEstimate.value.id}/pdf/`, '_blank');
}

/** Status badge color - using design system tokens */
function getStatusColor(status: string) {
  const statusObj = ESTIMATE_STATUSES.value.find((s) => s.value === status);
  return statusObj?.color || 'bg-[var(--surface-sunken)] text-[var(--text-secondary)]';
}

/** Check if estimate is expired */
function isExpired(expiryDate: string) {
  if (!expiryDate) return false;
  return new Date(expiryDate) < new Date();
}

/** Format a status label (旧版 `ESTIMATE_STATUSES.find(...)?.label || status`) */
function getStatusLabel(status: string) {
  return ESTIMATE_STATUSES.value.find((s) => s.value === status)?.label || status;
}

onMounted(() => {
  loadColumnConfig();
  void loadData();
});
onBeforeUnmount(() => loadLifecycle.cancel());

// <svelte:head><title> equivalent, kept reactive to the UI language.
watch(() => tr('estimates'), (title) => setPageMeta(`${title} - openCRM`), { immediate: true });
</script>

<template>
  <div class="flex flex-col gap-4">
    <!-- Header -->
    <PageHeader :title="tr('estimates')">
      <template #actions>
        <div class="flex items-center gap-2">
          <!-- Status Filter Chips -->
          <div class="flex gap-1">
            <button
              v-for="chip in STATUS_CHIPS"
              :key="chip.key"
              type="button"
              @click="statusChipFilter = chip.key"
              :class="`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition-colors ${statusChipFilter === chip.key ? 'bg-[var(--color-primary-default)] text-white' : 'bg-[var(--surface-sunken)] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)]'}`"
            >
              {{ chip.label }}
              <span
                :class="`rounded-full px-1.5 py-0.5 text-xs ${statusChipFilter === chip.key ? 'bg-[var(--color-primary-dark)] text-white/90' : 'bg-[var(--border-default)] text-[var(--text-tertiary)]'}`"
              >
                {{ chipCounts[chip.key] || 0 }}
              </span>
            </button>
          </div>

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

          <!-- New Estimate -->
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
            {{ tr('newEstimate') }}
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
        :placeholder="tr('searchEstimates')"
        :show-label="false"
        :onchange="(value: string) => updateFilters({ ...filters, search: value })"
        class="w-64"
      />

      <SelectFilter
        :label="tr('status')"
        :model-value="filters.status"
        :options="ESTIMATE_STATUSES"
        :onchange="(value: string | string[]) => updateFilters({ ...filters, status: value })"
      />

      <DateRangeFilter
        :label="tr('issue_date')"
        :start-date="filters.issue_date_gte"
        :end-date="filters.issue_date_lte"
        :onchange="(start: string, end: string) => updateFilters({ ...filters, issue_date_gte: start, issue_date_lte: end })"
        class="w-56"
      />

      <DateRangeFilter
        :label="tr('valid_until')"
        :start-date="filters.expiry_date_gte"
        :end-date="filters.expiry_date_lte"
        :onchange="(start: string, end: string) => updateFilters({ ...filters, expiry_date_gte: start, expiry_date_lte: end })"
        class="w-56"
      />
    </FilterBar>

    <!-- Estimates Table -->
    <CrmTable
      v-if="!isLoading"
      :data="estimates"
      :columns="columns"
      v-model:visible-columns="visibleColumns"
      :on-row-click="(row: any) => handleRowClick(row)"
    >
      <template #emptyState>
        <div class="flex flex-col items-center justify-center py-16 text-center">
          <div class="mb-4 flex size-16 items-center justify-center rounded-[var(--radius-xl)] bg-[var(--surface-sunken)]">
            <span class="text-4xl">📋</span>
          </div>
          <h3 class="text-[var(--text-primary)] text-lg font-medium">{{ tr('noEstimatesYet') }}</h3>
          <p class="text-[var(--text-secondary)] text-sm">{{ tr('createFirstEstimate') }}</p>
        </div>
      </template>
      <template #cellContent="{ row, column }">
        <span
          v-if="column.key === 'status'"
          class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium"
          :class="getStatusColor(row.status)"
        >
          {{ getStatusLabel(row.status) }}
        </span>
        <template v-else-if="column.key === 'expiryDate'">
          <span v-if="row.expiryDate" :class="isExpired(row.expiryDate) && row.status !== 'Accepted' ? 'text-red-600' : ''">
            {{ formatDate(row.expiryDate, undefined, lang) }}
          </span>
          <template v-else>-</template>
        </template>
        <template v-else-if="column.key === 'issueDate'">
          {{ row.issueDate ? formatDate(row.issueDate, undefined, lang) : '-' }}
        </template>
        <template v-else-if="column.key === 'totalAmount'">
          {{ formatCurrency(Number(row.totalAmount), row.currency, false, lang) }}
        </template>
        <template v-else-if="column.key === 'account' || column.key === 'contact' || column.key === 'owner'">
          {{ row[column.key]?.name || '-' }}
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

  <!-- Estimate Drawer -->
  <CrmDrawer
    v-model:open="drawerOpen"
    class="w-[1200px] sm:max-w-[1200px]"
    :data="drawerFormData"
    :columns="drawerFields"
    title-key="estimateNumber"
    :title-placeholder="tr('newEstimate')"
    :header-label="tr('estimate')"
    :mode="drawerMode"
    :on-field-change="handleFieldChange"
    :on-delete="handleDelete"
    :on-close="closeDrawer"
  >
    <template #footerActions>
      <div class="flex w-full items-center justify-between">
        <div class="flex gap-2">
          <template v-if="drawerMode !== 'create' && selectedEstimate">
            <!-- Download PDF -->
            <Button variant="outline" size="sm" @click="handleDownloadPDF">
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
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              PDF
            </Button>

            <!-- Send Estimate -->
            <Button v-if="selectedEstimate.status === 'Draft'" variant="outline" size="sm" @click="handleSend">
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
                <line x1="22" y1="2" x2="11" y2="13" />
                <polygon points="22 2 15 22 11 13 2 9 22 2" />
              </svg>
              {{ tr('send') }}
            </Button>

            <!-- Convert to Invoice -->
            <Button
              v-if="selectedEstimate.status === 'Accepted' && !selectedEstimate.convertedToInvoice"
              variant="default"
              size="sm"
              @click="handleConvert"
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
                class="mr-2"
              >
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="12" y1="18" x2="12" y2="12" />
                <line x1="9" y1="15" x2="15" y2="15" />
              </svg>
              {{ tr('convertToInvoice') }}
            </Button>

            <!-- Accept/Decline for Sent estimates -->
            <template v-if="selectedEstimate.status === 'Sent' || selectedEstimate.status === 'Viewed'">
              <Button variant="outline" size="sm" class="text-green-600" @click="handleAccept">
                {{ tr('accepted') }}
              </Button>
              <Button variant="outline" size="sm" class="text-red-600" @click="handleDecline">
                {{ tr('declined') }}
              </Button>
            </template>
          </template>
        </div>

        <div class="flex gap-2">
          <Button variant="outline" @click="closeDrawer">{{ tr('cancel') }}</Button>
          <Button @click="handleDrawerSave">
            {{ drawerMode === 'create' ? tr('createEstimate') : tr('saveChanges') }}
          </Button>
        </div>
      </div>
    </template>

    <template #activitySection>
      <div v-if="selectedEstimate" class="border-t pt-4">
        <h4 class="text-muted-foreground mb-2 text-sm font-medium">Activity</h4>
        <div class="space-y-2 text-sm">
          <div class="flex justify-between">
            <span class="text-muted-foreground">Created</span>
            <span>{{ formatDate(selectedEstimate.createdAt, undefined, lang) }}</span>
          </div>
          <div v-if="selectedEstimate.sentAt" class="flex justify-between">
            <span class="text-muted-foreground">Sent</span>
            <span>{{ formatDate(selectedEstimate.sentAt, undefined, lang) }}</span>
          </div>
          <div v-if="selectedEstimate.viewedAt" class="flex justify-between">
            <span class="text-muted-foreground">Viewed</span>
            <span>{{ formatDate(selectedEstimate.viewedAt, undefined, lang) }}</span>
          </div>
          <div v-if="selectedEstimate.acceptedAt" class="flex justify-between">
            <span class="text-muted-foreground">Accepted</span>
            <span>{{ formatDate(selectedEstimate.acceptedAt, undefined, lang) }}</span>
          </div>
          <div v-if="selectedEstimate.declinedAt" class="flex justify-between">
            <span class="text-muted-foreground">Declined</span>
            <span>{{ formatDate(selectedEstimate.declinedAt, undefined, lang) }}</span>
          </div>
          <div v-if="selectedEstimate.convertedToInvoice" class="flex justify-between">
            <span class="text-muted-foreground">Converted to Invoice</span>
            <a
              :href="`/invoices?selected=${selectedEstimate.convertedToInvoice.id}`"
              class="text-primary hover:underline"
            >
              {{ selectedEstimate.convertedToInvoice.invoiceNumber || 'View Invoice' }}
            </a>
          </div>
        </div>
      </div>
    </template>
  </CrmDrawer>

  <!-- 自动刷新组件 -->
  <AutoRefresh :interval="3000" :enabled="!drawerOpen" @refresh="onAutoRefresh" />
</template>
