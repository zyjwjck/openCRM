<script setup lang="ts">
/**
 * New invoice —— Vue port of
 * `frontend/src/routes/(app)/invoices/new/+page.svelte` + `+page.server.js`.
 *
 * The legacy SvelteKit `load()` fetched accounts / contacts / templates on the
 * server; here the same three endpoints run in parallel inside `loadData()`.
 * The legacy `?/create` action is replaced by a direct `POST /invoices/` with
 * the exact same payload (field names included) and the same toasts.
 */
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { toast } from 'vue-sonner';
import { ArrowLeft, Building2, FileText, Plus, Save, Send, Trash2, User } from 'lucide-vue-next';
import Button from '@/components/ui/button/Button.vue';
import Input from '@/components/ui/input/Input.vue';
import Label from '@/components/ui/label/Label.vue';
import Textarea from '@/components/ui/textarea/Textarea.vue';
import Select from '@/components/ui/select/Select.vue';
import Separator from '@/components/ui/separator/Separator.vue';
import api, { normalizeError } from '@/api';
import { formatCurrency } from '@/lib/formatting';
import { createLoadTracker } from '@/lib/loading';
import { t, lang } from '@/lib/i18n';
import { setPageMeta } from '@/lib/utils';
import { CURRENCY_CODES } from '@/lib/constants/filters';
import { orgSettings } from '@/stores/org';

const router = useRouter();

/** Reactive translation helper: re-renders when the UI language changes. */
const tr = (key: string, params?: Record<string, string | number>) => t(key, params, lang.value);

// Currency options
const currencyOptions = CURRENCY_CODES.filter((c) => c.value);

// Payment terms options
const PAYMENT_TERMS = [
  { value: 'DUE_ON_RECEIPT', label: 'Due on Receipt' },
  { value: 'NET_15', label: 'Net 15' },
  { value: 'NET_30', label: 'Net 30' },
  { value: 'NET_45', label: 'Net 45' },
  { value: 'NET_60', label: 'Net 60' },
  { value: 'CUSTOM', label: 'Custom' }
];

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

// Form state
const invoice = ref<Record<string, any>>({
  invoiceTitle: '',
  status: 'Draft',
  accountId: '',
  contactId: '',
  currency: orgSettings.value.default_currency || 'USD',
  paymentTerms: 'NET_30',
  issueDate: new Date().toISOString().split('T')[0],
  dueDate: '',
  // Client details (auto-filled from contact)
  clientName: '',
  clientEmail: '',
  clientPhone: '',
  clientAddressLine: '',
  clientCity: '',
  clientState: '',
  clientPostcode: '',
  clientCountry: '',
  // Notes
  notes: '',
  terms: '',
  // Additional metadata
  billingPeriod: '',
  poNumber: ''
});

// Line items
const lineItems = ref<LineItemForm[]>([newLineItem()]);

const isSaving = ref(false);
const taxRate = ref(0);

/** Two-way binding for the tax-rate input (number). */
const taxRateInput = computed<number>({
  get: () => taxRate.value,
  set: (value) => {
    const num = typeof value === 'number' ? value : parseFloat(value);
    taxRate.value = Number.isNaN(num) ? 0 : num;
  }
});

// ---------------------------------------------------------------------------
// Legacy server load(), reproduced client-side
// ---------------------------------------------------------------------------

const data = ref<Record<string, any>>({
  accounts: [] as any[],
  contacts: [] as any[],
  template: null as any
});

/**
 * 数据尚未到达时不要渲染空状态：旧版是 SSR，首屏直接带数据，
 * 而 SPA 会先渲染一帧空表单，再被真实数据替换。
 */
const isLoading = ref(true);
const loadTracker = createLoadTracker();

