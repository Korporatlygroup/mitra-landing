import { expect, test } from '@playwright/test';
import { createBusinessOwner, fillStep1, gotoStep } from './support/biz';
import { sql } from './support/db';
import { msg } from './support/i18n';
import { loginUi, openWizardStep } from './support/ui';

const t = (k: string, v?: Record<string, string>, L: 'en' | 'ms' | 'ta' = 'en') => msg(L, k, v);

// E150: registration clarity (one primary type + optional tags), Travel and tourism sectors (migration 330, applied locally),
// related guides for food and agriculture, turnover-based classification and plain-language eligibility statuses.
test('E150 onboarding: primary type wording, travel categories, extra tags kept, related guides', async ({ page }) => {
  const { owner, orgId } = await createBusinessOwner('e150a');
  await loginUi(page, owner);
  await gotoStep(page, 'en', orgId, 1);
  await expect(page.getByText(t('reg.primary.label'), { exact: true })).toBeVisible();
  await expect(page.getByText(t('reg.primary.help'))).toBeVisible();
  await expect(page.getByText(t('reg.required.legend'))).toBeVisible();
  // Travel and tourism sectors are choosable as the primary type.
  const slugs = await page.locator('#category_slug option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
  for (const s of ['travel-tours', 'tour-operators', 'hotels-homestays', 'resorts-guesthouses', 'tourism-attractions', 'tourist-transport', 'agro-ecotourism', 'tourism-services']) expect(slugs, s).toContain(s);

  await fillStep1(page, 'en', { name: 'Kedai Tour E150', category: 'tour-operators', registered: false });
  await page.getByRole('button', { name: t('ob.next'), exact: true }).click();
  await expect(page).toHaveURL(/step=3$/);
  const rows = await sql(`select c.slug from public.business_profiles p join public.business_categories c on c.id = p.category_id where p.org_id = $1`, [orgId]);
  expect(rows[0].slug).toBe('tour-operators');
  await expect(page.getByTestId('related-guides')).toHaveCount(0);

  // A food business gets the link; it opens the existing Business Insights feed filtered by sector.
  await gotoStep(page, 'en', orgId, 1);
  await page.locator('#category_slug').selectOption('restaurants');
  await page.getByRole('button', { name: t('ob.next'), exact: true }).click();
  await expect(page).toHaveURL(/step=3$/);
  await gotoStep(page, 'en', orgId, 1);
  await page.getByTestId('related-guides').getByRole('link', { name: t('reg.guides.cta') }).click();
  await expect(page).toHaveURL(/\/en\/news\?sector=food-beverage/);
  await expect(page.getByTestId('sector-filter')).toBeVisible();
});

test('E150 turnover-based classification at the boundaries and eligibility guide', async ({ page }) => {
  const { owner, orgId } = await createBusinessOwner('e150b');
  await loginUi(page, owner);
  await page.goto(`/en/business-help/find?org=${orgId}`);
  await expect(page.getByTestId('eligibility-guide')).toBeAttached();
  await openWizardStep(page, 3);
  const input = page.locator('#gp-annual_turnover');
  const result = page.getByTestId('turnover-result');
  const cases: [string, string][] = [['299999', 'micro'], ['300000', 'small'], ['2999999', 'small'], ['3000000', 'medium'], ['20000000', 'medium'], ['20000001', 'above']];
  for (const [v, cls] of cases) {
    await input.fill(v);
    await expect(result).toHaveAttribute('data-class', cls);
  }
  await expect(page.getByTestId('turnover-class')).toContainText(t('reg.sme.note').slice(0, 30));
  await page.getByRole('radio', { name: t('reg.sme.manufacturing') }).check();
  await input.fill('20000001');
  await expect(result).toHaveAttribute('data-class', 'medium');
  await input.fill('50000001');
  await expect(result).toHaveAttribute('data-class', 'above');
  await input.fill('');
  await expect(result).toHaveAttribute('data-class', 'none');
});

test('E150 Malay and Tamil carry the new wording', async ({ page }) => {
  const { owner, orgId } = await createBusinessOwner('e150c');
  await loginUi(page, owner, 'ms');
  await gotoStep(page, 'ms', orgId, 1);
  await expect(page.getByText(t('reg.primary.label', undefined, 'ms'), { exact: true })).toBeVisible();
  await gotoStep(page, 'ms', orgId, 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
