<script setup lang="ts">
/**
 * Invoice templates list —— Vue port of
 * `frontend/src/routes/(app)/invoicesTemplates/+page.svelte` + `+page.server.js`.
 *
 * The legacy SvelteKit `load()` ran on the server; here the same endpoint, the
 * same query parameters (`limit` / `offset` / `search`) and the same field
 * transforms run client-side inside `loadData()`. The three hidden forms
 * (`?/create`, `?/update`, `?/delete`) are replaced by direct `api` calls with
 * the exact same snake_case payloads and the same toasts.
 */
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { toast } from 'vue-sonner';
import { Filter, Plus } from 'lucide-vue-next';
import { FilterBar, SearchInput } from '@/components/ui/filter';
import Pagination from '@/components/ui/pagination/Pagination.vue';
import Button from '@/components/ui/button/Button.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import CrmTable from '@/components/ui/crm-table/CrmTable.vue';
import CrmDrawer from '@/components/ui/crm-drawer/CrmDrawer.vue';
import AutoRefresh from '@/components/common/AutoRefresh.vue';
import api, { normalizeError } from '@/api';
import { createLoadTracker } from '@/lib/loading';
import { t, lang } from '@/lib/i18n';
import { setPageMeta } from '@/lib/utils';

const route = useRoute();
const router = useRouter();

/** Reactive translation helper: re-renders when the UI language changes. */
const tr = (key: string, params?: Record<string, string | number>) => t(key, params, lang.value);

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
    key: 'primaryColor',
    label: tr('primary_color'),
    type: 'text',
    width: 'w-32',
    canHide: true,
    getValue: (row: any) => row.primaryColor
  },
  {
    key: 'isDefault',
    label: tr('default'),
    type: 'checkbox',
    width: 'w-24',
    canHide: true,
    getValue: (row: any) => row.isDefault
  },
  {
    key: 'footerText',
    label: tr('footer'),
    type: 'text',
    width: 'w-48',
    canHide: true,
    getValue: (row: any) => row.footerText
  }
]);

// Drawer field definitions —— 逐字照搬旧版 `drawerFields`。
const drawerFields = computed<any[]>(() => [
  { key: 'name', label: tr('name'), type: 'text', section: 'core', required: true, placeholder: tr('addField', { field: tr('name') }) },
  { key: 'primaryColor', label: tr('primary_color'), type: 'color', section: 'branding' },
  { key: 'secondaryColor', label: tr('secondary_color'), type: 'color', section: 'branding' },
  { key: 'defaultNotes', label: tr('default_notes'), type: 'textarea', section: 'defaults', placeholder: tr('addField', { field: tr('default_notes') }) },
  { key: 'defaultTerms', label: tr('default_terms'), type: 'textarea', section: 'defaults', placeholder: tr('addField', { field: tr('default_terms') }) },
  { key: 'footerText', label: tr('footer_text'), type: 'text', section: 'defaults', placeholder: tr('addField', { field: tr('footer_text') }) },
  { key: 'isDefault', label: tr('set_as_default'), type: 'boolean', section: 'settings' }
]);

// Default visible columns
const DEFAULT_VISIBLE_COLUMNS = ['name', 'primaryColor', 'isDefault', 'footerText'];

// State
const filtersExpanded = ref(false);
const visibleColumns = ref<string[]>([...DEFAULT_VISIBLE_COLUMNS]);

// Drawer state
const drawerOpen = ref(false);
/** @type {'view' | 'create'} */
const drawerMode = ref<'view' | 'create'>('view');
const selectedTemplate = ref<any>(null);
/** @type {Record<string, any>} */
const drawerFormData = ref<Record<string, any>>({});

// ---------------------------------------------------------------------------
// Legacy server load(), reproduced client-side
// ---------------------------------------------------------------------------

