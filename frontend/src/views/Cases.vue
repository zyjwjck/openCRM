<script setup lang="ts">
/**
 * Cases list —— Vue port of
 * `frontend/src/routes/(app)/cases/+page.svelte` + `+page.server.js`.
 *
 * The legacy SvelteKit `load()` ran on the server; here the same endpoints and
 * the same transforms run client-side in `loadData()`. Form actions are
 * replaced by direct `api` calls with the same payloads/toasts as the legacy
 * `use:enhance` handlers.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { toast } from 'vue-sonner';
import {
  Plus,
  Briefcase,
  Building2,
  User,
  Users,
  Flag,
  Tag,
  Circle,
  Calendar,
  FileText,
  Loader2,
  Eye,
  Filter,
  List,
  Columns
} from 'lucide-vue-next';
import { FilterBar, SearchInput, SelectFilter, DateRangeFilter, TagFilter } from '@/components/ui/filter';
import Pagination from '@/components/ui/pagination/Pagination.vue';
import Button from '@/components/ui/button/Button.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import DropdownMenu from '@/components/ui/dropdown-menu/DropdownMenu.vue';
import CrmTable from '@/components/ui/crm-table/CrmTable.vue';
import CrmDrawer from '@/components/ui/crm-drawer/CrmDrawer.vue';
import CommentSection from '@/components/ui/comment-section/CommentSection.vue';
import { CaseKanban } from '@/components/ui/case-kanban';
import AutoRefresh from '@/components/common/AutoRefresh.vue';
import api from '@/api';
import { createLoadLifecycle, getOptionData, isRequestCancelled } from '@/api/request-lifecycle';
import {
  caseStatusOptions,
  caseTypeOptions,
  casePriorityOptions
} from '@/lib/table-helpers';
import { createLoadTracker } from '@/lib/loading';
import { useI18n } from '@/lib/i18n';
import { setPageMeta } from '@/lib/utils';

const { t: tr } = useI18n();
const route = useRoute();
const router = useRouter();

// ---------------------------------------------------------------------------
// Column configuration
// ---------------------------------------------------------------------------

const STORAGE_KEY = 'cases-column-config';

// Keep in sync with `columns`.
const ALL_COLUMN_KEYS = [
  'subject',
  'account',
  'priority',
  'status',
  'caseType',
  'owner',
  'createdAt'
];

const columns = computed<any[]>(() => [
  { key: 'subject', label: tr('case'), type: 'text', width: 'w-[250px]', canHide: false },
  {
    key: 'account',
    label: tr('account'),
    type: 'relation',
    relationIcon: 'building',
    width: 'w-40',
    getValue: (row: any) => row.account
  },
  {
    key: 'priority',
    label: tr('priority'),
    type: 'select',
    options: casePriorityOptions,
    width: 'w-28'
  },
  { key: 'status', label: tr('status'), type: 'select', options: caseStatusOptions, width: 'w-28' },
  { key: 'caseType', label: tr('type'), type: 'select', options: caseTypeOptions, width: 'w-28' },
  {
    key: 'owner',
    label: tr('assigned_to'),
    type: 'relation',
    relationIcon: 'user',
    width: 'w-36',
    getValue: (row: any) => row.owner
  },
  { key: 'createdAt', label: tr('created'), type: 'date', width: 'w-32', editable: false }
]);

const visibleColumns = ref<string[]>([...ALL_COLUMN_KEYS]);
const currentUser = ref<any>(null);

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
    console.error('Failed to parse saved columns:', e);
  }
}

onMounted(() => {
  loadColumnVisibility();
  currentUser.value = getCurrentUser();
  void loadData();
});
onBeforeUnmount(() => loadLifecycle.cancel());

// Save column visibility when changed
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
  const column = columns.value.find((c) => c.key === key);
  if (column?.canHide === false) return;

  if (visibleColumns.value.includes(key)) {
    visibleColumns.value = visibleColumns.value.filter((k) => k !== key);
  } else {
    visibleColumns.value = [...visibleColumns.value, key];
  }
}

const columnCounts = computed(() => ({
  visible: visibleColumns.value.length,
  total: columns.value.length
}));

// ---------------------------------------------------------------------------
// Legacy server load(), reproduced client-side
// ---------------------------------------------------------------------------

const data = ref<Record<string, any>>({
  cases: [],
  pagination: { page: 1, limit: 10, total: 0, totalPages: 0 },
  filters: {
    search: '',
    status: '',
    priority: '',
    case_type: '',
    assigned_to: [],
    tags: [],
    created_at_gte: '',
    created_at_lte: ''
  },
  viewMode: 'list',
  kanbanData: null,
  formOptions: {
    accounts: [],
    users: [],
    contacts: [],
    teams: [],
    tags: []
  }
});

/**
 * 数据尚未到达时不要渲染空状态：旧版是 SSR，首屏直接带数据，
 * 而 SPA 会先渲染一帧“空列表”，再被真实数据替换。
 */
const isLoading = ref(true);
const loadTracker = createLoadTracker();
const loadLifecycle = createLoadLifecycle();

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

let lastLoadedPath = '';

