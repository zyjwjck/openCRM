<script setup lang="ts">
/**
 * Faithful Vue port of `frontend/src/routes/(app)/website-lead-demo/+page.svelte`.
 * No +page.server.js exists in the legacy page: all requests are client-side.
 */
import { ref, watchEffect } from 'vue';
import api from '@/api';
import { t } from '@/lib/i18n';
import { setPageMeta } from '@/lib/utils';

watchEffect(() => setPageMeta(t('wlcBadge')));

type SubmitStatus = 'idle' | 'submitting' | 'success' | 'error';

interface LeadForm {
  name: string;
  phone: string;
  email: string;
  company: string;
  message: string;
}

type FieldErrors = Record<keyof LeadForm, string>;

interface LeadResult {
  path: string;
  lead_id?: string | number | null;
}

const emptyForm = (): LeadForm => ({ name: '', phone: '', email: '', company: '', message: '' });

// Svelte 5 runes -> Vue refs.
const form = ref<LeadForm>(emptyForm());
const errors = ref<FieldErrors>(emptyForm());
const status = ref<SubmitStatus>('idle'); // idle | submitting | success | error
const result = ref<LeadResult | null>(null); // { path, lead_id }
const errorMessage = ref('');

function validate(): boolean {
  const next: FieldErrors = { name: '', phone: '', email: '', company: '', message: '' };
  if (!form.value.name.trim()) next.name = t('wlcRequired');
  if (!form.value.phone.trim()) next.phone = t('wlcRequired');
  else if (form.value.phone.trim().length < 7 || form.value.phone.trim().length > 25)
    next.phone = t('wlcInvalidPhone');
  if (!form.value.email.trim()) next.email = t('wlcRequired');
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.value.email.trim()))
    next.email = t('wlcInvalidEmail');
  if (!form.value.company.trim()) next.company = t('wlcRequired');
  if (!form.value.message.trim()) next.message = t('wlcRequired');
  errors.value = next;
  // Mirrors the source expression exactly (the five keys remain present).
  return Object.keys(next).length === 0;
}

async function handleSubmit(event: Event) {
  event.preventDefault();
  if (!validate()) return;
  status.value = 'submitting';
  errorMessage.value = '';
  try {
    const credentialData = await api.get<{ credential?: string }>('/agent/nanobot-credential/');
    const credential = credentialData?.credential || '';
    if (!credential) throw new Error('No credential');
    const response = await api.post<{ path?: string; lead_id?: string | number | null }>(
      '/agent/website-lead/',
      {
        name: form.value.name.trim(),
        phone: form.value.phone.trim(),
        email: form.value.email.trim(),
        company: form.value.company.trim(),
        message: form.value.message.trim(),
        credential,
      },
    );
    result.value = { path: response?.path || 'fallback', lead_id: response?.lead_id };
    status.value = 'success';
  } catch (err) {
    errorMessage.value = (err as Error)?.message || t('wlcErrorGeneric');
    status.value = 'error';
  }
}

function reset() {
  form.value = emptyForm();
  errors.value = emptyForm();
  result.value = null;
  errorMessage.value = '';
  status.value = 'idle';
}
</script>

<template>
  <div class="wlc-page">
    <div class="wlc-card">
      <div v-if="status === 'success'" class="wlc-success">
        <div class="wlc-check" aria-hidden="true">✓</div>
        <h2>{{ t('wlcSuccessTitle') }}</h2>
        <p class="wlc-muted">
          {{ result?.path === 'ai' ? t('wlcSuccessByAi') : t('wlcSuccessByFallback') }}
        </p>
        <p v-if="result?.lead_id" class="wlc-lead-id">{{ t('wlcLeadId') }}: {{ result.lead_id }}</p>
        <button type="button" class="wlc-button" @click="reset">{{ t('wlcReset') }}</button>
      </div>
      <template v-else>
        <div class="wlc-badge">{{ t('wlcBadge') }}</div>
        <h2 class="wlc-title">{{ t('wlcTitle') }}</h2>
        <p class="wlc-subtitle">{{ t('wlcSubtitle') }}</p>

        <div v-if="status === 'error'" class="wlc-error-banner" role="alert">
          <strong>{{ t('wlcErrorTitle') }}</strong>
          <span>{{ errorMessage }}</span>
        </div>

        <form @submit.prevent="handleSubmit" novalidate>
          <label class="wlc-field">
            <span>{{ t('wlcName') }}</span>
            <input
              type="text"
              v-model="form.name"
              :placeholder="t('wlcNamePlaceholder')"
              :aria-invalid="!!errors.name"
            />
            <small v-if="errors.name" class="wlc-err">{{ errors.name }}</small>
          </label>

          <label class="wlc-field">
            <span>{{ t('wlcPhone') }}</span>
            <input
              type="tel"
              v-model="form.phone"
              :placeholder="t('wlcPhonePlaceholder')"
              :aria-invalid="!!errors.phone"
            />
            <small v-if="errors.phone" class="wlc-err">{{ errors.phone }}</small>
          </label>

          <label class="wlc-field">
            <span>{{ t('wlcEmail') }}</span>
            <input
              type="email"
              v-model="form.email"
              :placeholder="t('wlcEmailPlaceholder')"
              :aria-invalid="!!errors.email"
            />
            <small v-if="errors.email" class="wlc-err">{{ errors.email }}</small>
          </label>

          <label class="wlc-field">
            <span>{{ t('wlcCompany') }}</span>
            <input
              type="text"
              v-model="form.company"
              :placeholder="t('wlcCompanyPlaceholder')"
              :aria-invalid="!!errors.company"
            />
            <small v-if="errors.company" class="wlc-err">{{ errors.company }}</small>
          </label>

          <label class="wlc-field">
            <span>{{ t('wlcMessage') }}</span>
            <textarea
              rows="3"
              v-model="form.message"
              :placeholder="t('wlcMessagePlaceholder')"
              :aria-invalid="!!errors.message"
            ></textarea>
            <small v-if="errors.message" class="wlc-err">{{ errors.message }}</small>
          </label>

          <button type="submit" class="wlc-button" :disabled="status === 'submitting'">
            {{ status === 'submitting' ? t('wlcSubmitting') : t('wlcSubmit') }}
          </button>
        </form>
        <p class="wlc-note">{{ t('wlcDemoNote') }}</p>
      </template>
    </div>
  </div>
