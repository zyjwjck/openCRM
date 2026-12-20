<script setup lang="ts">
/**
 * Opportunities 列表页 —— 旧版 `frontend/src/routes/(app)/opportunities/+page.svelte`
 * 与 `+page.server.js` 的 Vue 版。
 *
 * 与旧版的差异（均为 SvelteKit → SPA 的机制差异，非样式差异）：
 *   1. server load → 客户端 `loadData()`：查询参数拼装、接口调用与数据转换逐字沿用
 *      旧版 `+page.server.js`。
 *   2. `use:enhance` 表单动作 → 直接调用 API（create / update / delete / line-items /
 *      createInvoice），请求体字段名与旧版 server action 转换后的结果一致。
 *   3. `goto(url, { invalidateAll: true })` → `router.replace()` + 自行重新取数。
 *   4. `invalidateAll()` → `loadData()`；抽屉打开期间由 AutoRefresh 暂停轮询。
 */
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { toast } from 'vue-sonner';
import {
  Plus,
  Eye,
  Building2,
  Target,
  DollarSign,
  Calendar,
  Percent,
  Users,
  Briefcase,
  Globe,
  FileText,
  Trophy,
  XCircle,
  Banknote,
  Contact,
  Tags,
  Filter,
  Package,
  Trash2,
  Receipt,
} from 'lucide-vue-next';
import api from '@/api';
import PageHeader from '@/components/layout/PageHeader.vue';
import Button from '@/components/ui/button/Button.vue';
import DropdownMenu from '@/components/ui/dropdown-menu/DropdownMenu.vue';
import CrmTable from '@/components/ui/crm-table/CrmTable.vue';
import CrmDrawer from '@/components/ui/crm-drawer/CrmDrawer.vue';
import CommentSection from '@/components/ui/comment-section/CommentSection.vue';
import { FilterBar, SearchInput, DateRangeFilter, TagFilter } from '@/components/ui/filter';
import Pagination from '@/components/ui/pagination/Pagination.vue';
import Input from '@/components/ui/input/Input.vue';
import Select from '@/components/ui/select/Select.vue';
import AlertDialog from '@/components/ui/alert-dialog/AlertDialog.vue';
import AutoRefresh from '@/components/common/AutoRefresh.vue';
import { formatCurrency, formatRelativeDate } from '@/lib/formatting';
import { OPPORTUNITY_TYPES, OPPORTUNITY_SOURCES, CURRENCY_CODES } from '@/lib/constants/filters';
import { orgSettings } from '@/stores/org';
import { t, lang } from '@/lib/i18n';
import { createLoadTracker } from '@/lib/loading';
import { setPageMeta } from '@/lib/utils';

const route = useRoute();
const router = useRouter();

/** i18n 包装：保持与旧版 `t(key)` 相同的取值方式，并随语言切换刷新。 */
const tr = (key: string, params?: Record<string, string | number>) => t(key, params, lang.value);

// 列可见性配置（与旧版 localStorage key 完全一致）
const STORAGE_KEY = 'opportunities-crm-columns';

type ColumnType = 'text' | 'email' | 'number' | 'date' | 'select' | 'checkbox' | 'relation';

interface ColumnDef {
  key: string;
  label: string;
  type?: ColumnType;
  width?: string;
  options?: { value: string; label?: string; labelKey?: string; color?: string }[];
  editable?: boolean;
  canHide?: boolean;
  emptyText?: string;
  format?: (value: any, row?: any) => string;
  getValue?: (row: any) => any;
  relationIcon?: string;
}

// ---------------------------------------------------------------- 选项

// Stage options with colors - using design system tokens
const stageOptions = computed(() => [
  {
    value: 'PROSPECTING',
    label: tr('stageProspecting'),
    color: 'bg-[var(--stage-new-bg)] text-[var(--stage-new)] dark:bg-[var(--stage-new)]/15',
  },
  {
    value: 'QUALIFICATION',
    label: tr('stageQualification'),
    color: 'bg-[var(--stage-qualified-bg)] text-[var(--stage-qualified)] dark:bg-[var(--stage-qualified)]/15',
  },
  {
    value: 'PROPOSAL',
    label: tr('stageProposal'),
    color: 'bg-[var(--stage-proposal-bg)] text-[var(--stage-proposal)] dark:bg-[var(--stage-proposal)]/15',
  },
  {
    value: 'NEGOTIATION',
    label: tr('stageNegotiation'),
    color: 'bg-[var(--stage-negotiation-bg)] text-[var(--stage-negotiation)] dark:bg-[var(--stage-negotiation)]/15',
  },
  {
    value: 'CLOSED_WON',
    label: tr('stageWon'),
    color: 'bg-[var(--stage-won-bg)] text-[var(--stage-won)] dark:bg-[var(--stage-won)]/15',
  },
  {
    value: 'CLOSED_LOST',
    label: tr('stageLost'),
    color: 'bg-[var(--stage-lost-bg)] text-[var(--stage-lost)] dark:bg-[var(--stage-lost)]/15',
  },
]);

// Type options - using design system tokens
const typeOptions = computed(() =>
  OPPORTUNITY_TYPES.map((t) => ({
    value: t.value,
    label: t.label,
    color: 'bg-[var(--surface-sunken)] text-[var(--text-secondary)]',
  })),
);

// Source options - using design system tokens
const sourceOptions = computed(() =>
  OPPORTUNITY_SOURCES.map((s) => ({
    value: s.value,
    label: s.label,
    color:
      'bg-[var(--color-primary-light)] text-[var(--color-primary-default)] dark:bg-[var(--color-primary-default)]/15',
  })),
);

// Currency options - using design system tokens
const currencyOptions = computed(() =>
  CURRENCY_CODES.filter((c) => c.value).map((c) => ({
    value: c.value,
    label: c.label,
    color: 'bg-[var(--surface-sunken)] text-[var(--text-secondary)]',
  })),
);

// ---------------------------------------------------------------- 表格列

const columns = computed<ColumnDef[]>(() => [
  {
    key: 'name',
    label: tr('opportunity'),
    type: 'text',
    width: 'w-48',
    canHide: false,
    emptyText: 'Untitled',
  },
  {
    key: 'account',
    label: tr('account'),
    type: 'relation',
    width: 'w-40',
    relationIcon: 'building',
    editable: false,
    getValue: (row: any) => row.account?.name,
    emptyText: '',
  },
  {
    key: 'amount',
    label: tr('amount'),
    type: 'number',
    width: 'w-32',
    format: (value, row) => formatAmount(value, row?.currency),
  },
  { key: 'stage', label: tr('stage'), type: 'select', options: stageOptions.value, width: 'w-32' },
  { key: 'closedOn', label: tr('close_date'), type: 'date', width: 'w-36' },
  {
    key: 'assignedTo',
    label: tr('assigned_to'),
    type: 'relation',
    width: 'w-40',
    relationIcon: 'user',
    editable: false,
    getValue: (row: any) => {
      const users = row.assignedTo || [];
      if (users.length === 0) return null;
      if (users.length === 1) return users[0].name;
      return `${users[0].name} +${users.length - 1}`;
    },
    emptyText: '',
  },
  // Hidden by default
  {
    key: 'probability',
    label: tr('probability'),
    type: 'number',
    width: 'w-28',
    canHide: true,
    format: (value) => (value != null ? `${value}%` : '-'),
  },
  {
    key: 'opportunityType',
    label: tr('type'),
    type: 'select',
    options: typeOptions.value,
    width: 'w-32',
    canHide: true,
  },
]);

