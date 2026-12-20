<script setup lang="ts">
/**
 * Accounts 列表页 —— 旧版 `frontend/src/routes/(app)/accounts/+page.svelte` 的 Vue 版。
 *
 * 差异说明（均为 SvelteKit → SPA 的机制差异，非样式差异）：
 *   1. server load → 客户端 `loadData()`：查询参数拼装、接口调用与数据转换逐字沿用旧版
 *      `+page.server.js`。
 *   2. `use:enhance` 表单动作 → 直接调用 API（create/update/delete/deactivate/activate）。
 *   3. `goto(..., { invalidateAll: true })` → `router.replace()` + `await loadData()`。
 *   4. 隐藏表单（`bind:this` + `requestSubmit()`）已移除，行为由上述 API 调用承载。
 */
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { toast } from 'vue-sonner';
import {
  Plus, Building2, Users, Target, Calendar, Eye, Globe, Phone, Mail,
  DollarSign, Briefcase, MapPin, FileText, Lock, Unlock, AlertTriangle,
  Tag, UserPlus, Contact, Banknote, Filter, CheckSquare,
} from 'lucide-vue-next';
import api from '@/api';
import PageHeader from '@/components/layout/PageHeader.vue';
import Button from '@/components/ui/button/Button.vue';
import DropdownMenu from '@/components/ui/dropdown-menu/DropdownMenu.vue';
import CrmTable from '@/components/ui/crm-table/CrmTable.vue';
import CrmDrawer from '@/components/ui/crm-drawer/CrmDrawer.vue';
import CommentSection from '@/components/ui/comment-section/CommentSection.vue';
import { FilterBar, SearchInput, SelectFilter, DateRangeFilter, TagFilter } from '@/components/ui/filter';
import Pagination from '@/components/ui/pagination/Pagination.vue';
import AutoRefresh from '@/components/common/AutoRefresh.vue';
import { formatRelativeDate, formatCurrency, getInitials } from '@/lib/formatting';
import { COUNTRIES } from '@/lib/constants/countries';
import { CURRENCY_CODES } from '@/lib/constants/filters';
import { getOptionLabel } from '@/lib/table-helpers';
import { isAdminToken } from '@/lib/jwt';
import { createLoadTracker } from '@/lib/loading';
import { orgSettings } from '@/stores/org';
import { useAuthStore } from '@/stores/auth';
import { t, lang } from '@/lib/i18n';
import { setPageMeta } from '@/lib/utils';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();

/** i18n 包装：旧版 `const t = i18n.t`，这里用响应式 lang 保持同样的语言切换行为。 */
const tr = (key: string, params?: Record<string, string | number>) => t(key, params, lang.value);

// 列可见性配置
const STORAGE_KEY = 'accounts-column-config';

type ColumnType = 'text' | 'email' | 'number' | 'date' | 'select' | 'checkbox' | 'relation';
interface ColumnDef {
  key: string;
  label: string;
  type?: ColumnType;
  width?: string;
  editable?: boolean;
  canHide?: boolean;
  getValue?: (row: any) => any;
  emptyText?: string;
  relationIcon?: string;
  options?: any[];
  format?: (value: any, row?: any) => string;
}

// 抽屉行业选项（旧版逐字移植）
const industryOptions = [
  { value: 'ADVERTISING', label: 'Advertising', labelKey: 'industryAdvertising' },
  { value: 'AGRICULTURE', label: 'Agriculture', labelKey: 'industryAgriculture' },
  { value: 'APPAREL & ACCESSORIES', label: 'Apparel & Accessories', labelKey: 'industryApparelAccessories' },
  { value: 'AUTOMOTIVE', label: 'Automotive', labelKey: 'industryAutomotive' },
  { value: 'BANKING', label: 'Banking', labelKey: 'industryBanking' },
  { value: 'BIOTECHNOLOGY', label: 'Biotechnology', labelKey: 'industryBiotechnology' },
  { value: 'BUILDING MATERIALS & EQUIPMENT', label: 'Building Materials & Equipment', labelKey: 'industryBuildingMaterialsEquipment' },
  { value: 'CHEMICAL', label: 'Chemical', labelKey: 'industryChemical' },
  { value: 'COMPUTER', label: 'Computer', labelKey: 'industryComputer' },
  { value: 'EDUCATION', label: 'Education', labelKey: 'industryEducation' },
  { value: 'ELECTRONICS', label: 'Electronics', labelKey: 'industryElectronics' },
  { value: 'ENERGY', label: 'Energy', labelKey: 'industryEnergy' },
  { value: 'ENTERTAINMENT & LEISURE', label: 'Entertainment & Leisure', labelKey: 'industryEntertainmentLeisure' },
  { value: 'FINANCE', label: 'Finance', labelKey: 'industryFinance' },
  { value: 'FOOD & BEVERAGE', label: 'Food & Beverage', labelKey: 'industryFoodBeverage' },
  { value: 'GROCERY', label: 'Grocery', labelKey: 'industryGrocery' },
  { value: 'HEALTHCARE', label: 'Healthcare', labelKey: 'industryHealthcare' },
  { value: 'INSURANCE', label: 'Insurance', labelKey: 'industryInsurance' },
  { value: 'LEGAL', label: 'Legal', labelKey: 'industryLegal' },
  { value: 'MANUFACTURING', label: 'Manufacturing', labelKey: 'industryManufacturing' },
  { value: 'PUBLISHING', label: 'Publishing', labelKey: 'industryPublishing' },
  { value: 'REAL ESTATE', label: 'Real Estate', labelKey: 'industryRealEstate' },
  { value: 'SERVICE', label: 'Service', labelKey: 'industryService' },
  { value: 'SOFTWARE', label: 'Software', labelKey: 'industrySoftware' },
  { value: 'SPORTS', label: 'Sports', labelKey: 'industrySports' },
  { value: 'TECHNOLOGY', label: 'Technology', labelKey: 'industryTechnology' },
  { value: 'TELECOMMUNICATIONS', label: 'Telecommunications', labelKey: 'industryTelecommunications' },
  { value: 'TELEVISION', label: 'Television', labelKey: 'industryTelevision' },
  { value: 'TRANSPORTATION', label: 'Transportation', labelKey: 'industryTransportation' },
  { value: 'VENTURE CAPITAL', label: 'Venture Capital', labelKey: 'industryVentureCapital' },
];

