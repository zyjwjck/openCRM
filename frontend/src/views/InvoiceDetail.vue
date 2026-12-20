<script setup lang="ts">
/**
 * Invoice detail / edit —— Vue port of
 * `frontend/src/routes/(app)/invoices/[id]/+page.svelte` + `+page.server.js`.
 *
 * The legacy SvelteKit `load()` ran on the server; here the same five
 * endpoints run in parallel inside `loadData()`. The legacy form actions
 * (`?/update`, `?/cancel`, `?/send`, `?/downloadPdf`) are replaced by direct
 * `api` calls with the same URLs and the same toasts.
 *
 * The legacy page renders the shared `InvoiceViewPage` component in view mode.
 * Vue has no counterpart for it, so its DOM and CSS are inlined below (class
 * names kept verbatim) instead of adding a new shared component.
 */
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { toast } from 'vue-sonner';
import { ArrowLeft, Ban, Building2, Download, FileText, Pencil, Plus, Printer, Save, Send, Trash2, User, AlertCircle } from 'lucide-vue-next';
import Button from '@/components/ui/button/Button.vue';
import Input from '@/components/ui/input/Input.vue';
import Label from '@/components/ui/label/Label.vue';
import Textarea from '@/components/ui/textarea/Textarea.vue';
import Select from '@/components/ui/select/Select.vue';
import AlertDialog from '@/components/ui/alert-dialog/AlertDialog.vue';
import Separator from '@/components/ui/separator/Separator.vue';
import Card from '@/components/ui/card/Card.vue';
import CardContent from '@/components/ui/card/CardContent.vue';
import api, { normalizeError } from '@/api';
import { formatCurrency, formatDate } from '@/lib/formatting';
import { createLoadTracker } from '@/lib/loading';
import { t, lang } from '@/lib/i18n';
import { setPageMeta } from '@/lib/utils';
import { CURRENCY_CODES } from '@/lib/constants/filters';

const route = useRoute();
const router = useRouter();

/** Reactive translation helper: re-renders when the UI language changes. */
const tr = (key: string, params?: Record<string, string | number>) => t(key, params, lang.value);

// Currency options
const currencyOptions = CURRENCY_CODES.filter((c) => c.value);

// Payment terms options
const PAYMENT_TERMS = [
  { value: 'DUE_ON_RECEIPT', label: tr('due_on_receipt') },
  { value: 'NET_15', label: tr('net_15') },
  { value: 'NET_30', label: tr('net_30') },
  { value: 'NET_45', label: tr('net_45') },
  { value: 'NET_60', label: tr('net_60') },
  { value: 'CUSTOM', label: tr('custom') }
];

// Status colors - using design system tokens
const STATUS_COLORS: Record<string, string> = {
  Draft: 'bg-[var(--surface-sunken)] text-[var(--text-secondary)]',
  Sent: 'bg-[var(--stage-contacted-bg)] text-[var(--stage-contacted)] dark:bg-[var(--stage-contacted)]/15',
  Viewed: 'bg-[var(--stage-qualified-bg)] text-[var(--stage-qualified)] dark:bg-[var(--stage-qualified)]/15',
  Partially_Paid: 'bg-[var(--stage-negotiation-bg)] text-[var(--stage-negotiation)] dark:bg-[var(--stage-negotiation)]/15',
  Paid: 'bg-[var(--color-success-light)] text-[var(--color-success-default)] dark:bg-[var(--color-success-default)]/15',
  Overdue: 'bg-[var(--color-negative-light)] text-[var(--color-negative-default)] dark:bg-[var(--color-negative-default)]/15',
  Pending: 'bg-[var(--color-primary-light)] text-[var(--color-primary-default)] dark:bg-[var(--color-primary-default)]/15',
  Cancelled: 'bg-[var(--surface-sunken)] text-[var(--text-tertiary)]'
};

// Status options for dropdown
const INVOICE_STATUS_OPTIONS = computed(() => [
  { value: 'Draft', label: tr('draft') },
  { value: 'Sent', label: tr('sent') },
  { value: 'Viewed', label: tr('viewed') },
  { value: 'Paid', label: tr('paid') },
  { value: 'Partially_Paid', label: tr('partially_paid') },
  { value: 'Overdue', label: tr('overdue') },
  { value: 'Pending', label: tr('pending') },
  { value: 'Cancelled', label: tr('cancelled') }
]);

interface LineItemForm {
  id: string;
  name: string;
  description: string;
  quantity: number;
  rate: number;
  amount: number;
}

