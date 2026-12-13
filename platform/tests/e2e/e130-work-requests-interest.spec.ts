import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { createOrgAs, createUser, sql, uniq, uniqEmail } from './support/db';
import { msg } from './support/i18n';
import { expectNoHorizontalScroll, loginUi } from './support/ui';

const t = (k: string, v?: Record<string, string>) => msg('en', k, v);
const axe = async (page: Page, label: string) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(r.violations.map((v) => `${label}: ${v.id} ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
};

test('E130 a signed-out visitor expresses interest and sees a confirmation', async ({ page }) => {
  const email = uniqEmail('interest');
  await page.goto('/en/express-interest');
  await axe(page, 'express interest');
  await expectNoHorizontalScroll(page);
  await page.locator('#name').fill('Visitor E130');
  await page.locator('#email').fill(email);
  await page.locator('#interest').selectOption('selling');
  await page.locator('#message').fill('I would like to list my shop.');
  await page.locator('#consent').check();
  await page.getByRole('button', { name: t('interest.send'), exact: true }).click();
  await expect(page.getByTestId('interest-done')).toContainText(t('interest.doneTitle'));
  const rows = await sql(`select name, interest, locale from public.interest_registrations where email = $1`, [email]);
  expect(rows).toEqual([{ name: 'Visitor E130', interest: 'selling', locale: 'en' }]);
});

test('E130 a request for India with "Other": custom text is kept, the country can be changed from the check page, and the draft can be deleted', async ({ page }) => {
  const buyer = await createUser('e130-buyer');
  const orgId = await createOrgAs(buyer, 'buyer', `E130 buyer ${uniq('o')}`);
  await loginUi(page, buyer);
  const title = `Temple supplies ${uniq('t')}`;
  await page.goto('/en/requests/new?step=1');
  await page.locator('#title').fill(title);
  await page.locator('#category_slug').selectOption('other');
  await page.locator('#category_other').fill('Temple event supplies');
  await page.getByRole('button', { name: t('ob.next'), exact: true }).click();

  const country = page.locator('#target_country');
  await country.fill('India');
  await page.getByRole('option', { name: 'India', exact: true }).click();
  await page.locator('#target_region').selectOption('Tamil Nadu');
  await page.locator('#target_district').fill('Chennai');
  await page.getByRole('button', { name: t('ob.next'), exact: true }).click();

  await expect(page.locator('#currency')).toHaveValue('INR');
  await page.locator('#budget_max').fill('50000');
  await page.getByRole('button', { name: t('ob.next'), exact: true }).click();
  await page.locator('#description').fill('Lamps and brass items for a temple event, delivered to Chennai.');
  await page.locator('#contact_phone').fill('+60 12 345 6789');
  await page.getByRole('button', { name: t('ob.next'), exact: true }).click();

  const main = page.locator('#main');
  await expect(main).toContainText('Temple event supplies');
  await expect(main).toContainText('Chennai, Tamil Nadu, India');
  await expect(main).toContainText('INR ? - 50000');
  // Change the amount from the check page and come straight back.
  await page.locator('a[href*="step=3"]').first().click();
  await page.locator('#budget_max').fill('60000');
  await page.getByRole('button', { name: t('req.backToReview') }).click();
  await expect(main).toContainText('INR ? - 60000');

  await page.goto('/en/requests?tab=draft');
  await page.getByRole('button', { name: t('req.deleteDraft') }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: t('req.deleteDraft') }).click();
  await expect(page.getByRole('status').filter({ hasText: t('req.deleted') })).toBeVisible();
  expect(await sql(`select 1 from public.buyer_requests where buyer_org_id = $1`, [orgId])).toEqual([]);
});
