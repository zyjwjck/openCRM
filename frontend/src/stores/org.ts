/**
 * Org settings store — port of `frontend/src/lib/stores/org.js`.
 *
 * Legacy initialised it from `locals.org_settings`, which the SvelteKit hook
 * took from the JWT claims (`org_settings`) with a USD/$ fallback. The Vue SPA
 * reads the same claims from the decoded JWT, so the behaviour is identical.
 */
import { ref } from 'vue';
import { clearOptionCache } from '@/api/request-lifecycle';

export interface OrgSettings {
  default_currency: string;
  currency_symbol: string;
  default_country: string | null;
}

const DEFAULT_SETTINGS: OrgSettings = {
  default_currency: 'USD',
  currency_symbol: '$',
  default_country: null,
};

export const orgSettings = ref<OrgSettings>({ ...DEFAULT_SETTINGS });

export function initOrgSettings(settings: Partial<OrgSettings> | undefined | null) {
  clearOptionCache();
  orgSettings.value = {
    default_currency: settings?.default_currency || 'USD',
    currency_symbol: settings?.currency_symbol || '$',
    default_country: settings?.default_country ?? null,
  };
}
