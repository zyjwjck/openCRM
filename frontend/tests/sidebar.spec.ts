import { test, expect } from '@playwright/test';
import { applyVueSession, loginToBackend, type Session } from './helpers/login';

/**
 * Sidebar / AppShell 契约测试（任务 6.1）。
 *
 * 覆盖旧版侧边栏最容易在迁移中走样的几处：
 *   1. 宽度常量：旧版 constants.js 是 8rem / 3rem / 18rem（不是 16rem），
 *      通过 CSS 变量注入到 wrapper 与 container。
 *   2. data-slot 契约：全局 CSS 依赖 sidebar / sidebar-gap / sidebar-container /
 *      sidebar-inner / sidebar-menu-button / sidebar-group 等选择器。
 *   3. 折叠状态：data-state / data-collapsible 决定图标态宽度。
 *   4. 折叠状态写进 cookie 'sidebar:state'（跨会话保持）。
 *   5. 键盘快捷键 Ctrl/Cmd+B 折叠侧边栏。
 */

const VUE = 'http://127.0.0.1:5174';

const hasCredentials = Boolean(process.env.TEST_EMAIL && process.env.TEST_PASSWORD);

/**
 * Inject a usable JWT + org so the guard lets the app into the AppShell.
 *
 * The token must come from a REAL backend login: the SPA's axios client sends
 * it to Django on every page load, and a 401 there makes the client clear the
 * session and redirect to /login — which removes the whole sidebar and turns
 * every assertion below into a false failure. A locally forged token only
 * satisfies the client-side guard, never the backend.
 */
let cachedSession: Session | null = null;
async function seedSession(page: import('@playwright/test').Page) {
  test.skip(!hasCredentials, 'requires TEST_EMAIL/TEST_PASSWORD');
  if (!cachedSession) cachedSession = await loginToBackend();
  await applyVueSession(page.context(), cachedSession);
}

test.describe('Sidebar contracts', () => {
  test('renders the legacy data-slot structure at desktop width', async ({ page }) => {
    await seedSession(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${VUE}/`, { waitUntil: 'networkidle' });

    for (const slot of [
      'sidebar-wrapper',
      'sidebar',
      'sidebar-gap',
      'sidebar-container',
      'sidebar-inner',
      'sidebar-inset',
      'sidebar-header',
      'sidebar-content',
      'sidebar-group',
      'sidebar-group-label',
      'sidebar-group-content',
      'sidebar-menu',
      'sidebar-menu-item',
      'sidebar-menu-button',
      'sidebar-footer',
    ]) {
      await expect(
        page.locator(`[data-slot="${slot}"]`).first(),
        `missing data-slot="${slot}"`,
      ).toBeAttached();
    }
  });

  test('width variables match the legacy constants (8rem / 3rem)', async ({ page }) => {
    await seedSession(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${VUE}/`, { waitUntil: 'networkidle' });

    const wrapper = page.locator('[data-slot="sidebar-wrapper"]').first();
    const vars = await wrapper.evaluate((el) => {
      const s = getComputedStyle(el);
      return {
        width: s.getPropertyValue('--sidebar-width').trim(),
        icon: s.getPropertyValue('--sidebar-width-icon').trim(),
      };
    });

    expect(vars.width).toBe('8rem');
    expect(vars.icon).toBe('3rem');

    // The rendered desktop container must actually be 8rem (128px) wide.
    const containerWidth = await page
      .locator('[data-slot="sidebar-container"]')
      .first()
      .evaluate((el) => el.getBoundingClientRect().width);
    expect(Math.round(containerWidth)).toBe(128);
  });

  test('collapse toggle flips data-state and persists to the sidebar:state cookie', async ({ page }) => {
    await seedSession(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${VUE}/`, { waitUntil: 'networkidle' });

    const sidebar = page.locator('[data-slot="sidebar"]').first();
    await expect(sidebar).toHaveAttribute('data-state', 'expanded');

    // The collapse trigger lives in the sidebar footer (PanelLeftClose icon button).
    // lucide-vue-next 0.468 renders the icon class as `lucide-panel-left-close-icon`.
    await page
      .locator('[data-slot="sidebar-footer"] [data-slot="tooltip-trigger"]')
      .first()
      .click();

    await expect(sidebar).toHaveAttribute('data-state', 'collapsed');

    const cookies = await page.context().cookies();
    const state = cookies.find((c) => c.name === 'sidebar:state');
    expect(state?.value).toBe('false');
  });

  test('Ctrl+B toggles the sidebar', async ({ page }) => {
    await seedSession(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${VUE}/`, { waitUntil: 'networkidle' });

    const sidebar = page.locator('[data-slot="sidebar"]').first();
    await expect(sidebar).toHaveAttribute('data-state', 'expanded');

    await page.keyboard.press('Control+b');
    await expect(sidebar).toHaveAttribute('data-state', 'collapsed');
  });

  test('navigation exposes the legacy menu structure', async ({ page }) => {
    await seedSession(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${VUE}/`, { waitUntil: 'networkidle' });

    const hrefs = await page
      .locator('[data-slot="sidebar-inner"] a[href]')
      .evaluateAll((els) => els.map((e) => (e as HTMLAnchorElement).getAttribute('href')));

    // Exactly the legacy navigation set (AppSidebar.svelte items + the logo link).
    // '/users', '/profile', '/org', '/settings/*' and '/support' are NOT anchors
    // in the legacy app — they live in the user dropdown menu.
    for (const href of [
      '/', '/agent', '/leads', '/contacts', '/accounts', '/opportunities', '/cases',
      '/tasks', '/invoices', '/estimates', '/products', '/recurringInvoices',
      '/invoicesTemplates', '/salesReports', '/commission',
    ]) {
      expect(hrefs, `missing nav link ${href}`).toContain(href);
    }
    expect(hrefs).not.toContain('/users');
  });

  test('mobile viewport renders the drawer instead of the desktop sidebar', async ({ page }) => {
    await seedSession(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`${VUE}/`, { waitUntil: 'networkidle' });

    // On mobile the desktop container is hidden and the drawer trigger is shown.
    const container = page.locator('[data-slot="sidebar-container"]').first();
    await expect(container).toBeHidden();
  });
});