// CrmDrawer 直接渲染 option.label，因此先本地化。
const industryOptionsLocalized = computed(() =>
  industryOptions.map((o) => ({ ...o, label: o.labelKey ? tr(o.labelKey) : o.label }))
);

// 抽屉国家选项
const countryOptions = COUNTRIES.map((c) => ({ value: c.code, label: c.name }));

// 货币选项
const currencyOptions = CURRENCY_CODES.filter((c: any) => c.value).map((c: any) => ({
  value: c.value,
  label: c.label,
  color: 'bg-[var(--surface-sunken)] text-[var(--text-secondary)]',
}));

// 抽屉基础列
const baseDrawerColumns = computed(() => [
  { key: 'name', label: 'Name', type: 'text' },
  { key: 'industry', label: tr('industry'), type: 'select', icon: Briefcase, options: industryOptionsLocalized.value, placeholder: tr('selectIndustry') },
  { key: 'website', label: 'Website', type: 'text', icon: Globe, placeholder: 'https://example.com' },
  { key: 'phone', label: 'Phone', type: 'text', icon: Phone, placeholder: '+1 (555) 000-0000' },
  { key: 'email', label: 'Email', type: 'email', icon: Mail, placeholder: 'contact@company.com' },
  { key: 'annualRevenue', label: 'Revenue', type: 'number', icon: DollarSign, placeholder: '0' },
  { key: 'currency', label: 'Currency', type: 'select', icon: Banknote, options: currencyOptions, placeholder: 'Select currency' },
  { key: 'numberOfEmployees', label: 'Employees', type: 'number', icon: Users, placeholder: '0' },
  { key: 'addressLine', label: 'Address', type: 'text', icon: MapPin, placeholder: 'Street address' },
  { key: 'city', label: 'City', type: 'text', placeholder: 'City' },
  { key: 'state', label: 'State', type: 'text', placeholder: 'State/Province' },
  { key: 'postcode', label: 'Postal Code', type: 'text', placeholder: 'Postal code' },
  { key: 'country', label: 'Country', type: 'select', options: countryOptions, placeholder: 'Select country' },
  { key: 'description', label: 'Notes', type: 'textarea', icon: FileText, placeholder: 'Add notes about this account...' },
]);

// 表格列配置
const columns = computed<ColumnDef[]>(() => [
  { key: 'name', label: tr('account'), type: 'text', width: 'w-60', canHide: false, emptyText: tr('untitled') },
  {
    key: 'industry',
    label: tr('industry'),
    type: 'text',
    width: 'w-40',
    emptyText: '',
    format: (v) => (v ? getOptionLabel(v, industryOptions as any, tr as any) : ''),
  },
  {
    key: 'annualRevenue',
    label: tr('revenue'),
    type: 'number',
    width: 'w-32',
    format: (value, row) => formatCurrency(value, row?.currency || 'USD', true, lang.value),
  },
  { key: 'phone', label: tr('phone'), type: 'text', width: 'w-36', emptyText: '' },
  { key: 'createdAt', label: tr('created'), type: 'date', width: 'w-36', editable: false },
  // 默认隐藏
  { key: 'website', label: tr('website'), type: 'text', width: 'w-44', canHide: true, emptyText: '' },
]);

// 默认可见列（不含 website）
const DEFAULT_VISIBLE_COLUMNS = ['name', 'industry', 'annualRevenue', 'phone', 'createdAt'];

const visibleColumns = ref<string[]>([...DEFAULT_VISIBLE_COLUMNS]);
const currentUser = ref<any>(null);

onMounted(() => {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      visibleColumns.value = JSON.parse(saved);
    } catch (e) {
      console.error('Failed to parse saved columns:', e);
    }
  }
  currentUser.value = getCurrentUser();
});

// 列可见性变化时保存
watch(visibleColumns, (cols) => {
  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cols));
  }
});

function toggleColumn(key: string) {
  const col = columns.value.find((c) => c.key === key);
  if (col?.canHide === false) return;
  if (visibleColumns.value.includes(key)) {
    visibleColumns.value = visibleColumns.value.filter((k) => k !== key);
  } else {
    visibleColumns.value = [...visibleColumns.value, key];
  }
}

// ---------------------------------------------------------------- 数据加载

interface AccountRow {
  [key: string]: any;
}

const data = ref<Record<string, any>>({
  accounts: [],
  pagination: { page: 1, limit: 10, total: 0, totalPages: 0 },
  filters: { search: '', industry: '', assigned_to: [], tags: [], created_at_gte: '', created_at_lte: '' },
  isAdmin: false,
  users: [],
  contacts: [],
  tags: [],
  teams: [],
});

/**
 * 数据尚未到达时不要渲染空状态：旧版是 SSR，首屏直接带数据，
 * 而 SPA 会先渲染一帧“空列表”，再被真实数据替换 —— 这一帧的差异
 * 会被视觉对拍捕捉到。加载期间保持表格区为空即可。
 */
const isLoading = ref(true);
const loadTracker = createLoadTracker();

function queryList(name: string): string[] {
  const raw = route.query[name];
  if (raw === undefined || raw === null) return [];
  return Array.isArray(raw) ? raw.map(String) : [String(raw)];
}

function queryValue(name: string): string {
  const raw = route.query[name];
  if (raw === undefined || raw === null) return '';
  return Array.isArray(raw) ? String(raw[0] ?? '') : String(raw);
}

/**
 * 复刻旧版 `+page.server.js` 的 load()：拼装查询参数、并行取数、逐字转换。
 */