const data = ref<Record<string, any>>({
  templates: [],
  pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
  filters: {
    search: ''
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

/** Transform Django templates to frontend structure（逐字照搬旧版 server.js）。 */
function transformTemplates(list: any[]): any[] {
  return list.map((template) => ({
    id: template.id,
    name: template.name,
    logo: template.logo,
    primaryColor: template.primary_color || '#3B82F6',
    secondaryColor: template.secondary_color || '#1E40AF',
    templateHtml: template.template_html || '',
    templateCss: template.template_css || '',
    defaultNotes: template.default_notes || '',
    defaultTerms: template.default_terms || '',
    footerText: template.footer_text || '',
    isDefault: template.is_default,
    createdAt: template.created_at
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
    search: queryValue(route.query.search)
  };

  const page = parseInt(queryValue(route.query.page) || '1');
  const limit = parseInt(queryValue(route.query.limit) || '10');

  // Build query parameters for Django —— 旧版 `buildQueryParams({page, limit})`
  // 产出 `limit` / `offset`（没有 sort 时不产出 `ordering`），逐字沿用。
  const queryParams = new URLSearchParams();
  queryParams.append('limit', limit.toString());
  queryParams.append('offset', ((page - 1) * limit).toString());
  if (filters.search) queryParams.append('search', filters.search);

  try {
    const templatesResponse = await api.get(`/invoices/templates/?${queryParams.toString()}`);

    // Handle Django response format
    const anyResponse: any = templatesResponse;
    let templates: any[] = [];
    let totalCount = 0;

    if (anyResponse?.results) {
      templates = anyResponse.results;
      totalCount = anyResponse.count || 0;
    } else if (Array.isArray(anyResponse)) {
      templates = anyResponse;
      totalCount = templates.length;
    }

    data.value = {
      templates: transformTemplates(templates),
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
    console.error('Error loading templates from API:', err);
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
const templates = computed<any[]>(() => data.value.templates || []);
const pagination = computed<any>(
  () => data.value.pagination || { page: 1, limit: 10, total: 0, totalPages: 1 }
);
const filters = computed<any>(() => data.value.filters);

// Count active filters
const activeFiltersCount = computed(() => {
  let count = 0;
  if (filters.value.search) count++;
  return count;
});

/**
 * Update URL with new filters
 */
async function updateFilters(newFilters: Record<string, any>) {
  const url = makeUrl();

  // Clear existing filter params
  ['search'].forEach((key) => url.searchParams.delete(key));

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

/**
 * Clear all filters
 */
async function clearFilters() {
  await updateFilters({});
}

/**
 * Handle page change
 */
async function handlePageChange(newPage: number) {
  const url = makeUrl();
  url.searchParams.set('page', newPage.toString());
  await navigate(url);
}

/**
 * Handle limit change
 */
async function handleLimitChange(newLimit: number) {
  const url = makeUrl();
  url.searchParams.set('limit', newLimit.toString());
  url.searchParams.set('page', '1');
  await navigate(url);
}

// ---------------------------------------------------------------------------
// Drawer state
// ---------------------------------------------------------------------------

/**
 * Row click handler
 */
function handleRowClick(template: any) {
  selectedTemplate.value = template;
  drawerMode.value = 'view';
  drawerOpen.value = true;
}

/**
 * Create new template
 */
function openCreateDrawer() {
  selectedTemplate.value = null;
  drawerMode.value = 'create';
  drawerFormData.value = {
    name: '',
    primaryColor: '#3B82F6',
    secondaryColor: '#1E40AF',
    defaultNotes: '',
    defaultTerms: '',
    footerText: '',
    isDefault: false
  };
  drawerOpen.value = true;
}

/**
 * Close drawer
 */
function closeDrawer() {
  drawerOpen.value = false;
  selectedTemplate.value = null;
  drawerFormData.value = {};
}

/**
 * Sync drawer form data when opening（旧版 `$effect`）。
 */
watch(
  [drawerOpen, drawerMode, selectedTemplate],
  ([open, mode, template]) => {
    if (!open) return;
    if (mode === 'create') {
      // Already set in openCreateDrawer
    } else if (template) {
      drawerFormData.value = { ...template };
    }
  },
  { immediate: true }
);

/**
 * Field change handler
 */
function handleFieldChange(field: string, value: any) {
  drawerFormData.value = { ...drawerFormData.value, [field]: value };
}

/**
 * Build the exact Django payload used by the legacy create/update actions.
 * 字段名（snake_case）与旧版 `+page.server.js` 一致。
 */
function buildTemplateBody(form: Record<string, any>): Record<string, any> {
  return {
    name: String(form.name ?? '').trim(),
    primary_color: form.primaryColor?.toString() || '#3B82F6',
    secondary_color: form.secondaryColor?.toString() || '#1E40AF',
    default_notes: form.defaultNotes?.toString() || '',
    default_terms: form.defaultTerms?.toString() || '',
    footer_text: form.footerText?.toString() || '',
    is_default: form.isDefault === true || form.isDefault === 'true'
  };
}

function reportError(err: unknown, fallbackKey: string) {
  console.error(err);
  const message = normalizeError(err);
  toast.error(message && message.trim() ? message : tr(fallbackKey));
}

/**
 * Save handler
 */
async function handleDrawerSave() {
  if (drawerMode.value === 'create') {
    try {
      await api.post('/invoices/templates/', buildTemplateBody(drawerFormData.value));
      toast.success(tr('templateCreated'));
      closeDrawer();
      await loadData();
    } catch (err) {
      reportError(err, 'failedToCreateTemplate');
    }
  } else {
    if (!selectedTemplate.value) return;
    try {
      await api.put(
        `/invoices/templates/${selectedTemplate.value.id}/`,
        buildTemplateBody(drawerFormData.value)
      );
      toast.success(tr('templateUpdated'));
      closeDrawer();
      await loadData();
    } catch (err) {
      reportError(err, 'failedToUpdateTemplate');
    }
  }
}

/**
 * Delete handler
 */
async function handleDelete() {
  if (!selectedTemplate.value) return;

  if (!confirm(tr('confirmDeleteTemplate'))) return;

  try {
    await api.delete(`/invoices/templates/${selectedTemplate.value.id}/`);
    toast.success(tr('templateDeleted'));
    closeDrawer();
    await loadData();
  } catch (err) {
    reportError(err, 'failedToDeleteTemplate');
  }
}

onMounted(() => {
  void loadData();
});

// 页面标题（`<svelte:head><title>` 的等价物）
setPageMeta('Invoice Templates - openCRM');
</script>

<template>
  <div class="flex flex-col gap-4">
    <!-- Header -->
    <PageHeader :title="tr('invoiceTemplates')">
      <template #actions>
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

        <!-- New Template -->
        <Button @click="openCreateDrawer" class="gap-2">
          <Plus class="size-4" />
          {{ tr('new_template') }}
        </Button>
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
        :placeholder="tr('searchTemplates')"
        :onchange="(value: string) => updateFilters({ ...filters, search: value })"
      />
    </FilterBar>

    <!-- Templates Table -->
    <CrmTable
      v-if="!isLoading"
      :data="templates"
      :columns="columns"
      v-model:visible-columns="visibleColumns"
      :on-row-click="(row: any) => handleRowClick(row)"
    >
      <template #emptyState>
        <div class="flex flex-col items-center justify-center py-16 text-center">
          <div class="mb-4 flex size-16 items-center justify-center rounded-[var(--radius-xl)] bg-[var(--surface-sunken)]">
            <span class="text-4xl">🎨</span>
          </div>
          <h3 class="text-[var(--text-primary)] text-lg font-medium">{{ tr('noTemplatesYet') }}</h3>
          <p class="text-[var(--text-secondary)] text-sm">{{ tr('createFirstTemplate') }}</p>
        </div>
      </template>
      <template #cellContent="{ row, column }">
        <template v-if="column.key === 'isDefault'">
          <span
            v-if="row.isDefault"
            class="inline-flex items-center rounded-full bg-[var(--color-primary-light)] px-2 py-0.5 text-xs font-medium text-[var(--color-primary-default)]"
          >
            {{ tr('default') }}
          </span>
          <span v-else class="text-[var(--text-tertiary)]">-</span>
        </template>
        <template v-else-if="column.key === 'primaryColor'">
          <div class="flex items-center gap-2">
            <div
              class="h-5 w-5 rounded border border-[var(--border-default)]"
              :style="{ backgroundColor: row.primaryColor }"
            ></div>
            <span class="text-xs text-[var(--text-secondary)]">{{ row.primaryColor }}</span>
          </div>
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

  <!-- Template Drawer -->
  <CrmDrawer
    v-model:open="drawerOpen"
    class="w-[1200px] sm:max-w-[1200px]"
    :data="drawerFormData"
    :columns="drawerFields"
    title-key="name"
    :title-placeholder="tr('new_template')"
    header-label="invoiceTemplate"
    :mode="drawerMode"
    :on-field-change="handleFieldChange"
    :on-delete="handleDelete"
    :on-close="closeDrawer"
  >
    <template #footerActions>
      <div class="flex w-full items-center justify-end gap-2">
        <Button variant="outline" @click="closeDrawer">{{ tr('cancel') }}</Button>
        <Button @click="handleDrawerSave">
          {{ drawerMode === 'create' ? tr('create_template') : tr('save_changes') }}
        </Button>
      </div>
    </template>

    <template #activitySection>
      <div v-if="selectedTemplate" class="border-t pt-4">
        <h4 class="text-muted-foreground mb-3 text-sm font-medium">{{ tr('preview') }}</h4>
        <div
          class="rounded-lg border p-4"
          :style="{
            background: `linear-gradient(135deg, ${selectedTemplate.primaryColor}22, ${selectedTemplate.secondaryColor}22)`
          }"
        >
          <div class="mb-3 flex items-center gap-3">
            <div
              class="h-8 w-8 rounded"
              :style="{ backgroundColor: selectedTemplate.primaryColor }"
            ></div>
            <div
              class="h-8 w-8 rounded"
              :style="{ backgroundColor: selectedTemplate.secondaryColor }"
            ></div>
          </div>
          <p v-if="selectedTemplate.footerText" class="text-xs text-[var(--text-secondary)] italic">
            {{ selectedTemplate.footerText }}
          </p>
        </div>
      </div>
    </template>
  </CrmDrawer>

  <!-- 自动刷新组件 -->
  <AutoRefresh :interval="3000" :enabled="!drawerOpen" @refresh="loadData" />
</template>
