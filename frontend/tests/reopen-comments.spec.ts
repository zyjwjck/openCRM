import { test, expect } from '@playwright/test';
import { loginToBackend, applyVueSession } from './helpers/login';

test('comment stays visible after closing and reopening the drawer (no reload)', async ({ browser }) => {
  const session = await loginToBackend();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await applyVueSession(ctx, session);
  const p = await ctx.newPage();
  const marker = `reopen-${Date.now()}`;

  await p.goto('http://localhost:5174/contacts?view=84f3f292-55a0-4996-8da3-8f2315c675e2', {
    waitUntil: 'domcontentloaded',
  });
  await p.waitForSelector('[role="dialog"]', { timeout: 30000 });

  await p.locator('textarea').last().fill(marker);
  await p.getByRole('button', { name: /^send$/i }).last().click();
  await expect(p.locator('[role="dialog"]').getByText(marker)).toBeVisible({ timeout: 10000 });

  // Close the drawer via the UI; no reload happens.
  await p.keyboard.press('Escape');
  await expect(p.locator('[role="dialog"]')).toHaveCount(0, { timeout: 10000 });
  const urlAfterClose = p.url();
  console.log('after close URL:', urlAfterClose);

  // Reopen the same contact from the list (SPA navigation only).
  await p.getByText('Henry Holland', { exact: false }).first().click();
  await p.waitForSelector('[role="dialog"]', { timeout: 30000 });
  await p.waitForTimeout(1500);
  const urlAfterReopen = p.url();
  console.log('after reopen URL:', urlAfterReopen);
  await expect(p.locator('[role="dialog"]').getByText(marker)).toBeVisible({ timeout: 10000 });

  // Clean up the test comment via the API.
  const res = await p.evaluate(async (m: string) => {
    const t = localStorage.getItem('access_token');
    const list = await fetch('/api/contacts/?limit=50&offset=0', {
      headers: { Authorization: `Bearer ${t}` },
    }).then((r) => r.json());
    const contact = list.results.find((c: any) => c.id === '84f3f292-55a0-4996-8da3-8f2315c675e2');
    const comment = (contact?.comments || []).find((c: any) => c.comment === m);
    if (!comment) return 'not found';
    const del = await fetch(`/api/contacts/comment/${comment.id}/`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${t}` },
    });
    return String(del.status);
  }, marker);
  console.log('cleanup DELETE:', res);
  await ctx.close();
});