async function loadData() {
  // 只有「首次」加载才把 document 标记为 loading：AutoRefresh（旧版的
  // invalidateAll）在后台刷新时保留旧数据，不会清空表格。若每次轮询都
  // 标记 loading，表格每 3 秒闪一次空白，页面也永远达不到稳定状态。
  loadTracker.begin();
  const poolParam = queryValue('pool');
  const pool = ['public', 'private', 'all'].includes(poolParam) ? poolParam : '';

  const filters = {
    search: queryValue('search'),
    industry: queryValue('industry'),
    assigned_to: queryList('assigned_to'),
    tags: queryList('tags'),
    created_at_gte: queryValue('created_at_gte'),
    created_at_lte: queryValue('created_at_lte'),
  };

  const page = parseInt(queryValue('page') || '1');
  const limit = parseInt(queryValue('limit') || '10');
  const sort = queryValue('sort') || 'name';
  const order = queryValue('order') || 'asc';
  const status = queryValue('status');

  const qs = new URLSearchParams();
  qs.append('limit', limit.toString());
  qs.append('offset', ((page - 1) * limit).toString());
  // 旧版 buildQueryParams() 把 sort/order 合成 Django 的 ordering 参数
  // （desc 用 `-` 前缀），此处逐字沿用。
  qs.append('ordering', order === 'desc' ? `-${sort}` : sort);
  if (pool) qs.append('pool', pool);
  if (filters.search) qs.append('search', filters.search);
  if (filters.industry) qs.append('industry', filters.industry);
  filters.assigned_to.forEach((id) => qs.append('assigned_to', id));
  filters.tags.forEach((id) => qs.append('tags', id));
  if (filters.created_at_gte) qs.append('created_at__gte', filters.created_at_gte);
  if (filters.created_at_lte) qs.append('created_at__lte', filters.created_at_lte);

  let response: any = {};
  try {
    response = await api.get(`/accounts/?${qs.toString()}`);
  } catch (err) {
    console.error('Error fetching accounts from API:', err);
    isLoading.value = false;
    loadTracker.end(false);
    return;
  }

  let accounts: any[] = [];
  let total = 0;

  if (response.active_accounts && response.closed_accounts) {
    const activeAccounts = response.active_accounts.open_accounts || [];
    const closedAccounts = response.closed_accounts.close_accounts || [];
    const activeCount = response.active_accounts.open_accounts_count || activeAccounts.length;
    const closedCount = response.closed_accounts.close_accounts_count || closedAccounts.length;

    if (status === 'open') {
      accounts = activeAccounts;
      total = activeCount;
    } else if (status === 'closed') {
      accounts = closedAccounts;
      total = closedCount;
    } else {
      accounts = [...activeAccounts, ...closedAccounts];
      total = activeCount + closedCount;
    }
  } else if (response.results) {
    accounts = response.results;
    total = response.count || 0;
  }

  const transformedAccounts: AccountRow[] = accounts.map((account) => {
    const opportunityCount = account.opportunities?.length || 0;
    const contactCount = account.contacts?.length || 0;
    const taskCount = account.tasks?.length || 0;
    const caseCount = account.cases?.length || 0;

    const openOpportunities =
      account.opportunities?.filter((opp: any) => !['CLOSED_WON', 'CLOSED_LOST'].includes(opp.stage)).length || 0;

    const totalOpportunityValue =
      account.opportunities?.reduce((sum: number, opp: any) => sum + (parseFloat(opp.amount) || 0), 0) || 0;

    return {
      id: account.id,
      name: account.name,
      email: account.email,
      phone: account.phone,
      website: account.website,
      industry: account.industry,
      description: account.description,
      // Comments - the drawer renders them through CommentSection, which
      // expects the raw shape ({id, comment, commented_on, commented_by}).
      comments: account.comments || [],
      isActive: account.is_active === true,
      createdAt: account.created_at,
      updatedAt: account.updated_at || account.created_at,

      addressLine: account.address_line,
      city: account.city,
      state: account.state,
      postcode: account.postcode,
      country: account.country,

      annualRevenue: account.annual_revenue ? parseFloat(account.annual_revenue) : null,
      currency: account.currency || null,
      numberOfEmployees: account.number_of_employees,

      owner:
        account.assigned_to && account.assigned_to.length > 0
          ? {
              id: account.assigned_to[0].id,
              name: account.assigned_to[0].user_details?.email || 'Unknown',
              email: account.assigned_to[0].user_details?.email,
              profilePhoto: account.assigned_to[0].user_details?.profile_pic,
            }
          : account.created_by
            ? {
                id: account.created_by.id,
                name: account.created_by.email,
                email: account.created_by.email,
                profilePhoto: account.created_by.profile_pic,
              }
            : null,

      opportunityCount,
      contactCount,
      taskCount,
      caseCount,
      openOpportunities,
      totalOpportunityValue,

      topContacts:
        account.contacts?.slice(0, 3).map((contact: any) => ({
          id: contact.id,
          name: `${contact.first_name || ''} ${contact.last_name || ''}`.trim(),
        })) || [],

      assignedTo: (account.assigned_to || []).map((u: any) => u.id),
      contacts: (account.contacts || []).map((c: any) => c.id),
      tags: (account.tags || []).map((t: any) => t.id),

      assignedToData: account.assigned_to || [],
      contactsData: account.contacts || [],
      tagsData: account.tags || [],
      teams: (account.teams || []).map((t: any) => t.id),
      teamsData: account.teams || [],
    };
  });

  const users = (response.users || []).map((u: any) => ({ id: u.id, email: u.user__email }));
  const allContacts = (response.contacts || []).map((c: any) => ({ id: c.id, name: c.first_name || 'Unknown' }));
  const allTags = (response.tags || []).map((t: any) => ({
    id: t.id,
    name: t.name,
    slug: t.slug,
    color: t.color || 'blue',
  }));
  const allTeams = (response.teams || []).map((t: any) => ({ id: t.id, name: t.name }));

  data.value = {
    accounts: transformedAccounts,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    filters,
    isAdmin: isAdmin.value,
    users,
    contacts: allContacts,
    tags: allTags,
    teams: allTeams,
  };
  isLoading.value = false;
  loadTracker.end(true);
}

// ---------------------------------------------------------------- 公共池 / 状态筛选

const accounts = computed<AccountRow[]>(() => data.value.accounts || []);
const pagination = computed<any>(() => data.value.pagination || { page: 1, limit: 10, total: 0, totalPages: 0 });

