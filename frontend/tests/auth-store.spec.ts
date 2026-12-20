import { test, expect } from '@playwright/test';

/**
 * Verifies auth store session lifecycle (task 3.2):
 * login -> keys+cookies written, switchOrg -> new org context, logout -> all cleared.
 * API endpoints are mocked at the browser network layer.
 */
test('login, switchOrg and logout maintain session keys and cookies', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __APP_CONFIG__: unknown }).__APP_CONFIG__ = {
      PUBLIC_DJANGO_API_URL: location.origin,
    };
  });
  await page.goto('http://127.0.0.1:5174/', { waitUntil: 'networkidle' });
  await page.evaluate(async () => {
    await import('/src/api/index.ts');
  }).catch(() => undefined);

  await page.route('**/api/auth/login/', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        access_token: 'A1', refresh_token: 'R1',
        user: { id: 'u1', email: 'a@b.com' },
        current_org: { id: 'org1', name: 'Org One' },
      }),
    }),
  );
  await page.route('**/api/auth/switch-org/', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        access_token: 'A2', refresh_token: 'R2',
        current_org: { id: 'org2', name: 'Org Two' },
      }),
    }),
  );

  const result = await page.evaluate(async () => {
    const { freshAuthStore } = await import('/src/test-harness.ts');
    const store = freshAuthStore();
    await store.login('a@b.com', 'pw');
    const afterLogin = {
      access: localStorage.getItem('access_token'),
      refresh: localStorage.getItem('refresh_token'),
      org: localStorage.getItem('org_id'),
      user: localStorage.getItem('user'),
      cookieAccess: document.cookie.includes('jwt_access=A1'),
      cookieOrg: document.cookie.includes('org=org1'),
    };
    await store.switchOrg('org2');
    const afterSwitch = {
      access: localStorage.getItem('access_token'),
      org: localStorage.getItem('org_id'),
    };
    store.logout();
    const afterLogout = {
      access: localStorage.getItem('access_token'),
      org: localStorage.getItem('org_id'),
      cookieAccess: document.cookie.includes('jwt_access'),
    };
    return { afterLogin, afterSwitch, afterLogout };
  });

  expect(result.afterLogin).toMatchObject({
    access: 'A1', refresh: 'R1', org: 'org1', cookieAccess: true, cookieOrg: true,
  });
  expect(result.afterSwitch).toMatchObject({ access: 'A2', org: 'org2' });
  expect(result.afterLogout).toMatchObject({ access: null, org: null, cookieAccess: false });
});
