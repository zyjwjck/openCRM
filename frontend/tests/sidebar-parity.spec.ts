import { test, expect } from '@playwright/test';
import { applyLegacySession, applyVueSession, loginToBackend } from './helpers/login';

/**
 * Sidebar parity against the legacy golden baseline (task 6.1).
 *
 * The legacy stack on :5173 is the authoritative markup. This spec drives BOTH
 * stacks through Playwright with an equivalent session and compares the sidebar
 * subtree element by element (tag / data-slot / class / data-*).
 *
 * The legacy baseline URL can be overridden with LEGACY_BASE_URL — the legacy
 * dev server may run on a different port than the one start-all.bat uses.
 *
 * Requires TEST_EMAIL + TEST_PASSWORD (the legacy session is cookie-based).
 * Without credentials the comparison is skipped explicitly so the CI run stays
 * honest about what it covered.
 */

const LEGACY = process.env.LEGACY_BASE_URL ?? 'http://127.0.0.1:5173';
const VUE = 'http://127.0.0.1:5174';

/**
 * The cookie domain must match the host the browser actually requests.
 * The legacy dev server binds to IPv6 ::1 only, so it is reached through
 * 'localhost'; a cookie scoped to '127.0.0.1' would never be sent.
 */
const LEGACY_HOST = new URL(LEGACY).hostname;

const hasCredentials = Boolean(process.env.TEST_EMAIL && process.env.TEST_PASSWORD);

interface Row {
  tag: string;
  slot: string;
  cls: string;
  state: string | null;
  size: string | null;
  active: string | null;
  href: string | null;
  collapsible: string | null;
  side: string | null;
  variant: string | null;
}

const EXTRACT = () => {
  // Scope: the sidebar itself (header/content/footer/rail). The page content
  // that lives inside `sidebar-inset` is covered by the page-level visual specs
  // and is still a placeholder until the page group lands.
  const container = document.querySelector('[data-slot="sidebar-container"]');
  if (!container) return null;
  const rows: Row[] = [];
  const push = (el: Element) => {
    const slot = el.getAttribute('data-slot');
    if (!slot) return;
    rows.push({
      tag: el.tagName.toLowerCase(),
      slot,
      cls: (el.getAttribute('class') || '').trim(),
      state: el.getAttribute('data-state'),
      size: el.getAttribute('data-size'),
      active: el.getAttribute('data-active'),
      href: el.getAttribute('href'),
      collapsible: el.getAttribute('data-collapsible'),
      side: el.getAttribute('data-side'),
      variant: el.getAttribute('data-variant'),
    });
  };
  const walk = (el: Element) => {
    push(el);
    for (const child of el.children) walk(child);
  };
  walk(container);
  // The peer/gap wrappers are siblings of the container, so collect them
  // separately to compare the root attributes as well.
  const peer = container.parentElement;
  if (peer) {
    push(peer);
    for (const el of Array.from(peer.children)) push(el);
  }
  return rows;
};

const keyOf = (r: Row) => `${r.tag}#${r.slot}${r.href ? `(${r.href})` : ''}`;

/**
 * Legacy Svelte emits a scoped-CSS marker class (`s-XXXXXXXX`) on every element
 * it styles. It carries no styling of its own beyond scoping, so it must not
 * count as a difference. Vue's equivalent is the `data-v-*` attribute, which we
 * do not compare either.
 */
const stripSvelteScope = (cls: string) =>
  cls
    .split(/\s+/)
    .filter((c) => c.length > 0 && !/^s-[A-Za-z0-9_-]+$/.test(c))
    .join(' ');

test.describe('Sidebar parity with the legacy baseline', () => {
  test('sidebar subtree matches the legacy DOM element by element', async ({ browser }) => {
    test.skip(!hasCredentials, 'requires TEST_EMAIL/TEST_PASSWORD');

    const session = await loginToBackend();

    // 1) Legacy stack: session cookies.
    //    The legacy dev server binds to IPv6 ::1 only (nanobot's WS/CORS allowlist
    //    is pinned to it), so the cookies must be set for the 'localhost' domain
    //    — a '127.0.0.1' cookie is never sent and the stack stays unauthenticated.
    const legacyCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await applyLegacySession(legacyCtx, session, LEGACY_HOST);
    const legacyPage = await legacyCtx.newPage();
    await legacyPage.goto(`${LEGACY}/`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
    await legacyPage.waitForSelector('[data-slot="sidebar-container"]', { timeout: 90_000 });
    const legacyRows = await legacyPage.evaluate(EXTRACT);
    expect(legacyRows, 'legacy sidebar not found').not.toBeNull();

    // 2) Vue stack: an equivalent token in localStorage.
    const vueCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await applyVueSession(vueCtx, session);
    const vuePage = await vueCtx.newPage();
    await vuePage.goto(`${VUE}/`, { waitUntil: 'networkidle', timeout: 90_000 });
    await vuePage.waitForSelector('[data-slot="sidebar-container"]', { timeout: 90_000 });
    const vueRows = await vuePage.evaluate(EXTRACT);
    expect(vueRows, 'vue sidebar not found').not.toBeNull();

    // 3) Compare. The sidebar itself must match exactly; the page content that
    //    lives inside sidebar-inset is covered by the page-level visual specs.
    const legacyMap = new Map((legacyRows as Row[]).map((r) => [keyOf(r), r]));
    const vueMap = new Map((vueRows as Row[]).map((r) => [keyOf(r), r]));

    const problems: string[] = [];
    for (const [k, lr] of legacyMap) {
      const vr = vueMap.get(k);
      if (!vr) {
        problems.push(`missing in vue: ${k}`);
        continue;
      }
      const legacyCls = stripSvelteScope(lr.cls);
      const vueCls = stripSvelteScope(vr.cls);
      if (legacyCls !== vueCls) {
        problems.push(`class differs on ${k}\n    legacy: ${legacyCls}\n    vue   : ${vueCls}`);
      }
      for (const f of ['state', 'size', 'active', 'collapsible', 'side', 'variant'] as const) {
        if ((lr[f] ?? null) !== (vr[f] ?? null)) {
          problems.push(`${f} differs on ${k}: ${lr[f] ?? 'null'} -> ${vr[f] ?? 'null'}`);
        }
      }
    }
    for (const k of vueMap.keys()) {
      if (!legacyMap.has(k)) problems.push(`extra in vue: ${k}`);
    }

    expect(problems, problems.join('\n')).toEqual([]);

    await legacyCtx.close();
    await vueCtx.close();
  });
});