// 公开/私有池：管理员默认 all，普通用户默认 private。
// 旧版的服务端 load 用 `locals.profile?.role === 'ADMIN'` 判定管理员，而
// `locals.profile.role` 来自 access JWT 的 role claim
// （frontend/src/hooks.server.js）。SPA 没有服务端 hook，所以读同一个 claim ——
// 不能读 localStorage 的 `user` 对象：它的字段结构依赖登录接口的响应，
// 在只注入 token 的场景下根本不存在，管理员会被误判成普通用户。
const isAdmin = computed(() => isAdminToken(auth.accessToken));
const poolSelection = computed(() => {
  const p = queryValue('pool');
  return p === 'public' || p === 'private' || p === 'all' ? p : isAdmin.value ? 'all' : 'private';
});
const poolPublicSelected = computed(() => poolSelection.value === 'public' || poolSelection.value === 'all');
const poolPrivateSelected = computed(() => poolSelection.value === 'private' || poolSelection.value === 'all');

async function togglePoolTab(tab: 'public' | 'private') {
  let next: string;
  if (tab === 'public') {
    if (poolPublicSelected.value) next = poolPrivateSelected.value ? 'private' : 'public';
    else next = 'all';
  } else {
    if (poolPrivateSelected.value) next = poolPublicSelected.value ? 'public' : 'private';
    else next = 'all';
  }
  if (next === poolSelection.value && queryValue('pool')) return;
  const url = new URL(route.fullPath, window.location.origin);
  url.searchParams.set('pool', next);
  url.searchParams.set('page', '1');
  await router.replace(url.pathname + url.search);
  await loadData();
}

// ---------------------------------------------------------------- 选项

const userOptions = computed(() => (data.value.users || []).map((u: any) => ({ value: u.id, label: u.email })));
const contactOptions = computed(() => (data.value.contacts || []).map((c: any) => ({ value: c.id, label: c.name })));
const tagOptions = computed(() =>
  (data.value.tags || []).map((t: any) => ({ id: t.id, name: t.name, color: t.color || 'blue' }))
);
const teamOptions = computed(() => (data.value.teams || []).map((t: any) => ({ value: t.id, label: t.name })));

const drawerColumns = computed(() => [
  ...baseDrawerColumns.value,
  { key: 'assignedTo', label: 'Assigned To', type: 'multiselect', icon: UserPlus, options: userOptions.value, placeholder: 'Select users', emptyText: 'Not assigned' },
  { key: 'teams', label: 'Teams', type: 'multiselect', icon: Users, options: teamOptions.value, placeholder: 'Select teams', emptyText: 'No teams' },
  { key: 'contacts', label: 'Contacts', type: 'multiselect', icon: Contact, options: contactOptions.value, placeholder: 'Link contacts', emptyText: 'No contacts' },
  { key: 'tags', label: 'Tags', type: 'multiselect', icon: Tag, options: tagOptions.value, placeholder: 'Add tags', emptyText: 'No tags' },
]);

// ---------------------------------------------------------------- 抽屉状态

const drawerOpen = ref(false);
const drawerMode = ref<'view' | 'create'>('view');
const selectedAccount = ref<any>(null);
const drawerLoading = ref(false);
const isSubmitting = ref(false);

const emptyAccount = {
  name: '', industry: '', website: '', phone: '', email: '', description: '',
  addressLine: '', city: '', state: '', postcode: '', country: '',
  annualRevenue: '', currency: '', numberOfEmployees: '',
  assignedTo: [] as string[], teams: [] as string[], contacts: [] as string[], tags: [] as string[],
};

const drawerFormData = ref<any>({ ...emptyAccount });

/**
 * 显式初始化抽屉表单（旧版同样是显式调用，而非响应式副作用），
 * 避免自动刷新覆盖用户正在进行的编辑。
 */
function initDrawerForm() {
  if (drawerMode.value === 'create') {
    drawerFormData.value = { ...emptyAccount, currency: orgSettings.value.default_currency || 'USD' };
  } else if (selectedAccount.value) {
    drawerFormData.value = {
      ...selectedAccount.value,
      currency: selectedAccount.value.currency || orgSettings.value.default_currency || 'USD',
    };
  }
}

const isClosed = computed(() => selectedAccount.value?.isActive === false);

// URL 同步：同一记录不重复初始化，保留用户编辑。
let lastDrawerKey: string | null = null;
watch(
  () => [queryValue('view'), queryValue('action'), accounts.value.length],
  () => {
    const viewId = queryValue('view');
    const action = queryValue('action');
    const key = action === 'create' ? 'create' : viewId || null;

    if (key === null) {
      lastDrawerKey = null;
      return;
    }
    if (key === lastDrawerKey) return;

    if (action === 'create') {
      lastDrawerKey = key;
      selectedAccount.value = null;
      drawerMode.value = 'create';
      drawerOpen.value = true;
      initDrawerForm();
    } else if (accounts.value.length > 0) {
      const account = accounts.value.find((a) => a.id === viewId);
      if (account) {
        lastDrawerKey = key;
        selectedAccount.value = account;
        drawerMode.value = 'view';
        drawerOpen.value = true;
        initDrawerForm();
        void refreshRecordComments(viewId);
      }
    }
  },
  { immediate: true },
);

async function updateUrl(viewId: string | null, action: string | null) {
  const url = new URL(route.fullPath, window.location.origin);
  if (viewId) {
    url.searchParams.set('view', viewId);
    url.searchParams.delete('action');
  } else if (action) {
    url.searchParams.set('action', action);
    url.searchParams.delete('view');
  } else {
    url.searchParams.delete('view');
    url.searchParams.delete('action');
  }
  await router.replace(url.pathname + url.search);
}

function openAccount(account: any) {
  selectedAccount.value = account;
  drawerMode.value = 'view';
  drawerOpen.value = true;
  lastDrawerKey = account.id;
  initDrawerForm();
  updateUrl(account.id, null);
  void refreshRecordComments(account.id);
}

