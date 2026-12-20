import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { getApiBaseUrl } from '@/lib/config';
import { LS } from '@/lib/storage-keys';

/**
 * Unified API client. Replaces the legacy split between api.js (localStorage)
 * and api-helpers.js (httpOnly cookies). Keeps the same storage keys and the
 * same 401 refresh-and-retry semantics.
 */
const api = axios.create({
  baseURL: getApiBaseUrl(),
  headers: { 'Content-Type': 'application/json' },
});

function getToken(): string | null {
  return localStorage.getItem(LS.ACCESS_TOKEN);
}
function getRefresh(): string | null {
  return localStorage.getItem(LS.REFRESH_TOKEN);
}
function setTokens(access: string, refresh?: string) {
  localStorage.setItem(LS.ACCESS_TOKEN, access);
  if (refresh) localStorage.setItem(LS.REFRESH_TOKEN, refresh);
}
export function clearAuthData() {
  [LS.ACCESS_TOKEN, LS.REFRESH_TOKEN, LS.ORG_ID, LS.USER].forEach((k) => localStorage.removeItem(k));
}

let refreshing: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const token = getRefresh();
    if (!token) return null;
    try {
      const { data } = await axios.post(`${getApiBaseUrl()}/auth/refresh-token/`, {
        refresh: token,
      });
      setTokens(data.access, data.refresh || token);
      return data.access as string;
    } catch {
      clearAuthData();
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  // Legacy apiRequest()/api.js returned the parsed body directly; unwrap to match.
  (response) => response.data,
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    if (error.response?.status === 401 && original && !original._retry) {
      original._retry = true;
      const newToken = await refreshAccessToken();
      if (newToken) {
        original.headers.Authorization = `Bearer ${newToken}`;
        return api.request(original);
      }
      if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  },
);

/** Error messages are rendered into the DOM — keep them bounded. */
const MAX_ERROR_MESSAGE_LENGTH = 300;

function truncateMessage(message: string): string {
  if (message.length <= MAX_ERROR_MESSAGE_LENGTH) return message;
  return `${message.slice(0, MAX_ERROR_MESSAGE_LENGTH)}…`;
}

/**
 * Normalize Django error payloads to a readable message (mirrors api-helpers.js).
 *
 * The legacy helper reads the body with `response.json().catch(() => ({}))`, so a
 * non-JSON body (e.g. Django's HTML debug page for a 500) degraded to the plain
 * `HTTP <status>: <statusText>`. axios instead hands the raw body over, and a
 * string body must NOT be run through `Object.entries()` — that expands it into
 * one entry per character, which produced a 1.1 million character error message
 * and blew the mobile page up to 1.1 million pixels high.
 */
export function normalizeError(error: unknown): string {
  const ax = error as AxiosError<Record<string, unknown>>;
  const data = ax.response?.data;
  if (!data) return ax.message || 'Request failed';
  // A non-JSON body (HTML error page, plain text, …) has no field structure —
  // report it the way the legacy helper did instead of expanding it.
  if (typeof data !== 'object') {
    const status = ax.response?.status;
    return status
      ? truncateMessage(`HTTP ${status}: ${ax.response?.statusText ?? ''}`.trim())
      : truncateMessage(ax.message || 'Request failed');
  }
  if (typeof data.detail === 'string') return truncateMessage(data.detail);
  if (typeof data.error === 'string') return truncateMessage(data.error);
  if (typeof data.non_field_errors === 'string') return truncateMessage(data.non_field_errors);
  if (Array.isArray(data.non_field_errors)) return truncateMessage(data.non_field_errors.join(', '));
  if (typeof data.errors === 'object' && data.errors) {
    return truncateMessage(
      Object.entries(data.errors)
        .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`)
        .join('; '),
    );
  }
  const fieldErrors = Object.entries(data)
    .filter(([, v]) => typeof v === 'string' || Array.isArray(v))
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`)
    .join('; ');
  return truncateMessage(fieldErrors || ax.message || `HTTP ${ax.response?.status}`);
}

/**
 * Typed surface: the response interceptor unwraps response.data, so consumers
 * receive the body directly. Axios' own types don't reflect that, hence this cast.
 */
type Unwrapped = {
  get<T = any>(url: string, config?: object): Promise<T>;
  post<T = any>(url: string, body?: unknown, config?: object): Promise<T>;
  put<T = any>(url: string, body?: unknown, config?: object): Promise<T>;
  patch<T = any>(url: string, body?: unknown, config?: object): Promise<T>;
  delete<T = any>(url: string, config?: object): Promise<T>;
};

const client = api as unknown as Unwrapped;
export { client };
export default client;