</template>

<style scoped>
.wlc-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 2rem 1rem;
  background: linear-gradient(135deg, var(--surface-muted, #f5f7fa) 0%, var(--surface-sunken, #eef2f7) 100%);
  font-family: inherit;
}
.wlc-card {
  width: 100%;
  max-width: 440px;
  background: var(--surface, #fff);
  border: 1px solid var(--border, #e5e7eb);
  border-radius: 16px;
  padding: 2rem;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.08);
}
.wlc-badge {
  display: inline-block;
  font-size: 0.72rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--color-primary-default, #2563eb);
  background: var(--color-primary-light, #eff6ff);
  padding: 0.25rem 0.65rem;
  border-radius: 999px;
  margin-bottom: 0.9rem;
}
.wlc-title {
  font-size: 1.4rem;
  font-weight: 700;
  margin: 0 0 0.4rem;
  color: var(--text-primary, #111827);
}
.wlc-subtitle,
.wlc-muted {
  color: var(--text-secondary, #6b7280);
  font-size: 0.9rem;
  margin: 0 0 1.4rem;
}
form {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
.wlc-field {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  font-size: 0.85rem;
  font-weight: 500;
  color: var(--text-primary, #374151);
}
input,
textarea {
  width: 100%;
  padding: 0.65rem 0.75rem;
  border: 1px solid var(--border, #d1d5db);
  border-radius: 8px;
  font-size: 0.9rem;
  font-family: inherit;
  background: var(--surface, #fff);
  color: var(--text-primary, #111827);
  resize: vertical;
}
input:focus,
textarea:focus {
  outline: none;
  border-color: var(--color-primary-default, #2563eb);
  box-shadow: 0 0 0 3px var(--color-primary-light, #eff6ff);
}
input[aria-invalid='true'],
textarea[aria-invalid='true'] {
  border-color: #ef4444;
}
.wlc-err {
  color: #ef4444;
  font-size: 0.75rem;
}
.wlc-button {
  width: 100%;
  padding: 0.75rem;
  border: none;
  border-radius: 8px;
  background: var(--color-primary-default, #2563eb);
  color: #fff;
  font-size: 0.95rem;
  font-weight: 600;
  cursor: pointer;
  margin-top: 0.4rem;
}
.wlc-button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.wlc-note {
  margin: 1.2rem 0 0;
  font-size: 0.72rem;
  color: var(--text-muted, #9ca3af);
  text-align: center;
}
.wlc-success {
  text-align: center;
  padding: 1rem 0;
}
.wlc-check {
  width: 56px;
  height: 56px;
  margin: 0 auto 1rem;
  border-radius: 50%;
  background: #dcfce7;
  color: #16a34a;
  font-size: 1.8rem;
  display: flex;
  align-items: center;
  justify-content: center;
}
.wlc-lead-id {
  font-size: 0.8rem;
  color: var(--text-secondary, #6b7280);
  word-break: break-all;
  margin: 0 0 1.4rem;
}
.wlc-error-banner {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  background: #fef2f2;
  color: #b91c1c;
  border: 1px solid #fecaca;
  border-radius: 8px;
  padding: 0.75rem;
  font-size: 0.85rem;
  margin-bottom: 1.2rem;
}
</style>