/** Re-read the record detail so a reopened drawer shows the newest comments. */
async function refreshRecordComments(id: string) {
  try {
    const detail: any = await api.get(`/accounts/${id}/`);
    const fresh = detail?.account_obj;
    const comments = detail?.comments;
    if (!fresh || !comments) return;
    // Patch ONLY comments. `fresh` is the raw snake_case detail object: copying
    // it over the transformed row would replace `contacts`/`assigned_to`/`tags`
    // (ID arrays) with nested objects, breaking every multiselect in the drawer.
    if (selectedAccount.value?.id === id) selectedAccount.value.comments = comments;
    const row = accounts.value.find((a: any) => a.id === id);
    if (row) row.comments = comments;
  } catch {
    // Keep the list snapshot if the detail request fails.
  }
}

function openCreate() {
  selectedAccount.value = null;
  drawerMode.value = 'create';
  drawerOpen.value = true;
  lastDrawerKey = 'create';
  initDrawerForm();
  updateUrl(null, 'create');
}

async function closeDrawer() {
  drawerOpen.value = false;
  await updateUrl(null, null);
}

function handleDrawerChange(open: boolean) {
  drawerOpen.value = open;
  if (!open) {
    updateUrl(null, null);
  }
}

// ---------------------------------------------------------------- 筛选

const industries = computed(() => {
  const uniqueIndustries = [...new Set(accounts.value.map((a) => a.industry).filter(Boolean))];
  return uniqueIndustries.sort();
});

const industryFilterOptions = computed(() => [
  { value: '', label: tr('allIndustries') },
  ...industries.value.map((ind) => ({ value: ind, label: getOptionLabel(ind, industryOptions as any, tr as any) })),
]);

const filters = computed<any>(() => data.value.filters);

const activeFiltersCount = computed(() => {
  let count = 0;
  if (filters.value.search) count++;
  if (filters.value.industry) count++;
  if (filters.value.assigned_to?.length > 0) count++;
  if (filters.value.tags?.length > 0) count++;
  if (filters.value.created_at_gte || filters.value.created_at_lte) count++;
  return count;
});

async function updateFilters(newFilters: Record<string, any>) {
  const url = new URL(route.fullPath, window.location.origin);
  ['search', 'industry', 'assigned_to', 'tags', 'created_at_gte', 'created_at_lte'].forEach((key) =>
    url.searchParams.delete(key)
  );
  Object.entries(newFilters).forEach(([key, value]) => {
    if (Array.isArray(value)) {
      value.forEach((v) => url.searchParams.append(key, v));
    } else if (value && value !== 'ALL') {
      url.searchParams.set(key, value);
    }
  });
  await router.replace(url.pathname + url.search);
  await loadData();
}

function clearFilters() {
  updateFilters({});
}

async function handlePageChange(newPage: number) {
  const url = new URL(route.fullPath, window.location.origin);
  url.searchParams.set('page', newPage.toString());
  await router.replace(url.pathname + url.search);
  await loadData();
}

async function handleLimitChange(newLimit: number) {
  const url = new URL(route.fullPath, window.location.origin);
  url.searchParams.set('limit', newLimit.toString());
  url.searchParams.set('page', '1');
  await router.replace(url.pathname + url.search);
  await loadData();
}

// 状态 chip（服务端已过滤，这里再做一次前端筛选）
const statusChipFilter = ref<'ALL' | 'active' | 'closed'>('ALL');
const filtersExpanded = ref(false);

const filteredAccounts = computed(() => {
  if (statusChipFilter.value === 'active') {
    return accounts.value.filter((a) => a.isActive !== false);
  } else if (statusChipFilter.value === 'closed') {
    return accounts.value.filter((a) => a.isActive === false);
  }
  return accounts.value;
});

const visibleColumnCount = computed(() => visibleColumns.value.length);
const totalColumnCount = computed(() => columns.value.length);
const activeCount = computed(() => accounts.value.filter((a) => a.isActive !== false).length);
const closedCount = computed(() => accounts.value.filter((a) => a.isActive === false).length);

// ---------------------------------------------------------------- 表单与提交

function getAccountInitials(account: any) {
  return getInitials(account.name, 1);
}

function handleDrawerFieldChange(field: string, value: any) {
  drawerFormData.value = { ...drawerFormData.value, [field]: value };
}

/** 旧版隐藏表单的字段集合 → API 请求体。 */
function buildAccountBody(): Record<string, any> {
  const d = drawerFormData.value;
  return {
    name: (d.name || '').trim(),
    email: (d.email || '').trim() || null,
    phone: (d.phone || '').trim() || null,
    website: (d.website || '').trim() || null,
    industry: (d.industry || '').trim() || null,
    description: (d.description || '').trim() || null,
    address_line: (d.addressLine || '').trim() || null,
    city: (d.city || '').trim() || null,
    state: (d.state || '').trim() || null,
    postcode: (d.postcode || '').trim() || null,
    country: (d.country || '').trim() || null,
    annual_revenue: d.annualRevenue ? parseFloat(d.annualRevenue) : null,
    currency: (d.currency || '').trim() || null,
    number_of_employees: d.numberOfEmployees ? parseInt(d.numberOfEmployees, 10) : null,
    assigned_to: d.assignedTo || [],
    contacts: d.contacts || [],
    tags: d.tags || [],
    teams: d.teams || [],
  };
}

/** 提交前让失焦的输入框提交未决改动（旧版通过 blur 实现）。 */
function commitFocusedField() {
  if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
}

async function handleDrawerUpdate() {
  if (drawerMode.value !== 'view' || !selectedAccount.value || isClosed.value) return;
  commitFocusedField();
  isSubmitting.value = true;
  try {
    await api.patch(`/accounts/${selectedAccount.value.id}/`, buildAccountBody());
    toast.success(tr('accountUpdated'));
    await closeDrawer();
    await loadData();
  } catch (err) {
    toast.error(tr('failedToSubmitForm'));
  } finally {
    isSubmitting.value = false;
  }
}

async function handleDrawerSave() {
  if (drawerMode.value !== 'create') return;
  commitFocusedField();
  isSubmitting.value = true;
  try {
    await api.post('/accounts/', buildAccountBody());
    toast.success(tr('accountCreated'));
    await closeDrawer();
    await loadData();
  } catch (err) {
    toast.error(tr('failedToSubmitForm'));
  } finally {
    isSubmitting.value = false;
  }
}

