import { expect, test, type Page } from '@playwright/test';
import { createBusinessOwner, createReviewer, reviewerGoto } from './support/biz';
import { signedClient, sql, uniq } from './support/db';
import { msg } from './support/i18n';
import { expectNoHorizontalScroll } from './support/ui';

const t = (k: string, v?: Record<string, string>) => msg('en', k, v);
const SHOTS = process.env.ADC_SHOTS;

async function submittedSeller(name: string, extra: { links?: Record<string, string> } = {}) {
  const seller = await createBusinessOwner('r-adc');
  const sc = await signedClient(seller.owner);
  expect((await sc.client.rpc('save_business_profile', { p_org: seller.orgId, p_data: { business_name: name, category_slug: 'food-beverage', registration_status: 'unregistered', state: 'Johor', district: 'Skudai' } })).error).toBeNull();
  const draft = {
    headline: 'Catering for small events',
    description: 'Home-style catering for birthdays and small company events in Johor Bahru.',
    services: [{ name: 'Event catering', category_slug: 'food-beverage', nationwide: false, areas: ['Johor'] }],
    ...(extra.links ? { links: extra.links } : {}),
  };
  expect((await sc.client.rpc('save_listing_draft', { p_org: seller.orgId, p_data: draft, p_expected_version: 0 })).error).toBeNull();
  expect((await sc.client.rpc('submit_listing', { p_org: seller.orgId, p_expected_version: 1 })).error).toBeNull();
  return { ...seller, sc };
}

/** Test data only: a reviewer-approved verification claim, as the reviewer flow would leave it. */
async function approveClaim(orgId: string) {
  await sql(`insert into public.verification_claims(org_id, claim_type, status, version, submitted_at, decided_at) values ($1,'business_registration','approved',1, now(), now())`, [orgId]);
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  for (const [w, h] of [[1440, 900], [768, 1024], [390, 844]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.screenshot({ path: `${SHOTS}/${name}-${w}.png`, fullPage: true });
  }
}

test('E151 admin sees amber for an incomplete profile, green once complete, and approval still needs the admin decision', async ({ page }) => {
  test.setTimeout(300_000);
  const tag = uniq('r-adc').replace(/-/g, '');
  const amberName = `Amber ${tag}`;
  const greenName = `Green ${tag}`;
  const amber = await submittedSeller(amberName);
  const green = await submittedSeller(greenName, { links: { facebook: 'https://facebook.com/kedai-r-adc' } });
  await approveClaim(green.orgId);

  const rv = await createReviewer('admin_review', 'r-adc-rev');
  await reviewerGoto(page, rv, '/en/admin/listings');
  await page.waitForLoadState('networkidle');

  // Queue: amber and green rows, each with an icon-and-words indicator (not colour alone).
  const amberRow = page.locator('tbody tr').filter({ hasText: amberName });
  const greenRow = page.locator('tbody tr').filter({ hasText: greenName });
  await expect(amberRow.locator('[data-completeness="incomplete"]')).toContainText(t('p5admin.compl.incomplete'));
  await expect(amberRow.locator('[data-completeness="incomplete"] svg')).toHaveCount(1);
  await expect(amberRow).toContainText('2 requirements missing');
  await expect(greenRow.locator('[data-completeness="complete"]')).toContainText(t('p5admin.compl.complete'));
  await expectNoHorizontalScroll(page);
  await shot(page, 'queue');

  // Detail: the missing requirements are listed by name.
  await page.setViewportSize({ width: 1280, height: 800 });
  await amberRow.getByRole('link', { name: t('adminList.open') }).click();
  const panel = page.getByTestId('profile-completeness');
  await expect(panel).toContainText(t('p5admin.compl.incomplete'));
  await expect(panel.locator('li.gap')).toHaveCount(2);
  await expect(panel).toContainText(t('p5admin.compl.checks.links'));
  await expect(panel).toContainText(t('p5admin.compl.checks.documents'));
  await expect(panel.locator('li.ok')).toHaveCount(5);
  await shot(page, 'detail-amber');

  // The admin asks for changes (the existing decision), the owner completes the profile and resubmits, and a reviewer has approved the required document.
  await page.locator('#dec-request_changes').check();
  await page.locator('#reason').fill('Please add a website or social media link.');
  await page.getByRole('button', { name: t('adminList.save'), exact: true }).click();
  await expect(page.getByText(t('adminList.nothingPending'))).toBeVisible();
  const v = Number((await sql(`select draft_version from public.business_listings where org_id = $1`, [amber.orgId]))[0]!.draft_version);
  expect((await amber.sc.client.rpc('save_listing_draft', { p_org: amber.orgId, p_data: { links: { facebook: 'https://facebook.com/kedai-r-adc' } }, p_expected_version: v })).error).toBeNull();
  expect((await amber.sc.client.rpc('submit_listing', { p_org: amber.orgId, p_expected_version: v + 1 })).error).toBeNull();
  await approveClaim(amber.orgId);
  await page.reload();
  await page.waitForLoadState('networkidle');
  await expect(panel).toContainText(t('p5admin.compl.complete'));
  await expect(panel.locator('li.gap')).toHaveCount(0);
  await expect(panel.locator('[data-completeness="complete"]')).toBeVisible();
  await shot(page, 'detail-green');

  // Complete is information only: nothing was approved or published, and the review is still waiting.
  let row = (await sql<{ review_status: string; live_status: string }>(`select review_status::text, live_status::text from public.business_listings where org_id = $1`, [amber.orgId]))[0]!;
  expect(row).toEqual({ review_status: 'pending_review', live_status: 'unpublished' });
  await expect(page.locator('#dec-approve')).not.toBeChecked();
  await page.goto('/en/admin/listings');
  await expect(page.locator('tbody tr').filter({ hasText: amberName }).locator('[data-completeness="complete"]')).toBeVisible();

  // Only the existing admin decision publishes it.
  await page.goto(`/en/admin/listings/${amber.orgId}`);
  await page.waitForLoadState('networkidle');
  await page.locator('#dec-approve').check();
  await page.getByRole('button', { name: t('adminList.save'), exact: true }).click();
  await expect(page.getByText(t('adminList.nothingPending'))).toBeVisible();
  row = (await sql<{ review_status: string; live_status: string }>(`select review_status::text, live_status::text from public.business_listings where org_id = $1`, [amber.orgId]))[0]!;
  expect(row).toEqual({ review_status: 'approved', live_status: 'published' });
  // The other complete listing was never touched.
  const other = (await sql<{ review_status: string; live_status: string }>(`select review_status::text, live_status::text from public.business_listings where org_id = $1`, [green.orgId]))[0]!;
  expect(other).toEqual({ review_status: 'pending_review', live_status: 'unpublished' });
});
