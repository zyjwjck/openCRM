<script>
  import { apiRequest } from '$lib/api.js';
  import { useI18n } from '$lib/utils/i18n.svelte.js';

  const i18n = useI18n();
  const tr = i18n.t;

  // Svelte 5 runes keep the form reactive.
  let form = $state({ name: '', phone: '', email: '', company: '', message: '' });
  let errors = $state({ name: '', phone: '', email: '', company: '', message: '' });
  let status = $state('idle'); // idle | submitting | success | error
  let result = $state(null); // { path, lead_id }
  let errorMessage = $state('');

  function validate() {
    const next = { name: '', phone: '', email: '', company: '', message: '' };
    if (!form.name.trim()) next.name = tr('wlcRequired');
    if (!form.phone.trim()) next.phone = tr('wlcRequired');
    else if (form.phone.trim().length < 7 || form.phone.trim().length > 25)
      next.phone = tr('wlcInvalidPhone');
    if (!form.email.trim()) next.email = tr('wlcRequired');
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()))
      next.email = tr('wlcInvalidEmail');
    if (!form.company.trim()) next.company = tr('wlcRequired');
    if (!form.message.trim()) next.message = tr('wlcRequired');
    errors = next;
    return Object.keys(next).length === 0;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!validate()) return;
    status = 'submitting';
    errorMessage = '';
    try {
      const credentialData = await apiRequest('/agent/nanobot-credential/');
      const credential = credentialData?.credential || '';
      if (!credential) throw new Error('No credential');
      const response = await apiRequest('/agent/website-lead/', {
        method: 'POST',
        body: {
          name: form.name.trim(),
          phone: form.phone.trim(),
          email: form.email.trim(),
          company: form.company.trim(),
          message: form.message.trim(),
          credential,
        },
      });
      result = { path: response?.path || 'fallback', lead_id: response?.lead_id };
      status = 'success';
    } catch (err) {
      errorMessage = err?.message || tr('wlcErrorGeneric');
      status = 'error';
    }
  }

  function reset() {
    form = { name: '', phone: '', email: '', company: '', message: '' };
    errors = { name: '', phone: '', email: '', company: '', message: '' };
    result = null;
    errorMessage = '';
    status = 'idle';
  }
</script>

<svelte:head>
  <title>{tr('wlcBadge')}</title>
</svelte:head>

<div class="wlc-page">
  <div class="wlc-card">
    {#if status === 'success'}
      <div class="wlc-success">
        <div class="wlc-check" aria-hidden="true">✓</div>
        <h2>{tr('wlcSuccessTitle')}</h2>
        <p class="wlc-muted">
          {result?.path === 'ai' ? tr('wlcSuccessByAi') : tr('wlcSuccessByFallback')}
        </p>
        {#if result?.lead_id}
          <p class="wlc-lead-id">{tr('wlcLeadId')}: {result.lead_id}</p>
        {/if}
        <button type="button" class="wlc-button" onclick={reset}>{tr('wlcReset')}</button>
      </div>
    {:else}
      <div class="wlc-badge">{tr('wlcBadge')}</div>
      <h2 class="wlc-title">{tr('wlcTitle')}</h2>
      <p class="wlc-subtitle">{tr('wlcSubtitle')}</p>

      {#if status === 'error'}
        <div class="wlc-error-banner" role="alert">
          <strong>{tr('wlcErrorTitle')}</strong>
          <span>{errorMessage}</span>
        </div>
      {/if}

      <form onsubmit={handleSubmit} novalidate>
        <label class="wlc-field">
          <span>{tr('wlcName')}</span>
          <input
            type="text"
            bind:value={form.name}
            placeholder={tr('wlcNamePlaceholder')}
            aria-invalid={!!errors.name}
          />
          {#if errors.name}<small class="wlc-err">{errors.name}</small>{/if}
        </label>

        <label class="wlc-field">
          <span>{tr('wlcPhone')}</span>
          <input
            type="tel"
            bind:value={form.phone}
            placeholder={tr('wlcPhonePlaceholder')}
            aria-invalid={!!errors.phone}
          />
          {#if errors.phone}<small class="wlc-err">{errors.phone}</small>{/if}
        </label>

        <label class="wlc-field">
          <span>{tr('wlcEmail')}</span>
          <input
            type="email"
            bind:value={form.email}
            placeholder={tr('wlcEmailPlaceholder')}
            aria-invalid={!!errors.email}
          />
          {#if errors.email}<small class="wlc-err">{errors.email}</small>{/if}
        </label>

        <label class="wlc-field">
          <span>{tr('wlcCompany')}</span>
          <input
            type="text"
            bind:value={form.company}
            placeholder={tr('wlcCompanyPlaceholder')}
            aria-invalid={!!errors.company}
          />
          {#if errors.company}<small class="wlc-err">{errors.company}</small>{/if}
        </label>

        <label class="wlc-field">
          <span>{tr('wlcMessage')}</span>
          <textarea
            rows="3"
            bind:value={form.message}
            placeholder={tr('wlcMessagePlaceholder')}
            aria-invalid={!!errors.message}
          ></textarea>
          {#if errors.message}<small class="wlc-err">{errors.message}</small>{/if}
        </label>

        <button type="submit" class="wlc-button" disabled={status === 'submitting'}>
          {status === 'submitting' ? tr('wlcSubmitting') : tr('wlcSubmit')}
        </button>
      </form>
      <p class="wlc-note">{tr('wlcDemoNote')}</p>
    {/if}
  </div>
</div>

<style>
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
