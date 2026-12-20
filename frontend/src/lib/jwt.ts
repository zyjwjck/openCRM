/**
 * JWT payload decoding — client-side equivalent of the legacy
 * `frontend/src/hooks.server.js` helpers (decodeJwtPayload / verifyTokenLocally /
 * tokenHasOrgContext).
 *
 * The legacy stack decoded the JWT on the server and exposed it through
 * `locals.user` / `locals.org_name` / `locals.org_settings`. The Vue SPA has no
 * server hook, so the same claims are decoded in the browser to build the
 * identical `user` object that AppSidebar renders.
 *
 * NOTE: this is a *local* decode (no signature verification) — exactly like the
 * legacy hook. It is only used to read claims; authorisation is enforced by the
 * Django backend on every API call.
 */

export interface JwtPayload {
  org_id?: string;
  org_name?: string;
  role?: string;
  user_id?: string;
  user_name?: string;
  user_email?: string;
  user_profile_pic?: string;
  exp?: number;
  iat?: number;
  org_settings?: {
    default_currency?: string;
    currency_symbol?: string;
    default_country?: string | null;
  };
}

/** The `locals.user` shape built by the legacy hook. */
export interface SessionUser {
  id?: string;
  name: string;
  email: string;
  profilePhoto: string;
}

/** Decode the payload segment without verifying the signature. */
export function decodeJwtPayload(token: string | null | undefined): JwtPayload | null {
  if (!token) return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = atob(base64);
    // Restore UTF-8 multi-byte characters that atob() yields as latin1.
    const text = decodeURIComponent(
      jsonPayload
        .split('')
        .map((c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0'))
        .join(''),
    );
    return JSON.parse(text) as JwtPayload;
  } catch {
    return null;
  }
}

/** Verify expiry locally; expired tokens are treated as absent. */
export function verifyTokenLocally(token: string | null | undefined): JwtPayload | null {
  const payload = decodeJwtPayload(token);
  if (!payload) return null;
  if (payload.exp && payload.exp * 1000 < Date.now()) return null;
  return payload;
}

/** True when the token already carries the given org context. */
export function tokenHasOrgContext(token: string | null | undefined, orgId: string): boolean {
  const payload = decodeJwtPayload(token);
  return Boolean(payload && payload.org_id === orgId);
}

/**
 * Role of the org context the token was issued for.
 *
 * The legacy hook built `locals.profile` from the decoded JWT
 * (`role: jwtPayload.role || 'USER'`, see frontend/src/hooks.server.js) and the
 * list pages derived their admin-only behaviour from it. The SPA has no server
 * hook, so the same claim is read from the stored access token.
 */
export function roleFromToken(token: string | null | undefined): string {
  return decodeJwtPayload(token)?.role || 'USER';
}

/** True when the token carries the ADMIN role for the current org. */
export function isAdminToken(token: string | null | undefined): boolean {
  return roleFromToken(token) === 'ADMIN';
}

/** Build the `locals.user` equivalent from JWT claims. */
export function userFromPayload(payload: JwtPayload | null): SessionUser {
  return {
    id: payload?.user_id,
    name: payload?.user_name || '',
    email: payload?.user_email || '',
    profilePhoto: payload?.user_profile_pic || '',
  };
}
