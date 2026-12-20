/**
 * Baseline route list: every route × 3 projects (light/dark/mobile).
 * Mirrors src/router/index.ts. Protected routes need TEST_EMAIL/TEST_PASSWORD.
 */
export const PUBLIC_ROUTES = [
  '/login', '/privacy', '/terms', '/bounce', '/logout',
];

/**
 * Authenticated but org-less routes (the legacy AUTH_ONLY_ROUTES in
 * hooks.server.js). They need a session but no selected organization.
 */
export const AUTH_ONLY_ROUTES = [
  '/org', '/org/new',
];

export const APP_ROUTES = [
  '/', '/leads', '/contacts', '/accounts', '/opportunities', '/cases',
  '/tasks', '/tasks/board/demo', '/tasks/calendar', '/products',
  '/invoices', '/invoices/new', '/invoices/demo', '/invoicesTemplates',
  '/recurringInvoices', '/estimates', '/commission', '/salesReports',
  '/users', '/profile', '/settings/organization', '/settings/tags',
  '/support', '/agent', '/website-lead-demo',
];

export const PORTAL_ROUTES = [
  '/portal/invoice/demo-token', '/portal/estimate/demo-token',
];

/**
 * Routes where the legacy baseline is broken and the Vue version deliberately
 * renders something different (see src/lib/known-fixes.ts). The comparison
 * still runs, but a difference is the EXPECTED outcome — the test asserts the
 * deviation is present so a regression that copies the broken legacy page
 * cannot pass silently.
 */
export interface ExpectedDeviation {
  /** Why the legacy baseline differs from the Vue implementation. */
  note: string;
  /**
   * The dimensions the difference has to show up in.
   *   - 'pixel': the changed-pixel ratio must exceed the 2% threshold.
   *   - 'style': the body-level computed styles must differ.
   * A deviation that is supposed to stay nearly invisible (e.g. an unstyled
   * legacy error fallback) cannot be asserted through the pixel threshold, so
   * it is asserted through the style dimension instead.
   */
  dimensions: Array<'pixel' | 'style'>;
  /**
   * Console errors the Vue side is allowed to log for this route. The legacy
   * stack reports the very same failure in its *server* console, which the
   * browser-side comparison never sees — without this the route would fail on
   * a "new-only error" that is not a migration defect.
   */
  newOnlyErrors?: RegExp[];
  /**
   * Set when the legacy renders its bare error fallback: that page carries no
   * app markup at all, so the DOM contract cannot match — the Vue page shows
   * the app's own error layout instead (known fixes #8 / #16).
   */
  bareErrorPage?: boolean;
}

export const EXPECTED_DEVIATIONS: Record<string, ExpectedDeviation> = {
  '/org/new': {
    note: 'legacy org/new/+page.svelte calls t() without importing it -> the legacy page renders a 500 error page (known fix #2)',
    dimensions: ['pixel'],
  },
  '/portal/invoice/demo-token': {
    note: "legacy portal/invoice/[token]/+page.server.js throws error(404) and SvelteKit answers with its bare error fallback — the root layout is not rendered, so the page loads no stylesheet at all (Times New Roman, transparent background, black text). The Vue page renders the same message inside the app-styled error card (known fix #8)",
    dimensions: ['style'],
  },
  '/portal/estimate/demo-token': {
    note: "same as the invoice portal: legacy portal/estimate/[token]/+page.server.js throws error(404) -> SvelteKit's bare, stylesheet-less error fallback vs. the Vue app-styled error banner (known fix #8)",
    dimensions: ['style'],
  },
  '/invoices/demo': {
    note: "legacy invoices/[id]/+page.server.js throws error(500) when the invoice id does not exist -> SvelteKit's bare, stylesheet-less error fallback vs. the Vue app-styled error state (known fix #16)",
    dimensions: ['style'],
    // The legacy page carries no app markup at all (no data-slot elements).
    bareErrorPage: true,
    // The legacy logs the failed load in its server console; the SPA has no
    // server, so the same failure shows up in the browser console — once from
    // the app and once from the browser's network panel.
    newOnlyErrors: [
      /Error loading invoice: AxiosError: Request failed with status code 404/,
      /Failed to load resource: the server responded with a status of 404/,
    ],
  },
  '/tasks/board/demo': {
    note: "legacy tasks/board/[boardId]/+page.server.js throws error(500) when the board cannot be loaded -> SvelteKit's bare, stylesheet-less error fallback vs. the Vue app-styled error card inside the app shell (known fix #19)",
    dimensions: ['style'],
    // The legacy page carries no app markup at all (no data-slot elements).
    bareErrorPage: true,
    // The legacy logs the failed load in its server console; the SPA has no
    // server, so the same failure shows up in the browser console.
    newOnlyErrors: [
      /Error loading board: AxiosError: Request failed with status code \d+/,
      /Failed to load resource: the server responded with a status of \d+/,
    ],
  },
};

/**
 * Routes whose page mounts the nanobot micro-frontend, which calls
 * /api/agent/nanobot-credential/ (backend :8765). When that service is not
 * running the endpoint 500s; the legacy stack hides the error server-side
 * while the SPA logs it in the console. This is an environment dependency,
 * not a migration defect — the nanobot-frame contract itself is covered by
 * nanobot-frame.spec.ts. Compare pixels only, ignore console noise here.
 */
export const NANOBOT_ROUTES = ['/agent'];

export const ALL_ROUTES = [
  ...PUBLIC_ROUTES,
  ...AUTH_ONLY_ROUTES,
  ...APP_ROUTES,
  ...PORTAL_ROUTES,
];
