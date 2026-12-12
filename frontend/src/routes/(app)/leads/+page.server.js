/**
 * Open Leads Page - API Version
 *
 * Migrated from Prisma to Django REST API
 * Django endpoint: GET /api/leads/
 *
 * Django LeadListView returns leads separated into:
 * - open_leads: { leads_count, open_leads: [...] } - excludes status='closed'
 * - close_leads: { leads_count, close_leads: [...] } - only status='closed'
 *
 * Valid Django LEAD_STATUS values: assigned, in process, converted, recycled, closed
 */

import { error, fail, redirect } from '@sveltejs/kit';
import { apiRequest } from '$lib/api-helpers.js';

/**
 * DRF validation errors thrown by apiRequest surface as
 * "field: message; field2: message". Extract just the field names so the
 * client can show localized, field-specific messages. Returns [] for
 * non-validation failures (auth, 5xx, network, ...).
 * @param {unknown} err
 * @returns {string[]}
 */
function extractFieldErrors(err) {
  const message = err instanceof Error ? err.message : '';
  if (!message) return [];
  return message
    .split(';')
    .map((part) => (part.split(':')[0] || '').trim())
    .filter((field) => /^[a-z_]+$/.test(field));
}

/** @type {import('./$types').PageServerLoad} */
export async function load({ url, cookies, locals }) {
  const user = locals.user;
  const org = locals.org;

  if (!org) {
    // If no org context, redirect to org selection page
    throw redirect(307, '/org');
  }

  // Parse view mode from URL
  const viewMode = url.searchParams.get('viewMode') || 'table';

  // Parse pagination params from URL
  const page = parseInt(url.searchParams.get('page') || '1');
  const limit = parseInt(url.searchParams.get('limit') || '10');

  // Public/private pool filter (only accepted values are forwarded)
  const poolParam = url.searchParams.get('pool');
  const pool = ['public', 'private', 'all'].includes(poolParam) ? poolParam : '';

  // Parse filter params from URL
  const filters = {
    search: url.searchParams.get('search') || '',
    status: url.searchParams.get('status') || '',
    source: url.searchParams.get('source') || '',
    rating: url.searchParams.get('rating') || '',
    assigned_to: url.searchParams.getAll('assigned_to'),
    tags: url.searchParams.getAll('tags'),
    created_at_gte: url.searchParams.get('created_at_gte') || '',
    created_at_lte: url.searchParams.get('created_at_lte') || ''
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

    // Django leads endpoint with filter params
    const queryString = queryParams.toString();
    const kanbanQueryString = kanbanQueryParams.toString();

    // Fetch data based on view mode + form options for drawer.
    // NOTE: /users/ and /teams/ are ADMIN-only on the backend (403 for USER role),
    // which left the drawer's Assigned To / Teams pickers empty for non-admin users.
    // /users/get-teams-and-users/ is available to any authenticated member and
    // returns both `profiles` and `teams` for the current org.
    const [response, tagsResponse, kanbanResponse, teamUsersRes, contactsResponse] =
      await Promise.all([
        apiRequest(`/leads/${queryString ? `?${queryString}` : ''}`, {}, { cookies, org }),
        apiRequest('/tags/', {}, { cookies, org }).catch(() => ({ tags: [] })),
        viewMode === 'kanban'
          ? apiRequest(
              `/leads/kanban/${kanbanQueryString ? `?${kanbanQueryString}` : ''}`,
              {},
              { cookies, org }
            ).catch(() => null)
          : Promise.resolve(null),
        // Form options for drawer (preload server-side to avoid client-side auth issues)
        apiRequest('/users/get-teams-and-users/', {}, { cookies, org }).catch(() => ({
          profiles: [],
          teams: []
        })),
        apiRequest('/contacts/', {}, { cookies, org }).catch(() => ({ contact_obj_list: [] }))
      ]);

    // Handle Django response format
    // Django returns: { open_leads: { leads_count, open_leads: [...] }, close_leads: {...}, ... }
    let leads = [];

    if (response.open_leads && response.open_leads.open_leads) {
      // Django returns nested structure: open_leads.open_leads
      leads = response.open_leads.open_leads || [];
    } else if (response.results) {
      // Standard Django pagination
      leads = response.results;
    } else if (Array.isArray(response)) {
      // Direct array response
      leads = response;
    }

    // Transform Django leads to match Prisma structure - optimized
    const transformedLeads = [];
    for (const lead of leads) {
      // Pre-calculate common values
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
        assignedTo: lead.assigned_to ? lead.assigned_to.map((u) => u.id) : [],
        teams: lead.teams ? lead.teams.map((t) => t.id) : [],

        // Related data
        contacts: lead.contacts ? lead.contacts.map((c) => c.id) : [],
        tags: lead.tags ? lead.tags.map((t) => t.id) : [],
        comments: lead.lead_comments || [],
        attachments: lead.lead_attachment || []
      });
    }

    // Get total count from response
    const total = response.open_leads?.leads_count || response.count || transformedLeads.length;

    // Extract tags from response - optimized
    const tags = [];
    const tagsData = tagsResponse.tags || [];
    for (const t of tagsData) {
      tags.push({
        id: t.id,
        name: t.name,
        color: t.color || 'blue'
      });
    }

    // Extract form options from responses.
    // `get-teams-and-users` returns `profiles` (active org members) and `teams`,
    // and is available to every authenticated member (unlike /users/ and /teams/).
    const users = teamUsersRes?.profiles || teamUsersRes?.active_users?.active_users || [];
    const teams = teamUsersRes?.teams || [];
    const contacts = contactsResponse?.contact_obj_list || contactsResponse?.results || [];

    // Pre-loaded form options for drawer (avoids client-side auth issues) - optimized
    const formUsers = [];
    for (const u of users) {
      const email = u.user_details?.email || u.email || 'Unknown';
      formUsers.push({
        id: u.id,
        email,
        name: email
      });
    }

    const formTeams = [];
    for (const t of teams) {
      formTeams.push({
        id: t.id,
        name: t.name
      });
    }

    const formContacts = [];
    for (const c of contacts) {
      formContacts.push({
        id: c.id,
        name: `${c.first_name || ''} ${c.last_name || ''}`.trim() || c.email,
        email: c.email
      });
    }

    return {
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
      isAdmin: locals.profile?.role === 'ADMIN',
      kanbanData: kanbanResponse,
      // `labelKey` is resolved by the client with the current i18n language;
      // `label` stays as a language-neutral English fallback.
      filterOptions: {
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
      },
      // Pre-loaded form options for drawer (avoids client-side auth issues)
      formOptions: {
        users: formUsers,
        teams: formTeams,
        contacts: formContacts
      }
    };
  } catch (err) {
    console.error('Error fetching leads from API:', err);
    throw error(500, `Failed to fetch leads: ${err.message}`);
  }
}

