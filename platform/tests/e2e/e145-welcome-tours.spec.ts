import { expect, test, type Page } from '@playwright/test';
import { createOrgAs, createUser, sql } from './support/db';
import { msg } from './support/i18n';
import { BASE_URL } from './support/env';
import { loginUi } from './support/ui';

// Welcome dialog (once) and product tours. Guidance is opt-in for the browser tests (GUIDES_ENABLED=optin + cookie).
const t = (k: string) => msg('en', k);
const optIn = (page: Page) => page.context().addCookies([{ name: 'inok_guides', value: 'on', url: BASE_URL }]);
const rows = (email: string, key: string) => sql<{ status: string }>(`select g.status from public.guide_progress g join auth.users u on u.id = g.user_id where u.email = $1 and g.guide_key = $2`, [email, key]);

test('E145 the welcome dialog appears once; "Explore on my own" closes it and it is remembered', async ({ page }) => {
  const u = await createUser('e145-w');
  await optIn(page);
  await loginUi(page, u);
  await page.goto('/en');
  const dlg = page.getByRole('dialog', { name: t('guide.welcome.title') });
  await expect(dlg).toBeVisible();
  await dlg.getByRole('button', { name: t('guide.welcome.explore') }).click();
  await expect(dlg).toHaveCount(0);
  await expect.poll(async () => (await rows(u.email, 'welcome'))[0]?.status).toBe('dismissed');
  await page.goto('/en');
  await page.goto('/en/directory');
  await page.goto('/en');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('E145 Escape closes the welcome dialog, and nothing shows on other pages', async ({ page }) => {
  const u = await createUser('e145-esc');
  await optIn(page);
  await loginUi(page, u);
  await page.goto('/en/directory');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goto('/en');
  await expect(page.getByRole('dialog', { name: t('guide.welcome.title') })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('E145 owner tour: crosses pages, Back and Next work, Skip closes it and is remembered', async ({ page }) => {
  const owner = await createUser('e145-own');
  const orgId = await createOrgAs(owner, 'business', `E145 Kedai ${Date.now()}`);
  await sql(`insert into public.guide_progress (user_id, guide_key, version, status) select id, 'welcome', 1, 'dismissed' from auth.users where email = $1`, [owner.email]);
  await optIn(page);
  await loginUi(page, owner);
  await page.goto('/en');
  await page.getByRole('button', { name: t('guide.btn.restart') }).click();
  const pop = page.locator('.driver-popover');
  await expect(pop).toContainText(t('guide.step.checklist.title'));
  await expect(pop).toContainText(msg('en', 'guide.btn.progress').replace('{current}', '1').replace('{total}', '7'));
  await pop.getByRole('button', { name: t('guide.btn.next') }).click();
  await expect(page).toHaveURL(new RegExp(`/en/orgs/${orgId}/business/quickstart`));
  await expect(page.locator('.driver-popover')).toContainText(t('guide.step.quick.title'));
  await page.locator('.driver-popover').getByRole('button', { name: t('guide.btn.prev') }).click();
  await expect(page).toHaveURL(/\/en$/);
  await expect(page.locator('.driver-popover')).toContainText(t('guide.step.checklist.title'));
  const box = await page.locator('.driver-popover').boundingBox();
  const vw = await page.evaluate(() => window.innerWidth);
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(vw + 1);
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('.driver-popover')).toHaveCount(0);
  await expect.poll(async () => (await rows(owner.email, 'owner-start'))[0]?.status).toBe('skipped');
});

test('E145 the tour can run to the end and is then marked completed', async ({ page }) => {
  const owner = await createUser('e145-fin');
  await createOrgAs(owner, 'business', `E145 Fin ${Date.now()}`);
  await sql(`insert into public.guide_progress (user_id, guide_key, version, status) select id, 'welcome', 1, 'dismissed' from auth.users where email = $1`, [owner.email]);
  await optIn(page);
  await loginUi(page, owner);
  await page.goto('/en');
  await page.getByRole('button', { name: t('guide.btn.restart') }).click();
  for (let i = 0; i < 12; i++) {
    const pop = page.locator('.driver-popover');
    await expect(pop).toBeVisible();
    if (await pop.getByText(t('guide.step.finish.title')).count()) {
      await pop.getByRole('button', { name: t('guide.btn.done') }).click();
      break;
    }
    await pop.getByRole('button', { name: t('guide.btn.next') }).click();
  }
  await expect(page.locator('.driver-popover')).toHaveCount(0);
  await expect.poll(async () => (await rows(owner.email, 'owner-start'))[0]?.status).toBe('completed');
});

test('E145 without the opt-in cookie nothing shows (the production default is on, tests are off)', async ({ page }) => {
  const u = await createUser('e145-off');
  await loginUi(page, u);
  await page.goto('/en');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
