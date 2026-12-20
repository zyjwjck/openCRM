import { test, expect } from '@playwright/test';

/** Cross-stack storage key compatibility (task 3.3). */
test('legacy-written keys are readable by the Vue app', async ({ page }) => {
  await page.goto('http://127.0.0.1:5174/', { waitUntil: 'networkidle' });

  // Simulate preferences written by the legacy SvelteKit stack.
  await page.evaluate(() => {
    localStorage.setItem('language', 'zh');
    localStorage.setItem('theme', 'dark');
    localStorage.setItem('leads-column-config', JSON.stringify({ hidden: ['phone'] }));
    localStorage.setItem('nanobot.webui.lastHash', '#/session/abc');
    document.cookie = 'sidebar:state=false; path=/; max-age=604800';
  });

  const read = await page.evaluate(async () => {
    const keys = await import('/src/lib/storage-keys.ts');
    return {
      language: localStorage.getItem(keys.LS.LANGUAGE),
      theme: localStorage.getItem(keys.LS.THEME),
      leads: localStorage.getItem(keys.COLUMN_KEYS.leads),
      hash: localStorage.getItem(keys.LS.NANOBOT_LAST_HASH),
      sidebar: document.cookie.includes('sidebar:state=false'),
    };
  });

  expect(read).toEqual({
    language: 'zh',
    theme: 'dark',
    leads: JSON.stringify({ hidden: ['phone'] }),
    hash: '#/session/abc',
    sidebar: true,
  });
});
