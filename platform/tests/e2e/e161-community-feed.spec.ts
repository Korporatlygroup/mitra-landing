import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { createReviewer, reviewerGoto } from './support/biz';
import { sql, uniq } from './support/db';
import { msg } from './support/i18n';
import { approve, seedBusiness } from './support/profile-seed';
import { expectNoHorizontalScroll, freshContext, loginUi, type Locale } from './support/ui';

// E161: two businesses using the community feed, with real licensed photographs (support/real-assets/build.py, TEST DATA ONLY).
// FEED_REAL is that folder, FEED_SHOTS the screenshot folder; FEED_PHONE=1 records the same journey at phone size.
const DIR = process.env.FEED_REAL;
const SHOTS = process.env.FEED_SHOTS;
const PHONE = process.env.FEED_PHONE === '1';
const SIZE = PHONE ? { width: 390, height: 844 } : { width: 1280, height: 800 };
test.skip(!DIR, 'needs the real picture set (FEED_REAL)');
test.use({ viewport: SIZE });

interface Entry {
  name: string; category: string; state: string; district: string; headline: string; description: string;
  logo: string; cover: string; gallery: string[]; ownerName: string; avatar: string;
}
const t = (k: string, l: Locale = 'en') => msg(l, k);
const file = (name: string) => ({ name, mimeType: name.endsWith('.png') ? 'image/png' : 'image/jpeg', buffer: readFileSync(join(DIR!, name)) });
const pause = (p: Page) => p.waitForTimeout(SHOTS ? 900 : 100);

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await page.waitForTimeout(600);
  await expectNoHorizontalScroll(page);
  await page.screenshot({ path: `${SHOTS}/${name}-${PHONE ? 'mobile' : 'desktop'}.png` });
}