async function handleDelete() {
  if (!selectedAccount.value) return;
  if (!confirm(`Are you sure you want to delete "${selectedAccount.value.name}"?`)) return;
  isSubmitting.value = true;
  try {
    await api.delete(`/accounts/${selectedAccount.value.id}/`);
    toast.success(tr('accountDeleted'));
    await closeDrawer();
    await loadData();
  } catch (err) {
    toast.error(tr('failedToSubmitForm'));
  } finally {
    isSubmitting.value = false;
  }
}

async function handleClose() {
  if (!selectedAccount.value) return;
  isSubmitting.value = true;
  try {
    await api.patch(`/accounts/${selectedAccount.value.id}/`, { is_active: false });
    toast.success(tr('accountClosed'));
    await closeDrawer();
    await loadData();
  } catch (err) {
    toast.error(tr('failedToSubmitForm'));
  } finally {
    isSubmitting.value = false;
  }
}

async function handleReopen() {
  if (!selectedAccount.value) return;
  isSubmitting.value = true;
  try {
    await api.patch(`/accounts/${selectedAccount.value.id}/`, { is_active: true });
    toast.success(tr('accountReopened'));
    await loadData();
  } catch (err) {
    toast.error(tr('failedToSubmitForm'));
  } finally {
    isSubmitting.value = false;
  }
}

// 快速创建关联实体
function handleAddContact() {
  if (selectedAccount.value) router.push(`/contacts?action=create&accountId=${selectedAccount.value.id}`);
}
function handleAddOpportunity() {
  if (selectedAccount.value) router.push(`/opportunities?action=create&accountId=${selectedAccount.value.id}`);
}
function handleAddCase() {
  if (selectedAccount.value) router.push(`/cases?action=create&accountId=${selectedAccount.value.id}`);
}
function handleAddTask() {
  if (selectedAccount.value) router.push(`/tasks?action=create&accountId=${selectedAccount.value.id}`);
}

function getCurrentUser(): any {
  try {
    return JSON.parse(localStorage.getItem('user') || 'null');
  } catch {
    return null;
  }
}

watch(() => tr('accounts'), (title) => setPageMeta(`${title} - openCRM`), { immediate: true });

onMounted(() => {
  loadData();
});
</script>

<template>
<PageHeader
  :title="tr('accounts')"
  :subtitle="`${tr('countOfTotal', { current: filteredAccounts.length, total: accounts.length })} ${tr('accounts')}`"
>
  <template #actions>
    <div class="flex items-center gap-2">
      <!-- 公开/私有池切换 -->
      <div class="flex gap-1">
        <button
          type="button"
          @click="togglePoolTab('public')"
          :class="`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition-colors ${poolPublicSelected ? 'bg-[var(--color-primary-default)] text-white' : 'bg-[var(--surface-sunken)] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)]'}`"
        >
          {{ tr('publicPool') }}
        </button>
        <button
          type="button"
          @click="togglePoolTab('private')"
          :class="`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition-colors ${poolPrivateSelected ? 'bg-[var(--color-primary-default)] text-white' : 'bg-[var(--surface-sunken)] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)]'}`"
        >
          {{ tr('privatePool') }}
        </button>
      </div>

      <div class="mx-1 h-6 w-px bg-[var(--border-default)]"></div>

      <!-- 状态筛选 chip -->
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
            {{ accounts.length }}
          </span>
        </button>
        <button
          type="button"
          @click="statusChipFilter = 'active'"
          :class="`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition-colors ${statusChipFilter === 'active' ? 'bg-[var(--color-success-default)] text-white' : 'bg-[var(--surface-sunken)] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)]'}`"
        >
          {{ tr('active') }}
          <span
            :class="`rounded-full px-1.5 py-0.5 text-xs ${statusChipFilter === 'active' ? 'bg-[var(--color-success-dark)] text-white/90' : 'bg-[var(--border-default)] text-[var(--text-tertiary)]'}`"
          >
            {{ activeCount }}
          </span>
        </button>
        <button
          type="button"
          @click="statusChipFilter = 'closed'"
          :class="`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition-colors ${statusChipFilter === 'closed' ? 'bg-[var(--text-secondary)] text-white' : 'bg-[var(--surface-sunken)] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)]'}`"
        >
          {{ tr('closed') }}
          <span
            :class="`rounded-full px-1.5 py-0.5 text-xs ${statusChipFilter === 'closed' ? 'bg-[var(--text-tertiary)] text-white/90' : 'bg-[var(--border-default)] text-[var(--text-tertiary)]'}`"
          >
            {{ closedCount }}
          </span>
        </button>
      </div>

      <div class="bg-border mx-1 h-6 w-px"></div>

      <!-- 筛选展开按钮 -->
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

      <!-- 列可见性下拉 -->
      <DropdownMenu part="root">
        <DropdownMenu part="trigger" as-child>
          <Button variant="outline" size="sm" class="gap-2">
            <Eye class="h-4 w-4" />
            {{ tr('columns') }}
            <span
              v-if="visibleColumnCount < totalColumnCount"
              class="rounded-full bg-[var(--color-primary-light)] px-1.5 py-0.5 text-xs font-medium text-[var(--color-primary-default)]"
            >
              {{ visibleColumnCount }}/{{ totalColumnCount }}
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
      <Button @click="openCreate" :disabled="false">
        <Plus class="mr-2 h-4 w-4" />
        {{ tr('newAccount') }}
      </Button>
    </div>
  </template>
</PageHeader>

