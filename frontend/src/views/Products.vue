<script setup lang="ts">
/**
 * Products list —— Vue port of
 * `frontend/src/routes/(app)/products/+page.svelte` + `+page.server.js`.
 *
 * The legacy SvelteKit `load()` ran on the server; here the same endpoint, the
 * same query parameters and the same field transforms run client-side inside
 * `loadData()`. The legacy form actions (`?/create`, `?/update`, `?/delete`,
 * `?/toggleActive`, attachment actions) are replaced by direct `api` calls with
 * the same payloads, the same endpoints and the same toasts.
 */
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { toast } from 'vue-sonner';
import { AlertTriangle, Download, FileText, Loader2, Paperclip, Trash2, Upload } from 'lucide-vue-next';
import { FilterBar, SearchInput, SelectFilter } from '@/components/ui/filter';
import Pagination from '@/components/ui/pagination/Pagination.vue';
import Button from '@/components/ui/button/Button.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import DropdownMenu from '@/components/ui/dropdown-menu/DropdownMenu.vue';
import CrmTable from '@/components/ui/crm-table/CrmTable.vue';
import CrmDrawer from '@/components/ui/crm-drawer/CrmDrawer.vue';
import AutoRefresh from '@/components/common/AutoRefresh.vue';
import api, { normalizeError } from '@/api';
import { formatCurrency } from '@/lib/formatting';
import { createLoadTracker } from '@/lib/loading';
import { t, lang } from '@/lib/i18n';
import { setPageMeta } from '@/lib/utils';
import { CURRENCY_CODES } from '@/lib/constants/filters';
import { LS } from '@/lib/storage-keys';

const route = useRoute();
const router = useRouter();

/** Reactive translation helper: re-renders when the UI language changes. */
const tr = (key: string, params?: Record<string, string | number>) => t(key, params, lang.value);

// 列可见性配置（localStorage key 与旧版一致）
const STORAGE_KEY = LS.PRODUCTS_COLUMNS;

/** Status options */
const STATUS_OPTIONS = computed(() => [
  { value: 'true', label: tr('active') },
  { value: 'false', label: tr('inactive') }
]);

/** Currency options for select */
const currencyOptions = computed(() =>
  CURRENCY_CODES.filter((c) => c.value).map((c) => ({
    value: c.value,
    label: c.label.replace(', ', ' - '),
    color: 'bg-[var(--surface-sunken)] text-[var(--text-secondary)]'
  }))
);

/** Table columns —— 逐字照搬旧版 `columns` 定义。 */
const columns = computed<any[]>(() => [
  {
    key: 'name',
    label: tr('name'),
    type: 'text',
    width: 'w-48',
    editable: false,
    canHide: false
  },
  {
    key: 'sku',
    label: tr('sku'),
    type: 'text',
    width: 'w-28',
    canHide: true,
    getValue: (row: any) => row.sku
  },
  {
    key: 'category',
    label: tr('category'),
    type: 'text',
    width: 'w-32',
    canHide: true,
    getValue: (row: any) => row.category
  },
  {
    key: 'price',
    label: tr('price'),
    type: 'number',
    width: 'w-28',
    canHide: false,
    getValue: (row: any) => formatCurrency(Number(row.price), row.currency, false, lang.value)
  },
  {
    key: 'isActive',
    label: tr('status'),
    type: 'checkbox',
    width: 'w-28',
    canHide: true,
    getValue: (row: any) => row.isActive
  },
  {
    key: 'description',
    label: tr('description'),
    type: 'text',
    width: 'w-64',
    canHide: true,
    getValue: (row: any) => row.description
  }
]);

/**
 * Drawer field definitions —— 逐字照搬旧版 `drawerFields`。
 * NOTE: the shelf status is not listed here on purpose. It is shown and
 * toggled by the single status button in the drawer footer, which uses the
 * exact same wording/styling as the list column. A second "Active" checkbox
 * would duplicate that control and make the two look contradictory.
 */
