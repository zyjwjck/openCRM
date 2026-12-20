import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Mirrors legacy lib/utils.js — conditional classes + Tailwind conflict resolution. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/**
 * Port of SvelteKit's `<svelte:head>`: set the document title and the
 * `meta[name="description"]` tag. SvelteKit injects the meta tag into the
 * live DOM, so we upsert it here instead of only updating an existing one.
 */
export function setPageMeta(title: string, description?: string) {
  if (typeof document === 'undefined') return;
  document.title = title;
  if (!description) return;
  let meta = document.querySelector('meta[name="description"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute('name', 'description');
    document.head.appendChild(meta);
  }
  meta.setAttribute('content', description);
}