// Default visible columns (excludes probability and type)
const DEFAULT_VISIBLE_COLUMNS = ['name', 'account', 'amount', 'stage', 'closedOn', 'assignedTo'];

const visibleColumns = ref<string[]>([...DEFAULT_VISIBLE_COLUMNS]);
const currentUser = ref<any>(null);

function toggleColumn(key: string) {
  const col = columns.value.find((c) => c.key === key);
  if (col?.canHide === false) return;

  if (visibleColumns.value.includes(key)) {
    visibleColumns.value = visibleColumns.value.filter((k) => k !== key);
  } else {
    visibleColumns.value = [...visibleColumns.value, key];
  }
}

watch(
  visibleColumns,
  (cols) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cols));
    }
  },
  { deep: true },
);

function getCurrentUser(): any {
  try {
    return JSON.parse(localStorage.getItem('user') || 'null');
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- 数据加载

const data = ref<Record<string, any>>({
  opportunities: [],
  pagination: { page: 1, limit: 10, total: 0, totalPages: 0 },
  stats: { total: 0, totalValue: 0, wonValue: 0, pipeline: 0 },
  options: { accounts: [], contacts: [], tags: [], users: [], teams: [], products: [] },
  filters: {
    search: '',
    stage: '',
    account: '',
    assigned_to: [] as string[],
    tags: [] as string[],
    created_at_gte: '',
    created_at_lte: '',
    closed_on_gte: '',
    closed_on_lte: '',
  },
});

/**
 * 数据尚未到达时不要渲染空状态：旧版是 SSR，首屏直接带数据，
 * 而 SPA 会先渲染一帧“空列表”，再被真实数据替换。
 */
const isLoading = ref(true);
const loadTracker = createLoadTracker();

function queryValue(name: string): string {
  const raw = route.query[name];
  if (raw === undefined || raw === null) return '';
  return Array.isArray(raw) ? String(raw[0] ?? '') : String(raw);
}

function queryList(name: string): string[] {
  const raw = route.query[name];
  if (raw === undefined || raw === null) return [];
  return Array.isArray(raw) ? raw.map(String) : [String(raw)];
}

/**
 * 上一次取数时对应的 URL。用于区分「我们自己发起的导航」与「浏览器前进/后退」：
 * 前者已经手动调用过 loadData()，后者需要补一次取数（等价于旧版 SvelteKit
 * 自动重跑 load()）。
 */
let lastLoadedPath = '';

/** 我们自己发起的导航期间，抑制路由 watcher 的重复取数。 */
let internalNavigation = false;

/**
 * 复刻旧版 `+page.server.js` 的 load()：拼装查询参数、并行取数、逐字转换。
 */
async function loadData() {
  // 只有「首次」加载才把 document 标记为 loading：AutoRefresh（旧版的
  // invalidateAll）在后台刷新时保留旧数据，不会清空表格。
  loadTracker.begin();
  lastLoadedPath = route.fullPath;

  const page = parseInt(queryValue('page') || '1');
  const limit = parseInt(queryValue('limit') || '10');

  // Parse filter params from URL
  const filters = {
    search: queryValue('search'),
    stage: queryValue('stage'),
    account: queryValue('account'),
    assigned_to: queryList('assigned_to'),
    tags: queryList('tags'),
    created_at_gte: queryValue('created_at_gte'),
    created_at_lte: queryValue('created_at_lte'),
    closed_on_gte: queryValue('closed_on_gte'),
    closed_on_lte: queryValue('closed_on_lte'),
  };

  // Build query parameters for Django API（旧版 buildQueryParams({}) 会先写入
  // limit/offset，随后再 append 一次；Django QueryDict 取最后一份，等价于只写一次）
  const queryParams = new URLSearchParams();
  queryParams.append('limit', limit.toString());
  queryParams.append('offset', ((page - 1) * limit).toString());
  if (filters.search) queryParams.append('search', filters.search);
  if (filters.stage) queryParams.append('stage', filters.stage);
  if (filters.account) queryParams.append('account', filters.account);
  filters.assigned_to.forEach((id) => queryParams.append('assigned_to', id));
  filters.tags.forEach((id) => queryParams.append('tags', id));
  if (filters.created_at_gte) queryParams.append('created_at__gte', filters.created_at_gte);
  if (filters.created_at_lte) queryParams.append('created_at__lte', filters.created_at_lte);
  if (filters.closed_on_gte) queryParams.append('closed_on__gte', filters.closed_on_gte);
  if (filters.closed_on_lte) queryParams.append('closed_on__lte', filters.closed_on_lte);

  const queryString = queryParams.toString();

  let response: any = {};
  let teamsUsersResponse: any = { teams: [], profiles: [] };
  let productsResponse: any = { results: [] };

  try {
    // Fetch opportunities, teams/users, and products from Django API in parallel
    const [oppResponse, teamsUsers, products] = await Promise.all([
      api.get(`/opportunities/${queryString ? `?${queryString}` : ''}`),
      api.get('/users/get-teams-and-users/').catch((err) => {
        console.error('Failed to fetch teams/users:', err);
        return { teams: [], profiles: [] };
      }),
      api.get('/invoices/products/?is_active=true&limit=200').catch((err) => {
        console.error('Failed to fetch products:', err);
        return { results: [] };
      }),
    ]);
    response = oppResponse || {};
    teamsUsersResponse = teamsUsers || { teams: [], profiles: [] };
    productsResponse = products || { results: [] };
  } catch (err) {
    console.error('Error loading opportunities from API:', err);
    isLoading.value = false;
    loadTracker.end(false);
    return;
  }

  // Handle Django response structure
  let opportunities: any[] = [];
  if (response.opportunities) {
    opportunities = response.opportunities;
  } else if (Array.isArray(response)) {
    opportunities = response;
  } else if (response.results) {
    opportunities = response.results;
  }

  // Extract options from API response
  const accounts = (response.accounts_list || []).map((acc: any) => ({
    id: acc.id,
    name: acc.name,
  }));

  const contacts = (response.contacts_list || []).map((contact: any) => ({
    id: contact.id,
    name: `${contact.first_name || ''} ${contact.last_name || ''}`.trim(),
    email: contact.email,
  }));

  const tags = (response.tags || []).map((tag: any) => ({
    id: tag.id,
    name: tag.name,
    slug: tag.slug,
    color: tag.color || 'blue',
  }));

  // Extract users (profiles) from teams/users response
  const users = (teamsUsersResponse.profiles || []).map((profile: any) => ({
    id: profile.id,
    name: profile.user_details?.email || profile.email || 'Unknown',
    email: profile.user_details?.email || profile.email,
  }));

  // Extract teams from teams/users response
  const teams = (teamsUsersResponse.teams || []).map((team: any) => ({
    id: team.id,
    name: team.name,
  }));

  // Extract products from products response
  const products = (productsResponse.results || []).map((product: any) => ({
    id: product.id,
    name: product.name,
    sku: product.sku,
    price: product.price ? Number(product.price) : 0,
    currency: product.currency,
    category: product.category,
  }));

  // Transform Django opportunities with all fields
  const transformedOpportunities = opportunities.map((opp: any) => ({
    id: opp.id,
    name: opp.name,
    amount: opp.amount ? Number(opp.amount) : null,
    stage: opp.stage,
    opportunityType: opp.opportunity_type,
    currency: opp.currency,
    probability: opp.probability,
    leadSource: opp.lead_source,
    description: opp.description,
    closedOn: opp.closed_on,
    createdAt: opp.created_at,
    updatedAt: opp.updated_at,
    isActive: opp.is_active,
    createdOnArrow: opp.created_on_arrow,

    // Account
    account: opp.account
      ? {
          id: opp.account.id,
          name: opp.account.name,
          type: opp.account.type || opp.account.account_type,
        }
      : null,

    // Assigned users (multi)
    assignedTo: (opp.assigned_to || []).map((profile: any) => ({
      id: profile.id,
      name: profile.user_details?.email || profile.email || 'Unknown',
      email: profile.user_details?.email || profile.email,
    })),

    // Teams
    teams: (opp.teams || []).map((team: any) => ({
      id: team.id,
      name: team.name,
    })),

    // Contacts
    contacts: (opp.contacts || []).map((contact: any) => ({
      id: contact.id,
      firstName: contact.first_name,
      lastName: contact.last_name,
      email: contact.email,
    })),

    // Tags
    tags: (opp.tags || []).map((tag: any) => ({
      id: tag.id,
      name: tag.name,
      slug: tag.slug,
    })),

    // Closed by
    closedBy: opp.closed_by
      ? {
          id: opp.closed_by.id,
          name: opp.closed_by.user_details?.email || opp.closed_by.email,
        }
      : null,

    // Line Items / Products
    lineItems: (opp.line_items || []).map((item: any) => ({
      id: item.id,
      productId: item.product?.id || null,
      productName: item.product?.name || item.name,
      name: item.name,
      description: item.description,
      quantity: item.quantity ? Number(item.quantity) : 1,
      unitPrice: item.unit_price ? Number(item.unit_price) : 0,
      discountType: item.discount_type,
      discountValue: item.discount_value ? Number(item.discount_value) : 0,
      discountAmount: item.discount_amount ? Number(item.discount_amount) : 0,
      subtotal: item.subtotal ? Number(item.subtotal) : 0,
      total: item.total ? Number(item.total) : 0,
      order: item.order || 0,
    })),
    lineItemsTotal: opp.line_items_total ? Number(opp.line_items_total) : 0,
    amountSource: opp.amount_source || 'MANUAL',

    // Counts
    _count: {
      tasks: opp.task_count || 0,
      events: opp.event_count || 0,
    },
  }));

  // Calculate stats
  const stats = {
    total: transformedOpportunities.length,
    totalValue: transformedOpportunities.reduce((sum: number, opp: any) => sum + (opp.amount || 0), 0),
    wonValue: transformedOpportunities
      .filter((opp: any) => opp.stage === 'CLOSED_WON')
      .reduce((sum: number, opp: any) => sum + (opp.amount || 0), 0),
    pipeline: transformedOpportunities
      .filter((opp: any) => !['CLOSED_WON', 'CLOSED_LOST'].includes(opp.stage))
      .reduce((sum: number, opp: any) => sum + (opp.amount || 0), 0),
  };

  // Get total count from response
  const total = response.opportunities_count || response.count || transformedOpportunities.length;

  data.value = {
    opportunities: transformedOpportunities,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
    stats,
    options: {
      accounts,
      contacts,
      tags,
      users,
      teams,
      products,
    },
    filters,
  };

  // 客户名称可能在首屏数据到达前查询过一次，这里补一次。
  if (accountFromUrl.value && accountIdFromUrl.value) {
    fetchAccountName(accountIdFromUrl.value);
  }

  isLoading.value = false;
  loadTracker.end(true);
}

// 浏览器前进/后退造成的 URL 变化，等价于旧版 SvelteKit 自动重跑 load()。
// 我们自己发起的导航已经被抑制，不会触发重复请求。
watch(
  () => route.fullPath,
  (path) => {
    if (internalNavigation) return;
    if (path !== lastLoadedPath) void loadData();
  },
);

// ---------------------------------------------------------------- 派生数据

const opportunities = computed<any[]>(() => data.value.opportunities || []);
const pagination = computed<any>(
  () => data.value.pagination || { page: 1, limit: 10, total: 0, totalPages: 0 },
);
const stats = computed<any>(
  () => data.value.stats || { total: 0, totalValue: 0, wonValue: 0, pipeline: 0 },
);
const filters = computed<any>(() => data.value.filters || {});

const formOptions = computed<any>(() => ({
  accounts: data.value.options?.accounts || [],
  contacts: data.value.options?.contacts || [],
  tags: data.value.options?.tags || [],
  users: data.value.options?.users || [],
  teams: data.value.options?.teams || [],
  products: data.value.options?.products || [],
}));

// Product options for line items dropdown
const productOptions = computed(() =>
  formOptions.value.products.map((p: any) => ({
    value: p.id,
    label: p.name,
    price: p.price,
    sku: p.sku,
  })),
);

// Account options for select field
const accountOptions = computed(() =>
  formOptions.value.accounts.map((a: any) => ({
    value: a.id,
    label: a.name,
  })),
);

// Contact options for multiselect (uses id/name format)
const contactOptions = computed(() =>
  formOptions.value.contacts.map((c: any) => ({
    id: c.id,
    name: c.name || c.email,
    email: c.email,
  })),
);

// User options for assignedTo multiselect (uses id/name format)
const userOptions = computed(() =>
  formOptions.value.users.map((u: any) => ({
    id: u.id,
    name: u.name || u.email,
    email: u.email,
  })),
);

// Team options for teams multiselect (uses id/name format)
const teamOptions = computed(() =>
  formOptions.value.teams.map((t: any) => ({
    id: t.id,
    name: t.name,
  })),
);

// Tag options for tags multiselect (uses id/name format)
const tagOptions = computed(() =>
  formOptions.value.tags.map((t: any) => ({
    id: t.id,
    name: t.name,
  })),
);

// Drawer column definitions for CrmDrawer (derived since some options come from data)
const drawerColumns = computed<any[]>(() => [
  { key: 'name', label: 'Name', type: 'text' },
  // Account field: readonly when pre-filled from URL, select otherwise
  accountFromUrl.value
    ? {
        key: 'account',
        label: 'Account',
        type: 'readonly',
        icon: Building2,
        getValue: () => accountName.value || 'Loading...',
      }
    : {
        key: 'account',
        label: 'Account',
        type: 'select',
        icon: Building2,
        options: accountOptions.value,
        placeholder: 'Select account',
      },
  {
    key: 'stage',
    label: tr('stage'),
    type: 'select',
    icon: Target,
    options: stageOptions.value,
  },
  {
    key: 'opportunityType',
    label: 'Type',
    type: 'select',
    icon: Briefcase,
    options: typeOptions.value,
    placeholder: 'Select type',
  },
  {
    key: 'amount',
    label: 'Amount',
    type: 'number',
    icon: DollarSign,
    placeholder: '0',
  },
  {
    key: 'currency',
    label: 'Currency',
    type: 'select',
    icon: Banknote,
    options: currencyOptions.value,
    placeholder: 'Select currency',
  },
  {
    key: 'probability',
    label: 'Probability',
    type: 'number',
    icon: Percent,
    placeholder: '0',
  },
  {
    key: 'closedOn',
    label: 'Close Date',
    type: 'date',
    icon: Calendar,
  },
  {
    key: 'leadSource',
    label: 'Lead Source',
    type: 'select',
    icon: Globe,
    options: sourceOptions.value,
    placeholder: 'Select source',
  },
  {
    key: 'contacts',
    label: 'Contacts',
    type: 'multiselect',
    icon: Contact,
    options: contactOptions.value,
    placeholder: 'Select contacts',
  },
  {
    key: 'assignedTo',
    label: 'Assigned To',
    type: 'multiselect',
    icon: Users,
    options: userOptions.value,
    placeholder: 'Select users',
  },
  {
    key: 'teams',
    label: 'Teams',
    type: 'multiselect',
    icon: Users,
    options: teamOptions.value,
    placeholder: 'Select teams',
  },
  {
    key: 'tags',
    label: 'Tags',
    type: 'multiselect',
    icon: Tags,
    options: tagOptions.value,
    placeholder: 'Select tags',
  },
  {
    key: 'description',
    label: 'Notes',
    type: 'textarea',
    icon: FileText,
    placeholder: tr('addNotes'),
  },
]);

// Count active filters (excluding stage since it's handled via chips in header)
const activeFiltersCount = computed(() => {
  let count = 0;
  if (filters.value.search) count++;
  if (filters.value.account) count++;
  if (filters.value.assigned_to?.length > 0) count++;
  if (filters.value.tags?.length > 0) count++;
  if (filters.value.created_at_gte || filters.value.created_at_lte) count++;
  if (filters.value.closed_on_gte || filters.value.closed_on_lte) count++;
  return count;
});

// ---------------------------------------------------------------- 筛选 / 分页

/**
 * router.replace 需要的是路径而不是绝对 URL。
 */
async function navigate(url: URL) {
  const target = url.pathname + url.search + url.hash;
  internalNavigation = true;
  try {
    await router.replace(target);
    // 以 router 归一化后的路径为准，避免与 route.fullPath 写法不一致导致重复取数。
    lastLoadedPath = route.fullPath;
    await loadData();
  } finally {
    internalNavigation = false;
  }
}

async function updateFilters(newFilters: Record<string, any>) {
  const url = new URL(route.fullPath, window.location.origin);
  // Clear existing filter params
  [
    'search',
    'stage',
    'account',
    'assigned_to',
    'tags',
    'created_at_gte',
    'created_at_lte',
    'closed_on_gte',
    'closed_on_lte',
  ].forEach((key) => url.searchParams.delete(key));
  // Set new params
  Object.entries(newFilters).forEach(([key, value]) => {
    if (Array.isArray(value)) {
      value.forEach((v) => url.searchParams.append(key, v));
    } else if (value && value !== 'ALL') {
      url.searchParams.set(key, value);
    }
  });
  await navigate(url);
}

function clearFilters() {
  updateFilters({});
}

async function handlePageChange(newPage: number) {
  const url = new URL(route.fullPath, window.location.origin);
  url.searchParams.set('page', newPage.toString());
  await navigate(url);
}

async function handleLimitChange(newLimit: number) {
  const url = new URL(route.fullPath, window.location.origin);
  url.searchParams.set('limit', newLimit.toString());
  url.searchParams.set('page', '1'); // Reset to first page
  await navigate(url);
}

// ---------------------------------------------------------------- 状态 chip

const statusChipFilter = ref<'ALL' | 'open' | 'won' | 'lost'>('ALL');
const filtersExpanded = ref(false);

// Status stages for filtering
const openStages = ['PROSPECTING', 'QUALIFICATION', 'PROPOSAL', 'NEGOTIATION'];

// Apply only status chip filter (all other filters are server-side)
const filteredOpportunities = computed(() =>
  opportunities.value.filter((opp: any) => {
    if (statusChipFilter.value === 'open') {
      return openStages.includes(opp.stage);
    } else if (statusChipFilter.value === 'won') {
      return opp.stage === 'CLOSED_WON';
    } else if (statusChipFilter.value === 'lost') {
      return opp.stage === 'CLOSED_LOST';
    }
    return true;
  }),
);

// Status counts for filter chips
const openCount = computed(
  () => opportunities.value.filter((o: any) => openStages.includes(o.stage)).length,
);
const wonCount = computed(() => opportunities.value.filter((o: any) => o.stage === 'CLOSED_WON').length);
const lostCount = computed(
  () => opportunities.value.filter((o: any) => o.stage === 'CLOSED_LOST').length,
);

// ---------------------------------------------------------------- 抽屉状态

const drawerOpen = ref(false);
const drawerMode = ref<'view' | 'create'>('view');
const selectedRowId = ref<string | null>(null);
const isSubmitting = ref(false);

// Account from URL param (for quick action from account page)
const accountFromUrl = ref(false);
const accountName = ref('');
const accountIdFromUrl = ref('');

// Empty opportunity template for create mode
const emptyOpportunity = {
  name: '',
  account: '',
  stage: 'PROSPECTING',
  opportunityType: '',
  amount: 0,
  currency: '',
  probability: 50,
  closedOn: '',
  leadSource: '',
  contacts: [] as string[],
  assignedTo: [] as string[],
  teams: [] as string[],
  tags: [] as string[],
  description: '',
};

// Drawer form data - mutable copy for editing
const drawerFormData = ref<Record<string, any>>({ ...emptyOpportunity });

// Get selected row data
const selectedRow = computed<any>(
  () => filteredOpportunities.value.find((r: any) => r.id === selectedRowId.value),
);

// Check if opportunity is closed (won or lost)
const isClosed = computed(
  () => selectedRow.value?.stage === 'CLOSED_WON' || selectedRow.value?.stage === 'CLOSED_LOST',
);
const isWon = computed(() => selectedRow.value?.stage === 'CLOSED_WON');
const isLost = computed(() => selectedRow.value?.stage === 'CLOSED_LOST');

// Line items from selected row
const lineItems = computed<any[]>(() => selectedRow.value?.lineItems || []);
const hasLineItems = computed(() => lineItems.value.length > 0);
const canCreateInvoice = computed(() => isWon.value && hasLineItems.value);

/**
 * Lookup account name from server-provided accounts list
 */
function fetchAccountName(id: string) {
  const account = formOptions.value.accounts.find((a: any) => a.id === id);
  if (account) {
    accountName.value = account.name;
  } else {
    accountName.value = 'Unknown Account';
  }
}

/**
 * 显式初始化抽屉表单（旧版是响应式副作用，这里改成显式调用），
 * 避免自动刷新覆盖用户正在进行的编辑。
 */
function initDrawerForm() {
  if (drawerMode.value === 'create') {
    drawerFormData.value = {
      ...emptyOpportunity,
      currency: orgSettings.value.default_currency || 'USD',
      account: accountIdFromUrl.value || '', // Preserve account from URL if present
    };
  } else if (selectedRow.value) {
    const row = selectedRow.value;
    drawerFormData.value = {
      ...row,
      // Account ID for select
      account: row.account?.id || '',
      // Currency with fallback to org default
      currency: row.currency || orgSettings.value.default_currency || 'USD',
      // Extract IDs for multiselect fields
      contacts: (row.contacts || []).map((c: any) => c.id),
      assignedTo: (row.assignedTo || []).map((u: any) => u.id),
      teams: (row.teams || []).map((t: any) => t.id),
      tags: (row.tags || []).map((t: any) => t.id),
    };
  }
}

function openDrawer(rowId: string) {
  selectedRowId.value = rowId;
  drawerMode.value = 'view';
  drawerOpen.value = true;
  initDrawerForm();
  void refreshRecordComments(rowId);
}

/** Patch the freshest comments into the selected opportunity and its list row. */
async function refreshRecordComments(id: string) {
  try {
    const detail: any = await api.get(`/opportunities/${id}/`);
    const comments = detail?.comments;
    if (!comments) return;
    const row = opportunities.value.find((o: any) => o.id === id);
    if (row) Object.assign(row, { comments });
  } catch {
    // Keep the list snapshot on failure.
  }
}

function openCreate() {
  selectedRowId.value = null;
  drawerMode.value = 'create';
  drawerOpen.value = true;
  initDrawerForm();
}

/**
 * Clear URL params for accountId and action
 */
async function clearUrlParams() {
  const url = new URL(route.fullPath, window.location.origin);
  url.searchParams.delete('action');
  url.searchParams.delete('accountId');
  const target = url.pathname + url.search + url.hash;
  // 只是清理 URL 参数，数据本身没变，不需要再取一次数。
  internalNavigation = true;
  try {
    await router.replace(target);
    lastLoadedPath = route.fullPath;
  } finally {
    internalNavigation = false;
  }
  accountFromUrl.value = false;
  accountName.value = '';
  accountIdFromUrl.value = '';
}

async function closeDrawer() {
  drawerOpen.value = false;
  selectedRowId.value = null;
  // Clear the `action` / `accountId` URL params (quick action from the account page)
  await clearUrlParams();
}

function handleDrawerChange(open: boolean) {
  drawerOpen.value = open;
  if (!open) {
    closeDrawer();
  }
}

// URL sync for accountId and action params (quick action from account page)
watch(
  () => [queryValue('action'), queryValue('accountId')],
  ([action, accountIdParam]) => {
    if (action !== 'create' || drawerOpen.value) return;

    // Handle account pre-fill from URL BEFORE opening drawer
    if (accountIdParam) {
      accountIdFromUrl.value = accountIdParam;
      accountFromUrl.value = true;
      fetchAccountName(accountIdParam);
    }

    openCreate();

    // Set account in form data after drawer opens
    if (accountIdParam) {
      drawerFormData.value = { ...drawerFormData.value, account: accountIdParam };
    }
  },
  { immediate: true },
);

// ---------------------------------------------------------------- 表格内联编辑

async function handleRowChange(row: any, field: string, value: any) {
  const column = columns.value.find((c) => c.key === field);
  await saveFieldValue(row.id, field, value, column?.type);
}

async function saveFieldValue(rowId: string, field: string, value: any, fieldType?: string) {
  try {
    // Map field names to API field names（旧版 server action 的等价结果）
    const fieldMapping: Record<string, string> = {
      name: 'name',
      account: 'account',
      amount: 'amount',
      currency: 'currency',
      probability: 'probability',
      stage: 'stage',
      opportunityType: 'opportunity_type',
      closedOn: 'closed_on',
      leadSource: 'lead_source',
      description: 'description',
    };

    // Multi-select fields need special handling
    const multiSelectFields = ['contacts', 'assignedTo', 'teams', 'tags'];

    const body: Record<string, any> = {};

    if (multiSelectFields.includes(field)) {
      const multiFieldMapping: Record<string, string> = {
        contacts: 'contacts',
        assignedTo: 'assigned_to',
        teams: 'teams',
        tags: 'tags',
      };
      body[multiFieldMapping[field]] = Array.isArray(value) ? value : [];
    } else {
      const apiField = fieldMapping[field];
      if (apiField) {
        // Convert value based on type
        if (fieldType === 'number') {
          // 旧版：parseFloat(value) || 0
          body[apiField] = parseFloat(value) || 0;
        } else {
          // 旧版 server action 的空值兜底：name/description 用 ''，其余可空字段用 null。
          const text = value?.toString() || '';
          if (text) {
            body[apiField] = text;
          } else if (apiField === 'name' || apiField === 'description') {
            body[apiField] = '';
          } else if (apiField === 'stage') {
            body[apiField] = 'PROSPECTING';
          } else {
            body[apiField] = null;
          }
        }
      }
    }

    // Need to send required fields too
    const opp = filteredOpportunities.value.find((o: any) => o.id === rowId);
    if (opp) {
      if (field !== 'name') body.name = opp.name || '';
      if (field !== 'stage') body.stage = opp.stage || 'PROSPECTING';
    }

    await api.patch(`/opportunities/${rowId}/`, body);
    toast.success(tr('changesSaved'));
    await loadData();
  } catch (err) {
    console.error('Error saving field:', err);
    toast.error(tr('failedToSaveChanges'));
  }
}

// ---------------------------------------------------------------- 抽屉提交

function formatAmount(value: any, currency = 'USD') {
  if (!value) return '-';
  return formatCurrency(value, currency || 'USD', false, lang.value);
}

/** 旧版通过 FormData 提交字符串、再由 server action 做 `Number(...)` 转换。 */
function toNumber(value: any, fallback: number): number {
  if (value === '' || value === null || value === undefined) return fallback;
  const num = Number(value);
  return Number.isNaN(num) ? fallback : num;
}

function handleDrawerFieldChange(field: string, value: any) {
  // Update local form data only - no auto-save
  drawerFormData.value = { ...drawerFormData.value, [field]: value };
}

/** 旧版隐藏表单的字段集合 → API 请求体（PATCH：只提交抽屉里有的字段）。 */
function buildUpdateBody(): Record<string, any> {
  const d = drawerFormData.value;
  const body: Record<string, any> = {
    name: d.name || 'Opportunity',
    stage: d.stage || 'PROSPECTING',
    amount: toNumber(d.amount, 0),
    probability: toNumber(d.probability, 50),
  };
  if (d.account) body.account = d.account;
  if (d.opportunityType) body.opportunity_type = d.opportunityType;
  if (d.currency) body.currency = d.currency;
  if (d.closedOn) body.closed_on = d.closedOn;
  if (d.leadSource) body.lead_source = d.leadSource;
  if (d.description) body.description = d.description;
  // Multi-select fields
  body.contacts = d.contacts || [];
  body.assigned_to = d.assignedTo || [];
  body.teams = d.teams || [];
  body.tags = d.tags || [];
  return body;
}

/** 旧版隐藏表单的字段集合 → API 请求体（POST：create）。 */
function buildCreateBody(): Record<string, any> {
  const d = drawerFormData.value;
  // Use drawerFormData.account or fall back to accountIdFromUrl
  const accountId = d.account || accountIdFromUrl.value;
  return {
    name: d.name || 'New Opportunity',
    amount: toNumber(d.amount, 0),
    probability: toNumber(d.probability, 50),
    stage: d.stage || 'PROSPECTING',
    opportunity_type: d.opportunityType || null,
    currency: d.currency || null,
    lead_source: d.leadSource || null,
    closed_on: d.closedOn || null,
    description: d.description || '',
    account: accountId || null,
    contacts: d.contacts?.length > 0 ? d.contacts : [],
    assigned_to: d.assignedTo?.length > 0 ? d.assignedTo : [],
    teams: d.teams?.length > 0 ? d.teams : [],
    tags: d.tags?.length > 0 ? d.tags : [],
  };
}

/** 提交前让失焦的输入框提交未决改动（旧版通过 blur 实现）。 */
function commitFocusedField() {
  if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
}

/**
 * Handle save for view/edit mode
 */
async function handleDrawerUpdate() {
  if (drawerMode.value !== 'view' || !selectedRowId.value) return;
  commitFocusedField();
  isSubmitting.value = true;
  try {
    await api.patch(`/opportunities/${selectedRowId.value}/`, buildUpdateBody());
    toast.success(tr('opportunityUpdated'));
    await closeDrawer();
    await loadData();
  } catch (err) {
    console.error('Update error:', err);
    toast.error(tr('anErrorOccurred'));
  } finally {
    isSubmitting.value = false;
  }
}

/**
 * Handle save for create mode
 */
async function handleDrawerSave() {
  if (drawerMode.value !== 'create') return;
  commitFocusedField();
  isSubmitting.value = true;
  try {
    await api.post('/opportunities/', buildCreateBody());
    toast.success(tr('opportunityCreated'));
    await closeDrawer();
    await loadData();
  } catch (err) {
    console.error('Create error:', err);
    toast.error(tr('anErrorOccurred'));
  } finally {
    isSubmitting.value = false;
  }
}

/**
 * Mark opportunity as won
 */
async function handleMarkWon() {
  if (!selectedRowId.value) return;
  await saveFieldValue(selectedRowId.value, 'stage', 'CLOSED_WON');
  toast.success(tr('opportunityMarkedAsWon'));
}

/**
 * Mark opportunity as lost
 */
async function handleMarkLost() {
  if (!selectedRowId.value) return;
  await saveFieldValue(selectedRowId.value, 'stage', 'CLOSED_LOST');
  toast.success(tr('opportunityMarkedAsLost'));
}

async function deleteSelectedRow() {
  if (!selectedRowId.value) return;

  isSubmitting.value = true;
  try {
    await api.delete(`/opportunities/${selectedRowId.value}/`);
    toast.success(tr('opportunityDeleted'));
    await closeDrawer();
    await loadData();
  } catch (err) {
    console.error('Delete error:', err);
    toast.error(tr('anErrorOccurredWhileDeleting'));
  } finally {
    isSubmitting.value = false;
  }
}

// Open create drawer for new opportunity
function addNewRow() {
  openCreate();
}

// ---------------------------------------------------------------- 产品（行项目）

// New line item form state
const newLineItemProductId = ref('');
const newLineItemQty = ref<number | string>(1);
const newLineItemPrice = ref<number | string>(0);
const isAddingLineItem = ref(false);
const isDeletingLineItem = ref(''); // Holds the ID of the line item being deleted
const createInvoiceDialogOpen = ref(false);
const productSearchQuery = ref('');

// Filter products based on search query
const filteredProductOptions = computed(() => {
  if (!productSearchQuery.value.trim()) {
    return productOptions.value;
  }
  const query = productSearchQuery.value.toLowerCase();
  return productOptions.value.filter(
    (p: any) =>
      p.label.toLowerCase().includes(query) || (p.sku && p.sku.toLowerCase().includes(query)),
  );
});

/**
 * Handle product selection for new line item
 */
function handleProductSelect(productId: string) {
  const product = formOptions.value.products.find((p: any) => p.id === productId);
  if (product) {
    newLineItemPrice.value = product.price || 0;
  }
}

// 选中产品后同步单价（旧版在 Select 的 onValueChange 里处理）
watch(newLineItemProductId, (productId) => {
  if (!productId) return;
  handleProductSelect(productId);
  productSearchQuery.value = '';
});

/**
 * Add a new line item
 */
async function addLineItem() {
  if (!selectedRowId.value || !newLineItemProductId.value) return;

  isAddingLineItem.value = true;
  try {
    await api.post(`/opportunities/${selectedRowId.value}/line-items/`, {
      product_id: newLineItemProductId.value,
      name: '',
      description: '',
      quantity: Number(newLineItemQty.value) || 1,
      unit_price: Number(newLineItemPrice.value) || 0,
      discount_type: '',
      discount_value: 0,
      order: 0,
    });
    toast.success(tr('productAdded'));
    // Reset form
    newLineItemProductId.value = '';
    newLineItemQty.value = 1;
    newLineItemPrice.value = 0;
    await loadData();
  } catch (err) {
    console.error('Add line item error:', err);
    toast.error(tr('anErrorOccurred'));
  } finally {
    isAddingLineItem.value = false;
  }
}

/**
 * Delete a line item
 */
async function deleteLineItem(lineItemId: string) {
  if (!selectedRowId.value || isDeletingLineItem.value) return;

  isDeletingLineItem.value = lineItemId;
  try {
    await api.delete(`/opportunities/${selectedRowId.value}/line-items/${lineItemId}/`);
    toast.success(tr('productRemoved'));
    await loadData();
  } catch (err) {
    console.error('Delete line item error:', err);
    toast.error(tr('anErrorOccurred'));
  } finally {
    isDeletingLineItem.value = '';
  }
}

/**
 * Create invoice from opportunity (called after confirmation)
 */
async function confirmCreateInvoice() {
  if (!selectedRowId.value || !canCreateInvoice.value) return;

  createInvoiceDialogOpen.value = false;
  isSubmitting.value = true;
  try {
    const result: any = await api.post(`/invoices/from-opportunity/${selectedRowId.value}/`);
    toast.success(tr('invoiceCreated'));
    // Navigate to the new invoice
    if (result?.invoice?.id) {
      router.push(`/invoices/${result.invoice.id}`);
    } else {
      router.push('/invoices');
    }
  } catch (err) {
    console.error('Create invoice error:', err);
    toast.error(tr('anErrorOccurred'));
  } finally {
    isSubmitting.value = false;
  }
}

// ---------------------------------------------------------------- 生命周期

setPageMeta('Opportunities - openCRM');

onMounted(() => {
  // Load column visibility from localStorage
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      visibleColumns.value = JSON.parse(saved);
    } catch (e) {
      console.error('Failed to parse saved columns:', e);
    }
  }
  currentUser.value = getCurrentUser();
  void loadData();
});
</script>

