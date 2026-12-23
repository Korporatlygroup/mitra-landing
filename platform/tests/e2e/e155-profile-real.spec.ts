import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { createReviewer, orgPath } from './support/biz';
import { createOrgAs, createUser, sql } from './support/db';
import { approve, as, seedBusiness } from './support/profile-seed';
import { msg } from './support/i18n';
import { BASE_URL, freshContext, loginUi, type Locale } from './support/ui';

// E155: the profile and directory seen with real photographs, as an owner and as a buyer. TEST DATA ONLY and never part of the product:
// the pictures come from support/real-assets/build.py (licensed Unsplash photographs already in the repository plus generated
// lettermark logos, credits in CREDITS.md beside them) and the businesses are invented. Runs only when ATLAS_REAL points to that
// folder; ATLAS_SHOTS is the screenshot folder; ATLAS_VIDEO=1 records the two journeys.
const DIR = process.env.ATLAS_REAL;
const SHOTS = process.env.ATLAS_SHOTS;
test.skip(!DIR || !SHOTS, 'real-picture run only (set ATLAS_REAL and ATLAS_SHOTS)');
test.describe.configure({ mode: 'serial' });
if (process.env.ATLAS_VIDEO) test.use({ video: { mode: 'on', size: { width: 1280, height: 800 } }, viewport: { width: 1280, height: 800 } });

const t = (k: string, v?: Record<string, string>, l: Locale = 'en') => msg(l, k, v);
const pause = (page: Page, ms = 700) => page.waitForTimeout(ms);

interface Entry {
  slug: string; name: string; category: string; state: string; district: string; headline: string; description: string;
  services: { name: string; description: string }[]; portfolio: { title: string; description: string; project_date: string }[];
  links: Record<string, string>; hours: string; phone: string; logo: string; cover: string; gallery: string[]; ownerName: string; avatar: string;
}
const manifest = (): Entry[] => JSON.parse(readFileSync(join(DIR!, 'manifest.json'), 'utf8'));
const file = (name: string) => ({ name, mimeType: name.endsWith('.png') ? 'image/png' : 'image/jpeg', buffer: readFileSync(join(DIR!, name)) });
const VIEWS = [{ n: '1440', w: 1440, h: 900 }, { n: '390', w: 390, h: 844 }];

/** Screenshots at 1440 and 390 (full page), then returns to the working size. */
async function shoot(page: Page, name: string, full = true) {
  if (process.env.ATLAS_VIDEO) return; // resizing the window mid-recording makes the film jump between sizes; screenshots come from a separate run
  for (const v of VIEWS) {
    await page.setViewportSize({ width: v.w, height: v.h });
    await page.waitForTimeout(450);
    await page.screenshot({ path: `${SHOTS}/${name}-${v.n}.png`, fullPage: full });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(250);
}

async function pickAndCrop(page: Page, button: string | RegExp, f: ReturnType<typeof file>, scope = page.locator('body'), opts: { zoom?: number; drag?: [number, number]; shot?: string } = {}) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), scope.getByRole('button', { name: button }).first().click()]);
  await chooser.setFiles(f);
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('.crop-frame img')).toBeVisible();
  await pause(page, 800);
  // the confirm button is reachable without scrolling inside the dialog, whatever the picture's shape
  const confirmBox = (await dialog.getByRole('button', { name: t('dirx.cropUse') }).boundingBox())!;
  expect(confirmBox.y + confirmBox.height, 'Use this image is on screen').toBeLessThanOrEqual(page.viewportSize()!.height);
  if (opts.zoom) {
    await dialog.locator('input[type=range]').first().fill(String(opts.zoom));
    await pause(page, 500);
  }
  if (opts.drag) {
    const box = (await dialog.locator('.crop-frame').boundingBox())!;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + opts.drag[0], cy + opts.drag[1], { steps: 12 });
    await page.mouse.up();
    await pause(page, 600);
  }
  if (opts.shot) await shoot(page, opts.shot, false);
  await dialog.getByRole('button', { name: t('dirx.cropUse') }).click();
  await expect(dialog).toBeHidden();
  await pause(page, 900);
}

const state: { ownerSeed?: Awaited<ReturnType<typeof seedBusiness>>; reviewerId?: string } = {};

