import { test, expect } from '@playwright/test';

/**
 * NanobotFrame mount protocol (tasks 4.1-4.3): stylesheet injection with exact
 * versioned URLs, credential request, container contract, and remount on
 * theme/language events.
 */
test('injects versioned CSS, requests credential, remounts on theme/language', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __APP_CONFIG__: unknown }).__APP_CONFIG__ = {
      PUBLIC_DJANGO_API_URL: location.origin,
    };
    localStorage.setItem('language', 'zh');
    localStorage.setItem('theme', 'dark');
    localStorage.setItem('nanobot.webui.lastHash', '#/session/keep');
  });

  let credentialCalls = 0;
  await page.route('**/api/agent/nanobot-credential/', (route) => {
    credentialCalls++;
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"credential":"CRED"}' });
  });
  await page.route('**/nanobot-agent/agent.js*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: 'export function mountAgent(){ return Promise.resolve({}); }',
    }),
  );

  await page.goto('http://127.0.0.1:5174/', { waitUntil: 'networkidle' });

  const result = await page.evaluate(async () => {
    const { mount } = await import('/src/test-harness.ts');
    const host = document.createElement('div');
    document.body.appendChild(host);
    mount(host);
    await new Promise((r) => setTimeout(r, 500));
    const css = document.querySelector('link[data-nanobot-agent-css]') as HTMLLinkElement | null;
    const container = host.querySelector('div.h-full.w-full:last-child');
    return {
      cssHref: css?.getAttribute('href') ?? null,
      hasContainer: Boolean(container),
      containerHasHostedClass: container?.classList.contains('nanobot-hosted') ?? false,
    };
  });

  expect(result.cssHref).toBe('/nanobot-agent/style.css?v=5');
  expect(result.hasContainer).toBe(true);
  expect(result.containerHasHostedClass).toBe(false);
  const afterMount = credentialCalls;
  expect(afterMount).toBeGreaterThanOrEqual(1);

  // Dispatch remount triggers from the Node side and observe credential re-requests.
  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent('themeChange', { detail: { theme: 'light' } }));
    window.dispatchEvent(new CustomEvent('languageChange', { detail: { language: 'en' } }));
  });
  await page.waitForTimeout(500);
  expect(credentialCalls, 'theme/language events must trigger remount (credential re-fetch)').toBeGreaterThan(afterMount);
});
