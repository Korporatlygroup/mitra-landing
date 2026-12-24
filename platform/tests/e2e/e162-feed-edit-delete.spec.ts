import { expect, test } from '@playwright/test';
import { createReviewer } from './support/biz';
import { sql, uniq } from './support/db';
import { msg } from './support/i18n';
import { approve, seedBusiness } from './support/profile-seed';
import { expectNoHorizontalScroll, freshContext, loginUi } from './support/ui';

// E162: an owner edits and deletes their own post on Home; another business sees neither button.
const SHOTS = process.env.FEED_SHOTS;
const t = (k: string) => msg('en', k);

test('E162 edit and delete a post from the Home feed', async ({ page, browser }, info) => {
  test.setTimeout(120_000);
  const tag = uniq('fe').replace(/-/g, '').slice(-6);
  const seed = (name: string) =>
    seedBusiness({ name: `${name} ${tag}`, category: 'retail-shop', state: 'Selangor', district: 'Klang', headline: 'Goods for every day', description: 'Sample business for local testing.' });
  const a = await seed('Kedai Edit');
  const b = await seed('Kedai Lain');
  const reviewer = await createReviewer('admin_review', 'e162r');
  await approve(a.owner, a.orgId, reviewer.id);
  await approve(b.owner, b.orgId, reviewer.id);

  await loginUi(page, a.owner, 'en');
  await page.goto('/en');
  const composer = page.getByTestId('post-composer');
  await page.getByTestId('home-composer-open').click();
  await page.getByTestId('composer-text').fill(`First words ${tag}`);
  await page.getByTestId('composer-publish').click();
  await expect(composer).toBeHidden({ timeout: 30_000 });
  const mine = page.getByTestId('feed-item').filter({ hasText: tag });
  await expect(mine.getByTestId('feed-own')).toBeVisible();
  await expectNoHorizontalScroll(page);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/own-post-${info.project.name}.png` });

  // another business reads it but cannot change it
  const other = await (await freshContext(browser, page)).newPage();
  await loginUi(other, b.owner, 'en');
  await other.goto('/en');
  const seen = other.getByTestId('feed-item').filter({ hasText: tag });
  await expect(seen).toBeVisible();
  await expect(seen.getByTestId('feed-own')).toHaveCount(0);

  // edit
  await mine.getByTestId('feed-edit').click();
  await expect(composer).toBeVisible();
  await expect(page.getByTestId('composer-text')).toHaveValue(`First words ${tag}`);
  await page.getByTestId('composer-text').fill(`Better words ${tag}`);
  await composer.getByRole('button', { name: t('posts.composer.saveChanges') }).click();
  await expect(composer).toBeHidden({ timeout: 30_000 });
  await expect(mine).toContainText(`Better words ${tag}`);

  // delete asks first; Cancel keeps the post
  const del = mine.getByRole('button', { name: t('posts.actions.remove'), exact: true });
  await del.click();
  const ask = page.getByRole('dialog');
  await expect(ask).toContainText(t('posts.removeTitle'));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/delete-question-${info.project.name}.png` });
  await ask.locator('form').getByRole('button', { name: t('posts.cancel') }).click();
  await expect(mine).toBeVisible();
  await del.click();
  await ask.getByRole('button', { name: t('posts.removeYes') }).click();
  await expect(mine).toHaveCount(0);
  await expect(page.getByText(t('posts.done.remove'))).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('home-composer')).toBeVisible();
  await expect(mine).toHaveCount(0);
  const rows = await sql(`select status from public.business_posts where org_id = $1`, [a.orgId]);
  expect(JSON.stringify(rows)).toContain('removed');
});