async function loadData() {
  loadTracker.begin();

  try {
    // Fetch accounts, contacts, and templates for dropdowns
    const [accountsRes, contactsRes, templatesRes] = await Promise.all([
      api.get('/accounts/').catch(() => ({})),
      api.get('/contacts/').catch(() => ({})),
      api.get('/invoices/templates/').catch(() => ({}))
    ]);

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
    const accounts = accountsList.map((a: any) => ({
      id: a.id,
      name: a.name,
      email: a.email || '',
      phone: a.phone || '',
      billingAddressLine: a.billing_address_line || '',
      billingCity: a.billing_city || '',
      billingState: a.billing_state || '',
      billingPostcode: a.billing_postcode || '',
      billingCountry: a.billing_country || ''
    }));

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
      phone: c.mobile_number || c.phone || '',
      accountId: c.account?.id || c.account || null
    }));

    // Find the default template for pre-populating notes/terms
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
          defaultNotes: defaultTemplate.default_notes || '',
          defaultTerms: defaultTemplate.default_terms || '',
          footerText: defaultTemplate.footer_text || ''
        }
      : null;

    data.value = { accounts, contacts, template };
    isLoading.value = false;
    loadTracker.end(true);
  } catch (err) {
    console.error('Error loading invoice form data:', err);
    isLoading.value = false;
    loadTracker.end(false);
  }
}

// Derived: accounts and contacts from data
const accounts = computed<any[]>(() => data.value.accounts || []);
const contacts = computed<any[]>(() => data.value.contacts || []);
const template = computed<any>(() => data.value.template);

/** Derived: filtered contacts based on selected account */
const filteredContacts = computed(() =>
  invoice.value.accountId
    ? contacts.value.filter((c) => String(c.accountId) === String(invoice.value.accountId) || !c.accountId)
    : contacts.value
);

/** Derived: Calculate totals */
const subtotal = computed(() =>
  lineItems.value.reduce((sum, item) => sum + item.quantity * item.rate, 0)
);
const taxAmount = computed(() => subtotal.value * (taxRate.value / 100));
const total = computed(() => subtotal.value + taxAmount.value);

/** Calculate due date based on payment terms */
function calculateDueDate(issueDate: string, terms: string) {
  if (!issueDate) return '';
  const date = new Date(issueDate);
  switch (terms) {
    case 'DUE_ON_RECEIPT':
      return issueDate;
    case 'NET_15':
      date.setDate(date.getDate() + 15);
      break;
    case 'NET_30':
      date.setDate(date.getDate() + 30);
      break;
    case 'NET_45':
      date.setDate(date.getDate() + 45);
      break;
    case 'NET_60':
      date.setDate(date.getDate() + 60);
      break;
    default:
      return '';
  }
  return date.toISOString().split('T')[0];
}

// Auto-update due date when issue date or payment terms change
watch(
  [() => invoice.value.paymentTerms, () => invoice.value.issueDate],
  () => {
    if (invoice.value.paymentTerms !== 'CUSTOM') {
      invoice.value.dueDate = calculateDueDate(invoice.value.issueDate, invoice.value.paymentTerms);
    }
  },
  { immediate: true }
);

// Pre-populate notes and terms from default template (only on initial mount)
let templateApplied = false;
watch(
  template,
  (tpl) => {
    if (!templateApplied && tpl) {
      if (tpl.defaultNotes && !invoice.value.notes) {
        invoice.value.notes = tpl.defaultNotes;
      }
      if (tpl.defaultTerms && !invoice.value.terms) {
        invoice.value.terms = tpl.defaultTerms;
      }
      templateApplied = true;
    }
  },
  { immediate: true }
);

/** Update line item amount when quantity or rate changes */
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

/** Handle account selection - auto-fill client info */
function handleAccountChange(accountId: string) {
  invoice.value.accountId = accountId;
  const account = accounts.value.find((a) => String(a.id) === String(accountId));
  if (account) {
    invoice.value.clientName = account.name || '';
    // Could also populate address from account if available
  }
}

/** Handle contact selection - auto-fill client email/phone */
function handleContactChange(contactId: string) {
  invoice.value.contactId = contactId;
  const contact = contacts.value.find((c) => String(c.id) === String(contactId));
  if (contact) {
    invoice.value.clientEmail = contact.email || '';
    invoice.value.clientPhone = contact.phone || '';
    if (!invoice.value.clientName) {
      invoice.value.clientName = contact.name || '';
    }
  }
}

/** Validate line items - at least one with name/description and rate > 0 */
function hasValidLineItems() {
  return lineItems.value.some((item) => (item.name || item.description) && item.rate > 0);
}

/**
 * Build the exact Django payload used by the legacy `?/create` action.
 * 字段名（snake_case）与旧版 `+page.server.js` 一致。
 */
