import { test, expect } from '@playwright/test';
import { loginToBackend, applyVueSession } from './helpers/login';

/** Contact ↔ account: dropdown in drawer, company column, and save round-trip. */
test('contact account link is editable and displayed', async ({ browser }) => {
  const session = await loginToBackend();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await applyVueSession(ctx, session);
  const p = await ctx.newPage();
  const contactId = '22c555b2-7157-476a-b4a0-77c3de3df348';

  // test test lives on page 2.
  await p.goto('http://localhost:5174/contacts?page=2', { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(3500);
  await p.getByText('test test', { exact: false }).first().click();
  await p.waitForSelector('[role="dialog"]', { timeout: 60_000 });
  await p.waitForTimeout(1500);

  // The company column on the list shows the linked account name.
  const companyCell = await p.evaluate(() => {
    const row = Array.from(document.querySelectorAll('tbody tr')).find((tr) =>
      (tr.textContent || '').includes('test test'),
    );
    return row?.querySelectorAll('td')[2]?.textContent?.trim() || '';
  });
  console.log('company cell:', JSON.stringify(companyCell));
  expect(companyCell).toContain('123456');

  // The drawer has an editable "客户/Account" select showing the linked account.
  const accountRow = await p.evaluate(() => {
    const sheet = document.querySelector('[role="dialog"]');
    const rows = Array.from(sheet?.querySelectorAll('div') || []);
    const label = rows.find((d) => /^(客户|account)$/i.test((d.textContent || '').trim()));
    return label?.parentElement?.textContent?.trim().slice(0, 120) || '';
  });
  console.log('account row text:', JSON.stringify(accountRow));
  expect(accountRow.toLowerCase()).toContain('123456');

  // Saving the FK through the contact endpoint must persist and read back.
  // Restore the EXACT original FK (including null) so user data is untouched.
  const result = await p.evaluate(
    async ({ id, token }) => {
      const h = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
      const before = await fetch(`/api/contacts/${id}/`, { headers: h }).then((r) => r.json());
      const contact = before.contact_obj;
      const originalAccountId = contact.account?.id || null;
      const linkedAccounts = contact.accounts || [];
      const targetId = linkedAccounts[1]?.id || linkedAccounts[0]?.id || null;
      let patchStatus = 0;
      let seen: any = null;
      try {
        const patch = await fetch(`/api/contacts/${id}/`, {
          method: 'PATCH',
          headers: h,
          body: JSON.stringify({ account: targetId }),
        });
        patchStatus = patch.status;
        const after = await fetch(`/api/contacts/${id}/`, { headers: h }).then((r) => r.json());
        seen = after.contact_obj?.account;
      } finally {
        await fetch(`/api/contacts/${id}/`, {
          method: 'PATCH',
          headers: h,
          body: JSON.stringify({ account: originalAccountId }),
        });
      }
      return { patchStatus, seen, targetId, originalAccountId };
    },
    { id: contactId, token: session.accessToken },
  );
  console.log('save result:', JSON.stringify(result));
  expect(result.patchStatus).toBe(200);
  expect(result.seen?.id || result.seen).toBe(result.targetId);
  await ctx.close();
});