function newLineItem(): LineItemForm {
  return {
    id:
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `line-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    name: '',
    description: '',
    quantity: 1,
    rate: 0,
    amount: 0
  };
}

// Form state - synced from the loaded invoice
const invoice = ref<Record<string, any>>({});
const lineItems = ref<LineItemForm[]>([]);
// Track synced invoice ID to detect data changes
const syncedInvoiceId = ref('');

// Current tab (view or edit)
const currentTab = ref<'view' | 'edit'>('view');

// Edit mode (for legacy compatibility)
const isEditing = computed(() => currentTab.value === 'edit');

const isSaving = ref(false);
const isDownloadingPdf = ref(false);
const cancelDialogOpen = ref(false);
const taxRate = ref(0);

// ---------------------------------------------------------------------------
// Legacy server load(), reproduced client-side
// ---------------------------------------------------------------------------

const data = ref<Record<string, any>>({
  invoice: {} as any,
  accounts: [] as any[],
  contacts: [] as any[],
  company: {} as any,
  template: {} as any
});

/**
 * 数据尚未到达时不要渲染空状态：旧版是 SSR，首屏直接带数据，
 * 而 SPA 会先渲染一帧空表单，再被真实数据替换。
 */
const isLoading = ref(true);
const loadTracker = createLoadTracker();

/**
 * 加载失败（旧版 server load 直接 `throw error(500)`，SvelteKit 回退到无样式表的
 * 裸错误页，见 known-fixes #16）。Vue 端在应用外壳内渲染同样的错误信息。
 */
const loadError = ref('');

const invoiceId = computed(() => {
  const raw = route.params.id;
  return Array.isArray(raw) ? String(raw[0] ?? '') : String(raw ?? '');
});

async function loadData() {
  loadTracker.begin();

  try {
    // Fetch invoice, accounts, contacts, org settings, and templates in parallel
    const [invoiceRes, accountsRes, contactsRes, orgSettingsRes, templatesRes] = await Promise.all([
      api.get(`/invoices/${invoiceId.value}/`),
      api.get('/accounts/').catch(() => ({})),
      api.get('/contacts/').catch(() => ({})),
      api.get('/org/settings/').catch(() => ({})),
      api.get('/invoices/templates/').catch(() => ({}))
    ]);

    // API returns { invoice: {...}, attachments: [...], comments: [...], history: [...] }
    const invoiceAny: any = invoiceRes;
    const invoiceData = invoiceAny.invoice || invoiceAny;

    // Transform invoice
    const invoice = {
      id: invoiceData.id,
      invoiceNumber: invoiceData.invoice_number,
      invoiceTitle: invoiceData.invoice_title || '',
      status: invoiceData.status,
      // CRM relationships
      accountId: invoiceData.account?.id || '',
      contactId: invoiceData.contact?.id || '',
      opportunityId: invoiceData.opportunity?.id || '',
      // Client details
      clientName: invoiceData.client_name || '',
      clientEmail: invoiceData.client_email || '',
      clientPhone: invoiceData.client_phone || '',
      clientAddressLine: invoiceData.client_address_line || '',
      clientCity: invoiceData.client_city || '',
      clientState: invoiceData.client_state || '',
      clientPostcode: invoiceData.client_postcode || '',
      clientCountry: invoiceData.client_country || '',
      // Financial
      subtotal: invoiceData.subtotal || '0.00',
      discountType: invoiceData.discount_type || '',
      discountValue: invoiceData.discount_value || '0',
      discountAmount: invoiceData.discount_amount || '0.00',
      taxRate: invoiceData.tax_rate || '0',
      taxAmount: invoiceData.tax_amount || '0.00',
      shippingAmount: invoiceData.shipping_amount || '0.00',
      totalAmount: invoiceData.total_amount || '0.00',
      amountPaid: invoiceData.amount_paid || '0.00',
      amountDue: invoiceData.amount_due || '0.00',
      currency: invoiceData.currency || 'USD',
      // Dates
      issueDate: invoiceData.issue_date,
      dueDate: invoiceData.due_date,
      paymentTerms: invoiceData.payment_terms || 'NET_30',
      sentAt: invoiceData.sent_at,
      viewedAt: invoiceData.viewed_at,
      paidAt: invoiceData.paid_at,
      // Notes
      notes: invoiceData.notes || '',
      terms: invoiceData.terms || '',
      // Additional metadata
      billingPeriod: invoiceData.billing_period || '',
      poNumber: invoiceData.po_number || '',
      // Line items
      lineItems: (invoiceData.line_items || []).map((item: any) => ({
        id: item.id,
        name: item.name || '',
        description: item.description || '',
        quantity: parseFloat(item.quantity) || 1,
        rate: parseFloat(item.unit_price) || 0,
        amount: parseFloat(item.total) || 0
      })),
      // Meta
      createdAt: invoiceData.created_at,
      createdBy: invoiceData.created_by
    };

    // Transform accounts
    let accountsList: any[] = [];
    const accountsAny: any = accountsRes;
    if (accountsAny?.active_accounts?.open_accounts) {
      accountsList = accountsAny.active_accounts.open_accounts;
    } else if (accountsAny?.results) {
      accountsList = accountsAny.results;
    } else if (Array.isArray(accountsRes)) {
      accountsList = accountsRes as any[];
    }
    const accounts = accountsList.map((a: any) => ({ id: a.id, name: a.name }));

    // Transform contacts
    let contactsList: any[] = [];
    const contactsAny: any = contactsRes;
    if (contactsAny?.contact_obj_list) {
      contactsList = contactsAny.contact_obj_list;
    } else if (contactsAny?.results) {
      contactsList = contactsAny.results;
    } else if (Array.isArray(contactsRes)) {
      contactsList = contactsRes as any[];
    }
    const contacts = contactsList.map((c: any) => ({
      id: c.id,
      name: `${c.first_name || ''} ${c.last_name || ''}`.trim() || c.email,
      email: c.email || '',
      phone: c.mobile_number || c.phone || ''
    }));

    // Transform org settings for company profile
    const settingsAny: any = orgSettingsRes;
    const company = {
      name: settingsAny.name || '',
      companyName: settingsAny.company_name || settingsAny.name || '',
      addressLine: settingsAny.address_line || '',
      city: settingsAny.city || '',
      state: settingsAny.state || '',
      postcode: settingsAny.postcode || '',
      country: settingsAny.country || '',
      phone: settingsAny.phone || '',
      email: settingsAny.email || '',
      website: settingsAny.website || '',
      taxId: settingsAny.tax_id || '',
      logoUrl: settingsAny.logo_url || null
    };

    // Find the default template
    let templatesList: any[] = [];
    const templatesAny: any = templatesRes;
    if (templatesAny?.results) {
      templatesList = templatesAny.results;
    } else if (Array.isArray(templatesRes)) {
      templatesList = templatesRes as any[];
    }
    const defaultTemplate = templatesList.find((tpl) => tpl.is_default);
    const template = defaultTemplate
      ? {
          id: defaultTemplate.id,
          name: defaultTemplate.name,
          primaryColor: defaultTemplate.primary_color || '#3B82F6',
          secondaryColor: defaultTemplate.secondary_color || '#1E40AF',
          footerText: defaultTemplate.footer_text || '',
          defaultNotes: defaultTemplate.default_notes || '',
          defaultTerms: defaultTemplate.default_terms || ''
        }
      : {
          primaryColor: '#3B82F6',
          secondaryColor: '#1E40AF',
          footerText: '',
          defaultNotes: '',
          defaultTerms: ''
        };

    data.value = { invoice, accounts, contacts, company, template };
    isLoading.value = false;
    loadTracker.end(true);
  } catch (err) {
    console.error('Error loading invoice:', err);
    loadError.value = normalizeError(err) || 'Failed to load invoice';
    isLoading.value = false;
    loadTracker.end(false);
  }
}

// Derived values
const accounts = computed<any[]>(() => data.value.accounts || []);
const contacts = computed<any[]>(() => data.value.contacts || []);
const company = computed<any>(() => data.value.company || {});
const template = computed<any>(() => data.value.template || {});
const viewInvoice = computed<any>(() => data.value.invoice || {});

// Calculate totals
const subtotal = computed(() =>
  lineItems.value.reduce((sum, item) => sum + item.quantity * item.rate, 0)
);
const taxAmount = computed(() => subtotal.value * (taxRate.value / 100));
const total = computed(() => subtotal.value + taxAmount.value);

/** Two-way binding for the tax-rate input (number). */
const taxRateInput = computed<number>({
  get: () => taxRate.value,
  set: (value) => {
    const num = typeof value === 'number' ? value : parseFloat(value);
    taxRate.value = Number.isNaN(num) ? 0 : num;
  }
});

// Sync form state when data changes (navigation or after a reload)
watch(
  () => data.value.invoice,
  (loaded) => {
    if (!loaded || loaded.id === undefined) return;
    if (loaded.id !== syncedInvoiceId.value) {
      syncedInvoiceId.value = loaded.id;
      invoice.value = { ...loaded };
      lineItems.value =
        loaded.lineItems?.length > 0 ? [...loaded.lineItems] : [newLineItem()];
      taxRate.value = parseFloat(loaded.taxRate) || 0;
    }
  },
  { immediate: true, deep: true }
);

/** Update line item amount */
function updateLineItemAmount(index: number) {
  const item = lineItems.value[index];
  if (!item) return;
  item.amount = item.quantity * item.rate;
}

function updateLineItemNumber(index: number, key: 'quantity' | 'rate', value: string | number) {
  const item = lineItems.value[index];
  if (!item) return;
  const num = typeof value === 'number' ? value : parseFloat(value);
  item[key] = Number.isNaN(num) ? 0 : num;
  item.amount = item.quantity * item.rate;
}

/** Add new line item */
function addLineItem() {
  lineItems.value = [...lineItems.value, newLineItem()];
}

/** Remove line item */
function removeLineItem(index: number) {
  if (lineItems.value.length > 1) {
    lineItems.value = lineItems.value.filter((_, i) => i !== index);
  }
}

/** Handle contact selection */
function handleContactChange(contactId: string) {
  invoice.value.contactId = contactId;
  const contact = contacts.value.find((c) => String(c.id) === String(contactId));
  if (contact) {
    invoice.value.clientEmail = contact.email || invoice.value.clientEmail;
    invoice.value.clientPhone = contact.phone || invoice.value.clientPhone;
  }
}

/** Validate line items - at least one with name/description and rate > 0 */
function hasValidLineItems() {
  return lineItems.value.some((item) => (item.name || item.description) && item.rate > 0);
}

/**
 * Build the exact Django payload used by the legacy `?/update` action.
 * 字段名（snake_case）与旧版 `+page.server.js` 一致。
 */
function buildUpdatePayload() {
  const form = invoice.value;
  const payload: Record<string, any> = {
    invoice_title: String(form.invoiceTitle || '').trim(),
    status: form.status || 'Draft',
    // Client info
    client_name: String(form.clientName || '').trim(),
    client_email: String(form.clientEmail || '').trim(),
    client_phone: String(form.clientPhone || '').trim(),
    // Client address
    client_address_line: form.clientAddressLine || '',
    client_city: form.clientCity || '',
    client_state: form.clientState || '',
    client_postcode: form.clientPostcode || '',
    client_country: form.clientCountry || '',
    // Dates
    issue_date: form.issueDate || null,
    due_date: form.dueDate || null,
    payment_terms: form.paymentTerms || 'NET_30',
    // Financial
    currency: form.currency || 'USD',
    tax_rate: Math.max(0, Math.min(100, parseFloat(String(taxRate.value || 0)) || 0)),
    discount_type: '',
    discount_value: '0',
    // Notes
    notes: form.notes || '',
    terms: form.terms || '',
    // Additional metadata
    billing_period: form.billingPeriod || '',
    po_number: form.poNumber || '',
    // Reminder settings
    reminder_enabled: true,
    reminder_days_before: 3,
    reminder_days_after: 7,
    reminder_frequency: 'ONCE'
  };

  // Add CRM relationships if provided
  const accountId = String(form.accountId || '').trim();
  const contactId = String(form.contactId || '').trim();
  if (accountId) payload.account_id = accountId;
  if (contactId) payload.contact_id = contactId;

  // Add line items if any
  const items = lineItems.value.filter((item) => item.name || item.description || item.rate > 0);
  if (items.length > 0) {
    payload.line_items = items.map((item, idx) => ({
      name: item.name || '',
      description: item.description || '',
      quantity: item.quantity || 1,
      unit_price: item.rate || 0,
      order: idx
    }));
  }

  return payload;
}

function reportError(err: unknown, fallbackKey: string) {
  console.error(err);
  const message = normalizeError(err);
  toast.error(message && message.trim() ? message : tr(fallbackKey));
}

/** Persist the invoice (status change / save changes) */
async function updateInvoice() {
  isSaving.value = true;
  try {
    await api.put(`/invoices/${invoiceId.value}/`, buildUpdatePayload());
    toast.success(tr('invoice_updated'));
    currentTab.value = 'view';
    await loadData();
  } catch (err) {
    reportError(err, 'failed_to_update_invoice');
  } finally {
    isSaving.value = false;
  }
}

/** Save changes */
async function saveChanges() {
  if (!hasValidLineItems()) {
    toast.error(tr('please_add_line_item'));
    return;
  }
  await updateInvoice();
}

/** Cancel editing */
function cancelEdit() {
  invoice.value = { ...data.value.invoice };
  lineItems.value =
    data.value.invoice?.lineItems?.length > 0
      ? [...data.value.invoice.lineItems]
      : [newLineItem()];
  taxRate.value = parseFloat(data.value.invoice?.taxRate) || 0;
  currentTab.value = 'view';
}

/** Print invoice */
function printInvoice() {
  window.print();
}

/** Send invoice */
async function handleSend() {
  isSaving.value = true;
  try {
    await api.post(`/invoices/${invoiceId.value}/send/`);
    toast.success(tr('invoice_sent'));
    await loadData();
  } catch (err) {
    reportError(err, 'failed_to_send_invoice');
  } finally {
    isSaving.value = false;
  }
}

/** Download the invoice PDF */
async function downloadPDF() {
  isDownloadingPdf.value = true;
  try {
    const blob = await api.get(`/invoices/${invoiceId.value}/pdf/`, { responseType: 'blob' });
    const url = URL.createObjectURL(blob as Blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `invoice-${invoiceId.value}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success(tr('pdf_downloaded'));
  } catch (err) {
    reportError(err, 'failed_to_download_pdf');
  } finally {
    isDownloadingPdf.value = false;
  }
}

