<script setup lang="ts">
/**
 * 公开发票门户 —— 旧版 `frontend/src/routes/(no-layout)/portal/invoice/[token]/+page.svelte`
 * 的 Vue 版。class 字符串逐字迁移，仅把 Svelte 语法换成 Vue 指令。
 * 旧版由 +page.server.js 取数并做字段映射，这里在 onMounted 里用 api.get + 本地 transform 复刻。
 */
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import api from '@/api';
import { formatCurrency, formatDate } from '@/lib/formatting';
import { setPageMeta } from '@/lib/utils';

interface BillingAddress {
  line?: string;
  city?: string;
  state?: string;
  postcode?: string;
  country?: string;
}

interface LineItem {
  description?: string;
  quantity?: string | number;
  unit_price?: string | number;
  total?: string | number;
}

interface Payment {
  payment_date?: string;
  payment_method?: string;
  amount?: string | number;
}

interface Org {
  name?: string;
}

interface Invoice {
  id: unknown;
  invoiceNumber: string | number | undefined;
  invoiceTitle: string | undefined;
  status: string;
  clientName: string | undefined;
  clientEmail: string | undefined;
  issueDate: string | undefined;
  dueDate: string | undefined;
  subtotal: string | number | undefined;
  discountAmount: string | number | undefined;
  taxAmount: string | number | undefined;
  totalAmount: string | number | undefined;
  amountPaid: string | number | undefined;
  amountDue: string | number | undefined;
  currency: string | undefined;
  notes: string | undefined;
  terms: string | undefined;
  billingAddress: BillingAddress | undefined;
  lineItems: LineItem[];
  payments: Payment[];
  org: Org | undefined;
}

interface Template {
  primaryColor?: string;
  secondaryColor?: string;
  footerText?: string;
}

interface RawInvoice {
  id?: unknown;
  invoice_number?: string | number;
  invoice_title?: string;
  status: string;
  client_name?: string;
  client_email?: string;
  issue_date?: string;
  due_date?: string;
  subtotal?: string | number;
  discount_amount?: string | number;
  tax_amount?: string | number;
  total_amount?: string | number;
  amount_paid?: string | number;
  amount_due?: string | number;
  currency?: string;
  notes?: string;
  terms?: string;
  billing_address?: BillingAddress;
  line_items?: LineItem[];
  payments?: Payment[];
  org?: Org;
  template?: {
    primary_color?: string;
    secondary_color?: string;
    footer_text?: string;
  };
}

interface Transformed {
  invoice: Invoice;
  template: Template;
  token: string;
}

const route = useRoute();
const token = String(route.params.token ?? '');

const invoice = ref<Invoice | null>(null);
const template = ref<Template>({});
const errorMsg = ref('');

/** +page.server.js load() 的字段映射，逐字段照搬。 */
function transform(raw: RawInvoice): Transformed {
  return {
    invoice: {
      id: raw.id,
      invoiceNumber: raw.invoice_number,
      invoiceTitle: raw.invoice_title,
      status: raw.status,
      clientName: raw.client_name,
      clientEmail: raw.client_email,
      issueDate: raw.issue_date,
      dueDate: raw.due_date,
      subtotal: raw.subtotal,
      discountAmount: raw.discount_amount,
      taxAmount: raw.tax_amount,
      totalAmount: raw.total_amount,
      amountPaid: raw.amount_paid,
      amountDue: raw.amount_due,
      currency: raw.currency,
      notes: raw.notes,
      terms: raw.terms,
      billingAddress: raw.billing_address,
      lineItems: raw.line_items || [],
      payments: raw.payments || [],
      org: raw.org
    },
    template: raw.template
      ? {
          primaryColor: raw.template.primary_color || '#3B82F6',
          secondaryColor: raw.template.secondary_color || '#1E40AF',
          footerText: raw.template.footer_text || ''
        }
      : {
          primaryColor: '#3B82F6',
          secondaryColor: '#1E40AF',
          footerText: ''
        },
    token
  };
}

// Template colors
const primaryColor = computed(() => template.value?.primaryColor || '#3B82F6');
const secondaryColor = computed(() => template.value?.secondaryColor || '#1E40AF');
const footerText = computed(() => template.value?.footerText || '');

// Status colors - using design system tokens
function getStatusColor(status: string) {
  const colors: Record<string, string> = {
    Draft: 'bg-[var(--surface-sunken)] text-[var(--text-secondary)]',
    Sent: 'bg-[var(--stage-contacted-bg)] text-[var(--stage-contacted)]',
    Viewed: 'bg-[var(--stage-qualified-bg)] text-[var(--stage-qualified)]',
    Partially_Paid: 'bg-[var(--stage-negotiation-bg)] text-[var(--stage-negotiation)]',
    Paid: 'bg-[var(--color-success-light)] text-[var(--color-success-default)]',
    Overdue: 'bg-[var(--color-negative-light)] text-[var(--color-negative-default)]',
    Cancelled: 'bg-[var(--surface-sunken)] text-[var(--text-tertiary)]'
  };
  return colors[status] || 'bg-[var(--surface-sunken)] text-[var(--text-secondary)]';
}