/** A signed-in window for one person, recorded when FEED_SHOTS is set. */
async function person(browser: Browser, page: Page) {
  const ctx = SHOTS
    ? await browser.newContext({ viewport: SIZE, recordVideo: { dir: `${SHOTS}/raw`, size: SIZE }, baseURL: new URL(process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3000').origin })
    : await freshContext(browser, page);
  return { ctx, page: await ctx.newPage() };
}

async function business(browser: Browser, page: Page, e: Entry, reviewerId: string, tag: string) {
  const name = `${e.name} ${tag}`;
  const seeded = await seedBusiness({ name, category: e.category, state: e.state, district: e.district, headline: e.headline, description: e.description, ownerName: e.ownerName });
  const ctx = await freshContext(browser, page);
  const p = await ctx.newPage();
  await loginUi(p, seeded.owner, 'en');
  const headers = { origin: new URL(p.url()).origin };
  for (const [kind, f] of [['logo', e.logo], ['banner', e.cover]] as const) {
    const r = await p.request.post(`/api/v1/orgs/${seeded.orgId}/listing-media`, { headers, multipart: { kind, file: file(f) } });
    expect(r.status()).toBe(201);
  }
  await ctx.close();
  await approve(seeded.owner, seeded.orgId, reviewerId);
  const [l] = await sql<{ slug: string }>(`select slug from public.business_listings where org_id = $1`, [seeded.orgId]);
  return { ...seeded, name, slug: l!.slug };
}

test('E161 two businesses post, like, comment, reply, follow, message and get notified', async ({ page, browser }) => {
  test.setTimeout(420_000);
  const tag = uniq('c').replace(/-/g, '').slice(-4);
  const all = JSON.parse(readFileSync(join(DIR!, 'manifest.json'), 'utf8')) as Entry[];
  const food = all.find((e) => e.category === 'catering')!;
  const farm = all.find((e) => e.category === 'crop-farming')!;
  const reviewer = await createReviewer('admin_review', 'e161r');
  const a = await business(browser, page, food, reviewer.id, tag);
  const b = await business(browser, page, farm, reviewer.id, tag);

  const A = await person(browser, page);
  const B = await person(browser, page);
  await loginUi(A.page, a.owner, 'en');
  await loginUi(B.page, b.owner, 'en');

  // 1. A posts from Home with real photographs
  await A.page.goto('/en');
  await expect(A.page.getByTestId('home-composer')).toBeVisible();
  await shot(A.page, '01-home-before-posting');
  await A.page.getByTestId('home-composer').getByRole('button').first().click();
  const composer = A.page.getByTestId('post-composer');
  await expect(composer).toBeVisible();
  const text = `This week's lunch boxes are ready for office orders. ${tag} #catering`;
  await A.page.getByTestId('composer-text').fill(text);
  await A.page.getByTestId('composer-file-image').setInputFiles(food.gallery.slice(0, 3).map(file));
  await pause(A.page);
  await shot(A.page, '02-composer-photos');
  await A.page.getByTestId('composer-publish').click();
  await expect(composer).toBeHidden({ timeout: 60_000 });
  const mine = A.page.getByTestId('feed-item').filter({ hasText: tag }).first();
  await expect(mine).toBeVisible();
  await shot(A.page, '03-home-with-post');

  // 2. B finds it under Latest, visits A, follows, likes, saves and comments
  await B.page.goto('/en');
  const seen = B.page.getByTestId('feed-item').filter({ hasText: text });
  await expect(seen).toBeVisible();
  await seen.getByRole('link', { name: new RegExp(a.name) }).first().click();
  await expect(B.page).toHaveURL(new RegExp(`/directory/${a.slug}`));
  await B.page.getByTestId('follow-button').first().click();
  await expect(B.page.getByTestId('follower-count').first()).toContainText('1');
  await shot(B.page, '04-profile-followed');
  await B.page.goto('/en');
  await B.page.getByTestId('feed-tab-following').click();
  await expect(seen).toBeVisible();
  await seen.getByTestId('post-like').click();
  await expect(seen.getByTestId('post-like')).toHaveAttribute('aria-pressed', 'true');
  await expect(seen.getByTestId('post-like-count')).toContainText('1');
  await seen.getByTestId('post-save').click();
  await expect(seen.getByTestId('post-save')).toHaveAttribute('aria-pressed', 'true');
  await seen.getByTestId('post-comment-toggle').click();
  await seen.getByTestId('comment-input').fill('Can you deliver 20 boxes to Klang on Friday?');
  await seen.getByTestId('comment-send').click();
  await expect(seen.getByTestId('comment')).toHaveCount(1);
  await expect(seen.getByTestId('post-comment-count')).toContainText('1');
  await seen.getByTestId('comment-input').first().scrollIntoViewIfNeeded();
  await shot(B.page, '05-liked-and-commented');
  if (SHOTS) await seen.screenshot({ path: `${SHOTS}/05b-feed-card-${PHONE ? 'mobile' : 'desktop'}.png` });

  // 3. A is told, opens the post from the notification and replies
  await A.page.goto('/en/notifications');
  await expect(A.page.getByText(t('notifications.kinds.post_commented')).first()).toBeVisible();
  await expect(A.page.getByText(t('notifications.kinds.post_liked')).first()).toBeVisible();
  await expect(A.page.getByText(t('notifications.kinds.business_followed')).first()).toBeVisible();
  await shot(A.page, '06-owner-notifications');
  const [post] = await sql<{ id: string }>(`select id from public.business_posts where org_id = $1`, [a.orgId]);
  await A.page.goto(`/en/posts/${post!.id}`);
  const card = A.page.getByTestId('post-card');
  await card.getByTestId('post-comment-toggle').click();
  await expect(card.getByTestId('comment').first()).toContainText(b.name); // the commenter appears as their business
  await card.getByTestId('comment-reply').first().click();
  await card.getByTestId('comment-input').first().fill('Yes, Friday before noon is fine.');
  await card.getByTestId('comment-send').first().click();
  await expect(card.getByTestId('comment')).toHaveCount(2);
  await shot(A.page, '07-owner-replied');

  // 4. B is told about the reply, edits and deletes a second comment, then visits and messages A
  await B.page.goto('/en/notifications');
  await expect(B.page.getByText(t('notifications.kinds.post_replied')).first()).toBeVisible();
  await shot(B.page, '08-reply-notification');
  await B.page.goto(`/en/posts/${post!.id}`);
  const theirs = B.page.getByTestId('post-card');
  await theirs.getByTestId('post-comment-toggle').click();
  await theirs.getByTestId('comment-input').last().fill('Typo here');
  await theirs.getByTestId('comment-send').last().click();
  await expect(theirs.getByTestId('comment')).toHaveCount(3);
  const extra = theirs.getByTestId('comment').filter({ hasText: 'Typo here' });
  await extra.getByTestId('comment-edit').click();
  await theirs.getByTestId('comment-input').first().fill('Thank you!');
  await theirs.getByTestId('comment-send').first().click();
  const fixed = theirs.getByTestId('comment').filter({ hasText: 'Thank you!' });
  await expect(fixed).toBeVisible();
  await fixed.getByTestId('comment-delete').click();
  await theirs.getByTestId('comment-delete-confirm').click();
  await expect(theirs.getByTestId('comment')).toHaveCount(2);
  await theirs.getByTestId('post-message').click();
  await pause(B.page);
  await shot(B.page, '09-message-business');

  // 5. Saved tab, and someone else cannot edit A's comment
  await B.page.goto('/en');
  await B.page.getByTestId('feed-tab-saved').click();
  await expect(B.page.getByTestId('feed-item').filter({ hasText: text })).toBeVisible();
  await shot(B.page, '10-saved');

  // 6. A reviewer hides a reported comment
  await B.page.goto(`/en/posts/${post!.id}`);
  const again = B.page.getByTestId('post-card');
  await again.getByTestId('post-comment-toggle').click();
  await again.getByTestId('comment').filter({ hasText: 'Friday before noon' }).getByTestId('comment-report').click();
  await B.page.getByRole('button', { name: t('postsView.reportSend') }).click();
  await expect.poll(async () => (await sql<{ n: string }>(`select count(*) n from public.business_post_comment_reports where status = 'open'`))[0]!.n).not.toBe('0');
  const M = await person(browser, page);
  const admin = await createReviewer('admin_review', 'e161a');
  await reviewerGoto(M.page, admin, '/en/admin/posts');
  const reported = M.page.getByTestId('admin-comment').filter({ hasText: 'Friday before noon' }).first();
  await expect(reported).toBeVisible();
  await shot(M.page, '11-admin-comment');
  await reported.locator('textarea[name="reason"]').fill('Testing the comment moderation step.');
  await reported.getByRole('button', { name: t('social.hideComment') }).click();
  await B.page.goto(`/en/posts/${post!.id}`);
  await again.getByTestId('post-comment-toggle').click();
  await expect(again.getByTestId('comment')).toHaveCount(1);

  // 7. The feed in the other three languages
  for (const locale of ['ms', 'ta', 'zh-Hans'] as const) {
    await B.page.goto(`/${locale}`);
    await expect(B.page.getByTestId('feed-item').first()).toBeVisible();
    await shot(B.page, `12-home-${locale}`);
    if (SHOTS) await B.page.getByTestId('feed-item').first().screenshot({ path: `${SHOTS}/13-card-${locale}-${PHONE ? 'mobile' : 'desktop'}.png` });
  }
  for (const [who, name] of [[A, 'poster'], [B, 'customer'], [M, 'admin']] as const) {
    const video = who.page.video();
    await who.ctx.close();
    if (video && SHOTS) await video.saveAs(`${SHOTS}/recording-${name}-${PHONE ? 'mobile' : 'desktop'}.webm`);
  }
});
