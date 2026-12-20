import { devices } from '@playwright/test';

/**
 * Device options per project.
 *
 * They live in one place on purpose: `browser.newContext()` does NOT inherit
 * the project's `use` options. The dual-stack spec has to create its own
 * contexts (one per stack, so the two stacks cannot share cookies or
 * localStorage), and without passing the options explicitly the "dark"
 * project would compare two *light* pages in a 1280x720 window — and the
 * "mobile" project would compare two desktop pages.
 */
export const PROJECT_DEVICES = {
  chromium: { viewport: { width: 1440, height: 900 }, colorScheme: 'light' as const },
  dark: { viewport: { width: 1440, height: 900 }, colorScheme: 'dark' as const },
  mobile: { ...devices['iPhone 13'] },
};

export type ProjectName = keyof typeof PROJECT_DEVICES;

/**
 * Context options for `browser.newContext()`.
 *
 * `defaultBrowserType` is a project option, not a context option — passing it
 * would make Playwright reject the whole options object.
 */
export function contextOptions(projectName: string): Record<string, unknown> {
  const devices_ = (PROJECT_DEVICES as Record<string, Record<string, unknown>>)[projectName] ?? {};
  const opts: Record<string, unknown> = { ...devices_ };
  delete opts.defaultBrowserType;
  return opts;
}
