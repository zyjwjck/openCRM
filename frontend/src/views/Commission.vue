<script setup lang="ts">
/**
 * Commission —— 旧版
 * `frontend/src/routes/(app)/commission/+page.svelte` + `+page.server.js`
 * 的 Vue 版。
 *
 * 旧版 `load()` 并行取回 policies / entries / summary / products 四个端点；
 * Vue 是纯 SPA，同样的端点、同样的查询参数（`limit` / `offset`）与同样的
 * 分页解析改在客户端的 `loadData()` 中执行。
 *
 * 旧版 form action（`?/create`、`?/update`、`?/delete`）改为直接调用同一批
 * Django 端点，payload 字段名（`base_type` / `customer_scope` / `use_tiers` …）
 * 与成功/失败文案逐字沿用。
 */
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { toast } from 'vue-sonner';
import { Plus, Trash2, Loader2, X } from 'lucide-vue-next';
import Button from '@/components/ui/button/Button.vue';
import Pagination from '@/components/ui/pagination/Pagination.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import api, { normalizeError } from '@/api';
import { t, lang } from '@/lib/i18n';
import { setPageMeta } from '@/lib/utils';
import { formatCurrency, formatDate } from '@/lib/formatting';
import { createLoadTracker } from '@/lib/loading';
import { LS } from '@/lib/storage-keys';

/** Reactive translation helper: re-renders when the UI language changes. */
const tr = (key: string, params?: Record<string, string | number>) => t(key, params, lang.value);

const route = useRoute();
const router = useRouter();

function queryValue(value: unknown): string {
  if (Array.isArray(value)) return typeof value[0] === 'string' ? value[0] : '';
  return typeof value === 'string' ? value : '';
}

/** 旧版 `getCurrentUser()` —— localStorage 里的当前用户。 */
function getCurrentUser(): any {
  try {
    return JSON.parse(localStorage.getItem(LS.USER) || 'null');
  } catch {
    return null;
  }
}

const currentUser = getCurrentUser();
const isAdmin = !!currentUser?.organizations?.some((o: any) => o.role === 'ADMIN');

const BASE_TYPES = [
  { value: 'NET', label: () => tr('netExclTax') },
  { value: 'GROSS', label: () => tr('grossInclTax') },
  { value: 'GROSS_PROFIT', label: () => tr('grossProfit') },
  { value: 'MARGIN_RATE', label: () => tr('marginRate') },
  { value: 'CASH', label: () => tr('cashReceived') },
];
const CUSTOMER_SCOPES = [
  { value: 'ALL', label: () => tr('allCustomers') },
  { value: 'NEW', label: () => tr('newCustomers') },
  { value: 'EXISTING', label: () => tr('existingCustomers') },
];
const SCOPES = [
  { value: 'ALL', label: () => tr('allProducts') },
  { value: 'CATEGORY', label: () => tr('category') },
  { value: 'PRODUCT', label: () => tr('product') },
];
const ROLES = [
  { value: 'ACCOUNT_OWNER', label: () => tr('accountOwner') },
  { value: 'LEAD_SOURCE', label: () => tr('leadSource') },
];

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
const loadTracker = createLoadTracker();
const isLoading = ref(true);
const policies = ref<any[]>([]);
const entries = ref<any[]>([]);
const summary = ref<any>(null);
const products = ref<any[]>([]);
const policiesPagination = ref<any>({ page: 1, limit: 10, total: 0, totalPages: 1 });

const drawerOpen = ref(false);
const editing = ref<any>(null);
const deleting = ref<any>(null);
const saving = ref(false);

/** 表单状态 —— 与旧版 `blankPolicy()` 字段一一对应。 */
const f = ref<any>(blankPolicy());
const tiers = ref<any[]>([]);
const creditRules = ref<any[]>([]);

function blankPolicy() {
  return {
    name: '', code: '', scope: 'ALL', product: '', category: '',
    baseType: 'NET', customerScope: 'ALL', rate: 0, useTiers: false,
    minBaseAmount: 0, capAmount: 0, floorAmount: 0,
    excludeNegativeMargin: true, priority: 0, isActive: true,
    effectiveFrom: '', effectiveTo: '', notes: ''
  };
}

