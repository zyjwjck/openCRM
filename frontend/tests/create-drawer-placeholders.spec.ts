import { test, expect } from '@playwright/test';
import { loginToBackend, applyVueSession } from './helpers/login';

/**
 * Legacy leads/contacts drawers show grey placeholder hints in every empty
 * field. The estimates/products/recurring/templates create drawers shipped
 * without them because their column definitions omitted `placeholder`.
 */
test('create drawers show placeholder hints in editable fields', async ({ browser }) => {
  const session = await loginToBackend();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await applyVueSession(ctx, session);
  const p = await ctx.newPage();

  const cases: Array<[string, RegExp, string[]]> = [
    ['estimates', /new estimate/i, ['Add Title', 'Add Client Email', 'Add Notes']],
    ['products', /new product/i, ['Add SKU', 'Add Price', 'Add Description']],
    ['recurringInvoices', /new recurring/i, ['Add Client Name', 'Add Custom Days']],
    ['invoicesTemplates', /new template/i, ['Add Default Notes', 'Add Footer Text']],
  ];

  for (const [route, triggerName, expected] of cases) {
    await p.goto(`http://localhost:5174/${route}`, { waitUntil: 'domcontentloaded' });
    await p.waitForTimeout(2500);
    await p.getByRole('button', { name: triggerName }).first().click();
    await p.waitForSelector('[role="dialog"]', { timeout: 30_000 });
    const placeholders = await p.evaluate(() =>
      Array.from(document.querySelectorAll('[role="dialog"] input, [role="dialog"] textarea'))
        .map((el) => el.getAttribute('placeholder') || '')
        .filter(Boolean),
    );
    for (const hint of expected) {
      expect(placeholders, `${route} missing ${hint}`).toContain(hint);
    }
    console.log(`${route} placeholders:`, placeholders.join(' | '));
  }
  await ctx.close();
});