const drawerFields = computed<any[]>(() => [
  { key: 'name', label: tr('name'), type: 'text', section: 'core', required: true, placeholder: tr('addField', { field: tr('name') }) },
  { key: 'sku', label: tr('sku'), type: 'text', section: 'core', placeholder: tr('addField', { field: tr('sku') }) },
  { key: 'category', label: tr('category'), type: 'text', section: 'core', placeholder: tr('addField', { field: tr('category') }) },
  {
    key: 'price',
    label: tr('price'),
    type: 'currency',
    section: 'pricing',
    currencyKey: 'currency',
    currencyOptions: currencyOptions.value,
    currencyPlaceholder: tr('selectCurrency'),
    placeholder: tr('addField', { field: tr('price') })
  },
  {
    key: 'standardCost',
    label: tr('standardCost'),
    type: 'currency',
    section: 'pricing',
    currencyKey: 'costCurrency',
    currencyOptions: currencyOptions.value,
    currencyPlaceholder: tr('selectCurrency'),
    placeholder: tr('addField', { field: tr('standardCost') })
  },
  { key: 'description', label: tr('description'), type: 'textarea', section: 'details', class: 'md:col-span-2', placeholder: tr('addField', { field: tr('description') }) }
]);

// Default visible columns
const DEFAULT_VISIBLE_COLUMNS = ['name', 'sku', 'category', 'price', 'isActive', 'description'];

// State
const filtersExpanded = ref(false);
const visibleColumns = ref<string[]>([...DEFAULT_VISIBLE_COLUMNS]);

// Drawer state
const drawerOpen = ref(false);
const drawerMode = ref<'view' | 'create'>('view');
const selectedProduct = ref<any>(null);
const drawerFormData = ref<Record<string, any>>({});

// Optimistic shelf-status overrides, keyed by product id
const statusOverrides = ref<Record<string, boolean>>({});
const togglingIds = ref<Record<string, boolean>>({});

// Attachment state
const attachments = ref<any[]>([]);
const attachmentsLoading = ref(false);
const uploadingAttachment = ref(false);
const fileInput = ref<HTMLInputElement | null>(null);

// ---------------------------------------------------------------------------
// Legacy server load(), reproduced client-side
// ---------------------------------------------------------------------------