/** Seeds one business through the real RPCs, then uploads its pictures through the real upload routes as its owner. */
async function seedWithPictures(browser: Browser, page: Page, e: Entry, reviewerId: string) {
  const seeded = await seedBusiness({ name: e.name, category: e.category, state: e.state, district: e.district, headline: e.headline, description: e.description, links: e.links, hours: e.hours, phone: e.phone, services: e.services, portfolio: e.portfolio, ownerName: e.ownerName });
  const ctx = await freshContext(browser, page);
  const p = await ctx.newPage();
  await loginUi(p, seeded.owner, 'en');
  const origin = new URL(p.url()).origin;
  const up = async (url: string, multipart: Record<string, unknown>) => expect((await p.request.post(url, { headers: { origin }, multipart: multipart as never })).status(), url).toBe(201);
  await up(`/api/v1/orgs/${seeded.orgId}/listing-media`, { kind: 'logo', file: file(e.logo) });
  await up(`/api/v1/orgs/${seeded.orgId}/listing-media`, { kind: 'banner', file: file(e.cover) });
  for (const [i, g] of e.gallery.entries()) await up(`/api/v1/orgs/${seeded.orgId}/listing-media`, { kind: `gallery_${i + 1}`, file: file(g) });
  await up('/api/v1/me/avatar', { file: file(e.avatar) });
  await ctx.close();
  await approve(seeded.owner, seeded.orgId, reviewerId);
  return seeded;
}

test('R0 seed five businesses with real photographs, logos and owner portraits', async ({ browser, page }) => {
  test.setTimeout(600_000);
  const reviewer = await createReviewer('admin_review', 'e155r');
  state.reviewerId = reviewer.id;
  const all = manifest();
  for (const e of all.slice(0, 5)) await seedWithPictures(browser, page, e, reviewer.id);
  // the sixth business is built live in the owner journey; only its text is seeded
  const e = all[5]!;
  state.ownerSeed = await seedBusiness({ name: e.name, category: e.category, state: e.state, district: e.district, headline: e.headline, description: e.description, links: e.links, hours: e.hours, phone: e.phone, services: e.services, portfolio: e.portfolio, ownerName: e.ownerName });
  const n = await sql<{ n: number }>(`select count(*)::int as n from public.business_listings where live_status = 'published'`);
  expect(n[0]!.n).toBe(5);
});

