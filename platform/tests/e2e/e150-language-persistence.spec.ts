import { expect, test } from '@playwright/test';
import { createUser, sql } from './support/db';
import { loginUi, logoutUi } from './support/ui';

// E150: Bahasa Melayu is the default; the floating selector switches language and the choice survives refresh, sign-in and sign-out.
const pick = async (page: import('@playwright/test').Page, name: string) => {
  await page.locator('.lang-fab-btn[data-hydrated]').click();
  await page.getByRole('menuitemradio', { name }).click();
};

test.describe('language selector and persistence', () => {
  test.use({ locale: 'en-US' });

  test('E150 first-time visitors open in Bahasa Melayu even with an English browser', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/ms$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'ms');
    await expect(page.locator('.lang-fab-btn[data-hydrated]')).toBeVisible();
  });

  test('E150 selector offers four languages, remembers the choice across refresh and root visits, and keeps explicit URLs', async ({ page }) => {
    await page.goto('/ms/directory');
    await page.locator('.lang-fab-btn[data-hydrated]').click();
    await expect(page.getByRole('menuitemradio')).toHaveCount(4);
    await page.keyboard.press('Escape');
    await pick(page, '简体中文');
    await expect(page).toHaveURL(/\/zh-Hans\/directory$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hans');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hans');
    await page.goto('/');
    await expect(page).toHaveURL(/\/zh-Hans$/);
    await page.goto('/en/directory');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });

  test('E150 a signed-in language choice is saved to the profile and survives sign-out and a new sign-in', async ({ page, context }) => {
    const u = await createUser('r-lng', { language: 'ms' });
    await loginUi(page, u, 'ms');
    await expect(page).toHaveURL(/\/ms/);
    await pick(page, 'தமிழ்');
    await expect(page).toHaveURL(/\/ta/);
    await expect.poll(async () => (await sql<{ language: string }>(`select language from public.profiles p join auth.users x on x.id = p.id where x.email = $1`, [u.email]))[0]?.language).toBe('ta');
    await logoutUi(page, 'ta');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ta');
    // A fresh browser (no cookie) signing in lands in the saved language.
    await context.clearCookies();
    await loginUi(page, u, 'ms');
    await expect(page).toHaveURL(/\/ta/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'ta');
  });
});