<div class="flex-1">
  <!-- 可折叠筛选栏 -->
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
      :placeholder="tr('searchAccounts')"
    />
    <SelectFilter
      :label="tr('industry')"
      :options="industryFilterOptions"
      :model-value="filters.industry"
      :onchange="(value: string | string[]) => updateFilters({ ...filters, industry: value })"
    />
    <DateRangeFilter
      :label="tr('created')"
      :start-date="filters.created_at_gte"
      :end-date="filters.created_at_lte"
      :onchange="(start: string, end: string) => updateFilters({ ...filters, created_at_gte: start, created_at_lte: end })"
    />
    <TagFilter
      :tags="tagOptions"
      :model-value="filters.tags"
      :onchange="(ids: string[]) => updateFilters({ ...filters, tags: ids })"
    />
  </FilterBar>
  <!-- 客户表格 -->
  <div v-if="!isLoading && filteredAccounts.length === 0" class="flex flex-col items-center justify-center py-16 text-center">
      <div class="mb-4 flex size-16 items-center justify-center rounded-[var(--radius-xl)] bg-[var(--surface-sunken)]">
        <Building2 class="size-8 text-[var(--text-tertiary)]" />
      </div>
      <h3 class="text-[var(--text-primary)] text-lg font-medium">{{ tr('noAccountsFound') }}</h3>
      <p class="text-[var(--text-secondary)] mt-1 text-sm">{{ tr('tryAdjustingFilters') }}</p>
    </div>
  <template v-else-if="!isLoading">
    <!-- 桌面表格 -->
    <div class="hidden md:block">
      <CrmTable
        :data="filteredAccounts"
        :columns="columns"
        v-model:visible-columns="visibleColumns"
        :on-row-click="(row: any) => openAccount(row)"
      >
        <template #emptyState>
          <div class="flex flex-col items-center justify-center py-16 text-center">
            <div class="mb-4 flex size-16 items-center justify-center rounded-[var(--radius-xl)] bg-[var(--surface-sunken)]">
              <Building2 class="size-8 text-[var(--text-tertiary)]" />
            </div>
            <h3 class="text-[var(--text-primary)] text-lg font-medium">{{ tr('noAccountsFound') }}</h3>
          </div>
        </template>
      </CrmTable>
    </div>

    <!-- 移动端卡片视图 -->
    <div class="divide-y divide-[var(--border-default)] md:hidden">
      <button
        v-for="account in filteredAccounts"
        :key="account.id"
        type="button"
        :class="`flex w-full items-start gap-4 p-4 text-left transition-colors hover:bg-[var(--surface-sunken)] ${!account.isActive ? 'opacity-60' : ''}`"
        @click="openAccount(account)"
      >
        <div
          class="flex size-12 shrink-0 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--color-primary-default)] text-sm font-medium text-white"
        >
          {{ getAccountInitials(account) }}
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex items-start justify-between gap-2">
            <div>
              <p class="font-medium text-[var(--text-primary)]">{{ account.name }}</p>
              <div class="mt-1 flex items-center gap-1.5">
                <span
                  v-if="account.isActive !== false"
                  class="inline-flex items-center rounded-full bg-[var(--color-success-light)] px-2.5 py-1 text-xs font-medium text-[var(--color-success-default)] dark:bg-[var(--color-success-default)]/15"
                >
                  {{ tr('active') }}
                </span>
                <span
                  v-else
                  class="inline-flex items-center rounded-full bg-[var(--surface-sunken)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)]"
                >
                  {{ tr('closed') }}
                </span>
              </div>
            </div>
          </div>
          <div
            class="mt-2 flex flex-wrap items-center gap-3 text-sm text-[var(--text-secondary)]"
          >
            <span v-if="account.industry">{{ getOptionLabel(account.industry, industryOptions as any, tr as any) }}</span>
            <div class="flex items-center gap-1">
              <Users class="size-3.5 text-[var(--text-tertiary)]" />
              <span>{{ account.contactCount || 0 }}</span>
            </div>
            <div class="flex items-center gap-1">
              <Target class="size-3.5 text-[var(--text-tertiary)]" />
              <span>{{ account.opportunityCount || 0 }}</span>
            </div>
            <div class="flex items-center gap-1">
              <Calendar class="size-3.5 text-[var(--text-tertiary)]" />
              <span>{{ formatRelativeDate(account.createdAt) }}</span>
            </div>
          </div>
        </div>
      </button>
    </div>
  </template>

  <!-- 分页 -->
  <Pagination
    :page="pagination.page"
    :limit="pagination.limit"
    :total="pagination.total"
    :on-page-change="handlePageChange"
    :on-limit-change="handleLimitChange"
  />
</div>

<!-- 客户抽屉 -->
<CrmDrawer
  v-model:open="drawerOpen"
  :on-open-change="handleDrawerChange"
  class="w-[1200px] sm:max-w-[1200px]"
  :data="drawerFormData"
  :columns="drawerColumns"
  title-key="name"
  :title-placeholder="tr('accountName')"
  :header-label="tr('account')"
  :mode="drawerMode"
  :loading="drawerLoading || isSubmitting"
  :on-field-change="handleDrawerFieldChange"
  :on-delete="handleDelete"
  :on-close="closeDrawer"
