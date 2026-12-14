import { expect, test } from '@playwright/test';
import { strongPassword, uniqEmail } from './support/db';
import { msg } from './support/i18n';
import { confirmEmailUi, expectNoHorizontalScroll } from './support/ui';

// E143: journeys from tester feedback (14 December).

test('UAT-04: a new person who posts a request is told why details are needed and comes back to the request', async ({ page }) => {
  const email = uniqEmail('e143');
  await page.goto('/en/directory');
  await page.locator('.dir-banner').getByRole('link', { name: msg('en', 'dir2.postRequest'), exact: true }).click();
  await expect(page.getByText(msg('en', 'login.whyRequest'))).toBeVisible();
  await page.locator('main').getByRole('link', { name: msg('en', 'nav.signUp'), exact: true }).click();
  await expect(page).toHaveURL(/\/en\/signup\?next=/);
  await expect(page.getByText(msg('en', 'login.whyRequest'))).toBeVisible();
  await page.locator('#displayName').fill('E143 Buyer');
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(strongPassword());
  await page.locator('#acceptTerms').check();
  await page.locator('#acceptPrivacy').check();
  await page.locator('main form button[type=submit]').click();
  await expect(page).toHaveURL(/\/signup\/check-email$/);
  await confirmEmailUi(page, email);

  await expect(page).toHaveURL(/\/en\/orgs\?required=1&next=/);
  await expect(page.getByText(msg('en', 'orgs.requiredNote'))).toBeVisible();
  await expectNoHorizontalScroll(page);
  await page.getByRole('link', { name: msg('en', 'orgs.purposeBuy'), exact: true }).click();
  await expect(page.locator('#type-buyer')).toBeChecked();
  await page.locator('#name').fill('E143 Buyer');
  await page.locator('main form button[type=submit]').click();
  await expect(page).toHaveURL(/\/en\/requests\/new\?step=1$/);
  await expect(page.getByRole('heading', { level: 1, name: msg('en', 'req.s1.title') })).toBeVisible();

  // An outside address is never used as the place to return to.
  await page.goto(`/en/orgs/new?next=${encodeURIComponent('https://evil.example/')}`);
  await expect(page.locator('input[name=next]')).toHaveCount(0);
});

test('UAT-03: the app home offers no ready-made search that can come back empty', async ({ page }) => {
  await page.goto('/en');
  await expect(page.locator('main form[role=search]')).toBeVisible();
  await expect(page.locator('a[href*="/directory?q="]')).toHaveCount(0);
});
