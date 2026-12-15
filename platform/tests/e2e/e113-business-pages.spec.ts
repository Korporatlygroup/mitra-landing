import { expect, test } from '@playwright/test';
import { createBusinessOwner, orgPath } from './support/biz';
import { addMember, createUser, roleOf, sql, uniq } from './support/db';
import { msg } from './support/i18n';
import { expectNoHorizontalScroll, loginUi } from './support/ui';

// E113: the owner Home in both states, the Business profile editor, Business details, Manage listings and Team, with synthetic accounts.
const t = (k: string, v?: Record<string, string>) => msg('en', k, v);

async function seedProfile(ownerId: string, orgId: string, name: string) {
  const profile = {
    business_name: name, category_slug: 'food-beverage', registration_status: 'registered', ssm_number: String(Math.floor(Math.random() * 9e11) + 1e11),
    business_type: 'sole_proprietorship', state: 'Selangor', district: 'Petaling', address_line: '9 Jalan Rahsia', postcode: '47500',
    contact_phone: '+60 3 1234 5678', contact_email: 'biz@example.test', description: 'Synthetic business',
  };
  await sql(`do $do$ begin
    perform set_config('request.jwt.claims', json_build_object('sub', '${ownerId}', 'role', 'authenticated', 'aal', 'aal1')::text, true);
    set local role authenticated;
    perform public.save_business_profile('${orgId}', $j$${JSON.stringify(profile)}$j$::jsonb);
  end $do$`);
}

test('E113 owner: new Home, profile editor save, details, manage listings, then the established Home', async ({ page }) => {
  test.setTimeout(240_000);
  const tag = uniq('biz').replace(/-/g, '');
  const { owner, orgId } = await createBusinessOwner('e113');
  await loginUi(page, owner, 'en');
  const main = page.locator('main');
  const numbers = page.getByRole('region', { name: t('uiBiz.home.numbersLabel') });

  // New owner: six ordered steps, the first one is next, and no statistics
  await page.goto('/en');
  await expect(page.locator('[data-checklist=open]')).toHaveCount(1);
  await expect(page.locator('.biz-steps > li').first()).toBeVisible();
  await expect(numbers).toHaveCount(0);
  await expectNoHorizontalScroll(page);

  // Profile editor: sections, saving keeps the text
  await seedProfile(owner.id, orgId, `Kedai ${tag}`);
  await page.goto(orgPath('en', orgId, '/listing'));
  for (const k of ['about', 'contact', 'online', 'offer', 'work']) await expect(page.locator(`#sec-${k}`)).toBeVisible();
  await page.locator('#headline').fill(`Fresh lunch boxes ${tag}`);
  await page.locator('#description').fill('We cook fresh lunch boxes and cater for small events across Selangor, every working day.');
  await page.locator('#svc_name_0').fill('Lunch boxes');
  await page.getByRole('button', { name: t('listing.save'), exact: true }).click();
  await expect(page.getByText(t('listing.saved'))).toBeVisible();
  await page.reload();
  await expect(page.locator('#headline')).toHaveValue(`Fresh lunch boxes ${tag}`);
  await expectNoHorizontalScroll(page);

  // Business details: one primary edit button; the street address is marked private
  await page.goto(orgPath('en', orgId, '/360'));
  await expect(page.getByRole('link', { name: t('uiBiz.details.edit'), exact: true })).toHaveCount(1);
  await expect(page.locator('.biz-dl-row', { hasText: '9 Jalan Rahsia' })).toContainText(t('uiBiz.details.vis.private'));
  await expectNoHorizontalScroll(page);

  // Manage listings: the draft is listed, filters work, and publishing still goes through review
  await page.goto(orgPath('en', orgId, '/listings'));
  const row = page.locator('tr', { hasText: `Kedai ${tag}` });
  await expect(row).toContainText(t('uiBiz.listings.status.draft'));
  await row.getByRole('button', { name: t('uiBiz.listings.submit') }).click();
  await expect(row).toContainText(t('uiBiz.listings.status.in_review'));
  expect((await sql<{ live_status: string }>('select live_status from public.business_listings where org_id = $1', [orgId]))[0]!.live_status).not.toBe('published');
  await page.goto(`${orgPath('en', orgId, '/listings')}?status=published`);
  await expect(main).toContainText(t('uiBiz.listings.filterNone'));
  await page.goto(`${orgPath('en', orgId, '/listings')}?status=in_review`);

  // Withdrawing asks first; Cancel changes nothing
  await row.getByRole('button', { name: t('uiBiz.listings.withdraw') }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: t('uiBiz.listings.cancel'), exact: true }).last().click();
  await expect(dialog).toHaveCount(0);
  await expect(row).toContainText(t('uiBiz.listings.status.in_review'));
  await row.getByRole('button', { name: t('uiBiz.listings.withdraw') }).click();
  await dialog.getByRole('button', { name: t('uiBiz.listings.withdrawYes') }).click();
  await expect(dialog).toHaveCount(0);
  await page.goto(orgPath('en', orgId, '/listings'));
  await expect(row).toContainText(t('uiBiz.listings.status.draft'));
  await expectNoHorizontalScroll(page);

  // Established owner (publication set directly: the review itself is covered by E40): no setup path, and still no invented numbers
  await sql(`update public.business_listings set live_status = 'published', live_version = 1, slug = $2, live_name = $3, live_headline = draft ->> 'headline', published_at = now() where org_id = $1`, [orgId, `kedai-${tag}`, `Kedai ${tag}`]);
  await page.goto('/en');
  await expect(page.locator('[data-checklist=open]')).toHaveCount(0); // established: no open setup list on top
  await expect(main).toContainText(t('uiBiz.home.enquiriesNone'));
  await expect(numbers).toHaveCount(0);
  await expectNoHorizontalScroll(page);
  await sql(`update public.business_listings set live_status = 'unpublished' where org_id = $1`, [orgId]);
});

test('E113 team: removing a member asks first; a manager has no controls over the owner', async ({ page, browser }) => {
  const { owner, orgId } = await createBusinessOwner('e113t');
  const staff = await createUser('e113-staff');
  const manager = await createUser('e113-manager');
  await addMember(orgId, staff.id, 'staff');
  await addMember(orgId, manager.id, 'manager');

  const ctx = await browser.newContext();
  const mp = await ctx.newPage();
  await loginUi(mp, manager, 'en');
  await mp.goto(`/en/orgs/${orgId}/members`);
  const ownerRow = mp.locator('tr', { hasText: owner.name });
  await expect(ownerRow).toContainText(t('uiBiz.team.active'));
  await expect(ownerRow.getByRole('button')).toHaveCount(0);
  await ctx.close();

  await loginUi(page, owner, 'en');
  await page.goto(`/en/orgs/${orgId}/members`);
  const row = page.locator('tr', { hasText: staff.name });
  await row.getByRole('button', { name: t('members.remove'), exact: true }).click();
  const dialog = page.getByRole('dialog');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(await roleOf(orgId, staff.id)).toBe('staff');
  await row.getByRole('button', { name: t('members.remove'), exact: true }).click();
  await dialog.getByRole('button', { name: t('uiBiz.team.removeYes') }).click();
  await expect.poll(() => roleOf(orgId, staff.id)).not.toBe('staff');
  await expectNoHorizontalScroll(page);
});
