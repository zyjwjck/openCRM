/**
 * Shared login helpers for the dual-stack test suite.
 *
 * The legacy stack authenticates through an httpOnly session cookie written by
 * its own /login/session endpoint, so the cookie must be set on the browser
 * context (document.cookie cannot write httpOnly). The Vue SPA keeps the
 * tokens in localStorage under the legacy storage keys.
 */
import type { BrowserContext, Page } from '@playwright/test';

const API = process.env.API_BASE_URL ?? 'http://127.0.0.1:8099/api';

export interface Session {
  accessToken: string;
  refreshToken: string;
  orgId: string;
  email: string;
  /** The full user payload as returned by the login endpoint. */
  user: Record<string, unknown>;
}

export async function loginToBackend(
  email = process.env.TEST_EMAIL ?? '',
  password = process.env.TEST_PASSWORD ?? '',
): Promise<Session> {
  if (!email || !password) throw new Error('TEST_EMAIL / TEST_PASSWORD are required');
  const res = await fetch(`${API}/auth/login/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(`backend login failed: ${res.status} ${await res.text()}`);
  const data = (await res.json()) as {
    access_token: string;
    refresh_token: string;
    current_org?: { id: string };
    user?: Record<string, unknown>;
  };
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    orgId: data.current_org?.id ?? '',
    email,
    user: data.user ?? { email },
  };
}

/**
 * Legacy stack: session cookies (jwt_access / jwt_refresh / org).
 *
 * The cookie injection replaces the legacy login form, which is why the
 * localStorage state that form produces has to be reproduced here as well.
 * `routes/(no-layout)/login/+page.svelte` calls `auth.login()`, and
 * `api.js:248-256` then stores the tokens *and* the user payload under the
 * legacy storage keys. Without that seeding the legacy stack would run as a
 * "logged in but userless" session: `getCurrentUser()` returns null, so every
 * role dependent UI (e.g. the admin-only buttons on /commission) stays hidden
 * while the Vue stack — which reads the very same key — renders it. The
 * difference is an artefact of the harness, not a migration defect.
 */
export async function applyLegacySession(ctx: BrowserContext, session: Session, host = '127.0.0.1') {
  await ctx.addCookies([
    { name: 'jwt_access', value: session.accessToken, domain: host, path: '/' },
    { name: 'jwt_refresh', value: session.refreshToken, domain: host, path: '/' },
    { name: 'org', value: session.orgId, domain: host, path: '/' },
  ]);
  await ctx.addInitScript((payload: { t: string; r: string; o: string; u: Record<string, unknown> }) => {
    localStorage.setItem('access_token', payload.t);
    localStorage.setItem('refresh_token', payload.r);
    localStorage.setItem('org_id', payload.o);
    localStorage.setItem('user', JSON.stringify(payload.u));
  }, { t: session.accessToken, r: session.refreshToken, o: session.orgId, u: session.user });
}

/**
 * Force the dark theme on the legacy stack.
 *
 * The legacy app applies the `dark` class in AppSidebar only, so every page
 * outside the app shell (login, terms, privacy, bounce, org) stays light even
 * when the OS asks for a dark colour scheme. The Vue app applies the theme
 * globally (src/lib/i18n.ts -> applyTheme), so in the "dark" project the two
 * stacks would render completely different pages (98% changed pixels) and the
 * comparison would say nothing about the actual design.
 *
 * Adding the class here reproduces what the legacy stack does on its own app
 * shell pages, so the two *dark* designs get compared. The missing theme
 * switch itself is a legacy defect and is recorded in src/lib/known-fixes.ts.
 */
export async function forceDarkTheme(ctx: BrowserContext) {
  await ctx.addInitScript(() => {
    const apply = () => {
      const el = document.documentElement;
      if (el && !el.classList.contains('dark')) el.classList.add('dark');
    };
    const boot = () => {
      apply();
      const el = document.documentElement;
      if (!el) return;
      // The legacy stack removes the class when the saved theme is 'light'.
      // The harness never sets that key, but the observer keeps the forced
      // theme stable across the client's own theme effect.
      new MutationObserver(apply).observe(el, { attributes: true, attributeFilter: ['class'] });
    };
    if (document.documentElement) boot();
    else document.addEventListener('DOMContentLoaded', boot, { once: true });
  });
}

/**
 * Vue stack: the SPA reads the tokens from localStorage under the legacy keys.
 * The real access token is reused (not a forged one) so both stacks render the
 * same API data — a forged token would make every Vue API call 401 while the
 * legacy stack still had a valid session, which would show up as bogus
 * "difference" in the visual comparison.
 */
export async function applyVueSession(ctx: BrowserContext, session: Session) {
  await ctx.addInitScript((payload: { t: string; r: string; o: string; u: Record<string, unknown> }) => {
    localStorage.setItem('access_token', payload.t);
    localStorage.setItem('refresh_token', payload.r);
    localStorage.setItem('org_id', payload.o);
    // The app reads the profile from localStorage under the legacy 'user' key.
    // The real payload (with the organization roles) is stored, otherwise
    // role dependent UI (e.g. the admin-only comment delete button) would
    // never show up in the Vue stack.
    localStorage.setItem('user', JSON.stringify(payload.u));
  }, { t: session.accessToken, r: session.refreshToken, o: session.orgId, u: session.user });
}

/** Wait until the app shell has painted (the legacy dev server compiles lazily). */
export async function waitForApp(page: Page, selector: string, timeout = 60_000) {
  await page.waitForSelector(selector, { timeout }).catch(() => undefined);
}