const activeTab = computed(() => queryValue(route.query.tab) || 'policies');
const currency = computed(() => summary.value?.currency || 'USD');

const creditSplitTotal = computed(() =>
  creditRules.value.reduce((sum, rule) => sum + (Number(rule.share_percent) || 0), 0),
);

/** 旧版 `getProductName()`。 */
function getProductName(policy: any): string {
  if (policy.product_name) return policy.product_name;
  return products.value.find((p: any) => p.id === policy.product)?.name || '';
}

// ---------------------------------------------------------------------------
// Load
// ---------------------------------------------------------------------------
/** 旧版 `buildQueryParams({ page, limit })`。 */
function buildQueryParams(page: number, limit: number): string {
  const params = new URLSearchParams();
  params.append('limit', limit.toString());
  params.append('offset', ((page - 1) * limit).toString());
  return params.toString();
}

/** 旧版 `extractPagination()` —— 默认 limit 为 10。 */
function extractPagination(response: any, lim = 10) {
  const total = response.count || 0;
  const totalPages = Math.ceil(total / lim);

  let currentPage = 1;
  if (response.next) {
    const url = new URL(response.next, 'http://localhost');
    const offset = parseInt(url.searchParams.get('offset') || '0');
    currentPage = Math.floor(offset / lim);
  } else if (response.previous) {
    const url = new URL(response.previous, 'http://localhost');
    const offset = parseInt(url.searchParams.get('offset') || '0');
    currentPage = Math.floor(offset / lim) + 2;
  }

  return {
    page: currentPage,
    limit: lim,
    total,
    totalPages,
    hasNext: response.next !== null,
    hasPrevious: response.previous !== null,
  };
}

async function loadData() {
  loadTracker.begin();
  try {
    const page = parseInt(queryValue(route.query.page) || '1');
    const limit = parseInt(queryValue(route.query.limit) || '10');
    const query = buildQueryParams(page, limit);

    const [policiesRes, entriesRes, summaryRes, productsRes] = await Promise.all([
      api.get(`/commission/policies/?${query}`).catch(() => ({ count: 0, results: [] })),
      api.get(`/commission/entries/?${query}`).catch(() => ({ count: 0, results: [] })),
      api.get('/commission/summary/').catch(() => null),
      api.get('/invoices/products/?limit=500').catch(() => ({ results: [] })),
    ]);

    policies.value = policiesRes?.results || [];
    policiesPagination.value = extractPagination(policiesRes);
    entries.value = entriesRes?.results || [];
    summary.value = summaryRes;
    products.value = productsRes?.results || [];

    isLoading.value = false;
    loadTracker.end(true);
  } catch (err) {
    console.error('Error loading commission data:', err);
    toast.error(normalizeError(err));
    isLoading.value = false;
    loadTracker.end(false);
  }
}

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------
/** 旧版 `switchTab()` —— `goto('/commission?tab=…', { replaceState: true })`。 */
async function switchTab(tab: string) {
  await router.replace({ path: '/commission', query: { tab } });
  await loadData();
}

/** 旧版 `handlePageChange()`。 */
async function handlePageChange(newPage: number) {
  await router.replace({
    path: '/commission',
    query: { tab: activeTab.value, page: String(newPage) },
  });
  await loadData();
}

// ---------------------------------------------------------------------------
// Drawer
// ---------------------------------------------------------------------------
function openCreate() {
  if (!isAdmin) return;
  editing.value = null;
  f.value = blankPolicy();
  tiers.value = [];
  creditRules.value = [
    { role: 'ACCOUNT_OWNER', share_percent: 100 },
    { role: 'LEAD_SOURCE', share_percent: 0 },
  ];
  drawerOpen.value = true;
}