/** Cancel the invoice (AlertDialog confirm) */
async function handleCancel() {
  cancelDialogOpen.value = false;
  try {
    await api.post(`/invoices/${invoiceId.value}/cancel/`);
    toast.success(tr('invoice_cancelled'));
    await router.push('/invoices');
  } catch (err) {
    reportError(err, 'failed_to_cancel_invoice');
  }
}

/** Go back */
function goBack() {
  void router.push('/invoices');
}

/** Change invoice status */
async function handleStatusChange(newStatus: string) {
  invoice.value.status = newStatus;
  await updateInvoice();
}

// ---------------------------------------------------------------------------
// Invoice view (inlined port of the legacy `InvoiceViewPage.svelte`)
// ---------------------------------------------------------------------------

const primaryColor = computed(() => template.value?.primaryColor || '#3B82F6');
const secondaryColor = computed(() => template.value?.secondaryColor || '#1E40AF');
const footerText = computed(() => template.value?.footerText || '');

/** Format payment terms for display */
function formatPaymentTerms(terms: string) {
  const termsMap: Record<string, string> = {
    DUE_ON_RECEIPT: 'Due on Receipt',
    NET_15: 'Net 15',
    NET_30: 'Net 30',
    NET_45: 'Net 45',
    NET_60: 'Net 60',
    CUSTOM: 'Custom'
  };
  return termsMap[terms] || terms || 'Net 30';
}