/** @type {import('./$types').Actions} */
export const actions = {
  create: async ({ request, locals, cookies }) => {
    // Valid Django choices
    const validSources = [
      'call',
      'email',
      'existing customer',
      'partner',
      'public relations',
      'compaign',
      'other'
    ];
    const validStatuses = ['assigned', 'in process', 'converted', 'recycled', 'closed'];
    const validRatings = ['A', 'B', 'C', 'D'];

    try {
      const form = await request.formData();

      // Core Information
      const salutation = form.get('salutation')?.toString().trim() || '';
      const firstName = form.get('firstName')?.toString().trim();
      const lastName = form.get('lastName')?.toString().trim();
      const email = form.get('email')?.toString().trim();
      const phone = form.get('phone')?.toString().trim() || '';
      const company = form.get('company')?.toString().trim() || null;
      const title = form.get('title')?.toString().trim() || '';
      const jobTitle = form.get('jobTitle')?.toString().trim() || '';
      const website = form.get('website')?.toString().trim() || '';
      const linkedinUrl = form.get('linkedinUrl')?.toString().trim() || '';

      // Sales Pipeline
      // Convert uppercase underscore format (IN_PROCESS) to Django format (in process)
      const statusRaw =
        form.get('status')?.toString().trim().toLowerCase().replace(/_/g, ' ') || '';
      const status = validStatuses.includes(statusRaw) ? statusRaw : 'assigned';
      const sourceRaw = form.get('source')?.toString().trim().toLowerCase() || '';
      const source = validSources.includes(sourceRaw) ? sourceRaw : null;
      const industry = form.get('industry')?.toString().trim() || '';
      const ratingRaw = form.get('rating')?.toString().trim().toUpperCase() || '';
      const rating = validRatings.includes(ratingRaw) ? ratingRaw : null;
      const opportunityAmount = form.get('opportunityAmount')?.toString().trim() || null;
      const currency = form.get('currency')?.toString().trim() || null;
      const probability = form.get('probability')?.toString().trim() || null;
      const closeDate = form.get('closeDate')?.toString().trim() || null;

      // Address
      const addressLine = form.get('addressLine')?.toString().trim() || '';
      const city = form.get('city')?.toString().trim() || '';
      const state = form.get('state')?.toString().trim() || '';
      const postcode = form.get('postcode')?.toString().trim() || '';
      const country = form.get('country')?.toString().trim() || '';

      // Activity
      const lastContacted = form.get('lastContacted')?.toString().trim() || null;
      const nextFollowUp = form.get('nextFollowUp')?.toString().trim() || null;
      const description = form.get('description')?.toString().trim() || '';
      const ownerId = form.get('ownerId')?.toString();

      // Assignment (multi-select arrays)
      const assignedToRaw = form.get('assignedTo')?.toString() || '[]';
      const teamsRaw = form.get('teams')?.toString() || '[]';
      const contactsRaw = form.get('contacts')?.toString() || '[]';
      const tagsRaw = form.get('tags')?.toString() || '[]';

      /** @type {string[]} */
      let assignedTo = [];
      /** @type {string[]} */
      let teams = [];
      /** @type {string[]} */
      let contacts = [];
      /** @type {string[]} */
      let tags = [];

      try {
        assignedTo = JSON.parse(assignedToRaw);
        teams = JSON.parse(teamsRaw);
        contacts = JSON.parse(contactsRaw);
        tags = JSON.parse(tagsRaw);
      } catch (e) {
        // If parsing fails, use empty arrays
      }

      if (!title) {
        return fail(400, { errorKey: 'leadTitleRequired' });
      }

      // Use assignedTo array if provided, otherwise fall back to ownerId
      const finalAssignedTo = assignedTo.length > 0 ? assignedTo : ownerId ? [ownerId] : [];

      const leadData = {
        // Core Information (title is required, others optional)
        title,
        description,
        // Sales Pipeline
        status,
        assigned_to: finalAssignedTo,
        teams: teams,
        contacts: contacts,
        tags: tags,
        org: locals.org.id
      };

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

      // Only include optional fields if they have valid values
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

      await apiRequest(
        '/leads/',
        {
          method: 'POST',
          body: leadData
        },
        { cookies, org: locals.org }
      );

      return { success: true };
    } catch (err) {
      console.error('Error creating lead:', err);
      return fail(400, { errorKey: 'failedToCreateLead', fieldErrors: extractFieldErrors(err) });
    }
  },

  update: async ({ request, locals, cookies }) => {
    // Valid Django choices
    const validSources = [
      'call',
      'email',
      'existing customer',
      'partner',
      'public relations',
      'compaign',
      'other'
    ];
    const validStatuses = ['assigned', 'in process', 'converted', 'recycled', 'closed'];
    const validRatings = ['A', 'B', 'C', 'D'];

    try {
      const form = await request.formData();
      const leadId = form.get('leadId')?.toString();

      // Core Information
      const salutation = form.get('salutation')?.toString().trim() || '';
      const firstName = form.get('firstName')?.toString().trim();
      const lastName = form.get('lastName')?.toString().trim();
      const email = form.get('email')?.toString().trim();
      const phone = form.get('phone')?.toString().trim() || '';
      const company = form.get('company')?.toString().trim() || null;
      const title = form.get('title')?.toString().trim() || '';
      const jobTitle = form.get('jobTitle')?.toString().trim() || '';
      const website = form.get('website')?.toString().trim() || '';
      const linkedinUrl = form.get('linkedinUrl')?.toString().trim() || '';

      // Sales Pipeline
      // Convert uppercase underscore format (IN_PROCESS) to Django format (in process)
      const statusRaw =
        form.get('status')?.toString().trim().toLowerCase().replace(/_/g, ' ') || '';
      const status = validStatuses.includes(statusRaw) ? statusRaw : null;
      const sourceRaw = form.get('source')?.toString().trim().toLowerCase() || '';
      const source = validSources.includes(sourceRaw) ? sourceRaw : null;
      const industry = form.get('industry')?.toString().trim() || '';
      const ratingRaw = form.get('rating')?.toString().trim().toUpperCase() || '';
      const rating = validRatings.includes(ratingRaw) ? ratingRaw : null;
      const opportunityAmount = form.get('opportunityAmount')?.toString().trim() || null;
      const currency = form.get('currency')?.toString().trim() || null;
      const probability = form.get('probability')?.toString().trim() || null;
      const closeDate = form.get('closeDate')?.toString().trim() || null;

      // Address
      const addressLine = form.get('addressLine')?.toString().trim() || '';
      const city = form.get('city')?.toString().trim() || '';
      const state = form.get('state')?.toString().trim() || '';
      const postcode = form.get('postcode')?.toString().trim() || '';
      const country = form.get('country')?.toString().trim() || '';

      // Activity
      const lastContacted = form.get('lastContacted')?.toString().trim() || null;
      const nextFollowUp = form.get('nextFollowUp')?.toString().trim() || null;
      const description = form.get('description')?.toString().trim() || '';
      const ownerId = form.get('ownerId')?.toString();

      // Assignment (multi-select arrays)
      const assignedToRaw = form.get('assignedTo')?.toString() || '[]';
      const teamsRaw = form.get('teams')?.toString() || '[]';
      const contactsRaw = form.get('contacts')?.toString() || '[]';
      const tagsRaw = form.get('tags')?.toString() || '[]';

      /** @type {string[]} */
      let assignedTo = [];
      /** @type {string[]} */
      let teams = [];
      /** @type {string[]} */
      let contacts = [];
      /** @type {string[]} */
      let tags = [];

      try {
        assignedTo = JSON.parse(assignedToRaw);
        teams = JSON.parse(teamsRaw);
        contacts = JSON.parse(contactsRaw);
        tags = JSON.parse(tagsRaw);
      } catch (e) {
        // If parsing fails, use empty arrays
      }

      if (!leadId || !title) {
        return fail(400, { errorKey: 'leadIdAndTitleRequired' });
      }

      // Use assignedTo array if provided, otherwise fall back to ownerId
      const finalAssignedTo = assignedTo.length > 0 ? assignedTo : ownerId ? [ownerId] : [];

      const leadData = {
        // Core Information (title is required, others optional)
        title,
        description,
        assigned_to: finalAssignedTo,
        teams: teams,
        contacts: contacts,
        tags: tags,
        org: locals.org.id
      };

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
      if (status) leadData.status = status;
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

      await apiRequest(
        `/leads/${leadId}/`,
        {
          method: 'PATCH',
          body: leadData
        },
        { cookies, org: locals.org }
      );

      return { success: true };
    } catch (err) {
      console.error('Error updating lead:', err);
      return fail(400, { errorKey: 'failedToUpdateLead', fieldErrors: extractFieldErrors(err) });
    }
  },

  delete: async ({ request, locals, cookies }) => {
    try {
      const form = await request.formData();
      const leadId = form.get('leadId')?.toString();

      if (!leadId) {
        return fail(400, { error: 'Lead ID is required.' });
      }

      await apiRequest(`/leads/${leadId}/`, { method: 'DELETE' }, { cookies, org: locals.org });

      return { success: true };
    } catch (err) {
      console.error('Error deleting lead:', err);
      return fail(400, { errorKey: 'failedToDeleteLead', fieldErrors: extractFieldErrors(err) });
    }
  },

  convert: async ({ request, locals, cookies }) => {
    try {
      const form = await request.formData();
      const leadId = form.get('leadId')?.toString();

      if (!leadId) {
        return fail(400, { error: 'Lead ID is required.' });
      }

      await apiRequest(
        `/leads/${leadId}/`,
        {
          method: 'PATCH',
          body: { status: 'converted' }
        },
        { cookies, org: locals.org }
      );

      return { success: true };
    } catch (err) {
      console.error('Error converting lead:', err);
      return fail(400, { errorKey: 'failedToConvertLead', fieldErrors: extractFieldErrors(err) });
    }
  },

  duplicate: async ({ request, locals, cookies }) => {
    try {
      const form = await request.formData();
      const leadId = form.get('leadId')?.toString();

      if (!leadId) {
        return fail(400, { error: 'Lead ID is required.' });
      }

      // Fetch the original lead
      const originalLead = await apiRequest(
        `/leads/${leadId}/`,
        { method: 'GET' },
        { cookies, org: locals.org }
      );

      // Create a copy with modified title
      const leadData = {
        title: `${originalLead.title || 'Lead'} (Copy)`,
        description: originalLead.description || '',
        status: 'assigned',
        org: locals.org.id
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
      if (originalLead.opportunity_amount)
        leadData.opportunity_amount = originalLead.opportunity_amount;
      if (originalLead.currency) leadData.currency = originalLead.currency;
      if (originalLead.probability) leadData.probability = originalLead.probability;
      if (originalLead.address_line) leadData.address_line = originalLead.address_line;
      if (originalLead.city) leadData.city = originalLead.city;
      if (originalLead.state) leadData.state = originalLead.state;
      if (originalLead.postcode) leadData.postcode = originalLead.postcode;
      if (originalLead.country) leadData.country = originalLead.country;

      await apiRequest(
        '/leads/',
        {
          method: 'POST',
          body: leadData
        },
        { cookies, org: locals.org }
      );

      return { success: true };
    } catch (err) {
      console.error('Error duplicating lead:', err);
      return fail(500, { error: 'Failed to duplicate lead' });
    }
  },

  /**
   * Update lead status (used for kanban drag-drop)
   */
  updateStatus: async ({ request, locals, cookies }) => {
    // Valid Django status choices
    const validStatuses = ['assigned', 'in process', 'converted', 'recycled', 'closed'];

    try {
      const form = await request.formData();
      const leadId = form.get('leadId')?.toString();
      const statusRaw =
        form.get('status')?.toString().trim().toLowerCase().replace(/_/g, ' ') || '';
      const status = validStatuses.includes(statusRaw) ? statusRaw : null;

      if (!leadId) {
        return fail(400, { error: 'Lead ID is required.' });
      }

      if (!status) {
        return fail(400, { errorKey: 'validStatusRequired' });
      }

      await apiRequest(
        `/leads/${leadId}/move/`,
        {
          method: 'PATCH',
          body: { status }
        },
        { cookies, org: locals.org }
      );

      return { success: true };
    } catch (err) {
      console.error('Error updating lead status:', err);
      return fail(400, {
        errorKey: 'failedToUpdateLeadStatus',
        fieldErrors: extractFieldErrors(err)
      });
    }
  },

  /**
   * Get single lead details (for kanban card click)
   */
  getLead: async ({ request, locals, cookies }) => {
    try {
      const form = await request.formData();
      const leadId = form.get('leadId')?.toString();

      if (!leadId) {
        return fail(400, { error: 'Lead ID is required.' });
      }

      const response = await apiRequest(
        `/leads/${leadId}/`,
        { method: 'GET' },
        { cookies, org: locals.org }
      );

      // Django API returns { lead_obj: {...}, attachments: [...], comments: [...], ... }
      const lead = response.lead_obj;

      // Handle status - could be string, object, or null
      let statusValue = 'ASSIGNED';
      if (lead.status) {
        if (typeof lead.status === 'string') {
          statusValue = lead.status.toUpperCase().replace(/ /g, '_');
        } else if (typeof lead.status === 'object' && lead.status.value) {
          // Handle case where status is an object like { value: 'assigned', label: 'Assigned' }
          statusValue = String(lead.status.value).toUpperCase().replace(/ /g, '_');
        } else if (typeof lead.status === 'object' && lead.status.name) {
          statusValue = String(lead.status.name).toUpperCase().replace(/ /g, '_');
        }
      }

      // Transform to frontend format
      const transformedLead = {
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
        assignedTo: (lead.assigned_to || []).map((/** @type {any} */ u) => u.id),
        teams: (lead.teams || []).map((/** @type {any} */ t) => t.id),
        contacts: (lead.contacts || []).map((/** @type {any} */ c) => c.id),
        tags: (lead.tags || []).map((/** @type {any} */ t) => t.id),
        comments: lead.lead_comments || [],
        attachments: lead.lead_attachment || []
      };

      return { success: true, lead: transformedLead };
    } catch (err) {
      console.error('Error fetching lead:', err);
      return fail(500, { error: 'Failed to fetch lead' });
    }
  }
};
