<script setup lang="ts">
/**
 * Leads list —— Vue port of
 * `frontend/src/routes/(app)/leads/+page.svelte` + `+page.server.js`.
 *
 * The legacy SvelteKit `load()` ran on the server; here the same endpoints and
 * the same transforms run client-side in `loadData()`. Form actions are
 * replaced by direct `api` calls with the same payloads/toasts as the legacy
 * `use:enhance` handlers.
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { toast } from 'vue-sonner';
import {
  Plus,
  Phone,
  Mail,
  Building2,
  User,
  Calendar,
  Eye,
  Star,
  Globe,
  Briefcase,
  Linkedin,
  Target,
  DollarSign,
  Percent,
  MapPin,
  FileText,
  Users,
  UserPlus,
  Tag,
  MessageSquare,
  Loader2,
  ArrowRightCircle,
  Banknote,
  Filter,
  Sparkles,
  X
} from 'lucide-vue-next';
import {
  FilterBar,
  SearchInput,
  SelectFilter,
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
import ViewToggle from '@/components/ui/view-toggle/ViewToggle.vue';
import { LeadKanban } from '@/components/ui/lead-kanban';
import AutoRefresh from '@/components/common/AutoRefresh.vue';
import NanobotFrame from '@/components/common/NanobotFrame.vue';
import api, { normalizeError } from '@/api';
import { createLoadLifecycle, getOptionData, isRequestCancelled } from '@/api/request-lifecycle';
import {
  leadStatusOptions,
  leadRatingOptions,
  getOptionStyle,
  getOptionLabel,
  getOptionBgColor
} from '@/lib/table-helpers';
import { INDUSTRIES, COUNTRIES, getIndustryLabelKey } from '@/lib/constants/lead-choices';
import { CURRENCY_CODES } from '@/lib/constants/filters';
import { formatRelativeDate, formatDate, getNameInitials } from '@/lib/formatting';
import { findInvalidContactFields } from '@/lib/validation';
import { createLoadTracker } from '@/lib/loading';
import { t, lang, useI18n } from '@/lib/i18n';
import { setPageMeta } from '@/lib/utils';
import { LS } from '@/lib/storage-keys';
import { KNOWN_FIXES } from '@/lib/known-fixes';
import { isAdminToken } from '@/lib/jwt';
import { orgSettings } from '@/stores/org';
import { useAuthStore } from '@/stores/auth';

const i18n = useI18n();
const tr = i18n.t;
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();

// In-page AI assistant panel (nanobot WebUI rendered beside the list)
const aiPanelOpen = ref(false);

// Column visibility configuration
const STORAGE_KEY = 'leads-column-config';

const columns = computed<any[]>(() => [
  {
    key: 'title',
    label: tr('title'),
    type: 'text',
    width: 'w-[200px]',
    canHide: false,
    emptyText: tr('untitled')
  },
  {
    key: 'name',
    label: tr('name'),
    type: 'text',
    width: 'w-[180px]',
    editable: false,
    canHide: true,
    getValue: (row: any) => `${row.firstName || ''} ${row.lastName || ''}`.trim(),
    emptyText: ''
  },
  {
    key: 'company',
    label: tr('company'),
    type: 'relation',
    width: 'w-40',
    relationIcon: 'building',
    getValue: (row: any) => (typeof row.company === 'object' ? row.company?.name : row.company),
    emptyText: ''
  },
  {
    key: 'email',
    label: tr('email'),
    type: 'email',
    width: 'w-52',
    emptyText: ''
  },
  {
    key: 'status',
    label: tr('status'),
    type: 'select',
    width: 'w-36',
    options: leadStatusOptions
  },
  {
    key: 'rating',
    label: tr('rating'),
    type: 'select',
    width: 'w-28',
    options: leadRatingOptions
  },
  {
    key: 'createdAt',
    label: tr('created'),
    type: 'date',
    width: 'w-36',
    editable: false
  },
  // Hidden by default
  {
    key: 'phone',
    label: tr('phone'),
    type: 'text',
    width: 'w-36',
    canHide: true,
    emptyText: ''
  },
  {
    key: 'jobTitle',
    label: tr('job_title'),
    type: 'text',
    width: 'w-36',
    canHide: true,
    emptyText: ''
  },
  {
    key: 'leadSource',
    label: tr('source'),
    type: 'select',
    width: 'w-28',
    canHide: true
  },
  {
    key: 'industry',
    label: tr('industry'),
    type: 'select',
    width: 'w-32',
    canHide: true,
    options: INDUSTRIES.map((i) => ({
      ...i,
      label: tr(getIndustryLabelKey(i.value)) || i.label,
      color: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
    }))
  },
  {
    key: 'owner',
    label: tr('assigned_to'),
    type: 'relation',
    width: 'w-36',
    canHide: true,
    relationIcon: 'user',
    getValue: (row: any) => row.owner?.name || '',
    emptyText: ''
  }
]);

// Default visible columns (7 columns: Title, Name, Company, Email, Status, Rating, Created)
const DEFAULT_VISIBLE_COLUMNS = [
  'title',
  'name',
  'company',
  'email',
  'status',
  'rating',
  'createdAt'
];
const visibleColumns = ref<string[]>([...DEFAULT_VISIBLE_COLUMNS]);

// Source options for leads - using design system tokens
const sourceOptions = computed<any[]>(() => [
  {
    value: 'call',
    label: tr('sourceCall'),
    color: 'bg-[var(--activity-call)]/10 text-[var(--activity-call)] dark:bg-[var(--activity-call)]/15'
  },
  {
    value: 'email',
    label: tr('sourceEmail'),
    color: 'bg-[var(--activity-email)]/10 text-[var(--activity-email)] dark:bg-[var(--activity-email)]/15'
  },
  {
    value: 'existing customer',
    label: tr('sourceExistingCustomer'),
    color: 'bg-[var(--color-success-light)] text-[var(--color-success-default)] dark:bg-[var(--color-success-default)]/15'
  },
  {
    value: 'partner',
    label: tr('sourcePartner'),
    color: 'bg-[var(--color-primary-light)] text-[var(--color-primary-default)] dark:bg-[var(--color-primary-default)]/15'
  },
  {
    value: 'public relations',
    label: tr('sourcePublicRelations'),
    color: 'bg-[var(--activity-meeting)]/10 text-[var(--activity-meeting)] dark:bg-[var(--activity-meeting)]/15'
  },
  {
    value: 'campaign',
    label: tr('sourceCampaign'),
    color: 'bg-[var(--stage-qualified)]/10 text-[var(--stage-qualified)] dark:bg-[var(--stage-qualified)]/15'
  },
  {
    value: 'website form',
    label: tr('sourceWebsiteForm'),
    color: 'bg-[var(--color-primary-light)] text-[var(--color-primary-default)] dark:bg-[var(--color-primary-default)]/15'
  },
  {
    value: 'other',
    label: tr('sourceOther'),
    color: 'bg-[var(--surface-sunken)] text-[var(--text-secondary)] dark:bg-[var(--surface-sunken)]'
  }
]);

// CrmDrawer renders `option.label` directly, so give it translated labels.
// CrmTable uses `labelKey` instead and translates on its own.
const drawerStatusOptions = computed(() =>
  leadStatusOptions.map((o) => ({ ...o, label: o.labelKey ? tr(o.labelKey) : o.label }))
);
const drawerRatingOptions = computed(() =>
  leadRatingOptions.map((o) => ({ ...o, label: o.labelKey ? tr(o.labelKey) : o.label }))
);

// Salutation options - using design system tokens
const salutationOptions = [
  {
    value: 'Mr',
    label: 'Mr',
    color: 'bg-[var(--surface-sunken)] text-[var(--text-secondary)]'
  },
  {
    value: 'Mrs',
    label: 'Mrs',
    color: 'bg-[var(--surface-sunken)] text-[var(--text-secondary)]'
  },
  {
    value: 'Ms',
    label: 'Ms',
    color: 'bg-[var(--surface-sunken)] text-[var(--text-secondary)]'
  },
  {
    value: 'Dr',
    label: 'Dr',
    color: 'bg-[var(--surface-sunken)] text-[var(--text-secondary)]'
  },
  {
    value: 'Prof',
    label: 'Prof',
    color: 'bg-[var(--surface-sunken)] text-[var(--text-secondary)]'
  }
];

// Currency options for select - using design system tokens
const currencyOptions = CURRENCY_CODES.filter((c) => c.value).map((c) => ({
  value: c.value,
  label: c.label,
  color: 'bg-[var(--surface-sunken)] text-[var(--text-secondary)]'
}));

// Full drawer columns for NotionDrawer (all lead fields)
// Using computed so currency symbol updates with org settings
const drawerColumns = computed<any[]>(() => [
  // Contact Information
  {
    key: 'salutation',
    label: tr('salutation'),
    type: 'select',
    icon: User,
    options: salutationOptions
  },
  {
    key: 'firstName',
    label: tr('first_name'),
    type: 'text',
    icon: User,
    placeholder: tr('addField', { field: tr('first_name') }),
    essential: true
  },
  {
    key: 'lastName',
    label: tr('last_name'),
    type: 'text',
    icon: User,
    placeholder: tr('addField', { field: tr('last_name') }),
    essential: true
  },
  {
    key: 'email',
    label: tr('email'),
    type: 'email',
    icon: Mail,
    placeholder: tr('addField', { field: tr('email') }),
    essential: true
  },
  {
    key: 'phone',
    label: tr('phone'),
    type: 'text',
    icon: Phone,
    placeholder: tr('addField', { field: tr('phone') }),
    essential: true
  },
  {
    key: 'jobTitle',
    label: tr('job_title'),
    type: 'text',
    icon: Briefcase,
    placeholder: tr('addField', { field: tr('job_title') })
  },
  {
    key: 'company',
    label: tr('company'),
    type: 'text',
    icon: Building2,
    getValue: (row: any) =>
      typeof row.company === 'object' ? row.company?.name : row.company,
    placeholder: tr('addField', { field: tr('company') }),
    essential: true
  },
  {
    key: 'website',
    label: tr('website'),
    type: 'text',
    icon: Globe,
    placeholder: tr('addField', { field: tr('website') })
  },
  {
    key: 'linkedinUrl',
    label: tr('linkedIn'),
    type: 'text',
    icon: Linkedin,
    placeholder: tr('addField', { field: tr('linkedIn') })
  },
  // Lead Details
  {
    key: 'status',
    label: tr('status'),
    type: 'select',
    icon: Briefcase,
    options: drawerStatusOptions.value,
    essential: true
  },
  {
    key: 'rating',
    label: tr('rating'),
    type: 'select',
    icon: Star,
    options: drawerRatingOptions.value
  },
  // Metadata
  {
    key: 'createdAt',
    label: tr('created'),
    type: 'date',
    icon: Calendar,
    editable: false,
    hideOnCreate: true
  },
  {
    key: 'leadSource',
    label: tr('source'),
    type: 'select',
    icon: Target,
    options: sourceOptions.value
  },
  {
    key: 'industry',
    label: tr('industry'),
    type: 'select',
    icon: Building2,
    options: INDUSTRIES.map((i) => ({
      ...i,
      label: tr(getIndustryLabelKey(i.value)) || i.label,
      color: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
    })),
    emptyText: tr('selectIndustry')
  },
  // Deal Information
  {
    key: 'opportunityAmount',
    label: tr('deal_value'),
    type: 'number',
    icon: DollarSign,
    placeholder: '0',
    essential: true
  },
  {
    key: 'currency',
    label: tr('currency'),
    type: 'select',
    icon: Banknote,
    options: currencyOptions,
    placeholder: tr('selectCurrency'),
    essential: true
  },
  {
    key: 'probability',
    label: tr('probability'),
    type: 'number',
    icon: Percent,
    placeholder: '0-100'
  },
  {
    key: 'closeDate',
    label: tr('closeDate'),
    type: 'date',
    icon: Calendar,
    placeholder: tr('pickADate'),
    hideOnCreate: true
  },
  // Activity
  {
    key: 'lastContacted',
    label: tr('lastContact'),
    type: 'date',
    icon: Calendar,
    placeholder: tr('pickADate'),
    hideOnCreate: true
  },
  {
    key: 'nextFollowUp',
    label: tr('followUp'),
    type: 'date',
    icon: Calendar,
    placeholder: tr('pickADate')
  },
  // Address
  {
    key: 'addressLine',
    label: tr('address'),
    type: 'text',
    icon: MapPin,
    placeholder: tr('street_address')
  },
  {
    key: 'city',
    label: tr('city'),
    type: 'text',
    icon: MapPin,
    placeholder: tr('city')
  },
  {
    key: 'state',
    label: tr('state'),
    type: 'text',
    icon: MapPin,
    placeholder: tr('state')
  },
  {
    key: 'postcode',
    label: tr('postal_code'),
    type: 'text',
    icon: MapPin,
    placeholder: tr('postal_code')
  },
  {
    key: 'country',
    label: tr('country'),
    type: 'select',
    icon: Globe,
    options: COUNTRIES.map((c) => ({
      ...c,
      color: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
    })),
    emptyText: tr('selectCountry'),
    essential: true
  },
  // Notes
  {
    key: 'description',
    label: tr('notes'),
    type: 'textarea',
    icon: FileText,
    placeholder: tr('addField', { field: tr('notes') })
  },
  // Assignment (multi-select fields - options populated dynamically)
  {
    key: 'assignedTo',
    label: tr('assigned_to'),
    type: 'multiselect',
    icon: Users,
    options: []
  },
  {
    key: 'teams',
    label: tr('teams'),
    type: 'multiselect',
    icon: Users,
    options: []
  },
  {
    key: 'contacts',
    label: tr('contacts'),
    type: 'multiselect',
    icon: UserPlus,
    options: []
  },
  {
    key: 'tags',
    label: tr('tags'),
    type: 'multiselect',
    icon: Tag,
    options: []
  }
]);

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
onBeforeUnmount(() => loadLifecycle.cancel());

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

const FILTER_OPTIONS = {
  statuses: [
    { value: 'ASSIGNED', label: 'Assigned', labelKey: 'statusAssigned' },
    { value: 'IN_PROCESS', label: 'In Process', labelKey: 'statusInProcess' },
    { value: 'CONVERTED', label: 'Converted', labelKey: 'statusConverted' },
    { value: 'RECYCLED', label: 'Recycled', labelKey: 'statusRecycled' },
    { value: 'CLOSED', label: 'Closed', labelKey: 'statusClosed' }
  ],
  sources: [
    { value: 'call', label: 'Call', labelKey: 'sourceCall' },
    { value: 'email', label: 'Email', labelKey: 'sourceEmail' },
    { value: 'existing customer', label: 'Existing Customer', labelKey: 'sourceExistingCustomer' },
    { value: 'partner', label: 'Partner', labelKey: 'sourcePartner' },
    { value: 'public relations', label: 'Public Relations', labelKey: 'sourcePublicRelations' },
    { value: 'campaign', label: 'Campaign', labelKey: 'sourceCampaign' },
    { value: 'website form', label: 'Website Form', labelKey: 'sourceWebsiteForm' },
    { value: 'other', label: 'Other', labelKey: 'sourceOther' }
  ],
  ratings: [
    { value: 'A', label: 'A - High Value', labelKey: 'ratingA' },
    { value: 'B', label: 'B - Potential', labelKey: 'ratingB' },
    { value: 'C', label: 'C - Watching', labelKey: 'ratingC' },
    { value: 'D', label: 'D - Low Value', labelKey: 'ratingD' }
  ]
};

const data = ref<Record<string, any>>({
  leads: [],
  tags: [],
  pagination: { page: 1, limit: 10, total: 0, totalPages: 0 },
  filters: {
    search: '',
    status: '',
    source: '',
    rating: '',
    assigned_to: [],
    tags: [],
    created_at_gte: '',
    created_at_lte: ''
  },
  viewMode: 'table',
  isAdmin: false,
  kanbanData: null,
  filterOptions: FILTER_OPTIONS,
  formOptions: { users: [], teams: [], contacts: [] }
});

/**
 * 数据尚未到达时不要渲染空状态：旧版是 SSR，首屏直接带数据，
 * 而 SPA 会先渲染一帧“空列表”，再被真实数据替换 —— 这一帧的差异
 * 会被视觉对拍捕捉到。加载期间保持表格区为空即可。
 */
