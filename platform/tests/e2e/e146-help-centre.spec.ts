import { expect, test } from '@playwright/test';
import { createOrgAs, createUser } from './support/db';
import { loginUi } from './support/ui';

test('E146 help centre is public: categories, search, guide page, breadcrumbs', async ({ page }) => {
  await page.goto('/en/help');
  await expect(page.getByRole('heading', { level: 1, name: 'Help & Guides' })).toBeVisible();
  await expect(page.getByRole('main')).toBeVisible();
  await page.getByRole('searchbox', { name: /search the guides/i }).fill('halal');
  await page.getByRole('link', { name: 'Country and halal filters' }).first().click();
  await expect(page).toHaveURL(/\/en\/help\/trade\/country-halal-filters/);
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toBeVisible();
  await expect(page.locator('ol li').first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Go to feature' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Find, buy and sell' }).click();
  await expect(page).toHaveURL(/\/en\/help\/trade$/);
  await page.goto('/en/help/nope');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('E146 signed in: Help & Guides entry in the menu and the tour link on a guide', async ({ page, isMobile }) => {
  const u = await createUser('e146');
  await createOrgAs(u, 'business', `E146 Kedai ${Date.now()}`);
  await page.context().addCookies([{ name: 'inok_guides', value: 'on', url: page.url() === 'about:blank' ? 'http://127.0.0.1:3000' : page.url() }]);
  await loginUi(page, u);
  await page.goto('/en/help/start/getting-started');
  await expect(page.getByRole('button', { name: 'Start interactive guide' })).toBeVisible();
  if (!isMobile) {
    await expect(page.getByRole('link', { name: 'Help & Guides' }).first()).toBeVisible();
  } else {
    await page.goto('/en/help');
    await expect(page.getByRole('heading', { level: 1, name: 'Help & Guides' })).toBeVisible();
  }
});
