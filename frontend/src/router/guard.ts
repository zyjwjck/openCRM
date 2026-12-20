/**
 * Route guard — the Vue-SPA equivalent of the legacy
 * `frontend/src/hooks.server.js` route protection.
 *
 * Legacy semantics reproduced here:
 *   - PUBLIC_ROUTES  : no session required
 *   - AUTH_ONLY      : session required, org context NOT required (/org)
 *   - everything else: session + org context required
 *   - no session     -> redirect /login
 *   - session but no org -> redirect /org
 *
 * Legacy deviation (fixed here, see src/lib/known-fixes.ts #5):
 *   The legacy hook only listed '/login', '/logout' and '/bounce' as public, so
 *   '/privacy', '/terms' and the token-based '/portal/**' pages redirected to
 *   /login even though their own page code documents them as public
 *   ("Public Invoice Portal Page ... No authentication required") and the login
 *   page links to /privacy and /terms. The Vue version treats them as public.
 */
import type { NavigationGuard, Router } from 'vue-router';
import { decodeJwtPayload, verifyTokenLocally } from '@/lib/jwt';
import { LS } from '@/lib/storage-keys';

export const PUBLIC_ROUTES = ['/login', '/logout', '/bounce', '/privacy', '/terms'];
export const PORTAL_ROUTES = ['/portal'];
export const AUTH_ONLY_ROUTES = ['/org'];

function matches(pathname: string, routes: string[]): boolean {
  return routes.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

export function isPublicRoute(pathname: string): boolean {
  return matches(pathname, PUBLIC_ROUTES) || matches(pathname, PORTAL_ROUTES);
}

export function isAuthOnlyRoute(pathname: string): boolean {
  return matches(pathname, AUTH_ONLY_ROUTES);
}

export interface GuardContext {
  /** Access token from localStorage (the axios client reads the same key). */
  accessToken: string | null;
  /** Org id from localStorage / cookie. */
  orgId: string | null;
}

export function readGuardContext(): GuardContext {
  const cookieOrg = typeof document !== 'undefined'
    ? document.cookie
        .split(';')
        .map((c) => c.trim())
        .find((c) => c.startsWith('org='))
        ?.slice('org='.length)
    : undefined;
  return {
    accessToken: localStorage.getItem(LS.ACCESS_TOKEN),
    orgId: localStorage.getItem(LS.ORG_ID) ?? (cookieOrg || null),
  };
}

/**
 * Decide where the router should go.
 * Returns `null` when navigation is allowed, otherwise the target path.
 */
export function resolveGuard(pathname: string, ctx: GuardContext): string | null {
  const payload = verifyTokenLocally(ctx.accessToken);
  const hasSession = Boolean(payload);

  // Dev-only component gallery (registered under import.meta.env.DEV).
  if (pathname.startsWith('/_gallery')) return null;

  if (isPublicRoute(pathname)) {
    // Legacy: a valid session visiting /login still lands on /login
    // (the page itself redirects when a session exists).
    return null;
  }

  if (!hasSession) return '/login';

  if (isAuthOnlyRoute(pathname)) return null;

  // Protected route: the token must carry the selected org context.
  const orgId = ctx.orgId;
  if (!orgId) return '/org';
  if (payload && decodeJwtPayload(ctx.accessToken)?.org_id !== orgId) return '/org';

  return null;
}

/** Vue Router guard entry point. */
export function createNavigationGuard(router: Router): void {
  router.beforeEach(((to) => {
    if (typeof window === 'undefined') return true;
    return resolveGuard(to.path, readGuardContext());
  }) as NavigationGuard);
}