function openEdit(policy: any) {
  if (!isAdmin) return;
  editing.value = policy;
  f.value = {
    name: policy.name, code: policy.code || '', scope: policy.scope,
    product: policy.product || '', category: policy.category || '',
    baseType: policy.base_type, customerScope: policy.customer_scope,
    rate: Number(policy.rate), useTiers: policy.use_tiers,
    minBaseAmount: Number(policy.min_base_amount), capAmount: Number(policy.cap_amount),
    floorAmount: Number(policy.floor_amount),
    excludeNegativeMargin: policy.exclude_negative_margin,
    priority: policy.priority, isActive: policy.is_active,
    effectiveFrom: policy.effective_from || '', effectiveTo: policy.effective_to || '',
    notes: policy.notes || ''
  };
  tiers.value = (policy.tiers || []).map((t: any) => ({
    min_amount: Number(t.min_amount),
    max_amount: t.max_amount == null ? '' : Number(t.max_amount),
    rate: Number(t.rate),
  }));
  creditRules.value = (policy.credit_rules || []).length
    ? policy.credit_rules.map((r: any) => ({ role: r.role, share_percent: Number(r.share_percent) }))
    : [
        { role: 'ACCOUNT_OWNER', share_percent: 100 },
        { role: 'LEAD_SOURCE', share_percent: 0 },
      ];
  drawerOpen.value = true;
}

function closeDrawer() {
  drawerOpen.value = false;
}

/** 旧版 `toPayload()` —— 字段名逐字照搬。 */
function toPayload() {
  const form = f.value;
  return {
    name: (form.name || '').trim(),
    code: (form.code || '').trim(),
    scope: form.scope || 'ALL',
    product: form.product || null,
    category: (form.category || '').trim(),
    base_type: form.baseType || 'NET',
    customer_scope: form.customerScope || 'ALL',
    rate: Number(form.rate) || 0,
    use_tiers: form.useTiers === true,
    min_base_amount: Number(form.minBaseAmount) || 0,
    cap_amount: Number(form.capAmount) || 0,
    floor_amount: Number(form.floorAmount) || 0,
    exclude_negative_margin: form.excludeNegativeMargin === true,
    priority: Number(form.priority) || 0,
    is_active: form.isActive !== false,
    effective_from: form.effectiveFrom || null,
    effective_to: form.effectiveTo || null,
    notes: form.notes || '',
    tiers: tiers.value.map((tier: any) => ({
      min_amount: Number(tier.min_amount) || 0,
      max_amount:
        tier.max_amount === '' || tier.max_amount === null || tier.max_amount === undefined
          ? null
          : Number(tier.max_amount),
      rate: Number(tier.rate) || 0,
    })),
    credit_rules: creditRules.value.map((rule: any) => ({
      role: rule.role,
      share_percent: Number(rule.share_percent) || 0,
    })),
  };
}

/** 旧版抽屉表单提交（`use:enhance`）。 */
async function submitPolicy() {
  if (creditRules.value.length && Math.abs(creditSplitTotal.value - 100) > 0.01) {
    toast.error(tr('creditSplitInvalid', { total: creditSplitTotal.value }));
    return;
  }
  saving.value = true;
  try {
    const payload = toPayload();
    if (editing.value) {
      await api.put(`/commission/policies/${editing.value.id}/`, payload);
    } else {
      await api.post('/commission/policies/', payload);
    }
    toast.success(activeTab.value === 'policies' ? tr('policyName') : tr('commission'));
    drawerOpen.value = false;
    deleting.value = null;
    await loadData();
  } catch (err) {
    toast.error(normalizeError(err) || (editing.value ? 'Failed to update policy' : 'Failed to create policy'));
  } finally {
    saving.value = false;
  }
}

/** 旧版 `?/delete` action —— 需要 `confirm=true`。 */
async function confirmDelete() {
  if (!deleting.value) return;
  try {
    await api.delete(`/commission/policies/${deleting.value.id}/?confirm=true`);
    toast.success(activeTab.value === 'policies' ? tr('policyName') : tr('commission'));
    deleting.value = null;
    await loadData();
  } catch (err) {
    toast.error(normalizeError(err) || 'Failed to delete policy');
  }
}

/** 旧版 rate 输入框：整数化。 */
function onRateInput(e: Event) {
  const el = e.target as HTMLInputElement;
  const v = Math.round(Number(el.value) || 0);
  el.value = String(v);
  f.value.rate = v;
}