test('R1 owner journey: upload and crop the cover, logo, gallery and a personal picture, preview, then publish', async ({ page, browser }) => {
  test.setTimeout(420_000);
  const e = manifest()[5]!;
  const { owner, orgId } = state.ownerSeed!;
  await loginUi(page, owner, 'en');
  await page.goto(orgPath('en', orgId, '/360'));
  const brand = page.locator('#branding');
  await expect(brand).toBeVisible();
  await pause(page, 1200);
  await shoot(page, 'owner-01-details-before-en');

  await pickAndCrop(page, t('dirx.addCover'), file(e.cover), brand, { zoom: 1.3, drag: [-40, 10], shot: 'owner-02-crop-cover-en' });
  await expect(brand.locator('.brand-row[data-kind=banner]')).toContainText(t('dirx.statusWaiting'));
  await pickAndCrop(page, t('dirx.addLogo'), file(e.logo), brand, { shot: 'owner-03-crop-logo-en' });
  await expect(brand.locator('.brand-row[data-kind=logo]')).toContainText(t('dirx.statusWaiting'));
  for (const [i, g] of e.gallery.entries()) {
    await pickAndCrop(page, t('dirx.addPhoto'), file(g), brand);
    await expect(brand.locator(`.brand-tile[data-kind=gallery_${i + 1}]`)).toContainText(t('dirx.statusWaiting'));
  }
  // replace the cover once, as an owner who is not happy with the first crop would
  await pickAndCrop(page, t('dirx.changeCover'), file(e.cover), brand, { zoom: 1.15, drag: [30, -8] });
  await brand.scrollIntoViewIfNeeded();
  await shoot(page, 'owner-04-details-with-pictures-en');

  // personal picture, separate from the business logo
  await page.goto('/en/account');
  const card = page.getByTestId('avatar-card');
  await expect(card).toBeVisible();
  await pickAndCrop(page, t('dirx.avatarAdd'), file(e.avatar), card, { zoom: 1.2, shot: 'owner-05-crop-avatar-en' });
  await expect(card.locator('.avatar-pic img')).toBeVisible();
  await shoot(page, 'owner-06-account-avatar-en');

  // what the public will see, before sending: waiting pictures are marked
  await page.goto(orgPath('en', orgId, '/listing/preview'));
  await expect(page.locator('.pf-head')).toBeVisible();
  await pause(page, 1000);
  await shoot(page, 'owner-07-preview-before-approval-en');
  await page.goto(orgPath('ms', orgId, '/listing/preview'));
  await expect(page.locator('.pf-head')).toBeVisible();
  await shoot(page, 'owner-07-preview-before-approval-ms');

  // completeness
  await page.goto(orgPath('en', orgId, '/360'));
  await page.locator('.biz-tasklist').scrollIntoViewIfNeeded();
  await pause(page, 900);
  await shoot(page, 'owner-08-details-after-en');
  await page.goto(orgPath('ms', orgId, '/360'));
  await shoot(page, 'owner-08-details-after-ms');

  // send for review straight from the preview, then the reviewer approves
  await page.goto(orgPath('en', orgId, '/listing/preview'));
  await page.locator('#pv-send').scrollIntoViewIfNeeded();
  await shoot(page, 'owner-08b-send-from-preview-en', false);
  await page.locator('#pv-send').getByRole('button', { name: t('listing.send') }).click();
  await expect(page.locator('#pv-send')).toContainText(t('listing.submitted'));
  await pause(page, 900);
  const [l] = await sql<{ draft_version: number }>('select draft_version from public.business_listings where org_id = $1', [orgId]);
  await as(state.reviewerId!, `perform public.review_listing('${orgId}', 'approve', null, ${l!.draft_version});`, 'aal2');
  // publish and look at the public page as a visitor
  const [row] = await sql<{ slug: string }>('select slug from public.business_listings where org_id = $1', [orgId]);
  const visitor = await freshContext(browser, page);
  const v = await visitor.newPage();
  for (const l of ['en', 'ms'] as const) {
    await v.goto(`/${l}/directory/${row!.slug}`);
    await expect(v.locator('.pf-head')).toBeVisible();
    await expect(v.locator('.pf-pend')).toHaveCount(0);
    await v.waitForLoadState('networkidle');
    await shoot(v, `owner-09-public-profile-${l}`);
  }
  await visitor.close();
  await pause(page, 500);
});

