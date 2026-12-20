/**
 * Cookie session helpers.
 *
 * Legacy: /login/session (+server.js) wrote httpOnly jwt_access/jwt_refresh and
 * a readable org cookie, consumed by SvelteKit hooks.server.js. In the Vue SPA
 * there is no server hook, so the axios client uses the localStorage tokens,
 * but we still write the same cookie names/attributes so the session is visible
 * to any retained server and to the legacy stack during dual-stack operation.
 *
 * A production BFF should call setSessionCookies() server-side to restore
 * httpOnly; the client call here is a compatibility fallback.
 */
import { COOKIE } from './storage-keys';

function writeCookie(name: string, value: string, opts: { httpOnly?: boolean; maxAge: number; sameSite?: string }) {
  // document.cookie cannot set httpOnly; documented in the comment above.
  const parts = [
    `${encodeURIComponent(name)}=${encodeURIComponent(value)}`,
    'path=/',
    `max-age=${opts.maxAge}`,
    `SameSite=${opts.sameSite ?? 'Lax'}`,
    ...(location.protocol === 'https:' ? ['Secure'] : []),
  ];
  document.cookie = parts.join('; ');
}

export function setSessionCookies(accessToken: string, refreshToken: string, orgId?: string | null) {
  writeCookie(COOKIE.JWT_ACCESS, accessToken, { maxAge: 60 * 60 * 24 });
  writeCookie(COOKIE.JWT_REFRESH, refreshToken, { maxAge: 60 * 60 * 24 * 14 });
  if (orgId) writeCookie(COOKIE.ORG, orgId, { maxAge: 60 * 60 * 24 * 14 });
}

export function clearSessionCookies() {
  for (const name of Object.values(COOKIE)) {
    document.cookie = `${encodeURIComponent(name)}=; path=/; max-age=0`;
  }
}
