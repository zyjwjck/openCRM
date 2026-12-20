import { test, expect } from '@playwright/test';

test('language and theme switch persist and broadcast events', async ({ page }) => {
  await page.goto('http://127.0.0.1:5174/', { waitUntil: 'networkidle' });
  await page.evaluate(async () => { await import('/src/lib/i18n.ts'); });

  const res = await page.evaluate(async () => {
    const i18n = await import('/src/lib/i18n.ts');
    const events: string[] = [];
    window.addEventListener('languageChange', (e) => events.push('lang:' + (e as CustomEvent).detail.language));
    window.addEventListener('themeChange', (e) => events.push('theme:' + (e as CustomEvent).detail.theme));

    const enDashboard = i18n.t('dashboard');
    i18n.setCurrentLanguage('zh');
    const zhDashboard = i18n.t('dashboard');
    i18n.setTheme('dark');
    const darkClass = document.documentElement.classList.contains('dark');
    const storedLang = localStorage.getItem('language');
    const cookieLang = document.cookie.includes('language=zh');
    const storedTheme = localStorage.getItem('theme');
    return { enDashboard, zhDashboard, darkClass, storedLang, storedTheme, cookieLang, events };
  });

  expect(res.enDashboard).toBeTruthy();
  expect(res.zhDashboard).not.toBe(res.enDashboard);
  expect(res.darkClass).toBe(true);
  expect(res.storedLang).toBe('zh');
  expect(res.storedTheme).toBe('dark');
  expect(res.cookieLang).toBe(true);
  expect(res.events).toContain('lang:zh');
  expect(res.events).toContain('theme:dark');
});
