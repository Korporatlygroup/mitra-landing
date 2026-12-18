import { expect, test } from '@playwright/test';
import { sql, uniq } from './support/db';
import { expectNoHorizontalScroll } from './support/ui';

// An article without a picture of its own shows the original INOK illustration for its category (public/news-art).
test('articles without a cover show the category illustration, which loads, keeps its ratio and has no horizontal scroll', async ({ page }) => {
  const tag = uniq('r-news');
  const cats = ['grants', 'trade_fairs', 'training'];
  const slugs: string[] = [];
  for (const category of cats) {
    const [row] = await sql<{ slug: string }>(
      `insert into public.news_posts (title, summary, body, category, status, publish_at) values ($1, 'Sample article for local testing only.', 'Sample text for local testing. Not a real programme or event.', $2, 'published', now()) returning slug`,
      [`Sample ${category} article ${tag}`, category],
    );
    slugs.push(row!.slug);
  }

  await page.goto('/en/news');
  for (const category of cats) {
    const img = page.locator(`img[src="/news-art/${category}.svg"]`).first();
    await expect(img).toBeAttached();
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
    // Decorative: the headline carries the meaning.
    await expect(img).toHaveAttribute('alt', '');
  }
  await expectNoHorizontalScroll(page);

  await page.goto(`/en/news/${slugs[0]}`);
  const lead = page.locator('.icover img').first();
  await expect(lead).toHaveAttribute('src', '/news-art/grants.svg');
  const box = await lead.boundingBox();
  expect(box && Math.abs(box.width / box.height - 16 / 9) < 0.05).toBe(true);
  await expectNoHorizontalScroll(page);
  // Structured data and canonical stay in place.
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(1);
  expect(await page.locator('script[type="application/ld+json"]').count()).toBeGreaterThan(0);
});