function downloadPDF() {
  window.open('/api/public/invoice/' + token + '/pdf/', '_blank');
}

function getErrorMsg(err: unknown): string {
  const ax = err as { response?: { status?: number }; message?: string } | null;
  if (ax?.response?.status === 404) return 'Invoice not found or link has expired';
  if (ax?.response?.status) return `Failed to load invoice (HTTP ${ax.response.status})`;
  return ax?.message || 'Failed to load invoice';
}

onMounted(async () => {
  if (!token) {
    errorMsg.value = 'Invoice token is required';
    return;
  }
  try {
    const raw = await api.get<RawInvoice>('/public/invoice/' + token);
    const data = transform(raw);
    invoice.value = data.invoice;
    template.value = data.template;
    setPageMeta(`Invoice #${data.invoice.invoiceNumber} | ${data.invoice.org?.name || 'Invoice'}`);
  } catch (err) {
    errorMsg.value = getErrorMsg(err);
  }
});
</script>

<template>
  <div v-if="errorMsg" class="flex min-h-screen items-center justify-center bg-gray-50 p-6">
    <div class="rounded-xl bg-white p-8 text-center shadow-lg">
      <h1 class="text-lg font-semibold text-gray-900">Unable to load invoice</h1>
      <p class="mt-2 text-sm text-gray-600">{{ errorMsg }}</p>
    </div>
  </div>
  <div
    v-else
    class="min-h-screen bg-gray-50"
    :style="{ '--primary-color': primaryColor, '--secondary-color': secondaryColor }"
  >
    <template v-if="invoice">
      <!-- Header -->
      <div class="border-b bg-white shadow-sm" :style="{ borderBottomColor: primaryColor }">
        <div class="mx-auto max-w-4xl px-4 py-6 sm:px-6 lg:px-8">
          <div class="flex items-center justify-between">
            <div>
              <h1 class="text-2xl font-bold" :style="{ color: primaryColor }">
                {{ invoice.org?.name || 'Invoice' }}
              </h1>
              <p class="text-gray-500">Invoice #{{ invoice.invoiceNumber }}</p>
            </div>
            <button
              @click="downloadPDF"
              class="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-white transition-colors"
              :style="{ backgroundColor: primaryColor }"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              Download PDF
            </button>
          </div>
        </div>
      </div>

      <!-- Invoice Content -->
      <div class="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
        <div class="overflow-hidden rounded-xl bg-white shadow-lg">
          <!-- Invoice Header -->
          <div class="border-b bg-gray-50 p-6 sm:p-8">
            <div class="flex flex-col justify-between gap-6 sm:flex-row">
              <div>
                <h2 class="text-lg font-semibold text-gray-900">Bill To:</h2>
                <p class="mt-1 text-gray-700">{{ invoice.clientName }}</p>
                <template v-if="invoice.clientEmail">
                  <p class="text-sm text-gray-500">{{ invoice.clientEmail }}</p>
                </template>
                <template v-if="invoice.billingAddress?.line">
                  <p class="mt-2 text-sm text-gray-500">
                    {{ invoice.billingAddress.line }}<br />
                    <template v-if="invoice.billingAddress.city">
                      {{ invoice.billingAddress.city }},
                    </template>
                    {{ invoice.billingAddress.state }}
                    {{ invoice.billingAddress.postcode }}<br />
                    {{ invoice.billingAddress.country }}
                  </p>
                </template>
              </div>
              <div class="text-left sm:text-right">
                <div class="flex flex-col gap-2">
                  <span
                    :class="[
                      'inline-flex items-center self-start rounded-full px-3 py-1 text-sm font-medium sm:self-end',
                      getStatusColor(invoice.status),
                    ]"
                  >
                    {{ invoice.status.replace('_', ' ') }}
                  </span>
                  <div class="text-sm text-gray-600">
                    <span class="font-medium">Issue Date:</span>
                    {{ formatDate(invoice.issueDate) }}
                  </div>
                  <div class="text-sm text-gray-600">
                    <span class="font-medium">Due Date:</span>
                    <span :class="invoice.status === 'Overdue' ? 'font-medium text-red-600' : ''">
                      {{ formatDate(invoice.dueDate) }}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Line Items -->
          <div class="p-6 sm:p-8">
            <template v-if="invoice.invoiceTitle">
              <h3 class="mb-4 text-lg font-medium text-gray-900">{{ invoice.invoiceTitle }}</h3>
            </template>

            <div class="overflow-x-auto">
              <table class="w-full">
                <thead>
                  <tr class="border-b text-left text-sm text-gray-500">
                    <th class="pb-3 font-medium">Description</th>
                    <th class="pb-3 text-right font-medium">Qty</th>
                    <th class="pb-3 text-right font-medium">Unit Price</th>
                    <th class="pb-3 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="(item, i) in invoice.lineItems"
                    :key="i"
                    class="border-b last:border-b-0"
                  >
                    <td class="py-4 text-gray-700">{{ item.description }}</td>
                    <td class="py-4 text-right text-gray-600">{{ item.quantity }}</td>
                    <td class="py-4 text-right text-gray-600">
                      {{ formatCurrency(Number(item.unit_price), invoice.currency) }}
                    </td>
                    <td class="py-4 text-right font-medium text-gray-900">
                      {{ formatCurrency(Number(item.total), invoice.currency) }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <!-- Totals -->
            <div class="mt-6 border-t pt-6">
              <div class="flex flex-col items-end gap-2">
                <div class="flex w-full justify-between text-sm sm:w-64">
                  <span class="text-gray-500">Subtotal:</span>
                  <span class="text-gray-900">{{
                    formatCurrency(Number(invoice.subtotal), invoice.currency)
                  }}</span>
                </div>
                <template v-if="Number(invoice.discountAmount) > 0">
                  <div class="flex w-full justify-between text-sm sm:w-64">
                    <span class="text-gray-500">Discount:</span>
                    <span class="text-green-600"
                      >-{{ formatCurrency(Number(invoice.discountAmount), invoice.currency) }}</span
                    >
                  </div>
                </template>
                <template v-if="Number(invoice.taxAmount) > 0">
                  <div class="flex w-full justify-between text-sm sm:w-64">
                    <span class="text-gray-500">Tax:</span>
                    <span class="text-gray-900">{{
                      formatCurrency(Number(invoice.taxAmount), invoice.currency)
                    }}</span>
                  </div>
                </template>
                <div
                  class="mt-2 flex w-full justify-between border-t pt-2 text-lg font-semibold sm:w-64"
                  :style="{ color: primaryColor }"
                >
                  <span>Total:</span>
                  <span>{{ formatCurrency(Number(invoice.totalAmount), invoice.currency) }}</span>
                </div>
                <template v-if="Number(invoice.amountPaid) > 0">
                  <div class="flex w-full justify-between text-sm sm:w-64">
                    <span class="text-gray-500">Amount Paid:</span>
                    <span class="text-green-600">{{
                      formatCurrency(Number(invoice.amountPaid), invoice.currency)
                    }}</span>
                  </div>
                </template>
                <template v-if="Number(invoice.amountDue) > 0">
                  <div
                    class="mt-2 flex w-full justify-between border-t pt-2 text-lg font-bold sm:w-64"
                    :style="{ color: secondaryColor }"
                  >
                    <span>Amount Due:</span>
                    <span>{{ formatCurrency(Number(invoice.amountDue), invoice.currency) }}</span>
                  </div>
                </template>
              </div>
            </div>
          </div>

          <!-- Payment History -->
          <template v-if="invoice.payments && invoice.payments.length > 0">
            <div class="border-t bg-green-50 p-6 sm:p-8">
              <h3 class="mb-4 text-lg font-medium text-gray-900">Payment History</h3>
              <div class="space-y-3">
                <div
                  v-for="(payment, i) in invoice.payments"
                  :key="i"
                  class="flex items-center justify-between text-sm"
                >
                  <div>
                    <span class="text-gray-700">{{ formatDate(payment.payment_date) }}</span>
                    <span class="ml-2 text-gray-500">via {{ payment.payment_method }}</span>
                  </div>
                  <span class="font-medium text-green-600">
                    {{ formatCurrency(Number(payment.amount), invoice.currency) }}
                  </span>
                </div>
              </div>
            </div>
          </template>

          <!-- Notes & Terms -->
          <template v-if="invoice.notes || invoice.terms">
            <div class="border-t bg-gray-50 p-6 sm:p-8">
              <template v-if="invoice.notes">
                <div class="mb-4">
                  <h4 class="mb-2 text-sm font-medium text-gray-700">Notes</h4>
                  <p class="text-sm whitespace-pre-wrap text-gray-600">{{ invoice.notes }}</p>
                </div>
              </template>
              <template v-if="invoice.terms">
                <div>
                  <h4 class="mb-2 text-sm font-medium text-gray-700">Terms & Conditions</h4>
                  <p class="text-sm whitespace-pre-wrap text-gray-600">{{ invoice.terms }}</p>
                </div>
              </template>
            </div>
          </template>
        </div>

        <!-- Footer -->
        <div class="mt-8 text-center text-sm text-gray-500">
          <template v-if="footerText">
            <p class="mb-2 italic" :style="{ color: primaryColor }">{{ footerText }}</p>
          </template>
          <p>Thank you for your business!</p>
          <p class="mt-2">If you have any questions about this invoice, please contact us.</p>
        </div>
      </div>
  </template>
</div>
</template>
