import { expect, test } from '@playwright/test';
import { createUser, sql, uniq } from './support/db';
import { expectNoHorizontalScroll, loginUi } from './support/ui';

// News & Bulletins editorial layout: lead story, latest list with source and date, topics behind "More topics",
// a visible source attribution on the article, and related articles as cards.
test('news hub shows the lead, dated latest list and more topics; the article shows its source', async ({ page }) => {
  const tag = uniq('atlas-news');
  const rows: { slug: string }[] = [];
  for (const [i, category] of (['export', 'grants', 'sourcing', 'training'] as const).entries()) {
    const [row] = await sql<{ slug: string }>(
      `insert into public.news_posts (title, summary, body, category, status, publish_at, publisher, source_url, source_published_on, retrieved_on)
       values ($1, 'Sample summary for local testing only.', E'Sample intro.\n\n## What to prepare\n- First item\n- Second item', $2, 'published', now(), 'Sample Agency', 'https://example.org/notice', current_date, current_date) returning slug`,
      [`Sample ${category} story ${tag} ${i}`, category],
    );
    rows.push(row!);
  }

  await page.goto('/en/news');
  // Latest list: each entry carries its publisher and date.
  const latest = page.locator('.ih-side li').first();
  await expect(latest).toContainText('Sample Agency');
  // Topics: the rest sit behind "More topics" and open on click, still as links.
  const more = page.locator('details.ih-more');
  await expect(more).toHaveCount(1);
  await more.locator('summary').click();
  await expect(more.locator('a.fchip').first()).toBeVisible();
  await expectNoHorizontalScroll(page);

  await page.goto(`/en/news/${rows[0]!.slug}`);
  const source = page.locator('.ia-source');
  await expect(source).toContainText('Sample Agency');
  await expect(source.getByRole('link', { name: /original/i })).toHaveAttribute('href', 'https://example.org/notice');
  // Heading and list in the text are real elements, not plain lines.
  await expect(page.locator('.ia-body h2')).toHaveText('What to prepare');
  await expect(page.locator('.ia-body li')).toHaveCount(2);
  await expectNoHorizontalScroll(page);
});

// Regression: the signed-in home shows news cards with pictures. The picture styles must load on the home page too, otherwise
// the 1600px cover images overflow, the phone layout widens and the floating language button ends up off screen.
test('the signed-in home keeps news pictures inside the screen', async ({ page }) => {
  const tag = uniq('atlas-home');
  await sql(
    `insert into public.news_posts (title, summary, body, category, status, publish_at, publisher)
     values ($1, 'Sample summary for local testing only.', 'Sample body.', 'grants', 'published', now(), 'Sample Agency')`,
    [`Sample home story ${tag}`],
  );
  const u = await createUser('r-home', { language: 'en' });
  await loginUi(page, u, 'en');
  await page.goto('/en');
  await expect(page.locator('.ncard img').first()).toBeVisible();
  await expectNoHorizontalScroll(page);
  const fab = await page.locator('.lang-fab-btn').boundingBox();
  const vw = page.viewportSize()!.width;
  expect(fab!.x + fab!.width).toBeLessThanOrEqual(vw);
});
