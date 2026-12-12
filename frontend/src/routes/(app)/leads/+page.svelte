<script>
  import { enhance, deserialize } from '$app/forms';
  import { invalidateAll, goto } from '$app/navigation';
  import { tick, onMount } from 'svelte';
  import { toast } from 'svelte-sonner';
  import { findInvalidContactFields } from '$lib/utils/validation.js';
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
  } from '@lucide/svelte';
  import { page } from '$app/stores';
  import {
    FilterBar,
    SearchInput,
    SelectFilter,
    DateRangeFilter,
    TagFilter
  } from '$lib/components/ui/filter';
  import { Pagination } from '$lib/components/ui/pagination';
  import { Button } from '$lib/components/ui/button/index.js';
  import { PageHeader } from '$lib/components/layout';
  import { INDUSTRIES, COUNTRIES, getIndustryLabelKey } from '$lib/constants/lead-choices.js';
  import { CURRENCY_CODES } from '$lib/constants/filters.js';
  import * as DropdownMenu from '$lib/components/ui/dropdown-menu/index.js';
  import { formatRelativeDate, formatDate, getNameInitials } from '$lib/utils/formatting.js';
  import {
    leadStatusOptions,
    leadRatingOptions,
    getOptionStyle,
    getOptionLabel,
    getOptionBgColor
  } from '$lib/utils/table-helpers.js';
  import CrmTable from '$lib/components/ui/crm-table/CrmTable.svelte';
  import CrmDrawer from '$lib/components/ui/crm-drawer/CrmDrawer.svelte';
  import { CommentSection } from '$lib/components/ui/comment-section';
  import { getCurrentUser } from '$lib/api.js';
  import { browser } from '$app/environment';
  import { orgSettings } from '$lib/stores/org.js';
  import { ViewToggle } from '$lib/components/ui/view-toggle';
  import { LeadKanban } from '$lib/components/ui/lead-kanban';
  import { useI18n } from '$lib/utils/i18n.svelte.js';
  import AutoRefresh from '$lib/components/common/AutoRefresh.svelte';
  import NanobotFrame from '$lib/components/common/NanobotFrame.svelte';

  const i18n = useI18n();
  const tr = i18n.t;

  // In-page AI assistant panel (nanobot WebUI rendered beside the list)
  let aiPanelOpen = $state(false);

  // Column visibility configuration
  const STORAGE_KEY = 'leads-column-config';

  /**
   * @typedef {'text' | 'email' | 'number' | 'date' | 'select' | 'checkbox' | 'relation'} ColumnType
   * @typedef {{ key: string, label: string, type?: ColumnType, width?: string, editable?: boolean, canHide?: boolean, getValue?: (row: any) => any, emptyText?: string, relationIcon?: string, options?: any[] }} ColumnDef
   */

  /** @type {ColumnDef[]} */
  const columns = $derived([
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
      getValue: (row) => `${row.firstName || ''} ${row.lastName || ''}`.trim(),
      emptyText: ''
    },
    {
      key: 'company',
      label: tr('company'),
      type: 'relation',
      width: 'w-40',
      relationIcon: 'building',
      getValue: (row) => (typeof row.company === 'object' ? row.company?.name : row.company),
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
      getValue: (row) => row.owner?.name || '',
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
  let visibleColumns = $state([...DEFAULT_VISIBLE_COLUMNS]);

  // Source options for leads - using design system tokens
  const sourceOptions = $derived([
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
  const drawerStatusOptions = $derived(
    leadStatusOptions.map((o) => ({ ...o, label: o.labelKey ? tr(o.labelKey) : o.label }))
  );
  const drawerRatingOptions = $derived(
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
  // Using $derived so currency symbol updates with org settings
  const drawerColumns = $derived([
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
      getValue: (/** @type {any} */ row) =>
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
      options: drawerStatusOptions,
      essential: true
    },
    {
      key: 'rating',
      label: tr('rating'),
      type: 'select',
      icon: Star,
      options: drawerRatingOptions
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
      options: sourceOptions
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
        visibleColumns = parsed.filter((key) => columns.some((c) => c.key === key));
      }
    } catch (e) {
      console.error('Failed to load column visibility:', e);
    }
  }

  onMount(() => {
    loadColumnVisibility();
    currentUser = getCurrentUser();
  });

  // Save to localStorage when column visibility changes
  $effect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(visibleColumns));
    }
  });

  /**
   * Toggle column visibility
   * @param {string} key
   */
  function toggleColumn(key) {
    const col = columns.find((c) => c.key === key);
    if (col?.canHide === false) return;

    if (visibleColumns.includes(key)) {
      visibleColumns = visibleColumns.filter((k) => k !== key);
    } else {
      visibleColumns = [...visibleColumns, key];
    }
  }

  /** @type {{ data: any }} */
  let { data } = $props();

  // Public/private pool tabs. Multi-select with at least one always selected.
  // When URL has no pool param, default by role (admin: all, user: private).
  const isAdmin = $derived(data.isAdmin === true);
  const poolSelection = $derived.by(() => {
    const p = $page.url.searchParams.get('pool');
    return p === 'public' || p === 'private' || p === 'all' ? p : isAdmin ? 'all' : 'private';
  });
  const poolPublicSelected = $derived(poolSelection === 'public' || poolSelection === 'all');
  const poolPrivateSelected = $derived(poolSelection === 'private' || poolSelection === 'all');

  async function togglePoolTab(tab) {
    let next;
    if (tab === 'public') {
      if (poolPublicSelected) next = poolPrivateSelected ? 'private' : 'public';
      else next = 'all';
    } else {
      if (poolPrivateSelected) next = poolPublicSelected ? 'public' : 'private';
      else next = 'all';
    }
    if (next === poolSelection && $page.url.searchParams.get('pool')) return;
    const url = new URL($page.url);
    url.searchParams.set('pool', next);
    url.searchParams.set('page', '1');
    await goto(url.toString(), { replaceState: true, noScroll: true, invalidateAll: true });
  }

  // Computed values
  const leads = $derived(data.leads || []);
  const pagination = $derived(data.pagination || { page: 1, limit: 10, total: 0, totalPages: 0 });
  const viewMode = $derived(data.viewMode || 'table');
  const kanbanData = $derived(data.kanbanData || null);

  // Total lead count - use kanban data when in kanban mode for accurate count
  const totalLeadCount = $derived(
    viewMode === 'kanban' && kanbanData ? kanbanData.total_leads : pagination.total
  );

  // Form options derived directly from pre-loaded server data.
  // Deriving (instead of lazy-loading on drawer open) keeps multiselect options
  // available no matter how the drawer is opened — row click, kanban card, URL
  // sync, or create — matching the accounts/opportunities pages.
  const formOptions = $derived({
    users: (data.formOptions?.users || []).map((/** @type {any} */ u) => ({
      value: u.id,
      label: u.email || u.name || 'Unknown',
      email: u.email || u.name
    })),
    teamsList: (data.formOptions?.teams || []).map((/** @type {any} */ t) => ({
      value: t.id,
      label: t.name || 'Unknown'
    })),
    contactsList: (data.formOptions?.contacts || []).map((/** @type {any} */ c) => ({
      value: c.id,
      label: c.name || c.email || 'Unknown'
    })),
    tagsList: (data.tags || []).map((/** @type {any} */ t) => ({
      value: t.id,
      label: t.name || 'Unknown'
    }))
  });

  // Drawer state (NotionDrawer for view/create)
  let drawerOpen = $state(false);
  /** @type {'view' | 'create'} */
  let drawerMode = $state(/** @type {'view' | 'create'} */ ('view'));
  /** @type {any} */
  let drawerData = $state(null);
  let drawerLoading = $state(false);
  let isSaving = $state(false);
  let currentUser = $state(null);

  // For create mode - temporary form data
  let createFormData = $state(
    /** @type {Record<string, any>} */ ({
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
    })
  );

  // Current drawer data (either selected lead or create form data)
  const currentDrawerData = $derived(drawerMode === 'create' ? createFormData : drawerData);

  // Lightweight page/entity identifiers for the embedded agent's operation context.
  const agentPageContext = $derived({
    module: 'leads',
    path: $page.url.pathname,
    ...(drawerMode !== 'create' && drawerData?.id
      ? { selected: { entity_type: 'lead', id: String(drawerData.id) } }
      : {}),
  });

  // Drawer columns with dynamic options for multi-selects
  const drawerColumnsWithOptions = $derived(
    drawerColumns.map((col) => {
      if (col.key === 'assignedTo') return { ...col, options: formOptions.users || [] };
      if (col.key === 'teams') return { ...col, options: formOptions.teamsList || [] };
      if (col.key === 'contacts') return { ...col, options: formOptions.contactsList || [] };
      if (col.key === 'tags') return { ...col, options: formOptions.tagsList || [] };
      return col;
    })
  );

  // URL sync
  $effect(() => {
    const viewId = $page.url.searchParams.get('view');
    const action = $page.url.searchParams.get('action');

    if (action === 'create') {
      drawerData = null;
      drawerMode = 'create';
      drawerOpen = true;
    } else if (viewId && leads.length > 0) {
      const lead = leads.find((l) => l.id === viewId);
      if (lead) {
        drawerData = lead;
        drawerMode = 'view';
        drawerOpen = true;
      }
    }
  });

  /**
   * Update URL
   * @param {string | null} viewId
   * @param {string | null} action
   * @returns {Promise<void>}
   */
  async function updateUrl(viewId, action) {
    const url = new URL($page.url);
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
    await goto(url.toString(), { replaceState: true, noScroll: true });
  }

  /**
   * Transform API lead data (snake_case) to frontend format (camelCase)
   * @param {any} lead - Raw lead data from API
   * @returns {any} Transformed lead data
   */
  function transformLeadData(lead) {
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
      status: lead.status ? lead.status.toUpperCase().replace(/ /g, '_') : 'ASSIGNED',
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
      isConverted: lead.status === 'converted',
      isActive: lead.is_active,
      createdAt: lead.created_at,
      updatedAt: lead.updated_at || lead.created_at,
      owner: lead.assigned_to?.[0]
        ? {
            id: lead.assigned_to[0].id,
            name:
              lead.assigned_to[0].user?.email ||
              lead.assigned_to[0].user_details?.email ||
              'Unknown',
            email: lead.assigned_to[0].user?.email || lead.assigned_to[0].user_details?.email
          }
        : lead.created_by
          ? { id: lead.created_by.id, name: lead.created_by.email, email: lead.created_by.email }
          : null,
      assignedTo: (lead.assigned_to || []).map((/** @type {any} */ u) => u.id),
      teams: (lead.teams || []).map((/** @type {any} */ t) => t.id),
      contacts: (lead.contacts || []).map((/** @type {any} */ c) => c.id),
      tags: (lead.tags || []).map((/** @type {any} */ t) => t.id),
      comments: lead.lead_comments || [],
      attachments: lead.lead_attachment || []
    };
  }

  /**
   * Open drawer for viewing/editing a lead
   * @param {any} lead
   * @param {boolean} [fromKanban=false] - Whether the lead data is from kanban (needs full fetch)
   */
  async function openLead(lead, fromKanban = false) {
    drawerMode = 'view';
    drawerOpen = true;
    updateUrl(lead.id, null);

    // If from kanban, we need to fetch full lead data since kanban cards have minimal data
    if (fromKanban) {
      drawerLoading = true;
      try {
        // Use server action to fetch lead (avoids client-side auth issues)
        const formData = new FormData();
        formData.append('leadId', lead.id);

        const response = await fetch('?/getLead', {
          method: 'POST',
          body: formData
        });

        const responseText = await response.text();
        const result = deserialize(responseText);

        // SvelteKit form actions return { type: 'success'|'failure'|'error', data: {...} }
        if (result.type === 'success' && result.data?.lead) {
          drawerData = result.data.lead;
        } else if (result.type === 'failure') {
          console.error('Server action failed:', result.data);
          const errorMsg = /** @type {{ error?: string }} */ (result.data)?.error;
          throw new Error(errorMsg || tr('failedToFetchLead'));
        } else if (result.type === 'error') {
          console.error('Server action error:', result.error);
          throw new Error(result.error?.message || tr('failedToFetchLead'));
        } else {
          // Handle unexpected response format
          console.warn('Unexpected response format:', result);
          throw new Error(tr('failedToFetchLead'));
        }
      } catch (err) {
        console.error('Failed to fetch lead details:', err);
        toast.error(tr('failedToLoadLeadDetails'));
        // Fall back to what we have (minimal kanban data transformed)
        drawerData = {
          id: lead.id,
          title: lead.title || lead.full_name,
          company: lead.company_name,
          email: lead.email,
          rating: lead.rating,
          opportunityAmount: lead.opportunity_amount,
          currency: lead.currency,
          status: lead.status ? lead.status.toUpperCase().replace(/ /g, '_') : 'ASSIGNED'
        };
      } finally {
        drawerLoading = false;
      }
    } else {
      // Lead data is already in the correct format (from table view)
      drawerData = lead;
    }
  }

  /**
   * Open drawer for creating a new lead
   */
  function openCreate() {
    // Reset create form data
    createFormData = {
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
    drawerData = null;
    drawerMode = 'create';
    drawerOpen = true;
    updateUrl(null, 'create');
  }

  /**
   * Close drawer
   * @returns {Promise<void>}
   */
  async function closeDrawer() {
    drawerOpen = false;
    drawerData = null;
    await updateUrl(null, null);
  }

  /**
   * Change view mode (table/kanban)
   * @param {'table' | 'kanban'} mode
   */
  async function setViewMode(mode) {
    const url = new URL($page.url);
    url.searchParams.set('viewMode', mode);
    // Reset to first page when switching views
    url.searchParams.set('page', '1');
    await goto(url.toString(), { replaceState: true, noScroll: true, invalidateAll: true });
  }

  /**
   * Handle kanban status change (drag-drop)
   * @param {string} leadId
   * @param {string} newStatus
   * @param {string} _columnId
   */
  async function handleKanbanStatusChange(leadId, newStatus, _columnId) {
    // Convert column ID (status) to proper format
    // Column IDs are: "assigned", "in process", "recycled", "closed"
    const status = newStatus;

    // Populate form and submit
    kanbanFormState.leadId = leadId;
    kanbanFormState.status = status;

    await tick();
    updateStatusForm.requestSubmit();
  }

  /**
   * Handle drawer open change
   * @param {boolean} open
   */
  function handleDrawerChange(open) {
    drawerOpen = open;
    if (!open) {
      drawerData = null;
      updateUrl(null, null);
    }
  }

  /**
   * Handle row change from NotionTable (inline editing)
   * @param {any} row
   * @param {string} field
   * @param {any} value
   */
  async function handleRowChange(row, field, value) {
    await handleQuickEdit(row, field, value);
  }

  /**
   * Handle field change from CrmDrawer - just updates local state
   * @param {string} field
   * @param {any} value
   */
  function handleDrawerFieldChange(field, value) {
    if (drawerMode === 'create') {
      // For create mode, just update the form data
      createFormData = { ...createFormData, [field]: value };
    } else if (drawerData) {
      // For edit mode, just update local data - no auto-save
      drawerData = { ...drawerData, [field]: value };
    }
  }

  /**
   * Handle save for view/edit mode
   */
  async function handleDrawerUpdate() {
    if (drawerMode !== 'view' || !drawerData) return;

    isSaving = true;
    try {
      // Populate form state with current drawer data
      const currentState = leadToFormState(drawerData);
      Object.assign(formState, currentState);

      // Pre-submit validation with specific, localized messages
      const invalidFields = findInvalidContactFields(formState);
      if (invalidFields.length > 0) {
        isSaving = false;
        toast.error(
          invalidFields
            .map((/** @type {string} */ f) => tr(f === 'email' ? 'invalidEmailFormat' : 'invalidPhoneFormat'))
            .join(' · ')
        );
        return;
      }

      await tick();
      updateForm.requestSubmit();
    } catch (error) {
      isSaving = false;
      toast.error(tr('failedToSubmitForm'));
    }
  }

  /**
   * Handle title change from NotionDrawer
   * @param {string} value
   */
  async function handleTitleChange(value) {
    if (drawerMode === 'create') {
      // Parse the name into firstName and lastName
      const parts = value.trim().split(' ');
      createFormData = {
        ...createFormData,
        title: value,
        firstName: parts[0] || '',
        lastName: parts.slice(1).join(' ') || ''
      };
    } else if (drawerData) {
      // For existing leads, update title
      await handleQuickEdit(drawerData, 'title', value);
    }
  }

  /**
   * Handle delete from NotionDrawer
   */
  async function handleDrawerDelete() {
    if (!drawerData) return;
    const lead = drawerData;
    closeDrawer();
    await handleRowDelete(lead);
  }

  /**
   * Handle convert from NotionDrawer
   */
  async function handleDrawerConvert() {
    if (!drawerData) return;
    formState.leadId = drawerData.id;
    await tick();
    convertForm.requestSubmit();
  }

  /**
   * Handle create new lead
   */
  async function handleCreateLead() {
    if (!createFormData.title?.trim()) {
      toast.error(tr('leadTitleRequired'));
      return;
    }

    isSaving = true;
    try {
      // Populate form state
      formState.salutation = createFormData.salutation || '';
      formState.title = createFormData.title || '';
      formState.firstName = createFormData.firstName || '';
      formState.lastName = createFormData.lastName || '';
      formState.email = createFormData.email || '';
      formState.phone = createFormData.phone || '';
      formState.jobTitle = createFormData.jobTitle || '';
      formState.company = createFormData.company || '';
      formState.website = createFormData.website || '';
      formState.linkedinUrl = createFormData.linkedinUrl || '';
      formState.status = createFormData.status || 'ASSIGNED';
      formState.source = createFormData.leadSource || '';
      formState.rating = createFormData.rating || '';
      formState.industry = createFormData.industry || '';
      formState.opportunityAmount = createFormData.opportunityAmount || '';
      formState.currency = createFormData.currency || $orgSettings.default_currency || 'USD';
      formState.probability = createFormData.probability || '';
      formState.closeDate = createFormData.closeDate || '';
      formState.lastContacted = createFormData.lastContacted || '';
      formState.nextFollowUp = createFormData.nextFollowUp || '';
      formState.addressLine = createFormData.addressLine || '';
      formState.city = createFormData.city || '';
      formState.state = createFormData.state || '';
      formState.postcode = createFormData.postcode || '';
      formState.country = createFormData.country || '';
      formState.description = createFormData.description || '';
      formState.assignedTo = createFormData.assignedTo || [];
      formState.teams = createFormData.teams || [];
      formState.contacts = createFormData.contacts || [];
      formState.tags = createFormData.tags || [];

      // Pre-submit validation with specific, localized messages
      const invalidFields = findInvalidContactFields(formState);
      if (invalidFields.length > 0) {
        isSaving = false;
        toast.error(
          invalidFields
            .map((/** @type {string} */ f) => tr(f === 'email' ? 'invalidEmailFormat' : 'invalidPhoneFormat'))
            .join(' · ')
        );
        return;
      }

      await tick();
      createForm.requestSubmit();
    } catch (error) {
      isSaving = false;
      toast.error(tr('failedToSubmitForm'));
    }
  }

  // URL-based filter state from server
  const filters = $derived(data.filters);
  const filterOptions = $derived(data.filterOptions);

  // Count active filters (excluding status since it's handled via chips in header)
  const activeFiltersCount = $derived.by(() => {
    let count = 0;
    if (filters.search) count++;
    if (filters.source) count++;
    if (filters.rating) count++;
    if (filters.assigned_to?.length > 0) count++;
    if (filters.tags?.length > 0) count++;
    if (filters.created_at_gte || filters.created_at_lte) count++;
    return count;
  });

  /**
   * Update URL with new filters
   * @param {Record<string, any>} newFilters
   */
  async function updateFilters(newFilters) {
    const url = new URL($page.url);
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
        value.forEach((v) => url.searchParams.append(key, v));
      } else if (value && value !== 'ALL') {
        url.searchParams.set(key, value);
      }
    });
    await goto(url.toString(), { replaceState: true, noScroll: true, invalidateAll: true });
  }

  /**
   * Clear all filters
   */
  function clearFilters() {
    updateFilters({});
  }

  /**
   * Handle page change
   * @param {number} newPage
   */
  async function handlePageChange(newPage) {
    const url = new URL($page.url);
    url.searchParams.set('page', newPage.toString());
    await goto(url.toString(), { replaceState: true, noScroll: true, invalidateAll: true });
  }

  /**
   * Handle limit change
   * @param {number} newLimit
   */
  async function handleLimitChange(newLimit) {
    const url = new URL($page.url);
    url.searchParams.set('limit', newLimit.toString());
    url.searchParams.set('page', '1'); // Reset to first page
    await goto(url.toString(), { replaceState: true, noScroll: true, invalidateAll: true });
  }

  // Status counts for filter chips
  const openStatuses = ['ASSIGNED', 'IN_PROCESS'];
  const lostStatuses = ['CLOSED', 'RECYCLED'];
  const openStatusIds = ['assigned', 'in process'];
  const lostStatusIds = ['closed', 'recycled'];

  // Calculate counts from kanban data or table data depending on view mode
  const openCount = $derived.by(() => {
    if (viewMode === 'kanban' && kanbanData?.columns) {
      return kanbanData.columns
        .filter((/** @type {any} */ c) => openStatusIds.includes(c.id))
        .reduce((/** @type {number} */ sum, /** @type {any} */ c) => sum + c.lead_count, 0);
    }
    return leads.filter((/** @type {any} */ l) => openStatuses.includes(l.status)).length;
  });
  const lostCount = $derived.by(() => {
    if (viewMode === 'kanban' && kanbanData?.columns) {
      return kanbanData.columns
        .filter((/** @type {any} */ c) => lostStatusIds.includes(c.id))
        .reduce((/** @type {number} */ sum, /** @type {any} */ c) => sum + c.lead_count, 0);
    }
    return leads.filter((/** @type {any} */ l) => lostStatuses.includes(l.status)).length;
  });

  // Status chip filter state (quick filter from UI)
  let statusChipFilter = $state('ALL');

  // Filter panel expansion state
  let filtersExpanded = $state(false);

  // Leads are already filtered server-side, just apply chip filter if active
  const filteredLeads = $derived.by(() => {
    let filtered = leads;
    if (statusChipFilter === 'open') {
      filtered = filtered.filter((/** @type {any} */ l) => openStatuses.includes(l.status));
    } else if (statusChipFilter === 'lost') {
      filtered = filtered.filter((/** @type {any} */ l) => lostStatuses.includes(l.status));
    }
    return filtered;
  });

  // Form references for server actions
  /** @type {HTMLFormElement} */
  let createForm;
  /** @type {HTMLFormElement} */
  let updateForm;
  /** @type {HTMLFormElement} */
  let deleteForm;
  /** @type {HTMLFormElement} */
  let convertForm;
  /** @type {HTMLFormElement} */
  let updateStatusForm;

  // Kanban form state (for drag-drop status updates)
  let kanbanFormState = $state({
    leadId: '',
    status: ''
  });
  // Form data state
  let formState = $state({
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
    assignedTo: /** @type {string[]} */ ([]),
    teams: /** @type {string[]} */ ([]),
    contacts: /** @type {string[]} */ ([]),
    tags: /** @type {string[]} */ ([])
  });

  /**
   * Get full name
   * @param {any} lead
   */
  function getFullName(lead) {
    return `${lead.firstName} ${lead.lastName}`.trim();
  }

  /**
   * Get initials for lead
   * @param {any} lead
   */
  function getLeadInitials(lead) {
    return getNameInitials(lead.firstName, lead.lastName);
  }

  /**
   * Handle form submit from drawer
   * @param {any} formData
   */
  async function handleFormSubmit(formData) {
    // Populate form state
    // Core Information
    formState.firstName = formData.first_name || '';
    formState.lastName = formData.last_name || '';
    formState.email = formData.email || '';
    formState.phone = formData.phone || '';
    formState.company = formData.company_name || '';
    formState.title = formData.title || '';
    formState.jobTitle = formData.job_title || '';
    formState.website = formData.website || '';
    formState.linkedinUrl = formData.linkedin_url || '';
    // Sales Pipeline
    formState.status = formData.status || '';
    formState.source = formData.source || '';
    formState.industry = formData.industry || '';
    formState.rating = formData.rating || '';
    formState.opportunityAmount = formData.opportunity_amount || '';
    formState.currency = formData.currency || $orgSettings.default_currency || 'USD';
    formState.probability = formData.probability || '';
    formState.closeDate = formData.close_date || '';
    // Address
    formState.addressLine = formData.address_line || '';
    formState.city = formData.city || '';
    formState.state = formData.state || '';
    formState.postcode = formData.postcode || '';
    formState.country = formData.country || '';
    // Activity
    formState.lastContacted = formData.last_contacted || '';
    formState.nextFollowUp = formData.next_follow_up || '';
    formState.description = formData.description || '';

    await tick();

    if (drawerMode === 'view' && drawerData) {
      // Edit mode
      formState.leadId = drawerData.id;
      // Use existing owner when editing (form doesn't have owner selection)
      formState.ownerId = drawerData.owner?.id || '';
      await tick();
      updateForm.requestSubmit();
    } else {
      // Create mode
      formState.ownerId = '';
      createForm.requestSubmit();
    }
  }

  /**
   * Handle lead delete
   */
  async function handleDelete() {
    if (!drawerData) return;
    if (!confirm(tr('confirmDeleteLead'))) return;

    formState.leadId = drawerData.id;
    await tick();
    deleteForm.requestSubmit();
  }

  /**
   * Handle lead convert
   */
  async function handleConvert() {
    if (!drawerData) return;

    formState.leadId = drawerData.id;
    await tick();
    convertForm.requestSubmit();
  }

  /**
   * Handle lead delete from row action
   * @param {any} lead
   */
  async function handleRowDelete(lead) {
    if (!confirm(tr('confirmDeleteLead'))) return;

    formState.leadId = lead.id;
    await tick();
    deleteForm.requestSubmit();
  }

  /**
   * Convert lead to form state for quick edit
   * @param {any} lead
   */
  function leadToFormState(lead) {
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
   * @param {any} lead
   * @param {string} field
   * @param {string} value
   */
  async function handleQuickEdit(lead, field, value) {
    // Populate form state with current lead data
    const currentState = leadToFormState(lead);

    // Update the specific field
    currentState[field] = value;

    // Copy to form state
    Object.assign(formState, currentState);

    await tick();
    updateForm.requestSubmit();
  }

  /**
   * Create enhance handler for form actions
   * @param {string} successKey - i18n key, resolved with the current language at toast time
   * @param {boolean} shouldCloseDrawer
   */
  function createEnhanceHandler(successKey, shouldCloseDrawer = true) {
    return () => {
      return async ({ result }) => {
        try {
          isSaving = false;
          if (result.type === 'success') {
            toast.success(tr(successKey));
            if (shouldCloseDrawer) {
              await closeDrawer();
            }
            await invalidateAll();
          } else if (result.type === 'failure') {
            // Server returns { errorKey, fieldErrors } so messages follow the UI language
            const data = /** @type {any} */ (result.data || {});
            const fieldErrors = Array.isArray(data.fieldErrors) ? data.fieldErrors : [];
            const contactMessages = fieldErrors
              .filter((/** @type {string} */ f) => f === 'email' || f === 'phone')
              .map((/** @type {string} */ f) => tr(f === 'email' ? 'invalidEmailFormat' : 'invalidPhoneFormat'));
            if (contactMessages.length > 0) {
              toast.error(contactMessages.join(' · '));
            } else {
              toast.error(tr(data.errorKey || 'operationFailed'));
            }
          } else if (result.type === 'error') {
            toast.error(tr('unexpectedError'));
          }
        } catch (error) {
          isSaving = false;
          toast.error(tr('errorProcessingResponse'));
        }
      };
    };
  }
</script>

<svelte:head>
  <title>{tr('leads')} - openCRM</title>
</svelte:head>

<PageHeader
  title={tr('leads')}
  subtitle="{tr('countOfTotal', { current: viewMode === 'kanban' ? totalLeadCount : filteredLeads.length, total: totalLeadCount })} {tr('leads')}"
>
  {#snippet actions()}
    <div class="flex items-center gap-2">
      <!-- Public/private pool tabs -->
      <div class="flex gap-1">
        <button
          type="button"
          onclick={() => togglePoolTab('public')}
          class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition-colors {poolPublicSelected
            ? 'bg-[var(--color-primary-default)] text-white'
            : 'bg-[var(--surface-sunken)] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)]'}"
        >
          {tr('publicPool')}
        </button>
        <button
          type="button"
          onclick={() => togglePoolTab('private')}
          class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition-colors {poolPrivateSelected
            ? 'bg-[var(--color-primary-default)] text-white'
            : 'bg-[var(--surface-sunken)] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)]'}"
        >
          {tr('privatePool')}
        </button>
      </div>

      <div class="mx-1 h-6 w-px bg-[var(--border-default)]"></div>

      <!-- View Toggle -->
      <ViewToggle view={viewMode} onchange={setViewMode} />

      <div class="mx-1 h-6 w-px bg-[var(--border-default)]"></div>

      <!-- Status Filter Chips - Using design system tokens -->
      <div class="flex gap-1">
        <button
          type="button"
          onclick={() => (statusChipFilter = 'ALL')}
          class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition-colors {statusChipFilter ===
          'ALL'
            ? 'bg-[var(--text-primary)] text-[var(--surface-default)]'
            : 'bg-[var(--surface-sunken)] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)]'}"
        >
          {tr('all')}
          <span
            class="rounded-full px-1.5 py-0.5 text-xs {statusChipFilter === 'ALL'
              ? 'bg-[var(--text-secondary)] text-[var(--surface-default)]'
              : 'bg-[var(--border-default)] text-[var(--text-tertiary)]'}"
          >
            {totalLeadCount}
          </span>
        </button>
        <button
          type="button"
          onclick={() => (statusChipFilter = 'open')}
          class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition-colors {statusChipFilter ===
          'open'
            ? 'bg-[var(--color-primary-default)] text-white'
            : 'bg-[var(--surface-sunken)] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)]'}"
        >
          {tr('open')}
          <span
            class="rounded-full px-1.5 py-0.5 text-xs {statusChipFilter === 'open'
              ? 'bg-[var(--color-primary-hover)] text-white/90'
              : 'bg-[var(--border-default)] text-[var(--text-tertiary)]'}"
          >
            {openCount}
          </span>
        </button>
        <button
          type="button"
          onclick={() => (statusChipFilter = 'lost')}
          class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition-colors {statusChipFilter ===
          'lost'
            ? 'bg-[var(--stage-lost)] text-white'
            : 'bg-[var(--surface-sunken)] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)]'}"
        >
          {tr('lost')}
          <span
            class="rounded-full px-1.5 py-0.5 text-xs {statusChipFilter === 'lost'
              ? 'bg-[var(--stage-lost)]/80 text-white/90'
              : 'bg-[var(--border-default)] text-[var(--text-tertiary)]'}"
          >
            {lostCount}
          </span>
        </button>
      </div>

      <div class="mx-1 h-6 w-px bg-[var(--border-default)]"></div>

      <!-- Filter Toggle Button -->
      <Button
        variant={filtersExpanded ? 'secondary' : 'outline'}
        size="sm"
        class="gap-2"
        onclick={() => (filtersExpanded = !filtersExpanded)}
      >
        <Filter class="h-4 w-4" />
        {tr('filters')}
        {#if activeFiltersCount > 0}
          <span
            class="rounded-full bg-[var(--color-primary-light)] px-1.5 py-0.5 text-xs font-medium text-[var(--color-primary-default)] dark:bg-[var(--color-primary-default)]/15"
          >
            {activeFiltersCount}
          </span>
        {/if}
      </Button>

      <!-- Column Visibility (only for table view) -->
      {#if viewMode === 'table'}
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            {#snippet child({ props })}
              <Button {...props} variant="outline" size="sm" class="gap-2">
                <Eye class="h-4 w-4" />
                {tr('columns')}
                {#if visibleColumns.length < columns.length}
                  <span
                    class="rounded-full bg-[var(--color-primary-light)] px-1.5 py-0.5 text-xs font-medium text-[var(--color-primary-default)] dark:bg-[var(--color-primary-default)]/15"
                  >
                    {visibleColumns.length}/{columns.length}
                  </span>
                {/if}
              </Button>
            {/snippet}
          </DropdownMenu.Trigger>
          <DropdownMenu.Content align="end" class="w-48">
            <DropdownMenu.Label>{tr('toggleColumns')}</DropdownMenu.Label>
            <DropdownMenu.Separator />
            {#each columns as column (column.key)}
              <DropdownMenu.CheckboxItem
                class=""
                checked={visibleColumns.includes(column.key)}
                disabled={column.canHide === false}
                onCheckedChange={() => toggleColumn(column.key)}
              >
                {column.label}
              </DropdownMenu.CheckboxItem>
            {/each}
          </DropdownMenu.Content>
        </DropdownMenu.Root>
      {/if}

      <!-- AI Assistant -->
      <Button
        variant="outline"
        size="sm"
        class="gap-2"
        onclick={() => (aiPanelOpen = !aiPanelOpen)}
      >
        <Sparkles class="h-4 w-4" />
        {tr('aiAssistant')}
      </Button>

      <Button onclick={openCreate}>
        <Plus class="mr-2 h-4 w-4" />
        {tr('newLead')}
      </Button>
    </div>
  {/snippet}
</PageHeader>

<div class="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
  <div class="flex min-h-0 min-w-0 flex-1 flex-col">
  <!-- Collapsible Filter Bar -->
  <FilterBar
    minimal={true}
    expanded={filtersExpanded}
    activeCount={activeFiltersCount}
    onClear={clearFilters}
    class="pb-4"
  >
    <SearchInput
      value={filters.search}
      placeholder={tr('searchLeads')}
      showLabel={false}
      onchange={(value) => updateFilters({ ...filters, search: value })}
      class="w-64"
    />
    <SelectFilter
      label={tr('source')}
      options={filterOptions.sources}
      value={filters.source || 'ALL'}
      onchange={(value) => updateFilters({ ...filters, source: value })}
      class="w-40"
    />
    <SelectFilter
      label={tr('rating')}
      options={filterOptions.ratings}
      value={filters.rating || 'ALL'}
      onchange={(value) => updateFilters({ ...filters, rating: value })}
      class="w-32"
    />
    <DateRangeFilter
      label={tr('created')}
      startDate={filters.created_at_gte}
      endDate={filters.created_at_lte}
      onchange={(start, end) =>
        updateFilters({ ...filters, created_at_gte: start, created_at_lte: end })}
      class="w-56"
    />
    <TagFilter
      tags={data.tags || []}
      value={filters.tags}
      onchange={(ids) => updateFilters({ ...filters, tags: ids })}
    />
  </FilterBar>

  <!-- Content: Table or Kanban -->
  {#if viewMode === 'kanban'}
    <!-- Kanban View -->
    <LeadKanban
      data={kanbanData}
      onStatusChange={handleKanbanStatusChange}
      onCardClick={(lead) => openLead(lead, true)}
    />
  {:else}
    <!-- Table View -->
    {#if filteredLeads.length === 0}
      <div class="flex flex-col items-center justify-center py-16 text-center">
        <div class="mb-4 flex size-16 items-center justify-center rounded-[var(--radius-xl)] bg-[var(--surface-sunken)]">
          <User class="size-8 text-[var(--text-tertiary)]" />
        </div>
        <h3 class="text-lg font-medium text-[var(--text-primary)]">{tr('noLeadsFound')}</h3>
        <p class="mt-1 text-sm text-[var(--text-secondary)]">{tr('createNewLead')}</p>
      </div>
    {:else}
      <!-- Desktop Table using CrmTable -->
      <div class="hidden md:block">
        <CrmTable
          data={filteredLeads}
          {columns}
          bind:visibleColumns
          onRowChange={handleRowChange}
          onRowClick={(row) => openLead(row)}
        >
          {#snippet emptyState()}
            <div class="flex flex-col items-center justify-center py-16 text-center">
              <div class="mb-4 flex size-12 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--surface-sunken)]">
                <User class="size-6 text-[var(--text-tertiary)]" />
              </div>
              <h3 class="text-lg font-medium text-[var(--text-primary)]">{tr('noLeadsFound')}</h3>
            </div>
          {/snippet}
        </CrmTable>
      </div>

      <!-- Mobile Card View -->
      <div class="divide-y divide-[var(--border-default)]/50 md:hidden">
        {#each filteredLeads as lead (lead.id)}
          <button
            type="button"
            class="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--color-primary-light)] dark:hover:bg-[var(--color-primary-default)]/5"
            onclick={() => openLead(lead)}
          >
            <div class="min-w-0 flex-1">
              <div class="flex items-start justify-between gap-2">
                <div>
                  <p class="text-sm font-medium text-[var(--text-primary)]">
                    {getFullName(lead)}
                  </p>
                  {#if lead.company}
                    <p class="text-sm text-[var(--text-secondary)]">
                      {typeof lead.company === 'object' ? lead.company.name : lead.company}
                    </p>
                  {/if}
                </div>
                <span
                  class="shrink-0 rounded-full px-2 py-0.5 text-xs font-medium {getOptionStyle(
                    lead.status,
                    leadStatusOptions
                  )}"
                >
                  {getOptionLabel(lead.status, leadStatusOptions, tr)}
                </span>
              </div>
              <div
                class="mt-2 flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]"
              >
                {#if lead.rating}
                  <span
                    class="rounded-full px-2 py-0.5 {getOptionStyle(
                      lead.rating,
                      leadRatingOptions
                    )}"
                  >
                    {getOptionLabel(lead.rating, leadRatingOptions, tr)}
                  </span>
                {/if}
                <span>{formatRelativeDate(lead.createdAt, i18n.lang)}</span>
              </div>
            </div>
          </button>
        {/each}

        <!-- Mobile new row button -->
        <button
          type="button"
          onclick={openCreate}
          class="flex w-full items-center gap-2 px-4 py-3 text-sm text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)]"
        >
          <Plus class="h-4 w-4" />
          {tr('new')}
        </button>
      </div>
    {/if}

    <!-- Pagination (only for table view) -->
    <Pagination
      page={pagination.page}
      limit={pagination.limit}
      total={pagination.total}
      onPageChange={handlePageChange}
      onLimitChange={handleLimitChange}
    />
  {/if}
  </div>

  {#if aiPanelOpen}
    <aside
      class="-mr-6 flex h-[520px] w-full shrink-0 flex-col overflow-hidden border border-[var(--border-default)] bg-[var(--surface-default)] shadow-sm md:-mr-8 lg:h-auto lg:w-[360px]"
    >
      <div
        class="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-default)] px-4 py-3"
      >
        <h2 class="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
          <Sparkles class="text-[var(--color-primary-default)] h-4 w-4" />
          {tr('aiAssistant')}
        </h2>
        <button
          type="button"
          aria-label="Close"
          class="text-muted-foreground hover:bg-muted hover:text-foreground flex h-8 w-8 items-center justify-center rounded-lg transition-colors"
          onclick={() => (aiPanelOpen = false)}
        >
          <X class="h-4 w-4" />
        </button>
      </div>
      <div class="min-h-0 flex-1">
        <NanobotFrame initialCrmModules={['leads']} collectPageContext={true} pageContext={agentPageContext} />
      </div>
    </aside>
  {/if}
</div>

<!-- Lead Drawer -->
<CrmDrawer
  bind:open={drawerOpen}
  onOpenChange={handleDrawerChange}
  class="w-[1200px] sm:max-w-[1200px]"
  data={currentDrawerData}
  columns={drawerColumnsWithOptions}
  visibleAdditionalCount={8}
  titleKey="title"
  titlePlaceholder={drawerMode === 'create' ? tr('leadTitle') : tr('untitledLead')}
  headerLabel={drawerMode === 'create' ? tr('newLead') : tr('leadLabel')}
  mode={drawerMode}
  loading={drawerLoading}
  onFieldChange={handleDrawerFieldChange}
  onDelete={drawerMode !== 'create' ? handleDrawerDelete : undefined}
  onClose={closeDrawer}
>
  {#snippet activitySection()}
    {#if drawerMode !== 'create' && drawerData}
      <CommentSection
        entityId={drawerData.id}
        entityType="leads"
        initialComments={drawerData.comments || []}
        currentUserEmail={currentUser?.email}
        isAdmin={currentUser?.organizations?.some(o => o.role === 'ADMIN')}
      />
    {/if}
  {/snippet}

  {#snippet footerActions()}
    {#if drawerMode === 'create'}
      <Button variant="outline" onclick={closeDrawer}>{tr('cancel')}</Button>
      <Button onclick={handleCreateLead} disabled={isSaving}>
        {#if isSaving}
          <Loader2 class="mr-2 h-4 w-4 animate-spin" />
          {tr('creating')}
        {:else}
          {tr('createLead')}
        {/if}
      </Button>
    {:else}
      <Button variant="outline" onclick={closeDrawer} disabled={isSaving}>{tr('cancel')}</Button>
      {#if drawerData?.status !== 'converted'}
        <Button variant="outline" onclick={handleDrawerConvert} disabled={isSaving}>
          <ArrowRightCircle class="mr-2 h-4 w-4" />
          {tr('convert')}
        </Button>
      {/if}
      <Button onclick={handleDrawerUpdate} disabled={isSaving}>
        {#if isSaving}
          <Loader2 class="mr-2 h-4 w-4 animate-spin" />
          {tr('saving')}
        {:else}
          {tr('save')}
        {/if}
      </Button>
    {/if}
  {/snippet}
</CrmDrawer>

<!-- Hidden forms for server actions -->
<form
  method="POST"
  action="/leads?/create"
  bind:this={createForm}
  use:enhance={createEnhanceHandler('leadCreated')}
  class="hidden"
>
  <!-- Core Information -->
  <input type="hidden" name="salutation" value={formState.salutation} />
  <input type="hidden" name="firstName" value={formState.firstName} />
  <input type="hidden" name="lastName" value={formState.lastName} />
  <input type="hidden" name="email" value={formState.email} />
  <input type="hidden" name="phone" value={formState.phone} />
  <input type="hidden" name="company" value={formState.company} />
  <input type="hidden" name="title" value={formState.title} />
  <input type="hidden" name="jobTitle" value={formState.jobTitle} />
  <input type="hidden" name="website" value={formState.website} />
  <input type="hidden" name="linkedinUrl" value={formState.linkedinUrl} />
  <!-- Sales Pipeline -->
  <input type="hidden" name="status" value={formState.status} />
  <input type="hidden" name="source" value={formState.source} />
  <input type="hidden" name="industry" value={formState.industry} />
  <input type="hidden" name="rating" value={formState.rating} />
  <input type="hidden" name="opportunityAmount" value={formState.opportunityAmount} />
  <input type="hidden" name="currency" value={formState.currency} />
  <input type="hidden" name="probability" value={formState.probability} />
  <input type="hidden" name="closeDate" value={formState.closeDate} />
  <!-- Address -->
  <input type="hidden" name="addressLine" value={formState.addressLine} />
  <input type="hidden" name="city" value={formState.city} />
  <input type="hidden" name="state" value={formState.state} />
  <input type="hidden" name="postcode" value={formState.postcode} />
  <input type="hidden" name="country" value={formState.country} />
  <!-- Activity -->
  <input type="hidden" name="lastContacted" value={formState.lastContacted} />
  <input type="hidden" name="nextFollowUp" value={formState.nextFollowUp} />
  <input type="hidden" name="description" value={formState.description} />
  <!-- Assignment -->
  <input type="hidden" name="ownerId" value={formState.ownerId} />
  <input type="hidden" name="assignedTo" value={JSON.stringify(formState.assignedTo)} />
  <input type="hidden" name="teams" value={JSON.stringify(formState.teams)} />
  <input type="hidden" name="contacts" value={JSON.stringify(formState.contacts)} />
  <input type="hidden" name="tags" value={JSON.stringify(formState.tags)} />
</form>

<form
  method="POST"
  action="/leads?/update"
  bind:this={updateForm}
  use:enhance={createEnhanceHandler('leadUpdated')}
  class="hidden"
>
  <input type="hidden" name="leadId" value={formState.leadId} />
  <!-- Core Information -->
  <input type="hidden" name="salutation" value={formState.salutation} />
  <input type="hidden" name="firstName" value={formState.firstName} />
  <input type="hidden" name="lastName" value={formState.lastName} />
  <input type="hidden" name="email" value={formState.email} />
  <input type="hidden" name="phone" value={formState.phone} />
  <input type="hidden" name="company" value={formState.company} />
  <input type="hidden" name="title" value={formState.title} />
  <input type="hidden" name="jobTitle" value={formState.jobTitle} />
  <input type="hidden" name="website" value={formState.website} />
  <input type="hidden" name="linkedinUrl" value={formState.linkedinUrl} />
  <!-- Sales Pipeline -->
  <input type="hidden" name="status" value={formState.status} />
  <input type="hidden" name="source" value={formState.source} />
  <input type="hidden" name="industry" value={formState.industry} />
  <input type="hidden" name="rating" value={formState.rating} />
  <input type="hidden" name="opportunityAmount" value={formState.opportunityAmount} />
  <input type="hidden" name="currency" value={formState.currency} />
  <input type="hidden" name="probability" value={formState.probability} />
  <input type="hidden" name="closeDate" value={formState.closeDate} />
  <!-- Address -->
  <input type="hidden" name="addressLine" value={formState.addressLine} />
  <input type="hidden" name="city" value={formState.city} />
  <input type="hidden" name="state" value={formState.state} />
  <input type="hidden" name="postcode" value={formState.postcode} />
  <input type="hidden" name="country" value={formState.country} />
  <!-- Activity -->
  <input type="hidden" name="lastContacted" value={formState.lastContacted} />
  <input type="hidden" name="nextFollowUp" value={formState.nextFollowUp} />
  <input type="hidden" name="description" value={formState.description} />
  <!-- Assignment -->
  <input type="hidden" name="ownerId" value={formState.ownerId} />
  <input type="hidden" name="assignedTo" value={JSON.stringify(formState.assignedTo)} />
  <input type="hidden" name="teams" value={JSON.stringify(formState.teams)} />
  <input type="hidden" name="contacts" value={JSON.stringify(formState.contacts)} />
  <input type="hidden" name="tags" value={JSON.stringify(formState.tags)} />
</form>

<form
  method="POST"
  action="/leads?/delete"
  bind:this={deleteForm}
  use:enhance={createEnhanceHandler('leadDeleted')}
  class="hidden"
>
  <input type="hidden" name="leadId" value={formState.leadId} />
</form>

<form
  method="POST"
  action="/leads?/convert"
  bind:this={convertForm}
  use:enhance={createEnhanceHandler('leadConverted')}
  class="hidden"
>
  <input type="hidden" name="leadId" value={formState.leadId} />
</form>

  <form
    method="POST"
    action="/leads?/updateStatus"
    bind:this={updateStatusForm}
    use:enhance={createEnhanceHandler('leadStatusUpdated', false)}
    class="hidden"
  >
    <input type="hidden" name="leadId" bind:value={kanbanFormState.leadId} />
    <input type="hidden" name="status" bind:value={kanbanFormState.status} />
  </form>

  <!-- 自动刷新组件 -->
  <AutoRefresh interval={3000} enabled={!drawerOpen} />