const isLoading = ref(true);
const loadTracker = createLoadTracker();
const loadLifecycle = createLoadLifecycle();

function getCurrentUser(): any {
  try {
    return JSON.parse(localStorage.getItem(LS.USER) || 'null');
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

/** Transform Django leads to match Prisma structure - optimized (server.js). */
function transformLeads(response: any): any[] {
  let leads: any[] = [];
  if (response?.open_leads && response.open_leads.open_leads) {
    leads = response.open_leads.open_leads || [];
  } else if (response?.results) {
    leads = response.results;
  } else if (Array.isArray(response)) {
    leads = response;
  }

  const transformedLeads: any[] = [];
  for (const lead of leads) {
    const leadStatus = lead.status;
    const statusValue = leadStatus ? leadStatus.toUpperCase().replace(/ /g, '_') : 'ASSIGNED';

    transformedLeads.push({
      id: lead.id,
      // Core Information
      firstName: lead.first_name,
      lastName: lead.last_name,
      title: lead.title,
      salutation: lead.salutation,
      jobTitle: lead.job_title,
      company: lead.company_name,
      email: lead.email,
      phone: lead.phone,
      website: lead.website,
      linkedinUrl: lead.linkedin_url,

      // Sales Pipeline
      status: statusValue,
      leadSource: lead.source,
      industry: lead.industry,
      rating: lead.rating,
      opportunityAmount: lead.opportunity_amount,
      currency: lead.currency || null,
      probability: lead.probability,
      closeDate: lead.close_date,

      // Address
      addressLine: lead.address_line,
      city: lead.city,
      state: lead.state,
      postcode: lead.postcode,
      country: lead.country,

      // Activity Tracking
      lastContacted: lead.last_contacted,
      nextFollowUp: lead.next_follow_up,
      description: lead.description,

      // System
      isConverted: leadStatus === 'converted',
      isActive: lead.is_active,
      createdAt: lead.created_at,
      updatedAt: lead.updated_at || lead.created_at,

      // Assignment - Owner info
      owner:
        lead.assigned_to && lead.assigned_to.length > 0
          ? {
              id: lead.assigned_to[0].id,
              name:
                lead.assigned_to[0].user?.email ||
                lead.assigned_to[0].user_details?.email ||
                'Unknown',
              email: lead.assigned_to[0].user?.email || lead.assigned_to[0].user_details?.email
            }
          : lead.created_by
            ? {
                id: lead.created_by.id,
                name: lead.created_by.email,
                email: lead.created_by.email
              }
            : null,

      // Assignment arrays (IDs for form editing)
      assignedTo: lead.assigned_to ? lead.assigned_to.map((u: any) => u.id) : [],
      teams: lead.teams ? lead.teams.map((t: any) => t.id) : [],

      // Related data
      contacts: lead.contacts ? lead.contacts.map((c: any) => c.id) : [],
      tags: lead.tags ? lead.tags.map((tag: any) => tag.id) : [],
      comments: lead.lead_comments || [],
      attachments: lead.lead_attachment || []
    });
  }
  return transformedLeads;
}

/** Port of `getLead` action's transform (kanban card click). */
function transformLeadDetail(lead: any): any {
  let statusValue = 'ASSIGNED';
  if (lead.status) {
    if (typeof lead.status === 'string') {
      statusValue = lead.status.toUpperCase().replace(/ /g, '_');
    } else if (typeof lead.status === 'object' && lead.status.value) {
      statusValue = String(lead.status.value).toUpperCase().replace(/ /g, '_');
    } else if (typeof lead.status === 'object' && lead.status.name) {
      statusValue = String(lead.status.name).toUpperCase().replace(/ /g, '_');
    }
  }

  return {
    id: lead.id,
    firstName: lead.first_name,
    lastName: lead.last_name,
    title: lead.title,
    salutation: lead.salutation,
    jobTitle: lead.job_title,
    company: lead.company_name,
    email: lead.email,
    phone: lead.phone,
    website: lead.website,
    linkedinUrl: lead.linkedin_url,
    status: statusValue,
    leadSource: lead.source,
    industry: lead.industry,
    rating: lead.rating,
    opportunityAmount: lead.opportunity_amount,
    currency: lead.currency || null,
    probability: lead.probability,
    closeDate: lead.close_date,
    addressLine: lead.address_line,
    city: lead.city,
    state: lead.state,
    postcode: lead.postcode,
    country: lead.country,
    lastContacted: lead.last_contacted,
    nextFollowUp: lead.next_follow_up,
    description: lead.description,
    isConverted: statusValue === 'CONVERTED',
    isActive: lead.is_active,
    createdAt: lead.created_at,
    updatedAt: lead.updated_at || lead.created_at,
    owner:
      lead.assigned_to && lead.assigned_to.length > 0
        ? {
            id: lead.assigned_to[0].id,
            name:
              lead.assigned_to[0].user?.email ||
              lead.assigned_to[0].user_details?.email ||
              'Unknown',
            email: lead.assigned_to[0].user?.email || lead.assigned_to[0].user_details?.email
          }
        : null,
    assignedTo: (lead.assigned_to || []).map((u: any) => u.id),
    teams: (lead.teams || []).map((team: any) => team.id),
    contacts: (lead.contacts || []).map((c: any) => c.id),
    tags: (lead.tags || []).map((tag: any) => tag.id),
    comments: lead.lead_comments || [],
    attachments: lead.lead_attachment || []
  };
}

let lastLoadedPath = '';

async function loadData(options: { background?: boolean } = {}) {
  // 只有「首次」加载才把 document 标记为 loading。AutoRefresh（旧版的
  // invalidateAll）在后台刷新时保留旧数据，不会清空表格：旧数据一直留在
  // 屏幕上，直到新数据到达。若每次轮询都标记 loading，表格每 3 秒闪一次
  // 空白，页面也永远达不到稳定状态（视觉对拍会一直等不到 settle）。
  //
  // 自动刷新不中止在途请求：上一轮没结束就跳过本次刷新，避免慢接口被
  // 反复取消；只有用户触发的刷新才中止旧请求。
  if (options.background && loadLifecycle.isBusy()) return;
  const attempt = loadLifecycle.begin({ supersede: !options.background });
  loadTracker.begin();
  lastLoadedPath = route.fullPath;
  const viewMode = queryValue(route.query.viewMode) || 'table';
  const page = parseInt(queryValue(route.query.page) || '1');
  const limit = parseInt(queryValue(route.query.limit) || '10');

  // Public/private pool filter (only accepted values are forwarded)
  const poolParam = queryValue(route.query.pool);
  const pool = ['public', 'private', 'all'].includes(poolParam) ? poolParam : '';

  // Parse filter params from URL
  const filters = {
    search: queryValue(route.query.search),
    status: queryValue(route.query.status),
    source: queryValue(route.query.source),
    rating: queryValue(route.query.rating),
    assigned_to: queryValues(route.query.assigned_to),
    tags: queryValues(route.query.tags),
    created_at_gte: queryValue(route.query.created_at_gte),
    created_at_lte: queryValue(route.query.created_at_lte)
  };

  // Build query params for API
  const queryParams = new URLSearchParams();
  queryParams.append('limit', limit.toString());
  queryParams.append('offset', ((page - 1) * limit).toString());
  if (pool) queryParams.append('pool', pool);
  if (filters.search) queryParams.append('search', filters.search);
  if (filters.status) queryParams.append('status', filters.status.toLowerCase().replace(/_/g, ' '));
  if (filters.source) queryParams.append('source', filters.source.toLowerCase());
  if (filters.rating) queryParams.append('rating', filters.rating);
  filters.assigned_to.forEach((id) => queryParams.append('assigned_to', id));
  filters.tags.forEach((id) => queryParams.append('tags', id));
  if (filters.created_at_gte) queryParams.append('created_at__gte', filters.created_at_gte);
  if (filters.created_at_lte) queryParams.append('created_at__lte', filters.created_at_lte);

  try {
    // Build kanban query params (without pagination for kanban view)
    const kanbanQueryParams = new URLSearchParams();
    if (filters.search) kanbanQueryParams.append('search', filters.search);
    if (filters.source) kanbanQueryParams.append('source', filters.source.toLowerCase());
    if (filters.rating) kanbanQueryParams.append('rating', filters.rating);
    filters.assigned_to.forEach((id) => kanbanQueryParams.append('assigned_to', id));
    if (filters.created_at_gte) kanbanQueryParams.append('created_at__gte', filters.created_at_gte);
    if (filters.created_at_lte) kanbanQueryParams.append('created_at__lte', filters.created_at_lte);

    const queryString = queryParams.toString();
    const kanbanQueryString = kanbanQueryParams.toString();

    const [response, tagsResponse, kanbanResponse, teamUsersRes, optionsRes] =
      await Promise.all([
        api.get(`/leads/${queryString ? `?${queryString}` : ''}`, { signal: attempt.signal }),
        getOptionData('/tags/', { signal: attempt.signal, fallback: { tags: [] } }) as Promise<any>,
        viewMode === 'kanban'
          ? api
              .get(`/leads/kanban/${kanbanQueryString ? `?${kanbanQueryString}` : ''}`, {
                signal: attempt.signal
              })
              .catch(() => null)
          : Promise.resolve(null),
        getOptionData('/users/get-teams-and-users/', {
          signal: attempt.signal,
          fallback: { profiles: [], teams: [] }
        }) as Promise<any>,
        getOptionData('/options/?entities=contacts', {
          signal: attempt.signal,
          fallback: { contacts: [] }
        }) as Promise<any>
      ]);

    const anyResponse: any = response;
    const transformedLeads = transformLeads(anyResponse);
    const total = anyResponse?.open_leads?.leads_count || anyResponse?.count || transformedLeads.length;

    // Extract tags from response - optimized
    const tags: any[] = [];
    const tagsData = (tagsResponse as any)?.tags || [];
    for (const tag of tagsData) {
      tags.push({
        id: tag.id,
        name: tag.name,
        color: tag.color || 'blue'
      });
    }

    // Extract form options from responses
    const users = (teamUsersRes as any)?.profiles || (teamUsersRes as any)?.active_users?.active_users || [];
    const teams = (teamUsersRes as any)?.teams || [];
    const contacts = (optionsRes as any)?.contacts || [];

    const formUsers: any[] = [];
    for (const user of users) {
      const email = user.user_details?.email || user.email || 'Unknown';
      formUsers.push({
        id: user.id,
        email,
        name: email
      });
    }

    const formTeams: any[] = [];
    for (const team of teams) {
      formTeams.push({
        id: team.id,
        name: team.name
      });
    }

    const formContacts: any[] = [];
    for (const contact of contacts) {
      formContacts.push({
        id: contact.id,
        name: `${contact.first_name || ''} ${contact.last_name || ''}`.trim() || contact.email,
        email: contact.email
      });
    }

    if (!attempt.isCurrent()) {
      loadTracker.end(false);
      return;
    }

    data.value = {
      leads: transformedLeads,
      tags,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1
      },
      filters,
      viewMode,
      isAdmin: isAdminToken(auth.accessToken),
      kanbanData: kanbanResponse,
      filterOptions: FILTER_OPTIONS,
      formOptions: {
        users: formUsers,
        teams: formTeams,
        contacts: formContacts
      }
    };
    isLoading.value = false;
    loadTracker.end(true);
  } catch (err) {
    if (!attempt.isCurrent() || isRequestCancelled(err)) {
      loadTracker.end(false);
      return;
    }
    console.error('Error fetching leads from API:', err);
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

// Computed values
const leads = computed<any[]>(() => data.value.leads || []);
const pagination = computed<any>(() => data.value.pagination || { page: 1, limit: 10, total: 0, totalPages: 0 });
const viewMode = computed<'table' | 'kanban'>(() => (data.value.viewMode === 'kanban' ? 'kanban' : 'table'));
const kanbanData = computed<any>(() => data.value.kanbanData || null);
// 旧版的服务端 load 用 `locals.profile?.role === 'ADMIN'` 判定管理员，而
// `locals.profile.role` 来自 access JWT 的 role claim
// （frontend/src/hooks.server.js）。SPA 没有服务端 hook，所以读同一个 claim ——
// 不能读 localStorage 的 `user` 对象：它的字段结构依赖登录接口的响应，
// 在只注入 token 的场景下根本不存在，管理员会被误判成普通用户。
const isAdmin = computed(() => isAdminToken(auth.accessToken));

// Total lead count - use kanban data when in kanban mode for accurate count
const totalLeadCount = computed(() =>
  viewMode.value === 'kanban' && kanbanData.value ? kanbanData.value.total_leads : pagination.value.total
);

// Form options derived directly from loaded data.
const formOptions = computed<any>(() => ({
  users: (data.value.formOptions?.users || []).map((u: any) => ({
    value: u.id,
    label: u.email || u.name || 'Unknown',
    email: u.email || u.name
  })),
  teamsList: (data.value.formOptions?.teams || []).map((team: any) => ({
    value: team.id,
    label: team.name || 'Unknown'
  })),
  contactsList: (data.value.formOptions?.contacts || []).map((c: any) => ({
    value: c.id,
    label: c.name || c.email || 'Unknown'
  })),
  tagsList: (data.value.tags || []).map((tag: any) => ({
    value: tag.id,
    label: tag.name || 'Unknown'
  }))
}));

const filters = computed<any>(() => data.value.filters);
const filterOptions = computed<any>(() => data.value.filterOptions);

// Public/private pool tabs. Multi-select with at least one always selected.
const poolSelection = computed(() => {
  const pool = queryValue(route.query.pool);
  return pool === 'public' || pool === 'private' || pool === 'all' ? pool : isAdmin.value ? 'all' : 'private';
});
const poolPublicSelected = computed(() => poolSelection.value === 'public' || poolSelection.value === 'all');
const poolPrivateSelected = computed(() => poolSelection.value === 'private' || poolSelection.value === 'all');

async function togglePoolTab(tab: string) {
  let next: string;
  if (tab === 'public') {
    next = poolPublicSelected.value ? (poolPrivateSelected.value ? 'private' : 'public') : 'all';
  } else {
    next = poolPrivateSelected.value ? (poolPublicSelected.value ? 'public' : 'private') : 'all';
  }
  if (next === poolSelection.value && queryValue(route.query.pool)) return;
  const url = makeUrl();
  url.searchParams.set('pool', next);
  url.searchParams.set('page', '1');
  await navigate(url);
}

// Drawer state (NotionDrawer for view/create)
const drawerOpen = ref(false);
const drawerMode = ref<'view' | 'create'>('view');
const drawerData = ref<any>(null);
const drawerLoading = ref(false);
const isSaving = ref(false);
const currentUser = ref<any>(null);

// For create mode - temporary form data
function emptyCreateForm(): Record<string, any> {
  return {
    title: '',
    salutation: '',
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    jobTitle: '',
    company: '',
    website: '',
    linkedinUrl: '',
    status: 'ASSIGNED',
    rating: '',
    leadSource: '',
    industry: '',
    opportunityAmount: '',
    probability: '',
    closeDate: '',
    lastContacted: '',
    nextFollowUp: '',
    addressLine: '',
    city: '',
    state: '',
    postcode: '',
    country: '',
    description: '',
    assignedTo: [],
    teams: [],
    contacts: [],
    tags: []
  };
}
const createFormData = ref<Record<string, any>>(emptyCreateForm());

// Current drawer data (either selected lead or create form data)
const currentDrawerData = computed(() => (drawerMode.value === 'create' ? createFormData.value : drawerData.value));

// Drawer columns with dynamic options for multi-selects
const drawerColumnsWithOptions = computed<any[]>(() =>
  drawerColumns.value.map((col) => {
    if (col.key === 'assignedTo') return { ...col, options: formOptions.value.users || [] };
    if (col.key === 'teams') return { ...col, options: formOptions.value.teamsList || [] };
    if (col.key === 'contacts') return { ...col, options: formOptions.value.contactsList || [] };
    if (col.key === 'tags') return { ...col, options: formOptions.value.tagsList || [] };
    return col;
  })
);

// URL sync
watch(
  [() => route.query.view, () => route.query.action, () => leads.value.length],
  ([viewIdRaw, actionRaw]) => {
    const viewId = queryValue(viewIdRaw);
    const action = queryValue(actionRaw);
    if (action === 'create') {
      drawerData.value = null;
      drawerMode.value = 'create';
      drawerOpen.value = true;
    } else if (viewId && leads.value.length > 0) {
      const lead = leads.value.find((l) => l.id === viewId);
      if (lead) {
        void openLead(lead);
      }
    }
  },
  { immediate: true }
);

/**
 * Update URL (view/action only - no data reload, matching legacy goto without
 * invalidateAll)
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
 * Transform API lead data (snake_case) to frontend format (camelCase)
 */
function transformLeadData(lead: any) {
  return transformLeadDetail(lead);
}

/**
 * Open drawer for viewing/editing a lead
 * @param fromKanban Whether the lead data is from kanban (needs full fetch)
 */
async function openLead(lead: any, fromKanban = false) {
  drawerMode.value = 'view';
  drawerOpen.value = true;
  void updateUrl(lead.id, null);

  // Always re-read the detail: the list/kanban snapshot can be stale after a
  // comment was posted, and a reopened drawer must show the newest thread.
  drawerLoading.value = true;
  try {
    const response: any = await api.get(`/leads/${lead.id}/`);
    const foundLead = response?.lead_obj;
    if (!foundLead) throw new Error(tr('failedToFetchLead'));
    drawerData.value = transformLeadData({
      ...foundLead,
      lead_comments: response?.comments ?? foundLead?.lead_comments ?? [],
    });
    const row = leads.value.find?.((l: any) => l.id === lead.id);
    if (row && response?.comments) Object.assign(row, { comments: response.comments });
  } catch (err) {
    console.error('Failed to fetch lead details:', err);
    if (fromKanban) {
      toast.error(tr('failedToLoadLeadDetails'));
      // Fall back to what we have (minimal kanban data transformed)
      drawerData.value = {
        id: lead.id,
        title: lead.title || lead.full_name,
        company: lead.company_name,
        email: lead.email,
        rating: lead.rating,
        opportunityAmount: lead.opportunity_amount,
        currency: lead.currency,
        status: lead.status ? lead.status.toUpperCase().replace(/ /g, '_') : 'ASSIGNED'
      };
    } else {
      // Table rows already have the right shape (including comments).
      drawerData.value = lead;
    }
  } finally {
    drawerLoading.value = false;
  }
}

/**
 * Open drawer for creating a new lead
 */
function openCreate() {
  createFormData.value = emptyCreateForm();
  drawerData.value = null;
  drawerMode.value = 'create';
  drawerOpen.value = true;
  void updateUrl(null, 'create');
}

/**
 * Close drawer
 */
async function closeDrawer() {
  drawerOpen.value = false;
  drawerData.value = null;
  await updateUrl(null, null);
}

/**
 * Change view mode (table/kanban)
 */
async function setViewMode(mode: 'table' | 'kanban') {
  const url = makeUrl();
  url.searchParams.set('viewMode', mode);
  // Reset to first page when switching views
  url.searchParams.set('page', '1');
  await navigate(url);
}

/** Valid Django choices mirrored from the legacy server actions. */
const VALID_SOURCES = [
  'call',
  'email',
  'existing customer',
  'partner',
  'public relations',
  'compaign',
  'other'
];
const VALID_STATUSES = ['assigned', 'in process', 'converted', 'recycled', 'closed'];
const VALID_RATINGS = ['A', 'B', 'C', 'D'];

/**
 * Handle kanban status change (drag-drop)
 */
async function handleKanbanStatusChange(leadId: string, newStatus: string, _columnId: string) {
  // Convert column ID (status) to proper format
  // Column IDs are: "assigned", "in process", "recycled", "closed"
  const status = newStatus;
  const statusRaw = String(status || '').trim().toLowerCase().replace(/_/g, ' ');
  if (!VALID_STATUSES.includes(statusRaw)) {
    toast.error(tr('validStatusRequired'));
    return;
  }
  try {
    await api.patch(`/leads/${leadId}/move/`, { status: statusRaw });
    toast.success(tr('leadStatusUpdated'));
    await loadData();
  } catch (err) {
    handleActionError(err, 'failedToUpdateLeadStatus');
  }
}

/**
 * Handle drawer open change
 */
function handleDrawerChange(open: boolean) {
  drawerOpen.value = open;
  if (!open) {
    drawerData.value = null;
    void updateUrl(null, null);
  }
}

/**
 * Handle row change from CrmTable (inline editing)
 */
async function handleRowChange(row: any, field: string, value: any) {
  await handleQuickEdit(row, field, value);
}

/**
 * Handle field change from CrmDrawer - just updates local state
 */
function handleDrawerFieldChange(field: string, value: any) {
  if (drawerMode.value === 'create') {
    // For create mode, just update the form data
    createFormData.value = { ...createFormData.value, [field]: value };
  } else if (drawerData.value) {
    // For edit mode, just update local data - no auto-save
    drawerData.value = { ...drawerData.value, [field]: value };
  }
}

/**
 * Handle title change from CrmDrawer
 */
async function handleTitleChange(value: string) {
  if (drawerMode.value === 'create') {
    // Parse the name into firstName and lastName
    const parts = value.trim().split(' ');
    createFormData.value = {
      ...createFormData.value,
      title: value,
      firstName: parts[0] || '',
      lastName: parts.slice(1).join(' ') || ''
    };
  } else if (drawerData.value) {
    // For existing leads, update title
    await handleQuickEdit(drawerData.value, 'title', value);
  }
}

// Form data state
const formState = reactive<Record<string, any>>({
  leadId: '',
  // Core Information
  salutation: '',
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  company: '',
  title: '',
  jobTitle: '',
  website: '',
  linkedinUrl: '',
  // Sales Pipeline
  status: '',
  source: '',
  industry: '',
  rating: '',
  opportunityAmount: '',
  currency: '',
  probability: '',
  closeDate: '',
  // Address
  addressLine: '',
  city: '',
  state: '',
  postcode: '',
  country: '',
  // Activity
  lastContacted: '',
  nextFollowUp: '',
  description: '',
  // Assignment
  ownerId: '',
  assignedTo: [],
  teams: [],
  contacts: [],
  tags: []
});

/**
 * Get full name
 */
function getFullName(lead: any) {
  return `${lead.firstName} ${lead.lastName}`.trim();
}

/**
 * Get initials for lead
 */
function getLeadInitials(lead: any) {
  return getNameInitials(lead.firstName, lead.lastName);
}

function formatLeadCreated(date: string) {
  return formatRelativeDate(date, lang.value);
}

/** DRF validation errors surface as "field: message; field2: message". */
function extractFieldErrors(err: unknown): string[] {
  const message = err instanceof Error ? err.message : '';
  if (!message) return [];
  return message
    .split(';')
    .map((part) => (part.split(':')[0] || '').trim())
    .filter((field) => /^[a-z_]+$/.test(field));
}

function toastInvalidContactFields(invalidFields: string[]) {
  if (invalidFields.length === 0) return;
  toast.error(
    invalidFields
      .map((field) => tr(field === 'email' ? 'invalidEmailFormat' : 'invalidPhoneFormat'))
      .join(' · ')
  );
}

function handleActionError(err: unknown, errorKey: string) {
  isSaving.value = false;
  console.error(err);
  // Backend (Django) hung on send_email_to_assigned_user.delay() typically
  // means the record was already written before the block; timeout of our
  // own request (known fix #7) must NOT be presented as a "failed to create"
  // that invites a blind retry (which would duplicate the lead).
  const msg = err instanceof Error ? err.message : '';
  const code = (err as { code?: string })?.code || '';
  if (code === 'ECONNABORTED' || /timeout|timed out/i.test(msg)) {
    toast.error(`${tr('failedToCreateLead')} — ${tr('leadSaveTimeoutHint')}`, {
      action: { label: tr('reload'), onClick: () => loadData() }
    });
    return;
  }
  const fieldErrors = extractFieldErrors(new Error(normalizeError(err)));
  const contactMessages = fieldErrors
    .filter((field) => field === 'email' || field === 'phone')
    .map((field) => tr(field === 'email' ? 'invalidEmailFormat' : 'invalidPhoneFormat'));
  if (contactMessages.length > 0) {
    toast.error(contactMessages.join(' · '));
  } else {
    toast.error(tr(errorKey));
  }
}

function parseIdArray(value: any): string[] {
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Build the exact Django payload used by the legacy create/update actions. */
function buildLeadData(mode: 'create' | 'update'): Record<string, any> {
  const s: any = formState;
  const salutation = String(s.salutation || '').trim();
  const firstName = String(s.firstName || '').trim();
  const lastName = String(s.lastName || '').trim();
  const email = String(s.email || '').trim();
  const phone = String(s.phone || '').trim();
  const company = String(s.company || '').trim();
  const title = String(s.title || '').trim();
  const jobTitle = String(s.jobTitle || '').trim();
  const website = String(s.website || '').trim();
  const linkedinUrl = String(s.linkedinUrl || '').trim();

  const statusRaw = String(s.status || '').trim().toLowerCase().replace(/_/g, ' ');
  const status = VALID_STATUSES.includes(statusRaw) ? statusRaw : mode === 'create' ? 'assigned' : '';
  const sourceRaw = String(s.source || '').trim().toLowerCase();
  const source = VALID_SOURCES.includes(sourceRaw) ? sourceRaw : '';
  const industry = String(s.industry || '').trim();
  const ratingRaw = String(s.rating || '').trim().toUpperCase();
  const rating = VALID_RATINGS.includes(ratingRaw) ? ratingRaw : '';
  const opportunityAmount = String(s.opportunityAmount || '').trim();
  const currency = String(s.currency || '').trim();
  const probability = String(s.probability || '').trim();
  const closeDate = String(s.closeDate || '').trim();

  const addressLine = String(s.addressLine || '').trim();
  const city = String(s.city || '').trim();
  const state = String(s.state || '').trim();
  const postcode = String(s.postcode || '').trim();
  const country = String(s.country || '').trim();

  const lastContacted = String(s.lastContacted || '').trim();
  const nextFollowUp = String(s.nextFollowUp || '').trim();
  const description = String(s.description || '').trim();
  const ownerId = String(s.ownerId || '');

  const assignedTo = parseIdArray(s.assignedTo);
  const teams = parseIdArray(s.teams);
  const contacts = parseIdArray(s.contacts);
  const tags = parseIdArray(s.tags);

  // Use assignedTo array if provided, otherwise fall back to ownerId
  const finalAssignedTo = assignedTo.length > 0 ? assignedTo : ownerId ? [ownerId] : [];

  const leadData: Record<string, any> = {
    // Core Information (title is required, others optional)
    title,
    description,
    assigned_to: finalAssignedTo,
    teams,
    contacts,
    tags,
    org: localStorage.getItem(LS.ORG_ID)
  };

  if (status) leadData.status = status;
  // Only include optional fields if they have values
  if (salutation) leadData.salutation = salutation;
  if (firstName) leadData.first_name = firstName;
  if (lastName) leadData.last_name = lastName;
  if (email) leadData.email = email;
  if (phone) leadData.phone = phone;
  if (jobTitle) leadData.job_title = jobTitle;
  if (website) leadData.website = website;
  if (linkedinUrl) leadData.linkedin_url = linkedinUrl;
  if (industry) leadData.industry = industry;
  if (company) leadData.company_name = company;
  if (source) leadData.source = source;
  if (rating) leadData.rating = rating;
  if (opportunityAmount) leadData.opportunity_amount = parseFloat(opportunityAmount);
  if (currency) leadData.currency = currency;
  if (probability) leadData.probability = parseInt(probability);
  if (closeDate) leadData.close_date = closeDate;
  if (addressLine) leadData.address_line = addressLine;
  if (city) leadData.city = city;
  if (state) leadData.state = state;
  if (postcode) leadData.postcode = postcode;
  if (country) leadData.country = country;
  if (lastContacted) leadData.last_contacted = lastContacted;
  if (nextFollowUp) leadData.next_follow_up = nextFollowUp;

  return leadData;
}

/** Handle save for view/edit mode */
async function handleDrawerUpdate() {
  if (drawerMode.value !== 'view' || !drawerData.value) return;

  isSaving.value = true;
  try {
    // Populate form state with current drawer data
    Object.assign(formState, leadToFormState(drawerData.value));

    // Pre-submit validation with specific, localized messages
    const invalidFields = findInvalidContactFields(formState as any);
    if (invalidFields.length > 0) {
      isSaving.value = false;
      toastInvalidContactFields(invalidFields);
      return;
    }

    const leadId = formState.leadId;
    if (!leadId || !String(formState.title || '').trim()) {
      isSaving.value = false;
      toast.error(tr('leadIdAndTitleRequired'));
      return;
    }

    await api.patch(`/leads/${leadId}/`, buildLeadData('update'));
    isSaving.value = false;
    toast.success(tr('leadUpdated'));
    await closeDrawer();
    await loadData();
  } catch (err) {
    handleActionError(err, 'failedToUpdateLead');
  }
}

/** Handle delete from CrmDrawer */
async function handleDrawerDelete() {
  if (!drawerData.value) return;
  const lead = drawerData.value;
  await closeDrawer();
  await handleRowDelete(lead);
}

/** Handle convert from CrmDrawer */
async function handleDrawerConvert() {
  if (!drawerData.value) return;
  await convertLead(drawerData.value.id);
}

/** Handle create new lead */
async function handleCreateLead() {
  if (!createFormData.value.title?.trim()) {
    toast.error(tr('leadTitleRequired'));
    return;
  }

  isSaving.value = true;
  try {
    // Populate form state
    const c: any = createFormData.value;
    formState.salutation = c.salutation || '';
    formState.title = c.title || '';
    formState.firstName = c.firstName || '';
    formState.lastName = c.lastName || '';
    formState.email = c.email || '';
    formState.phone = c.phone || '';
    formState.jobTitle = c.jobTitle || '';
    formState.company = c.company || '';
    formState.website = c.website || '';
    formState.linkedinUrl = c.linkedinUrl || '';
    formState.status = c.status || 'ASSIGNED';
    formState.source = c.leadSource || '';
    formState.rating = c.rating || '';
    formState.industry = c.industry || '';
    formState.opportunityAmount = c.opportunityAmount || '';
    formState.currency = c.currency || orgSettings.value.default_currency || 'USD';
    formState.probability = c.probability || '';
    formState.closeDate = c.closeDate || '';
    formState.lastContacted = c.lastContacted || '';
    formState.nextFollowUp = c.nextFollowUp || '';
    formState.addressLine = c.addressLine || '';
    formState.city = c.city || '';
    formState.state = c.state || '';
    formState.postcode = c.postcode || '';
    formState.country = c.country || '';
    formState.description = c.description || '';
    formState.assignedTo = c.assignedTo || [];
    formState.teams = c.teams || [];
    formState.contacts = c.contacts || [];
    formState.tags = c.tags || [];

    // Pre-submit validation with specific, localized messages
    const invalidFields = findInvalidContactFields(formState as any);
    if (invalidFields.length > 0) {
      isSaving.value = false;
      toastInvalidContactFields(invalidFields);
      return;
    }

    // Known fix #8: legacy server action had no timeout either, but its
    // blocking was invisible (server-side fetch). Here we bound it so a slow
    // backend (e.g. Celery broker down, POST hangs 90s+) surfaces as a clear
    // toast instead of a dead-looking form. The lead is usually already
    // created server-side, so reload rather than retry blindly.
    await api.post('/leads/', buildLeadData('create'), { timeout: KNOWN_FIXES.leadCreateHasTimeout });
    isSaving.value = false;
    toast.success(tr('leadCreated'));
    await closeDrawer();
    await loadData();
  } catch (err) {
    handleActionError(err, 'failedToCreateLead');
  }
}

// Count active filters (excluding status since it's handled via chips in header)
const activeFiltersCount = computed(() => {
  let count = 0;
  if (filters.value.search) count++;
  if (filters.value.source) count++;
  if (filters.value.rating) count++;
  if (filters.value.assigned_to?.length > 0) count++;
  if (filters.value.tags?.length > 0) count++;
  if (filters.value.created_at_gte || filters.value.created_at_lte) count++;
  return count;
});

/**
 * Update URL with new filters
 */
async function updateFilters(newFilters: Record<string, any>) {
  const url = makeUrl();
  // Clear existing filter params (preserve view/action)
  [
    'search',
    'status',
    'source',
    'rating',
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

// Status counts for filter chips
const openStatuses = ['ASSIGNED', 'IN_PROCESS'];
const lostStatuses = ['CLOSED', 'RECYCLED'];
const openStatusIds = ['assigned', 'in process'];
const lostStatusIds = ['closed', 'recycled'];

// Calculate counts from kanban data or table data depending on view mode
const openCount = computed(() => {
  if (viewMode.value === 'kanban' && kanbanData.value?.columns) {
    return kanbanData.value.columns
      .filter((c: any) => openStatusIds.includes(c.id))
      .reduce((sum: number, c: any) => sum + c.lead_count, 0);
  }
  return leads.value.filter((l: any) => openStatuses.includes(l.status)).length;
});
const lostCount = computed(() => {
  if (viewMode.value === 'kanban' && kanbanData.value?.columns) {
    return kanbanData.value.columns
      .filter((c: any) => lostStatusIds.includes(c.id))
      .reduce((sum: number, c: any) => sum + c.lead_count, 0);
  }
  return leads.value.filter((l: any) => lostStatuses.includes(l.status)).length;
});

// Status chip filter state (quick filter from UI)
const statusChipFilter = ref('ALL');

// Filter panel expansion state
const filtersExpanded = ref(false);

// Leads are already filtered server-side, just apply chip filter if active
const filteredLeads = computed(() => {
  let filtered = leads.value;
  if (statusChipFilter.value === 'open') {
    filtered = filtered.filter((l: any) => openStatuses.includes(l.status));
  } else if (statusChipFilter.value === 'lost') {
    filtered = filtered.filter((l: any) => lostStatuses.includes(l.status));
  }
  return filtered;
});

/**
 * Handle lead delete
 */
async function handleDelete() {
  if (!drawerData.value) return;
  if (!confirm(tr('confirmDeleteLead'))) return;
  await deleteLead(drawerData.value.id);
}

/**
 * Handle lead convert
 */
async function handleConvert() {
  if (!drawerData.value) return;
  await convertLead(drawerData.value.id);
}

/** Direct port of the legacy `delete` form action. */
async function deleteLead(id: string) {
  if (!confirm(tr('confirmDeleteLead'))) return;
  try {
    await api.delete(`/leads/${id}/`);
    toast.success(tr('leadDeleted'));
    await loadData();
  } catch (err) {
    handleActionError(err, 'failedToDeleteLead');
  }
}

/** Direct port of the legacy `convert` form action. */
async function convertLead(id: string) {
  try {
    await api.patch(`/leads/${id}/`, { status: 'converted' });
    toast.success(tr('leadConverted'));
    await closeDrawer();
    await loadData();
  } catch (err) {
    handleActionError(err, 'failedToConvertLead');
  }
}

/** Direct port of the legacy `duplicate` form action. */
async function duplicateLead(id: string) {
  try {
    // Fetch the original lead
    const originalLead: any = await api.get(`/leads/${id}/`);

    // Create a copy with modified title
    const leadData: Record<string, any> = {
      title: `${originalLead.title || 'Lead'} (Copy)`,
      description: originalLead.description || '',
      status: 'assigned',
      org: localStorage.getItem(LS.ORG_ID)
    };

    // Copy optional fields if they exist
    if (originalLead.first_name) leadData.first_name = originalLead.first_name;
    if (originalLead.last_name) leadData.last_name = originalLead.last_name;
    if (originalLead.email) leadData.email = originalLead.email;
    if (originalLead.phone) leadData.phone = originalLead.phone;
    if (originalLead.job_title) leadData.job_title = originalLead.job_title;
    if (originalLead.website) leadData.website = originalLead.website;
    if (originalLead.linkedin_url) leadData.linkedin_url = originalLead.linkedin_url;
    if (originalLead.industry) leadData.industry = originalLead.industry;
    if (originalLead.company_name) leadData.company_name = originalLead.company_name;
    if (originalLead.source) leadData.source = originalLead.source;
    if (originalLead.rating) leadData.rating = originalLead.rating;
    if (originalLead.opportunity_amount) leadData.opportunity_amount = originalLead.opportunity_amount;
    if (originalLead.currency) leadData.currency = originalLead.currency;
    if (originalLead.probability) leadData.probability = originalLead.probability;
    if (originalLead.address_line) leadData.address_line = originalLead.address_line;
    if (originalLead.city) leadData.city = originalLead.city;
    if (originalLead.state) leadData.state = originalLead.state;
    if (originalLead.postcode) leadData.postcode = originalLead.postcode;
    if (originalLead.country) leadData.country = originalLead.country;

    await api.post('/leads/', leadData);
    toast.success(tr('leadCreated'));
    await loadData();
  } catch (err) {
    handleActionError(err, 'failedToCreateLead');
  }
}

/**
 * Handle lead delete from row action
 */
async function handleRowDelete(lead: any) {
  if (!confirm(tr('confirmDeleteLead'))) return;
  formState.leadId = lead.id;
  await deleteLead(lead.id);
}

/**
 * Convert lead to form state for quick edit
 */
function leadToFormState(lead: any): Record<string, any> {
  return {
    leadId: lead.id,
    salutation: lead.salutation || '',
    firstName: lead.firstName || '',
    lastName: lead.lastName || '',
    email: lead.email || '',
    phone: lead.phone || '',
    company: typeof lead.company === 'object' ? lead.company?.name || '' : lead.company || '',
    title: lead.title || '',
    jobTitle: lead.jobTitle || '',
    website: lead.website || '',
    linkedinUrl: lead.linkedinUrl || '',
    status: lead.status || '',
    source: lead.leadSource || '',
    industry: lead.industry || '',
    rating: lead.rating || '',
    opportunityAmount: lead.opportunityAmount || '',
    probability: lead.probability || '',
    closeDate: lead.closeDate || '',
    addressLine: lead.addressLine || '',
    city: lead.city || '',
    state: lead.state || '',
    postcode: lead.postcode || '',
    country: lead.country || '',
    lastContacted: lead.lastContacted || '',
    nextFollowUp: lead.nextFollowUp || '',
    description: lead.description || '',
    ownerId: lead.owner?.id || '',
    assignedTo: lead.assignedTo || [],
    teams: lead.teams || [],
    contacts: lead.contacts || [],
    tags: lead.tags || []
  };
}

/**
 * Handle quick edit from cell
 */
async function handleQuickEdit(lead: any, field: string, value: any) {
  // Populate form state with current lead data
  const currentState = leadToFormState(lead);

  // Update the specific field
  currentState[field] = value;

  // Copy to form state
  Object.assign(formState, currentState);

  try {
    const leadId = formState.leadId;
    if (!leadId || !String(formState.title || '').trim()) {
      toast.error(tr('leadIdAndTitleRequired'));
      return;
    }
    await api.patch(`/leads/${leadId}/`, buildLeadData('update'));
    toast.success(tr('leadUpdated'));
    await loadData();
  } catch (err) {
    handleActionError(err, 'failedToUpdateLead');
  }
}

// <svelte:head><title> equivalent, kept reactive to the UI language.
watch(() => tr('leads'), (title) => setPageMeta(`${title} - openCRM`), { immediate: true });
</script>

<template>
<PageHeader
  :title="tr('leads')"
  :subtitle="`${tr('countOfTotal', { current: viewMode === 'kanban' ? totalLeadCount : filteredLeads.length, total: totalLeadCount })} ${tr('leads')}`"
>
  <template #actions>
    <div class="flex items-center gap-2">
      <!-- Public/private pool tabs -->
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

      <!-- View Toggle -->
      <ViewToggle :view="viewMode" :onchange="setViewMode" />

      <div class="mx-1 h-6 w-px bg-[var(--border-default)]"></div>

      <!-- Status Filter Chips - Using design system tokens -->
      <div class="flex gap-1">
        <button
          type="button"
          @click="statusChipFilter = 'ALL'"
          :class="`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition-colors ${statusChipFilter === 'ALL' ? 'bg-[var(--text-primary)] text-[var(--surface-default)]' : 'bg-[var(--surface-sunken)] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)]'}`"
        >
          {{ tr('all') }}
          <span
            :class="`rounded-full px-1.5 py-0.5 text-xs ${statusChipFilter === 'ALL' ? 'bg-[var(--text-secondary)] text-[var(--surface-default)]' : 'bg-[var(--border-default)] text-[var(--text-tertiary)]'}`"
          >
            {{ totalLeadCount }}
          </span>
        </button>
        <button
          type="button"
          @click="statusChipFilter = 'open'"
          :class="`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition-colors ${statusChipFilter === 'open' ? 'bg-[var(--color-primary-default)] text-white' : 'bg-[var(--surface-sunken)] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)]'}`"
        >
          {{ tr('open') }}
          <span
            :class="`rounded-full px-1.5 py-0.5 text-xs ${statusChipFilter === 'open' ? 'bg-[var(--color-primary-hover)] text-white/90' : 'bg-[var(--border-default)] text-[var(--text-tertiary)]'}`"
          >
            {{ openCount }}
          </span>
        </button>
        <button
          type="button"
          @click="statusChipFilter = 'lost'"
          :class="`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition-colors ${statusChipFilter === 'lost' ? 'bg-[var(--stage-lost)] text-white' : 'bg-[var(--surface-sunken)] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)]'}`"
        >
          {{ tr('lost') }}
          <span
            :class="`rounded-full px-1.5 py-0.5 text-xs ${statusChipFilter === 'lost' ? 'bg-[var(--stage-lost)]/80 text-white/90' : 'bg-[var(--border-default)] text-[var(--text-tertiary)]'}`"
          >
            {{ lostCount }}
          </span>
        </button>
      </div>

      <div class="mx-1 h-6 w-px bg-[var(--border-default)]"></div>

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

      <!-- Column Visibility (only for table view) -->
      <DropdownMenu v-if="viewMode === 'table'" part="root">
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

      <!-- AI Assistant -->
      <Button
        variant="outline"
        size="sm"
        class="gap-2"
        @click="aiPanelOpen = !aiPanelOpen"
      >
        <Sparkles class="h-4 w-4" />
        {{ tr('aiAssistant') }}
      </Button>

      <Button @click="openCreate">
        <Plus class="mr-2 h-4 w-4" />
        {{ tr('newLead') }}
      </Button>
    </div>
  </template>
</PageHeader>

<div class="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
  <div class="flex min-h-0 min-w-0 flex-1 flex-col">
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
        :placeholder="tr('searchLeads')"
        :show-label="false"
        :onchange="(value: string) => updateFilters({ ...filters, search: value })"
        class="w-64"
      />
      <SelectFilter
        :label="tr('source')"
        :options="filterOptions.sources"
        :model-value="filters.source || 'ALL'"
        :onchange="(value: string | string[]) => updateFilters({ ...filters, source: value })"
        class="w-40"
      />
      <SelectFilter
        :label="tr('rating')"
        :options="filterOptions.ratings"
        :model-value="filters.rating || 'ALL'"
        :onchange="(value: string | string[]) => updateFilters({ ...filters, rating: value })"
        class="w-32"
      />
      <DateRangeFilter
        :label="tr('created')"
        :start-date="filters.created_at_gte"
        :end-date="filters.created_at_lte"
        :onchange="(start: string, end: string) => updateFilters({ ...filters, created_at_gte: start, created_at_lte: end })"
        class="w-56"
      />
      <TagFilter
        :tags="data.tags || []"
        :model-value="filters.tags"
        :onchange="(ids: string[]) => updateFilters({ ...filters, tags: ids })"
      />
    </FilterBar>

    <!-- Content: Table or Kanban -->
    <template v-if="viewMode === 'kanban'">
      <!-- Kanban View -->
      <LeadKanban
        :data="kanbanData"
        :on-status-change="handleKanbanStatusChange"
        :on-card-click="(lead: any) => openLead(lead, true)"
      />
    </template>
    <template v-else>
      <!-- Table View -->
      <div v-if="!isLoading && filteredLeads.length === 0" class="flex flex-col items-center justify-center py-16 text-center">
        <div class="mb-4 flex size-16 items-center justify-center rounded-[var(--radius-xl)] bg-[var(--surface-sunken)]">
          <User class="size-8 text-[var(--text-tertiary)]" />
        </div>
        <h3 class="text-lg font-medium text-[var(--text-primary)]">{{ tr('noLeadsFound') }}</h3>
        <p class="mt-1 text-sm text-[var(--text-secondary)]">{{ tr('createNewLead') }}</p>
      </div>
      <template v-else-if="!isLoading">
        <!-- Desktop Table using CrmTable -->
        <div class="hidden md:block">
          <CrmTable
            :data="filteredLeads"
            :columns="columns"
            v-model:visible-columns="visibleColumns"
            :on-row-change="handleRowChange"
            :on-row-click="(row: any) => openLead(row)"
          >
            <template #emptyState>
              <div class="flex flex-col items-center justify-center py-16 text-center">
                <div class="mb-4 flex size-12 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--surface-sunken)]">
                  <User class="size-6 text-[var(--text-tertiary)]" />
                </div>
                <h3 class="text-lg font-medium text-[var(--text-primary)]">{{ tr('noLeadsFound') }}</h3>
              </div>
            </template>
          </CrmTable>
        </div>

        <!-- Mobile Card View -->
        <div class="divide-y divide-[var(--border-default)]/50 md:hidden">
          <button
            v-for="lead in filteredLeads"
            :key="lead.id"
            type="button"
            class="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--color-primary-light)] dark:hover:bg-[var(--color-primary-default)]/5"
            @click="openLead(lead)"
          >
            <div class="min-w-0 flex-1">
              <div class="flex items-start justify-between gap-2">
                <div>
                  <p class="text-sm font-medium text-[var(--text-primary)]">
                    {{ getFullName(lead) }}
                  </p>
                  <p v-if="lead.company" class="text-sm text-[var(--text-secondary)]">
                    {{ typeof lead.company === 'object' ? lead.company.name : lead.company }}
                  </p>
                </div>
                <span
                  class="shrink-0 rounded-full px-2 py-0.5 text-xs font-medium"
                  :class="getOptionStyle(lead.status, leadStatusOptions)"
                >
                  {{ getOptionLabel(lead.status, leadStatusOptions, tr) }}
                </span>
              </div>
              <div class="mt-2 flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
                <span
                  v-if="lead.rating"
                  class="rounded-full px-2 py-0.5"
                  :class="getOptionStyle(lead.rating, leadRatingOptions)"
                >
                  {{ getOptionLabel(lead.rating, leadRatingOptions, tr) }}
                </span>
                <span>{{ formatLeadCreated(lead.createdAt) }}</span>
              </div>
            </div>
          </button>

          <!-- Mobile new row button -->
          <button
            type="button"
            @click="openCreate"
            class="flex w-full items-center gap-2 px-4 py-3 text-sm text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)]"
          >
            <Plus class="h-4 w-4" />
            {{ tr('new') }}
          </button>
        </div>
      </template>

      <!-- Pagination (only for table view) -->
      <Pagination
        :page="pagination.page"
        :limit="pagination.limit"
        :total="pagination.total"
        :on-page-change="handlePageChange"
        :on-limit-change="handleLimitChange"
      />
    </template>
  </div>

  <aside
    v-if="aiPanelOpen"
    class="-mr-6 flex h-[520px] w-full shrink-0 flex-col overflow-hidden border border-[var(--border-default)] bg-[var(--surface-default)] shadow-sm md:-mr-8 lg:h-auto lg:w-[360px]"
  >
    <div class="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-default)] px-4 py-3">
      <h2 class="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
        <Sparkles class="text-[var(--color-primary-default)] h-4 w-4" />
        {{ tr('aiAssistant') }}
      </h2>
      <button
        type="button"
        aria-label="Close"
        class="text-muted-foreground hover:bg-muted hover:text-foreground flex h-8 w-8 items-center justify-center rounded-lg transition-colors"
        @click="aiPanelOpen = false"
      >
        <X class="h-4 w-4" />
      </button>
    </div>
    <div class="min-h-0 flex-1">
      <NanobotFrame :initial-crm-modules="['leads']" :sidebar-starts-collapsed="true" route-key="leads" />
    </div>
  </aside>
</div>

<!-- Lead Drawer -->
<CrmDrawer
  v-model:open="drawerOpen"
  :on-open-change="handleDrawerChange"
  class="w-[1200px] sm:max-w-[1200px]"
  :data="currentDrawerData"
  :columns="drawerColumnsWithOptions"
  :visible-additional-count="8"
  title-key="title"
  :title-placeholder="drawerMode === 'create' ? tr('leadTitle') : tr('untitledLead')"
  :header-label="drawerMode === 'create' ? tr('newLead') : tr('leadLabel')"
  :mode="drawerMode"
  :loading="drawerLoading"
  :on-field-change="handleDrawerFieldChange"
  :on-delete="drawerMode !== 'create' ? handleDrawerDelete : undefined"
  :on-close="closeDrawer"
>
  <template #activitySection>
    <CommentSection
      v-if="drawerMode !== 'create' && drawerData"
      :entity-id="drawerData.id"
      entity-type="leads"
      :initial-comments="drawerData.comments || []"
      :current-user-email="currentUser?.email"
      :is-admin="currentUser?.organizations?.some((o: any) => o.role === 'ADMIN')"
    />
  </template>

  <template #footerActions>
    <template v-if="drawerMode === 'create'">
      <Button variant="outline" @click="closeDrawer">{{ tr('cancel') }}</Button>
      <Button :disabled="isSaving" @click="handleCreateLead">
        <template v-if="isSaving">
          <Loader2 class="mr-2 h-4 w-4 animate-spin" />
          {{ tr('creating') }}
        </template>
        <template v-else>
          {{ tr('createLead') }}
        </template>
      </Button>
    </template>
    <template v-else>
      <Button variant="outline" :disabled="isSaving" @click="closeDrawer">{{ tr('cancel') }}</Button>
      <Button v-if="drawerData?.status !== 'converted'" variant="outline" :disabled="isSaving" @click="handleDrawerConvert">
        <ArrowRightCircle class="mr-2 h-4 w-4" />
        {{ tr('convert') }}
      </Button>
      <Button :disabled="isSaving" @click="handleDrawerUpdate">
        <template v-if="isSaving">
          <Loader2 class="mr-2 h-4 w-4 animate-spin" />
          {{ tr('saving') }}
        </template>
        <template v-else>
          {{ tr('save') }}
        </template>
      </Button>
    </template>
  </template>
</CrmDrawer>

<!-- 自动刷新组件 -->
<AutoRefresh :interval="3000" :enabled="!drawerOpen" @refresh="onAutoRefresh" />
</template>
