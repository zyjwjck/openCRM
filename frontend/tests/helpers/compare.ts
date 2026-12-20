import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Page } from '@playwright/test';
import { applyLegacySession, applyVueSession, forceDarkTheme, loginToBackend } from './login';

/**
 * Legacy golden baseline (override with LEGACY_BASE_URL when it runs elsewhere).
 * The legacy Vite dev server binds to IPv6 `::1` on some platforms, so the
 * default uses `localhost` rather than `127.0.0.1`.
 */
export const OLD = process.env.LEGACY_BASE_URL ?? 'http://localhost:5173';
export const NEW = 'http://127.0.0.1:5174';

/** The legacy stack may be pinned to :5173 or :5175 depending on how it was started. */
export function isLegacyBase(base: string): boolean {
  return base !== NEW;
}

/** Thresholds — task 2.3. Values chosen per MIGRATION_AUDIT_PLAN.md §3.4. */
export const THRESHOLDS = {
  pixelRatio: 0.02, // 2% of pixels
  geometryDeltaPx: 2,
} as const;

export interface Box {
  sel: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DiffReport {
  pixelRatio: number;
  changedPixels: number;
  geometryDiffs: string[];
  styleDiffs: string[];
  domDiffs: string[];
  errorsOld: string[];
  errorsNew: string[];
  ok: boolean;
  reasons: string[];
}

const GEO_SELECTORS = ['main', 'header', '[data-slot="sidebar"]', 'table'];

/** Attach error collectors before navigation. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
  });
  page.on('requestfailed', (r) => {
    const reason = r.failure()?.errorText ?? '';
    // A request the page itself cancels by navigating away (the /bounce
    // redirect page aborts the font download it just started) is not a
    // migration defect — the legacy stack navigates the same way.
    if (reason.includes('ERR_ABORTED')) return;
    errors.push(`requestfailed: ${r.url()} ${reason}`);
  });
  return errors;
}

/**
 * Log in through the legacy-compatible session.
 *
 * The legacy stack authenticates through httpOnly session cookies and the Vue
 * SPA through localStorage, so the token is fetched once from the backend and
 * injected in the shape each stack expects. Without this the legacy server
 * guard redirects every non-public route to /login, which would make the
 * comparison meaningless.
 */
export async function login(page: Page, base: string, opts: { forceDark?: boolean } = {}) {
  const email = process.env.TEST_EMAIL ?? '';
  const password = process.env.TEST_PASSWORD ?? '';
  if (!email || !password) return; // no credentials: compare public pages only
  const session = await loginToBackend(email, password);
  const ctx = page.context();
  if (isLegacyBase(base)) {
    await applyLegacySession(ctx, session, new URL(base).hostname);
    // The legacy stack only honours the colour scheme inside the app shell,
    // so the dark project has to apply the theme for it (see login.ts).
    if (opts.forceDark) await forceDarkTheme(ctx);
  } else {
    await applyVueSession(ctx, session);
  }
}

export interface SettleInfo {
  loading: string;
  rows: number;
  tables: number;
  elements: number;
  mainHeight: number;
}

/** Snapshot of the rendered state, used for the settle signature and for diagnostics. */
async function settleInfo(page: Page): Promise<SettleInfo> {
  return page.evaluate(() => {
    const main = document.querySelector('main') ?? document.body;
    return {
      loading: document.body?.dataset?.loading ?? '',
      rows: document.querySelectorAll('table tbody tr').length,
      tables: document.querySelectorAll('table').length,
      elements: main?.querySelectorAll('*').length ?? 0,
      mainHeight: Math.round(main?.getBoundingClientRect().height ?? 0),
    };
  });
}

/**
 * Navigate and settle.
 *
 * `networkidle` is unusable here: the list pages poll the API every 3s via
 * AutoRefresh, so the network never goes idle and every navigation would burn
 * the full timeout.
 *
 * "Settled" means the rendered page stopped changing:
 *   - The Vue SPA marks the document while it fetches (`data-loading="true"`,
 *     see src/lib/loading.ts). The legacy stack is server-rendered and never
 *     paints an unfinished page. /api/dashboard/ alone can take a minute, so
 *     the wait has to be generous.
 *   - The DOM signature (element count, table rows, height, data-slot count,
 *     loading marker) has to stay the same for a moment. That covers the
 *     static pages (no rows, no empty state) as well as the list pages that
 *     briefly render an empty state while their first fetch is in flight.
 *
 * A page that is still marked as loading when the timeout expires is an
 * infrastructure failure, not a pixel difference — it throws so the report
 * says what actually went wrong instead of blaming the migration.
 */
export async function gotoStable(page: Page, base: string, path: string) {
  await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => undefined);
  const settled = await page
    .waitForFunction(
      () => {
        // The document has to be fully loaded. The Vite dev server transforms
        // the module graph on demand, so for several seconds the page is an
        // empty shell that looks "stable" — capturing that would compare a
        // blank page against a rendered one. The legacy stack additionally
        // applies the theme in a client-side effect (after hydration), so the
        // pre-load rendering is the light theme even in the dark project.
        if (document.readyState !== 'complete') {
          (window as any).__settle = null;
          return false;
        }
        // Still fetching? (Vue only — the legacy never sets the marker.)
        // This is a hard precondition: a page that is still loading renders
        // its shell, and that shell can be perfectly stable for seconds.
        if (document.body?.dataset?.loading === 'true') {
          (window as any).__settle = null;
          return false;
        }
        const main = document.querySelector('main') ?? document.body;
        const bodyStyle = getComputedStyle(document.body);
        const sig = [
          document.body?.dataset?.loading ?? '',
          main?.querySelectorAll('*').length ?? 0,
          document.querySelectorAll('table').length,
          document.querySelectorAll('table tbody tr').length,
          document.querySelectorAll('[data-slot]').length,
          Math.round(main?.getBoundingClientRect().height ?? 0),
          // The theme is part of the signature: the legacy stack only applies
          // the `.dark` class once the sidebar has hydrated, so a dark-mode
          // comparison would otherwise capture the legacy page in its
          // pre-hydration (light) state.
          document.documentElement.className,
          bodyStyle.backgroundColor,
          bodyStyle.color,
        ].join('|');
        const now = Date.now();
        const state = (window as any).__settle;
        if (!state || state.sig !== sig) {
          (window as any).__settle = { sig, at: now };
          return false;
        }
        return now - state.at > 800;
      },
      undefined,
      { timeout: 150_000 },
    )
    .then(() => true)
    .catch(() => false);
  await page.waitForTimeout(600);

