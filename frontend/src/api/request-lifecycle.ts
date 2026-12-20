/**
 * Shared request lifecycle for Vue list pages.
 *
 * Option/auxiliary endpoints are cached for a bounded lifetime, identical
 * concurrent requests are coalesced, and callers can detach without aborting a
 * request that another page still needs. Primary entity requests are never
 * cached here; pages pass their own AbortSignal to those directly.
 */
import api from '@/api';
import { LS } from '@/lib/storage-keys';

const CACHE_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 64;
const BASE = 'http://request-lifecycle.local';

const CACHEABLE_PATHS = new Set([
  '/users/get-teams-and-users/',
  '/tags/',
  '/accounts/',
  '/contacts/',
  '/opportunities/',
  '/cases/',
  '/leads/',
  '/options/',
]);

type ParamValue = string | number | boolean | null | undefined | Array<string | number | boolean>;
type ParamInput = Record<string, ParamValue> | URLSearchParams;

export interface OptionRequestOptions<T> {
  params?: ParamInput;
  signal?: AbortSignal;
  /** Returned when the caller detaches before the shared request settles. */
  fallback?: T;
}

interface CacheEntry {
  value: unknown;
  expiresAt: number;
}

interface InflightEntry {
  key: string;
  controller: AbortController;
  subscribers: number;
  promise: Promise<unknown>;
}

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, InflightEntry>();

function storageValue(key: string): string {
  if (typeof localStorage === 'undefined') return '';
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function currentScope(): string {
  let userKey = '';
  try {
    const raw = storageValue(LS.USER);
    if (raw) {
      const user = JSON.parse(raw) as { id?: string | number; email?: string };
      userKey = String(user.id ?? user.email ?? '');
    }
  } catch {
    userKey = '';
  }
  return `${storageValue(LS.ORG_ID)}|${storageValue(LS.ACCESS_TOKEN)}|${userKey}`;
}

function paramEntries(params?: ParamInput): Array<[string, string]> {
  const entries: Array<[string, string]> = [];
  if (!params) return entries;
  if (params instanceof URLSearchParams) {
    params.forEach((value, key) => entries.push([key, value]));
    return entries;
  }
  Object.keys(params)
    .sort()
    .forEach((key) => {
      const value = params[key];
      if (value === undefined || value === null) return;
      if (Array.isArray(value)) {
        value.forEach((item) => entries.push([key, String(item)]));
      } else {
        entries.push([key, String(value)]);
      }
    });
  return entries;
}

function buildKey(url: string, params?: ParamInput): string {
  const parsed = new URL(url, BASE);
  const entries = [...parsed.searchParams.entries(), ...paramEntries(params)].sort((a, b) =>
    a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0]),
  );
  return `GET|${parsed.pathname}|${JSON.stringify(entries)}|${currentScope()}`;
}

function setCache(key: string, value: unknown): void {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

function startRequest(key: string, url: string, params?: ParamInput): InflightEntry {
  const controller = new AbortController();
  const entry: InflightEntry = {
    key,
    controller,
    subscribers: 0,
    promise: Promise.resolve(),
  };
  const config: { signal: AbortSignal; params?: ParamInput } = { signal: controller.signal };
  if (params) config.params = params;

  const promise = api
    .get<unknown>(url, config)
    .then((value) => {
      setCache(key, value);
      return value;
    })
    .finally(() => {
      if (inflight.get(key) === entry) inflight.delete(key);
    });
  // If every consumer detaches, the shared promise still rejects. Keep that
  // rejection handled so the browser does not report an unhandled error.
  void promise.catch(() => undefined);
  entry.promise = promise;
  inflight.set(key, entry);
  return entry;
}

function attachConsumer<T>(entry: InflightEntry, signal: AbortSignal | undefined, fallback: T): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let released = false;
    let onAbort: () => void = () => undefined;

    const release = (abortNetwork: boolean) => {
      if (released) return;
      released = true;
      entry.subscribers = Math.max(0, entry.subscribers - 1);
      if (abortNetwork && entry.subscribers === 0 && !entry.controller.signal.aborted) {
        entry.controller.abort();
      }
      signal?.removeEventListener('abort', onAbort);
    };

    onAbort = () => {
      release(true);
      resolve(fallback);
    };

    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener('abort', onAbort, { once: true });
    entry.promise.then(
      (value) => {
        release(false);
        resolve(value as T);
      },
      (error) => {
        release(false);
        reject(error);
      },
    );
  });
}

/**
 * Fetch an option/auxiliary payload with TTL reuse and in-flight coalescing.
 * Non-allowlisted URLs fall back to a plain API call and are never cached.
 */
export function getOptionData<T>(url: string, options: OptionRequestOptions<T> = {}): Promise<T> {
  const { params, signal, fallback = undefined as T } = options;
  const parsed = new URL(url, BASE);
  const path = parsed.pathname;

  if (!CACHEABLE_PATHS.has(path)) {
    if (signal?.aborted) return Promise.resolve(fallback);
    const config: { signal?: AbortSignal; params?: ParamInput } = {};
    if (signal) config.signal = signal;
    if (params) config.params = params;
    return api.get<T>(url, config);
  }

  const key = buildKey(url, params);
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return Promise.resolve(signal?.aborted ? fallback : (cached.value as T));
  }
  if (cached) cache.delete(key);

  const entry = inflight.get(key) ?? startRequest(key, url, params);
  entry.subscribers += 1;
  return attachConsumer(entry, signal, fallback);
}

/** Drop all cached option payloads (e.g. on logout or organization switch). */
export function clearOptionCache(): void {
  cache.clear();
}

/** True when an error is an intentional cancellation, not a user-facing failure. */
export function isRequestCancelled(error: unknown): boolean {
  const err = error as { code?: string; name?: string } | null;
  if (!err) return false;
  return err.code === 'ERR_CANCELED' || err.name === 'CanceledError' || err.name === 'AbortError';
}

export interface LoadAttempt {
  generation: number;
  signal: AbortSignal;
  isCurrent: () => boolean;
  /** Release the in-flight slot. Call exactly once per attempt. */
  finish: () => void;
}

export interface LoadLifecycle {
  begin(options?: { supersede?: boolean }): LoadAttempt;
  /** True while a load started through this lifecycle is still running. */
  isBusy(): boolean;
  cancel(): void;
}

/**
 * Page-level load generation.
 *
 * An automatic refresh must never cancel the load that is already running:
 * the poll interval (3s) is shorter than several endpoints (18-29s), so
 * cancelling on every tick starves the page forever. Only an explicit reload
 * (filter, pagination, route change, save) supersedes the previous load.
 */
export function createLoadLifecycle(): LoadLifecycle {
  let generation = 0;
  let active: AbortController | null = null;
  let pending = 0;

  return {
    begin(options: { supersede?: boolean } = {}): LoadAttempt {
      if (options.supersede) {
        active?.abort();
        active = null;
      }
      generation += 1;
      const controller = new AbortController();
      active = controller;
      const attemptGeneration = generation;
      pending += 1;
      let released = false;
      return {
        generation: attemptGeneration,
        signal: controller.signal,
        isCurrent: () => attemptGeneration === generation && !controller.signal.aborted,
        finish: () => {
          if (released) return;
          released = true;
          pending = Math.max(0, pending - 1);
        },
      };
    },
    isBusy: () => pending > 0,
    cancel(): void {
      generation += 1;
      active?.abort();
      active = null;
      pending = 0;
    },
  };
}
