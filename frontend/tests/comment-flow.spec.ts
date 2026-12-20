import { test } from '@playwright/test';
import { NEW } from './helpers/compare';
import { loginToBackend } from './helpers/login';

const CONTACT_ID = '4ac2b178-8250-4104-982f-eccc281ea14c';
const API = process.env.API_BASE_URL ?? 'http://127.0.0.1:8099/api';

/** The comment thread has to work the same way on every entity that renders one. */
type Entity = 'contacts' | 'accounts';

/** Every list endpoint of the CRM answers with its own envelope. */
function extractRows(body: any): any[] {
  if (Array.isArray(body)) return body;
  if (Array.isArray(body?.results)) return body.results;
  if (Array.isArray(body?.contact_obj_list)) return body.contact_obj_list;
  if (Array.isArray(body?.active_accounts?.open_accounts)) return body.active_accounts.open_accounts;
  if (Array.isArray(body?.closed_accounts?.close_accounts)) return body.closed_accounts.close_accounts;
  return [];
}

/**
 * End-to-end check for the comment flow of an entity:
 *  1. open /<entity>?view=<id> -> the drawer must open
 *  2. the comments that are already stored on the server must be rendered
 *  3. type a comment and press Send -> the POST must answer 200, the comment
 *     must appear in the list and a toast must show
 *  4. after a reload the comment must still be there (i.e. it was persisted)
 *  5. the comment created by this run is removed again
 */
