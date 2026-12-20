import { test, expect } from '@playwright/test';
import { loginToBackend, applyVueSession } from './helpers/login';

test('drawer never gets stuck loading after a successful account update', async ({ browser }) => {
  const session = await loginToBackend();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await applyVueSession(ctx, session);
  const p = await ctx.newPage();

  // Use the URL from the report: page 2 with a deep-linked record.
  await p.goto('http://localhost:5174/accounts?page=2&view=2750be74-3ece-4923-9009-928e226bfc1c', {
    waitUntil: 'domcontentloaded',
  });
  await p.waitForSelector('[role="dialog"]', { timeout: 30000 });
  await p.waitForTimeout(1500);

  const skeleton = '[role="dialog"] .animate-pulse, [role="dialog"] [data-slot="skeleton"]';
  console.log('initial loading skeleton count:', await p.locator(skeleton).count());
  expect(await p.locator(skeleton).count()).toBe(0);

  // Trigger a successful update (the path that leaked isSubmitting = true).
  const patched = p.waitForResponse(
    (r) => r.request().method() === 'PATCH' && /\/api\/accounts\//.test(r.url()),
    { timeout: 30000 },
  );
  await p.getByRole('button', { name: /^save$/i }).last().click();
  expect((await patched).status()).toBe(200);
  await p.waitForTimeout(1500);

  // Reopen via SPA navigation only (no reload) — this is the exact scenario
  // where a leaked isSubmitting used to leave the drawer in loading state.
  await p.evaluate(() => {
    history.pushState({}, '', '/accounts?page=2');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await p.waitForTimeout(600);
  await p.evaluate(() => {
    history.pushState(
      {},
      '',
      '/accounts?page=2&view=2750be74-3ece-4923-9009-928e226bfc1c',
    );
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await p.waitForSelector('[role="dialog"]', { timeout: 30000 });
  await p.waitForTimeout(1500);
  const spaSkeleton = await p.locator(skeleton).count();
  console.log('skeleton count after SPA re-open:', spaSkeleton);
  expect(spaSkeleton).toBe(0);

  // Reopen the same deep link; the drawer must not be stuck in loading.
  await p.goto('http://localhost:5174/accounts?page=2&view=2750be74-3ece-4923-9009-928e226bfc1c', {
    waitUntil: 'domcontentloaded',
  });
  await p.waitForSelector('[role="dialog"]', { timeout: 30000 });
  await p.waitForTimeout(1500);
  const after = await p.locator(skeleton).count();
  console.log('skeleton count after re-open:', after);
  expect(after).toBe(0);
  await expect(p.locator('[role="dialog"]').getByText(/Comments/i).first()).toBeVisible();

  await ctx.close();
});