const data = ref<Record<string, any>>({
  products: [],
  pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
  filters: {
    search: '',
    category: '',
    is_active: ''
  },
  categories: []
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

/** Transform Django products to frontend structure（逐字照搬旧版 server.js）。 */
function transformProducts(list: any[]): any[] {
  return list.map((product) => ({
    id: product.id,
    name: product.name,
    description: product.description || '',
    sku: product.sku || '',
    price: product.price || '0.00',
    standardCost: product.standard_cost || '0.00',
    currency: product.currency || 'USD',
    costCurrency: product.cost_currency || product.currency || 'USD',
    category: product.category || '',
    isActive: product.is_active,
    createdAt: product.created_at,
    hasCommissionPolicy: product.has_commission_policy ?? false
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
    category: queryValue(route.query.category),
    is_active: queryValue(route.query.is_active)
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
  if (filters.category) queryParams.append('category', filters.category);
  if (filters.is_active) queryParams.append('is_active', filters.is_active);

  try {
    const productsResponse = await api.get(`/invoices/products/?${queryParams.toString()}`);

    // Handle Django response format
    const anyResponse: any = productsResponse;
    let products: any[] = [];
    let totalCount = 0;

    if (anyResponse?.results) {
      products = anyResponse.results;
      totalCount = anyResponse.count || 0;
    } else if (Array.isArray(anyResponse)) {
      products = anyResponse;
      totalCount = products.length;
    }

    const transformedProducts = transformProducts(products);

    // Extract unique categories
    const categories = [...new Set(products.map((p: any) => p.category).filter(Boolean))].map((c) => ({
      value: c,
      label: c
    }));

    data.value = {
      products: transformedProducts,
      pagination: {
        page,
        limit,
        total: totalCount,
        totalPages: Math.ceil(totalCount / limit) || 1
      },
      filters,
      categories
    };
    isLoading.value = false;
    loadTracker.end(true);
  } catch (err) {
    console.error('Error loading products from API:', err);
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
const products = computed<any[]>(() => data.value.products || []);
const pagination = computed<any>(
  () => data.value.pagination || { page: 1, limit: 10, total: 0, totalPages: 1 }
);
const filters = computed<any>(() => data.value.filters);
const categories = computed<any[]>(() => data.value.categories || []);

/** Count active filters */
const activeFiltersCount = computed(() => {
  let count = 0;
  if (filters.value.search) count++;
  if (filters.value.category) count++;
  if (filters.value.is_active) count++;
  return count;
});

/** Filter handlers */
async function updateFilters(newFilters: Record<string, any>) {
  const url = makeUrl();

  // Clear existing filter params
  ['search', 'category', 'is_active'].forEach((key) => url.searchParams.delete(key));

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
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          // Keep the user's saved selection, but make sure newly added
          // columns (e.g. the shelf status column) are shown by default.
          const merged = [...parsed];
          for (const key of DEFAULT_VISIBLE_COLUMNS) {
            if (!merged.includes(key)) merged.push(key);
          }
          visibleColumns.value = merged;
        } else {
          visibleColumns.value = [...DEFAULT_VISIBLE_COLUMNS];
        }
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
function handleRowClick(product: any) {
  selectedProduct.value = product;
  drawerMode.value = 'view';
  drawerOpen.value = true;
  void loadAttachments();
}

/** Create new product */
function openCreateDrawer() {
  selectedProduct.value = null;
  attachments.value = [];
  drawerMode.value = 'create';
  drawerFormData.value = {
    name: '',
    description: '',
    sku: '',
    price: '0',
    standardCost: '0',
    currency: 'USD',
    costCurrency: 'USD',
    category: '',
    isActive: true
  };
  drawerOpen.value = true;
}

/** Close drawer */
function closeDrawer() {
  drawerOpen.value = false;
  selectedProduct.value = null;
  drawerFormData.value = {};
  attachments.value = [];
}

/** Sync drawer form data when opening */
watch(
  [drawerOpen, drawerMode, selectedProduct],
  ([open, mode, product]) => {
    if (!open) return;
    if (mode === 'create') {
      // Already set in openCreateDrawer
    } else if (product) {
      drawerFormData.value = { ...product };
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
 * 字段名（snake_case）与旧版 `+page.server.js` 一致。
 */
function buildProductBody(form: Record<string, any>): Record<string, any> {
  return {
    name: String(form.name ?? '').trim(),
    description: form.description ?? '',
    sku: form.sku ?? '',
    price: form.price?.toString() || '0',
    standard_cost: form.standardCost?.toString() || '0',
    currency: form.currency || 'USD',
    cost_currency: form.costCurrency || form.currency || 'USD',
    category: form.category ?? '',
    is_active: form.isActive === true || form.isActive === 'true'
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
      await api.post('/invoices/products/', buildProductBody(drawerFormData.value));
      toast.success(tr('product_created'));
      closeDrawer();
      await loadData();
    } catch (err) {
      reportError(err, 'failed_to_create_product');
    }
  } else {
    if (!selectedProduct.value) return;
    try {
      await api.put(
        `/invoices/products/${selectedProduct.value.id}/`,
        buildProductBody(drawerFormData.value)
      );
      toast.success(tr('product_updated'));
      closeDrawer();
      await loadData();
    } catch (err) {
      reportError(err, 'failed_to_update_product');
    }
  }
}

/** Delete handler */
async function handleDelete() {
  if (!selectedProduct.value) return;

  if (!confirm(tr('are_you_sure_delete_product'))) return;

  try {
    await api.delete(`/invoices/products/${selectedProduct.value.id}/`);
    toast.success(tr('product_deleted'));
    closeDrawer();
    await loadData();
  } catch (err) {
    reportError(err, 'failed_to_delete_product');
  }
}

/**
 * Resolve the effective shelf status for a row, preferring the optimistic
 * local override while a toggle request is in flight.
 */
function getProductStatus(product: any): boolean {
  const id = product?.id;
  if (id && Object.prototype.hasOwnProperty.call(statusOverrides.value, id)) {
    return statusOverrides.value[id];
  }
  return Boolean(product?.isActive);
}

/**
 * Toggle a product's shelf status directly from the list.
 */
async function handleToggleStatus(product: any) {
  if (!product?.id || togglingIds.value[product.id]) return;

  const nextValue = !getProductStatus(product);

  togglingIds.value = { ...togglingIds.value, [product.id]: true };
  statusOverrides.value = { ...statusOverrides.value, [product.id]: nextValue };

  try {
    await api.put(`/invoices/products/${product.id}/`, { is_active: nextValue });
    toast.success(nextValue ? tr('product_activated') : tr('product_deactivated'));
    // Refresh so the row reflects the persisted value, then drop the
    // optimistic override and let the server value become authoritative.
    await loadData();
    const { [product.id]: _cleared, ...restOverrides } = statusOverrides.value;
    statusOverrides.value = restOverrides;
  } catch (err) {
    // Revert the optimistic change
    const { [product.id]: _removed, ...restOverrides } = statusOverrides.value;
    statusOverrides.value = restOverrides;
    reportError(err, 'failed_to_toggle_product');
  } finally {
    const { [product.id]: _done, ...rest } = togglingIds.value;
    togglingIds.value = rest;
  }
}

/**
 * Toggle a product's shelf status from the drawer (detail view).
 * Keeps the drawer in sync with the server instead of going through
 * "Save changes", so the operation matches the list toggle.
 */
async function handleDrawerToggleStatus() {
  if (!selectedProduct.value?.id) return;

  const nextValue = !getProductStatus(selectedProduct.value);
  const productId = selectedProduct.value.id;

  togglingIds.value = { ...togglingIds.value, [productId]: true };

  try {
    await api.put(`/invoices/products/${productId}/`, { is_active: nextValue });
    toast.success(nextValue ? tr('product_activated') : tr('product_deactivated'));
    // Reflect the new status in the drawer immediately
    selectedProduct.value = { ...selectedProduct.value, isActive: nextValue };
    drawerFormData.value = { ...drawerFormData.value, isActive: nextValue };
    await loadData();
  } catch (err) {
    reportError(err, 'failed_to_toggle_product');
  } finally {
    const { [productId]: _done, ...rest } = togglingIds.value;
    togglingIds.value = rest;
  }
}

// ---------------------------------------------------------------------------
// Attachments
// ---------------------------------------------------------------------------

/** Load attachments for the selected product */
async function loadAttachments() {
  if (!selectedProduct.value?.id) {
    attachments.value = [];
    return;
  }
  attachmentsLoading.value = true;
  try {
    const data = await api.get(`/invoices/products/${selectedProduct.value.id}/attachments/`);
    attachments.value = data?.attachments || [];
  } catch (err) {
    console.error('Failed to load attachments:', err);
    attachments.value = [];
  } finally {
    attachmentsLoading.value = false;
  }
}

/** Trigger the hidden file input */
function handleUploadClick() {
  fileInput.value?.click();
}

/** Upload the chosen file */
async function handleFileChange(event: Event) {
  const target = event.target as HTMLInputElement;
  const file = target.files?.[0];
  if (!file || !selectedProduct.value?.id) return;

  uploadingAttachment.value = true;
  try {
    const formData = new FormData();
    formData.append('file', file);
    // 显式覆盖实例默认的 `Content-Type: application/json`，否则 axios 会把
    // FormData 序列化成 JSON，文件内容就丢了（boundary 由浏览器补齐）。
    const data = await api.post(`/invoices/products/${selectedProduct.value.id}/attachments/`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    if (data?.attachment) {
      attachments.value = [data.attachment, ...attachments.value];
    } else {
      await loadAttachments();
    }
    toast.success(tr('attachment_uploaded'));
  } catch (err) {
    reportError(err, 'attachment_upload_failed');
  } finally {
    uploadingAttachment.value = false;
    target.value = '';
  }
}

/** Delete an attachment */
async function handleAttachmentDelete(attachment: any) {
  if (!confirm(tr('are_you_sure_delete_attachment'))) return;
  try {
    await api.delete(`/invoices/products/attachments/${attachment.id}/`);
    attachments.value = attachments.value.filter((a) => a.id !== attachment.id);
    toast.success(tr('attachment_deleted'));
  } catch (err) {
    reportError(err, 'attachment_delete_failed');
  }
}

/** Download an attachment */
async function handleAttachmentDownload(attachment: any) {
  try {
    const blob = await api.get(`/invoices/products/attachments/${attachment.id}/`, {
      responseType: 'blob'
    });
    const url = URL.createObjectURL(blob as Blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = attachment.file_name || attachment.fileName || 'attachment';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  } catch (err) {
    reportError(err, 'attachment_download_failed');
  }
}

// ---------------------------------------------------------------------------
// Description clamping (two lines, "[...]" appended only when truncated)
// ---------------------------------------------------------------------------

interface ClampHandle {
  update(next: unknown): void;
  destroy(): void;
}

/**
 * `use:clampDescription` 的 Vue 版：二分查找能放下的最长前缀，
 * 只有真的被截断时才追加 "[...]"，并把完整文本放进 title。
 */
const vClamp = {
  mounted(el: HTMLElement, binding: { value: unknown }) {
    let full = binding.value ? String(binding.value) : '';
    let frame = 0;

    const fits = (text: string) => {
      el.textContent = text;
      return el.scrollHeight <= el.clientHeight + 1;
    };

    const apply = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        el.title = full;
        el.textContent = full;
        if (fits(full)) return;

        let low = 0;
        let high = full.length;
        let best = 0;
        while (low <= high) {
          const mid = Math.floor((low + high) / 2);
          if (fits(`${full.slice(0, mid).trimEnd()}[...]`)) {
            best = mid;
            low = mid + 1;
          } else {
            high = mid - 1;
          }
        }
        el.textContent = `${full.slice(0, best).trimEnd()}[...]`;
      });
    };

    apply();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(apply) : null;
    observer?.observe(el);

    (el as any).__clamp = {
      update(next: unknown) {
        full = next ? String(next) : '';
        apply();
      },
      destroy() {
        cancelAnimationFrame(frame);
        observer?.disconnect();
      }
    } satisfies ClampHandle;
  },
  updated(el: HTMLElement, binding: { value: unknown }) {
    (el as any).__clamp?.update(binding.value);
  },
  unmounted(el: HTMLElement) {
    (el as any).__clamp?.destroy();
  }
};

onMounted(() => {
  loadColumnConfig();
  void loadData();
});

// <svelte:head><title> equivalent, kept reactive to the UI language.
watch(() => tr('products'), (title) => setPageMeta(`${title} | openCRM`), { immediate: true });
</script>

<template>
  <div class="flex flex-col gap-4">
    <!-- Header -->
    <PageHeader :title="tr('products')">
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

          <!-- New Product -->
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
            {{ tr('createNewProduct') }}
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
        :placeholder="tr('search_products')"
        :show-label="false"
        :onchange="(value: string) => updateFilters({ ...filters, search: value })"
        class="w-64"
      />

      <SelectFilter
        v-if="categories.length > 0"
        :label="tr('category')"
        :model-value="filters.category"
        :options="categories"
        :onchange="(value: string | string[]) => updateFilters({ ...filters, category: value })"
      />

      <SelectFilter
        :label="tr('status')"
        :model-value="filters.is_active"
        :options="STATUS_OPTIONS"
        :onchange="(value: string | string[]) => updateFilters({ ...filters, is_active: value })"
      />
    </FilterBar>

    <!-- Products Table -->
    <CrmTable
      v-if="!isLoading"
      :data="products"
      :columns="columns"
      v-model:visible-columns="visibleColumns"
      :on-row-click="(row: any) => handleRowClick(row)"
    >
      <template #emptyState>
        <div class="flex flex-col items-center justify-center py-16 text-center">
          <div class="mb-4 flex size-16 items-center justify-center rounded-[var(--radius-xl)] bg-[var(--surface-sunken)]">
            <span class="text-4xl">📦</span>
          </div>
          <h3 class="text-[var(--text-primary)] text-lg font-medium">{{ tr('no_products_yet') }}</h3>
          <p class="text-[var(--text-secondary)] text-sm">{{ tr('create_first_product') }}</p>
        </div>
      </template>
      <template #cellContent="{ row, column }">
        <template v-if="column.key === 'price'">
          {{ formatCurrency(Number(row.price), row.currency, false, lang) }}
        </template>
        <template v-else-if="column.key === 'description'">
          <div
            v-if="row.description"
            v-clamp="row.description"
            class="description-clamp text-[var(--text-secondary)]"
          ></div>
          <span v-else class="text-[var(--text-tertiary)]">-</span>
        </template>
        <template v-else-if="column.key === 'isActive'">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-60"
            :class="getProductStatus(row)
              ? 'bg-green-500/10 text-green-600 hover:bg-green-500/20 dark:bg-green-500/15 dark:text-green-400'
              : 'bg-gray-500/10 text-gray-500 hover:bg-gray-500/20 dark:bg-gray-500/15 dark:text-gray-400'"
            :disabled="togglingIds[row.id]"
            @click.stop="handleToggleStatus(row)"
            :title="getProductStatus(row) ? tr('off_shelf') : tr('on_shelf')"
          >
            <span
              class="h-1.5 w-1.5 rounded-full"
              :class="getProductStatus(row) ? 'bg-green-500' : 'bg-gray-400'"
            ></span>
            {{ getProductStatus(row) ? tr('on_shelf') : tr('off_shelf') }}
          </button>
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

  <!-- Product Drawer -->
  <CrmDrawer
    v-model:open="drawerOpen"
    class="w-[1200px] sm:max-w-[1200px]"
    :data="drawerFormData"
    :columns="drawerFields"
    title-key="name"
    :title-placeholder="tr('new_product')"
    :header-label="tr('product')"
    :mode="drawerMode"
    :on-field-change="handleFieldChange"
    :on-delete="handleDelete"
    :on-close="closeDrawer"
  >
    <template #afterProperties>
      <div
        v-if="drawerMode !== 'create' && selectedProduct && !selectedProduct.hasCommissionPolicy"
        class="mb-3 rounded-[var(--radius-lg)] border border-[var(--color-warning-light)] bg-[var(--color-warning-light)] p-3 dark:border-[var(--color-warning-default)]/30 dark:bg-[var(--color-warning-default)]/10"
      >
        <div class="flex gap-2">
          <AlertTriangle class="mt-0.5 size-4 shrink-0 text-[var(--color-warning-dark)] dark:text-[var(--color-warning-default)]" />
          <div>
            <p class="text-sm font-medium text-[var(--color-warning-dark)] dark:text-[var(--color-warning-default)]">
              {{ tr('no_commission_policy') }}
            </p>
            <p class="mt-0.5 text-xs text-[var(--color-warning-dark)]/80 dark:text-[var(--color-warning-default)]/80">
              {{ tr('add_commission_policy_hint') }}
            </p>
          </div>
        </div>
      </div>

      <div
        v-if="drawerMode !== 'create' && selectedProduct"
        class="group -mx-3 flex min-h-[44px] items-center rounded-lg px-3 transition-all duration-150 hover:bg-muted/40"
      >
        <div class="flex w-32 shrink-0 items-center gap-2.5 text-[13px] font-medium text-muted-foreground">
          {{ tr('status') }}
        </div>
        <div class="min-w-0 flex-1">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-60"
            :class="getProductStatus(selectedProduct)
              ? 'bg-green-500/10 text-green-600 hover:bg-green-500/20 dark:bg-green-500/15 dark:text-green-400'
              : 'bg-gray-500/10 text-gray-500 hover:bg-gray-500/20 dark:bg-gray-500/15 dark:text-gray-400'"
            :disabled="togglingIds[selectedProduct.id]"
            @click="handleDrawerToggleStatus"
            :title="tr('toggle_shelf_status')"
          >
            <span
              class="h-1.5 w-1.5 rounded-full"
              :class="getProductStatus(selectedProduct) ? 'bg-green-500' : 'bg-gray-400'"
            ></span>
            {{ getProductStatus(selectedProduct) ? tr('on_shelf') : tr('off_shelf') }}
          </button>
        </div>
      </div>
    </template>

    <template #activitySection>
      <div v-if="drawerMode === 'view' && selectedProduct" class="space-y-3">
        <!-- Header -->
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2">
            <Paperclip class="text-muted-foreground h-4 w-4" />
            <h3 class="text-sm font-semibold">{{ tr('attachments') }}</h3>
            <span
              v-if="attachments.length > 0"
              class="bg-muted text-muted-foreground rounded-full px-2 py-0.5 text-xs"
            >
              {{ attachments.length }}
            </span>
          </div>
          <Button
            variant="outline"
            size="sm"
            class="gap-2"
            :disabled="uploadingAttachment"
            @click="handleUploadClick"
          >
            <Loader2 v-if="uploadingAttachment" class="h-4 w-4 animate-spin" />
            <Upload v-else class="h-4 w-4" />
            {{ tr('upload_attachment') }}
          </Button>
        </div>

        <input
          ref="fileInput"
          type="file"
          class="hidden"
          @change="handleFileChange"
        />

        <!-- Attachment list -->
        <div v-if="attachmentsLoading" class="text-muted-foreground flex items-center gap-2 py-4 text-sm">
          <Loader2 class="h-4 w-4 animate-spin" />
          {{ tr('loading') }}
        </div>
        <div
          v-else-if="attachments.length === 0"
          class="text-muted-foreground rounded-lg border border-dashed py-6 text-center text-sm"
        >
          {{ tr('no_attachments') }}
        </div>
        <div v-else class="space-y-2">
          <div
            v-for="attachment in attachments"
            :key="attachment.id"
            class="flex items-center gap-3 rounded-lg border bg-[var(--surface-sunken)] px-3 py-2"
          >
            <FileText class="text-muted-foreground h-4 w-4 shrink-0" />
            <span class="min-w-0 flex-1 truncate text-sm" :title="attachment.file_name">
              {{ attachment.file_name || 'file' }}
            </span>
            <button
              type="button"
              class="text-muted-foreground hover:text-foreground transition-colors"
              :title="tr('download')"
              @click="handleAttachmentDownload(attachment)"
            >
              <Download class="h-4 w-4" />
            </button>
            <button
              type="button"
              class="text-muted-foreground hover:text-destructive transition-colors"
              :title="tr('delete')"
              @click="handleAttachmentDelete(attachment)"
            >
              <Trash2 class="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </template>

    <template #footerActions>
      <div class="flex w-full items-center justify-end gap-2">
        <Button variant="outline" @click="closeDrawer">{{ tr('cancel') }}</Button>
        <Button @click="handleDrawerSave">
          {{ drawerMode === 'create' ? tr('create_product') : tr('save_changes') }}
        </Button>
      </div>
    </template>
  </CrmDrawer>

  <!-- 自动刷新组件 -->
  <AutoRefresh :interval="3000" :enabled="!drawerOpen" @refresh="loadData" />
</template>

<style scoped>
.description-clamp {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  overflow-wrap: anywhere;
  white-space: pre-line;
}
</style>
