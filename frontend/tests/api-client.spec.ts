import { test, expect } from '@playwright/test';

/**
 * Verifies the unified axios client's 401 refresh-and-retry contract (task 3.1)
 * in a real browser: first GET /api/ping -> 401, refresh -> new token,
 * retried GET -> 200 with the new token.
 */
test('401 triggers refresh and retries with new token', async ({ page }) => {
  // Keep all requests same-origin so no CORS/preflight interferes.
  await page.addInitScript(() => {
    (window as unknown as { __APP_CONFIG__: unknown }).__APP_CONFIG__ = {
      PUBLIC_DJANGO_API_URL: location.origin,
    };
  });
  await page.goto('http://127.0.0.1:5174/', { waitUntil: 'networkidle' });

  // Warm up the Vite-transformed module so the later evaluate won't trigger a reload.
  await page.evaluate(async () => {
    await import('/src/api/index.ts');
  }).catch(() => undefined);

  await page.evaluate(() => {
    localStorage.setItem('access_token', 'STALE');
    localStorage.setItem('refresh_token', 'REFRESH_OK');
  });

  const calls: string[] = [];
  await page.route('**/api/ping', async (route) => {
    const auth = route.request().headers()['authorization'] ?? '';
    calls.push('GET ' + auth);
    if (auth === 'Bearer NEW') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
    } else {
      await route.fulfill({ status: 401, contentType: 'application/json', body: '{"detail":"expired"}' });
    }
  });
  await page.route('**/api/auth/refresh-token/', async (route) => {
    calls.push('REFRESH ' + route.request().method());
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{"access":"NEW","refresh":"REFRESH2"}',
    });
  });

  const result = await page.evaluate(async () => {
    const mod = await import('/src/api/index.ts');
    try {
      const res = await mod.default.get('/ping');
      return { ok: true, data: res as { ok: boolean }, token: localStorage.getItem('access_token') };
    } catch (e) {
      return { ok: false, error: String(e), token: localStorage.getItem('access_token') };
    }
  });

  expect(result.ok, JSON.stringify(result) + ' calls=' + calls.join('|')).toBe(true);
  expect(result.data?.ok).toBe(true);
  expect(result.token).toBe('NEW');
  expect(calls).toContain('GET Bearer STALE');
  expect(calls).toContain('GET Bearer NEW');
  expect(calls).toContain('REFRESH POST');
});