  const info = await settleInfo(page).catch(() => null);
  if (!settled || info?.loading === 'true') {
    throw new Error(
      `${base}${path}: the page never settled (loading marker="${info?.loading ?? '?'}", ` +
        `rows=${info?.rows ?? '?'}, tables=${info?.tables ?? '?'}, elements=${info?.elements ?? '?'}, ` +
        `mainHeight=${info?.mainHeight ?? '?'})`,
    );
  }
}

export async function screenshot(page: Page): Promise<Buffer> {
  return page.screenshot({ fullPage: true });
}

/**
 * Paste `src` onto a canvas of `width`x`height`, filling the padding with the
 * page background colour taken from the source's top-left pixel. pixelmatch
 * requires both buffers to have identical dimensions, and a full-page capture
 * of a taller page naturally has a different height.
 */
function padTo(src: PNG, width: number, height: number): PNG {
  if (src.width === width && src.height === height) return src;
  const out = new PNG({ width, height });
  // Seed the whole canvas with the background colour so the padded region
  // does not register as a content difference.
  const bg = { r: src.data[0], g: src.data[1], b: src.data[2], a: src.data[3] };
  for (let i = 0; i < out.data.length; i += 4) {
    out.data[i] = bg.r;
    out.data[i + 1] = bg.g;
    out.data[i + 2] = bg.b;
    out.data[i + 3] = bg.a;
  }
  PNG.bitblt(src, out, 0, 0, src.width, src.height, 0, 0);
  return out;
}

