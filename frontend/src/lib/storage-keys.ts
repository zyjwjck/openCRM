/**
 * Storage keys — copied verbatim from the legacy frontend so sessions and
 * preferences remain interchangeable across both stacks.
 * Source: FRONTEND_ANALYSIS.md / MIGRATION_AUDIT_PLAN.md §1.2-B1.
 */
export const LS = {
  ACCESS_TOKEN: 'access_token',
  REFRESH_TOKEN: 'refresh_token',
  ORG_ID: 'org_id',
  USER: 'user',
  LANGUAGE: 'language',
  THEME: 'theme',
  CHATS: 'chats',
  PRELOADED_DASHBOARD: 'preloaded_dashboard_data',
  NANOBOT_LAST_HASH: 'nanobot.webui.lastHash',
  TASKS_COLUMNS: 'tasks-table-columns',
  ACCOUNTS_COLUMNS: 'accounts-column-config',
  CONTACTS_COLUMNS: 'contacts-column-config',
  CASES_COLUMNS: 'cases-column-config',
  OPPORTUNITIES_COLUMNS: 'opportunities-crm-columns',
  LEADS_COLUMNS: 'leads-column-config',
  RECURRING_INVOICES_COLUMNS: 'recurring-invoices-column-config',
  PRODUCTS_COLUMNS: 'products-column-config',
  INVOICES_COLUMNS: 'invoices-column-config',
  ESTIMATES_COLUMNS: 'estimates-column-config',
} as const;

export const COOKIE = {
  JWT_ACCESS: 'jwt_access',
  JWT_REFRESH: 'jwt_refresh',
  ORG: 'org',
  LANGUAGE: 'language',
  SIDEBAR_STATE: 'sidebar:state',
  OAUTH_STATE: 'oauth_state',
  OAUTH_VERIFIER: 'oauth_code_verifier',
} as const;

export const SS = {
  PRELOADED_DASHBOARD: 'preloaded_dashboard_data',
  NANOBOT_NATIVE_HOST: 'nanobot-webui.native-host',
} as const;

/** Column-config keys by page, for the table components. */
export const COLUMN_KEYS: Record<string, string> = {
  tasks: LS.TASKS_COLUMNS,
  accounts: LS.ACCOUNTS_COLUMNS,
  contacts: LS.CONTACTS_COLUMNS,
  cases: LS.CASES_COLUMNS,
  opportunities: LS.OPPORTUNITIES_COLUMNS,
  leads: LS.LEADS_COLUMNS,
  recurringInvoices: LS.RECURRING_INVOICES_COLUMNS,
  products: LS.PRODUCTS_COLUMNS,
  invoices: LS.INVOICES_COLUMNS,
  estimates: LS.ESTIMATES_COLUMNS,
};