>
  <template #activitySection>
    <!-- 已关闭客户提示 -->
    <div
      v-if="isClosed && drawerMode !== 'create'"
      class="mb-4 rounded-[var(--radius-lg)] border border-[var(--color-negative-light)] bg-[var(--color-negative-light)] p-3 dark:border-[var(--color-negative-default)]/30 dark:bg-[var(--color-negative-default)]/10"
    >
      <div class="flex gap-2">
        <AlertTriangle class="mt-0.5 size-4 shrink-0 text-[var(--color-negative-default)]" />
        <div>
          <p class="text-sm font-medium text-[var(--color-negative-default)]">{{ tr('thisAccountIsClosed') }}</p>
          <p class="mt-0.5 text-xs text-[var(--color-negative-default)]/80">
            {{ tr('reopenAccountToMakeChanges') }}
          </p>
        </div>
      </div>
    </div>

    <!-- 关联实体统计（仅查看模式） -->
    <div v-if="drawerMode !== 'create' && selectedAccount" class="mb-4">
      <p
        class="mb-2 text-xs font-medium tracking-wider text-[var(--text-tertiary)] uppercase"
      >
        {{ tr('related') }}
      </p>
      <div class="grid grid-cols-4 gap-2">
        <div class="rounded-[var(--radius-lg)] bg-[var(--surface-sunken)] p-2 text-center">
          <div class="flex items-center justify-center gap-1 text-[var(--text-tertiary)]">
            <Users class="size-3.5" />
          </div>
          <p class="mt-0.5 text-lg font-semibold text-[var(--text-primary)]">
            {{ selectedAccount.contactCount || 0 }}
          </p>
          <p class="text-[10px] text-[var(--text-secondary)]">{{ tr('contacts') }}</p>
        </div>
        <div class="rounded-[var(--radius-lg)] bg-[var(--surface-sunken)] p-2 text-center">
          <div class="flex items-center justify-center gap-1 text-[var(--text-tertiary)]">
            <Target class="size-3.5" />
          </div>
          <p class="mt-0.5 text-lg font-semibold text-[var(--text-primary)]">
            {{ selectedAccount.opportunityCount || 0 }}
          </p>
          <p class="text-[10px] text-[var(--text-secondary)]">{{ tr('opportunities') }}</p>
        </div>
        <div class="rounded-[var(--radius-lg)] bg-[var(--surface-sunken)] p-2 text-center">
          <div class="flex items-center justify-center gap-1 text-[var(--text-tertiary)]">
            <AlertTriangle class="size-3.5" />
          </div>
          <p class="mt-0.5 text-lg font-semibold text-[var(--text-primary)]">
            {{ selectedAccount.caseCount || 0 }}
          </p>
          <p class="text-[10px] text-[var(--text-secondary)]">{{ tr('cases') }}</p>
        </div>
        <div class="rounded-[var(--radius-lg)] bg-[var(--surface-sunken)] p-2 text-center">
          <div class="flex items-center justify-center gap-1 text-[var(--text-tertiary)]">
            <CheckSquare class="size-3.5" />
          </div>
          <p class="mt-0.5 text-lg font-semibold text-[var(--text-primary)]">
            {{ selectedAccount.taskCount || 0 }}
          </p>
          <p class="text-[10px] text-[var(--text-secondary)]">{{ tr('tasks') }}</p>
        </div>
      </div>
    </div>

    <!-- 快捷操作（仅未关闭客户） -->
    <div v-if="drawerMode !== 'create' && selectedAccount && !isClosed" class="mb-4">
      <p
        class="mb-2 text-xs font-medium tracking-wider text-[var(--text-tertiary)] uppercase"
      >
        {{ tr('quickActions') }}
      </p>
      <div class="flex gap-2">
        <Button variant="outline" size="sm" @click="handleAddContact" class="flex-1">
          <Users class="mr-1.5 h-3.5 w-3.5" />
          {{ tr('addContact') }}
        </Button>
        <Button variant="outline" size="sm" @click="handleAddOpportunity" class="flex-1">
          <Target class="mr-1.5 h-3.5 w-3.5" />
          {{ tr('addOpportunity') }}
        </Button>
      </div>
      <div class="mt-2 flex gap-2">
        <Button variant="outline" size="sm" @click="handleAddCase" class="flex-1">
          <AlertTriangle class="mr-1.5 h-3.5 w-3.5" />
          {{ tr('addCase') }}
        </Button>
        <Button variant="outline" size="sm" @click="handleAddTask" class="flex-1">
          <CheckSquare class="mr-1.5 h-3.5 w-3.5" />
          {{ tr('addTask') }}
        </Button>
      </div>
    </div>

    <!-- 元信息 -->
    <div v-if="drawerMode !== 'create' && selectedAccount">
      <p
        class="mb-2 text-xs font-medium tracking-wider text-[var(--text-tertiary)] uppercase"
      >
        {{ tr('details') }}
      </p>
      <div class="grid grid-cols-2 gap-3 text-sm">
        <div>
          <p class="text-xs text-[var(--text-tertiary)]">{{ tr('owner') }}</p>
          <p class="font-medium text-[var(--text-primary)]">
            {{ selectedAccount.owner?.name || tr('unassigned') }}
          </p>
        </div>
        <div>
          <p class="text-xs text-[var(--text-tertiary)]">{{ tr('created') }}</p>
          <p class="font-medium text-[var(--text-primary)]">
            {{ formatRelativeDate(selectedAccount.createdAt) }}
          </p>
        </div>
      </div>

      <!-- 评论 -->
      <div class="mt-6 border-t border-[var(--border-default)] pt-4">
        <CommentSection
          :entity-id="selectedAccount.id"
          entity-type="accounts"
          :initial-comments="selectedAccount.comments || []"
          :current-user-email="currentUser?.email"
          :is-admin="currentUser?.organizations?.some((o: any) => o.role === 'ADMIN')"
        />
      </div>
    </div>
  </template>

  <template #footerActions>
    <template v-if="drawerMode === 'create'">
      <Button variant="outline" @click="closeDrawer" :disabled="isSubmitting">{{ tr('cancel') }}</Button>
      <Button @click="handleDrawerSave" :disabled="isSubmitting || !drawerFormData.name?.trim()">
        {{ isSubmitting ? tr('creating') : tr('createAccount') }}
      </Button>
    </template>
    <template v-else-if="isClosed">
      <Button variant="outline" @click="closeDrawer" :disabled="isSubmitting">{{ tr('cancel') }}</Button>
      <Button
        variant="outline"
        class="text-[var(--color-success-default)] hover:text-[var(--color-success-dark)]"
        @click="handleReopen"
        :disabled="isSubmitting"
      >
        <Unlock class="mr-1.5 size-4" />
        {{ tr('reopenAccount') }}
      </Button>
    </template>
    <template v-else>
      <Button variant="outline" @click="closeDrawer" :disabled="isSubmitting">{{ tr('cancel') }}</Button>
      <Button
        variant="ghost"
        class="text-[var(--color-primary-default)] hover:text-[var(--color-primary-dark)]"
        @click="handleClose"
        :disabled="isSubmitting"
      >
        <Lock class="mr-1.5 size-4" />
        {{ tr('closeAccount') }}
      </Button>
      <Button @click="handleDrawerUpdate" :disabled="isSubmitting || !drawerFormData.name?.trim()">
        {{ isSubmitting ? tr('saving') : tr('save') }}
      </Button>
    </template>
  </template>
</CrmDrawer>

<!-- 自动刷新：抽屉打开（编辑中）时暂停 -->
<AutoRefresh :interval="3000" :enabled="!drawerOpen" @refresh="loadData" />
</template>
