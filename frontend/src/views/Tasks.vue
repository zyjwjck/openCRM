<script setup lang="ts">
/**
 * Tasks list —— Vue port of
 * `frontend/src/routes/(app)/tasks/+page.svelte` + `+page.server.js`.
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
  ChevronLeft,
  ChevronRight,
  CheckSquare,
  Building2,
  Calendar,
  List,
  Flag,
  Circle,
  CheckCircle2,
  Clock,
  RotateCcw,
  Users,
  User,
  Eye,
  FileText,
  Target,
  Briefcase,
  UserPlus,
  Tag,
  Contact,
  Filter,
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
import Card from '@/components/ui/card/Card.vue';
import CardHeader from '@/components/ui/card/CardHeader.vue';
import CardTitle from '@/components/ui/card/CardTitle.vue';
import CardContent from '@/components/ui/card/CardContent.vue';
import { TaskKanban } from '@/components/ui/task-kanban';
import AutoRefresh from '@/components/common/AutoRefresh.vue';
import api from '@/api';
import { createLoadLifecycle, getOptionData, isRequestCancelled } from '@/api/request-lifecycle';
import { getOptionStyle, getOptionLabel } from '@/lib/table-helpers';
import { formatRelativeDate } from '@/lib/formatting';
import { createLoadTracker } from '@/lib/loading';
import { useI18n } from '@/lib/i18n';
import { setPageMeta, cn } from '@/lib/utils';

const { lang, t: tr } = useI18n();
const route = useRoute();
const router = useRouter();

// ---------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------

// Status and priority options with colors - using design system tokens
// `labelKey` is resolved by CrmTable/SelectFilter; `label` stays as fallback.
const statusOptions = [
  {
    value: 'New',
    label: 'New',
    labelKey: 'statusNew',
    color: 'bg-[var(--task-upcoming-bg)] text-[var(--task-upcoming)] dark:bg-[var(--task-upcoming)]/15'
  },
  {
    value: 'In Progress',
    label: 'In Progress',
    labelKey: 'statusInProgress',
    color: 'bg-[var(--task-due-today-bg)] text-[var(--task-due-today)] dark:bg-[var(--task-due-today)]/15'
  },
  {
    value: 'Completed',
    label: 'Completed',
    labelKey: 'statusCompleted',
    color: 'bg-[var(--task-completed-bg)] text-[var(--task-completed)] dark:bg-[var(--task-completed)]/15'
  }
];

const priorityOptions = [
  {
    value: 'High',
    label: 'High',
    labelKey: 'priorityHigh',
    color: 'bg-[var(--priority-high-bg)] text-[var(--priority-high)] dark:bg-[var(--priority-high)]/15'
  },
  {
    value: 'Medium',
    label: 'Medium',
    labelKey: 'priorityMedium',
    color: 'bg-[var(--priority-medium-bg)] text-[var(--priority-medium)] dark:bg-[var(--priority-medium)]/15'
  },
  {
    value: 'Low',
    label: 'Low',
    labelKey: 'priorityLow',
    color: 'bg-[var(--priority-low-bg)] text-[var(--priority-low)] dark:bg-[var(--priority-low)]/15'
  }
];

// ---------------------------------------------------------------------------
// Column configuration
// ---------------------------------------------------------------------------

const columns = computed<any[]>(() => [
  { key: 'subject', label: tr('task'), type: 'text', width: 'w-64', canHide: false },
  {
    key: 'relatedTo',
    label: tr('related_to'),
    type: 'relation',
    width: 'w-48',
    relationIcon: 'link',
    getValue: getRelatedEntity
  },
  { key: 'dueDate', label: tr('due_date'), type: 'date', width: 'w-36' },
  { key: 'priority', label: tr('priority'), type: 'select', options: priorityOptions, width: 'w-28' },
  { key: 'status', label: tr('status'), type: 'select', options: statusOptions, width: 'w-36' },
  {
    key: 'assignedTo',
    label: tr('assigned_to'),
    type: 'relation',
    width: 'w-36',
    relationIcon: 'user',
    getValue: (row: any) => {
      const assigned = row.assignedTo || [];
      if (assigned.length === 0) return null;
      if (assigned.length === 1) return assigned[0];
      return { name: tr('nUsers', { count: assigned.length }) };
    }
  },
  // Hidden by default
  {
    key: 'account',
    label: tr('account'),
    type: 'relation',
    width: 'w-40',
    relationIcon: 'building',
    canHide: true,
    getValue: (row: any) => row.account
  },
  {
    key: 'contacts',
    label: tr('contacts'),
    type: 'relation',
    width: 'w-36',
    relationIcon: 'contact',
    canHide: true,
    getValue: (row: any) => {
      const contacts = row.contacts || [];
      if (contacts.length === 0) return null;
      if (contacts.length === 1) return contacts[0];
      return { name: tr('nContacts', { count: contacts.length }) };
    }
  },
  {
    key: 'teams',
    label: tr('teams'),
    type: 'relation',
    width: 'w-36',
    relationIcon: 'users',
    canHide: true,
    getValue: (row: any) => {
      const teams = row.teams || [];
      if (teams.length === 0) return null;
      if (teams.length === 1) return teams[0];
      return { name: tr('nTeams', { count: teams.length }) };
    }
  },
  {
    key: 'tags',
    label: tr('tags'),
    type: 'relation',
    width: 'w-32',
    relationIcon: 'tag',
    canHide: true,
    getValue: (row: any) => {
      const tags = row.tags || [];
      if (tags.length === 0) return null;
      if (tags.length === 1) return tags[0];
      return { name: tr('nTags', { count: tags.length }) };
    }
  }
]);

// Default visible columns (6 columns: Task, Related To, Due Date, Priority, Status, Assigned To)
const DEFAULT_VISIBLE_COLUMNS = [
  'subject',
  'relatedTo',
  'dueDate',
  'priority',
  'status',
  'assignedTo'
];

const STORAGE_KEY = 'tasks-table-columns';
const visibleColumns = ref<string[]>([...DEFAULT_VISIBLE_COLUMNS]);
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
  tasks: [],
  pagination: { page: 1, limit: 10, total: 0, totalPages: 0 },
  filters: {
    search: '',
    status: '',
    priority: '',
    assigned_to: [],
    tags: [],
    due_date_gte: '',
    due_date_lte: ''
  },
  viewMode: 'list',
  kanbanData: null,
  formOptions: {
    users: [],
    accounts: [],
    contacts: [],
    teams: [],
    opportunities: [],
    cases: [],
    leads: [],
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
  // 自动刷新绝不能中止正在进行的加载：轮询间隔（3s）比部分接口（18-29s）
  // 短，每次都中止旧请求会让页面永远拿不到数据。上一轮没结束时直接跳过
  // 本次刷新；只有用户触发的刷新（筛选/分页/路由）才中止旧请求。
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
    assigned_to: queryValues(route.query.assigned_to),
    tags: queryValues(route.query.tags),
    due_date_gte: queryValue(route.query.due_date_gte),
    due_date_lte: queryValue(route.query.due_date_lte)
  };

  // Build query parameters for tasks
  // 旧版 buildQueryParams() 的产出顺序是 limit / offset / ordering（Django
  // 只认 ordering，`sort`+`order` 会被忽略），此处逐字沿用。
  const queryParams = new URLSearchParams();
  queryParams.append('limit', limit.toString());
  queryParams.append('offset', ((page - 1) * limit).toString());
  queryParams.append('ordering', '-created_at');
  if (filters.search) queryParams.append('search', filters.search);
  if (filters.status) queryParams.append('status', filters.status);
  if (filters.priority) queryParams.append('priority', filters.priority);
  filters.assigned_to.forEach((id) => queryParams.append('assigned_to', id));
  filters.tags.forEach((id) => queryParams.append('tags', id));
  if (filters.due_date_gte) queryParams.append('due_date__gte', filters.due_date_gte);
  if (filters.due_date_lte) queryParams.append('due_date__lte', filters.due_date_lte);

  // Build kanban query params (similar filters)
  const kanbanQueryParams = new URLSearchParams();
  if (filters.search) kanbanQueryParams.append('search', filters.search);
  if (filters.priority) kanbanQueryParams.append('priority', filters.priority);
  filters.assigned_to.forEach((id) => kanbanQueryParams.append('assigned_to', id));
  if (filters.due_date_gte) kanbanQueryParams.append('due_date__gte', filters.due_date_gte);
  if (filters.due_date_lte) kanbanQueryParams.append('due_date__lte', filters.due_date_lte);

  try {
    const kanbanQueryString = kanbanQueryParams.toString();
    const [
      tasksResponse,
      kanbanResponse,
      teamUsersRes,
      optionsRes,
      tagsRes
    ] = await Promise.all([
      api.get(`/tasks/?${queryParams.toString()}`, { signal: attempt.signal }),
      viewMode === 'kanban'
        ? api.get(`/tasks/kanban/${kanbanQueryString ? '?' + kanbanQueryString : ''}`, {
            signal: attempt.signal,
          })
        : Promise.resolve(null),
      getOptionData('/users/get-teams-and-users/', {
        signal: attempt.signal,
        fallback: { profiles: [], teams: [] },
      }),
      getOptionData('/options/?entities=accounts,contacts,opportunities,cases,leads', {
        signal: attempt.signal,
        fallback: { accounts: [], contacts: [], opportunities: [], cases: [], leads: [] },
      }),
      getOptionData('/tags/', { signal: attempt.signal, fallback: {} }),
    ]);

    const anyResponse: any = tasksResponse;
    let tasks: any[] = [];
    if (anyResponse.tasks) {
      tasks = anyResponse.tasks;
    } else if (Array.isArray(anyResponse)) {
      tasks = anyResponse;
    } else if (anyResponse.results) {
      tasks = anyResponse.results;
    }

    // The option source returns the ids and the names of the records the
    // page links to; the tasks themselves carry the relations.
    const options = (optionsRes as any) || {};

    // Transform accounts first (needed for task account name lookup)
    const accounts = (options.accounts || []).map((a: any) => ({ id: a.id, name: a.name }));

    // Transform cases, opportunities, leads early (needed for task field name lookups)
    const cases = (options.cases || []).map((c: any) => ({
      id: c.id,
      name: c.name
    }));
    const opportunities = (options.opportunities || []).map((o: any) => ({
      id: o.id,
      name: o.name
    }));
    const leads = (options.leads || []).map((l: any) => ({
      id: l.id,
      name:
        l.first_name || l.last_name
          ? `${l.first_name || ''} ${l.last_name || ''}`.trim()
          : l.title || 'Lead'
    }));

    // Helper to look up related entity name from list
    const getRelatedName = (related: any, list: any[], fallback: string) => {
      if (!related) return null;
      // If it's an object with name, use it
      if (typeof related === 'object' && related.name) {
        return { id: related.id, name: related.name };
      }
      // If it's just an ID (string), look up from list
      const id = typeof related === 'object' ? related.id : related;
      const found = list.find((item) => item.id === id);
      return { id, name: found?.name || fallback };
    };

    // Transform Django tasks to frontend structure
    const transformedTasks = tasks.map((task: any) => ({
      id: task.id,
      subject: task.title,
      description: task.description,
      status: task.status,
      priority: task.priority,
      dueDate: task.due_date,
      createdAt: task.created_at,
      updatedAt: task.updated_at,

      // Comments - the drawer renders them through CommentSection, which
      // expects the raw shape ({id, comment, commented_on, commented_by}).
      comments: task.comments || [],

      // All assigned users (M2M)
      assignedTo: (task.assigned_to || []).map((u: any) => ({
        id: u.id,
        name: u.user_details?.email || u.user?.email || u.email || 'Unknown'
      })),

      // Contacts (M2M)
      contacts: (task.contacts || []).map((c: any) => ({
        id: c.id,
        name: c.first_name ? `${c.first_name} ${c.last_name || ''}`.trim() : c.email || 'Unknown'
      })),

      // Teams (M2M)
      teams: (task.teams || []).map((t: any) => ({
        id: t.id,
        name: t.name
      })),

      // Tags (M2M)
      tags: (task.tags || []).map((t: any) => ({
        id: t.id,
        name: t.name
      })),

      // Account (FK) - lookup name from accounts list if needed
      account: getRelatedName(task.account, accounts, 'Unknown Account'),

      // Opportunity (FK) - lookup name from opportunities list if needed
      opportunity: getRelatedName(task.opportunity, opportunities, 'Unknown Opportunity'),

      // Case (FK) - lookup name from cases list if needed
      case_: getRelatedName(task.case, cases, 'Unknown Case'),

      // Lead (FK) - lookup name from leads list if needed
      lead: getRelatedName(task.lead, leads, 'Unknown Lead'),

      // Created by
      createdBy: task.created_by
        ? {
            id: task.created_by.id,
            name: task.created_by.email
          }
        : null
    }));

    // Get total count from response
    const total: number = anyResponse.tasks_count || anyResponse.count || transformedTasks.length;

    // Transform dropdown options (from get-teams-and-users, available to all members)
    const users = ((teamUsersRes as any)?.profiles ||
      (teamUsersRes as any)?.active_users?.active_users ||
      []).map((u: any) => ({
      id: u.id,
      name: u.user_details?.email || u.email || u.name
    }));

    const contacts = (options.contacts || []).map((c: any) => ({
      id: c.id,
      name: c.first_name ? `${c.first_name} ${c.last_name || ''}`.trim() : c.email || 'Unknown'
    }));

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
      tasks: transformedTasks,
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
        users,
        accounts,
        contacts,
        teams,
        opportunities,
        cases,
        leads,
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
    console.error('Error loading tasks from API:', err);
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

const tasks = computed<any[]>(() => data.value.tasks || []);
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
const opportunities = computed<any[]>(() => formOptions.value.opportunities || []);
const cases = computed<any[]>(() => formOptions.value.cases || []);
const leads = computed<any[]>(() => formOptions.value.leads || []);
const allTags = computed<any[]>(() => formOptions.value.tags || []);

// Status counts for filter chips
const activeStatuses = ['New', 'In Progress'];
const activeTaskCount = computed(
  () => tasks.value.filter((t: any) => activeStatuses.includes(t.status)).length
);
const completedCount = computed(() => tasks.value.filter((t: any) => t.status === 'Completed').length);

// Status chip filter state (client-side quick filter on top of server filters)
const statusChipFilter = ref('ALL');

// Filter panel expansion state
const filtersExpanded = ref(false);

// Filtered tasks - server already applies main filters, just apply status chip
const filteredTasks = computed<any[]>(() => {
  let filtered = tasks.value;
  if (statusChipFilter.value === 'active') {
    filtered = filtered.filter((t: any) => activeStatuses.includes(t.status));
  } else if (statusChipFilter.value === 'completed') {
    filtered = filtered.filter((t: any) => t.status === 'Completed');
  }
  return filtered;
});

// View mode state (list, kanban, or calendar) - sync with server data
const viewMode = ref<'list' | 'kanban' | 'calendar'>('list');

// Status options for filter dropdown
const statusFilterOptions = computed(() => [{ value: '', label: tr('allStatuses') }, ...statusOptions]);

// Priority options for filter dropdown
const priorityFilterOptions = computed(() => [
  { value: '', label: tr('allPriorities') },
  ...priorityOptions
]);

// Count active filters (excluding status since it's handled via chips in header)
const activeFiltersCount = computed(() => {
  let count = 0;
  if (filters.value.search) count++;
  if (filters.value.priority) count++;
  if (filters.value.assigned_to?.length > 0) count++;
  if (filters.value.tags?.length > 0) count++;
  if (filters.value.due_date_gte || filters.value.due_date_lte) count++;
  return count;
});

/**
 * Get the related entity display for a task
 */
