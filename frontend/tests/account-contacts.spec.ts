import { test, expect } from '@playwright/test';
import { loginToBackend, applyVueSession } from './helpers/login';

test('account drawer keeps contacts in sync: assign, save and reload', async ({ browser }) => {
  const session = await loginToBackend();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await applyVueSession(ctx, session);
  const p = await ctx.newPage();

  const patched: string[] = [];
  p.on('request', (r) => {
    if (r.method() === 'PATCH' && /\/api\/accounts\//.test(r.url())) patched.push(r.postData() || '');
  });

  const info = await (async () => {
    await p.goto('http://localhost:5174/accounts', { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('table tbody tr', { timeout: 30000 });
    return p.evaluate(async () => {
      const t = localStorage.getItem('access_token');
      const acc = await fetch('/api/accounts/?limit=5&offset=0', {
        headers: { Authorization: `Bearer ${t}` },
      }).then((r) => r.json());
      const con = await fetch('/api/contacts/?limit=50&offset=0', {
        headers: { Authorization: `Bearer ${t}` },
      }).then((r) => r.json());
      const account = acc.active_accounts.open_accounts[0];
      const linked = new Set((account.contacts || []).map((c: any) => c.id));
      const free = con.results.find((c: any) => !linked.has(c.id));
      return {
        accountId: account.id,
        linked: Array.from(linked),
        contactId: free.id,
        contactLabel: free.first_name,
      };
    });
  })();
  console.log('account:', info.accountId, 'assign:', info.contactLabel, info.contactId);

  await p.goto(`http://localhost:5174/accounts?view=${info.accountId}`, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('[role="dialog"]', { timeout: 30000 });
  await p.waitForTimeout(1200);

  // The linked contacts must already be shown when the drawer opens — this is
  // what regressed when the raw detail object was assigned over the row.
  const row = p.locator('[role="dialog"]').getByText('Contacts', { exact: true }).first().locator('xpath=..');
  const before = (await row.textContent()) || '';
  expect(before).not.toContain('No contacts');
  console.log('contacts shown in drawer:', before.trim());

  await row.locator('button').first().click();
  await p.getByText(info.contactLabel, { exact: true }).last().click();
  await p.getByRole('button', { name: /^save$/i }).last().click();
  await p.waitForTimeout(1500);
  expect(patched.length).toBe(1);
  expect(JSON.parse(patched[0]).contacts).toContain(info.contactId);

  // Full reload: the assignment must be visible without re-adding it.
  await p.reload({ waitUntil: 'domcontentloaded' });
  await p.waitForSelector('[role="dialog"]', { timeout: 30000 });
  await p.waitForTimeout(1200);
  const restored = await p.evaluate(async (id: string) => {
    const t = localStorage.getItem('access_token');
    const acc = await fetch('/api/accounts/?limit=50&offset=0', {
      headers: { Authorization: `Bearer ${t}` },
    }).then((r) => r.json());
    const hit = acc.active_accounts.open_accounts.find((a: any) => a.id === id);
    return (hit?.contacts || []).map((c: any) => c.id);
  }, info.accountId);
  expect(restored).toContain(info.contactId);
  console.log('persisted contacts:', restored.length);

  // Restore the original assignment.
  const revert = await p.evaluate(
    async ({ id, ids }: { id: string; ids: string[] }) => {
      const t = localStorage.getItem('access_token');
      const res = await fetch(`/api/accounts/${id}/`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ contacts: ids }),
      });
      return String(res.status);
    },
    { id: info.accountId, ids: info.linked },
  );
  console.log('restore status:', revert);
  await ctx.close();
});