async function loadData(options: { background?: boolean } = {}) {
  // 只有「首次」加载才把 document 标记为 loading。AutoRefresh（旧版的
  // invalidateAll）在后台刷新时不会清空表格。
  //
  // 自动刷新不中止在途请求：上一轮没结束就跳过本次刷新；只有用户触发的
  // 刷新（筛选/分页/路由）才中止旧请求。
  if (options.background && loadLifecycle.isBusy()) return;
  const attempt = loadLifecycle.begin({ supersede: !options.background });
  loadTracker.begin();
  lastLoadedPath = route.fullPath;
  const viewMode = queryValue(route.query.view) || 'list';
  const page = parseInt(queryValue(route.query.page) || '1');
  const limit = parseInt(queryValue(route.query.limit) || '10');

  // Parse filter params from URL
  const filters = {
    search: queryValue(route.query.search),
    status: queryValue(route.query.status),
    priority: queryValue(route.query.priority),
    case_type: queryValue(route.query.case_type),
    assigned_to: queryValues(route.query.assigned_to),
    tags: queryValues(route.query.tags),
    created_at_gte: queryValue(route.query.created_at_gte),
    created_at_lte: queryValue(route.query.created_at_lte)
  };

  // Build query parameters
  // 旧版 buildQueryParams() 的产出顺序是 limit / offset / ordering（Django
  // 只认 ordering，`sort`+`order` 会被忽略），此处逐字沿用。
  const queryParams = new URLSearchParams();
  queryParams.append('limit', limit.toString());
  queryParams.append('offset', ((page - 1) * limit).toString());
  queryParams.append('ordering', '-created_at');
  if (filters.search) queryParams.append('search', filters.search);
  if (filters.status) queryParams.append('status', filters.status);
  if (filters.priority) queryParams.append('priority', filters.priority);
  if (filters.case_type) queryParams.append('case_type', filters.case_type);
  filters.assigned_to.forEach((id) => queryParams.append('assigned_to', id));
  filters.tags.forEach((id) => queryParams.append('tags', id));
  if (filters.created_at_gte) queryParams.append('created_at__gte', filters.created_at_gte);
  if (filters.created_at_lte) queryParams.append('created_at__lte', filters.created_at_lte);

  // Build kanban query params (reuse filter params)
  const kanbanQueryParams = new URLSearchParams();
  if (filters.search) kanbanQueryParams.append('search', filters.search);
  if (filters.priority) kanbanQueryParams.append('priority', filters.priority);
  if (filters.case_type) kanbanQueryParams.append('case_type', filters.case_type);
  filters.assigned_to.forEach((id) => kanbanQueryParams.append('assigned_to', id));

  try {
    // Fetch cases, kanban data, and dropdown options in parallel.
    const [casesResponse, kanbanResponse, teamUsersRes, optionsRes, tagsRes] =
      await Promise.all([
        api.get(`/cases/?${queryParams.toString()}`),
        viewMode === 'kanban'
          ? api.get(
              `/cases/kanban/${kanbanQueryParams.toString() ? '?' + kanbanQueryParams.toString() : ''}`
            )
          : Promise.resolve(null),
        api.get('/users/get-teams-and-users/').catch(() => ({ profiles: [], teams: [] })),
        getOptionData('/options/?entities=accounts,contacts', {
          signal: attempt.signal,
          fallback: { accounts: [], contacts: [] },
        }),
        api.get('/tags/').catch(() => ({}))
      ]);

    const anyResponse: any = casesResponse;
    let cases: any[] = [];
    if (anyResponse.cases) {
      cases = anyResponse.cases;
    } else if (Array.isArray(anyResponse)) {
      cases = anyResponse;
    } else if (anyResponse.results) {
      cases = anyResponse.results;
    }

    // Transform Django cases to frontend structure
    const transformedCases = cases.map((caseItem: any) => ({
      id: caseItem.id,
      subject: caseItem.name,
      description: caseItem.description,
      status: caseItem.status,
      priority: caseItem.priority,
      caseType: caseItem.case_type,
      closedOn: caseItem.closed_on,
      createdAt: caseItem.created_at,
      updatedAt: caseItem.updated_at,
      isActive: caseItem.is_active,

      // Created by
      createdBy: caseItem.created_by
        ? {
            id: caseItem.created_by.id,
            name:
              caseItem.created_by.first_name && caseItem.created_by.last_name
                ? `${caseItem.created_by.first_name} ${caseItem.created_by.last_name}`
                : caseItem.created_by.email
          }
        : null,

      // Assigned to (multiple profiles)
      assignedTo: (caseItem.assigned_to || []).map((profile: any) => ({
        id: profile.id,
        name:
          profile.user_details?.first_name && profile.user_details?.last_name
            ? `${profile.user_details.first_name} ${profile.user_details.last_name}`
            : profile.user_details?.email || profile.email
      })),

      // Owner (first assigned user for backwards compatibility)
      owner:
        caseItem.assigned_to && caseItem.assigned_to.length > 0
          ? {
              id: caseItem.assigned_to[0].id,
              name:
                caseItem.assigned_to[0].user_details?.first_name &&
                caseItem.assigned_to[0].user_details?.last_name
                  ? `${caseItem.assigned_to[0].user_details.first_name} ${caseItem.assigned_to[0].user_details.last_name}`
                  : caseItem.assigned_to[0].user_details?.email || caseItem.assigned_to[0].email
            }
          : null,

      // Account
      account: caseItem.account
        ? {
            id: caseItem.account.id,
            name: caseItem.account.name
          }
        : null,

      // Contacts (M2M)
      contacts: (caseItem.contacts || []).map((contact: any) => ({
        id: contact.id,
        name:
          contact.first_name && contact.last_name
            ? `${contact.first_name} ${contact.last_name}`
            : contact.email,
        email: contact.email
      })),

      // Teams (M2M)
      teams: (caseItem.teams || []).map((team: any) => ({
        id: team.id,
        name: team.name
      })),

      // Tags (M2M)
      tags: (caseItem.tags || []).map((tag: any) => ({
        id: tag.id,
        name: tag.name
      })),

      // Comments - the drawer renders them through CommentSection, which
      // expects the raw shape ({id, comment, commented_on, commented_by}).
      // The legacy loader mapped them to {body, createdAt, author}, which the
      // comment section cannot read, so the thread always rendered empty.
      comments: caseItem.comments || []
    }));

    // Get total count from response
    const total: number = anyResponse.cases_count || anyResponse.count || transformedCases.length;

    // The option source returns the ids and the names of the records the
    // page links to; the cases themselves carry the relations.
    const options = (optionsRes as any) || {};

    // Transform accounts for dropdown/lookup
    const accounts = (options.accounts || []).map((a: any) => ({ id: a.id, name: a.name }));

    // Transform users (from get-teams-and-users, available to all authenticated members)
    const users = ((teamUsersRes as any)?.profiles ||
      (teamUsersRes as any)?.active_users?.active_users ||
      []).map((u: any) => ({
      id: u.id,
      name:
        u.user_details?.first_name && u.user_details?.last_name
          ? `${u.user_details.first_name} ${u.user_details.last_name}`
          : u.user_details?.email || u.email || u.name
    }));

    // Transform contacts
    const contacts = (options.contacts || []).map((c: any) => ({
      id: c.id,
      name: c.first_name && c.last_name ? `${c.first_name} ${c.last_name}` : c.email,
      email: c.email
    }));

    // Transform teams (from get-teams-and-users, available to all authenticated members)
    const teams = ((teamUsersRes as any)?.teams || []).map((t: any) => ({
      id: t.id,
      name: t.name
    }));

    // Transform tags (include color for TagFilter)
    const tags = ((tagsRes as any)?.tags || (tagsRes as any)?.results || []).map((t: any) => ({
      id: t.id,
      name: t.name,
      color: t.color || 'blue'
    }));

    if (!attempt.isCurrent()) {
      loadTracker.end(false);
      return;
    }

    data.value = {
      cases: transformedCases,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1
      },
      filters,
      viewMode,
      kanbanData: kanbanResponse,
      formOptions: {
        accounts,
        users,
        contacts,
        teams,
        tags
      }
    };
    isLoading.value = false;
    loadTracker.end(true);
  } catch (err) {
    if (!attempt.isCurrent() || isRequestCancelled(err)) {
      loadTracker.end(false);
      return;
    }
    console.error('Error loading cases from API:', err);
    toast.error(tr('unexpectedError'));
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

// ---------------------------------------------------------------------------
// Computed values
// ---------------------------------------------------------------------------

const casesData = computed<any[]>(() => data.value.cases || []);
const pagination = computed<any>(
  () => data.value.pagination || { page: 1, limit: 10, total: 0, totalPages: 0 }
);
const filters = computed<any>(() => data.value.filters || {});
const kanbanData = computed<any>(() => data.value.kanbanData);
const formOptions = computed<any>(() => data.value.formOptions || {});
const accounts = computed<any[]>(() => formOptions.value.accounts || []);
const users = computed<any[]>(() => formOptions.value.users || []);
const contacts = computed<any[]>(() => formOptions.value.contacts || []);
const teams = computed<any[]>(() => formOptions.value.teams || []);
const tags = computed<any[]>(() => formOptions.value.tags || []);
// Tags with color for filter dropdown
const allTags = computed<any[]>(() => formOptions.value.tags || []);

// View mode (list or kanban)
const viewMode = ref<'list' | 'kanban'>('list');

// Status counts for filter chips
const openStatuses = ['New', 'Open', 'Pending', 'Assigned'];
const openCount = computed(
  () => casesData.value.filter((c: any) => openStatuses.includes(c.status)).length
);
const closedCount = computed(() => casesData.value.filter((c: any) => c.status === 'Closed').length);

// Status chip filter state (client-side quick filter on top of server filters)
const statusChipFilter = ref('ALL');

// Filter panel expansion state
const filtersExpanded = ref(false);

// Filtered cases - server already applies main filters, just apply status chip
const filteredCases = computed<any[]>(() => {
  let filtered = casesData.value;
  if (statusChipFilter.value === 'open') {
    filtered = filtered.filter((c: any) => openStatuses.includes(c.status));
  } else if (statusChipFilter.value === 'closed') {
    filtered = filtered.filter((c: any) => c.status === 'Closed');
  }
  return filtered;
});

// Status options for filter dropdown
const statusFilterOptions = computed(() => [
  { value: '', label: tr('allStatuses') },
  ...caseStatusOptions
]);

// Priority options for filter dropdown
const priorityFilterOptions = computed(() => [
  { value: '', label: tr('allPriorities') },
  ...casePriorityOptions
]);

// Type options for filter dropdown
const typeFilterOptions = computed(() => [
  { value: '', label: tr('allTypes') },
  ...caseTypeOptions
]);

// Count active filters (excluding status since it's handled via chips in header)
const activeFiltersCount = computed(() => {
  let count = 0;
  if (filters.value.search) count++;
  if (filters.value.priority) count++;
  if (filters.value.case_type) count++;
  if (filters.value.assigned_to?.length > 0) count++;
  if (filters.value.tags?.length > 0) count++;
  if (filters.value.created_at_gte || filters.value.created_at_lte) count++;
  return count;
});

// ---------------------------------------------------------------------------
// Account prefill (quick action from account page)
// ---------------------------------------------------------------------------

const accountFromUrl = ref(false);
const accountName = ref('');
const accountIdFromUrl = ref('');

/**
 * Get account name from server-provided accounts list
 */
function fetchAccountName(id: string) {
  const account = accounts.value.find((a: any) => a.id === id);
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
  const target = url.pathname + url.search;
  // Keep the route watcher from firing a second load for the same navigation.
  lastLoadedPath = target;
  await router.replace(target);
  accountFromUrl.value = false;
  accountName.value = '';
  accountIdFromUrl.value = '';
}

// ---------------------------------------------------------------------------
// Drawer state
// ---------------------------------------------------------------------------

const drawerOpen = ref(false);
const drawerMode = ref<'view' | 'create'>('view');
const selectedCase = ref<any>(null);
const isSubmitting = ref(false);
const isDrawerDirty = ref(false);

function emptyCaseForm(): Record<string, any> {
  return {
    subject: '',
    description: '',
    accountId: '',
    accountName: '', // Read-only display for edit mode
    assignedTo: [] as string[],
    contacts: [] as string[],
    teams: [] as string[],
    tags: [] as string[],
    priority: 'Normal',
    caseType: '',
    status: 'New',
    closedOn: ''
  };
}

// Drawer local form state
const drawerFormData = ref<Record<string, any>>(emptyCaseForm());

// CrmDrawer renders option.label directly; tables/filters resolve labelKey themselves.
function localizeOptions(options: any[]): any[] {
  return options.map((o) => ({ ...o, label: o.labelKey ? tr(o.labelKey) : o.label }));
}

const drawerTypeOptions = computed(() => localizeOptions(caseTypeOptions));
const drawerStatusOptions = computed(() => localizeOptions(caseStatusOptions));
const drawerPriorityOptions = computed(() => localizeOptions(casePriorityOptions));

// Account options for drawer select
const accountOptions = computed(() => [
  {
    value: '',
    label: tr('none'),
    color: 'bg-[var(--surface-sunken)] text-[var(--text-secondary)]'
  },
  ...accounts.value.map((a: any) => ({
    value: a.id,
    label: a.name,
    color: 'bg-[var(--color-primary-light)] text-[var(--color-primary-default)]'
  }))
]);

// Drawer columns configuration (with icons and multiselect)
// Account is only editable on create (and not when pre-filled from URL), read-only on edit
const drawerColumns = computed<any[]>(() => [
  { key: 'subject', label: tr('caseSubject'), type: 'text' },
  // Account field: readonly when pre-filled from URL or in edit mode
  drawerMode.value === 'create' && !accountFromUrl.value
    ? {
        key: 'accountId',
        label: tr('account'),
        type: 'select',
        icon: Building2,
        options: accountOptions.value,
        emptyText: tr('noAccount')
      }
    : accountFromUrl.value
      ? {
          key: 'accountDisplay',
          label: tr('account'),
          type: 'readonly',
          icon: Building2,
          getValue: () => accountName.value || tr('loading')
        }
      : {
          key: 'accountName',
          label: tr('account'),
          type: 'readonly',
          icon: Building2,
          emptyText: tr('noAccount')
        },
  {
    key: 'caseType',
    label: tr('type'),
    type: 'select',
    icon: Tag,
    options: drawerTypeOptions.value,
    emptyText: tr('selectType')
  },
  {
    key: 'status',
    label: tr('status'),
    type: 'select',
    icon: Circle,
    options: drawerStatusOptions.value
  },
  {
    key: 'priority',
    label: tr('priority'),
    type: 'select',
    icon: Flag,
    options: drawerPriorityOptions.value
  },
  {
    key: 'description',
    label: tr('description'),
    type: 'textarea',
    icon: FileText,
    placeholder: tr('describeCase'),
    emptyText: tr('noDescription')
  },
  {
    key: 'assignedTo',
    label: tr('assigned_to'),
    type: 'multiselect',
    icon: User,
    options: users.value.map((u: any) => ({ id: u.id, name: u.name })),
    emptyText: tr('unassigned')
  },
  {
    key: 'teams',
    label: tr('teams'),
    type: 'multiselect',
    icon: Users,
    options: teams.value.map((item: any) => ({ id: item.id, name: item.name })),
    emptyText: tr('no_teams')
  },
  {
    key: 'contacts',
    label: tr('contacts'),
    type: 'multiselect',
    icon: User,
    options: contacts.value.map((c: any) => ({ id: c.id, name: c.name, email: c.email })),
    emptyText: tr('no_contacts')
  },
  {
    key: 'tags',
    label: tr('tags'),
    type: 'multiselect',
    icon: Tag,
    options: tags.value.map((item: any) => ({ id: item.id, name: item.name })),
    emptyText: tr('no_tags')
  },
  {
    key: 'closedOn',
    label: tr('closeDate'),
    type: 'date',
    icon: Calendar,
    emptyText: tr('notSet')
  }
]);

// Reset drawer form when case changes or drawer opens
watch(
  [drawerOpen, drawerMode, selectedCase],
  ([open, mode, selected]) => {
    if (!open) return;
    if (mode === 'create') {
      drawerFormData.value = {
        ...emptyCaseForm(),
        accountId: accountIdFromUrl.value || '' // Preserve account from URL if present
      };
    } else if (selected) {
      drawerFormData.value = {
        subject: selected.subject || '',
        description: selected.description || '',
        accountId: selected.account?.id || '',
        accountName: selected.account?.name || '', // Read-only display
        assignedTo: (selected.assignedTo || []).map((a: any) => a.id),
        contacts: (selected.contacts || []).map((c: any) => c.id),
        teams: (selected.teams || []).map((t: any) => t.id),
        tags: (selected.tags || []).map((t: any) => t.id),
        priority: selected.priority || 'Normal',
        caseType: selected.caseType || '',
        status: selected.status || 'New',
        closedOn: selected.closedOn ? selected.closedOn.split('T')[0] : ''
      };
    }
    isDrawerDirty.value = false;
  },
  { immediate: true }
);

/**
 * Handle field change from drawer
 */
function handleDrawerFieldChange(field: string, value: any) {
  drawerFormData.value = { ...drawerFormData.value, [field]: value };
  isDrawerDirty.value = true;
}

/**
 * Open drawer for viewing/editing a case
 */
function openDetail(caseItem: any) {
  selectedCase.value = caseItem;
  drawerMode.value = 'view';
  drawerOpen.value = true;
  void refreshRecordComments(caseItem.id);
}

/** Patch the freshest comments into the selected case and its list row. */
async function refreshRecordComments(id: string) {
  try {
    const detail: any = await api.get(`/cases/${id}/`);
    const comments = detail?.comments;
    if (!comments) return;
    if (selectedCase.value?.id === id) Object.assign(selectedCase.value, { comments });
    const row = casesData.value.find((c: any) => c.id === id);
    if (row) Object.assign(row, { comments });
  } catch {
    // Keep the list snapshot on failure.
  }
}

/**
 * Open drawer for creating a new case
 */
function openCreate() {
  selectedCase.value = null;
  drawerMode.value = 'create';
  drawerOpen.value = true;
}

/**
 * Close the drawer
 */
async function closeDrawer() {
  drawerOpen.value = false;
  selectedCase.value = null;
  // Clear account URL params if they were set
  if (accountFromUrl.value || queryValue(route.query.action)) {
    await clearUrlParams();
  }
}

/**
 * Handle drawer open change
 */
function handleDrawerChange(open: boolean) {
  drawerOpen.value = open;
  if (!open) {
    selectedCase.value = null;
    if (accountFromUrl.value || queryValue(route.query.action)) {
      void clearUrlParams();
    }
  }
}

// URL sync for accountId and action params (quick action from account page)
watch(
  [() => route.query.action, () => route.query.accountId],
  ([actionRaw, accountIdRaw]) => {
    const action = queryValue(actionRaw);
    const accountIdParam = queryValue(accountIdRaw);

    if (action === 'create' && !drawerOpen.value) {
      // Handle account pre-fill from URL BEFORE opening drawer
      if (accountIdParam) {
        accountIdFromUrl.value = accountIdParam;
        accountFromUrl.value = true;
        fetchAccountName(accountIdParam);
      }

      openCreate();

      // Set account in form data after drawer opens
      if (accountIdParam) {
        drawerFormData.value = { ...drawerFormData.value, accountId: accountIdParam };
      }
    }
  },
  { immediate: true }
);

// The dropdown options arrive after the first render, so the account name of a
// URL pre-fill can only be resolved once they are in.
watch(accounts, () => {
  if (accountFromUrl.value && accountIdFromUrl.value) {
    fetchAccountName(accountIdFromUrl.value);
  }
});

// ---------------------------------------------------------------------------
// Actions (legacy form actions, called directly through the API)
// ---------------------------------------------------------------------------

function handleActionError(err: unknown, errorKey: string) {
  isSubmitting.value = false;
  console.error(err);
  toast.error(tr(errorKey));
}

/**
 * Build the Django payload used by the legacy create/update actions.
 */
function buildCaseBody(form: Record<string, any>, isCreate: boolean): Record<string, any> {
  const name = String(form.subject || '').trim();
  const description = String(form.description || '').trim();
  const closedOn = form.closedOn ? String(form.closedOn) : null;
  const priority = String(form.priority || 'Normal');
  const caseType = String(form.caseType || '');

  const body: Record<string, any> = {
    name,
    description,
    closed_on: closedOn,
    priority,
    case_type: caseType,
    assigned_to: Array.isArray(form.assignedTo) ? form.assignedTo : [],
    contacts: Array.isArray(form.contacts) ? form.contacts : [],
    teams: Array.isArray(form.teams) ? form.teams : [],
    tags: Array.isArray(form.tags) ? form.tags : []
  };

  if (isCreate) {
    body.account = form.accountId || null;
    body.status = 'New';
  } else {
    body.status = String(form.status || 'New');
  }

  return body;
}

/**
 * Handle save from drawer
 */
async function handleSave() {
  if (!String(drawerFormData.value.subject || '').trim()) {
    toast.error(tr('caseTitleRequired'));
    return;
  }

  isSubmitting.value = true;
  const isCreate = drawerMode.value === 'create' || !selectedCase.value;

  try {
    if (isCreate) {
      await api.post('/cases/', buildCaseBody(drawerFormData.value, true));
      toast.success(tr('caseCreated'));
    } else {
      await api.patch(`/cases/${selectedCase.value.id}/`, buildCaseBody(drawerFormData.value, false));
      toast.success(tr('caseUpdated'));
    }
    isSubmitting.value = false;
    isDrawerDirty.value = false;
    await closeDrawer();
    await loadData();
  } catch (err) {
    handleActionError(err, 'operationFailed');
  }
}

/**
 * Handle case delete
 */
async function handleDelete() {
  if (!selectedCase.value) return;
  if (!confirm(tr('confirmDeleteCase', { name: selectedCase.value.subject }))) return;

  try {
    await api.delete(`/cases/${selectedCase.value.id}/`);
    toast.success(tr('caseDeleted'));
    await closeDrawer();
    await loadData();
  } catch (err) {
    handleActionError(err, 'operationFailed');
  }
}

/**
 * Handle case close
 */
async function handleClose() {
  if (!selectedCase.value) return;

  try {
    await api.patch(`/cases/${selectedCase.value.id}/`, { status: 'Closed' });
    toast.success(tr('caseClosedMsg'));
    await closeDrawer();
    await loadData();
  } catch (err) {
    handleActionError(err, 'operationFailed');
  }
}

/**
 * Handle case reopen
 */
async function handleReopen() {
  if (!selectedCase.value) return;

  try {
    await api.patch(`/cases/${selectedCase.value.id}/`, { status: 'Assigned' });
    toast.success(tr('caseReopened'));
    await closeDrawer();
    await loadData();
  } catch (err) {
    handleActionError(err, 'operationFailed');
  }
}

/**
 * Convert case to form state for inline editing
 */
function caseToFormState(caseItem: any): Record<string, any> {
  return {
    subject: caseItem.subject || '',
    description: caseItem.description || '',
    accountId: caseItem.account?.id || '',
    assignedTo: (caseItem.assignedTo || []).map((a: any) => a.id),
    contacts: (caseItem.contacts || []).map((c: any) => c.id),
    teams: (caseItem.teams || []).map((t: any) => t.id),
    tags: (caseItem.tags || []).map((t: any) => t.id),
    priority: caseItem.priority || 'Normal',
    caseType: caseItem.caseType || '',
    status: caseItem.status || 'New',
    closedOn: caseItem.closedOn ? caseItem.closedOn.split('T')[0] : ''
  };
}

/**
 * Handle inline cell edits - persists to API
 */
async function handleQuickEdit(caseItem: any, field: string, value: any) {
  // Map frontend field names to the API field names
  const fieldMapping: Record<string, string> = {
    subject: 'subject',
    caseType: 'caseType',
    priority: 'priority',
    status: 'status',
    closedOn: 'closedOn'
  };

  const currentState = caseToFormState(caseItem);
  const formField = fieldMapping[field] || field;
  currentState[formField] = value;

  try {
    await api.patch(`/cases/${caseItem.id}/`, buildCaseBody(currentState, false));
    toast.success(tr('caseUpdated'));
    await loadData();
  } catch (err) {
    handleActionError(err, 'operationFailed');
  }
}

/**
 * Handle row change from CrmTable (inline editing)
 */
async function handleRowChange(row: any, field: string, value: any) {
  await handleQuickEdit(row, field, value);
}

/**
 * Handle view mode change
 */
async function updateViewMode(mode: 'list' | 'kanban') {
  viewMode.value = mode;
  const url = makeUrl();
  if (mode === 'list') {
    url.searchParams.delete('view');
  } else {
    url.searchParams.set('view', mode);
  }
  await navigate(url);
}

/**
 * Handle kanban status change (drag-drop)
 */
async function handleKanbanStatusChange(caseId: string, targetColumnId: string, _columnId: string) {
  // In status-based mode, column.id is a status value (e.g. "New", "Assigned")
  // In pipeline-based mode, column.id is a stage UUID
  const moveData: Record<string, string> = {};
  if (kanbanData.value?.mode === 'pipeline') {
    moveData.stage_id = targetColumnId;
  } else {
    moveData.status = targetColumnId;
  }

  try {
    await api.patch(`/cases/${caseId}/move/`, moveData);
    toast.success(tr('caseMoved'));
    await loadData();
  } catch (err) {
    handleActionError(err, 'operationFailed');
  }
}

/**
 * Handle kanban card click (open drawer)
 */
function handleKanbanCardClick(caseItem: any) {
  // Find full case data and open drawer
  const fullCase = casesData.value.find((c: any) => c.id === caseItem.id);
  if (fullCase) {
    openDetail(fullCase);
  } else {
    // Use kanban card data directly
    openDetail({
      id: caseItem.id,
      subject: caseItem.name,
      status: caseItem.status,
      priority: caseItem.priority,
      caseType: caseItem.case_type,
      account: caseItem.account_name ? { name: caseItem.account_name } : null,
      assignedTo: caseItem.assigned_to || []
    });
  }
}

// ---------------------------------------------------------------------------
// URL filters / pagination
// ---------------------------------------------------------------------------

/**
 * SelectFilter emits `string | string[]`; the cases filter is single-select.
 */
function selectValue(value: string | string[]): string {
  return Array.isArray(value) ? (value[0] ?? '') : value;
}

/**
 * Update URL with new filters
 */
async function updateFilters(newFilters: Record<string, any>) {
  const url = makeUrl();
  // Clear existing filter params
  [
    'search',
    'status',
    'priority',
    'case_type',
    'assigned_to',
    'tags',
    'created_at_gte',
    'created_at_lte'
  ].forEach((key) => url.searchParams.delete(key));
  // Set new params
  Object.entries(newFilters).forEach(([key, value]) => {
    if (Array.isArray(value)) {
      value.forEach((v) => url.searchParams.append(key, String(v)));
    } else if (value && value !== 'ALL') {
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

// <svelte:head><title> equivalent, kept reactive to the UI language.
watch(() => tr('cases'), (title) => setPageMeta(`${title} - openCRM`), { immediate: true });
</script>

<template>
  <PageHeader
    :title="tr('cases')"
    :subtitle="`${tr('countOfTotal', { current: filteredCases.length, total: casesData.length })} ${tr('cases')}`"
  >
    <template #actions>
      <div class="flex items-center gap-2">
        <!-- Status Filter Chips -->
        <div class="flex gap-1">
          <button
            type="button"
            @click="statusChipFilter = 'ALL'"
            class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition-colors"
            :class="
              statusChipFilter === 'ALL'
                ? 'bg-[var(--color-primary-default)] text-white'
                : 'bg-[var(--surface-sunken)] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)]'
            "
          >
            {{ tr('all') }}
            <span
              class="rounded-full px-1.5 py-0.5 text-xs"
              :class="
                statusChipFilter === 'ALL'
                  ? 'bg-[var(--color-primary-dark)] text-white/90'
                  : 'bg-[var(--border-default)] text-[var(--text-tertiary)]'
              "
            >
              {{ casesData.length }}
            </span>
          </button>
          <button
            type="button"
            @click="statusChipFilter = 'open'"
            class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition-colors"
            :class="
              statusChipFilter === 'open'
                ? 'bg-[var(--stage-qualified)] text-white'
                : 'bg-[var(--surface-sunken)] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)]'
            "
          >
            {{ tr('open') }}
            <span
              class="rounded-full px-1.5 py-0.5 text-xs"
              :class="
                statusChipFilter === 'open'
                  ? 'bg-black/20 text-white/90'
                  : 'bg-[var(--border-default)] text-[var(--text-tertiary)]'
              "
            >
              {{ openCount }}
            </span>
          </button>
          <button
            type="button"
            @click="statusChipFilter = 'closed'"
            class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition-colors"
            :class="
              statusChipFilter === 'closed'
                ? 'bg-[var(--text-secondary)] text-white'
                : 'bg-[var(--surface-sunken)] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)]'
            "
          >
            {{ tr('closed') }}
            <span
              class="rounded-full px-1.5 py-0.5 text-xs"
              :class="
                statusChipFilter === 'closed'
                  ? 'bg-[var(--text-tertiary)] text-white/90'
                  : 'bg-[var(--border-default)] text-[var(--text-tertiary)]'
              "
            >
              {{ closedCount }}
            </span>
          </button>
        </div>

        <div class="bg-border mx-1 h-6 w-px"></div>

        <!-- View Mode Toggle -->
        <div class="border-input bg-background inline-flex rounded-lg border p-1">
          <Button
            :variant="viewMode === 'list' ? 'secondary' : 'ghost'"
            size="sm"
            class="h-8 px-3"
            @click="updateViewMode('list')"
          >
            <List class="mr-1.5 h-4 w-4" />
            {{ tr('list') }}
          </Button>
          <Button
            :variant="viewMode === 'kanban' ? 'secondary' : 'ghost'"
            size="sm"
            class="h-8 px-3"
            @click="updateViewMode('kanban')"
          >
            <Columns class="mr-1.5 h-4 w-4" />
            {{ tr('board') }}
          </Button>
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

        <DropdownMenu part="root">
          <DropdownMenu part="trigger" as-child>
            <Button variant="outline" size="sm" class="gap-2">
              <Eye class="h-4 w-4" />
              {{ tr('columns') }}
              <span
                v-if="columnCounts.visible < columnCounts.total"
                class="rounded-full bg-[var(--color-primary-light)] px-1.5 py-0.5 text-xs font-medium text-[var(--color-primary-default)]"
              >
                {{ columnCounts.visible }}/{{ columnCounts.total }}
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
          {{ tr('newCase') }}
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
        :placeholder="tr('searchCases')"
        :onchange="(value: string) => updateFilters({ ...filters, search: value })"
      />
      <SelectFilter
        :label="tr('priority')"
        :options="priorityFilterOptions"
        :model-value="filters.priority"
        :onchange="(value: string | string[]) => updateFilters({ ...filters, priority: selectValue(value) })"
      />
      <SelectFilter
        :label="tr('type')"
        :options="typeFilterOptions"
        :model-value="filters.case_type"
        :onchange="(value: string | string[]) => updateFilters({ ...filters, case_type: selectValue(value) })"
      />
      <DateRangeFilter
        :label="tr('created')"
        :start-date="filters.created_at_gte"
        :end-date="filters.created_at_lte"
        :onchange="
          (start: string, end: string) =>
            updateFilters({ ...filters, created_at_gte: start, created_at_lte: end })
        "
      />
      <TagFilter
        :tags="allTags"
        :model-value="filters.tags"
        :onchange="(ids: string[]) => updateFilters({ ...filters, tags: ids })"
      />
    </FilterBar>

    <template v-if="viewMode === 'list'">
      <CrmTable
        v-if="!isLoading"
        :data="filteredCases"
        :columns="columns"
        v-model:visible-columns="visibleColumns"
        :on-row-change="handleRowChange"
        :on-row-click="(row: any) => openDetail(row)"
      >
        <template #emptyState>
          <div class="flex flex-col items-center justify-center py-16 text-center">
            <div
              class="mb-4 flex size-16 items-center justify-center rounded-[var(--radius-xl)] bg-[var(--surface-sunken)]"
            >
              <Briefcase class="size-8 text-[var(--text-tertiary)]" />
            </div>
            <h3 class="text-lg font-medium text-[var(--text-primary)]">{{ tr('noCasesFound') }}</h3>
            <p class="mt-1 text-sm text-[var(--text-secondary)]">{{ tr('tryAdjustingFilters') }}</p>
          </div>
        </template>
      </CrmTable>

      <!-- Pagination (only for list view) -->
      <Pagination
        :page="pagination.page"
        :limit="pagination.limit"
        :total="pagination.total"
        :on-page-change="handlePageChange"
        :on-limit-change="handleLimitChange"
      />
    </template>
    <CaseKanban
      v-else
      :data="kanbanData"
      :loading="false"
      :on-status-change="handleKanbanStatusChange"
      :on-card-click="handleKanbanCardClick"
    />
  </div>

  <!-- Case Drawer -->
  <CrmDrawer
    v-model:open="drawerOpen"
    class="w-[1200px] sm:max-w-[1200px]"
    :on-open-change="handleDrawerChange"
    :data="drawerFormData"
    :columns="drawerColumns"
    title-key="subject"
    :title-placeholder="tr('caseTitle')"
    :header-label="drawerMode === 'create' ? 'newCase' : 'case'"
    :mode="drawerMode"
    :loading="isSubmitting"
    :on-field-change="handleDrawerFieldChange"
    :on-delete="handleDelete"
    :on-close="closeDrawer"
  >
    <template #activitySection>
      <div v-if="drawerMode !== 'create' && selectedCase" class="mt-6 border-t border-[var(--border-default)] pt-4">
        <CommentSection
          :entity-id="selectedCase.id"
          entity-type="cases"
          :initial-comments="selectedCase.comments || []"
          :current-user-email="currentUser?.email"
          :is-admin="currentUser?.organizations?.some((o: any) => o.role === 'ADMIN')"
        />
      </div>
    </template>

    <template #footerActions>
      <template v-if="drawerMode !== 'create' && selectedCase">
        <Button v-if="drawerFormData.status === 'Closed'" variant="outline" :disabled="isSubmitting" @click="handleReopen">
          {{ tr('reopen') }}
        </Button>
        <Button v-else variant="outline" :disabled="isSubmitting" @click="handleClose">
          {{ tr('closeCase') }}
        </Button>
      </template>
      <Button variant="outline" :disabled="isSubmitting" @click="closeDrawer">
        {{ tr('cancel') }}
      </Button>
      <Button v-if="isDrawerDirty || drawerMode === 'create'" :disabled="isSubmitting" @click="handleSave">
        <Loader2 v-if="isSubmitting" class="mr-2 h-4 w-4 animate-spin" />
        {{
          isSubmitting
            ? drawerMode === 'create'
              ? tr('creating')
              : tr('saving')
            : drawerMode === 'create'
              ? tr('createCase')
              : tr('saveChanges')
        }}
      </Button>
    </template>
  </CrmDrawer>

  <!-- 自动刷新组件 -->
  <AutoRefresh :interval="3000" :enabled="!drawerOpen" @refresh="onAutoRefresh" />
</template>
