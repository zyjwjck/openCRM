import { test, expect } from '@playwright/test';
import { ALL_ROUTES, EXPECTED_DEVIATIONS, NANOBOT_ROUTES, PUBLIC_ROUTES } from './routes';
import { OLD, NEW, login, gotoStable, screenshot, watchErrors, compare, THRESHOLDS } from './helpers/compare';
import { contextOptions } from './devices';

/**
 * Full baseline: every route × every project. Protected pages compare only when
 * TEST_EMAIL/TEST_PASSWORD are provided; otherwise they are skipped explicitly
 * so the CI run is honest about what was covered.
 *
 * Routes listed in EXPECTED_DEVIATIONS are the ones where the legacy baseline
 * itself is broken (see src/lib/known-fixes.ts). There the migration is
 * *supposed* to look different, so the test asserts the deviation is present
 * instead of demanding pixel equality.
 */
const hasCredentials = Boolean(process.env.TEST_EMAIL && process.env.TEST_PASSWORD);

{
  for (const path of ALL_ROUTES) {
    const isPublic = PUBLIC_ROUTES.includes(path);
    test(`visual parity: ${path}`, async ({ browser }, testInfo) => {
      if (!isPublic && !hasCredentials) {
        test.skip(true, 'protected route requires TEST_EMAIL/TEST_PASSWORD');
      }
      // browser.newContext() does not inherit the project's `use` options, so
      // the viewport/colorScheme of the project have to be passed explicitly.
      const ctxOptions = contextOptions(testInfo.project.name);
      const ctxOld = await browser.newContext(ctxOptions);
      const ctxNew = await browser.newContext(ctxOptions);
      const pOld = await ctxOld.newPage();
      const pNew = await ctxNew.newPage();
      const eOld = watchErrors(pOld);
      const eNew = watchErrors(pNew);

      // The legacy stack polls itself every 3 seconds (AutoRefresh ->
      // invalidateAll) and every poll re-runs the whole server load of the
      // page. Two stacks in parallel then starve the shared Django backend:
      // the Vue page's own requests queue up behind the legacy's poll storm
      // and the page never finishes loading within the settle timeout. The
      // poll only refreshes the data of an already rendered page, so it is
      // blocked for the comparison (the SvelteKit client router fetches
      // `__data.json` for exactly that).
      await pOld.route('**/__data.json', (route) => route.abort());

      await login(pOld, OLD, { forceDark: testInfo.project.name === 'dark' });
      await login(pNew, NEW);
      await gotoStable(pOld, OLD, path);
      await gotoStable(pNew, NEW, path);

      const slug = path.replace(/[^a-z0-9]/gi, '_') || 'root';
      const report = await compare(
        pOld, pNew, eOld, eNew,
        await screenshot(pOld), await screenshot(pNew),
        `test-results/diffs/${slug}.png`,
      );

      // Close the comparison contexts before the assertions. Playwright
      // finalises the trace while a context closes, and the next test in the
      // same worker wipes the artifacts directory — closing at the very end
      // made that race surface as an ENOENT failure of the test itself.
      await ctxOld
        .close()
        .catch((e: Error) => console.log(`[visual] ${path}: closing the legacy context failed: ${e.message}`));
      await ctxNew
        .close()
        .catch((e: Error) => console.log(`[visual] ${path}: closing the Vue context failed: ${e.message}`));

      if (!report.ok) {
        console.log(`[visual] ${path}: ${report.reasons.join('; ')}`);
        for (const d of report.geometryDiffs) console.log(`[visual] ${path} geometry: ${d}`);
        for (const d of report.styleDiffs) console.log(`[visual] ${path} style: ${d}`);
        for (const d of report.domDiffs) console.log(`[visual] ${path} dom: ${d}`);
        for (const e of report.errorsNew) {
          if (!report.errorsOld.includes(e)) console.log(`[visual] ${path} new-only error: ${e}`);
        }
      }

      const expected = EXPECTED_DEVIATIONS[path];
      if (expected) {
        // The legacy page is broken here, so a difference is required. Without
        // this assertion the spec would happily pass if the Vue page had been
        // "fixed" into an exact copy of the broken legacy rendering.
        if (expected.dimensions.includes('pixel')) {
          expect(
            report.pixelRatio,
            `${path}: expected the known deviation (${expected.note}) but the pages match`,
          ).toBeGreaterThan(THRESHOLDS.pixelRatio);
        }
        if (expected.dimensions.includes('style')) {
          expect(
            report.styleDiffs.length,
            `${path}: expected the known deviation (${expected.note}) but the body styles match`,
          ).toBeGreaterThan(0);
        }
        // The deviation must stay confined to the broken block: the page shell
        // and the DOM contract are still identical — unless the legacy renders
        // its bare error fallback, which carries no app markup at all.
        expect(report.geometryDiffs, `${path}: unexpected geometry difference`).toEqual([]);
        if (!expected.bareErrorPage) {
          expect(report.domDiffs, `${path}: unexpected dom difference`).toEqual([]);
        }
        // The Vue side must not introduce errors of its own — except the ones
        // this route documents (the legacy stack reports them in its server
        // console, which the browser-side comparison never sees).
        const tolerated = expected.newOnlyErrors ?? [];
        const newOnlyErrors = report.errorsNew.filter(
          (e) => !report.errorsOld.includes(e) && !tolerated.some((p) => p.test(e)),
        );
        expect(newOnlyErrors, `${path}: new-only errors: ${newOnlyErrors.join('; ')}`).toEqual([]);
        console.log(`[visual] ${path}: expected deviation confirmed — ${expected.note}`);
      } else {
        // nanobot micro-frontend pages depend on the :8765 backend; when it is
        // down the credential endpoint 500s and the SPA logs a console error
        // that the SSR legacy stack hides. Compare geometry/pixels only.
        if (NANOBOT_ROUTES.includes(path)) {
          const structuralReasons = report.reasons.filter((r) => !r.startsWith('new-only errors'));
          expect(structuralReasons, `${path}: ${structuralReasons.join('; ')}`).toEqual([]);
        } else {
          expect(report.ok, `${path}: ${report.reasons.join('; ')}`).toBe(true);
        }
      }
    });
  }
}
