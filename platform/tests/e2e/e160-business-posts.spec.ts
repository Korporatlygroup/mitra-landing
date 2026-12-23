import { expect, test, type Page } from '@playwright/test';
import { createReviewer, orgPath, reviewerGoto } from './support/biz';
import { createUser, sql, uniq } from './support/db';
import { approve, seedBusiness } from './support/profile-seed';
import { msg } from './support/i18n';
import { logoPng, photoPng } from './support/synthetic-images';
import { expectNoHorizontalScroll, freshContext, loginUi } from './support/ui';

// E160: business posts as an owner uses them: text, photos, document and video; publish, pin, edit, remove; visitors and strangers.
// With POST_SHOTS=<folder> it also writes screenshots and video recordings at desktop and phone size.
const SHOTS = process.env.POST_SHOTS;
const t = (k: string) => msg('en', k);
// POST_MOBILE=1 records the same journey at phone size.
const PHONE = process.env.POST_MOBILE === '1';
const SIZE = PHONE ? { width: 390, height: 844 } : { width: 1280, height: 800 };
test.use({ video: SHOTS || PHONE ? { mode: 'on', size: SIZE } : 'off', viewport: SIZE });

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');

async function shot(page: Page, name: string, wide = true) {
  if (!SHOTS || PHONE) return;
  if (wide) await page.screenshot({ path: `${SHOTS}/${name}-desktop.png`, fullPage: false });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  await expectNoHorizontalScroll(page);
  await page.screenshot({ path: `${SHOTS}/${name}-mobile.png`, fullPage: false });
  await page.setViewportSize({ width: 1280, height: 800 });
}

/** A short real video, made by the browser itself. */
const makeVideo = async (page: Page) =>
  Buffer.from(
    await page.evaluate(async () => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 360 });
      const g = canvas.getContext('2d')!;
      const rec = new MediaRecorder(canvas.captureStream(25), { mimeType: 'video/webm' });
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.start();
      for (let i = 0; i < 60; i++) {
        g.fillStyle = '#8a1c3c';
        g.fillRect(0, 0, 640, 360);
        g.fillStyle = '#f5b041';
        g.fillRect(i * 9, 140, 80, 80);
        g.fillStyle = '#fff';
        g.font = '32px sans-serif';
        g.fillText('Sample video', 220, 60);
        await new Promise((r) => setTimeout(r, 40));
      }
      await new Promise((r) => { rec.onstop = r; rec.stop(); });
      return Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()));
    }),
  );

