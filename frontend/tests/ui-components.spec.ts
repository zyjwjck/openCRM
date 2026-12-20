import { test, expect } from '@playwright/test';

/**
 * UI 组件层契约测试（任务 5.2 / 5.3）。
 *
 * 重点验证 bits-ui → reka-ui 迁移中最容易静默失真的两处：
 *   1. `data-slot` / `data-state` 契约（旧版全局 CSS 依赖这些选择器）；
 *   2. `--bits-*` → `--reka-*` 别名层（见 src/lib/bits-compat.css）。
 *      若别名不生效，Select 下拉会退化为 min-width: 8rem（128px）而不是跟随
 *      触发器宽度，浮层尺寸就会出现肉眼可见的偏差。
 */

const VUE = 'http://127.0.0.1:5174';

test.describe('UI component contracts', () => {
  test('gallery renders all primitives without runtime errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(String(e)));

    await page.goto(`${VUE}/_gallery`, { waitUntil: 'networkidle' });

    // data-slot contract — the legacy global CSS keys off these attributes.
    for (const slot of [
      'button', 'badge', 'card', 'card-header', 'card-title', 'card-content',
      'input', 'label', 'separator', 'progress', 'skeleton', 'textarea',
      'select-trigger', 'table', 'table-header', 'table-row', 'table-cell',
      'avatar', 'tabs', 'tabs-list', 'tabs-trigger', 'collapsible',
    ]) {
      await expect(
        page.locator(`[data-slot="${slot}"]`).first(),
        `missing data-slot="${slot}"`,
      ).toBeAttached();
    }

    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('design tokens resolve through the Tailwind v4 bridge', async ({ page }) => {
    await page.goto(`${VUE}/_gallery`, { waitUntil: 'networkidle' });

    const tokens = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      const btn = document.querySelector('[data-slot="button"]');
      const btnStyle = btn ? getComputedStyle(btn) : null;
      return {
        primary: root.getPropertyValue('--color-primary').trim(),
        buttonBg: btnStyle ? btnStyle.backgroundColor : null,
      };
    });

    expect(tokens.primary).not.toBe('');
    expect(tokens.buttonBg).not.toBe('rgba(0, 0, 0, 0)');
  });

  test('bits→reka alias: select dropdown width follows the trigger', async ({ page }) => {
    await page.goto(`${VUE}/_gallery`, { waitUntil: 'networkidle' });

    const trigger = page.locator('[data-slot="select-trigger"]').first();
    await trigger.click();

    const content = page.locator('[data-slot="select-content"]');
    await expect(content).toBeVisible();

    const measured = await content.evaluate((el) => {
      const style = getComputedStyle(el);
      // Legacy select-content.svelte puts `min-w-(--bits-select-anchor-width)` on
      // the VIEWPORT, not on the content (the content itself is min-w-[8rem]).
      const viewport = el.querySelector('[data-reka-select-viewport]') as HTMLElement | null;
      const viewportStyle = viewport ? getComputedStyle(viewport) : null;
      return {
        contentMinWidth: style.minWidth,
        contentMaxHeight: style.maxHeight,
        aliasAnchorWidth: style.getPropertyValue('--bits-select-anchor-width').trim(),
        aliasAvailableHeight: style.getPropertyValue('--bits-select-content-available-height').trim(),
        viewportMinWidth: viewportStyle ? viewportStyle.minWidth : null,
        triggerWidth: (() => {
          const t = document.querySelector('[data-slot="select-trigger"]');
          return t ? t.getBoundingClientRect().width : 0;
        })(),
      };
    });

    // The alias must resolve to a real length, not to an invalid/empty value.
    expect(measured.aliasAnchorWidth).not.toBe('');
    expect(measured.aliasAvailableHeight).not.toBe('');
    // Without the alias the viewport would fall back to the content's min-w-[8rem]
    // (128px); with it the viewport must be at least as wide as the trigger.
    expect(measured.viewportMinWidth).not.toBeNull();
    expect(parseFloat(measured.viewportMinWidth as string)).toBeGreaterThanOrEqual(measured.triggerWidth - 1);
    expect(measured.contentMaxHeight).not.toBe('none');
  });

  test('bits→reka alias: popover transform-origin resolves', async ({ page }) => {
    await page.goto(`${VUE}/_gallery`, { waitUntil: 'networkidle' });

    await page.getByRole('button', { name: 'Open popover' }).click();
    const content = page.locator('[data-slot="popover-content"]');
    await expect(content).toBeVisible();

    const resolved = await content.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        alias: style.getPropertyValue('--bits-popover-content-transform-origin').trim(),
        transformOrigin: style.transformOrigin,
      };
    });

    expect(resolved.alias).not.toBe('');
    expect(resolved.transformOrigin).not.toBe('');
  });

  test('bits→reka alias: dropdown menu content constraints resolve', async ({ page }) => {
    await page.goto(`${VUE}/_gallery`, { waitUntil: 'networkidle' });

    await page.getByRole('button', { name: 'Open menu' }).click();
    const content = page.locator('[data-slot="dropdown-menu-content"]');
    await expect(content).toBeVisible();

    const resolved = await content.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        aliasHeight: style.getPropertyValue('--bits-dropdown-menu-content-available-height').trim(),
        maxHeight: style.maxHeight,
        aliasOrigin: style.getPropertyValue('--bits-dropdown-menu-content-transform-origin').trim(),
      };
    });

    expect(resolved.aliasHeight).not.toBe('');
    expect(resolved.maxHeight).not.toBe('none');
    expect(resolved.aliasOrigin).not.toBe('');
  });

  test('legacy class strings are preserved verbatim on the ported primitives', async ({ page }) => {
    await page.goto(`${VUE}/_gallery`, { waitUntil: 'networkidle' });

    const classes = await page.evaluate(() => {
      const pick = (sel: string) => document.querySelector(sel)?.getAttribute('class') ?? '';
      return {
        button: pick('[data-slot="button"]'),
        tableRow: pick('[data-slot="table-row"]'),
        tableHead: pick('[data-slot="table-head"]'),
        avatar: pick('[data-slot="avatar"]'),
        tabsList: pick('[data-slot="tabs-list"]'),
      };
    });

    // Legacy: frontend/src/lib/components/ui/button/button.svelte
    expect(classes.button).toContain('inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium');
    expect(classes.button).toContain('focus-visible:ring-[3px]');
    // Legacy: table/table-row.svelte
    expect(classes.tableRow).toContain('data-[state=selected]:bg-muted border-b transition-colors');
    // Legacy: table/table-head.svelte
    expect(classes.tableHead).toContain('h-10 bg-clip-padding px-2 text-start align-middle font-medium whitespace-nowrap');
    // Legacy: avatar/avatar.svelte
    expect(classes.avatar).toContain('relative flex size-8 shrink-0 overflow-hidden rounded-full');
    // Legacy: tabs/tabs-list.svelte
    expect(classes.tabsList).toContain('bg-muted text-muted-foreground inline-flex h-9 w-fit items-center justify-center rounded-lg p-[3px]');
  });
});
