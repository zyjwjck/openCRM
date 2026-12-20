<script setup lang="ts">
/**
 * Contacts list —— Vue port of
 * `frontend/src/routes/(app)/contacts/+page.svelte` + `+page.server.js`.
 *
 * The legacy SvelteKit `load()` ran on the server; here the same endpoints and
 * the same transforms run client-side in `loadData()`. Form actions are
 * replaced by direct `api` calls with the same payloads/toasts as the legacy
 * `use:enhance` handlers.
 */
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { toast } from 'vue-sonner';
import {
  Plus,
  Eye,
  User,
  Mail,
  Phone,
  Building2,
  Briefcase,
  MapPin,
  FileText,
  Linkedin,
  PhoneOff,
  Tag,
  Filter
} from 'lucide-vue-next';
import {
  FilterBar,
  SearchInput,
  DateRangeFilter,
  TagFilter
} from '@/components/ui/filter';
import Pagination from '@/components/ui/pagination/Pagination.vue';
import Button from '@/components/ui/button/Button.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import DropdownMenu from '@/components/ui/dropdown-menu/DropdownMenu.vue';
import CrmTable from '@/components/ui/crm-table/CrmTable.vue';
import CrmDrawer from '@/components/ui/crm-drawer/CrmDrawer.vue';
import CommentSection from '@/components/ui/comment-section/CommentSection.vue';
import AutoRefresh from '@/components/common/AutoRefresh.vue';
import api, { normalizeError } from '@/api';
import { COUNTRIES } from '@/lib/constants/countries';
import { formatRelativeDate } from '@/lib/formatting';
import { createLoadTracker } from '@/lib/loading';
import { t, lang, useI18n } from '@/lib/i18n';
import { setPageMeta } from '@/lib/utils';

const i18n = useI18n();
const tr = i18n.t;
const route = useRoute();
const router = useRouter();

// Column visibility configuration
const STORAGE_KEY = 'contacts-column-config';

const columns = computed<any[]>(() => [
  {
    key: 'name',
    label: tr('contact'),
    type: 'text',
    width: 'w-48',
    editable: false,
    canHide: false,
    getValue: (row: any) => `${row.firstName || ''} ${row.lastName || ''}`.trim(),
    emptyText: tr('unnamed')
  },
  {
    key: 'organization',
    label: tr('company'),
    type: 'text',
    width: 'w-40',
    emptyText: ''
  },
  { key: 'title', label: tr('job_title'), type: 'text', width: 'w-36', emptyText: '' },
  { key: 'email', label: tr('email'), type: 'email', width: 'w-52', emptyText: '' },
  { key: 'phone', label: tr('phone'), type: 'text', width: 'w-36', emptyText: '' },
  {
    key: 'createdAt',
    label: tr('created'),
    type: 'date',
    width: 'w-32',
    editable: false
  },
  // Hidden by default
  {
    key: 'owner',
    label: tr('owner'),
    type: 'relation',
    width: 'w-36',
    relationIcon: 'user',
    canHide: true,
    getValue: (row: any) => row.owner?.name || row.owner?.email,
    emptyText: ''
  }
]);

// Default visible columns (excludes owner)
const DEFAULT_VISIBLE_COLUMNS = ['name', 'organization', 'title', 'email', 'phone', 'createdAt'];

const visibleColumns = ref<string[]>([...DEFAULT_VISIBLE_COLUMNS]);
const currentUser = ref<any>(null);

// Country options for drawer
const countryOptions = COUNTRIES.map((c) => ({ value: c.code, label: c.name }));

/**
 * Load column visibility from localStorage
 */
function loadColumnVisibility() {
  if (typeof window === 'undefined') return;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      // Filter to only include valid column keys
      visibleColumns.value = parsed.filter((key: string) => columns.value.some((c) => c.key === key));
    }
  } catch (e) {
    console.error('Failed to load column visibility:', e);
  }
}

onMounted(() => {
  loadColumnVisibility();
  currentUser.value = getCurrentUser();
  void loadData();
});

// Save to localStorage when column visibility changes
watch(
  visibleColumns,
  (cols) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cols));
    }
  },
  { deep: true, immediate: true }
);

/**
 * Toggle column visibility
 */
function toggleColumn(key: string) {
  const col = columns.value.find((c) => c.key === key);
  if (col?.canHide === false) return;

  if (visibleColumns.value.includes(key)) {
    visibleColumns.value = visibleColumns.value.filter((k) => k !== key);
  } else {
    visibleColumns.value = [...visibleColumns.value, key];
  }
}

