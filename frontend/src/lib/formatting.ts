/**
 * Formatting utilities for consistent data display across the application.
 * Vue port of frontend/src/lib/utils/formatting.js.
 *
 * Pure-Intl implementation: no date-fns dependency. Signatures and language
 * handling mirror the legacy module (defaults to the current language).
 */

import { getCurrentLanguage } from '@/lib/i18n';

/**
 * Map i18n language code to Intl locale
 */
function getIntlLocale(lang?: string): string {
  if (!lang) return 'en-US';
  const lower = String(lang).toLowerCase();
  if (lower === 'zh' || lower.startsWith('zh-cn')) return 'zh-CN';
  if (lower.startsWith('zh-tw') || lower.startsWith('zh-hk')) return 'zh-TW';
  return 'en-US';
}

/**
 * Pick a default date format string based on current language
 */
function getDefaultDateFormat(lang = getCurrentLanguage()): string {
  if (lang && String(lang).toLowerCase().startsWith('zh')) {
    return 'yyyy年M月d日';
  }
  return 'MMM d, yyyy';
}

/**
 * Format a date string to a human-readable format.
 * Pass a reactive `lang` so the value updates on language switch.
 * `formatStr` accepts a date-fns style pattern; the two legacy defaults
 * ('yyyy年M月d日' / 'MMM d, yyyy') are rendered from Date parts via Intl.
 */
export function formatDate(
  date: string | Date | null | undefined,
  formatStr?: string,
  lang: string = getCurrentLanguage()
): string {
  if (!date) return '-';
  const locale = getIntlLocale(lang);
  const d = new Date(date);
  const month = d.toLocaleDateString(locale, { month: 'short' });
  const day = d.getDate();
  const year = d.getFullYear();
  try {
    const fmt = formatStr || getDefaultDateFormat(lang);
    if (fmt === 'yyyy年M月d日') return `${year}年${d.getMonth() + 1}月${day}日`;
    if (fmt === 'MMM d, yyyy') return `${month} ${day}, ${year}`;
    return d.toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return '-';
  }
}

/**
 * Format a date as relative time (e.g., "2 hours ago")
 */
export function formatRelativeDate(
  date: string | Date | null | undefined,
  lang: string = getCurrentLanguage()
): string {
  if (!date) return '-';
  try {
    const diffMs = new Date(date).getTime() - Date.now();
    const rtf = new Intl.RelativeTimeFormat(getIntlLocale(lang), { numeric: 'auto' });
    const abs = Math.abs(diffMs);
    if (abs < 60_000) return rtf.format(Math.round(diffMs / 1000), 'second');
    if (abs < 3_600_000) return rtf.format(Math.round(diffMs / 60_000), 'minute');
    if (abs < 86_400_000) return rtf.format(Math.round(diffMs / 3_600_000), 'hour');
    if (abs < 604_800_000) return rtf.format(Math.round(diffMs / 86_400_000), 'day');
    if (abs < 2_630_016_000) return rtf.format(Math.round(diffMs / 604_800_000), 'week');
    if (abs < 31_557_600_000) return rtf.format(Math.round(diffMs / 2_630_016_000), 'month');
    return rtf.format(Math.round(diffMs / 31_557_600_000), 'year');
  } catch {
    return '-';
  }
}

/**
 * Format a number as currency
 */
export function formatCurrency(
  amount: number | string | null | undefined,
  currency = 'USD',
  compact = false,
  lang: string = getCurrentLanguage()
): string {
  if (amount === null || amount === undefined) return '-';

  const numAmount = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (Number.isNaN(numAmount)) return '-';

  const currencyCode = currency && currency.length === 3 ? currency : 'USD';
  const locale = getIntlLocale(lang);

  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: currencyCode,
      notation: compact ? 'compact' : 'standard',
      maximumFractionDigits: compact ? 1 : 2
    }).format(numAmount);
  } catch {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currencyCode,
      notation: compact ? 'compact' : 'standard',
      maximumFractionDigits: compact ? 1 : 2
    }).format(numAmount);
  }
}

/**
 * Format a number with commas
 */
export function formatNumber(num: number | null | undefined): string {
  if (num === null || num === undefined) return '-';
  return new Intl.NumberFormat(getIntlLocale(getCurrentLanguage())).format(num);
}

/**
 * Get initials from a name string
 */
export function getInitials(name: string | null | undefined, maxLength = 2): string {
  if (!name) return '';
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, maxLength);
}

/**
 * Get initials from first and last name
 */
export function getNameInitials(firstName?: string | null, lastName?: string | null): string {
  const first = firstName?.[0] || '';
  const last = lastName?.[0] || '';
  return `${first}${last}`.toUpperCase();
}

/**
 * Format a phone number for display
 */
export function formatPhone(phone: string | null | undefined): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return phone;
}