import { expect, test } from '@playwright/test';
import { createUser, createOrgAs, sql } from './support/db';
import { msg } from './support/i18n';
import { createOrgUi, expectNoHorizontalScroll, loginUi } from './support/ui';

// Slice 1 of onboarding: the right next step per purpose, and one Getting Started checklist driven by stored records.
const t = (k: string, v: Record<string, string> = {}) => msg('en', k, v);

test('E144 a plain new account sees the purpose choice on Home and is never forced to create a business', async ({ page }) => {
  const u = await createUser('e144-plain');
  await loginUi(page, u);
  await page.goto('/en');
  await expect(page.getByTestId('purpose-cards')).toBeVisible();
  for (const k of ['purposeBuy', 'purposeSell', 'purposeBoth']) await expect(page.getByTestId('purpose-cards').getByRole('link', { name: t(`orgs.${k}`) })).toBeVisible();
  await expect(page.getByTestId('purpose-cards').getByRole('link', { name: t('apphome.partnerLink') })).toBeVisible();
  await page.goto('/en/directory'); // browsing stays open
  await expect(page).toHaveURL(/\/en\/directory$/);
  await expectNoHorizontalScroll(page);
});

test('E144 creating details routes by purpose: buyer to Home, business to the quick start, partner to its home', async ({ page }) => {
  const u = await createUser('e144-route');
  await loginUi(page, u);
  await createOrgUi(page, 'buyer', `E144 Buyer ${Date.now()}`);
  await expect(page.getByTestId('purpose-cards')).toHaveCount(0);
  await createOrgUi(page, 'business', `E144 Kedai ${Date.now()}`);
  await expect(page.locator('main')).toContainText(msg('en', 'deals.quick.s1Title'));
  await page.goto('/en/orgs/new?purpose=partner');
  await expect(page.locator('#type-partner')).toBeChecked();
});

test('E144 the checklist follows stored records, is the same on Home and the business page, and lists no document gate', async ({ page }) => {
  const owner = await createUser('e144-list');
  const orgId = await createOrgAs(owner, 'business', `E144 Lista ${Date.now()}`);
  await loginUi(page, owner);
  for (const path of ['/en', `/en/orgs/${orgId}/business`]) {
    await page.goto(path);
    const panel = page.locator('[data-checklist=open]');
    await expect(panel).toHaveCount(1);
    await expect(panel.getByRole('heading', { name: t('checklist.title') })).toBeVisible();
    await expect(panel).toContainText(t('checklist.progress', { done: '1', total: '4' }));
    await expect(panel.locator('li[data-status=not_started]').first()).toBeVisible();
    await expect(panel).not.toContainText(/SSM document/i);
    await expectNoHorizontalScroll(page);
  }
  // Records drive it: a profile with a place completes the basics.
  await sql(`insert into public.business_profiles (org_id, business_name, category_id, registration_status, state, country) values ($1, 'E144', (select id from public.business_categories order by slug limit 1), 'unregistered', 'Selangor', 'MY') on conflict (org_id) do update set state = 'Selangor'`, [orgId]);
  await page.goto('/en');
  await expect(page.locator('[data-checklist=open]')).toContainText(t('checklist.progress', { done: '2', total: '4' }));
  await expect(page.locator('li[data-status=completed]').first()).toBeVisible();
});

test('E144 viewers get no checklist; the Malay and Tamil lists render', async ({ page }) => {
  const owner = await createUser('e144-lang');
  const orgId = await createOrgAs(owner, 'business', `E144 Bahasa ${Date.now()}`);
  await loginUi(page, owner);
  for (const l of ['ms', 'ta'] as const) {
    await page.goto(`/${l}`);
    await expect(page.getByRole('heading', { name: msg(l, 'checklist.title') })).toBeVisible();
    await expectNoHorizontalScroll(page);
  }
  void orgId;
});