// ---------------------------------------------------------------------------
// Legacy server load(), reproduced client-side
// ---------------------------------------------------------------------------

const data = ref<Record<string, any>>({
  contacts: [],
  pagination: { page: 1, limit: 10, total: 0, totalPages: 0 },
  filters: {
    search: '',
    assigned_to: [],
    tags: [],
    created_at_gte: '',
    created_at_lte: ''
  },
  allTags: [],
  accounts: []
});

/**
 * 数据尚未到达时不要渲染空状态：旧版是 SSR，首屏直接带数据，
 * 而 SPA 会先渲染一帧“空列表”，再被真实数据替换 —— 这一帧的差异
 * 会被视觉对拍捕捉到。加载期间保持表格区为空即可。
 */
const isLoading = ref(true);
const loadTracker = createLoadTracker();

function getCurrentUser(): any {
  try {
    return JSON.parse(localStorage.getItem('user') || 'null');
  } catch {
    return null;
  }
}

function queryValue(value: unknown): string {
  if (Array.isArray(value)) return typeof value[0] === 'string' ? value[0] : '';
  return typeof value === 'string' ? value : '';
}

function queryValues(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === 'string');
  return typeof value === 'string' ? [value] : [];
}

/** Transform Django contacts to match frontend structure - optimized (server.js). */
function transformContacts(response: any): any[] {
  let contacts: any[] = [];
  if (response?.contact_obj_list) {
    // Django custom response format
    contacts = response.contact_obj_list;
  } else if (response?.results) {
    // Standard Django pagination
    contacts = response.results;
  } else if (Array.isArray(response)) {
    // Direct array response
    contacts = response;
  }

  const transformedContacts: any[] = [];
  for (const contact of contacts) {
    const assignedTo = contact.assigned_to && contact.assigned_to.length > 0 ? contact.assigned_to[0] : null;
    transformedContacts.push({
      id: contact.id,
      // Core fields
      firstName: contact.first_name,
      lastName: contact.last_name,
      email: contact.email,
      phone: contact.phone,
      // Professional info. A contact may be linked to an account either via
      // its own FK (`account`) or via the account's M2M (`accounts`). Prefer
      // whichever is present; fall back to the free-text organization field.
      organization:
        contact.account?.name ||
        contact.accounts?.[0]?.name ||
        contact.organization ||
        '',
      title: contact.title,
      department: contact.department,
      // Communication preferences
      doNotCall: contact.do_not_call || false,
      linkedInUrl: contact.linkedin_url,
      // Address fields
      addressLine: contact.address_line,
      city: contact.city,
      state: contact.state,
      postcode: contact.postcode,
      country: contact.country,
      // Notes
      description: contact.description,
      // Comments - the drawer renders them through CommentSection, which
      // expects the raw shape ({id, comment, commented_on, commented_by}).
      comments: contact.comments || [],
      // Timestamps
      createdAt: contact.created_at,
      updatedAt: contact.updated_at,

      // Owner info - Django returns assigned_to array
      owner: assignedTo
        ? {
            id: assignedTo.id,
            name: assignedTo.user_details?.email || 'Unknown',
            email: assignedTo.user_details?.email
          }
        : contact.created_by
          ? {
              id: contact.created_by.id,
              name: contact.created_by.email,
              email: contact.created_by.email
            }
          : null,

      // Teams
      teams:
        contact.teams?.map((team: any) => ({
          id: team.id,
          name: team.name
        })) || [],

      // Tags
      tags:
        contact.tags?.map((tag: any) => ({
          id: tag.id,
          name: tag.name
        })) || [],

      // Related accounts
      relatedAccounts:
        contact.accounts?.map((account: any) => ({
          account: {
            id: account.id,
            name: account.name
          }
        })) || [],
      // The account (client) this contact belongs to, for the drawer dropdown.
      // Same precedence as `organization` above: own FK, then M2M.
      accountId: contact.account?.id || contact.accounts?.[0]?.id || '',

      // Counts - Django may not provide _count, use 0 as default
      _count: {
        tasks: contact.task_count || 0,
        events: contact.event_count || 0,
        opportunities: contact.opportunity_count || 0,
        cases: contact.case_count || 0
      }
    });
  }
  return transformedContacts;
}

let lastLoadedPath = '';