<template>
  <PageHeader
    :title="tr('opportunities')"
    :subtitle="`${tr('pipeline')}: ${formatCurrency(stats.pipeline, 'USD', false, lang)}`"
  >
    <template #actions>
      <div class="flex items-center gap-2">
        <!-- Status Filter Chips -->
        <div class="flex gap-1">
          <button
            type="button"
            @click="statusChipFilter = 'ALL'"
            :class="`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition-colors ${statusChipFilter === 'ALL' ? 'bg-[var(--color-primary-default)] text-white' : 'bg-[var(--surface-sunken)] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)]'}`"
          >
            {{ tr('all') }}
            <span
              :class="`rounded-full px-1.5 py-0.5 text-xs ${statusChipFilter === 'ALL' ? 'bg-[var(--color-primary-dark)] text-white/90' : 'bg-[var(--border-default)] text-[var(--text-tertiary)]'}`"
            >
              {{ opportunities.length }}
            </span>
          </button>
          <button
            type="button"
            @click="statusChipFilter = 'open'"
            :class="`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition-colors ${statusChipFilter === 'open' ? 'bg-[var(--stage-qualified)] text-white' : 'bg-[var(--surface-sunken)] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)]'}`"
          >
            {{ tr('open') }}
            <span
              :class="`rounded-full px-1.5 py-0.5 text-xs ${statusChipFilter === 'open' ? 'bg-black/20 text-white/90' : 'bg-[var(--border-default)] text-[var(--text-tertiary)]'}`"
            >
              {{ openCount }}
            </span>
          </button>
          <button
            type="button"
            @click="statusChipFilter = 'won'"
            :class="`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition-colors ${statusChipFilter === 'won' ? 'bg-[var(--stage-won)] text-white' : 'bg-[var(--surface-sunken)] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)]'}`"
          >
            {{ tr('won') }}
            <span
              :class="`rounded-full px-1.5 py-0.5 text-xs ${statusChipFilter === 'won' ? 'bg-black/20 text-white/90' : 'bg-[var(--border-default)] text-[var(--text-tertiary)]'}`"
            >
              {{ wonCount }}
            </span>
          </button>
          <button
            type="button"
            @click="statusChipFilter = 'lost'"
            :class="`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition-colors ${statusChipFilter === 'lost' ? 'bg-[var(--stage-lost)] text-white' : 'bg-[var(--surface-sunken)] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)]'}`"
          >
            {{ tr('lost') }}
            <span
              :class="`rounded-full px-1.5 py-0.5 text-xs ${statusChipFilter === 'lost' ? 'bg-black/20 text-white/90' : 'bg-[var(--border-default)] text-[var(--text-tertiary)]'}`"
            >
              {{ lostCount }}
            </span>
          </button>
        </div>

        <div class="bg-border mx-1 h-6 w-px"></div>

        <!-- Filter Toggle Button -->
        <Button
          :variant="filtersExpanded ? 'secondary' : 'outline'"
          size="sm"
          class="gap-2"
          @click="filtersExpanded = !filtersExpanded"
        >
          <Filter class="h-4 w-4" />
          {{ tr('filters') }}
          <span
            v-if="activeFiltersCount > 0"
            class="rounded-full bg-[var(--color-primary-light)] px-1.5 py-0.5 text-xs font-medium text-[var(--color-primary-default)]"
          >
            {{ activeFiltersCount }}
          </span>
        </Button>

        <!-- Column Visibility Dropdown -->
        <DropdownMenu part="root">
          <DropdownMenu part="trigger" as-child>
            <Button variant="outline" size="sm" class="gap-2">
              <Eye class="h-4 w-4" />
              {{ tr('columns') }}
              <span
                v-if="visibleColumns.length < columns.length"
                class="rounded-full bg-[var(--color-primary-light)] px-1.5 py-0.5 text-xs font-medium text-[var(--color-primary-default)]"
              >
                {{ visibleColumns.length }}/{{ columns.length }}
              </span>
            </Button>
          </DropdownMenu>
          <DropdownMenu part="content" align="end" class="w-48">
            <DropdownMenu part="label">{{ tr('toggleColumns') }}</DropdownMenu>
            <DropdownMenu part="separator" />
            <DropdownMenu
              v-for="column in columns"
              :key="column.key"
              part="checkbox-item"
              class=""
              :checked="visibleColumns.includes(column.key)"
              :disabled="column.canHide === false"
              @update:checked="toggleColumn(column.key)"
            >
              {{ column.label }}
            </DropdownMenu>
          </DropdownMenu>
        </DropdownMenu>

        <Button @click="addNewRow" :disabled="isLoading || isSubmitting">
          <Plus class="mr-2 h-4 w-4" />
          {{ tr('new') }}
        </Button>
      </div>
    </template>
  </PageHeader>

  <div class="flex-1">
    <!-- Collapsible Filter Bar -->
    <FilterBar
      :minimal="true"
      :expanded="filtersExpanded"
      :active-count="activeFiltersCount"
      :on-clear="clearFilters"
      class="pb-4"
    >
      <SearchInput
        :model-value="filters.search"
        :onchange="(value: string) => updateFilters({ ...filters, search: value })"
        :placeholder="tr('searchOpportunities')"
      />
      <DateRangeFilter
        :label="tr('closeDate')"
        :start-date="filters.closed_on_gte"
        :end-date="filters.closed_on_lte"
        :onchange="(start: string, end: string) => updateFilters({ ...filters, closed_on_gte: start, closed_on_lte: end })"
      />
      <DateRangeFilter
        :label="tr('created')"
        :start-date="filters.created_at_gte"
        :end-date="filters.created_at_lte"
        :onchange="(start: string, end: string) => updateFilters({ ...filters, created_at_gte: start, created_at_lte: end })"
      />
      <TagFilter
        :tags="formOptions.tags"
        :model-value="filters.tags"
        :onchange="(ids: string[]) => updateFilters({ ...filters, tags: ids })"
      />
    </FilterBar>

    <!-- Table View -->
    <div
      v-if="!isLoading && filteredOpportunities.length === 0"
      class="flex flex-col items-center justify-center py-16 text-center"
    >
      <div class="mb-4 flex size-16 items-center justify-center rounded-[var(--radius-xl)] bg-[var(--surface-sunken)]">
        <Target class="size-8 text-[var(--text-tertiary)]" />
      </div>
      <h3 class="text-[var(--text-primary)] text-lg font-medium">{{ tr('noOpportunitiesFound') }}</h3>
      <p class="text-[var(--text-secondary)] mt-1 text-sm">{{ tr('tryAdjustingFilters') }}</p>
    </div>
    <CrmTable
      v-else-if="!isLoading"
      :data="filteredOpportunities"
      :columns="columns"
      v-model:visible-columns="visibleColumns"
      :on-row-change="handleRowChange"
      :on-row-click="(row: any) => openDrawer(row.id)"
    >
      <template #emptyState>
        <div class="flex flex-col items-center justify-center py-16 text-center">
          <div class="mb-4 flex size-16 items-center justify-center rounded-[var(--radius-xl)] bg-[var(--surface-sunken)]">
            <Target class="size-8 text-[var(--text-tertiary)]" />
          </div>
          <h3 class="text-[var(--text-primary)] text-lg font-medium">{{ tr('noOpportunitiesFound') }}</h3>
        </div>
      </template>
    </CrmTable>

    <!-- Pagination -->
    <Pagination
      :page="pagination.page"
      :limit="pagination.limit"
      :total="pagination.total"
      :on-page-change="handlePageChange"
      :on-limit-change="handleLimitChange"
    />
  </div>

  <!-- Opportunity Drawer -->
  <CrmDrawer
    v-model:open="drawerOpen"
    :on-open-change="handleDrawerChange"
    class="w-[1200px] sm:max-w-[1200px]"
    :data="drawerFormData"
    :columns="drawerColumns"
    title-key="name"
    :title-placeholder="tr('opportunityName')"
    :header-label="tr('opportunity')"
    :mode="drawerMode"
    :loading="isSubmitting"
    :on-field-change="handleDrawerFieldChange"
    :on-delete="deleteSelectedRow"
    :on-close="closeDrawer"
  >
    <template #activitySection>
      <!-- Account and Owner info (view mode only) -->
      <div v-if="drawerMode !== 'create' && selectedRow">
        <div class="mb-4">
          <p
            class="mb-2 text-xs font-medium tracking-wider text-[var(--text-tertiary)] uppercase"
          >
            {{ tr('details') }}
          </p>
          <div class="grid grid-cols-2 gap-3 text-sm">
            <div>
              <p class="text-xs text-[var(--text-tertiary)]">{{ tr('account') }}</p>
              <p class="font-medium text-[var(--text-primary)]">
                {{ selectedRow.account?.name || tr('notAssigned') }}
              </p>
            </div>
            <div v-if="selectedRow.createdAt">
              <p class="text-xs text-[var(--text-tertiary)]">{{ tr('created') }}</p>
              <p class="font-medium text-[var(--text-primary)]">
                {{ formatRelativeDate(selectedRow.createdAt, lang) }}
              </p>
            </div>
            <div v-if="isClosed && selectedRow.closedBy">
              <p class="text-xs text-[var(--text-tertiary)]">{{ tr('closedBy') }}</p>
              <p class="font-medium text-[var(--text-primary)]">
                {{ selectedRow.closedBy?.name || tr('system') }}
              </p>
            </div>
            <div v-if="isClosed && selectedRow.closedOn">
              <p class="text-xs text-[var(--text-tertiary)]">{{ tr('closedOn') }}</p>
              <p class="font-medium text-[var(--text-primary)]">
                {{ formatRelativeDate(selectedRow.closedOn, lang) }}
              </p>
            </div>
          </div>
        </div>

        <!-- Products Section -->
        <div class="mt-6 border-t border-[var(--border-default)] pt-4">
          <div class="mb-3 flex items-center justify-between">
            <p
              class="flex items-center gap-2 text-xs font-medium tracking-wider text-[var(--text-tertiary)] uppercase"
            >
              <Package class="size-4" />
              {{ tr('products') }}
            </p>
            <span v-if="hasLineItems" class="text-sm font-medium text-[var(--text-primary)]">
              {{ tr('total') }}: {{ formatCurrency(selectedRow.lineItemsTotal || 0, selectedRow.currency || 'USD', false, lang) }}
            </span>
          </div>

          <!-- Existing line items -->
          <div v-if="hasLineItems" class="mb-4 space-y-2">
            <div
              v-for="item in lineItems"
              :key="item.id"
              class="flex items-center justify-between rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--surface-sunken)] px-3 py-2"
            >
              <div class="min-w-0 flex-1">
                <p class="truncate text-sm font-medium text-[var(--text-primary)]">
                  {{ item.productName || item.name || 'Custom Item' }}
                </p>
                <p class="text-xs text-[var(--text-secondary)]">
                  {{ item.quantity }} x {{ formatCurrency(item.unitPrice, selectedRow.currency || 'USD', false, lang) }}
                  = {{ formatCurrency(item.total, selectedRow.currency || 'USD', false, lang) }}
                </p>
              </div>
              <button
                v-if="!isClosed"
                type="button"
                class="ml-2 rounded-[var(--radius-md)] p-1 text-[var(--text-tertiary)] hover:bg-[var(--surface-raised)] hover:text-[var(--color-negative-default)] disabled:cursor-not-allowed disabled:opacity-50"
                @click="deleteLineItem(item.id)"
                :disabled="isDeletingLineItem === item.id"
              >
                <svg
                  v-if="isDeletingLineItem === item.id"
                  class="size-4 animate-spin"
                  viewBox="0 0 24 24"
                >
                  <circle
                    class="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    stroke-width="4"
                    fill="none"
                  ></circle>
                  <path
                    class="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                  ></path>
                </svg>
                <Trash2 v-else class="size-4" />
              </button>
            </div>
          </div>
          <p v-else class="mb-4 text-sm text-[var(--text-secondary)]">{{ tr('noProductsAddedYet') }}</p>

          <!-- Add product form (only if not closed) -->
          <div
            v-if="!isClosed"
            class="space-y-3 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--surface-sunken)] p-3"
          >
            <p class="text-xs font-medium text-[var(--text-secondary)]">{{ tr('addProduct') }}</p>
            <div class="grid grid-cols-1 gap-2">
              <Select
                part="root"
                v-model="newLineItemProductId"
                @update:open="(open: boolean) => { if (!open) productSearchQuery = ''; }"
              >
                <Select part="trigger" class="w-full">
                  {{ productOptions.find((p: any) => p.value === newLineItemProductId)?.label || tr('selectProduct') }}
                </Select>
                <Select part="content" class="max-h-60">
                  <div class="sticky top-0 bg-[var(--surface-raised)] p-2">
                    <Input
                      v-model="productSearchQuery"
                      type="text"
                      placeholder="Search products..."
                      class="h-8 text-sm"
                      @click.stop
                      @keydown="(e: KeyboardEvent) => { if (e.key.length === 1) e.stopPropagation(); }"
                    />
                  </div>
                  <div v-if="filteredProductOptions.length === 0" class="px-3 py-2 text-sm text-gray-500">
                    No products found
                  </div>
                  <template v-else>
                    <Select
                      v-for="product in filteredProductOptions"
                      :key="product.value"
                      part="item"
                      :value="product.value"
                    >
                      {{ product.label }}
                      <span v-if="product.sku" class="ml-1 text-xs text-gray-400">({{ product.sku }})</span>
                    </Select>
                  </template>
                </Select>
              </Select>
              <div class="flex gap-2">
                <Input v-model="newLineItemQty" type="number" placeholder="Qty" min="1" class="w-20" />
                <Input
                  v-model="newLineItemPrice"
                  type="number"
                  placeholder="Price"
                  min="0"
                  step="0.01"
                  class="flex-1"
                />
                <Button size="sm" @click="addLineItem" :disabled="isAddingLineItem || !newLineItemProductId">
                  <Plus class="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        </div>

        <!-- Comments Section -->
        <div class="mt-6 border-t border-[var(--border-default)] pt-4">
          <CommentSection
            :entity-id="selectedRow.id"
            entity-type="opportunity"
            :initial-comments="selectedRow.comments || []"
            :current-user-email="currentUser?.email"
            :is-admin="currentUser?.organizations?.some((o: any) => o.role === 'ADMIN')"
          />
        </div>
      </div>
    </template>

    <template #footerActions>
      <template v-if="drawerMode === 'create'">
        <Button @click="handleDrawerSave" :disabled="isSubmitting || !drawerFormData.name?.trim()">
          {{ isSubmitting ? tr('creating') : tr('createOpportunity') }}
        </Button>
      </template>
      <template v-else>
        <template v-if="!isClosed">
          <Button
            variant="outline"
            class="text-[var(--stage-won)] hover:bg-[var(--stage-won-bg)] hover:text-[var(--stage-won)]"
            @click="handleMarkWon"
            :disabled="isSubmitting"
          >
            <Trophy class="mr-1.5 size-4" />
            {{ tr('markWon') }}
          </Button>
          <Button
            variant="outline"
            class="text-[var(--stage-lost)] hover:bg-[var(--stage-lost-bg)] hover:text-[var(--stage-lost)]"
            @click="handleMarkLost"
            :disabled="isSubmitting"
          >
            <XCircle class="mr-1.5 size-4" />
            {{ tr('markLost') }}
          </Button>
        </template>
        <AlertDialog v-if="canCreateInvoice" part="root" v-model:open="createInvoiceDialogOpen">
          <AlertDialog part="trigger" as-child>
            <Button
              variant="outline"
              class="text-[var(--color-primary-default)] hover:bg-[var(--color-primary-light)] hover:text-[var(--color-primary-default)]"
              :disabled="isSubmitting"
            >
              <Receipt class="mr-1.5 size-4" />
              {{ tr('createInvoice') }}
            </Button>
          </AlertDialog>
          <AlertDialog part="content">
            <AlertDialog part="header">
              <AlertDialog part="title">{{ tr('createInvoice') }}</AlertDialog>
              <AlertDialog part="description">
                {{ tr('thisWillCreateANewInvoice') }} {{ lineItems.length }} {{ lineItems.length === 1 ? tr('product') : tr('products') }} {{ tr('totaling') }} {{ formatCurrency(selectedRow?.lineItemsTotal || 0, selectedRow?.currency || 'USD', false, lang) }}.
              </AlertDialog>
            </AlertDialog>
            <AlertDialog part="footer">
              <AlertDialog part="cancel">{{ tr('cancel') }}</AlertDialog>
              <AlertDialog part="action" @click="confirmCreateInvoice">{{ tr('createInvoice') }}</AlertDialog>
            </AlertDialog>
          </AlertDialog>
        </AlertDialog>
        <Button @click="handleDrawerUpdate" :disabled="isSubmitting || !drawerFormData.name?.trim()">
          {{ isSubmitting ? tr('saving') : tr('save') }}
        </Button>
      </template>
    </template>
  </CrmDrawer>

  <!-- 自动刷新组件：抽屉打开（编辑中）时暂停 -->
  <AutoRefresh :interval="3000" :enabled="!drawerOpen" @refresh="loadData" />
</template>