/** 旧版阶梯 rate 输入框：整数化。 */
function onTierRateInput(e: Event, tier: any) {
  const el = e.target as HTMLInputElement;
  const v = Math.round(Number(el.value) || 0);
  el.value = String(v);
  tier.rate = v;
}

function addTier() {
  tiers.value = [...tiers.value, { min_amount: 0, max_amount: '', rate: 0 }];
}

function removeTier(index: number) {
  tiers.value = tiers.value.filter((_, idx) => idx !== index);
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------
onMounted(() => {
  void loadData();
});

// <svelte:head><title> equivalent, kept reactive to the UI language.
watch(
  () => tr('commission'),
  (title) => setPageMeta(`${title} | openCRM`),
  { immediate: true },
);
</script>

<template>
  <PageHeader :title="tr('commission')" :subtitle="tr('commissionPolicies')" />

  <div class="flex min-h-0 flex-1 flex-col">
    <!-- Tabs -->
    <div class="mb-4 flex gap-1 border-b border-[var(--border-default)]">
      <button
        type="button"
        :class="'border-b-2 px-4 py-2 text-sm font-medium transition-colors ' + (activeTab === 'policies'
          ? 'border-[var(--color-primary-default)] text-[var(--color-primary-default)]'
          : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]')"
        @click="switchTab('policies')"
      >
        {{ tr('commissionPolicies') }}
      </button>
      <button
        type="button"
        :class="'border-b-2 px-4 py-2 text-sm font-medium transition-colors ' + (activeTab === 'mine'
          ? 'border-[var(--color-primary-default)] text-[var(--color-primary-default)]'
          : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]')"
        @click="switchTab('mine')"
      >
        {{ tr('myCommission') }}
      </button>
    </div>

    <template v-if="activeTab === 'policies'">
      <div class="mb-4 flex items-center justify-between">
        <p class="text-sm text-[var(--text-secondary)]">{{ policies.length }} {{ tr('commissionPolicies') }}</p>
        <Button v-if="isAdmin" class="gap-2" @click="openCreate">
          <Plus class="h-4 w-4" />
          {{ tr('newPolicy') }}
        </Button>
      </div>

      <template v-if="!isLoading">
        <div
          v-if="policies.length === 0"
          class="rounded-lg border border-dashed border-[var(--border-default)] py-16 text-center text-sm text-[var(--text-secondary)]"
        >
          {{ tr('noPolicies') }}
        </div>
        <div v-else class="overflow-hidden rounded-lg border border-[var(--border-default)]">
          <table class="w-full border-collapse text-sm">
            <thead class="bg-[var(--surface-sunken)]">
              <tr>
                <th class="px-4 py-3 text-left font-medium">{{ tr('policyName') }}</th>
                <th class="px-4 py-3 text-left font-medium">{{ tr('scope') }}</th>
                <th class="px-4 py-3 text-left font-medium">{{ tr('productName') }}</th>
                <th class="px-4 py-3 text-left font-medium">{{ tr('baseType') }}</th>
                <th class="px-4 py-3 text-left font-medium">{{ tr('commissionRate') }}</th>
                <th class="px-4 py-3 text-left font-medium">{{ tr('customerScope') }}</th>
                <th class="px-4 py-3 text-left font-medium">{{ tr('status') || 'Status' }}</th>
                <th class="px-4 py-3 text-right font-medium"></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="policy in policies" :key="policy.id" class="border-t border-[var(--border-default)]">
                <td class="px-4 py-3">
                  <div class="font-medium text-[var(--text-primary)]">{{ policy.name }}</div>
                  <div v-if="policy.code" class="text-xs text-[var(--text-tertiary)]">{{ policy.code }}</div>
                </td>
                <td class="px-4 py-3">
                  {{ SCOPES.find((x) => x.value === policy.scope)?.label() || policy.scope }}
                </td>
                <td class="px-4 py-3">
                  <span v-if="getProductName(policy)" class="text-[var(--text-primary)]">
                    {{ getProductName(policy) }}
                  </span>
                  <span v-else class="text-[var(--text-tertiary)]">—</span>
                </td>
                <td class="px-4 py-3">
                  {{ BASE_TYPES.find((x) => x.value === policy.base_type)?.label() || policy.base_type }}
                </td>
                <td class="px-4 py-3">
                  {{ policy.rate }}%<span v-if="policy.use_tiers" class="ml-1 text-xs text-[var(--text-tertiary)]"
                    >({{ tr('tiers') }})</span
                  >
                </td>
                <td class="px-4 py-3">
                  {{
                    CUSTOMER_SCOPES.find((x) => x.value === policy.customer_scope)?.label() ||
                    policy.customer_scope
                  }}
                </td>
                <td class="px-4 py-3">
                  <span
                    class="rounded-full px-2 py-0.5 text-xs"
                    :class="policy.is_active
                      ? 'bg-green-100 text-green-700 dark:bg-green-900/30'
                      : 'bg-gray-100 text-gray-600'"
                  >
                    {{ policy.is_active ? 'Active' : 'Inactive' }}
                  </span>
                </td>
                <td class="px-4 py-3 text-right">
                  <div v-if="isAdmin" class="flex justify-end gap-1">
                    <Button variant="ghost" size="sm" @click="openEdit(policy)">
                      {{ tr('edit') || 'Edit' }}
                    </Button>
                    <Button variant="ghost" size="sm" @click="deleting = policy">
                      <Trash2 class="h-4 w-4 text-red-500" />
                    </Button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-if="policiesPagination?.totalPages > 1" class="mt-4">
          <Pagination
            :page="policiesPagination.page"
            :limit="policiesPagination.limit"
            :total="policiesPagination.total"
            :on-page-change="handlePageChange"
          />
        </div>
      </template>
    </template>

    <template v-else>
      <!-- Summary cards -->
      <div class="mb-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        <div class="rounded-xl border border-[var(--border-default)] bg-[var(--surface-default)] p-5">
          <p class="text-sm text-[var(--text-secondary)]">{{ tr('provisional') }}</p>
          <p class="mt-2 text-2xl font-bold">
            {{ formatCurrency(Number(summary?.provisional || 0), currency) }}
          </p>
        </div>
        <div class="rounded-xl border border-[var(--border-default)] bg-[var(--surface-default)] p-5">
          <p class="text-sm text-[var(--text-secondary)]">{{ tr('earned') }}</p>
          <p class="mt-2 text-2xl font-bold">
            {{ formatCurrency(Number(summary?.earned || 0), currency) }}
          </p>
        </div>
        <div class="rounded-xl border border-[var(--border-default)] bg-[var(--surface-default)] p-5">
          <p class="text-sm text-[var(--text-secondary)]">{{ tr('totalCommission') }}</p>
          <p class="mt-2 text-2xl font-bold text-[var(--color-primary-default)]">
            {{ formatCurrency(Number(summary?.total || 0), currency) }}
          </p>
        </div>
      </div>

      <div class="mb-4 text-sm text-[var(--text-secondary)]">
        {{ tr('myCommission') }} · {{ entries.length }}
      </div>
      <template v-if="!isLoading">
        <div
          v-if="entries.length === 0"
          class="rounded-lg border border-dashed border-[var(--border-default)] py-16 text-center text-sm text-[var(--text-secondary)]"
        >
          {{ tr('noEntries') }}
        </div>
        <div v-else class="overflow-hidden rounded-lg border border-[var(--border-default)]">
          <table class="w-full border-collapse text-sm">
            <thead class="bg-[var(--surface-sunken)]">
              <tr>
                <th class="px-4 py-3 text-left font-medium">{{ tr('invoice') }}</th>
                <th class="px-4 py-3 text-left font-medium">{{ tr('stage') }}</th>
                <th class="px-4 py-3 text-left font-medium">{{ tr('baseType') }}</th>
                <th class="px-4 py-3 text-right font-medium">{{ tr('baseAmount') || 'Base' }}</th>
                <th class="px-4 py-3 text-right font-medium">{{ tr('commissionRate') }}</th>
                <th class="px-4 py-3 text-right font-medium">{{ tr('totalCommission') }}</th>
                <th class="px-4 py-3 text-left font-medium">{{ tr('createdAt') || 'Date' }}</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="entry in entries"
                :key="entry.id"
                class="border-t border-[var(--border-default)]"
              >
                <td class="px-4 py-3 font-medium">{{ entry.invoice_number }}</td>
                <td class="px-4 py-3">
                  <span
                    class="rounded-full px-2 py-0.5 text-xs"
                    :class="entry.stage === 'EARNED' ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-blue-700'"
                  >
                    {{ entry.stage === 'EARNED' ? tr('earned') : tr('provisional') }}
                  </span>
                </td>
                <td class="px-4 py-3">{{ entry.policy_name_snapshot }}</td>
                <td class="px-4 py-3 text-right">
                  {{ formatCurrency(Number(entry.base_amount), entry.currency) }}
                </td>
                <td class="px-4 py-3 text-right">{{ entry.rate }}%</td>
                <td
                  class="px-4 py-3 text-right font-medium"
                  :class="entry.amount < 0 ? 'text-red-500' : ''"
                >
                  {{ formatCurrency(Number(entry.amount), entry.currency) }}
                </td>
                <td class="px-4 py-3">{{ formatDate(entry.created_at) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </template>
  </div>

  <!-- Policy editor drawer -->
  <div v-if="drawerOpen" class="fixed inset-0 z-50 flex" role="presentation">
    <button class="absolute inset-0 bg-black/40" aria-label="Close" @click="closeDrawer"></button>
    <div class="relative ml-auto flex h-full w-full max-w-xl flex-col bg-[var(--surface-default)] shadow-xl">
      <div class="flex items-center justify-between border-b border-[var(--border-default)] px-5 py-4">
        <h2 class="text-lg font-semibold">{{ editing ? tr('editPolicy') : tr('newPolicy') }}</h2>
        <button
          class="rounded p-1 hover:bg-[var(--surface-sunken)]"
          aria-label="Close"
          @click="closeDrawer"
        >
          <X class="h-5 w-5" />
        </button>
      </div>

      <form
        class="flex min-h-0 flex-1 flex-col"
        method="POST"
        :action="editing ? '?/update' : '?/create'"
        @submit.prevent="submitPolicy"
      >
        <input v-if="editing" type="hidden" name="id" :value="editing.id" />
        <input type="hidden" name="tiers" :value="JSON.stringify(tiers)" />
        <input type="hidden" name="creditRules" :value="JSON.stringify(creditRules)" />

        <div class="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div class="grid grid-cols-2 gap-4">
            <label class="block text-sm">
              <span class="mb-1 block text-[var(--text-secondary)]">{{ tr('policyName') }} *</span>
              <input
                name="name"
                v-model="f.name"
                required
                class="w-full rounded-lg border border-[var(--border-default)] bg-transparent px-3 py-2"
              />
            </label>
            <label class="block text-sm">
              <span class="mb-1 block text-[var(--text-secondary)]">{{ tr('policyCode') }}</span>
              <input
                name="code"
                v-model="f.code"
                class="w-full rounded-lg border border-[var(--border-default)] bg-transparent px-3 py-2"
              />
            </label>
          </div>

          <div class="grid grid-cols-3 gap-4">
            <label class="block text-sm">
              <span class="mb-1 block text-[var(--text-secondary)]">{{ tr('scope') }}</span>
              <select
                name="scope"
                v-model="f.scope"
                class="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-default)] px-3 py-2"
              >
                <option v-for="s in SCOPES" :key="s.value" :value="s.value">{{ s.label() }}</option>
              </select>
            </label>
            <label v-if="f.scope === 'PRODUCT'" class="block text-sm">
              <span class="mb-1 block text-[var(--text-secondary)]">{{ tr('product') }}</span>
              <select
                name="product"
                v-model="f.product"
                class="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-default)] px-3 py-2"
              >
                <option value="">-</option>
                <option v-for="p in products" :key="p.id" :value="p.id">{{ p.name }}</option>
              </select>
            </label>
            <label v-else-if="f.scope === 'CATEGORY'" class="block text-sm">
              <span class="mb-1 block text-[var(--text-secondary)]">{{ tr('category') }}</span>
              <input
                name="category"
                v-model="f.category"
                class="w-full rounded-lg border border-[var(--border-default)] bg-transparent px-3 py-2"
              />
            </label>
          </div>

          <div class="grid grid-cols-3 gap-4">
            <label class="block text-sm">
              <span class="mb-1 block text-[var(--text-secondary)]">{{ tr('baseType') }}</span>
              <select
                name="baseType"
                v-model="f.baseType"
                class="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-default)] px-3 py-2"
              >
                <option v-for="b in BASE_TYPES" :key="b.value" :value="b.value">{{ b.label() }}</option>
              </select>
            </label>
            <label class="block text-sm">
              <span class="mb-1 block text-[var(--text-secondary)]">{{ tr('customerScope') }}</span>
              <select
                name="customerScope"
                v-model="f.customerScope"
                class="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-default)] px-3 py-2"
              >
                <option v-for="c in CUSTOMER_SCOPES" :key="c.value" :value="c.value">
                  {{ c.label() }}
                </option>
              </select>
            </label>
            <label class="block text-sm">
              <span class="mb-1 block text-[var(--text-secondary)]">{{ tr('commissionRate') }} (%)</span>
              <input
                name="rate"
                type="number"
                step="1"
                min="0"
                max="99"
                v-model.number="f.rate"
                @input="onRateInput"
                class="w-full rounded-lg border border-[var(--border-default)] bg-transparent px-3 py-2"
              />
            </label>
          </div>

          <div class="grid grid-cols-3 gap-4">
            <label class="block text-sm">
              <span class="mb-1 block text-[var(--text-secondary)]"
                >{{ tr('capAmount') }} ({{ tr('amount') }}, 0=∞)</span
              >
              <input
                name="capAmount"
                type="number"
                step="0.01"
                min="0"
                v-model.number="f.capAmount"
                class="w-full rounded-lg border border-[var(--border-default)] bg-transparent px-3 py-2"
              />
            </label>
            <label class="block text-sm">
              <span class="mb-1 block text-[var(--text-secondary)]"
                >{{ tr('floorAmount') }} ({{ tr('amount') }})</span
              >
              <input
                name="floorAmount"
                type="number"
                step="0.01"
                min="0"
                v-model.number="f.floorAmount"
                class="w-full rounded-lg border border-[var(--border-default)] bg-transparent px-3 py-2"
              />
            </label>
            <label class="block text-sm">
              <span class="mb-1 block text-[var(--text-secondary)]">{{ tr('priority') }}</span>
              <input
                name="priority"
                type="number"
                v-model.number="f.priority"
                class="w-full rounded-lg border border-[var(--border-default)] bg-transparent px-3 py-2"
              />
            </label>
          </div>

          <div class="flex flex-wrap gap-5 text-sm">
            <label class="flex items-center gap-2">
              <input name="useTiers" type="checkbox" value="true" v-model="f.useTiers" />
              {{ tr('useTiers') }}
            </label>
            <label class="flex items-center gap-2">
              <input
                name="excludeNegativeMargin"
                type="checkbox"
                value="true"
                v-model="f.excludeNegativeMargin"
              />
              {{ tr('excludeNegativeMargin') }}
            </label>
            <label class="flex items-center gap-2">
              <input type="checkbox" v-model="f.isActive" />
              {{ tr('active') }}
            </label>
          </div>

          <!-- Tiers editor -->
          <div class="rounded-lg border border-[var(--border-default)] p-3">
            <div class="mb-2 flex items-center justify-between">
              <h3 class="text-sm font-semibold">{{ tr('tiers') }}</h3>
              <Button type="button" variant="ghost" size="sm" @click="addTier">
                <Plus class="mr-1 h-3 w-3" />{{ tr('tiers') }}
              </Button>
            </div>
            <div
              v-for="(tier, i) in tiers"
              :key="i"
              class="mb-2 grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2"
            >
              <label class="block text-xs"
                ><span class="mb-1 block text-[var(--text-secondary)]">{{ tr('minAmount') }}</span>
                <input
                  type="number"
                  step="0.01"
                  v-model.number="tier.min_amount"
                  class="w-full rounded border border-[var(--border-default)] bg-transparent px-2 py-1.5"
                /></label
              >
              <label class="block text-xs"
                ><span class="mb-1 block text-[var(--text-secondary)]">{{ tr('maxAmount') }}</span>
                <input
                  type="number"
                  step="0.01"
                  v-model.number="tier.max_amount"
                  class="w-full rounded border border-[var(--border-default)] bg-transparent px-2 py-1.5"
                /></label
              >
              <label class="block text-xs"
                ><span class="mb-1 block text-[var(--text-secondary)]"
                  >{{ tr('commissionRate') }} (%)</span
                >
                <input
                  type="number"
                  step="1"
                  min="0"
                  max="99"
                  v-model.number="tier.rate"
                  @input="(e) => onTierRateInput(e, tier)"
                  class="w-full rounded border border-[var(--border-default)] bg-transparent px-2 py-1.5"
                /></label
              >
              <button
                type="button"
                class="mb-1 rounded p-1.5 hover:bg-[var(--surface-sunken)]"
                @click="removeTier(i)"
              >
                <X class="h-4 w-4 text-red-500" />
              </button>
            </div>
          </div>

          <!-- Credit rules editor -->
          <div class="rounded-lg border border-[var(--border-default)] p-3">
            <h3 class="mb-2 text-sm font-semibold">{{ tr('creditRules') }}</h3>
            <div v-for="(rule, i) in creditRules" :key="i" class="mb-2 grid grid-cols-[1fr_1fr] items-end gap-2">
              <label class="block text-xs"
                ><span class="mb-1 block text-[var(--text-secondary)]">{{ tr('role') }}</span>
                <select
                  v-model="rule.role"
                  class="w-full rounded border border-[var(--border-default)] bg-[var(--surface-default)] px-2 py-1.5"
                >
                  <option v-for="r in ROLES" :key="r.value" :value="r.value">{{ r.label() }}</option>
                </select></label
              >
              <label class="block text-xs"
                ><span class="mb-1 block text-[var(--text-secondary)]">{{ tr('sharePercent') }}</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  v-model.number="rule.share_percent"
                  class="w-full rounded border border-[var(--border-default)] bg-transparent px-2 py-1.5"
                /></label
              >
            </div>
            <div v-if="creditRules.length" class="mt-1 flex justify-end text-xs">
              <span
                :class="Math.abs(creditSplitTotal - 100) <= 0.01
                  ? 'text-[var(--color-success-default)]'
                  : 'text-destructive'"
              >
                {{ tr('total') }} {{ creditSplitTotal }}%
              </span>
            </div>
          </div>
        </div>

        <div class="flex justify-end gap-2 border-t border-[var(--border-default)] px-5 py-4">
          <Button type="button" variant="outline" @click="closeDrawer">Cancel</Button>
          <Button type="submit" :disabled="saving">
            <Loader2 v-if="saving" class="mr-2 h-4 w-4 animate-spin" />
            Save
          </Button>
        </div>
      </form>
    </div>
  </div>

  <!-- Delete confirmation (required for dangerous operations) -->
  <div
    v-if="deleting"
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
    role="presentation"
  >
    <div class="w-full max-w-md rounded-xl bg-[var(--surface-default)] p-6 shadow-xl">
      <h2 class="text-lg font-semibold">{{ tr('delete') || 'Delete' }}</h2>
      <p class="mt-2 text-sm text-[var(--text-secondary)]">{{ tr('deleteConfirm') }}</p>
      <p class="mt-1 text-sm font-medium">{{ deleting.name }}</p>
      <form class="mt-5 flex justify-end gap-2" method="POST" action="?/delete" @submit.prevent="confirmDelete">
        <input type="hidden" name="id" :value="deleting.id" />
        <input type="hidden" name="confirm" value="true" />
        <Button type="button" variant="outline" @click="deleting = null">Cancel</Button>
        <Button type="submit" variant="destructive">{{ tr('delete') || 'Delete' }}</Button>
      </form>
    </div>
  </div>
</template>