export function pixelDiff(oldBuf: Buffer, newBuf: Buffer): { ratio: number; changed: number; diff: Buffer } {
  const a = PNG.sync.read(oldBuf);
  const b = PNG.sync.read(newBuf);
  const width = Math.max(a.width, b.width);
  const height = Math.max(a.height, b.height);
  const ca = padTo(a, width, height);
  const cb = padTo(b, width, height);
  const diff = new PNG({ width, height });
  const changed = pixelmatch(ca.data, cb.data, diff.data, width, height, {
    threshold: 0.15,
    includeAA: true,
  });
  return { ratio: width && height ? changed / (width * height) : 0, changed, diff: PNG.sync.write(diff) };
}

async function boxes(page: Page): Promise<Box[]> {
  return page.evaluate((sels) => {
    const out: Box[] = [];
    for (const sel of sels) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      out.push({ sel, x: r.x, y: r.y, width: r.width, height: r.height });
    }
    return out;
  }, GEO_SELECTORS);
}

async function computedStyles(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => {
    const out: Record<string, string> = {};
    const el = document.body;
    const cs = getComputedStyle(el);
    for (const prop of ['backgroundColor', 'color', 'fontFamily', 'fontSize']) {
      out[prop] = cs.getPropertyValue(prop);
    }
    return out;
  });
}

async function domSlots(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-slot]')).map((e) => e.getAttribute('data-slot') ?? ''),
  );
}

/** Six-dimension comparison (task 2.3). */
export async function compare(
  pageOld: Page,
  pageNew: Page,
  errorsOld: string[],
  errorsNew: string[],
  oldShot: Buffer,
  newShot: Buffer,
  diffOutPath?: string,
): Promise<DiffReport> {
  const px = pixelDiff(oldShot, newShot);
  if (diffOutPath) {
    mkdirSync(dirname(diffOutPath), { recursive: true });
    writeFileSync(diffOutPath, px.diff);
  }
  const reasons: string[] = [];

  const geometryDiffs: string[] = [];
  const [bOld, bNew] = await Promise.all([boxes(pageOld), boxes(pageNew)]);
  const newBySel = new Map(bNew.map((b) => [b.sel, b]));
  for (const bo of bOld) {
    const bn = newBySel.get(bo.sel);
    if (!bn) {
      geometryDiffs.push(`${bo.sel}: missing in new`);
      continue;
    }
    for (const k of ['x', 'y', 'width', 'height'] as const) {
      if (Math.abs(bo[k] - bn[k]) > THRESHOLDS.geometryDeltaPx) {
        geometryDiffs.push(`${bo.sel}.${k}: ${bo[k]} -> ${bn[k]}`);
      }
    }
  }

  const styleDiffs: string[] = [];
  const [sOld, sNew] = await Promise.all([computedStyles(pageOld), computedStyles(pageNew)]);
  for (const k of Object.keys(sOld)) {
    if (sOld[k] !== sNew[k]) styleDiffs.push(`body.${k}: ${sOld[k]} -> ${sNew[k]}`);
  }

  const domDiffs: string[] = [];
  const [dOld, dNew] = await Promise.all([domSlots(pageOld), domSlots(pageNew)]);
  if (dOld.length !== dNew.length || dOld.some((v, i) => v !== dNew[i])) {
    domDiffs.push(`data-slot count ${dOld.length} -> ${dNew.length}`);
  }

  const newOnlyErrors = errorsNew.filter((e) => !errorsOld.includes(e));
  if (px.ratio > THRESHOLDS.pixelRatio) reasons.push(`pixel ratio ${(px.ratio * 100).toFixed(2)}%`);
  if (geometryDiffs.length) reasons.push(`geometry diffs: ${geometryDiffs.length}`);
  if (styleDiffs.length) reasons.push(`style diffs: ${styleDiffs.length}`);
  if (domDiffs.length) reasons.push(`dom diffs: ${domDiffs.length}`);
  if (newOnlyErrors.length) reasons.push(`new-only errors: ${newOnlyErrors.length}`);

  return {
    pixelRatio: px.ratio,
    changedPixels: px.changed,
    geometryDiffs,
    styleDiffs,
    domDiffs,
    errorsOld,
    errorsNew,
    ok: reasons.length === 0,
    reasons,
  };
}