function relatedName(labelKey: string, name: string) {
  return { name: tr('relatedToLabel', { label: tr(labelKey), name }) };
}

function getRelatedEntity(row: any) {
  if (row.lead) {
    const leadName =
      row.lead.title ||
      `${row.lead.firstName || ''} ${row.lead.lastName || ''}`.trim() ||
      tr('leadLabel');
    return relatedName('leadLabel', leadName);
  }
  if (row.opportunity) {
    return relatedName('oppLabel', row.opportunity.name || tr('opportunity'));
  }
  if (row.case_) {
    return relatedName('case', row.case_.subject || row.case_.name || tr('case'));
  }
  if (row.account) {
    return relatedName('account', row.account.name || tr('account'));
  }
  return null;
}

// ---------------------------------------------------------------------------
// Account prefill (quick action from account page)
// ---------------------------------------------------------------------------

const accountFromUrl = ref(false);
const accountNameFromUrl = ref('');
const accountIdFromUrl = ref('');

/**
 * Get account name from server-provided accounts list
 */
function fetchAccountName(id: string) {
  const account = accounts.value.find((a: any) => a.id === id);
  if (account) {
    accountNameFromUrl.value = account.name;
  } else {
    accountNameFromUrl.value = tr('unknownAccount');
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
  accountNameFromUrl.value = '';
  accountIdFromUrl.value = '';
}

// ---------------------------------------------------------------------------
// Drawer state
// ---------------------------------------------------------------------------

// Row detail sheet state
const sheetOpen = ref(false);
const selectedTaskId = ref<string | null>(null);
const isSubmitting = ref(false);

// Empty task template for create mode
function emptyTask(): Record<string, any> {
  return {
    taskId: '',
    subject: '',
    description: '',
    status: 'New',
    priority: 'Medium',
    dueDate: '',
    accountId: '',
    accountName: '',
    opportunityId: '',
    opportunityName: '',
    caseId: '',
    caseName: '',
    leadId: '',
    leadName: '',
    assignedTo: [] as string[],
    contacts: [] as string[],
    teams: [] as string[],
    tags: [] as string[]
  };
}

// Drawer form data state
const formState = ref<Record<string, any>>(emptyTask());

// Sync drawerFormData when formState changes
const drawerFormData = computed<Record<string, any>>(() => ({
  subject: formState.value.subject,
  description: formState.value.description,
  status: formState.value.status,
  priority: formState.value.priority,
  dueDate: formState.value.dueDate,
  accountId: formState.value.accountId,
  accountName: formState.value.accountName,
  opportunityId: formState.value.opportunityId,
  opportunityName: formState.value.opportunityName,
  caseId: formState.value.caseId,
  caseName: formState.value.caseName,
  leadId: formState.value.leadId,
  leadName: formState.value.leadName,
  assignedTo: formState.value.assignedTo,
  contacts: formState.value.contacts,
  teams: formState.value.teams,
  tags: formState.value.tags
}));

// Account options for sheet
const accountOptions = computed(() => [
  { value: '', label: tr('none') },
  ...accounts.value.map((a: any) => ({ value: a.id, label: a.name }))
]);

// User options for drawer
const userOptions = computed(() =>
  users.value.map((u: any) => ({ value: u.id, label: u.name }))
);

// Team options for drawer
const teamOptions = computed(() =>
  teams.value.map((t: any) => ({ value: t.id, label: t.name }))
);

// Contact options for drawer
const contactOptions = computed(() =>
  contacts.value.map((c: any) => ({ value: c.id, label: c.name }))
);

// Opportunity options for drawer
const opportunityOptions = computed(() => [
  { value: '', label: tr('none') },
  ...opportunities.value.map((o: any) => ({ value: o.id, label: o.name }))
]);

// Case options for drawer
const caseOptions = computed(() => [
  { value: '', label: tr('none') },
  ...cases.value.map((c: any) => ({ value: c.id, label: c.name }))
]);

// Lead options for drawer
const leadOptions = computed(() => [
  { value: '', label: tr('none') },
  ...leads.value.map((l: any) => ({ value: l.id, label: l.name }))
]);

// Tag options for drawer
const tagOptions = computed(() =>
  allTags.value.map((t: any) => ({ value: t.id, label: t.name }))
);

// CrmDrawer renders option.label directly; tables/filters resolve labelKey.
function localizeOptions(options: any[]): any[] {
  return options.map((o) => ({ ...o, label: o.labelKey ? tr(o.labelKey) : o.label }));
}

const drawerStatusOptions = computed(() => localizeOptions(statusOptions));
const drawerPriorityOptions = computed(() => localizeOptions(priorityOptions));

// Drawer columns for CrmDrawer (derived to use dynamic options)
// Parent entity fields (account, opportunity, case, lead) are only shown in edit mode
// Exception: when creating from account quick action, show account as readonly and hide other parent fields
const drawerColumns = computed<any[]>(() => [
  { key: 'subject', label: tr('subject'), type: 'text', icon: FileText },
  { key: 'status', label: tr('status'), type: 'select', icon: Circle, options: drawerStatusOptions.value },
  {
    key: 'priority',
    label: tr('priority'),
    type: 'select',
    icon: Flag,
    options: drawerPriorityOptions.value
  },
  { key: 'dueDate', label: tr('due_date'), type: 'date', icon: Calendar },
  ...(selectedTaskId.value
    ? (() => {
        const task = filteredTasks.value.find((item: any) => item.id === selectedTaskId.value);
        if (!task) return [];
        if (task.account)
          return [{ key: 'accountName', label: tr('account'), type: 'readonly', icon: Building2 }];
        if (task.lead)
          return [{ key: 'leadName', label: tr('leadLabel'), type: 'readonly', icon: UserPlus }];
        if (task.opportunity)
          return [{ key: 'opportunityName', label: tr('opportunity'), type: 'readonly', icon: Target }];
        if (task.case_)
          return [{ key: 'caseName', label: tr('case'), type: 'readonly', icon: Briefcase }];
        return [];
      })()
    : accountFromUrl.value
      ? [
          {
            key: 'accountDisplay',
            label: tr('account'),
            type: 'readonly',
            icon: Building2,
            getValue: () => accountNameFromUrl.value || tr('loading')
          }
        ]
      : []),
  {
    key: 'assignedTo',
    label: tr('assigned_to'),
    type: 'multiselect',
    icon: User,
    options: userOptions.value
  },
  {
    key: 'contacts',
    label: tr('contacts'),
    type: 'multiselect',
    icon: Contact,
    options: contactOptions.value
  },
  { key: 'teams', label: tr('teams'), type: 'multiselect', icon: Users, options: teamOptions.value },
  { key: 'tags', label: tr('tags'), type: 'multiselect', icon: Tag, options: tagOptions.value },
  { key: 'description', label: tr('description'), type: 'textarea' }
]);

/**
 * Handle field changes from CrmDrawer - just updates local state
 */
function handleDrawerFieldChange(field: string, value: any) {
  formState.value = { ...formState.value, [field]: value };
}

// Get selected task data
const selectedTask = computed<any>(() => filteredTasks.value.find((t: any) => t.id === selectedTaskId.value));
const isCreateMode = computed(() => selectedTaskId.value === null && sheetOpen.value);
const isCompleted = computed(() => formState.value.status === 'Completed');

/**
 * Open the sheet for an existing task
 */
function openTaskSheet(taskId: string) {
  selectedTaskId.value = taskId;
  const task = filteredTasks.value.find((t: any) => t.id === taskId);
  if (task) {
    formState.value = {
      taskId: task.id,
      subject: task.subject || '',
      description: task.description || '',
      status: task.status || 'New',
      priority: task.priority || 'Medium',
      dueDate: task.dueDate ? task.dueDate.split('T')[0] : '',
      accountId: task.account?.id || '',
      accountName: task.account?.name || '',
      opportunityId: task.opportunity?.id || '',
      opportunityName: task.opportunity?.name || '',
      caseId: task.case_?.id || '',
      caseName: task.case_?.name || '',
      leadId: task.lead?.id || '',
      leadName: task.lead?.name || '',
      assignedTo: (task.assignedTo || []).map((a: any) => a.id),
      contacts: (task.contacts || []).map((c: any) => c.id),
      teams: (task.teams || []).map((t: any) => t.id),
      tags: (task.tags || []).map((t: any) => t.id)
    };
  }
  sheetOpen.value = true;
  // Refresh comments from the detail endpoint so a reopened drawer is not
  // stuck with the snapshot taken when the list was loaded.
  void refreshRecordComments(taskId);
}

/** Patch the freshest comments into the selected task and its list row. */
async function refreshRecordComments(id: string) {
  try {
    const detail: any = await api.get(`/tasks/${id}/`);
    const comments = detail?.comments;
    if (!comments) return;
    const row = tasks.value.find((t: any) => t.id === id);
    if (row) Object.assign(row, { comments });
  } catch {
    // Keep the list snapshot on failure.
  }
}

/**
 * Create a new task (also used by the `action=create` quick action)
 */
function addNewTask() {
  // Check for account pre-fill from URL params
  const accountIdParam = queryValue(route.query.accountId);
  if (accountIdParam && !accountFromUrl.value) {
    accountIdFromUrl.value = accountIdParam;
    accountFromUrl.value = true;
    fetchAccountName(accountIdParam);
  }

  // Open the sheet for creating a new task
  selectedTaskId.value = null;
  formState.value = {
    taskId: '',
    subject: '',
    description: '',
    status: 'New',
    priority: 'Medium',
    dueDate: '',
    accountId: accountIdFromUrl.value || '',
    accountName: accountNameFromUrl.value || '',
    opportunityId: '',
    opportunityName: '',
    caseId: '',
    caseName: '',
    leadId: '',
    leadName: '',
    assignedTo: [],
    contacts: [],
    teams: [],
    tags: []
  };
  sheetOpen.value = true;
}

/**
 * Close the task drawer
 */
async function closeTaskSheet() {
  sheetOpen.value = false;
  selectedTaskId.value = null;
  // Clear account URL params if they were set
  if (accountFromUrl.value || queryValue(route.query.action)) {
    await clearUrlParams();
  }
}

/**
 * Handle drawer open change
 */
function handleDrawerChange(open: boolean) {
  sheetOpen.value = open;
  if (!open) {
    selectedTaskId.value = null;
    if (accountFromUrl.value || queryValue(route.query.action)) {
      void clearUrlParams();
    }
  }
}

// URL sync for action param (quick action from account page)
watch(
  [() => route.query.action, () => route.query.accountId],
  ([actionRaw]) => {
    const action = queryValue(actionRaw);
    if (action === 'create' && !sheetOpen.value) {
      addNewTask();
    }
  },
  { immediate: true }
);

// The dropdown options arrive after the first render, so the account name of a
// URL pre-fill can only be resolved once they are in.
watch(accounts, () => {
  if (!accountFromUrl.value || !accountIdFromUrl.value) return;
  fetchAccountName(accountIdFromUrl.value);
  if (isCreateMode.value) {
    formState.value = { ...formState.value, accountName: accountNameFromUrl.value };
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
function buildTaskBody(form: Record<string, any>): Record<string, any> {
  const subject = String(form.subject || '').trim();
  const description = String(form.description || '').trim();
  return {
    title: subject,
    description: description || null,
    status: String(form.status || 'New'),
    priority: String(form.priority || 'Medium'),
    due_date: form.dueDate ? String(form.dueDate) : null,
    assigned_to: Array.isArray(form.assignedTo) ? form.assignedTo : [],
    contacts: Array.isArray(form.contacts) ? form.contacts : [],
    teams: Array.isArray(form.teams) ? form.teams : [],
    tags: Array.isArray(form.tags) ? form.tags : [],
    account: form.accountId || null,
    opportunity: form.opportunityId || null,
    case: form.caseId || null,
    lead: form.leadId || null
  };
}

/**
 * Handle drawer save (for create mode)
 */
async function handleDrawerSave() {
  if (!String(formState.value.subject || '').trim()) {
    toast.error(tr('taskTitleRequired'));
    return;
  }

  isSubmitting.value = true;
  try {
    if (selectedTaskId.value) {
      await api.patch(`/tasks/${selectedTaskId.value}/`, buildTaskBody(formState.value));
      toast.success(tr('taskUpdated'));
    } else {
      await api.post('/tasks/', buildTaskBody(formState.value));
      toast.success(tr('taskCreated'));
    }
    isSubmitting.value = false;
    await closeTaskSheet();
    await loadData();
  } catch (err) {
    handleActionError(err, 'operationFailed');
  }
}

/**
 * Handle save for view/edit mode
 */
async function handleDrawerUpdate() {
  if (!selectedTaskId.value) return;

  isSubmitting.value = true;
  try {
    await api.patch(`/tasks/${selectedTaskId.value}/`, buildTaskBody(formState.value));
    isSubmitting.value = false;
    toast.success(tr('taskUpdated'));
    await closeTaskSheet();
    await loadData();
  } catch (err) {
    handleActionError(err, 'operationFailed');
  }
}

/**
 * Handle task delete
 */
async function deleteSelectedTask() {
  if (!selectedTaskId.value) return;
  if (!confirm(tr('confirmDeleteTask'))) return;

  try {
    await api.delete(`/tasks/${selectedTaskId.value}/`);
    toast.success(tr('taskDeleted'));
    await closeTaskSheet();
    await loadData();
  } catch (err) {
    handleActionError(err, 'operationFailed');
  }
}

/**
 * Handle task complete
 */
async function completeSelectedTask() {
  if (!selectedTaskId.value) return;

  try {
    await api.patch(`/tasks/${selectedTaskId.value}/`, { status: 'Completed' });
    toast.success(tr('taskCompletedMsg'));
    await closeTaskSheet();
    await loadData();
  } catch (err) {
    handleActionError(err, 'operationFailed');
  }
}

/**
 * Handle task reopen
 */
async function reopenSelectedTask() {
  if (!selectedTaskId.value) return;

  try {
    await api.patch(`/tasks/${selectedTaskId.value}/`, { status: 'New' });
    toast.success(tr('taskReopened'));
    await closeTaskSheet();
    await loadData();
  } catch (err) {
    handleActionError(err, 'operationFailed');
  }
}

/**
 * Convert task to form state for inline editing
 */
function taskToFormState(task: any): Record<string, any> {
  return {
    taskId: task.id,
    subject: task.subject || '',
    description: task.description || '',
    status: task.status || 'New',
    priority: task.priority || 'Medium',
    dueDate: task.dueDate ? task.dueDate.split('T')[0] : '',
    accountId: task.account?.id || '',
    accountName: task.account?.name || '',
    opportunityId: task.opportunity?.id || '',
    opportunityName: task.opportunity?.name || '',
    caseId: task.case_?.id || '',
    caseName: task.case_?.name || '',
    leadId: task.lead?.id || '',
    leadName: task.lead?.name || '',
    assignedTo: (task.assignedTo || []).map((a: any) => a.id),
    contacts: (task.contacts || []).map((c: any) => c.id),
    teams: (task.teams || []).map((t: any) => t.id),
    tags: (task.tags || []).map((t: any) => t.id)
  };
}

/**
 * NotionTable callback - handle inline row changes
 */
async function handleRowChange(row: any, field: string, value: any) {
  const currentState = taskToFormState(row);
  if (field === 'subject') currentState.subject = value;
  if (field === 'status') currentState.status = value;
  if (field === 'priority') currentState.priority = value;
  if (field === 'dueDate') currentState.dueDate = value;

  try {
    await api.patch(`/tasks/${row.id}/`, buildTaskBody(currentState));
    toast.success(tr('taskUpdated'));
    await loadData();
  } catch (err) {
    handleActionError(err, 'operationFailed');
  }
}

/**
 * NotionTable callback - handle row click to open sheet
 */
function handleRowClick(row: any) {
  openTaskSheet(row.id);
}

/**
 * Handle view mode change (sync with URL for kanban data loading)
 */
async function updateViewMode(mode: 'list' | 'kanban' | 'calendar') {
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
async function handleKanbanStatusChange(taskId: string, newStatus: string, _columnId: string) {
  try {
    await api.patch(`/tasks/${taskId}/move/`, { status: newStatus });
    toast.success(tr('taskMoved'));
    await loadData();
  } catch (err) {
    handleActionError(err, 'operationFailed');
  }
}

/**
 * Handle kanban card click (open drawer)
 * Kanban tasks have different field names than list tasks, so we handle both cases
 */
function handleKanbanCardClick(task: any) {
  // First try to find in the list data (has full details)
  const listTask = filteredTasks.value.find((t: any) => t.id === task.id);

  if (listTask) {
    // Use list data which has full details
    openTaskSheet(task.id);
  } else {
    // Use kanban task data directly (different field names)
    selectedTaskId.value = task.id;

    // Extract related entity info from kanban data
    const relatedEntity = task.related_entity;
    let accountId = '';
    let accountName = '';
    let leadId = '';
    let leadName = '';
    let opportunityId = '';
    let opportunityName = '';
    let caseId = '';
    let caseName = '';

    if (relatedEntity) {
      if (relatedEntity.type === 'account') {
        accountId = relatedEntity.id;
        accountName = relatedEntity.name;
      } else if (relatedEntity.type === 'lead') {
        leadId = relatedEntity.id;
        leadName = relatedEntity.name;
      } else if (relatedEntity.type === 'opportunity') {
        opportunityId = relatedEntity.id;
        opportunityName = relatedEntity.name;
      } else if (relatedEntity.type === 'case') {
        caseId = relatedEntity.id;
        caseName = relatedEntity.name;
      }
    }

    formState.value = {
      taskId: task.id,
      subject: task.title || '', // kanban uses 'title'
      description: '', // Not available in kanban card data
      status: task.status || 'New',
      priority: task.priority || 'Medium',
      dueDate: task.due_date ? task.due_date.split('T')[0] : '', // kanban uses 'due_date'
      accountId,
      accountName,
      opportunityId,
      opportunityName,
      caseId,
      caseName,
      leadId,
      leadName,
      assignedTo: (task.assigned_to || []).map((a: any) => a.id),
      contacts: [],
      teams: [],
      tags: []
    };
    sheetOpen.value = true;
  }
}

// ---------------------------------------------------------------------------
// Calendar state
// ---------------------------------------------------------------------------

const today = new Date();
const currentDate = ref<Date>(new Date(today));
const selectedDate = ref<string>(today.toISOString().slice(0, 10));

const calendarLocale = computed(() =>
  String(lang.value).toLowerCase().startsWith('zh') ? 'zh-CN' : 'en-US'
);

const monthNames = computed(() =>
  Array.from({ length: 12 }, (_, i) =>
    new Intl.DateTimeFormat(calendarLocale.value, { month: 'long' }).format(new Date(2026, i, 1))
  )
);

// 2024-01-07 was a Sunday, so this yields Sun..Sat in the active locale.
const weekDayNames = computed(() =>
  Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(calendarLocale.value, { weekday: 'short' }).format(new Date(2024, 0, 7 + i))
  )
);

// Calendar computed values
const calendarYear = computed(() => currentDate.value.getFullYear());
const calendarMonth = computed(() => currentDate.value.getMonth());
const monthStart = computed(() => new Date(calendarYear.value, calendarMonth.value, 1));
const monthEnd = computed(() => new Date(calendarYear.value, calendarMonth.value + 1, 0));
const startDay = computed(() => monthStart.value.getDay());
const daysInMonth = computed(() => monthEnd.value.getDate());

const calendar = computed<(Date | null)[]>(() => {
  const cal: (Date | null)[] = [];
  for (let i = 0; i < startDay.value; i++) cal.push(null);
  for (let d = 1; d <= daysInMonth.value; d++)
    cal.push(new Date(Date.UTC(calendarYear.value, calendarMonth.value, d)));
  while (cal.length % 7 !== 0) cal.push(null);
  return cal;
});

// Group filtered tasks by due date for calendar
const tasksByDate = computed<Record<string, any[]>>(() => {
  const grouped: Record<string, any[]> = {};
  for (const t of filteredTasks.value) {
    if (!t.dueDate) continue;
    const date = (typeof t.dueDate === 'string' ? t.dueDate : t.dueDate?.toISOString?.())?.slice(0, 10);
    if (!date) continue;
    if (!grouped[date]) grouped[date] = [];
    grouped[date].push(t);
  }
  return grouped;
});

const selectedTasks = computed<any[]>(() => tasksByDate.value[selectedDate.value] || []);

// Monthly stats for calendar
const monthlyTaskDates = computed(() =>
  Object.keys(tasksByDate.value).filter((dateStr) => {
    const taskDate = new Date(dateStr);
    return (
      taskDate.getFullYear() === calendarYear.value && taskDate.getMonth() === calendarMonth.value
    );
  })
);

const totalMonthlyTasks = computed(() =>
  monthlyTaskDates.value.reduce(
    (total, dateStr) => total + (tasksByDate.value[dateStr]?.length || 0),
    0
  )
);

/**
 * Format date to YYYY-MM-DD string
 */
function formatDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Check if date is today
 */
function isTodayDate(date: Date | null): boolean {
  return !!(date && formatDateString(date) === today.toISOString().slice(0, 10));
}

/**
 * Check if date has tasks
 */
function hasTasksOnDate(date: Date | null): boolean {
  return !!(date && tasksByDate.value[formatDateString(date)]?.length > 0);
}

/**
 * Select a day on the calendar
 */
function selectDay(date: Date | null) {
  if (date) {
    selectedDate.value = formatDateString(date);
  }
}

function previousMonth() {
  currentDate.value = new Date(calendarYear.value, calendarMonth.value - 1, 1);
}

function nextMonth() {
  currentDate.value = new Date(calendarYear.value, calendarMonth.value + 1, 1);
}

function goToToday() {
  currentDate.value = new Date(today);
  selectedDate.value = today.toISOString().slice(0, 10);
}

function formatTaskCreated(date: string) {
  return formatRelativeDate(date, lang.value);
}

// ---------------------------------------------------------------------------
// URL filters / pagination
// ---------------------------------------------------------------------------

/**
 * SelectFilter emits `string | string[]`; the tasks filter is single-select.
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
  ['search', 'status', 'priority', 'assigned_to', 'tags', 'due_date_gte', 'due_date_lte'].forEach(
    (key) => url.searchParams.delete(key)
  );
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
watch(() => tr('tasks'), (title) => setPageMeta(`${title} - openCRM`), { immediate: true });
</script>

<template>
  <PageHeader
    :title="tr('tasks')"
    :subtitle="`${tr('countOfTotal', { current: filteredTasks.length, total: tasks.length })} ${tr('tasks')}`"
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
              {{ tasks.length }}
            </span>
          </button>
          <button
            type="button"
            @click="statusChipFilter = 'active'"
            class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition-colors"
            :class="
              statusChipFilter === 'active'
                ? 'bg-[var(--task-due-today)] text-white'
                : 'bg-[var(--surface-sunken)] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)]'
            "
          >
            {{ tr('active') }}
            <span
              class="rounded-full px-1.5 py-0.5 text-xs"
              :class="
                statusChipFilter === 'active'
                  ? 'bg-black/20 text-white/90'
                  : 'bg-[var(--border-default)] text-[var(--text-tertiary)]'
              "
            >
              {{ activeTaskCount }}
            </span>
          </button>
          <button
            type="button"
            @click="statusChipFilter = 'completed'"
            class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition-colors"
            :class="
              statusChipFilter === 'completed'
                ? 'bg-[var(--task-completed)] text-white'
                : 'bg-[var(--surface-sunken)] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)]'
            "
          >
            {{ tr('completed') }}
            <span
              class="rounded-full px-1.5 py-0.5 text-xs"
              :class="
                statusChipFilter === 'completed'
                  ? 'bg-black/20 text-white/90'
                  : 'bg-[var(--border-default)] text-[var(--text-tertiary)]'
              "
            >
              {{ completedCount }}
            </span>
          </button>
        </div>

        <div class="bg-border mx-1 h-6 w-px"></div>

        <!-- View Toggle -->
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
          <Button
            :variant="viewMode === 'calendar' ? 'secondary' : 'ghost'"
            size="sm"
            class="h-8 px-3"
            @click="updateViewMode('calendar')"
          >
            <Calendar class="mr-1.5 h-4 w-4" />
            {{ tr('calendar') }}
          </Button>
        </div>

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

        <DropdownMenu v-if="viewMode === 'list'" part="root">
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

        <Button @click="addNewTask">
          <Plus class="mr-2 h-4 w-4" />
          {{ tr('newTask') }}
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
        :placeholder="tr('searchTasks')"
        :onchange="(value: string) => updateFilters({ ...filters, search: value })"
      />
      <SelectFilter
        :label="tr('priority')"
        :options="priorityFilterOptions"
        :model-value="filters.priority"
        :onchange="(value: string | string[]) => updateFilters({ ...filters, priority: selectValue(value) })"
      />
      <DateRangeFilter
        :label="tr('dueDate')"
        :start-date="filters.due_date_gte"
        :end-date="filters.due_date_lte"
        :onchange="
          (start: string, end: string) =>
            updateFilters({ ...filters, due_date_gte: start, due_date_lte: end })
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
        :data="filteredTasks"
        :columns="columns"
        v-model:visible-columns="visibleColumns"
        :on-row-change="handleRowChange"
        :on-row-click="handleRowClick"
      >
        <template #emptyState>
          <div class="flex flex-col items-center justify-center py-16 text-center">
            <div
              class="mb-4 flex size-16 items-center justify-center rounded-[var(--radius-xl)] bg-[var(--surface-sunken)]"
            >
              <CheckSquare class="size-8 text-[var(--text-tertiary)]" />
            </div>
            <h3 class="text-lg font-medium text-[var(--text-primary)]">{{ tr('noTasksFound') }}</h3>
            <p class="mt-1 text-sm text-[var(--text-secondary)]">{{ tr('tryAdjustingFilters') }}</p>
          </div>
        </template>
      </CrmTable>
    </template>
    <TaskKanban
      v-else-if="viewMode === 'kanban'"
      :data="kanbanData"
      :loading="false"
      :on-status-change="handleKanbanStatusChange"
      :on-card-click="handleKanbanCardClick"
    />
    <!-- Calendar View -->
    <div v-else class="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <!-- Calendar Section -->
      <div class="lg:col-span-2">
        <Card>
          <!-- Calendar Header -->
          <CardHeader class="bg-primary flex flex-row items-center justify-between space-y-0 rounded-t-lg p-4">
            <div class="flex items-center gap-4">
              <Button
                variant="ghost"
                size="icon"
                class="h-9 w-9 hover:bg-primary-foreground/10 text-primary-foreground"
                @click="previousMonth"
              >
                <ChevronLeft class="h-5 w-5" />
              </Button>
              <h2 class="text-xl font-semibold text-primary-foreground">
                {{ monthNames[calendarMonth] }}
                {{ calendarYear }}
              </h2>
              <Button
                variant="ghost"
                size="icon"
                class="h-9 w-9 hover:bg-primary-foreground/10 text-primary-foreground"
                @click="nextMonth"
              >
                <ChevronRight class="h-5 w-5" />
              </Button>
            </div>
            <Button
              variant="secondary"
              size="sm"
              class="text-primary-foreground bg-primary-foreground/10 hover:bg-primary-foreground/20"
              @click="goToToday"
            >
              {{ tr('today') }}
            </Button>
          </CardHeader>

          <CardContent class="p-0">
            <!-- Days of Week -->
            <div class="grid grid-cols-7 border-b bg-muted/50">
              <div
                v-for="day in weekDayNames"
                :key="day"
                class="border-r p-3 text-center text-sm font-medium text-muted-foreground last:border-r-0"
              >
                {{ day }}
              </div>
            </div>

            <!-- Calendar Grid -->
            <div class="grid grid-cols-7">
              <template v-for="(date, i) in calendar" :key="i">
                <button
                  v-if="date"
                  @click="selectDay(date)"
                  :class="
                    cn(
                      'relative h-16 border-r border-b p-2 transition-colors last:border-r-0 sm:h-20',
                      formatDateString(date) === selectedDate &&
                        'bg-primary text-primary-foreground hover:bg-primary/90',
                      isTodayDate(date) &&
                        formatDateString(date) !== selectedDate &&
                        'bg-primary/10 text-primary',
                      !isTodayDate(date) &&
                        formatDateString(date) !== selectedDate &&
                        'text-foreground'
                    )
                  "
                >
                  <div class="text-sm font-medium">{{ date.getDate() }}</div>
                  <template v-if="hasTasksOnDate(date)">
                    <div
                      :class="
                        cn(
                          'absolute bottom-1 right-1 h-2 w-2 rounded-full',
                          formatDateString(date) === selectedDate
                            ? 'bg-primary-foreground'
                            : 'bg-primary'
                        )
                      "
                    ></div>
                    <div
                      :class="
                        cn(
                          'absolute bottom-1 left-1 text-xs font-medium',
                          formatDateString(date) === selectedDate
                            ? 'text-primary-foreground'
                            : 'text-primary'
                        )
                      "
                    >
                      {{ tasksByDate[formatDateString(date)].length }}
                    </div>
                  </template>
                </button>
                <div v-else class="h-16 border-r border-b bg-muted/30 sm:h-20"></div>
              </template>
            </div>
          </CardContent>
        </Card>
      </div>

      <!-- Tasks for Selected Date -->
      <div class="lg:col-span-1">
        <Card class="h-fit">
          <CardHeader class="border-b pb-4">
            <CardTitle class="text-base">
              {{
                tr('tasksFor', {
                  date: new Date(selectedDate + 'T00:00:00').toLocaleDateString(calendarLocale, {
                    weekday: 'long',
                    month: 'long',
                    day: 'numeric'
                  })
                })
              }}
            </CardTitle>
            <p class="text-sm text-muted-foreground">
              {{
                selectedTasks.length === 1
                  ? tr('taskCountOne')
                  : tr('taskCountMany', { count: selectedTasks.length })
              }}
            </p>
          </CardHeader>

          <CardContent class="p-4">
            <div v-if="selectedTasks.length > 0" class="space-y-3">
              <button
                v-for="task in selectedTasks"
                :key="task.id"
                type="button"
                class="block w-full rounded-lg border p-3 text-left transition-colors hover:bg-muted bg-muted/50"
                @click="openTaskSheet(task.id)"
              >
                <div class="mb-2 flex items-start justify-between gap-2">
                  <h4 class="line-clamp-2 flex-1 font-medium text-foreground">{{ task.subject }}</h4>
                  <CheckCircle2 v-if="task.status === 'Completed'" class="h-4 w-4 flex-shrink-0 text-muted-foreground" />
                  <Circle v-else class="h-4 w-4 flex-shrink-0 text-muted-foreground" />
                </div>

                <p v-if="task.description" class="mb-3 line-clamp-2 text-sm text-muted-foreground">
                  {{ task.description }}
                </p>

                <div class="flex flex-wrap items-center gap-2">
                  <span
                    v-if="task.priority"
                    class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium"
                    :class="getOptionStyle(task.priority, priorityOptions)"
                  >
                    <Flag class="h-3 w-3" />
                    {{ getOptionLabel(task.priority, priorityOptions, tr) }}
                  </span>
                  <span
                    class="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium"
                    :class="getOptionStyle(task.status, statusOptions)"
                  >
                    {{ getOptionLabel(task.status, statusOptions, tr) }}
                  </span>
                </div>
              </button>
            </div>
            <div v-else class="py-12 text-center">
              <Calendar class="mx-auto mb-4 h-12 w-12 text-muted-foreground/50" />
              <p class="text-sm text-muted-foreground">{{ tr('noTasksScheduled') }}</p>
              <Button variant="outline" size="sm" class="mt-4" @click="addNewTask">
                <Plus class="mr-2 h-4 w-4" />
                {{ tr('addTask') }}
              </Button>
            </div>
          </CardContent>
        </Card>

        <!-- Monthly Stats -->
        <Card class="mt-4">
          <CardHeader class="pb-2">
            <CardTitle class="text-base">{{ tr('thisMonth') }}</CardTitle>
          </CardHeader>
          <CardContent class="space-y-2">
            <div class="flex items-center justify-between">
              <span class="text-sm text-muted-foreground">{{ tr('totalTasks') }}</span>
              <span class="font-medium text-foreground">{{ totalMonthlyTasks }}</span>
            </div>
            <div class="flex items-center justify-between">
              <span class="text-sm text-muted-foreground">{{ tr('daysWithTasks') }}</span>
              <span class="font-medium text-foreground">{{ monthlyTaskDates.length }}</span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>

    <!-- Pagination -->
    <Pagination
      :page="pagination.page"
      :limit="pagination.limit"
      :total="pagination.total"
      :on-page-change="handlePageChange"
      :on-limit-change="handleLimitChange"
    />
  </div>

  <!-- Task Detail Drawer -->
  <CrmDrawer
    v-model:open="sheetOpen"
    class="w-[1200px] sm:max-w-[1200px]"
    :on-open-change="handleDrawerChange"
    :data="drawerFormData"
    :columns="drawerColumns"
    title-key="subject"
    :title-placeholder="tr('task')"
    :header-label="isCreateMode ? 'new_task' : 'task'"
    :mode="isCreateMode ? 'create' : 'view'"
    :loading="isSubmitting"
    :on-field-change="handleDrawerFieldChange"
    :on-delete="deleteSelectedTask"
    :on-close="closeTaskSheet"
  >
    <template #activitySection>
      <div v-if="selectedTask && !isCreateMode">
        <!-- Task metadata (only for existing tasks) -->
        <div class="space-y-2 text-sm">
          <div class="mb-3 text-[13px] font-medium text-[var(--text-tertiary)]">{{ tr('details') }}</div>
          <div v-if="selectedTask.createdBy" class="flex items-center gap-2 text-[var(--text-secondary)]">
            <User class="size-3.5" />
            <span>{{ tr('created_by') }} {{ selectedTask.createdBy.name }}</span>
          </div>
          <div v-if="selectedTask.createdAt" class="flex items-center gap-2 text-[var(--text-secondary)]">
            <Clock class="size-3.5" />
            <span>{{ tr('created') }} {{ formatTaskCreated(selectedTask.createdAt) }}</span>
          </div>
        </div>

        <!-- Comments Section -->
        <div class="mt-6 border-t border-[var(--border-default)] pt-4">
          <CommentSection
            :entity-id="selectedTask.id"
            entity-type="tasks"
            :initial-comments="selectedTask.comments || []"
            :current-user-email="currentUser?.email"
            :is-admin="currentUser?.organizations?.some((o: any) => o.role === 'ADMIN')"
          />
        </div>
      </div>
    </template>

    <template #footerActions>
      <template v-if="isCreateMode">
        <Button variant="outline" size="sm" @click="closeTaskSheet">{{ tr('cancel') }}</Button>
        <Button size="sm" @click="handleDrawerSave">{{ tr('create_task') }}</Button>
      </template>
      <template v-else-if="selectedTask">
        <Button variant="outline" size="sm" @click="closeTaskSheet">{{ tr('cancel') }}</Button>
        <Button v-if="isCompleted" variant="outline" size="sm" @click="reopenSelectedTask">
          <RotateCcw class="mr-2 h-4 w-4" />
          {{ tr('reopen') }}
        </Button>
        <Button v-else variant="outline" size="sm" @click="completeSelectedTask">
          <CheckCircle2 class="mr-2 h-4 w-4" />
          {{ tr('complete') }}
        </Button>
        <Button size="sm" @click="handleDrawerUpdate">{{ tr('save') }}</Button>
      </template>
    </template>
  </CrmDrawer>

  <!-- 自动刷新组件 -->
  <AutoRefresh :interval="3000" :enabled="!sheetOpen" @refresh="onAutoRefresh" />
</template>