test('E160 an owner posts text, photos, a document and a video; visitors see them; others cannot change them', async ({ page, browser }) => {
  test.setTimeout(300_000);
  const tag = uniq('p').replace(/-/g, '').slice(-6);
  const { owner, orgId } = await seedBusiness({
    name: `Kedai Sinar ${tag}`, category: 'retail-shop', state: 'Selangor', district: 'Klang',
    headline: 'Handmade goods for every day', description: 'Sample business for local testing: small batches, made with care.',
  });
  const reviewer = await createReviewer('admin_review', 'e160r');
  await approve(owner, orgId, reviewer.id);

  await loginUi(page, owner, 'en');
  const up = await page.request.post(`/api/v1/orgs/${orgId}/listing-media`, {
    headers: { origin: new URL(page.url()).origin },
    multipart: { kind: 'logo', file: { name: 'logo.png', mimeType: 'image/png', buffer: logoPng([138, 28, 60], [245, 176, 65]) } },
  });
  expect(up.status()).toBe(201);

  // the Create menu opens the composer
  await page.goto(orgPath('en', orgId, '/posts'));
  await shot(page, '01-my-posts-empty');
  const composer = page.getByTestId('post-composer');
  const open = async () => {
    await page.getByTestId('post-create').first().click();
    await expect(composer).toBeVisible();
  };
  const publish = async () => {
    await page.getByTestId('composer-publish').click();
    await expect(composer).toBeHidden({ timeout: 60_000 });
  };

  // 1. text only, with a hashtag
  await open();
  await page.getByTestId('composer-text').fill('We are open this Saturday from 9am. Come say hello! #weekend');
  await shot(page, '02-composer-text');
  await publish();

  // 2. several photographs with a caption, and a link
  await open();
  await page.getByTestId('composer-text').fill('New batch just arrived. #handmade');
  await page.getByTestId('composer-file-image').setInputFiles(
    [[138, 28, 60], [36, 90, 120], [60, 120, 70]].map((c, i) => ({ name: `photo${i + 1}.png`, mimeType: 'image/png', buffer: photoPng(c, [245, 200, 120], [40, 30, 30]) })),
  );
  await page.getByTestId('composer-caption').first().fill('Fresh from the workshop');
  await page.getByTestId('composer-add-link').click();
  await page.getByTestId('composer-link').fill('example.com.my/new');
  await shot(page, '03-composer-photos');
  await publish();

  // 3. a document
  await open();
  await page.getByTestId('composer-text').fill('Our price list is attached.');
  await page.getByTestId('composer-file-document').setInputFiles({ name: 'price-list.pdf', mimeType: 'application/pdf', buffer: PDF });
  await publish();
  // A document is public only once the virus scan has passed it; the local stack has no scanner, so record that pass here.
  await expect.poll(async () => (await sql(`select 1 from public.business_post_media where org_id = $1 and kind = 'document'`, [orgId])).length).toBe(1);
  await sql(`update public.business_post_media set scan_status = 'clean' where org_id = $1 and kind = 'document'`, [orgId]);

  // 4. a video, with no text at all
  await open();
  await page.getByTestId('composer-file-video').setInputFiles({ name: 'tour.webm', mimeType: 'video/webm', buffer: await makeVideo(page) });
  await expect(page.getByTestId('composer-item')).toHaveCount(1);
  await shot(page, '04-composer-video');
  await publish();

  const rows = page.getByTestId('post-row');
  await expect(rows).toHaveCount(4);
  await shot(page, '05-my-posts');

  // a visitor sees all four, newest first, with the files working
  const visitorCtx = await freshContext(browser, page);
  const v = await visitorCtx.newPage();
  const [slug] = (await page.evaluate(() => Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href*="/directory/"]')).map((a) => a.href.split('/directory/')[1]!))).filter(Boolean);
  const publicUrl = slug ? `/en/directory/${slug}` : null;
  const [listing] = await sql<{ slug: string }>('select slug from public.business_listings where org_id = $1', [orgId]);
  await v.goto(publicUrl ?? `/en/directory/${listing!.slug}`);
  const cards = v.getByTestId('post-card');
  await expect(v.getByTestId('business-updates')).toBeVisible();
  await expect(cards).toHaveCount(4);
  await v.getByTestId('business-updates').scrollIntoViewIfNeeded();
  await expect(v.getByTestId('post-video')).toBeVisible();
  await expect.poll(() => v.getByTestId('post-video').evaluate((el: HTMLVideoElement) => el.readyState)).toBeGreaterThan(0);
  await shot(v, '06-public-updates');
  const images = v.getByTestId('post-images');
  await images.scrollIntoViewIfNeeded();
  await expect.poll(() => images.locator('img').first().evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
  await shot(v, '07-public-photos');
  await images.locator('button').first().click();
  await expect(v.getByRole('dialog')).toBeVisible();
  await shot(v, '08-photo-viewer');
  await v.keyboard.press('Escape');
  const doc = await v.request.get((await v.getByTestId('post-document').getByRole('link').first().getAttribute('href'))!);
  expect(doc.status()).toBe(200);
  expect((await doc.body()).subarray(0, 5).toString()).toBe('%PDF-');

  // pin the oldest post: it moves to the top
  const textRow = rows.filter({ hasText: 'open this Saturday' });
  await textRow.getByTestId('post-pin').click();
  await expect(textRow.getByTestId('post-unpin')).toBeVisible();
  await v.reload();
  await expect(cards.first()).toContainText('open this Saturday');
  await expect(cards.first().getByTestId('post-pinned')).toBeVisible();

  // edit, then unpublish and remove
  await textRow.getByTestId('post-edit').click();
  await page.getByTestId('composer-text').fill('We are open this Saturday from 10am. #weekend');
  await page.getByTestId('composer-save').click();
  await expect(composer).toBeHidden({ timeout: 60_000 });
  await v.reload();
  await expect(cards.first()).toContainText('from 10am');
  await shot(v, '09-pinned-and-edited');
  const docRow = rows.filter({ hasText: 'price list' });
  await docRow.getByTestId('post-unpublish').click();
  await expect(docRow.getByTestId('post-publish')).toBeVisible();
  await v.reload();
  await expect(cards).toHaveCount(3);
  await docRow.getByRole('button', { name: t('posts.actions.remove') }).click();
  await page.getByRole('button', { name: t('posts.removeYes') }).click();
  await expect(rows).toHaveCount(3);

  // a stranger cannot post for this business or change its posts, and can report one
  const stranger = await createUser('e160s');
  const sc = await freshContext(browser, page);
  const s = await sc.newPage();
  await loginUi(s, stranger, 'en');
  const [post] = await sql<{ id: string }>(`select id from public.business_posts where org_id = $1 and pinned`, [orgId]);
  const denied = await s.request.post(`/api/v1/orgs/${orgId}/posts/${post!.id}/media`, {
    headers: { origin: new URL(s.url()).origin },
    multipart: { file: { name: 'x.pdf', mimeType: 'application/pdf', buffer: PDF } },
  });
  expect(denied.status()).toBe(403);
  await s.goto(orgPath('en', orgId, '/posts'));
  await expect(s.getByTestId('post-row')).toHaveCount(0);
  await s.goto(`/en/posts/${post!.id}`);
  await expect(s.getByTestId('post-card')).toBeVisible();
  await shot(s, '10-shared-post');
  // the visitor reports it; a reviewer hides it and puts it back
  await s.getByTestId('post-report').click();
  await s.getByRole('button', { name: t('postsView.reportSend') }).click();
  await expect.poll(async () => (await sql<{ n: string }>(`select count(*) n from public.business_post_reports where post_id = $1 and status = 'open'`, [post!.id]))[0]!.n).toBe('1');
  await sc.close();
  const ac = await freshContext(browser, page);
  const a = await ac.newPage();
  const admin = await createReviewer('admin_review', 'e160a');
  await reviewerGoto(a, admin, '/en/admin/posts');
  const item = a.getByTestId('admin-post').filter({ hasText: `Kedai Sinar ${tag}` });
  await expect(item.getByTestId('admin-post-reports')).toBeVisible();
  await shot(a, '12-admin-reported');
  await item.locator('textarea[name="reason"]').fill('Testing the hide and restore steps.');
  await item.getByRole('button', { name: t('postsView.hide') }).click();
  await expect(item).toHaveCount(0);
  await v.goto(`/en/posts/${post!.id}`);
  await expect(v.getByTestId('post-card')).toHaveCount(0);
  await a.goto('/en/admin/posts?tab=hidden');
  await item.getByRole('button', { name: t('postsView.restore') }).click();
  await expect(item).toHaveCount(0);
  await v.goto(`/en/posts/${post!.id}`);
  await expect(v.getByTestId('post-card')).toBeVisible();
  await ac.close();

  // the other languages show their own wording, without overflowing on a phone
  for (const loc of ['ms', 'ta', 'zh-Hans'] as const) {
    await page.goto(orgPath(loc, orgId, '/posts?new=1'));
    await expect(composer).toBeVisible();
    await expect(composer).not.toContainText(t('posts.actions.publish'));
    await shot(page, `11-composer-${loc}`, false);
  }
  await visitorCtx.close();
});
