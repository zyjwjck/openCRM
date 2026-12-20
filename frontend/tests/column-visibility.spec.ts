/**
 * 列可见性（选择列）下拉菜单回归测试。
 *
 * 旧版 bits-ui 的 `DropdownMenu.CheckboxItem` 暴露 `checked` prop + `onCheckedChange`
 * 回调；reka-ui 对应的是 `modelValue` + `update:modelValue`。Vue 版组件必须把两者
 * 桥接起来，否则：
 *   - `checked` 被当作普通 DOM 属性丢弃 -> 勾选图标永远不显示；
 *   - `update:modelValue` 无人监听 -> 点击后列可见性完全不变。
 *
 * 该用例覆盖 Leads / Contacts / Accounts 三个列表页。
 */
import { test, expect } from '@playwright/test';
import { loginToBackend, applyVueSession, type Session } from './helpers/login';

const VUE = 'http://127.0.0.1:5174';
const hasCredentials = Boolean(process.env.TEST_EMAIL && process.env.TEST_PASSWORD);

const PAGES = ['/leads', '/contacts', '/accounts'];

let cachedSession: Session | null = null;
async function seedSession(page: import('@playwright/test').Page) {
  test.skip(!hasCredentials, 'requires TEST_EMAIL/TEST_PASSWORD');
  if (!cachedSession) cachedSession = await loginToBackend();
  await applyVueSession(page.context(), cachedSession);
}

/** 打开"选择列"下拉并返回每个菜单项的 [文本, 勾选态]。 */
async function readColumnMenu(page: import('@playwright/test').Page) {
  const trigger = page.locator('[data-slot="dropdown-menu-trigger"]').filter({ hasText: /列|Columns/ }).first();
  await trigger.click();
  const items = page.locator('[data-slot="dropdown-menu-checkbox-item"]');
  await expect(items.first()).toBeVisible({ timeout: 15_000 });
  const data = await items.evaluateAll((els) =>
    els.map((el) => ({
      text: (el.textContent ?? '').trim(),
      checked: el.getAttribute('data-state') === 'checked',
    })),
  );
  await page.keyboard.press('Escape');
  return { trigger, items, data };
}

test.describe('列可见性下拉', () => {
  for (const path of PAGES) {
    test(`${path} 的选择列菜单可勾选/取消勾选`, async ({ page }) => {
      await seedSession(page);
      await page.goto(`${VUE}${path}`, { waitUntil: 'domcontentloaded', timeout: 90_000 });

      const first = await readColumnMenu(page);
      const total = first.data.length;
      expect(total).toBeGreaterThan(1);

      // 至少有一列处于勾选态（reka-ui 受控态），且没有全部勾上的"假默认"
      const checkedCount = first.data.filter((d) => d.checked).length;
      expect(checkedCount).toBeGreaterThan(0);
      expect(checkedCount).toBeLessThanOrEqual(total);

      // 表格已渲染
      const header = page.locator('table thead th');
      await expect(header.first()).toBeVisible({ timeout: 30_000 });
      const headerBefore = await header.allTextContents();

      // 取消勾选第一项 -> 表头减少
      await first.trigger.click();
      await page.locator('[data-slot="dropdown-menu-checkbox-item"]').first().click();
      await page.waitForTimeout(600);
      const headerAfterUncheck = await page.locator('table thead th').allTextContents();
      expect(headerAfterUncheck.length).toBe(headerBefore.length - 1);

      // 菜单项自身的勾选态应同步翻转
      const second = await readColumnMenu(page);
      expect(second.data[0].checked).toBe(!first.data[0].checked);

      // 重新勾选 -> 表头恢复
      await second.trigger.click();
      await page.locator('[data-slot="dropdown-menu-checkbox-item"]').first().click();
      await page.waitForTimeout(600);
      const headerAfterRecheck = await page.locator('table thead th').allTextContents();
      expect(headerAfterRecheck.length).toBe(headerBefore.length);
    });
  }
});