test('R2 buyer journey: directory, a business profile and its gallery, Message Business and an enquiry', async ({ page }) => {
  test.setTimeout(420_000);
  const all = manifest();
  const buyer = await createUser('e155b', { name: 'Farah Ismail' });
  await createOrgAs(buyer, 'buyer', 'Warung Maju Trading');
  await loginUi(page, buyer, 'en');

  for (const l of ['en', 'ms'] as const) {
    await page.goto(`/${l}/directory`);
    await expect(page.locator('.bcard, .dir-card, article').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    await shoot(page, `buyer-01-directory-${l}`);
  }
  await page.goto('/en/directory');
  await pause(page, 900);
  // open a profile from its card
  const target = all[0]!;
  await page.getByRole('link', { name: new RegExp(target.name) }).first().click();
  await expect(page.locator('.pf-head')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await pause(page, 900);
  const profileUrl = page.url();
  for (const l of ['en', 'ms'] as const) {
    await page.goto(profileUrl.replace('/en/', `/${l}/`));
    await expect(page.locator('.pf-head')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await shoot(page, `buyer-02-profile-${l}`);
  }
  await page.goto(profileUrl);
  await page.locator('.gal-grid').scrollIntoViewIfNeeded();
  await pause(page, 700);
  await page.locator('.gal-grid li button, .gal-grid li a').first().click();
  await pause(page, 900);
  await shoot(page, 'buyer-03-gallery-lightbox-en', false);
  await page.keyboard.press('Escape');
  await pause(page, 500);

  // an enquiry with a short request
  await page.getByRole('button', { name: t('dir2.send') }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#enq-topic').fill('Weekly herbs for a small restaurant');
  await dialog.locator('#enq-qty').fill('5 kg a week');
  await dialog.locator('#enq-details').fill('We need basil, mint and coriander delivered every Monday morning to Cheras. Please share prices and the earliest start date.');
  await pause(page, 600);
  await shoot(page, 'buyer-04-enquiry-dialog-en', false);
  await dialog.getByRole('button', { name: t('dir2.send') }).click();
  await expect(dialog).toContainText(t('dir2.sentSub'));
  await pause(page, 900);
  await shoot(page, 'buyer-05-enquiry-sent-en', false);
  await dialog.getByRole('button', { name: t('common.done') }).click();

  // Message Business opens (or creates) the conversation directly
  await page.goto(profileUrl);
  await page.getByRole('link', { name: t('dir2.messageBusiness') }).first().click();
  await expect(page).toHaveURL(/\/enquiries\/[0-9a-f-]{36}/);
  await page.locator('#reply-body').fill('Hello, are you able to deliver to Cheras on Mondays?');
  await pause(page, 500);
  await shoot(page, 'buyer-06-message-business-en');
});

test.describe('owner on a phone', () => {
  test('R3 phone: upload and crop the logo and a personal picture, with thumb-sized buttons', async ({ browser }) => {
    test.setTimeout(240_000);
    const ctx = await browser.newContext({ baseURL: BASE_URL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, ...(process.env.ATLAS_VIDEO ? { recordVideo: { dir: join(SHOTS!, '..', 'phone-video'), size: { width: 390, height: 844 } } } : {}) });
    const page = await ctx.newPage();
    try {
      const e = manifest()[4]!;
      const { owner, orgId } = await seedBusiness({ name: `${e.name} Mobile`, category: e.category, state: e.state, district: e.district, headline: e.headline, description: e.description, links: e.links, hours: e.hours, phone: e.phone, services: e.services, portfolio: e.portfolio, ownerName: e.ownerName });
      await loginUi(page, owner, 'en');
      await page.goto(orgPath('en', orgId, '/360'));
      const brand = page.locator('#branding');
      await brand.scrollIntoViewIfNeeded();
      await pause(page, 900);
      await page.screenshot({ path: `${SHOTS}/phone-01-branding-en.png` });
      const tooSmall = async (scope: ReturnType<Page['locator']>, what: string) => {
        const boxes = await scope.locator('button:visible, a.btn:visible').evaluateAll((els) => els.map((el) => ({ n: (el.textContent ?? '').trim().slice(0, 30), h: Math.round(el.getBoundingClientRect().height) })));
        expect(boxes.filter((b) => b.h < 40), `${what}: buttons under 40px tall`).toEqual([]);
      };
      await tooSmall(brand, 'branding buttons');
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), brand.getByRole('button', { name: t('dirx.addLogo') }).first().click()]);
      await chooser.setFiles(file(e.logo));
      const dialog = page.getByRole('dialog');
      await expect(dialog.locator('.crop-frame img')).toBeVisible();
      await pause(page, 900);
      // the confirm button must be on screen without scrolling the dialog
      const use = dialog.getByRole('button', { name: t('dirx.cropUse') });
      const ub = (await use.boundingBox())!;
      expect(ub.y + ub.height, 'Use this image is visible without scrolling').toBeLessThanOrEqual(844);
      await tooSmall(dialog, 'crop dialog buttons');
      await page.screenshot({ path: `${SHOTS}/phone-02-crop-logo-en.png` });
      await use.click();
      await expect(dialog).toBeHidden();
      await pause(page, 1000);
      await page.goto('/en/account');
      const card = page.getByTestId('avatar-card');
      await card.scrollIntoViewIfNeeded();
      const [c2] = await Promise.all([page.waitForEvent('filechooser'), card.getByRole('button', { name: t('dirx.avatarAdd') }).click()]);
      await c2.setFiles(file(e.avatar));
      await expect(dialog.locator('.crop-frame img')).toBeVisible();
      await pause(page, 900);
      const ub2 = (await use.boundingBox())!;
      expect(ub2.y + ub2.height, 'avatar: Use this image is visible without scrolling').toBeLessThanOrEqual(844);
      await page.screenshot({ path: `${SHOTS}/phone-03-crop-avatar-en.png` });
      await use.click();
      await expect(card.locator('.avatar-pic img')).toBeVisible();
      await pause(page, 900);
      await page.screenshot({ path: `${SHOTS}/phone-04-account-avatar-en.png` });
    } finally {
      await ctx.close();
    }
  });
});