async function loadData() {
  // 只有「首次」加载才把 document 标记为 loading。AutoRefresh（旧版的
  // invalidateAll）在后台刷新时不会清空表格：旧数据一直留在屏幕上，直到
  // 新数据到达。若每次轮询都标记 loading，表格每 3 秒闪一次空白，页面也
  // 永远达不到稳定状态（视觉对拍会一直等不到 settle）。
  loadTracker.begin();
  lastLoadedPath = route.fullPath;
  const page = parseInt(queryValue(route.query.page) || '1');
  const limit = parseInt(queryValue(route.query.limit) || '10');

  // Parse filter params from URL
  const filters = {
    search: queryValue(route.query.search),
    assigned_to: queryValues(route.query.assigned_to),
    tags: queryValues(route.query.tags),
    created_at_gte: queryValue(route.query.created_at_gte),
    created_at_lte: queryValue(route.query.created_at_lte)
  };

  // Build query params for API
  // 旧版 buildQueryParams() 的产出顺序是 limit / offset / ordering（Django
  // 只认 ordering，`sort`+`order` 会被忽略），此处逐字沿用。
  const queryParams = new URLSearchParams();
  queryParams.append('limit', limit.toString());
  queryParams.append('offset', ((page - 1) * limit).toString());
  queryParams.append('ordering', '-created_at');
  if (filters.search) queryParams.append('search', filters.search);
  filters.assigned_to.forEach((id) => queryParams.append('assigned_to', id));
  filters.tags.forEach((id) => queryParams.append('tags', id));
  if (filters.created_at_gte) queryParams.append('created_at__gte', filters.created_at_gte);
  if (filters.created_at_lte) queryParams.append('created_at__lte', filters.created_at_lte);

  try {
    const [contactsResponse, accountsRes, tagsResponse] = await Promise.all([
      api.get(`/contacts/?${queryParams.toString()}`),
      api.get('/accounts/').catch(() => ({})),
      api.get('/tags/').catch(() => ({ tags: [] }))
    ]);

    // Handle Django response format
    const anyResponse: any = contactsResponse;
    const contactList: any[] = anyResponse.contact_obj_list || anyResponse.results || (Array.isArray(anyResponse) ? anyResponse : []);
    const contacts = transformContacts(anyResponse);
    const totalCount: number =
      anyResponse.contacts_count ||
      anyResponse.count ||
      contactList.length;

    // Transform accounts for dropdown/lookup
    let accountsList: any[] = [];
    if (accountsRes.active_accounts?.open_accounts) {
      accountsList = accountsRes.active_accounts.open_accounts;
    } else if (accountsRes.results) {
      accountsList = accountsRes.results;
    } else if (Array.isArray(accountsRes)) {
      accountsList = accountsRes;
    }
    const accounts = accountsList.map((a: any) => ({ id: a.id, name: a.name }));

    // Transform tags for filter
    const allTags = ((tagsResponse as any)?.tags || []).map((tag: any) => ({
      id: tag.id,
      name: tag.name,
      color: tag.color || 'blue'
    }));

    data.value = {
      contacts,
      pagination: {
        page,
        limit,
        total: totalCount,
        totalPages: Math.ceil(totalCount / limit) || 1
      },
      filters,
      allTags,
      accounts
    };
    isLoading.value = false;
    loadTracker.end(true);
  } catch (err) {
    console.error('Error fetching contacts from API:', err);
    toast.error(tr('unexpectedError'));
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
async function navigate(url: URL, reload = true) {
  const target = url.pathname + url.search + url.hash;
  lastLoadedPath = target;
  await router.replace(target);
  if (reload) await loadData();
}

// Computed values
const contacts = computed<any[]>(() => data.value.contacts || []);
const pagination = computed<any>(() => data.value.pagination || { page: 1, limit: 10, total: 0, totalPages: 0 });
const filters = computed<any>(() => data.value.filters);
const allTags = computed<any[]>(() => data.value.allTags || []);
const accounts = computed<any[]>(() => data.value.accounts || []);

// Contacts are already filtered server-side
const filteredContacts = computed<any[]>(() => contacts.value);

// Count active filters
const activeFiltersCount = computed(() => {
  let count = 0;
  if (filters.value.search) count++;
  if (filters.value.assigned_to?.length > 0) count++;
  if (filters.value.tags?.length > 0) count++;
  if (filters.value.created_at_gte || filters.value.created_at_lte) count++;
  return count;
});

// Filter panel expansion state
const filtersExpanded = ref(false);

// ---------------------------------------------------------------------------
// Account prefill (quick action from account page)
// ---------------------------------------------------------------------------

const accountFromUrl = ref(false);
const accountName = ref('');
const accountId = ref('');

/**
 * Lookup account name from server-provided accounts list
 */
function fetchAccountName(id: string) {
  const account = accounts.value.find((a) => a.id === id);
  if (account) {
    accountName.value = account.name;
  } else {
    accountName.value = tr('unknownAccount');
  }
}

/**
 * Clear URL params for accountId and action
 */
async function clearUrlParams() {
  const url = makeUrl();
  url.searchParams.delete('action');
  url.searchParams.delete('accountId');
  await router.replace(url.pathname + url.search);
  accountFromUrl.value = false;
  accountName.value = '';
  accountId.value = '';
}

// ---------------------------------------------------------------------------
// Drawer state
// ---------------------------------------------------------------------------

const drawerOpen = ref(false);
const drawerMode = ref<'view' | 'create'>('view');
const selectedContact = ref<any>(null);
const isSubmitting = ref(false);

// Lazy-loaded dropdown options (fetched when drawer opens)
const loadedTags = ref<any[]>([]);

// Empty contact template for create mode
function emptyContact(): Record<string, any> {
  return {
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    accountId: '',
    organization: '',
    title: '',
    department: '',
    doNotCall: false,
    linkedInUrl: '',
    addressLine: '',
    city: '',
    state: '',
    postcode: '',
    country: '',
    description: '',
    tags: [] as string[]
  };
}

// Drawer form data - mutable copy for editing
const drawerFormData = ref<Record<string, any>>(emptyContact());

// Current drawer data (selected contact or create form data)
const currentDrawerData = computed(() => ({ ...drawerFormData.value, displayName: drawerTitle.value }));

// Computed display name for drawer title
const drawerTitle = computed(
  () => `${drawerFormData.value.firstName || ''} ${drawerFormData.value.lastName || ''}`.trim() || ''
);

// Drawer column definitions for CrmDrawer (computed to include account + tags)
const drawerColumns = computed<any[]>(() => [
  // Show account field as readonly when coming from account page
  ...(accountFromUrl.value
    ? [
        {
          key: 'accountDisplay',
          label: tr('account'),
          type: 'readonly',
          icon: Building2,
          getValue: () => accountName.value || tr('loading')
        }
      ]
    : []),
  {
    key: 'firstName',
    label: tr('first_name'),
    type: 'text',
    icon: User,
    placeholder: tr('addField', { field: tr('first_name') })
  },
  {
    key: 'lastName',
    label: tr('last_name'),
    type: 'text',
    icon: User,
    placeholder: tr('addField', { field: tr('last_name') })
  },
  { key: 'email', label: tr('email'), type: 'email', icon: Mail, placeholder: 'email@example.com' },
  { key: 'phone', label: tr('phone'), type: 'text', icon: Phone, placeholder: '+1 (555) 000-0000' },
  {
    key: 'accountId',
    label: tr('account'),
    type: 'select',
    icon: Building2,
    options: accounts.value.map((a: any) => ({ value: a.id, label: a.name })),
    emptyText: tr('select_account')
  },
  {
    key: 'organization',
    label: tr('company'),
    type: 'text',
    icon: Building2,
    placeholder: tr('addField', { field: tr('company') })
  },
  {
    key: 'title',
    label: tr('job_title'),
    type: 'text',
    icon: Briefcase,
    placeholder: tr('addField', { field: tr('job_title') })
  },
  {
    key: 'department',
    label: tr('department'),
    type: 'text',
    icon: Briefcase,
    placeholder: tr('addField', { field: tr('department') })
  },
  {
    key: 'doNotCall',
    label: tr('doNotCall'),
    type: 'checkbox',
    icon: PhoneOff
  },
  {
    key: 'linkedInUrl',
    label: tr('linkedIn'),
    type: 'text',
    icon: Linkedin,
    placeholder: 'https://linkedin.com/in/...'
  },
  {
    key: 'addressLine',
    label: tr('address'),
    type: 'text',
    icon: MapPin,
    placeholder: tr('street_address')
  },
  { key: 'city', label: tr('city'), type: 'text', icon: MapPin, placeholder: tr('city') },
  { key: 'state', label: tr('state'), type: 'text', icon: MapPin, placeholder: tr('state') },
  { key: 'postcode', label: tr('postal_code'), type: 'text', icon: MapPin, placeholder: tr('postal_code') },
  {
    key: 'country',
    label: tr('country'),
    type: 'select',
    icon: MapPin,
    options: countryOptions,
    placeholder: tr('selectCountry')
  },
  {
    key: 'tags',
    label: tr('tags'),
    type: 'multiselect',
    icon: Tag,
    options: loadedTags.value.map((t: any) => ({ id: t.id, name: t.name })),
    emptyText: tr('no_tags')
  },
  {
    key: 'description',
    label: tr('notes'),
    type: 'textarea',
    icon: FileText,
    placeholder: tr('addField', { field: tr('notes') })
  }
]);

// Load dropdown options when drawer opens (lazy load)
watch(drawerOpen, (open) => {
  if (open) void loadDropdownOptions();
});

/**
 * Fetch dropdown options for the drawer (lazy load)
 */
async function loadDropdownOptions() {
  try {
    const [, tagsResponse] = await Promise.all([
      // 旧版用 /users/（ADMIN-only），非管理员成员打开抽屉时 403。
      // 成员端点对所有已认证用户开放（known-fixes #3）。旧版并未在抽屉里
      // 使用这份成员列表（`owners` 派生后未被模板消费），所以这里只保留
      // 请求本身、不新增 UI。
      api.get('/users/get-teams-and-users/').catch(() => ({ profiles: [], teams: [] })),
      api.get('/tags/').catch(() => ({ tags: [] }))
    ]);

    // Transform tags
    loadedTags.value = ((tagsResponse as any)?.tags || []).map((tag: any) => ({
      id: tag.id,
      name: tag.name
    }));
  } catch (err) {
    console.error('Failed to load dropdown options:', err);
  }
}

// Reset form data when drawer opens / contact changes
watch(
  [drawerOpen, drawerMode, selectedContact],
  ([open, mode, contact]) => {
    if (!open) return;
    if (mode === 'create') {
      drawerFormData.value = emptyContact();
    } else if (contact) {
      drawerFormData.value = {
        ...contact,
        // Extract tag IDs from tag objects
        tags: (contact.tags || []).map((t: any) => t.id)
      };
    }
  },
  { immediate: true }
);

// URL sync (legacy $effect on route)
watch(
  [() => route.query.action, () => route.query.view, () => route.query.accountId, () => contacts.value.length],
  ([actionRaw, viewIdRaw, accountIdRaw]) => {
    const action = queryValue(actionRaw);
    const viewId = queryValue(viewIdRaw);
    const accountIdParam = queryValue(accountIdRaw);

    if (action === 'create' && !drawerOpen.value) {
      // Handle account pre-fill from URL BEFORE opening drawer
      if (accountIdParam) {
        accountId.value = accountIdParam;
        accountFromUrl.value = true;
        fetchAccountName(accountIdParam);
      }

      selectedContact.value = null;
      drawerMode.value = 'create';
      drawerOpen.value = true;
    } else if (viewId && contacts.value.length > 0) {
      const contact = contacts.value.find((c) => c.id === viewId);
      if (contact) {
        selectedContact.value = contact;
        drawerMode.value = 'view';
        drawerOpen.value = true;
        void refreshRecordComments(viewId);
      }
    }
  },
  { immediate: true }
);

/**
 * Update URL
 */
async function updateUrl(viewId: string | null, action: string | null) {
  const url = makeUrl();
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
  await navigate(url, false);
}

/**
 * Open drawer for viewing/editing a contact
 */
function openContact(contact: any) {
  selectedContact.value = contact;
  drawerMode.value = 'view';
  drawerOpen.value = true;
  void updateUrl(contact.id, null);
  // The list row can be stale (e.g. a comment just posted) — pull the
  // record detail so the drawer always opens with the freshest comments.
  void refreshRecordComments(contact.id);
}

/**
 * Fetch a contact's latest detail and patch it into the selected record
 * and its list row, so reopened drawers show up-to-date comments.
 */
async function refreshRecordComments(id: string) {
  try {
    const detail: any = await api.get(`/contacts/${id}/`);
    const fresh = detail?.contact_obj;
    const comments = detail?.comments;
    if (!fresh || !comments) return;
    // Patch ONLY comments: `fresh` is the raw snake_case detail object. Copying
    // it over the transformed row would replace `tags`/`contacts`/`teams`
    // (ID arrays the multiselects need) with nested serializer objects.
    if (selectedContact.value?.id === id) selectedContact.value.comments = comments;
    const row = contacts.value.find((c: any) => c.id === id);
    if (row) row.comments = comments;
  } catch {
    // Keep the stale snapshot on failure; the optimistic list data is still shown.
  }
}

/**
 * Open drawer for creating a new contact
 */
function openCreate() {
  selectedContact.value = null;
  drawerMode.value = 'create';
  drawerOpen.value = true;
  void updateUrl(null, 'create');
}

/**
 * Close drawer
 */
async function closeDrawer() {
  drawerOpen.value = false;
  // Clear account URL params if they were set
  if (accountFromUrl.value) {
    await clearUrlParams();
  } else {
    await updateUrl(null, null);
  }
}

/**
 * Handle drawer open change
 */
function handleDrawerChange(open: boolean) {
  drawerOpen.value = open;
  if (!open) {
    if (accountFromUrl.value) {
      void clearUrlParams();
    } else {
      void updateUrl(null, null);
    }
  }
}

/**
 * Handle field change from CrmDrawer - just updates local state
 */
function handleDrawerFieldChange(field: string, value: any) {
  drawerFormData.value = { ...drawerFormData.value, [field]: value };
}

/**
 * Get full name
 */
function getFullName(contact: any) {
  return `${contact.firstName} ${contact.lastName}`.trim();
}

/**
 * Update URL with new filters
 */
async function updateFilters(newFilters: Record<string, any>) {
  const url = makeUrl();
  // Clear existing filter params (preserve view/action)
  ['search', 'assigned_to', 'tags', 'created_at_gte', 'created_at_lte'].forEach((key) =>
    url.searchParams.delete(key)
  );
  // Set new params
  Object.entries(newFilters).forEach(([key, value]) => {
    if (Array.isArray(value)) {
      value.forEach((v) => url.searchParams.append(key, String(v)));
    } else if (value) {
      url.searchParams.set(key, String(value));
    }
  });
  await navigate(url);
}

/**
 * Clear all filters
 */
function clearFilters() {
  void updateFilters({});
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
  url.searchParams.set('page', '1'); // Reset to first page
  await navigate(url);
}

/**
 * Handle row change from CrmTable (inline editing)
 */
async function handleRowChange(row: any, field: string, value: any) {
  await handleQuickEdit(row, field, value);
}

/**
 * Convert contact to form state for quick edit
 */
function contactToFormState(contact: any): Record<string, any> {
  return {
    contactId: contact.id,
    firstName: contact.firstName || '',
    lastName: contact.lastName || '',
    email: contact.email || '',
    phone: contact.phone || '',
    accountId: contact.accountId || '',
    organization: contact.organization || '',
    title: contact.title || '',
    department: contact.department || '',
    doNotCall: contact.doNotCall || false,
    linkedInUrl: contact.linkedInUrl || '',
    addressLine: contact.addressLine || '',
    city: contact.city || '',
    state: contact.state || '',
    postcode: contact.postcode || '',
    country: contact.country || '',
    description: contact.description || '',
    tags: (contact.tags || []).map((t: any) => t.id || t)
  };
}

/**
 * Handle quick edit from cell (inline editing)
 */
async function handleQuickEdit(contact: any, field: string, value: any) {
  const currentState = contactToFormState(contact);
  currentState[field] = value;

  try {
    await api.patch(`/contacts/${contact.id}/`, buildContactBody(currentState, contact.id));
    toast.success(tr('contactUpdated'));
    await loadData();
  } catch (err) {
    handleActionError(err, 'operationFailed');
  }
}

/**
 * Build the exact Django payload used by the legacy create/update actions.
 */
function buildContactBody(
  s: Record<string, any>,
  contactId?: string
): Record<string, any> {
  const firstName = String(s.firstName || '').trim();
  const lastName = String(s.lastName || '').trim();
  const email = String(s.email || '').trim();
  const phone = String(s.phone || '').trim();
  const organization = String(s.organization || '').trim();
  const title = String(s.title || '').trim();
  const department = String(s.department || '').trim();
  const doNotCall = s.doNotCall === true;
  const linkedInUrl = String(s.linkedInUrl || '').trim();
  const addressLine = String(s.addressLine || '').trim();
  const city = String(s.city || '').trim();
  const state = String(s.state || '').trim();
  const postcode = String(s.postcode || '').trim();
  const country = String(s.country || '').trim();
  const description = String(s.description || '').trim();
  const tags = Array.isArray(s.tags) ? s.tags : [];

  const contactData: Record<string, any> = {
    first_name: firstName,
    last_name: lastName,
    email: email || null,
    phone: phone || null,
    organization: organization || null,
    title: title || null,
    department: department || null,
    do_not_call: doNotCall,
    linkedin_url: linkedInUrl || null,
    address_line: addressLine || null,
    city: city || null,
    state: state || null,
    postcode: postcode || null,
    country: country || null,
    description: description || null,
    tags: tags
  };

  // Link to a client (account). The drawer exposes this as an editable
  // dropdown; the quick action from the account page pre-fills accountId.
  contactData.account = String(s.accountId || '').trim() || null;

  return contactData;
}

function handleActionError(err: unknown, errorKey: string) {
  isSubmitting.value = false;
  console.error(err);
  toast.error(tr(errorKey));
}

/**
 * Handle save for view/edit mode
 */
async function handleDrawerUpdate() {
  if (drawerMode.value !== 'view' || !selectedContact.value) return;

  isSubmitting.value = true;
  try {
    const f = drawerFormData.value;
    await api.patch(`/contacts/${selectedContact.value.id}/`, buildContactBody(f, selectedContact.value.id));
    isSubmitting.value = false;
    toast.success(tr('contactUpdated'));
    await closeDrawer();
    await loadData();
  } catch (err) {
    handleActionError(err, 'operationFailed');
  }
}

/**
 * Handle save for create mode
 */
async function handleDrawerSave() {
  if (drawerMode.value !== 'create') return;

  const f = drawerFormData.value;
  if (!String(f.firstName || '').trim() || !String(f.lastName || '').trim()) {
    toast.error(tr('firstNameAndLastNameRequired'));
    isSubmitting.value = false;
    return;
  }

  isSubmitting.value = true;
  try {
    const body = buildContactBody(f);
    // Account link (from quick action)
    if (accountFromUrl.value && accountId.value) {
      body.account = accountId.value;
    }
    await api.post('/contacts/', body);
    isSubmitting.value = false;
    toast.success(tr('contactCreated'));
    await closeDrawer();
    await loadData();
  } catch (err) {
    handleActionError(err, 'operationFailed');
  }
}

/**
 * Handle contact delete
 */
async function handleDelete() {
  if (!selectedContact.value) return;
  if (!confirm(tr('confirmDeleteContact', { name: getFullName(selectedContact.value) }))) return;

  try {
    await api.delete(`/contacts/${selectedContact.value.id}/`);
    toast.success(tr('contactDeleted'));
    await closeDrawer();
    await loadData();
  } catch (err) {
    handleActionError(err, 'operationFailed');
  }
}

function formatContactCreated(date: string) {
  return formatRelativeDate(date, lang.value);
}

// <svelte:head><title> equivalent, kept reactive to the UI language.
watch(() => tr('contacts'), (title) => setPageMeta(`${title} - openCRM`), { immediate: true });
</script>

<template>
  <PageHeader
    :title="tr('contacts')"
    :subtitle="`${tr('countOfTotal', { current: filteredContacts.length, total: contacts.length })} ${tr('contacts')}`"
  >
    <template #actions>
      <div class="flex items-center gap-2">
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
            class="rounded-full bg-[var(--color-primary-light)] px-1.5 py-0.5 text-xs font-medium text-[var(--color-primary-default)] dark:bg-[var(--color-primary-default)]/15"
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
                class="rounded-full bg-[var(--color-primary-light)] px-1.5 py-0.5 text-xs font-medium text-[var(--color-primary-default)] dark:bg-[var(--color-primary-default)]/15"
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

        <Button @click="openCreate">
          <Plus class="mr-2 h-4 w-4" />
          {{ tr('newContact') }}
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
        :placeholder="tr('searchContacts')"
        :show-label="false"
        :onchange="(value: string) => updateFilters({ ...filters, search: value })"
        class="w-64"
      />
      <DateRangeFilter
        :label="tr('created')"
        :start-date="filters.created_at_gte"
        :end-date="filters.created_at_lte"
        :onchange="(start: string, end: string) => updateFilters({ ...filters, created_at_gte: start, created_at_lte: end })"
        class="w-56"
      />
      <TagFilter
        :tags="allTags"
        :model-value="filters.tags"
        :onchange="(ids: string[]) => updateFilters({ ...filters, tags: ids })"
      />
    </FilterBar>

    <!-- Table -->
    <div v-if="!isLoading && filteredContacts.length === 0" class="flex flex-col items-center justify-center py-16 text-center">
      <div class="mb-4 flex size-16 items-center justify-center rounded-[var(--radius-xl)] bg-[var(--surface-sunken)]">
        <User class="size-8 text-[var(--text-tertiary)]" />
      </div>
      <h3 class="text-lg font-medium text-[var(--text-primary)]">{{ tr('noContactsFound') }}</h3>
      <p class="mt-1 text-sm text-[var(--text-secondary)]">{{ tr('createNewContact') }}</p>
    </div>
    <CrmTable
      v-else-if="!isLoading"
      :data="filteredContacts"
      :columns="columns"
      v-model:visible-columns="visibleColumns"
      :on-row-change="handleRowChange"
      :on-row-click="(row: any) => openContact(row)"
    >
      <template #emptyState>
        <div class="flex flex-col items-center justify-center py-16 text-center">
          <div class="mb-4 flex size-12 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--surface-sunken)]">
            <User class="size-6 text-[var(--text-tertiary)]" />
          </div>
          <h3 class="text-lg font-medium text-[var(--text-primary)]">{{ tr('noContactsFound') }}</h3>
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

  <!-- Contact Drawer -->
  <CrmDrawer
    v-model:open="drawerOpen"
    :on-open-change="handleDrawerChange"
    class="w-[1200px] sm:max-w-[1200px]"
    :data="currentDrawerData"
    :columns="drawerColumns"
    title-key="displayName"
    :title-placeholder="tr('newContact')"
    :title-editable="false"
    :header-label="tr('contact')"
    :mode="drawerMode"
    :loading="isSubmitting"
    :on-field-change="handleDrawerFieldChange"
    :on-delete="handleDelete"
    :on-close="closeDrawer"
  >
    <template #afterProperties>
      <!-- Metadata (view mode only) -->
      <div v-if="drawerMode !== 'create' && selectedContact">
        <p class="mb-2 text-xs font-medium tracking-wider text-[var(--text-tertiary)] uppercase">
          {{ tr('details') }}
        </p>
        <div class="grid grid-cols-2 gap-3 text-sm">
          <div>
            <p class="text-xs text-[var(--text-tertiary)]">{{ tr('owner') }}</p>
            <p class="font-medium text-[var(--text-primary)]">
              {{ selectedContact.owner?.name || tr('unassigned') }}
            </p>
          </div>
          <div>
            <p class="text-xs text-[var(--text-tertiary)]">{{ tr('created') }}</p>
            <p class="font-medium text-[var(--text-primary)]">
              {{ formatContactCreated(selectedContact.createdAt) }}
            </p>
          </div>
        </div>
      </div>
    </template>

    <template #activitySection>
      <!-- Comments Section -->
      <div v-if="drawerMode !== 'create' && selectedContact" class="mt-6 border-t border-[var(--border-default)] pt-4">
        <CommentSection
          :entity-id="selectedContact.id"
          entity-type="contacts"
          :initial-comments="selectedContact.comments || []"
          :current-user-email="currentUser?.email"
          :is-admin="currentUser?.organizations?.some((o: any) => o.role === 'ADMIN')"
        />
      </div>
    </template>

    <template #footerActions>
      <template v-if="drawerMode === 'create'">
        <Button variant="outline" :disabled="isSubmitting" @click="closeDrawer">{{ tr('cancel') }}</Button>
        <Button
          :disabled="isSubmitting || !drawerFormData.firstName?.trim()"
          @click="handleDrawerSave"
        >
          {{ isSubmitting ? tr('creating') : tr('createContact') }}
        </Button>
      </template>
      <template v-else>
        <Button variant="outline" :disabled="isSubmitting" @click="closeDrawer">{{ tr('cancel') }}</Button>
        <Button
          :disabled="isSubmitting || !drawerFormData.firstName?.trim()"
          @click="handleDrawerUpdate"
        >
          {{ isSubmitting ? tr('saving') : tr('save') }}
        </Button>
      </template>
    </template>
  </CrmDrawer>

  <!-- 自动刷新组件 -->
  <AutoRefresh :interval="3000" :enabled="!drawerOpen" @refresh="loadData" />
</template>