async function commentRoundTrip(
  browser: import('@playwright/test').Browser,
  entity: Entity,
  viewId: string,
) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();

  const requests: string[] = [];
  p.on('response', (r) => {
    if (r.request().method() !== 'GET' && /comment/.test(r.url())) {
      requests.push(`<< ${r.status()} ${r.url().replace(/^.*\/api\//, '/api/')}`);
    }
  });

  const session = await loginToBackend(
    process.env.TEST_EMAIL ?? '',
    process.env.TEST_PASSWORD ?? '',
  );
  await ctx.addInitScript(
    (payload: { t: string; r: string; o: string; u: Record<string, unknown> }) => {
      localStorage.setItem('access_token', payload.t);
      localStorage.setItem('refresh_token', payload.r);
      localStorage.setItem('org_id', payload.o);
      localStorage.setItem('user', JSON.stringify(payload.u));
    },
    { t: session.accessToken, r: session.refreshToken, o: session.orgId, u: session.user },
  );

  await p.goto(`${NEW}/${entity}?view=${viewId}`, { waitUntil: 'domcontentloaded' });
  // The list request has to arrive before the drawer can resolve the ?view id.
  await p.waitForSelector('[data-slot="sheet-content"]', { timeout: 60_000 });
  await p.waitForTimeout(3000);

  const drawerOpen = await p.evaluate(
    () => !!document.querySelector('[data-slot="sheet-content"]'),
  );
  console.log(`[${entity}] drawer opened:`, drawerOpen);
  if (!drawerOpen) {
    await p.screenshot({ path: `.pw-logs/${entity.toUpperCase()}_COMMENT_no_drawer.png` });
    await ctx.close();
    throw new Error('drawer did not open');
  }

  // Comments that are already stored on the server have to be rendered.
  const serverComments = await p.evaluate(
    async ({ entity, viewId }: { entity: string; viewId: string }) => {
      const res = await fetch(`/api/${entity}/?limit=50&offset=0`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('access_token')}` },
      });
      const body = await res.json();
      const rows =
        body.results ??
        body.contact_obj_list ??
        body.active_accounts?.open_accounts ??
        body.closed_accounts?.close_accounts ??
        [];
      const hit = rows.find((c: any) => c.id === viewId);
      return (hit?.comments ?? []).map((c: any) => c.comment);
    },
    { entity, viewId },
  );
  console.log(`[${entity}] server comments:`, JSON.stringify(serverComments));

  const drawerText = await p.evaluate(() => {
    const sheet = document.querySelector('[data-slot="sheet-content"]');
    return sheet?.textContent ?? '';
  });
  const missingInDrawer = serverComments.filter((c) => !drawerText.includes(c));
  console.log(`[${entity}] server comments missing in the drawer:`, JSON.stringify(missingInDrawer));

  const taCount = await p.locator('textarea').count();
  console.log(`[${entity}] textareas:`, taCount);
  if (taCount === 0) throw new Error('comment textarea not found');

  const marker = `e2e-comment-${entity}-${Date.now()}`;
  await p.locator('textarea').last().fill(marker);
  await p.waitForTimeout(200);
  // Wait for the POST itself instead of a fixed delay: the success toast only
  // lives for a few seconds, so it has to be read right after the request.
  const posted = p.waitForResponse(
    (r) => r.request().method() === 'POST' && /comment/.test(r.url()),
    { timeout: 30_000 },
  );
  await p.getByRole('button', { name: /^send$/i }).last().click();
  const postResponse = await posted;
  console.log(`[${entity}] POST status:`, postResponse.status());
  await p.waitForTimeout(600);

  const after = await p.evaluate((m: string) => {
    const sheet = document.querySelector('[data-slot="sheet-content"]');
    return {
      markerVisible: (sheet?.textContent ?? '').includes(m),
      toasts: Array.from(document.querySelectorAll('[data-sonner-toast]')).map((t) =>
        (t.textContent ?? '').trim(),
      ),
    };
  }, marker);
  console.log(`[${entity}] after send:`, JSON.stringify(after));
  console.log(`[${entity}] requests:`, requests.join(' | '));

  // Reload and confirm the comment persisted on the server.
  await p.reload({ waitUntil: 'domcontentloaded' });
  await p.waitForSelector('[data-slot="sheet-content"]', { timeout: 60_000 });
  await p.waitForTimeout(3000);
  const persisted = await p.evaluate((m: string) => {
    const sheet = document.querySelector('[data-slot="sheet-content"]');
    return (sheet?.textContent ?? '').includes(m);
  }, marker);
  console.log(`[${entity}] persisted after reload:`, persisted);

  await p.screenshot({ path: `.pw-logs/${entity.toUpperCase()}_COMMENT.png` });

  // Clean up: remove the comment this run created.
  const createdId = await p.evaluate(
    async ({ entity, marker }: { entity: string; marker: string }) => {
      const res = await fetch(`/api/${entity}/?limit=50&offset=0`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('access_token')}` },
      });
      const body = await res.json();
      const rows =
        body.results ??
        body.contact_obj_list ??
        body.active_accounts?.open_accounts ??
        body.closed_accounts?.close_accounts ??
        [];
      const hit = rows.find((c: any) => c.comments?.some((x: any) => x.comment === marker));
      return (hit?.comments ?? []).find((c: any) => c.comment === marker)?.id ?? '';
    },
    { entity, marker },
  );
  if (createdId) {
    const deleted = await p.evaluate(
      async ({ entity, id }: { entity: string; id: string }) => {
        const res = await fetch(`/api/${entity}/comment/${id}/`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${localStorage.getItem('access_token')}` },
        });
        return res.status;
      },
      { entity, id: createdId },
    );
    console.log(`[${entity}] cleanup delete status:`, deleted);
  }

  await ctx.close();

  if (postResponse.status() !== 200) {
    throw new Error(`comment POST answered ${postResponse.status()}`);
  }
  if (!after.markerVisible) throw new Error('comment not shown in the drawer');
  if (!after.toasts.some((t) => /comment added/i.test(t))) {
    throw new Error(`no success toast: ${JSON.stringify(after.toasts)}`);
  }
  if (missingInDrawer.length) {
    throw new Error(`stored comments not rendered: ${JSON.stringify(missingInDrawer)}`);
  }
  if (!persisted) throw new Error('comment not persisted after reload');
}

test('vue contact comment round trip', async ({ browser }) => {
  await commentRoundTrip(browser, 'contacts', CONTACT_ID);
});

test('vue account comment round trip', async ({ browser }) => {
  // The first account of the org - the id is read from the API so the test does
  // not depend on a seeded record.
  const session = await loginToBackend(
    process.env.TEST_EMAIL ?? '',
    process.env.TEST_PASSWORD ?? '',
  );
  const res = await fetch(`${API}/accounts/?limit=10&offset=0`, {
    headers: { Authorization: `Bearer ${session.accessToken}` },
  });
  const rows = extractRows(await res.json());
  const target = rows[0]?.id;
  if (!target) throw new Error('no account available for the comment round trip');
  console.log('account under test:', target);
  await commentRoundTrip(browser, 'accounts', target);
});
