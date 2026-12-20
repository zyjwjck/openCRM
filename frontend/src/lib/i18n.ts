import { ref, computed, readonly } from 'vue';
import { translations } from './translations';

// The dictionaries are plain data; index by language code with a loose record.
const dicts = translations as unknown as Record<string, Record<string, unknown>>;
import { LS } from './storage-keys';

/** Global reactive language state; mirrors legacy i18n.svelte.js semantics. */
let initialLang: string | null = null;
export const setInitialLanguage = (lang: string | null) => { initialLang = lang || null; };

export function getCurrentLanguage(): string {
  if (typeof localStorage !== 'undefined') {
    return localStorage.getItem(LS.LANGUAGE) || initialLang || 'en';
  }
  return initialLang || 'en';
}

export const lang = ref<string>(getCurrentLanguage());

export function setCurrentLanguage(next: string) {
  const value = next === 'zh' || next === 'en' ? next : 'en';
  lang.value = value;
  if (typeof localStorage !== 'undefined') localStorage.setItem(LS.LANGUAGE, value);
  if (typeof document !== 'undefined') {
    document.cookie = `language=${value}; path=/; max-age=31536000; SameSite=Lax`;
    document.documentElement.lang = value;
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('languageChange', { detail: { language: value } }));
  }
}

function walk(dict: unknown, parts: string[]): unknown {
  let node: unknown = dict;
  for (const k of parts) {
    if (node === null || node === undefined || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[k];
    if (node === undefined) return undefined;
  }
  return node;
}

export function t(key: string, params?: Record<string, string | number>, language?: string): string {
  if (!key) return '';
  const parts = key.split('.');
  let result = walk(dicts[language ?? lang.value], parts);
  if (result === undefined) result = walk(dicts.en, parts);
  if (result === undefined) return key;
  if (typeof result === 'string' && params) {
    return result.replace(/\{([^}]+)\}/g, (m, p) => (params[p] !== undefined ? String(params[p]) : m));
  }
  return typeof result === 'string' ? result : String(result ?? key);
}

export function useI18n() {
  return { lang: readonly(lang), t: (key: string, params?: Record<string, string | number>) => t(key, params) };
}

export function getTranslatedGreeting(language = lang.value): string {
  const hour = new Date().getHours();
  const dict = dicts[language] || dicts.en;
  const greetings = (dict?.greeting as { morning: string; afternoon: string; evening: string } | undefined) ||
    (dicts.en?.greeting as { morning: string; afternoon: string; evening: string } | undefined) ||
    { morning: 'Good morning', afternoon: 'Good afternoon', evening: 'Good evening' };
  if (hour < 12) return greetings.morning;
  if (hour < 17) return greetings.afternoon;
  return greetings.evening;
}

/** Theme composable: light / dark / system, with legacy events. */
export type Theme = 'light' | 'dark' | 'system';
export const theme = ref<Theme>((localStorage.getItem(LS.THEME) as Theme) || 'system');

function applyTheme() {
  const value = theme.value;
  const dark = value === 'dark' ||
    (value === 'system' && typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);
  if (typeof document !== 'undefined') document.documentElement.classList.toggle('dark', dark);
}

export function setTheme(next: Theme) {
  theme.value = next;
  if (typeof localStorage !== 'undefined') localStorage.setItem(LS.THEME, next);
  applyTheme();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('themeChange', { detail: { theme: next } }));
  }
}

export function initI18nAndTheme() {
  const stored = typeof localStorage !== 'undefined' ? localStorage.getItem(LS.LANGUAGE) : null;
  if (stored === 'zh' || stored === 'en') lang.value = stored;
  if (typeof document !== 'undefined') document.documentElement.lang = lang.value;
  applyTheme();

  if (typeof window === 'undefined') return;
  window.addEventListener('storage', (e) => {
    if (e.key === LS.LANGUAGE && (e.newValue === 'zh' || e.newValue === 'en')) lang.value = e.newValue;
    if (e.key === LS.THEME && (e.newValue === 'light' || e.newValue === 'dark' || e.newValue === 'system')) {
      theme.value = e.newValue as Theme;
      applyTheme();
    }
  });
  window.addEventListener('languageChange', (e) => {
    const value = (e as CustomEvent<{ language?: string }>).detail?.language;
    if (value === 'zh' || value === 'en') lang.value = value;
  });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (theme.value === 'system') applyTheme();
  });
}

export const currentLang = computed(() => lang.value);

/**
 * The theme actually in effect (light/dark), i.e. what the `.dark` class on
 * <html> reflects. `theme` may be 'system', in which case this follows
 * `prefers-color-scheme`.
 */
export const resolvedTheme = computed<'light' | 'dark'>(() => {
  const value = theme.value;
  if (value === 'dark') return 'dark';
  if (value === 'light') return 'light';
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
});
