/**
 * Runtime configuration.
 * Mirrors SvelteKit's $env/dynamic/public PUBLIC_DJANGO_API_URL semantics:
 * read at runtime from window.__APP_CONFIG__, never baked at build time.
 *
 * Dev vs. prod:
 *   - In dev the app is served by Vite on :5174 and the backend on :8099.
 *     A cross-origin request would be rejected by Django's CORS allowlist
 *     (which is pinned to the legacy origin), so the dev server proxies
 *     /api -> :8099 (see vite.config.ts). We therefore use the SAME-ORIGIN
 *     relative path in dev and let the proxy forward it.
 *   - In production the app is served by the same origin as the API (or the
 *     runtime config points at the API host), so the absolute URL is used.
 */
declare global {
  interface Window {
    __APP_CONFIG__?: { PUBLIC_DJANGO_API_URL?: string };
  }
}

export function getApiBaseUrl(): string {
  const fromRuntime = typeof window !== 'undefined' ? window.__APP_CONFIG__?.PUBLIC_DJANGO_API_URL : undefined;

  // Dev: same-origin, proxied by Vite. Keeps the session cookie first-party
  // and avoids the backend's CORS allowlist (pinned to the legacy origin).
  if (import.meta.env.DEV) return '/api';

  const host = fromRuntime || 'http://localhost:8099';
  return `${host.replace(/\/$/, '')}/api`;
}

export default { getApiBaseUrl };