/** Get company display name */
const companyDisplayName = computed(
  () => company.value?.companyName || company.value?.name || 'Your Company'
);

/** Format city, state, postcode line */
function formatCityStateZip(city: string, state: string, postcode: string) {
  const parts = [];
  if (city) parts.push(city);
  if (state) parts.push(state);
  if (postcode) parts.push(postcode);
  if (parts.length === 0) return '';
  if (city && state) return `${city}, ${state} ${postcode || ''}`.trim();
  return parts.join(' ');
}

const companyCityLine = computed(() =>
  formatCityStateZip(company.value?.city, company.value?.state, company.value?.postcode)
);
const clientCityLine = computed(() =>
  formatCityStateZip(
    viewInvoice.value.clientCity,
    viewInvoice.value.clientState,
    viewInvoice.value.clientPostcode
  )
);

onMounted(() => {
  void loadData();
});

// <svelte:head><title> equivalent, kept reactive to the UI language.
watch(
  () => `${tr('invoice')} ${invoice.value.invoiceNumber || ''}`.trim(),
  (title) => setPageMeta(`${title} | openCRM`),
  { immediate: true }
);
</script>

<template>
  <!-- 加载失败：旧版 server load 抛 error(500) -> SvelteKit 回退到无样式表的裸错误页；
       Vue 端在应用外壳内渲染同样的错误信息（known-fixes #16）。 -->
  <div v-if="loadError" class="bg-muted/30 min-h-screen print:bg-white">
    <div class="mx-auto max-w-6xl px-6 py-8">
      <Card class="border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-900/20">
        <CardContent class="flex items-center gap-3 p-4">
          <div
            class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-100 dark:bg-red-800"
          >
            <AlertCircle class="h-4 w-4 text-red-600 dark:text-red-300" />
          </div>
          <p class="text-sm font-medium text-red-800 dark:text-red-200">
            {{ loadError }}
          </p>
        </CardContent>
      </Card>
    </div>
  </div>

  <div v-else class="bg-muted/30 min-h-screen print:bg-white">
    <!-- Header (hidden when printing) -->
    <div class="bg-background sticky top-0 z-10 border-b print:hidden">
      <div class="mx-auto flex max-w-6xl items-center justify-between py-4">
        <div class="flex items-center gap-4">
          <Button variant="ghost" size="icon" @click="goBack">
            <ArrowLeft class="size-5" />
          </Button>
          <div>
            <div class="flex items-center gap-3">
              <h1 class="text-2xl font-bold tracking-tight md:text-[1.75rem]">
                {{ invoice.invoiceNumber || tr('invoice') }}
              </h1>
              <Select
                part="root"
                :model-value="invoice.status"
                @update:model-value="(value: string | number) => handleStatusChange(String(value))"
              >
                <Select
                  part="trigger"
                  class="h-7 w-auto gap-1 border-0 px-2 text-xs font-medium"
                  :class="STATUS_COLORS[invoice.status] || STATUS_COLORS.Draft"
                >
                  {{ INVOICE_STATUS_OPTIONS.find(s => s.value === invoice.status)?.label || tr('draft') }}
                </Select>
                <Select part="content">
                  <Select
                    v-for="option in INVOICE_STATUS_OPTIONS"
                    :key="option.value"
                    part="item"
                    :value="option.value"
                  >
                    <span class="flex items-center gap-2">
                      <span class="size-2 rounded-full" :class="STATUS_COLORS[option.value]?.split(' ')[0]"></span>
                      {{ option.label }}
                    </span>
                  </Select>
                </Select>
              </Select>
            </div>
            <p class="text-muted-foreground text-sm">{{ invoice.clientName || tr('no_client_name') }}</p>
          </div>
        </div>
        <div class="flex items-center gap-3">
          <template v-if="isEditing">
            <Button variant="outline" :disabled="isSaving" @click="cancelEdit">{{ tr('cancel') }}</Button>
            <Button :disabled="isSaving" @click="saveChanges">
              <Save class="mr-2 size-4" />
              {{ tr('saveChanges') }}
            </Button>
          </template>
          <template v-else>
            <Button variant="outline" @click="printInvoice">
              <Printer class="mr-2 size-4" />
              {{ tr('print') }}
            </Button>
            <Button variant="outline" :disabled="isDownloadingPdf" @click="downloadPDF">
              <Download class="mr-2 size-4" />
              {{ isDownloadingPdf ? tr('downloading') : 'PDF' }}
            </Button>
            <Button v-if="invoice.status === 'Draft'" variant="outline" :disabled="isSaving" @click="handleSend">
              <Send class="mr-2 size-4" />
              {{ tr('send') }}
            </Button>
            <Button @click="currentTab = 'edit'">
              <Pencil class="mr-2 size-4" />
              {{ tr('edit') }}
            </Button>
            <AlertDialog v-if="invoice.status !== 'Cancelled' && invoice.status !== 'Paid'" part="root" v-model:open="cancelDialogOpen">
              <AlertDialog part="trigger" as-child>
                <Button variant="outline" size="icon" class="text-destructive" :title="tr('cancelInvoice')">
                  <Ban class="size-4" />
                </Button>
              </AlertDialog>
              <AlertDialog part="content">
                <AlertDialog part="header">
                  <AlertDialog part="title">{{ tr('cancelInvoice') }}</AlertDialog>
                  <AlertDialog part="description">
                    {{ tr('cancelInvoiceDescription', { invoiceNumber: invoice.invoiceNumber }) }}
                  </AlertDialog>
                </AlertDialog>
                <AlertDialog part="footer">
                  <AlertDialog part="cancel">{{ tr('keepInvoice') }}</AlertDialog>
                  <Button variant="destructive" @click="handleCancel">
                    {{ tr('cancelInvoice') }}
                  </Button>
                </AlertDialog>
              </AlertDialog>
            </AlertDialog>
          </template>
        </div>
      </div>
    </div>

    <!-- Invoice Content -->
    <div v-if="!isLoading" class="mx-auto max-w-6xl px-6 py-8 print:max-w-none print:px-0 print:py-0">
      <template v-if="currentTab === 'view'">
        <!-- Professional Invoice View (inlined InvoiceViewPage) -->
        <div
          class="invoice-view"
          :style="`--primary-color: ${primaryColor}; --secondary-color: ${secondaryColor};`"
        >
          <div class="invoice-container">
            <!-- Header Section -->
            <header class="header">
              <div class="company-details">
                <h1>{{ companyDisplayName }}</h1>
                <p v-if="company?.companyName && company?.name && company.companyName !== company.name">
                  {{ company.name }}
                </p>
                <p v-if="company?.addressLine">{{ company.addressLine }}</p>
                <p v-if="companyCityLine">{{ companyCityLine }}</p>
                <p v-if="company?.phone">Tel: {{ company.phone }}</p>
                <p v-if="company?.email">
                  Email: <a :href="`mailto:${company.email}`">{{ company.email }}</a>
                </p>
                <p v-if="company?.website">
                  Web:
                  <a :href="company.website" target="_blank" rel="noopener noreferrer">{{
                    company.website.replace(/^https?:\/\//, '')
                  }}</a>
                </p>
              </div>

              <div class="invoice-branding">
                <div class="invoice-title">Invoice</div>
                <div v-if="company?.logoUrl" class="logo-container">
                  <img :src="company.logoUrl" :alt="`${companyDisplayName} Logo`" class="logo" />
                </div>
                <div v-else class="logo-container">
                  <span class="logo-text">{{ companyDisplayName.substring(0, 4).toUpperCase() }}</span>
                </div>
              </div>
            </header>

            <!-- Client & Invoice Details Section -->
            <section class="info-section">
              <div class="client-address">
                <h3>{{ viewInvoice.clientName || 'Client Name' }}</h3>
                <p v-if="viewInvoice.clientAddressLine">{{ viewInvoice.clientAddressLine }}</p>
                <p v-if="clientCityLine">{{ clientCityLine }}</p>
                <p v-if="viewInvoice.clientCountry">{{ viewInvoice.clientCountry }}</p>
              </div>

              <div class="invoice-meta">
                <div v-if="viewInvoice.invoiceTitle" class="meta-row">
                  <span class="meta-label">Reference:</span>
                  <span class="meta-value">{{ viewInvoice.invoiceTitle }}</span>
                </div>
                <div class="meta-row">
                  <span class="meta-label">Invoice #:</span>
                  <span class="meta-value">{{ viewInvoice.invoiceNumber }}</span>
                </div>
                <div v-if="viewInvoice.poNumber" class="meta-row">
                  <span class="meta-label">PO Number:</span>
                  <span class="meta-value">{{ viewInvoice.poNumber }}</span>
                </div>
                <div v-if="viewInvoice.billingPeriod" class="meta-row">
                  <span class="meta-label">Billing Period:</span>
                  <span class="meta-value">{{ viewInvoice.billingPeriod }}</span>
                </div>
                <div v-if="viewInvoice.paymentTerms" class="meta-row">
                  <span class="meta-label">Terms:</span>
                  <span class="meta-value">{{ formatPaymentTerms(viewInvoice.paymentTerms) }}</span>
                </div>
                <div v-if="viewInvoice.issueDate" class="meta-row">
                  <span class="meta-label">Invoice Date:</span>
                  <span class="meta-value">{{ formatDate(viewInvoice.issueDate, undefined, lang) }}</span>
                </div>
                <div v-if="viewInvoice.dueDate" class="meta-row">
                  <span class="meta-label">Due Date:</span>
                  <span class="meta-value">{{ formatDate(viewInvoice.dueDate, undefined, lang) }}</span>
                </div>
              </div>
            </section>

            <!-- Line Items Table -->
            <table class="line-items-table">
              <thead>
                <tr>
                  <th class="desc-col">Description</th>
                  <th class="qty-col">Quantity</th>
                  <th class="price-col">Price</th>
                  <th class="total-col">Total</th>
                </tr>
              </thead>
              <tbody>
                <template v-if="viewInvoice.lineItems && viewInvoice.lineItems.length > 0">
                  <tr v-for="item in viewInvoice.lineItems" :key="item.id">
                    <td class="desc-col">
                      <span v-if="item.name" class="item-title">{{ item.name }}</span>
                      <span v-if="item.name && item.description" class="item-desc">{{ item.description }}</span>
                      <span v-else-if="!item.name" class="item-title">{{ item.description || 'Item' }}</span>
                    </td>
                    <td class="qty-col">{{ item.quantity?.toFixed(2) || '1.00' }}</td>
                    <td class="price-col">{{ formatCurrency(Number(item.rate || 0), viewInvoice.currency, false, lang) }}</td>
                    <td class="total-col">{{ formatCurrency(Number(item.amount || 0), viewInvoice.currency, false, lang) }}</td>
                  </tr>
                </template>
                <tr v-else>
                  <td colspan="4" class="no-items">No line items</td>
                </tr>
              </tbody>
            </table>

            <!-- Totals Section -->
            <div class="totals-container">
              <table class="totals-table">
                <tbody>
                  <tr>
                    <td class="totals-label">Subtotal</td>
                    <td class="totals-value">
                      {{ formatCurrency(Number(viewInvoice.subtotal || 0), viewInvoice.currency, false, lang) }}
                    </td>
                  </tr>
                  <tr>
                    <td class="totals-label">Shipping</td>
                    <td class="totals-value">
                      {{ formatCurrency(Number(viewInvoice.shippingAmount || 0), viewInvoice.currency, false, lang) }}
                    </td>
                  </tr>
                  <tr v-if="Number(viewInvoice.discountAmount || 0) > 0">
                    <td class="totals-label">Discount</td>
                    <td class="totals-value">
                      -{{ formatCurrency(Number(viewInvoice.discountAmount), viewInvoice.currency, false, lang) }}
                    </td>
                  </tr>
                  <tr>
                    <td class="totals-label">Tax</td>
                    <td class="totals-value">
                      {{ formatCurrency(Number(viewInvoice.taxAmount || 0), viewInvoice.currency, false, lang) }}
                    </td>
                  </tr>
                  <tr class="grand-total">
                    <td class="totals-label">Total</td>
                    <td class="totals-value">
                      {{ formatCurrency(Number(viewInvoice.totalAmount || 0), viewInvoice.currency, false, lang) }}
                    </td>
                  </tr>
                  <tr v-if="Number(viewInvoice.amountPaid || 0) > 0">
                    <td class="totals-label">Amount Paid</td>
                    <td class="totals-value paid">
                      -{{ formatCurrency(Number(viewInvoice.amountPaid), viewInvoice.currency, false, lang) }}
                    </td>
                  </tr>
                  <tr v-if="Number(viewInvoice.amountPaid || 0) > 0" class="amount-due">
                    <td class="totals-label">Amount Due</td>
                    <td class="totals-value">
                      {{ formatCurrency(Number(viewInvoice.amountDue || 0), viewInvoice.currency, false, lang) }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <!-- Notes Section -->
            <div v-if="viewInvoice.notes" class="footer-notes">
              <h4>Description:</h4>
              <p>{{ viewInvoice.notes }}</p>
            </div>

            <!-- Footer Section -->
            <div class="sign-off">
              <p>Yours Sincerely,</p>
              <br />
              <p class="sign-company">{{ companyDisplayName }}</p>
              <p v-if="viewInvoice.clientName" class="sign-client">{{ viewInvoice.clientName }}</p>
            </div>

            <!-- Copyright Footer -->
            <div class="copyright">
              <p v-if="footerText" class="footer-text">{{ footerText }}</p>
              <p v-if="company?.taxId">Tax ID: {{ company.taxId }}</p>
              <p>Copyright &copy; {{ new Date().getFullYear() }}. {{ companyDisplayName }}. All rights reserved.</p>
            </div>
          </div>
        </div>
      </template>

      <template v-else>
        <!-- Edit Mode -->
        <div class="bg-background rounded-lg border shadow-sm print:hidden">
          <!-- Invoice Header -->
          <div class="border-b p-6">
            <div class="flex items-start justify-between">
              <div class="space-y-4">
                <div class="text-primary flex items-center gap-2 text-2xl font-bold">
                  <FileText class="size-8" />
                  <span>{{ tr('invoice') }}</span>
                </div>
                <div class="space-y-2">
                  <div class="flex items-center gap-2">
                    <Label class="text-muted-foreground w-24">{{ tr('invoice_number') }}</Label>
                    <span class="font-medium">{{ invoice.invoiceNumber }}</span>
                  </div>
                  <div v-if="isEditing" class="flex items-center gap-2">
                    <Label class="text-muted-foreground w-24">{{ tr('title') }}</Label>
                    <Input
                      v-model="invoice.invoiceTitle"
                      :placeholder="tr('invoice_title_placeholder')"
                      class="max-w-xs"
                    />
                  </div>
                  <div v-if="isEditing" class="flex items-center gap-2">
                    <Label class="text-muted-foreground w-24">{{ tr('po_number') }}</Label>
                    <Input v-model="invoice.poNumber" :placeholder="tr('po_placeholder')" class="max-w-xs" />
                  </div>
                  <div v-if="isEditing" class="flex items-center gap-2">
                    <Label class="text-muted-foreground w-24">{{ tr('billing_period') }}</Label>
                    <Input
                      v-model="invoice.billingPeriod"
                      :placeholder="tr('billing_period_placeholder')"
                      class="max-w-xs"
                    />
                  </div>
                  <template v-else-if="invoice.invoiceTitle || invoice.poNumber || invoice.billingPeriod">
                    <div v-if="invoice.invoiceTitle" class="flex items-center gap-2">
                      <Label class="text-muted-foreground w-24">{{ tr('title') }}</Label>
                      <span>{{ invoice.invoiceTitle }}</span>
                    </div>
                    <div v-if="invoice.poNumber" class="flex items-center gap-2">
                      <Label class="text-muted-foreground w-24">{{ tr('po_number') }}</Label>
                      <span>{{ invoice.poNumber }}</span>
                    </div>
                    <div v-if="invoice.billingPeriod" class="flex items-center gap-2">
                      <Label class="text-muted-foreground w-24">{{ tr('billing_period') }}</Label>
                      <span>{{ invoice.billingPeriod }}</span>
                    </div>
                  </template>
                </div>
              </div>

              <!-- Dates -->
              <div class="space-y-3 text-right">
                <template v-if="isEditing">
                  <div class="flex items-center justify-end gap-2">
                    <Label class="text-muted-foreground">{{ tr('currency') }}</Label>
                    <Select part="root" v-model="invoice.currency">
                      <Select part="trigger" class="w-40">
                        {{ currencyOptions.find((c) => c.value === invoice.currency)?.label || tr('select') }}
                      </Select>
                      <Select part="content">
                        <Select
                          v-for="option in currencyOptions"
                          :key="option.value"
                          part="item"
                          :value="option.value"
                        >
                          {{ option.label }}
                        </Select>
                      </Select>
                    </Select>
                  </div>
                  <div class="flex items-center justify-end gap-2">
                    <Label class="text-muted-foreground">{{ tr('issue_date') }}</Label>
                    <Input v-model="invoice.issueDate" type="date" class="w-40" />
                  </div>
                  <div class="flex items-center justify-end gap-2">
                    <Label class="text-muted-foreground">{{ tr('due_date') }}</Label>
                    <Input v-model="invoice.dueDate" type="date" class="w-40" />
                  </div>
                </template>
                <template v-else>
                  <div class="flex items-center justify-end gap-2 text-sm">
                    <span class="text-muted-foreground">{{ tr('issue_date') }}:</span>
                    <span class="font-medium">{{ formatDate(invoice.issueDate, undefined, lang) }}</span>
                  </div>
                  <div class="flex items-center justify-end gap-2 text-sm">
                    <span class="text-muted-foreground">{{ tr('due_date') }}:</span>
                    <span class="font-medium">{{ formatDate(invoice.dueDate, undefined, lang) }}</span>
                  </div>
                  <div class="flex items-center justify-end gap-2 text-sm">
                    <span class="text-muted-foreground">{{ tr('currency') }}:</span>
                    <span class="font-medium">{{ invoice.currency }}</span>
                  </div>
                </template>
              </div>
            </div>
          </div>

          <!-- From / To Section -->
          <div class="grid grid-cols-2 gap-8 border-b p-6">
            <!-- Bill From -->
            <div class="space-y-3">
              <div class="flex items-center gap-2 font-medium">
                <Building2 class="text-muted-foreground size-4" />
                <span>{{ tr('bill_from') }}</span>
              </div>
              <template v-if="isEditing">
                <Select
                  part="root"
                  :model-value="invoice.accountId || undefined"
                  @update:model-value="(value: string | number) => (invoice.accountId = String(value))"
                >
                  <Select part="trigger" class="w-full">
                    {{ accounts.find((a) => String(a.id) === String(invoice.accountId))?.name || tr('select_account') }}
                  </Select>
                  <Select part="content">
                    <Select
                      v-for="account in accounts"
                      :key="account.id"
                      part="item"
                      :value="String(account.id)"
                    >
                      {{ account.name }}
                    </Select>
                  </Select>
                </Select>
              </template>
              <template v-else>
                <p class="font-medium">
                  {{ accounts.find((a) => String(a.id) === String(invoice.accountId))?.name || tr('no_account') }}
                </p>
              </template>
            </div>

            <!-- Bill To -->
            <div class="space-y-3">
              <div class="flex items-center gap-2 font-medium">
                <User class="text-muted-foreground size-4" />
                <span>{{ tr('bill_to') }}</span>
              </div>
              <template v-if="isEditing">
                <Select
                  part="root"
                  :model-value="invoice.contactId || undefined"
                  @update:model-value="(value: string | number) => handleContactChange(String(value))"
                >
                  <Select part="trigger" class="w-full">
                    {{ contacts.find((c) => String(c.id) === String(invoice.contactId))?.name || tr('select_contact') }}
                  </Select>
                  <Select part="content">
                    <Select
                      v-for="contact in contacts"
                      :key="contact.id"
                      part="item"
                      :value="String(contact.id)"
                    >
                      {{ contact.name }}
                    </Select>
                  </Select>
                </Select>
                <div class="space-y-2">
                  <Input v-model="invoice.clientName" :placeholder="tr('client_name')" />
                  <Input v-model="invoice.clientEmail" :placeholder="tr('email')" type="email" />
                  <Input v-model="invoice.clientPhone" :placeholder="tr('phone')" />
                </div>
              </template>
              <template v-else>
                <div class="space-y-1">
                  <p class="font-medium">{{ invoice.clientName || tr('no_name') }}</p>
                  <p v-if="invoice.clientEmail" class="text-muted-foreground text-sm">{{ invoice.clientEmail }}</p>
                  <p v-if="invoice.clientPhone" class="text-muted-foreground text-sm">{{ invoice.clientPhone }}</p>
                </div>
              </template>
            </div>
          </div>

          <!-- Line Items -->
          <div class="p-6">
            <h3 class="mb-4 font-medium">{{ tr('line_items') }}</h3>
            <div class="rounded-md border">
              <div
                class="bg-muted/50 text-muted-foreground grid grid-cols-12 gap-4 border-b px-4 py-3 text-sm font-medium"
              >
                <div class="col-span-5">{{ tr('description') }}</div>
                <div class="col-span-2 text-right">{{ tr('quantity') }}</div>
                <div class="col-span-2 text-right">{{ tr('rate') }}</div>
                <div class="col-span-2 text-right">{{ tr('amount') }}</div>
                <div v-if="isEditing" class="col-span-1"></div>
              </div>

              <div
                v-for="(item, index) in lineItems"
                :key="item.id"
                class="grid grid-cols-12 items-start gap-4 border-b px-4 py-3 last:border-b-0"
              >
                <div class="col-span-5">
                  <template v-if="isEditing">
                    <div class="space-y-2">
                      <Input
                        v-model="item.name"
                        :placeholder="tr('item_name')"
                        class="border-0 bg-transparent px-0 font-medium focus-visible:ring-0"
                      />
                      <Input
                        v-model="item.description"
                        :placeholder="tr('item_description_placeholder')"
                        class="text-muted-foreground border-0 bg-transparent px-0 text-xs focus-visible:ring-0"
                      />
                    </div>
                  </template>
                  <template v-else>
                    <div>
                      <span v-if="item.name" class="font-medium">{{ item.name }}</span>
                      <span v-if="item.name && item.description" class="text-muted-foreground block text-xs">
                        {{ item.description }}
                      </span>
                      <span v-else-if="!item.name">{{ item.description || '-' }}</span>
                    </div>
                  </template>
                </div>
                <div class="col-span-2 text-right">
                  <template v-if="isEditing">
                    <Input
                      type="number"
                      :model-value="item.quantity"
                      min="0"
                      class="border-0 bg-transparent px-0 text-right focus-visible:ring-0"
                      @update:model-value="(value: string | number) => updateLineItemNumber(index, 'quantity', value)"
                    />
                  </template>
                  <template v-else>
                    {{ item.quantity }}
                  </template>
                </div>
                <div class="col-span-2 text-right">
                  <template v-if="isEditing">
                    <Input
                      type="number"
                      :model-value="item.rate"
                      min="0"
                      step="0.01"
                      class="border-0 bg-transparent px-0 text-right focus-visible:ring-0"
                      @update:model-value="(value: string | number) => updateLineItemNumber(index, 'rate', value)"
                    />
                  </template>
                  <template v-else>
                    {{ formatCurrency(Number(item.rate), invoice.currency, false, lang) }}
                  </template>
                </div>
                <div class="col-span-2 text-right font-medium">
                  {{ formatCurrency(item.quantity * item.rate, invoice.currency, false, lang) }}
                </div>
                <div v-if="isEditing" class="col-span-1 text-right">
                  <Button
                    variant="ghost"
                    size="icon"
                    class="text-muted-foreground hover:text-destructive size-8"
                    :disabled="lineItems.length === 1"
                    @click="removeLineItem(index)"
                  >
                    <Trash2 class="size-4" />
                  </Button>
                </div>
              </div>

              <div v-if="isEditing" class="px-4 py-3">
                <Button variant="ghost" size="sm" class="text-primary" @click="addLineItem">
                  <Plus class="mr-2 size-4" />
                  {{ tr('add_line_item') }}
                </Button>
              </div>
            </div>
          </div>

          <!-- Totals -->
          <div class="flex justify-end border-t p-6">
            <div class="w-80 space-y-3">
              <div class="flex justify-between text-sm">
                <span class="text-muted-foreground">{{ tr('subtotal') }}</span>
                <span class="font-medium">{{ formatCurrency(subtotal, invoice.currency, false, lang) }}</span>
              </div>
              <div class="flex items-center justify-between text-sm">
                <div class="flex items-center gap-2">
                  <span class="text-muted-foreground">{{ tr('tax') }}</span>
                  <template v-if="isEditing">
                    <Input
                      v-model="taxRateInput"
                      type="number"
                      min="0"
                      max="100"
                      step="0.1"
                      class="h-7 w-16 text-right text-xs"
                    />
                    <span class="text-muted-foreground">%</span>
                  </template>
                  <template v-else>
                    <span class="text-muted-foreground">({{ taxRate }}%)</span>
                  </template>
                </div>
                <span class="font-medium">{{ formatCurrency(taxAmount, invoice.currency, false, lang) }}</span>
              </div>
              <Separator />
              <div class="flex justify-between text-lg font-semibold">
                <span>{{ tr('total') }}</span>
                <span class="text-primary">{{ formatCurrency(total, invoice.currency, false, lang) }}</span>
              </div>
              <div v-if="Number(invoice.amountPaid) > 0" class="flex justify-between text-sm text-green-600">
                <span>{{ tr('amount_paid') }}</span>
                <span>-{{ formatCurrency(Number(invoice.amountPaid), invoice.currency, false, lang) }}</span>
              </div>
              <div v-if="Number(invoice.amountPaid) > 0" class="flex justify-between font-medium">
                <span>{{ tr('amount_due') }}</span>
                <span class="text-[var(--color-primary-default)]">
                  {{ formatCurrency(Number(invoice.amountDue), invoice.currency, false, lang) }}
                </span>
              </div>
            </div>
          </div>

          <!-- Notes & Terms -->
          <div class="grid grid-cols-2 gap-8 border-t p-6">
            <div class="space-y-2">
              <Label class="text-sm font-medium">{{ tr('notes') }}</Label>
              <Textarea v-model="invoice.notes" :placeholder="tr('notes_placeholder')" :rows="4" />
            </div>
            <div class="space-y-2">
              <Label class="text-sm font-medium">{{ tr('terms_conditions') }}</Label>
              <Textarea v-model="invoice.terms" :placeholder="tr('payment_terms_placeholder')" :rows="4" />
            </div>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
/* ---------------------------------------------------------------------------
 * Invoice view —— 内联移植自旧版 `InvoiceViewPage.svelte`（class 名逐字保留）
 * ------------------------------------------------------------------------- */

/* General Reset and Page Setup */
.invoice-view {
  font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
  background-color: #eef2f5;
  display: flex;
  justify-content: center;
  padding: 40px;
  color: #333;
}

.invoice-container {
  background-color: #ffffff;
  width: 800px;
  min-height: 1000px;
  padding: 50px;
  box-shadow: 0 4px 15px rgba(0, 0, 0, 0.1);
  position: relative;
}

/* Header Section */
.header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 60px;
}

.company-details h1 {
  font-size: 28px;
  font-weight: 700;
  margin-bottom: 5px;
  color: #222;
}

.company-details p {
  font-size: 14px;
  line-height: 1.4;
  color: #444;
  margin: 0;
}

.company-details a {
  color: var(--primary-color, #0056b3);
  text-decoration: underline;
}

.invoice-branding {
  text-align: right;
}

.invoice-title {
  font-size: 32px;
  font-weight: bold;
  color: #222;
  margin-bottom: 10px;
  letter-spacing: 0.5px;
}

.logo-container {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
}

.logo {
  max-height: 50px;
  width: auto;
}

.logo-text {
  font-size: 32px;
  font-weight: 700;
  color: var(--primary-color, #2c5475);
  letter-spacing: 1px;
}

/* Client & Meta Data Section */
.info-section {
  display: flex;
  justify-content: space-between;
  margin-bottom: 40px;
}

.client-address h3 {
  font-size: 15px;
  font-weight: 700;
  margin-bottom: 5px;
  color: #333;
}

.client-address p {
  font-size: 14px;
  line-height: 1.4;
  color: #444;
  margin: 0;
}

.invoice-meta {
  width: 40%;
}

.meta-row {
  display: flex;
  justify-content: space-between;
  margin-bottom: 5px;
  font-size: 14px;
}

.meta-label {
  font-weight: 700;
  color: #333;
}

.meta-value {
  color: #444;
  text-align: right;
}

/* Table Styling */
.line-items-table {
  width: 100%;
  border-collapse: collapse;
  margin-bottom: 0;
}

.line-items-table th {
  background-color: var(--primary-color, #d1d9e1);
  text-align: left;
  padding: 10px 12px;
  font-size: 14px;
  font-weight: 700;
  border: 1px solid color-mix(in srgb, var(--primary-color, #bcc4cc) 80%, black);
  color: #fff;
}

.line-items-table th.qty-col,
.line-items-table th.price-col,
.line-items-table th.total-col {
  text-align: right;
}

.line-items-table td {
  border: 1px solid #bcc4cc;
  padding: 12px;
  font-size: 14px;
  vertical-align: top;
  color: #333;
}

.line-items-table .desc-col {
  width: 55%;
}

.line-items-table .qty-col,
.line-items-table .price-col,
.line-items-table .total-col {
  text-align: right;
}

.item-title {
  font-weight: 500;
  display: block;
  margin-bottom: 4px;
}

.item-desc {
  font-size: 12px;
  color: #555;
  line-height: 1.3;
  display: block;
}

.no-items {
  text-align: center;
  color: #666;
  padding: 20px;
}

/* Totals Section */
.totals-container {
  display: flex;
  justify-content: flex-end;
  margin-top: 0;
}

.totals-table {
  width: 40%;
  border-collapse: collapse;
}

.totals-table td {
  border: none;
  padding: 8px 12px;
  text-align: right;
  font-size: 14px;
}

.totals-table tr td.totals-label {
  border-right: 1px solid #bcc4cc;
  background-color: #e8ecef;
  width: 50%;
}

.totals-table tr td.totals-value {
  background-color: #e8ecef;
  border-right: 1px solid #bcc4cc;
}

.totals-table .grand-total td {
  background-color: var(--primary-color, #d1d9e1);
  font-weight: 700;
  border-top: 1px solid color-mix(in srgb, var(--primary-color, #bcc4cc) 80%, black);
  border-bottom: 1px solid color-mix(in srgb, var(--primary-color, #bcc4cc) 80%, black);
  color: #fff;
}

.totals-table .paid {
  color: #16a34a;
}

.totals-table .amount-due td {
  background-color: var(--secondary-color, #d1d9e1);
  font-weight: 700;
  border-top: 1px solid color-mix(in srgb, var(--secondary-color, #bcc4cc) 80%, black);
  border-bottom: 1px solid color-mix(in srgb, var(--secondary-color, #bcc4cc) 80%, black);
  color: #fff;
}

.totals-table .amount-due .totals-value {
  color: #fff;
}

/* Footer Text */
.footer-notes {
  margin-top: 50px;
  font-size: 14px;
  color: #333;
}

.footer-notes h4 {
  font-size: 14px;
  font-weight: 700;
  margin-bottom: 5px;
}

.footer-notes p {
  margin: 0;
  white-space: pre-wrap;
}

.sign-off {
  margin-top: 30px;
  font-size: 14px;
  line-height: 1.5;
}

.sign-off p {
  margin: 0;
}

.sign-company {
  font-weight: 500;
}

.sign-client {
  color: #444;
}

.copyright {
  margin-top: 60px;
  text-align: center;
  font-size: 12px;
  color: #555;
  border-top: 1px solid #ddd;
  padding-top: 15px;
}

.copyright p {
  margin: 0 0 4px 0;
}

.copyright .footer-text {
  font-style: italic;
  color: var(--primary-color, #333);
  margin-bottom: 10px;
}

/* Print styles */
@media print {
  .invoice-view {
    background: white !important;
    padding: 0 !important;
  }

  .invoice-container {
    box-shadow: none;
    width: 100%;
    padding: 20px;
  }
}
</style>
