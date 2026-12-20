import { defineConfig, devices } from '@playwright/test';
import { PROJECT_DEVICES } from './tests/devices';

/**
 * Dual-stack visual regression: legacy SvelteKit on :5173 (golden baseline),
 * Vue 3 migration on :5174. Both servers are started by webServer; adapt the
 * commands if the legacy stack is already running (reuseExistingServer=true).
 *
 * The legacy stack's first Vite start compiles Tailwind and can take several
 * minutes, hence the long timeout. The legacy baseline URL can be overridden
 * with LEGACY_BASE_URL (e.g. when the legacy dev server runs on :5175).
 */
const LEGACY_BASE = process.env.LEGACY_BASE_URL ?? 'http://localhost:5173';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  retries: 0,
  // The artifacts live inside .pw-logs/, which Vite's watcher ignores — a
  // trace file written during a run would otherwise reload the page that is
  // being compared.
  outputDir: '.pw-logs/pw-out',
  reporter: [['list'], ['html', { open: 'never' }]],
  // /api/dashboard/ answers in 40-60s (it serialises ~300 KB), and the legacy
  // dashboard blocks on that same call during SSR — the comparison has to
  // outlast both stacks.
  timeout: 240_000,
  use: {
    baseURL: 'http://127.0.0.1:5174',
    viewport: { width: 1440, height: 900 },
    // Tracing is off on purpose: Playwright copies the trace out of the
    // worker's artifact directory when the context closes, and the next test
    // in the same worker wipes that directory — the copy then fails with
    // ENOENT ("file data stream has unexpected number of bytes") and takes
    // the worker down with it, which showed up as bogus 2ms test failures.
    // The comparison already prints the geometry/style/DOM differences and
    // writes the diff PNG, so the trace is not needed.
    trace: 'off',
  },
  projects: [
    // The device options are shared with tests/devices.ts: the spec creates
    // its own contexts and has to apply the very same viewport/colorScheme.
    { name: 'chromium', use: { ...devices['Desktop Chrome'], ...PROJECT_DEVICES.chromium } },
    { name: 'dark', use: { ...devices['Desktop Chrome'], ...PROJECT_DEVICES.dark } },
    { name: 'mobile', use: { ...PROJECT_DEVICES.mobile } },
  ],
  webServer: [
    {
      command: 'npm --prefix ../frontend run dev -- --port 5173',
      url: LEGACY_BASE,
      reuseExistingServer: true,
      timeout: 300_000,
    },
    {
      command: 'npm run dev',
      url: 'http://127.0.0.1:5174',
      reuseExistingServer: true,
      timeout: 120_000,
    },
  ],
});
