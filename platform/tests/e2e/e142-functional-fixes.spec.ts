import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { createBusinessOwner } from './support/biz';
import { createOrgAs, createUser, sql, uniq } from './support/db';
import { msg } from './support/i18n';
import { loginUi } from './support/ui';

// E142: browser regression tests for the functional findings of the 14 December audit. FUN-003 is covered by every quotation journey
// (support/deals-ui acceptQuotation) and by the check in E100.
const t = (key: string) => msg('en', key);
const pageErrors = (page: Page) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
};

async function buyer(prefix: string) {
  const user = await createUser(prefix);
  await createOrgAs(user, 'buyer', `Synthetic ${uniq(prefix)}`);
  return user;
}

test('E142 FUN-002/004: the ?new=1 form opens without a hydration error and saving says what happened', async ({ page }) => {
  const { owner, orgId } = await createBusinessOwner('e142p');
  await loginUi(page, owner);
  const errors = pageErrors(page);
  await page.goto(`/en/orgs/${orgId}/business/products?new=1`);
  const drawer = page.getByRole('dialog', { name: t('biz2.products.drawerAdd') });
  await expect(drawer).toBeVisible();
  await page.waitForLoadState('networkidle');
  await drawer.locator('#pf-name').fill('Synthetic lunch box');
  const group = drawer.locator('select[name=categoryGroup], #pf-group');
  if (await group.count()) await group.first().selectOption({ index: 1 });
  await drawer.locator('#pf-cat').selectOption({ index: 1 });
  await drawer.locator('#pf-price').fill('12.00');
  await drawer.getByRole('button', { name: t('biz2.products.saveDraft') }).click();
  await expect(drawer).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: t('biz2.products.saved') })).toBeVisible();
  expect(errors).toEqual([]);
});

test('E142 FUN-004/005: "Ask for a quote" opens from ?ask=1 cleanly and refuses a past date', async ({ page }) => {
  const tag = uniq('e142q').toLowerCase();
  const { orgId } = await createBusinessOwner(tag);
  const [cat] = await sql<{ id: string }>(`select id from public.business_categories order by sort limit 1`);
  await sql(`insert into public.business_profiles (org_id, business_name, category_id, state) values ($1, $2, $3, 'Selangor')`, [orgId, `Kedai ${tag}`, cat!.id]);
  await sql(
    `insert into public.business_listings (org_id, slug, live_status, live_name, live_category_id, live_state, live_headline, live_description, draft, published_at, live_version)
     values ($1, $2, 'published', $3, $4, 'Selangor', 'Headline', 'Description', '{}'::jsonb, now(), 1)`,
    [orgId, tag, `Kedai ${tag}`, cat!.id],
  );
  try {
    await loginUi(page, await buyer('e142qb'));
    const errors = pageErrors(page);
    await page.goto(`/en/directory/${tag}?ask=1`);
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await page.waitForLoadState('networkidle');
    await dialog.locator('#enq-topic').fill('Lunch boxes for an event');
    await dialog.locator('#enq-details').fill('Forty lunch boxes, vegetarian.');
    const by = dialog.locator('#enq-by');
    await expect(by).toHaveAttribute('min', /^\d{4}-\d{2}-\d{2}$/);
    // The server refuses too, when the browser's own limit is out of the way.
    await by.evaluate((el) => el.removeAttribute('min'));
    await by.fill('2020-01-01');
    await dialog.getByRole('button', { name: t('dir2.send') }).click();
    await expect(dialog.getByRole('alert')).toContainText(t('errors.invalid_date'));
    await expect(dialog.locator('#enq-topic')).toHaveValue('Lunch boxes for an event');
    expect((await sql<{ n: number }>(`select count(*)::int n from public.enquiries where seller_org_id = $1`, [orgId]))[0]!.n).toBe(0);
    expect(errors).toEqual([]);
  } finally {
    await sql(`update public.business_listings set live_status = 'unpublished' where org_id = $1`, [orgId]);
  }
});

test('E142 FUN-006: the request wizard asks for the state on its own step', async ({ page }) => {
  await loginUi(page, await buyer('e142w'));
  await page.goto('/en/requests/new?step=1');
  await page.waitForLoadState('networkidle');
  await page.locator('#title').fill(`Synthetic request ${randomUUID().slice(0, 8)}`);
  await page.locator('main select').filter({ has: page.locator('option[value=other]') }).selectOption({ index: 1 });
  await page.getByRole('button', { name: t('ob.next'), exact: true }).click();
  await expect(page).toHaveURL(/step=2&/);
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: t('ob.next'), exact: true }).click();
  await expect(page.locator('main').getByRole('alert')).toContainText(t('errors.state_required'));
  await expect(page).toHaveURL(/step=2&/);
  await page.locator('#target_state').selectOption('Selangor');
  await page.getByRole('button', { name: t('ob.next'), exact: true }).click();
  await expect(page).toHaveURL(/step=3&/);
});

test('E142 FUN-001: a sourcing request with no partner keeps everything that was typed', async ({ page }) => {
  await loginUi(page, await buyer('e142s'));
  await page.goto('/en/sourcing/new');
  await page.waitForLoadState('networkidle');
  await page.locator('#product-0').fill('Brass lamps');
  await page.locator('#unit-0').fill('piece');
  await page.locator('#category-0').selectOption({ index: 1 });
  const category = await page.locator('#category-0').inputValue();
  await page.locator('#p6-state').selectOption('Selangor');
  await page.locator('#p6-city').fill('Klang');
  await page.locator('#p6-date').fill(new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10));
  const date = await page.locator('#p6-date').inputValue();
  await page.locator('#p6-note').fill('Please pack well.');
  await page.getByRole('button', { name: t('p6.send'), exact: true }).click();
  await expect(page.locator('main').getByRole('alert')).toContainText(t('errors.partner_required'));
  await expect(page.locator('#category-0')).toHaveValue(category);
  await expect(page.locator('#p6-state')).toHaveValue('Selangor');
  await expect(page.locator('#p6-city')).toHaveValue('Klang');
  await expect(page.locator('#p6-date')).toHaveValue(date);
  await expect(page.locator('#p6-note')).toHaveValue('Please pack well.');
});

test('E142 FUN-011: a used or unknown invitation shows no hydration error', async ({ page }) => {
  await loginUi(page, await buyer('e142i'));
  const errors = pageErrors(page);
  for (const path of [`/en/invite/${'0'.repeat(64)}`, `/en/invite/partner/${'0'.repeat(64)}`]) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('button', { name: t('invite.signOut') })).toBeVisible();
  }
  expect(errors).toEqual([]);
});