function buildInvoicePayload(status: string) {
  const form = invoice.value;
  const clientEmail = String(form.clientEmail || '').trim();
  if (!clientEmail) {
    throw new Error('Client email is required');
  }

  const payload: Record<string, any> = {
    invoice_title: String(form.invoiceTitle || '').trim(),
    status,
    // CRM Integration
    account_id: String(form.accountId || '').trim(),
    contact_id: String(form.contactId || '').trim(),
    // Client info
    client_name: String(form.clientName || '').trim(),
    client_email: clientEmail,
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
    // Reminder settings (defaults)
    reminder_enabled: true,
    reminder_days_before: 3,
    reminder_days_after: 7,
    reminder_frequency: 'ONCE'
  };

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

/** Save as draft */
async function saveDraft() {
  if (!invoice.value.accountId || !invoice.value.contactId) {
    toast.error(tr('selectAccountAndContact'));
    return;
  }
  if (!hasValidLineItems()) {
    toast.error(tr('lineItemRequired'));
    return;
  }
  isSaving.value = true;
  invoice.value.status = 'Draft';
  await submit();
}

/** Send invoice */
async function sendInvoice() {
  if (!invoice.value.accountId || !invoice.value.contactId) {
    toast.error(tr('selectAccountAndContact'));
    return;
  }
  if (!hasValidLineItems()) {
    toast.error(tr('lineItemRequired'));
    return;
  }
  isSaving.value = true;
  invoice.value.status = 'Sent';
  await submit();
}

/** POST the invoice and navigate back to the list on success */
async function submit() {
  try {
    await api.post('/invoices/', buildInvoicePayload(invoice.value.status));
    toast.success(invoice.value.status === 'Sent' ? 'Invoice created and sent' : 'Invoice saved as draft');
    await router.push('/invoices');
  } catch (err) {
    console.error('Error creating invoice:', err);
    const message = normalizeError(err);
    toast.error(message && message.trim() ? message : 'Failed to create invoice');
  } finally {
    isSaving.value = false;
  }
}

/** Go back to list */
function goBack() {
  void router.push('/invoices');
}

onMounted(() => {
  void loadData();
});

// <svelte:head><title> equivalent, kept reactive to the UI language.
watch(() => tr('new_invoice'), (title) => setPageMeta(`${title} | openCRM`), { immediate: true });
</script>

<template>
  <div class="bg-muted/30 min-h-screen">
    <!-- Header -->
    <div class="bg-background sticky top-0 z-10 border-b">
      <div class="mx-auto flex max-w-6xl items-center justify-between py-4">
        <div class="flex items-center gap-4">
          <Button variant="ghost" size="icon" @click="goBack">
            <ArrowLeft class="size-5" />
          </Button>
          <div>
            <h1 class="text-2xl font-bold tracking-tight md:text-[1.75rem]">New Invoice</h1>
            <p class="text-muted-foreground text-sm">Create a new invoice for your client</p>
          </div>
        </div>
        <div class="flex items-center gap-3">
          <Button variant="outline" :disabled="isSaving" @click="saveDraft">
            <Save class="mr-2 size-4" />
            Save Draft
          </Button>
          <Button :disabled="isSaving" @click="sendInvoice">
            <Send class="mr-2 size-4" />
            Create Invoice
          </Button>
        </div>
      </div>
    </div>

    <!-- Invoice Editor -->
    <div v-if="!isLoading" class="mx-auto max-w-6xl px-6 py-8">
      <div class="bg-background rounded-lg border shadow-sm">
        <!-- Invoice Header -->
        <div class="border-b p-6">
          <div class="flex items-start justify-between">
            <!-- Invoice Title & Number -->
            <div class="space-y-4">
              <div class="text-primary flex items-center gap-2 text-2xl font-bold">
                <FileText class="size-8" />
                <span>INVOICE</span>
              </div>
              <div class="space-y-2">
                <div class="flex items-center gap-2">
                  <Label class="text-muted-foreground w-24">Invoice #</Label>
                  <span class="text-muted-foreground font-medium">Auto-generated</span>
                </div>
                <div class="flex items-center gap-2">
                  <Label class="text-muted-foreground w-24">Title</Label>
                  <Input
                    v-model="invoice.invoiceTitle"
                    placeholder="Invoice title (optional)"
                    class="max-w-xs"
                  />
                </div>
                <div class="flex items-center gap-2">
                  <Label class="text-muted-foreground w-24">PO Number</Label>
                  <Input
                    v-model="invoice.poNumber"
                    placeholder="Purchase Order #"
                    class="max-w-xs"
                  />
                </div>
                <div class="flex items-center gap-2">
                  <Label class="text-muted-foreground w-24">Billing Period</Label>
                  <Input
                    v-model="invoice.billingPeriod"
                    placeholder="e.g. December 2024"
                    class="max-w-xs"
                  />
                </div>
              </div>
            </div>

            <!-- Currency & Dates -->
            <div class="space-y-3 text-right">
              <div class="flex items-center justify-end gap-2">
                <Label class="text-muted-foreground">Currency</Label>
                <Select part="root" v-model="invoice.currency">
                  <Select part="trigger" class="w-40">
                    {{ currencyOptions.find((c) => c.value === invoice.currency)?.label || 'Select' }}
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
                <Label class="text-muted-foreground">Issue Date</Label>
                <Input v-model="invoice.issueDate" type="date" class="w-40" />
              </div>
              <div class="flex items-center justify-end gap-2">
                <Label class="text-muted-foreground">Due Date</Label>
                <Input v-model="invoice.dueDate" type="date" class="w-40" />
              </div>
              <div class="flex items-center justify-end gap-2">
                <Label class="text-muted-foreground">Terms</Label>
                <Select part="root" v-model="invoice.paymentTerms">
                  <Select part="trigger" class="w-40">
                    {{ PAYMENT_TERMS.find((t) => t.value === invoice.paymentTerms)?.label || 'Select' }}
                  </Select>
                  <Select part="content">
                    <Select
                      v-for="term in PAYMENT_TERMS"
                      :key="term.value"
                      part="item"
                      :value="term.value"
                    >
                      {{ term.label }}
                    </Select>
                  </Select>
                </Select>
              </div>
            </div>
          </div>
        </div>

        <!-- From / To Section -->
        <div class="grid grid-cols-2 gap-8 border-b p-6">
          <!-- Bill From (Account) -->
          <div class="space-y-4">
            <div class="flex items-center gap-2 font-medium">
              <Building2 class="text-muted-foreground size-4" />
              <span>Bill From (Account)</span>
              <span class="text-destructive">*</span>
            </div>
            <Select
              part="root"
              :model-value="invoice.accountId || undefined"
              @update:model-value="(value: string | number) => handleAccountChange(String(value))"
            >
              <Select part="trigger" class="w-full">
                {{ accounts.find((a) => String(a.id) === String(invoice.accountId))?.name || 'Select Account' }}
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
            <div v-if="invoice.accountId" class="bg-muted/50 rounded-md p-3 text-sm">
              <p class="font-medium">{{ invoice.clientName || 'Account Name' }}</p>
              <!-- Account address would go here if available -->
            </div>
          </div>

          <!-- Bill To (Contact) -->
          <div class="space-y-4">
            <div class="flex items-center gap-2 font-medium">
              <User class="text-muted-foreground size-4" />
              <span>Bill To (Contact)</span>
              <span class="text-destructive">*</span>
            </div>
            <Select
              part="root"
              :model-value="invoice.contactId || undefined"
              @update:model-value="(value: string | number) => handleContactChange(String(value))"
            >
              <Select part="trigger" class="w-full">
                {{ contacts.find((c) => String(c.id) === String(invoice.contactId))?.name || 'Select Contact' }}
              </Select>
              <Select part="content">
                <Select
                  v-for="contact in filteredContacts"
                  :key="contact.id"
                  part="item"
                  :value="String(contact.id)"
                >
                  {{ contact.name }}
                </Select>
              </Select>
            </Select>
            <div v-if="invoice.contactId" class="space-y-2">
              <Input v-model="invoice.clientName" placeholder="Client Name" />
              <Input v-model="invoice.clientEmail" placeholder="Email" type="email" />
              <Input v-model="invoice.clientPhone" placeholder="Phone" />
              <Input v-model="invoice.clientAddressLine" placeholder="Address" />
              <div class="grid grid-cols-2 gap-2">
                <Input v-model="invoice.clientCity" placeholder="City" />
                <Input v-model="invoice.clientState" placeholder="State" />
              </div>
              <div class="grid grid-cols-2 gap-2">
                <Input v-model="invoice.clientPostcode" placeholder="Postal Code" />
                <Input v-model="invoice.clientCountry" placeholder="Country" />
              </div>
            </div>
          </div>
        </div>

        <!-- Line Items -->
        <div class="p-6">
          <h3 class="mb-4 font-medium">Line Items</h3>
          <div class="rounded-md border">
            <!-- Table Header -->
            <div
              class="bg-muted/50 text-muted-foreground grid grid-cols-12 gap-4 border-b px-4 py-3 text-sm font-medium"
            >
              <div class="col-span-5">Description</div>
              <div class="col-span-2 text-right">Quantity</div>
              <div class="col-span-2 text-right">Rate</div>
              <div class="col-span-2 text-right">Amount</div>
              <div class="col-span-1"></div>
            </div>

            <!-- Line Items -->
            <div
              v-for="(item, index) in lineItems"
              :key="item.id"
              class="grid grid-cols-12 items-start gap-4 border-b px-4 py-3 last:border-b-0"
            >
              <div class="col-span-5 space-y-2">
                <Input
                  v-model="item.name"
                  placeholder="Item name"
                  class="border-0 bg-transparent px-0 font-medium focus-visible:ring-0"
                />
                <Input
                  v-model="item.description"
                  placeholder="Additional description (optional)"
                  class="text-muted-foreground border-0 bg-transparent px-0 text-xs focus-visible:ring-0"
                />
              </div>
              <div class="col-span-2">
                <Input
                  type="number"
                  :model-value="item.quantity"
                  min="0"
                  step="1"
                  class="border-0 bg-transparent px-0 text-right focus-visible:ring-0"
                  @update:model-value="(value: string | number) => updateLineItemNumber(index, 'quantity', value)"
                />
              </div>
              <div class="col-span-2">
                <Input
                  type="number"
                  :model-value="item.rate"
                  min="0"
                  step="0.01"
                  class="border-0 bg-transparent px-0 text-right focus-visible:ring-0"
                  @update:model-value="(value: string | number) => updateLineItemNumber(index, 'rate', value)"
                />
              </div>
              <div class="col-span-2 text-right font-medium">
                {{ formatCurrency(item.quantity * item.rate, invoice.currency, false, lang) }}
              </div>
              <div class="col-span-1 text-right">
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

            <!-- Add Line Button -->
            <div class="px-4 py-3">
              <Button variant="ghost" size="sm" class="text-primary" @click="addLineItem">
                <Plus class="mr-2 size-4" />
                Add Line Item
              </Button>
            </div>
          </div>
        </div>

        <!-- Totals -->
        <div class="flex justify-end border-t p-6">
          <div class="w-80 space-y-3">
            <div class="flex justify-between text-sm">
              <span class="text-muted-foreground">Subtotal</span>
              <span class="font-medium">{{ formatCurrency(subtotal, invoice.currency, false, lang) }}</span>
            </div>
            <div class="flex items-center justify-between text-sm">
              <div class="flex items-center gap-2">
                <span class="text-muted-foreground">Tax</span>
                <Input
                  v-model="taxRateInput"
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  class="h-7 w-16 text-right text-xs"
                />
                <span class="text-muted-foreground">%</span>
              </div>
              <span class="font-medium">{{ formatCurrency(taxAmount, invoice.currency, false, lang) }}</span>
            </div>
            <Separator />
            <div class="flex justify-between text-lg font-semibold">
              <span>Total</span>
              <span class="text-primary">{{ formatCurrency(total, invoice.currency, false, lang) }}</span>
            </div>
          </div>
        </div>

        <!-- Notes & Terms -->
        <div class="grid grid-cols-2 gap-8 border-t p-6">
          <div class="space-y-2">
            <Label class="text-sm font-medium">Notes</Label>
            <Textarea
              v-model="invoice.notes"
              placeholder="Notes visible to client on invoice..."
              :rows="4"
            />
          </div>
          <div class="space-y-2">
            <Label class="text-sm font-medium">Terms & Conditions</Label>
            <Textarea
              v-model="invoice.terms"
              placeholder="Payment terms, late fees, etc..."
              :rows="4"
            />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
