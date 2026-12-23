import { expect, test } from '@playwright/test';
import { createBusinessOwner, createReviewer, reviewerGoto } from './support/biz';
import { signedClient, uniq } from './support/db';
import { msg } from './support/i18n';
import { expectNoHorizontalScroll } from './support/ui';

const t = (k: string, v?: Record<string, string>) => msg('en', k, v);

async function submittedSeller(name: string) {
  const seller = await createBusinessOwner('r-dash');
  const sc = await signedClient(seller.owner);
  expect((await sc.client.rpc('save_business_profile', { p_org: seller.orgId, p_data: { business_name: name, category_slug: 'food-beverage', registration_status: 'unregistered', state: 'Johor', district: 'Skudai' } })).error).toBeNull();
  const draft = {
    headline: 'Catering for small events',
    description: 'Home-style catering for birthdays and small company events in Johor Bahru.',
    services: [{ name: 'Event catering', category_slug: 'food-beverage', nationwide: false, areas: ['Johor'] }],
  };
  expect((await sc.client.rpc('save_listing_draft', { p_org: seller.orgId, p_data: draft, p_expected_version: 0 })).error).toBeNull();
  expect((await sc.client.rpc('submit_listing', { p_org: seller.orgId, p_expected_version: 1 })).error).toBeNull();
  return seller;
}

test('E153 admin dashboard links to real queues, lists can be searched, and the listing review separates three statuses', async ({ page }) => {
  test.setTimeout(240_000);
  const tag = uniq('r-dash').replace(/-/g, '');
  const name = `Dash ${tag}`;
  const seller = await submittedSeller(name);
  const rv = await createReviewer('admin_review', 'r-dash-rev');

  // Dashboard: a queue card per work list, with a real count and a link straight to the queue.
  await reviewerGoto(page, rv, '/en/admin');
  const card = page.locator('a[data-queue="listings"]');
  await expect(card).toBeVisible();
  await expect(card.locator('.adm-q-n')).not.toHaveText('—');
  expect(Number(await card.locator('.adm-q-n').innerText())).toBeGreaterThanOrEqual(1);
  await expectNoHorizontalScroll(page);
  await card.click();
  await expect(page).toHaveURL(/\/en\/admin\/listings/);

  // Search narrows the queue by name and keeps the result count honest; a miss shows zero.
  await page.getByRole('searchbox').fill(tag);
  await page.getByRole('button', { name: t('adminUx.list.search'), exact: true }).click();
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.getByRole('status').filter({ hasText: /\b1\b/ })).toBeVisible();
  await page.goto(`/en/admin/listings?q=${tag}zzzz`);
  await expect(page.locator('tbody tr')).toHaveCount(0);
  // An empty search says what was searched and where else to look, instead of a bare empty table.
  await expect(page.locator('.adm-nomatch')).toContainText(`${tag}zzzz`);

  // Review page: completeness, verification and publication are three separate statuses.
  await page.goto(`/en/admin/listings/${seller.orgId}`);
  const strip = page.getByTestId('listing-statuses');
  await expect(strip).toContainText(t('p5admin.compl.incomplete'));
  await expect(strip).toContainText(t('adminUx.list.verification'));
  await expect(strip).toContainText(t('adminUx.list.publication'));
  await expect(page.getByTestId('profile-completeness')).toBeVisible();
  await expectNoHorizontalScroll(page);

  // The dashboard renders in every language without missing strings.
  for (const l of ['ms', 'ta', 'zh-Hans'] as const) {
    await page.goto(`/${l}/admin`);
    await expect(page.locator('a[data-queue="listings"]')).toBeVisible();
    await expect(page.getByText('adminUx.')).toHaveCount(0);
    await expectNoHorizontalScroll(page);
  }
});
